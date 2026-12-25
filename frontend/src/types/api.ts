export type UserRole = "DISPATCHER" | "TECHNICIAN" | "MANAGER";

export type WorkOrderPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type WorkOrderStatus =
  | "PLANNED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  technicianId: string | null;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface Skill {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Shift {
  id: string;
  dayOfWeek: number | null;
  shiftDate: string | null;
  startTime: string;
  endTime: string;
  isActive: boolean;
}

export interface ExistingAssignmentSummary {
  id: string;
  workOrderId: string;
  customerReference: string;
  jobSummary: string;
  status: string;
  scheduledStart: string;
  scheduledEnd: string;
}

export interface TechnicianEligibilityResult {
  eligible: boolean;
  reasons: string[];
  shiftWindow: { startTime: string; endTime: string } | null;
  conflictingAssignments: ExistingAssignmentSummary[];
}

export interface Technician {
  id: string;
  userId: string | null;
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  eligibleForScheduling: boolean;
  skills: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  dailyShiftStart: string;
  dailyShiftEnd: string;
  shifts: Shift[];
  existingAssignments?: ExistingAssignmentSummary[];
  eligibility?: TechnicianEligibilityResult;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface TechnicianPayload {
  name: string;
  email: string;
  phone: string;
  isActive: boolean;
  skillIds: string[];
  dailyShiftStart: string;
  dailyShiftEnd: string;
}

export interface ScheduleEventItem {
  id: string;
  eventType: string;
  previousStatus: string | null;
  newStatus: string | null;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  notes: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  workOrder?: {
    id: string;
    customerReference: string;
    jobSummary: string;
    status: WorkOrderStatus;
    priority: WorkOrderPriority;
  } | null;
  actor?: {
    id: string;
    name: string;
    role: UserRole;
  } | null;
  technician?: {
    id: string;
    name: string;
  } | null;
}

export interface TechnicianEvaluationItem {
  technicianId: string;
  name: string;
  email: string;
  isActive: boolean;
  dailyShiftStart: string;
  dailyShiftEnd: string;
  skills: Array<{ id: string; code: string; name: string }>;
  eligible: boolean;
  reasons: string[];
  existingAssignments: ExistingAssignmentSummary[];
}

export interface WorkOrderScheduleResponse {
  workOrder: WorkOrder;
  activeAssignment: {
    id: string;
    technicianId: string;
    scheduledStart: string;
    scheduledEnd: string;
    status: string;
    technician: {
      id: string;
      name: string;
      email: string;
      phone?: string;
    };
  } | null;
  assignments: Array<{
    id: string;
    technicianId: string;
    scheduledStart: string;
    scheduledEnd: string;
    status: string;
    notes?: string | null;
    technician: {
      id: string;
      name: string;
      email: string;
    };
  }>;
  events: ScheduleEventItem[];
  technicianEvaluations?: TechnicianEvaluationItem[];
}

export interface FreeSlot {
  start: string;
  end: string;
  durationMinutes: number;
}

export interface CapacityAssignmentItem {
  id: string;
  workOrderId: string;
  customerReference: string;
  jobSummary: string;
  workOrderStatus: WorkOrderStatus;
  assignmentStatus: string;
  priority: WorkOrderPriority;
  plannedDurationMinutes: number;
  actualDurationMinutes: number | null;
  scheduledStart: string;
  scheduledEnd: string;
}

export interface CapacityBoardTechnicianRow {
  technicianId: string;
  name: string;
  email: string;
  isActive: boolean;
  skills: Array<{ id: string; code: string; name: string }>;
  shift: {
    startTime: string;
    endTime: string;
    shiftStartIso: string;
    shiftEndIso: string;
  } | null;
  shiftDurationMinutes: number;
  plannedAssignmentMinutes: number;
  availableMinutes: number;
  utilizationPercentage: number;
  assignmentCount: number;
  actualRecordedMinutes: number;
  freeSlots: FreeSlot[];
  assignments: CapacityAssignmentItem[];
}

export interface CapacityBoardResponse {
  date: string;
  filters: {
    skill: string | null;
    isActive: boolean | null;
    status: WorkOrderStatus | null;
  };
  technicians: CapacityBoardTechnicianRow[];
}

export interface WorkloadTechnicianItem {
  technicianId: string;
  name: string;
  isActive: boolean;
  shiftStart: string | null;
  shiftEnd: string | null;
  shiftDurationMinutes: number;
  totalPlannedAssignmentMinutes: number;
  availableMinutes: number;
  utilizationPercentage: number;
  assignmentCount: number;
  actualRecordedMinutes: number;
}

export interface WorkloadResponse {
  date: string;
  summary: {
    totalTechnicians: number;
    activeTechnicians: number;
    totalShiftMinutes: number;
    totalPlannedAssignmentMinutes: number;
    totalAvailableMinutes: number;
    averageUtilizationPercentage: number;
    totalAssignments: number;
    totalActualRecordedMinutes: number;
  };
  technicians: WorkloadTechnicianItem[];
}

export interface UnassignedWorkOrderItem {
  id: string;
  customerReference: string;
  jobSummary: string;
  serviceAddress: string;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  plannedDurationMinutes: number;
  requiredSkill: {
    id: string;
    code: string;
    name: string;
  };
  qualification: {
    canBeScheduled: boolean;
    eligibleTechnicianCount: number;
    reasonCode:
      | "READY_TO_SCHEDULE"
      | "NO_ACTIVE_TECH_WITH_SKILL"
      | "INSUFFICIENT_SHIFT_COVERAGE"
      | "ALL_QUALIFIED_CONFLICT";
    explanation: string;
  };
}

export interface UnassignedWorkOrdersResponse {
  date: string;
  workOrders: UnassignedWorkOrderItem[];
}

export interface WorkOrder {
  id: string;
  customerReference: string;
  jobSummary: string;
  serviceAddress: string;
  requiredSkillId: string;
  requiredSkill: Skill;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  plannedDurationMinutes: number;
  actualDurationMinutes: number | null;
  completionNotes: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  createdById: string;
  createdBy: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
  };
  assignments?: Array<{
    id: string;
    technicianId: string;
    scheduledStart: string;
    scheduledEnd: string;
    status: string;
    technician: {
      id: string;
      name: string;
      email: string;
    };
  }>;
  scheduleEvents?: ScheduleEventItem[];
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWorkOrderPayload {
  customerReference: string;
  jobSummary: string;
  serviceAddress: string;
  requiredSkillId: string;
  priority: WorkOrderPriority;
  plannedDurationMinutes: number;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetail[] | unknown;
  };
}
