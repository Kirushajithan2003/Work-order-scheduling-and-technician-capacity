# Scheduling Algorithm & Concurrency Control

This guide explains how the **Work Order Scheduling and Technician Capacity Management System** validates technician eligibility, prevents double-booking with half-open intervals and PostgreSQL concurrency controls, protects in-progress jobs, releases capacity on cancellation, and records audit history.

It is written both as a technical reference to the actual codebase and as a study guide for a **junior software engineer preparing for a system-design or backend interview**.

---

## Quick Architecture & Code Map

| Responsibility | Implementation File | Key Symbols / Constraints |
| --- | --- | --- |
| Half-open `[start, end)` interval math | [`backend/src/utils/interval.ts`](../backend/src/utils/interval.ts) | `intervalsOverlap`, `validateHalfOpenInterval`, `buildUtcShiftBounds` |
| Shift window validation (`HH:mm`) | [`backend/src/utils/shift.ts`](../backend/src/utils/shift.ts) | `parseShiftMinutes`, `validateShiftWindow`, `isTechnicianEligibleForScheduling` |
| Scheduling engine & eligibility rules | [`backend/src/services/scheduling.service.ts`](../backend/src/services/scheduling.service.ts) | `evaluateTechnicianEligibility`, `resolveShiftForUtcDate`, `schedulingService.assignWorkOrder`, `rescheduleWorkOrder`, `isPgExclusionViolation` |
| Pessimistic row locks & overlap queries | [`backend/src/repositories/schedule.repository.ts`](../backend/src/repositories/schedule.repository.ts) | `scheduleRepository.lockTechnicianAndWorkOrder`, `findActiveAssignmentsForTechnicianOnWindow` |
| Workflow state machine & cancellation | [`backend/src/services/workflow.service.ts`](../backend/src/services/workflow.service.ts) | `VALID_STATUS_TRANSITIONS`, `assertValidWorkOrderTransition`, `workflowService.startWorkOrder`, `completeWorkOrder`, `cancelWorkOrder` |
| Capacity, free slots & unassigned diagnostics | [`backend/src/services/capacity.service.ts`](../backend/src/services/capacity.service.ts) | `computeShiftCapacityAndFreeSlots`, `capacityService.getUnassignedWorkOrders` |
| Request payload validation (Zod) | [`backend/src/validators/schedule.validator.ts`](../backend/src/validators/schedule.validator.ts) | `assignWorkOrderSchema`, `rescheduleWorkOrderSchema` |
| HTTP endpoints & RBAC | [`backend/src/routes/workOrder.routes.ts`](../backend/src/routes/workOrder.routes.ts), [`backend/src/routes/technician.routes.ts`](../backend/src/routes/technician.routes.ts), [`backend/src/routes/schedule.routes.ts`](../backend/src/routes/schedule.routes.ts) | `/work-orders/:id/assign`, `/reschedule`, `/cancel`, `/start`, `/complete`, `/technicians` |
| DB exclusion constraint (`btree_gist`) | [`backend/prisma/migrations/20261225120000_add_schedule_exclusion_constraint/migration.sql`](../backend/prisma/migrations/20261225120000_add_schedule_exclusion_constraint/migration.sql) | `schedule_assignments_no_overlap` |
| Error mapping (`409` / `400`) | [`backend/src/middleware/error.middleware.ts`](../backend/src/middleware/error.middleware.ts) | `errorHandler` |

---

## 1. How Technicians Are Selected as Eligible

