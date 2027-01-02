# Moving the remaining screens to the API

Approved in conversation on 2027-01-02. Builds run in this order, each tested and committed on its own.

1. Candidates  2. Question bank and assessments  3. Taking and reviewing tests
4. Courses and re-tests  5. Roadmaps and recommendations  6. Dashboard, cohorts, reports
7. Settings and audit log

## Decisions
- A candidate gets tests two ways: the default assessment is assigned on registration, and the admin
  can assign any published assessment from the profile with a due date. The default is whichever
  published assessment the admin marks, starting with the sample baseline.
- Sample questions, assessments, courses and roadmaps become editable starting data.
  Fake candidates, submissions and scores are removed.
- There is one staff account, so "evaluator" fields and filters go.
- Cohort is a free-text label the admin sets on a candidate.
- Same shape as before: Express + libSQL, zod, Pinia stores calling the API through the Nuxt proxy.
- Answer keys, rationales, evaluator notes and admin notes never appear in a candidate response.

## Piece 1: candidates
- `users` gains `cohort`, `admin_note`, `admin_note_at`, `last_active_at`.
- Admin: `GET /admin/candidates`, `GET /admin/candidates/:id`, `PATCH /admin/candidates/:id`
  with `cohort` (max 40) and/or `note` (max 2000).
- Candidate: `GET /auth/profile` returns `cohort` and `startedOn` only.
- Screens: candidate list and profile (admin), profile details (web). Values that later pieces
  produce (stage, score, progress) show as not assessed. "Add candidate" goes: candidates register.
