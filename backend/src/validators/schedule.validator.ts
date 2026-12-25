import { z } from "zod";

const scheduleBodyBase = z.object({
  scheduledStart: z
    .string()
    .datetime({ offset: true, message: "scheduledStart must be a valid ISO-8601 datetime" }),
  scheduledEnd: z
    .string()
    .datetime({ offset: true, message: "scheduledEnd must be a valid ISO-8601 datetime" }),
  notes: z.string().trim().max(500, "Notes must be at most 500 characters").optional()
});

export const assignWorkOrderSchema = scheduleBodyBase
  .extend({
    technicianId: z.string().uuid("technicianId must be a valid UUID")
  })
  .refine((data) => new Date(data.scheduledStart) < new Date(data.scheduledEnd), {
    path: ["scheduledEnd"],
    message: "Scheduled start must precede scheduled end"
  });

export const rescheduleWorkOrderSchema = scheduleBodyBase
  .extend({
    technicianId: z.string().uuid("technicianId must be a valid UUID").optional()
  })
  .refine((data) => new Date(data.scheduledStart) < new Date(data.scheduledEnd), {
    path: ["scheduledEnd"],
    message: "Scheduled start must precede scheduled end"
  });

export const workOrderScheduleQuerySchema = z.object({
  start: z.string().datetime({ offset: true }).optional(),
  end: z.string().datetime({ offset: true }).optional()
});

export const listScheduleEventsQuerySchema = z.object({
  workOrderId: z.string().uuid().optional(),
  technicianId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD").optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50)
});

export type AssignWorkOrderInput = z.infer<typeof assignWorkOrderSchema>;
export type RescheduleWorkOrderInput = z.infer<typeof rescheduleWorkOrderSchema>;
export type ListScheduleEventsQuery = z.infer<typeof listScheduleEventsQuerySchema>;
