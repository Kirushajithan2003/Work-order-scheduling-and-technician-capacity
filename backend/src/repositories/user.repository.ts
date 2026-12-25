import { prisma } from "../config/prisma";

export const userRepository = {
  findByEmail(email: string) {
    return prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      include: {
        technicianProfile: {
          select: { id: true }
        }
      }
    });
  },

  findById(id: string) {
    return prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        technicianProfile: {
          select: { id: true }
        }
      }
    });
  }
};
