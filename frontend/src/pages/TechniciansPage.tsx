import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Pencil, Plus, Power, Search } from "lucide-react";
import { ActiveStatusBadge } from "@/components/common/StatusBadge";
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
import { SkillCreateDialog } from "@/forms/SkillCreateDialog";
import { ApiClientError } from "@/services/apiClient";
import { skillService } from "@/services/skillService";
import { technicianService } from "@/services/technicianService";
import { useAuth } from "@/store/authContext";
import type { Skill, Technician } from "@/types/api";

export function TechniciansPage() {
  const { user } = useAuth();
  const canManage = user?.role === "DISPATCHER" || user?.role === "MANAGER";

  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [search, setSearch] = useState("");
  const [skillId, setSkillId] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "true" | "false">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadSkills = useCallback(async () => {
    try {
      const list = await skillService.list();
      setSkills(list);
    } catch {
      // Handled by main error if needed
    }
  }, []);

  const loadTechnicians = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await technicianService.list({
        search,
        skillId: skillId || undefined,
        isActive: statusFilter
      });
      setTechnicians(list);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to load technicians"
      );
    } finally {
      setLoading(false);
    }
  }, [search, skillId, statusFilter]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  useEffect(() => {
    void loadTechnicians();
  }, [loadTechnicians]);

  const handleToggleStatus = async (tech: Technician) => {
    setUpdatingId(tech.id);
    setError(null);
    try {
      const updated = await technicianService.updateStatus(tech.id, !tech.isActive);
      setTechnicians((prev) =>
        prev
          .map((item) => (item.id === updated.id ? updated : item))
          .filter((item) => {
            if (statusFilter === "true") return item.isActive;
            if (statusFilter === "false") return !item.isActive;
            return true;
          })
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Failed to update technician status"
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Technicians
          </h1>
          <p className="text-sm text-muted-foreground">
            Manage field technicians, assigned skill tags, daily shifts, and availability.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <SkillCreateDialog
              onCreated={(newSkill) =>
                setSkills((prev) =>
                  [...prev, newSkill].sort((a, b) => a.name.localeCompare(b.name))
                )
              }
            />
            <Button asChild>
              <Link to="/technicians/new">
                <Plus className="h-4 w-4" />
                Add Technician
              </Link>
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base">Search & Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search technicians"
                placeholder="Search by name, email, or phone..."
                className="pl-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Select
              aria-label="Filter by skill"
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
            >
              <option value="">All Skills</option>
              {skills.map((skill) => (
                <option key={skill.id} value={skill.id}>
                  {skill.name} ({skill.code})
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | "true" | "false")
              }
            >
              <option value="all">All Statuses</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && <Alert variant="destructive">{error}</Alert>}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Loading technicians...
            </div>
          ) : technicians.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No technicians match the current search and filter criteria.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Technician</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead>Skill Tags</TableHead>
                  <TableHead>Daily Shift</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {technicians.map((tech) => (
                  <TableRow key={tech.id}>
                    <TableCell>
                      <div className="font-medium text-foreground">{tech.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {tech.eligibleForScheduling
                          ? "Eligible for scheduling"
                          : "Ineligible for scheduling"}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm">{tech.email}</div>
                      <div className="text-xs text-muted-foreground">{tech.phone}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {tech.skills.length === 0 ? (
                          <span className="text-xs text-muted-foreground">No skills</span>
                        ) : (
                          tech.skills.map((skill) => (
                            <Badge key={skill.id} variant="secondary">
                              {skill.name}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs">
                      {tech.dailyShiftStart} – {tech.dailyShiftEnd}
                    </TableCell>
                    <TableCell>
                      <ActiveStatusBadge isActive={tech.isActive} />
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Button asChild variant="ghost" size="sm">
                          <Link to={`/technicians/${tech.id}`}>
                            <Eye className="h-4 w-4" />
                            View
                          </Link>
                        </Button>
                        {canManage && (
                          <>
                            <Button asChild variant="outline" size="sm">
                              <Link to={`/technicians/${tech.id}/edit`}>
                                <Pencil className="h-4 w-4" />
                                Edit
                              </Link>
                            </Button>
                            <Button
                              variant={tech.isActive ? "outline" : "default"}
                              size="sm"
                              disabled={updatingId === tech.id}
                              onClick={() => void handleToggleStatus(tech)}
                            >
                              <Power className="h-4 w-4" />
                              {tech.isActive ? "Deactivate" : "Activate"}
                            </Button>
                          </>
                        )}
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
