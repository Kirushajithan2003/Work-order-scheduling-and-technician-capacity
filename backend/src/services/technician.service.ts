import { AssignmentStatus } from "@prisma/client";
import { prisma } from "../config/prisma";
import { skillRepository } from "../repositories/skill.repository";
import {
  technicianRepository,
  type TechnicianWithRelations
} from "../repositories/technician.repository";
import {
  evaluateTechnicianEligibility,
  mapAssignmentSummary,
  type ExistingAssignmentSummary,
  type TechnicianEligibilityResult
} from "./scheduling.service";
import { badRequest, conflict, notFound } from "../utils/errors";
import { toUtcDateString, validateHalfOpenInterval } from "../utils/interval";
import {
  isTechnicianEligibleForScheduling,
  validateShiftWindow
} from "../utils/shift";
import type {
  CreateTechnicianInput,
  ListTechniciansQuery,
  UpdateTechnicianInput
} from "../validators/technician.validator";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface TechnicianDTO {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  eligibleForScheduling: boolean;
  skills: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  dailyShiftStart: string;
  dailyShiftEnd: string;
  shifts: Array<{
    id: string;
    dayOfWeek: number | null;
    shiftDate: string | null;
    startTime: string;
    endTime: string;
    isActive: boolean;
  }>;
  existingAssignments?: ExistingAssignmentSummary[];
  eligibility?: TechnicianEligibilityResult;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export function toTechnicianDTO(
  tech: TechnicianWithRelations,
  extras?: {
    existingAssignments?: ExistingAssignmentSummary[];
    eligibility?: TechnicianEligibilityResult;
  }
): TechnicianDTO {
  const defaultShift =
    tech.shifts.find((shift) => shift.dayOfWeek === null && shift.shiftDate === null) ??
    tech.shifts[0];

  return {
    id: tech.id,
    userId: tech.userId,
    name: tech.name,
    email: tech.email,
    phone: tech.phone,
    isActive: tech.isActive,
    eligibleForScheduling: isTechnicianEligibleForScheduling(tech),
    skills: tech.skills.map((link) => ({
      id: link.skill.id,
      code: link.skill.code,
      name: link.skill.name
    })),
    dailyShiftStart: defaultShift?.startTime ?? "",
    dailyShiftEnd: defaultShift?.endTime ?? "",
    shifts: tech.shifts.map((shift) => ({
      id: shift.id,
      dayOfWeek: shift.dayOfWeek,
      shiftDate: shift.shiftDate ? shift.shiftDate.toISOString().slice(0, 10) : null,
      startTime: shift.startTime,
      endTime: shift.endTime,
      isActive: shift.isActive
    })),
    ...(extras?.existingAssignments
      ? { existingAssignments: extras.existingAssignments }
      : {}),
    ...(extras?.eligibility ? { eligibility: extras.eligibility } : {}),
    version: tech.version,
    createdAt: tech.createdAt.toISOString(),
    updatedAt: tech.updatedAt.toISOString()
  };
}

async function assertSkillsExist(skillIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(skillIds));
  if (uniqueIds.length === 0) {
    return;
  }

  const found = await skillRepository.findManyByIds(uniqueIds);
  if (found.length !== uniqueIds.length) {
    const foundSet = new Set(found.map((s) => s.id));
    const missing = uniqueIds.filter((id) => !foundSet.has(id));
    throw badRequest(
      "One or more specified skills do not exist",
      { missingSkillIds: missing },
      "INVALID_SKILL_REFERENCE"
    );
  }
}

