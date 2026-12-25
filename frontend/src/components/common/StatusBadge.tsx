import { Badge } from "@/components/ui/badge";
import type { WorkOrderPriority, WorkOrderStatus } from "@/types/api";

const statusConfig: Record<
  WorkOrderStatus,
  { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" }
> = {
  PLANNED: { label: "Planned", variant: "secondary" },
  ASSIGNED: { label: "Assigned", variant: "default" },
  IN_PROGRESS: { label: "In Progress", variant: "warning" },
  COMPLETED: { label: "Completed", variant: "success" },
  CANCELLED: { label: "Cancelled", variant: "destructive" }
};

const priorityConfig: Record<
  WorkOrderPriority,
  { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" }
> = {
  LOW: { label: "Low", variant: "secondary" },
  MEDIUM: { label: "Medium", variant: "default" },
  HIGH: { label: "High", variant: "warning" },
  URGENT: { label: "Urgent", variant: "destructive" }
};

export function WorkOrderStatusBadge({ status }: { status: WorkOrderStatus }) {
  const cfg = statusConfig[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: WorkOrderPriority }) {
  const cfg = priorityConfig[priority];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function ActiveStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge variant={isActive ? "success" : "destructive"}>
      {isActive ? "Active" : "Inactive"}
    </Badge>
  );
}
