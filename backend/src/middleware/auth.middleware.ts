import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import type { UserRole } from "../types/domain";
import { forbidden, unauthorized } from "../utils/errors";

interface JwtPayload {
  sub?: string;
  role?: UserRole;
}

export async function authenticateJWT(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return next(unauthorized("Missing or invalid Authorization header"));
    }

    const token = authHeader.slice("Bearer ".length).trim();
    if (!token) {
      return next(unauthorized("Authentication token is required"));
    }

    let decoded: JwtPayload;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ["HS256"]
      }) as JwtPayload;
    } catch {
      return next(unauthorized("Invalid or expired authentication token", "INVALID_TOKEN"));
    }

    if (!decoded.sub) {
      return next(unauthorized("Invalid token subject", "INVALID_TOKEN"));
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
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

    if (!user || !user.isActive) {
      return next(unauthorized("User account is inactive or not found"));
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      technicianId: user.technicianProfile?.id ?? null
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorizeRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(unauthorized());
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        forbidden(
          `Role ${req.user.role} is not permitted to perform this action`
        )
      );
    }

    next();
  };
}
