import { Router } from "express";
import { technicianController } from "../controllers/technician.controller";
import { authenticateJWT, authorizeRoles } from "../middleware/auth.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import {
  createTechnicianSchema,
  listTechniciansQuerySchema,
  technicianIdParamSchema,
  updateTechnicianSchema,
  updateTechnicianStatusSchema
} from "../validators/technician.validator";

export const technicianRouter = Router();

technicianRouter.use(authenticateJWT);

technicianRouter.get(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN"),
  validateRequest({ query: listTechniciansQuerySchema }),
  technicianController.list
);

technicianRouter.post(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ body: createTechnicianSchema }),
  technicianController.create
);

technicianRouter.get(
  "/:id",
  authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN"),
  validateRequest({ params: technicianIdParamSchema }),
  technicianController.getById
);

technicianRouter.put(
  "/:id",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ params: technicianIdParamSchema, body: updateTechnicianSchema }),
  technicianController.update
);

technicianRouter.patch(
  "/:id/status",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({
    params: technicianIdParamSchema,
    body: updateTechnicianStatusSchema
  }),
  technicianController.updateStatus
);
