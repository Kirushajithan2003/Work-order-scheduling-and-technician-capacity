# Permission Matrix & Authorization Audit

This document maps every role and action in the **Work Order Scheduling and Technician Capacity Management System** directly against the implemented backend middleware, route definitions, service ownership checks, and frontend visibility/route guards.

> **Verification rule:** Every permission claimed below was verified in the Express route registrations, controller/service guards, `authenticateJWT` / `authorizeRoles` middleware, and React Router / component code. Frontend hiding alone never constitutes API authorization.

---

## 1. Authentication & Authorization Architecture

### Backend Enforcement Layers
1. **JWT & Active Account Verification (`authenticateJWT`):**
   Implemented in [`backend/src/middleware/auth.middleware.ts:13-72`](../backend/src/middleware/auth.middleware.ts#L13-L72).
   - Validates `Authorization: Bearer <token>` using `HS256` against `env.JWT_SECRET`.
   - Re-queries PostgreSQL `users` (`id`, `name`, `email`, `role`, `isActive`, `technicianProfile.id`) by `decoded.sub` on **every request** rather than blindly trusting token claims.
   - Rejects missing/invalid/expired tokens or inactive users (`!user || !user.isActive`) with HTTP `401 Unauthorized`.
   - Attaches `req.user = { id, name, email, role, technicianId }`.
2. **Role-Based Access Control (`authorizeRoles`):**
   Implemented in [`backend/src/middleware/auth.middleware.ts:74-90`](../backend/src/middleware/auth.middleware.ts#L74-L90).
   - Applied at the Express router level to all protected endpoints; returns HTTP `403 Forbidden` if `req.user.role` is not in `allowedRoles`.
3. **Resource / Ownership Scoping (Service Layer):**
   - For `TECHNICIAN` callers, work order reads and execution actions verify `actor.technicianId` ownership inside:
     - [`backend/src/services/workOrder.service.ts:40-70`](../backend/src/services/workOrder.service.ts#L40-L70) (`listWorkOrders`, `getWorkOrderById`)
     - [`backend/src/services/scheduling.service.ts:579-586`](../backend/src/services/scheduling.service.ts#L579-L586) (`getWorkOrderSchedule`)
     - [`backend/src/services/workflow.service.ts:55-299`](../backend/src/services/workflow.service.ts#L55-L299) (`listTechnicianWorkOrders`, `startWorkOrder`, `recordProgress`, `completeWorkOrder`)

### Roles Defined in `UserRole` Enum
- **`DISPATCHER`**: Creates, assigns, reschedules, and cancels work orders; manages technicians and skills; monitors capacity and schedule history. Blocked from technician field-execution actions (`start`, `progress`, `complete`) and `/technician/work-orders`.
- **`TECHNICIAN`**: Views own assigned work orders and starts, logs progress on, and completes their own `ASSIGNED` / `IN_PROGRESS` jobs. Blocked from all administrative, creation, scheduling, cancellation, and capacity/workload endpoints (`403 Forbidden`).
- **`MANAGER`**: Manages technicians and skills (`POST`/`PUT`/`PATCH` on `/technicians`, `POST /skills`) and has read/reporting access to work orders, scheduling views/events, capacity board, workload summaries, and unassigned diagnostics. Blocked from creating, assigning, rescheduling, or cancelling work orders, and blocked from technician job execution (`403 Forbidden`).

---

## 2. Role Permission Matrix (Required Functional Areas)

| Functional Area / Action | Dispatcher | Technician | Manager | Backend Enforcement (`API`) | Frontend UI Protection |
| --- | :---: | :---: | :---: | --- | --- |
| **Technician Management** — View / Search / Filter list (`GET /technicians`, `GET /technicians/:id`) | **Allow** | **Allow** *(unscoped!)* | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | Visible to all 3 roles on `/technicians`, `/technicians/:id` |
| **Technician Management** — Query availability & peer assignments (`GET /technicians?start=&end=`) | **Allow** | **Allow (API)** / **Hidden (UI)** | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` *(no role split on query params)* | UI `/schedule` restricted to `DISPATCHER`, `MANAGER` |
| **Technician Management** — Create / Edit / Activate & Deactivate (`POST /technicians`, `PUT /technicians/:id`, `PATCH /technicians/:id/status`) | **Allow** | **Deny (403)** | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER")` | Routes `/technicians/new`, `/:id/edit` + buttons hidden via `canManage` (`DISPATCHER`/`MANAGER`) |
| **Skill Management** — List skills (`GET /skills`) | **Allow** | **Allow** | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | Used in filters/views for all roles |
| **Skill Management** — Create skill (`POST /skills`) | **Allow** | **Deny (403)** | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER")` | `SkillCreateDialog` hidden unless `canManage` |
| **Work Order Creation** (`POST /work-orders`) | **Allow** | **Deny (403)** | **Deny (403)** | `authorizeRoles("DISPATCHER")` | Route `/work-orders/new` + buttons hidden unless `DISPATCHER` |
| **Work Order Viewing** (`GET /work-orders`, `GET /work-orders/:id`) | **Allow (All)** | **Allow (Scoped)** | **Allow (All)** | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` + `technicianId` filter/check in `workOrderService` *(see Gap #4)* | UI renders `/work-orders` and `/work-orders/:id` (read-only for non-assigned/manager) |
| **Technician Job Dashboard** (`GET /technician/work-orders`) | **Deny (403)** | **Allow (Own Active/Completed)** | **Deny (403)** | `authorizeRoles("TECHNICIAN")` + `technicianId` filter (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`) | Route `/my-jobs` & "My Jobs" nav restricted to `TECHNICIAN` |
| **Assignment** (`POST /work-orders/:id/assign`) | **Allow** | **Deny (403)** | **Deny (403)** | `authorizeRoles("DISPATCHER")` | "Assign" button in `SchedulingPage` hidden unless `isDispatcher` |
| **Rescheduling** (`POST /work-orders/:id/reschedule`) | **Allow** | **Deny (403)** | **Deny (403)** | `authorizeRoles("DISPATCHER")` | "Reschedule" buttons in `SchedulingPage`, `WorkOrdersPage`, `WorkOrderDetailPage` hidden unless `isDispatcher` |
| **Cancellation** (`POST /work-orders/:id/cancel`) | **Allow** | **Deny (403)** | **Deny (403)** | `authorizeRoles("DISPATCHER")` | "Cancel Work Order" button & dialog in `WorkOrderDetailPage` hidden unless `isDispatcher` |
| **Starting Work** (`POST /work-orders/:id/start`) | **Deny (403)** | **Allow (Assigned Tech Only)** | **Deny (403)** | `authorizeRoles("TECHNICIAN")` + `activeAssignment.technicianId === actor.technicianId` | Shown only when `isAssignedTech && status === "ASSIGNED"` |
| **Progress Updates** (`POST /work-orders/:id/progress`) | **Deny (403)** | **Allow (Assigned Tech Only)** | **Deny (403)** | `authorizeRoles("TECHNICIAN")` + `activeAssignment.technicianId === actor.technicianId` | Form shown only when `isAssignedTech && status === "IN_PROGRESS"` |
| **Completion** (`POST /work-orders/:id/complete`) | **Deny (403)** | **Allow (Assigned Tech Only)** | **Deny (403)** | `authorizeRoles("TECHNICIAN")` + `activeAssignment.technicianId === actor.technicianId` | Button/dialog shown only when `isAssignedTech && status === "IN_PROGRESS"` |
| **Workload Viewing** (`GET /workload`, `GET /capacity-board`, `GET /work-orders/unassigned`) | **Allow** | **Deny (403)** | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER")` | Route `/capacity` & "Capacity Board" nav restricted to `DISPATCHER`, `MANAGER` |
| **Schedule History Viewing** — Global audit feed (`GET /schedule-events`) | **Allow** | **Deny (403)** | **Allow** | `authorizeRoles("DISPATCHER", "MANAGER")` | Events list rendered on `/schedule` (`DISPATCHER`, `MANAGER`) |
| **Schedule History Viewing** — Per-order schedule & events (`GET /work-orders/:id/schedule`, `GET /work-orders/:id`) | **Allow (All)** | **Allow (Own Orders)** | **Allow (All)** | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` + assignment ownership check *(see Gap #2 & #4)* | Event audit trail shown in `WorkOrderDetailPage` to assigned tech, dispatcher, manager |

---

## 3. Complete Endpoint-Level Verification Table

| HTTP Method & Path | Route File | Middleware Guard | Service Ownership Check | Allowed Roles |
| --- | --- | --- | --- | --- |
| `GET /health` | [`app.ts:29`](../backend/src/app.ts#L29) | None | — | Public |
| `GET /openapi.json` | [`app.ts:33`](../backend/src/app.ts#L33) | None | — | Public |
| `POST /auth/login` | [`auth.routes.ts:9`](../backend/src/routes/auth.routes.ts#L9) | None (active user verified) | — | Public (active accounts) |
| `GET /auth/me` | [`auth.routes.ts:10`](../backend/src/routes/auth.routes.ts#L10) | `authenticateJWT` | Self (`req.user`) | `DISPATCHER`, `TECHNICIAN`, `MANAGER` |
| `GET /technicians` | [`technician.routes.ts:17`](../backend/src/routes/technician.routes.ts#L17-L22) | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | None | `DISPATCHER`, `MANAGER`, `TECHNICIAN` |
| `GET /technicians/:id` | [`technician.routes.ts:31`](../backend/src/routes/technician.routes.ts#L31-L36) | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | None | `DISPATCHER`, `MANAGER`, `TECHNICIAN` |
| `POST /technicians` | [`technician.routes.ts:24`](../backend/src/routes/technician.routes.ts#L24-L29) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `PUT /technicians/:id` | [`technician.routes.ts:38`](../backend/src/routes/technician.routes.ts#L38-L43) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `PATCH /technicians/:id/status` | [`technician.routes.ts:45`](../backend/src/routes/technician.routes.ts#L45-L53) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `GET /skills` | [`skill.routes.ts:11`](../backend/src/routes/skill.routes.ts#L11) | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | — | `DISPATCHER`, `MANAGER`, `TECHNICIAN` |
| `POST /skills` | [`skill.routes.ts:13`](../backend/src/routes/skill.routes.ts#L13-L18) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `POST /work-orders` | [`workOrder.routes.ts:29`](../backend/src/routes/workOrder.routes.ts#L29-L34) | `authorizeRoles("DISPATCHER")` | — | `DISPATCHER` |
| `GET /work-orders` | [`workOrder.routes.ts:36`](../backend/src/routes/workOrder.routes.ts#L36-L41) | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | `TECHNICIAN` scoped by `technicianId` | `DISPATCHER`, `MANAGER`, `TECHNICIAN` (scoped) |
| `GET /work-orders/unassigned` | [`workOrder.routes.ts:43`](../backend/src/routes/workOrder.routes.ts#L43-L48) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `GET /work-orders/:id` | [`workOrder.routes.ts:50`](../backend/src/routes/workOrder.routes.ts#L50-L55) | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | `TECHNICIAN` requires matching assignment | `DISPATCHER`, `MANAGER`, `TECHNICIAN` (scoped) |
| `POST /work-orders/:id/assign` | [`workOrder.routes.ts:57`](../backend/src/routes/workOrder.routes.ts#L57-L62) | `authorizeRoles("DISPATCHER")` | — | `DISPATCHER` |
| `POST /work-orders/:id/reschedule` | [`workOrder.routes.ts:64`](../backend/src/routes/workOrder.routes.ts#L64-L69) | `authorizeRoles("DISPATCHER")` | — | `DISPATCHER` |
| `GET /work-orders/:id/schedule` | [`workOrder.routes.ts:71`](../backend/src/routes/workOrder.routes.ts#L71-L79) | `authorizeRoles("DISPATCHER", "MANAGER", "TECHNICIAN")` | `TECHNICIAN` requires matching assignment *(see Gap #2)* | `DISPATCHER`, `MANAGER`, `TECHNICIAN` (scoped) |
| `GET /schedule-events` | [`schedule.routes.ts:11`](../backend/src/routes/schedule.routes.ts#L11-L16) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `GET /technician/work-orders` | [`technicianPortal.routes.ts:9`](../backend/src/routes/technicianPortal.routes.ts#L9-L13) | `authorizeRoles("TECHNICIAN")` | `actor.technicianId` + active/completed status | `TECHNICIAN` |
| `POST /work-orders/:id/start` | [`workOrder.routes.ts:81`](../backend/src/routes/workOrder.routes.ts#L81-L86) | `authorizeRoles("TECHNICIAN")` | `activeAssignment.technicianId === actor.technicianId` | `TECHNICIAN` (assigned) |
| `POST /work-orders/:id/progress` | [`workOrder.routes.ts:88`](../backend/src/routes/workOrder.routes.ts#L88-L96) | `authorizeRoles("TECHNICIAN")` | `activeAssignment.technicianId === actor.technicianId` | `TECHNICIAN` (assigned) |
| `POST /work-orders/:id/complete` | [`workOrder.routes.ts:98`](../backend/src/routes/workOrder.routes.ts#L98-L106) | `authorizeRoles("TECHNICIAN")` | `activeAssignment.technicianId === actor.technicianId` | `TECHNICIAN` (assigned) |
| `POST /work-orders/:id/cancel` | [`workOrder.routes.ts:108`](../backend/src/routes/workOrder.routes.ts#L108-L116) | `authorizeRoles("DISPATCHER")` | — | `DISPATCHER` |
| `GET /workload` | [`capacity.routes.ts:12`](../backend/src/routes/capacity.routes.ts#L12-L17) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |
| `GET /capacity-board` | [`capacity.routes.ts:21`](../backend/src/routes/capacity.routes.ts#L21-L26) | `authorizeRoles("DISPATCHER", "MANAGER")` | — | `DISPATCHER`, `MANAGER` |

---

## 4. Frontend Visibility vs. Backend Enforcement

### Mutation Actions (Zero Frontend-Only Vulnerabilities Found)
Every create, update, status toggle, assign, reschedule, cancel, start, progress, and complete **mutation** is enforced at the Express router by `authorizeRoles(...)` (and by `actor.technicianId` ownership checks inside `workflowService`). Hiding buttons in [`DashboardPage.tsx`](../frontend/src/pages/DashboardPage.tsx), [`TechniciansPage.tsx`](../frontend/src/pages/TechniciansPage.tsx), [`WorkOrdersPage.tsx`](../frontend/src/pages/WorkOrdersPage.tsx), [`SchedulingPage.tsx`](../frontend/src/pages/SchedulingPage.tsx), [`WorkOrderDetailPage.tsx`](../frontend/src/pages/WorkOrderDetailPage.tsx), and [`CapacityBoardPage.tsx`](../frontend/src/pages/CapacityBoardPage.tsx) aligns with server enforcement rather than replacing it.

*(Note: [`App.tsx:40-43`](../frontend/src/App.tsx#L40-L43) allows `MANAGER` to open `/schedule` (`SchedulingPage`), where `isDispatcher` ([`SchedulingPage.tsx:47,383`](../frontend/src/pages/SchedulingPage.tsx#L47)) hides Assign/Reschedule buttons so Manager has read-only scheduling visibility; direct `POST /assign` or `POST /reschedule` API calls by Manager still fail with `403` on the backend.)*

### Read / Inspection Surfaces Hidden Only in Frontend or Missing Server Rules

The audit identified **five authorization gaps** where backend routes expose more data than the UI suggests or lack tighter scoping rules:

#### Gap 1 — Peer Assignments & Availability Exposed to `TECHNICIAN` via `GET /technicians?start=&end=`
- **Frontend vs Backend:** In the UI, the Scheduling page (`/schedule`, the only screen calling `/technicians?start=&end=`) is hidden from `TECHNICIAN` by [`DashboardLayout.tsx:41-46`](../frontend/src/layouts/DashboardLayout.tsx#L41-L46) and [`App.tsx:40-43`](../frontend/src/App.tsx#L40-L43). However, [`technician.routes.ts:17-22`](../backend/src/routes/technician.routes.ts#L17-L22) permits `TECHNICIAN` on `GET /technicians` and `GET /technicians/:id`, and [`technician.service.ts:153-208`](../backend/src/services/technician.service.ts#L153-L208) returns **all** technicians' contact details (`email`, `phone`), shift times, and their `existingAssignments` (including `customerReference` and `jobSummary` of colleagues' jobs).
- **Recommendation:** Either restrict `GET /technicians` availability queries (`start`/`end`) to `DISPATCHER` & `MANAGER`, or strip `existingAssignments` and peer PII when `req.user.role === "TECHNICIAN"` (or restrict `GET /technicians` & `GET /technicians/:id` to `DISPATCHER`, `MANAGER`, plus a self-record check `technician.id === req.user.technicianId` for technicians).

#### Gap 2 — Cross-Technician Leakage in `GET /work-orders/:id/schedule?start=&end=`
- **Where:** [`scheduling.service.ts:579-682`](../backend/src/services/scheduling.service.ts#L579-L682)
- **What happens:** While [`scheduling.service.ts:579-586`](../backend/src/services/scheduling.service.ts#L579-L586) verifies that a `TECHNICIAN` caller is assigned to `workOrderId`, lines `608-682` execute whenever `start` and `end` query parameters are provided — fetching **all technicians** and **all active assignments across the company** to build `technicianEvaluations`! No technician UI screen passes `?start=&end=` to this endpoint, making this purely protected by UI absence rather than backend role filtering.
- **Recommendation:** Reject `?start=&end=` with `403 Forbidden` (or omit `technicianEvaluations`) when `actor.role === "TECHNICIAN"`, since slot-level candidate selection is strictly a dispatcher function.

#### Gap 3 — Technician Directory & Global Overview Counts Visible to `TECHNICIAN`
- **Where:** [`technician.routes.ts:17-36`](../backend/src/routes/technician.routes.ts#L17-L36), [`DashboardPage.tsx:31-35,110-139`](../frontend/src/pages/DashboardPage.tsx#L31-L35)
- **What happens:** `TECHNICIAN` users have full read access to `GET /technicians`, `GET /technicians/:id`, and `GET /skills`, exposing every field technician's email, phone number, shift schedule, and skill set, even though a technician's operational workflow only uses `/my-jobs` and their own assigned work order detail page.
- **Recommendation:** Decide per product policy whether technicians should see the full company directory; if not, restrict `GET /technicians` to `DISPATCHER` & `MANAGER` (and optionally allow `TECHNICIAN` to fetch only their own profile via `GET /technician/profile` or `req.user.technicianId === id`).

#### Gap 4 — Retained Read Access After Reassignment or Cancellation on `GET /work-orders` & `GET /work-orders/:id`
- **Where:** [`workOrder.repository.ts:151-157`](../backend/src/repositories/workOrder.repository.ts#L151-L157), [`workOrder.service.ts:57-67`](../backend/src/services/workOrder.service.ts#L57-L67), [`scheduling.service.ts:579-586`](../backend/src/services/scheduling.service.ts#L579-L586)
- **What happens:** Notice the contrast with `/technician/work-orders` ([`workflow.service.ts:64-78`](../backend/src/services/workflow.service.ts#L64-L78)):
  - `GET /technician/work-orders` filters by `status IN [SCHEDULED, IN_PROGRESS, COMPLETED]`, so a rescheduled or cancelled job immediately leaves Tech A's `/my-jobs` queue.
  - By contrast, `GET /work-orders`, `GET /work-orders/:id`, and `GET /work-orders/:id/schedule` check `assignments.some(a => a.technicianId === actor.technicianId)` **without filtering `AssignmentStatus`**. If Tech A is rescheduled off a work order onto Tech B, Tech A can still open `GET /work-orders/:id` and read Tech B's newly assigned time slot, email, phone (`workOrderDetailInclude`), and subsequent schedule events (`PROGRESS_RECORDED`, `COMPLETED`, customer notes).
- **Recommendation:** Scope `TECHNICIAN` read access on `/work-orders`, `/work-orders/:id`, and `/work-orders/:id/schedule` to `status IN [SCHEDULED, IN_PROGRESS, COMPLETED]` (matching `/technician/work-orders`), or redact other technicians' assignments/events from historical `RESCHEDULED`/`CANCELLED` holders.

#### Gap 5 — Public Exposure of OpenAPI Specification (`GET /openapi.json`)
- **Where:** [`app.ts:33-37`](../backend/src/app.ts#L33-L37)
- **What happens:** `GET /openapi.json` is mounted *before* authenticated routers without `authenticateJWT`, allowing unauthenticated network clients to inspect all API schemas and routes.
- **Recommendation:** Acceptable if API documentation is intended to be public for integrators/evaluators; otherwise place `GET /openapi.json` behind `authenticateJWT` in non-development environments.
