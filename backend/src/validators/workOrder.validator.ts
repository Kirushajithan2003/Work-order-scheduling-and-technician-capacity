import { z } from "zod";

export const CUSTOMER_REFERENCE_REGEX = /^CUST-[A-Z0-9]{4,12}$/;

export const workOrderPriorityEnum = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
export const workOrderStatusEnum = z.enum([
  "PLANNED",
  "ASSIGNED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED"
]);

export const createWorkOrderSchema = z
  .object({
    customerReference: z
      .string()
      .trim()
      .regex(
        CUSTOMER_REFERENCE_REGEX,
        "Customer reference must match CUST-XXXX (4-12 uppercase alphanumeric characters)"
      ),
    jobSummary: z
      .string()
      .trim()
      .min(5, "Job summary must be at least 5 characters")
      .max(300, "Job summary must be at most 300 characters"),
    serviceAddress: z
      .string()
      .trim()
      .min(5, "Service address must be at least 5 characters")
      .max(300, "Service address must be at most 300 characters"),
    requiredSkillId: z.string().uuid("Required skill must be a valid UUID"),
    priority: workOrderPriorityEnum.default("MEDIUM"),
    plannedDurationMinutes: z
      .number({
        required_error: "Planned duration in minutes is required",
        invalid_type_error: "Planned duration must be a number"
      })
      .int("Planned duration must be a whole number of minutes")
      .positive("Planned duration must be greater than 0")
      .max(1440, "Planned duration cannot exceed 1440 minutes")
  })
  .strict();

export const listWorkOrdersQuerySchema = z.object({
  status: workOrderStatusEnum.optional(),
  priority: workOrderPriorityEnum.optional(),
  requiredSkillId: z.string().uuid("requiredSkillId must be a valid UUID").optional(),
  search: z.string().trim().optional()
});

export const workOrderIdParamSchema = z.object({
  id: z.string().uuid("Work order ID must be a valid UUID")
});

export type CreateWorkOrderInput = z.infer<typeof createWorkOrderSchema>;
export type ListWorkOrdersQuery = z.infer<typeof listWorkOrdersQuerySchema>;
