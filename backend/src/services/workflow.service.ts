import {
  AssignmentStatus,
  Prisma,
  ScheduleEventType,
  WorkOrderStatus
} from "@prisma/client";
import { prisma } from "../config/prisma";
import { scheduleRepository } from "../repositories/schedule.repository";
import {
  workOrderDetailInclude,
  workOrderListInclude
} from "../repositories/workOrder.repository";
import type { AuthenticatedUser } from "../types/domain";
import { badRequest, conflict, forbidden, notFound } from "../utils/errors";
import type {
  CancelWorkOrderInput,
  CompleteWorkOrderInput,
  ProgressWorkOrderInput
} from "../validators/workflow.validator";

const VALID_STATUS_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  PLANNED: [WorkOrderStatus.ASSIGNED, WorkOrderStatus.CANCELLED],
  ASSIGNED: [
    WorkOrderStatus.ASSIGNED, // reschedule before work starts
    WorkOrderStatus.IN_PROGRESS,
    WorkOrderStatus.CANCELLED
  ],
  IN_PROGRESS: [WorkOrderStatus.COMPLETED],
  COMPLETED: [],
  CANCELLED: []
};

export function canTransitionWorkOrderStatus(
  from: WorkOrderStatus,
  to: WorkOrderStatus
): boolean {
  return VALID_STATUS_TRANSITIONS[from].includes(to);
}

export function assertValidWorkOrderTransition(
  from: WorkOrderStatus,
  to: WorkOrderStatus,
  actionDescription: string
): void {
  if (!canTransitionWorkOrderStatus(from, to)) {
    throw conflict(
      `Cannot ${actionDescription}: work order status transition ${from} -> ${to} is not allowed`,
      "INVALID_STATUS_TRANSITION",
      { fromStatus: from, toStatus: to }
    );
  }
}

