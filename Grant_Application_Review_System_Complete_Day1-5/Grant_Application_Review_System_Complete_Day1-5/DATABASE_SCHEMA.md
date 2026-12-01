# PostgreSQL schema

Prisma schema source: `backend/prisma/schema.prisma`. Migrations are additive and checked in under `backend/prisma/migrations`; use `npm run db:migrate` to deploy them. Do not use `prisma migrate reset` against an existing database.

## Core models and relationships

- `User` owns role, authentication sessions, application records, reviewer assignments/profiles, comments, notifications, and actor links.
- `FundingRound` (program) owns applications and rubric criteria.
- `Application` belongs to a funding round and applicant. It has an indexed lifecycle status, reviewer assignments, COI declarations, comments, timeline, documents, status history, and a current decision.
- `ReviewerProfile` is one-to-one with a reviewer user and stores expertise, availability, experience, and workload limit.
- `ReviewAssignment` uniquely pairs an application/reviewer. It tracks invitation state, due date, acceptance, and at most one `Review`.
- `Review` stores a draft or submitted narrative/recommendation and a normalized overall score. `ReviewScore` uniquely pairs a review and criterion.
- `ReviewCriterion` belongs to a funding round and defines a positive scoring maximum and weight.
- `ConflictOfInterest` uniquely pairs a reviewer/application and retains active state, declaration, resolution actor, date, and notes.
- `ApplicationDecision` stores the current funding decision; `ApplicationDecisionHistory` retains each decision actor and rationale.
- `ApplicationStatusHistory` records previous/current status, reason, actor, and timestamp.
- `ApplicationDocument` stores private-file metadata and a random disk name; file bytes are in the configured private upload directory, not PostgreSQL.
- `TimelineEvent`, `AuditLog`, `Notification`, and `RefreshSession` support operations, accountability, inboxes, and authentication.

PostgreSQL enums enforce roles, statuses, recommendations, and decisions. Foreign keys, unique constraints, indexes, and cascade behavior are defined in the Prisma schema. The workflow migration backfills program/COI statuses and baseline application/decision history for existing rows.

## Migration practice

1. Back up the database before production migrations.
2. Review migration SQL and run schema validation with `npx prisma validate`.
3. Use the checked-in additive migration and `npm run db:migrate`.
4. Verify with `npx prisma migrate status` and the API health endpoint.
5. Never reset or drop the database to apply workflow changes.
