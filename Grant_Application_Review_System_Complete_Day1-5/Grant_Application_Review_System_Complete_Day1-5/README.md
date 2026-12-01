# Grant Application Review System (Day 1–5)

A full-stack grant workflow for program officers, reviewers, and administrators. It supports grant rounds, application intake and lifecycle, reviewer assignment with conflict checks, review scoring, decisions, bulk assignment, reporting/CSV export, comments, timeline events, audit logs, dashboard metrics, and in-app notifications.

## Stack
- Frontend: React 18, TypeScript, Vite, React Router
- Backend: Node.js, Express, TypeScript, Zod
- Database: PostgreSQL 17, Prisma ORM
- Security: Argon2id password hashing, JWT access tokens, hashed refresh-token sessions, role-based authorization
- API prefix: `/api/v1`

## Prerequisites
- Node.js 20+
- npm 10+
- Docker Desktop (recommended) or PostgreSQL 17 installed locally

## Quick start (Windows PowerShell / macOS / Linux)
1. Copy `.env.example` to `.env` in the repository root and set strong secrets.
2. Start PostgreSQL: `docker compose up -d postgres`
3. Install dependencies: `npm install`
4. Generate Prisma client: `npm run db:generate`
5. Apply migrations: `npm run db:migrate`
6. Seed demo users and a grant round: `npm run db:seed`
7. Start frontend and backend: `npm run dev`

Frontend: http://localhost:5173  
Backend: http://localhost:4000/api/v1/health

### Demo accounts (seeded)
- Admin: `admin@grantreview.local` / `ChangeMe123!`
- Program Officer: `officer@grantreview.local` / `ChangeMe123!`
- Reviewer: `reviewer@grantreview.local` / `ChangeMe123!`

Change these credentials immediately outside local development.

## Useful commands
- `npm run dev` — run API and web app concurrently
- `npm run build` — build both workspaces
- `npm run test` — run backend tests
- `npm run db:migrate` — apply Prisma migrations
- `npm run db:seed` — seed demo data
- `npm run db:studio` — open Prisma Studio

## Environment
See `.env.example`. Never commit real credentials. `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` must be long random values in any shared environment.

## Main workflow
1. Admin/Program Officer creates a funding round.
2. Applicant records are created and moved through draft/submitted/under-review/decision states.
3. Program Officer assigns one or more reviewers. The API checks declared conflicts and prevents assignment when a conflict is active.
4. Reviewer submits criterion scores, recommendation, and narrative review.
5. Program Officer records the final decision.
6. Staff inspect timeline/comments/audit history and export review reports as CSV.

## Notes / implementation boundaries
This is a complete local-development starter with real API persistence and a working core workflow. Email delivery, external identity providers, file/object storage, and production deployment secrets are intentionally represented as integration points rather than falsely claimed as configured services. Before production, add rate limiting/WAF, TLS, backups, operational monitoring, security review, email provider configuration, and organization-specific retention/access policies.
