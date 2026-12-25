import { useState } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiClientError } from "@/services/apiClient";
import { skillService } from "@/services/skillService";
import type { Skill } from "@/types/api";
import { Plus } from "lucide-react";

const createSkillFormSchema = z.object({
  name: z.string().trim().min(2, "Skill name must be at least 2 characters").max(60),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{2,20}$/, "Code must be 2-20 uppercase letters, digits, _ or -")
    .optional()
    .or(z.literal("")),
  description: z.string().trim().max(240).optional()
});

interface SkillCreateDialogProps {
  onCreated: (skill: Skill) => void;
}

export function SkillCreateDialog({ onCreated }: SkillCreateDialogProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = createSkillFormSchema.safeParse({
      name,
      code: code || undefined,
      description: description || undefined
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid skill details");
      return;
    }

    setSubmitting(true);
    try {
      const created = await skillService.create({
        name: parsed.data.name,
        ...(parsed.data.code ? { code: parsed.data.code } : {}),
        ...(parsed.data.description ? { description: parsed.data.description } : {})
      });
      onCreated(created);
      setName("");
      setCode("");
      setDescription("");
      setOpen(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError("Failed to create skill");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Plus className="h-4 w-4" />
          New Skill
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Skill</DialogTitle>
          <DialogDescription>
            Create a technical skill tag for technicians and work orders.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <Alert variant="destructive">{error}</Alert>}

          <div className="space-y-1.5">
            <Label htmlFor="skill-name">Skill Name</Label>
            <Input
              id="skill-name"
              placeholder="e.g., Fire Suppression"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="skill-code">Skill Code (optional)</Label>
            <Input
              id="skill-code"
              placeholder="e.g., FIRE_SUPP"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="skill-description">Description (optional)</Label>
            <Input
              id="skill-description"
              placeholder="Brief scope of work"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Creating..." : "Create Skill"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
