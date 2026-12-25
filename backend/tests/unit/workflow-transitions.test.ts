import { WorkOrderStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  assertValidWorkOrderTransition,
  canTransitionWorkOrderStatus
} from "../../src/services/workflow.service";

describe("Centralized Work Order State Transition Rules", () => {
  it("allows valid workflow transitions", () => {
    expect(canTransitionWorkOrderStatus(WorkOrderStatus.PLANNED, WorkOrderStatus.ASSIGNED)).toBe(true);
    expect(canTransitionWorkOrderStatus(WorkOrderStatus.PLANNED, WorkOrderStatus.CANCELLED)).toBe(true);
    expect(canTransitionWorkOrderStatus(WorkOrderStatus.ASSIGNED, WorkOrderStatus.IN_PROGRESS)).toBe(true);
    expect(canTransitionWorkOrderStatus(WorkOrderStatus.ASSIGNED, WorkOrderStatus.ASSIGNED)).toBe(true);
    expect(canTransitionWorkOrderStatus(WorkOrderStatus.ASSIGNED, WorkOrderStatus.CANCELLED)).toBe(true);
    expect(canTransitionWorkOrderStatus(WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.COMPLETED)).toBe(true);
  });

  it("rejects invalid workflow transitions with INVALID_STATUS_TRANSITION", () => {
    const invalidPairs: Array<[WorkOrderStatus, WorkOrderStatus]> = [
      [WorkOrderStatus.PLANNED, WorkOrderStatus.IN_PROGRESS],
      [WorkOrderStatus.PLANNED, WorkOrderStatus.COMPLETED],
      [WorkOrderStatus.ASSIGNED, WorkOrderStatus.COMPLETED],
      [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.ASSIGNED],
      [WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.CANCELLED],
      [WorkOrderStatus.COMPLETED, WorkOrderStatus.CANCELLED],
      [WorkOrderStatus.COMPLETED, WorkOrderStatus.IN_PROGRESS],
      [WorkOrderStatus.CANCELLED, WorkOrderStatus.ASSIGNED],
      [WorkOrderStatus.CANCELLED, WorkOrderStatus.IN_PROGRESS]
    ];

    for (const [from, to] of invalidPairs) {
      expect(canTransitionWorkOrderStatus(from, to)).toBe(false);
      expect(() => assertValidWorkOrderTransition(from, to, "transition")).toThrow(
        /not allowed/i
      );
    }
  });
});
