import { z } from "zod";

export const createSkillSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Skill name must be at least 2 characters")
    .max(60, "Skill name must be at most 60 characters"),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "Skill code must be 2-20 uppercase letters, numbers, _ or -")
    .optional(),
  description: z.string().trim().max(240, "Description must be at most 240 characters").optional()
});

export type CreateSkillInput = z.infer<typeof createSkillSchema>;
