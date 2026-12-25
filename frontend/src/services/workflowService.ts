import type { WorkOrder } from "@/types/api";
import { apiRequest } from "./apiClient";

export const workflowService = {
  async listTechnicianWorkOrders(): Promise<WorkOrder[]> {
    const data = await apiRequest<{ workOrders: WorkOrder[] }>(
      "/technician/work-orders"
    );
    return data.workOrders;
  },

  async start(workOrderId: string): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(
      `/work-orders/${workOrderId}/start`,
      { method: "POST" }
    );
    return data.workOrder;
  },

  async recordProgress(workOrderId: string, notes: string): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(
      `/work-orders/${workOrderId}/progress`,
      {
        method: "POST",
        body: JSON.stringify({ notes })
      }
    );
    return data.workOrder;
  },

  async complete(
    workOrderId: string,
    payload: {
      completionNotes: string;
      actualDurationMinutes: number;
      actualEndTime?: string;
    }
  ): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(
      `/work-orders/${workOrderId}/complete`,
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
    return data.workOrder;
  },

  async cancel(workOrderId: string, reason?: string): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(
      `/work-orders/${workOrderId}/cancel`,
      {
        method: "POST",
        body: JSON.stringify(reason ? { reason } : {})
      }
    );
    return data.workOrder;
  }
};
