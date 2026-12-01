# Master Architecture — Grant Application Review System

**Architecture style:** Modular monolith  
**Frontend:** React + TypeScript  
**Backend:** Node.js + Express + TypeScript  
**Database (current implementation):** PostgreSQL 17 / Prisma  
**Deployment target:** Linux VPS using Docker Compose and Nginx  
**Document status:** Proposed master design. Confirm all implementation details against the repository before describing them as completed.

> This document includes MySQL-era design details. The running application's PostgreSQL schema and migrations are in `backend/prisma/`.

\---

## 1\. Architecture at a glance

```mermaid
flowchart TB
    subgraph ACTORS\["ACTORS"]
      PO\["Program Officer"]
      RV\["Reviewer"]
    end

    subgraph CLIENT\["LAYER 1 — PRESENTATION"]
      WEB\["React + TypeScript Web Application"]
      POUI\["Program Officer Workspace<br/>Applications · Assignments · Dashboard · Reports"]
      RVUI\["Reviewer Workspace<br/>My Assignments · Conflicts · Review Form"]
      SHARED\["Shared UI<br/>Login · Search · Filters · Notifications"]
      WEB --> POUI
      WEB --> RVUI
      WEB --> SHARED
    end

    subgraph EDGE\["LAYER 2 — PUBLIC ENTRY"]
      HTTPS\["HTTPS / TLS"]
      NGINX\["Nginx Reverse Proxy"]
      RL\["Rate Limiting · Security Headers"]
    end

    subgraph APP\["LAYER 3 — APPLICATION API"]
      API\["Express REST API<br/>/api/v1"]
      AUTH\["Authentication<br/>JWT · Refresh Sessions"]
      ACCESS\["Authorization<br/>RBAC + Resource Ownership"]
      VALIDATE\["Request Validation<br/>Schema · Type · Input"]
      ERR\["Central Error Handler<br/>Stable Error Codes · Request ID"]
    end

    subgraph MODULES\["LAYER 4 — BUSINESS MODULES"]
      USERS\["Users \& Roles"]
      ROUNDS\["Funding Rounds"]
      APPLICATIONS\["Application Management"]
      ASSIGN\["Reviewer Assignments"]
      CONFLICT\["Conflict of Interest"]
      REVIEWS\["Review Management"]
      WORKFLOW\["Status \& Decision Rules"]
      TIMELINE\["Comments \& Audit Timeline"]
      DASH\["Dashboard \& Reports"]
      ALERTS\["Overdue Alerts"]
      EXPORT\["CSV Export"]
    end

    subgraph DATA\["LAYER 5 — DATA MANAGEMENT"]
      ORM\["Prisma Data Access<br/>Transactions + Parameterised SQL"]
      DB\[("MySQL 8 / InnoDB")]
      FILES\["Application Documents<br/>If required by the brief"]
    end

    subgraph OPS\["LAYER 6 — OPERATIONS"]
      WORKER\["Scheduled Alert Worker"]
      LOG\["Structured Logs"]
      HEALTH\["Health / Readiness Checks"]
      BACKUP\["Encrypted Off-server Backups"]
      CI\["GitHub Actions<br/>Lint · Typecheck · Test · Build"]
    end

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
    VALIDATE --> EXPORT

    APPLICATIONS --> ORM
    ASSIGN --> ORM
    CONFLICT --> ORM
    REVIEWS --> ORM
    WORKFLOW --> ORM
    TIMELINE --> ORM
    DASH --> ORM
    ALERTS --> ORM
    EXPORT --> ORM
    USERS --> ORM
    ROUNDS --> ORM
    ORM --> DB
    APPLICATIONS -. optional file metadata .-> FILES

    WORKER --> ALERTS
    WORKER --> DB
    API --> LOG
    NGINX --> LOG
    API --> HEALTH
    DB --> BACKUP
    CI -. validates releases .-> API
    ERR -. formats failures .-> API
```

The diagram represents logical components. It does **not** mean each module is a separate server. The API and business modules run in one backend application; MySQL is the central relational database.

## 2\. Main architectural boundaries

