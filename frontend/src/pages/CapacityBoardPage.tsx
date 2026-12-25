import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Clock,
  Users
} from "lucide-react";
import { CapacityBoardTimeline } from "@/components/capacity/CapacityBoardTimeline";
import { PriorityBadge } from "@/components/common/StatusBadge";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { ApiClientError } from "@/services/apiClient";
import { capacityService } from "@/services/capacityService";
import { skillService } from "@/services/skillService";
import { useAuth } from "@/store/authContext";
import type {
  CapacityBoardResponse,
  Skill,
  UnassignedWorkOrdersResponse,
  WorkOrderStatus,
  WorkloadResponse
} from "@/types/api";

function getDefaultDate(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function CapacityBoardPage() {
  const { user } = useAuth();
  const isDispatcher = user?.role === "DISPATCHER";

  const [date, setDate] = useState(getDefaultDate);
  const [skillFilter, setSkillFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "true" | "false">("all");
  const [statusFilter, setStatusFilter] = useState<WorkOrderStatus | "">("");

  const [skills, setSkills] = useState<Skill[]>([]);
  const [board, setBoard] = useState<CapacityBoardResponse | null>(null);
  const [workload, setWorkload] = useState<WorkloadResponse | null>(null);
  const [unassigned, setUnassigned] = useState<UnassignedWorkOrdersResponse | null>(
    null
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    skillService.list().then(setSkills).catch(() => {});
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [boardRes, workloadRes, unassignedRes] = await Promise.all([
        capacityService.getCapacityBoard({
          date,
          skill: skillFilter || undefined,
          isActive: activeFilter,
          status: statusFilter
        }),
        capacityService.getWorkload(date),
        capacityService.getUnassignedWorkOrders(date)
      ]);
      setBoard(boardRes);
      setWorkload(workloadRes);
      setUnassigned(unassignedRes);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to load capacity board and workload data"
      );
    } finally {
      setLoading(false);
    }
  }, [date, skillFilter, activeFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Capacity Board & Workload Dashboard
        </h1>
        <p className="text-sm text-muted-foreground">
          Monitor daily shift capacity, planned utilization, free working windows, and
          unassigned work order qualification.
        </p>
      </div>

      {/* Filter Toolbar */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Capacity Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="cap-date">Date (UTC)</Label>
              <Input
                id="cap-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cap-skill">Technician Skill</Label>
              <Select
                id="cap-skill"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
              >
                <option value="">All Skills</option>
                {skills.map((skill) => (
                  <option key={skill.id} value={skill.id}>
                    {skill.name} ({skill.code})
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cap-active">Technician Status</Label>
              <Select
                id="cap-active"
                value={activeFilter}
                onChange={(e) =>
                  setActiveFilter(e.target.value as "all" | "true" | "false")
                }
              >
                <option value="all">All Technicians</option>
                <option value="true">Active Only</option>
                <option value="false">Inactive Only</option>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cap-status">Work Order Status</Label>
              <Select
                id="cap-status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as WorkOrderStatus | "")
                }
              >
                <option value="">All Active & Completed</option>
                <option value="ASSIGNED">Assigned</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
                <option value="CANCELLED">Cancelled</option>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && <Alert variant="destructive">{error}</Alert>}

      {/* Workload Summary Cards */}
      {workload && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Planned Utilization
              </CardTitle>
              <BarChart3 className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {workload.summary.averageUtilizationPercentage}%
              </div>
              <p className="text-xs text-muted-foreground">
                {workload.summary.totalPlannedAssignmentMinutes}m planned /{" "}
                {workload.summary.totalShiftMinutes}m shift
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Available Free Capacity
              </CardTitle>
              <Clock className="h-4 w-4 text-emerald-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {workload.summary.totalAvailableMinutes} min
              </div>
              <p className="text-xs text-muted-foreground">
                Open working time inside active shifts
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Scheduled Assignments
              </CardTitle>
              <Users className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {workload.summary.totalAssignments}
              </div>
              <p className="text-xs text-muted-foreground">
                Across {workload.summary.activeTechnicians} active technician(s)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Actual Recorded Work
              </CardTitle>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {workload.summary.totalActualRecordedMinutes} min
              </div>
              <p className="text-xs text-muted-foreground">
                Logged execution time (separate from planned)
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Daily Capacity Timeline */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daily Capacity Timeline</CardTitle>
          <CardDescription>
            Visualizing shift boundaries, scheduled jobs, and free working intervals.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading && !board ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Loading capacity board...
            </div>
          ) : board ? (
            <CapacityBoardTimeline date={board.date} technicians={board.technicians} />
          ) : null}
        </CardContent>
      </Card>

      {/* Technician Workload Table */}
      {workload && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Technician Workload Summary ({workload.date})
            </CardTitle>
            <CardDescription>
              Utilization = Planned assignment minutes / Shift minutes × 100 (cancelled
              jobs excluded).
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Technician</TableHead>
                  <TableHead>Shift Window</TableHead>
                  <TableHead>Shift Duration</TableHead>
                  <TableHead>Planned Min</TableHead>
                  <TableHead>Available Min</TableHead>
                  <TableHead>Planned Util %</TableHead>
                  <TableHead>Assignments</TableHead>
                  <TableHead>Actual Recorded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {workload.technicians.map((row) => (
                  <TableRow key={row.technicianId}>
                    <TableCell className="font-medium">
                      {row.name}
                      {!row.isActive && (
                        <Badge variant="destructive" className="ml-2">
                          Inactive
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {row.shiftStart && row.shiftEnd
                        ? `${row.shiftStart}–${row.shiftEnd}`
                        : "—"}
                    </TableCell>
                    <TableCell>{row.shiftDurationMinutes} min</TableCell>
                    <TableCell className="font-medium">
                      {row.totalPlannedAssignmentMinutes} min
                    </TableCell>
                    <TableCell className="text-emerald-700 font-medium">
                      {row.availableMinutes} min
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          row.utilizationPercentage >= 90
                            ? "warning"
                            : row.utilizationPercentage > 0
                              ? "default"
                              : "secondary"
                        }
                      >
                        {row.utilizationPercentage}%
                      </Badge>
                    </TableCell>
                    <TableCell>{row.assignmentCount}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.actualRecordedMinutes} min
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Unassigned Work Orders Panel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Unassigned Work Orders & Eligibility Analysis ({unassigned?.date ?? date})
          </CardTitle>
          <CardDescription>
            Qualification evaluated server-side using active status, required skill,
            shift coverage, and conflicts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!unassigned || unassigned.workOrders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              All planned work orders are currently scheduled.
            </p>
          ) : (
            <div className="space-y-3">
              {unassigned.workOrders.map((wo) => (
                <div
                  key={wo.id}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-primary">
                        {wo.customerReference}
                      </span>
                      <PriorityBadge priority={wo.priority} />
                      <Badge variant="secondary">{wo.requiredSkill.name}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {wo.plannedDurationMinutes} min planned
                      </span>
                    </div>
                    <p className="text-sm font-medium text-foreground">{wo.jobSummary}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge
                        variant={
                          wo.qualification.canBeScheduled ? "success" : "destructive"
                        }
                      >
                        {wo.qualification.canBeScheduled ? "Schedulable" : "Blocked"}
                      </Badge>
                      <span className="text-muted-foreground">
                        {wo.qualification.explanation}
                      </span>
                    </div>
                  </div>

                  {isDispatcher && (
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/schedule?workOrderId=${wo.id}`}>
                        <CalendarClock className="h-4 w-4" />
                        Schedule
                      </Link>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
