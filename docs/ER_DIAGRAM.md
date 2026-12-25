# Entity-Relationship Diagram (ER Diagram)

This document describes the relational database schema for the **Work Order Scheduling and Technician Capacity Management System**, derived directly from [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma), its SQL migrations, and the live PostgreSQL database.

- **Rendered SVG Diagram:** [`docs/er-diagram.svg`](./er-diagram.svg)
- **Standalone Mermaid Source:** [`docs/er-diagram.mmd`](./er-diagram.mmd)

---

## 1. Rendered ER Diagram (SVG)

![Entity-Relationship Diagram — Work Order Scheduling and Technician Capacity Management System](./er-diagram.svg)

---

## 2. Mermaid ER Diagram

```mermaid
erDiagram
    users ||--o| technicians : "user_id (0..1)"
    users ||--o{ work_orders : "created_by_id"
    users ||--o{ schedule_assignments : "assigned_by_id"
    users |o--o{ schedule_events : "actor_user_id"

    technicians ||--o{ technician_skills : "technician_id"
    skills ||--o{ technician_skills : "skill_id"
    technicians ||--o{ shifts : "technician_id"
    technicians ||--o{ schedule_assignments : "technician_id"
    technicians |o--o{ schedule_events : "technician_id"

    skills ||--o{ work_orders : "required_skill_id"
    work_orders ||--o{ schedule_assignments : "work_order_id"
    work_orders ||--o{ schedule_events : "work_order_id"
    schedule_assignments |o--o{ schedule_events : "assignment_id"

    users {
        uuid id PK
        text name
        text email UK
        text password_hash
        UserRole role
        boolean is_active
        int version
        timestamp created_at
        timestamp updated_at
    }

    technicians {
        uuid id PK
        uuid user_id FK,UK "nullable"
        text name
        text email UK
        text phone
        boolean is_active
        int version
        timestamp created_at
        timestamp updated_at
    }

    skills {
        uuid id PK
        text code UK
        text name UK
        text description "nullable"
        timestamp created_at
        timestamp updated_at
    }

    technician_skills {
        uuid technician_id PK,FK
        uuid skill_id PK,FK
        timestamp created_at
    }

    shifts {
        uuid id PK
        uuid technician_id FK
        int day_of_week "nullable"
        date shift_date "nullable"
        text start_time
        text end_time
        boolean is_active
        int version
        timestamp created_at
        timestamp updated_at
    }

    work_orders {
        uuid id PK
        text customer_reference
        text job_summary
        text service_address
        uuid required_skill_id FK
        WorkOrderPriority priority
        WorkOrderStatus status
        int planned_duration_minutes
        int actual_duration_minutes "nullable"
        text completion_notes "nullable"
        uuid created_by_id FK
        timestamp started_at "nullable"
        timestamp completed_at "nullable"
        timestamp cancelled_at "nullable"
        int version
        timestamp created_at
        timestamp updated_at
    }

    schedule_assignments {
        uuid id PK
        uuid work_order_id FK
        uuid technician_id FK
        timestamptz scheduled_start
        timestamptz scheduled_end
        AssignmentStatus status
        uuid assigned_by_id FK
        text notes "nullable"
        int version
        timestamp created_at
        timestamp updated_at
    }

    schedule_events {
        uuid id PK
        uuid work_order_id FK
        uuid assignment_id FK "nullable"
        uuid technician_id FK "nullable"
        uuid actor_user_id FK "nullable"
        ScheduleEventType event_type
        text previous_status "nullable"
        text new_status "nullable"
        timestamptz scheduled_start "nullable"
        timestamptz scheduled_end "nullable"
        text notes "nullable"
        jsonb metadata "nullable"
        timestamp created_at
    }
```

---

## 3. Entity Reference

### Overview Matrix

