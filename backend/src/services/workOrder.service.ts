import { skillRepository } from "../repositories/skill.repository";
import { workOrderRepository } from "../repositories/workOrder.repository";
import type { AuthenticatedUser } from "../types/domain";
import { badRequest, forbidden, notFound } from "../utils/errors";
import type {
  CreateWorkOrderInput,
  ListWorkOrdersQuery
} from "../validators/workOrder.validator";

export const workOrderService = {
  async createWorkOrder(input: CreateWorkOrderInput, actor: AuthenticatedUser) {
    const skill = await skillRepository.findById(input.requiredSkillId);
    if (!skill) {
      throw badRequest(
        "Required skill does not exist",
        { requiredSkillId: input.requiredSkillId },
        "INVALID_SKILL_REFERENCE"
      );
    }

    if (input.plannedDurationMinutes <= 0) {
      throw badRequest(
        "Planned duration must be greater than 0",
        undefined,
        "INVALID_DURATION"
      );
    }

    return workOrderRepository.create({
      customerReference: input.customerReference,
      jobSummary: input.jobSummary,
      serviceAddress: input.serviceAddress,
      requiredSkillId: input.requiredSkillId,
      priority: input.priority,
      plannedDurationMinutes: input.plannedDurationMinutes,
      createdById: actor.id
    });
  },

  async listWorkOrders(filters: ListWorkOrdersQuery, actor: AuthenticatedUser) {
    if (actor.role === "TECHNICIAN") {
      if (!actor.technicianId) {
        return [];
      }
      return workOrderRepository.findMany(filters, actor.technicianId);
    }

    return workOrderRepository.findMany(filters);
  },

  async getWorkOrderById(id: string, actor: AuthenticatedUser) {
    const workOrder = await workOrderRepository.findById(id);
    if (!workOrder) {
      throw notFound("Work order not found", "WORK_ORDER_NOT_FOUND");
    }

    if (actor.role === "TECHNICIAN") {
      const assignedToTech =
        actor.technicianId !== null &&
        workOrder.assignments.some(
          (assignment) => assignment.technicianId === actor.technicianId
        );

      if (!assignedToTech) {
        throw forbidden("Technicians can only view work orders assigned to them");
      }
    }

    return workOrder;
  }
};
