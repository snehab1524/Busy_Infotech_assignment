# REST API

Base URL: `/api/v1`. Protected endpoints require `Authorization: Bearer <accessToken>`. Request bodies are JSON except document uploads (`multipart/form-data`, field `file`).

## Health and authentication

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/health` | Public | Liveness plus PostgreSQL connectivity check |
| POST | `/auth/login` | Public, rate-limited | Validates credentials; returns access/refresh tokens and user |
| POST | `/auth/refresh` | Public, rate-limited | Rotates a single-use hashed refresh session |
| POST | `/auth/logout` | Public | Revokes the supplied refresh session |
| GET | `/auth/me` | Authenticated | Returns the current account |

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
| GET | `/admin/users?role=REVIEWER&q=` | Admin, Program Officer | Search accounts and reviewer profiles |
| POST | `/admin/users` | Admin, Program Officer | Create accounts; only Admin may create Admin accounts |
| PATCH | `/admin/users/:id` | Admin, Program Officer | Update user name/active state; role changes are Admin-only |
| GET | `/admin/programs` | Admin, Program Officer | List funding programs, criteria, and application counts |
| POST | `/admin/programs` | Admin, Program Officer | Create a funding program |
| PATCH | `/admin/programs/:id/status` | Admin, Program Officer | Change program lifecycle |
| POST | `/admin/programs/:id/criteria` | Admin, Program Officer | Add weighted evaluation criterion |

New account passwords must be at least 12 characters. Reviewers may update their own profile using `PATCH /reviews/reviewers/:id/profile`; staff may update any reviewer profile.

## Reviewer assignments, COI, reviews, and decisions

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/reviews/reviewers` | Admin, Program Officer | Active reviewers with availability and current workload |
| GET | `/reviews/workload` | Admin, Program Officer | Pending, completed, overdue, and capacity counts |
| POST | `/reviews/assignments` | Admin, Program Officer | Single assignment; checks COI, availability, capacity, and duplicate |
| POST | `/reviews/assignments/bulk` | Admin, Program Officer | Up to 100 assignments with per-item outcomes |
| GET | `/reviews/assignments?page=1&pageSize=25` | Authenticated | Paginated assignments; reviewers only see their own |
| GET | `/reviews/assignments/:id` | Staff or assigned Reviewer | Assignment and review details |
| POST | `/reviews/assignments/:id/accept` | Assigned Reviewer | Accept an outstanding assignment |
| POST | `/reviews/conflicts` | Assigned Reviewer | Declare a COI and block the assignment |
| PATCH | `/reviews/conflicts/:id/resolve` | Admin, Program Officer | Resolve a COI with documented notes |
| PUT | `/reviews/assignments/:id/draft` | Assigned Reviewer | Save/update a draft review |
| POST | `/reviews/assignments/:id/submit` | Assigned Reviewer | Submit a final review; locked after submission |
| POST | `/reviews/applications/:id/decision` | Admin, Program Officer | Record decision after every assignment is reviewed |
| GET | `/reviews/applications/:id/decision-history` | Admin, Program Officer | List decision history and actors |

When a program has evaluation criteria, a review submission must score every criterion within its maximum. The application score is a normalized weighted percentage. Without configured criteria, submit `score` from 0 to 100.

Criterion-based review example:

```json
{
  "scores": [
    { "criterionId": "criterion-id", "score": 4, "comments": "Strong delivery plan." }
  ],
  "recommendation": "RECOMMEND",
  "strengths": "The project has community support.",
  "concerns": "The timeline is ambitious.",
  "comments": "Detailed review rationale."
}
```

Non-rubric review example:

```json
{
  "score": 82,
  "recommendation": "RECOMMEND",
  "strengths": "The project has community support.",
  "concerns": "The timeline is ambitious.",
  "comments": "Detailed review rationale."
}
```

Decision bodies use `decision` (`APPROVED`, `REJECTED`, `WAITLISTED`, or `REVISION_REQUESTED`) and a rationale of at least 10 characters. Review deadlines are enforced when submitting.

## Reports and notifications

| Method | Endpoint | Access | Behavior |
|---|---|---|---|
| GET | `/reports/summary` | Staff or Reviewer | Role-scoped dashboard counts |
| GET | `/reports/applications/status` | Admin, Program Officer | Application counts by status |
| GET | `/reports/reviewers/performance` | Admin, Program Officer | Reviewer capacity, completed/overdue work, average score |
| GET | `/reports/applications.csv` | Admin, Program Officer | CSV export with spreadsheet-formula escaping |
| GET | `/reports/individual/:id` | Admin, Program Officer | Application report, score range/average, status history |
| GET | `/reports/audit?page=1&pageSize=25` | Admin | Paginated audit records |
| GET | `/notifications` | Authenticated | Current user's notifications |
| PATCH | `/notifications/:id/read` | Notification owner | Mark one notification read |
| PATCH | `/notifications/read-all` | Authenticated | Mark all current user's notifications read |

Validation failures return HTTP 400, unauthenticated/unauthorized requests 401/403, missing resources 404, workflow conflicts 409, and unexpected server errors 500.
