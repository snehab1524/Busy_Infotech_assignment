# GRANT ORBIT

## Project Development Plan
**Project Name:** Grant Orbit
**Project Type:** Full-Stack Grant Application Review & Management System
**Project Status:** Under Development
**Database:** PostgreSQL
**Frontend:** React.js + Vite
**Backend:** Node.js + Express.js
**Authentication:** JWT + bcrypt
**API Architecture:** RESTful APIs

---

# 1. Project Overview
Grant Orbit is a centralized grant application management and review platform designed to simplify how organizations manage funding programs, applications, reviewer assignments, proposal evaluations, and final funding decisions.

Traditional grant management processes often rely on emails, spreadsheets, and disconnected documents. These methods make it difficult to track applications, coordinate reviewers, identify conflicts of interest, balance workloads, and maintain transparent decision records.

Grant Orbit aims to replace these fragmented processes with a structured, role-based digital platform.

The system provides dedicated workspaces for three primary roles:

1. Administrator
2. Program Officer
3. Reviewer
Each role has clearly defined permissions and responsibilities, ensuring that users can perform their tasks without accessing unauthorized information.

---

# 2. Project Objectives
The major objectives of Grant Orbit are:

1. Centralize grant applications and supporting documents.
2. Provide secure user authentication and role-based access.
3. Allow administrators to manage platform users and permissions.
4. Enable program officers to create and manage grant programs.
5. Organize incoming applications through a structured workflow.
6. Simplify reviewer assignment and workload distribution.
7. Implement conflict-of-interest declaration and resolution.
8. Provide structured evaluation and scoring mechanisms.
9. Support second-opinion requests for additional review.
10. Maintain transparent funding recommendations and decisions.
11. Provide notifications and activity tracking.
12. Maintain historical records for accountability.
13. Generate useful operational reports and analytics.
14. Reduce manual coordination and administrative workload.

---

# 3. Technology Stack

Layer | Technology | Purpose

Frontend | React.js | User interface

Build Tool | Vite | Development and production builds

Styling | Tailwind CSS | Responsive interface

Routing | React Router | Navigation

API Communication | Axios / Fetch | Frontend-backend communication

Backend | Node.js | Server runtime

Framework | Express.js | REST API development

Database | PostgreSQL | Relational data storage

Database Library | pg | PostgreSQL connectivity

Authentication | JWT | User authentication

Password Security | bcrypt | Password hashing

Validation | Express validation middleware | Input validation

File Upload | Multer | Application document uploads

API Testing | Postman | Endpoint testing

Version Control | Git and GitHub | Source code management
*The final dependency choices should match the actual implementation.*

---

# 4. System Architecture
Grant Orbit follows a modular three-layer architecture.

### 4.1 Presentation Layer
Built using React.js and Vite.

Responsibilities:

- Login and registration interfaces.
- Role-specific dashboards.
- Grant program management screens.
- Application submission and tracking.
- Reviewer assignment interface.
- Evaluation forms.
- Conflict declaration interface.
- Notifications and reports.

### 4.2 Application Layer
Built using Node.js and Express.js.

Responsibilities:

- Authentication and authorization.
- Business logic.
- Application lifecycle management.
- Reviewer allocation.
- Conflict validation.
- Evaluation processing.
- Second-opinion management.
- Notification generation.
- Audit logging.

### 4.3 Data Layer
Built using PostgreSQL.

Responsibilities:

- User information.
- Grant program records.
- Application information.
- Reviewer assignments.
- Conflict declarations.
- Evaluation records.
- Decision records.
- Notifications.
- Audit logs.

### Architecture Flow

```
             USER
              |
              v
       REACT FRONTEND
              |
              v
        API REQUESTS
              |
              v
       EXPRESS SERVER
              |
       AUTHENTICATION
              |
       ROLE AUTHORIZATION
              |
       BUSINESS LOGIC
              |
              v
        POSTGRESQL DB
              |
              v
       API RESPONSE
              |
              v
       REACT DASHBOARD
```

---

# 5. User Roles and Responsibilities

## 5.1 Administrator
The Administrator manages the overall platform.

### Main Responsibilities

1. Manage user accounts.
2. Create and manage program officer accounts.
3. Create and manage reviewer accounts.
4. Activate or deactivate accounts.
5. Assign and manage user roles.
6. Monitor all grant programs.
7. View platform-wide application statistics.
8. Monitor reviewer and program officer activity.
9. Access audit logs.
10. Monitor system activity and notifications.
11. Manage organizational settings.
12. Review operational reports.