|Boundary|Owns|Must not do|
|-|-|-|
|React frontend|Screens, form state, navigation and user feedback|Enforce security or make final business-rule decisions|
|Express API|HTTP routes, request validation, authentication and response formatting|Put all business logic directly in route handlers|
|Business modules|Grant workflow, assignment rules, review rules and reporting definitions|Trust role or ownership values supplied by the browser|
|Data access|Database reads, writes, transactions and query composition|Build SQL from untrusted input|
|MySQL|Durable records, relationships, constraints and transaction guarantees|Be exposed directly to public users|
|Worker|Periodic overdue checks and idempotent alert processing|Become a second source of truth for assignment state|
|Operations|Deployment, logging, health checks, backup and release process|Store secrets in source control|

## 3\. User and permission model

The two main roles are:

* `PROGRAM\_OFFICER`
* `REVIEWER`

Authorisation requires both a role check and a resource-level check. A reviewer may access only applications connected to their own assignment, subject to the agreed conflict workflow and review-visibility policy.

|Capability|Program Officer|Reviewer|
|-|-:|-:|
|Create and edit applications|Yes|No|
|Archive and restore applications|Yes|No|
|View all applications|Yes|No|
|View own assigned applications|Yes|Yes|
|Assign and remove reviewers|Yes|No|
|View reviewer workload|Yes|No|
|Declare a conflict|No, unless an explicit admin process is defined|Yes, within permitted access|
|Save own review draft|No|Yes|
|Complete own review|No|Yes|
|Edit a completed review|No|No|
|Make application decision|Yes, subject to review-count rule|No|
|View application timeline|Yes|Assigned applications only|

Do not rely on disabled buttons as access control. Every protected API endpoint must enforce the permission again on the server.

**Policy to settle:** If reviewers can see only assigned applications, define how they can declare a conflict before assignment. A practical initial rule is that a reviewer can declare a conflict while viewing an assigned application; the officer then removes or closes that assignment, and future assignment attempts are rejected. If pre-assignment declarations are required, implement a specific invitation or pre-assignment access flow.

## 4\. Core business workflow

```mermaid
flowchart TD
    A\["Program Officer creates application"] --> B\["Application saved as SUBMITTED"]
    B --> C\["Program Officer selects reviewer"]
    C --> D\["Backend validates reviewer"]
    D --> E{"Conflict or duplicate?"}
    E -->|Yes| X\["Reject assignment with reason"]
    E -->|No| F\["Lock reviewer row and count active assignments"]
    F --> G{"Already at limit of 5?"}
    G -->|Yes| Y\["Reject: assignment limit reached"]
    G -->|No| H\["Create assignment + audit event"]
    H --> I\["Application moves through review workflow"]
    I --> J\["Reviewer saves draft"]
    J --> K\["Reviewer completes review"]
    K --> L\["Review becomes immutable"]
    L --> M{"At least 3 completed reviews?"}
    M -->|No| N\["Remain under review"]
    M -->|Yes| O\["Program Officer may decide"]
    O --> P\["Decision + audit event"]
```

### Application states

```mermaid
stateDiagram-v2
    \[\*] --> SUBMITTED
    SUBMITTED --> ASSIGNED: Valid reviewer assignment
    ASSIGNED --> UNDER\_REVIEW: Review stage begins
    UNDER\_REVIEW --> DECIDED: At least 3 completed reviews
```

Only explicitly permitted transitions should be accepted. The client must not be able to set an arbitrary status through a generic update request.

## 5\. Critical transaction design

### Reviewer assignment limit

A simple `COUNT(active assignments)` followed by an insert is not safe under concurrent requests. Two program officers could both read four active assignments and both create a fifth assignment.

The assignment service must use one transaction:

1. Start a MySQL transaction.
2. Lock the selected reviewer row using `SELECT ... FOR UPDATE`.
3. Check that the reviewer is active and has the correct role.
4. Check for a conflict and duplicate active assignment.
5. Count active assignments.
6. Reject if the count is already five.
7. Insert the assignment and its audit event.
8. Commit.

All assignment paths, including bulk assignment, must use the same service and locking rule. Use InnoDB and keep the transaction short. Handle deadlocks with a bounded retry where safe.

### Review completion

Within a transaction:

1. Confirm the authenticated user owns the assignment.
2. Lock or otherwise safely verify the assignment and draft review.
3. Validate all three scores (Impact, Feasibility and Budget Justification), each from 1 to 5.
4. Validate required comments.
5. Mark the review completed and set `completed\_at`.
6. Record the audit event.
7. Commit.

After completion, the review is read-only. Attempts to modify it return a conflict response.

### Decision transition

Within a transaction:

