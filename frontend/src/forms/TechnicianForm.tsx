import { useState } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkillCreateDialog } from "@/forms/SkillCreateDialog";
import { ApiClientError } from "@/services/apiClient";
import type { Skill, TechnicianPayload } from "@/types/api";
import { cn } from "@/lib/utils";

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const technicianFormSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
    email: z.string().trim().email("Enter a valid email address"),
    phone: z
      .string()
      .trim()
      .regex(/^[+]?[\d\s().-]{7,25}$/, "Enter a valid phone number (7-25 characters)"),
    isActive: z.boolean(),
    skillIds: z.array(z.string()),
    dailyShiftStart: z
      .string()
      .trim()
      .regex(timeRegex, "Shift start must be in HH:mm 24-hour format"),
    dailyShiftEnd: z
      .string()
      .trim()
      .regex(timeRegex, "Shift end must be in HH:mm 24-hour format")
  })
  .superRefine((data, ctx) => {
    if (timeRegex.test(data.dailyShiftStart) && timeRegex.test(data.dailyShiftEnd)) {
      if (toMinutes(data.dailyShiftStart) >= toMinutes(data.dailyShiftEnd)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dailyShiftEnd"],
          message: "Daily shift start must precede daily shift end"
        });
      }
    }
  });

interface TechnicianFormProps {
  initialValues?: TechnicianPayload;
  skills: Skill[];
  onSkillCreated: (skill: Skill) => void;
  onSubmit: (values: TechnicianPayload) => Promise<void>;
  onCancel: () => void;
  submitLabel: string;
}

export function TechnicianForm({
  initialValues,
  skills,
  onSkillCreated,
  onSubmit,
  onCancel,
  submitLabel
}: TechnicianFormProps) {
  const [name, setName] = useState(initialValues?.name ?? "");
  const [email, setEmail] = useState(initialValues?.email ?? "");
  const [phone, setPhone] = useState(initialValues?.phone ?? "");
  const [isActive, setIsActive] = useState(initialValues?.isActive ?? true);
  const [skillIds, setSkillIds] = useState<string[]>(initialValues?.skillIds ?? []);
  const [dailyShiftStart, setDailyShiftStart] = useState(
    initialValues?.dailyShiftStart ?? "08:00"
  );
  const [dailyShiftEnd, setDailyShiftEnd] = useState(
    initialValues?.dailyShiftEnd ?? "17:00"
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const toggleSkill = (skillId: string) => {
    setSkillIds((prev) =>
      prev.includes(skillId) ? prev.filter((id) => id !== skillId) : [...prev, skillId]
    );
  };

  const handleSkillCreated = (skill: Skill) => {
    onSkillCreated(skill);
    setSkillIds((prev) => (prev.includes(skill.id) ? prev : [...prev, skill.id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = technicianFormSchema.safeParse({
      name,
      email,
      phone,
      isActive,
      skillIds,
      dailyShiftStart,
      dailyShiftEnd
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setFormError("Please fix the highlighted validation errors.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        if (err.details) {
          const nextErrors: Record<string, string> = {};
          for (const d of err.details) {
            if (d.field && !nextErrors[d.field]) {
              nextErrors[d.field] = d.message;
            }
          }
          setFieldErrors(nextErrors);
        }
      } else {
        setFormError("An unexpected error occurred while saving technician");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {formError && <Alert variant="destructive">{formError}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="tech-name">Full Name</Label>
          <Input
            id="tech-name"
            placeholder="e.g., Jordan Taylor"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {fieldErrors.name && (
            <p className="text-xs text-destructive">{fieldErrors.name}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tech-email">Email</Label>
          <Input
            id="tech-email"
            type="email"
            placeholder="jordan.taylor@fieldops.local"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {fieldErrors.email && (
            <p className="text-xs text-destructive">{fieldErrors.email}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tech-phone">Phone</Label>
          <Input
            id="tech-phone"
            placeholder="+1-555-0140"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          {fieldErrors.phone && (
            <p className="text-xs text-destructive">{fieldErrors.phone}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tech-active">Active Status</Label>
          <div className="flex h-10 items-center gap-3 rounded-md border border-input bg-card px-3">
            <input
              id="tech-active"
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
            />
            <span className="text-sm text-foreground">
              {isActive ? "Active (eligible for scheduling)" : "Inactive (ineligible)"}
            </span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="shift-start">Daily Shift Start (24h)</Label>
          <Input
            id="shift-start"
            type="time"
            value={dailyShiftStart}
            onChange={(e) => setDailyShiftStart(e.target.value)}
          />
          {fieldErrors.dailyShiftStart && (
            <p className="text-xs text-destructive">{fieldErrors.dailyShiftStart}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="shift-end">Daily Shift End (24h)</Label>
          <Input
            id="shift-end"
            type="time"
            value={dailyShiftEnd}
            onChange={(e) => setDailyShiftEnd(e.target.value)}
          />
          {fieldErrors.dailyShiftEnd && (
            <p className="text-xs text-destructive">{fieldErrors.dailyShiftEnd}</p>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <Label>Skill Tags</Label>
          <SkillCreateDialog onCreated={handleSkillCreated} />
        </div>

        {skills.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No skills available yet. Use &ldquo;New Skill&rdquo; to add one.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {skills.map((skill) => {
              const selected = skillIds.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => toggleSkill(skill.id)}
                  aria-pressed={selected}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted"
                  )}
                >
                  <span>{skill.name}</span>
                  <span className="opacity-70">({skill.code})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Saving..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