### Administrator Dashboard
The dashboard should display:

- Total users.
- Active program officers.
- Active reviewers.
- Total grant programs.
- Total applications.
- Pending reviews.
- Completed evaluations.
- Recent platform activities.

## 5.2 Program Officer
The Program Officer manages the grant review lifecycle.

### Main Responsibilities

1. Create grant programs.
2. Update grant program details.
3. Define eligibility requirements.
4. Set application deadlines.
5. View submitted applications.
6. Verify application completeness.
7. Assign reviewers.
8. Monitor reviewer workloads.
9. Review conflict declarations.
10. Replace conflicted reviewers.
11. Request second opinions.
12. Compare reviewer evaluations.
13. Prepare funding recommendations.
14. Record or submit decisions according to authorized permissions.
15. Track application progress.

### Program Officer Dashboard
The dashboard should display:

- Managed grant programs.
- Total applications received.
- Applications awaiting verification.
- Applications awaiting reviewer assignment.
- Active reviewer assignments.
- Pending evaluations.
- Conflict declarations requiring attention.
- Second-opinion requests.
- Completed reviews.
- Final decision status.

## 5.3 Reviewer
The Reviewer evaluates assigned grant applications.

### Main Responsibilities

1. Access assigned applications.
2. View application details.
3. Review supporting documents.
4. Declare conflicts of interest.
5. Accept or decline assignments.
6. Submit conflict explanations.
7. Complete structured evaluations.
8. Provide scores.
9. Write assessment comments.
10. Save evaluation drafts.
11. Submit completed evaluations.
12. Respond to second-opinion requests.
13. Track deadlines.
14. View previous evaluation history.

### Reviewer Dashboard
The dashboard should display:

- Total assignments.
- New assignments.
- Pending evaluations.
- Completed evaluations.
- Declined assignments.
- Conflict declarations.
- Upcoming deadlines.
- Second-opinion requests.

---

# 6. Functional Modules

## Module 1 – Authentication and User Management
**Objective:** Provide secure access to the platform.

Features:

- User registration.
- User login.
- Password hashing.
- JWT token generation.
- Protected routes.
- Role-based access control.
- Account activation and deactivation.
- Logout and session handling.
Business Rules:

- Passwords must never be stored in plain text.
- Every protected API must verify authentication.
- Backend permissions must be checked independently of frontend navigation.
- Users must not be able to change their own role through an ordinary profile update.

## Module 2 – Grant Program Management
**Objective:** Allow program officers to manage funding opportunities.

Features:

- Create grant programs.
- Edit program information.
- Set eligibility criteria.
- Define funding limits.
- Set opening and closing dates.
- Publish or close programs.
- View program applications.
Business Rules:

- Only authorized program officers can manage their programs.
- Closed programs should not accept new applications.
- Changes to important program details should be traceable.

## Module 3 – Grant Application Management
**Objective:** Centralize applicant information and proposal records.

Features:

- Create applications.
- Submit application forms.
- Upload supporting documents.
- Track submission status.
- Verify application completeness.
- View application history.
Suggested application statuses:

```
DRAFT
  |
  v
SUBMITTED
  |
  v
UNDER_VERIFICATION
  |
  v
VERIFIED
  |
  v
UNDER_REVIEW
  |
  v
EVALUATION_COMPLETED
  |
  v
DECISION_PENDING
  |
  v
APPROVED / REJECTED
```
Additional statuses may include NEEDS_REVISION, WITHDRAWN, and ON_HOLD.

## Module 4 – Reviewer Management
**Objective:** Maintain reviewer profiles and expertise information.

Features:

- Create reviewer accounts.
- Manage expertise areas.
- Track reviewer availability.
- Monitor active assignments.
- View completed reviews.
- Track reviewer workload.

## Module 5 – Reviewer Assignment
**Objective:** Allocate suitable reviewers to applications.

Assignment considerations:

- Reviewer expertise.
- Application category.
- Reviewer availability.
- Existing workload.
- Previous assignments.
- Conflict-of-interest status.
Business Rules:

- Do not create duplicate active assignments.
- Do not assign reviewers with confirmed conflicts.
- Maintain removed assignment history.
- Allow authorized reassignment.
- Record assignment timestamps and reasons.

## Module 6 – Conflict-of-Interest Management
**Objective:** Ensure fair and unbiased evaluations.

Features:

