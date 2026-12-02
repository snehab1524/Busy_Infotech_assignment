# AI Prompts & Development Assistance Log

## Project: Grant Orbit – Grant Application Review & Management System
**Project Name:** Grant Orbit
**Project Type:** Full-Stack Web Application
**Purpose:** Centralized grant application management, reviewer coordination, evaluation, and transparent funding decisions.

---

## 1. Introduction
This document maintains a chronological record of AI assistance used during the planning, architecture, development, debugging, and documentation of Grant Orbit.

AI tools were used as development assistants to understand requirements, explore technical approaches, generate implementation drafts, improve workflows, identify potential edge cases, and prepare project documentation.

The objective was not simply to generate code, but to develop a structured, scalable, maintainable, and role-based grant management platform.

All prompts and corrections should be recorded in the order they are actually used. Generated code is not considered independently verified until it has been executed and tested in the development environment.

---

# Day 1 – Requirement Analysis & Project Foundation

### Prompt 1 – Understanding the Assignment
**Prompt Used (Summary):**

Analyze the Grant Application Review assignment in detail. Explain its real-world purpose, identify the problems it aims to solve, break down the requirements into functional modules, user roles, database entities, and development milestones. Recommend a practical full-stack architecture.

**Purpose:**

Understand the complete assignment before beginning implementation and avoid building disconnected features without a defined workflow.

**Outcome:**

- Identified the grant application lifecycle.
- Established the initial role-based architecture.
- Identified core modules for application management, reviewer assignment, conflict checking, evaluation, and decision tracking.
- Prepared an implementation roadmap.
- Established the need for relational data management and historical activity records.

### Prompt 2 – Generate the Initial Project Foundation
**Prompt Used (Summary):**

Create a GitHub-ready full-stack project foundation using React, Vite, Node.js, Express, and a relational database. Include frontend and backend folder structures, environment configuration, database initialization, health-check endpoint, initial dashboard layout, README, and development documentation.

**Purpose:**

Establish a maintainable foundation before implementing complex business workflows.

**Outcome:**

- Initial frontend and backend structure.
- Express server foundation.
- Database configuration draft.
- Initial schema and application structure.
- Project documentation and setup instructions.

### Design Correction – Assignment History
The initial assignment design considered a permanent unique constraint on the combination of application ID and reviewer ID.

During requirement review, this approach was identified as restrictive because an incomplete or removed reviewer assignment may need to be recreated later.

**Correction:**

The design was revised to preserve assignment history while preventing duplicate active assignments through backend validation and transactional database operations.

This was recorded as a design improvement rather than a failed runtime test.

---

# Day 2 – Database Architecture & Authentication Planning

### Prompt 3 – Database Architecture Review
**Prompt Used (Summary):**

Design a normalized relational database for Grant Orbit. Identify the entities, relationships, foreign keys, constraints, indexes, and historical records needed to support multiple users, grant programs, applications, assignments, conflict declarations, evaluations, second opinions, and decisions.

**Purpose:**

Create a database structure that supports the complete grant management lifecycle rather than only basic CRUD operations.

**Outcome:**

The database design was expanded to consider:

- User accounts and role management.
- Grant programs and funding opportunities.
- Grant applications and supporting documents.
- Reviewer assignments and assignment history.
- Conflict-of-interest declarations.
- Evaluation criteria and reviewer scores.
- Second-opinion requests.
- Final recommendations and decisions.
- Notifications and activity logs.

### Prompt 4 – Database Technology Revision
**Prompt Used (Summary):**

Revise the previously proposed MySQL database architecture to PostgreSQL. Update the schema, relationships, database connection configuration, SQL queries, data types, constraints, indexes, and project documentation. Ensure that the revised implementation consistently uses PostgreSQL instead of mixing database technologies.

**Purpose:**

Standardize the entire application around PostgreSQL and avoid database-specific inconsistencies.

**Outcome:**

- PostgreSQL established as the target database.
- Database configuration and schema require PostgreSQL compatibility.
- Environment variables and connection settings aligned with the selected database.
- Documentation updated to reflect the database technology change.

### Prompt 5 – Authentication and Role-Based Access
**Prompt Used (Summary):**

Design a secure signup and login system for Grant Orbit with separate access permissions for administrators, program officers, and reviewers. Explain registration, login, password hashing, JWT authentication, middleware, protected routes, role verification, and account status management.

**Purpose:**

