import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Play } from "lucide-react";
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
import { ApiClientError } from "@/services/apiClient";
import { workflowService } from "@/services/workflowService";
import type { WorkOrder } from "@/types/api";

export function TechnicianDashboardPage() {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [startingId, setStartingId] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await workflowService.listTechnicianWorkOrders();
      setWorkOrders(list);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load assigned jobs"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const handleStart = async (workOrderId: string) => {
    setStartingId(workOrderId);
    setError(null);
    try {
      const updated = await workflowService.start(workOrderId);
      setWorkOrders((prev) =>
        prev.map((w) => (w.id === updated.id ? updated : w))
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Failed to start work");
    } finally {
      setStartingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          My Assigned Jobs
        </h1>
        <p className="text-sm text-muted-foreground">
          Execute scheduled work orders, record field progress, and submit completion
          reports.
        </p>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}

      {loading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Loading assigned jobs...
        </Card>
      ) : workOrders.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          You have no work orders assigned at this time.
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {workOrders.map((order) => {
            const latestAssignment = order.assignments?.[0];
            return (
              <Card key={order.id}>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-primary">
                        {order.customerReference}
                      </span>
                      <PriorityBadge priority={order.priority} />
                    </div>
                    <WorkOrderStatusBadge status={order.status} />
                  </div>
                  <CardTitle className="text-base">{order.jobSummary}</CardTitle>
                  <CardDescription>{order.serviceAddress}</CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="secondary">{order.requiredSkill.name}</Badge>
                    <span className="text-muted-foreground">
                      Planned: {order.plannedDurationMinutes} min
                    </span>
                    {order.actualDurationMinutes !== null && (
                      <span className="font-medium text-emerald-700">
                        Actual: {order.actualDurationMinutes} min
                      </span>
                    )}
                  </div>

                  {latestAssignment && (
                    <div className="rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-xs">
                      Scheduled:{" "}
                      {latestAssignment.scheduledStart.slice(0, 10)}{" "}
                      {latestAssignment.scheduledStart.slice(11, 16)}–
                      {latestAssignment.scheduledEnd.slice(11, 16)} UTC
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {order.status === "ASSIGNED" && (
                      <Button
                        size="sm"
                        disabled={startingId === order.id}
                        onClick={() => void handleStart(order.id)}
                      >
                        <Play className="h-4 w-4" />
                        {startingId === order.id ? "Starting..." : "Start Work"}
                      </Button>
                    )}
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/work-orders/${order.id}`}>
                        <Eye className="h-4 w-4" />
                        Job Details
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