- Reviewer conflict declaration.
- Conflict explanation.
- Conflict status tracking.
- Program officer review.
- Conflict approval or rejection.
- Reviewer replacement.
Suggested statuses:

```
NOT_DECLARED
DECLARED
UNDER_REVIEW
CONFIRMED
DISMISSED
RESOLVED
```
A reviewer with a confirmed conflict must not be permitted to submit an evaluation for the affected application.

## Module 7 – Evaluation and Scoring
**Objective:** Provide a structured proposal assessment process.

Features:

- Evaluation forms.
- Configurable scoring criteria.
- Reviewer comments.
- Draft evaluations.
- Final evaluation submission.
- Score summaries.
- Evaluation history.
Suggested evaluation criteria:

- Project feasibility.
- Innovation.
- Social impact.
- Budget justification.
- Sustainability.
- Organizational capability.
The scoring criteria and maximum values should be configurable by grant program.

## Module 8 – Second Opinion Management
**Objective:** Allow additional evaluation when the existing review is insufficient or requires further consideration.

Features:

- Second-opinion request.
- Reason for request.
- Additional reviewer assignment.
- Separate evaluation record.
- Comparison of assessments.
- Final review status.
Business Rules:

- Preserve original evaluation records.
- Record the reason for additional review.
- Prevent unauthorized modifications to submitted evaluations.
- Track second-opinion completion separately.

## Module 9 – Decision Management
**Objective:** Support transparent funding recommendations and final decisions.

Features:

- View submitted evaluations.
- Compare reviewer scores.
- Review comments.
- Prepare recommendations.
- Record final decisions.
- Add decision explanations.
- Track decision history.
Suggested decision statuses:

- PENDING.
- UNDER_CONSIDERATION.
- RECOMMENDED.
- APPROVED.
- REJECTED.
- ON_HOLD.
Only users with the appropriate permissions should finalize funding decisions.

## Module 10 – Notifications and Activity Logs
**Objective:** Improve communication and accountability.

Notifications may be generated for:

- New application submissions.
- Application verification.
- Reviewer assignments.
- Conflict declarations.
- Reassignment.
- Upcoming deadlines.
- Evaluation submissions.
- Second-opinion requests.
- Final decisions.
Activity logs should record:

- User performing the action.
- Action type.
- Related record.
- Timestamp.
- Relevant change information.

---

# 7. Database Planning
The application will use PostgreSQL with relational tables and appropriate foreign-key relationships.

### Proposed Database Tables

Table | Purpose

users | User accounts and roles

reviewer_profiles | Reviewer expertise and availability

grant_programs | Funding programs

applications | Submitted proposals

application_documents | Supporting files

reviewer_assignments | Assignment records and history

conflict_declarations | Conflict disclosures

evaluations | Reviewer assessments

evaluation_criteria | Scoring criteria

evaluation_scores | Individual criterion scores

second_opinion_requests | Additional review requests

decisions | Funding recommendations and decisions

notifications | User notifications

activity_logs | Historical activity tracking

### Database Design Principles

1. Use primary keys for entity identification.
2. Maintain foreign-key relationships.
3. Use transactions for critical multi-step operations.
4. Add indexes for frequently searched columns.
5. Maintain historical records.
6. Use appropriate timestamps.
7. Validate relationships at database and application levels.
8. Avoid unnecessary duplicate data.
9. Use database constraints for data integrity.
10. Prevent duplicate active assignments without preventing historical reassignment.

---

# 8. API Development Plan
APIs will follow a RESTful structure.

### Authentication APIs

```
POST   /api/auth/register
POST   /api/auth/login
GET    /api/auth/me
POST   /api/auth/logout
```

### User APIs

```
GET    /api/users
GET    /api/users/:id
POST   /api/users
PUT    /api/users/:id
PATCH  /api/users/:id/status
```

### Grant Program APIs

```
GET    /api/programs
POST   /api/programs
GET    /api/programs/:id
PUT    /api/programs/:id
DELETE /api/programs/:id
```

### Application APIs

```
GET    /api/applications
POST   /api/applications
GET    /api/applications/:id
PUT    /api/applications/:id
PATCH  /api/applications/:id/status
```

### Reviewer Assignment APIs

```
GET    /api/assignments
POST   /api/assignments
GET    /api/assignments/:id
PATCH  /api/assignments/:id/status
POST   /api/assignments/:id/reassign
```

### Conflict APIs

```
POST   /api/conflicts
GET    /api/conflicts
GET    /api/conflicts/:id
PATCH  /api/conflicts/:id/status
```

