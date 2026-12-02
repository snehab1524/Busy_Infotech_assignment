# Master Architecture — Grant Application Review System

- **Architecture style:** Modular monolith
- **Frontend:** React + TypeScript + Vite
- **Backend:** Node.js + Express + TypeScript
- **Database:** PostgreSQL 17 with Prisma
- **Deployment target:** Linux VPS using Docker Compose and Nginx
- **Document status:** Proposed master design. Implementation notes below are based on the repository; proposed deployment and operational components are not described as completed.

---

## 1. Architecture at a glance

```mermaid
flowchart TB
    subgraph ACTORS["ACTORS"]
      ADMIN["Admin"]
      PO["Program Officer"]
      RV["Reviewer"]
    end

    subgraph CLIENT["LAYER 1 — PRESENTATION"]
      WEB["React + TypeScript Web Application"]
      POUI["Program Officer Workspace<br/>Applications · Assignments · Dashboard · Reports"]
      RVUI["Reviewer Workspace<br/>My Assignments · Conflicts · Review Form"]
      ADMINUI["Admin Workspace<br/>Access · Settings · Audit"]
      SHARED["Shared UI<br/>Login · Search · Filters · Notifications"]
      WEB --> POUI
      WEB --> RVUI
      WEB --> ADMINUI
      WEB --> SHARED
    end

    subgraph EDGE["LAYER 2 — PUBLIC ENTRY (TARGET)"]
      HTTPS["HTTPS / TLS"]
      NGINX["Nginx Reverse Proxy"]
      RL["Rate Limiting · Security Headers"]
    end

    subgraph APP["LAYER 3 — APPLICATION API"]
      API["Express REST API<br/>/api/v1"]
      AUTH["Authentication<br/>JWT · Refresh Sessions"]
      ACCESS["Authorization<br/>RBAC + Resource Ownership"]
      VALIDATE["Request Validation<br/>Zod Schemas"]
      ERR["Central Error Handler<br/>Stable Errors · Request Context"]
    end

    subgraph MODULES["LAYER 4 — BUSINESS MODULES"]
      USERS["Users, Roles & Invitations"]
      ROUNDS["Funding Rounds"]
      APPLICATIONS["Application Management"]
      ASSIGN["Reviewer Assignments"]
      CONFLICT["Conflict of Interest"]
      REVIEWS["Criteria & Review Management"]
      WORKFLOW["Status & Decision Rules"]
      TIMELINE["Comments, Status & Audit History"]
      DASH["Dashboard & Reports"]
      ALERTS["Notifications & Overdue Alerts"]
      DOCS["Application Documents"]
    end

    subgraph DATA["LAYER 5 — DATA MANAGEMENT"]
      ORM["Prisma Data Access<br/>Transactions"]
      DB[("PostgreSQL 17")]
      FILES["Private Application Document Storage"]
    end

    subgraph OPS["LAYER 6 — OPERATIONS (TARGET)"]
      SCHED["In-process Deadline Scheduler<br/>Current Implementation"]
      LOG["Structured Application Logs"]
      HEALTH["Health / Readiness Check"]
      BACKUP["Encrypted Off-server Backups"]
      CI["CI Pipeline<br/>Lint · Typecheck · Test · Build"]
    end

    ADMIN --> WEB
    PO --> WEB
    RV --> WEB
    WEB --> HTTPS --> NGINX --> API
    NGINX --> RL
    API --> AUTH --> ACCESS --> VALIDATE
    VALIDATE --> USERS
    VALIDATE --> ROUNDS
    VALIDATE --> APPLICATIONS
    VALIDATE --> ASSIGN
    VALIDATE --> CONFLICT
    VALIDATE --> REVIEWS
    VALIDATE --> WORKFLOW
    VALIDATE --> TIMELINE
    VALIDATE --> DASH
    VALIDATE --> ALERTS
    VALIDATE --> DOCS
    USERS --> ORM
    ROUNDS --> ORM
    APPLICATIONS --> ORM
    ASSIGN --> ORM
    CONFLICT --> ORM
    REVIEWS --> ORM
    WORKFLOW --> ORM
    TIMELINE --> ORM
    DASH --> ORM
    ALERTS --> ORM
    ORM --> DB
    DOCS --> ORM
    DOCS --> FILES
    SCHED --> ALERTS
    API --> LOG
    API --> HEALTH
    DB --> BACKUP
    CI -. validates releases .-> API
    ERR -. formats failures .-> API
```

