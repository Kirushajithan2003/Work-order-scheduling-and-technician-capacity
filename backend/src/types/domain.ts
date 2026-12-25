export type UserRole = "DISPATCHER" | "TECHNICIAN" | "MANAGER";

export type WorkOrderPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type WorkOrderStatus =
  | "PLANNED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  technicianId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
