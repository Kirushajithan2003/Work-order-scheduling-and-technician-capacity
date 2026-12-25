import { prisma } from "../config/prisma";

export const skillRepository = {
  findAll() {
    return prisma.skill.findMany({
      orderBy: { name: "asc" }
    });
  },

  findById(id: string) {
    return prisma.skill.findUnique({
      where: { id }
    });
  },

  findByCodeOrName(identifier: string) {
    return prisma.skill.findFirst({
      where: {
        OR: [
          { code: { equals: identifier, mode: "insensitive" } },
          { name: { equals: identifier, mode: "insensitive" } }
        ]
      }
    });
  },

  findManyByIds(ids: string[]) {
    if (ids.length === 0) {
      return Promise.resolve([]);
    }
    return prisma.skill.findMany({
      where: { id: { in: ids } }
    });
  },

  findByNameOrCode(name: string, code: string) {
    return prisma.skill.findFirst({
      where: {
        OR: [
          { name: { equals: name, mode: "insensitive" } },
          { code: { equals: code, mode: "insensitive" } }
        ]
      }
    });
  },

  create(data: { name: string; code: string; description?: string }) {
    return prisma.skill.create({
      data
    });
  }
};
