# REST API

Base URL: `/api/v1`. Protected endpoints require `Authorization: Bearer <accessToken>`. Request bodies are JSON except document uploads (`multipart/form-data`, field `file`).

## Health and authentication

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/health` | Public | Liveness plus PostgreSQL connectivity check |
| POST | `/auth/register` | Public, rate-limited | Creates an inactive Reviewer account request; role is assigned by the backend |
| POST | `/auth/login` | Public, rate-limited | Validates credentials; returns access/refresh tokens and database-authoritative user role |
| POST | `/auth/refresh` | Public, rate-limited | Rotates a single-use hashed refresh session |
| POST | `/auth/logout` | Public | Revokes the supplied refresh session |
| GET | `/auth/me` | Authenticated | Returns the current account |
| POST | `/auth/invitations` | Admin, Program Officer | Create a 72-hour, single-use role-bound invitation; returns a one-time URL if SMTP is not configured |
| GET | `/auth/invitations/validate?token=` | Public | Validate an invitation without consuming it |
| POST | `/auth/accept-invitation` | Public | Accept a one-time invitation and set the account password; role comes from the invitation record |
| POST | `/auth/forgot-password` | Public, rate-limited | Sends a generic reset response; requires SMTP configuration |
| POST | `/auth/reset-password` | Public, rate-limited | Consume a one-hour, single-use password reset token and revoke all sessions |
| POST | `/auth/change-password` | Authenticated | Verify current password, set a new password, and revoke all sessions |

Public registration accepts `name`, `email`, and a password of at least 12 characters. It does not accept a role or invitation token. Reviewer requests remain inactive until an administrator approves them in Users & programs; approval sends an in-app notification. Admin and Program Officer accounts are never publicly registered. The initial Admin is created by the seed, and only an Admin may create additional Admin or Program Officer accounts. Invitation and reset tokens are stored as SHA-256 hashes. Configure all SMTP settings in `.env` to send email; otherwise authorized inviters and Admin-issued resets receive one-time links to share securely, while public forgot-password requests return 503.

## Applications and documents

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/applications?page=1&pageSize=25&q=&status=&sortBy=updatedAt&order=desc` | Authenticated | Paginated/filterable list; reviewers only see assigned applications |
| POST | `/applications` | Admin, Program Officer | Create a draft application |
| GET | `/applications/:id` | Staff or assigned Reviewer | Detail, own reviewer data, public comments, timeline, documents |
| PATCH | `/applications/:id` | Staff or applicant owner | Update editable application fields |
| DELETE | `/applications/:id` | Admin, Program Officer | Delete only a draft with no assignments |
| PATCH | `/applications/:id/status` | Admin, Program Officer | Transition status with validated state graph and history |
| POST | `/applications/:id/comments` | Authorized application users | Add a comment; staff may mark it internal |
| GET | `/documents/applications/:applicationId/documents` | Staff or assigned Reviewer | List private document metadata |
| POST | `/documents/applications/:applicationId/documents` | Admin, Program Officer | Upload PDF/PNG/JPEG, max 10 MB |
| GET | `/documents/:documentId/download` | Staff or assigned Reviewer | Download a private document |
| DELETE | `/documents/:documentId` | Admin, Program Officer | Soft-remove metadata and delete the stored file |

Application list responses contain `{ items, page, pageSize, total, pages }`. Status values include `DRAFT`, `SUBMITTED`, `SCREENING`, `UNDER_REVIEW`, `ADDITIONAL_INFO_REQUIRED`, `DECISION_PENDING`, `REVISION_REQUESTED`, `APPROVED`, `REJECTED`, `WITHDRAWN`, and `ARCHIVED`.

