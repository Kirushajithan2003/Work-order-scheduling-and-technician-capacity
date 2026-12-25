import { Router } from "express";
import { skillController } from "../controllers/skill.controller";
import { authenticateJWT, authorizeRoles } from "../middleware/auth.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import { createSkillSchema } from "../validators/skill.validator";

export const skillRouter = Router();

skillRouter.use(authenticateJWT);

skillRouter.get("/", authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN"), skillController.list);

skillRouter.post(
  "/",
  authorizeRoles("DISPATCHER", "MANAGER"),
  validateRequest({ body: createSkillSchema }),
  skillController.create
);
