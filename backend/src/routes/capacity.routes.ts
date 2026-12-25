import { Router } from "express";
import { capacityController } from "../controllers/capacity.controller";
import { authenticateJWT, authorizeRoles } from "../middleware/auth.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import {
  capacityBoardQuerySchema,
  workloadQuerySchema
} from "../validators/capacity.validator";

export const workloadRouter = Router();
workloadRouter.use(authenticateJWT);
workloadRouter.get(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ query: workloadQuerySchema }),
  capacityController.getWorkload
);

export const capacityBoardRouter = Router();
capacityBoardRouter.use(authenticateJWT);
capacityBoardRouter.get(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ query: capacityBoardQuerySchema }),
  capacityController.getCapacityBoard
);
