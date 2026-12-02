# Grant Orbit

Grant Orbit is a grant application review system for managing funding rounds, applications, reviewer assignments, conflict declarations, evaluations, and funding decisions. It provides separate workflows for Admins, Program Officers, and Reviewers, with server-side authorization and a traceable application history.

## Features

- Role-specific dashboards for Admins, Program Officers, and Reviewers.
- Reviewer access requests, role-bound invitations, password recovery, and session revocation.
- Application and funding-round management, including search, pagination, status changes, comments, and document uploads.
- Reviewer profiles, availability and workload checks, single and bulk assignment, and conflict-of-interest handling.
- Assignment acceptance and reasoned decline workflows with notifications.
- Draft and submitted reviews using the required Impact, Feasibility, and Budget Justification criteria. Each criterion is scored from 1 to 5 and requires a comment on submission.
- Submitted reviews are read-only through the API. Funding decisions include rationale and history.
- In-app notifications, deadline reminders, timeline and audit records, dashboards, reports, and CSV export.

## Technology

| Area | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router |
| API | Node.js, Express 4, TypeScript, Zod |
| Database | PostgreSQL 17, Prisma |
| Authentication | Argon2id password hashing, JWT access tokens, hashed refresh sessions |
| Documents | Private local filesystem storage |

The application is a modular monolith: one Express API serves the REST endpoints and connects to PostgreSQL. The frontend and backend are separate npm workspaces.

## Repository layout

```text
Grant Orbit/
  Grant Orbit/             Application root
    backend/
      prisma/              Prisma schema, migrations, and seed
      src/routes/          REST API routes
      src/middleware/      Authentication, authorization, error handling
      src/utils/           Workflow, scoring, and deadline helpers
    frontend/
      src/                 React application and styles
    docs/                  Project plan, architecture, decisions, and AI log
```

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- PostgreSQL 15 or newer; PostgreSQL 17 is used by the included Compose file
- Docker Desktop is optional if PostgreSQL is already available locally

The checked-in `docker-compose.yml` starts PostgreSQL only. Its credentials and port mapping are for local development; do not reuse them in production.

## Local setup (PowerShell)

From the repository root, switch to the application directory and create a local environment file:

```powershell
Set-Location -LiteralPath 'Grant Orbit\Grant Orbit'
Copy-Item .env.example .env
```

Then:

1. Set `DATABASE_URL` to the PostgreSQL database you will use. The example values match the local Compose service.
2. Replace both JWT secrets with different, unique random values of at least 32 characters.
3. Set `SEED_USER_PASSWORD` to a unique password of at least 12 characters. Do not use the example placeholder.
4. Start PostgreSQL with Docker, or start your own PostgreSQL service:

   ```powershell
   docker compose up -d postgres
   ```

6. Install dependencies, generate Prisma Client, apply migrations, seed demo data, and start the application:

   ```powershell
   npm install
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```

`npm run db:migrate` applies pending checked-in migrations; it does not reset the database. The seed is idempotent and creates a demo funding round, application, and Admin, Program Officer, and Reviewer accounts. Existing account passwords are not reset when the seed is run again.

Open:

- Frontend: <http://localhost:5173>
- API health endpoint: <http://localhost:4000/api/v1/health>

The health endpoint verifies PostgreSQL connectivity. Seeding fails clearly if `SEED_USER_PASSWORD` is missing, shorter than 12 characters, or still set to the template value.

### Demo accounts

The seed creates these login email addresses:

| Role | Email |
|---|---|
| Admin | `admin@grantreview.local` |
| Program Officer | `officer@grantreview.local` |
| Reviewer | `reviewer@grantreview.local` |

Use the `SEED_USER_PASSWORD` value configured before the accounts were first created. These are local demo accounts; change or remove them before any production deployment.

## Account access and email

All roles use the same sign-in page. After authentication, users are routed to their role's dashboard. Protected API endpoints independently enforce role and resource-level access.

Public registration can request Reviewer access only. New requests are inactive until approved by an Admin. Admin and Program Officer accounts are provisioned by an Admin. Admins can invite any role; Program Officers can invite Reviewers. Invitation acceptance uses the role stored with the invitation rather than a role submitted by the browser.

To send invitations and password-reset links by email, configure all SMTP values shown in `.env.example`. Without SMTP, an authorized inviter receives a one-time invitation URL to share securely. Password-reset email is unavailable until SMTP is configured. Invitation and reset tokens are stored hashed and expire.

## Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the API and frontend |
| `npm run build` | Type-check and build both workspaces |
| `npm test` | Run backend unit tests |
| `npm run test:integration` | Run API integration tests against the configured PostgreSQL database |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Apply pending PostgreSQL migrations |
| `npm run db:seed` | Create or update demo data without resetting existing passwords |
| `npm run db:studio` | Open Prisma Studio |

