import { badRequest } from "./errors";

export const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Parses a 24-hour HH:mm string into minutes from midnight [0, 1439].
 */
export function parseShiftMinutes(time: string): number | null {
  if (!TIME_24H_REGEX.test(time)) {
    return null;
  }
  const [hoursStr, minutesStr] = time.split(":");
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr);
  return hours * 60 + minutes;
}

/**
 * Validates that both shift bounds are valid HH:mm strings and start precedes end.
 */
export function validateShiftWindow(
  startTime: string,
  endTime: string
): { startMinutes: number; endMinutes: number } {
  const startMinutes = parseShiftMinutes(startTime);
  if (startMinutes === null) {
    throw badRequest("Daily shift start must be a valid 24-hour HH:mm time", undefined, "INVALID_SHIFT");
  }

  const endMinutes = parseShiftMinutes(endTime);
  if (endMinutes === null) {
    throw badRequest("Daily shift end must be a valid 24-hour HH:mm time", undefined, "INVALID_SHIFT");
  }

  if (startMinutes >= endMinutes) {
    throw badRequest(
      "Daily shift start must precede daily shift end",
      undefined,
      "INVALID_SHIFT_WINDOW"
    );
  }

  return { startMinutes, endMinutes };
}

/**
 * Inactive technicians or technicians without a valid active shift are ineligible for scheduling.
 */
export function isTechnicianEligibleForScheduling(technician: {
  isActive: boolean;
  shifts?: Array<{ isActive: boolean; startTime: string; endTime: string }>;
}): boolean {
  if (!technician.isActive) {
    return false;
  }

  const activeShifts = (technician.shifts ?? []).filter((shift) => shift.isActive);
  return activeShifts.some((shift) => {
    const start = parseShiftMinutes(shift.startTime);
    const end = parseShiftMinutes(shift.endTime);
    return start !== null && end !== null && start < end;
  });
}
