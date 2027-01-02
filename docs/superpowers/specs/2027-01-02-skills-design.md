# Skills backend: design

Date: 2027-01-02. Status: approved.

## Intent

The admin's skill catalog is sample data that resets on reload. Questions, assessments and reports will depend on it, so it moves into the database first.

## Goals

- Skills are stored in libSQL and managed by the admin: list, add, edit.
- The server enforces the rules the form already has: a unique name (ignoring case and outer spaces), whole-number theory and practical weights totalling 100, whole-number coverage from 0 to 100, no circular prerequisites.
- The admin app reads and writes skills through the API, with the logic in Pinia.

## Non-goals

- Deleting a skill; it is marked inactive instead.
- The four hardcoded skill ids used by courses, reports, reviews and the web app. They are replaced when those get backends.
- A stored audit log. Skill changes keep appearing in the current browser-only log.
- Editable categories. The nine categories stay fixed.

## Approaches

One sensible way: the same pattern as accounts (table, admin-only REST endpoints, Pinia store calling the Nuxt server route). A different style for one module would add inconsistency and nothing else.

## Design

- The database starts with the 16 sample skills, inserted once by the migration that creates the tables, so later edits are never overwritten. The ids `composition`, `pinia`, `typescript` and `nuxtSsr` are kept.
- `GET /api/v1/admin/skills`, `POST /api/v1/admin/skills`, `PUT /api/v1/admin/skills/:id`. Admin session required.
- Pages that show skill names load the catalog from the API. If it cannot be loaded, they say why; they do not show an empty catalog.
