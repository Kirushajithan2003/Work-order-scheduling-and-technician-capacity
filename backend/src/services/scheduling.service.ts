import {
  AssignmentStatus,
  Prisma,
  ScheduleEventType,
  WorkOrderStatus
} from "@prisma/client";
import { prisma } from "../config/prisma";
import {
  scheduleRepository,
  type AssignmentWithDetails
} from "../repositories/schedule.repository";
import {
  technicianInclude,
  type TechnicianWithRelations
} from "../repositories/technician.repository";
import { workOrderDetailInclude } from "../repositories/workOrder.repository";
import { assertValidWorkOrderTransition } from "./workflow.service";
import type { AuthenticatedUser } from "../types/domain";
import { conflict, forbidden, notFound } from "../utils/errors";
import {
  buildUtcShiftBounds,
  intervalsOverlap,
  toUtcDateString,
  toUtcTimeString,
  validateHalfOpenInterval
} from "../utils/interval";
import type {
  AssignWorkOrderInput,
  ListScheduleEventsQuery,
  RescheduleWorkOrderInput
} from "../validators/schedule.validator";

export interface ExistingAssignmentSummary {
  id: string;
  workOrderId: string;
  customerReference: string;
  jobSummary: string;
  status: AssignmentStatus;
  scheduledStart: string;
  scheduledEnd: string;
}

export interface TechnicianEligibilityResult {
  eligible: boolean;
  reasons: string[];
  shiftWindow: { startTime: string; endTime: string } | null;
  conflictingAssignments: ExistingAssignmentSummary[];
}

export function resolveShiftForUtcDate(
  shifts: Array<{
    dayOfWeek: number | null;
    shiftDate: Date | null;
    startTime: string;
    endTime: string;
    isActive: boolean;
  }>,
  utcDateStr: string
) {
  const activeShifts = shifts.filter((s) => s.isActive);
  if (activeShifts.length === 0) {
    return null;
  }

  const targetDay = new Date(`${utcDateStr}T00:00:00.000Z`).getUTCDay();

  const dateOverride = activeShifts.find(
    (s) => s.shiftDate && s.shiftDate.toISOString().slice(0, 10) === utcDateStr
  );
  if (dateOverride) {
    return dateOverride;
  }

  const weekdayShift = activeShifts.find(
    (s) => s.shiftDate === null && s.dayOfWeek === targetDay
  );
  if (weekdayShift) {
    return weekdayShift;
  }

  return (
    activeShifts.find((s) => s.shiftDate === null && s.dayOfWeek === null) ??
    activeShifts[0]
  );
}

export function mapAssignmentSummary(
  assignment: AssignmentWithDetails
): ExistingAssignmentSummary {
  return {
    id: assignment.id,
    workOrderId: assignment.workOrderId,
    customerReference: assignment.workOrder.customerReference,
    jobSummary: assignment.workOrder.jobSummary,
    status: assignment.status,
    scheduledStart: assignment.scheduledStart.toISOString(),
    scheduledEnd: assignment.scheduledEnd.toISOString()
  };
}

