import "dotenv/config";
import bcrypt from "bcryptjs";
import {
  AssignmentStatus,
  PrismaClient,
  ScheduleEventType,
  UserRole,
  WorkOrderPriority,
  WorkOrderStatus
} from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const isResetMode = process.argv.includes("--reset");

  if (isResetMode && process.env.NODE_ENV === "production") {
    throw new Error("Refusing to reset database data when NODE_ENV=production.");
  }

  console.log(
    isResetMode
      ? "Resetting and reseeding Work Order Scheduling & Technician Capacity database..."
      : "Seeding Work Order Scheduling & Technician Capacity database..."
  );

  if (isResetMode) {
    await prisma.$transaction(async (tx) => {
      await tx.scheduleEvent.deleteMany();
      await tx.scheduleAssignment.deleteMany();
      await tx.workOrder.deleteMany();
      await tx.shift.deleteMany();
      await tx.technicianSkill.deleteMany();
      await tx.technician.deleteMany();
      await tx.skill.deleteMany();
      await tx.user.deleteMany();
    });
  }

  const dispatcherPasswordHash = await bcrypt.hash("Dispatcher123!", 10);
  const technicianPasswordHash = await bcrypt.hash("Technician123!", 10);
  const managerPasswordHash = await bcrypt.hash("Manager123!", 10);

  const dispatcher = await prisma.user.upsert({
    where: { email: "dispatcher@fieldops.local" },
    update: {
      name: "Alex Morgan",
      role: UserRole.DISPATCHER,
      passwordHash: dispatcherPasswordHash,
      isActive: true
    },
    create: {
      name: "Alex Morgan",
      email: "dispatcher@fieldops.local",
      role: UserRole.DISPATCHER,
      passwordHash: dispatcherPasswordHash,
      isActive: true
    }
  });

  const technicianUser = await prisma.user.upsert({
    where: { email: "technician@fieldops.local" },
    update: {
      name: "Jordan Taylor",
      role: UserRole.TECHNICIAN,
      passwordHash: technicianPasswordHash,
      isActive: true
    },
    create: {
      name: "Jordan Taylor",
      email: "technician@fieldops.local",
      role: UserRole.TECHNICIAN,
      passwordHash: technicianPasswordHash,
      isActive: true
    }
  });

  await prisma.user.upsert({
    where: { email: "manager@fieldops.local" },
    update: {
      name: "Samantha Lee",
      role: UserRole.MANAGER,
      passwordHash: managerPasswordHash,
      isActive: true
    },
    create: {
      name: "Samantha Lee",
      email: "manager@fieldops.local",
      role: UserRole.MANAGER,
      passwordHash: managerPasswordHash,
      isActive: true
    }
  });

  const skillDefs = [
    {
      code: "HVAC",
      name: "HVAC Systems",
      description: "Heating, ventilation, and rooftop air conditioning maintenance"
    },
    {
      code: "ELECTRICAL",
      name: "Commercial Electrical",
      description: "Three-phase panels, switchgear, and circuit diagnostics"
    },
    {
      code: "PLUMBING",
      name: "Plumbing & Piping",
      description: "Commercial water lines, backflow testing, and pumps"
    },
    {
      code: "SOLAR_PV",
      name: "Solar & Inverter",
      description: "Photovoltaic array inspection and inverter commissioning"
    },
    {
      code: "REFRIGERATION",
      name: "Industrial Refrigeration",
      description: "Walk-in coolers, chillers, and refrigerant loops"
    }
  ];

  const skillMap = new Map<string, string>();
  for (const def of skillDefs) {
    const skill = await prisma.skill.upsert({
      where: { code: def.code },
      update: { name: def.name, description: def.description },
      create: def
    });
    skillMap.set(def.code, skill.id);
  }

  async function ensureTechnician(params: {
    userId?: string;
    name: string;
    email: string;
    phone: string;
    isActive: boolean;
    skillCodes: string[];
    dailyShiftStart: string;
    dailyShiftEnd: string;
  }) {
    const tech = await prisma.technician.upsert({
      where: { email: params.email },
      update: {
        userId: params.userId ?? null,
        name: params.name,
        phone: params.phone,
        isActive: params.isActive
      },
      create: {
        userId: params.userId ?? null,
        name: params.name,
        email: params.email,
        phone: params.phone,
        isActive: params.isActive
      }
    });

    await prisma.technicianSkill.deleteMany({
      where: { technicianId: tech.id }
    });
    for (const code of params.skillCodes) {
      await prisma.technicianSkill.create({
        data: {
          technicianId: tech.id,
          skillId: skillMap.get(code)!
        }
      });
    }

    const existingShift = await prisma.shift.findFirst({
      where: {
        technicianId: tech.id,
        dayOfWeek: null,
        shiftDate: null
      }
    });

    if (existingShift) {
      await prisma.shift.update({
        where: { id: existingShift.id },
        data: {
          startTime: params.dailyShiftStart,
          endTime: params.dailyShiftEnd,
          isActive: true
        }
      });
    } else {
      await prisma.shift.create({
        data: {
          technicianId: tech.id,
          dayOfWeek: null,
          shiftDate: null,
          startTime: params.dailyShiftStart,
          endTime: params.dailyShiftEnd,
          isActive: true
        }
      });
    }

    return tech;
  }

  // Four fictional technicians with different skill sets and 09:00-17:00 shifts
  const jordanTech = await ensureTechnician({
    userId: technicianUser.id,
    name: "Jordan Taylor",
    email: "technician@fieldops.local",
    phone: "+1-555-0101",
    isActive: true,
    skillCodes: ["HVAC", "ELECTRICAL"],
    dailyShiftStart: "09:00",
    dailyShiftEnd: "17:00"
  });

  const elenaTech = await ensureTechnician({
    name: "Elena Rostova",
    email: "elena.rostova@fieldops.local",
    phone: "+1-555-0102",
    isActive: true,
    skillCodes: ["ELECTRICAL", "SOLAR_PV"],
    dailyShiftStart: "09:00",
    dailyShiftEnd: "17:00"
  });

  const marcusTech = await ensureTechnician({
    name: "Marcus Chen",
    email: "marcus.chen@fieldops.local",
    phone: "+1-555-0103",
    isActive: true,
    skillCodes: ["PLUMBING", "HVAC"],
    dailyShiftStart: "09:00",
    dailyShiftEnd: "17:00"
  });

  await ensureTechnician({
    name: "Priya Patel",
    email: "priya.patel@fieldops.local",
    phone: "+1-555-0104",
    isActive: false,
    skillCodes: ["REFRIGERATION"],
    dailyShiftStart: "09:00",
    dailyShiftEnd: "17:00"
  });

  const existingOrdersCount = await prisma.workOrder.count();
  if (existingOrdersCount === 0) {
    const tomorrowUtc = (hour: number, minute = 0) => {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() + 1);
      d.setUTCHours(hour, minute, 0, 0);
      return d;
    };

    // 1. Unassigned PLANNED work orders (including conflict, boundary, after-shift, and blocked-skill scenarios)
    const plannedOrders = [
      {
        customerReference: "CUST-1001",
        jobSummary: "Inspect rooftop HVAC condenser unit #3 for vibration fault",
        serviceAddress: "410 Harbor Commerce Pkwy, Suite 200",
        skillCode: "HVAC",
        priority: WorkOrderPriority.HIGH,
        plannedDurationMinutes: 90,
        note: "General unassigned HVAC work order"
      },
      {
        customerReference: "CUST-1002",
        jobSummary: "Troubleshoot tripped 200A sub-panel breaker in server wing",
        serviceAddress: "880 Meridian Tech Blvd, Bldg B",
        skillCode: "ELECTRICAL",
        priority: WorkOrderPriority.URGENT,
        plannedDurationMinutes: 120,
        note: "General unassigned Electrical work order"
      },
      {
        customerReference: "CUST-1005",
        jobSummary: "Emergency duct damper calibration (test conflicting 10:30-11:30 slot vs CUST-1003)",
        serviceAddress: "305 Northpoint Business Park",
        skillCode: "HVAC",
        priority: WorkOrderPriority.HIGH,
        plannedDurationMinutes: 60,
        note: "Conflicting 10:30-11:30 assignment demo scenario"
      },
      {
        customerReference: "CUST-1006",
        jobSummary: "Condenser coil chemical wash (test valid 11:00-12:00 boundary slot)",
        serviceAddress: "308 Northpoint Business Park",
        skillCode: "HVAC",
        priority: WorkOrderPriority.MEDIUM,
        plannedDurationMinutes: 60,
        note: "Valid 11:00-12:00 boundary assignment demo scenario"
      },
      {
        customerReference: "CUST-1007",
        jobSummary: "After-hours exhaust fan balancing (test 16:30-18:00 after-shift rejection)",
        serviceAddress: "620 Skyline Retail Plaza",
        skillCode: "HVAC",
        priority: WorkOrderPriority.LOW,
        plannedDurationMinutes: 90,
        note: "After-shift assignment rejection demo scenario"
      },
      {
        customerReference: "CUST-1008",
        jobSummary: "Walk-in freezer evaporator defrost diagnostic (no active refrigeration tech)",
        serviceAddress: "910 Coldchain Distribution Way",
        skillCode: "REFRIGERATION",
        priority: WorkOrderPriority.URGENT,
        plannedDurationMinutes: 60,
        note: "Unassigned blocked-skill demo scenario"
      }
    ];

    for (const def of plannedOrders) {
      const order = await prisma.workOrder.create({
        data: {
          customerReference: def.customerReference,
          jobSummary: def.jobSummary,
          serviceAddress: def.serviceAddress,
          requiredSkillId: skillMap.get(def.skillCode)!,
          priority: def.priority,
          status: WorkOrderStatus.PLANNED,
          plannedDurationMinutes: def.plannedDurationMinutes,
          createdById: dispatcher.id
        }
      });

      await prisma.scheduleEvent.create({
        data: {
          workOrderId: order.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.WORK_ORDER_CREATED,
          newStatus: WorkOrderStatus.PLANNED,
          notes: def.note
        }
      });
    }

    // 2. Existing 10:00-11:00 assignment tomorrow UTC for Jordan Taylor
    const slot10Start = tomorrowUtc(10, 0);
    const slot10End = tomorrowUtc(11, 0);

    const order3 = await prisma.workOrder.create({
      data: {
        customerReference: "CUST-1003",
        jobSummary: "Seasonal air handler filter replacement & airflow balancing",
        serviceAddress: "125 Westgate Medical Plaza",
        requiredSkillId: skillMap.get("HVAC")!,
        priority: WorkOrderPriority.MEDIUM,
        status: WorkOrderStatus.ASSIGNED,
        plannedDurationMinutes: 60,
        createdById: dispatcher.id
      }
    });

    const assignment3 = await prisma.scheduleAssignment.create({
      data: {
        workOrderId: order3.id,
        technicianId: jordanTech.id,
        scheduledStart: slot10Start,
        scheduledEnd: slot10End,
        status: AssignmentStatus.SCHEDULED,
        assignedById: dispatcher.id,
        notes: "Existing 10:00-11:00 UTC shift assignment"
      }
    });

    await prisma.scheduleEvent.createMany({
      data: [
        {
          workOrderId: order3.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.WORK_ORDER_CREATED,
          newStatus: WorkOrderStatus.PLANNED,
          notes: "Work order created"
        },
        {
          workOrderId: order3.id,
          assignmentId: assignment3.id,
          technicianId: jordanTech.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.ASSIGNED,
          previousStatus: WorkOrderStatus.PLANNED,
          newStatus: WorkOrderStatus.ASSIGNED,
          scheduledStart: slot10Start,
          scheduledEnd: slot10End,
          notes: "Assigned to Jordan Taylor (10:00-11:00 UTC)"
        }
      ]
    });

    // 3. Assigned work order ready for live cancellation & capacity-release demo (09:00-10:00 tomorrow UTC on Marcus Chen)
    const slot09Start = tomorrowUtc(9, 0);
    const slot09End = tomorrowUtc(10, 0);

    const order9 = await prisma.workOrder.create({
      data: {
        customerReference: "CUST-1009",
        jobSummary: "Main line backflow valve inspection (ready for cancellation & capacity-release demo)",
        serviceAddress: "215 Riverfront Industrial Park",
        requiredSkillId: skillMap.get("PLUMBING")!,
        priority: WorkOrderPriority.MEDIUM,
        status: WorkOrderStatus.ASSIGNED,
        plannedDurationMinutes: 60,
        createdById: dispatcher.id
      }
    });

    const assignment9 = await prisma.scheduleAssignment.create({
      data: {
        workOrderId: order9.id,
        technicianId: marcusTech.id,
        scheduledStart: slot09Start,
        scheduledEnd: slot09End,
        status: AssignmentStatus.SCHEDULED,
        assignedById: dispatcher.id,
        notes: "Assigned 09:00-10:00 UTC for cancellation demo"
      }
    });

    await prisma.scheduleEvent.createMany({
      data: [
        {
          workOrderId: order9.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.WORK_ORDER_CREATED,
          newStatus: WorkOrderStatus.PLANNED
        },
        {
          workOrderId: order9.id,
          assignmentId: assignment9.id,
          technicianId: marcusTech.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.ASSIGNED,
          previousStatus: WorkOrderStatus.PLANNED,
          newStatus: WorkOrderStatus.ASSIGNED,
          scheduledStart: slot09Start,
          scheduledEnd: slot09End,
          notes: "Assigned to Marcus Chen (09:00-10:00 UTC)"
        }
      ]
    });

    // 4. In-Progress work order ready for live completion demo (13:00-14:00 tomorrow UTC on Jordan Taylor)
    const slot13Start = tomorrowUtc(13, 0);
    const slot13End = tomorrowUtc(14, 0);

    const order10 = await prisma.workOrder.create({
      data: {
        customerReference: "CUST-1010",
        jobSummary: "Variable frequency drive check (in progress - ready for completion demo)",
        serviceAddress: "540 Summit Corporate Ctr",
        requiredSkillId: skillMap.get("HVAC")!,
        priority: WorkOrderPriority.HIGH,
        status: WorkOrderStatus.IN_PROGRESS,
        plannedDurationMinutes: 60,
        startedAt: new Date(),
        createdById: dispatcher.id
      }
    });

    const assignment10 = await prisma.scheduleAssignment.create({
      data: {
        workOrderId: order10.id,
        technicianId: jordanTech.id,
        scheduledStart: slot13Start,
        scheduledEnd: slot13End,
        status: AssignmentStatus.IN_PROGRESS,
        assignedById: dispatcher.id,
        notes: "In progress for completion demonstration"
      }
    });

    await prisma.scheduleEvent.createMany({
      data: [
        {
          workOrderId: order10.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.WORK_ORDER_CREATED,
          newStatus: WorkOrderStatus.PLANNED
        },
        {
          workOrderId: order10.id,
          assignmentId: assignment10.id,
          technicianId: jordanTech.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.ASSIGNED,
          previousStatus: WorkOrderStatus.PLANNED,
          newStatus: WorkOrderStatus.ASSIGNED,
          scheduledStart: slot13Start,
          scheduledEnd: slot13End
        },
        {
          workOrderId: order10.id,
          assignmentId: assignment10.id,
          technicianId: jordanTech.id,
          actorUserId: technicianUser.id,
          eventType: ScheduleEventType.WORK_STARTED,
          previousStatus: WorkOrderStatus.ASSIGNED,
          newStatus: WorkOrderStatus.IN_PROGRESS,
          scheduledStart: slot13Start,
          scheduledEnd: slot13End,
          notes: "Technician started diagnostics on site"
        },
        {
          workOrderId: order10.id,
          assignmentId: assignment10.id,
          technicianId: jordanTech.id,
          actorUserId: technicianUser.id,
          eventType: ScheduleEventType.PROGRESS_RECORDED,
          previousStatus: WorkOrderStatus.IN_PROGRESS,
          newStatus: WorkOrderStatus.IN_PROGRESS,
          notes: "Replaced input fuse; preparing final load verification"
        }
      ]
    });

    // 5. Already Cancelled work order (11:00-12:00 tomorrow UTC on Elena Rostova) showing released capacity & audit trail
    const slot11Start = tomorrowUtc(11, 0);
    const slot11End = tomorrowUtc(12, 0);

    const order11 = await prisma.workOrder.create({
      data: {
        customerReference: "CUST-1011",
        jobSummary: "Solar inverter telemetry check (cancelled sample with released capacity)",
        serviceAddress: "700 Sunridge Tech Campus",
        requiredSkillId: skillMap.get("SOLAR_PV")!,
        priority: WorkOrderPriority.LOW,
        status: WorkOrderStatus.CANCELLED,
        plannedDurationMinutes: 60,
        cancelledAt: new Date(),
        createdById: dispatcher.id
      }
    });

    const assignment11 = await prisma.scheduleAssignment.create({
      data: {
        workOrderId: order11.id,
        technicianId: elenaTech.id,
        scheduledStart: slot11Start,
        scheduledEnd: slot11End,
        status: AssignmentStatus.CANCELLED,
        assignedById: dispatcher.id,
        notes: "Cancelled prior to service window"
      }
    });

    await prisma.scheduleEvent.createMany({
      data: [
        {
          workOrderId: order11.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.WORK_ORDER_CREATED,
          newStatus: WorkOrderStatus.PLANNED
        },
        {
          workOrderId: order11.id,
          assignmentId: assignment11.id,
          technicianId: elenaTech.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.ASSIGNED,
          previousStatus: WorkOrderStatus.PLANNED,
          newStatus: WorkOrderStatus.ASSIGNED,
          scheduledStart: slot11Start,
          scheduledEnd: slot11End
        },
        {
          workOrderId: order11.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.CANCELLED,
          previousStatus: WorkOrderStatus.ASSIGNED,
          newStatus: WorkOrderStatus.CANCELLED,
          notes: "Customer deferred solar telemetry check"
        },
        {
          workOrderId: order11.id,
          assignmentId: assignment11.id,
          technicianId: elenaTech.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.CAPACITY_RELEASED,
          previousStatus: AssignmentStatus.SCHEDULED,
          newStatus: AssignmentStatus.CANCELLED,
          scheduledStart: slot11Start,
          scheduledEnd: slot11End,
          notes: "Released 11:00-12:00 UTC capacity for Elena Rostova"
        }
      ]
    });

    // 6. Completed work order preserving separate planned vs actual duration
    const yesterdayStart = new Date();
    yesterdayStart.setUTCDate(yesterdayStart.getUTCDate() - 1);
    yesterdayStart.setUTCHours(10, 0, 0, 0);
    const yesterdayEnd = new Date(yesterdayStart.getTime() + 60 * 60 * 1000);

    const order4 = await prisma.workOrder.create({
      data: {
        customerReference: "CUST-1004",
        jobSummary: "Replace faulty thermostat sensor and verify damper actuation",
        serviceAddress: "742 Oakridge Logistics Hub",
        requiredSkillId: skillMap.get("HVAC")!,
        priority: WorkOrderPriority.LOW,
        status: WorkOrderStatus.COMPLETED,
        plannedDurationMinutes: 60,
        actualDurationMinutes: 75,
        completionNotes: "Replaced thermistor and calibrated damper linkage.",
        createdById: dispatcher.id,
        startedAt: yesterdayStart,
        completedAt: new Date(yesterdayStart.getTime() + 75 * 60 * 1000)
      }
    });

    const assignment4 = await prisma.scheduleAssignment.create({
      data: {
        workOrderId: order4.id,
        technicianId: jordanTech.id,
        scheduledStart: yesterdayStart,
        scheduledEnd: yesterdayEnd,
        status: AssignmentStatus.COMPLETED,
        assignedById: dispatcher.id
      }
    });

    await prisma.scheduleEvent.createMany({
      data: [
        {
          workOrderId: order4.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.WORK_ORDER_CREATED,
          newStatus: WorkOrderStatus.PLANNED
        },
        {
          workOrderId: order4.id,
          assignmentId: assignment4.id,
          technicianId: jordanTech.id,
          actorUserId: dispatcher.id,
          eventType: ScheduleEventType.ASSIGNED,
          previousStatus: WorkOrderStatus.PLANNED,
          newStatus: WorkOrderStatus.ASSIGNED,
          scheduledStart: yesterdayStart,
          scheduledEnd: yesterdayEnd
        },
        {
          workOrderId: order4.id,
          assignmentId: assignment4.id,
          technicianId: jordanTech.id,
          actorUserId: technicianUser.id,
          eventType: ScheduleEventType.COMPLETED,
          previousStatus: WorkOrderStatus.IN_PROGRESS,
          newStatus: WorkOrderStatus.COMPLETED,
          notes: "Replaced thermistor and calibrated damper linkage."
        }
      ]
    });
  }

  console.log("Database seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