1. Lock the application row.
2. Verify the current status permits the transition.
3. Count completed reviews.
4. Reject unless at least three are complete.
5. Update the status to `DECIDED`.
6. Write the status-change audit event.
7. Commit.

This prevents a decision from being recorded based on a stale count or an invalid transition.

## 6\. Data architecture

### Main entities

```mermaid
erDiagram
    USERS ||--o{ APPLICATIONS : owns
    FUNDING\_ROUNDS ||--o{ APPLICATIONS : contains
    APPLICATIONS ||--o{ ASSIGNMENTS : has
    USERS ||--o{ ASSIGNMENTS : reviews
    APPLICATIONS ||--o{ CONFLICTS\_OF\_INTEREST : records
    USERS ||--o{ CONFLICTS\_OF\_INTEREST : declares
    ASSIGNMENTS ||--o| REVIEWS : produces
    APPLICATIONS ||--o{ APPLICATION\_COMMENTS : has
    APPLICATIONS ||--o{ AUDIT\_EVENTS : records
    USERS ||--o{ AUDIT\_EVENTS : performs
    ASSIGNMENTS ||--o{ ALERT\_DISMISSALS : has
    USERS ||--o{ REFRESH\_TOKENS : owns

    USERS {
      bigint id PK
      varchar email UK
      varchar password\_hash
      varchar full\_name
      varchar role
      boolean is\_active
    }
    FUNDING\_ROUNDS {
      bigint id PK
      varchar name
      varchar code UK
      date opens\_on
      date closes\_on
    }
    APPLICATIONS {
      bigint id PK
      bigint funding\_round\_id FK
      bigint owner\_id FK
      varchar organization\_name
      decimal amount\_requested
      varchar status
      boolean is\_archived
      datetime submission\_date
    }
    ASSIGNMENTS {
      bigint id PK
      bigint application\_id FK
      bigint reviewer\_id FK
      bigint assigned\_by FK
      datetime assigned\_at
      datetime due\_at
      datetime removed\_at
    }
    CONFLICTS\_OF\_INTEREST {
      bigint id PK
      bigint application\_id FK
      bigint reviewer\_id FK
      text reason
      datetime declared\_at
    }
    REVIEWS {
      bigint id PK
      bigint assignment\_id FK
      int impact\_score
      int feasibility\_score
      int budget\_score
      text comments
      varchar state
      datetime completed\_at
    }
    APPLICATION\_COMMENTS {
      bigint id PK
      bigint application\_id FK
      bigint author\_id FK
      text body
      datetime created\_at
    }
    AUDIT\_EVENTS {
      bigint id PK
      bigint application\_id FK
      bigint actor\_id FK
      varchar event\_type
      json metadata
      datetime occurred\_at
    }
    ALERT\_DISMISSALS {
      bigint id PK
      bigint assignment\_id FK
      bigint program\_officer\_id FK
      datetime due\_at\_snapshot
      datetime dismissed\_at
    }
    REFRESH\_TOKENS {
      bigint id PK
      bigint user\_id FK
      varchar token\_hash
      datetime expires\_at
      datetime revoked\_at
    }
```

### Database rules

* Use MySQL 8 with InnoDB.
* Use foreign keys for relationships.
* Store money as `DECIMAL(14,2)`, not floating point.
* Store timestamps in UTC.
* Enforce unique user email, funding-round code and one review per assignment.
* Constrain review scores to 1–5.
* Index application filters, reviewer assignment lookups, due dates and audit timeline queries.
* Use a suitable uniqueness strategy for active application/reviewer assignments for the selected MySQL version.
* Keep completed review data and audit history; do not hard-delete records needed for traceability.
* Separate migration credentials from the restricted runtime database account.

## 7\. API architecture

Base path: `/api/v1`

|Area|Representative endpoints|
|-|-|
|Authentication|`POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`|
|Funding rounds|`GET /funding-rounds`, `POST /funding-rounds`|
|Applications|`GET /applications`, `POST /applications`, `GET /applications/:id`, `PATCH /applications/:id`|
|Archive/restore|`POST /applications/:id/archive`, `POST /applications/:id/restore`|
|Assignments|`GET /applications/:id/assignments`, `POST /applications/:id/assignments`, `PATCH /assignments/:id`, `DELETE /assignments/:id`|
|Conflicts|`POST /applications/:id/conflicts`|
|Reviewer workspace|`GET /assignments/mine`, `GET /assignments/:id/review`|
|Reviews|`PUT /assignments/:id/review`, `POST /assignments/:id/review/complete`|
|Workflow|`POST /applications/:id/transition`|
|Timeline|`GET /applications/:id/timeline`, `POST /applications/:id/comments`|
|Bulk/export|`POST /funding-rounds/:id/bulk-assign`, `GET /funding-rounds/:id/reviews.csv`|
|Dashboard|`GET /dashboard/summary`, `GET /dashboard/by-status`, `GET /dashboard/by-round`, `GET /dashboard/decisions-weekly`|
|Alerts|`GET /alerts/overdue`, `POST /alerts/:assignmentId/dismiss`|
|Health|`GET /health/live`, `GET /health/ready`|

