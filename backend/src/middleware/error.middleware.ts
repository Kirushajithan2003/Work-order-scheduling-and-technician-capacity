import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { AppError } from "../utils/errors";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON request body"
      }
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: err.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message
        }))
      }
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {})
      }
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    console.error("Database initialization error:", err.message);
    if (
      err.errorCode === "P1000" ||
      /authentication failed|valid database credentials/i.test(err.message)
    ) {
      res.status(503).json({
        error: {
          code: "DATABASE_AUTH_ERROR",
          message:
            "Database authentication failed. Check DATABASE_URL credentials in backend/.env."
        }
      });
      return;
    }

    if (err.errorCode === "P1003" || /database .* does not exist/i.test(err.message)) {
      res.status(503).json({
        error: {
          code: "DATABASE_NOT_FOUND",
          message:
            "Configured database does not exist. Start PostgreSQL and run 'npm run db:migrate:deploy' from the project root."
        }
      });
      return;
    }

    res.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message:
          "Database service is unavailable. Ensure PostgreSQL is running (or run 'npm run dev' from the project root to start it automatically)."
      }
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientRustPanicError) {
    console.error("Database engine panic:", err.message);
    res.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message:
          "Database service encountered an internal engine error. Ensure PostgreSQL is running and retry."
      }
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P1000") {
      console.error("Database authentication error:", err.message);
      res.status(503).json({
        error: {
          code: "DATABASE_AUTH_ERROR",
          message:
            "Database authentication failed. Check DATABASE_URL credentials in backend/.env."
        }
      });
      return;
    }

    if (err.code === "P1003") {
      console.error("Database missing error:", err.message);
      res.status(503).json({
        error: {
          code: "DATABASE_NOT_FOUND",
          message:
            "Configured database does not exist. Start PostgreSQL and run 'npm run db:migrate:deploy' from the project root."
        }
      });
      return;
    }

    if (
      err.code === "P1001" ||
      err.code === "P1002" ||
      err.code === "P1008" ||
      err.code === "P1017" ||
      err.code === "P2024"
    ) {
      console.error(`Database unavailable (${err.code}):`, err.message);
      res.status(503).json({
        error: {
          code: "DATABASE_UNAVAILABLE",
          message:
            "Database service is unavailable. Ensure PostgreSQL is running (or run 'npm run dev' from the project root to start it automatically)."
        }
      });
      return;
    }

    if (err.code === "P2021" || err.code === "P2022") {
      console.error(`Database schema error (${err.code}):`, err.message);
      res.status(503).json({
        error: {
          code: "DATABASE_SCHEMA_OUTDATED",
          message:
            "Database schema is not initialized or out of date. Run 'npm run db:migrate:deploy && npm run db:seed' from the project root."
        }
      });
      return;
    }

    if (err.code === "P2002") {
      res.status(409).json({
        error: {
          code: "UNIQUE_CONSTRAINT_VIOLATION",
          message: "A record with this unique value already exists",
          details: err.meta
        }
      });
      return;
    }

    if (err.code === "P2003") {
      res.status(400).json({
        error: {
          code: "FOREIGN_KEY_VIOLATION",
          message: "Referenced resource does not exist",
          details: err.meta
        }
      });
      return;
    }

    if (err.code === "P2025") {
      res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Requested resource was not found"
        }
      });
      return;
    }

    if (
      err.message.includes("schedule_assignments_no_overlap") ||
      err.message.includes("23P01")
    ) {
      res.status(409).json({
        error: {
          code: "SCHEDULING_CONFLICT",
          message: "Technician already has an overlapping active assignment"
        }
      });
      return;
    }
  }

  console.error("Unhandled server error:", err);
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected internal error occurred"
    }
  });
}
