# Security notes

## Implemented controls

- Passwords use Argon2id. The seed requires a configured password and does not embed a credential in source.
- Access JWTs use a required secret; refresh tokens are random, SHA-256 hashed in PostgreSQL, single-use, and rotated atomically.
- Login and refresh routes are rate-limited; Helmet, a configured CORS origin, request-size limits, Zod validation, and role middleware are enabled.
- Reviewer data access is scoped to assignments. COI, application status, assignment capacity, review locking, and decision requirements are enforced by the API.
- Internal comments are excluded from reviewer detail responses. CSV cells are escaped to reduce spreadsheet formula injection.
- Uploads use random storage names, 10 MB limit, PDF/PNG/JPEG allow-list and signature checks. Files are outside the web root and require an authorized download.
- Prisma uses parameterized queries; database credentials are provided through environment variables.

## Deployment requirements and limitations

- Never commit `.env`, production secrets, database dumps, private uploads, or real applicant data.
- Configure strong, unique database/JWT/seed passwords and TLS before exposing any endpoint.
- Refresh tokens are returned in the JSON response and the frontend stores them in local storage for this local starter. Production should use secure HttpOnly SameSite cookies plus a CSRF strategy.
- The rate limiter is in-memory and is not shared across API instances.
- Uploaded evidence is not malware-scanned; local disk storage is not durable/shared storage.
- Email delivery, scheduled deadline reminders, centralized monitoring, account lockout, and production backup/retention policies are not configured.
- The production-only npm audit reports four high-severity issues in Prisma 6.19.3's `@prisma/config` dependency chain (`deepmerge-ts` and `effect`). Resolve these with a separately validated Prisma upgrade before production release.
- The current roles do not include an applicant self-service role. Staff-created applications do not implement applicant signup.
- Review data access, retention, privacy notices, operational alerts, and backup restoration should be reviewed for the deploying organization.
