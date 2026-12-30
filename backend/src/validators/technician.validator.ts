import { z } from "zod";
import { TIME_24H_REGEX, parseShiftMinutes } from "../utils/shift";

const phoneRegex = /^[+]?[\d\s().-]{7,25}$/;

const baseTechnicianSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Technician name must be at least 2 characters")
    .max(120, "Technician name must be at most 120 characters"),
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(phoneRegex, "Valid phone number is required (7-25 characters)"),
  isActive: z.boolean().optional().default(true),
  skillIds: z.array(z.string().uuid("Each skill ID must be a valid UUID")).optional().default([]),
  dailyShiftStart: z
    .string()
    .trim()
    .regex(TIME_24H_REGEX, "Daily shift start must be in HH:mm 24-hour format"),
  dailyShiftEnd: z
    .string()
    .trim()
    .regex(TIME_24H_REGEX, "Daily shift end must be in HH:mm 24-hour format")
});

function withShiftChronologyValidation<T extends z.ZodObject<z.ZodRawShape>>(schema: T) {
  return schema.superRefine((data, ctx) => {
    const shift = data as unknown as { dailyShiftStart: string; dailyShiftEnd: string };
    const start = parseShiftMinutes(shift.dailyShiftStart);
    const end = parseShiftMinutes(shift.dailyShiftEnd);
    if (start !== null && end !== null && start >= end) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["dailyShiftEnd"],
        message: "Daily shift start must precede daily shift end"
      });
    }
  });
}

export const createTechnicianSchema = withShiftChronologyValidation(baseTechnicianSchema);

export const updateTechnicianSchema = withShiftChronologyValidation(
  baseTechnicianSchema.extend({
    isActive: z.boolean().optional()
  })
);

export const updateTechnicianStatusSchema = z.object({
  isActive: z.boolean({ error: "isActive boolean is required" })
});

export const listTechniciansQuerySchema = z.object({
  search: z.string().trim().optional(),
  skillId: z.string().uuid("skillId filter must be a valid UUID").optional(),
  skill: z.string().trim().optional(),
  requiredSkillId: z.string().uuid("requiredSkillId must be a valid UUID").optional(),
  start: z.string().datetime({ offset: true }).optional(),
  end: z.string().datetime({ offset: true }).optional(),
  excludeWorkOrderId: z.string().uuid().optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((val) => val === "true")
    .optional()
});

export const technicianIdParamSchema = z.object({
  id: z.string().uuid("Technician ID must be a valid UUID")
});

export type CreateTechnicianInput = z.infer<typeof createTechnicianSchema>;
export type UpdateTechnicianInput = z.infer<typeof updateTechnicianSchema>;
export type UpdateTechnicianStatusInput = z.infer<typeof updateTechnicianStatusSchema>;
export type ListTechniciansQuery = z.infer<typeof listTechniciansQuerySchema>;
