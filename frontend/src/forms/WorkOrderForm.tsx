import { useState } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ApiClientError } from "@/services/apiClient";
import type {
  CreateWorkOrderPayload,
  Skill,
  WorkOrderPriority
} from "@/types/api";

const CUSTOMER_REFERENCE_REGEX = /^CUST-[A-Z0-9]{4,12}$/;

const workOrderFormSchema = z.object({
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
    .max(300),
  serviceAddress: z
    .string()
    .trim()
    .min(5, "Service address must be at least 5 characters")
    .max(300),
  requiredSkillId: z.string().uuid("Select a required skill"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  plannedDurationMinutes: z.coerce
    .number()
    .int("Planned duration must be a whole number of minutes")
    .positive("Planned duration must be greater than 0")
    .max(1440, "Planned duration cannot exceed 1440 minutes")
});

interface WorkOrderFormProps {
  skills: Skill[];
  onSubmit: (values: CreateWorkOrderPayload) => Promise<void>;
  onCancel: () => void;
}

export function WorkOrderForm({ skills, onSubmit, onCancel }: WorkOrderFormProps) {
  const [customerReference, setCustomerReference] = useState("");
  const [jobSummary, setJobSummary] = useState("");
  const [serviceAddress, setServiceAddress] = useState("");
  const [requiredSkillId, setRequiredSkillId] = useState("");
  const [priority, setPriority] = useState<WorkOrderPriority>("MEDIUM");
  const [plannedDurationMinutes, setPlannedDurationMinutes] = useState("60");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = workOrderFormSchema.safeParse({
      customerReference,
      jobSummary,
      serviceAddress,
      requiredSkillId,
      priority,
      plannedDurationMinutes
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
        setFormError("Failed to create work order");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {formError && <Alert variant="destructive">{formError}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wo-customer-ref">Customer Reference</Label>
          <Input
            id="wo-customer-ref"
            placeholder="CUST-1005"
            value={customerReference}
            onChange={(e) => setCustomerReference(e.target.value.toUpperCase())}
          />
          <p className="text-[11px] text-muted-foreground">
            Required format: CUST-XXXX (4-12 uppercase alphanumeric characters)
          </p>
          {fieldErrors.customerReference && (
            <p className="text-xs text-destructive">{fieldErrors.customerReference}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wo-priority">Priority</Label>
          <Select
            id="wo-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as WorkOrderPriority)}
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </Select>
          {fieldErrors.priority && (
            <p className="text-xs text-destructive">{fieldErrors.priority}</p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="wo-summary">Job Summary</Label>
        <Input
          id="wo-summary"
          placeholder="Inspect rooftop HVAC unit compressor and refrigerant pressure"
          value={jobSummary}
          onChange={(e) => setJobSummary(e.target.value)}
        />
        {fieldErrors.jobSummary && (
          <p className="text-xs text-destructive">{fieldErrors.jobSummary}</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="wo-address">Service Address</Label>
        <Input
          id="wo-address"
          placeholder="500 Oakwood Industrial Way, Suite 12"
          value={serviceAddress}
          onChange={(e) => setServiceAddress(e.target.value)}
        />
        {fieldErrors.serviceAddress && (
          <p className="text-xs text-destructive">{fieldErrors.serviceAddress}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wo-skill">Required Skill</Label>
          <Select
            id="wo-skill"
            value={requiredSkillId}
            onChange={(e) => setRequiredSkillId(e.target.value)}
          >
            <option value="">Select required skill...</option>
            {skills.map((skill) => (
              <option key={skill.id} value={skill.id}>
                {skill.name} ({skill.code})
              </option>
            ))}
          </Select>
          {fieldErrors.requiredSkillId && (
            <p className="text-xs text-destructive">{fieldErrors.requiredSkillId}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="wo-duration">Planned Duration (minutes)</Label>
          <Input
            id="wo-duration"
            type="number"
            min={1}
            max={1440}
            step={1}
            value={plannedDurationMinutes}
            onChange={(e) => setPlannedDurationMinutes(e.target.value)}
          />
          <p className="text-[11px] text-muted-foreground">
            Expected planning estimate (kept separate from actual work duration).
          </p>
          {fieldErrors.plannedDurationMinutes && (
            <p className="text-xs text-destructive">{fieldErrors.plannedDurationMinutes}</p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting ? "Creating..." : "Create Work Order"}
        </Button>
      </div>
    </form>
  );
}
