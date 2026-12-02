# Database Schema

> This is an earlier conceptual schema. The running application uses PostgreSQL 17; its executable Prisma schema and migrations are in `backend/prisma/`.

## 1. Database

- Engine: MySQL 8.0.16+ with InnoDB.
- Character set: `utf8mb4`.
- Monetary amounts: `DECIMAL(15,2)` so values are stored exactly to two decimal places.
- IDs: `BIGINT UNSIGNED AUTO_INCREMENT` primary keys.
- Timestamps: `TIMESTAMP` for creation/update metadata; `DATETIME` for due dates and event times where an explicit date-time is useful.

The executable schema is `database/schema.sql`.

## 2. Tables and columns

### `users`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| full_name | VARCHAR(120) | Display name |
| email | VARCHAR(255) | Unique login identifier |
| password_hash | VARCHAR(255) | Password hash, never plaintext |
| role | ENUM | `PROGRAM_OFFICER` or `REVIEWER` |
| is_active | BOOLEAN | Account enabled flag |
| created_at | TIMESTAMP | Creation time |
| updated_at | TIMESTAMP | Last update time |

### `funding_rounds`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| name | VARCHAR(120) | Unique round name |
| description | TEXT | Optional description |
| opens_on | DATE | Optional opening date |
| closes_on | DATE | Optional closing date |
| status | ENUM | `DRAFT`, `OPEN`, `CLOSED` |
| created_by | BIGINT UNSIGNED | FK to users |
| created_at / updated_at | TIMESTAMP | Audit metadata |

### `applications`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| organization_name | VARCHAR(180) | Applicant organization |
| contact_email | VARCHAR(255) | Applicant contact |
| funding_round_id | BIGINT UNSIGNED | FK to funding_rounds |
| amount_requested | DECIMAL(15,2) | Exact requested amount |
| submission_date | DATE | Submission date |
| owner_id | BIGINT UNSIGNED | Owning program officer (FK users) |
| status | ENUM | `SUBMITTED`, `ASSIGNED`, `UNDER_REVIEW`, `DECIDED` |
| is_archived | BOOLEAN | Soft archive flag |
| archived_at | DATETIME | Set when archived; null otherwise |
| created_at / updated_at | TIMESTAMP | Metadata |

### `assignments`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| application_id | BIGINT UNSIGNED | FK to applications |
| reviewer_id | BIGINT UNSIGNED | FK to users |
| assigned_by | BIGINT UNSIGNED | Program officer who assigned |
| due_at | DATETIME | Review deadline |
| removed_at | DATETIME | Null while assignment is active |
| removed_by | BIGINT UNSIGNED | User who removed it, if removed |
| created_at / updated_at | TIMESTAMP | Metadata |

An assignment is active when `removed_at IS NULL` and it has no completed review. The five-active-assignment limit is a transactional application-service rule, not a simple row-level CHECK constraint.

### `conflict_declarations`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| application_id | BIGINT UNSIGNED | FK to applications |
| reviewer_id | BIGINT UNSIGNED | FK to users |
| reason | VARCHAR(500) | Short conflict explanation |
| declared_at | TIMESTAMP | Declaration time |

Unique constraint on `(application_id, reviewer_id)` prevents duplicate declarations for the same reviewer/application pair.

### `reviews`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| assignment_id | BIGINT UNSIGNED | Unique FK to assignments; one review per assignment |
| impact_score | TINYINT UNSIGNED | Nullable draft score, otherwise 1–5 |
| feasibility_score | TINYINT UNSIGNED | Nullable draft score, otherwise 1–5 |
| budget_justification_score | TINYINT UNSIGNED | Nullable draft score, otherwise 1–5 |
| comments | TEXT | Review comments |
| status | ENUM | `DRAFT` or `COMPLETED` |
| completed_at | DATETIME | Null for draft; required for completed review |
| created_at / updated_at | TIMESTAMP | Metadata |

A unique `assignment_id` ensures one review per assignment. Check constraints validate score ranges and require all scores, comments, and completion time when status is `COMPLETED`.

### `application_comments`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| application_id | BIGINT UNSIGNED | FK to applications |
| author_id | BIGINT UNSIGNED | FK to users |
| comment_text | TEXT | Comment body |
| created_at | TIMESTAMP | Creation time |

