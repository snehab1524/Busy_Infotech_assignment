# Grant Application Review System

A PostgreSQL-backed application for grant intake, reviewer assignment, conflict declarations, rubric-based reviews, funding decisions, reporting, and audit history. It is an extension of the existing Day 1–5 project, not a replacement.

## Features

- Role-aware dashboards for administrators, program officers, and reviewers.
- JWT authentication, Argon2id password hashing, hashed/rotated refresh sessions, and role-based API access.
- Application create, update, detail, search, pagination, status transitions, comments, and private document handling.
- Reviewer accounts and profiles, capacity/availability tracking, single and bulk assignment, and COI checks/resolution.
- Draft and final reviews, evaluation criteria with weighted scoring, deadlines, and immutable submitted reviews.
- Funding decisions with status history, decision history, notifications, timeline, audit log, performance metrics, and CSV export.

## Technology

- Frontend: React 18, TypeScript, Vite, React Router
- Backend: Node.js, Express 4, TypeScript, Zod
- Database: PostgreSQL 17, Prisma ORM
- Security: Argon2id, JWT, Helmet, CORS allowlist, login rate limiting, private local document storage

## Repository layout

```text
backend/
  prisma/                 Schema, additive migrations, and seed
  src/routes/             REST API routes
  src/middleware/         Authentication, authorization, error handling
  src/utils/              Workflow, scoring, and audit helpers
frontend/
  src/                    React application and responsive styles
docs/                     Historical project notes and decisions
```

## Prerequisites

- Node.js 20+
- npm 10+
- PostgreSQL 15+ (PostgreSQL 17 is the supported development target)

Docker Desktop is optional. The included `docker-compose.yml` runs only PostgreSQL.

## Local setup (PowerShell)

1. Copy `.env.example` to `.env` in the project root.
2. Set `DATABASE_URL` to a PostgreSQL role/database you own. The database role needs schema/table migration privileges; Prisma's production-safe `migrate deploy` command does not need permission to create a shadow database.
3. Replace the JWT secrets and set a unique `SEED_USER_PASSWORD` of at least 12 characters. Do not reuse the example values.
4. If using Docker, start PostgreSQL with `docker compose up -d postgres`. Otherwise start your PostgreSQL service and create the configured database.
5. Install and initialize:

```powershell
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

The migration command applies checked-in migrations without resetting data. The seed is idempotent and creates a demo program/application plus administrator, program officer, and reviewer accounts. Their login emails are `admin@grantreview.local`, `officer@grantreview.local`, and `reviewer@grantreview.local`; all use the `SEED_USER_PASSWORD` you configured in `.env`.

- Frontend: http://localhost:5173
- API health/readiness: http://localhost:4000/api/v1/health

The health endpoint verifies PostgreSQL connectivity. The seed will fail clearly if `SEED_USER_PASSWORD` is missing, too short, or still set to the template value.

## Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Run API and frontend |
| `npm run build` | Type-check and production-build both workspaces |
| `npm test` | Run backend unit tests |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Apply pending PostgreSQL migrations |
| `npm run db:seed` | Seed demo users/program/application |
| `npm run db:studio` | Open Prisma Studio |

## Configuration and file storage

See `.env.example`. `DATABASE_URL`, both JWT secrets, `CLIENT_ORIGIN`, and `UPLOAD_DIR` configure the API. Uploaded PDF/PNG/JPEG files are limited to 10 MB, stored outside the database in the private `UPLOAD_DIR`, and excluded from Git. Back up this directory and the database together. Production should use private object storage, malware scanning, TLS, backups, and monitored secret management.

## Documentation

- [API.md](./API.md) — endpoint and request/response notes
- [ARCHITECTURE.md](./ARCHITECTURE.md) — application structure and data flow
- [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) — PostgreSQL models and relationships
- [TESTING.md](./TESTING.md) — verified commands and coverage
- [SECURITY.md](./SECURITY.md) — controls and deployment limitations
- [PROJECT_AUDIT.md](./PROJECT_AUDIT.md) — implemented features, remaining gaps, and readiness
- [PLAN.md](./PLAN.md) — original Day 1–5 work and completion follow-up

## Known boundaries

Email delivery and scheduled reminder jobs are not configured. Notifications are in-app only. Document storage is local/private and needs an external storage/scanning service for multi-instance production. Applicant self-service is not a separate role in the current data model; applications are managed by program officers and reviewers.