export function evaluateTechnicianEligibility(
  technician: TechnicianWithRelations,
  params: {
    requiredSkillId?: string | null;
    requiredSkillName?: string;
    start: Date;
    end: Date;
    activeAssignments: AssignmentWithDetails[];
    excludeWorkOrderId?: string;
  }
): TechnicianEligibilityResult {
  const reasons: string[] = [];

  if (!technician.isActive) {
    reasons.push("Technician is inactive");
  }

  if (params.requiredSkillId) {
    const hasSkill = technician.skills.some(
      (link) => link.skillId === params.requiredSkillId
    );
    if (!hasSkill) {
      reasons.push(
        params.requiredSkillName
          ? `Missing required skill: ${params.requiredSkillName}`
          : "Technician lacks the required skill"
      );
    }
  }

  const startDateStr = toUtcDateString(params.start);
  const endDateStr = toUtcDateString(params.end);
  const shift = resolveShiftForUtcDate(technician.shifts, startDateStr);

  let shiftWindow: { startTime: string; endTime: string } | null = null;
  if (!shift) {
    reasons.push("No active shift configured for this date");
  } else {
    shiftWindow = { startTime: shift.startTime, endTime: shift.endTime };
    const { shiftStart, shiftEnd } = buildUtcShiftBounds(
      startDateStr,
      shift.startTime,
      shift.endTime
    );

    if (
      startDateStr !== endDateStr ||
      params.start.getTime() < shiftStart.getTime() ||
      params.end.getTime() > shiftEnd.getTime()
    ) {
      reasons.push(
        `Outside daily shift (${shift.startTime}–${shift.endTime} UTC)`
      );
    }
  }

  const relevantAssignments = params.activeAssignments.filter(
    (a) =>
      a.technicianId === technician.id &&
      (a.status === AssignmentStatus.SCHEDULED ||
        a.status === AssignmentStatus.IN_PROGRESS) &&
      (!params.excludeWorkOrderId || a.workOrderId !== params.excludeWorkOrderId)
  );

  const overlapping = relevantAssignments.filter((existing) =>
    intervalsOverlap(
      existing.scheduledStart,
      existing.scheduledEnd,
      params.start,
      params.end
    )
  );

  for (const conflictItem of overlapping) {
    reasons.push(
      `Overlaps ${conflictItem.workOrder.customerReference} (${toUtcTimeString(
        conflictItem.scheduledStart
      )}–${toUtcTimeString(conflictItem.scheduledEnd)} UTC)`
    );
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    shiftWindow,
    conflictingAssignments: overlapping.map(mapAssignmentSummary)
  };
}

function isPgExclusionViolation(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message ?? "";
  return (
    msg.includes("schedule_assignments_no_overlap") ||
    msg.includes("23P01") ||
    msg.includes("conflicting key value violates exclusion constraint")
  );
}