### `activity_logs`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| application_id | BIGINT UNSIGNED | FK to applications |
| actor_id | BIGINT UNSIGNED | FK to users; nullable for system events |
| action_type | VARCHAR(60) | Machine-readable event type |
| old_status | VARCHAR(30) | Previous status, if applicable |
| new_status | VARCHAR(30) | New status, if applicable |
| description | VARCHAR(1000) | Human-readable event description |
| metadata | JSON | Optional structured event details |
| created_at | TIMESTAMP | Event time |

Database triggers reject UPDATE and DELETE operations on this table.

### `funding_decisions`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| application_id | BIGINT UNSIGNED | Unique FK to applications; at most one final decision |
| decided_by | BIGINT UNSIGNED | FK to users |
| outcome | ENUM | `APPROVED`, `REJECTED`, `WAITLISTED` |
| amount_awarded | DECIMAL(15,2) | Optional except for approval |
| decision_notes | TEXT | Optional explanation |
| decided_at | DATETIME | Decision time |

### `alert_dismissals`

| Column | Type | Notes |
|---|---|---|
| id | BIGINT UNSIGNED | Primary key |
| assignment_id | BIGINT UNSIGNED | FK to assignments |
| dismissed_by | BIGINT UNSIGNED | FK to users |
| due_at_when_dismissed | DATETIME | Due-date value at dismissal time |
| dismissed_at | TIMESTAMP | Dismissal time |

The unique pair `(assignment_id, due_at_when_dismissed)` makes dismissal specific to a due-date cycle. If the due date changes, a later overdue cycle has a different key and can alert again.

## 3. Relationships

- One user can own many applications; each application has one owning program officer.
- One funding round contains many applications; each application belongs to one round.
- Applications and reviewers are many-to-many over time through `assignments`.
- One assignment can have zero or one review; each review belongs to exactly one assignment.
- An application can have many conflict declarations, comments, and activity log entries.
- A reviewer can declare conflicts against many applications.
- An application can have zero or one funding decision.
- An assignment can have multiple alert-dismissal records, one for each distinct due-date cycle.

## 4. Database constraints vs application rules

### Enforced in the database

- Primary keys and foreign keys.
- Unique user email.
- Unique conflict declaration per application/reviewer.
- One review per assignment.
- One funding decision per application.
- Score values between 1 and 5 when present.
- Non-negative requested/awarded amounts.
- Required completed-review fields.
- Activity log UPDATE/DELETE blocked by triggers.
- Completed review UPDATE/DELETE blocked by triggers.

### Enforced by the backend service (planned)

- Program officers may create/edit/archive/restore applications and assign reviewers.
- Reviewers may access only applications assigned to them.
- Reviewer cannot be assigned when a conflict exists.
- Reviewer may have at most five active assignments.
- A completed review cannot be removed or reassigned.
- Valid status transitions and at least three completed reviews before a decision.
- Assignment due-date changes only before review completion.
- Reviewer must be a reviewer role; owner/decision-maker must be a program officer.
- Bulk assignment returns an individual success/refusal result for every attempted assignment.

These checks need transactions and, for concurrent assignment requests, appropriate row locking. A simple frontend check is not sufficient.

## 5. Deliberate denormalization

- `activity_logs.description` stores a human-readable event snapshot in addition to structured fields. This makes historical entries understandable even if display wording changes later.
- `activity_logs.metadata` stores optional event-specific details as JSON so the event table does not need a new column for every event type.
- `alert_dismissals.due_at_when_dismissed` snapshots the due date for which the alert was dismissed. This is intentional because dismissal is tied to a particular deadline cycle.

No applicant organization or reviewer names are copied into review rows in this initial schema; those names can be joined from their source tables.

## 6. What may become a bottleneck at 100x data

- Application search across organization name and contact email may need FULLTEXT or carefully designed indexes, depending on search semantics and data volume.
- Dashboard aggregates and eight-week decision charts may need summary tables or caching.
- Large activity timelines need cursor pagination and suitable composite indexes.
- Bulk assignment should be chunked and transactional per application/reviewer pair rather than attempting an unbounded transaction.
- Connection-pool sizing and database query plans will need measurement under load.
- CSV exports for very large rounds should stream rows instead of loading the full result set into memory.