Eligibility is evaluated consistently by one pure backend function: `evaluateTechnicianEligibility` ([`scheduling.service.ts:101-188`](../backend/src/services/scheduling.service.ts#L101-L188)). Both read-only availability lookups and transactional write endpoints delegate to it:

1. **Dispatcher Technician Picker (`GET /technicians?skill=&start=&end=`):**
   Handled in `technicianService.listTechnicians` ([`technician.service.ts:122-211`](../backend/src/services/technician.service.ts#L122-L211)). When `start` and `end` query parameters are supplied, it validates the interval, loads active assignments (`SCHEDULED` or `IN_PROGRESS`) for that UTC day, runs `evaluateTechnicianEligibility` for each matching technician, and attaches `eligibility: { eligible, reasons, shiftWindow, conflictingAssignments }`.
2. **Work Order Schedule Inspector (`GET /work-orders/:id/schedule?start=&end=`):**
   Handled in `schedulingService.getWorkOrderSchedule` ([`scheduling.service.ts:565-691`](../backend/src/services/scheduling.service.ts#L565-L691)). Evaluates **all** technicians against the work order's `requiredSkillId` so dispatchers can see both eligible technicians and explicit ineligibility reasons for everyone else.
3. **Capacity Diagnostics (`GET /work-orders/unassigned?date=`):**
   Handled in `capacityService.getUnassignedWorkOrders` ([`capacity.service.ts:346-499`](../backend/src/services/capacity.service.ts#L346-L499)). Uses `computeShiftCapacityAndFreeSlots` + `evaluateTechnicianEligibility` to explain whether an unassigned `PLANNED` job fails due to `NO_ACTIVE_TECH_WITH_SKILL`, `INSUFFICIENT_SHIFT_COVERAGE`, or `ALL_QUALIFIED_CONFLICT`.
4. **Transactional Assignment & Rescheduling (`POST /work-orders/:id/assign` & `/reschedule`):**
   Re-runs `evaluateTechnicianEligibility` **inside a locked PostgreSQL transaction** so frontend state can never bypass server rules.

A technician is marked `eligible = true` **if and only if** `reasons.length === 0` across all four checks:
- **Active check:** `technician.isActive === true` (if `false`, adds `"Technician is inactive"`).
- **Skill check:** Possesses `requiredSkillId`.
- **Shift check:** Has an active shift for the UTC date that fully contains `[start, end)`.
- **Overlap check:** Zero overlapping active (`SCHEDULED` or `IN_PROGRESS`) assignments.

---

## 2. How Skill Requirements Are Checked

- **Assignment & Reschedule enforcement:** Inside `evaluateTechnicianEligibility` ([`scheduling.service.ts:118-129`](../backend/src/services/scheduling.service.ts#L118-L129)), the server inspects the `TechnicianSkill` join rows loaded onto the technician (`technicianInclude` in [`technician.repository.ts:4-21`](../backend/src/repositories/technician.repository.ts#L4-L21)):
  ```ts
  const hasSkill = technician.skills.some((link) => link.skillId === params.requiredSkillId);
  ```
  If missing, `reasons` includes `Missing required skill: <Skill Name>`, causing `assignWorkOrder` / `rescheduleWorkOrder` to abort with HTTP `409 Conflict` (`SCHEDULING_CONFLICT`).
- **Pre-filtering on `GET /technicians`:** `technicianService.listTechnicians` ([`technician.service.ts:123-151`](../backend/src/services/technician.service.ts#L123-L151)) accepts `skill` (UUID, skill code, or name) or `requiredSkillId`. Notice the subtle difference: passing `skill` filters *which technicians are returned*, whereas passing `requiredSkillId` with `start`/`end` returns technicians and scores their `eligibility` against that skill.
- **Technician Creation / Edit Validation:** `assertSkillsExist` ([`technician.service.ts:103-119`](../backend/src/services/technician.service.ts#L103-L119)) rejects non-existent skill UUIDs before saving `TechnicianSkill` rows.

---

## 3. How Shift Coverage Is Validated

### Defining Shifts
When creating or updating a technician, [`technician.validator.ts:29-40`](../backend/src/validators/technician.validator.ts#L29-L40) and `validateShiftWindow` ([`shift.ts:21-44`](../backend/src/utils/shift.ts#L21-L44)) enforce:
- `dailyShiftStart` and `dailyShiftEnd` match 24-hour `HH:mm` (`00:00`–`23:59`, `TIME_24H_REGEX`).
- `startMinutes < endMinutes` (rejects `17:00–09:00` or equal bounds like `09:00–09:00`).

### Checking Shift Containment During Scheduling
In `evaluateTechnicianEligibility` ([`scheduling.service.ts:131-155`](../backend/src/services/scheduling.service.ts#L131-L155)):
1. Convert `start` and `end` to UTC date strings (`toUtcDateString` in [`interval.ts:48-50`](../backend/src/utils/interval.ts#L48-L50)).
2. Resolve the technician's active shift via `resolveShiftForUtcDate` ([`scheduling.service.ts:50-85`](../backend/src/services/scheduling.service.ts#L50-L85)) in priority order:
   1. Exact date override (`shift.shiftDate === utcDateStr`)
   2. Matching day-of-week (`shift.dayOfWeek === utcDay` where `0 = Sun ... 6 = Sat`)
   3. Default recurring shift (`shift.dayOfWeek === null && shift.shiftDate === null`)
3. Construct UTC shift boundary timestamps using `buildUtcShiftBounds(startDateStr, shift.startTime, shift.endTime)` ([`interval.ts:62-70`](../backend/src/utils/interval.ts#L62-L70)).
4. Verify single-day containment in **UTC**:
   ```ts
   startDateStr === endDateStr &&
   start.getTime() >= shiftStart.getTime() &&
   end.getTime() <= shiftEnd.getTime()
   ```
   - Boundary equality (`start == shiftStart` or `end == shiftEnd`, e.g., `09:00–10:00` or `16:00–17:00` on an `09:00–17:00` shift) **is allowed**.
   - Any spillover outside the shift (e.g., `16:30–17:30`) or across UTC midnight (`startDateStr !== endDateStr`) adds `"Outside daily shift (<start>–<end> UTC)"` and rejects the request.

*(See [Section 15, Audit Finding 3](#finding-3-wrong-day-fallback-in-resolveshiftforutcdate) regarding a minor fallback edge case if a technician has only day-specific shifts and no default shift.)*

---

## 4. How Assignment Conflicts Are Detected

Conflicts are checked against **active blocking assignments** only — specifically `ScheduleAssignment` rows whose `status` is in:
```ts
[AssignmentStatus.SCHEDULED, AssignmentStatus.IN_PROGRESS]
```
Rows in `CANCELLED`, `RESCHEDULED`, or `COMPLETED` status do **not** trigger scheduling conflicts. (Wait: `COMPLETED` jobs do not overlap *future* slots anyway, and excluded `RESCHEDULED`/`CANCELLED` rows release their slot.)

Two identical checks work together:
1. **Indexed SQL Pre-filter (`schedule.repository.ts:43-63`):**
   `findActiveAssignmentsForTechnicianOnWindow` filters directly in PostgreSQL using Prisma's indexed columns `(technician_id, status, scheduled_start, scheduled_end)`:
   ```ts
   where: {
     technicianId,
     status: { in: [AssignmentStatus.SCHEDULED, AssignmentStatus.IN_PROGRESS] },
     scheduledStart: { lt: windowEnd },
     scheduledEnd: { gt: windowStart },
     ...(excludeWorkOrderId ? { workOrderId: { not: excludeWorkOrderId } } : {})
   }
   ```
2. **In-Memory Verification (`scheduling.service.ts:157-180`):**
   `evaluateTechnicianEligibility` filters by `technicianId`, active status, and `!excludeWorkOrderId || a.workOrderId !== excludeWorkOrderId`, then runs `intervalsOverlap(existing.scheduledStart, existing.scheduledEnd, requested.start, requested.end)` to build human-readable conflict details (`Overlaps CUST-001 (10:00–11:00 UTC)` and `conflictingAssignments[]`).

---

## 5. How Half-Open Intervals Work & Overlap Formula

Every scheduled assignment represents a **half-open time interval**:

$$[start, end) = \{ t \mid start \le t < end \}$$

The instant `start` is included, while the instant `end` is excluded. Before scheduling begins, `validateHalfOpenInterval` ([`interval.ts:20-43`](../backend/src/utils/interval.ts#L20-L43)) and `assignWorkOrderSchema` ([`schedule.validator.ts:17-20`](../backend/src/validators/schedule.validator.ts#L17-L20)) guarantee that the interval is valid and non-empty:

$$\text{start} < \text{end}$$

### Interval Overlap Formula

Two non-empty half-open intervals $A = [a_{\text{start}}, a_{\text{end}})$ and $B = [b_{\text{start}}, b_{\text{end}})$ overlap **if and only if**:

$$\mathbf{a_{\text{start}} < b_{\text{end}} \quad \land \quad a_{\text{end}} > b_{\text{start}}}$$

*(Why strict `<` and `>`? Let's prove it for an interview!)*
An overlap exists iff there is some point $t$ in both $[a_{\text{start}}, a_{\text{end}})$ and $[b_{\text{start}}, b_{\text{end}})$:
- $t \ge a_{\text{start}}$ and $t < b_{\text{end}} \implies a_{\text{start}} < b_{\text{end}}$ (strictly less than!)
- $t \ge b_{\text{start}}$ and $t < a_{\text{end}} \implies a_{\text{end}} > b_{\text{start}}$ (strictly greater than!)

Conversely, they are **disjoint** iff $a_{\text{end}} \le b_{\text{start}} \lor b_{\text{end}} \le a_{\text{start}}$. Negating that with De Morgan's law yields $a_{\text{end}} > b_{\text{start}} \land b_{\text{end}} > a_{\text{start}}$.

In [`backend/src/utils/interval.ts:8-15`](../backend/src/utils/interval.ts#L8-L15):
```ts
export function intervalsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && aEnd.getTime() > bStart.getTime();
}
```
And in PostgreSQL ([`migration.sql`](../backend/prisma/migrations/20261225120000_add_schedule_exclusion_constraint/migration.sql)):
```sql
tstzrange("scheduled_start", "scheduled_end", '[)') WITH &&
```
The `'[)'` third argument to `tstzrange` tells PostgreSQL the range is lower-inclusive and upper-exclusive (`[start, end)`), and `&&` is PostgreSQL's built-in range overlap operator.

---

## 6. Why Back-to-Back Assignments Are Permitted

Suppose a technician is assigned `[10:00, 11:00)` and a dispatcher tries to schedule `[11:00, 12:00)`:

- Existing interval $A = [10:00, 11:00)$
- Requested interval $B = [11:00, 12:00)$

Plugging into the overlap formula:
1. $a_{\text{start}} < b_{\text{end}} \implies 10:00 < 12:00$ $\to$ **TRUE**
2. $a_{\text{end}} > b_{\text{start}} \implies 11:00 > 11:00$ $\to$ **FALSE**

Result: `TRUE && FALSE === FALSE` (no conflict!).

At the database level, `tstzrange('2027-01-15 10:00Z', '2027-01-15 11:00Z', '[)')` contains every instant up to `10:59:59.999999Z` but **not** `11:00:00Z`, while `[11:00, 12:00)` starts at `11:00:00Z`. Their intersection is empty (`&&` evaluates to `false`), so PostgreSQL's GiST exclusion constraint permits back-to-back visits with zero idle gap.

---

## 7. How Cancellations Release Capacity

Cancellation is implemented in `workflowService.cancelWorkOrder` ([`workflow.service.ts:361-475`](../backend/src/services/workflow.service.ts#L361-L475)) and restricted to `DISPATCHER` (`authorizeRoles("DISPATCHER")`):

1. Locks the work order and any active technician(s) inside `prisma.$transaction`.
2. Calls `assertValidWorkOrderTransition(workOrder.status, WorkOrderStatus.CANCELLED, "cancel work order")` (`PLANNED` and `ASSIGNED` are allowed; `IN_PROGRESS`, `COMPLETED`, and `CANCELLED` throw `409 Conflict`).
3. Updates `work_orders.status = CANCELLED`, sets `cancelledAt = now`, increments `version`, and inserts a `CANCELLED` `ScheduleEvent`.
4. Loops over any active assignments (`SCHEDULED` or `IN_PROGRESS`) and:
   - Updates `schedule_assignments.status = CANCELLED` (and increments `version`).
   - Inserts a `CAPACITY_RELEASED` `ScheduleEvent` recording the freed `[scheduledStart, scheduledEnd)` window.

**Why capacity is released immediately across all layers:**
- **Scheduling Conflict Queries:** `findActiveAssignmentsForTechnicianOnWindow` only filters `SCHEDULED` and `IN_PROGRESS`.
- **PostgreSQL GiST Exclusion Constraint:** Has predicate `WHERE ("status" IN ('SCHEDULED', 'IN_PROGRESS'))`. Changing the row to `CANCELLED` removes it from the partial GiST index, immediately allowing another work order to book that exact time slot.
- **Capacity Board & Free Slots:** `capacityService.getCapacityBoard` ([`capacity.service.ts:177-180`](../backend/src/services/capacity.service.ts#L177-L180)) filters out `CANCELLED` (as well as `RESCHEDULED`) assignments before calling `computeShiftCapacityAndFreeSlots`, so planned utilization drops and the freed interval reappears in `freeSlots`.

---

## 8. How Rescheduling Is Validated

Rescheduling is handled by `schedulingService.rescheduleWorkOrder` ([`scheduling.service.ts:351-563`](../backend/src/services/scheduling.service.ts#L351-L563), `POST /work-orders/:id/reschedule`, `DISPATCHER` only):

1. Validates `[scheduledStart, scheduledEnd)` via `validateHalfOpenInterval`.
2. Inside `prisma.$transaction` (`ReadCommitted`):
   - Preloads the work order and current `SCHEDULED` assignment, locks technician(s) + work order (`lockTechnicianAndWorkOrder`), and re-queries the work order.
   - Verifies `workOrder.status === WorkOrderStatus.ASSIGNED` (via `assertValidWorkOrderTransition`, blocking `PLANNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`).
   - Verifies an active `SCHEDULED` assignment exists.
   - Loads target technician (either `input.technicianId` if reassigning to another qualified tech, or the current technician) and queries active assignments **with `excludeWorkOrderId: workOrder.id`** so the work order does not conflict with its *own* previous time slot when moving partially (e.g., `13:00–14:00` moved to `13:30–14:30`).
   - Runs `evaluateTechnicianEligibility` (active tech, required skill, shift bounds, no overlap with *other* jobs).
   - **Important detail:** Before inserting the new `SCHEDULED` row, it updates the old `activeAssignment` row to `status = AssignmentStatus.RESCHEDULED` ([`scheduling.service.ts:479-485`](../backend/src/services/scheduling.service.ts#L479-L485)). Because `RESCHEDULED` falls outside the GiST partial index predicate `WHERE status IN ('SCHEDULED', 'IN_PROGRESS')`, PostgreSQL removes the old slot from the exclusion index within the same transaction right before creating the new `SCHEDULED` row ([`487-497`](../backend/src/services/scheduling.service.ts#L487-L497))!
   - Preserves the old assignment row as `RESCHEDULED`, increments `workOrder.version`, and logs a `RESCHEDULED` `ScheduleEvent`.

---

## 9. How In-Progress Assignments Are Protected

Once a technician clicks **Start Work** (`POST /work-orders/:id/start`), execution transitions follow a strict centralized finite state machine in [`backend/src/services/workflow.service.ts:21-52`](../backend/src/services/workflow.service.ts#L21-L52):

```ts
const VALID_STATUS_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  PLANNED: [WorkOrderStatus.ASSIGNED, WorkOrderStatus.CANCELLED],
  ASSIGNED: [
    WorkOrderStatus.ASSIGNED, // reschedule before work starts
    WorkOrderStatus.IN_PROGRESS,
    WorkOrderStatus.CANCELLED
  ],
  IN_PROGRESS: [WorkOrderStatus.COMPLETED],
  COMPLETED: [],
  CANCELLED: []
};
```

Because `WorkOrderStatus.IN_PROGRESS` only allows transitioning to `COMPLETED`:
- **No Reassignment / Rescheduling (`POST /work-orders/:id/reschedule`):** `rescheduleWorkOrder` checks `workOrder.status !== WorkOrderStatus.ASSIGNED` + `assertValidWorkOrderTransition(IN_PROGRESS -> ASSIGNED)`, throwing HTTP `409 Conflict` (`INVALID_STATUS_TRANSITION`).
- **No Duplicate Initial Assignment (`POST /work-orders/:id/assign`):** Only `PLANNED` orders can be newly assigned; calling `/assign` on `IN_PROGRESS` throws `409 Conflict`.
- **No Dispatcher Cancellation (`POST /work-orders/:id/cancel`):** `assertValidWorkOrderTransition(IN_PROGRESS -> CANCELLED)` throws `409 Conflict`. (Note: A job already underway cannot be cancelled out from under the technician.)
- **Ownership Enforcement on Technician Actions:** `startWorkOrder`, `recordProgress`, and `completeWorkOrder` check `actor.role === "TECHNICIAN"` and verify `activeAssignment.technicianId === actor.technicianId`, throwing `403 Forbidden` if a different technician tries to touch the job.
- **No Unassigned Start or Unstarted Completion:** `startWorkOrder` requires `ASSIGNED` + active `SCHEDULED` assignment; `completeWorkOrder` requires `IN_PROGRESS` + non-empty `completionNotes` + `actualDurationMinutes > 0` + `completedAt >= startedAt`, keeping `actualDurationMinutes` separate from `plannedDurationMinutes`.

---

## 10. Database Transactions & Concurrency Control (Double-Booking Prevention)

Suppose two dispatchers click **Assign** at the exact same millisecond for the **same technician** on overlapping slots (`[09:00, 10:30)` and `[09:30, 11:00)`). Without concurrency control, a classic **check-then-insert race condition (TOCTOU)** would let both transactions read "no overlap" and both insert rows!

This application uses **defense-in-depth** across two server/database layers:

### Layer A — Pessimistic Row Locking (`SELECT ... FOR UPDATE`)
Both `assignWorkOrder` and `rescheduleWorkOrder` (and all workflow state mutations) open a PostgreSQL `READ COMMITTED` transaction (`maxWait: 5000ms`, `timeout: 10000ms`) and immediately call `scheduleRepository.lockTechnicianAndWorkOrder` ([`schedule.repository.ts:31-41`](../backend/src/repositories/schedule.repository.ts#L31-L41)):
```ts
const uniqueTechIds = Array.from(new Set(technicianIds)).sort();
for (const techId of uniqueTechIds) {
  await tx.$queryRaw`SELECT id FROM technicians WHERE id = ${techId}::uuid FOR UPDATE`;
}
await tx.$queryRaw`SELECT id FROM work_orders WHERE id = ${workOrderId}::uuid FOR UPDATE`;
```
- **Why sort `technicianIds`?** When `rescheduleWorkOrder` locks both an old technician (`T2`) and a new technician (`T1`), always locking in sorted UUID order (`T1` then `T2`) prevents circular wait deadlocks (`Tx1 waits for T2 held by Tx2; Tx2 waits for T1 held by Tx1`). Locking technicians *before* `work_orders` maintains a consistent hierarchy across scheduling and workflow methods.
- **Why `READ COMMITTED` works cleanly with `FOR UPDATE`:** Transaction 2 blocks on `SELECT ... FROM technicians WHERE id = techId FOR UPDATE` until Transaction 1 commits. When Transaction 2 wakes up, PostgreSQL's `READ COMMITTED` isolation gives Transaction 2's *next* statement (`findActiveAssignmentsForTechnicianOnWindow` and `tx.workOrder.findUnique`) a **fresh snapshot** containing Transaction 1's newly committed assignment and updated `work_orders.status`. Transaction 2 sees the overlap or `ASSIGNED` status and aborts with `409 Conflict`! *(Contrast with `REPEATABLE READ`, where Transaction 2 would keep an old snapshot unless retried!)*

### Layer B — PostgreSQL GiST Exclusion Constraint (Atomic Database Guarantee)
Even if two concurrent writes somehow bypassed the application lock, PostgreSQL itself enforces non-overlapping half-open intervals at the storage engine level via [`migration.sql`](../backend/prisma/migrations/20261225120000_add_schedule_exclusion_constraint/migration.sql):
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "schedule_assignments"
ADD CONSTRAINT "schedule_assignments_no_overlap"
EXCLUDE USING gist (
  "technician_id" WITH =,
  tstzrange("scheduled_start", "scheduled_end", '[)') WITH &&
)
WHERE ("status" IN ('SCHEDULED', 'IN_PROGRESS'));
```
- Unlike `UNIQUE` constraints (which only check exact equality `=`), `EXCLUDE USING gist` indexes 2D predicates: same `technician_id` (`WITH =`) **AND** overlapping half-open time ranges (`WITH &&`).
- Any conflicting concurrent `INSERT` or `UPDATE` raises PostgreSQL SQLSTATE **`23P01`** (`exclusion_violation`).
- `isPgExclusionViolation` ([`scheduling.service.ts:190-198`](../backend/src/services/scheduling.service.ts#L190-L198)) and `errorHandler` ([`error.middleware.ts:80-91`](../backend/src/middleware/error.middleware.ts#L80-L91)) translate `23P01` / `schedule_assignments_no_overlap` into HTTP `409 Conflict` (`SCHEDULING_CONFLICT`).

---

## 11. How Failed Scheduling Operations Avoid Partial Database Changes

Every scheduling and workflow operation wraps **all** reads, locks, validations, and writes (`scheduleAssignment`, `workOrder`, `scheduleEvent`) inside a single **`prisma.$transaction(async (tx) => { ... })`** block:
- **Interactive Transaction Atomicity:** Inside `assignWorkOrder` ([`scheduling.service.ts:212-338`](../backend/src/services/scheduling.service.ts#L212-L338)), `tx.scheduleAssignment.create`, `tx.workOrder.update`, and `tx.scheduleEvent.create` share one PostgreSQL transaction (`BEGIN` ... `COMMIT`).
- **Automatic Rollback on Any Error:**
  - If validation fails *before* writes (`evaluateTechnicianEligibility`, `workOrder.status !== PLANNED`, missing tech/order), throwing `AppError` rolls back the transaction immediately — **zero** rows are inserted or updated.
  - Even if PostgreSQL rejects a write *during* commit/insert (such as `23P01` exclusion violation or `rescheduleWorkOrder` updating the old assignment row before inserting the new one fails), Prisma issues `ROLLBACK`, reverting the `RESCHEDULED` update, `workOrder.version` bump, and `scheduleEvent` insert alike.
- Verified in [`module2.scheduling.test.ts:177-224`](../backend/tests/integration/module2.scheduling.test.ts#L177-L224), [`module2.scheduling.test.ts:337-380`](../backend/tests/integration/module2.scheduling.test.ts#L337-L380), and [`module5.acceptance.test.ts:236-286`](../backend/tests/integration/module5.acceptance.test.ts#L236-L286) (`status`, `version`, `assignments.length`, and `scheduleEvents.length` remain unchanged after rejection).

---

## 12. How Scheduling History Is Persisted

The system never deletes or overwrites historical schedule states:

1. **Assignment Lifecycle Table (`schedule_assignments`):**
   - When assigned: inserts row A with `status = SCHEDULED`.
   - When rescheduled: marks row A `status = RESCHEDULED` (preserving its `scheduledStart`, `scheduledEnd`, `technicianId`) and inserts a brand-new row B with `status = SCHEDULED`.
   - When cancelled: marks row A `status = CANCELLED` (preserving its planned window for auditing while excluding it from conflicts and utilization).
   - When executed: transitions row A `SCHEDULED -> IN_PROGRESS -> COMPLETED`.
2. **Append-Only Audit Log (`schedule_events`):**
   Every transition writes an immutable `ScheduleEvent` row containing `eventType` (`WORK_ORDER_CREATED`, `ASSIGNED`, `RESCHEDULED`, `WORK_STARTED`, `PROGRESS_RECORDED`, `COMPLETED`, `CANCELLED`, `CAPACITY_RELEASED`), `previousStatus`, `newStatus`, `scheduledStart`, `scheduledEnd`, `actorUserId`, `technicianId`, `assignmentId`, `notes`, and structured `metadata` JSON (e.g., `ASSIGN` stores `previousSchedule: null` + `newSchedule`, and `RESCHEDULE` stores both `previousSchedule` and `newSchedule`).
   *(Note: If the audit trail needs to preserve events even after a hypothetical technician deletion, `technician_id` and `actor_user_id` use `ON DELETE SET NULL`; work-order deletion cascades.)*

---

## 13. Scheduling Algorithm Pseudocode

```text
FUNCTION evaluateTechnicianEligibility(tech, requiredSkillId, reqStart, reqEnd, activeAssignments, excludeWorkOrderId):
    reasons = []

    IF NOT tech.isActive:
        reasons.append("Technician is inactive")

    IF requiredSkillId IS NOT NULL AND NOT tech.skills.contains(requiredSkillId):
        reasons.append("Missing required skill")

    startDate = toUtcDateString(reqStart)
    endDate   = toUtcDateString(reqEnd)
    shift     = resolveShiftForUtcDate(tech.shifts, startDate)

    IF shift IS NULL:
        reasons.append("No active shift configured for this date")
    ELSE:
        shiftStart, shiftEnd = buildUtcShiftBounds(startDate, shift.startTime, shift.endTime)
        IF startDate != endDate OR reqStart < shiftStart OR reqEnd > shiftEnd:
            reasons.append("Outside daily shift")

    conflicts = []
    FOR EACH a IN activeAssignments:
        IF a.technicianId != tech.id: CONTINUE
        IF a.status NOT IN (SCHEDULED, IN_PROGRESS): CONTINUE
        IF excludeWorkOrderId IS NOT NULL AND a.workOrderId == excludeWorkOrderId: CONTINUE

        // Half-open interval overlap check: [a.start, a.end) ∩ [reqStart, reqEnd) != ∅
        IF a.scheduledStart < reqEnd AND a.scheduledEnd > reqStart:
            conflicts.append(a)
            reasons.append("Overlaps existing work order")

    RETURN { eligible: (reasons.length == 0), reasons, conflicts }


FUNCTION assignWorkOrder(workOrderId, techId, reqStart, reqEnd, actorUser):
    ASSERT reqStart < reqEnd    // else 400 INVALID_TIME_RANGE

    BEGIN TRANSACTION (ISOLATION LEVEL READ COMMITTED):
        // 1. Pessimistic row locks in deterministic order (prevents TOCTOU & deadlocks)
        LOCK ROW IN technicians WHERE id = techId FOR UPDATE
        LOCK ROW IN work_orders WHERE id = workOrderId FOR UPDATE

        workOrder = LOAD workOrder WITH requiredSkill
        IF NOT workOrder: THROW 404
        IF workOrder.status != PLANNED: THROW 409 INVALID_WORK_ORDER_STATUS

        tech = LOAD technician WITH active skills & active shifts
        IF NOT tech: THROW 404

        activeAssignments = QUERY schedule_assignments
            WHERE technician_id = techId
              AND status IN (SCHEDULED, IN_PROGRESS)
              AND scheduled_start < dayEnd
              AND scheduled_end   > dayStart

        result = evaluateTechnicianEligibility(tech, workOrder.requiredSkillId, reqStart, reqEnd, activeAssignments, NULL)
        IF NOT result.eligible:
            THROW 409 SCHEDULING_CONFLICT (result.reasons, result.conflicts)   // triggers ROLLBACK

        // 2. Atomic writes (protected additionally by DB GiST constraint schedule_assignments_no_overlap)
        assignment = INSERT schedule_assignments (workOrderId, techId, reqStart, reqEnd, SCHEDULED, actorUser.id)
        UPDATE work_orders SET status = ASSIGNED, version = version + 1 WHERE id = workOrderId
        INSERT schedule_events (ASSIGNED, PLANNED -> ASSIGNED, newSchedule metadata)

    COMMIT   // On any SQLSTATE 23P01 or exception -> ROLLBACK + return 409 SCHEDULING_CONFLICT
```

---

## 14. Example Scenarios (Verified Behavior)

Assume **Technician Alex** is `isActive = true`, holds skill **HVAC**, has shift **`09:00–17:00 UTC`** on `2027-01-15`, and already holds an active `SCHEDULED` assignment **WO-101** for **`10:00–11:00 UTC`**:

| Scenario | Requested Window / Action | Interval / Rule Check | Outcome |
| --- | --- | --- | --- |
| **1. Overlapping Slot** | Assign **WO-102** (HVAC) at `10:30–11:30` | `10:00 < 11:30` (`true`) `&&` `11:00 > 10:30` (`true`) | **409 Conflict** (`Overlaps WO-101 (10:00–11:00 UTC)`), DB unchanged |
| **2. Back-to-Back Slot** | Assign **WO-102** (HVAC) at `11:00–12:00` | `10:00 < 12:00` (`true`) `&&` `11:00 > 11:00` (`false`) | **200 OK** (`SCHEDULED`), zero idle gap allowed |
| **3. After-Shift Slot** | Assign **WO-103** (HVAC) at `16:30–17:30` | `17:30 > 17:00` (`end > shiftEnd`) | **409 Conflict** (`Outside daily shift (09:00–17:00 UTC)`), DB unchanged |
| **4. Missing Skill** | Assign Electrical **WO-104** to Alex at `13:00–14:00` | `Electrical` not in Alex's `TechnicianSkill` rows | **409 Conflict** (`Missing required skill: Electrical`) |
| **5. Cancel & Reuse Slot** | Cancel **WO-101** (`10:00–11:00`), then assign **WO-105** at `10:00–11:00` | **WO-101** assignment -> `CANCELLED` (excluded from GiST index & utilization) + `CAPACITY_RELEASED` event | **200 OK** (`WO-105` claims freed `10:00–11:00` slot) |
| **6. Reschedule Before Start** | Reschedule **WO-102** (`11:00–12:00`) to `11:30–12:30` | Old row -> `RESCHEDULED` (`excludeWorkOrderId` ignores old `11:00–12:00`); new row inserted + `RESCHEDULED` event | **200 OK** (2 assignment rows + audit history kept) |
| **7. Reschedule After Start** | Tech starts **WO-102** (`IN_PROGRESS`), dispatcher calls `/reschedule` | `VALID_STATUS_TRANSITIONS.IN_PROGRESS` is `[COMPLETED]` | **409 Conflict** (`work order status transition IN_PROGRESS -> ASSIGNED is not allowed`) |
| **8. Concurrent Double-Book** | Two simultaneous `POST /assign` for Alex at `[09:00, 10:30)` and `[09:30, 11:00)` | 2nd request blocks on `SELECT ... FROM technicians ... FOR UPDATE`, wakes up after 1st commits, sees overlap (plus GiST backup) | Exactly **one `200 OK`**, **one `409 Conflict`** |

---

## 15. Concurrency & Validation Audit (Honest Findings & Recommendations)

Inspecting the actual code confirms that **preventing double-booking for a technician during `assignWorkOrder` and `rescheduleWorkOrder` IS genuinely concurrency-safe** under PostgreSQL (via sorted `SELECT ... FOR UPDATE` row locks + the GiST `EXCLUDE USING gist` constraint `schedule_assignments_no_overlap`). Two overlapping `SCHEDULED`/`IN_PROGRESS` assignments for the same technician **cannot** both commit.

However, the audit identified **four real edge cases / missing validations** that a thorough engineer should know and address:

### Finding 1: Stale Preload Before Lock in `rescheduleWorkOrder` (Potential Concurrent Reassign Race)
- **Where:** [`backend/src/services/scheduling.service.ts:364-437`](../backend/src/services/scheduling.service.ts#L364-L437)
- **What happens:** `rescheduleWorkOrder` loads `preloadedOrder` (`364-379`) **before** acquiring any `FOR UPDATE` lock in order to read `currentAssignment.technicianId` and compute `const targetTechnicianId = input.technicianId ?? currentAssignment?.technicianId` (`386-387`). Only at lines `396-402` does it call `lockTechnicianAndWorkOrder`.
- **Race scenario:**
  1. Work order `W` is currently assigned to Technician `T1`.
  2. Dispatcher A calls `/reschedule` passing `{ technicianId: T2 }` (reassigning `W` from `T1` to `T2`).
  3. Simultaneously, Dispatcher B calls `/reschedule` **omitting `technicianId`** (meaning "keep whoever is currently assigned, just move the time").
  4. Dispatcher B reads `preloadedOrder` (`T1`) before Dispatcher A commits, then blocks on `lockTechnicianAndWorkOrder([T1], W)`.
  5. Dispatcher A commits (`W` now has a `SCHEDULED` assignment on `T2`, old row on `T1` is `RESCHEDULED`).
  6. Dispatcher B wakes up, re-reads `workOrder` (`404-417`), sees `activeAssignment` is on `T2`, **but**:
     - Dispatcher B never locked `T2`!
     - Because `targetTechnicianId` was saved on line `387` from stale preloaded data, Dispatcher B silently moves `W` **back to `T1`** instead of keeping the current technician (`T2`) or failing with a stale-state conflict.
  *(Note: Double-booking still cannot occur because `T1` IS locked and `schedule_assignments_no_overlap` protects every technician row at the DB level; `cancelWorkOrder` at `workflow.service.ts:371-390` has the same preload-before-lock pattern, though it only sets status to `CANCELLED`.)*
- **Recommended Correction:** Inside the transaction, after acquiring locks (`402`), compare the freshly queried `activeAssignment.id` / `technicianId` against `preloadedOrder.assignments[0]?.id`: if the active assignment changed while waiting for the lock (or if `!input.technicianId` and the technician changed), throw `409 Conflict` (`CONCURRENT_MODIFICATION — assignment changed while waiting; retry`) or lock the newly discovered technician in deterministic sorted order with a clean retry loop. Better yet, accept optional `expectedVersion` in the request body and verify `workOrder.version === expectedVersion`.

### Finding 2: Per-Work-Order Uniqueness & Technician Edit Races Outside Scheduling
- **Where:** [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma), [`backend/src/repositories/technician.repository.ts:123-196`](../backend/src/repositories/technician.repository.ts#L123-L196)
- **What happens:**
  1. **No DB partial unique constraint on `work_order_id`:** PostgreSQL's `schedule_assignments_no_overlap` forbids overlaps per `technician_id`, while preventing a single `work_order_id` from having two simultaneous `SCHEDULED`/`IN_PROGRESS` assignments on *different* technicians relies strictly on `work_orders FOR UPDATE` + `workOrder.status` checks inside service code. Any future code path forgetting that lock could create two active assignments for the same job.
  2. **Editing technician shifts/skills does not revalidate existing `SCHEDULED` jobs:** Updating a technician via `PUT /technicians/:id` (e.g., shrinking `dailyShiftEnd` from `17:00` to `13:00` or removing a skill) or deactivating them (`PATCH /technicians/:id/status` with `isActive: false`) serializes against concurrent `assignWorkOrder` via PostgreSQL's `UPDATE technicians` row lock, **but** does not check whether the technician already has future `SCHEDULED` assignments that would now violate the updated shift or skill.
  3. **`version` column without optimistic `WHERE version = ...` checks:** All mutable scheduling tables increment `version`, but updates use `where: { id }` without checking an expected `version` from the UI, so two dispatchers viewing the same order form can overwrite each other's planned time if they submit seconds apart.
- **Recommended Corrections:**
  - Add a PostgreSQL partial unique index migration:
    ```sql
    CREATE UNIQUE INDEX "schedule_assignments_one_active_per_work_order"
    ON "schedule_assignments" ("work_order_id")
    WHERE ("status" IN ('SCHEDULED', 'IN_PROGRESS'));
    ```
  - Validate future `SCHEDULED` assignments (or return a conflict/warning) when deactivating a technician, removing skills, or shrinking shifts.

### Finding 3: Wrong-Day Fallback in `resolveShiftForUtcDate`
- **Where:** [`backend/src/services/scheduling.service.ts:81-84`](../backend/src/services/scheduling.service.ts#L81-L84)
- **What happens:** After checking `dateOverride` and `weekdayShift`, `resolveShiftForUtcDate` executes:
  ```ts
  return activeShifts.find((s) => s.shiftDate === null && s.dayOfWeek === null) ?? activeShifts[0];
  ```
  If a technician has **no** default (`dayOfWeek: null, shiftDate: null`) shift and instead has specific day/date shifts (for example, `dayOfWeek = 1` Monday only), evaluating eligibility on Sunday falls back to `activeShifts[0]` (Monday's shift) rather than returning `null` (`"No active shift configured for this date"`). *(Note: Technicians created via `POST /technicians` always receive a default `null/null` shift, so standard UI/API usage is unaffected unless custom day-only shifts are seeded or inserted directly.)*
- **Recommended Correction:** Remove `?? activeShifts[0]` so `resolveShiftForUtcDate` returns `null` when no date override, weekday match, or `null/null` default shift applies.

### Finding 4: Missing Validation Between Planned Duration & Scheduled Window Length
- **Where:** [`backend/src/validators/schedule.validator.ts:13-29`](../backend/src/validators/schedule.validator.ts#L13-L29), [`backend/src/services/scheduling.service.ts:206-277`](../backend/src/services/scheduling.service.ts#L206-L277)
- **What happens:** A `WorkOrder` requires a positive `plannedDurationMinutes` (e.g., `120` minutes), yet `assignWorkOrder` and `rescheduleWorkOrder` only validate `scheduledStart < scheduledEnd`. A dispatcher can assign a 120-minute work order into a 15-minute `[10:00, 10:15)` window (and `capacity.service.ts` measures planned utilization by `(scheduledEnd - scheduledStart)` rather than `workOrder.plannedDurationMinutes`).
- **Recommended Correction:** Decide intentionally whether shorter/longer override slots are valid for dispatchers; if planned duration must be covered, validate `(end.getTime() - start.getTime()) / 60000 >= workOrder.plannedDurationMinutes` inside `assignWorkOrder` / `rescheduleWorkOrder` (or require explicit override flag).
