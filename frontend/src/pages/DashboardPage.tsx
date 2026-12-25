import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, Plus, ShieldCheck, Users, Wrench } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { ApiClientError } from "@/services/apiClient";
import { skillService } from "@/services/skillService";
import { technicianService } from "@/services/technicianService";
import { workOrderService } from "@/services/workOrderService";
import { useAuth } from "@/store/authContext";
import type { Skill, Technician, WorkOrder } from "@/types/api";

export function DashboardPage() {
  const { user } = useAuth();
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      technicianService.list(),
      skillService.list(),
      workOrderService.list()
    ])
      .then(([techList, skillList, orderList]) => {
        if (!cancelled) {
          setTechnicians(techList);
          setSkills(skillList);
          setWorkOrders(orderList);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : "Failed to load dashboard summary"
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const activeTechs = technicians.filter((t) => t.isActive).length;
  const eligibleTechs = technicians.filter((t) => t.eligibleForScheduling).length;
  const plannedOrders = workOrders.filter((w) => w.status === "PLANNED").length;
  const canManageTechnicians = user?.role === "DISPATCHER" || user?.role === "MANAGER";
  const canCreateWorkOrder = user?.role === "DISPATCHER";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Operations Overview
          </h1>
          <p className="text-sm text-muted-foreground">
            Signed in as <span className="font-medium text-foreground">{user?.name}</span> (
            {user?.role})
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canManageTechnicians && (
            <Button asChild variant="outline">
              <Link to="/technicians/new">
                <Plus className="h-4 w-4" />
                Add Technician
              </Link>
            </Button>
          )}
          {canCreateWorkOrder && (
            <Button asChild>
              <Link to="/work-orders/new">
                <Plus className="h-4 w-4" />
                Create Work Order
              </Link>
            </Button>
          )}
        </div>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((idx) => (
            <Card key={idx} className="h-28 animate-pulse bg-muted/40" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Active Technicians
              </CardTitle>
              <Users className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{activeTechs}</div>
              <p className="text-xs text-muted-foreground">
                {technicians.length} total ({eligibleTechs} eligible for scheduling)
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Registered Skills
              </CardTitle>
              <Wrench className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{skills.length}</div>
              <p className="text-xs text-muted-foreground">
                Standardized trade certifications
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {user?.role === "TECHNICIAN" ? "My Work Orders" : "Total Work Orders"}
              </CardTitle>
              <ClipboardList className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{workOrders.length}</div>
              <p className="text-xs text-muted-foreground">
                {plannedOrders} in Planned queue
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Access Role
              </CardTitle>
              <ShieldCheck className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{user?.role}</div>
              <p className="text-xs text-muted-foreground">
                {user?.role === "DISPATCHER"
                  ? "Full technician & work order creation"
                  : user?.role === "MANAGER"
                    ? "Technician administration & read access"
                    : "Assigned work order visibility"}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Technician Directory</CardTitle>
            <CardDescription>
              Manage skill certifications, daily shift boundaries, and active status.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              {eligibleTechs} active technician(s) ready for scheduling
            </span>
            <Button asChild variant="outline" size="sm">
              <Link to="/technicians">Open Directory</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Work Order Queue</CardTitle>
            <CardDescription>
              Track customer work requests, required skills, and planned durations.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              {workOrders.length} visible work order(s)
            </span>
            <Button asChild variant="outline" size="sm">
              <Link to="/work-orders">View Work Orders</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
