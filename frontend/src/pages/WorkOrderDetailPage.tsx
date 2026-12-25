import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Ban,
  CalendarClock,
  CheckCircle2,
  Play,
  Send
} from "lucide-react";
import {
  PriorityBadge,
  WorkOrderStatusBadge
} from "@/components/common/StatusBadge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CompleteWorkOrderDialog } from "@/forms/CompleteWorkOrderDialog";
import { ApiClientError } from "@/services/apiClient";
import { workOrderService } from "@/services/workOrderService";
import { workflowService } from "@/services/workflowService";
import { useAuth } from "@/store/authContext";
import type { WorkOrder } from "@/types/api";

export function WorkOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();

  const [workOrder, setWorkOrder] = useState<WorkOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const [starting, setStarting] = useState(false);
  const [progressNotes, setProgressNotes] = useState("");
  const [savingProgress, setSavingProgress] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const loadWorkOrder = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await workOrderService.getById(id);
      setWorkOrder(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load work order"
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadWorkOrder();
  }, [loadWorkOrder]);

  const activeAssignment = workOrder?.assignments?.find(
    (a) =>
      a.status === "SCHEDULED" ||
      a.status === "IN_PROGRESS" ||
      a.status === "COMPLETED"
  );

  const isAssignedTech =
    user?.role === "TECHNICIAN" &&
    user.technicianId !== null &&
    activeAssignment?.technicianId === user.technicianId;

  const isDispatcher = user?.role === "DISPATCHER";

  const handleStartWork = async () => {
    if (!workOrder) return;
    setStarting(true);
    setError(null);
    setActionMessage(null);
    try {
      const updated = await workflowService.start(workOrder.id);
      setWorkOrder(updated);
      setActionMessage("Work started and actual start time recorded.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to start work");
    } finally {
      setStarting(false);
    }
  };

  const handleRecordProgress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workOrder) return;
    if (!progressNotes.trim()) {
      setError("Progress notes are required");
      return;
    }

    setSavingProgress(true);
    setError(null);
    setActionMessage(null);
    try {
      const updated = await workflowService.recordProgress(
        workOrder.id,
        progressNotes.trim()
      );
      setWorkOrder(updated);
      setProgressNotes("");
      setActionMessage("Progress update recorded.");
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to record progress"
      );
    } finally {
      setSavingProgress(false);
    }
  };

  const handleCompleteWork = async (payload: {
    completionNotes: string;
    actualDurationMinutes: number;
    actualEndTime: string;
  }) => {
    if (!workOrder) return;
    const updated = await workflowService.complete(workOrder.id, payload);
    setWorkOrder(updated);
    setActionMessage("Work order marked as Completed.");
  };

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workOrder) return;
    setCancelling(true);
    setError(null);
    setActionMessage(null);
    try {
      const updated = await workflowService.cancel(
        workOrder.id,
        cancelReason.trim() || undefined
      );
      setWorkOrder(updated);
      setCancelOpen(false);
      setCancelReason("");
      setActionMessage(
        "Work order cancelled and any scheduled technician capacity released."
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to cancel work order"
      );
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to={user?.role === "TECHNICIAN" ? "/my-jobs" : "/work-orders"}>
            <ArrowLeft className="h-4 w-4" />
            {user?.role === "TECHNICIAN" ? "Back to My Jobs" : "Back to Work Orders"}
          </Link>
        </Button>

        {workOrder && (
          <div className="flex flex-wrap gap-2">
            {isAssignedTech && workOrder.status === "ASSIGNED" && (
              <Button
                size="sm"
                disabled={starting}
                onClick={() => void handleStartWork()}
              >
                <Play className="h-4 w-4" />
                {starting ? "Starting..." : "Start Work"}
              </Button>
            )}

            {isAssignedTech && workOrder.status === "IN_PROGRESS" && (
              <Button size="sm" onClick={() => setCompleteOpen(true)}>
                <CheckCircle2 className="h-4 w-4" />
                Complete Work
              </Button>
            )}

            {isDispatcher &&
              (workOrder.status === "PLANNED" || workOrder.status === "ASSIGNED") && (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/schedule?workOrderId=${workOrder.id}`}>
                      <CalendarClock className="h-4 w-4" />
                      {workOrder.status === "ASSIGNED" ? "Reschedule" : "Schedule"}
                    </Link>
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setCancelOpen(true)}
                  >
                    <Ban className="h-4 w-4" />
                    Cancel Work Order
                  </Button>
                </>
              )}
          </div>
        )}
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {actionMessage && <Alert variant="success">{actionMessage}</Alert>}

      {loading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Loading work order details...
        </Card>
      ) : workOrder ? (
        <>
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-primary">
                    {workOrder.customerReference}
                  </span>
                  <PriorityBadge priority={workOrder.priority} />
                </div>
                <CardTitle className="mt-1 text-xl">{workOrder.jobSummary}</CardTitle>
                <CardDescription>{workOrder.serviceAddress}</CardDescription>
              </div>
              <WorkOrderStatusBadge status={workOrder.status} />
            </CardHeader>

            <CardContent className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-md border border-border p-4">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Required Skill
                  </p>
                  <div className="mt-1.5">
                    <Badge variant="secondary">
                      {workOrder.requiredSkill.name} ({workOrder.requiredSkill.code})
                    </Badge>
                  </div>
                </div>

                <div className="rounded-md border border-border p-4">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Planned Duration
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {workOrder.plannedDurationMinutes} min
                  </p>
                </div>

                <div className="rounded-md border border-border p-4">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Actual Work Duration
                  </p>
                  <p className="mt-1 text-lg font-semibold">
                    {workOrder.actualDurationMinutes !== null
                      ? `${workOrder.actualDurationMinutes} min`
                      : "Not yet recorded"}
                  </p>
                </div>
              </div>

              {activeAssignment && (
                <div className="grid gap-4 rounded-md border border-border bg-muted/20 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <span className="text-xs font-medium uppercase text-muted-foreground">
                      Assigned Technician
                    </span>
                    <p className="mt-1 font-medium">{activeAssignment.technician.name}</p>
                  </div>
                  <div>
                    <span className="text-xs font-medium uppercase text-muted-foreground">
                      Planned Schedule (UTC)
                    </span>
                    <p className="mt-1 font-mono text-xs">
                      {activeAssignment.scheduledStart.slice(0, 10)}{" "}
                      {activeAssignment.scheduledStart.slice(11, 16)}–
                      {activeAssignment.scheduledEnd.slice(11, 16)} UTC
                    </p>
                  </div>
                </div>
              )}

              {(workOrder.startedAt || workOrder.completedAt || workOrder.cancelledAt) && (
                <div className="grid gap-3 rounded-md border border-border p-4 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-muted-foreground">Actual Start:</span>
                    <p className="mt-0.5 font-medium">
                      {workOrder.startedAt
                        ? new Date(workOrder.startedAt).toLocaleString()
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Actual End:</span>
                    <p className="mt-0.5 font-medium">
                      {workOrder.completedAt
                        ? new Date(workOrder.completedAt).toLocaleString()
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Cancelled At:</span>
                    <p className="mt-0.5 font-medium">
                      {workOrder.cancelledAt
                        ? new Date(workOrder.cancelledAt).toLocaleString()
                        : "—"}
                    </p>
                  </div>
                </div>
              )}

              {workOrder.completionNotes && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50/40 p-4">
                  <p className="text-xs font-medium uppercase text-emerald-800">
                    Completion Notes
                  </p>
                  <p className="mt-1 text-sm text-foreground">
                    {workOrder.completionNotes}
                  </p>
                </div>
              )}

              {isAssignedTech && workOrder.status === "IN_PROGRESS" && (
                <form
                  onSubmit={handleRecordProgress}
                  className="space-y-3 rounded-md border border-border bg-muted/20 p-4"
                >
                  <Label htmlFor="progress-notes">Record Progress Update</Label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      id="progress-notes"
                      placeholder="Log diagnostic findings or current work progress..."
                      value={progressNotes}
                      onChange={(e) => setProgressNotes(e.target.value)}
                    />
                    <Button type="submit" variant="outline" disabled={savingProgress}>
                      <Send className="h-4 w-4" />
                      {savingProgress ? "Saving..." : "Log Progress"}
                    </Button>
                  </div>
                </form>
              )}

              <div className="grid gap-2 border-t border-border pt-4 text-xs text-muted-foreground sm:grid-cols-2">
                <div>
                  Created by {workOrder.createdBy.name} ({workOrder.createdBy.role})
                </div>
                <div>Created: {new Date(workOrder.createdAt).toLocaleString()}</div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Schedule Event Audit Trail</CardTitle>
            </CardHeader>
            <CardContent>
              {!workOrder.scheduleEvents || workOrder.scheduleEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No events recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {workOrder.scheduleEvents.map((event) => (
                    <div
                      key={event.id}
                      className="flex flex-col justify-between gap-1 rounded-md border border-border px-4 py-3 text-sm sm:flex-row sm:items-center"
                    >
                      <div>
                        <span className="font-semibold">{event.eventType}</span>
                        {event.newStatus && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            Status: {event.newStatus}
                          </span>
                        )}
                        {event.notes && (
                          <p className="text-xs text-muted-foreground">{event.notes}</p>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {new Date(event.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <CompleteWorkOrderDialog
            open={completeOpen}
            onOpenChange={setCompleteOpen}
            customerReference={workOrder.customerReference}
            plannedDurationMinutes={workOrder.plannedDurationMinutes}
            onComplete={handleCompleteWork}
          />

          <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Cancel Work Order {workOrder.customerReference}</DialogTitle>
                <DialogDescription>
                  Cancelling releases any assigned technician time slot while preserving
                  historical schedule events.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCancelOrder} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cancel-reason">Cancellation Reason (optional)</Label>
                  <Input
                    id="cancel-reason"
                    placeholder="Customer postponed or cancelled request"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCancelOpen(false)}
                  >
                    Keep Work Order
                  </Button>
                  <Button type="submit" variant="destructive" disabled={cancelling}>
                    {cancelling ? "Cancelling..." : "Confirm Cancellation"}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}