export const workflowService = {
  async listTechnicianWorkOrders(actor: AuthenticatedUser) {
    if (actor.role !== "TECHNICIAN") {
      throw forbidden("Only technicians can access the technician job dashboard");
    }

    if (!actor.technicianId) {
      return [];
    }

    const workOrders = await prisma.workOrder.findMany({
      where: {
        assignments: {
          some: {
            technicianId: actor.technicianId,
            status: {
              in: [
                AssignmentStatus.SCHEDULED,
                AssignmentStatus.IN_PROGRESS,
                AssignmentStatus.COMPLETED
              ]
            }
          }
        }
      },
      include: workOrderListInclude,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }]
    });

    return workOrders;
  },

  async startWorkOrder(workOrderId: string, actor: AuthenticatedUser) {
    if (actor.role !== "TECHNICIAN" || !actor.technicianId) {
      throw forbidden("Only the assigned technician can start work");
    }
    const actorTechnicianId = actor.technicianId;

    return prisma.$transaction(async (tx) => {
      await scheduleRepository.lockTechnicianAndWorkOrder(
        tx,
        [actorTechnicianId],
        workOrderId
      );

      const workOrder = await tx.workOrder.findUnique({
        where: { id: workOrderId },
        include: {
          assignments: {
            where: { status: AssignmentStatus.SCHEDULED },
            orderBy: { createdAt: "desc" },
            take: 1
          }
        }
      });

      if (!workOrder) {
        throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
      }

      assertValidWorkOrderTransition(
        workOrder.status,
        WorkOrderStatus.IN_PROGRESS,
        "start work"
      );

      const activeAssignment = workOrder.assignments[0];
      if (!activeAssignment) {
        throw conflict(
          "Work order must have an active scheduled assignment before starting",
          "INVALID_STATUS_TRANSITION"
        );
      }

      if (activeAssignment.technicianId !== actorTechnicianId) {
        throw forbidden("You are not assigned to this work order");
      }

      const now = new Date();

      await tx.scheduleAssignment.update({
        where: { id: activeAssignment.id },
        data: {
          status: AssignmentStatus.IN_PROGRESS,
          version: { increment: 1 }
        }
      });

      await tx.workOrder.update({
        where: { id: workOrder.id },
        data: {
          status: WorkOrderStatus.IN_PROGRESS,
          startedAt: now,
          version: { increment: 1 }
        }
      });

      await tx.scheduleEvent.create({
        data: {
          workOrderId: workOrder.id,
          assignmentId: activeAssignment.id,
          technicianId: actorTechnicianId,
          actorUserId: actor.id,
          eventType: ScheduleEventType.WORK_STARTED,
          previousStatus: WorkOrderStatus.ASSIGNED,
          newStatus: WorkOrderStatus.IN_PROGRESS,
          scheduledStart: activeAssignment.scheduledStart,
          scheduledEnd: activeAssignment.scheduledEnd,
          notes: `Work started at ${now.toISOString()}`,
          metadata: {
            action: "START_WORK",
            startedAt: now.toISOString()
          } satisfies Prisma.InputJsonValue
        }
      });

      return tx.workOrder.findUniqueOrThrow({
        where: { id: workOrder.id },
        include: workOrderDetailInclude
      });
    });
  },

  async recordProgress(
    workOrderId: string,
    input: ProgressWorkOrderInput,
    actor: AuthenticatedUser
  ) {
    if (actor.role !== "TECHNICIAN" || !actor.technicianId) {
      throw forbidden("Only the assigned technician can record progress");
    }
    const actorTechnicianId = actor.technicianId;

    return prisma.$transaction(async (tx) => {
      await scheduleRepository.lockTechnicianAndWorkOrder(
        tx,
        [actorTechnicianId],
        workOrderId
      );

      const workOrder = await tx.workOrder.findUnique({
        where: { id: workOrderId },
        include: {
          assignments: {
            where: { status: AssignmentStatus.IN_PROGRESS },
            orderBy: { createdAt: "desc" },
            take: 1
          }
        }
      });

      if (!workOrder) {
        throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
      }

      if (workOrder.status !== WorkOrderStatus.IN_PROGRESS) {
        throw conflict(
          `Cannot record progress while work order status is ${workOrder.status}`,
          "INVALID_STATUS_TRANSITION"
        );
      }

      const activeAssignment = workOrder.assignments[0];
      if (!activeAssignment || activeAssignment.technicianId !== actorTechnicianId) {
        throw forbidden("You are not assigned to this active work order");
      }

      await tx.scheduleEvent.create({
        data: {
          workOrderId: workOrder.id,
          assignmentId: activeAssignment.id,
          technicianId: actorTechnicianId,
          actorUserId: actor.id,
          eventType: ScheduleEventType.PROGRESS_RECORDED,
          previousStatus: WorkOrderStatus.IN_PROGRESS,
          newStatus: WorkOrderStatus.IN_PROGRESS,
          scheduledStart: activeAssignment.scheduledStart,
          scheduledEnd: activeAssignment.scheduledEnd,
          notes: input.notes,
          metadata: {
            action: "RECORD_PROGRESS",
            recordedAt: new Date().toISOString()
          } satisfies Prisma.InputJsonValue
        }
      });

      return tx.workOrder.findUniqueOrThrow({
        where: { id: workOrder.id },
        include: workOrderDetailInclude
      });
    });
  },

  async completeWorkOrder(
    workOrderId: string,
    input: CompleteWorkOrderInput,
    actor: AuthenticatedUser
  ) {
    if (actor.role !== "TECHNICIAN" || !actor.technicianId) {
      throw forbidden("Only the assigned technician can complete work");
    }
    const actorTechnicianId = actor.technicianId;

    if (!input.completionNotes.trim()) {
      throw badRequest("Completion notes are required", undefined, "VALIDATION_ERROR");
    }
    if (input.actualDurationMinutes <= 0) {
      throw badRequest(
        "Actual work duration must be positive",
        undefined,
        "VALIDATION_ERROR"
      );
    }

    return prisma.$transaction(async (tx) => {
      await scheduleRepository.lockTechnicianAndWorkOrder(
        tx,
        [actorTechnicianId],
        workOrderId
      );

      const workOrder = await tx.workOrder.findUnique({
        where: { id: workOrderId },
        include: {
          assignments: {
            where: { status: AssignmentStatus.IN_PROGRESS },
            orderBy: { createdAt: "desc" },
            take: 1
          }
        }
      });

      if (!workOrder) {
        throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
      }

      assertValidWorkOrderTransition(
        workOrder.status,
        WorkOrderStatus.COMPLETED,
        "complete work"
      );

      const activeAssignment = workOrder.assignments[0];
      if (!activeAssignment || activeAssignment.technicianId !== actorTechnicianId) {
        throw forbidden("You are not assigned to this active work order");
      }

      const completedAt = input.actualEndTime ? new Date(input.actualEndTime) : new Date();
      if (
        workOrder.startedAt &&
        completedAt.getTime() < workOrder.startedAt.getTime()
      ) {
        throw badRequest(
          "Actual end time cannot precede actual start time",
          undefined,
          "INVALID_END_TIME"
        );
      }

      await tx.scheduleAssignment.update({
        where: { id: activeAssignment.id },
        data: {
          status: AssignmentStatus.COMPLETED,
          version: { increment: 1 }
        }
      });

      await tx.workOrder.update({
        where: { id: workOrder.id },
        data: {
          status: WorkOrderStatus.COMPLETED,
          completionNotes: input.completionNotes.trim(),
          actualDurationMinutes: input.actualDurationMinutes,
          completedAt,
          version: { increment: 1 }
        }
      });

      await tx.scheduleEvent.create({
        data: {
          workOrderId: workOrder.id,
          assignmentId: activeAssignment.id,
          technicianId: actorTechnicianId,
          actorUserId: actor.id,
          eventType: ScheduleEventType.COMPLETED,
          previousStatus: WorkOrderStatus.IN_PROGRESS,
          newStatus: WorkOrderStatus.COMPLETED,
          scheduledStart: activeAssignment.scheduledStart,
          scheduledEnd: activeAssignment.scheduledEnd,
          notes: input.completionNotes.trim(),
          metadata: {
            action: "COMPLETE_WORK",
            plannedDurationMinutes: workOrder.plannedDurationMinutes,
            actualDurationMinutes: input.actualDurationMinutes,
            startedAt: workOrder.startedAt?.toISOString() ?? null,
            completedAt: completedAt.toISOString()
          } satisfies Prisma.InputJsonValue
        }
      });

      return tx.workOrder.findUniqueOrThrow({
        where: { id: workOrder.id },
        include: workOrderDetailInclude
      });
    });
  },

  async cancelWorkOrder(
    workOrderId: string,
    input: CancelWorkOrderInput,
    actor: AuthenticatedUser
  ) {
    if (actor.role !== "DISPATCHER") {
      throw forbidden("Only dispatchers can cancel work orders");
    }

    return prisma.$transaction(async (tx) => {
      const preload = await tx.workOrder.findUnique({
        where: { id: workOrderId },
        include: {
          assignments: {
            where: {
              status: {
                in: [AssignmentStatus.SCHEDULED, AssignmentStatus.IN_PROGRESS]
              }
            }
          }
        }
      });

      if (!preload) {
        throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
      }

      const techIds = preload.assignments.map((a) => a.technicianId);
      await scheduleRepository.lockTechnicianAndWorkOrder(tx, techIds, workOrderId);

      const workOrder = await tx.workOrder.findUniqueOrThrow({
        where: { id: workOrderId },
        include: {
          assignments: {
            where: {
              status: {
                in: [AssignmentStatus.SCHEDULED, AssignmentStatus.IN_PROGRESS]
              }
            },
            include: {
              technician: { select: { id: true, name: true } }
            }
          }
        }
      });

      assertValidWorkOrderTransition(
        workOrder.status,
        WorkOrderStatus.CANCELLED,
        "cancel work order"
      );

      const now = new Date();
      const previousStatus = workOrder.status;

      await tx.workOrder.update({
        where: { id: workOrder.id },
        data: {
          status: WorkOrderStatus.CANCELLED,
          cancelledAt: now,
          version: { increment: 1 }
        }
      });

      await tx.scheduleEvent.create({
        data: {
          workOrderId: workOrder.id,
          actorUserId: actor.id,
          eventType: ScheduleEventType.CANCELLED,
          previousStatus,
          newStatus: WorkOrderStatus.CANCELLED,
          notes: input.reason?.trim() || "Work order cancelled by dispatcher",
          metadata: {
            action: "CANCEL_WORK_ORDER",
            cancelledAt: now.toISOString()
          } satisfies Prisma.InputJsonValue
        }
      });

      for (const activeAssignment of workOrder.assignments) {
        await tx.scheduleAssignment.update({
          where: { id: activeAssignment.id },
          data: {
            status: AssignmentStatus.CANCELLED,
            version: { increment: 1 }
          }
        });

        await tx.scheduleEvent.create({
          data: {
            workOrderId: workOrder.id,
            assignmentId: activeAssignment.id,
            technicianId: activeAssignment.technicianId,
            actorUserId: actor.id,
            eventType: ScheduleEventType.CAPACITY_RELEASED,
            previousStatus: activeAssignment.status,
            newStatus: AssignmentStatus.CANCELLED,
            scheduledStart: activeAssignment.scheduledStart,
            scheduledEnd: activeAssignment.scheduledEnd,
            notes: `Released scheduled capacity for ${activeAssignment.technician.name}`,
            metadata: {
              action: "RELEASE_CAPACITY",
              releasedStart: activeAssignment.scheduledStart.toISOString(),
              releasedEnd: activeAssignment.scheduledEnd.toISOString()
            } satisfies Prisma.InputJsonValue
          }
        });
      }

      return tx.workOrder.findUniqueOrThrow({
        where: { id: workOrder.id },
        include: workOrderDetailInclude
      });
    });
  }
};
