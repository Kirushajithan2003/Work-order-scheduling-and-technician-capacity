import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";

describe("Module 1 REST API & PostgreSQL Persistence", () => {
  const runSuffix = Date.now().toString(36).toLowerCase();
  const createdSkillIds: string[] = [];
  const createdTechIds: string[] = [];
  const createdWorkOrderIds: string[] = [];
  const createdUserIds: string[] = [];

  let dispatcherToken = "";
  let technicianToken = "";
  let managerToken = "";
  let hvacSkillId = "";
  let elecSkillId = "";

  beforeAll(async () => {
    const dispatcherPass = await bcrypt.hash("TestDisp123!", 10);
    const techPass = await bcrypt.hash("TestTech123!", 10);
    const mgrPass = await bcrypt.hash("TestMgr123!", 10);

    const dispatcherUser = await prisma.user.create({
      data: {
        name: "Test Dispatcher",
        email: `test.disp.${runSuffix}@fieldops.local`,
        passwordHash: dispatcherPass,
        role: "DISPATCHER"
      }
    });
    createdUserIds.push(dispatcherUser.id);

    const techUser = await prisma.user.create({
      data: {
        name: "Test Tech User",
        email: `test.tech.${runSuffix}@fieldops.local`,
        passwordHash: techPass,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(techUser.id);

    const managerUser = await prisma.user.create({
      data: {
        name: "Test Manager",
        email: `test.mgr.${runSuffix}@fieldops.local`,
        passwordHash: mgrPass,
        role: "MANAGER"
      }
    });
    createdUserIds.push(managerUser.id);

    const linkedTech = await prisma.technician.create({
      data: {
        userId: techUser.id,
        name: "Linked Tech",
        email: `linked.tech.${runSuffix}@fieldops.local`,
        phone: "+1-555-9900",
        isActive: true,
        shifts: {
          create: {
            startTime: "08:00",
            endTime: "16:00",
            isActive: true
          }
        }
      }
    });
    createdTechIds.push(linkedTech.id);

    const loginDisp = await request(app).post("/auth/login").send({
      email: dispatcherUser.email,
      password: "TestDisp123!"
    });
    expect(loginDisp.status).toBe(200);
    dispatcherToken = loginDisp.body.token;

    const loginTech = await request(app).post("/auth/login").send({
      email: techUser.email,
      password: "TestTech123!"
    });
    expect(loginTech.status).toBe(200);
    technicianToken = loginTech.body.token;

    const loginMgr = await request(app).post("/auth/login").send({
      email: managerUser.email,
      password: "TestMgr123!"
    });
    expect(loginMgr.status).toBe(200);
    managerToken = loginMgr.body.token;
  });

  afterAll(async () => {
    if (createdWorkOrderIds.length > 0) {
      await prisma.workOrder.deleteMany({
        where: { id: { in: createdWorkOrderIds } }
      });
    }
    if (createdTechIds.length > 0) {
      await prisma.technician.deleteMany({
        where: { id: { in: createdTechIds } }
      });
    }
    if (createdSkillIds.length > 0) {
      await prisma.skill.deleteMany({
        where: { id: { in: createdSkillIds } }
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } }
      });
    }
    await prisma.$disconnect();
  });

  describe("Authentication & Authorization", () => {
    it("rejects invalid login credentials with 401", async () => {
      const res = await request(app).post("/auth/login").send({
        email: `test.disp.${runSuffix}@fieldops.local`,
        password: "WrongPassword!"
      });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    });

    it("rejects unauthenticated access to protected endpoints with 401", async () => {
      const res = await request(app).get("/technicians");
      expect(res.status).toBe(401);
    });

    it("returns authenticated user profile on GET /auth/me", async () => {
      const res = await request(app)
        .get("/auth/me")
        .set("Authorization", `Bearer ${dispatcherToken}`);

      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe("DISPATCHER");
    });

    it("enforces role-based authorization on technician and work-order mutations", async () => {
      const techCreateTechRes = await request(app)
        .post("/technicians")
        .set("Authorization", `Bearer ${technicianToken}`)
        .send({
          name: "Forbidden Tech",
          email: `forbid.${runSuffix}@fieldops.local`,
          phone: "+1-555-1234",
          skillIds: [],
          dailyShiftStart: "08:00",
          dailyShiftEnd: "17:00"
        });
      expect(techCreateTechRes.status).toBe(403);

      const managerCreateOrderRes = await request(app)
        .post("/work-orders")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({
          customerReference: "CUST-9999",
          jobSummary: "Unauthorized manager work order",
          serviceAddress: "123 Test St",
          requiredSkillId: "11111111-1111-4111-8111-111111111111",
          priority: "MEDIUM",
          plannedDurationMinutes: 60
        });
      expect(managerCreateOrderRes.status).toBe(403);
    });
  });

  describe("Skills, Technicians & Shift Management", () => {
    it("creates and lists skills via POST /skills and GET /skills", async () => {
      const s1 = await request(app)
        .post("/skills")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          name: `Test HVAC ${runSuffix}`,
          code: `THVAC_${runSuffix}`,
          description: "Test HVAC certification"
        });
      expect(s1.status).toBe(201);
      hvacSkillId = s1.body.skill.id;
      createdSkillIds.push(hvacSkillId);

      const s2 = await request(app)
        .post("/skills")
        .set("Authorization", `Bearer ${managerToken}`)
        .send({
          name: `Test Elec ${runSuffix}`,
          code: `TELEC_${runSuffix}`
        });
      expect(s2.status).toBe(201);
      elecSkillId = s2.body.skill.id;
      createdSkillIds.push(elecSkillId);

      const listRes = await request(app)
        .get("/skills")
        .set("Authorization", `Bearer ${dispatcherToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.skills.some((s: { id: string }) => s.id === hvacSkillId)).toBe(
        true
      );
    });

    it("rejects invalid shift boundaries when creating a technician", async () => {
      const invalidShiftRes = await request(app)
        .post("/technicians")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          name: "Bad Shift Tech",
          email: `badshift.${runSuffix}@fieldops.local`,
          phone: "+1-555-0200",
          skillIds: [hvacSkillId],
          dailyShiftStart: "17:00",
          dailyShiftEnd: "08:00"
        });

      expect(invalidShiftRes.status).toBe(400);
      expect(invalidShiftRes.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("creates, searches, filters, edits, and toggles status of technicians", async () => {
      const createRes = await request(app)
        .post("/technicians")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          name: `Casey Morgan ${runSuffix}`,
          email: `casey.${runSuffix}@fieldops.local`,
          phone: "+1-555-0301",
          isActive: true,
          skillIds: [hvacSkillId],
          dailyShiftStart: "08:00",
          dailyShiftEnd: "16:30"
        });

      expect(createRes.status).toBe(201);
      const techId = createRes.body.technician.id;
      createdTechIds.push(techId);
      expect(createRes.body.technician.skills).toHaveLength(1);
      expect(createRes.body.technician.dailyShiftStart).toBe("08:00");
      expect(createRes.body.technician.dailyShiftEnd).toBe("16:30");
      expect(createRes.body.technician.eligibleForScheduling).toBe(true);

      // Edit technician and reassign skills + shift
      const editRes = await request(app)
        .put(`/technicians/${techId}`)
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          name: `Casey Morgan Updated ${runSuffix}`,
          email: `casey.${runSuffix}@fieldops.local`,
          phone: "+1-555-0399",
          skillIds: [hvacSkillId, elecSkillId],
          dailyShiftStart: "09:00",
          dailyShiftEnd: "18:00"
        });

      expect(editRes.status).toBe(200);
      expect(editRes.body.technician.name).toContain("Updated");
      expect(editRes.body.technician.skills).toHaveLength(2);
      expect(editRes.body.technician.dailyShiftStart).toBe("09:00");
      expect(editRes.body.technician.dailyShiftEnd).toBe("18:00");

      // Search & skill filter
      const filterRes = await request(app)
        .get(`/technicians?search=${encodeURIComponent(runSuffix)}&skillId=${elecSkillId}&isActive=true`)
        .set("Authorization", `Bearer ${managerToken}`);
      expect(filterRes.status).toBe(200);
      expect(filterRes.body.technicians.some((t: { id: string }) => t.id === techId)).toBe(
        true
      );

      // Deactivate technician -> ineligible for scheduling
      const deactivateRes = await request(app)
        .patch(`/technicians/${techId}/status`)
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({ isActive: false });
      expect(deactivateRes.status).toBe(200);
      expect(deactivateRes.body.technician.isActive).toBe(false);
      expect(deactivateRes.body.technician.eligibleForScheduling).toBe(false);

      // Confirm persisted via GET /technicians/:id
      const getRes = await request(app)
        .get(`/technicians/${techId}`)
        .set("Authorization", `Bearer ${dispatcherToken}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.technician.isActive).toBe(false);
      expect(getRes.body.technician.skills).toHaveLength(2);
    });
  });

  describe("Work Order Creation & Retrieval", () => {
    it("rejects work orders with invalid duration or missing required fields", async () => {
      const badDuration = await request(app)
        .post("/work-orders")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          customerReference: "CUST-5501",
          jobSummary: "Check compressor pressure",
          serviceAddress: "200 Oak St",
          requiredSkillId: hvacSkillId,
          priority: "HIGH",
          plannedDurationMinutes: 0
        });
      expect(badDuration.status).toBe(400);

      const missingFields = await request(app)
        .post("/work-orders")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          customerReference: "CUST-5501"
        });
      expect(missingFields.status).toBe(400);
    });

    it("creates a PLANNED work order keeping planned and actual durations separate", async () => {
      const createRes = await request(app)
        .post("/work-orders")
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          customerReference: `CUST-${runSuffix.slice(0, 6).toUpperCase()}`,
          jobSummary: "Replace rooftop condenser fan motor",
          serviceAddress: "777 Commerce Center Dr",
          requiredSkillId: hvacSkillId,
          priority: "HIGH",
          plannedDurationMinutes: 90
        });

      expect(createRes.status).toBe(201);
      const wo = createRes.body.workOrder;
      createdWorkOrderIds.push(wo.id);

      expect(wo.status).toBe("PLANNED");
      expect(wo.plannedDurationMinutes).toBe(90);
      expect(wo.actualDurationMinutes).toBeNull();
      expect(wo.requiredSkill.id).toBe(hvacSkillId);
      expect(wo.scheduleEvents).toHaveLength(1);
      expect(wo.scheduleEvents[0].eventType).toBe("WORK_ORDER_CREATED");

      const getRes = await request(app)
        .get(`/work-orders/${wo.id}`)
        .set("Authorization", `Bearer ${managerToken}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.workOrder.id).toBe(wo.id);

      // Technician should not view unassigned work order
      const techGetRes = await request(app)
        .get(`/work-orders/${wo.id}`)
        .set("Authorization", `Bearer ${technicianToken}`);
      expect(techGetRes.status).toBe(403);
    });
  });
});
