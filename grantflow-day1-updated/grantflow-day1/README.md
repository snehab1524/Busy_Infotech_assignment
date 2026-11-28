# GrantFlow

**GrantFlow** is a grant application review management system for philanthropic foundations. It is designed to help program officers manage applications and reviewer assignments while giving reviewers a consistent way to evaluate applications, declare conflicts of interest, and submit reviews.

> **Current milestone: Day 1 – project foundation and database design.** The frontend shell, Express API foundation, MySQL connection layer, initial schema, and project documentation are included. Authentication and the grant workflow are not implemented yet.

## Target architecture and technology stack

The project follows the modular-monolith architecture documented in `docs/architecture.md`.

- **Frontend:** React + TypeScript (Vite)
- **Backend:** Node.js + Express + TypeScript
- **Database:** MySQL 8 / InnoDB
- **Data access:** Prisma ORM with migrations and transactional database operations
- **Deployment target:** Linux VPS using Docker Compose and Nginx
- **Operations:** Scheduled overdue-alert worker, structured logs, health/readiness checks and GitHub Actions validation

**Day 1 scaffold note:** The initial starter files in this milestone are an early JavaScript + `mysql2` foundation. They have not yet been migrated to TypeScript and Prisma, and Docker Compose/Nginx deployment files are not yet implemented. The migration is recorded in `docs/architecture.md` and will be completed incrementally. Do not describe those target components as implemented until they are present and verified.

## Repository structure

```text
grantflow/
├── backend/
│   ├── src/
│   │   ├── config/db.js
│   │   ├── routes/health.routes.js
│   │   ├── app.js
│   │   └── server.js
│   └── package.json
├── frontend/
│   ├── src/App.jsx
│   ├── src/main.jsx
│   ├── src/styles.css
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── database/schema.sql
├── docs/
│   ├── architecture.md
│   ├── schema.md
│   ├── plan.md
│   ├── decisions.md
│   └── ai-prompts.md
├── .env.example
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js 20 or later (Node.js 18.18+ should also work with this setup)
- npm
- MySQL 8.0.16 or later

## Run locally

### 1. Clone the repository

```bash
git clone https://github.com/YOUR-USERNAME/grantflow.git
cd grantflow
```

### 2. Create the database

Start your local MySQL server, then run:

```bash
mysql -u root -p < database/schema.sql
```

You can also open `database/schema.sql` in MySQL Workbench and execute it.

### 3. Configure environment variables

Copy `.env.example` to `backend/.env` and update the MySQL credentials. The frontend defaults to `http://localhost:5000`; if you change the API address, copy `frontend/.env.example` to `frontend/.env` and set `VITE_API_URL`:

```bash
cp .env.example backend/.env
```

If you use a non-default API URL, also copy `frontend/.env.example` to `frontend/.env` and update `VITE_API_URL`.

On Windows PowerShell:

```powershell
Copy-Item .env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Never commit `backend/.env` or real passwords to GitHub.

### 4. Install dependencies

From the repository root:

```bash
npm install
npm install --prefix backend
npm install --prefix frontend
```

### 5. Start the application

From the repository root:

```bash
npm run dev
```

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000/api
- API + database health check: http://localhost:5000/api/health

The dashboard shell checks the backend health endpoint. The health endpoint reports a database connection failure if MySQL is not configured or running.

## Day 1 verification

1. Confirm the MySQL service is running and the `grantflow` database exists.
2. Open `http://localhost:5000/api/health`. A successful response should include `"success": true` and `"database": "connected"`.
3. Open `http://localhost:5173` and confirm the GrantFlow workspace shell loads.
4. Run the frontend production build:

```bash
npm run build --prefix frontend
```

## Database design notes

The initial schema includes users, funding rounds, applications, assignments, conflict declarations, reviews, application comments, activity logs, funding decisions, and alert dismissals. Database constraints protect important data relationships and score ranges. The API layer will enforce workflow rules such as role permissions, the five-active-assignment limit, conflict checks, and the minimum-three-completed-reviews decision gate.

## Project status

| Area | Day 1 status |
|---|---|
| Frontend scaffold and workspace shell | Complete |
| Express API scaffold | Complete |
| MySQL pool and health check | Complete |
| Initial relational schema | Complete |
| Initial project documentation | Complete |
| Login and role authorization | Planned |
| Application CRUD | Planned |
| Reviewer assignments and reviews | Planned |
| Dashboard data and alerts | Planned |

## Security reminders

- Store password hashes, never plaintext passwords.
- Keep credentials in environment variables.
- Validate and authorize every protected action on the server.
- Do not rely on frontend visibility to enforce roles.
- Use database transactions for multi-step actions such as assignment and decision creation.

## License

This project is being developed as an assignment/demo project. Add a license if you intend to publish it for reuse.
