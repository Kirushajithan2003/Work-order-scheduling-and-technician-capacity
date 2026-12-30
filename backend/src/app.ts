import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { errorHandler } from "./middleware/error.middleware";
import { authRouter } from "./routes/auth.routes";
import { capacityBoardRouter, workloadRouter } from "./routes/capacity.routes";
import { scheduleEventRouter } from "./routes/schedule.routes";
import { skillRouter } from "./routes/skill.routes";
import { technicianRouter } from "./routes/technician.routes";
import { technicianPortalRouter } from "./routes/technicianPortal.routes";
import { workOrderRouter } from "./routes/workOrder.routes";
import { notFound } from "./utils/errors";

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      hsts: env.NODE_ENV === "production",
      contentSecurityPolicy: env.NODE_ENV === "production" ? undefined : false
    })
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
      credentials: true
    })
  );
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.status(200).json({ status: "ok", database: "connected" });
    } catch (err) {
      console.error("Health check database failure:", err instanceof Error ? err.message : err);
      res.status(503).json({
        status: "error",
        database: "unavailable",
        error: {
          code: "DATABASE_UNAVAILABLE",
          message:
            "Database service is unavailable. Ensure PostgreSQL is running (or run 'npm run dev' from the project root to start it automatically)."
        }
      });
    }
  });

  app.get("/openapi.json", (_req, res) => {
    const specPath = path.resolve(__dirname, "../docs/openapi.json");
    const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
    res.status(200).json(spec);
  });

  app.use("/auth", authRouter);
  app.use("/technicians", technicianRouter);
  app.use("/technician", technicianPortalRouter);
  app.use("/skills", skillRouter);
  app.use("/work-orders", workOrderRouter);
  app.use("/schedule-events", scheduleEventRouter);
  app.use("/workload", workloadRouter);
  app.use("/capacity-board", capacityBoardRouter);

  app.use((_req, _res, next) => {
    next(notFound("Endpoint not found", "ROUTE_NOT_FOUND"));
  });

  app.use(errorHandler);

  return app;
}

export const app = createApp();
