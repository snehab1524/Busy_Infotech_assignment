# Testing

Backend unit tests are in `backend/src/utils/scoring.test.ts`.

Run:
```bash
npm run test
```

Covered cases:
1. Empty score list returns null.
2. Multiple reviewer scores are averaged.
3. Single score returns itself.
4. Fractional averages are preserved.
5. Zero scores are handled correctly.

Recommended next integration tests: login/refresh rotation, role rejection, conflict-blocked assignment, conflict-blocked review submission, bulk assignment partial failure, decision status mapping, CSV escaping, and reviewer access isolation. The current automated suite is intentionally explicit about the tests that exist; it does not claim unimplemented integration coverage.
