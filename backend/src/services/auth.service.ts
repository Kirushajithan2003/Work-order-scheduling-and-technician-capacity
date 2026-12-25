import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import { userRepository } from "../repositories/user.repository";
import type { AuthenticatedUser } from "../types/domain";
import { unauthorized } from "../utils/errors";
import type { LoginInput } from "../validators/auth.validator";

export interface LoginResult {
  token: string;
  user: AuthenticatedUser;
}

export const authService = {
  async login(input: LoginInput): Promise<LoginResult> {
    const user = await userRepository.findByEmail(input.email);
    if (!user || !user.isActive) {
      throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw unauthorized("Invalid email or password", "INVALID_CREDENTIALS");
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      technicianId: user.technicianProfile?.id ?? null
    };

    const signOptions: SignOptions = {
      algorithm: "HS256",
      subject: user.id,
      expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"]
    };

    const token = jwt.sign(
      {
        email: user.email,
        role: user.role
      },
      env.JWT_SECRET,
      signOptions
    );

    return {
      token,
      user: authUser
    };
  }
};
