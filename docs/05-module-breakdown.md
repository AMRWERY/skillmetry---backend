# 05 — Module Breakdown

> **Decided 2026-12-30** ([design](superpowers/specs/2026-12-30-backend-auth-design.md)): the database is libSQL (a local file, Turso when hosted); there is one staff account, `admin@code95.com`, and no evaluator accounts, so read "evaluator" below as the admin; candidates (the `trainee` role) register themselves; the admin handles password resets.

## 1. Module ownership matrix

| Module | Owns | Main users | MVP |
|---|---|---|---|
| Identity & Access | Users, invitations, sessions, roles, authorization | All | Yes |
| Trainees | Profiles, status, timeline | Admin, evaluator | Yes |
| Cohorts | Groups and evaluator assignments | Admin, evaluator | Later P1 |
| Skill Taxonomy | Categories, skills, prerequisites, scoring policy | Admin | Yes |
| Question Bank | Questions, options, tags, skill mapping | Admin, evaluator | Yes |
| Assessment Authoring | Templates, sections, versions, publication | Admin, evaluator | Yes |
| Assessment Delivery | Assignments, attempts, autosave, submission | Trainee, evaluator | Yes |
| Practical Review | Submissions, rubrics, reviewer comments | Evaluator, trainee | Yes |
| Skill Evaluation | Evidence aggregation, skill profile, score history | Evaluator, trainee | Yes |
| Track Recommendation | Gates, rules, draft recommendation, override | Evaluator | Yes |
| Roadmap Builder | Track roadmap versions, modules, lessons, resources | Admin | Yes |
| Roadmap Delivery | Per-trainee roadmap, status, progress | Trainee, evaluator | Yes |
| Assignments | Practical learning tasks and submissions | Trainee, evaluator | P1 |
| Reporting | Dashboards, filters, exports | Admin, evaluator | P1 |
| Notifications | In-app and email notifications | All | P1 |
| Audit | Sensitive activity history | Admin | Yes |

## 2. Module details

### Identity & Access

- Self-registration for candidates; admin-handled password reset.
- Roles: `admin` (one account), `trainee`.
- Session creation, refresh/rotation, logout, revoke all sessions.
- Resource policies: global admin, assigned evaluator, self-only trainee.
- Audit invitation, role changes, deactivation, and account recovery.

### Trainees

- Profile fields: display name, email, experience summary, prior stack, start date, status, notes with restricted visibility.
- Search by name/email; filter by status, cohort, assigned evaluator, recommendation stage.
- Detail page with timeline: assessments, reviews, skill evaluations, recommendation, roadmap, progress.
- Keep private evaluator notes separate from trainee-visible feedback.

### Skill Taxonomy

Initial categories:

1. Web Foundations: HTML, accessibility, browser basics.
2. CSS: selectors, box model, Flexbox, Grid, responsive design.
3. JavaScript: language fundamentals, functions/scope, arrays/objects, DOM, async, modules.
4. TypeScript: types, narrowing, generics, utility types.
5. Git: commits, branches, pull requests, conflicts.
6. Vue 3: Composition API, reactivity, props/emits, lifecycle, composables.
7. Vue Ecosystem: Vue Router, Pinia, API state, forms, testing.
8. Nuxt: routing, layouts, data fetching, SSR/client boundaries, middleware.
9. Engineering Practice: debugging, clean code, accessibility, performance, architecture.

Every skill should have: name, slug, category, description, required flag, prerequisite skill(s), recommended weight, expected evidence types, proficiency policy, and active status.

### Question Bank

- Authoring fields: prompt, type, difficulty, estimated time, points, skill mappings, tags, explanation, answer key, status.
- Draft → review → published lifecycle.
- Support code snippets with safe syntax highlighting; do not execute code in MVP.
- Search/filter by category, skill, type, difficulty, status, and last-used date.
- Record usage history and avoid overexposure through assessment versions/question pools.

### Assessment Authoring & Delivery

