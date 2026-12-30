# 02 — System Architecture

> **Decided 2026-12-30** ([design](superpowers/specs/2026-12-30-backend-auth-design.md)): the database is libSQL (a local file, Turso when hosted); there is one staff account, `admin@code95.com`, and no evaluator accounts, so read "evaluator" below as the admin; candidates (the `trainee` role) register themselves; the admin handles password resets.

## 1. Architecture decision

Use a **Modular Monolith** with two independently deployable applications, kept as two separate projects (`frontend/` and `backend/`, each with its own npm package):

- Nuxt 4 web application for staff and trainee experiences.
- Express 5 API for authentication, domain rules, assessment, scoring, reporting, and persistence.

The backend holds API contracts (`src/contracts`), validation schemas, and the pure scoring engine (`src/scoring-engine`); the frontend mirrors the DTO types it needs. Modules are separated by business capability, but they are not separate microservices. This is an intentional MVP trade-off: fewer deployment and operational concerns while retaining clear boundaries.

## 2. High-level system context

```mermaid
flowchart LR
  A[Admin] --> WEB[Nuxt Web App]
  E[Evaluator] --> WEB
  T[Trainee] --> WEB
  WEB --> API[Express API]
  API --> DB[(libSQL)]
  API --> FILES[(Private Object Storage)]
  API --> MAIL[Company Email Provider]
  API --> SCORE[Shared Scoring Engine]
  API --> LOG[Audit Log]
```

The API is the only application allowed to read/write the production database. The browser never connects directly to the database or object-storage credentials.

## 3. Technology baseline

| Layer | Choice | Notes |
|---|---|---|
| Web | Nuxt 4.7.1 + Vue 3 | Nuxt 4 stable line; use the latest compatible patch pinned by lockfile. |
| Language | TypeScript | Strict mode in both frontend and backend. |
| Styling | Tailwind CSS 4.3 | Design tokens are CSS variables; keep components semantic. |
| State | Pinia | UI/session state only; server data remains API-managed. |
| API | Node.js 26 Active LTS + Express 5.3 | Verify host/runtime support before deployment. |
| Database | libSQL | A local SQLite file in development; Turso when hosted. |
| Validation | Zod (shared contracts) | Validate at API boundary and form boundary. |
| Query layer | `@libsql/client` | Explicit SQL and migrations; no ORM. |
| Tests | Vitest + Supertest + Playwright | Unit, API integration, and end-to-end coverage. |
| Files | Private S3-compatible object storage | Uploads only; never store arbitrary executable content for execution. |
| Package manager | npm (one lockfile per project) | `frontend/` and `backend/` are independent projects. |

Versions are a baseline snapshot, not a forever pin. Before implementation, verify current supported patches and security advisories, then commit the exact package lockfile.

## 4. Runtime containers

### Web application

- Renders staff and trainee layouts.
- Calls API through a typed client.
- Uses server-side route middleware for navigation UX, but API remains the security boundary.
- Does not contain secret credentials or answer keys.
- Uses server-rendering only where it improves first load; authenticated private data must not leak through shared caches.

### API application

- Authentication and session handling.
- RBAC and resource-scope checks.
- Domain services for each module.
- Validation, transaction orchestration, and error mapping.
- Repositories own SQL queries.
- Writes audit events for sensitive operations.

### libSQL

- Source of truth for user, assessment, answer, score, recommendation, roadmap, and audit data.
- Use transactions for final submissions and review completion.
- Use row-level ownership and authorization predicates in service/repository design; do not rely on UI filters.

### Private file storage

- Store practical task attachments and optional evidence files.
- Persist object key, content type, size, uploader, and checksum in database.
- Issue short-lived signed download URLs only after authorization.
- Validate MIME type and file size; treat filenames as untrusted input.

## 5. Backend module boundaries

```mermaid
flowchart TB
  HTTP[HTTP / Middleware]
  AUTH[Identity & Access]
  PEOPLE[Trainees & Cohorts]
  TAX[Skill Taxonomy]
  BANK[Question Bank]
  ASM[Assessments & Attempts]
  REVIEW[Practical Review]
  EVAL[Skill Evaluation]
  TRACK[Tracks & Recommendation]
  ROAD[Roadmaps & Progress]
  REPORT[Reporting]
  AUDIT[Audit & Notifications]
  DB[(libSQL)]
  HTTP --> AUTH
  HTTP --> PEOPLE
  HTTP --> TAX
  HTTP --> BANK
  HTTP --> ASM
  HTTP --> REVIEW
  HTTP --> EVAL
  HTTP --> TRACK
  HTTP --> ROAD
  HTTP --> REPORT
  AUTH --> DB
  PEOPLE --> DB
  TAX --> DB
  BANK --> DB
  ASM --> DB
  REVIEW --> DB
  EVAL --> DB
  TRACK --> DB
  ROAD --> DB
  REPORT --> DB
  AUDIT --> DB
```

Modules may call another module's public service interface, not its private repository or internal tables. Avoid circular imports. Shared utilities must remain generic; business rules belong to the owning module.

## 6. Core data flow: assessment to recommendation

