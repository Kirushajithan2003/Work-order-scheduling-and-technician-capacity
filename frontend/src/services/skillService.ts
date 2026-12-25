import type { Skill } from "@/types/api";
import { apiRequest } from "./apiClient";

export const skillService = {
  async list(): Promise<Skill[]> {
    const data = await apiRequest<{ skills: Skill[] }>("/skills");
    return data.skills;
  },

  async create(payload: {
    name: string;
    code?: string;
    description?: string;
  }): Promise<Skill> {
    const data = await apiRequest<{ skill: Skill }>("/skills", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    return data.skill;
  }
};
