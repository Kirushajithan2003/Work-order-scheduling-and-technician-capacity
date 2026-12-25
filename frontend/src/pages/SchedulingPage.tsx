import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarClock, CheckCircle2, Clock, XCircle } from "lucide-react";
import {
  PriorityBadge,
  WorkOrderStatusBadge
} from "@/components/common/StatusBadge";
import { SchedulingDayView } from "@/components/scheduling/SchedulingDayView";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ScheduleActionDialog } from "@/forms/ScheduleActionDialog";
import { ApiClientError } from "@/services/apiClient";
import { scheduleService } from "@/services/scheduleService";
import { technicianService } from "@/services/technicianService";
import { workOrderService } from "@/services/workOrderService";
import { useAuth } from "@/store/authContext";
import type { ScheduleEventItem, Technician, WorkOrder } from "@/types/api";

function addMinutesToTime(startTime: string, minutesToAdd: number): string {
  const [h, m] = startTime.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return "10:00";
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutesToAdd);
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

function getDefaultTomorrowUtcDate(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function SchedulingPage() {
  const { user } = useAuth();
  const isDispatcher = user?.role === "DISPATCHER";
  const [searchParams, setSearchParams] = useSearchParams();
  const initialWorkOrderId = searchParams.get("workOrderId") ?? "";

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState(initialWorkOrderId);
  const [date, setDate] = useState(getDefaultTomorrowUtcDate);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");

  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [events, setEvents] = useState<ScheduleEventItem[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [dialogTech, setDialogTech] = useState<Technician | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const schedulableOrders = useMemo(
    () =>
      workOrders.filter(
        (w) => w.status === "PLANNED" || w.status === "ASSIGNED"
      ),
    [workOrders]
  );

  const selectedOrder = useMemo(
    () => workOrders.find((w) => w.id === selectedOrderId) ?? null,
    [workOrders, selectedOrderId]
  );

  const requestedStartIso = `${date}T${startTime}:00.000Z`;
  const requestedEndIso = `${date}T${endTime}:00.000Z`;
  const timeWindowValid =
    Boolean(date) &&
    Boolean(startTime) &&
    Boolean(endTime) &&
    new Date(requestedStartIso) < new Date(requestedEndIso);

  const loadWorkOrdersAndEvents = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const [orders, eventList] = await Promise.all([
        workOrderService.list(),
        scheduleService.listEvents({ date, limit: 20 })
      ]);
      setWorkOrders(orders);
      setEvents(eventList);

      const firstSchedulable = orders.find(
        (w) => w.status === "PLANNED" || w.status === "ASSIGNED"
      );
      if (firstSchedulable) {
        setSelectedOrderId((prev) => {
          if (prev) return prev;
          setEndTime(addMinutesToTime("09:00", firstSchedulable.plannedDurationMinutes));
          return firstSchedulable.id;
        });
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to load scheduling data"
      );
    } finally {
      setLoadingOrders(false);
    }
  }, [date]);

  useEffect(() => {
    void loadWorkOrdersAndEvents();
  }, [loadWorkOrdersAndEvents]);

  const loadAvailability = useCallback(async () => {
    if (!timeWindowValid || loadingOrders) {
      return;
    }

    setLoadingAvailability(true);
    setError(null);
    try {
      const list = await technicianService.list({
        start: requestedStartIso,
        end: requestedEndIso,
        ...(selectedOrder ? { requiredSkillId: selectedOrder.requiredSkillId } : {}),
        ...(selectedOrder?.status === "ASSIGNED"
          ? { excludeWorkOrderId: selectedOrder.id }
          : {})
      });
      setTechnicians(list);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to evaluate technician availability"
      );
    } finally {
      setLoadingAvailability(false);
    }
  }, [loadingOrders, requestedEndIso, requestedStartIso, selectedOrder, timeWindowValid]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId);
    setSuccessMessage(null);
    if (orderId) {
      setSearchParams({ workOrderId: orderId });
    } else {
      setSearchParams({});
    }
    const order = workOrders.find((w) => w.id === orderId);
    if (order) {
      const activeAssignment = order.assignments?.find(
        (a) => a.status === "SCHEDULED"
      );
      if (order.status === "ASSIGNED" && activeAssignment) {
        setDate(activeAssignment.scheduledStart.slice(0, 10));
        setStartTime(activeAssignment.scheduledStart.slice(11, 16));
        setEndTime(activeAssignment.scheduledEnd.slice(11, 16));
      } else {
        setEndTime(addMinutesToTime(startTime, order.plannedDurationMinutes));
      }
    }
  };

  const handleConfirmSchedule = async (notes: string) => {
    if (!selectedOrder || !dialogTech) return;

    if (selectedOrder.status === "ASSIGNED") {
      await scheduleService.reschedule(selectedOrder.id, {
        technicianId: dialogTech.id,
        scheduledStart: requestedStartIso,
        scheduledEnd: requestedEndIso,
        ...(notes ? { notes } : {})
      });
      setSuccessMessage(
        `Rescheduled ${selectedOrder.customerReference} to ${dialogTech.name} (${startTime}–${endTime} UTC)`
      );
    } else {
      await scheduleService.assign(selectedOrder.id, {
        technicianId: dialogTech.id,
        scheduledStart: requestedStartIso,
        scheduledEnd: requestedEndIso,
        ...(notes ? { notes } : {})
      });
      setSuccessMessage(
        `Assigned ${selectedOrder.customerReference} to ${dialogTech.name} (${startTime}–${endTime} UTC)`
      );
    }

    await Promise.all([loadWorkOrdersAndEvents(), loadAvailability()]);
  };

  const eligibleTechnicians = technicians.filter((t) => t.eligibility?.eligible);
  const ineligibleTechnicians = technicians.filter((t) => !t.eligibility?.eligible);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Dispatch Scheduling
        </h1>
        <p className="text-sm text-muted-foreground">
          Match qualified active technicians within shift hours using conflict-free [start,
          end) scheduling.
        </p>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {successMessage && <Alert variant="success">{successMessage}</Alert>}

      {/* Selection & Time Window Controls */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="h-4 w-4 text-primary" />
            Work Order & Time Window
          </CardTitle>
          <CardDescription>
            Choose a Planned or Assigned work order and specify a UTC shift window.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-4">
            <div className="space-y-1.5 lg:col-span-2">
              <Label htmlFor="sched-work-order">Work Order</Label>
              <Select
                id="sched-work-order"
                value={selectedOrderId}
                onChange={(e) => handleOrderChange(e.target.value)}
                disabled={loadingOrders}
              >
                <option value="">Select a work order...</option>
                {schedulableOrders.map((wo) => (
                  <option key={wo.id} value={wo.id}>
                    {wo.customerReference} ({wo.status}) — {wo.requiredSkill.name} •{" "}
                    {wo.plannedDurationMinutes}m
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sched-date">Service Date (UTC)</Label>
              <Input
                id="sched-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="sched-start">Start (UTC)</Label>
                <Input
                  id="sched-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartTime(nextStart);
                    if (selectedOrder) {
                      setEndTime(
                        addMinutesToTime(nextStart, selectedOrder.plannedDurationMinutes)
                      );
                    }
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sched-end">End (UTC)</Label>
                <Input
                  id="sched-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>
          </div>

          {!timeWindowValid && (
            <Alert variant="destructive">
              Planned start time must precede planned end time.
            </Alert>
          )}

          {selectedOrder && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-muted/30 px-4 py-3 text-sm">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-primary">
                    {selectedOrder.customerReference}
                  </span>
                  <WorkOrderStatusBadge status={selectedOrder.status} />
                  <PriorityBadge priority={selectedOrder.priority} />
                </div>
                <p className="font-medium text-foreground">{selectedOrder.jobSummary}</p>
                <p className="text-xs text-muted-foreground">
                  {selectedOrder.serviceAddress}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1 text-xs">
                <Badge variant="secondary">
                  Required Skill: {selectedOrder.requiredSkill.name}
                </Badge>
                <span className="text-muted-foreground">
                  Planned duration: {selectedOrder.plannedDurationMinutes} min
                </span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Visual Day Calendar / Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Technician Day Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          <SchedulingDayView
            date={date}
            technicians={technicians}
            requestedStartTime={startTime}
            requestedEndTime={endTime}
          />
        </CardContent>
      </Card>

      {/* Eligible & Ineligible Technicians */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Eligible Technicians ({eligibleTechnicians.length})
            </CardTitle>
            <CardDescription>
              Active technicians with matching skill, shift coverage, and no overlap.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loadingAvailability ? (
              <p className="text-sm text-muted-foreground">Checking availability...</p>
            ) : eligibleTechnicians.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No eligible technicians for the selected work order and time window.
              </p>
            ) : (
              eligibleTechnicians.map((tech) => (
                <div
                  key={tech.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="font-semibold text-foreground">{tech.name}</div>
                    <div className="text-xs text-muted-foreground">
                      Shift {tech.dailyShiftStart}–{tech.dailyShiftEnd} UTC •{" "}
                      {(tech.existingAssignments ?? []).length} assignment(s) today
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {tech.skills.map((s) => (
                        <Badge key={s.id} variant="secondary" className="text-[11px]">
                          {s.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  {isDispatcher && selectedOrder && timeWindowValid && (
                    <Button
                      size="sm"
                      onClick={() => {
                        setDialogTech(tech);
                        setDialogOpen(true);
                      }}
                    >
                      {selectedOrder.status === "ASSIGNED" ? "Reschedule" : "Assign"}
                    </Button>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-700">
              <XCircle className="h-4 w-4 text-destructive" />
              Ineligible Technicians ({ineligibleTechnicians.length})
            </CardTitle>
            <CardDescription>
              Reasons reported by the backend scheduling eligibility service.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {loadingAvailability ? (
              <p className="text-sm text-muted-foreground">Checking availability...</p>
            ) : ineligibleTechnicians.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                All technicians are eligible for this slot.
              </p>
            ) : (
              ineligibleTechnicians.map((tech) => (
                <div
                  key={tech.id}
                  className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{tech.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {tech.dailyShiftStart || "--:--"}–{tech.dailyShiftEnd || "--:--"}
                    </span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-destructive">
                    {(tech.eligibility?.reasons ?? []).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                  {(tech.existingAssignments ?? []).length > 0 && (
                    <div className="text-xs text-muted-foreground">
                      Existing:{" "}
                      {(tech.existingAssignments ?? [])
                        .map(
                          (a) =>
                            `${a.customerReference} (${a.scheduledStart.slice(
                              11,
                              16
                            )}–${a.scheduledEnd.slice(11, 16)})`
                        )
                        .join(", ")}
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Schedule Events */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-primary" />
            Schedule Events History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No schedule events recorded for {date}.
            </p>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-1 rounded-md border border-border px-3.5 py-2.5 text-sm sm:flex-row sm:items-center"
                >
                  <div>
                    <span className="font-semibold">{ev.eventType}</span>
                    {ev.workOrder && (
                      <span className="ml-2 font-mono text-xs text-primary">
                        {ev.workOrder.customerReference}
                      </span>
                    )}
                    {ev.technician && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        • {ev.technician.name}
                      </span>
                    )}
                    {ev.notes && (
                      <p className="text-xs text-muted-foreground">{ev.notes}</p>
                    )}
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    {ev.actor && <div>by {ev.actor.name}</div>}
                    <div>{new Date(ev.createdAt).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ScheduleActionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        mode={selectedOrder?.status === "ASSIGNED" ? "reschedule" : "assign"}
        workOrder={selectedOrder}
        technician={dialogTech}
        scheduledStartIso={requestedStartIso}
        scheduledEndIso={requestedEndIso}
        onConfirm={handleConfirmSchedule}
      />
    </div>
  );
}
