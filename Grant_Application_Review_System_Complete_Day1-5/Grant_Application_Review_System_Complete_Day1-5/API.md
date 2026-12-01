# API reference (prefix `/api/v1`)
All protected endpoints require `Authorization: Bearer <accessToken>`.

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public | Health check |
| POST | `/auth/login` | Public | Login; returns access and refresh tokens |
| POST | `/auth/refresh` | Public | Rotate refresh token |
| POST | `/auth/logout` | Public | Revoke refresh token |
| GET | `/auth/me` | Authenticated | Current user |
| GET/POST | `/applications` | Authenticated / Officer+ for create | List/search and create applications |
| GET | `/applications/:id` | Assigned reviewer or staff | Application detail, comments, timeline, assignments |
| PATCH | `/applications/:id/status` | Officer+ | Change lifecycle status |
| POST | `/applications/:id/comments` | Authenticated | Add comment |
| GET | `/reviews/reviewers` | Officer+ | Active reviewers |
| POST | `/reviews/assignments` | Officer+ | Assign one reviewer (COI checked) |
| POST | `/reviews/assignments/bulk` | Officer+ | Bulk assignments, per-row outcomes |
| POST | `/reviews/conflicts` | Assigned reviewer | Declare conflict |
| POST | `/reviews/assignments/:id/accept` | Reviewer | Accept assignment |
| POST | `/reviews/assignments/:id/submit` | Reviewer | Submit score and narrative |
| POST | `/reviews/applications/:id/decision` | Officer+ | Record final decision |
| GET | `/reports/summary` | Officer+ | Dashboard counts |
| GET | `/reports/applications.csv` | Officer+ | CSV export |
| GET | `/reports/individual/:id` | Officer+ | Individual application report |
| GET | `/notifications` | Authenticated | Current user's notifications |
| PATCH | `/notifications/:id/read` | Owner | Mark notification read |

Bulk body:
```json
{"assignments":[{"applicationId":"...","reviewerId":"...","dueAt":"2026-12-15T00:00:00.000Z"}]}
```
Review body:
```json
{"score":85,"recommendation":"RECOMMEND","strengths":"...","concerns":"...","comments":"..."}
```
