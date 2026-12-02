# Architecture

## System context
```mermaid
flowchart LR
  Browser[React + TypeScript SPA] -->|HTTPS JSON REST /api/v1| API[Express TypeScript API]
  API --> Auth[JWT + Argon2id]
  API --> Prisma[Prisma ORM]
  Prisma --> DB[(PostgreSQL 17)]
  API --> Audit[Audit log + timeline]
  API --> Notify[In-app notifications]
```

## Decisions
1. **Modular monolith:** the domain is cohesive and the project is small enough to deploy as one API; modules can be extracted later if scale requires it.
2. **TypeScript end-to-end:** shared vocabulary and compile-time checks reduce integration mistakes.
3. **PostgreSQL relational model:** applications, reviewers, assignments, scores and decisions have clear relational constraints.
4. **Prisma:** schema-first migrations and typed query access make the data model easier to evolve.
5. **REST:** straightforward to test with curl/Postman and to consume from the SPA.

## Data flow
A program officer creates an application. The API validates input with Zod, persists it through Prisma, and appends timeline/audit records. Assignment transactions check reviewer role, active conflict declarations, availability, duplicate assignments, and workload capacity. Reviewers can save drafts, score program criteria, and submit once; rubric scores are normalized with criterion weights. A decision is accepted only when every assigned reviewer has submitted. Decision/status history and notifications are written in the same transaction. Reporting endpoints aggregate persisted data or serialize formula-safe CSV.

## Security controls
- Argon2id password hashes; never store plaintext passwords.
- Short-lived JWT access token; refresh tokens are random opaque values stored as SHA-256 hashes and rotated on refresh.
- Role middleware on privileged endpoints.
- Zod request validation, Helmet, CORS allowlist, request body size limit.
- Rate limiting on login and refresh.
- Reviewer access to applications, comments, assignments, and documents is limited to their assignments.
- Active COIs block assignment acceptance and review; staff resolution is retained in history.
- Uploaded files are size/type/signature checked, randomly named, and served only after authorization.
- Status transitions and simultaneous workload/decision writes are guarded by transactional constraints.
- Central errors use standard HTTP statuses without returning internal exception details.

## Scaling considerations
For higher scale, introduce cursor pagination, indexes guided by query plans, background jobs for email/deadline reminders, private object storage, Redis-backed rate limiting, centralized structured logs, and read replicas if read load warrants them. The current rate limiter is process-local, notifications are in-app only, and uploads use local disk; configure production equivalents before multi-instance deployment. Keep audit events append-only and define retention policies.
