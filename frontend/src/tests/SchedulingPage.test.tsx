import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SchedulingPage } from "@/pages/SchedulingPage";
import { ApiClientError } from "@/services/apiClient";
import { scheduleService } from "@/services/scheduleService";
import { technicianService } from "@/services/technicianService";
import { workOrderService } from "@/services/workOrderService";

vi.mock("@/store/authContext", () => ({
  useAuth: () => ({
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
  })
}));

vi.mock("@/services/workOrderService", () => ({
  workOrderService: {
    list: vi.fn()
  }
}));

vi.mock("@/services/technicianService", () => ({
  technicianService: {
    list: vi.fn()
  }
}));

vi.mock("@/services/scheduleService", () => ({
  scheduleService: {
    listEvents: vi.fn(),
    assign: vi.fn(),
    reschedule: vi.fn()
  }
}));

const sampleOrder = {
  id: "wo-1",
  customerReference: "CUST-4100",
  jobSummary: "Inspect rooftop unit",
  serviceAddress: "100 Main St",
  requiredSkillId: "skill-hvac",
  requiredSkill: { id: "skill-hvac", code: "HVAC", name: "HVAC Systems" },
  priority: "HIGH" as const,
  status: "PLANNED" as const,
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
  version: 1,
  createdAt: "2026-12-25T10:00:00.000Z",
  updatedAt: "2026-12-25T10:00:00.000Z"
};

const eligibleTech = {
  id: "tech-1",
  userId: null,
  name: "Jordan Taylor",
  email: "jordan@fieldops.local",
  phone: "+1-555-0101",
  isActive: true,
  eligibleForScheduling: true,
  skills: [{ id: "skill-hvac", code: "HVAC", name: "HVAC Systems" }],
  dailyShiftStart: "08:00",
  dailyShiftEnd: "17:00",
  shifts: [],
  existingAssignments: [],
  eligibility: {
    eligible: true,
    reasons: [],
    shiftWindow: { startTime: "08:00", endTime: "17:00" },
    conflictingAssignments: []
  },
  version: 1,
  createdAt: "2026-12-25T10:00:00.000Z",
  updatedAt: "2026-12-25T10:00:00.000Z"
};

const ineligibleTech = {
  ...eligibleTech,
  id: "tech-2",
  name: "Priya Patel",
  isActive: false,
  eligibleForScheduling: false,
  eligibility: {
    eligible: false,
    reasons: ["Technician is inactive", "Missing required skill: HVAC Systems"],
    shiftWindow: { startTime: "08:30", endTime: "17:00" },
    conflictingAssignments: []
  }
};

describe("SchedulingPage", () => {
  beforeEach(() => {
    vi.mocked(workOrderService.list).mockResolvedValue([sampleOrder]);
    vi.mocked(technicianService.list).mockResolvedValue([eligibleTech, ineligibleTech]);
    vi.mocked(scheduleService.listEvents).mockResolvedValue([]);
    vi.mocked(scheduleService.assign).mockReset();
  });

  it("displays eligible technicians and ineligibility reasons", async () => {
    render(
      <MemoryRouter>
        <SchedulingPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Technician is inactive")).toBeInTheDocument();
    expect(screen.getByText("Eligible Technicians (1)")).toBeInTheDocument();
    expect(screen.getByText("Ineligible Technicians (1)")).toBeInTheDocument();
    expect(
      screen.getByText("Missing required skill: HVAC Systems")
    ).toBeInTheDocument();
  });

  it("shows server conflict errors in assignment dialog when assignment fails", async () => {
    vi.mocked(scheduleService.assign).mockRejectedValueOnce(
      new ApiClientError(409, "Overlaps CUST-1003 (09:00–10:00 UTC)", "SCHEDULING_CONFLICT", {
        reasons: ["Overlaps CUST-1003 (09:00–10:00 UTC)"]
      } as unknown as undefined)
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <SchedulingPage />
      </MemoryRouter>
    );

    const assignBtn = await screen.findByRole("button", { name: /^assign$/i });
    await user.click(assignBtn);

    const confirmBtn = await screen.findByRole("button", {
      name: /assign technician/i
    });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Overlaps CUST-1003 (09:00–10:00 UTC)"
      );
    });
  });
});
