import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CapacityBoardPage } from "@/pages/CapacityBoardPage";
import { capacityService } from "@/services/capacityService";
import { skillService } from "@/services/skillService";

vi.mock("@/store/authContext", () => ({
  useAuth: () => ({
    user: {
      id: "mgr-1",
      name: "Samantha Lee",
      email: "manager@fieldops.local",
      role: "MANAGER",
      technicianId: null
    },
    token: "jwt",
    isLoading: false,
    login: vi.fn(),
    logout: vi.fn()
  })
}));

vi.mock("@/services/skillService", () => ({
  skillService: {
    list: vi.fn()
  }
}));

vi.mock("@/services/capacityService", () => ({
  capacityService: {
    getCapacityBoard: vi.fn(),
    getWorkload: vi.fn(),
    getUnassignedWorkOrders: vi.fn()
  }
}));

const sampleBoard = {
  date: "2027-03-15",
  filters: { skill: null, isActive: null, status: null },
  technicians: [
    {
      technicianId: "tech-1",
      name: "Jordan Taylor",
      email: "technician@fieldops.local",
      isActive: true,
      skills: [{ id: "sk-1", code: "HVAC", name: "HVAC Systems" }],
      shift: {
        startTime: "08:00",
        endTime: "16:00",
        shiftStartIso: "2027-03-15T08:00:00.000Z",
        shiftEndIso: "2027-03-15T16:00:00.000Z"
      },
      shiftDurationMinutes: 480,
      plannedAssignmentMinutes: 120,
      availableMinutes: 360,
      utilizationPercentage: 25,
      assignmentCount: 1,
      actualRecordedMinutes: 150,
      freeSlots: [
        {
          start: "2027-03-15T10:00:00.000Z",
          end: "2027-03-15T16:00:00.000Z",
          durationMinutes: 360
        }
      ],
      assignments: [
        {
          id: "asg-1",
          workOrderId: "wo-1",
          customerReference: "CUST-1003",
          jobSummary: "Air handler inspection",
          workOrderStatus: "COMPLETED" as const,
          assignmentStatus: "COMPLETED",
          priority: "MEDIUM" as const,
          plannedDurationMinutes: 120,
          actualDurationMinutes: 150,
          scheduledStart: "2027-03-15T08:00:00.000Z",
          scheduledEnd: "2027-03-15T10:00:00.000Z"
        }
      ]
    }
  ]
};

const sampleWorkload = {
  date: "2027-03-15",
  summary: {
    totalTechnicians: 1,
    activeTechnicians: 1,
    totalShiftMinutes: 480,
    totalPlannedAssignmentMinutes: 120,
    totalAvailableMinutes: 360,
    averageUtilizationPercentage: 25,
    totalAssignments: 1,
    totalActualRecordedMinutes: 150
  },
  technicians: [
    {
      technicianId: "tech-1",
      name: "Jordan Taylor",
      isActive: true,
      shiftStart: "08:00",
      shiftEnd: "16:00",
      shiftDurationMinutes: 480,
      totalPlannedAssignmentMinutes: 120,
      availableMinutes: 360,
      utilizationPercentage: 25,
      assignmentCount: 1,
      actualRecordedMinutes: 150
    }
  ]
};

const sampleUnassigned = {
  date: "2027-03-15",
  workOrders: [
    {
      id: "wo-un-1",
      customerReference: "CUST-8801",
      jobSummary: "Repair industrial chiller",
      serviceAddress: "800 North Dock",
      priority: "URGENT" as const,
      status: "PLANNED" as const,
      plannedDurationMinutes: 90,
      requiredSkill: { id: "sk-ref", code: "REF", name: "Industrial Refrigeration" },
      qualification: {
        canBeScheduled: false,
        eligibleTechnicianCount: 0,
        reasonCode: "NO_ACTIVE_TECH_WITH_SKILL" as const,
        explanation: "No active technician has the required skill (Industrial Refrigeration)"
      }
    }
  ]
};

describe("CapacityBoardPage", () => {
  beforeEach(() => {
    vi.mocked(skillService.list).mockResolvedValue([
      { id: "sk-1", code: "HVAC", name: "HVAC Systems" }
    ]);
    vi.mocked(capacityService.getCapacityBoard).mockResolvedValue(sampleBoard);
    vi.mocked(capacityService.getWorkload).mockResolvedValue(sampleWorkload);
    vi.mocked(capacityService.getUnassignedWorkOrders).mockResolvedValue(sampleUnassigned);
  });

  it("renders workload summary, free-time slots, and unassigned work order explanation", async () => {
    render(
      <MemoryRouter>
        <CapacityBoardPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("360m free")).toBeInTheDocument();
    expect(screen.getAllByText("25%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("150 min").length).toBeGreaterThan(0);
    expect(screen.getByText("CUST-8801")).toBeInTheDocument();
    expect(
      screen.getByText(
        "No active technician has the required skill (Industrial Refrigeration)"
      )
    ).toBeInTheDocument();
  });

  it("re-queries capacity board when skill and status filters change", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CapacityBoardPage />
      </MemoryRouter>
    );

    await screen.findByText("360m free");

    await user.selectOptions(screen.getByLabelText(/technician skill/i), "sk-1");
    await user.selectOptions(screen.getByLabelText(/work order status/i), "COMPLETED");

    await waitFor(() => {
      expect(capacityService.getCapacityBoard).toHaveBeenLastCalledWith(
        expect.objectContaining({
          skill: "sk-1",
          status: "COMPLETED"
        })
      );
    });
  });
});
