import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TechnicianForm } from "@/forms/TechnicianForm";

const sampleSkills = [
  { id: "11111111-1111-4111-8111-111111111111", code: "HVAC", name: "HVAC Systems" },
  {
    id: "22222222-2222-4222-8222-222222222222",
    code: "ELEC",
    name: "Commercial Electrical"
  }
];

describe("TechnicianForm", () => {
  it("validates shift start precedes shift end", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <TechnicianForm
        skills={sampleSkills}
        onSkillCreated={vi.fn()}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        submitLabel="Create Technician"
      />
    );

    await user.type(screen.getByLabelText(/full name/i), "Alex Rivera");
    await user.type(screen.getByLabelText(/email/i), "alex.rivera@fieldops.local");
    await user.type(screen.getByLabelText(/phone/i), "+1-555-0188");

    const startInput = screen.getByLabelText(/daily shift start/i);
    const endInput = screen.getByLabelText(/daily shift end/i);
    await user.clear(startInput);
    await user.type(startInput, "18:00");
    await user.clear(endInput);
    await user.type(endInput, "08:00");

    await user.click(screen.getByRole("button", { name: /create technician/i }));

    expect(
      await screen.findByText(/daily shift start must precede daily shift end/i)
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits selected skills and valid shift window", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <TechnicianForm
        skills={sampleSkills}
        onSkillCreated={vi.fn()}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        submitLabel="Create Technician"
      />
    );

    await user.type(screen.getByLabelText(/full name/i), "Alex Rivera");
    await user.type(screen.getByLabelText(/email/i), "alex.rivera@fieldops.local");
    await user.type(screen.getByLabelText(/phone/i), "+1-555-0188");
    await user.click(screen.getByRole("button", { name: /hvac systems/i }));
    await user.click(screen.getByRole("button", { name: /create technician/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Alex Rivera",
        email: "alex.rivera@fieldops.local",
        phone: "+1-555-0188",
        isActive: true,
        skillIds: ["11111111-1111-4111-8111-111111111111"],
        dailyShiftStart: "08:00",
        dailyShiftEnd: "17:00"
      });
    });
  });
});
