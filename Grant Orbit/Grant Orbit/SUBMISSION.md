# Submission

## Links

- **GitHub repository:** <https://github.com/snehab1524/Busy_Infotech_assignment>
- **Live application:** <https://busyinfotechassignment-frontend.vercel.app/login>
- **API health:** <https://grant-orbit-api.onrender.com/api/v1/health>

## Notes for the reviewer

The frontend is hosted on Vercel; the API and PostgreSQL database are hosted on Render. The free Render service may sleep when idle, so allow up to a minute for the first API request to wake. Demo accounts are seeded in the database; their shared password is provided privately and is intentionally not committed to this public repository.

This is a take-home demo, not a production-ready deployment. The test notes document known production security and coverage limitations.

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@grantreview.local` | Provided privately; not stored in this repository |
| Program Officer | `officer@grantreview.local` | Provided privately; not stored in this repository |
| Reviewer | `reviewer@grantreview.local` | Provided privately; not stored in this repository |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React 18, TypeScript, Vite, React Router | Typed, role-specific web interface |
| Backend | Node.js, Express, TypeScript, Zod, Prisma | Validated REST API with server-side authorization and workflow logic |
| Database | PostgreSQL | Relational data, constraints, and transactions for grant workflows |
| Hosting | Vercel (frontend); Render (API and PostgreSQL) | Separate frontend hosting and managed API/database services |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Admin, Program Officer, and Reviewer roles are enforced by protected API routes and resource checks. |
| 2 | Grant applications | Partial | Create, edit, archive, restore, status history, and exact decimal requested amounts are supported. Applicant contact email is optional in the current schema. |
| 3 | Review scores | Done | Drafts and submitted reviews use the fixed Impact, Feasibility, and Budget Justification criteria, each scored 1–5 with comments. COI checks and submitted-review locking are enforced by the API. |
| 4 | Status lifecycle | Done | Server-side transitions are validated; assignment and decision actions use dedicated endpoints. Decisions require the configured minimum number of submitted reviews, defaulting to three. The application has additional statuses beyond the four-state path in the brief. |
| 5 | Reviewer assignment | Partial | Conflict, availability, workload (maximum five), removal-before-completion, and due-date rules are implemented. The unique application/reviewer pair prevents assigning the same reviewer to the same application again after a declined assignment. |
| 6 | Finding applications | Done | Search, status/round/owner/overdue filters, allow-listed sorting, pagination, and total counts are handled by the API. |
| 7 | Bulk reviewer assignment | Partial | Bulk assignment reports individual outcomes. The current CSV export contains overall review score and recommendation, not a per-criterion breakdown filtered to one funding round. |
| 8 | Dashboard | Done | The Program Officer dashboard includes open applications, overdue alerts, decision-ready applications, amount requested this month, status/round breakdowns, and an eight-week decision chart. |
| 9 | History you cannot rewrite | Partial | Timeline, status history, and audit events are recorded by API workflows; there are no API routes for editing or deleting them. Database-level immutable triggers are not implemented. |
| 10 | Overdue review alerts | Partial | In-app overdue notifications are deduplicated by assignment and due-date cycle and can be marked read. A separate dismissal record and the required persistent navigation badge need final verification. |

## How much time did you actually spend?

Approximately 11 hours, including implementation, testing, deployment, and troubleshooting.

## What would you do next, with another 12 hours?

1. Resolve the high-severity production dependency audit findings through a Prisma upgrade with full compatibility testing.
2. Expand automated API and end-to-end coverage for the full lifecycle, bulk assignments, concurrent updates, and overdue-alert dismissal and reappearance.
3. Add a round-filtered CSV export with one column per required criterion and its comments.
4. Complete production hardening for persistent private file storage, malware scanning, backups, monitoring, and cookie-based refresh-token handling.
5. Revisit reviewer reassignment after a declined assignment and add explicit workflow tests for the chosen policy.

## What are you least happy with in this codebase, and why?

The assignment model prevents reusing the same reviewer/application pair after an assignment is declined, even when the reviewer never submitted a review. That preserves a clear record and prevents duplicates, but it is more restrictive than a workflow that allows reassignment. I would decide the intended reassignment policy, model each assignment attempt explicitly if needed, and add tests before changing the unique constraint.
## Links

- **GitHub repository:** <https://github.com/snehab1524/Busy_Infotech_assignment>
- **Live application:** <https://busyinfotechassignment-frontend.vercel.app/login>
- **API:** <https://grant-orbit-api.onrender.com>

## Notes for the reviewer

The live frontend is deployed on Vercel and the API is deployed on Render. The demo accounts are created by the database seed. Use a unique deployment-specific password from the hosting provider's environment settings; do not store deployment credentials in this file. Seeding does not reset passwords for accounts that already exist.

## Demo credentials

| Role | Email |
|------|-------|
| Admin | `admin@grantreview.local` |
| Program Officer | `officer@grantreview.local` |
| Reviewer | `reviewer@grantreview.local` |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React, TypeScript, Vite, React Router | Typed, responsive role-specific workspaces |
| Backend | Node.js, Express, TypeScript, Zod, Prisma | Server-side authorization, validation, and transactional workflow logic |
| Database | PostgreSQL 17 | Relational records, constraints, and transactions for the grant workflow |
| Hosting | Not deployed; local development uses Docker Compose for PostgreSQL | No public hosting configuration is currently in the repository |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Admin, Program Officer, and Reviewer roles are enforced by protected API routes and resource checks. |
| 2 | Grant applications | Partial | Create, edit, archive, restore, status history, and exact decimal requested amounts are supported. Applicant contact email is optional in the current schema. |
| 3 | Review scores | Done | Drafts and submitted reviews use the fixed Impact, Feasibility, and Budget Justification criteria, each scored 1–5 with comments. COI checks and submitted-review locking are enforced by the API. |
| 4 | Status lifecycle | Done | Server-side transitions are validated; assignment and decision actions use dedicated endpoints. Decisions require the configured minimum number of submitted reviews, defaulting to three. The application has additional statuses beyond the four-state path in the brief. |
| 5 | Reviewer assignment | Partial | Conflict, availability, workload (maximum five), removal-before-completion, and due-date rules are implemented. The unique application/reviewer pair prevents assigning the same reviewer to the same application again after a declined assignment. |
| 6 | Finding applications | Done | Search, status/round/owner/overdue filters, allow-listed sorting, pagination, and total counts are handled by the API. |
| 7 | Bulk reviewer assignment | Partial | Bulk assignment reports individual outcomes. The current CSV export contains overall review score and recommendation, not a per-criterion breakdown filtered to one funding round. |
| 8 | Dashboard | Done | The Program Officer dashboard includes open applications, overdue alerts, decision-ready applications, amount requested this month, status/round breakdowns, and an eight-week decision chart. |
| 9 | History you cannot rewrite | Partial | Timeline, status history, and audit events are recorded by API workflows; there are no API routes for editing or deleting them. Database-level immutable triggers are not implemented. |
| 10 | Overdue review alerts | Partial | In-app overdue notifications are deduplicated by assignment and due-date cycle and can be marked read. A separate dismissal record and the required persistent navigation badge need final verification. |

## How much time did you actually spend?

Not reliably tracked in the repository. Add the actual hours spent before submitting; do not estimate from the commit or file history.

## What would you do next, with another 12 hours?

1. Deploy the frontend and API, configure a managed PostgreSQL database, and publish a seeded demo with safe, separate credentials.
2. Add a round-filtered CSV export with one column per required criterion and its comments.
3. Add integration tests for concurrent reviewer assignment, alert dismissal/reappearance, and immutable history.
4. Resolve the same-reviewer reassignment constraint if the workflow requires reassignment after a declined assignment.
5. Complete production hardening for file storage, malware scanning, backups, monitoring, and cookie-based refresh-token handling.

## What are you least happy with in this codebase, and why?

The assignment model prevents reusing the same reviewer/application pair after an assignment is declined, even when the reviewer never submitted a review. That preserves a clear record and prevents duplicates, but it is more restrictive than a workflow that allows reassignment. I would decide the intended reassignment policy, model each assignment attempt explicitly if needed, and add tests before changing the unique constraint.
