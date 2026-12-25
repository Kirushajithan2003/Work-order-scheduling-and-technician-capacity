import { Router } from "express";
import { workflowController } from "../controllers/workflow.controller";
import { authenticateJWT, authorizeRoles } from "../middleware/auth.middleware";

export const technicianPortalRouter = Router();

technicianPortalRouter.use(authenticateJWT);

technicianPortalRouter.get(
  "/work-orders",
  authorizeRoles("TECHNICIAN"),
  workflowController.listTechnicianOrders
);
