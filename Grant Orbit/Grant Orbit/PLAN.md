# Day 1–5 delivery plan

## Day 1 — Foundation and architecture
- Confirmed React + TypeScript SPA, Express + TypeScript API, PostgreSQL 17 and Prisma.
- Defined role model and modular monolith boundaries.
- Added monorepo scripts, environment template, Docker PostgreSQL and architecture documentation.

## Day 2 — Authentication and authorization
- Added User and RefreshSession data models.
- Implemented Argon2id login, JWT access tokens, hashed refresh-token storage and rotation.
- Added authentication middleware and role-based access control.

## Day 3 — Grant application lifecycle
- Added funding rounds, applications, statuses, assignments, reviews, decisions and supporting records.
- Implemented application create/list/detail/status endpoints, search, validation and reviewer-scoped detail access.

## Day 4 — Reviewer workflow and governance
- Added reviewer lookup, single reviewer assignment, conflict-of-interest declarations and assignment acceptance.
- Assignment creation checks active conflicts before persisting.
- Added review submission, status update, timeline and audit records.

## Day 5 — Reporting and operational features
- Added bulk reviewer assignment with per-item success/failure.
- Added individual report and CSV export.
- Added dashboard summary counts, comments, timeline, audit logs and in-app notifications.
- Added frontend workspace views and setup documentation.

## Verification checklist
- [x] `npm install`
- [x] PostgreSQL 17 local service running (`docker compose up -d postgres` is also available)
- [x] `npm run db:generate && npm run db:migrate && npm run db:seed`
- [x] `npm run dev`
- [x] `npm run test`
- [x] `npm run build`

## Completion follow-up

The original Day 1–5 implementation has been extended with additive PostgreSQL workflow migrations, reviewer capacity/availability and COI resolution, draft/submitted rubric reviews, decision/status history, private documents, role-specific dashboards, and connected management/reporting screens. The live workflow checks and actual results are recorded in [TESTING.md](./TESTING.md); current implementation boundaries and release blockers are listed in [PROJECT_AUDIT.md](./PROJECT_AUDIT.md).

Not complete for a production deployment: applicant self-service, email and scheduled deadline reminders, shared/scanned document storage, automated API integration tests, and resolution of the Prisma dependency audit findings.
