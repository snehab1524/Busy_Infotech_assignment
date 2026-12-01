# Development Plan — GrantFlow

> Implementation update: the runnable project uses PostgreSQL 17 with Prisma. This plan retains the earlier MySQL-era design notes as historical context.

## Project objective

I am building GrantFlow as a grant application review management system for a philanthropic foundation. The system will replace a manual email-and-spreadsheet process with a structured workflow for program officers and reviewers.

My priority is to complete the ten required features in a dependable order. I will build the underlying data model, access controls and business rules before spending time on visual polish or optional stretch features.

## 1. How I broke the work into sessions

I divided the work around the main modules and their dependencies. The objective is to get the core workflow working first, rather than developing all the screens independently.

The work is organised into these stages:

1. **Requirement analysis:** Understand the grant application workflow, user roles and all ten mandatory requirements. Convert each requirement into user actions, validation rules and acceptance tests.
2. **Database and system design:** Identify entities, relationships, constraints, indexes and the API structure. Decide which rules belong in MySQL and which need transactional application logic.
3. **Backend foundation:** Set up the Node.js + Express + TypeScript application, MySQL connection through Prisma, request validation, authentication and role-based permissions.
4. **Core functionality:** Develop funding-round and application management, reviewer assignments, conflict checks, due dates and review submission.
5. **Business rules:** Implement allowed status transitions, assignment limits, completed-review restrictions, decision eligibility and immutable audit history.
6. **Frontend and reporting:** Connect the React + TypeScript interface to the API. Develop role-specific workspaces, server-side search, filters, sorting, pagination, dashboard views, alerts and CSV export.
7. **Verification and deployment:** Test the complete workflow, resolve integration issues, prepare seeded demo data and deploy the application using Docker Compose and Nginx on the planned Linux VPS.

I will keep testing alongside development because a change in one module can affect another, particularly the relationship between assignments, reviews and application status.

## 2. Session-by-session implementation plan

The assignment gives an approximate budget of twelve hours. I am using six focused two-hour development sessions as the main build plan. Deployment and final verification may need a separate buffer if they cannot be completed safely inside that budget.

| Session | Planned work | Estimate | Actual time | Expected result |
|---|---|---:|---|---|
| Day 1 | Requirement breakdown, repository structure, architecture, database design and initial project foundation | 2h | To be recorded after the session | Agreed design and runnable foundation |
| Day 2 | TypeScript setup, Prisma/MySQL integration, authentication, password hashing, JWT/session handling and server-side role middleware | 2h | To be recorded | Secure user access foundation |
| Day 3 | Funding rounds and application create/read/update/archive/restore; ownership and role checks | 2h | To be recorded | Program officers can manage application records |
| Day 4 | Reviewer assignment, workload limit, conflict checks, due dates, draft/completed reviews and status/decision rules | 2h | To be recorded | Main grant review workflow |
| Day 5 | Server-side listing/search/filter/sort/pagination, bulk assignment report, CSV export, comments and immutable audit timeline | 2h | To be recorded | Search, reporting and traceability |
| Day 6 | Dashboard metrics/charts, overdue alert and dismissal-cycle behavior, integration tests and UI refinement | 2h | To be recorded | Required feature set integrated and tested |
| Buffer | Docker Compose, Nginx, Linux VPS deployment, seed data, smoke tests and submission notes | Separate buffer | To be recorded | Public, verifiable deployment |

I will not invent actual durations. I will fill the actual-time column after each session and explain any meaningful difference between the estimate and the time spent.

## 3. What I build first and why

I follow the dependencies between modules rather than building pages in an arbitrary order.

### Step 1 — Requirements and data model

I first map the ten requirements to the main entities: users, funding rounds, applications, assignments, conflict declarations, reviews, decisions, comments, audit events and alert dismissals.

This comes first because the relationships determine how the API and business rules should work. For example, a review belongs to an assignment, and the decision gate depends on the number of completed reviews for an application.

### Step 2 — Project foundation and target architecture

I establish the React + TypeScript frontend, Node.js + Express + TypeScript API and MySQL database. Prisma will provide the planned data-access layer and migrations. I will keep the application as a modular monolith so the domain modules remain separated in code without the operational complexity of multiple services.

### Step 3 — Authentication and authorization

I implement sign-in and server-side permission checks before exposing protected application data. A program officer and a reviewer must have different permissions. Reviewer access must also be restricted to resources connected to that reviewer's own assignment.

### Step 4 — Application and funding-round management

I implement the records that the rest of the workflow depends on. Program officers can create, edit, archive and restore applications. Archiving hides an application from default views but preserves its review and audit history.

### Step 5 — Assignments and conflicts

I implement assignment creation, removal and due-date changes. Before creating an assignment, the backend checks reviewer role and activity, conflict declarations, duplicate active assignment and the five-active-assignment limit.

The five-assignment rule needs a transaction and reviewer-row lock. A simple count followed by an insert could allow two simultaneous requests to exceed the limit.

### Step 6 — Review lifecycle and application decisions

I implement one review per assignment, draft saving, score validation and completion. Once completed, a review becomes read-only. An application can move to `DECIDED` only when at least three completed reviews exist.

### Step 7 — Search and reporting

