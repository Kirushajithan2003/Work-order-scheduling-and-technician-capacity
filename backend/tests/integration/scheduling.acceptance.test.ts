import http from "node:http";
import type { AddressInfo } from "node:net";
import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";

describe("SE-04 Scheduling Acceptance Suite (TC01–TC10)", () => {
  const suffix = `tc_${Date.now().toString(36).toLowerCase()}`;
  const refPrefix = `CUST-TC${Date.now().toString(36).slice(-4).toUpperCase()}`;

  const createdUserIds: string[] = [];
  const createdSkillIds: string[] = [];
  const createdTechIds: string[] = [];
  const createdOrderIds: string[] = [];

  let dispatcherToken = "";
  let managerToken = "";
  let techHvacToken = "";
  let techPlumbingToken = "";

  let hvacSkillId = "";
  let plumbingSkillId = "";

  let hvacTechId = "";
  let hvacTech2Id = "";
  let plumbingTechId = "";

  let server: http.Server;
  let baseUrl = "";

  beforeAll(async () => {
    const passHash = await bcrypt.hash("AcceptEvidence123!", 10);

    const dispUser = await prisma.user.create({
      data: {
        name: "Acceptance Dispatcher",
        email: `disp.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "DISPATCHER"
      }
    });
    const mgrUser = await prisma.user.create({
      data: {
        name: "Acceptance Manager",
        email: `mgr.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "MANAGER"
      }
    });
    const techUser1 = await prisma.user.create({
      data: {
        name: "Acceptance HVAC Tech",
        email: `tech1.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    const techUser2 = await prisma.user.create({
      data: {
        name: "Acceptance Plumbing Tech",
        email: `tech2.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(dispUser.id, mgrUser.id, techUser1.id, techUser2.id);

    const hvacSkill = await prisma.skill.create({
      data: {
        code: `TCHVAC_${suffix.toUpperCase()}`,
        name: `TC HVAC ${suffix}`
      }
    });
    const plumbingSkill = await prisma.skill.create({
      data: {
        code: `TCPLMB_${suffix.toUpperCase()}`,
        name: `TC Plumbing ${suffix}`
      }
    });
    createdSkillIds.push(hvacSkill.id, plumbingSkill.id);
    hvacSkillId = hvacSkill.id;
    plumbingSkillId = plumbingSkill.id;

    const hvacTech = await prisma.technician.create({
      data: {
        userId: techUser1.id,
        name: `TC Alex HVAC ${suffix}`,
        email: `alex.hvac.${suffix}@fieldops.local`,
        phone: "+1-555-7101",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: { create: { startTime: "09:00", endTime: "17:00", isActive: true } }
      }
    });
    const hvacTech2 = await prisma.technician.create({
      data: {
        name: `TC Dana HVAC ${suffix}`,
        email: `dana.hvac.${suffix}@fieldops.local`,
        phone: "+1-555-7102",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: { create: { startTime: "09:00", endTime: "17:00", isActive: true } }
      }
    });
    const plumbingTech = await prisma.technician.create({
      data: {
        userId: techUser2.id,
        name: `TC Morgan Plumbing ${suffix}`,
        email: `morgan.plumbing.${suffix}@fieldops.local`,
        phone: "+1-555-7103",
        isActive: true,
        skills: { create: [{ skillId: plumbingSkillId }] },
        shifts: { create: { startTime: "09:00", endTime: "17:00", isActive: true } }
      }
    });
    createdTechIds.push(hvacTech.id, hvacTech2.id, plumbingTech.id);
    hvacTechId = hvacTech.id;
    hvacTech2Id = hvacTech2.id;
    plumbingTechId = plumbingTech.id;

    const [lDisp, lMgr, lT1, lT2] = await Promise.all([
      request(app).post("/auth/login").send({ email: dispUser.email, password: "AcceptEvidence123!" }),
      request(app).post("/auth/login").send({ email: mgrUser.email, password: "AcceptEvidence123!" }),
      request(app).post("/auth/login").send({ email: techUser1.email, password: "AcceptEvidence123!" }),
      request(app).post("/auth/login").send({ email: techUser2.email, password: "AcceptEvidence123!" })
    ]);
    dispatcherToken = lDisp.body.token;
    managerToken = lMgr.body.token;
    techHvacToken = lT1.body.token;
    techPlumbingToken = lT2.body.token;

    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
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

  async function createOrder(tag: string, skillId = hvacSkillId, durationMinutes = 60) {
    const res = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        customerReference: `${refPrefix}${tag}`,
        jobSummary: `Acceptance order ${tag}`,
        serviceAddress: "700 Verification Way",
        requiredSkillId: skillId,
        priority: "HIGH",
        plannedDurationMinutes: durationMinutes
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.workOrder.id);
    return res.body.workOrder.id as string;
  }

  async function snapshotOrderDbState(workOrderId: string) {
    const order = await prisma.workOrder.findUniqueOrThrow({
      where: { id: workOrderId },
      include: {
        assignments: { orderBy: { createdAt: "asc" } },
        scheduleEvents: { orderBy: { createdAt: "asc" } }
      }
    });
    return {
      status: order.status,
      version: order.version,
      actualDurationMinutes: order.actualDurationMinutes,
      completionNotes: order.completionNotes,
      startedAt: order.startedAt,
      completedAt: order.completedAt,
      cancelledAt: order.cancelledAt,
      assignmentCount: order.assignments.length,
      assignmentStatuses: order.assignments.map((a) => `${a.technicianId}:${a.status}`),
      eventCount: order.scheduleEvents.length,
      eventTypes: order.scheduleEvents.map((e) => e.eventType)
    };
  }

  it("TC01: Two simultaneous overlapping assignments for the same technician", async () => {
    const wo1 = await createOrder("01A", hvacSkillId, 60);
    const wo2 = await createOrder("01B", hvacSkillId, 60);
    const raceDate = "2027-07-01";

    // Fire two independent HTTP socket requests concurrently over the live loopback server
    const [resp1, resp2] = await Promise.all([
      fetch(`${baseUrl}/work-orders/${wo1}/assign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${dispatcherToken}`
        },
        body: JSON.stringify({
          technicianId: hvacTechId,
          scheduledStart: `${raceDate}T10:00:00.000Z`,
          scheduledEnd: `${raceDate}T11:00:00.000Z`
        })
      }),
      fetch(`${baseUrl}/work-orders/${wo2}/assign`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${dispatcherToken}`
        },
        body: JSON.stringify({
          technicianId: hvacTechId,
          scheduledStart: `${raceDate}T10:30:00.000Z`,
          scheduledEnd: `${raceDate}T11:30:00.000Z`
        })
      })
    ]);

    const sortedStatuses = [resp1.status, resp2.status].sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([200, 409]);

    const body1 = await resp1.json();
    const body2 = await resp2.json();
    const conflictBody = resp1.status === 409 ? body1 : body2;
    expect(conflictBody.error.code).toBe("SCHEDULING_CONFLICT");

    const winnerId = resp1.status === 200 ? wo1 : wo2;
    const loserId = resp1.status === 409 ? wo1 : wo2;

    const winnerState = await snapshotOrderDbState(winnerId);
    const loserState = await snapshotOrderDbState(loserId);

    expect(winnerState.status).toBe("ASSIGNED");
    expect(winnerState.assignmentCount).toBe(1);
    expect(winnerState.eventTypes).toEqual(["WORK_ORDER_CREATED", "ASSIGNED"]);

    expect(loserState.status).toBe("PLANNED");
    expect(loserState.version).toBe(1);
    expect(loserState.assignmentCount).toBe(0);
    expect(loserState.eventTypes).toEqual(["WORK_ORDER_CREATED"]);
  });

  it("TC02: Back-to-back assignments where end equals next start", async () => {
    const wo1 = await createOrder("02A", hvacSkillId, 60);
    const wo2 = await createOrder("02B", hvacSkillId, 60);
    const day = "2027-07-02";

    const r1 = await request(app)
      .post(`/work-orders/${wo1}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T10:00:00.000Z`,
        scheduledEnd: `${day}T11:00:00.000Z`
      });
    expect(r1.status).toBe(200);

    const r2 = await request(app)
      .post(`/work-orders/${wo2}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T11:00:00.000Z`,
        scheduledEnd: `${day}T12:00:00.000Z`
      });
    expect(r2.status).toBe(200);

    const assignments = await prisma.scheduleAssignment.findMany({
      where: {
        technicianId: hvacTechId,
        workOrderId: { in: [wo1, wo2] },
        status: "SCHEDULED"
      },
      orderBy: { scheduledStart: "asc" }
    });
    expect(assignments).toHaveLength(2);
    expect(assignments[0].scheduledEnd.toISOString()).toBe(`${day}T11:00:00.000Z`);
    expect(assignments[1].scheduledStart.toISOString()).toBe(`${day}T11:00:00.000Z`);
  });

  it("TC03: Assignment outside technician shift", async () => {
    const wo = await createOrder("03A", hvacSkillId, 60);
    const day = "2027-07-03";
    const before = await snapshotOrderDbState(wo);

    const res = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T16:30:00.000Z`,
        scheduledEnd: `${day}T17:30:00.000Z`
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SCHEDULING_CONFLICT");
    expect(res.body.error.details.reasons.join(" ")).toMatch(/Outside daily shift/i);

    const after = await snapshotOrderDbState(wo);
    expect(after).toEqual(before);
  });

  it("TC04: Technician without required skill", async () => {
    const wo = await createOrder("04A", hvacSkillId, 60);
    const day = "2027-07-04";
    const before = await snapshotOrderDbState(wo);

    const res = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: plumbingTechId,
        scheduledStart: `${day}T10:00:00.000Z`,
        scheduledEnd: `${day}T11:00:00.000Z`
      });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SCHEDULING_CONFLICT");
    expect(res.body.error.details.reasons.join(" ")).toMatch(/Missing required skill/i);

    const after = await snapshotOrderDbState(wo);
    expect(after).toEqual(before);
  });

  it("TC05: Cancellation releases capacity", async () => {
    const wo1 = await createOrder("05A", hvacSkillId, 60);
    const wo2 = await createOrder("05B", hvacSkillId, 60);
    const day = "2027-07-05";

    const assign1 = await request(app)
      .post(`/work-orders/${wo1}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T10:00:00.000Z`,
        scheduledEnd: `${day}T11:00:00.000Z`
      });
    expect(assign1.status).toBe(200);

    const loadBefore = await request(app)
      .get(`/workload?date=${day}`)
      .set("Authorization", `Bearer ${managerToken}`);
    expect(
      loadBefore.body.technicians.find((t: { technicianId: string }) => t.technicianId === hvacTechId)
        .totalPlannedAssignmentMinutes
    ).toBe(60);

    const cancelRes = await request(app)
      .post(`/work-orders/${wo1}/cancel`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({ reason: "Site postponed" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.workOrder.status).toBe("CANCELLED");

    const cancelledState = await snapshotOrderDbState(wo1);
    expect(cancelledState.assignmentStatuses).toEqual([`${hvacTechId}:CANCELLED`]);
    expect(cancelledState.eventTypes).toEqual([
      "WORK_ORDER_CREATED",
      "ASSIGNED",
      "CANCELLED",
      "CAPACITY_RELEASED"
    ]);

    const loadAfter = await request(app)
      .get(`/workload?date=${day}`)
      .set("Authorization", `Bearer ${managerToken}`);
    const techLoad = loadAfter.body.technicians.find(
      (t: { technicianId: string }) => t.technicianId === hvacTechId
    );
    expect(techLoad.totalPlannedAssignmentMinutes).toBe(0);
    expect(techLoad.availableMinutes).toBe(480);

    const assignReclaimed = await request(app)
      .post(`/work-orders/${wo2}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T10:00:00.000Z`,
        scheduledEnd: `${day}T11:00:00.000Z`
      });
    expect(assignReclaimed.status).toBe(200);
  });

  it("TC06: Completion preserves actual duration", async () => {
    const wo = await createOrder("06A", hvacSkillId, 60);
    const day = "2027-07-06";

    await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T09:00:00.000Z`,
        scheduledEnd: `${day}T10:00:00.000Z`
      });

    const startRes = await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${techHvacToken}`);
    expect(startRes.status).toBe(200);

    const completeRes = await request(app)
      .post(`/work-orders/${wo}/complete`)
      .set("Authorization", `Bearer ${techHvacToken}`)
      .send({
        completionNotes: "Replaced pressure sensor and balanced airflow.",
        actualDurationMinutes: 85
      });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.workOrder.status).toBe("COMPLETED");
    expect(completeRes.body.workOrder.plannedDurationMinutes).toBe(60);
    expect(completeRes.body.workOrder.actualDurationMinutes).toBe(85);
    expect(completeRes.body.workOrder.startedAt).toBeTruthy();
    expect(completeRes.body.workOrder.completedAt).toBeTruthy();

    const dbState = await snapshotOrderDbState(wo);
    expect(dbState.status).toBe("COMPLETED");
    expect(dbState.actualDurationMinutes).toBe(85);
    expect(dbState.assignmentStatuses).toEqual([`${hvacTechId}:COMPLETED`]);
  });

  it("TC07: Completion without notes is rejected", async () => {
    const wo = await createOrder("07A", hvacSkillId, 45);
    const day = "2027-07-07";

    await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T09:00:00.000Z`,
        scheduledEnd: `${day}T09:45:00.000Z`
      });
    await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${techHvacToken}`);

    const before = await snapshotOrderDbState(wo);

    const missingField = await request(app)
      .post(`/work-orders/${wo}/complete`)
      .set("Authorization", `Bearer ${techHvacToken}`)
      .send({ actualDurationMinutes: 50 });
    expect(missingField.status).toBe(400);
    expect(missingField.body.error.code).toBe("VALIDATION_ERROR");

    const whitespaceNotes = await request(app)
      .post(`/work-orders/${wo}/complete`)
      .set("Authorization", `Bearer ${techHvacToken}`)
      .send({ completionNotes: "   ", actualDurationMinutes: 50 });
    expect(whitespaceNotes.status).toBe(400);

    const after = await snapshotOrderDbState(wo);
    expect(after).toEqual(before);
  });

  it("TC08: In-progress assignment cannot be freely reassigned", async () => {
    const wo = await createOrder("08A", hvacSkillId, 60);
    const day = "2027-07-08";

    await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T10:00:00.000Z`,
        scheduledEnd: `${day}T11:00:00.000Z`
      });
    await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${techHvacToken}`);

    const before = await snapshotOrderDbState(wo);

    const reassignRes = await request(app)
      .post(`/work-orders/${wo}/reschedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTech2Id,
        scheduledStart: `${day}T13:00:00.000Z`,
        scheduledEnd: `${day}T14:00:00.000Z`
      });
    expect(reassignRes.status).toBe(409);
    expect(reassignRes.body.error.code).toBe("INVALID_STATUS_TRANSITION");

    const duplicateAssignRes = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTech2Id,
        scheduledStart: `${day}T13:00:00.000Z`,
        scheduledEnd: `${day}T14:00:00.000Z`
      });
    expect(duplicateAssignRes.status).toBe(409);

    const after = await snapshotOrderDbState(wo);
    expect(after).toEqual(before);
  });

  it("TC09: Unauthorized API request is rejected", async () => {
    const wo = await createOrder("09A", hvacSkillId, 60);
    const day = "2027-07-09";
    const beforePlanned = await snapshotOrderDbState(wo);

    // 1. Missing JWT -> 401
    const unauth = await request(app).get("/workload");
    expect(unauth.status).toBe(401);

    // 2. Technician cannot create work orders, assign, or view workload -> 403
    const techCreate = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${techHvacToken}`)
      .send({
        customerReference: `${refPrefix}NO99`,
        jobSummary: "Unauthorized create",
        serviceAddress: "123 Block St",
        requiredSkillId: hvacSkillId,
        priority: "LOW",
        plannedDurationMinutes: 30
      });
    expect(techCreate.status).toBe(403);

    const techAssign = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${techHvacToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T09:00:00.000Z`,
        scheduledEnd: `${day}T10:00:00.000Z`
      });
    expect(techAssign.status).toBe(403);

    const techWorkload = await request(app)
      .get(`/workload?date=${day}`)
      .set("Authorization", `Bearer ${techHvacToken}`);
    expect(techWorkload.status).toBe(403);

    // 3. Manager cannot create/assign/cancel work orders -> 403
    const mgrAssign = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${managerToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T09:00:00.000Z`,
        scheduledEnd: `${day}T10:00:00.000Z`
      });
    expect(mgrAssign.status).toBe(403);

    expect(await snapshotOrderDbState(wo)).toEqual(beforePlanned);

    // 4. Assign to HVAC tech; verify dispatcher & unrelated plumbing tech cannot start it -> 403
    const assignOk = await request(app)
      .post(`/work-orders/${wo}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T09:00:00.000Z`,
        scheduledEnd: `${day}T10:00:00.000Z`
      });
    expect(assignOk.status).toBe(200);
    const beforeAssigned = await snapshotOrderDbState(wo);

    const dispStart = await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${dispatcherToken}`);
    expect(dispStart.status).toBe(403);

    const wrongTechStart = await request(app)
      .post(`/work-orders/${wo}/start`)
      .set("Authorization", `Bearer ${techPlumbingToken}`);
    expect(wrongTechStart.status).toBe(403);

    const wrongTechView = await request(app)
      .get(`/work-orders/${wo}`)
      .set("Authorization", `Bearer ${techPlumbingToken}`);
    expect(wrongTechView.status).toBe(403);

    expect(await snapshotOrderDbState(wo)).toEqual(beforeAssigned);
  });

  it("TC10: Rejected mutation leaves no partial database changes", async () => {
    const wo1 = await createOrder("10A", hvacSkillId, 60);
    const wo2 = await createOrder("10B", hvacSkillId, 60);
    const day = "2027-07-10";

    // Assign wo1 at 10:00-11:00 and wo2 at 12:00-13:00
    await request(app)
      .post(`/work-orders/${wo1}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T10:00:00.000Z`,
        scheduledEnd: `${day}T11:00:00.000Z`
      });
    await request(app)
      .post(`/work-orders/${wo2}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T12:00:00.000Z`,
        scheduledEnd: `${day}T13:00:00.000Z`
      });

    const wo2Before = await snapshotOrderDbState(wo2);
    const totalTechAssignmentsBefore = await prisma.scheduleAssignment.count({
      where: { technicianId: hvacTechId }
    });
    const totalEventsBefore = await prisma.scheduleEvent.count({
      where: { workOrderId: wo2 }
    });

    // Reject reschedule of wo2 into occupied 10:30-11:30 slot (also tests RESCHEDULED update + CREATE rollback)
    const conflictResched = await request(app)
      .post(`/work-orders/${wo2}/reschedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${day}T10:30:00.000Z`,
        scheduledEnd: `${day}T11:30:00.000Z`
      });
    expect(conflictResched.status).toBe(409);

    expect(await snapshotOrderDbState(wo2)).toEqual(wo2Before);
    expect(
      await prisma.scheduleAssignment.count({ where: { technicianId: hvacTechId } })
    ).toBe(totalTechAssignmentsBefore);
    expect(
      await prisma.scheduleEvent.count({ where: { workOrderId: wo2 } })
    ).toBe(totalEventsBefore);
  });
});
