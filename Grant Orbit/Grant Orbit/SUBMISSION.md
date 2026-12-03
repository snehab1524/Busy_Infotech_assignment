# Submission

## Links

- **GitHub repository:** <https://github.com/snehab1524/Busy_Infotech_assignment>
- **Live application:** <https://busyinfotechassignment-frontend.vercel.app/login>
- **API health:** <https://grant-orbit-api.onrender.com/api/v1/health>

## Notes for the reviewer

The frontend is hosted on Vercel; the API and PostgreSQL database are hosted on Render. The free Render service may sleep when idle, so allow up to a minute for the first API request to wake.

Demo accounts are seeded in the database. Their shared password is provided privately and is intentionally not committed to this public repository.

This is a take-home demo, not a production-ready deployment. The test notes document outstanding production security and coverage limitations, including high-severity dependency audit findings.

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
| 4 | Status lifecycle | Done | Server-side transitions are validated. Funding decisions require the configured minimum number of submitted reviews, defaulting to three; the application also has additional statuses beyond the four-state path in the brief. |
| 5 | Reviewer assignment | Partial | Conflict, availability, workload (maximum five), removal-before-completion, and due-date rules are implemented. The unique application/reviewer pair prevents assigning the same reviewer to the same application again after a declined assignment. |
| 6 | Finding applications | Done | Search, status/round/owner/overdue filters, allow-listed sorting, pagination, and total counts are handled by the API. |
| 7 | Assigning reviewers in bulk | Partial | Bulk assignment reports individual outcomes. The current CSV export contains overall review score and recommendation, not a per-criterion breakdown filtered to one funding round. |
| 8 | A dashboard | Done | The Program Officer dashboard includes open applications, overdue alerts, decision-ready applications, amount requested this month, status/round breakdowns, and an eight-week decision chart. |
| 9 | History you cannot rewrite | Partial | Timeline, status history, and audit events are recorded by API workflows, with no API routes to edit or delete them. Database-level immutable triggers are not implemented. |
| 10 | Overdue review alerts | Partial | Alerts can be dismissed, and due-date cycles are deduplicated separately. Full automated coverage for alert reappearance after a deadline change remains to be added. |

## How much time did you actually spend?

Approximately 11 hours, including requirement analysis, implementation, testing, deployment, troubleshooting, and documentation.

## What would you do next, with another 12 hours?

1. Resolve the high-severity production dependency audit findings through a Prisma upgrade with full compatibility testing.
2. Add automated end-to-end coverage for the full lifecycle, bulk assignments, concurrent updates, and overdue-alert dismissal and reappearance.
3. Add a round-filtered CSV export with one column per required criterion and its comments.
4. Revisit reviewer reassignment after a declined assignment and add explicit tests for the chosen policy.
5. Complete production hardening for persistent private file storage, malware scanning, backups, monitoring, and cookie-based refresh-token handling.

## What are you least happy with in this codebase, and why?

The main weakness is the gap between the breadth of the workflows and the automated test coverage. Authentication and several key review paths have integration tests, but much of the broader lifecycle was checked manually. I would prioritize automated regression coverage for the remaining role, deadline, and reporting edge cases before treating the deployment as production-ready.
