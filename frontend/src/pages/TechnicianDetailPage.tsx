import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Power } from "lucide-react";
import { ActiveStatusBadge } from "@/components/common/StatusBadge";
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
import { technicianService } from "@/services/technicianService";
import { useAuth } from "@/store/authContext";
import type { Technician } from "@/types/api";

export function TechnicianDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const canManage = user?.role === "DISPATCHER" || user?.role === "MANAGER";

  const [technician, setTechnician] = useState<Technician | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    technicianService
      .getById(id)
      .then((data) => {
        if (!cancelled) setTechnician(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : "Failed to load technician"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const handleToggleStatus = async () => {
    if (!technician) return;
    setUpdatingStatus(true);
    setError(null);
    try {
      const updated = await technicianService.updateStatus(
        technician.id,
        !technician.isActive
      );
      setTechnician(updated);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to update status"
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/technicians">
            <ArrowLeft className="h-4 w-4" />
            Back to Technicians
          </Link>
        </Button>

        {canManage && technician && (
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to={`/technicians/${technician.id}/edit`}>
                <Pencil className="h-4 w-4" />
                Edit Technician
              </Link>
            </Button>
            <Button
              variant={technician.isActive ? "outline" : "default"}
              size="sm"
              disabled={updatingStatus}
              onClick={() => void handleToggleStatus()}
            >
              <Power className="h-4 w-4" />
              {technician.isActive ? "Deactivate" : "Activate"}
            </Button>
          </div>
        )}
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}

      {loading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Loading technician details...
        </Card>
      ) : technician ? (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="text-xl">{technician.name}</CardTitle>
              <CardDescription className="font-mono text-xs">
                ID: {technician.id}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <ActiveStatusBadge isActive={technician.isActive} />
              <Badge variant={technician.eligibleForScheduling ? "default" : "outline"}>
                {technician.eligibleForScheduling
                  ? "Scheduling Eligible"
                  : "Not Eligible"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-md border border-border p-4">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Email
                </p>
                <p className="mt-1 text-sm font-medium">{technician.email}</p>
              </div>
              <div className="rounded-md border border-border p-4">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Phone
                </p>
                <p className="mt-1 text-sm font-medium">{technician.phone}</p>
              </div>
              <div className="rounded-md border border-border p-4">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Daily Shift Start
                </p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {technician.dailyShiftStart}
                </p>
              </div>
              <div className="rounded-md border border-border p-4">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Daily Shift End
                </p>
                <p className="mt-1 font-mono text-sm font-semibold">
                  {technician.dailyShiftEnd}
                </p>
              </div>
            </div>

            <div>
              <h2 className="mb-2 text-sm font-semibold text-foreground">
                Assigned Skill Tags
              </h2>
              <div className="flex flex-wrap gap-2">
                {technician.skills.length === 0 ? (
                  <span className="text-sm text-muted-foreground">
                    No skills assigned.
                  </span>
                ) : (
                  technician.skills.map((skill) => (
                    <Badge key={skill.id} variant="secondary">
                      {skill.name} ({skill.code})
                    </Badge>
                  ))
                )}
              </div>
            </div>

            <div className="grid gap-4 border-t border-border pt-4 text-xs text-muted-foreground sm:grid-cols-2">
              <div>Created: {new Date(technician.createdAt).toLocaleString()}</div>
              <div>Updated: {new Date(technician.updatedAt).toLocaleString()}</div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
