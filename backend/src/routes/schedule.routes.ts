import { Router } from "express";
import { scheduleController } from "../controllers/schedule.controller";
import { authenticateJWT, authorizeRoles } from "../middleware/auth.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import { listScheduleEventsQuerySchema } from "../validators/schedule.validator";

export const scheduleEventRouter = Router();

scheduleEventRouter.use(authenticateJWT);

scheduleEventRouter.get(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ query: listScheduleEventsQuerySchema }),
  scheduleController.listEvents
);
