import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";

describe("Module 2 Scheduling Engine, Eligibility & Concurrency", () => {
  const suffix = `m2_${Date.now().toString(36).toLowerCase()}`;
  const refPrefix = `CUST-M2${Date.now().toString(36).slice(-4).toUpperCase()}`;

  const createdUserIds: string[] = [];
  const createdSkillIds: string[] = [];
  const createdTechIds: string[] = [];
  const createdOrderIds: string[] = [];

  let dispatcherToken = "";
  let dispatcherId = "";
  let hvacSkillId = "";
  let plumbingSkillId = "";
  let activeHvacTechId = "";
  let inactiveHvacTechId = "";
  let wrongSkillTechId = "";

  const targetDate = "2027-01-15";

  beforeAll(async () => {
    const passHash = await bcrypt.hash("DispSched123!", 10);
    const dispUser = await prisma.user.create({
      data: {
        name: "Module2 Dispatcher",
        email: `disp.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "DISPATCHER"
      }
    });
    createdUserIds.push(dispUser.id);
    dispatcherId = dispUser.id;

    const loginRes = await request(app).post("/auth/login").send({
      email: dispUser.email,
      password: "DispSched123!"
    });
    expect(loginRes.status).toBe(200);
    dispatcherToken = loginRes.body.token;

    const hvacSkill = await prisma.skill.create({
      data: {
        code: `HVAC_${suffix.toUpperCase()}`,
        name: `M2 HVAC ${suffix}`
      }
    });
    createdSkillIds.push(hvacSkill.id);
    hvacSkillId = hvacSkill.id;

    const plumbingSkill = await prisma.skill.create({
      data: {
        code: `PLUMB_${suffix.toUpperCase()}`,
        name: `M2 Plumbing ${suffix}`
      }
    });
    createdSkillIds.push(plumbingSkill.id);
    plumbingSkillId = plumbingSkill.id;

    const activeTech = await prisma.technician.create({
      data: {
        name: `M2 Active HVAC ${suffix}`,
        email: `active.hvac.${suffix}@fieldops.local`,
        phone: "+1-555-2001",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: {
          create: {
            startTime: "08:00",
            endTime: "17:00",
            isActive: true
          }
        }
      }
    });
    createdTechIds.push(activeTech.id);
    activeHvacTechId = activeTech.id;

    const inactiveTech = await prisma.technician.create({
      data: {
        name: `M2 Inactive HVAC ${suffix}`,
        email: `inactive.hvac.${suffix}@fieldops.local`,
        phone: "+1-555-2002",
        isActive: false,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: {
          create: {
            startTime: "08:00",
            endTime: "17:00",
            isActive: true
          }
        }
      }
    });
    createdTechIds.push(inactiveTech.id);
    inactiveHvacTechId = inactiveTech.id;

    const wrongSkillTech = await prisma.technician.create({
      data: {
        name: `M2 Plumbing Only ${suffix}`,
        email: `plumb.only.${suffix}@fieldops.local`,
        phone: "+1-555-2003",
        isActive: true,
        skills: { create: [{ skillId: plumbingSkillId }] },
        shifts: {
          create: {
            startTime: "08:00",
            endTime: "17:00",
            isActive: true
          }
        }
      }
    });
    createdTechIds.push(wrongSkillTech.id);
    wrongSkillTechId = wrongSkillTech.id;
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

  async function createOrder(tag: string, duration = 60) {
    const res = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        customerReference: `${refPrefix}${tag}`,
        jobSummary: `Module 2 test job ${tag}`,
        serviceAddress: "100 Dispatch Ln",
        requiredSkillId: hvacSkillId,
        priority: "HIGH",
        plannedDurationMinutes: duration
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.workOrder.id);
    return res.body.workOrder.id as string;
  }

  it("evaluates technician eligibility on GET /technicians?skill=&start=&end=", async () => {
    const res = await request(app)
      .get(
        `/technicians?skill=${encodeURIComponent(
          `HVAC_${suffix.toUpperCase()}`
        )}&start=${targetDate}T09:00:00.000Z&end=${targetDate}T10:00:00.000Z`
      )
      .set("Authorization", `Bearer ${dispatcherToken}`);

    expect(res.status).toBe(200);
    const activeItem = res.body.technicians.find(
      (t: { id: string }) => t.id === activeHvacTechId
    );
    const inactiveItem = res.body.technicians.find(
      (t: { id: string }) => t.id === inactiveHvacTechId
    );

    expect(activeItem.eligibility.eligible).toBe(true);
    expect(inactiveItem.eligibility.eligible).toBe(false);
    expect(inactiveItem.eligibility.reasons).toContain("Technician is inactive");
  });

  it("rejects wrong skill, inactive technician, and outside-shift assignments without partial DB writes", async () => {
    const orderId = await createOrder("A1");

    // 1. Wrong skill
    const wrongSkillRes = await request(app)
      .post(`/work-orders/${orderId}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: wrongSkillTechId,
        scheduledStart: `${targetDate}T10:00:00.000Z`,
        scheduledEnd: `${targetDate}T11:00:00.000Z`
      });
    expect(wrongSkillRes.status).toBe(409);
    expect(wrongSkillRes.body.error.details.reasons.join(" ")).toMatch(/skill/i);

    // 2. Inactive technician
    const inactiveRes = await request(app)
      .post(`/work-orders/${orderId}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: inactiveHvacTechId,
        scheduledStart: `${targetDate}T10:00:00.000Z`,
        scheduledEnd: `${targetDate}T11:00:00.000Z`
      });
    expect(inactiveRes.status).toBe(409);
    expect(inactiveRes.body.error.details.reasons).toContain("Technician is inactive");

    // 3. Outside shift (16:30 to 17:30 exceeds 17:00 end)
    const outsideShiftRes = await request(app)
      .post(`/work-orders/${orderId}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: activeHvacTechId,
        scheduledStart: `${targetDate}T16:30:00.000Z`,
        scheduledEnd: `${targetDate}T17:30:00.000Z`
      });
    expect(outsideShiftRes.status).toBe(409);
    expect(outsideShiftRes.body.error.details.reasons.join(" ")).toMatch(/Outside daily shift/i);

    // Verify NO partial assignment or status mutation occurred
    const orderAfterReject = await prisma.workOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: { assignments: true, scheduleEvents: true }
    });
    expect(orderAfterReject.status).toBe("PLANNED");
    expect(orderAfterReject.assignments).toHaveLength(0);
    expect(orderAfterReject.scheduleEvents).toHaveLength(1);
  });

  it("assigns valid slot, rejects overlaps, and allows exact boundary [start, end) slots", async () => {
    const order1 = await createOrder("B1");
    const order2 = await createOrder("B2");
    const order3 = await createOrder("B3");

    // Assign 10:00 - 11:00
    const assign1 = await request(app)
      .post(`/work-orders/${order1}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: activeHvacTechId,
        scheduledStart: `${targetDate}T10:00:00.000Z`,
        scheduledEnd: `${targetDate}T11:00:00.000Z`,
        notes: "Initial assignment"
      });
    expect(assign1.status).toBe(200);
    expect(assign1.body.workOrder.status).toBe("ASSIGNED");

    // Reject overlapping 10:30 - 11:30
    const overlapRes = await request(app)
      .post(`/work-orders/${order2}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: activeHvacTechId,
        scheduledStart: `${targetDate}T10:30:00.000Z`,
        scheduledEnd: `${targetDate}T11:30:00.000Z`
      });
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.error.details.reasons.join(" ")).toMatch(/Overlaps/i);

    // Allow exact boundary 11:00 - 12:00
    const boundaryRes = await request(app)
      .post(`/work-orders/${order3}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: activeHvacTechId,
        scheduledStart: `${targetDate}T11:00:00.000Z`,
        scheduledEnd: `${targetDate}T12:00:00.000Z`
      });
    expect(boundaryRes.status).toBe(200);
    expect(boundaryRes.body.workOrder.status).toBe("ASSIGNED");
  });

  it("reschedules an assigned work order, preserves history, and blocks rescheduling IN_PROGRESS work", async () => {
    const orderId = await createOrder("C1");

    const assignRes = await request(app)
      .post(`/work-orders/${orderId}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: activeHvacTechId,
        scheduledStart: `${targetDate}T13:00:00.000Z`,
        scheduledEnd: `${targetDate}T14:00:00.000Z`
      });
    expect(assignRes.status).toBe(200);

    const rescheduleRes = await request(app)
      .post(`/work-orders/${orderId}/reschedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        scheduledStart: `${targetDate}T14:00:00.000Z`,
        scheduledEnd: `${targetDate}T15:30:00.000Z`,
        notes: "Shifted to afternoon window"
      });
    expect(rescheduleRes.status).toBe(200);

    const scheduleView = await request(app)
      .get(`/work-orders/${orderId}/schedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`);
    expect(scheduleView.status).toBe(200);
    expect(scheduleView.body.assignments).toHaveLength(2);
    expect(
      scheduleView.body.assignments.some(
        (a: { status: string }) => a.status === "RESCHEDULED"
      )
    ).toBe(true);
    expect(scheduleView.body.activeAssignment.scheduledStart).toBe(
      `${targetDate}T14:00:00.000Z`
    );

    const eventsRes = await request(app)
      .get(`/schedule-events?workOrderId=${orderId}`)
      .set("Authorization", `Bearer ${dispatcherToken}`);
    expect(eventsRes.status).toBe(200);
    const rescheduledEvent = eventsRes.body.events.find(
      (e: { eventType: string }) => e.eventType === "RESCHEDULED"
    );
    expect(rescheduledEvent).toBeDefined();
    expect(rescheduledEvent.actor.id).toBe(dispatcherId);
    expect(rescheduledEvent.metadata.previousSchedule.scheduledStart).toBe(
      `${targetDate}T13:00:00.000Z`
    );
    expect(rescheduledEvent.metadata.newSchedule.scheduledStart).toBe(
      `${targetDate}T14:00:00.000Z`
    );

    // Block rescheduling once work starts
    await prisma.workOrder.update({
      where: { id: orderId },
      data: { status: "IN_PROGRESS" }
    });
    const blockedReschedule = await request(app)
      .post(`/work-orders/${orderId}/reschedule`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        scheduledStart: `${targetDate}T15:30:00.000Z`,
        scheduledEnd: `${targetDate}T16:30:00.000Z`
      });
    expect(blockedReschedule.status).toBe(409);
  });

  it("protects against simultaneous overlapping assignment requests with transactions & locks", async () => {
    const raceOrder1 = await createOrder("R1");
    const raceOrder2 = await createOrder("R2");
    const raceDate = "2027-01-16";

    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/work-orders/${raceOrder1}/assign`)
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          technicianId: activeHvacTechId,
          scheduledStart: `${raceDate}T09:00:00.000Z`,
          scheduledEnd: `${raceDate}T10:30:00.000Z`
        }),
      request(app)
        .post(`/work-orders/${raceOrder2}/assign`)
        .set("Authorization", `Bearer ${dispatcherToken}`)
        .send({
          technicianId: activeHvacTechId,
          scheduledStart: `${raceDate}T09:30:00.000Z`,
          scheduledEnd: `${raceDate}T11:00:00.000Z`
        })
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const persistedActive = await prisma.scheduleAssignment.findMany({
      where: {
        technicianId: activeHvacTechId,
        workOrderId: { in: [raceOrder1, raceOrder2] },
        status: "SCHEDULED"
      }
    });
    expect(persistedActive).toHaveLength(1);

    const loserId = res1.status === 409 ? raceOrder1 : raceOrder2;
    const loserOrder = await prisma.workOrder.findUniqueOrThrow({
      where: { id: loserId },
      include: { assignments: true }
    });
    expect(loserOrder.status).toBe("PLANNED");
    expect(loserOrder.assignments).toHaveLength(0);
  });
});
