# Database Migrations, Reset, and Seed Data Guide (SE-04)

This document details the PostgreSQL schema verification, Prisma migrations, safe reset/reseed workflow, and reproducible demonstration records located in [backend/prisma/schema.prisma](../backend/prisma/schema.prisma) and [backend/prisma/seed.ts](../backend/prisma/seed.ts).

---

## 1. Verified Tables, Relationships, and Constraints

All 8 application tables exist in PostgreSQL schema `public` (plus `_prisma_migrations`):

| Table | Primary Key | Foreign Keys & Relationships | Key Indexes & Constraints |
| :--- | :--- | :--- | :--- |
| `users` | `id` (UUID) | Referenced by `technicians.user_id`, `work_orders.created_by_id`, `schedule_assignments.assigned_by_id`, `schedule_events.actor_user_id` | Unique `email`; index `(role, is_active)` |
| `technicians` | `id` (UUID) | `user_id -> users.id` (`ON DELETE SET NULL`, unique) | Unique `email`; index `(is_active, name)` |
| `skills` | `id` (UUID) | Referenced by `technician_skills.skill_id`, `work_orders.required_skill_id` | Unique `code`, `name` |
| `technician_skills` | `(technician_id, skill_id)` | `technician_id -> technicians.id` (`CASCADE`), `skill_id -> skills.id` (`RESTRICT`) | Index `(skill_id)` |
| `shifts` | `id` (UUID) | `technician_id -> technicians.id` (`CASCADE`) | Indexes `(technician_id, is_active)`, `(technician_id, day_of_week, shift_date)` |
| `work_orders` | `id` (UUID) | `required_skill_id -> skills.id` (`RESTRICT`), `created_by_id -> users.id` (`RESTRICT`) | Indexes `(status, priority)`, `(required_skill_id)`, `(customer_reference)`, `(created_at)` |
| `schedule_assignments` | `id` (UUID) | `work_order_id -> work_orders.id` (`CASCADE`), `technician_id -> technicians.id` (`RESTRICT`), `assigned_by_id -> users.id` (`RESTRICT`) | Exclusion constraint `schedule_assignments_no_overlap` (`EXCLUDE USING gist` on `technician_id` and `tstzrange(scheduled_start, scheduled_end, '[)')` where `status IN ('SCHEDULED', 'IN_PROGRESS')`) |
| `schedule_events` | `id` (UUID) | `work_order_id -> work_orders.id` (`CASCADE`), `assignment_id -> schedule_assignments.id` (`SET NULL`), `technician_id -> technicians.id` (`SET NULL`), `actor_user_id -> users.id` (`SET NULL`) | Indexes `(work_order_id, created_at)`, `(technician_id, created_at)`, `(assignment_id)` |

---

## 2. Database Migration Commands

Ensure PostgreSQL is running (`docker compose up -d --wait`) and `backend/.env` has a valid `DATABASE_URL`.

> **Working Directory Note:** Prisma (`^6.5.0`) is installed in `backend/`, not the repository root. Run the `npm run db:*` scripts below from the **repository root**, or `cd backend` first before invoking `npx prisma ...` directly (otherwise `npx` downloads Prisma v8 from npm). Note also that the seed command in Prisma 6 is `npx prisma db seed` (not `prisma migrate db seed`).

| Root Command | Backend Directory (`cd backend`) Equivalent | Purpose |
| :--- | :--- | :--- |
| `npm run db:generate` | `npx prisma generate` | Generate Prisma Client from `schema.prisma` |
| `npm run db:migrate:deploy` | `npx prisma migrate deploy` | Apply all committed SQL migrations (`20261225113537_init_module1`, `20261225120000_add_schedule_exclusion_constraint`) |
| `npm run db:migrate` | `npx prisma migrate dev` | Create and apply a new migration during local schema development |
| `npm run db:status` | `npx prisma migrate status` | Check migration status against the database |

---

## 3. Seed and Safe Reset Commands

