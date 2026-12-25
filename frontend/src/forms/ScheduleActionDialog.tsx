import { useEffect, useState } from "react";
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
import type { Technician, WorkOrder } from "@/types/api";

interface ScheduleActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "assign" | "reschedule";
  workOrder: WorkOrder | null;
  technician: Technician | null;
  scheduledStartIso: string;
  scheduledEndIso: string;
  onConfirm: (notes: string) => Promise<void>;
}

export function ScheduleActionDialog({
  open,
  onOpenChange,
  mode,
  workOrder,
  technician,
  scheduledStartIso,
  scheduledEndIso,
  onConfirm
}: ScheduleActionDialogProps) {
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reasons, setReasons] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setNotes("");
      setError(null);
      setReasons([]);
    }
  }, [open, technician?.id, workOrder?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setReasons([]);
    setSubmitting(true);
    try {
      await onConfirm(notes.trim());
      onOpenChange(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        const maybeDetails = err.details as unknown as
          | { reasons?: string[] }
          | undefined;
        if (maybeDetails && Array.isArray(maybeDetails.reasons)) {
          setReasons(maybeDetails.reasons);
        }
      } else {
        setError("Scheduling request failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {mode === "assign" ? "Confirm Work Order Assignment" : "Confirm Reschedule"}
          </DialogTitle>
          <DialogDescription>
            {workOrder
              ? `${workOrder.customerReference} — ${workOrder.jobSummary}`
              : "Review schedule window before confirming."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <div className="font-medium">{error}</div>
              {reasons.length > 0 && (
                <ul className="mt-1 list-disc pl-4 text-xs">
                  {reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
            </Alert>
          )}

          <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3 text-sm">
            <div>
              <span className="text-muted-foreground">Technician: </span>
              <span className="font-semibold">{technician?.name}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Window (UTC): </span>
              <span className="font-mono text-xs">
                {scheduledStartIso.slice(0, 16).replace("T", " ")} →{" "}
                {scheduledEndIso.slice(11, 16)}
              </span>
            </div>
            {technician && (
              <div>
                <span className="text-muted-foreground">Shift: </span>
                <span className="font-mono text-xs">
                  {technician.dailyShiftStart}–{technician.dailyShiftEnd} UTC
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="schedule-notes">Dispatch Notes (optional)</Label>
            <Input
              id="schedule-notes"
              placeholder={
                mode === "assign"
                  ? "Arrival instructions or gate access code"
                  : "Reason for schedule adjustment"
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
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
              {submitting
                ? "Saving..."
                : mode === "assign"
                  ? "Assign Technician"
                  : "Save Reschedule"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
