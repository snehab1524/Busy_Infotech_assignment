# Testing and verification

## Automated checks executed

- `npx prisma validate` — passed against the PostgreSQL schema.
- `npx prisma migrate status` — passed; all five checked-in migrations are applied.
- `npm run db:generate` — passed with Prisma Client 6.19.3.
- `npm run db:migrate` — passed; workflow migration applied without a reset.
- `npm run db:seed` — passed with an ephemeral environment-supplied password; existing demo passwords were not overwritten.
- `npm test` — passed: 4 files, 15 tests (scoring, application transitions/weighted-score behavior, CORS origin policy, and idempotent deadline reminders).
- `npm run test:integration` — passed: 3 PostgreSQL-backed API tests covering authentication/invitations, Admin account approval/security/settings boundaries, COI replacement-review decisions, and submitted-review reporting. Requires the configured local database.
- Backend `npm run build` — passed TypeScript compilation.
- Frontend `npm run build` — passed TypeScript checking and Vite production bundling.

## Live PostgreSQL/API checks executed

Against the local `grant_review` PostgreSQL database and running API:

- Health/readiness reported PostgreSQL connected.
- Landing page, shared sign-in page, and reviewer access-request form rendered in the browser; public navigation contains no Admin-only login or dashboard link.
- Public signup ignored a client-supplied `ADMIN` role, created only an inactive Reviewer account, and blocked sign-in until Admin approval. Approval notification and subsequent Reviewer login succeeded.
- Admin-created Program Officer login returned the database role; Program Officers could not create other Program Officer accounts, and Reviewers were denied user-administration APIs.
- Program-officer and reviewer login succeeded; reviewer access to staff-only users was rejected with 403.
- Application pagination and reviewer-scoped detail/rubric access succeeded.
- Reviewer assignment acceptance, criterion-weighted review submission, and lock-after-submit (409) succeeded.
- Final review moved the application to decision-ready; an authorized funding decision and decision history succeeded.
- CSV export succeeded.
- COI declaration blocked submission and reassignment; after documented staff resolution reassignment succeeded and duplicate assignment was rejected.
- Private document upload, assigned-reviewer download, removal, and unsupported-file rejection all behaved as intended.
- Refresh-token rotation and replay rejection were verified, followed by logout.
- Frontend loaded the authenticated application list and application detail against the API.
- Role-bound invitations were created and accepted for Reviewer and Program Officer users; a client-supplied Admin role was ignored, accepted tokens could not be reused, and a Program Officer could invite Reviewers but not Program Officers. Revocation blocked invitation validation.
- Password reset/change succeeded using temporary accounts; prior access and refresh sessions were rejected immediately, and reset-token replay was rejected. Forgot-password returned the documented SMTP-not-configured response.
- A conflicted reviewer's draft was excluded from individual score aggregates and CSV output after a replacement reviewer completed the review; the replacement-enabled application decision succeeded.
- The PostgreSQL reminder job created one notification for an assignment due within 24 hours and created no duplicate on a repeated run.

## Security audit result

`npm audit --omit=dev` still reports 4 high-severity findings in the Prisma 6.19.3 configuration/tooling dependency chain (`deepmerge-ts` and `effect`, through `@prisma/config`). Fixing this by moving to a patched Prisma major requires a separate Prisma adapter/configuration migration; the existing PostgreSQL integration was kept on Prisma 6 rather than applying a breaking upgrade without full compatibility validation. Treat this as a release blocker for production deployment.

## Coverage limits

The committed PostgreSQL API integration tests cover authentication/invitations, Admin approval/session revocation/password-reset/settings workflows, and a COI replacement-review decision path with submitted-review reporting. The wider grant lifecycle checks above remain manual/ephemeral HTTP verification. Production needs automated endpoint tests for bulk assignment, transaction races, CSV safety edge cases, document access, and additional role-bound review/decision cases, plus a security review and deployment/recovery tests.