I add server-side filtering, sorting, pagination and total match counts. I then add bulk assignment with a result for every application/reviewer pair and CSV export of completed reviews for the selected funding round.

### Step 8 — Audit, dashboard and alerts

I record important workflow events in the same transaction as the business action wherever possible. Dashboard values are calculated from persisted records. The overdue alert dismissal is tied to a due-date instance so a changed due date can create a new alert cycle.

### Step 9 — Integration and deployment

I test the full officer-to-reviewer-to-decision workflow, add synthetic demo data, and prepare the Docker Compose/Nginx deployment. I verify the deployed health endpoints and a basic end-to-end flow before recording the live URL in the submission.

## 4. Why I chose this order

- **Database first:** Applications, users, assignments and reviews have interconnected relationships. I want to establish these before writing business logic.
- **Authentication and permissions early:** Access control must be in place before exposing application and reviewer operations.
- **Application management before reviews:** A reviewer cannot be assigned until an application exists.
- **Assignments before review submission:** The assignment establishes which reviewer is allowed to submit a review and carries the due date.
- **Review completion before decisions:** The decision rule depends on completed reviews, not merely the existence of assignment rows or drafts.
- **Audit events alongside mutations:** Writing the history later risks losing the actor, timestamp or old/new values.
- **Reporting after core records:** Search, dashboard calculations and CSV export should be based on real persisted data, not placeholder values.
- **Deployment after a stable workflow:** This reduces the chance of spending the limited time debugging hosting while core rules are still changing.

This order reduces unnecessary database changes and makes defects easier to isolate.

## 5. What I expect to take the most effort

I initially expect basic project setup and CRUD operations to be relatively straightforward. The areas likely to need more careful implementation and testing are:

- Enforcing the five-active-assignment limit safely under concurrent requests.
- Preventing assignments where a conflict of interest exists.
- Ensuring a reviewer can access only their own assigned applications.
- Making completed reviews immutable.
- Validating every application status transition on the server.
- Ensuring the decision gate counts completed reviews only.
- Keeping the activity timeline complete and non-editable.
- Reappearing overdue alerts when a changed due date passes.
- Returning an individual success or refusal reason for every bulk assignment attempt.
- Keeping dashboard calculations and CSV exports consistent with the selected funding round and filters.

Integration testing may also take more effort than testing individual APIs. An endpoint can work by itself while the complete workflow still exposes a permissions, transaction or state-transition issue.

## 6. Estimate versus actual time

I will record the actual time after completing each work session rather than filling this section with guessed values.

| Area | Initial estimate | Actual time | Notes / reason for difference |
|---|---:|---|---|
| Requirements and architecture | Included in Day 1 | To be recorded | Record clarification or design changes |
| Database design and setup | Included in Day 1 | To be recorded | Record schema/migration work |
| Authentication and permissions | Day 2 | To be recorded | Record token/session and authorization testing |
| Applications and assignments | Day 3 | To be recorded | Record CRUD, conflict and concurrency work |
| Reviews and lifecycle | Day 4 | To be recorded | Record draft, completion and decision-gate work |
| Search, audit and bulk reporting | Day 5 | To be recorded | Record query and export work |
| Dashboard, alerts and integration | Day 6 | To be recorded | Record chart, alert and test work |
| Deployment and final verification | Buffer | To be recorded | Record infrastructure and deployment issues |

The main difference I expect to watch is the time spent handling edge cases and maintaining consistency across modules, rather than the time spent writing basic CRUD operations.

## 7. What I will cut if time runs short

I will keep the initial scope limited to the ten mandatory requirements. I do not want optional features to delay the core application.

The following features are outside the initial scope:

- Applicant-facing submission and tracking portal.
- Automatic reviewer matching by expertise.
- Reviewer calibration and performance reports.
- Applicant appeals workflow.
- Public listing of funded projects.
- Configurable scoring rubrics.
- Email notifications.
- Advanced budget-pool tracking.

I will also prioritise functional correctness over additional interface customisation. I will not cut server-side validation, access control, assignment constraints, completed-review locking, the three-review decision gate or audit-history integrity merely to make the UI look complete.

If I have to reduce scope, I will first reduce optional visual polish and stretch features. I will clearly document any required feature that remains incomplete rather than presenting it as finished.

## 8. Development approach

The project follows an iterative Software Development Life Cycle (SDLC) approach. Requirements and design establish the foundation, implementation is carried out module by module, and testing continues throughout development.

I do not treat these stages as completely isolated phases. Where testing exposes a problem in the data model or business logic, I will revisit and revise the relevant part before moving forward.

I will use incremental Git commits after meaningful working steps. Commit messages will describe the change made, and the repository history will reflect the actual development order.

## 9. Day 1 baseline

The first milestone is to establish a clear project foundation:

- Break down the assignment requirements.
- Define the modular-monolith architecture and technology choices.
- Design the MySQL entities and relationships.
- Create the initial frontend and backend workspace.
- Configure environment-variable examples and Git exclusions.
- Add the initial documentation.
- Verify the local setup and record any remaining scaffold-to-target-stack migration work.

The Day 1 milestone is a foundation, not a claim that all ten functional requirements are already implemented. I will update this plan as the work progresses and record what was actually completed in each session.
