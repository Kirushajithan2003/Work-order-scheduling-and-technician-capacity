import { AssignmentStatus, WorkOrderStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { skillRepository } from "../repositories/skill.repository";
import { technicianInclude } from "../repositories/technician.repository";
import {
  evaluateTechnicianEligibility,
  resolveShiftForUtcDate
} from "./scheduling.service";
import { buildUtcShiftBounds, toUtcDateString } from "../utils/interval";
import type {
  CapacityBoardQuery,
  UnassignedWorkOrdersQuery,
  WorkloadQuery
} from "../validators/capacity.validator";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface TimeSlotMinutes {
  start: string;
  end: string;
  durationMinutes: number;
}

export interface CapacityBreakdown {
  shiftMinutes: number;
  plannedAssignmentMinutes: number;
  availableMinutes: number;
  utilizationPercentage: number;
  freeSlots: TimeSlotMinutes[];
}

/**
 * Computes free time slots and occupied planned minutes strictly within [shiftStart, shiftEnd).
 * Cancelled and Rescheduled assignments must be excluded before calling.
 */
export function computeShiftCapacityAndFreeSlots(
  shiftStart: Date,
  shiftEnd: Date,
  occupiedIntervals: Array<{ scheduledStart: Date; scheduledEnd: Date }>
): CapacityBreakdown {
  const shiftMs = shiftEnd.getTime() - shiftStart.getTime();
  const shiftMinutes = Math.max(0, Math.round(shiftMs / 60000));

  if (shiftMinutes === 0) {
    return {
      shiftMinutes: 0,
      plannedAssignmentMinutes: 0,
      availableMinutes: 0,
      utilizationPercentage: 0,
      freeSlots: []
    };
  }

  const clipped = occupiedIntervals
    .map((interval) => {
      const startMs = Math.max(shiftStart.getTime(), interval.scheduledStart.getTime());
      const endMs = Math.min(shiftEnd.getTime(), interval.scheduledEnd.getTime());
      return { startMs, endMs };
    })
    .filter((item) => item.endMs > item.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const merged: Array<{ startMs: number; endMs: number }> = [];
  for (const item of clipped) {
    const last = merged[merged.length - 1];
    if (!last || item.startMs > last.endMs) {
      merged.push({ ...item });
    } else {
      last.endMs = Math.max(last.endMs, item.endMs);
    }
  }

  const freeSlots: TimeSlotMinutes[] = [];
  let cursorMs = shiftStart.getTime();
  let plannedAssignmentMinutes = 0;

  for (const block of merged) {
    if (block.startMs > cursorMs) {
      freeSlots.push({
        start: new Date(cursorMs).toISOString(),
        end: new Date(block.startMs).toISOString(),
        durationMinutes: Math.round((block.startMs - cursorMs) / 60000)
      });
    }
    plannedAssignmentMinutes += Math.round((block.endMs - block.startMs) / 60000);
    cursorMs = Math.max(cursorMs, block.endMs);
  }

  if (cursorMs < shiftEnd.getTime()) {
    freeSlots.push({
      start: new Date(cursorMs).toISOString(),
      end: shiftEnd.toISOString(),
      durationMinutes: Math.round((shiftEnd.getTime() - cursorMs) / 60000)
    });
  }

  const availableMinutes = Math.max(0, shiftMinutes - plannedAssignmentMinutes);
  const utilizationPercentage = Number(
    ((plannedAssignmentMinutes / shiftMinutes) * 100).toFixed(1)
  );

  return {
    shiftMinutes,
    plannedAssignmentMinutes,
    availableMinutes,
    utilizationPercentage,
    freeSlots
  };
}

function getTargetDate(dateParam?: string): string {
  return dateParam ?? toUtcDateString(new Date());
}

async function resolveSkillFilter(skillParam?: string): Promise<string | undefined> {
  if (!skillParam || skillParam.length === 0) {
    return undefined;
  }
  const found = UUID_REGEX.test(skillParam)
    ? await skillRepository.findById(skillParam)
    : await skillRepository.findByCodeOrName(skillParam);
  return found?.id ?? "00000000-0000-0000-0000-000000000000";
}

export const capacityService = {
  async getCapacityBoard(query: CapacityBoardQuery) {
    const date = getTargetDate(query.date);
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);
    const resolvedSkillId = await resolveSkillFilter(query.skill);

    const technicians = await prisma.technician.findMany({
      where: {
        ...(typeof query.isActive === "boolean" ? { isActive: query.isActive } : {}),
        ...(resolvedSkillId
          ? { skills: { some: { skillId: resolvedSkillId } } }
          : {})
      },
      include: technicianInclude,
      orderBy: [{ isActive: "desc" }, { name: "asc" }]
    });

    const techIds = technicians.map((t) => t.id);

    const allDayAssignments =
      techIds.length === 0
        ? []
        : await prisma.scheduleAssignment.findMany({
            where: {
              technicianId: { in: techIds },
              status: { not: AssignmentStatus.RESCHEDULED },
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
                  plannedDurationMinutes: true,
                  actualDurationMinutes: true
                }
              }
            },
            orderBy: { scheduledStart: "asc" }
          });

    const rows = technicians.map((tech) => {
      const techAssignments = allDayAssignments.filter(
        (a) => a.technicianId === tech.id
      );

      // Non-cancelled active/completed assignments determine capacity & free time
      const nonCancelledAssignments = techAssignments.filter(
        (a) => a.status !== AssignmentStatus.CANCELLED
      );

      // Displayed assignments respect optional work order status filter
      const displayedAssignments = query.status
        ? techAssignments.filter((a) => a.workOrder.status === query.status)
        : nonCancelledAssignments;

      const shift = resolveShiftForUtcDate(tech.shifts, date);
      let capacity: CapacityBreakdown = {
        shiftMinutes: 0,
        plannedAssignmentMinutes: 0,
        availableMinutes: 0,
        utilizationPercentage: 0,
        freeSlots: []
      };

      let shiftBounds: {
        startTime: string;
        endTime: string;
        shiftStartIso: string;
        shiftEndIso: string;
      } | null = null;

      if (shift) {
        const { shiftStart, shiftEnd } = buildUtcShiftBounds(
          date,
          shift.startTime,
          shift.endTime
        );
        shiftBounds = {
          startTime: shift.startTime,
          endTime: shift.endTime,
          shiftStartIso: shiftStart.toISOString(),
          shiftEndIso: shiftEnd.toISOString()
        };

        if (tech.isActive) {
          capacity = computeShiftCapacityAndFreeSlots(
            shiftStart,
            shiftEnd,
            nonCancelledAssignments
          );
        } else {
          // Inactive technicians have zero schedulable capacity
          const rawShiftMin = Math.round(
            (shiftEnd.getTime() - shiftStart.getTime()) / 60000
          );
          capacity = {
            shiftMinutes: rawShiftMin,
            plannedAssignmentMinutes: 0,
            availableMinutes: 0,
            utilizationPercentage: 0,
            freeSlots: []
          };
        }
      }

      const actualRecordedMinutes = nonCancelledAssignments.reduce(
        (sum, a) => sum + (a.workOrder.actualDurationMinutes ?? 0),
        0
      );

      return {
        technicianId: tech.id,
        name: tech.name,
        email: tech.email,
        isActive: tech.isActive,
        skills: tech.skills.map((l) => ({
          id: l.skill.id,
          code: l.skill.code,
          name: l.skill.name
        })),
        shift: shiftBounds,
        shiftDurationMinutes: capacity.shiftMinutes,
        plannedAssignmentMinutes: capacity.plannedAssignmentMinutes,
        availableMinutes: capacity.availableMinutes,
        utilizationPercentage: capacity.utilizationPercentage,
        assignmentCount: nonCancelledAssignments.length,
        actualRecordedMinutes,
        freeSlots: capacity.freeSlots,
        assignments: displayedAssignments.map((a) => ({
          id: a.id,
          workOrderId: a.workOrderId,
          customerReference: a.workOrder.customerReference,
          jobSummary: a.workOrder.jobSummary,
          workOrderStatus: a.workOrder.status,
          assignmentStatus: a.status,
          priority: a.workOrder.priority,
          plannedDurationMinutes: a.workOrder.plannedDurationMinutes,
          actualDurationMinutes: a.workOrder.actualDurationMinutes,
          scheduledStart: a.scheduledStart.toISOString(),
          scheduledEnd: a.scheduledEnd.toISOString()
        }))
      };
    });

    return {
      date,
      filters: {
        skill: query.skill ?? null,
        isActive: typeof query.isActive === "boolean" ? query.isActive : null,
        status: query.status ?? null
      },
      technicians: rows
    };
  },

  async getWorkloadSummary(query: WorkloadQuery) {
    const board = await this.getCapacityBoard({ date: query.date });

    const technicians = board.technicians.map((row) => ({
      technicianId: row.technicianId,
      name: row.name,
      isActive: row.isActive,
      shiftStart: row.shift?.startTime ?? null,
      shiftEnd: row.shift?.endTime ?? null,
      shiftDurationMinutes: row.shiftDurationMinutes,
      totalPlannedAssignmentMinutes: row.plannedAssignmentMinutes,
      availableMinutes: row.availableMinutes,
      utilizationPercentage: row.utilizationPercentage,
      assignmentCount: row.assignmentCount,
      actualRecordedMinutes: row.actualRecordedMinutes
    }));

    const activeTechs = technicians.filter((t) => t.isActive);
    const totalShiftMinutes = activeTechs.reduce(
      (sum, t) => sum + t.shiftDurationMinutes,
      0
    );
    const totalPlannedAssignmentMinutes = activeTechs.reduce(
      (sum, t) => sum + t.totalPlannedAssignmentMinutes,
      0
    );
    const totalAvailableMinutes = activeTechs.reduce(
      (sum, t) => sum + t.availableMinutes,
      0
    );
    const totalAssignments = activeTechs.reduce(
      (sum, t) => sum + t.assignmentCount,
      0
    );
    const totalActualRecordedMinutes = technicians.reduce(
      (sum, t) => sum + t.actualRecordedMinutes,
      0
    );
    const averageUtilizationPercentage =
      totalShiftMinutes > 0
        ? Number(((totalPlannedAssignmentMinutes / totalShiftMinutes) * 100).toFixed(1))
        : 0;

    return {
      date: board.date,
      summary: {
        totalTechnicians: technicians.length,
        activeTechnicians: activeTechs.length,
        totalShiftMinutes,
        totalPlannedAssignmentMinutes,
        totalAvailableMinutes,
        averageUtilizationPercentage,
        totalAssignments,
        totalActualRecordedMinutes
      },
      technicians
    };
  },

  async getUnassignedWorkOrders(query: UnassignedWorkOrdersQuery) {
    const date = getTargetDate(query.date);
    const dayStart = new Date(`${date}T00:00:00.000Z`);
    const dayEnd = new Date(`${date}T23:59:59.999Z`);

    const [unassignedOrders, allTechnicians, dayActiveAssignments] =
      await Promise.all([
        prisma.workOrder.findMany({
          where: { status: WorkOrderStatus.PLANNED },
          include: { requiredSkill: true },
          orderBy: [{ priority: "desc" }, { createdAt: "asc" }]
        }),
        prisma.technician.findMany({
          include: technicianInclude,
          orderBy: { name: "asc" }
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

    const workOrders = unassignedOrders.map((order) => {
      const activeSkilledTechs = allTechnicians.filter(
        (tech) =>
          tech.isActive &&
          tech.skills.some((link) => link.skillId === order.requiredSkillId)
      );

      let reasonCode:
        | "READY_TO_SCHEDULE"
        | "NO_ACTIVE_TECH_WITH_SKILL"
        | "INSUFFICIENT_SHIFT_COVERAGE"
        | "ALL_QUALIFIED_CONFLICT";
      let explanation: string;
      let eligibleTechnicianCount = 0;

      if (activeSkilledTechs.length === 0) {
        reasonCode = "NO_ACTIVE_TECH_WITH_SKILL";
        explanation = `No active technician has the required skill (${order.requiredSkill.name})`;
      } else {
        const techsWithSufficientShift = activeSkilledTechs.filter((tech) => {
          const shift = resolveShiftForUtcDate(tech.shifts, date);
          if (!shift) return false;
          const { shiftStart, shiftEnd } = buildUtcShiftBounds(
            date,
            shift.startTime,
            shift.endTime
          );
          const shiftMins = Math.round(
            (shiftEnd.getTime() - shiftStart.getTime()) / 60000
          );
          return shiftMins >= order.plannedDurationMinutes;
        });

        if (techsWithSufficientShift.length === 0) {
          reasonCode = "INSUFFICIENT_SHIFT_COVERAGE";
          explanation = `No technician has sufficient shift coverage (${order.plannedDurationMinutes} min required)`;
        } else {
          // Evaluate free slots using backend eligibility service
          for (const tech of techsWithSufficientShift) {
            const shift = resolveShiftForUtcDate(tech.shifts, date)!;
            const { shiftStart, shiftEnd } = buildUtcShiftBounds(
              date,
              shift.startTime,
              shift.endTime
            );
            const techAssignments = dayActiveAssignments.filter(
              (a) => a.technicianId === tech.id
            );
            const cap = computeShiftCapacityAndFreeSlots(
              shiftStart,
              shiftEnd,
              techAssignments
            );

            const hasEligibleWindow = cap.freeSlots.some((slot) => {
              if (slot.durationMinutes < order.plannedDurationMinutes) {
                return false;
              }
              const candidateStart = new Date(slot.start);
              const candidateEnd = new Date(
                candidateStart.getTime() + order.plannedDurationMinutes * 60000
              );
              const evalResult = evaluateTechnicianEligibility(tech, {
                requiredSkillId: order.requiredSkillId,
                requiredSkillName: order.requiredSkill.name,
                start: candidateStart,
                end: candidateEnd,
                activeAssignments: techAssignments
              });
              return evalResult.eligible;
            });

            if (hasEligibleWindow) {
              eligibleTechnicianCount += 1;
            }
          }

          if (eligibleTechnicianCount === 0) {
            reasonCode = "ALL_QUALIFIED_CONFLICT";
            explanation = `All qualified technicians have scheduling conflicts on ${date}`;
          } else {
            reasonCode = "READY_TO_SCHEDULE";
            explanation = `${eligibleTechnicianCount} qualified technician(s) available on ${date}`;
          }
        }
      }

      return {
        id: order.id,
        customerReference: order.customerReference,
        jobSummary: order.jobSummary,
        serviceAddress: order.serviceAddress,
        priority: order.priority,
        status: order.status,
        plannedDurationMinutes: order.plannedDurationMinutes,
        requiredSkill: {
          id: order.requiredSkill.id,
          code: order.requiredSkill.code,
          name: order.requiredSkill.name
        },
        qualification: {
          canBeScheduled: eligibleTechnicianCount > 0,
          eligibleTechnicianCount,
          reasonCode,
          explanation
        }
      };
    });

    return { date, workOrders };
  }
};
