import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

export const technicianInclude = {
  skills: {
    include: {
      skill: true
    },
    orderBy: {
      skill: {
        name: "asc" as const
      }
    }
  },
  shifts: {
    where: {
      isActive: true
    },
    orderBy: [{ dayOfWeek: "asc" as const }, { createdAt: "asc" as const }]
  }
} satisfies Prisma.TechnicianInclude;

export type TechnicianWithRelations = Prisma.TechnicianGetPayload<{
  include: typeof technicianInclude;
}>;

export const technicianRepository = {
  findMany(filters: { search?: string; skillId?: string; isActive?: boolean }) {
    const where: Prisma.TechnicianWhereInput = {};

    if (typeof filters.isActive === "boolean") {
      where.isActive = filters.isActive;
    }

    if (filters.skillId) {
      where.skills = {
        some: {
          skillId: filters.skillId
        }
      };
    }

    if (filters.search && filters.search.length > 0) {
      where.OR = [
        { name: { contains: filters.search, mode: "insensitive" } },
        { email: { contains: filters.search, mode: "insensitive" } },
        { phone: { contains: filters.search, mode: "insensitive" } }
      ];
    }

    return prisma.technician.findMany({
      where,
      include: technicianInclude,
      orderBy: [{ isActive: "desc" }, { name: "asc" }]
    });
  },

  findById(id: string) {
    return prisma.technician.findUnique({
      where: { id },
      include: technicianInclude
    });
  },

  findByEmail(email: string) {
    return prisma.technician.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } }
    });
  },

  createWithShiftAndSkills(data: {
    name: string;
    email: string;
    phone: string;
    isActive: boolean;
    skillIds: string[];
    dailyShiftStart: string;
    dailyShiftEnd: string;
  }) {
    const uniqueSkillIds = Array.from(new Set(data.skillIds));

    return prisma.$transaction(async (tx) => {
      const created = await tx.technician.create({
        data: {
          name: data.name,
          email: data.email.toLowerCase(),
          phone: data.phone,
          isActive: data.isActive,
          skills: {
            create: uniqueSkillIds.map((skillId) => ({ skillId }))
          },
          shifts: {
            create: {
              dayOfWeek: null,
              shiftDate: null,
              startTime: data.dailyShiftStart,
              endTime: data.dailyShiftEnd,
              isActive: true
            }
          }
        },
        include: technicianInclude
      });

      return created;
    });
  },

  updateWithShiftAndSkills(
    id: string,
    data: {
      name: string;
      email: string;
      phone: string;
      isActive?: boolean;
      skillIds: string[];
      dailyShiftStart: string;
      dailyShiftEnd: string;
    }
  ) {
    const uniqueSkillIds = Array.from(new Set(data.skillIds));

    return prisma.$transaction(async (tx) => {
      await tx.technician.update({
        where: { id },
        data: {
          name: data.name,
          email: data.email.toLowerCase(),
          phone: data.phone,
          ...(typeof data.isActive === "boolean" ? { isActive: data.isActive } : {}),
          version: { increment: 1 }
        }
      });

      await tx.technicianSkill.deleteMany({
        where: { technicianId: id }
      });

      if (uniqueSkillIds.length > 0) {
        await tx.technicianSkill.createMany({
          data: uniqueSkillIds.map((skillId) => ({
            technicianId: id,
            skillId
          }))
        });
      }

      const defaultShift = await tx.shift.findFirst({
        where: {
          technicianId: id,
          dayOfWeek: null,
          shiftDate: null
        },
        orderBy: { createdAt: "asc" }
      });

      if (defaultShift) {
        await tx.shift.update({
          where: { id: defaultShift.id },
          data: {
            startTime: data.dailyShiftStart,
            endTime: data.dailyShiftEnd,
            isActive: true,
            version: { increment: 1 }
          }
        });
      } else {
        await tx.shift.create({
          data: {
            technicianId: id,
            dayOfWeek: null,
            shiftDate: null,
            startTime: data.dailyShiftStart,
            endTime: data.dailyShiftEnd,
            isActive: true
          }
        });
      }

      return tx.technician.findUniqueOrThrow({
        where: { id },
        include: technicianInclude
      });
    });
  },

  updateStatus(id: string, isActive: boolean) {
    return prisma.technician.update({
      where: { id },
      data: {
        isActive,
        version: { increment: 1 }
      },
      include: technicianInclude
    });
  }
};
