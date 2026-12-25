import type {
  CreateWorkOrderPayload,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus
} from "@/types/api";
import { apiRequest } from "./apiClient";

export interface WorkOrderFilters {
  search?: string;
  status?: WorkOrderStatus | "";
  priority?: WorkOrderPriority | "";
  requiredSkillId?: string;
}

export const workOrderService = {
  async list(filters: WorkOrderFilters = {}): Promise<WorkOrder[]> {
    const params = new URLSearchParams();
    if (filters.search?.trim()) {
      params.set("search", filters.search.trim());
    }
    if (filters.status) {
      params.set("status", filters.status);
    }
    if (filters.priority) {
      params.set("priority", filters.priority);
    }
    if (filters.requiredSkillId) {
      params.set("requiredSkillId", filters.requiredSkillId);
    }

    const query = params.toString();
    const data = await apiRequest<{ workOrders: WorkOrder[] }>(
      `/work-orders${query ? `?${query}` : ""}`
    );
    return data.workOrders;
  },

  async getById(id: string): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(`/work-orders/${id}`);
    return data.workOrder;
  },

  async create(payload: CreateWorkOrderPayload): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>("/work-orders", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    return data.workOrder;
  }
};