1. Evaluator creates an `assessment_assignment` referencing an immutable `assessment_version`.
2. API checks the trainee is eligible and creates an `assessment_attempt`.
3. Trainee answers are validated against the attempt and saved to `attempt_answers`.
4. Final submission closes the attempt transactionally and grades objective items.
5. Practical task submissions are stored as URLs and protected object keys.
6. Evaluator scores practical work through rubric criteria; API normalizes criterion scores.
7. Scoring engine consumes versioned evidence and skill-weight mappings.
8. `skill_evaluations` stores the score, level, evidence coverage, calculation version, and evidence snapshot.
9. Recommendation engine evaluates versioned `track_rules` against the skill profile.
10. Evaluator approves or overrides the draft recommendation; the reason and actor are audited.
11. Roadmap assignment references a published roadmap version and creates trainee-specific items.

## 7. Scoring engine contract

Keep scoring as a pure TypeScript package with no database or HTTP dependency.

Inputs:

- Evidence items: skill ID, source type, normalized score 0–100, expected weight, available weight, evidence ID, assessment/rubric version.
- Skill policy: theory/practical target weights, minimum coverage, proficiency thresholds.
- Calculation version.

Outputs:

- Score 0–100 or `null` if no evidence exists.
- Proficiency band.
- Evidence coverage 0–1.
- Per-source breakdown.
- Evidence references.
- Warnings (e.g., missing practical evidence, low coverage, stale evidence).

Do not convert a missing score to zero. Do not return a confident level if evidence coverage is below the configured minimum; return `provisional` / `needs_more_evidence`.

## 8. API design conventions

- Prefix: `/api/v1`.
- JSON request/response; ISO-8601 UTC timestamps.
- Cursor or page-based pagination for all unbounded lists.
- Consistent error shape: `code`, `message`, optional `fieldErrors`, `requestId`.
- Validate params, query, body, and upload metadata.
- Use idempotency keys for final assessment submission and similar retryable writes.
- Use optimistic concurrency (`version` or `updated_at`) when editing shared content.
- Never return hidden question keys or evaluator-only feedback in trainee endpoints.

### Suggested endpoint groups

| Group | Example endpoints |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` |
| Users | `GET/POST /users`, `PATCH /users/:id`, `POST /users/:id/invite` |
| Trainees | `GET/POST /trainees`, `GET/PATCH /trainees/:id`, `GET /trainees/:id/timeline` |
| Skills | `GET/POST /skill-categories`, `GET/POST /skills`, `PATCH /skills/:id` |
| Questions | `GET/POST /questions`, `PATCH /questions/:id`, `POST /questions/:id/publish` |
| Assessments | `GET/POST /assessment-templates`, `POST /assessment-templates/:id/versions`, `POST /assessment-assignments` |
| Attempts | `POST /assessment-assignments/:id/start`, `PUT /attempts/:id/answers/:questionId`, `POST /attempts/:id/submit` |
| Reviews | `GET /reviews/queue`, `POST /practical-submissions/:id/reviews` |
| Evaluation | `GET /trainees/:id/skill-profile`, `POST /trainees/:id/evaluations/recalculate` |
| Tracks | `GET/POST /tracks`, `POST /recommendations/:id/approve`, `POST /recommendations/:id/override` |
| Roadmaps | `GET/POST /roadmap-templates`, `POST /trainees/:id/roadmaps`, `PATCH /roadmap-items/:id/progress` |
| Reports | `GET /reports/overview`, `GET /reports/trainees`, `GET /reports/exports` |
| Audit | `GET /audit-events` |

## 9. Authentication and security

Recommended internal-user flow:

- Candidates register themselves; the admin account is seeded from `ADMIN_PASSWORD`.
- Hash passwords with bcrypt.
- Prefer a same-site, `HttpOnly`, `Secure` session cookie with refresh rotation; do not store long-lived access tokens in `localStorage`.
- If cookie authentication is used, implement CSRF protections appropriate to the deployment and configure strict CORS/origin checks.
- Use short access-token/session lifetimes and rotate/revoke refresh sessions.
- Add login throttling, generic auth errors, password reset throttling, and session revocation.
- Use RBAC plus ownership/scope checks in every protected service method.
- Audit user invites, deactivation, assessment publication, manual score edits, recommendation overrides, roadmap publication, and data exports.
- Store secrets in deployment secret management, not `.env` committed to git.
- Add security headers, body size limits, upload scanning/policy, and dependency scanning.

## 10. Deployment topology

MVP deployment:

- `web`: Nuxt app on a Node-compatible platform.
- `api`: Express service on a Node-compatible platform.
- `database`: Turso, with backups.
- `object-storage`: private bucket for attachments.
- `email`: company SMTP/provider for invitations and notifications.

Use separate dev/staging/production environments. Staging should use synthetic trainee data. Run migrations as a controlled release step. Monitor API errors, authentication failures, database health, and backup success. Document restore tests.

## 11. Observability

- Structured logs with request ID, actor ID where safe, module, and duration.
- Never log passwords, session tokens, correct answers, full private submissions, or unnecessary personal data.
- Capture API latency, 4xx/5xx counts, failed grading jobs (if added), upload errors, and database pool saturation.
- Add audit logs for business accountability; application logs are not a replacement for audit logs.

## 12. Future architecture extensions

Only add when validated by product need:

- Isolated code runner (separate ephemeral containers/VMs, no production secrets, network disabled by default, strict CPU/memory/time limits, disposable filesystem).
- Queue/worker for long-running exports, mail, and reassessment recalculation.
- AI-assisted feedback as a suggestion to evaluators, never as an unreviewed final score.
- Additional tracks as data/configuration where possible, without changing core evaluation contracts.
