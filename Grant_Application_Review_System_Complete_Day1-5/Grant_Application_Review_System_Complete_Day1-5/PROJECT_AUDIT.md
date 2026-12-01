# Project completion audit

## Existing Day 1–5 foundation retained

- React/TypeScript/Vite frontend and Express/TypeScript REST API.
- PostgreSQL/Prisma persistence, seeded users/program/application, JWT authentication, Argon2 password hashing, and role middleware.
- Core application, reviewer assignment, COI, review, decision, report, notification, timeline, and audit models/routes.
- Existing scoring utility and UI styling were extended rather than replaced.

## Follow-up implementation

- Expanded Prisma workflow schema with reviewer profiles, program lifecycle/criteria, criterion scores, draft/submitted reviews, COI resolution, private document metadata, status history, and decision history.
- Added data-preserving workflow migration with baseline status/decision history and COI/program state backfills.
- Added strict application status transitions, pagination/search/sort, guarded deletion, comments visibility, and reviewer-specific detail/list access.
- Added transactionally checked workload/availability/COI/duplicate reviewer assignment, bulk assignment outcomes, reviewer profiles/workload, conflict resolution, review drafts, weighted rubrics, deadlines, immutable submitted reviews, and gated funding decisions.
- Added account/program/criteria management, private local PDF/PNG/JPEG storage, role-scoped dashboards/reports, CSV export, read-all notifications, and auth throttling.
- Added central validation/Prisma error responses, PostgreSQL readiness check, documentation, and focused workflow tests.
- Updated the frontend to use the paginated API and connected dashboard, application detail, reviewer assignment/review, management, reports, notifications, comments, documents, and decision screens.

## Remaining gaps / operational limits

- There is no applicant self-service role or public applicant portal.
- Assignment and decision notifications are in-app only. No email transport or scheduled deadline reminder worker is configured.
- Upload storage is local disk and not malware-scanned; production needs private object storage, scanning, backup, and multi-instance coordination.
- The in-memory auth rate limiter is process-local; use a shared store for multiple API instances.
- Refresh tokens are returned to the frontend and held in local storage for this starter; production should use secure HttpOnly cookies with an appropriate CSRF strategy.
- The automated suite is unit-focused; production readiness still needs API/integration coverage, security review, monitoring, recovery drills, and organization-specific access/retention review.
- `npm audit --omit=dev` reports four high-severity findings in Prisma 6.19.3's configuration dependency chain; a patched Prisma major upgrade was not applied because it requires a separately validated PostgreSQL adapter/configuration migration.

## Acceptance status

The local core workflow is implemented for administrative/program-officer and reviewer roles, and database/build/unit-test/API workflow checks are recorded in [TESTING.md](./TESTING.md). This is a functional development/submission build, not a fully production-hardened hosted service. See the limits above before claiming the original broad acceptance checklist is completely satisfied.