| Prisma Model | Table Name | Primary Key | Important Fields | Foreign Keys | Relationships & Cardinality |
| --- | --- | --- | --- | --- | --- |
| `User` | `users` | `id` (`uuid`) | `name`, `email` (UK), `password_hash`, `role` (`UserRole`), `is_active`, `version`, `created_at`, `updated_at` | — | `1 : 0..1` `technicians`; `1 : 0..*` `work_orders`; `1 : 0..*` `schedule_assignments`; `0..1 : 0..*` `schedule_events` |
| `Technician` | `technicians` | `id` (`uuid`) | `user_id` (UK, nullable), `name`, `email` (UK), `phone`, `is_active`, `version`, `created_at`, `updated_at` | `user_id -> users.id` (`SET NULL`) | `0..1 : 1` `users`; `1 : 0..*` `technician_skills`; `1 : 0..*` `shifts`; `1 : 0..*` `schedule_assignments`; `0..1 : 0..*` `schedule_events` |
| `Skill` | `skills` | `id` (`uuid`) | `code` (UK), `name` (UK), `description` (nullable), `created_at`, `updated_at` | — | `1 : 0..*` `technician_skills`; `1 : 0..*` `work_orders` |
| `TechnicianSkill` | `technician_skills` | Composite: `(technician_id, skill_id)` | `technician_id`, `skill_id`, `created_at` | `technician_id -> technicians.id` (`CASCADE`), `skill_id -> skills.id` (`RESTRICT`) | Many-to-many join between `technicians` and `skills` (`0..* : 1` to each parent) |
| `Shift` | `shifts` | `id` (`uuid`) | `technician_id`, `day_of_week` (nullable), `shift_date` (nullable), `start_time`, `end_time`, `is_active`, `version`, `created_at`, `updated_at` | `technician_id -> technicians.id` (`CASCADE`) | `0..* : 1` `technicians` |
| `WorkOrder` | `work_orders` | `id` (`uuid`) | `customer_reference`, `job_summary`, `service_address`, `required_skill_id`, `priority` (`WorkOrderPriority`), `status` (`WorkOrderStatus`), `planned_duration_minutes`, `actual_duration_minutes` (nullable), `completion_notes` (nullable), `created_by_id`, `started_at`, `completed_at`, `cancelled_at`, `version`, `created_at`, `updated_at` | `required_skill_id -> skills.id` (`RESTRICT`), `created_by_id -> users.id` (`RESTRICT`) | `0..* : 1` `skills`; `0..* : 1` `users`; `1 : 0..*` `schedule_assignments`; `1 : 0..*` `schedule_events` |
| `ScheduleAssignment` | `schedule_assignments` | `id` (`uuid`) | `work_order_id`, `technician_id`, `scheduled_start` (`timestamptz`), `scheduled_end` (`timestamptz`), `status` (`AssignmentStatus`), `assigned_by_id`, `notes` (nullable), `version`, `created_at`, `updated_at` | `work_order_id -> work_orders.id` (`CASCADE`), `technician_id -> technicians.id` (`RESTRICT`), `assigned_by_id -> users.id` (`RESTRICT`) | `0..* : 1` `work_orders`; `0..* : 1` `technicians`; `0..* : 1` `users`; `0..1 : 0..*` `schedule_events` |
| `ScheduleEvent` | `schedule_events` | `id` (`uuid`) | `work_order_id`, `assignment_id`, `technician_id`, `actor_user_id`, `event_type` (`ScheduleEventType`), `previous_status`, `new_status`, `scheduled_start` (`timestamptz?`), `scheduled_end` (`timestamptz?`), `notes`, `metadata` (`jsonb?`), `created_at` | `work_order_id -> work_orders.id` (`CASCADE`), `assignment_id -> schedule_assignments.id` (`SET NULL`), `technician_id -> technicians.id` (`SET NULL`), `actor_user_id -> users.id` (`SET NULL`) | `0..* : 1` `work_orders`; `0..* : 0..1` `schedule_assignments`; `0..* : 0..1` `technicians`; `0..* : 0..1` `users` |

> All 13 foreign keys use `ON UPDATE CASCADE`.

### Detailed Entity Breakdown

