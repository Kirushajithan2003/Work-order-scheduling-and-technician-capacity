import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CompleteWorkOrderDialog } from "@/forms/CompleteWorkOrderDialog";
import { TechnicianDashboardPage } from "@/pages/TechnicianDashboardPage";
import { WorkOrderDetailPage } from "@/pages/WorkOrderDetailPage";
import { workOrderService } from "@/services/workOrderService";
import { workflowService } from "@/services/workflowService";
import { useAuth } from "@/store/authContext";

vi.mock("@/store/authContext", () => ({
  useAuth: vi.fn()
}));

vi.mock("@/services/workOrderService", () => ({
  workOrderService: {
    getById: vi.fn()
  }
}));

vi.mock("@/services/workflowService", () => ({
  workflowService: {
    listTechnicianWorkOrders: vi.fn(),
    start: vi.fn(),
    recordProgress: vi.fn(),
    complete: vi.fn(),
    cancel: vi.fn()
  }
}));

const mockedUseAuth = vi.mocked(useAuth);

const assignedOrder = {
  id: "wo-exec-1",
  customerReference: "CUST-5010",
  jobSummary: "Inspect chiller compressor",
  serviceAddress: "550 Cold Storage Rd",
  requiredSkillId: "sk-1",
  requiredSkill: { id: "sk-1", code: "HVAC", name: "HVAC Systems" },
  priority: "HIGH" as const,
  status: "ASSIGNED" as const,
  plannedDurationMinutes: 60,
  actualDurationMinutes: null,
  completionNotes: null,
  createdById: "disp-1",
  createdBy: {
    id: "disp-1",
    name: "Alex Morgan",
    email: "dispatcher@fieldops.local",
    role: "DISPATCHER" as const
  },
  assignments: [
    {
      id: "asgn-1",
      technicianId: "tech-1",
      scheduledStart: "2027-02-10T09:00:00.000Z",
      scheduledEnd: "2027-02-10T10:00:00.000Z",
      status: "SCHEDULED",
      technician: {
        id: "tech-1",
        name: "Jordan Taylor",
        email: "technician@fieldops.local"
      }
    }
  ],
  scheduleEvents: [],
  version: 1,
  createdAt: "2027-02-09T10:00:00.000Z",
  updatedAt: "2027-02-09T10:00:00.000Z"
};

describe("Module 3 Job Execution & Workflow UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders technician assigned jobs and starts work", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: "u-tech",
        name: "Jordan Taylor",
        email: "technician@fieldops.local",
        role: "TECHNICIAN",
        technicianId: "tech-1"
      },
      token: "jwt",
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn()
    });

    vi.mocked(workflowService.listTechnicianWorkOrders).mockResolvedValue([assignedOrder]);
    vi.mocked(workflowService.start).mockResolvedValue({
      ...assignedOrder,
      status: "IN_PROGRESS",
      startedAt: "2027-02-10T09:02:00.000Z"
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <TechnicianDashboardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("CUST-5010")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /start work/i }));

    await waitFor(() => {
      expect(workflowService.start).toHaveBeenCalledWith("wo-exec-1");
    });
    expect(await screen.findByText("In Progress")).toBeInTheDocument();
  });

  it("validates completion notes and positive actual duration in CompleteWorkOrderDialog", async () => {
    const onComplete = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <CompleteWorkOrderDialog
        open={true}
        onOpenChange={vi.fn()}
        customerReference="CUST-5010"
        plannedDurationMinutes={60}
        onComplete={onComplete}
      />
    );

    await user.click(screen.getByRole("button", { name: /confirm completion/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /completion notes are required/i
    );
    expect(onComplete).not.toHaveBeenCalled();

    await user.type(
      screen.getByLabelText(/completion notes/i),
      "Replaced compressor relay and tested."
    );
    const durInput = screen.getByLabelText(/actual work duration/i);
    await user.clear(durInput);
    await user.type(durInput, "75");

    await user.click(screen.getByRole("button", { name: /confirm completion/i }));
    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledWith(
        expect.objectContaining({
          completionNotes: "Replaced compressor relay and tested.",
          actualDurationMinutes: 75
        })
      );
    });
  });

  it("allows dispatcher to cancel an assigned work order from detail view", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: "disp-1",
        name: "Alex Morgan",
        email: "dispatcher@fieldops.local",
        role: "DISPATCHER",
        technicianId: null
      },
      token: "jwt",
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn()
    });

    vi.mocked(workOrderService.getById).mockResolvedValue(assignedOrder);
    vi.mocked(workflowService.cancel).mockResolvedValue({
      ...assignedOrder,
      status: "CANCELLED",
      cancelledAt: "2027-02-09T12:00:00.000Z"
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/work-orders/wo-exec-1"]}>
        <Routes>
          <Route path="/work-orders/:id" element={<WorkOrderDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    const cancelTrigger = await screen.findByRole("button", {
      name: /cancel work order/i
    });
    await user.click(cancelTrigger);

    await user.type(
      screen.getByLabelText(/cancellation reason/i),
      "Client postponed"
    );
    await user.click(screen.getByRole("button", { name: /confirm cancellation/i }));

    await waitFor(() => {
      expect(workflowService.cancel).toHaveBeenCalledWith(
        "wo-exec-1",
        "Client postponed"
      );
    });
    expect(await screen.findByText("Cancelled")).toBeInTheDocument();
  });
});
