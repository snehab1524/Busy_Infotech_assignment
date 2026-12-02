# AI Prompts and Assistance Log

This file records AI assistance used for this project. Keep it accurate: add prompts in the order they are actually used, including failed prompts and the corrections made. Do not claim that AI-generated code was independently tested unless it was run and verified.

## Day 1 – Planning and project foundation

### Prompt 1 – Understand the assignment

**Prompt used (summary):** Explain the Grant Application Review assignment in simple language, break it into modules/pages/database tables, and suggest a practical implementation order using React, Node.js, Express, and MySQL.

**Purpose:** Turn the brief into a development plan before coding.

**Outcome:** Identified the two roles, ten required modules, initial data entities, and a six-session implementation sequence.

### Prompt 2 – Build the Day 1 starter project

**Prompt used (summary):** Create a GitHub-ready Day 1 foundation containing a React/Vite frontend, Express backend, MySQL connection configuration, initial relational schema, health check, README, and the five required documentation files. Keep unfinished workflow features clearly marked as planned.

**Purpose:** Generate the initial project scaffold and documentation.

**Outcome:** Created the starter structure, health endpoint, dashboard shell, SQL schema, and initial docs. The scaffold still needs to be installed and run in the developer's local environment.

## Design correction caught during review

The first assignment-table design considered a permanent unique constraint on `(application_id, reviewer_id)`. On reviewing the requirement to remove an incomplete assignment and potentially assign that reviewer again later, this constraint was found to be too restrictive. It was removed from the schema. The backend will instead prevent duplicate *active* assignments transactionally while preserving removed assignment history.

This is recorded as a design correction, not as a claim that a runtime test failed. Add an actual failed AI prompt/output here if one occurs during later implementation, including the exact prompt, what was wrong, and how it was verified/fixed.

## Verification note

AI assistance was used to draft the starter code and documentation. Before submission, the developer must run the installation, database schema, health endpoint, frontend build, and relevant tests locally; then update this file with the actual commands, results, and any corrections made.