All list endpoints use server-side filtering, sorting and pagination. Sorting fields must be allow-listed. Reviewer list queries must be scoped to the current reviewer before calculating totals.

Use consistent errors, for example:

```json
{
  "error": {
    "code": "REVIEWER\_ASSIGNMENT\_LIMIT",
    "message": "Reviewer already has five active assignments.",
    "request\_id": "request-uuid"
  }
}
```

Use `401` for unauthenticated requests, `403` for insufficient permissions, `404` for unavailable resources, `409` for business-rule conflicts, `422` for validation errors and `500` for unexpected server errors. Never expose stack traces or SQL details to the client.

## 8\. Reporting and alerts

### Dashboard definitions

* Open applications: non-archived applications not yet decided.
* Overdue reviews: due date is in the past and the assignment has no completed review and has not been removed.
* Ready for decision: not decided and has at least three completed reviews.
* Amount requested this month: sum of applications submitted during the current calendar month, using the agreed business timezone.
* Decisions per week: transitions into `DECIDED`, derived from audit/status-transition records for the last eight weeks.

### Overdue alert worker

Run a small scheduled worker every few minutes. It checks overdue, incomplete, non-removed assignments.

A dismissal should apply to a particular due-date instance, not permanently to the assignment. Store the due-date snapshot with the dismissal. If the due date changes and the new due date later passes, a new alert becomes visible.

The worker must be idempotent: repeated runs must not create duplicate alert records. A queue system is not required for the initial workload.

## 9\. Security architecture

* HTTPS for all public traffic.
* Argon2id password hashing.
* Short-lived access tokens and rotating, revocable refresh tokens.
* Refresh token stored hashed server-side and delivered in a Secure, HttpOnly, SameSite cookie.
* CSRF protection for cookie-authenticated refresh/logout requests.
* Rate limiting for login and sensitive endpoints.
* Server-side role and resource ownership checks.
* Schema validation on every write endpoint.
* Parameterised database access.
* Strict CORS allow-list.
* Security headers.
* Secrets kept out of Git and frontend bundles.
* MySQL and worker ports kept private.
* Restricted SSH and firewall rules.
* No tokens, passwords or unnecessary personal data in logs.
* Synthetic data for public demo accounts.

## 10\. Deployment architecture

```mermaid
flowchart TB
    USER\["Program Officer / Reviewer Browser"]
    DNS\["Domain DNS"]
    subgraph VPS\["Linux VPS"]
      NGINX\["Nginx<br/>80 redirects to 443"]
      FRONT\["React production build"]
      API\["Express API container"]
      WORKER\["Scheduled alert worker"]
      MYSQL\[("MySQL 8<br/>Persistent volume")]
    end
    BACKUP\["Encrypted off-server backup"]
    MON\["Monitoring and logs"]

    USER --> DNS --> NGINX
    NGINX --> FRONT
    NGINX --> API
    API --> MYSQL
    WORKER --> MYSQL
    API --> MON
    NGINX --> MON
    MYSQL --> BACKUP
```

### Network exposure

* Public: TCP 80 and 443.
* SSH: restricted to approved operator IPs where practical.
* Express API: private Docker network; reached through Nginx.
* MySQL: private Docker network only; never public.
* Worker: private network only.

### Release steps

1. Provision and patch the Linux VPS.
2. Configure deployment user, SSH keys and firewall.
3. Configure DNS and TLS.
4. Install Docker Engine and Docker Compose.
5. Configure production secrets.
6. Start MySQL and verify health.
7. Run migrations once as a release step.
8. Bootstrap the first program-officer account securely.
9. Start API and worker containers.
10. Serve the React build through Nginx.
11. Run smoke tests against the public HTTPS endpoint.
12. Verify off-server backup and test a restore.

Do not run migrations independently at every API container startup.