export const technicianService = {
  async listTechnicians(filters: ListTechniciansQuery): Promise<TechnicianDTO[]> {
    let resolvedSkillId = filters.skillId;
    let resolvedSkillName: string | undefined;

    if (!resolvedSkillId && filters.skill && filters.skill.length > 0) {
      const skill = UUID_REGEX.test(filters.skill)
        ? await skillRepository.findById(filters.skill)
        : await skillRepository.findByCodeOrName(filters.skill);

      if (!skill) {
        return [];
      }
      resolvedSkillId = skill.id;
      resolvedSkillName = skill.name;
    } else if (resolvedSkillId) {
      const skill = await skillRepository.findById(resolvedSkillId);
      resolvedSkillName = skill?.name;
    }

    const evaluationSkillId = filters.requiredSkillId ?? resolvedSkillId;
    if (filters.requiredSkillId && !resolvedSkillName) {
      const evalSkill = await skillRepository.findById(filters.requiredSkillId);
      resolvedSkillName = evalSkill?.name;
    }

    const technicians = await technicianRepository.findMany({
      search: filters.search,
      skillId: resolvedSkillId,
      isActive: filters.isActive
    });

    if (filters.start && filters.end) {
      const { start, end } = validateHalfOpenInterval(filters.start, filters.end);
      const dayDate = toUtcDateString(start);
      const dayStart = new Date(`${dayDate}T00:00:00.000Z`);
      const dayEnd = new Date(`${dayDate}T23:59:59.999Z`);

      const techIds = technicians.map((t) => t.id);
      const dayAssignments =
        techIds.length === 0
          ? []
          : await prisma.scheduleAssignment.findMany({
              where: {
                technicianId: { in: techIds },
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
            });

      return technicians.map((tech) => {
        const techDayAssignments = dayAssignments.filter(
          (a) => a.technicianId === tech.id
        );
        const eligibility = evaluateTechnicianEligibility(tech, {
          requiredSkillId: evaluationSkillId,
          requiredSkillName: resolvedSkillName,
          start,
          end,
          activeAssignments: techDayAssignments,
          excludeWorkOrderId: filters.excludeWorkOrderId
        });

        return toTechnicianDTO(tech, {
          existingAssignments: techDayAssignments.map(mapAssignmentSummary),
          eligibility
        });
      });
    }

    return technicians.map((tech) => toTechnicianDTO(tech));
  },

  async getTechnicianById(id: string): Promise<TechnicianDTO> {
    const technician = await technicianRepository.findById(id);
    if (!technician) {
      throw notFound("Technician not found", "TECHNICIAN_NOT_FOUND");
    }
    return toTechnicianDTO(technician);
  },

  async createTechnician(input: CreateTechnicianInput): Promise<TechnicianDTO> {
    validateShiftWindow(input.dailyShiftStart, input.dailyShiftEnd);

    const existing = await technicianRepository.findByEmail(input.email);
    if (existing) {
      throw conflict(
        `A technician with email '${input.email}' already exists`,
        "TECHNICIAN_EMAIL_EXISTS"
      );
    }

    await assertSkillsExist(input.skillIds);

    const created = await technicianRepository.createWithShiftAndSkills({
      name: input.name,
      email: input.email,
      phone: input.phone,
      isActive: input.isActive,
      skillIds: input.skillIds,
      dailyShiftStart: input.dailyShiftStart,
      dailyShiftEnd: input.dailyShiftEnd
    });

    return toTechnicianDTO(created);
  },

  async updateTechnician(id: string, input: UpdateTechnicianInput): Promise<TechnicianDTO> {
    validateShiftWindow(input.dailyShiftStart, input.dailyShiftEnd);

    const current = await technicianRepository.findById(id);
    if (!current) {
      throw notFound("Technician not found", "TECHNICIAN_NOT_FOUND");
    }

    const emailOwner = await technicianRepository.findByEmail(input.email);
    if (emailOwner && emailOwner.id !== id) {
      throw conflict(
        `Another technician already uses email '${input.email}'`,
        "TECHNICIAN_EMAIL_EXISTS"
      );
    }

    await assertSkillsExist(input.skillIds);

    const updated = await technicianRepository.updateWithShiftAndSkills(id, {
      name: input.name,
      email: input.email,
      phone: input.phone,
      isActive: input.isActive,
      skillIds: input.skillIds,
      dailyShiftStart: input.dailyShiftStart,
      dailyShiftEnd: input.dailyShiftEnd
    });

    return toTechnicianDTO(updated);
  },

  async updateTechnicianStatus(id: string, isActive: boolean): Promise<TechnicianDTO> {
    const current = await technicianRepository.findById(id);
    if (!current) {
      throw notFound("Technician not found", "TECHNICIAN_NOT_FOUND");
    }

    const updated = await technicianRepository.updateStatus(id, isActive);
    return toTechnicianDTO(updated);
  }
};
