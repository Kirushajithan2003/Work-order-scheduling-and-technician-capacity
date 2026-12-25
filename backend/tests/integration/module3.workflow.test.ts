import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";

describe("Module 3 Job Execution, State Transitions & Cancellation", () => {
  const suffix = `m3_${Date.now().toString(36).toLowerCase()}`;
  const refPrefix = `CUST-M3${Date.now().toString(36).slice(-4).toUpperCase()}`;

  const createdUserIds: string[] = [];
  const createdSkillIds: string[] = [];
  const createdTechIds: string[] = [];
  const createdOrderIds: string[] = [];

  let dispatcherToken = "";
  let tech1Token = "";
  let tech2Token = "";
  let hvacSkillId = "";
  let tech1Id = "";
  let tech2Id = "";

  const workDate = "2027-02-10";

  beforeAll(async () => {
    const passHash = await bcrypt.hash("Pass1234!", 10);

    const dispUser = await prisma.user.create({
      data: {
        name: "M3 Dispatcher",
        email: `disp.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "DISPATCHER"
      }
    });
    createdUserIds.push(dispUser.id);

    const tech1User = await prisma.user.create({
      data: {
        name: "M3 Tech One",
        email: `tech1.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(tech1User.id);

    const tech2User = await prisma.user.create({
      data: {
        name: "M3 Tech Two",
        email: `tech2.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(tech2User.id);

    const skill = await prisma.skill.create({
      data: {
        code: `M3HVAC_${suffix.toUpperCase()}`,
        name: `M3 HVAC ${suffix}`
      }
    });
    createdSkillIds.push(skill.id);
    hvacSkillId = skill.id;

    const tech1 = await prisma.technician.create({
      data: {
        userId: tech1User.id,
        name: "M3 Tech One",
        email: `t1.${suffix}@fieldops.local`,
        phone: "+1-555-3001",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: { create: { startTime: "08:00", endTime: "17:00", isActive: true } }
      }
    });
    createdTechIds.push(tech1.id);
    tech1Id = tech1.id;

    const tech2 = await prisma.technician.create({
      data: {
        userId: tech2User.id,
        name: "M3 Tech Two",
        email: `t2.${suffix}@fieldops.local`,
        phone: "+1-555-3002",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: { create: { startTime: "08:00", endTime: "17:00", isActive: true } }
      }
    });
    createdTechIds.push(tech2.id);
    tech2Id = tech2.id;

    const loginDisp = await request(app)
      .post("/auth/login")
      .send({ email: dispUser.email, password: "Pass1234!" });
    expect(loginDisp.status).toBe(200);
    dispatcherToken = loginDisp.body.token;

    const loginT1 = await request(app)
      .post("/auth/login")
      .send({ email: tech1User.email, password: "Pass1234!" });
    expect(loginT1.status).toBe(200);
    tech1Token = loginT1.body.token;

    const loginT2 = await request(app)
      .post("/auth/login")
      .send({ email: tech2User.email, password: "Pass1234!" });
    expect(loginT2.status).toBe(200);
    tech2Token = loginT2.body.token;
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

  async function createOrder(tag: string, plannedDurationMinutes = 60) {
    const res = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        customerReference: `${refPrefix}${tag}`,
        jobSummary: `Execution test job ${tag}`,
        serviceAddress: "300 Service Way",
        requiredSkillId: hvacSkillId,
        priority: "MEDIUM",
        plannedDurationMinutes
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.workOrder.id);
    return res.body.workOrder.id as string;
  }

  it("enforces full technician job execution workflow and keeps planned vs actual durations separate", async () => {
    const orderId = await createOrder("EX1", 60);

    // Reject starting an unassigned PLANNED order
    const startUnassigned = await request(app)
      .post(`/work-orders/${orderId}/start`)
      .set("Authorization", `Bearer ${tech1Token}`);
    expect(startUnassigned.status).toBe(409);

    // Reject completing a PLANNED order
    const completePlanned = await request(app)
      .post(`/work-orders/${orderId}/complete`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({ completionNotes: "Done", actualDurationMinutes: 45 });
    expect(completePlanned.status).toBe(409);

    // Assign to tech1
    const assignRes = await request(app)
      .post(`/work-orders/${orderId}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${workDate}T09:00:00.000Z`,
        scheduledEnd: `${workDate}T10:00:00.000Z`
      });
    expect(assignRes.status).toBe(200);

    // Tech2 cannot view or start Tech1's order
    const tech2List = await request(app)
      .get("/technician/work-orders")
      .set("Authorization", `Bearer ${tech2Token}`);
    expect(tech2List.status).toBe(200);
    expect(
      tech2List.body.workOrders.some((w: { id: string }) => w.id === orderId)
    ).toBe(false);

    const tech2Start = await request(app)
      .post(`/work-orders/${orderId}/start`)
      .set("Authorization", `Bearer ${tech2Token}`);
    expect(tech2Start.status).toBe(403);

    // Dispatcher cannot call technician portal endpoint
    const dispPortal = await request(app)
      .get("/technician/work-orders")
      .set("Authorization", `Bearer ${dispatcherToken}`);
    expect(dispPortal.status).toBe(403);

    // Tech1 sees assigned work order
    const tech1List = await request(app)
      .get("/technician/work-orders")
      .set("Authorization", `Bearer ${tech1Token}`);
    expect(tech1List.status).toBe(200);
    expect(
      tech1List.body.workOrders.some((w: { id: string }) => w.id === orderId)
    ).toBe(true);

    // Tech1 starts job -> ASSIGNED -> IN_PROGRESS + startedAt recorded
    const startRes = await request(app)
      .post(`/work-orders/${orderId}/start`)
      .set("Authorization", `Bearer ${tech1Token}`);
    expect(startRes.status).toBe(200);
    expect(startRes.body.workOrder.status).toBe("IN_PROGRESS");
    expect(startRes.body.workOrder.startedAt).toBeTruthy();

    // Dispatcher cannot reschedule once IN_PROGRESS
    const rescheduleInProgress = await request(app)
      .post(`/work-orders/${orderId}/reschedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech2Id,
        scheduledStart: `${workDate}T11:00:00.000Z`,
        scheduledEnd: `${workDate}T12:00:00.000Z`
      });
    expect(rescheduleInProgress.status).toBe(409);

    // Tech1 records progress
    const progressRes = await request(app)
      .post(`/work-orders/${orderId}/progress`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({ notes: "Isolated breaker and replacing capacitor." });
    expect(progressRes.status).toBe(200);
    expect(
      progressRes.body.workOrder.scheduleEvents.some(
        (e: { eventType: string }) => e.eventType === "PROGRESS_RECORDED"
      )
    ).toBe(true);

    // Reject completion without notes or positive actualDurationMinutes
    const missingNotes = await request(app)
      .post(`/work-orders/${orderId}/complete`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({ completionNotes: "", actualDurationMinutes: 85 });
    expect(missingNotes.status).toBe(400);

    const badDuration = await request(app)
      .post(`/work-orders/${orderId}/complete`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({ completionNotes: "Fixed unit", actualDurationMinutes: 0 });
    expect(badDuration.status).toBe(400);

    // Complete job validly
    const endTime = new Date(Date.now() + 60000).toISOString();
    const completeRes = await request(app)
      .post(`/work-orders/${orderId}/complete`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({
        completionNotes: "Replaced start capacitor and verified airflow.",
        actualDurationMinutes: 85,
        actualEndTime: endTime
      });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.workOrder.status).toBe("COMPLETED");
    expect(completeRes.body.workOrder.plannedDurationMinutes).toBe(60);
    expect(completeRes.body.workOrder.actualDurationMinutes).toBe(85);
    expect(completeRes.body.workOrder.completedAt).toBeTruthy();

    // Reject cancelling completed work
    const cancelCompleted = await request(app)
      .post(`/work-orders/${orderId}/cancel`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({ reason: "Too late" });
    expect(cancelCompleted.status).toBe(409);
  });

  it("cancels assigned work orders, releases technician capacity, and preserves history", async () => {
    const orderA = await createOrder("CA1", 60);
    const orderB = await createOrder("CA2", 60);
    const slotDate = "2027-02-11";

    const assignA = await request(app)
      .post(`/work-orders/${orderA}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${slotDate}T13:00:00.000Z`,
        scheduledEnd: `${slotDate}T14:00:00.000Z`
      });
    expect(assignA.status).toBe(200);

    // Technician cannot cancel
    const techCancel = await request(app)
      .post(`/work-orders/${orderA}/cancel`)
      .set("Authorization", `Bearer ${tech1Token}`)
      .send({});
    expect(techCancel.status).toBe(403);

    // Dispatcher cancels orderA -> capacity released
    const cancelA = await request(app)
      .post(`/work-orders/${orderA}/cancel`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({ reason: "Customer rescheduled site visit" });
    expect(cancelA.status).toBe(200);
    expect(cancelA.body.workOrder.status).toBe("CANCELLED");
    expect(
      cancelA.body.workOrder.scheduleEvents.some(
        (e: { eventType: string }) => e.eventType === "CAPACITY_RELEASED"
      )
    ).toBe(true);
    // Previous ASSIGNED event preserved
    expect(
      cancelA.body.workOrder.scheduleEvents.some(
        (e: { eventType: string }) => e.eventType === "ASSIGNED"
      )
    ).toBe(true);

    // Slot 13:00-14:00 is now free for orderB
    const assignB = await request(app)
      .post(`/work-orders/${orderB}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: tech1Id,
        scheduledStart: `${slotDate}T13:00:00.000Z`,
        scheduledEnd: `${slotDate}T14:00:00.000Z`
      });
    expect(assignB.status).toBe(200);
    expect(assignB.body.workOrder.status).toBe("ASSIGNED");
  });
});
