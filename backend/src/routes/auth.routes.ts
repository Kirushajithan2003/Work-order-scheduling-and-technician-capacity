import { Router } from "express";
import { authController } from "../controllers/auth.controller";
import { authenticateJWT } from "../middleware/auth.middleware";
import { validateRequest } from "../middleware/validate.middleware";
import { loginSchema } from "../validators/auth.validator";

export const authRouter = Router();

authRouter.post("/login", validateRequest({ body: loginSchema }), authController.login);
authRouter.get("/me", authenticateJWT, authController.me);
