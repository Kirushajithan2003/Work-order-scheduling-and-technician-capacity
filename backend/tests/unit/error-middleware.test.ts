import { Prisma } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/config/prisma";
import { errorHandler } from "../../src/middleware/error.middleware";

function createMockResponse() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis()
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

describe("Database error handling middleware", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("maps unreachable PrismaClientInitializationError to 503 DATABASE_UNAVAILABLE", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Prisma.PrismaClientInitializationError(
      "Can't reach database server at `127.0.0.1:5433`",
      "6.5.0"
    );
    const res = createMockResponse();

    errorHandler(err, {} as Request, res, vi.fn() as NextFunction);

    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: expect.stringContaining("Database service is unavailable")
      }
    });
  });

  it("maps P1000 authentication PrismaClientInitializationError to 503 DATABASE_AUTH_ERROR", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Prisma.PrismaClientInitializationError(
      "Authentication failed against database server",
      "6.5.0",
      "P1000"
    );
    const res = createMockResponse();

    errorHandler(err, {} as Request, res, vi.fn() as NextFunction);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "DATABASE_AUTH_ERROR",
        message: expect.stringContaining("DATABASE_URL credentials")
      }
    });
  });

  it("maps P1003 missing database PrismaClientInitializationError to 503 DATABASE_NOT_FOUND", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Prisma.PrismaClientInitializationError(
      "Database `workorder_scheduling` does not exist",
      "6.5.0",
      "P1003"
    );
    const res = createMockResponse();

    errorHandler(err, {} as Request, res, vi.fn() as NextFunction);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "DATABASE_NOT_FOUND",
        message: expect.stringContaining("Configured database does not exist")
      }
    });
  });

  it.each(["P1001", "P1002", "P1008", "P1017", "P2024"])(
    "maps PrismaClientKnownRequestError %s to 503 DATABASE_UNAVAILABLE",
    (code) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const err = new Prisma.PrismaClientKnownRequestError("Connection failure", {
        code,
        clientVersion: "6.5.0"
      });
      const res = createMockResponse();

      errorHandler(err, {} as Request, res, vi.fn() as NextFunction);

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: expect.stringContaining("Database service is unavailable")
        }
      });
    }
  );

  it("maps P2021 missing table error to 503 DATABASE_SCHEMA_OUTDATED", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Prisma.PrismaClientKnownRequestError("The table `public.users` does not exist", {
      code: "P2021",
      clientVersion: "6.5.0"
    });
    const res = createMockResponse();

    errorHandler(err, {} as Request, res, vi.fn() as NextFunction);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith({
      error: {
        code: "DATABASE_SCHEMA_OUTDATED",
        message: expect.stringContaining("npm run db:migrate:deploy")
      }
    });
  });

  it("returns 200 on GET /health when database responds and 503 when database fails", async () => {
    const okRes = await request(app).get("/health");
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ status: "ok", database: "connected" });

    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma, "$queryRaw").mockRejectedValueOnce(
      new Prisma.PrismaClientInitializationError(
        "Can't reach database server at `127.0.0.1:5433`",
        "6.5.0"
      )
    );

    const errRes = await request(app).get("/health");
    expect(errRes.status).toBe(503);
    expect(errRes.body).toEqual({
      status: "error",
      database: "unavailable",
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: expect.stringContaining("Database service is unavailable")
      }
    });
  });
});