- Compose versioned assessments from sections and questions.
- Configure time limit, attempt count, availability window, instructions, randomization, and pass policy.
- Attempt states: `not_started`, `in_progress`, `submitted`, `expired`, `under_review`, `reviewed`, `cancelled`.
- Autosave answers with server timestamps; final submission idempotent.
- Support resume only if assignment policy permits.
- Objective grading server-side; written/practical sections require review.

### Practical Review

- Accept repository URL and optional deployed URL, notes, and approved file types.
- Validate URL schemes and host policies; do not fetch arbitrary URLs from server without SSRF protection.
- Rubric has anchored 0–4 levels and weighted criteria.
- Evaluator adds strengths, improvement points, and an overall actionable summary.
- Re-review creates a new review/version instead of silently rewriting prior score history.

### Skill Evaluation

- Consume evidence from question mappings and reviewed rubric criteria.
- Normalize evidence to 0–100.
- Calculate skill score and coverage with versioned policies.
- Display per-skill history and evidence.
- Flag stale or insufficient evidence.

### Track Recommendation

- Initial path has a single main Vue/Nuxt track with conditional entry stage.
- Example stages: Foundations, JavaScript Core, TypeScript, Vue Foundations, Vue Application Development, Nuxt, Advanced Frontend.
- Rules specify required skills, minimum scores, minimum coverage, and target stages.
- Recommendation must include human-readable reasons and missing evidence.
- Evaluator must approve or override with reason.

### Roadmap Builder & Delivery

- Roadmap template → draft version → published version.
- Each module includes objectives, prerequisites, estimated effort, lessons, resources, practical task, and completion criteria.
- Trainee roadmap is a snapshot of the published version.
- Evaluator may add/skip/reorder items for one trainee with audit trail.
- Completion state: `locked`, `not_started`, `in_progress`, `submitted`, `needs_changes`, `completed`, `waived`.

## 3. Main state machines

### Assessment attempt

```mermaid
stateDiagram-v2
  [*] --> not_started
  not_started --> in_progress: start
  in_progress --> submitted: submit
  in_progress --> expired: deadline/time limit
  in_progress --> cancelled: staff cancel
  submitted --> under_review: practical evidence exists
  submitted --> reviewed: objective-only or auto grading complete
  under_review --> reviewed: evaluator completes review
  reviewed --> [*]
  expired --> [*]
  cancelled --> [*]
```

### Question publication

`draft → in_review → published → archived`

Published content is immutable. To change content, clone into a new draft/version.

### Recommendation

`generated → approved` or `generated → overridden`; optionally `generated → rejected` with reason. Preserve generated output and final decision.

## 4. Role-to-action matrix

| Action | Admin | Evaluator | Trainee |
|---|---:|---:|---:|
| Manage users/roles | Yes | No | No |
| Manage trainee profiles | Yes | Assigned trainees | Own basic profile only |
| Manage skill taxonomy | Yes | Read | Read own mapped skills |
| Create/publish questions | Yes | If granted | No |
| Create/publish assessment versions | Yes | If granted | No |
| Assign assessments | Yes | Assigned trainees | No |
| Take assigned assessment | No | No | Own only |
| Review practical work | Yes | Assigned trainees | No |
| View evaluator-only notes | Yes | Assigned trainees | No |
| View published results | Yes | Assigned trainees | Own only |
| Manage tracks/roadmaps | Yes | Read/adjust assigned as granted | No |
| Complete roadmap items | No | Review/waive assigned | Own only |
| View audit log | Yes | Limited assigned activity if granted | No |

## 5. Cross-module dependencies

- Assessment Delivery depends on Identity, Trainees, Skill Taxonomy, and published Assessment versions.
- Practical Review depends on Delivery, Storage, and Rubric definitions.
- Skill Evaluation consumes both objective and practical evidence.
- Recommendation depends on Skill Evaluation and Track Rules.
- Roadmap Delivery depends on approved Recommendation and published Roadmap version.
- Reports query read models/views but do not own domain writes.

## 6. MVP cut line

Do not block MVP on cohort management, advanced exports, email automation beyond invitations, code runner, AI, analytics warehouse, or multiple framework tracks. Implement the smallest complete workflow with versioning, permission boundaries, score traceability, and evaluator approval.
