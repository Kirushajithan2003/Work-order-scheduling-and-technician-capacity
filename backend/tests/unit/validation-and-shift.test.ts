import { describe, expect, it } from "vitest";
import {
  isTechnicianEligibleForScheduling,
  parseShiftMinutes,
  validateShiftWindow
} from "../../src/utils/shift";
import {
  createTechnicianSchema,
  updateTechnicianSchema
} from "../../src/validators/technician.validator";
import { createWorkOrderSchema } from "../../src/validators/workOrder.validator";

describe("Shift & Eligibility Domain Rules", () => {
  it("parses valid 24-hour HH:mm strings and rejects malformed times", () => {
    expect(parseShiftMinutes("08:00")).toBe(480);
    expect(parseShiftMinutes("17:30")).toBe(1050);
    expect(parseShiftMinutes("24:00")).toBeNull();
    expect(parseShiftMinutes("8:00")).toBeNull();
    expect(parseShiftMinutes("09:60")).toBeNull();
  });

  it("rejects shift where start is equal to or after end", () => {
    expect(() => validateShiftWindow("09:00", "09:00")).toThrow(
      "Daily shift start must precede daily shift end"
    );
    expect(() => validateShiftWindow("18:00", "08:00")).toThrow(
      "Daily shift start must precede daily shift end"
    );
    expect(validateShiftWindow("08:00", "17:00")).toEqual({
      startMinutes: 480,
      endMinutes: 1020
    });
  });

  it("marks inactive technicians ineligible for scheduling regardless of shift", () => {
    expect(
      isTechnicianEligibleForScheduling({
        isActive: false,
        shifts: [{ isActive: true, startTime: "08:00", endTime: "17:00" }]
      })
    ).toBe(false);

    expect(
      isTechnicianEligibleForScheduling({
        isActive: true,
        shifts: []
      })
    ).toBe(false);

    expect(
      isTechnicianEligibleForScheduling({
        isActive: true,
        shifts: [{ isActive: true, startTime: "08:00", endTime: "17:00" }]
      })
    ).toBe(true);
  });
});

describe("Technician Zod Validation", () => {
  const validUuid = "11111111-1111-4111-8111-111111111111";

  it("validates a complete technician creation payload", () => {
    const result = createTechnicianSchema.safeParse({
      name: "Jordan Taylor",
      email: "jordan@fieldops.local",
      phone: "+1-555-0101",
      isActive: true,
      skillIds: [validUuid],
      dailyShiftStart: "08:00",
      dailyShiftEnd: "17:00"
    });
    expect(result.success).toBe(true);
  });

  it("rejects technician update when shift end precedes shift start", () => {
    const result = updateTechnicianSchema.safeParse({
      name: "Jordan Taylor",
      email: "jordan@fieldops.local",
      phone: "+1-555-0101",
      skillIds: [validUuid],
      dailyShiftStart: "17:00",
      dailyShiftEnd: "08:00"
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes("dailyShiftEnd"))).toBe(true);
    }
  });
});

describe("Work Order Zod Validation", () => {
  const validSkillId = "22222222-2222-4222-8222-222222222222";

  it("accepts valid work order payload", () => {
    const result = createWorkOrderSchema.safeParse({
      customerReference: "CUST-2040",
      jobSummary: "Replace rooftop blower motor belt",
      serviceAddress: "900 Industrial Pkwy, Unit 4",
      requiredSkillId: validSkillId,
      priority: "HIGH",
      plannedDurationMinutes: 90
    });
    expect(result.success).toBe(true);
  });

  it("rejects zero, negative, and non-integer planned durations", () => {
    for (const badDuration of [0, -45, 30.5]) {
      const result = createWorkOrderSchema.safeParse({
        customerReference: "CUST-2040",
        jobSummary: "Replace rooftop blower motor belt",
        serviceAddress: "900 Industrial Pkwy, Unit 4",
        requiredSkillId: validSkillId,
        priority: "MEDIUM",
        plannedDurationMinutes: badDuration
      });
      expect(result.success).toBe(false);
    }
  });

  it("rejects invalid customer reference formats and missing required fields", () => {
    const badRef = createWorkOrderSchema.safeParse({
      customerReference: "BADREF",
      jobSummary: "Replace rooftop blower motor belt",
      serviceAddress: "900 Industrial Pkwy, Unit 4",
      requiredSkillId: validSkillId,
      priority: "MEDIUM",
      plannedDurationMinutes: 60
    });
    expect(badRef.success).toBe(false);

    const missingFields = createWorkOrderSchema.safeParse({
      customerReference: "CUST-2040"
    });
    expect(missingFields.success).toBe(false);
  });

  it("rejects attempts to supply actualDurationMinutes during creation", () => {
    const extraFields = createWorkOrderSchema.safeParse({
      customerReference: "CUST-2040",
      jobSummary: "Replace rooftop blower motor belt",
      serviceAddress: "900 Industrial Pkwy, Unit 4",
      requiredSkillId: validSkillId,
      priority: "MEDIUM",
      plannedDurationMinutes: 60,
      actualDurationMinutes: 45
    });
    expect(extraFields.success).toBe(false);
  });
});
