import type { AuthUser, LoginResponse } from "@/types/api";
import { apiRequest } from "./apiClient";

export const authService = {
  login(email: string, password: string): Promise<LoginResponse> {
    return apiRequest<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
  },

  me(): Promise<{ user: AuthUser }> {
    return apiRequest<{ user: AuthUser }>("/auth/me");
  }
};
