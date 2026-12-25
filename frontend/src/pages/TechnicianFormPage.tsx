import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
import { TechnicianForm } from "@/forms/TechnicianForm";
import { ApiClientError } from "@/services/apiClient";
import { skillService } from "@/services/skillService";
import { technicianService } from "@/services/technicianService";
import type { Skill, TechnicianPayload } from "@/types/api";

export function TechnicianFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [skills, setSkills] = useState<Skill[]>([]);
  const [initialValues, setInitialValues] = useState<TechnicianPayload | undefined>(
    undefined
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      skillService.list(),
      id ? technicianService.getById(id) : Promise.resolve(null)
    ])
      .then(([skillList, technician]) => {
        if (cancelled) return;
        setSkills(skillList);
        if (technician) {
          setInitialValues({
            name: technician.name,
            email: technician.email,
            phone: technician.phone,
            isActive: technician.isActive,
            skillIds: technician.skills.map((s) => s.id),
            dailyShiftStart: technician.dailyShiftStart || "08:00",
            dailyShiftEnd: technician.dailyShiftEnd || "17:00"
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : "Failed to load technician form data"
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
  }, [id]);

  const handleSubmit = async (values: TechnicianPayload) => {
    if (isEdit && id) {
      await technicianService.update(id, values);
      navigate(`/technicians/${id}`);
    } else {
      const created = await technicianService.create(values);
      navigate(`/technicians/${created.id}`);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/technicians">
            <ArrowLeft className="h-4 w-4" />
            Back to Technicians
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{isEdit ? "Edit Technician" : "Add Technician"}</CardTitle>
          <CardDescription>
            {isEdit
              ? "Update profile details, skill tags, and daily shift boundaries."
              : "Register a field technician with skill certifications and daily shift hours."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <Alert variant="destructive">{error}</Alert>
          ) : loading ? (
            <div className="py-6 text-sm text-muted-foreground">
              Loading technician form...
            </div>
          ) : (
            <TechnicianForm
              initialValues={initialValues}
              skills={skills}
              onSkillCreated={(newSkill) =>
                setSkills((prev) =>
                  [...prev, newSkill].sort((a, b) => a.name.localeCompare(b.name))
                )
              }
              onSubmit={handleSubmit}
              onCancel={() => navigate(id ? `/technicians/${id}` : "/technicians")}
              submitLabel={isEdit ? "Save Changes" : "Create Technician"}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
