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
A program officer creates/submits an application. The API validates input with Zod, persists it through Prisma, and appends timeline/audit records. An assignment request checks active conflict declarations and reviewer role before creating the assignment and notification. A reviewer accepts and submits a score/recommendation. Program officers record the decision. Reporting endpoints aggregate review data or serialize CSV.

## Security controls
- Argon2id password hashes; never store plaintext passwords.
- Short-lived JWT access token; refresh tokens are random opaque values stored as SHA-256 hashes and rotated on refresh.
- Role middleware on privileged endpoints.
- Zod request validation, Helmet, CORS allowlist, request body size limit.
- Reviewer access to application detail is limited to assigned applications.
- Conflict declarations block review submission and prevent new assignments.

## Scaling considerations
For 10k applications/day, introduce pagination/cursor-based listing, indexes guided by query plans, background jobs for email/notifications, object storage for attachments, Redis for rate limiting/caching, centralized structured logs, and read replicas if read load warrants them. Keep audit events append-only and define retention policies.
