import { AssignmentStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

export type DbClient = Prisma.TransactionClient | typeof prisma;

export const assignmentWithWorkOrderInclude = {
  workOrder: {
    select: {
      id: true,
      customerReference: true,
      jobSummary: true,
      status: true,
      priority: true,
      plannedDurationMinutes: true
    }
  },
  technician: {
    select: {
      id: true,
      name: true,
      email: true
    }
  }
} satisfies Prisma.ScheduleAssignmentInclude;

export type AssignmentWithDetails = Prisma.ScheduleAssignmentGetPayload<{
  include: typeof assignmentWithWorkOrderInclude;
}>;

export const scheduleRepository = {
  async lockTechnicianAndWorkOrder(
    tx: Prisma.TransactionClient,
    technicianIds: string[],
    workOrderId: string
  ): Promise<void> {
    const uniqueTechIds = Array.from(new Set(technicianIds)).sort();
    for (const techId of uniqueTechIds) {
      await tx.$queryRaw`SELECT id FROM technicians WHERE id = ${techId}::uuid FOR UPDATE`;
    }
    await tx.$queryRaw`SELECT id FROM work_orders WHERE id = ${workOrderId}::uuid FOR UPDATE`;
  },

  findActiveAssignmentsForTechnicianOnWindow(
    db: DbClient,
    technicianId: string,
    windowStart: Date,
    windowEnd: Date,
    excludeWorkOrderId?: string
  ) {
    return db.scheduleAssignment.findMany({
      where: {
        technicianId,
        status: {
          in: [AssignmentStatus.SCHEDULED, AssignmentStatus.IN_PROGRESS]
        },
        scheduledStart: { lt: windowEnd },
        scheduledEnd: { gt: windowStart },
        ...(excludeWorkOrderId ? { workOrderId: { not: excludeWorkOrderId } } : {})
      },
      include: assignmentWithWorkOrderInclude,
      orderBy: { scheduledStart: "asc" }
    });
  },

  findEvents(filters: {
    workOrderId?: string;
    technicianId?: string;
    date?: string;
    limit?: number;
  }) {
    const where: Prisma.ScheduleEventWhereInput = {};
    if (filters.workOrderId) {
      where.workOrderId = filters.workOrderId;
    }
    if (filters.technicianId) {
      where.technicianId = filters.technicianId;
    }
    if (filters.date) {
      const dayStart = new Date(`${filters.date}T00:00:00.000Z`);
      const dayEnd = new Date(`${filters.date}T23:59:59.999Z`);
      where.OR = [
        { scheduledStart: { gte: dayStart, lte: dayEnd } },
        { createdAt: { gte: dayStart, lte: dayEnd } }
      ];
    }

    return prisma.scheduleEvent.findMany({
      where,
      include: {
        workOrder: {
          select: {
            id: true,
            customerReference: true,
            jobSummary: true,
            status: true,
            priority: true
          }
        },
        technician: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true
          }
        },
        assignment: {
          select: {
            id: true,
            status: true,
            scheduledStart: true,
            scheduledEnd: true
          }
        }
      },
      orderBy: { createdAt: "desc" },
      take: filters.limit ?? 50
    });
  }
};
