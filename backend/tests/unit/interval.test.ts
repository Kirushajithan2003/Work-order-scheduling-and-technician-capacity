import { describe, expect, it } from "vitest";
import {
  intervalsOverlap,
  validateHalfOpenInterval
} from "../../src/utils/interval";

describe("Half-open interval [start, end) utility", () => {
  it("allows exact boundary back-to-back assignments", () => {
    const aStart = new Date("2026-12-26T10:00:00.000Z");
    const aEnd = new Date("2026-12-26T11:00:00.000Z");
    const bStart = new Date("2026-12-26T11:00:00.000Z");
    const bEnd = new Date("2026-12-26T12:00:00.000Z");

    expect(intervalsOverlap(aStart, aEnd, bStart, bEnd)).toBe(false);
    expect(intervalsOverlap(bStart, bEnd, aStart, aEnd)).toBe(false);
  });

  it("detects partial, contained, and identical overlaps", () => {
    const aStart = new Date("2026-12-26T10:00:00.000Z");
    const aEnd = new Date("2026-12-26T11:00:00.000Z");

    expect(
      intervalsOverlap(
        aStart,
        aEnd,
        new Date("2026-12-26T10:30:00.000Z"),
        new Date("2026-12-26T11:30:00.000Z")
      )
    ).toBe(true);

    expect(
      intervalsOverlap(
        aStart,
        aEnd,
        new Date("2026-12-26T09:30:00.000Z"),
        new Date("2026-12-26T10:15:00.000Z")
      )
    ).toBe(true);

    expect(
      intervalsOverlap(
        aStart,
        aEnd,
        new Date("2026-12-26T10:00:00.000Z"),
        new Date("2026-12-26T11:00:00.000Z")
      )
    ).toBe(true);
  });

  it("rejects zero-duration or inverted intervals", () => {
    expect(() =>
      validateHalfOpenInterval(
        "2026-12-26T10:00:00.000Z",
        "2026-12-26T10:00:00.000Z"
      )
    ).toThrow("Scheduled start must precede scheduled end");

    expect(() =>
      validateHalfOpenInterval(
        "2026-12-26T12:00:00.000Z",
        "2026-12-26T10:00:00.000Z"
      )
    ).toThrow("Scheduled start must precede scheduled end");
  });
});
