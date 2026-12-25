import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Plus, Search } from "lucide-react";
import {
  PriorityBadge,
  WorkOrderStatusBadge
} from "@/components/common/StatusBadge";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { skillService } from "@/services/skillService";
import { workOrderService } from "@/services/workOrderService";
import { useAuth } from "@/store/authContext";
import type {
  Skill,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus
} from "@/types/api";

export function WorkOrdersPage() {
  const { user } = useAuth();
  const canCreate = user?.role === "DISPATCHER";

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<WorkOrderStatus | "">("");
  const [priority, setPriority] = useState<WorkOrderPriority | "">("");
  const [requiredSkillId, setRequiredSkillId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    skillService.list().then(setSkills).catch(() => {});
  }, []);

  const loadWorkOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await workOrderService.list({
        search,
        status,
        priority,
        requiredSkillId: requiredSkillId || undefined
      });
      setWorkOrders(list);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load work orders"
      );
    } finally {
      setLoading(false);
    }
  }, [search, status, priority, requiredSkillId]);

  useEffect(() => {
    void loadWorkOrders();
  }, [loadWorkOrders]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Work Orders
          </h1>
          <p className="text-sm text-muted-foreground">
            {user?.role === "TECHNICIAN"
              ? "Work orders currently assigned to your profile."
              : "Customer service requests with required skills, priorities, and planned durations."}
          </p>
        </div>

        {canCreate && (
          <Button asChild>
            <Link to="/work-orders/new">
              <Plus className="h-4 w-4" />
              Create Work Order
            </Link>
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Search & Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search work orders"
                placeholder="Ref, summary, or address..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkOrderStatus | "")}
            >
              <option value="">All Statuses</option>
              <option value="PLANNED">Planned</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>

            <Select
              aria-label="Filter by priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as WorkOrderPriority | "")}
            >
              <option value="">All Priorities</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </Select>

            <Select
              aria-label="Filter by required skill"
              value={requiredSkillId}
              onChange={(e) => setRequiredSkillId(e.target.value)}
            >
              <option value="">All Skills</option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && <Alert variant="destructive">{error}</Alert>}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Loading work orders...
            </div>
          ) : workOrders.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No work orders found.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer Ref</TableHead>
                  <TableHead>Job Summary & Address</TableHead>
                  <TableHead>Required Skill</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Planned / Actual</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {workOrders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="whitespace-nowrap font-mono text-xs font-semibold">
                      {order.customerReference}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{order.jobSummary}</div>
                      <div className="text-xs text-muted-foreground">
                        {order.serviceAddress}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{order.requiredSkill.name}</Badge>
                    </TableCell>
                    <TableCell>
                      <PriorityBadge priority={order.priority} />
                    </TableCell>
                    <TableCell>
                      <WorkOrderStatusBadge status={order.status} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      <div>
                        <span className="font-medium">
                          {order.plannedDurationMinutes} min
                        </span>{" "}
                        <span className="text-muted-foreground">planned</span>
                      </div>
                      <div className="text-muted-foreground">
                        {order.actualDurationMinutes !== null
                          ? `${order.actualDurationMinutes} min actual`
                          : "— actual"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        {canCreate &&
                          (order.status === "PLANNED" ||
                            order.status === "ASSIGNED") && (
                            <Button asChild variant="outline" size="sm">
                              <Link to={`/schedule?workOrderId=${order.id}`}>
                                {order.status === "ASSIGNED" ? "Reschedule" : "Schedule"}
                              </Link>
                            </Button>
                          )}
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/work-orders/${order.id}`}>
                            <Eye className="h-4 w-4" />
                            View
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
