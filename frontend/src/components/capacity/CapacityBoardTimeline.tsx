import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import type { CapacityBoardTechnicianRow, WorkOrderStatus } from "@/types/api";
import { cn } from "@/lib/utils";

const AXIS_START_MIN = 6 * 60;
const AXIS_END_MIN = 22 * 60;
const AXIS_SPAN = AXIS_END_MIN - AXIS_START_MIN;
const ticks = [6, 8, 10, 12, 14, 16, 18, 20, 22];

function isoToUtcMinutes(iso: string): number {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function toPercent(minutes: number): number {
  const clamped = Math.max(AXIS_START_MIN, Math.min(AXIS_END_MIN, minutes));
  return ((clamped - AXIS_START_MIN) / AXIS_SPAN) * 100;
}

const statusBlockColors: Record<WorkOrderStatus, string> = {
  PLANNED: "bg-slate-600 text-white",
  ASSIGNED: "bg-primary text-primary-foreground",
  IN_PROGRESS: "bg-amber-500 text-white",
  COMPLETED: "bg-emerald-600 text-white",
  CANCELLED: "bg-red-500/80 text-white line-through"
};

interface CapacityBoardTimelineProps {
  date: string;
  technicians: CapacityBoardTechnicianRow[];
}

export function CapacityBoardTimeline({
  date,
  technicians
}: CapacityBoardTimelineProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Capacity & Free-Time Grid for {date} (UTC)</span>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border border-emerald-300 bg-emerald-100" />
            Free shift capacity
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-primary" />
            Assigned
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-amber-500" />
            In Progress
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-emerald-600" />
            Completed
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <div className="min-w-[820px]">
          <div className="grid grid-cols-[240px_1fr] border-b border-border bg-muted/40">
            <div className="px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">
              Technician / Utilization
            </div>
            <div className="relative h-9">
              {ticks.map((hour) => (
                <div
                  key={hour}
                  style={{ left: `${toPercent(hour * 60)}%` }}
                  className="absolute top-0 bottom-0 -translate-x-1/2 border-l border-border/60 px-1 pt-2 font-mono text-[11px] text-muted-foreground"
                >
                  {String(hour).padStart(2, "0")}:00
                </div>
              ))}
            </div>
          </div>

          {technicians.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No technicians match the active capacity filters.
            </div>
          ) : (
            technicians.map((row) => (
              <div
                key={row.technicianId}
                className="grid grid-cols-[240px_1fr] border-b border-border last:border-b-0"
              >
                <div className="space-y-1.5 border-r border-border px-3 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/technicians/${row.technicianId}`}
                      className="truncate text-sm font-semibold hover:underline"
                    >
                      {row.name}
                    </Link>
                    <Badge variant={row.isActive ? "success" : "destructive"}>
                      {row.isActive ? `${row.utilizationPercentage}%` : "Inactive"}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-mono">
                      {row.shift
                        ? `${row.shift.startTime}–${row.shift.endTime}`
                        : "No shift"}
                    </span>
                    <span>
                      {row.plannedAssignmentMinutes}m / {row.shiftDurationMinutes}m
                    </span>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn(
                        "h-full transition-all",
                        row.utilizationPercentage >= 90
                          ? "bg-amber-500"
                          : "bg-primary"
                      )}
                      style={{
                        width: `${Math.min(100, row.utilizationPercentage)}%`
                      }}
                    />
                  </div>
                </div>

                <div className="relative h-20 bg-slate-100/80">
                  {/* Free slots strictly inside shift bounds */}
                  {row.freeSlots.map((slot) => {
                    const sMin = isoToUtcMinutes(slot.start);
                    const eMin = isoToUtcMinutes(slot.end);
                    const left = toPercent(sMin);
                    const width = Math.max(1, toPercent(eMin) - left);
                    return (
                      <div
                        key={slot.start}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        title={`Free capacity: ${slot.start.slice(
                          11,
                          16
                        )}–${slot.end.slice(11, 16)} (${slot.durationMinutes} min)`}
                        className="absolute top-2 bottom-2 flex items-center justify-center overflow-hidden rounded border border-dashed border-emerald-300 bg-emerald-50/90 text-[10px] font-medium text-emerald-700"
                      >
                        {width > 8 && <span>{slot.durationMinutes}m free</span>}
                      </div>
                    );
                  })}

                  {/* Assigned work order blocks */}
                  {row.assignments.map((assignment) => {
                    const aStart = isoToUtcMinutes(assignment.scheduledStart);
                    const aEnd = isoToUtcMinutes(assignment.scheduledEnd);
                    const left = toPercent(aStart);
                    const width = Math.max(3, toPercent(aEnd) - left);
                    return (
                      <Link
                        key={assignment.id}
                        to={`/work-orders/${assignment.workOrderId}`}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        title={`${assignment.customerReference} (${assignment.workOrderStatus}) • ${assignment.scheduledStart.slice(
                          11,
                          16
                        )}–${assignment.scheduledEnd.slice(11, 16)} UTC`}
                        className={cn(
                          "absolute top-3 bottom-3 z-10 flex flex-col justify-center overflow-hidden rounded px-2 text-[11px] shadow-sm transition-opacity hover:opacity-90",
                          statusBlockColors[assignment.workOrderStatus]
                        )}
                      >
                        <span className="truncate font-semibold">
                          {assignment.customerReference}
                        </span>
                        <span className="truncate text-[10px] opacity-90">
                          {assignment.scheduledStart.slice(11, 16)}–
                          {assignment.scheduledEnd.slice(11, 16)} •{" "}
                          {assignment.workOrderStatus}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