### Evaluation APIs

```
POST   /api/evaluations
GET    /api/evaluations
GET    /api/evaluations/:id
PUT    /api/evaluations/:id
POST   /api/evaluations/:id/submit
```

### Second Opinion APIs

```
POST   /api/second-opinions
GET    /api/second-opinions
PATCH  /api/second-opinions/:id/status
```

### Decision APIs

```
GET    /api/decisions
POST   /api/decisions
GET    /api/decisions/:id
PUT    /api/decisions/:id
```

### Notification APIs

```
GET    /api/notifications
PATCH  /api/notifications/:id/read
PATCH  /api/notifications/read-all
```
*These are planned API contracts. Final routes and methods may change according to the implemented controllers and permissions.*

---

# 9. Frontend Development Plan
The frontend will use a reusable component-based architecture.

### Public Pages

- Landing page.
- Login page.
- Registration page.
- About page.
- Contact page.

### Administrator Pages

- Administrator dashboard.
- User management.
- Program monitoring.
- Reviewer management.
- Reports and analytics.
- Activity logs.
- Platform settings.

### Program Officer Pages

- Program officer dashboard.
- Grant program management.
- Application management.
- Application details.
- Reviewer assignment.
- Conflict management.
- Evaluation monitoring.
- Second-opinion management.
- Decision management.

### Reviewer Pages

- Reviewer dashboard.
- My assignments.
- Application details.
- Conflict declaration.
- Evaluation form.
- Evaluation history.
- Second-opinion tasks.
- Notifications.

### Shared Components

- Navigation bar.
- Sidebar.
- Dashboard cards.
- Data tables.
- Search and filter components.
- Status badges.
- Modal dialogs.
- Confirmation dialogs.
- Forms.
- Notification panel.
- Loading states.
- Error messages.

---

# 10. Development Timeline
The project will be developed in structured phases.

Phase | Development Activity | Expected Deliverable

Day 1 | Requirement analysis and foundation | Project scaffold and documentation

Day 2 | Database architecture and authentication | PostgreSQL schema and authentication foundation

Day 3 | Role-based architecture and workflows | Three role-specific workflows

Day 4 | Advanced business logic | Assignment, conflict, and evaluation design

Day 5 | Project integration | Integrated project structure

Day 6 | Backend API completion | Core functional REST APIs

Day 7 | Frontend dashboard development | Role-based dashboard interfaces

Day 8 | Application and assignment workflows | Application and reviewer management

Day 9 | Evaluation and decision workflows | Evaluation, second opinions, and decisions

Day 10 | Notifications and analytics | Notifications, reporting, and activity logs

Day 11 | Integration and testing | Tested frontend-backend workflows

Day 12 | Bug fixing and security review | Improved stability and access control

Day 13 | Documentation and deployment preparation | Setup guide and deployment configuration

Day 14 | Final verification and submission | Submission-ready project
**Note:** The timeline is a proposed development schedule, not a claim that all phases have already been completed.

---

# 11. Two-Person Task Distribution
Development can be divided between two contributors to support parallel progress.

## Developer 1 – Frontend & User Experience
Primary responsibility: React frontend and user experience.

Tasks:

1. Landing page development.
2. Login and registration interfaces.
3. Role-based dashboard layouts.
4. Administrator dashboard.
5. Program officer dashboard.
6. Reviewer dashboard.
7. Application forms and details.
8. Reviewer assignment interface.
9. Conflict declaration interface.
10. Evaluation forms.
11. Notifications and reports UI.
12. Responsive design and frontend integration.

## Developer 2 – Backend & Database
Primary responsibility: Backend APIs and database architecture.

Tasks:

1. PostgreSQL configuration.
2. Database schema and migrations.
3. Authentication APIs.
4. JWT and authorization middleware.
5. User management APIs.
6. Grant program APIs.
7. Application management APIs.
8. Reviewer assignment logic.
9. Conflict-of-interest validation.
10. Evaluation and scoring APIs.
11. Second-opinion workflow.
12. Decision management.
13. Notifications and audit logs.
14. API testing and backend integration.

## Shared Responsibilities
Both developers should collaborate on:

- Requirement clarification.
- API contract definition.
- Database relationship review.
- Integration testing.
- Code reviews.
- Bug fixing.
- GitHub commits and pull requests.
- Final documentation.
- Deployment verification.
**Collaboration rule:** Frontend and backend development should follow agreed API contracts so that both developers can work independently without creating integration conflicts.