1. **`User` (`users`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `name`, `email` (unique), `password_hash`, `role`, `is_active` (default `true`), `version` (default `1`), `created_at`, `updated_at`
   - **Foreign Keys:** None
   - **Indexes:** Unique index on `email`; composite index on `(role, is_active)`
   - **Relationships & Cardinality:**
     - `users 1 : 0..1 technicians` via `technicians.user_id`
     - `users 1 : 0..* work_orders` via `work_orders.created_by_id`
     - `users 1 : 0..* schedule_assignments` via `schedule_assignments.assigned_by_id`
     - `users 0..1 : 0..* schedule_events` via `schedule_events.actor_user_id`

2. **`Technician` (`technicians`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `user_id` (unique nullable), `name`, `email` (unique), `phone`, `is_active` (default `true`), `version` (default `1`), `created_at`, `updated_at`
   - **Foreign Keys:** `user_id -> users.id` (`ON DELETE SET NULL`)
   - **Indexes:** Unique indexes on `user_id` and `email`; composite index on `(is_active, name)`
   - **Relationships & Cardinality:**
     - `technicians 0..1 : 1 users` (`user_id` links an optional login account)
     - `technicians 1 : 0..* technician_skills` via `technician_skills.technician_id`
     - `technicians 1 : 0..* shifts` via `shifts.technician_id`
     - `technicians 1 : 0..* schedule_assignments` via `schedule_assignments.technician_id`
     - `technicians 0..1 : 0..* schedule_events` via `schedule_events.technician_id`

3. **`Skill` (`skills`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `code` (unique), `name` (unique), `description` (nullable), `created_at`, `updated_at`
   - **Foreign Keys:** None
   - **Indexes:** Unique indexes on `code` and `name`
   - **Relationships & Cardinality:**
     - `skills 1 : 0..* technician_skills` via `technician_skills.skill_id`
     - `skills 1 : 0..* work_orders` via `work_orders.required_skill_id`

4. **`TechnicianSkill` (`technician_skills`)**
   - **Primary Key:** Composite `(technician_id, skill_id)` (`uuid`, `uuid`)
   - **Important Fields:** `technician_id`, `skill_id`, `created_at`
   - **Foreign Keys:**
     - `technician_id -> technicians.id` (`ON DELETE CASCADE`)
     - `skill_id -> skills.id` (`ON DELETE RESTRICT`)
   - **Indexes:** Secondary index on `(skill_id)`
   - **Relationships & Cardinality:** Associative entity resolving the `many-to-many` relationship between `technicians` (`1 : 0..*`) and `skills` (`1 : 0..*`)

5. **`Shift` (`shifts`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `technician_id`, `day_of_week` (`integer?`), `shift_date` (`date?`), `start_time` (`text`), `end_time` (`text`), `is_active` (default `true`), `version` (default `1`), `created_at`, `updated_at`
   - **Foreign Keys:** `technician_id -> technicians.id` (`ON DELETE CASCADE`)
   - **Indexes:** `(technician_id, is_active)`, `(technician_id, day_of_week, shift_date)`
   - **Relationships & Cardinality:** `shifts 0..* : 1 technicians`

6. **`WorkOrder` (`work_orders`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `customer_reference`, `job_summary`, `service_address`, `required_skill_id`, `priority`, `status`, `planned_duration_minutes`, `actual_duration_minutes` (nullable), `completion_notes` (nullable), `created_by_id`, `started_at` (nullable), `completed_at` (nullable), `cancelled_at` (nullable), `version` (default `1`), `created_at`, `updated_at`
   - **Foreign Keys:**
     - `required_skill_id -> skills.id` (`ON DELETE RESTRICT`)
     - `created_by_id -> users.id` (`ON DELETE RESTRICT`)
   - **Indexes:** `(status, priority)`, `(required_skill_id)`, `(customer_reference)`, `(created_at)`
   - **Relationships & Cardinality:**
     - `work_orders 0..* : 1 skills` (`required_skill_id`)
     - `work_orders 0..* : 1 users` (`created_by_id`)
     - `work_orders 1 : 0..* schedule_assignments` (`work_order_id`)
     - `work_orders 1 : 0..* schedule_events` (`work_order_id`)

7. **`ScheduleAssignment` (`schedule_assignments`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `work_order_id`, `technician_id`, `scheduled_start` (`timestamptz(6)`), `scheduled_end` (`timestamptz(6)`), `status`, `assigned_by_id`, `notes` (nullable), `version` (default `1`), `created_at`, `updated_at`
   - **Foreign Keys:**
     - `work_order_id -> work_orders.id` (`ON DELETE CASCADE`)
     - `technician_id -> technicians.id` (`ON DELETE RESTRICT`)
     - `assigned_by_id -> users.id` (`ON DELETE RESTRICT`)
   - **Indexes & Constraints:**
     - `(technician_id, status, scheduled_start, scheduled_end)`
     - `(work_order_id, status)`
     - PostgreSQL GiST exclusion constraint `schedule_assignments_no_overlap`:
       `EXCLUDE USING gist (technician_id WITH =, tstzrange(scheduled_start, scheduled_end, '[)') WITH &&) WHERE (status IN ('SCHEDULED', 'IN_PROGRESS'))`
   - **Relationships & Cardinality:**
     - `schedule_assignments 0..* : 1 work_orders` (`work_order_id`)
     - `schedule_assignments 0..* : 1 technicians` (`technician_id`)
     - `schedule_assignments 0..* : 1 users` (`assigned_by_id`)
     - `schedule_assignments 0..1 : 0..* schedule_events` (`assignment_id`)

8. **`ScheduleEvent` (`schedule_events`)**
   - **Primary Key:** `id` (`uuid`)
   - **Important Fields:** `work_order_id`, `assignment_id` (nullable), `technician_id` (nullable), `actor_user_id` (nullable), `event_type`, `previous_status` (nullable), `new_status` (nullable), `scheduled_start` (`timestamptz(6)?`), `scheduled_end` (`timestamptz(6)?`), `notes` (nullable), `metadata` (`jsonb?`), `created_at`
   - **Foreign Keys:**
     - `work_order_id -> work_orders.id` (`ON DELETE CASCADE`)
     - `assignment_id -> schedule_assignments.id` (`ON DELETE SET NULL`)
     - `technician_id -> technicians.id` (`ON DELETE SET NULL`)
     - `actor_user_id -> users.id` (`ON DELETE SET NULL`)
   - **Indexes:** `(work_order_id, created_at)`, `(technician_id, created_at)`, `(assignment_id)`
   - **Relationships & Cardinality:**
     - `schedule_events 0..* : 1 work_orders` (`work_order_id`)
     - `schedule_events 0..* : 0..1 schedule_assignments` (`assignment_id`)
     - `schedule_events 0..* : 0..1 technicians` (`technician_id`)
     - `schedule_events 0..* : 0..1 users` (`actor_user_id`)

### PostgreSQL Enum Types

| Enum Name | Values |
| --- | --- |
| `UserRole` | `DISPATCHER`, `TECHNICIAN`, `MANAGER` |
| `WorkOrderPriority` | `LOW`, `MEDIUM`, `HIGH`, `URGENT` |
| `WorkOrderStatus` | `PLANNED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| `AssignmentStatus` | `SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `RESCHEDULED` |
| `ScheduleEventType` | `WORK_ORDER_CREATED`, `ASSIGNED`, `RESCHEDULED`, `WORK_STARTED`, `PROGRESS_RECORDED`, `COMPLETED`, `CANCELLED`, `CAPACITY_RELEASED` |

---

## 4. Explanation of Database Relationships

1. **Identity & Role Ownership (`User` <-> `Technician`)**
   - `users` stores login credentials and RBAC roles (`DISPATCHER`, `TECHNICIAN`, `MANAGER`).
   - A `technicians` row optionally links `0..1` to a `users` account via a unique, nullable `user_id` (`ON DELETE SET NULL`). This allows dispatchers to manage technician profiles even if a login user is detached, while authenticated `TECHNICIAN` users are scoped strictly to their linked `technician` profile (`users 1 : 0..1 technicians`).
   - Dispatchers/Managers also appear as actors on `work_orders.created_by_id`, `schedule_assignments.assigned_by_id`, and `schedule_events.actor_user_id`.

2. **Technician Qualification & Shift Capacity (`Technician`, `Skill`, `TechnicianSkill`, `Shift`)**
   - `technician_skills` is an explicit join table with a composite primary key `(technician_id, skill_id)` implementing a `many-to-many` qualification mapping (`technicians` <-> `skills`).
   - `shifts` belongs to a single `technicians` row (`1 : 0..*`, `ON DELETE CASCADE`) and defines working windows (`start_time`, `end_time`) either recursively by `day_of_week` (`0..6`) or for a specific `shift_date`. Eligibility checks require the technician and shift to be `is_active = true`, matching the work order's `required_skill_id`, and covering the entire `[scheduled_start, scheduled_end)` interval.

3. **Work Execution & Concurrency-Safe Scheduling (`WorkOrder`, `ScheduleAssignment`)**
   - Every `work_orders` row references one required `skills` record (`required_skill_id`) and one creator `users` record (`created_by_id`), and intentionally separates `planned_duration_minutes` from `actual_duration_minutes`.
   - `schedule_assignments` links a `work_orders` row to an assigned `technicians` row and assigning dispatcher (`assigned_by_id`) across `[scheduled_start, scheduled_end)`. Its cardinality from `work_orders` is `1 : 0..*` because rescheduling or cancelling preserves prior assignment rows (`RESCHEDULED` / `CANCELLED`) for audit history rather than overwriting them.
   - To guarantee half-open interval `[start, end)` non-overlap under concurrent scheduling requests, PostgreSQL enforces the `btree_gist` exclusion constraint `schedule_assignments_no_overlap` on `(technician_id, tstzrange(scheduled_start, scheduled_end, '[)'))` restricted to `status IN ('SCHEDULED', 'IN_PROGRESS')`. Cancelled and rescheduled rows release capacity immediately.

4. **Immutable Schedule Audit Trail (`ScheduleEvent`)**
   - Every work-order creation, assignment, reschedule, start, progress note, completion, cancellation, and capacity release inserts an append-only `schedule_events` record referencing `work_order_id` (`1 : 0..*`, required) and optionally linking `assignment_id`, `technician_id`, and `actor_user_id` (`0..1 : 0..*`, `ON DELETE SET NULL`).

---

## 5. Schema Verification & Inconsistency Report

Verification was performed directly against [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma), both migration files (`20261225113537_init_module1`, `20261225120000_add_schedule_exclusion_constraint`), and live PostgreSQL metadata (`information_schema.columns`, `information_schema.table_constraints`, `pg_constraint`, `pg_enum`).

### Verified Matches
- **Entities:** All **8** application tables (`users`, `technicians`, `skills`, `technician_skills`, `shifts`, `work_orders`, `schedule_assignments`, `schedule_events`) and all **5** PostgreSQL enums (`UserRole`, `WorkOrderPriority`, `WorkOrderStatus`, `AssignmentStatus`, `ScheduleEventType`) exist and match across Prisma, Mermaid ([`er-diagram.mmd`](./er-diagram.mmd)), SVG ([`er-diagram.svg`](./er-diagram.svg)), and PostgreSQL.
- **Columns:** All **78** domain columns match 1:1 in name, nullability, and key roles (`PK`, `FK`, `UK`).
- **Relationships & Cardinalities:** All **13** foreign-key relationships match in column mapping and optionality (`1 : 0..1`, `1 : 0..*`, `0..1 : 0..*`).

### Schema & Diagram Implementation Notes (No Functional Drift)
1. **Type notation shorthand in diagrams:**
   - Mermaid syntax uses `int` for `integer` columns (`version`, `day_of_week`, `planned_duration_minutes`, `actual_duration_minutes`), whereas PostgreSQL and [`er-diagram.svg`](./er-diagram.svg) display `integer`. Both represent SQL 32-bit `integer`.
2. **`timestamp` vs `timestamptz` precision distinction:**
   - Prisma `DateTime` without `@db.Timestamptz` generates PostgreSQL `timestamp(3) without time zone` (`created_at`, `updated_at`, `started_at`, `completed_at`, `cancelled_at`), whereas `schedule_assignments` and `schedule_events` explicitly annotate `scheduled_start` and `scheduled_end` with `@db.Timestamptz(6)` (`timestamp with time zone`). Both diagrams preserve this exact `timestamp` vs `timestamptz` distinction.
3. **Unique indexes vs named `UNIQUE` table constraints:**
   - Prisma `@unique` fields (`users.email`, `technicians.user_id`, `technicians.email`, `skills.code`, `skills.name`) are implemented in PostgreSQL as unique B-tree indexes (`CREATE UNIQUE INDEX ...`) rather than `CONSTRAINT ... UNIQUE` entries in `information_schema.table_constraints`. They enforce uniqueness identically and are labeled `UK` in both diagrams.
4. **Business rules enforced in application logic rather than DB constraints:**
   - *Single active assignment per work order:* At the schema level, `work_orders 1 : 0..* schedule_assignments` allows multiple assignment rows per work order (to retain `RESCHEDULED`/`CANCELLED` history); enforcing at most one active `SCHEDULED`/`IN_PROGRESS` assignment per `work_order_id` is handled transactionally in backend scheduling services rather than a partial unique index.
   - *Shift validity:* `shifts.day_of_week` and `shifts.shift_date` are both nullable in the schema, and `start_time < end_time` is validated in Zod/service logic rather than a PostgreSQL `CHECK` constraint.
5. **Prisma internal table excluded:**
   - `_prisma_migrations` (8 internal migration bookkeeping columns in schema `public`) exists in PostgreSQL and is intentionally excluded from the domain ER diagrams.
