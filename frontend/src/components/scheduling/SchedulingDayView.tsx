import { Badge } from "@/components/ui/badge";
import type { Technician } from "@/types/api";

const AXIS_START_MIN = 6 * 60; // 06:00 UTC
const AXIS_END_MIN = 22 * 60; // 22:00 UTC
const AXIS_SPAN = AXIS_END_MIN - AXIS_START_MIN;

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function isoToUtcMinutes(iso: string): number {
  const d = new Date(iso);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

function toPercent(minutes: number): number {
  const clamped = Math.max(AXIS_START_MIN, Math.min(AXIS_END_MIN, minutes));
  return ((clamped - AXIS_START_MIN) / AXIS_SPAN) * 100;
}

interface SchedulingDayViewProps {
  date: string;
  technicians: Technician[];
  requestedStartTime: string;
  requestedEndTime: string;
}

const ticks = [6, 8, 10, 12, 14, 16, 18, 20, 22];

export function SchedulingDayView({
  date,
  technicians,
  requestedStartTime,
  requestedEndTime
}: SchedulingDayViewProps) {
  const reqStartMin = hhmmToMinutes(requestedStartTime);
  const reqEndMin = hhmmToMinutes(requestedEndTime);
  const hasValidRequested = reqStartMin < reqEndMin;
  const reqLeft = toPercent(reqStartMin);
  const reqWidth = Math.max(0, toPercent(reqEndMin) - reqLeft);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>Day Timeline for {date} (UTC shift clock)</span>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-emerald-100 border border-emerald-300" />
            Shift window
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-primary" />
            Existing assignment
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm border-2 border-dashed border-amber-500 bg-amber-100/70" />
            Selected slot
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <div className="min-w-[720px]">
          {/* Time axis header */}
          <div className="grid grid-cols-[190px_1fr] border-b border-border bg-muted/40">
            <div className="px-3 py-2 text-xs font-semibold uppercase text-muted-foreground">
              Technician
            </div>
            <div className="relative h-9">
              {ticks.map((hour) => {
                const left = toPercent(hour * 60);
                return (
                  <div
                    key={hour}
                    style={{ left: `${left}%` }}
                    className="absolute top-0 bottom-0 -translate-x-1/2 border-l border-border/60 px-1 pt-2 font-mono text-[11px] text-muted-foreground"
                  >
                    {String(hour).padStart(2, "0")}:00
                  </div>
                );
              })}
            </div>
          </div>

          {/* Rows */}
          {technicians.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No technicians available to display.
            </div>
          ) : (
            technicians.map((tech) => {
              const shiftStartMin = hhmmToMinutes(tech.dailyShiftStart || "00:00");
              const shiftEndMin = hhmmToMinutes(tech.dailyShiftEnd || "00:00");
              const shiftLeft = toPercent(shiftStartMin);
              const shiftWidth = Math.max(0, toPercent(shiftEndMin) - shiftLeft);
              const eligible = tech.eligibility?.eligible ?? false;

              return (
                <div
                  key={tech.id}
                  className="grid grid-cols-[190px_1fr] border-b border-border last:border-b-0"
                >
                  <div className="flex flex-col justify-center gap-0.5 border-r border-border px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{tech.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {tech.dailyShiftStart}–{tech.dailyShiftEnd}
                      </span>
                      <Badge
                        variant={eligible ? "success" : "outline"}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {eligible ? "Eligible" : "Ineligible"}
                      </Badge>
                    </div>
                  </div>

                  <div className="relative h-14 bg-slate-50/70">
                    {/* Shift window */}
                    {tech.isActive && shiftWidth > 0 && (
                      <div
                        style={{ left: `${shiftLeft}%`, width: `${shiftWidth}%` }}
                        className="absolute top-1.5 bottom-1.5 rounded bg-emerald-100/80 border border-emerald-200"
                        title={`Shift ${tech.dailyShiftStart}–${tech.dailyShiftEnd} UTC`}
                      />
                    )}

                    {/* Requested slot preview */}
                    {hasValidRequested && reqWidth > 0 && (
                      <div
                        style={{ left: `${reqLeft}%`, width: `${reqWidth}%` }}
                        className="absolute top-1 bottom-1 z-10 rounded border-2 border-dashed border-amber-500 bg-amber-100/40 pointer-events-none"
                      />
                    )}

                    {/* Existing assignments */}
                    {(tech.existingAssignments ?? []).map((assignment) => {
                      const aStart = isoToUtcMinutes(assignment.scheduledStart);
                      const aEnd = isoToUtcMinutes(assignment.scheduledEnd);
                      const left = toPercent(aStart);
                      const width = Math.max(2, toPercent(aEnd) - left);
                      return (
                        <div
                          key={assignment.id}
                          style={{ left: `${left}%`, width: `${width}%` }}
                          title={`${assignment.customerReference} (${assignment.scheduledStart.slice(
                            11,
                            16
                          )}–${assignment.scheduledEnd.slice(11, 16)} UTC)`}
                          className="absolute top-2.5 bottom-2.5 z-20 flex items-center overflow-hidden rounded bg-primary px-1.5 text-[11px] font-medium text-primary-foreground shadow-sm"
                        >
                          <span className="truncate">{assignment.customerReference}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
