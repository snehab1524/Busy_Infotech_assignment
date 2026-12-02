# Technical Decisions

This is a living record of the choices represented in the current repository. It distinguishes implemented behavior from follow-up work and keeps earlier proposals where they explain why the design changed.

- **Last checked:** 2026-12-03
- **Schema source of truth:** `backend/prisma/schema.prisma` and the ordered migrations in `backend/prisma/migrations/`

## 1. Use a modular monolith

- **Chosen:** One Express API application, organized around route modules and shared middleware/utilities, with a separate React/Vite frontend.
- **Rejected:** Splitting the initial product into independently deployed microservices.
- **Why:** Grant workflows need consistent authorization and multi-record transactions. One backend keeps deployment and coordination simple while allowing modules to be separated in code.
- **Trade-off:** The API is a shared deployment and scaling unit. Module boundaries should remain clear so later extraction is possible if real scale requires it.
- **Status:** Implemented.

## 2. Use TypeScript with React, Express, and Vite

- **Chosen:** React and TypeScript for the frontend; Node.js, Express, and TypeScript for the API; Vite for frontend development and builds.
- **Rejected:** Introducing a second frontend framework or an integrated full-stack framework.
- **Why:** The frontend and backend have separate responsibilities and can share typed request/response contracts while retaining a straightforward REST boundary.
- **Trade-off:** Validation is needed at runtime as well as compile time; API input is validated with Zod rather than trusted based on TypeScript types alone.
- **Status:** Implemented.

## 3. Use PostgreSQL with Prisma

- **Chosen:** PostgreSQL, accessed through Prisma Client and managed by ordered Prisma migrations. The checked-in Compose database image is PostgreSQL 17.
- **Superseded:** The original project foundation proposed MySQL. The runnable application and current schema use PostgreSQL instead.
- **Why:** PostgreSQL transactions, relational constraints, JSON support, and Prisma migrations fit the application's workflow and reporting needs.
- **Trade-off:** Prisma/provider-specific behavior must be checked when changing the schema. Production database credentials and migration credentials should be separated.
- **Status:** Implemented for the current application; production deployment configuration remains separate work.

## 4. Use CUID string identifiers and exact decimal money

- **Chosen:** Prisma `String` identifiers generated with `cuid()` for the primary models. Funding amounts use `Decimal(14,2)`.
- **Rejected:** Numeric auto-increment IDs and floating-point money.
- **Why:** CUIDs provide application-generated identifiers across related records; decimal storage avoids binary floating-point representation errors for financial amounts.
- **Trade-off:** IDs are not compact integers. Decimal values must be serialized deliberately and should not be converted to JavaScript `number` for exact monetary calculations.
- **Status:** Implemented in the Prisma schema.

## 5. Keep reviewer assignments as explicit records

- **Chosen:** A `ReviewAssignment` model connects one reviewer to one application and stores status, due date, acceptance time, decline reason, and the associated review.
- **Chosen constraint:** `(applicationId, reviewerId)` is unique. Assignment lifecycle values include invited, accepted, declined, and completed.
- **Why:** Assignment state and deadline are workflow data, not merely a reviewer field on an application. A dedicated record supports workload checks, notifications, and review ownership.
- **Trade-off:** The unique pair prevents creating another assignment row for the same reviewer/application after the first row is declined. The current workflow retains that row and its history; reassignment to the same reviewer would require a deliberate schema/lifecycle change.
- **Status:** Implemented. Do not describe this as a soft-removal model with `removed_at`; the current schema uses assignment status.

## 6. Enforce reviewer eligibility with serializable assignment transactions

- **Chosen:** Check reviewer role and active state, reviewer availability, conflicts, existing assignment, application state, and workload before creating an assignment.
- **Workload policy:** The effective limit is capped at five and may use the reviewer profile or system default.
- **Why:** A reviewer must not be assigned when unavailable, conflicted, duplicated, or over capacity.
- **Concurrency strategy:** Single and bulk assignment paths use Prisma transactions at PostgreSQL `SERIALIZABLE` isolation. They do not use an explicit `SELECT ... FOR UPDATE` row lock.
- **Trade-off:** PostgreSQL may abort a transaction with a serialization failure under contention. No bounded retry policy is evident in the current assignment routes, so concurrent-request behavior still needs integration testing.
- **Status:** Eligibility checks and serializable transactions are implemented; successful concurrent behavior and retry handling remain verification items.

## 7. Model review criteria as data, while preserving the required rubric

- **Chosen:** Funding-round criteria and per-review criterion scores are represented by `ReviewCriterion` and `ReviewScore` records.
- **Required rubric:** Impact, Feasibility, and Budget Justification remain the three required criteria, each scored from 1 to 5 with a comment on submission.
- **Why:** The relational model can store criterion descriptions and score rows while the review workflow enforces the required rubric for each funding round.
- **Trade-off:** Because criteria are stored as records, seed/migration logic and backend validation must ensure all three required criteria exist and are the only criteria accepted for this workflow.
- **Status:** Implemented in the schema and review workflow. Do not replace these three criteria with a different rubric without an explicit product decision.

## 8. Keep drafts editable and submitted reviews immutable through the API

