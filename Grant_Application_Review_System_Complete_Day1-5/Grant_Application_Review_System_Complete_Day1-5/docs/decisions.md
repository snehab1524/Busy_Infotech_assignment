# Technical Decisions

This is a living record. Update it when implementation evidence changes a decision. The entries below describe decisions made for the Day 1 foundation; later sessions should add dated decisions and reversals.

## Current implementation override — 2026-12-02

- **Chosen:** PostgreSQL 17 with Prisma, replacing the earlier MySQL plan for the runnable application.
- **Implementation:** The provider, schema and migrations are maintained in `backend/prisma/`; the root `.env.example` contains the PostgreSQL connection URL.
- **Note:** The following Day 1 entries preserve the original design history and are not the current runtime configuration.

## 1. Use the existing React + Express + MySQL stack

- **Chosen:** React with Vite, Node.js/Express, and MySQL.
- **Rejected:** Introducing a new full-stack framework or learning a different database for this assignment.
- **Why:** The project needs a relational model with clear relationships and transactional workflow rules. This stack is familiar, quick to scaffold, and supports the required backend enforcement.
- **Trade-off:** More API and deployment wiring is needed than with an integrated full-stack framework.

## 2. Use MySQL DECIMAL for money

- **Chosen:** `DECIMAL(15,2)` for requested and awarded amounts.
- **Rejected:** `FLOAT` or `DOUBLE`.
- **Why:** Binary floating-point can introduce representation/rounding errors. Funding amounts are monetary values and must be stored exactly to two decimal places.
- **Trade-off:** Application code should serialize decimal values carefully and avoid converting them to JavaScript floating-point numbers for arithmetic.

## 3. Keep assignments as their own historical table

- **Chosen:** A separate `assignments` table with `removed_at` and `removed_by`, rather than storing reviewer IDs directly on applications.
- **Rejected:** A single reviewer column on the application, or deleting assignment rows when removed.
- **Why:** An application can have multiple reviewers; reviewers can review multiple applications; assignment due dates and removals need their own history.
- **Trade-off:** Active assignment counts require a query that considers removal and review completion.

## 4. Make activity history append-only

- **Chosen:** A dedicated `activity_logs` table with database triggers rejecting UPDATE and DELETE.
- **Rejected:** Keeping history only in mutable application fields or relying only on frontend controls.
- **Why:** The brief explicitly requires that even program officers cannot rewrite history. Database enforcement provides protection if an API route is accidentally implemented incorrectly.
- **Trade-off:** Incorrect log entries cannot be edited; corrections must be represented by a new event that explains the correction.

## 5. Lock completed reviews at the database layer

- **Chosen:** A trigger prevents updates/deletes once a review is completed, in addition to planned backend checks.
- **Rejected:** Relying only on disabling the edit form in React.
- **Why:** A reviewer could otherwise call the API directly or a future endpoint could accidentally modify a completed review.
- **Trade-off:** A legitimate correction process would need a separate, explicitly designed amendment workflow; it must not silently alter the original review.

## 6. Tie alert dismissal to the due-date value

- **Chosen:** `alert_dismissals` stores `due_at_when_dismissed` and has a unique key per assignment/deadline value.
- **Rejected:** A single boolean `is_dismissed` on the assignment.
- **Why:** A boolean would keep an alert hidden even after an officer changes the due date and that new deadline passes. A deadline-specific dismissal allows the alert to return for a new due-date cycle.
- **Trade-off:** Alert queries must compare the current assignment due date with the dismissed due-date snapshot.

## 7. Reconsidered assignment uniqueness during schema design

- **Initial idea:** Add a unique constraint on `(application_id, reviewer_id)` in `assignments`.
- **Problem found:** The requirement allows assignment removal before completion and the history must retain removals. A permanent unique constraint would prevent assigning that same reviewer again later, even after the old assignment was removed.
- **Revised decision:** Do not add that permanent unique constraint. The assignment service will check that the reviewer does not already have an active assignment for the same application. Historical removed rows remain intact.
- **Trade-off:** The service must perform this check transactionally to prevent duplicate active assignments under concurrent requests.

## Future decision log

For each new decision, record: date, context, options considered, chosen option, reason, trade-off, and whether it reverses an earlier decision.
