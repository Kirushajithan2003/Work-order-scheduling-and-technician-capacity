# API Documentation

Complete REST API reference for the **Work Order Scheduling and Technician Capacity Management System**. All 26 mounted endpoints, Zod validation rules, role requirements, error envelopes, and example request/response payloads below were verified against the backend routers, validators, services, and live Express responses.

- **Base URL (local default):** `http://localhost:4000`
- **Machine-Readable OpenAPI 3.0.3 Spec:** [`backend/docs/openapi.json`](../backend/docs/openapi.json) — also served live at `GET /openapi.json` ([`backend/src/app.ts:33-37`](../backend/src/app.ts#L33-L37)).

---

## Global Conventions

### Authentication & Authorization
- Send a valid JWT access token returned by `POST /auth/login` in the `Authorization` header:
  ```http
  Authorization: Bearer <jwt-token>
  ```
- Every protected route runs `authenticateJWT` ([`auth.middleware.ts:13-72`](../backend/src/middleware/auth.middleware.ts#L13-L72)), which verifies `HS256` signatures and re-loads the user (`role`, `isActive`, `technicianProfile.id`) from PostgreSQL on each request.
- Role-restricted routes run `authorizeRoles(...)` ([`auth.middleware.ts:74-90`](../backend/src/middleware/auth.middleware.ts#L74-L90)), returning HTTP `403` when the role lacks permission.

### Standard Error Envelope
All validation, auth, state-transition, and PostgreSQL errors are normalized by `errorHandler` ([`error.middleware.ts:6-101`](../backend/src/middleware/error.middleware.ts#L6-L101)):

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "field": "customerReference",
        "message": "Customer reference must match CUST-XXXX (4-12 uppercase alphanumeric characters)"
      }
    ]
  }
}
```

Common HTTP status codes returned across endpoints:
- `400 Bad Request` — `INVALID_JSON`, `VALIDATION_ERROR`, `INVALID_SKILL_REFERENCE`, `INVALID_SHIFT`, `INVALID_SHIFT_WINDOW`, `INVALID_TIME_RANGE`, `INVALID_DURATION`, `INVALID_END_TIME`, `FOREIGN_KEY_VIOLATION` (`P2003`)
- `401 Unauthorized` — `UNAUTHORIZED`, `INVALID_TOKEN`, `INVALID_CREDENTIALS`
- `403 Forbidden` — `FORBIDDEN`
- `404 Not Found` — `ROUTE_NOT_FOUND`, `NOT_FOUND` (`P2025`), `TECHNICIAN_NOT_FOUND`, `WORK_ORDER_NOT_FOUND`
- `409 Conflict` — `TECHNICIAN_EMAIL_EXISTS`, `SKILL_ALREADY_EXISTS`, `SCHEDULING_CONFLICT`, `INVALID_WORK_ORDER_STATUS`, `INVALID_STATUS_TRANSITION`, `UNIQUE_CONSTRAINT_VIOLATION` (`P2002`)

### Swagger / OpenAPI Usage
To browse or test the OpenAPI 3.0.3 specification interactively:
1. Start the backend server (`npm run dev` in `backend/`).
2. Fetch [`http://localhost:4000/openapi.json`](http://localhost:4000/openapi.json) or open [`backend/docs/openapi.json`](../backend/docs/openapi.json) in Swagger Editor, Insomnia, or Postman.

---

## Endpoint Index (26 Endpoints)

| Group | Method & URL | Auth / Role | Purpose |
| --- | --- | --- | --- |
| System | `GET /health` | Public | Health check |
| System | `GET /openapi.json` | Public | OpenAPI 3.0.3 JSON specification |
| Auth | `POST /auth/login` | Public | Authenticate user and obtain JWT |
| Auth | `GET /auth/me` | JWT (Any role) | Inspect current authenticated session user |
| Skills | `GET /skills` | JWT (Any role) | List registered trade skills |
| Skills | `POST /skills` | JWT (`DISPATCHER`, `MANAGER`) | Create a new skill tag |
| Technicians | `GET /technicians` | JWT (Any role) | Search/filter technicians + optional slot eligibility |
| Technicians | `POST /technicians` | JWT (`DISPATCHER`, `MANAGER`) | Create technician with skills and daily shift |
| Technicians | `GET /technicians/:id` | JWT (Any role) | View single technician details |
| Technicians | `PUT /technicians/:id` | JWT (`DISPATCHER`, `MANAGER`) | Edit technician, skills, and daily shift |
| Technicians | `PATCH /technicians/:id/status` | JWT (`DISPATCHER`, `MANAGER`) | Activate or deactivate technician |
| Technician Portal | `GET /technician/work-orders` | JWT (`TECHNICIAN`) | List active/completed jobs assigned to current technician |
| Work Orders | `POST /work-orders` | JWT (`DISPATCHER`) | Create a work order in `PLANNED` status |
| Work Orders | `GET /work-orders` | JWT (Any role; `TECHNICIAN` scoped) | Search/filter work orders |
| Work Orders | `GET /work-orders/unassigned` | JWT (`DISPATCHER`, `MANAGER`) | Unassigned `PLANNED` queue with qualification blockers |
| Work Orders | `GET /work-orders/:id` | JWT (Any role; `TECHNICIAN` scoped) | Work order details, assignments, and audit events |
| Scheduling | `POST /work-orders/:id/assign` | JWT (`DISPATCHER`) | Assign technician to half-open `[start, end)` slot |
| Scheduling | `POST /work-orders/:id/reschedule` | JWT (`DISPATCHER`) | Reschedule `ASSIGNED` order preserving history |
| Scheduling | `GET /work-orders/:id/schedule` | JWT (Any role; `TECHNICIAN` scoped) | Inspect assignment history and candidate availability |
| Scheduling | `GET /schedule-events` | JWT (`DISPATCHER`, `MANAGER`) | Query global schedule audit events |
| Workflow | `POST /work-orders/:id/start` | JWT (`TECHNICIAN` assigned) | Transition `ASSIGNED -> IN_PROGRESS`, set `startedAt` |
| Workflow | `POST /work-orders/:id/progress` | JWT (`TECHNICIAN` assigned) | Append `PROGRESS_RECORDED` audit event |
| Workflow | `POST /work-orders/:id/complete` | JWT (`TECHNICIAN` assigned) | Complete `IN_PROGRESS` job with notes and actual duration |
| Workflow | `POST /work-orders/:id/cancel` | JWT (`DISPATCHER`) | Cancel `PLANNED`/`ASSIGNED` order and release capacity |
| Capacity | `GET /workload` | JWT (`DISPATCHER`, `MANAGER`) | Daily workload KPIs and technician utilization |
| Capacity | `GET /capacity-board` | JWT (`DISPATCHER`, `MANAGER`) | Daily technician timeline, free slots, and filtered jobs |

---

## 1. System Endpoints

### `GET /health`
- **Purpose:** Verify the API server is running.
- **Authentication:** None (`Public`)
- **Required Role:** None
- **Query Parameters / Request Body:** None
- **Validation Rules:** None
- **Successful Response (`200 OK`):**
  ```json
  { "status": "ok" }
  ```
- **Error Responses:** None (`500` on unexpected middleware failure).

---

### `GET /openapi.json`
- **Purpose:** Return the API's OpenAPI `3.0.3` specification JSON read from [`backend/docs/openapi.json`](../backend/docs/openapi.json).
- **Authentication:** None (`Public`)
- **Required Role:** None
- **Query Parameters / Request Body:** None
- **Validation Rules:** None
- **Successful Response (`200 OK`):** OpenAPI `3.0.3` JSON specification object.
- **Error Responses:** `500` if spec file is unreadable/corrupt.

---

## 2. Authentication Endpoints

### `POST /auth/login`
- **Purpose:** Authenticate an active user by email and password and issue a signed `HS256` JWT.
- **Authentication:** None (`Public`)
- **Required Role:** None (inactive accounts rejected)
- **Query Parameters:** None
- **Request Body:**
  ```json
  {
    "email": "dispatcher@fieldops.local",
    "password": "Dispatcher123!"
  }
  ```
- **Validation Rules ([`auth.validator.ts`](../backend/src/validators/auth.validator.ts)):**
  - `email`: required valid email string, trimmed and lowercased.
  - `password`: required non-empty string (`min(1)`).
- **Successful Response (`200 OK`):**
  ```json
  {
    "token": "<jwt-token>",
    "user": {
      "id": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
      "name": "API Doc Dispatcher",
      "email": "disp.apidoc_my3ab5xp@fieldops.local",
      "role": "DISPATCHER",
      "technicianId": null
    }
  }
  ```
- **Error Responses:**
  - `400 VALIDATION_ERROR`: invalid email format or missing password.
  - `401 INVALID_CREDENTIALS`: unknown email, incorrect password, or `user.isActive === false`:
    ```json
    {
      "error": {
        "code": "INVALID_CREDENTIALS",
        "message": "Invalid email or password"
      }
    }
    ```

---

### `GET /auth/me`
- **Purpose:** Retrieve the currently authenticated user profile resolved from PostgreSQL.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `TECHNICIAN`, or `MANAGER`
- **Query Parameters / Request Body / Validation Rules:** None
- **Successful Response (`200 OK`):**
  ```json
  {
    "user": {
      "id": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
      "name": "API Doc Dispatcher",
      "email": "disp.apidoc_my3ab5xp@fieldops.local",
      "role": "DISPATCHER",
      "technicianId": null
    }
  }
  ```
- **Error Responses:**
  - `401 UNAUTHORIZED` / `INVALID_TOKEN`: missing header, malformed/expired JWT, or deactivated user.

---

## 3. Skill Endpoints

### `GET /skills`
- **Purpose:** List all standardized skill tags ordered alphabetically by `name`.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `MANAGER`, or `TECHNICIAN`
- **Query Parameters / Request Body / Validation Rules:** None
- **Successful Response (`200 OK`):**
  ```json
  {
    "skills": [
      {
        "id": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
        "code": "HVAC",
        "name": "HVAC Repair",
        "description": "Commercial HVAC repair",
        "createdAt": "2026-12-25T17:48:45.301Z",
        "updatedAt": "2026-12-25T17:48:45.301Z"
      }
    ]
  }
  ```
- **Error Responses:** `401 UNAUTHORIZED`.

---

### `POST /skills`
- **Purpose:** Register a new skill tag in the catalog.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Query Parameters:** None
- **Request Body:**
  ```json
  {
    "name": "Fiber Splicing",
    "code": "FIBER_SPLICING",
    "description": "Single-mode and multi-mode fiber termination"
  }
  ```
- **Validation Rules ([`skill.validator.ts`](../backend/src/validators/skill.validator.ts)):**
  - `name`: required string, trimmed, `2–60` chars.
  - `code`: optional string, trimmed and uppercased, regex `/^[A-Z0-9_-]{2,20}$/`. If omitted, auto-derived from `name` (alphanumeric + underscores, truncated to 20 chars).
  - `description`: optional trimmed string, max `240` chars.
- **Successful Response (`201 Created`):** `{ "skill": { ... } }`
- **Error Responses:**
  - `400 VALIDATION_ERROR`: invalid name/code/description.
  - `401 UNAUTHORIZED`
  - `403 FORBIDDEN`: caller role is `TECHNICIAN`.
  - `409 SKILL_ALREADY_EXISTS`: duplicate skill `name` or `code`.

---

## 4. Technician Management Endpoints

### `GET /technicians`
- **Purpose:** Search and filter technicians, and optionally evaluate scheduling eligibility and return day assignments when `start` & `end` are provided.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `MANAGER`, or `TECHNICIAN`
- **Query Parameters ([`technician.validator.ts:55-67`](../backend/src/validators/technician.validator.ts#L55-L67)):**
  - `search`: optional string (case-insensitive substring match against `name`, `email`, `phone`).
  - `skillId`: optional UUID filter.
  - `skill`: optional string filter (accepts UUID, skill `code`, or skill `name`).
  - `requiredSkillId`: optional UUID used for `eligibility` evaluation alongside `start`/`end` without excluding technicians missing the skill.
  - `isActive`: optional `"true"` or `"false"`.
  - `start` / `end`: optional ISO-8601 datetimes with timezone offset (e.g. `2027-06-10T10:00:00.000Z`). Both must be supplied together to compute `eligibility` and `existingAssignments`.
  - `excludeWorkOrderId`: optional UUID to exclude that order's current slot when checking reschedule availability.
- **Request Body:** None
- **Validation Rules:**
  - `skillId`, `requiredSkillId`, `excludeWorkOrderId` must be valid UUIDs if passed.
  - When `start` & `end` are passed, `start < end` is validated by `validateHalfOpenInterval`.
- **Successful Response (`200 OK`):**
  ```json
  {
    "technicians": [
      {
        "id": "35648857-67d1-4597-974f-2eef10ed1bab",
        "userId": null,
        "name": "Jordan Vance",
        "email": "jordan.vance@fieldops.local",
        "phone": "+1-555-0199",
        "isActive": true,
        "eligibleForScheduling": true,
        "skills": [
          {
            "id": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
            "code": "HVAC",
            "name": "HVAC Repair"
          }
        ],
        "dailyShiftStart": "09:00",
        "dailyShiftEnd": "17:00",
        "shifts": [
          {
            "id": "224f5fc1-83b5-4efd-85a5-892d101b23db",
            "dayOfWeek": null,
            "shiftDate": null,
            "startTime": "09:00",
            "endTime": "17:00",
            "isActive": true
          }
        ],
        "existingAssignments": [],
        "eligibility": {
          "eligible": true,
          "reasons": [],
          "shiftWindow": { "startTime": "09:00", "endTime": "17:00" },
          "conflictingAssignments": []
        },
        "version": 1,
        "createdAt": "2026-12-25T17:48:45.612Z",
        "updatedAt": "2026-12-25T17:48:45.612Z"
      }
    ]
  }
  ```
  *(Omit `existingAssignments` and `eligibility` when `start` & `end` are not passed.)*
- **Error Responses:** `400 VALIDATION_ERROR` / `INVALID_TIME_RANGE`, `401 UNAUTHORIZED`.

---

### `POST /technicians` — Example: Creating a Technician
- **Purpose:** Create a new field technician profile along with skill assignments and default daily shift (`Shift`).
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Query Parameters:** None
- **Validation Rules ([`technician.validator.ts:6-44`](../backend/src/validators/technician.validator.ts#L6-L44)):**
  - `name`: trimmed string, `2–120` chars (required).
  - `email`: valid email, trimmed and lowercased (required, unique).
  - `phone`: trimmed string matching `/^[+]?[\d\s().-]{7,25}$/` (required).
  - `isActive`: optional boolean (defaults `true`).
  - `skillIds`: optional array of skill UUIDs (defaults `[]`); every UUID must exist in `skills`.
  - `dailyShiftStart`: required 24-hour `HH:mm` (`/^(?:[01]\d|2[0-3]):[0-5]\d$/`).
  - `dailyShiftEnd`: required 24-hour `HH:mm`, and **must strictly follow `dailyShiftStart`**.
- **Example Request Body (`POST /technicians`):**
  ```json
  {
    "name": "Jordan Vance",
    "email": "jordan.vance@fieldops.local",
    "phone": "+1-555-0199",
    "isActive": true,
    "skillIds": ["d9976ff7-8875-46a5-afe6-f4e0db18ba65"],
    "dailyShiftStart": "09:00",
    "dailyShiftEnd": "17:00"
  }
  ```
- **Verified Successful Response (`201 Created`):**
  ```json
  {
    "technician": {
      "id": "35648857-67d1-4597-974f-2eef10ed1bab",
      "userId": null,
      "name": "Jordan Vance",
      "email": "jordan.vance@fieldops.local",
      "phone": "+1-555-0199",
      "isActive": true,
      "eligibleForScheduling": true,
      "skills": [
        {
          "id": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
          "code": "HV_APIDOC_MY3AB",
          "name": "HVAC Service apidoc_my3ab5xp"
        }
      ],
      "dailyShiftStart": "09:00",
      "dailyShiftEnd": "17:00",
      "shifts": [
        {
          "id": "224f5fc1-83b5-4efd-85a5-892d101b23db",
          "dayOfWeek": null,
          "shiftDate": null,
          "startTime": "09:00",
          "endTime": "17:00",
          "isActive": true
        }
      ],
      "version": 1,
      "createdAt": "2026-12-25T17:48:45.612Z",
      "updatedAt": "2026-12-25T17:48:45.612Z"
    }
  }
  ```
- **Error Responses:**
  - `400 VALIDATION_ERROR`, `INVALID_SHIFT`, `INVALID_SHIFT_WINDOW`, `INVALID_SKILL_REFERENCE`
  - `401 UNAUTHORIZED`
  - `403 FORBIDDEN` (for `TECHNICIAN`)
  - `409 TECHNICIAN_EMAIL_EXISTS`

---

### `GET /technicians/:id`
- **Purpose:** Fetch a single technician profile by UUID.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `MANAGER`, or `TECHNICIAN`
- **Path Parameters:** `id` (UUID)
- **Query Parameters / Request Body:** None
- **Validation Rules:** `id` must be a valid UUID.
- **Successful Response (`200 OK`):** `{ "technician": { ... } }` (same `TechnicianDTO` structure as `POST /technicians`).
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 TECHNICIAN_NOT_FOUND`.

---

### `PUT /technicians/:id`
- **Purpose:** Update technician profile fields, replace assigned `TechnicianSkill` tags, and update default shift hours inside a transaction.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Path Parameters:** `id` (UUID)
- **Query Parameters:** None
- **Request Body:** Same schema as `POST /technicians` (`isActive` optional boolean — preserves existing active status when omitted).
- **Validation Rules:** Identical to `POST /technicians` (`updateTechnicianSchema`).
- **Successful Response (`200 OK`):** `{ "technician": { ... } }` (`version` incremented).
- **Error Responses:** `400 VALIDATION_ERROR` / `INVALID_SKILL_REFERENCE` / `INVALID_SHIFT_WINDOW`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 TECHNICIAN_NOT_FOUND`, `409 TECHNICIAN_EMAIL_EXISTS`.

---

### `PATCH /technicians/:id/status`
- **Purpose:** Activate or deactivate a technician (`isActive`). Inactive technicians cannot be newly scheduled (`eligibleForScheduling: false`).
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Path Parameters:** `id` (UUID)
- **Query Parameters:** None
- **Request Body:**
  ```json
  { "isActive": false }
  ```
- **Validation Rules ([`technician.validator.ts:51-53`](../backend/src/validators/technician.validator.ts#L51-L53)):** `isActive` must be a boolean.
- **Successful Response (`200 OK`):** `{ "technician": { ... } }`
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 TECHNICIAN_NOT_FOUND`.

---

## 5. Work Order Endpoints

### `POST /work-orders` — Example: Creating a Work Order
- **Purpose:** Create a new work order in `PLANNED` status with an initial `WORK_ORDER_CREATED` audit event. Keeps `plannedDurationMinutes` separate from `actualDurationMinutes` (`null`).
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` only
- **Query Parameters:** None
- **Validation Rules ([`workOrder.validator.ts:14-44`](../backend/src/validators/workOrder.validator.ts#L14-L44)):**
  - `.strict()` schema — unknown properties are rejected.
  - `customerReference`: required trimmed string matching `/^CUST-[A-Z0-9]{4,12}$/`.
  - `jobSummary`: required trimmed string, `5–300` chars.
  - `serviceAddress`: required trimmed string, `5–300` chars.
  - `requiredSkillId`: required valid UUID referencing an existing `Skill` (`400 INVALID_SKILL_REFERENCE`).
  - `priority`: optional enum `"LOW" | "MEDIUM" | "HIGH" | "URGENT"` (defaults `"MEDIUM"`).
  - `plannedDurationMinutes`: required integer between `1` and `1440`.
- **Example Request Body (`POST /work-orders`):**
  ```json
  {
    "customerReference": "CUST-AD01",
    "jobSummary": "Inspect rooftop HVAC compressor and refrigerant pressure",
    "serviceAddress": "450 Commerce Blvd, Suite 210",
    "requiredSkillId": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
    "priority": "HIGH",
    "plannedDurationMinutes": 60
  }
  ```
- **Verified Successful Response (`201 Created`):**
  ```json
  {
    "workOrder": {
      "id": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
      "customerReference": "CUST-AD01",
      "jobSummary": "Inspect rooftop HVAC compressor and refrigerant pressure",
      "serviceAddress": "450 Commerce Blvd, Suite 210",
      "requiredSkillId": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
      "priority": "HIGH",
      "status": "PLANNED",
      "plannedDurationMinutes": 60,
      "actualDurationMinutes": null,
      "completionNotes": null,
      "createdById": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
      "startedAt": null,
      "completedAt": null,
      "cancelledAt": null,
      "version": 1,
      "createdAt": "2026-12-25T17:48:45.704Z",
      "updatedAt": "2026-12-25T17:48:45.704Z",
      "requiredSkill": {
        "id": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
        "code": "HV_APIDOC_MY3AB",
        "name": "HVAC Service apidoc_my3ab5xp",
        "description": "Commercial HVAC repair",
        "createdAt": "2026-12-25T17:48:45.301Z",
        "updatedAt": "2026-12-25T17:48:45.301Z"
      },
      "createdBy": {
        "id": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
        "name": "API Doc Dispatcher",
        "email": "disp.apidoc_my3ab5xp@fieldops.local",
        "role": "DISPATCHER"
      },
      "assignments": [],
      "scheduleEvents": [
        {
          "id": "36321e36-56a4-477d-99be-cb8293ff4f21",
          "workOrderId": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
          "assignmentId": null,
          "technicianId": null,
          "actorUserId": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
          "eventType": "WORK_ORDER_CREATED",
          "previousStatus": null,
          "newStatus": "PLANNED",
          "scheduledStart": null,
          "scheduledEnd": null,
          "notes": "Work order created in PLANNED status",
          "metadata": null,
          "createdAt": "2026-12-25T17:48:45.787Z",
          "actor": {
            "id": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
            "name": "API Doc Dispatcher",
            "role": "DISPATCHER"
          },
          "technician": null
        }
      ]
    }
  }
  ```
- **Error Responses:**
  - `400 VALIDATION_ERROR`: missing fields, invalid `customerReference`, extra unknown property, or invalid duration (`<= 0` / `> 1440`).
  - `400 INVALID_SKILL_REFERENCE`: `requiredSkillId` not found.
  - `401 UNAUTHORIZED`
  - `403 FORBIDDEN`: returned for `MANAGER` or `TECHNICIAN`:
    ```json
    {
      "error": {
        "code": "FORBIDDEN",
        "message": "Role MANAGER is not permitted to perform this action"
      }
    }
    ```

---

### `GET /work-orders`
- **Purpose:** Search and filter work orders. `DISPATCHER` and `MANAGER` see all matching orders; `TECHNICIAN` is scoped to orders containing an assignment for `req.user.technicianId`.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `MANAGER`, or `TECHNICIAN` (scoped)
- **Query Parameters ([`workOrder.validator.ts:46-51`](../backend/src/validators/workOrder.validator.ts#L46-L51)):**
  - `status`: `"PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"`
  - `priority`: `"LOW" | "MEDIUM" | "HIGH" | "URGENT"`
  - `requiredSkillId`: optional UUID
  - `search`: optional string matching `customerReference`, `jobSummary`, or `serviceAddress`
- **Request Body:** None
- **Validation Rules:** Invalid enum or malformed `requiredSkillId` UUID yields `400 VALIDATION_ERROR`.
- **Successful Response (`200 OK`):** `{ "workOrders": [ ... ] }`
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`.

---

### `GET /work-orders/unassigned`
- **Purpose:** Return all `PLANNED` work orders paired with server-side qualification diagnostics (`READY_TO_SCHEDULE`, `NO_ACTIVE_TECH_WITH_SKILL`, `INSUFFICIENT_SHIFT_COVERAGE`, `ALL_QUALIFIED_CONFLICT`) for a target UTC date.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Query Parameters:** `date` (optional `YYYY-MM-DD`, defaults to current UTC date)
- **Request Body:** None
- **Validation Rules:** `date` must match `/^\d{4}-\d{2}-\d{2}$/`.
- **Successful Response (`200 OK`):**
  ```json
  {
    "date": "2027-06-10",
    "workOrders": [
      {
        "id": "...",
        "customerReference": "CUST-AD03",
        "jobSummary": "Upgrade electrical breaker panel",
        "serviceAddress": "900 Industrial Pkwy",
        "priority": "HIGH",
        "status": "PLANNED",
        "plannedDurationMinutes": 120,
        "requiredSkill": { "id": "...", "code": "ELEC", "name": "Electrical" },
        "qualification": {
          "canBeScheduled": false,
          "eligibleTechnicianCount": 0,
          "reasonCode": "NO_ACTIVE_TECH_WITH_SKILL",
          "explanation": "No active technician has the required skill (Electrical)"
        }
      }
    ]
  }
  ```
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (for `TECHNICIAN`).

---

### `GET /work-orders/:id`
- **Purpose:** Retrieve full details for a single work order, including `requiredSkill`, `createdBy`, `assignments`, and chronological `scheduleEvents`.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `MANAGER`, or `TECHNICIAN` (assigned technician only)
- **Path Parameters:** `id` (UUID)
- **Query Parameters / Request Body:** None
- **Validation Rules:** `id` must be a valid UUID.
- **Successful Response (`200 OK`):** `{ "workOrder": { ... } }`
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (if technician is not assigned to the work order), `404 WORK_ORDER_NOT_FOUND`.

---

## 6. Scheduling Endpoints

### `POST /work-orders/:id/assign` — Example: Assigning a Work Order
- **Purpose:** Transactionally assign a qualified active technician to a `PLANNED` work order inside a half-open `[scheduledStart, scheduledEnd)` slot with `FOR UPDATE` locks and PostgreSQL GiST overlap protection.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` only
- **Path Parameters:** `id` (Work Order UUID)
- **Query Parameters:** None
- **Validation Rules ([`schedule.validator.ts:13-20`](../backend/src/validators/schedule.validator.ts#L13-L20), [`scheduling.service.ts:201-349`](../backend/src/services/scheduling.service.ts#L201-L349)):**
  - `technicianId`: required UUID.
  - `scheduledStart` & `scheduledEnd`: required ISO-8601 datetime strings with timezone offset; `scheduledStart < scheduledEnd`.
  - `notes`: optional trimmed string, max `500` chars.
  - Server rules: work order must be `PLANNED`; technician must be `isActive === true`, possess `requiredSkillId`, fit within UTC shift bounds for the single day, and have zero active (`SCHEDULED`/`IN_PROGRESS`) `[start, end)` overlaps.
- **Example Request Body (`POST /work-orders/:id/assign`):**
  ```json
  {
    "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
    "scheduledStart": "2027-06-10T10:00:00.000Z",
    "scheduledEnd": "2027-06-10T11:00:00.000Z",
    "notes": "Primary morning dispatch slot"
  }
  ```
- **Verified Successful Response (`200 OK`):**
  ```json
  {
    "workOrder": {
      "id": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
      "customerReference": "CUST-AD01",
      "jobSummary": "Inspect rooftop HVAC compressor and refrigerant pressure",
      "serviceAddress": "450 Commerce Blvd, Suite 210",
      "requiredSkillId": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
      "priority": "HIGH",
      "status": "ASSIGNED",
      "plannedDurationMinutes": 60,
      "actualDurationMinutes": null,
      "completionNotes": null,
      "createdById": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
      "startedAt": null,
      "completedAt": null,
      "cancelledAt": null,
      "version": 2,
      "createdAt": "2026-12-25T17:48:45.704Z",
      "updatedAt": "2026-12-25T17:48:45.998Z",
      "requiredSkill": {
        "id": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
        "code": "HV_APIDOC_MY3AB",
        "name": "HVAC Service apidoc_my3ab5xp",
        "description": "Commercial HVAC repair",
        "createdAt": "2026-12-25T17:48:45.301Z",
        "updatedAt": "2026-12-25T17:48:45.301Z"
      },
      "createdBy": {
        "id": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
        "name": "API Doc Dispatcher",
        "email": "disp.apidoc_my3ab5xp@fieldops.local",
        "role": "DISPATCHER"
      },
      "assignments": [
        {
          "id": "46758dc3-8770-478a-995f-8bd6a8627347",
          "workOrderId": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
          "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
          "scheduledStart": "2027-06-10T10:00:00.000Z",
          "scheduledEnd": "2027-06-10T11:00:00.000Z",
          "status": "SCHEDULED",
          "assignedById": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
          "notes": "Primary morning dispatch slot",
          "version": 1,
          "createdAt": "2026-12-25T17:48:45.994Z",
          "updatedAt": "2026-12-25T17:48:45.994Z",
          "technician": {
            "id": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
            "name": "Sam Rivera",
            "email": "sam.apidoc_my3ab5xp@fieldops.local",
            "phone": "+1-555-0188"
          }
        }
      ],
      "scheduleEvents": [
        {
          "id": "047bdf45-6302-4f18-9183-eb3a42bdd920",
          "eventType": "ASSIGNED",
          "previousStatus": "PLANNED",
          "newStatus": "ASSIGNED",
          "scheduledStart": "2027-06-10T10:00:00.000Z",
          "scheduledEnd": "2027-06-10T11:00:00.000Z",
          "notes": "Primary morning dispatch slot",
          "metadata": {
            "action": "ASSIGN",
            "previousSchedule": null,
            "newSchedule": {
              "assignmentId": "46758dc3-8770-478a-995f-8bd6a8627347",
              "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
              "technicianName": "Sam Rivera",
              "scheduledStart": "2027-06-10T10:00:00.000Z",
              "scheduledEnd": "2027-06-10T11:00:00.000Z"
            }
          }
        }
      ]
    }
  }
  ```
  *(Note: `scheduleEvents` also retains the earlier `WORK_ORDER_CREATED` entry omitted here for brevity.)*
- **Error Responses:** `400 VALIDATION_ERROR` / `INVALID_TIME_RANGE`, `401 UNAUTHORIZED`, `403 FORBIDDEN`, `404 WORK_ORDER_NOT_FOUND` / `TECHNICIAN_NOT_FOUND`, `409 SCHEDULING_CONFLICT` (with `details.reasons` & `details.conflictingAssignments`), `409 INVALID_STATUS_TRANSITION` / `INVALID_WORK_ORDER_STATUS`.

---

### `POST /work-orders/:id/reschedule` — Example: Rescheduling
- **Purpose:** Move an `ASSIGNED` work order (before work starts) to a new time window and/or another qualified technician, marking the prior `ScheduleAssignment` as `RESCHEDULED` and logging a `RESCHEDULED` `ScheduleEvent`.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` only
- **Path Parameters:** `id` (Work Order UUID)
- **Query Parameters:** None
- **Validation Rules ([`schedule.validator.ts:22-29`](../backend/src/validators/schedule.validator.ts#L22-L29)):**
  - `technicianId`: optional UUID (retains current assigned technician if omitted).
  - `scheduledStart` & `scheduledEnd`: required ISO datetimes with offset (`scheduledStart < scheduledEnd`).
  - `notes`: optional trimmed string, max `500` chars.
  - Work order must be in `ASSIGNED` status (`IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `PLANNED` rejected with `409`). Ignores this work order's own previous slot when checking overlaps.
- **Example Request Body (`POST /work-orders/:id/reschedule`):**
  ```json
  {
    "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
    "scheduledStart": "2027-06-10T11:00:00.000Z",
    "scheduledEnd": "2027-06-10T12:00:00.000Z",
    "notes": "Moved to 11:00 UTC boundary window"
  }
  ```
- **Verified Successful Response (`200 OK`):**
  ```json
  {
    "workOrder": {
      "id": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
      "customerReference": "CUST-AD01",
      "status": "ASSIGNED",
      "version": 3,
      "assignments": [
        {
          "id": "d05989ac-3fa0-4b07-b89a-ed151d12f104",
          "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
          "scheduledStart": "2027-06-10T11:00:00.000Z",
          "scheduledEnd": "2027-06-10T12:00:00.000Z",
          "status": "SCHEDULED",
          "notes": "Moved to 11:00 UTC boundary window",
          "version": 1
        },
        {
          "id": "46758dc3-8770-478a-995f-8bd6a8627347",
          "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
          "scheduledStart": "2027-06-10T10:00:00.000Z",
          "scheduledEnd": "2027-06-10T11:00:00.000Z",
          "status": "RESCHEDULED",
          "version": 2
        }
      ],
      "scheduleEvents": [
        {
          "eventType": "RESCHEDULED",
          "previousStatus": "ASSIGNED",
          "newStatus": "ASSIGNED",
          "scheduledStart": "2027-06-10T11:00:00.000Z",
          "scheduledEnd": "2027-06-10T12:00:00.000Z",
          "notes": "Moved to 11:00 UTC boundary window",
          "metadata": {
            "action": "RESCHEDULE",
            "previousSchedule": {
              "assignmentId": "46758dc3-8770-478a-995f-8bd6a8627347",
              "scheduledStart": "2027-06-10T10:00:00.000Z",
              "scheduledEnd": "2027-06-10T11:00:00.000Z"
            },
            "newSchedule": {
              "assignmentId": "d05989ac-3fa0-4b07-b89a-ed151d12f104",
              "scheduledStart": "2027-06-10T11:00:00.000Z",
              "scheduledEnd": "2027-06-10T12:00:00.000Z"
            }
          }
        }
      ]
    }
  }
  ```
- **Error Responses:** `400`, `401`, `403`, `404`, `409 INVALID_STATUS_TRANSITION` / `INVALID_WORK_ORDER_STATUS` / `SCHEDULING_CONFLICT`.

---

### `GET /work-orders/:id/schedule`
- **Purpose:** Inspect the work order's active assignment, full assignment history, schedule events, and (when `start` & `end` are provided) eligibility evaluations across all technicians.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER`, `MANAGER`, or `TECHNICIAN` (assigned technician only)
- **Path Parameters:** `id` (UUID)
- **Query Parameters:** `start` (optional ISO datetime w/ offset), `end` (optional ISO datetime w/ offset)
- **Request Body:** None
- **Validation Rules:** Valid UUID; if `start` & `end` supplied, `start < end`.
- **Successful Response (`200 OK`):**
  ```json
  {
    "workOrder": { "...": "..." },
    "activeAssignment": { "...": "..." },
    "assignments": [ ... ],
    "events": [ ... ],
    "technicianEvaluations": [
      {
        "technicianId": "...",
        "name": "Sam Rivera",
        "email": "sam.rivera@fieldops.local",
        "isActive": true,
        "dailyShiftStart": "09:00",
        "dailyShiftEnd": "17:00",
        "skills": [ ... ],
        "eligible": true,
        "reasons": [],
        "existingAssignments": []
      }
    ]
  }
  ```
- **Error Responses:** `400`, `401`, `403`, `404 WORK_ORDER_NOT_FOUND`.

---

### `GET /schedule-events`
- **Purpose:** Query global append-only `ScheduleEvent` history ordered newest first.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Query Parameters ([`schedule.validator.ts:36-41`](../backend/src/validators/schedule.validator.ts#L36-L41)):**
  - `workOrderId` (optional UUID)
  - `technicianId` (optional UUID)
  - `date` (optional `YYYY-MM-DD`, matches either `scheduledStart` or `createdAt` in that UTC day)
  - `limit` (optional int `1–200`, default `50`)
- **Request Body / Path Parameters:** None
- **Validation Rules:** Valid UUIDs, `YYYY-MM-DD` date regex, `limit` coerced int `1..200`.
- **Successful Response (`200 OK`):** `{ "events": [ ... ] }`
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (for `TECHNICIAN`).

---

## 7. Job Execution & Workflow Endpoints

### `GET /technician/work-orders`
- **Purpose:** Technician portal feed listing jobs currently or previously worked by the authenticated technician (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`).
- **Authentication:** Bearer JWT required
- **Required Role:** `TECHNICIAN` only
- **Query Parameters / Request Body / Validation Rules:** None
- **Successful Response (`200 OK`):** `{ "workOrders": [ ... ] }`
- **Error Responses:** `401 UNAUTHORIZED`, `403 FORBIDDEN` (for `DISPATCHER` / `MANAGER`).

---

### `POST /work-orders/:id/start` — Example: Starting Work
- **Purpose:** Start an `ASSIGNED` job (`ASSIGNED -> IN_PROGRESS`), mark its active `ScheduleAssignment` as `IN_PROGRESS`, record `startedAt`, and append a `WORK_STARTED` event.
- **Authentication:** Bearer JWT required
- **Required Role:** `TECHNICIAN` (must own the active `SCHEDULED` assignment)
- **Path Parameters:** `id` (UUID)
- **Query Parameters / Request Body:** None required (empty body).
- **Validation Rules:** Valid UUID; work order must be `ASSIGNED` with an active `SCHEDULED` assignment owned by `req.user.technicianId`.
- **Verified Successful Response (`200 OK`):**
  ```json
  {
    "workOrder": {
      "id": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
      "customerReference": "CUST-AD01",
      "jobSummary": "Inspect rooftop HVAC compressor and refrigerant pressure",
      "serviceAddress": "450 Commerce Blvd, Suite 210",
      "requiredSkillId": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
      "priority": "HIGH",
      "status": "IN_PROGRESS",
      "plannedDurationMinutes": 60,
      "actualDurationMinutes": null,
      "completionNotes": null,
      "startedAt": "2026-12-25T17:48:46.345Z",
      "completedAt": null,
      "cancelledAt": null,
      "version": 4,
      "assignments": [
        {
          "id": "d05989ac-3fa0-4b07-b89a-ed151d12f104",
          "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
          "scheduledStart": "2027-06-10T11:00:00.000Z",
          "scheduledEnd": "2027-06-10T12:00:00.000Z",
          "status": "IN_PROGRESS",
          "version": 2
        }
      ]
    }
  }
  ```
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (non-technician or unassigned technician), `404 WORK_ORDER_NOT_FOUND`, `409 INVALID_STATUS_TRANSITION`.

---

### `POST /work-orders/:id/progress`
- **Purpose:** Record an intermediate field progress note on an `IN_PROGRESS` work order (`PROGRESS_RECORDED` event).
- **Authentication:** Bearer JWT required
- **Required Role:** `TECHNICIAN` (assigned technician only)
- **Path Parameters:** `id` (UUID)
- **Query Parameters:** None
- **Request Body:**
  ```json
  {
    "notes": "Verified coil integrity and recharged refrigerant."
  }
  ```
- **Validation Rules ([`workflow.validator.ts:3-9`](../backend/src/validators/workflow.validator.ts#L3-L9)):** `notes` required trimmed string, `2–1000` chars; work order must be `IN_PROGRESS`.
- **Successful Response (`200 OK`):** `{ "workOrder": { ... } }` (with new `PROGRESS_RECORDED` item in `scheduleEvents`).
- **Error Responses:** `400 VALIDATION_ERROR`, `401`, `403 FORBIDDEN`, `404 WORK_ORDER_NOT_FOUND`, `409 INVALID_STATUS_TRANSITION`.

---

### `POST /work-orders/:id/complete` — Example: Completing Work
- **Purpose:** Complete an `IN_PROGRESS` work order (`IN_PROGRESS -> COMPLETED`), persist `completionNotes`, `actualDurationMinutes`, and `completedAt` while preserving `plannedDurationMinutes` untouched.
- **Authentication:** Bearer JWT required
- **Required Role:** `TECHNICIAN` (assigned technician only)
- **Path Parameters:** `id` (UUID)
- **Query Parameters:** None
- **Validation Rules ([`workflow.validator.ts:11-29`](../backend/src/validators/workflow.validator.ts#L11-L29), [`workflow.service.ts:247-312`](../backend/src/services/workflow.service.ts#L247-L312)):**
  - `completionNotes`: required trimmed string, `2–2000` chars.
  - `actualDurationMinutes`: required positive integer `1..2880`.
  - `actualEndTime`: optional ISO-8601 datetime with offset; if provided, must not precede `workOrder.startedAt` (`400 INVALID_END_TIME`). Defaults to current server timestamp.
  - Work order must be `IN_PROGRESS`.
- **Example Request Body (`POST /work-orders/:id/complete`):**
  ```json
  {
    "completionNotes": "Completed compressor inspection and pressure calibration.",
    "actualDurationMinutes": 75,
    "actualEndTime": "2026-12-25T17:50:46.409Z"
  }
  ```
- **Verified Successful Response (`200 OK`):**
  ```json
  {
    "workOrder": {
      "id": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
      "customerReference": "CUST-AD01",
      "jobSummary": "Inspect rooftop HVAC compressor and refrigerant pressure",
      "serviceAddress": "450 Commerce Blvd, Suite 210",
      "requiredSkillId": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
      "priority": "HIGH",
      "status": "COMPLETED",
      "plannedDurationMinutes": 60,
      "actualDurationMinutes": 75,
      "completionNotes": "Completed compressor inspection and pressure calibration.",
      "createdById": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
      "startedAt": "2026-12-25T17:48:46.345Z",
      "completedAt": "2026-12-25T17:50:46.409Z",
      "cancelledAt": null,
      "version": 5,
      "createdAt": "2026-12-25T17:48:45.704Z",
      "updatedAt": "2026-12-25T17:48:46.426Z",
      "assignments": [
        {
          "id": "d05989ac-3fa0-4b07-b89a-ed151d12f104",
          "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
          "scheduledStart": "2027-06-10T11:00:00.000Z",
          "scheduledEnd": "2027-06-10T12:00:00.000Z",
          "status": "COMPLETED",
          "version": 3
        }
      ]
    }
  }
  ```
- **Error Responses:** `400 VALIDATION_ERROR` / `INVALID_END_TIME`, `401`, `403 FORBIDDEN`, `404 WORK_ORDER_NOT_FOUND`, `409 INVALID_STATUS_TRANSITION`.

---

### `POST /work-orders/:id/cancel` — Example: Cancelling Work
- **Purpose:** Cancel a `PLANNED` or `ASSIGNED` work order, mark any active assignment `CANCELLED` (immediately releasing capacity and GiST exclusion locks), and record `CANCELLED` + `CAPACITY_RELEASED` audit events.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` only
- **Path Parameters:** `id` (UUID)
- **Query Parameters:** None
- **Validation Rules ([`workflow.validator.ts:31-37`](../backend/src/validators/workflow.validator.ts#L31-L37)):**
  - `reason`: optional trimmed string, max `500` chars.
  - Only `PLANNED` or `ASSIGNED` work orders can be cancelled (`IN_PROGRESS`, `COMPLETED`, `CANCELLED` throw `409 INVALID_STATUS_TRANSITION`).
- **Example Request Body (`POST /work-orders/:id/cancel`):**
  ```json
  {
    "reason": "Customer postponed access to site"
  }
  ```
- **Verified Successful Response (`200 OK`):**
  ```json
  {
    "workOrder": {
      "id": "701dd563-0d76-4405-9164-a37a1de2b066",
      "customerReference": "CUST-AD02",
      "jobSummary": "Replace condenser fan motor",
      "serviceAddress": "880 Harbor Way",
      "requiredSkillId": "d9976ff7-8875-46a5-afe6-f4e0db18ba65",
      "priority": "MEDIUM",
      "status": "CANCELLED",
      "plannedDurationMinutes": 90,
      "actualDurationMinutes": null,
      "completionNotes": null,
      "createdById": "7cb9ce3d-e820-4e3b-baf0-3e4f2bfeace1",
      "startedAt": null,
      "completedAt": null,
      "cancelledAt": "2026-12-25T17:48:46.459Z",
      "version": 3,
      "assignments": [
        {
          "id": "87487f7c-f3f5-416b-9a5b-da5a5f2dd9db",
          "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
          "scheduledStart": "2027-06-10T14:00:00.000Z",
          "scheduledEnd": "2027-06-10T15:30:00.000Z",
          "status": "CANCELLED",
          "version": 2
        }
      ],
      "scheduleEvents": [
        { "eventType": "WORK_ORDER_CREATED", "newStatus": "PLANNED" },
        { "eventType": "ASSIGNED", "newStatus": "ASSIGNED" },
        { "eventType": "CANCELLED", "previousStatus": "ASSIGNED", "newStatus": "CANCELLED" },
        {
          "eventType": "CAPACITY_RELEASED",
          "previousStatus": "SCHEDULED",
          "newStatus": "CANCELLED",
          "scheduledStart": "2027-06-10T14:00:00.000Z",
          "scheduledEnd": "2027-06-10T15:30:00.000Z"
        }
      ]
    }
  }
  ```
- **Error Responses:** `400 VALIDATION_ERROR`, `401`, `403 FORBIDDEN`, `404 WORK_ORDER_NOT_FOUND`, `409 INVALID_STATUS_TRANSITION`:
  ```json
  {
    "error": {
      "code": "INVALID_STATUS_TRANSITION",
      "message": "Cannot cancel work order: work order status transition COMPLETED -> CANCELLED is not allowed",
      "details": {
        "fromStatus": "COMPLETED",
        "toStatus": "CANCELLED"
      }
    }
  }
  ```

---

## 8. Workload & Capacity Endpoints

### `GET /workload` — Example: Retrieving Technician Workload
- **Purpose:** Return daily team KPIs and per-technician planned vs actual utilization metrics (`Utilization = totalPlannedAssignmentMinutes / shiftDurationMinutes * 100`). Excludes `CANCELLED` and `RESCHEDULED` rows from scheduled capacity.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Query Parameters ([`capacity.validator.ts:6-11`](../backend/src/validators/capacity.validator.ts#L6-L11)):**
  - `date`: optional `YYYY-MM-DD` (UTC date; defaults to today UTC).
- **Request Body:** None
- **Validation Rules:** `date` must match `/^\d{4}-\d{2}-\d{2}$/`.
- **Example Request (`GET /workload?date=2027-06-10`):** No request body.
- **Verified Successful Response (`200 OK`):**
  ```json
  {
    "date": "2027-06-10",
    "summary": {
      "totalTechnicians": 6,
      "activeTechnicians": 5,
      "totalShiftMinutes": 2400,
      "totalPlannedAssignmentMinutes": 60,
      "totalAvailableMinutes": 2340,
      "averageUtilizationPercentage": 2.5,
      "totalAssignments": 1,
      "totalActualRecordedMinutes": 75
    },
    "technicians": [
      {
        "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
        "name": "Sam Rivera",
        "isActive": true,
        "shiftStart": "09:00",
        "shiftEnd": "17:00",
        "shiftDurationMinutes": 480,
        "totalPlannedAssignmentMinutes": 60,
        "availableMinutes": 420,
        "utilizationPercentage": 12.5,
        "assignmentCount": 1,
        "actualRecordedMinutes": 75
      }
    ]
  }
  ```
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (for `TECHNICIAN`).

---

### `GET /capacity-board`
- **Purpose:** Return daily per-technician capacity timeline rows including shift boundaries, free time intervals strictly within the shift (`freeSlots`), utilization metrics, and assignments filtered by optional parameters.
- **Authentication:** Bearer JWT required
- **Required Role:** `DISPATCHER` or `MANAGER`
- **Query Parameters ([`capacity.validator.ts:13-24`](../backend/src/validators/capacity.validator.ts#L13-L24)):**
  - `date`: optional `YYYY-MM-DD` (defaults to today UTC)
  - `skill`: optional string (skill UUID, `code`, or `name`)
  - `isActive`: optional `"true"` or `"false"`
  - `status`: optional `WorkOrderStatus` (`"PLANNED" | "ASSIGNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"`) filters displayed assignment cards
- **Request Body:** None
- **Validation Rules:** `date` format, `isActive` `"true"|"false"`, `status` enum.
- **Successful Response (`200 OK`):**
  ```json
  {
    "date": "2027-06-10",
    "filters": {
      "skill": null,
      "isActive": null,
      "status": null
    },
    "technicians": [
      {
        "technicianId": "6d560aaf-b357-4e4c-a121-cfe991e1334a",
        "name": "Sam Rivera",
        "email": "sam.rivera@fieldops.local",
        "isActive": true,
        "skills": [
          { "id": "...", "code": "HVAC", "name": "HVAC Repair" }
        ],
        "shift": {
          "startTime": "09:00",
          "endTime": "17:00",
          "shiftStartIso": "2027-06-10T09:00:00.000Z",
          "shiftEndIso": "2027-06-10T17:00:00.000Z"
        },
        "shiftDurationMinutes": 480,
        "plannedAssignmentMinutes": 60,
        "availableMinutes": 420,
        "utilizationPercentage": 12.5,
        "assignmentCount": 1,
        "actualRecordedMinutes": 75,
        "freeSlots": [
          {
            "start": "2027-06-10T09:00:00.000Z",
            "end": "2027-06-10T11:00:00.000Z",
            "durationMinutes": 120
          },
          {
            "start": "2027-06-10T12:00:00.000Z",
            "end": "2027-06-10T17:00:00.000Z",
            "durationMinutes": 300
          }
        ],
        "assignments": [
          {
            "id": "d05989ac-3fa0-4b07-b89a-ed151d12f104",
            "workOrderId": "4d656530-6bc5-46b5-ae10-8c0d7dd061bd",
            "customerReference": "CUST-AD01",
            "jobSummary": "Inspect rooftop HVAC compressor and refrigerant pressure",
            "workOrderStatus": "COMPLETED",
            "assignmentStatus": "COMPLETED",
            "priority": "HIGH",
            "plannedDurationMinutes": 60,
            "actualDurationMinutes": 75,
            "scheduledStart": "2027-06-10T11:00:00.000Z",
            "scheduledEnd": "2027-06-10T12:00:00.000Z"
          }
        ]
      }
    ]
  }
  ```
- **Error Responses:** `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `403 FORBIDDEN` (for `TECHNICIAN`).
