import { z } from "zod";
import { workOrderStatusEnum } from "./workOrder.validator";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const workloadQuerySchema = z.object({
  date: z
    .string()
    .regex(dateRegex, "date must be in YYYY-MM-DD format")
    .optional()
});

export const capacityBoardQuerySchema = z.object({
  date: z
    .string()
    .regex(dateRegex, "date must be in YYYY-MM-DD format")
    .optional(),
  skill: z.string().trim().optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((val) => val === "true")
    .optional(),
  status: workOrderStatusEnum.optional()
});

export const unassignedWorkOrdersQuerySchema = z.object({
  date: z
    .string()
    .regex(dateRegex, "date must be in YYYY-MM-DD format")
    .optional()
});

export type WorkloadQuery = z.infer<typeof workloadQuerySchema>;
export type CapacityBoardQuery = z.infer<typeof capacityBoardQuerySchema>;
export type UnassignedWorkOrdersQuery = z.infer<typeof unassignedWorkOrdersQuerySchema>;