| Command | Behavior | Production Safety |
| :--- | :--- | :--- |
| `npm run db:seed` | Runs `tsx prisma/seed.ts`. Idempotent upsert on users, skills, technicians, and shifts; creates demo work orders when `work_orders` is empty. | Safe (does not delete existing data) |
| `npm run db:reseed` | Runs `tsx prisma/seed.ts --reset`. Atomically clears application tables inside a single `prisma.$transaction` and inserts clean reproducible demo records without dropping migrations. | Refuses to run when `NODE_ENV=production` |
| `npm run db:reset` | Runs `prisma migrate reset --force`. Drops/recreates schema, applies all migrations, regenerates Prisma Client, and automatically invokes `prisma/seed.ts`. | Use only in local dev/assessment environments; stop running backend processes on Windows first so `query_engine-windows.dll.node` is unlocked |

---

## 4. Expected Demonstration Records

After `npm run db:reset` or `npm run db:reseed`, the database contains the following reproducible fictional dataset:

### Users (3 Accounts)

| Role | Email | Password | Linked Technician |
| :--- | :--- | :--- | :--- |
| `DISPATCHER` | `dispatcher@fieldops.local` | `Dispatcher123!` | — |
| `TECHNICIAN` | `technician@fieldops.local` | `Technician123!` | Jordan Taylor |
| `MANAGER` | `manager@fieldops.local` | `Manager123!` | — |

### Technicians & Shifts (4 Technicians, `09:00–17:00` UTC)

| Name | Email | Active | Shift Window (UTC) | Skills |
| :--- | :--- | :---: | :---: | :--- |
| **Jordan Taylor** | `technician@fieldops.local` | `true` | `09:00–17:00` | `HVAC`, `ELECTRICAL` |
| **Elena Rostova** | `elena.rostova@fieldops.local` | `true` | `09:00–17:00` | `ELECTRICAL`, `SOLAR_PV` |
| **Marcus Chen** | `marcus.chen@fieldops.local` | `true` | `09:00–17:00` | `PLUMBING`, `HVAC` |
| **Priya Patel** | `priya.patel@fieldops.local` | `false` | `09:00–17:00` | `REFRIGERATION` |

### Work Orders & Scheduling Scenarios (11 Work Orders)

| Customer Ref | Status | Skill | Planned / Actual | Assigned Slot (UTC) | SE-04 Assessment Purpose |
| :--- | :--- | :--- | :---: | :--- | :--- |
| `CUST-1003` | `ASSIGNED` | `HVAC` | `60m` / `null` | Tomorrow `10:00–11:00` (Jordan Taylor) | Existing `10:00–11:00` baseline assignment |
| `CUST-1005` | `PLANNED` | `HVAC` | `60m` / `null` | Unassigned | Conflicting `10:30–11:30` request (rejected vs. `CUST-1003`) |
| `CUST-1006` | `PLANNED` | `HVAC` | `60m` / `null` | Unassigned | Valid `11:00–12:00` exact boundary assignment |
| `CUST-1007` | `PLANNED` | `HVAC` | `90m` / `null` | Unassigned | After-shift `16:30–18:00` rejection (past `17:00` shift end) |
| `CUST-1001` | `PLANNED` | `HVAC` | `90m` / `null` | Unassigned | General unassigned HVAC work order |
| `CUST-1002` | `PLANNED` | `ELECTRICAL` | `120m` / `null` | Unassigned | General unassigned urgent Electrical work order |
| `CUST-1008` | `PLANNED` | `REFRIGERATION` | `60m` / `null` | Unassigned | Unassigned blocker (`NO_ACTIVE_TECH_WITH_SKILL`, Priya Patel inactive) |
| `CUST-1009` | `ASSIGNED` | `PLUMBING` | `60m` / `null` | Tomorrow `09:00–10:00` (Marcus Chen) | Ready for live cancellation & capacity-release demo |
| `CUST-1011` | `CANCELLED` | `SOLAR_PV` | `60m` / `null` | Tomorrow `11:00–12:00` (`CANCELLED`, Elena Rostova) | Pre-seeded cancelled job with `CAPACITY_RELEASED` audit event |
| `CUST-1010` | `IN_PROGRESS` | `HVAC` | `60m` / `null` | Tomorrow `13:00–14:00` (Jordan Taylor) | In-progress job ready for live completion notes & actual duration demo |
| `CUST-1004` | `COMPLETED` | `HVAC` | `60m` / `75m` | Yesterday `10:00–11:00` (Jordan Taylor) | Completed job showing separate planned (`60m`) vs. actual (`75m`) duration |