Establish a consistent authentication system and ensure that users can only access authorized functionality.

**Outcome:**

Defined the authentication architecture around:

- Secure password hashing.
- JWT-based authentication.
- Role-based authorization.
- Protected frontend routes.
- Backend authentication middleware.
- Role-specific dashboards.
- Account activation and access restrictions.

---

# Day 3 – Role-Based Workflows & Business Logic

### Prompt 6 – Define Responsibilities of Every User Role
**Prompt Used (Summary):**

Design complete and distinct workflows for the Administrator, Program Officer, and Reviewer. Explain what each role can create, view, update, approve, assign, evaluate, and manage. Define at least ten meaningful responsibilities or goals for each role and explain the interaction between the three roles.

**Purpose:**

Avoid making the platform a collection of generic dashboards with identical functionality.

**Outcome:**

Established three separate operational perspectives.

**Administrator:**

- Manage users and permissions.
- Control program officer and reviewer accounts.
- Monitor platform-wide activity.
- Manage organizational settings.
- Review audit records.
- Monitor application statistics.
- Maintain platform-level access control.
- Track operational performance.
- Monitor account status.
- Oversee system-wide administration.
**Program Officer:**

- Create and manage grant programs.
- Review incoming applications.
- Verify application completeness.
- Assign suitable reviewers.
- Monitor reviewer workloads.
- Review conflict declarations.
- Replace or reassign reviewers.
- Request additional opinions.
- Compare evaluation results.
- Prepare funding recommendations.
**Reviewer:**

- Access assigned applications.
- Review supporting documents.
- Declare potential conflicts of interest.
- Accept or decline assignments.
- Submit structured evaluations.
- Provide scores and written feedback.
- Save incomplete evaluations.
- Submit completed assessments.
- Respond to second-opinion requests.
- Track review history and deadlines.

### Prompt 7 – End-to-End Grant Workflow
**Prompt Used (Summary):**

Design the complete application lifecycle from grant program creation to final funding decision. Include state transitions, business rules, validation requirements, assignment management, conflict resolution, evaluation submission, second opinions, and audit history.

**Purpose:**

Define the actual business logic that connects all modules.

**Outcome:**

Established a structured workflow:

1. Grant program creation.
2. Application submission.
3. Application verification.
4. Reviewer selection.
5. Conflict-of-interest declaration.
6. Assignment confirmation.
7. Proposal evaluation.
8. Second-opinion request when required.
9. Evaluation comparison.
10. Final recommendation and decision recording.

---

# Day 4 – Advanced Features & Platform Improvements

### Prompt 8 – Intelligent Reviewer Assignment
**Prompt Used (Summary):**

Develop a reviewer assignment approach that considers reviewer expertise, application category, availability, existing workload, assignment status, and conflict-of-interest declarations. Explain how assignments should be validated and how reassignment should preserve historical records.

**Purpose:**

Make reviewer allocation more reliable and prevent unfair or invalid assignments.

**Outcome:**

Identified assignment validation rules and a workload-aware allocation approach.

### Prompt 9 – Conflict-of-Interest Management
**Prompt Used (Summary):**

Design a complete conflict-of-interest workflow. Reviewers should be able to declare conflicts, provide explanations, and be prevented from evaluating applications where a conflict has been confirmed. Program officers should be able to review declarations and arrange reassignment.

**Purpose:**

Introduce fairness, accountability, and transparency into grant evaluation.

**Outcome:**

Defined conflict declaration, review, resolution, and reassignment requirements.

### Prompt 10 – Evaluation and Second-Opinion System
**Prompt Used (Summary):**

Design a structured evaluation module with configurable scoring criteria, written feedback, evaluation submission, status tracking, and second-opinion requests. Ensure that submitted evaluations have appropriate validation and that changes are traceable.

**Purpose:**

Support consistent proposal evaluation and handle disagreements or insufficient assessments.

**Outcome:**

Identified evaluation records, scoring structures, submission states, and second-opinion workflows.

### Prompt 11 – Activity Tracking and Notifications
**Prompt Used (Summary):**

Design a centralized notification and activity-tracking system. Record important actions such as application submissions, reviewer assignments, conflict declarations, evaluation submissions, reassignment, and final decisions.

**Purpose:**

Improve communication and provide a reliable record of important platform activities.

**Outcome:**

Established requirements for notification records, activity history, timestamps, and role-specific visibility.

---

