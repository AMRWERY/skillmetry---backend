# 04 — Backend Project Structure

> **Decided 2026-12-30** ([design](superpowers/specs/2026-12-30-backend-auth-design.md)): the database is libSQL (a local file, Turso when hosted); there is one staff account, `admin@code95.com`, and no evaluator accounts, so read "evaluator" below as the admin; candidates (the `trainee` role) register themselves; the admin handles password resets.

The backend is a standalone Express 5 + TypeScript project (npm), a modular monolith over libSQL. The frontend is a separate project that consumes `/api/v1`.

## 1. Layout

```text
backend/
├── src/
│   ├── app.ts
│   ├── server.ts
│   ├── config/                       # Env validation (fail fast at startup)
│   ├── contracts/                    # Zod schemas + API DTO types
│   ├── scoring-engine/               # Pure deterministic scoring/rules (no DB/HTTP)
│   ├── database/                     # pool.ts, transaction helpers
│   ├── middleware/
│   ├── modules/
│   │   ├── auth/  users/  trainees/  cohorts/  skills/  question-bank/
│   │   ├── assessments/  reviews/  evaluations/  tracks/  roadmaps/
│   │   └── assignments/  reports/  notifications/  audit/
│   ├── integrations/
│   │   ├── email/
│   │   └── storage/
│   ├── shared/
│   │   ├── errors/  http/  logging/  security/
│   └── tests/
├── database/
│   ├── migrations/                   # Versioned SQL migrations
│   ├── seeds/                        # Idempotent reference data
│   └── schema.sql                    # Baseline DDL (to be written)
├── docs/
├── package.json
└── tsconfig.json
```

## 2. Module conventions

Example `modules/assessments/`:

```text
assessments/
├── assessments.routes.ts
├── assessments.controller.ts
├── assessments.service.ts
├── assessments.repository.ts
├── assessments.schemas.ts
├── assessments.policy.ts
├── assessments.mapper.ts
├── assessments.types.ts
└── assessments.test.ts
```

- **routes:** HTTP endpoints and middleware wiring.
- **controller:** translate HTTP request/response; no business policy.
- **service:** use cases, authorization scope, transaction boundaries.
- **repository:** SQL only; no HTTP concerns.
- **schemas:** request validation (Zod).
- **policy:** role and resource-level access decisions.
- **mapper:** safe DTO shaping; trainee DTOs must omit hidden fields (answer keys, evaluator notes).
- **types:** module-local types.

For complex modules, split by use case (e.g. `attempts/`, `authoring/`) rather than one giant service. Modules call each other's public service interface only, never another module's repository or tables.

## 3. Naming rules

- Database tables/columns: snake_case, plural table names.
- API routes: plural resources, kebab-case where appropriate.
- Use explicit domain terms: `assessment_attempt`, `skill_evaluation`, `roadmap_item`.
- Types/interfaces: descriptive nouns; no `I` prefix.

## 4. Environment variables

```dotenv
NODE_ENV=development
WEB_ORIGIN=http://localhost:3000
API_PORT=4000
DB_PATH=./data/skillmetry.db
SESSION_SECRET=
STORAGE_ENDPOINT=
STORAGE_BUCKET=
STORAGE_ACCESS_KEY_ID=
STORAGE_SECRET_ACCESS_KEY=
EMAIL_FROM=
EMAIL_PROVIDER_API_KEY=
```

Validate once at startup; fail fast on missing secrets. Do not commit real `.env` files. `WEB_ORIGIN` drives CORS/origin checks for the separate frontend.

## 5. Contracts shared with the frontend

`src/contracts` is the source of truth for DTOs. The frontend mirrors the types it needs (or generates them later); the two projects do not share a package.