## Users, programs, and review criteria

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/admin/overview` | Admin | Organization-wide user, application, round, request-total, overdue-review, and conflict metrics |
| GET | `/admin/settings` | Admin | Read workload, deadline, review-threshold, and reminder settings |
| PATCH | `/admin/settings` | Admin | Update validated system defaults; changes are audit logged |
| GET | `/admin/conflicts?active=true&page=1&pageSize=25` | Admin | Read paginated COI declarations and flag assignments that conflict with an active declaration; read-only |
| GET | `/admin/users?role=REVIEWER&q=` | Admin, Program Officer | Search accounts and reviewer profiles; Program Officers see Reviewers only |
| POST | `/admin/users` | Admin, Program Officer | Create Reviewer accounts; only Admin may create Admin or Program Officer accounts |
| PATCH | `/admin/users/:id` | Admin, Program Officer | Update user name/active state; Program Officers may manage Reviewers only; role changes and reactivation are Admin-only |
| PATCH | `/admin/users/:id/access-request` | Admin | Approve or reject a pending Reviewer request; rejection requires a reason |
| POST | `/admin/users/:id/revoke-sessions` | Admin | Revoke refresh sessions and invalidate access tokens |
| POST | `/admin/users/:id/reset-password` | Admin | Issue a one-time, one-hour reset link and immediately revoke existing sessions |
| GET | `/admin/invitations` | Admin, Program Officer | List invitations (Program Officers see only their own Reviewer invitations) |
| DELETE | `/admin/invitations/:id` | Admin, invitation creator | Revoke an unused, unexpired invitation |
| GET | `/admin/programs` | Admin, Program Officer | List funding programs, criteria, and application counts |
| POST | `/admin/programs` | Admin, Program Officer | Create a funding program |
| PATCH | `/admin/programs/:id/status` | Admin, Program Officer | Change program lifecycle |

Each funding program is created with the fixed Impact, Feasibility, and Budget Justification criteria. The criteria cannot be replaced or customized.

New account passwords must be at least 12 characters. Reviewers may update their own profile using `PATCH /reviews/reviewers/:id/profile`; staff may update any reviewer profile.

Administrative safeguards: accounts are deactivated rather than deleted, a final active Admin cannot be deactivated or demoted, and changing roles or account access revokes existing sessions. Admins can inspect COIs but cannot resolve them; a Program Officer must record resolution notes, and active COIs continue to block assignment. Funding decision changes are recorded in decision history, and application timeline/audit records have no edit or delete endpoint. System settings changes are recorded in the audit log.

## Reviewer assignments, COI, reviews, and decisions

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/reviews/reviewers` | Admin, Program Officer | Active reviewers with availability and current workload |
| GET | `/reviews/workload` | Admin, Program Officer | Pending, completed, overdue, and capacity counts |
| POST | `/reviews/assignments` | Admin, Program Officer | Single assignment; checks COI, availability, capacity, and duplicate |
| POST | `/reviews/assignments/bulk` | Admin, Program Officer | Up to 100 assignments with per-item outcomes |
| GET | `/reviews/assignments?page=1&pageSize=25` | Authenticated | Paginated assignments; reviewers only see their own |
| GET | `/reviews/assignments/:id` | Staff or assigned Reviewer | Assignment and review details |
| POST | `/reviews/assignments/:id/accept` | Assigned Reviewer | Accept an invitation with `{ "noConflict": true }` after confirming no COI |
| POST | `/reviews/assignments/:id/decline` | Assigned Reviewer | Decline an invited or accepted assignment with a reason; notifies Program Officers |
| POST | `/reviews/conflicts` | Assigned Reviewer | Declare a COI with a reason, block the assignment, and notify Program Officers |
| PATCH | `/reviews/conflicts/:id/resolve` | Program Officer | Resolve a COI with documented notes; Admins are read-only |
| PUT | `/reviews/assignments/:id/draft` | Assigned Reviewer | Save/update a draft review |
| POST | `/reviews/assignments/:id/submit` | Assigned Reviewer | Submit a final review; locked after submission |
| POST | `/reviews/applications/:id/decision` | Admin, Program Officer | Record decision after every non-declined assignment is reviewed |
| GET | `/reviews/applications/:id/decision-history` | Admin, Program Officer | List decision history and actors |

Every submitted review must include a score from 1 to 5 and a comment for each of the three fixed criteria. Drafts may be incomplete. The API computes a normalized percentage for existing reports; the reviewer workspace displays the total out of 15 and the average out of 5.

```json
{
  "scores": [
    { "criterionId": "impact-criterion-id", "score": 4, "comments": "Strong expected community benefit." },
    { "criterionId": "feasibility-criterion-id", "score": 5, "comments": "The delivery plan is achievable." },
    { "criterionId": "budget-justification-criterion-id", "score": 3, "comments": "Several costs need more explanation." }
  ],
}
```

Decision bodies use `decision` (`APPROVED`, `REJECTED`, `WAITLISTED`, or `REVISION_REQUESTED`) and a rationale of at least 10 characters. Review deadlines are enforced when submitting.

## Reports and notifications

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/reports/summary` | Staff or Reviewer | Role-scoped dashboard counts |
| GET | `/reports/applications/status` | Admin, Program Officer | Application counts by status |
| GET | `/reports/reviewers/performance` | Admin, Program Officer | Reviewer capacity, completed/overdue work, average score |
| GET | `/reports/applications.csv` | Admin, Program Officer | CSV export with submitted review scores and spreadsheet-formula escaping |
| GET | `/reports/individual/:id` | Admin, Program Officer | Application report, submitted-review score range/average, status history |
| GET | `/reports/audit?page=1&pageSize=25` | Admin | Paginated audit records |
| GET | `/notifications` | Authenticated | Current user's notifications |
| PATCH | `/notifications/:id/read` | Notification owner | Mark one notification read |
| PATCH | `/notifications/read-all` | Authenticated | Mark all current user's notifications read |

The API process creates an in-app `SYSTEM` reminder for each active reviewer with an invited or accepted review due within the next 24 hours. The job runs at startup and every 15 minutes; reminders are unique per assignment and due-date value, so retries and multiple API instances do not duplicate them. This reminder is in-app only; email delivery is not configured by this job.

Validation failures return HTTP 400, unauthenticated/unauthorized requests 401/403, missing resources 404, workflow conflicts 409, and unexpected server errors 500.
