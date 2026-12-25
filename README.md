# Work Order Scheduling and Technician Capacity Management System

Full-stack service operations platform where dispatchers manage technicians, skills, shifts, and conflict-free work order scheduling, technicians execute and complete assigned jobs, and managers monitor daily capacity and workload utilization.

---

## 1. Main Features

- **Authentication & RBAC**: JWT authentication (`POST /auth/login`, `GET /auth/me`) with protected routes for `DISPATCHER`, `TECHNICIAN`, and `MANAGER` roles.
- **Technician, Skill & Shift Management**: Create, edit, view, search, filter, and activate/deactivate technicians; assign `Skill` tags (`TechnicianSkill`); enforce `dailyShiftStart < dailyShiftEnd` (`HH:mm`); block inactive technicians from scheduling.
- **Work Order Lifecycle**: Create `PLANNED` work orders (`CUST-XXXX` format, required skill, priority, positive `plannedDurationMinutes`), keeping planned duration separate from `actualDurationMinutes` across `PLANNED`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, and `CANCELLED` statuses.
- **Conflict-Free Scheduling Engine**: Server-side eligibility checks (active status, skill match, shift bounds, half-open `[start, end)` overlap prevention allowing back-to-back slots), rescheduling before work starts, `ScheduleEvent` audit logging, and concurrency protection via `SELECT ... FOR UPDATE` row locks + PostgreSQL `btree_gist` exclusion constraint.
- **Technician Execution & Cancellation**: Scoped technician job dashboard (`/my-jobs`), job start (`startedAt`), progress updates, completion requiring notes and positive actual duration, and dispatcher cancellation releasing scheduled capacity.
- **Capacity Board & Workload Dashboard**: Daily timeline grid (`/capacity`), free-time visualization within shift bounds, utilization metrics (`Planned minutes / Shift minutes * 100`, excluding cancelled assignments), and unassigned work order qualification analysis.

---

## 2. Technology Stack and Versions

| Layer | Technology | Declared Version (`package.json`) |
| :--- | :--- | :--- |
| **Frontend** | React, React DOM | `^18.3.1` |
| **Routing & Styling** | React Router DOM, Tailwind CSS | `^6.29.0`, `^3.4.17` |
| **UI Primitives** | Radix UI (`dialog`, `label`, `select`, `slot`), Lucide React | `^1.1.6`–`^2.1.6`, `^0.475.0` |
| **Build & Tooling** | Vite, TypeScript | `^6.2.0`, `^5.8.2` |
| **Backend** | Node.js, Express, TypeScript | Express `^4.21.2`, TS `^5.8.2` |
| **Database & ORM** | PostgreSQL (`postgres:16-alpine`), Prisma / `@prisma/client` | `^6.5.0` |
| **Security & Validation** | `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `zod` | `^9.0.2`, `^2.4.3`, `^8.0.0`, `^2.8.5`, `^3.24.2` |
| **Testing** | Vitest, Supertest, React Testing Library (`jsdom`) | `^3.0.9`, `^7.0.0`, `^16.2.0` (`^26.0.0`) |

---

## 3. Installation

Prerequisites: **Node.js `20+`**, **npm**, and **Docker** (or local **PostgreSQL `16+`**).

```bash
npm --prefix backend install
npm --prefix frontend install
```

---

## 4. Environment Setup

Create environment files from the provided templates (do not commit `.env` secrets):

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

*(On Windows PowerShell, use `Copy-Item` instead of `cp`.)*

- **`backend/.env`**:
  - `PORT` (default `4000`), `NODE_ENV` (`development` | `test` | `production`)
  - `DATABASE_URL` — use port `5433` when running the included Docker Compose setup (`postgresql://postgres:postgres@127.0.0.1:5433/workorder_scheduling?schema=public`), or your local PostgreSQL connection string (`5432`)
  - `JWT_SECRET` — minimum 16 characters
  - `JWT_EXPIRES_IN` (default `8h`), `CORS_ORIGIN` (default `http://localhost:5173,http://127.0.0.1:5173,http://[::1]:5173`)
