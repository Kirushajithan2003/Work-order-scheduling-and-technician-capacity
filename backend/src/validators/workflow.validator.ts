import { z } from "zod";

export const progressWorkOrderSchema = z.object({
  notes: z
    .string()
    .trim()
    .min(2, "Progress notes are required")
    .max(1000, "Progress notes must be at most 1000 characters")
});

export const completeWorkOrderSchema = z.object({
  completionNotes: z
    .string()
    .trim()
    .min(2, "Completion notes are required")
    .max(2000, "Completion notes must be at most 2000 characters"),
  actualDurationMinutes: z
    .number({
      required_error: "Actual work duration in minutes is required",
      invalid_type_error: "Actual work duration must be a number"
    })
    .int("Actual work duration must be a whole number of minutes")
    .positive("Actual work duration must be greater than 0")
    .max(2880, "Actual work duration cannot exceed 2880 minutes"),
  actualEndTime: z
    .string()
    .datetime({ offset: true, message: "actualEndTime must be a valid ISO-8601 datetime" })
    .optional()
});

export const cancelWorkOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(500, "Cancellation reason must be at most 500 characters")
    .optional()
});

export type ProgressWorkOrderInput = z.infer<typeof progressWorkOrderSchema>;
export type CompleteWorkOrderInput = z.infer<typeof completeWorkOrderSchema>;
export type CancelWorkOrderInput = z.infer<typeof cancelWorkOrderSchema>;