---

# 12. Testing Strategy
Testing will be performed at multiple levels.

### 12.1 Authentication Testing

- Valid login.
- Invalid login.
- Duplicate registration.
- Password hashing verification.
- Invalid or expired JWT.
- Unauthorized route access.

### 12.2 Role-Based Access Testing

- Administrator access.
- Program officer access.
- Reviewer access.
- Unauthorized role restrictions.
- Cross-user data access restrictions.

### 12.3 Application Testing

- Create an application.
- Update application details.
- Submit required documents.
- Validate missing information.
- Track application status.

### 12.4 Assignment Testing

- Assign a reviewer.
- Prevent duplicate active assignments.
- Prevent assignment to a confirmed conflicted reviewer.
- Remove and reassign reviewers.
- Preserve assignment history.

### 12.5 Evaluation Testing

- Save draft evaluation.
- Submit evaluation.
- Validate scores.
- Prevent unauthorized modifications.
- Request second opinion.
- Track review completion.

### 12.6 Integration Testing

- Frontend API communication.
- Backend database operations.
- Authentication across protected routes.
- Complete grant application lifecycle.
- Notification generation.
- Audit history.

---

# 13. Security and Reliability Plan
Security will be considered throughout development.

Planned measures:

1. Hash passwords using bcrypt.
2. Use JWT authentication.
3. Enforce role-based access control.
4. Validate and sanitize user input.
5. Use parameterized SQL queries.
6. Store credentials in environment variables.
7. Restrict file upload types and sizes.
8. Validate uploaded file access.
9. Prevent unauthorized application access.
10. Protect sensitive operations.
11. Use transactions for critical database operations.
12. Maintain activity logs.
13. Apply appropriate CORS configuration.
14. Avoid exposing sensitive information in API errors.

---

# 14. Deployment Plan
The deployment process will include:

### Frontend

- Production build using Vite.
- Environment-based API configuration.
- Deployment to a suitable frontend hosting provider.

### Backend

- Node.js and Express deployment.
- Production environment configuration.
- Secure database connectivity.
- API health-check endpoint.

### Database

- PostgreSQL hosting.
- Production schema migration.
- Secure connection credentials.
- Backup and recovery planning.

### Final Deployment Checks

- Verify frontend accessibility.
- Verify backend health endpoint.
- Verify PostgreSQL connection.
- Verify authentication.
- Verify role-specific access.
- Verify critical business workflows.
- Check production logs.
- Confirm no development secrets are exposed.

---

# 15. Documentation Deliverables
The repository should contain:

File | Description

README.md | Project overview and setup instructions

PLAN.md | Complete project development roadmap

ARCHITECTURE.md | System architecture and design

API_DOCUMENTATION.md | API endpoints and request details

DATABASE.md | Database schema and relationships

AI_PROMPTS.md | Chronological AI assistance record

CONTRIBUTING.md | Development and collaboration guidelines

.env.example | Required environment variable template

---

# 16. Definition of Done
A feature will be considered complete only when:

- Its frontend interface is implemented.
- Its backend functionality is implemented.
- Database integration works.
- Input validation is included.
- Role permissions are enforced.
- Relevant success and error states are handled.
- The feature has been tested.
- No critical integration issues remain.
- Relevant documentation is updated.
The project will be considered ready for submission when the main application lifecycle works from beginning to end and the critical security, database, and role-based workflows have been verified.

---

# 17. Future Enhancements
Potential future improvements include:

1. AI-assisted application categorization.
2. Automated reviewer recommendations.
3. Advanced reviewer workload balancing.
4. Duplicate application detection.
5. AI-assisted evaluation summaries with human oversight.
6. Advanced analytics and funding trend reports.
7. Email integration.
8. Automated deadline reminders.
9. Multi-organization support.
10. Digital approval and document signing.
11. Advanced export functionality.
12. Grant outcome and impact tracking.
These are future possibilities and are not part of the confirmed current implementation unless separately developed.

---

# 18. Final Project Vision
Grant Orbit aims to create a unified digital environment where every stage of grant management is organized, traceable, and transparent.

By combining structured application management, intelligent reviewer coordination, conflict-of-interest handling, standardized evaluations, and decision tracking, the platform will help grant-making organizations improve their operational efficiency and decision-making processes.

**Grant Orbit**

*One Platform. Every Grant. Complete Clarity.*

**Bringing Every Grant Decision into Focus.**