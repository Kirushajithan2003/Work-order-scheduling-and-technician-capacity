import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";

describe("Module 5 Acceptance (TC01-TC10), Security & Full Workflow Integration", () => {
  const suffix = `m5_${Date.now().toString(36).toLowerCase()}`;
  const refPrefix = `CUST-M5${Date.now().toString(36).slice(-4).toUpperCase()}`;

  const createdUserIds: string[] = [];
  const createdSkillIds: string[] = [];
  const createdTechIds: string[] = [];
  const createdOrderIds: string[] = [];

  let dispatcherToken = "";
  let managerToken = "";
  let tech1Token = "";
  let tech2Token = "";

  let hvacSkillId = "";
  let plumbingSkillId = "";
  let tech1Id = "";
  let tech2Id = "";

  const dateStr = "2027-04-20";

  beforeAll(async () => {
    const passHash = await bcrypt.hash("AcceptPass123!", 10);

    const dispUser = await prisma.user.create({
      data: {
        name: "M5 Dispatcher",
        email: `disp.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "DISPATCHER"
      }
    });
    createdUserIds.push(dispUser.id);

    const mgrUser = await prisma.user.create({
      data: {
        name: "M5 Manager",
        email: `mgr.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "MANAGER"
      }
    });
    createdUserIds.push(mgrUser.id);

    const t1User = await prisma.user.create({
      data: {
        name: "M5 Tech One",
        email: `tech1.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(t1User.id);

    const t2User = await prisma.user.create({
      data: {
        name: "M5 Tech Two",
        email: `tech2.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(t2User.id);

    const hvac = await prisma.skill.create({
      data: {
        code: `M5HVAC_${suffix.toUpperCase()}`,
        name: `M5 HVAC ${suffix}`
      }
    });
    createdSkillIds.push(hvac.id);
    hvacSkillId = hvac.id;

    const plumbing = await prisma.skill.create({
      data: {
        code: `M5PLUMB_${suffix.toUpperCase()}`,
        name: `M5 Plumbing ${suffix}`
      }
    });
    createdSkillIds.push(plumbing.id);
    plumbingSkillId = plumbing.id;

    const t1 = await prisma.technician.create({
      data: {
        userId: t1User.id,
        name: `M5 Tech 1 ${suffix}`,
        email: `t1.${suffix}@fieldops.local`,
        phone: "+1-555-5001",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: { create: { startTime: "09:00", endTime: "17:00", isActive: true } }
      }
    });
    createdTechIds.push(t1.id);
    tech1Id = t1.id;

    const t2 = await prisma.technician.create({
      data: {
        userId: t2User.id,
        name: `M5 Tech 2 ${suffix}`,
        email: `t2.${suffix}@fieldops.local`,
        phone: "+1-555-5002",
        isActive: true,
        skills: { create: [{ skillId: plumbingSkillId }] },
        shifts: { create: { startTime: "09:00", endTime: "17:00", isActive: true } }
      }
    });
    createdTechIds.push(t2.id);
    tech2Id = t2.id;

    const lDisp = await request(app)
      .post("/auth/login")
      .send({ email: dispUser.email, password: "AcceptPass123!" });
    expect(lDisp.status).toBe(200);
    dispatcherToken = lDisp.body.token;

    const lMgr = await request(app)
      .post("/auth/login")
      .send({ email: mgrUser.email, password: "AcceptPass123!" });
    expect(lMgr.status).toBe(200);
    managerToken = lMgr.body.token;

    const lT1 = await request(app)
      .post("/auth/login")
      .send({ email: t1User.email, password: "AcceptPass123!" });
    expect(lT1.status).toBe(200);
    tech1Token = lT1.body.token;

    const lT2 = await request(app)
      .post("/auth/login")
      .send({ email: t2User.email, password: "AcceptPass123!" });
    expect(lT2.status).toBe(200);
    tech2Token = lT2.body.token;
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await prisma.workOrder.deleteMany({ where: { id: { in: createdOrderIds } } });
    }
    if (createdTechIds.length > 0) {
      await prisma.technician.deleteMany({ where: { id: { in: createdTechIds } } });
    }
    if (createdSkillIds.length > 0) {
      await prisma.skill.deleteMany({ where: { id: { in: createdSkillIds } } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  });

  async function createOrder(tag: string, skillId = hvacSkillId, duration = 60) {
    const res = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        customerReference: `${refPrefix}${tag}`,
        jobSummary: `Acceptance test order ${tag}`,
        serviceAddress: "500 Acceptance Way",
        requiredSkillId: skillId,
        priority: "HIGH",
        plannedDurationMinutes: duration
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.workOrder.id);
    return res.body.workOrder.id as string;
  }

  it("TC01: Two simultaneous overlapping assignments cannot both succeed", async () => {
    const wo1 = await createOrder("TC01A");
    const wo2 = await createOrder("TC01B");
    const raceDate = "2027-04-21";

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/work-orders/${wo1}/assign`)
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          technicianId: tech1Id,
          scheduledStart: `${raceDate}T10:00:00.000Z`,
          scheduledEnd: `${raceDate}T11:00:00.000Z`
        }),
      request(app)
        .post(`/work-orders/${wo2}/assign`)
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          technicianId: tech1Id,
          scheduledStart: `${raceDate}T10:30:00.000Z`,
          scheduledEnd: `${raceDate}T11:30:00.000Z`
        })
    ]);

    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([200, 409]);

    const activeCount = await prisma.scheduleAssignment.count({
      where: {
        workOrderId: { in: [wo1, wo2] },
        status: "SCHEDULED"
      }
    });
    expect(activeCount).toBe(1);
  });

  it("TC02: Back-to-back assignments where end equals next start are allowed", async () => {
    const wo1 = await createOrder("TC02A");
    const wo2 = await createOrder("TC02B");

    const r1 = await request(app)
      .post(`/work-orders/${wo1}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${dateStr}T10:00:00.000Z`,
        scheduledEnd: `${dateStr}T11:00:00.000Z`
      });
    expect(r1.status).toBe(200);

    const r2 = await request(app)
      .post(`/work-orders/${wo2}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${dateStr}T11:00:00.000Z`,
        scheduledEnd: `${dateStr}T12:00:00.000Z`
      });
    expect(r2.status).toBe(200);
  });

  it("TC03 & TC04 & TC10: Out-of-shift and missing-skill assignments are rejected with zero partial DB changes", async () => {
    const wo = await createOrder("TC0304");

    const beforeAssignments = await prisma.scheduleAssignment.count({
      where: { workOrderId: wo }
    });
    const beforeEvents = await prisma.scheduleEvent.count({
      where: { workOrderId: wo }
    });
    const beforeOrder = await prisma.workOrder.findUniqueOrThrow({
      where: { id: wo }
    });

    // TC03: After-shift 16:30-17:30 rejected (shift ends 17:00)
    const afterShift = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${dateStr}T16:30:00.000Z`,
        scheduledEnd: `${dateStr}T17:30:00.000Z`
      });
    expect(afterShift.status).toBe(409);

    // TC04: Wrong skill (tech2 only has Plumbing, order requires HVAC)
    const wrongSkill = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech2Id,
        scheduledStart: `${dateStr}T13:00:00.000Z`,
        scheduledEnd: `${dateStr}T14:00:00.000Z`
      });
    expect(wrongSkill.status).toBe(409);

    // TC10: Verify identical DB state (no partial records created)
    const afterAssignments = await prisma.scheduleAssignment.count({
      where: { workOrderId: wo }
    });
    const afterEvents = await prisma.scheduleEvent.count({
      where: { workOrderId: wo }
    });
    const afterOrder = await prisma.workOrder.findUniqueOrThrow({
      where: { id: wo }
    });

    expect(afterAssignments).toBe(beforeAssignments);
    expect(afterEvents).toBe(beforeEvents);
    expect(afterOrder.status).toBe(beforeOrder.status);
    expect(afterOrder.version).toBe(beforeOrder.version);
  });

  it("TC05: Cancelled work order releases its scheduled time and restores capacity", async () => {
    const cancelSlotDate = "2027-04-22";
    const wo1 = await createOrder("TC05A");
    const wo2 = await createOrder("TC05B");

    const assign1 = await request(app)
      .post(`/work-orders/${wo1}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${cancelSlotDate}T10:00:00.000Z`,
        scheduledEnd: `${cancelSlotDate}T11:00:00.000Z`
      });
    expect(assign1.status).toBe(200);

    const cancelRes = await request(app)
      .post(`/work-orders/${wo1}/cancel`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({ reason: "Customer cancelled" });
    expect(cancelRes.status).toBe(200);

    const workloadAfterCancel = await request(app)
      .get(`/workload?date=${cancelSlotDate}`)
      .set("Authorization", `Bearer ${managerToken}`);
    const techLoad = workloadAfterCancel.body.technicians.find(
      (t: { technicianId: string }) => t.technicianId === tech1Id
    );
    expect(techLoad.totalPlannedAssignmentMinutes).toBe(0);

    // Released slot can now be assigned to wo2
    const assign2 = await request(app)
      .post(`/work-orders/${wo2}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${cancelSlotDate}T10:00:00.000Z`,
        scheduledEnd: `${cancelSlotDate}T11:00:00.000Z`
      });
    expect(assign2.status).toBe(200);
  });

  it("TC06, TC07, TC08 & TC09: Enforces permissions, blocks in-progress reassignment, rejects empty completion notes, and preserves actual duration", async () => {
    const wo = await createOrder("TC0609", hvacSkillId, 60);
    const execDate = "2027-04-23";

    // TC09: Technician cannot create work orders or assign
    const techCreate = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({
        customerReference: `${refPrefix}NOPE`,
        jobSummary: "Unauthorized create",
        serviceAddress: "123 Nope St",
        requiredSkillId: hvacSkillId,
        priority: "LOW",
        plannedDurationMinutes: 30
      });
    expect(techCreate.status).toBe(403);

    const techAssign = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${execDate}T09:00:00.000Z`,
        scheduledEnd: `${execDate}T10:00:00.000Z`
      });
    expect(techAssign.status).toBe(403);

    // Assign by Dispatcher
    const assignRes = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${execDate}T09:00:00.000Z`,
        scheduledEnd: `${execDate}T10:00:00.000Z`
      });
    expect(assignRes.status).toBe(200);

    // TC09: Dispatcher & unassigned Tech2 cannot start Tech1's job
    const dispStart = await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${dispatcherToken}`);
    expect(dispStart.status).toBe(403);

    const tech2Start = await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${tech2Token}`);
    expect(tech2Start.status).toBe(403);

    // Tech1 starts job
    const startRes = await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${tech1Token}`);
    expect(startRes.status).toBe(200);

    // TC08: In-progress work cannot be reassigned/rescheduled
    const reassignInProgress = await request(app)
      .post(`/work-orders/${wo}/reschedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${execDate}T11:00:00.000Z`,
        scheduledEnd: `${execDate}T12:00:00.000Z`
      });
    expect(reassignInProgress.status).toBe(409);

    // TC07: Completion without notes is rejected (and TC10: status remains IN_PROGRESS)
    const noNotes = await request(app)
      .post(`/work-orders/${wo}/complete`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({ completionNotes: " ", actualDurationMinutes: 95 });
    expect(noNotes.status).toBe(400);

    const stillInProgress = await prisma.workOrder.findUniqueOrThrow({
      where: { id: wo }
    });
    expect(stillInProgress.status).toBe("IN_PROGRESS");

    // TC06: Complete with notes & actualDurationMinutes -> keeps plannedDurationMinutes separate
    const completeRes = await request(app)
      .post(`/work-orders/${wo}/complete`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({
        completionNotes: "Replaced blower belt and verified amps.",
        actualDurationMinutes: 95
      });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.workOrder.plannedDurationMinutes).toBe(60);
    expect(completeRes.body.workOrder.actualDurationMinutes).toBe(95);
  });

  it("Full E2E Lifecycle: Create tech -> Add skill -> Configure shift -> Create WO -> Assign -> Start -> Progress -> Complete -> Workload", async () => {
    const e2eDate = "2027-04-24";

    // 1. Add new skill
    const skillRes = await request(app)
      .post("/skills")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        name: `E2E Controls ${suffix}`,
        code: `E2E_${suffix.slice(-6).toUpperCase()}`
      });
    expect(skillRes.status).toBe(201);
    const skillId = skillRes.body.skill.id as string;
    createdSkillIds.push(skillId);

    // 2. Create technician with shift 09:00-17:00 and link to a technician user
    const e2eUserPass = await bcrypt.hash("E2eTech123!", 10);
    const e2eUser = await prisma.user.create({
      data: {
        name: "E2E Tech",
        email: `e2e.user.${suffix}@fieldops.local`,
        passwordHash: e2eUserPass,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(e2eUser.id);

    const createTechRes = await request(app)
      .post("/technicians")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        name: `E2E Tech ${suffix}`,
        email: `e2e.tech.${suffix}@fieldops.local`,
        phone: "+1-555-8800",
        isActive: true,
        skillIds: [skillId],
        dailyShiftStart: "09:00",
        dailyShiftEnd: "17:00"
      });
    expect(createTechRes.status).toBe(201);
    const e2eTechId = createTechRes.body.technician.id as string;
    createdTechIds.push(e2eTechId);

    await prisma.technician.update({
      where: { id: e2eTechId },
      data: { userId: e2eUser.id }
    });

    const e2eLogin = await request(app)
      .post("/auth/login")
      .send({ email: e2eUser.email, password: "E2eTech123!" });
    expect(e2eLogin.status).toBe(200);
    const e2eTechToken = e2eLogin.body.token as string;

    // 3. Create work order
    const woId = await createOrder("E2E1", skillId, 90);

    // 4. Assign technician
    const assignRes = await request(app)
      .post(`/work-orders/${woId}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: e2eTechId,
        scheduledStart: `${e2eDate}T10:00:00.000Z`,
        scheduledEnd: `${e2eDate}T11:30:00.000Z`
      });
    expect(assignRes.status).toBe(200);

    // 5. Start work
    const startRes = await request(app)
      .post(`/work-orders/${woId}/start`)
      .set("Authorization", `Bearer ${e2eTechToken}`);
    expect(startRes.status).toBe(200);

    // 6. Record progress
    const progRes = await request(app)
      .post(`/work-orders/${woId}/progress`)
      .set("Authorization", `Bearer ${e2eTechToken}`)
      .send({ notes: "Updated firmware on DDC controller." });
    expect(progRes.status).toBe(200);

    // 7. Complete work
    const compRes = await request(app)
      .post(`/work-orders/${woId}/complete`)
      .set("Authorization", `Bearer ${e2eTechToken}`)
      .send({
        completionNotes: "Commissioned sensors and handed off to facility lead.",
        actualDurationMinutes: 110
      });
    expect(compRes.status).toBe(200);

    // 8. Verify actual duration and workload metrics
    const workloadRes = await request(app)
      .get(`/workload?date=${e2eDate}`)
      .set("Authorization", `Bearer ${managerToken}`);
    expect(workloadRes.status).toBe(200);
    const row = workloadRes.body.technicians.find(
      (t: { technicianId: string }) => t.technicianId === e2eTechId
    );
    expect(row.shiftDurationMinutes).toBe(480);
    expect(row.totalPlannedAssignmentMinutes).toBe(90);
    expect(row.actualRecordedMinutes).toBe(110);
    expect(row.utilizationPercentage).toBe(18.8);
  });

  it("Security checks: malformed JSON, unsigned/wrong-alg JWT, OpenAPI endpoint, and SQLi-safe filtering", async () => {
    // Malformed JSON -> 400 (never 500)
    const malformed = await request(app)
      .post("/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json");
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe("INVALID_JSON");

    // Unsigned / forged JWT rejected
    const fakeHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const fakePayload = Buffer.from(JSON.stringify({ sub: createdUserIds[0] })).toString("base64url");
    const noneToken = `${fakeHeader}.${fakePayload}.`;
    const noneRes = await request(app)
      .get("/technicians")
      .set("Authorization", `Bearer ${noneToken}`);
    expect(noneRes.status).toBe(401);

    const wrongSecretToken = jwt.sign({ sub: createdUserIds[0] }, "wrong-secret-key-12345");
    const wrongSigRes = await request(app)
      .get("/technicians")
      .set("Authorization", `Bearer ${wrongSecretToken}`);
    expect(wrongSigRes.status).toBe(401);

    // SQLi attempt in search query safely handled via Prisma bind parameters
    const sqliRes = await request(app)
      .get(`/technicians?search=${encodeURIComponent("'; DROP TABLE users; --")}`)
      .set("Authorization", `Bearer ${dispatcherToken}`);
    expect(sqliRes.status).toBe(200);
    expect(Array.isArray(sqliRes.body.technicians)).toBe(true);

    // OpenAPI spec served cleanly
    const docsRes = await request(app).get("/openapi.json");
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.openapi).toBe("3.0.3");
  });
});
