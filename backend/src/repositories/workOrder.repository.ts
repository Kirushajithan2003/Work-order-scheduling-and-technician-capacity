import { Prisma, WorkOrderPriority, WorkOrderStatus } from "@prisma/client";
import { prisma } from "../config/prisma";

export const workOrderListInclude = {
  requiredSkill: true,
  createdBy: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true
    }
  },
  assignments: {
    where: {
      status: {
        in: ["SCHEDULED", "IN_PROGRESS", "COMPLETED"]
      }
    },
    include: {
      technician: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    },
    orderBy: { scheduledStart: "desc" as const },
    take: 1
  }
} satisfies Prisma.WorkOrderInclude;

export const workOrderDetailInclude = {
  requiredSkill: true,
  createdBy: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true
    }
  },
  assignments: {
    include: {
      technician: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true
        }
      }
    },
    orderBy: { createdAt: "desc" as const }
  },
  scheduleEvents: {
    include: {
      actor: {
        select: {
          id: true,
          name: true,
          role: true
        }
      },
      technician: {
        select: {
          id: true,
          name: true
        }
      }
    },
    orderBy: { createdAt: "asc" as const }
  }
} satisfies Prisma.WorkOrderInclude;

export const workOrderRepository = {
  create(data: {
    customerReference: string;
    jobSummary: string;
    serviceAddress: string;
    requiredSkillId: string;
    priority: WorkOrderPriority;
    plannedDurationMinutes: number;
    createdById: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const workOrder = await tx.workOrder.create({
        data: {
          customerReference: data.customerReference,
          jobSummary: data.jobSummary,
          serviceAddress: data.serviceAddress,
          requiredSkillId: data.requiredSkillId,
          priority: data.priority,
          status: WorkOrderStatus.PLANNED,
          plannedDurationMinutes: data.plannedDurationMinutes,
          actualDurationMinutes: null,
          createdById: data.createdById
        }
      });

      await tx.scheduleEvent.create({
        data: {
          workOrderId: workOrder.id,
          actorUserId: data.createdById,
          eventType: "WORK_ORDER_CREATED",
          previousStatus: null,
          newStatus: WorkOrderStatus.PLANNED,
          notes: "Work order created in PLANNED status"
        }
      });

      return tx.workOrder.findUniqueOrThrow({
        where: { id: workOrder.id },
        include: workOrderDetailInclude
      });
    });
  },

  findMany(
    filters: {
      status?: WorkOrderStatus;
      priority?: WorkOrderPriority;
      requiredSkillId?: string;
      search?: string;
    },
    technicianScopeId?: string | null
  ) {
    const where: Prisma.WorkOrderWhereInput = {};

    if (filters.status) {
      where.status = filters.status;
    }

    if (filters.priority) {
      where.priority = filters.priority;
    }

    if (filters.requiredSkillId) {
      where.requiredSkillId = filters.requiredSkillId;
    }

    if (filters.search && filters.search.length > 0) {
      where.OR = [
        { customerReference: { contains: filters.search, mode: "insensitive" } },
        { jobSummary: { contains: filters.search, mode: "insensitive" } },
        { serviceAddress: { contains: filters.search, mode: "insensitive" } }
      ];
    }

    if (technicianScopeId) {
      where.assignments = {
        some: {
          technicianId: technicianScopeId
        }
      };
    }

    return prisma.workOrder.findMany({
      where,
      include: workOrderListInclude,
      orderBy: [{ createdAt: "desc" }]
    });
  },

  findById(id: string) {
    return prisma.workOrder.findUnique({
      where: { id },
      include: workOrderDetailInclude
    });
  }
};
