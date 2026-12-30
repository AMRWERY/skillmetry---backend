# 03 — Database Schema & Data Model

> **Decided 2026-12-30** ([design](superpowers/specs/2026-12-30-backend-auth-design.md)): the database is libSQL (a local file, Turso when hosted); there is one staff account, `admin@code95.com`, and no evaluator accounts, so read "evaluator" below as the admin; candidates (the `trainee` role) register themselves; the admin handles password resets.

## 1. Design principles

- libSQL is the system of record. Column types below are conceptual; SQLite stores UUIDs, timestamps and JSON as text.
- Use UUID primary keys and UTC timestamps.
- Published assessment, rubric, track-rule, and roadmap versions are immutable.
- Store historical results and recommendation decisions; do not overwrite them when content changes.
- Keep missing data distinct from zero scores.
- Store raw answer payloads as JSONB where question types require flexible structures, but keep key relationships relational.
- Store private file object keys, not permanent public URLs.
- Every score must be traceable to evidence and a scoring-calculation version.

## 2. Entity groups

### Identity and organization

- `users`: staff and trainee login identities.
- `trainee_profiles`: trainee-specific profile data.
- `cohorts`, `cohort_members`: optional cohort grouping and evaluator assignment.

### Skill catalog

- `skill_categories`: e.g., Web Foundations, JavaScript, Vue, Nuxt.
- `skills`: individual measurable skills and required status.

### Assessment authoring and delivery

- `assessment_templates`, `assessment_versions`, `assessment_sections`.
- `questions`, `question_options`, `question_skill_weights`.
- `assessment_assignments`, `assessment_attempts`, `attempt_answers`.
- `practical_submissions`, `rubric_templates`, `rubric_criteria`, `practical_reviews`, `practical_review_scores`.

### Evaluation and recommendation

- `skill_evaluations`: calculated skill score, coverage, level, and calculation metadata.
- `skill_evaluation_evidence`: normalized evidence trace.
- `tracks`, `track_versions`, `track_skill_requirements`, `track_rules`.
- `recommendations`: generated recommendation and final evaluator decision.

### Learning and progress

- `roadmap_templates`, `roadmap_versions`, `roadmap_modules`, `roadmap_lessons`, `learning_resources`.
- `trainee_roadmaps`, `trainee_roadmap_items`.
- `assignments`, `assignment_submissions`.

### Governance

- `stored_files`, `audit_events`, `notifications`.

## 3. Relationship overview

```mermaid
erDiagram
  USERS ||--o| TRAINEE_PROFILES : has
  USERS ||--o{ ASSESSMENT_ASSIGNMENTS : receives
  ASSESSMENT_VERSIONS ||--o{ ASSESSMENT_ASSIGNMENTS : assigned_as
  ASSESSMENT_ASSIGNMENTS ||--o{ ASSESSMENT_ATTEMPTS : creates
  ASSESSMENT_ATTEMPTS ||--o{ ATTEMPT_ANSWERS : contains
  QUESTIONS ||--o{ ATTEMPT_ANSWERS : answered
  QUESTIONS ||--o{ QUESTION_SKILL_WEIGHTS : measures
  SKILLS ||--o{ QUESTION_SKILL_WEIGHTS : mapped_to
  USERS ||--o{ PRACTICAL_SUBMISSIONS : submits
  PRACTICAL_SUBMISSIONS ||--o{ PRACTICAL_REVIEWS : reviewed_by
  PRACTICAL_REVIEWS ||--o{ PRACTICAL_REVIEW_SCORES : scores
  SKILLS ||--o{ SKILL_EVALUATIONS : evaluated
  SKILL_EVALUATIONS ||--o{ SKILL_EVALUATION_EVIDENCE : supported_by
  TRACKS ||--o{ TRACK_VERSIONS : versions
  TRACK_VERSIONS ||--o{ RECOMMENDATIONS : recommended
  USERS ||--o{ RECOMMENDATIONS : trainee
  ROADMAP_VERSIONS ||--o{ TRAINEE_ROADMAPS : assigned
  TRAINEE_ROADMAPS ||--o{ TRAINEE_ROADMAP_ITEMS : contains
```

## 4. Important data rules

1. **Question answer keys:** store correct answers in the database, but serialize trainee-facing question DTOs through an allow-list that excludes answer-key fields.
2. **Published versions:** do not update published version content in place. Create a new version and point new assignments to it.
3. **Attempt immutability:** once submitted, answers are read-only. Corrections require an explicit evaluator correction record or a new attempt, not silent answer mutation.
4. **Score history:** each calculation creates a new evaluation record or a new evaluation batch; preserve earlier evaluations for timeline/reporting.
5. **Evidence coverage:** no evidence = `score = NULL`, `coverage = 0`, level = `not_assessed`.
6. **Evaluator overrides:** preserve both system recommendation and final approved/overridden decision, including actor, timestamp, and reason.
7. **Roadmap changes:** trainee assignment points to an exact roadmap version; per-trainee adjustments are stored as assignment items rather than mutating the template.
8. **Deletion:** prefer deactivation/retention policy for users and historical records. Define lawful/contractual deletion process with the company before production.

## 5. Scoring data model

Recommended values:

- `source_type`: `theory`, `practical`, `manual`, `checkpoint`.
- `normalized_score`: decimal 0–100.
- `expected_weight`: target contribution configured by skill policy.
- `available_weight`: contribution supported by submitted and reviewed evidence.
- `coverage`: available / expected weight.
- `calculation_version`: e.g. `skill-score-v1`.

For a skill, calculate:

`score = SUM(normalized_score * available_weight) / SUM(available_weight)`

`coverage = SUM(available_weight) / SUM(expected_weight)`

If coverage is lower than the skill's configured minimum, label the result provisional and list missing evidence. Never substitute zero for an unattempted practical task.

## 6. Initial schema

The accompanying [`../database/schema.sql`](../database/schema.sql) is the initial DDL baseline. Apply it through versioned migrations in a real project; do not run schema changes manually against production. The SQL is intentionally explicit and may be split into one migration per domain when implementation begins.

## 7. Recommended indexes and constraints

- Unique case-insensitive email index on `users`.
- Index `(trainee_user_id, status, due_at)` on assessment assignments.
- Unique `(assignment_id, attempt_number)` on attempts.
- Unique `(attempt_id, question_id)` on attempt answers.
- Index `(trainee_user_id, skill_id, evaluated_at DESC)` on skill evaluations.
- Unique `(assessment_version_id, section_order)` and `(version_id, question_order)` where appropriate.
- Index `(cohort_id, user_id)` on cohort membership.
- Index `(trainee_roadmap_id, sort_order)` on roadmap items.
- Index `(actor_user_id, created_at DESC)` and `(entity_type, entity_id)` on audit events.
- Check scores between 0 and 100 and rubric scores between 0 and 4.
- Use FK constraints with deliberate `ON DELETE` behavior; historical records should generally restrict deletion or use nullable references where policy permits.

## 8. Migration strategy

- Use SQL migrations tracked in git and a `schema_migrations` table.
- Run migrations from CI/release pipeline after backup verification.
- For risky changes, use expand → migrate data → switch reads/writes → contract.
- Seed reference data idempotently; avoid reseeding production-authored question content.
- Test migrations against a clean database and a copy of the previous schema.