## 11\. CI/CD, observability and recovery

### Pull-request pipeline

* Install dependencies from lockfiles.
* Run formatting, lint and TypeScript checks.
* Run unit tests.
* Start MySQL for integration tests.
* Run API tests.
* Build frontend, backend and container images.

### Production release

* Tag images with the Git commit SHA.
* Deploy the selected image version.
* Run controlled migrations.
* Restart services.
* Check readiness and public smoke tests.
* Keep the previous known-good image available for rollback.

### Operational monitoring

Track API error rate and latency, container health, CPU, memory, disk space, MySQL health, backup age and TLS expiry. Use structured logs and request IDs. Do not log credentials or tokens.

Create encrypted daily database backups, copy them off-server, monitor failures and test restoration regularly. A backup is not proven until a restore has succeeded.

## 12\. Test architecture

|Test level|What it verifies|
|-|-|
|Unit|Status transitions, score validation, assignment rules, alert logic and report definitions|
|API integration|Authentication, role permissions, SQL constraints, transactions, pagination and audit writes|
|Concurrency|Two simultaneous assignment requests cannot push one reviewer above five active assignments|
|End-to-end|Officer creates application → assigns reviewers → reviewer submits review → officer makes decision|
|Deployment smoke test|HTTPS, login, API readiness, database connectivity and a basic workflow|

Critical acceptance cases:

1. Reviewer cannot create or edit an application by calling the API directly.
2. Reviewer can see only permitted assigned applications.
3. A reviewer with five active assignments cannot receive a sixth.
4. Simultaneous assignment requests cannot exceed the limit.
5. A conflict blocks assignment.
6. A completed review cannot be edited.
7. A decision is blocked until at least three reviews are complete.
8. Archive/restore preserves review and audit history.
9. Bulk assignment returns a result for every attempted pair.
10. CSV contains the correct completed reviews for the selected funding round.
11. Dismissing an overdue alert works, and a changed due date can create a new overdue instance.
12. Every important workflow action has an audit event.

## 13\. Engineering decisions and trade-offs

|Decision|Why it fits this project|
|-|-|
|Modular monolith|Clear module boundaries without distributed-system overhead|
|MySQL/InnoDB|Relational constraints, transactions and row-level locking|
|REST API|Simple interface between React and Express|
|Backend-enforced rules|Prevents bypass through direct API requests|
|Transactional audit writes|Business action and history record commit together|
|Row lock for reviewer assignment|Serialises workload checks for the same reviewer|
|Scheduled overdue worker|Adequate for low-volume periodic checks|
|Server-side pagination|Avoids loading all records into the browser and keeps totals accurate|
|One VPS initially|Simple deployment and low operating cost|
|Docker Compose|Repeatable environment without Kubernetes|

---

## 14. Day 1 implementation status and alignment

This document is the **target architecture** for GrantFlow. It defines the architecture and technology choices that the project will follow as implementation progresses:

- React + TypeScript for the frontend.
- Node.js + Express + TypeScript for the API.
- MySQL 8 / InnoDB for persistent relational data.
- Prisma as the planned data-access layer.
- Docker Compose and Nginx for the planned Linux VPS deployment.

The initial Day 1 scaffold supplied with this repository is an early foundation, not yet a complete implementation of every component in this master design. In particular, the starter code currently uses JavaScript files and a direct `mysql2` connection pool. The TypeScript and Prisma structure, refresh-session flow, scheduled worker, Docker Compose deployment, Nginx configuration, CI pipeline and production operations described above are target components to introduce in the relevant development sessions.

I will keep the documentation accurate as the implementation evolves. A component should only be described as implemented after it exists in the repository and has been verified. The architecture is the design direction; the code, tests and commit history are the evidence of delivery.

### Planned migration to the target stack

1. Introduce TypeScript configuration and shared type definitions for frontend and backend.
2. Migrate Express entry points, routes and configuration from JavaScript to TypeScript.
3. Introduce Prisma schema and migrations for MySQL, then move database access behind the data-access layer.
4. Keep the React frontend on Vite while migrating components to `.tsx`.
5. Add automated checks for formatting, linting, type-checking and tests.
6. Add Docker Compose and Nginx configuration for the VPS deployment target.
7. Add the scheduled overdue-alert worker and operational health/readiness checks.

Until these steps are completed, the current JavaScript/mysql2 starter remains an initial scaffold and must not be presented as already using TypeScript or Prisma.
