import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WorkOrderForm } from "@/forms/WorkOrderForm";

const sampleSkills = [
  { id: "11111111-1111-4111-8111-111111111111", code: "HVAC", name: "HVAC Systems" }
];

describe("WorkOrderForm", () => {
  it("validates required fields, customer reference format, and positive duration", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <WorkOrderForm
        skills={sampleSkills}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />
    );

    const durationInput = screen.getByLabelText(/planned duration/i);
    await user.clear(durationInput);
    await user.type(durationInput, "0");
    await user.type(screen.getByLabelText(/customer reference/i), "INVALID");
    await user.click(screen.getByRole("button", { name: /create work order/i }));

    expect(
      await screen.findByText(/customer reference must match CUST-XXXX/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/planned duration must be greater than 0/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/select a required skill/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits valid work order data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <WorkOrderForm
        skills={sampleSkills}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />
    );

    await user.type(screen.getByLabelText(/customer reference/i), "CUST-3001");
    await user.type(screen.getByLabelText(/job summary/i), "Replace compressor relay");
    await user.type(screen.getByLabelText(/service address/i), "450 Commerce Ave");
    await user.selectOptions(
      screen.getByLabelText(/required skill/i),
      "11111111-1111-4111-8111-111111111111"
    );
    await user.selectOptions(screen.getByLabelText(/priority/i), "HIGH");

    const durationInput = screen.getByLabelText(/planned duration/i);
    await user.clear(durationInput);
    await user.type(durationInput, "90");

    await user.click(screen.getByRole("button", { name: /create work order/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        customerReference: "CUST-3001",
        jobSummary: "Replace compressor relay",
        serviceAddress: "450 Commerce Ave",
        requiredSkillId: "11111111-1111-4111-8111-111111111111",
        priority: "HIGH",
        plannedDurationMinutes: 90
      });
    });
  });
});
