import { useEffect, useState } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiClientError } from "@/services/apiClient";

const completionSchema = z.object({
  completionNotes: z
    .string()
    .trim()
    .min(2, "Completion notes are required"),
  actualDurationMinutes: z.coerce
    .number()
    .int("Actual duration must be a whole number of minutes")
    .positive("Actual duration must be greater than 0")
    .max(2880),
  actualEndTime: z
    .string()
    .trim()
    .min(1, "Actual end time is required")
});

interface CompleteWorkOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerReference: string;
  plannedDurationMinutes: number;
  onComplete: (payload: {
    completionNotes: string;
    actualDurationMinutes: number;
    actualEndTime: string;
  }) => Promise<void>;
}

function getDefaultEndTimeInput(): string {
  return new Date().toISOString().slice(0, 16);
}

export function CompleteWorkOrderDialog({
  open,
  onOpenChange,
  customerReference,
  plannedDurationMinutes,
  onComplete
}: CompleteWorkOrderDialogProps) {
  const [completionNotes, setCompletionNotes] = useState("");
  const [actualDurationMinutes, setActualDurationMinutes] = useState(
    String(plannedDurationMinutes)
  );
  const [actualEndTime, setActualEndTime] = useState(getDefaultEndTimeInput);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCompletionNotes("");
      setActualDurationMinutes(String(plannedDurationMinutes));
      setActualEndTime(getDefaultEndTimeInput());
      setError(null);
    }
  }, [open, plannedDurationMinutes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = completionSchema.safeParse({
      completionNotes,
      actualDurationMinutes,
      actualEndTime
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid completion details");
      return;
    }

    const isoEndTime = parsed.data.actualEndTime.endsWith("Z")
      ? parsed.data.actualEndTime
      : `${parsed.data.actualEndTime}:00.000Z`;

    if (Number.isNaN(new Date(isoEndTime).getTime())) {
      setError("Actual end time must be a valid date/time");
      return;
    }

    setSubmitting(true);
    try {
      await onComplete({
        completionNotes: parsed.data.completionNotes,
        actualDurationMinutes: parsed.data.actualDurationMinutes,
        actualEndTime: isoEndTime
      });
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to complete work order"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Complete Work Order {customerReference}</DialogTitle>
          <DialogDescription>
            Record completion notes, actual work duration (planned:{" "}
            {plannedDurationMinutes} min), and actual end time.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {error && <Alert variant="destructive">{error}</Alert>}

          <div className="space-y-1.5">
            <Label htmlFor="complete-notes">Completion Notes</Label>
            <textarea
              id="complete-notes"
              rows={3}
              className="flex w-full rounded-md border border-input bg-card px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Describe diagnostics, parts replaced, and verification checks..."
              value={completionNotes}
              onChange={(e) => setCompletionNotes(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="complete-duration">Actual Work Duration (minutes)</Label>
              <Input
                id="complete-duration"
                type="number"
                min={1}
                step={1}
                value={actualDurationMinutes}
                onChange={(e) => setActualDurationMinutes(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="complete-end-time">Actual End Time (UTC)</Label>
              <Input
                id="complete-end-time"
                type="datetime-local"
                value={actualEndTime}
                onChange={(e) => setActualEndTime(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Completing..." : "Confirm Completion"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
