import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { WorkOrderForm } from "@/forms/WorkOrderForm";
import { ApiClientError } from "@/services/apiClient";
import { skillService } from "@/services/skillService";
import { workOrderService } from "@/services/workOrderService";
import type { CreateWorkOrderPayload, Skill } from "@/types/api";

export function WorkOrderFormPage() {
  const navigate = useNavigate();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    skillService
      .list()
      .then((list) => {
        if (!cancelled) setSkills(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : "Failed to load skills"
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (values: CreateWorkOrderPayload) => {
    const created = await workOrderService.create(values);
    navigate(`/work-orders/${created.id}`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/work-orders">
            <ArrowLeft className="h-4 w-4" />
            Back to Work Orders
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Create Work Order</CardTitle>
          <CardDescription>
            Submit a new work order into the Planned queue for dispatch scheduling.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <Alert variant="destructive">{error}</Alert>
          ) : loading ? (
            <div className="py-6 text-sm text-muted-foreground">
              Loading skill catalog...
            </div>
          ) : (
            <WorkOrderForm
              skills={skills}
              onSubmit={handleSubmit}
              onCancel={() => navigate("/work-orders")}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
