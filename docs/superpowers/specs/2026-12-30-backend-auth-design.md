# Backend foundation and login: design

Date: 2026-12-30. Status: approved, including the password reset section added after first approval.

## Intent

Skillmetry's two apps (candidate `web`, staff `admin`) run on demo logins and sample data. This first piece creates the real backend and replaces the demo logins. Skills, questions, assessments and the rest follow one at a time, each with its own design.

## Goals

- An Express 5 API in `backend/`, backed by a libSQL database (a local SQLite file), so nothing has to be installed beyond npm packages.
- The admin app accepts one account only: `admin@code95.com`.
- Candidates register and sign in on the web app.
- Both apps use real sessions.
- A candidate who forgot their password can ask the admin to reset it.

## Non-goals

- Self-service password reset by email, on either app. The admin app's forgot/reset pages stay as they are.
- Email verification. Someone can register with an address they do not own.
- Staff invitations, evaluators, user management.
- Any data other than accounts. Assessments, courses, results and roadmaps stay sample data, so **a newly registered candidate will see the sample candidate's progress** until those pieces are built.
- Production hosting.

## Anti-goals

- A second admin account can be created by any route.
- A candidate can sign in to the admin app, or call an admin endpoint.
- A password or session token is stored in plain text, logged or committed.

## Constraints

- Node 24, TypeScript (strict), Express 5, libSQL (`@libsql/client`), npm. No database server or other software is installed on the machine.
- Follow the setup of the PrintPro API: `tsx` scripts; `src/app.ts`, `server.ts`, `config.ts`, `db/`, `middleware/`, `routes/`; `zod`, `helmet`, `express-rate-limit`, `bcryptjs`; `node:test`. `backend/` is its own project and git repository.
- Ports: API 4000, web 3002, admin 3001 (as the apps are configured today).
- Frontend work follows the frontend's existing conventions: translations in English and Arabic, Pinia stores, types in type folders, `NuxtLinkLocale`, `useSeoMeta` on every page.

## Approaches

| Approach | Trade-off | Decision |
|---|---|---|
| Server sessions in the database, HttpOnly cookie | One lookup per request; sign-out is immediate | **Chosen** |
| JWT access and refresh tokens | Suits many services; adds refresh and revocation code | Not chosen |
| Hosted auth service | Less code; candidate data with a third party | Not chosen |

### Database

| Database | Trade-off | Decision |
|---|---|---|
| libSQL: local file now, Turso when hosted | Nothing to install; SQLite has fewer types and constraints than PostgreSQL | **Chosen**, as in PrintPro |
| PostgreSQL installed locally | What the older docs plan; needs software on the machine | Rejected |
| Hosted PostgreSQL | Nothing to install; development needs an account and a connection | Not chosen |

## Design

### Data

- `users`: `id` (uuid stored as text), `name`, `email` (unique, stored lower-case), `password_hash`, `role` (`admin` or `trainee`; "candidate" is the `trainee` role), `created_at`.
- A unique index on `role` where `role = 'admin'`, plus a check that the admin's email is `admin@code95.com`, so the database itself refuses a second admin.
- `sessions`: `token_hash`, `user_id`, `expires_at`, `created_at`.
- Schema changes are versioned SQL files in `database/migrations/`, applied automatically when the API starts.
- A seed script creates the admin from `ADMIN_PASSWORD` in `.env`. Running it again changes nothing.

### API (`/api/v1`)

| Endpoint | Does |
|---|---|
| `POST /auth/register` | Creates a candidate (name, email, password) and signs them in |
| `POST /auth/login` | Candidate sign-in |
| `GET /auth/me`, `POST /auth/logout` | Current candidate; end session |
| `PATCH /auth/me` | Candidate changes their own name |
| `POST /admin/auth/login` | Admin sign-in |
| `GET /admin/auth/me`, `POST /admin/auth/logout` | Current admin; end session |
| `GET /health` | Server and database are up |

- Passwords: at least 8 characters (the frontend's current rule), hashed with bcrypt.
- Sessions: random token, only its hash stored, 7 days, then sign in again. Cookies `skillmetry_candidate` and `skillmetry_admin` are separate, so both apps can be signed in at once on localhost. HttpOnly, `SameSite=Lax`, `Secure` in production.
- Wrong email and wrong password give the same message. Registering an email that exists says it is taken.
- Login and registration are rate limited.
- State-changing requests are accepted only from the two app origins.
- Inputs are validated with Zod. Errors share one shape: `code`, `message`, optional `fieldErrors`, `requestId`.

### Frontend

- Each Nuxt app forwards `/api/**` to the backend, so cookies are same-origin and server rendering can read the session.
- Web: new register page (name, email, password, confirm password), linked from sign-in and the landing page. The signed-in candidate's name and email come from the account. The profile page's name editor saves to the account. The photo stays in the browser for now and is cleared on sign-out. *(Builder's-check call.)*
- Both apps: auth stores call the API; the demo-account box and demo mock accounts are removed; "by invitation only" wording is updated.

### Password reset for candidates

1. The web "Forgot password" page takes an email and files a request. The answer is the same whether or not the account exists. An account has at most one pending request.
2. A "Password requests" page in the admin app lists pending requests, with a count in the sidebar. The admin sets a temporary password, which signs the candidate out everywhere, or dismisses the request.
3. The admin sends the temporary password to the candidate outside the app, only to an address or number known to be theirs.
4. At next sign-in the candidate must choose their own password, different from the temporary one, before anything else. The temporary password does not expire.

The web app's token-based reset page is removed. The admin's own password is changed with a script, `npm run admin:password`.

### Docs

The existing backend docs plan PostgreSQL and say accounts are invitation-only with three roles. Update those statements to match this design.

## Database setup

The development database is a file at `data/skillmetry.db`, created on first start and git-ignored. `DB_PATH` in `.env` sets its location. Tests use their own throwaway database. `DB_URL` and `DB_AUTH_TOKEN` can point at Turso later without code changes.

## Testing

API tests run against a separate test database and cover: register, both logins, logout, expired session, duplicate email, registering as `admin@code95.com`, the password request and reset flow, a candidate refused by admin endpoints, and a second admin refused by the database.

## Left to the builder

Finer folder details and the exact rate limits.