# Day 5 – Complete Project Integration & Quality Review

### Prompt 12 – Full Project Integration
**Prompt Used (Summary):**

Integrate the previously planned modules into a cohesive full-stack application. Organize frontend pages, backend routes, controllers, services, database models, middleware, reusable components, and configuration. Ensure that the authentication system, role-based dashboards, grant workflows, and database relationships are consistent.

**Purpose:**

Move from separate feature implementations towards a unified application.

**Outcome:**

Established the integration requirements for:

- Frontend and backend communication.
- Authentication and authorization.
- Role-specific dashboards.
- Application management.
- Reviewer assignment.
- Evaluation workflows.
- Conflict management.
- Notifications.
- Reporting and audit history.

### Prompt 13 – Identify Missing Features and Inconsistencies
**Prompt Used (Summary):**

Review the complete Grant Orbit project against the original assignment. Identify missing features, incomplete business logic, inconsistent API contracts, database relationship problems, navigation issues, validation gaps, and security concerns. Provide a prioritized correction plan.

**Purpose:**

Identify gaps that may not be obvious when implementing modules individually.

**Outcome:**

Created a review checklist for integration, workflow completeness, security, and testing.

### Prompt 14 – GitHub-Ready Project Preparation
**Prompt Used (Summary):**

Prepare the project for GitHub submission. Include a complete folder structure, README, environment example, database setup instructions, API documentation, architecture documentation, development plan, and AI assistance log. Ensure that secrets and local configuration files are not committed.

**Purpose:**

Make the project understandable, reproducible, and suitable for technical evaluation.

**Outcome:**

Identified the documentation and configuration requirements for a professional repository.

---

# Development Corrections & Design Decisions
The following section records important design decisions and corrections made during AI-assisted development.

Area | Design consideration

Database | Changed the planned database from MySQL to PostgreSQL.

Assignment history | Avoid permanent uniqueness that prevents historical reassignment.

Authentication | Separate authentication from role-based authorization.

User roles | Give each role distinct responsibilities and permissions.

Conflict management | Prevent confirmed conflicted reviewers from evaluating applications.

Evaluations | Preserve submitted evaluation records and track changes appropriately.

Second opinions | Support additional review without losing previous assessments.

Audit history | Maintain traceability for important actions.

Configuration | Use environment variables instead of hardcoded credentials.

Security | Validate permissions on the backend, not only through frontend navigation.
These are design requirements and corrections. They should not be interpreted as proof that each feature has been implemented or tested.

---

# AI Assistance Guidelines
The following principles were followed while using AI assistance:

1. Understand requirements before generating implementation code.
2. Prefer modular and reusable architecture.
3. Maintain consistency between frontend, backend, and database.
4. Avoid hardcoded secrets and sensitive configuration.
5. Use role-based permissions for all protected operations.
6. Preserve important historical records.
7. Validate business rules on the backend.
8. Handle invalid states and edge cases.
9. Maintain clear documentation.
10. Verify generated code through actual execution and testing.

---

# Verification & Testing Record
AI-generated code and recommendations are considered implementation drafts until verified in the development environment.

The following checks must be performed and their actual results recorded before submission.

Verification item | Status

Frontend dependency installation | Pending verification

Backend dependency installation | Pending verification

PostgreSQL connection | Pending verification

Database schema execution | Pending verification

Backend health endpoint | Pending verification

Frontend development server | Pending verification

Signup and login | Pending verification

JWT authentication | Pending verification

Role-based authorization | Pending verification

Application lifecycle | Pending verification

Reviewer assignment | Pending verification

Conflict-of-interest validation | Pending verification

Evaluation submission | Pending verification

Second-opinion workflow | Pending verification

Notification system | Pending verification

Frontend production build | Pending verification

Backend and API tests | Pending verification
**Important:** Update the verification status only after performing the corresponding check. Record actual commands, test inputs, outputs, and corrections where applicable.

---

# Conclusion
AI assistance contributed to the planning, architecture, implementation drafts, workflow design, debugging approach, and documentation of Grant Orbit.

The project focuses on solving a practical organizational problem: replacing fragmented grant application management through emails and spreadsheets with a centralized, structured, and transparent review platform.

The final objective is to deliver a maintainable application where administrators manage the platform, program officers coordinate grant activities, and reviewers perform structured evaluations through clearly defined workflows.

**Grant Orbit – Bringing Every Grant Decision into Focus.**