To reset the three seeded demo accounts against Render, run `npm run db:reset-demo-passwords --workspace backend` from the application root with `RENDER_DATABASE_URL` set to Render's external PostgreSQL URL, `SEED_USER_PASSWORD` set to the desired demo password, and `CONFIRM_DEMO_PASSWORD_RESET=yes`. This resets only those demo passwords and revokes their sessions; never commit or share the database URL.

Integration tests require a configured PostgreSQL database. Review the test setup before running them against any database containing data you need to preserve.

## Configuration and document storage

`.env.example` lists the supported settings. Key values include `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_ORIGIN`, `PUBLIC_APP_URL`, `UPLOAD_DIR`, and `VITE_API_URL`. `CLIENT_ORIGIN` accepts a comma-separated allowlist; development also permits localhost Vite origins on ports 5173–5199.

SMTP is optional. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` together to enable email.

Uploaded PDF, PNG, and JPEG files are limited to 10 MB and stored outside the database in the private `UPLOAD_DIR`. Back up uploaded files and PostgreSQL together. Production should use private shared storage, malware scanning, TLS, backups, and monitored secret management.

## Deploy the backend to Render

The root-level `render.yaml` provisions a free Render web service and PostgreSQL 17 database. To deploy:

1. In Render, choose **New → Blueprint**, connect this repository, and select the `main` branch.
2. When prompted, set `CLIENT_ORIGIN` and `PUBLIC_APP_URL` to the frontend's origin. Until the frontend is deployed, `http://localhost:5173` can be used for local-browser testing. Set `SEED_USER_PASSWORD` to a unique demo-only password of at least 12 characters; the initial deploy hook uses it to seed the Admin, Program Officer, Reviewer, and sample application.
3. Apply the Blueprint. The API applies database migrations at startup. Check `https://<service-name>.onrender.com/api/v1/health` after deployment.
4. Configure the frontend's `VITE_API_URL` as `https://<service-name>.onrender.com/api/v1`, then update `CLIENT_ORIGIN` and `PUBLIC_APP_URL` to the deployed frontend origin.

Render's free web service can sleep when idle, and its free PostgreSQL database expires after 30 days. Local uploaded files are ephemeral on this plan. Do not use the seeded demo accounts or demo password for real users or production data.

## Deploy the frontend to Vercel

The [frontend Vercel configuration](<./Grant Orbit/Grant Orbit/frontend/vercel.json>) handles client-side routes. The backend is already deployed separately on Render, so deploy only the frontend workspace to Vercel.

1. In Vercel, import this GitHub repository and set **Root Directory** to `Grant Orbit/Grant Orbit/frontend`. Keep the Vite preset; do not configure a multi-service project.
2. Add the environment variable `VITE_API_URL` with the value `https://grant-orbit-api.onrender.com/api/v1` for Production and Preview, then deploy.
3. Copy the deployed frontend's HTTPS origin (for example, `https://your-project.vercel.app`). In Render, set both `CLIENT_ORIGIN` and `PUBLIC_APP_URL` to that exact origin, without a trailing slash, and redeploy the API. Add multiple comma-separated origins to `CLIENT_ORIGIN` only if you need more than one.
4. Open the Vercel URL and test login and the dashboard. The first request to the sleeping Render API may take a minute to wake.

## Documentation

- [API reference](<./Grant Orbit/Grant Orbit/API.md>)
- [Architecture](<./Grant Orbit/Grant Orbit/docs/architecture.md>)
- [Database schema](<./Grant Orbit/Grant Orbit/docs/schema.md>)
- [Testing guide](<./Grant Orbit/Grant Orbit/TESTING.md>)
- [Project plan](<./Grant Orbit/Grant Orbit/docs/plan.md>)
- [Technical decisions](<./Grant Orbit/Grant Orbit/docs/decisions.md>)
- [AI assistance log](<./Grant Orbit/Grant Orbit/docs/ai-prompts.md>)

## Current limitations and production readiness

- Deadline reminders are in-app only. The API checks at startup and every 15 minutes for approaching and overdue review deadlines; there is no separate worker or email reminder service.
- Uploaded documents use private local storage and are not malware-scanned. Multi-instance production requires shared private storage and a scanning policy.
- Applicant self-service is not a separate user role; staff manage application records.
- Refresh tokens are currently exchanged through the authentication API. Production browser authentication should use Secure, HttpOnly, SameSite cookies with an appropriate CSRF strategy.
- The Compose file provisions PostgreSQL only. A live Render deployment, backup/restore drills, monitoring, and scale testing remain outstanding; the Render Blueprint is provided as a starting point.

See the [testing guide](<./Grant Orbit/Grant Orbit/TESTING.md>) and [technical decisions](<./Grant Orbit/Grant Orbit/docs/decisions.md>) for verification details and documented trade-offs.
