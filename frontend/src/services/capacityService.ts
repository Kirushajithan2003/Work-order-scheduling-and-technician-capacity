import type {
  CapacityBoardResponse,
  UnassignedWorkOrdersResponse,
  WorkOrderStatus,
  WorkloadResponse
} from "@/types/api";
import { apiRequest } from "./apiClient";

export const capacityService = {
  getWorkload(date?: string): Promise<WorkloadResponse> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : "";
    return apiRequest<WorkloadResponse>(`/workload${qs}`);
  },

  getCapacityBoard(filters: {
    date?: string;
    skill?: string;
    isActive?: "all" | "true" | "false";
    status?: WorkOrderStatus | "";
  } = {}): Promise<CapacityBoardResponse> {
    const params = new URLSearchParams();
    if (filters.date) params.set("date", filters.date);
    if (filters.skill) params.set("skill", filters.skill);
    if (filters.isActive === "true" || filters.isActive === "false") {
      params.set("isActive", filters.isActive);
    }
    if (filters.status) params.set("status", filters.status);
    const qs = params.toString();
    return apiRequest<CapacityBoardResponse>(`/capacity-board${qs ? `?${qs}` : ""}`);
  },

  getUnassignedWorkOrders(date?: string): Promise<UnassignedWorkOrdersResponse> {
    const qs = date ? `?date=${encodeURIComponent(date)}` : "";
    return apiRequest<UnassignedWorkOrdersResponse>(`/work-orders/unassigned${qs}`);
  }
};
