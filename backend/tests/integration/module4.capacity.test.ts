import bcrypt from "bcryptjs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";

describe("Module 4 Capacity Board, Workload & Unassigned Explanations", () => {
  const suffix = `m4_${Date.now().toString(36).toLowerCase()}`;
  const refPrefix = `CUST-M4${Date.now().toString(36).slice(-4).toUpperCase()}`;

  const createdUserIds: string[] = [];
  const createdSkillIds: string[] = [];
  const createdTechIds: string[] = [];
  const createdOrderIds: string[] = [];

  let dispatcherToken = "";
  let managerToken = "";
  let techToken = "";
  let hvacSkillId = "";
  let rareSkillId = "";
  let shortShiftSkillId = "";
  let hvacTechId = "";
  let shortTechId = "";
  let inactiveTechId = "";

  const targetDate = "2027-03-15";

  beforeAll(async () => {
    const passHash = await bcrypt.hash("Pass1234!", 10);

    const dispUser = await prisma.user.create({
      data: {
        name: "M4 Dispatcher",
        email: `disp.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "DISPATCHER"
      }
    });
    createdUserIds.push(dispUser.id);

    const mgrUser = await prisma.user.create({
      data: {
        name: "M4 Manager",
        email: `mgr.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "MANAGER"
      }
    });
    createdUserIds.push(mgrUser.id);

    const techUser = await prisma.user.create({
      data: {
        name: "M4 Tech",
        email: `tech.${suffix}@fieldops.local`,
        passwordHash: passHash,
        role: "TECHNICIAN"
      }
    });
    createdUserIds.push(techUser.id);

    const hvacSkill = await prisma.skill.create({
      data: {
        code: `M4HVAC_${suffix.toUpperCase()}`,
        name: `M4 HVAC ${suffix}`
      }
    });
    createdSkillIds.push(hvacSkill.id);
    hvacSkillId = hvacSkill.id;

    const rareSkill = await prisma.skill.create({
      data: {
        code: `M4RARE_${suffix.toUpperCase()}`,
        name: `M4 Rare ${suffix}`
      }
    });
    createdSkillIds.push(rareSkill.id);
    rareSkillId = rareSkill.id;

    const shortSkill = await prisma.skill.create({
      data: {
        code: `M4SHORT_${suffix.toUpperCase()}`,
        name: `M4 Short ${suffix}`
      }
    });
    createdSkillIds.push(shortSkill.id);
    shortShiftSkillId = shortSkill.id;

    // 8-hour shift (480 min): 08:00 - 16:00
    const hvacTech = await prisma.technician.create({
      data: {
        userId: techUser.id,
        name: `M4 HVAC Tech ${suffix}`,
        email: `hvac.${suffix}@fieldops.local`,
        phone: "+1-555-4001",
        isActive: true,
        skills: { create: [{ skillId: hvacSkillId }] },
        shifts: { create: { startTime: "08:00", endTime: "16:00", isActive: true } }
      }
    });
    createdTechIds.push(hvacTech.id);
    hvacTechId = hvacTech.id;

    // 2-hour shift (120 min): 09:00 - 11:00
    const shortTech = await prisma.technician.create({
      data: {
        name: `M4 Short Shift Tech ${suffix}`,
        email: `short.${suffix}@fieldops.local`,
        phone: "+1-555-4002",
        isActive: true,
        skills: { create: [{ skillId: shortShiftSkillId }] },
        shifts: { create: { startTime: "09:00", endTime: "11:00", isActive: true } }
      }
    });
    createdTechIds.push(shortTech.id);
    shortTechId = shortTech.id;

    // Inactive tech with rare skill
    const inactiveTech = await prisma.technician.create({
      data: {
        name: `M4 Inactive Rare ${suffix}`,
        email: `inactive.${suffix}@fieldops.local`,
        phone: "+1-555-4003",
        isActive: false,
        skills: { create: [{ skillId: rareSkillId }] },
        shifts: { create: { startTime: "08:00", endTime: "17:00", isActive: true } }
      }
    });
    createdTechIds.push(inactiveTech.id);
    inactiveTechId = inactiveTech.id;

    const lDisp = await request(app)
      .post("/auth/login")
      .send({ email: dispUser.email, password: "Pass1234!" });
    dispatcherToken = lDisp.body.token;

    const lMgr = await request(app)
      .post("/auth/login")
      .send({ email: mgrUser.email, password: "Pass1234!" });
    managerToken = lMgr.body.token;

    const lTech = await request(app)
      .post("/auth/login")
      .send({ email: techUser.email, password: "Pass1234!" });
    techToken = lTech.body.token;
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

  async function createOrder(
    tag: string,
    skillId: string,
    plannedDurationMinutes = 60
  ) {
    const res = await request(app)
      .post("/work-orders")
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        customerReference: `${refPrefix}${tag}`,
        jobSummary: `Capacity test job ${tag}`,
        serviceAddress: "400 Capacity Rd",
        requiredSkillId: skillId,
        priority: "HIGH",
        plannedDurationMinutes
      });
    expect(res.status).toBe(201);
    createdOrderIds.push(res.body.workOrder.id);
    return res.body.workOrder.id as string;
  }

  it("computes workload, free time, filters, cancellation capacity release, and unassigned explanations", async () => {
    // 1. Assigned & Completed job: 08:00-10:00 (120m planned), actual recorded = 150m
    const completedOrder = await createOrder("W1", hvacSkillId, 120);
    await request(app)
      .post(`/work-orders/${completedOrder}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${targetDate}T08:00:00.000Z`,
        scheduledEnd: `${targetDate}T10:00:00.000Z`
      });
    await request(app)
      .post(`/work-orders/${completedOrder}/start`)
      .set("Authorization", `Bearer ${techToken}`);
    await request(app)
      .post(`/work-orders/${completedOrder}/complete`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({
        completionNotes: "Completed full inspection",
        actualDurationMinutes: 150
      });

    // 2. Assigned job: 12:00-14:00 (120m planned)
    const activeOrder = await createOrder("W2", hvacSkillId, 120);
    await request(app)
      .post(`/work-orders/${activeOrder}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${targetDate}T12:00:00.000Z`,
        scheduledEnd: `${targetDate}T14:00:00.000Z`
      });

    // 3. Assigned then cancelled job: 14:00-16:00 (120m) -> must NOT count after cancel!
    const cancelledOrder = await createOrder("W3", hvacSkillId, 120);
    await request(app)
      .post(`/work-orders/${cancelledOrder}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: hvacTechId,
        scheduledStart: `${targetDate}T14:00:00.000Z`,
        scheduledEnd: `${targetDate}T16:00:00.000Z`
      });
    await request(app)
      .post(`/work-orders/${cancelledOrder}/cancel`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({ reason: "Free up afternoon slot" });

    // Check GET /workload?date=
    const workloadRes = await request(app)
      .get(`/workload?date=${targetDate}`)
      .set("Authorization", `Bearer ${managerToken}`);
    expect(workloadRes.status).toBe(200);

    const hvacWorkload = workloadRes.body.technicians.find(
      (t: { technicianId: string }) => t.technicianId === hvacTechId
    );
    expect(hvacWorkload.shiftDurationMinutes).toBe(480);
    expect(hvacWorkload.totalPlannedAssignmentMinutes).toBe(240); // 120 + 120 (cancelled excluded)
    expect(hvacWorkload.availableMinutes).toBe(240);
    expect(hvacWorkload.utilizationPercentage).toBe(50);
    expect(hvacWorkload.assignmentCount).toBe(2);
    expect(hvacWorkload.actualRecordedMinutes).toBe(150); // separate from planned!

    // Check GET /capacity-board filters (date, skill, status)
    const boardFiltered = await request(app)
      .get(
        `/capacity-board?date=${targetDate}&skill=${encodeURIComponent(
          `M4HVAC_${suffix.toUpperCase()}`
        )}&status=ASSIGNED`
      )
      .set("Authorization", `Bearer ${managerToken}`);
    expect(boardFiltered.status).toBe(200);
    expect(boardFiltered.body.technicians).toHaveLength(1);
    const boardRow = boardFiltered.body.technicians[0];
    // Free slots: 10:00-12:00 (120m) and 14:00-16:00 (120m, released by cancel!)
    expect(boardRow.freeSlots).toHaveLength(2);
    expect(boardRow.freeSlots[0].durationMinutes).toBe(120);
    expect(boardRow.freeSlots[1].durationMinutes).toBe(120);
    // Filtered status=ASSIGNED displays only W2
    expect(boardRow.assignments).toHaveLength(1);
    expect(boardRow.assignments[0].workOrderId).toBe(activeOrder);

    // Check inactive tech appears only when isActive=false or unfiltered
    const inactiveBoard = await request(app)
      .get(`/capacity-board?date=${targetDate}&isActive=false`)
      .set("Authorization", `Bearer ${managerToken}`);
    expect(
      inactiveBoard.body.technicians.some(
        (t: { technicianId: string }) => t.technicianId === inactiveTechId
      )
    ).toBe(true);

    // 4. Unassigned work order qualification explanations
    // (a) No active tech with rare skill (only inactive tech has it)
    const noSkillOrder = await createOrder("U1", rareSkillId, 60);
    // (b) Insufficient shift coverage (shortTech shift is 120m, order needs 180m)
    const noShiftOrder = await createOrder("U2", shortShiftSkillId, 180);
    // (c) All qualified techs have conflict: occupy shortTech 09:00-11:00 then ask for 60m
    const blockerOrder = await createOrder("U3B", shortShiftSkillId, 120);
    await request(app)
      .post(`/work-orders/${blockerOrder}/assign`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({
        technicianId: shortTechId,
        scheduledStart: `${targetDate}T09:00:00.000Z`,
        scheduledEnd: `${targetDate}T11:00:00.000Z`
      });
    const conflictOrder = await createOrder("U3", shortShiftSkillId, 60);

    const unassignedRes = await request(app)
      .get(`/work-orders/unassigned?date=${targetDate}`)
      .set("Authorization", `Bearer ${managerToken}`);
    expect(unassignedRes.status).toBe(200);

    const findOrder = (id: string) =>
      unassignedRes.body.workOrders.find((w: { id: string }) => w.id === id);

    expect(findOrder(noSkillOrder).qualification.reasonCode).toBe(
      "NO_ACTIVE_TECH_WITH_SKILL"
    );
    expect(findOrder(noShiftOrder).qualification.reasonCode).toBe(
      "INSUFFICIENT_SHIFT_COVERAGE"
    );
    expect(findOrder(conflictOrder).qualification.reasonCode).toBe(
      "ALL_QUALIFIED_CONFLICT"
    );

    // Cancel blockerOrder -> conflictOrder becomes READY_TO_SCHEDULE
    await request(app)
      .post(`/work-orders/${blockerOrder}/cancel`)
      .set("Authorization", `Bearer ${dispatcherToken}`)
      .send({});

    const unassignedAfterCancel = await request(app)
      .get(`/work-orders/unassigned?date=${targetDate}`)
      .set("Authorization", `Bearer ${managerToken}`);
    const refreshedConflict = unassignedAfterCancel.body.workOrders.find(
      (w: { id: string }) => w.id === conflictOrder
    );
    expect(refreshedConflict.qualification.reasonCode).toBe("READY_TO_SCHEDULE");
    expect(refreshedConflict.qualification.eligibleTechnicianCount).toBe(1);
  });
});
