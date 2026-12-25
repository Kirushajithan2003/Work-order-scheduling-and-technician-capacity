import type {
  ScheduleEventItem,
  WorkOrder,
  WorkOrderScheduleResponse
} from "@/types/api";
import { apiRequest } from "./apiClient";

export const scheduleService = {
  async assign(
    workOrderId: string,
    payload: {
      technicianId: string;
      scheduledStart: string;
      scheduledEnd: string;
      notes?: string;
    }
  ): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(
      `/work-orders/${workOrderId}/assign`,
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
    return data.workOrder;
  },

  async reschedule(
    workOrderId: string,
    payload: {
      technicianId?: string;
      scheduledStart: string;
      scheduledEnd: string;
      notes?: string;
    }
  ): Promise<WorkOrder> {
    const data = await apiRequest<{ workOrder: WorkOrder }>(
      `/work-orders/${workOrderId}/reschedule`,
      {
        method: "POST",
        body: JSON.stringify(payload)
      }
    );
    return data.workOrder;
  },

  getWorkOrderSchedule(
    workOrderId: string,
    window?: { start: string; end: string }
  ): Promise<WorkOrderScheduleResponse> {
    const params = new URLSearchParams();
    if (window?.start) params.set("start", window.start);
    if (window?.end) params.set("end", window.end);
    const qs = params.toString();
    return apiRequest<WorkOrderScheduleResponse>(
      `/work-orders/${workOrderId}/schedule${qs ? `?${qs}` : ""}`
    );
  },

  async listEvents(filters: {
    workOrderId?: string;
    technicianId?: string;
    date?: string;
    limit?: number;
  } = {}): Promise<ScheduleEventItem[]> {
    const params = new URLSearchParams();
    if (filters.workOrderId) params.set("workOrderId", filters.workOrderId);
    if (filters.technicianId) params.set("technicianId", filters.technicianId);
    if (filters.date) params.set("date", filters.date);
    if (filters.limit) params.set("limit", String(filters.limit));
    const qs = params.toString();
    const data = await apiRequest<{ events: ScheduleEventItem[] }>(
      `/schedule-events${qs ? `?${qs}` : ""}`
    );
    return data.events;
  }
};
