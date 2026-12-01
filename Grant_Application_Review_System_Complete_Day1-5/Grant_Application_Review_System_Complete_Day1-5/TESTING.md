# Testing and verification

## Automated checks executed

- `npx prisma validate` — passed against the PostgreSQL schema.
- `npx prisma migrate status` — passed; both checked-in migrations are applied.
- `npm run db:generate` — passed with Prisma Client 6.19.3.
- `npm run db:migrate` — passed; workflow migration applied without a reset.
- `npm run db:seed` — passed with an ephemeral environment-supplied password; existing demo passwords were not overwritten.
- `npm test` — passed: 2 files, 8 tests (scoring and application transition/weighted-score behavior).
- `npm run build` — passed for backend TypeScript and frontend TypeScript/Vite production bundle.

## Live PostgreSQL/API checks executed

Against the local `grant_review` PostgreSQL database and running API:

- Health/readiness reported PostgreSQL connected.
- Program-officer and reviewer login succeeded; reviewer access to staff-only users was rejected with 403.
- Application pagination and reviewer-scoped detail/rubric access succeeded.
- Reviewer assignment acceptance, criterion-weighted review submission, and lock-after-submit (409) succeeded.
- Final review moved the application to decision-ready; an authorized funding decision and decision history succeeded.
- CSV export succeeded.
- COI declaration blocked submission and reassignment; after documented staff resolution reassignment succeeded and duplicate assignment was rejected.
- Private document upload, assigned-reviewer download, removal, and unsupported-file rejection all behaved as intended.
- Refresh-token rotation and replay rejection were verified, followed by logout.
- Frontend loaded the authenticated application list and application detail against the API.

## Security audit result

`npm audit --omit=dev` still reports 4 high-severity findings in the Prisma 6.19.3 configuration/tooling dependency chain (`deepmerge-ts` and `effect`, through `@prisma/config`). Fixing this by moving to a patched Prisma major requires a separate Prisma adapter/configuration migration; the existing PostgreSQL integration was kept on Prisma 6 rather than applying a breaking upgrade without full compatibility validation. Treat this as a release blocker for production deployment.

## Coverage limits

The automated suite does not yet include a reusable API integration suite. The live checks above are manual/ephemeral HTTP verification, not committed test cases. Production needs automated endpoint tests for authorization, COI, transaction races, CSV safety, document access, and refresh rotation, plus a security review and deployment/recovery tests.
