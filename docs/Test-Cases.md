# Scheduling Acceptance Test Evidence (`TC01`–`TC10`)

This document records the automated acceptance test suite and verified execution results for the mandatory **SE-04 Work Order Scheduling and Technician Capacity Management System** requirements.

- **Primary Acceptance Suite (10/10 standalone cases):** [`backend/tests/integration/scheduling.acceptance.test.ts`](../backend/tests/integration/scheduling.acceptance.test.ts)
- **Additional Overlapping Integration & Unit Suites:** [`module5.acceptance.test.ts`](../backend/tests/integration/module5.acceptance.test.ts), [`module2.scheduling.test.ts`](../backend/tests/integration/module2.scheduling.test.ts), [`module3.workflow.test.ts`](../backend/tests/integration/module3.workflow.test.ts), [`interval.test.ts`](../backend/tests/unit/interval.test.ts)

---

## 1. Execution Summary & Real Test Output

### Full Backend Suite (`npm test` in `backend/`)
Executed against live PostgreSQL (`workorder_scheduling`) after creating [`scheduling.acceptance.test.ts`](../backend/tests/integration/scheduling.acceptance.test.ts):

- **Command:** `npm test` (`vitest run`)
- **Result:** **10 test files passed (10) · 50 tests passed (50)** — Duration: `18.01s` (exit code `0`)
  - `tests/integration/scheduling.acceptance.test.ts` — **10/10 passed** (`2971ms`)
  - `tests/integration/module5.acceptance.test.ts` — **7/7 passed** (`2068ms`)
  - `tests/integration/module2.scheduling.test.ts` — **5/5 passed** (`1598ms`)
  - `tests/integration/module1.api.test.ts` — **9/9 passed** (`1125ms`)
  - `tests/integration/module4.capacity.test.ts` — **1/1 passed** (`1841ms`)
  - `tests/integration/module3.workflow.test.ts` — **2/2 passed** (`1143ms`)
  - `tests/unit/validation-and-shift.test.ts` — **9/9 passed** (`10ms`)
  - `tests/unit/workflow-transitions.test.ts` — **2/2 passed** (`4ms`)
  - `tests/unit/capacity-calculations.test.ts` — **2/2 passed** (`5ms`)
  - `tests/unit/interval.test.ts` — **3/3 passed** (`4ms`)

### Individual Verbose Run (`--pool=threads --reporter=verbose`)
Executed specifically on `scheduling.acceptance.test.ts` with verbose per-test timings:

- **Command:** `npx vitest run tests/integration/scheduling.acceptance.test.ts --reporter=verbose --pool=threads`
- **Result:** **1 test file passed (1) · 10 tests passed (10)** — Duration: `5.19s` (exit code `0`):
  - `TC01`: `543ms` (`PASS`)
  - `TC02`: `520ms` (`PASS`)
  - `TC03`: `133ms` (`PASS`)
  - `TC04`: `68ms` (`PASS`)
  - `TC05`: `728ms` (`PASS`)
  - `TC06`: `212ms` (`PASS`)
  - `TC07`: `349ms` (`PASS`)
  - `TC08`: `246ms` (`PASS`)
  - `TC09`: `173ms` (`PASS`)
  - `TC10`: `371ms` (`PASS`)

> **Environment Note (Observed During Run 1):** An initial isolated run using Vitest's default `forks` pool hit a Node `v24.15.0` / `tinypool` child-process IPC disconnect (`ERR_IPC_CHANNEL_CLOSED`) immediately after `TC05` passed. Leftover `tc_` fixture rows from that aborted worker were purged from PostgreSQL, and subsequent runs under both `--pool=threads` (`10/10` in `5.19s`) and the full default `npm test` suite (`10/10` files, `50/50` tests in `18.01s`) exited `0` cleanly with all test fixtures torn down (`users=3, skills=5, technicians=4, work_orders=11, schedule_assignments=5, schedule_events=21`).

---

## 2. Mandatory Acceptance Matrix (`TC01`–`TC10`)