The diagram represents logical components, not separate services. The API and business modules run in one backend application. PostgreSQL is the central relational database. Nginx, production backups, and CI/CD are target deployment components unless separately configured and verified.

## 2. Main architectural boundaries

| Boundary | Owns | Must not do |
|---|---|---|
| React frontend | Screens, form state, navigation and user feedback | Enforce security or make final business-rule decisions |
| Express API | HTTP routes, request validation, authentication and response formatting | Put all business logic directly in route handlers |
| Business modules | Grant workflow, assignment rules, review rules and reporting definitions | Trust role or ownership values supplied by the browser |
| Data access | PostgreSQL reads, writes, transactions and query composition through Prisma | Build SQL from untrusted input |
| PostgreSQL | Durable records, relationships, constraints and transaction guarantees | Be exposed directly to public users |
| Deadline scheduler | Periodic reminder and overdue checks | Become a second source of truth for assignment state |
| Operations | Deployment, logging, health checks, backup and release process | Store secrets in source control |

## 3. User and permission model

The repository defines three roles:

* `ADMIN`
* `PROGRAM_OFFICER`
* `REVIEWER`

Authorization requires both a role check and a resource-level check. A reviewer may access only applications connected to their own assignment, subject to the conflict and review-visibility policy.

| Capability | Admin | Program Officer | Reviewer |
|---|---:|---:|---:|
| Manage user roles and access | Yes | No | No |
| Create and edit applications | Yes | Yes | No |
| Archive and restore applications | Yes | Yes | No |
| View all applications | Yes | Yes | No |
| View own assigned applications | Yes | Yes | Yes |
| Assign and remove reviewers | Yes | Yes | No |
| View reviewer workload | Yes | Yes | No |
| Declare a conflict | No, except an explicit admin process | No, except an explicit admin process | Yes, within permitted access |
| Save own review draft | No | No | Yes |
| Complete own review | No | No | Yes |
| Edit a submitted review | No | No | No |
| Make an application decision | Yes | Yes, subject to review-count rule | No |
| View application timeline | Yes | Yes | Assigned applications only |
| Change global system defaults | Yes | No | No |

Do not rely on disabled buttons as access control. Every protected API endpoint must enforce the permission again on the server.

**Conflict policy:** Reviewers can declare a conflict while viewing an assigned application. The assignment workflow records the declaration and notifies the responsible staff. Assignment attempts for a reviewer/application pair with an active conflict must be rejected. Any pre-assignment declaration flow requires a separate invitation or limited-access design.

## 4. Core business workflow

```mermaid
flowchart TD
    A["Program Officer creates application"] --> B["Application saved as DRAFT or SUBMITTED"]
    B --> C["Program Officer selects reviewer"]
    C --> D["Backend validates reviewer, workload and duplicate"]
    D --> E{"Conflict exists?"}
    E -->|Yes| X["Reject assignment with reason"]
    E -->|No| F["Create assignment and audit event"]
    F --> G["Reviewer accepts, declares conflict or declines"]
    G --> H["Reviewer saves draft"]
    H --> I["Reviewer submits fixed-criteria evaluation"]
    I --> J["Submitted review becomes read-only"]
    J --> K{"Minimum completed reviews met?"}
    K -->|No| L["Remain in review workflow"]
    K -->|Yes| M["Authorized officer records decision"]
    M --> N["Decision and rationale enter history"]
```

### Application states

