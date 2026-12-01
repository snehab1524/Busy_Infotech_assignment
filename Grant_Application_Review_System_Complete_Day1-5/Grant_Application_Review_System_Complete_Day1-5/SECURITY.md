# Security notes
- Do not commit `.env`, production secrets, database dumps, or real applicant data.
- Replace demo passwords and JWT secrets before exposing the application.
- Use HTTPS and secure, HttpOnly, SameSite refresh-token cookies in a production browser deployment; this starter returns the refresh token in the login response for local API testing.
- Add rate limiting, account lockout policy, CSRF protections if cookie auth is adopted, file scanning for uploaded evidence, and centralized security monitoring before production.
- Review data access and retention requirements for grant applicants and reviewers.