| Test ID | Requirement Verified | Outcome | Duration (`verbose`) | Primary Automated Test Location |
| --- | --- | :---: | :---: | --- |
| **TC01** | Two simultaneous overlapping assignments for the same technician | **PASS** | `543ms` | [`scheduling.acceptance.test.ts:199-248`](../backend/tests/integration/scheduling.acceptance.test.ts#L199-L248) |
| **TC02** | Back-to-back assignments where end equals next start | **PASS** | `520ms` | [`scheduling.acceptance.test.ts:250-285`](../backend/tests/integration/scheduling.acceptance.test.ts#L250-L285) |
| **TC03** | Assignment outside technician shift | **PASS** | `133ms` | [`scheduling.acceptance.test.ts:287-306`](../backend/tests/integration/scheduling.acceptance.test.ts#L287-L306) |
| **TC04** | Technician without required skill | **PASS** | `68ms` | [`scheduling.acceptance.test.ts:308-327`](../backend/tests/integration/scheduling.acceptance.test.ts#L308-L327) |
| **TC05** | Cancellation releases capacity | **PASS** | `728ms` | [`scheduling.acceptance.test.ts:329-384`](../backend/tests/integration/scheduling.acceptance.test.ts#L329-L384) |
| **TC06** | Completion preserves actual duration | **PASS** | `212ms` | [`scheduling.acceptance.test.ts:386-423`](../backend/tests/integration/scheduling.acceptance.test.ts#L386-L423) |
| **TC07** | Completion without notes is rejected | **PASS** | `349ms` | [`scheduling.acceptance.test.ts:425-458`](../backend/tests/integration/scheduling.acceptance.test.ts#L425-L458) |
| **TC08** | In-progress assignment cannot be freely reassigned | **PASS** | `246ms` | [`scheduling.acceptance.test.ts:460-499`](../backend/tests/integration/scheduling.acceptance.test.ts#L460-L499) |
| **TC09** | Unauthorized API request is rejected | **PASS** | `173ms` | [`scheduling.acceptance.test.ts:501-583`](../backend/tests/integration/scheduling.acceptance.test.ts#L501-L583) |
| **TC10** | Rejected mutation leaves no partial database changes | **PASS** | `371ms` | [`scheduling.acceptance.test.ts:585-631`](../backend/tests/integration/scheduling.acceptance.test.ts#L585-L631) |

---

## 3. Detailed Test Case Evidence & Persisted Database State

Every rejected test inspects persisted PostgreSQL state (`work_orders`, `schedule_assignments`, `schedule_events`, and `version`) via `snapshotOrderDbState` ([`scheduling.acceptance.test.ts:177-197`](../backend/tests/integration/scheduling.acceptance.test.ts#L177-L197)) **before and after** the failed operation.

### `TC01`: Two Simultaneous Overlapping Assignments for the Same Technician
- **Preconditions:** Active HVAC technician (`09:00–17:00 UTC` shift) and two `PLANNED` HVAC work orders (`wo1`, `wo2`) on `2027-07-01`. Express `app` bound to an independent loopback TCP HTTP listener (`http.createServer(app)`).
- **Action / Input:** Two independent concurrent HTTP `fetch()` calls launched simultaneously in `Promise.all` over separate sockets to `POST /work-orders/:id/assign` for the same `hvacTechId`:
  - Request 1 (`wo1`): `2027-07-01T10:00:00.000Z` – `2027-07-01T11:00:00.000Z`
  - Request 2 (`wo2`): `2027-07-01T10:30:00.000Z` – `2027-07-01T11:30:00.000Z`
- **Expected Result:** HTTP status pair `[200, 409]`; losing response has `error.code = "SCHEDULING_CONFLICT"`; winning order persists `ASSIGNED` with `1` assignment and `["WORK_ORDER_CREATED", "ASSIGNED"]` events; losing order remains `PLANNED` (`version = 1`), `0` assignments, and `["WORK_ORDER_CREATED"]` only.
- **Actual Result:** Sorted HTTP statuses equaled `[200, 409]` with `SCHEDULING_CONFLICT` on the 409 response; DB inspection confirmed winning work order had `status = "ASSIGNED"`, `assignmentCount = 1`, events `["WORK_ORDER_CREATED", "ASSIGNED"]`, and losing work order stayed `status = "PLANNED"`, `version = 1`, `assignmentCount = 0`, events `["WORK_ORDER_CREATED"]`. Passed in `543ms` (`363ms` inside `npm test`).
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:199-248`](../backend/tests/integration/scheduling.acceptance.test.ts#L199-L248) *(also covered in [`module5.acceptance.test.ts:176-209`](../backend/tests/integration/module5.acceptance.test.ts#L176-L209) and [`module2.scheduling.test.ts:337-380`](../backend/tests/integration/module2.scheduling.test.ts#L337-L380))*.

---

### `TC02`: Back-to-Back Assignments Where End Equals Next Start
- **Preconditions:** Active HVAC technician (`09:00–17:00 UTC`) and two `PLANNED` HVAC work orders (`wo1`, `wo2`) on `2027-07-02`.
- **Action / Input:** Sequential dispatcher `POST /work-orders/:id/assign` requests for `hvacTechId`:
  1. `wo1`: `2027-07-02T10:00:00.000Z` – `2027-07-02T11:00:00.000Z`
  2. `wo2`: `2027-07-02T11:00:00.000Z` – `2027-07-02T12:00:00.000Z`
- **Expected Result:** Both requests return `200 OK`; two `SCHEDULED` assignments persist in PostgreSQL with `assignments[0].scheduledEnd === assignments[1].scheduledStart` (`2027-07-02T11:00:00.000Z`), demonstrating half-open `[start, end)` boundary semantics.
- **Actual Result:** Both returned `200 OK`; PostgreSQL query returned 2 `SCHEDULED` assignments for `hvacTechId` where `assignments[0].scheduledEnd` and `assignments[1].scheduledStart` both equaled `2027-07-02T11:00:00.000Z`. Passed in `520ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:250-285`](../backend/tests/integration/scheduling.acceptance.test.ts#L250-L285) *(also in [`module5.acceptance.test.ts:211-234`](../backend/tests/integration/module5.acceptance.test.ts#L211-L234) and [`interval.test.ts:8-16`](../backend/tests/unit/interval.test.ts#L8-L16))*.

---

### `TC03`: Assignment Outside Technician Shift
- **Preconditions:** Active HVAC technician with daily shift `09:00–17:00 UTC` and `PLANNED` HVAC work order `wo` (`snapshotOrderDbState` captured before request).
- **Action / Input:** `POST /work-orders/:id/assign` requesting `2027-07-03T16:30:00.000Z` – `2027-07-03T17:30:00.000Z` (extends 30 minutes past `17:00 UTC` shift end).
- **Expected Result:** HTTP `409 Conflict` (`error.code = "SCHEDULING_CONFLICT"`) with `"Outside daily shift"` reason; DB state (`after`) equals pre-operation snapshot (`before`).
- **Actual Result:** Returned `409` with `SCHEDULING_CONFLICT` and `Outside daily shift` detail; post-operation PostgreSQL snapshot matched pre-operation snapshot exactly (`status = "PLANNED"`, `version = 1`, `0` assignments, `1` event). Passed in `133ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:287-306`](../backend/tests/integration/scheduling.acceptance.test.ts#L287-L306) *(also in [`module5.acceptance.test.ts:236-258`](../backend/tests/integration/module5.acceptance.test.ts#L236-L258))*.

---

### `TC04`: Technician Without Required Skill
- **Preconditions:** `PLANNED` work order requiring HVAC skill; target technician (`plumbingTechId`) is active and within shift (`09:00–17:00 UTC`) but only holds Plumbing skill (`snapshotOrderDbState` captured before request).
- **Action / Input:** `POST /work-orders/:id/assign` targeting `plumbingTechId` at `2027-07-04T10:00:00.000Z` – `2027-07-04T11:00:00.000Z`.
- **Expected Result:** HTTP `409 Conflict` (`error.code = "SCHEDULING_CONFLICT"`) citing `"Missing required skill"`; DB snapshot unchanged after rejection.
- **Actual Result:** Returned `409` with `SCHEDULING_CONFLICT` and `Missing required skill` message; DB snapshot after rejection equaled pre-request state verbatim. Passed in `68ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:308-327`](../backend/tests/integration/scheduling.acceptance.test.ts#L308-L327) *(also in [`module5.acceptance.test.ts:260-286`](../backend/tests/integration/module5.acceptance.test.ts#L260-L286))*.

---

### `TC05`: Cancellation Releases Capacity
- **Preconditions:** HVAC technician (`480`-minute shift `09:00–17:00`) assigned to `wo1` for `[10:00, 11:00)` (`60` min) on `2027-07-05`; second `PLANNED` HVAC work order `wo2` created.
- **Action / Input:**
  1. Query `GET /workload?date=2027-07-05` before cancellation.
  2. Call `POST /work-orders/${wo1}/cancel` as Dispatcher (`{ reason: "Site postponed" }`).
  3. Inspect DB state and `GET /workload?date=2027-07-05`.
  4. Assign `wo2` to the same technician in the exact `[10:00, 11:00)` slot.
- **Expected Result:** `totalPlannedAssignmentMinutes` drops from `60` to `0` (`availableMinutes` restores to `480`); `wo1` becomes `CANCELLED`, assignment marks `CANCELLED`, events include `["WORK_ORDER_CREATED", "ASSIGNED", "CANCELLED", "CAPACITY_RELEASED"]`; `wo2` assignment into `[10:00, 11:00)` returns `200 OK`.
- **Actual Result:** Workload before = `60` planned min; after cancel = `0` planned min / `480` available min; DB confirmed assignment status `CANCELLED` + all 4 events persisted; re-assigning `wo2` to `10:00–11:00` returned `200 OK`. Passed in `728ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:329-384`](../backend/tests/integration/scheduling.acceptance.test.ts#L329-L384) *(also in [`module5.acceptance.test.ts:288-327`](../backend/tests/integration/module5.acceptance.test.ts#L288-L327) and [`module3.workflow.test.ts:271-323`](../backend/tests/integration/module3.workflow.test.ts#L271-L323))*.

---

### `TC06`: Completion Preserves Actual Duration
- **Preconditions:** Work order created with `plannedDurationMinutes = 60`, assigned `[09:00, 10:00)` to `hvacTechId`, and started by `techHvacToken` (`IN_PROGRESS`).
- **Action / Input:** `POST /work-orders/${wo}/complete` as assigned technician with `{ completionNotes: "Replaced pressure sensor and balanced airflow.", actualDurationMinutes: 85 }`.
- **Expected Result:** HTTP `200 OK`; `status = "COMPLETED"`, `plannedDurationMinutes` remains `60`, `actualDurationMinutes === 85`, `startedAt` and `completedAt` set; DB assignment status updated to `COMPLETED`.
- **Actual Result:** Returned `200 OK` with `plannedDurationMinutes = 60`, `actualDurationMinutes = 85`, populated `startedAt`/`completedAt`; PostgreSQL confirmed `status = "COMPLETED"`, `actualDurationMinutes = 85`, and `ScheduleAssignment` status `COMPLETED`. Passed in `212ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:386-423`](../backend/tests/integration/scheduling.acceptance.test.ts#L386-L423) *(also in [`module5.acceptance.test.ts:408-419`](../backend/tests/integration/module5.acceptance.test.ts#L408-L419) and [`module3.workflow.test.ts:247-262`](../backend/tests/integration/module3.workflow.test.ts#L247-L262))*.

---

### `TC07`: Completion Without Notes Is Rejected
- **Preconditions:** Work order assigned to `hvacTechId` and started (`status = "IN_PROGRESS"`; `snapshotOrderDbState` captured before invalid completion attempts).
- **Action / Input:** Two invalid `POST /work-orders/${wo}/complete` requests as assigned technician:
  1. Missing `completionNotes` (`{ actualDurationMinutes: 50 }`)
  2. Whitespace-only `completionNotes` (`{ completionNotes: "   ", actualDurationMinutes: 50 }`)
- **Expected Result:** Both return `400 Bad Request` (`VALIDATION_ERROR`); work order remains `IN_PROGRESS` with identical DB state (`after === before`).
- **Actual Result:** Both requests returned `400` (`VALIDATION_ERROR`); post-rejection DB snapshot equaled pre-rejection snapshot (`status = "IN_PROGRESS"`, `actualDurationMinutes = null`, `completionNotes = null`, unchanged `version` and event count). Passed in `349ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:425-458`](../backend/tests/integration/scheduling.acceptance.test.ts#L425-L458) *(also in [`module5.acceptance.test.ts:396-407`](../backend/tests/integration/module5.acceptance.test.ts#L396-L407))*.

---

### `TC08`: In-Progress Assignment Cannot Be Freely Reassigned
- **Preconditions:** Work order assigned to `hvacTechId` (`10:00–11:00`) and started by `techHvacToken` (`status = "IN_PROGRESS"`; `snapshotOrderDbState` captured before reassignment attempts).
- **Action / Input:** Dispatcher calls both:
  1. `POST /work-orders/${wo}/reschedule` targeting second HVAC technician `hvacTech2Id` (`13:00–14:00`)
  2. `POST /work-orders/${wo}/assign` targeting `hvacTech2Id` (`13:00–14:00`)
- **Expected Result:** Both return `409 Conflict` (`/reschedule` returns `INVALID_STATUS_TRANSITION`); active `IN_PROGRESS` assignment remains bound to original `hvacTechId` with zero DB changes.
- **Actual Result:** Both returned `409 Conflict` (`INVALID_STATUS_TRANSITION` on `/reschedule`); post-rejection DB snapshot matched pre-rejection snapshot (`assignmentStatuses = ["<hvacTechId>:IN_PROGRESS"]`, unchanged `version` and event list). Passed in `246ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:460-499`](../backend/tests/integration/scheduling.acceptance.test.ts#L460-L499) *(also in [`module5.acceptance.test.ts:385-395`](../backend/tests/integration/module5.acceptance.test.ts#L385-L395) and [`module2.scheduling.test.ts:322-335`](../backend/tests/integration/module2.scheduling.test.ts#L322-L335))*.

---

### `TC09`: Unauthorized API Request Is Rejected
- **Preconditions:** Seeded Dispatcher, Manager, assigned HVAC Technician (`techHvacToken`), and unrelated Plumbing Technician (`techPlumbingToken`), plus test work order `wo`.
- **Action / Input:**
  1. Unauthenticated `GET /workload` (no JWT)
  2. Technician calls `POST /work-orders`, `POST /work-orders/${wo}/assign`, `GET /workload`
  3. Manager calls `POST /work-orders/${wo}/assign`
  4. After Dispatcher assigns `wo` to `hvacTechId`: Dispatcher calls `POST /start`, and unrelated `techPlumbingToken` calls `POST /start` and `GET /work-orders/${wo}`
- **Expected Result:** Request 1 returns `401 Unauthorized`; requests 2–4 return `403 Forbidden`; DB snapshots before/after all rejected calls remain identical.
- **Actual Result:** Returned `401` on missing JWT and `403` across all role-boundary and cross-technician ownership violations; DB snapshots before and after matched identically. Passed in `173ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:501-583`](../backend/tests/integration/scheduling.acceptance.test.ts#L501-L583) *(also in [`module5.acceptance.test.ts:333-378`](../backend/tests/integration/module5.acceptance.test.ts#L333-L378) and [`module3.workflow.test.ts:174-193`](../backend/tests/integration/module3.workflow.test.ts#L174-L193))*.

---

### `TC10`: Rejected Mutation Leaves No Partial Database Changes
- **Preconditions:** Two `ASSIGNED` HVAC work orders for `hvacTechId` on `2027-07-10`: `wo1` at `10:00–11:00` and `wo2` at `12:00–13:00`. Pre-failure snapshots captured for `wo2` (`snapshotOrderDbState(wo2)`), total `schedule_assignments` count for `hvacTechId`, and `schedule_events` count for `wo2`.
- **Action / Input:** Dispatcher requests `POST /work-orders/${wo2}/reschedule` into `hvacTechId`'s already occupied `10:30–11:30` window (note that inside `rescheduleWorkOrder`, updating the existing `SCHEDULED` row to `RESCHEDULED`, creating the new `SCHEDULED` row, bumping `workOrder.version`, and logging `RESCHEDULED` execute in one transaction).
- **Expected Result:** HTTP `409 Conflict`; full ACID rollback — existing `wo2` assignment remains `SCHEDULED` at `12:00–13:00` (not flipped to `RESCHEDULED`), `version` does not increment, total assignment rows and `schedule_events` count are identical to pre-failure state.
- **Actual Result:** Returned `409 Conflict`; `snapshotOrderDbState(wo2)`, total `schedule_assignments` for `hvacTechId`, and `schedule_events` count for `wo2` all equaled exact pre-failure snapshots. Passed in `371ms`.
- **Pass / Fail:** **PASS**
- **Automated Test Location:** [`backend/tests/integration/scheduling.acceptance.test.ts:585-631`](../backend/tests/integration/scheduling.acceptance.test.ts#L585-L631) *(also in [`module5.acceptance.test.ts:236-286`](../backend/tests/integration/module5.acceptance.test.ts#L236-L286) and [`module2.scheduling.test.ts:177-224`](../backend/tests/integration/module2.scheduling.test.ts#L177-L224))*.
