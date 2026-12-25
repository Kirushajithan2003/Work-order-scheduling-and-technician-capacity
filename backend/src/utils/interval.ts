import { badRequest } from "./errors";

/**
 * Half-open interval [start, end) overlap check:
 * Two intervals overlap iff existingStart < requestedEnd && existingEnd > requestedStart.
 * Exact boundary intervals like [10:00, 11:00) and [11:00, 12:00) do NOT overlap.
 */
export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}

/**
 * Validates that start and end are valid Dates and start precedes end (non-empty half-open interval).
 */
export function validateHalfOpenInterval(
  startInput: Date | string,
  endInput: Date | string
): { start: Date; end: Date; durationMinutes: number } {
  const start = startInput instanceof Date ? startInput : new Date(startInput);
  const end = endInput instanceof Date ? endInput : new Date(endInput);

  if (Number.isNaN(start.getTime())) {
    throw badRequest("Scheduled start must be a valid ISO-8601 datetime", undefined, "INVALID_TIME_RANGE");
  }
  if (Number.isNaN(end.getTime())) {
    throw badRequest("Scheduled end must be a valid ISO-8601 datetime", undefined, "INVALID_TIME_RANGE");
  }
  if (start.getTime() >= end.getTime()) {
    throw badRequest(
      "Scheduled start must precede scheduled end",
      undefined,
      "INVALID_TIME_RANGE"
    );
  }

  const durationMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
  return { start, end, durationMinutes };
}

/**
 * Formats a Date in UTC as "YYYY-MM-DD".
 */
export function toUtcDateString(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Formats a Date in UTC as "HH:mm".
 */
export function toUtcTimeString(date: Date): string {
  return date.toISOString().slice(11, 16);
}

/**
 * Builds UTC Date bounds for a shift ("HH:mm"-"HH:mm") on a given YYYY-MM-DD UTC date.
 */
export function buildUtcShiftBounds(
  utcDateStr: string,
  startTime: string,
  endTime: string
): { shiftStart: Date; shiftEnd: Date } {
  const shiftStart = new Date(`${utcDateStr}T${startTime}:00.000Z`);
  const shiftEnd = new Date(`${utcDateStr}T${endTime}:00.000Z`);
  return { shiftStart, shiftEnd };
}