- **`frontend/.env`**:
  - `VITE_API_URL` (default `"/api"` in Vite dev/preview proxy, or `"http://localhost:4000"` for standalone production API)

---

## 5. Database Migration and Seed Commands

Start PostgreSQL with Docker Compose (exposes port `5433` and creates `workorder_scheduling`):

```bash
docker compose up -d --wait
```

Generate Prisma client, apply migrations, and seed sample data (run from the **project root** via npm scripts, or `cd backend` before running `npx prisma`):

```bash
npm run db:generate
npm run db:migrate:deploy
npm run db:seed
```

Other helpful database commands (see [docs/DATABASE.md](docs/DATABASE.md) for expected demo records and schema details):

```bash
npm run db:status    # Check migration status (prisma migrate status)
npm run db:migrate   # Create/apply migrations during development (prisma migrate dev)
npm run db:reseed    # Safely clear & reseed demo data in a transaction (blocked in production)
npm run db:reset     # Drop, reapply migrations, and reseed demo data (prisma migrate reset --force)
```

> **Important:** Prisma (`^6.5.0`) lives inside `backend/`. Do **not** run bare `npx prisma ...` from the repository root (`C:\Users\...\nt-task`), or `npx` will download Prisma v8 from npm. Either run the `npm run db:*` scripts above from root, or run `cd backend` first (e.g., `npx prisma migrate deploy` and `npx prisma db seed`, not `prisma migrate db seed`).

---

## 6. Frontend and Backend Startup Commands

Start **both** the Backend API (`http://localhost:4000`, OpenAPI spec at `http://localhost:4000/openapi.json`) and Frontend UI (`http://localhost:5173`) together from the project root:

```bash
npm run dev
```

Or run them in separate terminals:

```bash
# Backend API (http://localhost:4000)
npm run dev:backend

# Frontend App (http://localhost:5173)
npm run dev:frontend
```

Production build & start:

```bash
npm run build
npm --prefix backend run start
npm --prefix frontend run preview
```

---

## 7. Sample Login Credentials

Seeded by `backend/prisma/seed.ts` (along with 5 skills, 4 technicians with `09:00–17:00` UTC shifts, and 8 sample work orders):

| Role | Email | Password |
| :--- | :--- | :--- |
| **Dispatcher** | `dispatcher@fieldops.local` | `Dispatcher123!` |
| **Technician** | `technician@fieldops.local` | `Technician123!` |
| **Manager** | `manager@fieldops.local` | `Manager123!` |

---

## 8. Test Execution Commands

Ensure PostgreSQL is running and `backend/.env` is configured for backend integration tests:

```bash
npm test             # Run all backend and frontend tests
npm run test:backend # Run backend Vitest + Supertest suite
npm run test:frontend# Run frontend Vitest + React Testing Library suite
```

---

## 9. Assumptions and Known Limitations

- **Assumptions**:
  - Daily shifts (`HH:mm`) and scheduling windows operate on a single UTC shift clock within the same calendar day (`startTime < endTime`).
  - Scheduling intervals use half-open `[start, end)` semantics; work orders validate customer references as `^CUST-[A-Z0-9]{4,12}$`.
- **Known Limitations**:
  - No multi-timezone / per-site IANA timezone conversion or overnight shifts spanning midnight.
  - Stateless JWT logout clears the client token without a server-side token blacklist prior to `JWT_EXPIRES_IN` (`8h`), though inactive accounts are blocked via database lookup on each authenticated request.
  - API specification is served as OpenAPI 3.0.3 JSON at `GET /openapi.json` (`backend/docs/openapi.json`) without a bundled HTML Swagger UI viewer.
  - Directory and capacity endpoints return unpaginated result lists (`GET /schedule-events` supports `limit`, default `50`).

  ---

  ## 10. Demonstration Video link
  -https://drive.google.com/file/d/1GoYpBi5TmGLu5wwfVx56ncNDTngF3fjg/view?usp=drive_link
