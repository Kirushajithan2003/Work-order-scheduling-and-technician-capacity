import { describe, expect, it } from "vitest";
import { computeShiftCapacityAndFreeSlots } from "../../src/services/capacity.service";

describe("Capacity & Free-Time Calculations", () => {
  const shiftStart = new Date("2027-03-10T08:00:00.000Z");
  const shiftEnd = new Date("2027-03-10T17:00:00.000Z"); // 540 min

  it("computes free slots between assignments strictly within shift boundaries", () => {
    const result = computeShiftCapacityAndFreeSlots(shiftStart, shiftEnd, [
      {
        scheduledStart: new Date("2027-03-10T09:00:00.000Z"),
        scheduledEnd: new Date("2027-03-10T10:30:00.000Z") // 90m
      },
      {
        scheduledStart: new Date("2027-03-10T13:00:00.000Z"),
        scheduledEnd: new Date("2027-03-10T14:30:00.000Z") // 90m
      }
    ]);

    expect(result.shiftMinutes).toBe(540);
    expect(result.plannedAssignmentMinutes).toBe(180);
    expect(result.availableMinutes).toBe(360);
    expect(result.utilizationPercentage).toBe(33.3);
    expect(result.freeSlots).toEqual([
      {
        start: "2027-03-10T08:00:00.000Z",
        end: "2027-03-10T09:00:00.000Z",
        durationMinutes: 60
      },
      {
        start: "2027-03-10T10:30:00.000Z",
        end: "2027-03-10T13:00:00.000Z",
        durationMinutes: 150
      },
      {
        start: "2027-03-10T14:30:00.000Z",
        end: "2027-03-10T17:00:00.000Z",
        durationMinutes: 150
      }
    ]);
  });

  it("does not count time outside shift boundaries", () => {
    const result = computeShiftCapacityAndFreeSlots(shiftStart, shiftEnd, [
      {
        scheduledStart: new Date("2027-03-10T07:00:00.000Z"),
        scheduledEnd: new Date("2027-03-10T09:00:00.000Z")
      }
    ]);

    expect(result.plannedAssignmentMinutes).toBe(60);
    expect(result.availableMinutes).toBe(480);
    expect(result.freeSlots).toHaveLength(1);
    expect(result.freeSlots[0].start).toBe("2027-03-10T09:00:00.000Z");
  });
});