- **Chosen:** Reviews have draft and submitted states. Draft scores and comments may be incomplete; submission requires all three required scores and criterion comments.
- **Chosen protection:** The API rejects edits to a submitted review and records the submission, timeline, audit, and notification changes transactionally.
- **Rejected:** Relying on disabled frontend controls or claiming database triggers enforce immutability.
- **Why:** Reviewers can save work in progress, while final evaluations must not silently change after submission.
- **Trade-off:** The current protection is application-level, not a PostgreSQL trigger. A correction process would need an explicit amendment or superseding-record design.
- **Status:** Implemented at the API boundary; no database trigger is claimed.

## 9. Use configurable decision thresholds with a default of three reviews

- **Chosen:** `SystemSettings.minimumSubmittedReviews` controls how many submitted reviews are required before a decision can proceed; the default is three.
- **Why:** It preserves the minimum-review safeguard while allowing an administrator-controlled system setting.
- **Trade-off:** The decision path must read the persisted setting in the same transaction as the decision checks rather than duplicating a hard-coded threshold in the frontend.
- **Status:** Implemented. Decisions and decision history are separate records so the rationale and actor remain traceable.

## 10. Separate workflow history, audit records, and notifications

- **Chosen:** Use status history, timeline events, audit logs, and per-user notifications for their separate purposes.
- **Why:** Status transitions, user-visible activity, security/account actions, and messages have different consumers and retention requirements.
- **Trade-off:** Important operations must write related history in the same Prisma transaction as the business change. The current design does not rely on MySQL-style trigger-protected audit tables or claim that all history is immutable at the database layer.
- **Status:** Implemented through API workflows and Prisma records.

## 11. Deduplicate deadline notifications by due-date cycle

- **Chosen:** Store reminders as notifications with a unique deduplication key derived from the assignment and deadline value.
- **Rejected:** Treating an assignment as permanently dismissed with a single boolean.
- **Why:** Re-running the scheduler should not create repeated notifications, while a changed deadline should be able to produce a new reminder cycle.
- **Implementation:** The API runs the deadline check at startup and every 15 minutes. Reminders are in-app; they are not email notifications.
- **Trade-off:** Scheduling is in-process and can run in every API instance. Idempotent notification keys prevent duplicate records, but a separate supervised worker may be preferable when scaling.
- **Status:** Implemented for in-app notifications; separate worker and email delivery are future work.

## 12. Store uploaded files outside the public web root

- **Chosen:** Keep application documents in private local storage and store document metadata in PostgreSQL.
- **Why:** Documents may contain sensitive applicant information and must not be served as static frontend assets.
- **Trade-off:** Local storage needs access controls, disk monitoring, backups, and malware scanning. Shared deployments and horizontal scaling will require private object storage or another shared file service.
- **Status:** Private local handling is implemented; external storage, scanning, and production backup procedures remain outstanding.

## 13. Use role and resource authorization on every protected API

- **Chosen:** Three roles—Admin, Program Officer, Reviewer—with server-side role checks and resource ownership/assignment checks.
- **Authentication:** Argon2id password hashes, short-lived JWT access tokens, hashed refresh sessions, and account `authVersion` checks.
- **Why:** Frontend route guards improve usability but are not a security boundary. A reviewer must not gain access to another review by changing an identifier in a request.
- **Trade-off:** Authorization rules need to be applied consistently to list, detail, download, mutation, and reporting endpoints.
- **Status:** Implemented in the API. Production cookie-based refresh delivery and CSRF protections remain deployment hardening work.

## 14. Keep the deadline scheduler in-process initially

- **Chosen:** Run reminder and overdue checks at API startup and every 15 minutes.
- **Rejected for the current workload:** Adding a queue platform or a separate worker service before there is an operational need.
- **Why:** The current application is a modular monolith with modest periodic work; persisted notifications and deduplication provide a simple initial design.
- **Trade-off:** Scheduler lifecycle is coupled to the API process. If the deployment scales to multiple replicas, idempotency must remain reliable or scheduling should move to a single supervised worker.
- **Status:** Implemented in `backend/src/server.ts`; a separately deployed worker is not present.

## 15. Treat deployment and operational controls as explicit follow-up work

- **Chosen:** Keep PostgreSQL, API, and frontend configuration reproducible, but distinguish local development from a production deployment.
- **Current repository evidence:** `docker-compose.yml` provisions PostgreSQL. It does not by itself provide the full VPS topology, Nginx/TLS configuration, off-server backups, or monitoring.
- **Why:** Documentation should not claim production readiness from a local database container or application health endpoint.
- **Trade-off:** A production release still needs secret management, network controls, backup/restore drills, monitoring, and deployment smoke tests.
- **Status:** VPS deployment remains a target, not a completed repository capability.

## Superseded proposals

The following ideas appeared in earlier planning material but are not current implementation facts:

| Earlier proposal | Current implementation |
|---|---|
| MySQL / InnoDB | PostgreSQL with Prisma |
| `BIGINT UNSIGNED AUTO_INCREMENT` IDs | Prisma CUID string IDs |
| A separate `removed_at` assignment history table | `ReviewAssignment` status lifecycle; unique application/reviewer pair |
| MySQL triggers to make audit and completed-review rows immutable | API-level checks and transactional history writes; no trigger-based guarantee is claimed |
| A dedicated `alert_dismissals` table | In-app notifications with deadline-specific deduplication keys |

## How to update this record

For a new decision or reversal, record the date, context, options considered, selected approach, reason, trade-off, and implementation status. Update this document when the schema, code, tests, or deployment evidence changes a decision. Do not label a proposed control as implemented until the repository demonstrates it.