export const schedulingService = {
  async assignWorkOrder(
    workOrderId: string,
    input: AssignWorkOrderInput,
    actor: AuthenticatedUser
  ) {
    const { start, end } = validateHalfOpenInterval(
      input.scheduledStart,
      input.scheduledEnd
    );

    try {
      return await prisma.$transaction(
        async (tx) => {
          await scheduleRepository.lockTechnicianAndWorkOrder(
            tx,
            [input.technicianId],
            workOrderId
          );

          const workOrder = await tx.workOrder.findUnique({
            where: { id: workOrderId },
            include: { requiredSkill: true }
          });
          if (!workOrder) {
            throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
          }

          if (workOrder.status !== WorkOrderStatus.PLANNED) {
            assertValidWorkOrderTransition(
              workOrder.status,
              WorkOrderStatus.ASSIGNED,
              "assign work order"
            );
            throw conflict(
              `Work order in ${workOrder.status} status cannot be newly assigned`,
              "INVALID_WORK_ORDER_STATUS"
            );
          }

          const technician = await tx.technician.findUnique({
            where: { id: input.technicianId },
            include: technicianInclude
          });
          if (!technician) {
            throw notFound("Technician not found", "TECHNICIAN_NOT_FOUND");
          }

          const dayDate = toUtcDateString(start);
          const dayStart = new Date(`${dayDate}T00:00:00.000Z`);
          const dayEnd = new Date(`${dayDate}T23:59:59.999Z`);
          const activeAssignments =
            await scheduleRepository.findActiveAssignmentsForTechnicianOnWindow(
              tx,
              technician.id,
              dayStart < start ? dayStart : start,
              dayEnd > end ? dayEnd : end
            );

          const eligibility = evaluateTechnicianEligibility(technician, {
            requiredSkillId: workOrder.requiredSkillId,
            requiredSkillName: workOrder.requiredSkill.name,
            start,
            end,
            activeAssignments
          });

          if (!eligibility.eligible) {
            throw conflict(
              eligibility.reasons[0] ?? "Technician is not eligible for this slot",
              "SCHEDULING_CONFLICT",
              {
                reasons: eligibility.reasons,
                conflictingAssignments: eligibility.conflictingAssignments
              }
            );
          }

          const assignment = await tx.scheduleAssignment.create({
            data: {
              workOrderId: workOrder.id,
              technicianId: technician.id,
              scheduledStart: start,
              scheduledEnd: end,
              status: AssignmentStatus.SCHEDULED,
              assignedById: actor.id,
              notes: input.notes
            }
          });

          await tx.workOrder.update({
            where: { id: workOrder.id },
            data: {
              status: WorkOrderStatus.ASSIGNED,
              version: { increment: 1 }
            }
          });

          await tx.scheduleEvent.create({
            data: {
              workOrderId: workOrder.id,
              assignmentId: assignment.id,
              technicianId: technician.id,
              actorUserId: actor.id,
              eventType: ScheduleEventType.ASSIGNED,
              previousStatus: WorkOrderStatus.PLANNED,
              newStatus: WorkOrderStatus.ASSIGNED,
              scheduledStart: start,
              scheduledEnd: end,
              notes:
                input.notes ??
                `Assigned to ${technician.name} (${toUtcTimeString(start)}–${toUtcTimeString(
                  end
                )} UTC)`,
              metadata: {
                action: "ASSIGN",
                previousSchedule: null,
                newSchedule: {
                  assignmentId: assignment.id,
                  technicianId: technician.id,
                  technicianName: technician.name,
                  scheduledStart: start.toISOString(),
                  scheduledEnd: end.toISOString()
                }
              } satisfies Prisma.InputJsonValue
            }
          });

          return tx.workOrder.findUniqueOrThrow({
            where: { id: workOrder.id },
            include: workOrderDetailInclude
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 5000,
          timeout: 10000
        }
      );
    } catch (err) {
      if (isPgExclusionViolation(err)) {
        throw conflict(
          "Technician already has an overlapping active assignment in this time window",
          "SCHEDULING_CONFLICT",
          { reasons: ["Concurrent overlapping assignment rejected by database constraint"] }
        );
      }
      throw err;
    }
  },

  async rescheduleWorkOrder(
    workOrderId: string,
    input: RescheduleWorkOrderInput,
    actor: AuthenticatedUser
  ) {
    const { start, end } = validateHalfOpenInterval(
      input.scheduledStart,
      input.scheduledEnd
    );

    try {
      return await prisma.$transaction(
        async (tx) => {
          const preloadedOrder = await tx.workOrder.findUnique({
            where: { id: workOrderId },
            include: {
              requiredSkill: true,
              assignments: {
                where: { status: AssignmentStatus.SCHEDULED },
                include: {
                  technician: {
                    select: { id: true, name: true }
                  }
                },
                orderBy: { createdAt: "desc" },
                take: 1
              }
            }
          });

          if (!preloadedOrder) {
            throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
          }

          const currentAssignment = preloadedOrder.assignments[0];
          const targetTechnicianId =
            input.technicianId ?? currentAssignment?.technicianId;

          if (!targetTechnicianId) {
            throw conflict(
              "Work order has no active assignment to reschedule",
              "INVALID_WORK_ORDER_STATUS"
            );
          }

          await scheduleRepository.lockTechnicianAndWorkOrder(
            tx,
            currentAssignment
              ? [currentAssignment.technicianId, targetTechnicianId]
              : [targetTechnicianId],
            workOrderId
          );

          const workOrder = await tx.workOrder.findUniqueOrThrow({
            where: { id: workOrderId },
            include: {
              requiredSkill: true,
              assignments: {
                where: { status: AssignmentStatus.SCHEDULED },
                include: {
                  technician: { select: { id: true, name: true } }
                },
                orderBy: { createdAt: "desc" },
                take: 1
              }
            }
          });

          if (workOrder.status !== WorkOrderStatus.ASSIGNED) {
            assertValidWorkOrderTransition(
              workOrder.status,
              WorkOrderStatus.ASSIGNED,
              "reschedule work order"
            );
            throw conflict(
              `Cannot reschedule work order while status is ${workOrder.status}`,
              "INVALID_WORK_ORDER_STATUS"
            );
          }

          const activeAssignment = workOrder.assignments[0];
          if (!activeAssignment) {
            throw conflict(
              "No active scheduled assignment found for this work order",
              "INVALID_WORK_ORDER_STATUS"
            );
          }

          const technician = await tx.technician.findUnique({
            where: { id: targetTechnicianId },
            include: technicianInclude
          });
          if (!technician) {
            throw notFound("Technician not found", "TECHNICIAN_NOT_FOUND");
          }

          const dayDate = toUtcDateString(start);
          const dayStart = new Date(`${dayDate}T00:00:00.000Z`);
          const dayEnd = new Date(`${dayDate}T23:59:59.999Z`);
          const activeAssignments =
            await scheduleRepository.findActiveAssignmentsForTechnicianOnWindow(
              tx,
              technician.id,
              dayStart < start ? dayStart : start,
              dayEnd > end ? dayEnd : end,
              workOrder.id
            );

          const eligibility = evaluateTechnicianEligibility(technician, {
            requiredSkillId: workOrder.requiredSkillId,
            requiredSkillName: workOrder.requiredSkill.name,
            start,
            end,
            activeAssignments,
            excludeWorkOrderId: workOrder.id
          });

          if (!eligibility.eligible) {
            throw conflict(
              eligibility.reasons[0] ?? "Technician is not eligible for rescheduled slot",
              "SCHEDULING_CONFLICT",
              {
                reasons: eligibility.reasons,
                conflictingAssignments: eligibility.conflictingAssignments
              }
            );
          }

          await tx.scheduleAssignment.update({
            where: { id: activeAssignment.id },
            data: {
              status: AssignmentStatus.RESCHEDULED,
              version: { increment: 1 }
            }
          });

          const newAssignment = await tx.scheduleAssignment.create({
            data: {
              workOrderId: workOrder.id,
              technicianId: technician.id,
              scheduledStart: start,
              scheduledEnd: end,
              status: AssignmentStatus.SCHEDULED,
              assignedById: actor.id,
              notes: input.notes
            }
          });

          await tx.workOrder.update({
            where: { id: workOrder.id },
            data: {
              version: { increment: 1 }
            }
          });

          await tx.scheduleEvent.create({
            data: {
              workOrderId: workOrder.id,
              assignmentId: newAssignment.id,
              technicianId: technician.id,
              actorUserId: actor.id,
              eventType: ScheduleEventType.RESCHEDULED,
              previousStatus: WorkOrderStatus.ASSIGNED,
              newStatus: WorkOrderStatus.ASSIGNED,
              scheduledStart: start,
              scheduledEnd: end,
              notes:
                input.notes ??
                `Rescheduled to ${technician.name} (${toUtcTimeString(start)}–${toUtcTimeString(
                  end
                )} UTC)`,
              metadata: {
                action: "RESCHEDULE",
                previousSchedule: {
                  assignmentId: activeAssignment.id,
                  technicianId: activeAssignment.technicianId,
                  technicianName: activeAssignment.technician.name,
                  scheduledStart: activeAssignment.scheduledStart.toISOString(),
                  scheduledEnd: activeAssignment.scheduledEnd.toISOString()
                },
                newSchedule: {
                  assignmentId: newAssignment.id,
                  technicianId: technician.id,
                  technicianName: technician.name,
                  scheduledStart: start.toISOString(),
                  scheduledEnd: end.toISOString()
                }
              } satisfies Prisma.InputJsonValue
            }
          });

          return tx.workOrder.findUniqueOrThrow({
            where: { id: workOrder.id },
            include: workOrderDetailInclude
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: 5000,
          timeout: 10000
        }
      );
    } catch (err) {
      if (isPgExclusionViolation(err)) {
        throw conflict(
          "Technician already has an overlapping active assignment in this time window",
          "SCHEDULING_CONFLICT",
          { reasons: ["Concurrent overlapping assignment rejected by database constraint"] }
        );
      }
      throw err;
    }
  },

  async getWorkOrderSchedule(
    workOrderId: string,
    actor: AuthenticatedUser,
    query: { start?: string; end?: string }
  ) {
    const workOrder = await prisma.workOrder.findUnique({
      where: { id: workOrderId },
      include: workOrderDetailInclude
    });

    if (!workOrder) {
      throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
    }

    if (actor.role === "TECHNICIAN") {
      const assignedToTech =
        actor.technicianId !== null &&
        workOrder.assignments.some((a) => a.technicianId === actor.technicianId);
      if (!assignedToTech) {
        throw forbidden("Technicians can only inspect schedules assigned to them");
      }
    }

    const activeAssignment =
      workOrder.assignments.find(
        (a) =>
          a.status === AssignmentStatus.SCHEDULED ||
          a.status === AssignmentStatus.IN_PROGRESS
      ) ?? null;

    let technicianEvaluations: Array<{
      technicianId: string;
      name: string;
      email: string;
      isActive: boolean;
      dailyShiftStart: string;
      dailyShiftEnd: string;
      skills: Array<{ id: string; code: string; name: string }>;
      eligible: boolean;
      reasons: string[];
      existingAssignments: ExistingAssignmentSummary[];
    }> | undefined;

    if (query.start && query.end) {
      const { start, end } = validateHalfOpenInterval(query.start, query.end);
      const dayDate = toUtcDateString(start);
      const dayStart = new Date(`${dayDate}T00:00:00.000Z`);
      const dayEnd = new Date(`${dayDate}T23:59:59.999Z`);

      const [allTechnicians, dayAssignments] = await Promise.all([
        prisma.technician.findMany({
          include: technicianInclude,
          orderBy: [{ isActive: "desc" }, { name: "asc" }]
        }),
        prisma.scheduleAssignment.findMany({
          where: {
            status: {
              in: [AssignmentStatus.SCHEDULED, AssignmentStatus.IN_PROGRESS]
            },
            scheduledStart: { lt: dayEnd },
            scheduledEnd: { gt: dayStart }
          },
          include: {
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
              select: { id: true, name: true, email: true }
            }
          },
          orderBy: { scheduledStart: "asc" }
        })
      ]);

      technicianEvaluations = allTechnicians.map((tech) => {
        const evalResult = evaluateTechnicianEligibility(tech, {
          requiredSkillId: workOrder.requiredSkillId,
          requiredSkillName: workOrder.requiredSkill.name,
          start,
          end,
          activeAssignments: dayAssignments,
          excludeWorkOrderId:
            workOrder.status === WorkOrderStatus.ASSIGNED ? workOrder.id : undefined
        });

        const techDayAssignments = dayAssignments
          .filter((a) => a.technicianId === tech.id)
          .map(mapAssignmentSummary);

        const defaultShift =
          tech.shifts.find((s) => s.dayOfWeek === null && s.shiftDate === null) ??
          tech.shifts[0];

        return {
          technicianId: tech.id,
          name: tech.name,
          email: tech.email,
          isActive: tech.isActive,
          dailyShiftStart: evalResult.shiftWindow?.startTime ?? defaultShift?.startTime ?? "",
          dailyShiftEnd: evalResult.shiftWindow?.endTime ?? defaultShift?.endTime ?? "",
          skills: tech.skills.map((l) => ({
            id: l.skill.id,
            code: l.skill.code,
            name: l.skill.name
          })),
          eligible: evalResult.eligible,
          reasons: evalResult.reasons,
          existingAssignments: techDayAssignments
        };
      });
    }

    return {
      workOrder,
      activeAssignment,
      assignments: workOrder.assignments,
      events: workOrder.scheduleEvents,
      ...(technicianEvaluations ? { technicianEvaluations } : {})
    };
  },

  listScheduleEvents(filters: ListScheduleEventsQuery) {
    return scheduleRepository.findEvents(filters);
  }
};
