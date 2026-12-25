import type { Technician, TechnicianPayload } from "@/types/api";
import { apiRequest } from "./apiClient";

export interface TechnicianFilters {
  search?: string;
  skillId?: string;
  skill?: string;
  requiredSkillId?: string;
  start?: string;
  end?: string;
  excludeWorkOrderId?: string;
  isActive?: "all" | "true" | "false";
}

export const technicianService = {
  async list(filters: TechnicianFilters = {}): Promise<Technician[]> {
    const params = new URLSearchParams();
    if (filters.search?.trim()) {
      params.set("search", filters.search.trim());
    }
    if (filters.skillId) {
      params.set("skillId", filters.skillId);
    }
    if (filters.skill) {
      params.set("skill", filters.skill);
    }
    if (filters.requiredSkillId) {
      params.set("requiredSkillId", filters.requiredSkillId);
    }
    if (filters.start) {
      params.set("start", filters.start);
    }
    if (filters.end) {
      params.set("end", filters.end);
    }
    if (filters.excludeWorkOrderId) {
      params.set("excludeWorkOrderId", filters.excludeWorkOrderId);
    }
    if (filters.isActive === "true" || filters.isActive === "false") {
      params.set("isActive", filters.isActive);
    }

    const query = params.toString();
    const data = await apiRequest<{ technicians: Technician[] }>(
      `/technicians${query ? `?${query}` : ""}`
    );
    return data.technicians;
  },

  async getById(id: string): Promise<Technician> {
    const data = await apiRequest<{ technician: Technician }>(`/technicians/${id}`);
    return data.technician;
  },

  async create(payload: TechnicianPayload): Promise<Technician> {
    const data = await apiRequest<{ technician: Technician }>("/technicians", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    return data.technician;
  },

  async update(id: string, payload: TechnicianPayload): Promise<Technician> {
    const data = await apiRequest<{ technician: Technician }>(`/technicians/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    return data.technician;
  },

  async updateStatus(id: string, isActive: boolean): Promise<Technician> {
    const data = await apiRequest<{ technician: Technician }>(
      `/technicians/${id}/status`,
      {
        method: "PATCH",
        body: JSON.stringify({ isActive })
      }
    );
    return data.technician;
  }
};