The Prisma `ApplicationStatus` enum contains the workflow states below; it is broader than the simplified path shown above.

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> SUBMITTED
    SUBMITTED --> SCREENING
    SCREENING --> ASSIGNED
    ASSIGNED --> UNDER_REVIEW
    UNDER_REVIEW --> DECISION_PENDING
    DECISION_PENDING --> APPROVED
    DECISION_PENDING --> REJECTED
    DECISION_PENDING --> REVISION_REQUESTED
    UNDER_REVIEW --> ADDITIONAL_INFO_REQUIRED
    SUBMITTED --> WITHDRAWN
    APPROVED --> ARCHIVED
    REJECTED --> ARCHIVED
```

Other persisted values include `DECIDED`. Only explicitly permitted transitions should be accepted. The client must not set an arbitrary status through a generic update request.

## 5. Critical transaction design

### Reviewer assignment limit

A simple count of active assignments followed by an insert is not safe under concurrent requests. The assignment service must serialize workload checks for the same reviewer. The intended PostgreSQL transaction is:

1. Start a PostgreSQL transaction.
2. Lock the selected reviewer row with `SELECT ... FOR UPDATE`, or use an equivalent strategy that is verified for the deployed isolation level.
3. Check that the reviewer is active, available and has the correct role.
4. Check for an active conflict and duplicate assignment.
5. Count assignments that consume reviewer capacity.
6. Reject if the configured workload limit has been reached.
7. Insert the assignment and its audit/notification records.
8. Commit.

All assignment paths, including bulk assignment, must use the same service and concurrency rule. Use short transactions and bounded retries for retryable serialization failures or deadlocks. Do not claim the concurrency guarantee until the locking path has been verified and tested.

### Review completion

Within a transaction:

1. Confirm the authenticated user owns the assignment.
2. Verify the assignment and draft review are still editable.
3. Validate Impact, Feasibility and Budget Justification scores, each from 1 to 5, with comments for each criterion.
4. Mark the review submitted and record its submission time.
5. Record the timeline/audit event and required notifications.
6. Commit.

After submission, the review is read-only. Attempts to modify it return a conflict response.

### Decision transition

Within a transaction:

1. Lock the application row or otherwise serialize competing decisions.
2. Verify the current status permits the transition.
3. Count completed/submitted reviews under the agreed decision rule.
4. Reject unless the configured minimum review count is met.
5. Record the decision, rationale and status change.
6. Write status and audit history.
7. Commit.

This prevents a decision from being recorded based on a stale count or an invalid transition.

## 6. Data architecture

### Main entities

The Prisma schema is the source of truth. IDs are Prisma `String` values generated as CUIDs, not numeric auto-increment IDs.

```mermaid
erDiagram
    USERS ||--o| REVIEWER_PROFILES : has
    USERS ||--o{ APPLICATIONS : submits
    FUNDING_ROUNDS ||--o{ APPLICATIONS : contains
    APPLICATIONS ||--o{ REVIEW_ASSIGNMENTS : has
    USERS ||--o{ REVIEW_ASSIGNMENTS : reviews
    APPLICATIONS ||--o{ CONFLICTS_OF_INTEREST : records
    USERS ||--o{ CONFLICTS_OF_INTEREST : declares
    REVIEW_ASSIGNMENTS ||--o| REVIEWS : produces
    FUNDING_ROUNDS ||--o{ REVIEW_CRITERIA : defines
    REVIEWS ||--o{ REVIEW_SCORES : contains
    REVIEW_CRITERIA ||--o{ REVIEW_SCORES : scores
    APPLICATIONS ||--o| APPLICATION_DECISIONS : receives
    APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : tracks
    APPLICATIONS ||--o{ APPLICATION_DECISION_HISTORY : tracks
    APPLICATIONS ||--o{ COMMENTS : has
    APPLICATIONS ||--o{ TIMELINE_EVENTS : records
    APPLICATIONS ||--o{ APPLICATION_DOCUMENTS : stores
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ REFRESH_SESSIONS : owns
    USERS ||--o{ ACCOUNT_INVITATIONS : issues

    USERS {
      string id PK
      string email UK
      string password_hash
      enum role
      boolean active
    }
    FUNDING_ROUNDS {
      string id PK
      string name
      decimal budget
      enum status
    }
    APPLICATIONS {
      string id PK
      string funding_round_id FK
      string applicant_id FK
      decimal requested_amount
      enum status
    }
    REVIEW_ASSIGNMENTS {
      string id PK
      string application_id FK
      string reviewer_id FK
      enum status
      datetime due_at
    }
    REVIEWS {
      string id PK
      string assignment_id FK
      enum status
      datetime submitted_at
    }
    REVIEW_SCORES {
      string id PK
      string review_id FK
      string criterion_id FK
      int score
      text comments
    }
    APPLICATION_DECISIONS {
      string id PK
      string application_id FK
      enum decision
      text rationale
    }
```

### Database rules

* Use PostgreSQL; the repository's Docker Compose database image is PostgreSQL 17.
* Use Prisma models and migrations for schema changes.
* Use foreign keys and unique constraints for relationships and duplicate prevention.
* Store monetary values as `Decimal(14,2)`, not floating point.
* Use the schema's PostgreSQL enums for roles, statuses and decisions.
* Enforce unique user email, one assignment per application/reviewer pair, one review per assignment, and one decision per application.
* Validate each fixed review score from 1 to 5 and require its criterion comment at submission.
* Enforce workload limits, eligible status transitions, conflict checks and minimum decision review counts in application services and transactions.
* Index application status/date filters, reviewer assignment lookups, deadlines and history queries as query patterns require.
* Retain completed reviews and audit/history records; do not hard-delete records needed for traceability.
* Keep migration credentials separate from restricted runtime database credentials in production.

## 7. API architecture

Base path: `/api/v1`

| Area | Representative endpoints |
|---|---|
| Authentication | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Applications | `GET /applications`, `POST /applications`, `GET /applications/:id`, `PATCH /applications/:id` |
| Funding rounds | `GET /applications/funding-rounds`, management routes under `/admin/programs` |
| Assignments | `GET /reviews/assignments`, `POST /reviews/assignments`, `POST /reviews/assignments/bulk` |
| Reviewer workspace | `POST /reviews/assignments/:id/accept`, `POST /reviews/assignments/:id/decline`, `PUT /reviews/assignments/:id/draft`, `POST /reviews/assignments/:id/submit` |
| Conflicts | `POST /reviews/conflicts`, `PATCH /reviews/conflicts/:id/resolve` |
| Decisions | `POST /reviews/applications/:id/decision`, `GET /reviews/applications/:id/decision-history` |
| Timeline/comments | `POST /applications/:id/comments`, timeline and status are returned with application data |
| Documents | `POST /documents/applications/:applicationId/documents`, `GET /documents/:documentId/download` |
| Dashboard/reports | `GET /reports/summary`, `GET /reports/officer-dashboard`, `GET /reports/applications.csv` |
| Notifications | `GET /notifications`, `GET /notifications/overdue`, `PATCH /notifications/:id/read` |
| Administration | `/admin/overview`, `/admin/users`, `/admin/settings`, `/admin/audit` |
| Health | `GET /health` |

All list endpoints should use server-side filtering, sorting and pagination. Sorting fields must be allow-listed. Reviewer list queries must be scoped to the current reviewer before calculating totals.

Use consistent errors with a stable code and request context, for example:

```json
{
  "error": {
    "code": "REVIEWER_ASSIGNMENT_LIMIT",
    "message": "Reviewer has reached the active assignment limit.",
    "requestId": "request-uuid"
  }
}
```

Use `401` for unauthenticated requests, `403` for insufficient permissions, `404` for unavailable resources, `409` for business-rule conflicts, `422` for validation errors and `500` for unexpected server errors. Never expose stack traces or SQL details to the client.

## 8. Reporting and alerts

### Dashboard definitions

* Open applications: non-archived applications not yet decided.
* Overdue reviews: due date is in the past and the assignment has no submitted review and has not been declined or otherwise closed.
* Ready for decision: not decided and has at least the configured minimum number of submitted reviews.
* Amount requested this month: sum of applications submitted during the current calendar month, using the agreed business timezone.
* Decisions per week: transitions into a final decision, derived from persisted decision/status history for the selected reporting period.

### Deadline reminders

The current API process runs the reminder check at startup and every 15 minutes. It creates in-app reminders for approaching deadlines and overdue reviews. A unique notification deduplication key tied to the assignment and due-date value makes repeated runs idempotent. These are not email notifications.

For a scaled deployment, move scheduling to a separately supervised worker while keeping notification creation idempotent. A dismissal or reminder must apply to a particular due-date instance, not permanently to an assignment.

## 9. Security architecture

* HTTPS for all public traffic.
* Argon2id password hashing.
* Short-lived access tokens and rotating, revocable refresh sessions.
* Refresh tokens are stored hashed server-side; the current API exchanges them through its authentication endpoints. Production browser delivery should use Secure, HttpOnly, SameSite cookies with an appropriate CSRF strategy.
* Rate limiting for login, registration and sensitive recovery endpoints.
* Server-side role and resource-ownership checks.
* Schema validation on every write endpoint.
* Prisma parameterized database access.
* Strict CORS allow-list and security headers.
* Secrets kept out of Git and frontend bundles.
* PostgreSQL and scheduler ports kept private in production.
* Restricted SSH and firewall rules.
* No tokens, passwords or unnecessary personal data in logs.
* Synthetic data for public demo accounts.

## 10. Deployment architecture

The following is the proposed production topology. The checked-in `docker-compose.yml` currently provisions PostgreSQL only; it is not a complete application deployment.

```mermaid
flowchart TB
    USER["Program Officer / Reviewer / Admin Browser"]
    DNS["Domain DNS"]
    subgraph VPS["Linux VPS — TARGET"]
      NGINX["Nginx<br/>80 redirects to 443"]
      FRONT["React production build"]
      API["Express API container"]
      WORKER["Scheduled alert worker<br/>separate process if scaled"]
      POSTGRES[("PostgreSQL 17<br/>Persistent volume")]
    end
    BACKUP["Encrypted off-server backup"]
    MON["Monitoring and logs"]

    USER --> DNS --> NGINX
    NGINX --> FRONT
    NGINX --> API
    API --> POSTGRES
    WORKER --> POSTGRES
    API --> MON
    NGINX --> MON
    POSTGRES --> BACKUP
```

### Network exposure

* Public: TCP 80 and 443.
* SSH: restricted to approved operator IPs where practical.
* Express API: private Docker network; reached through Nginx.
* PostgreSQL: private Docker network only in production; never public.
* Scheduler: private network only.

### Release steps

1. Provision and patch the Linux VPS.
2. Configure deployment user, SSH keys and firewall.
3. Configure DNS and TLS.
4. Install Docker Engine and Docker Compose.
5. Configure production secrets.
6. Start PostgreSQL and verify health.
7. Run migrations once as a release step.
8. Bootstrap the first Admin account securely.
9. Start API and scheduler processes.
10. Serve the React build through Nginx.
11. Run smoke tests against the public HTTPS endpoint.
12. Verify off-server backup and test a restore.

Do not run migrations independently at every API container startup.

## 11. CI/CD, observability and recovery

### Pull-request pipeline (target)

* Install dependencies from lockfiles.
* Run formatting, lint and TypeScript checks.
* Run unit tests.
* Start PostgreSQL for integration tests.
* Run API integration tests.
* Build frontend, backend and container images.

### Production release (target)

* Tag images with the Git commit SHA.
* Deploy the selected image version.
* Run controlled migrations.
* Restart services.
* Check readiness and public smoke tests.
* Keep the previous known-good image available for rollback.

### Operational monitoring

Track API error rate and latency, container health, CPU, memory, disk space, PostgreSQL health, backup age and TLS expiry. Use structured logs and request IDs. Do not log credentials or tokens.

Create encrypted database backups, copy them off-server, monitor failures and test restoration regularly. A backup is not proven until a restore has succeeded.

## 12. Test architecture

| Test level | What it verifies |
|---|---|
| Unit | Status transitions, score validation, assignment rules, alert logic and report definitions |
| API integration | Authentication, role permissions, database constraints, transactions, pagination and audit writes |
| Concurrency | Simultaneous assignment requests cannot push a reviewer above the configured workload limit |
| End-to-end | Officer creates application → assigns reviewers → reviewer submits review → officer makes decision |
| Deployment smoke test | HTTPS, login, API readiness, database connectivity and a basic workflow |

Critical acceptance cases:

1. Reviewer cannot create or edit an application by calling the API directly.
2. Reviewer can see only permitted assigned applications.
3. A reviewer at the active assignment limit cannot receive another assignment.
4. Simultaneous assignment requests cannot exceed the limit.
5. A conflict blocks assignment.
6. A submitted review cannot be edited.
7. A decision is blocked until the configured minimum number of reviews is complete.
8. Archive/restore preserves review and audit history.
9. Bulk assignment returns a result for every attempted pair.
10. CSV contains the correct reviews for the selected funding round.
11. A changed due date can create a new overdue notification cycle.
12. Every important workflow action has an audit event.

## 13. Engineering decisions and trade-offs

| Decision | Why it fits this project |
|---|---|
| Modular monolith | Clear module boundaries without distributed-system overhead |
| PostgreSQL / Prisma | Relational constraints, transactions and typed schema management |
| REST API | Simple interface between React and Express |
| Backend-enforced rules | Prevents bypass through direct API requests |
| Transactional audit writes | Business action and history record commit together |
| Reviewer serialization for assignment | Protects workload checks under concurrent requests |
| In-process scheduler initially | Adequate for the current workload; can be separated if needed |
| Server-side pagination | Avoids loading all records into the browser and keeps totals accurate |
| One VPS initially | Simple deployment and low operating cost |
| Docker Compose | Repeatable environment without Kubernetes |

## 14. Repository implementation status and alignment

This document is the **proposed master architecture**, with implementation notes verified against the repository on 2026-12-03. It is not a claim that every target component is deployed.

### Verified in the repository

* React, TypeScript, Vite and React Router frontend.
* Node.js, Express and TypeScript API with Zod validation.
* PostgreSQL accessed through Prisma; `backend/prisma/schema.prisma` and ordered migrations are the schema source of truth.
* The checked-in Compose file provisions PostgreSQL 17; root scripts provide development, build, test and database migration commands.
* Roles include Admin, Program Officer and Reviewer; protected routes enforce role and resource access.
* Argon2id password hashing, JWT access tokens, hashed refresh sessions, invitations and password-reset flows.
* Applications, funding rounds, reviewer profiles, assignments, conflicts, review criteria and scores, decisions, history, comments, documents, notifications and audit records are represented in the Prisma schema.
* Review drafts, conflict declarations, reasoned assignment declines, the fixed Impact/Feasibility/Budget Justification evaluation, and submitted-review locking are implemented in the reviewer workflow.
* In-app reminders and overdue notifications are scheduled in the API process at startup and every 15 minutes.
* Health endpoint checks PostgreSQL connectivity.

### Target work not established as complete

* Production Docker images for the frontend/API and a full Compose deployment.
* Nginx/TLS configuration for the VPS.
* A separately supervised alert worker.
* A checked-in GitHub Actions workflow.
* Encrypted off-server backups, restore automation and production monitoring.
* Cookie-based refresh-token delivery and the corresponding CSRF deployment strategy.
* Concurrency guarantees for reviewer workload checks unless the assignment locking strategy and simultaneous-request tests are verified.

Keep the implementation status synchronized with the repository. Treat design requirements as targets until their code, tests and deployment configuration are present and verified.
