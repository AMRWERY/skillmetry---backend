# Backend Foundation and Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A real backend for accounts: one admin, self-registering candidates, admin-handled password resets, and both Nuxt apps connected to it.

**Architecture:** Express 5 API over libSQL with server sessions in HttpOnly cookies. Each Nuxt app forwards `/api/v1/**` to the API through one server route, so cookies are same-origin and server rendering can read the session.

**Tech Stack:** Node 24, TypeScript, Express 5, `@libsql/client`, `zod`, `bcryptjs`, `cookie-parser`, `helmet`, `express-rate-limit`, `tsx`, `node:test`; Nuxt 4, Pinia, vee-validate.

**Spec:** `backend/docs/superpowers/specs/2026-12-30-backend-auth-design.md`

All paths are relative to the `Skillmetry (Skill + Measurement)` folder. `backend/` and `frontend/` are separate git repositories. Follow `D:/Studying/Not Done Projects/PrintPro/api` for backend style (`src/app.ts`, `config.ts`, `db/index.ts`, `test/api.test.ts`).

## Global Constraints

- No software is installed on the machine. npm packages only; no database server, no Docker.
- Backend uses npm; frontend uses pnpm. Node `>=24`, TypeScript `strict` and `noUncheckedIndexedAccess`.
- Ports: API 4000, web 3002, admin 3001.
- The only admin is `admin@code95.com`. Passwords and session tokens are never stored in plain text, logged or committed.
- Frontend: translations in `en.json` **and** `ar.json`, read with `const { t } = useI18n()` (never `$t`); no `interface`/`type` declarations in components, stores or utils (put them in `types/`); `NuxtLinkLocale`; Pinia store files end in `Store.ts`; every page calls `useSeoMeta` with translated title and description; shared components live in `layers/ui/components` with a `V` prefix, other components use kebab-case file names.
- Commits end with `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`. Never commit `.env` or `data/`.

## Review Focus

1. Email typed with capitals or outer spaces (register, login, reset request): treated as the same account. Test in Tasks 2 and 4.
2. A password over 72 bytes (Arabic letters are 2 bytes each), which bcrypt would silently cut: refused with a field error. Test in Task 2.
3. A reset or dismiss on a request already handled (double click, two tabs): `404`, password unchanged. Test in Task 4.
4. A candidate on a temporary password trying to keep it, or to use other endpoints: refused. Test in Task 4.
5. API not running while someone signs in: the app says it cannot reach the server, not "wrong password". Test in Task 5.

---

### Task 1: Backend skeleton, database, health

**Files (under `backend/`):**
- Modify: `package.json`, `tsconfig.json`, `.env.example`
- Create: `.gitignore` (`node_modules/`, `.env`, `.env.*`, `!.env.example`, `data/`, `*.log`), `database/migrations/001_auth.sql`, `src/config.ts`, `src/db/index.ts`, `src/lib/http.ts`, `src/middleware/request-id.ts`, `src/middleware/origin.ts`, `src/middleware/errors.ts`, `src/app.ts`, `src/server.ts`
- Delete: `database/seeds/` if empty
- Test: `test/helpers.ts`, `test/app.test.ts`

**Interfaces — Produces:**
- `config`: `{ production: boolean; port: number; dbUrl: string; dbAuthToken?: string; trustProxy: number; origins: string[]; adminEmail: "admin@code95.com"; adminPassword?: string; sessionDays: 7 }`. Env: `NODE_ENV`, `PORT` (4000), `DB_PATH` (`./data/skillmetry.db`), `DB_URL`, `DB_AUTH_TOKEN`, `APP_ORIGINS` (`http://localhost:3001,http://localhost:3002`), `TRUST_PROXY` (1), `ADMIN_PASSWORD`.
- `db`: `openDb(): Promise<Client>` (opens once, applies migrations recorded in `schema_migrations`), `closeDb(): void`, `run(sql: string, args?: InValue[]): Promise<ResultSet>`, `get<T>(sql, args?): Promise<T | undefined>`, `all<T>(sql, args?): Promise<T[]>`.
- `lib/http`: `class HttpError(status: number, code: string, message: string, fieldErrors?: Record<string,string>)`; `parse<T>(schema: z.ZodType<T>, input: unknown): T` (throws `400 VALIDATION` with `fieldErrors`).
- Error body: `{ code, message, fieldErrors?, requestId }`. Codes: `VALIDATION` 400, `UNAUTHENTICATED` 401, `INVALID_CREDENTIALS` 401, `FORBIDDEN` 403, `PASSWORD_CHANGE_REQUIRED` 403, `NOT_FOUND` 404, `EMAIL_TAKEN` 409, `RATE_LIMITED` 429, `INTERNAL` 500.
- `createApp(): Express`. All routes under `/api/v1`. JSON body limit 100kb. `originCheck` refuses any non-GET/HEAD/OPTIONS request whose `Origin` is missing or not in `config.origins` (`403 FORBIDDEN`). No CORS middleware.
- `test/helpers.ts`: `startApi(env?: Record<string,string>): Promise<{ call, client, stop }>` using a temp `DB_PATH` and port 0, importing the app only after setting env. `client()` returns a `call` with its own cookie jar. `call(method, path, { body?, origin?, ip? }) → { status, body, headers }`; `origin` defaults to `http://localhost:3002`, `ip` (sent as `X-Forwarded-For`) to a fresh address per call.

- [ ] **Step 1: Branch and install**

```bash
cd backend && git switch -c auth
npm install express @libsql/client zod bcryptjs cookie-parser helmet express-rate-limit dotenv tsx
npm install -D typescript @types/node @types/express @types/cookie-parser
```
Scripts: `dev` `tsx watch src/server.ts`, `start` `tsx src/server.ts`, `typecheck` `tsc --noEmit`, `test` `node --import tsx --test "test/**/*.test.ts"`, `admin:password` `tsx src/db/set-admin-password.ts`. Remove the `build` placeholder. tsconfig: `module: ESNext`, `moduleResolution: Bundler`, `noEmit: true`, `include: ["src","test"]`.

- [ ] **Step 2: Write failing tests** in `test/app.test.ts`
  - `health reports the database`: `GET /api/v1/health` → 200 `{ ok: true }`.
  - `unknown route`: `GET /api/v1/nope` → 404, `body.code === "NOT_FOUND"`, `body.requestId` is a string.
  - `writes from another origin are refused`: `POST /api/v1/health` with `origin: "http://evil.example"` → 403 `FORBIDDEN`.
  - `the database allows one admin only`: insert an admin row, then assert each rejects: a second admin; a role `admin` with another email; a `trainee` with `admin@code95.com`; an email with a capital letter.
- [ ] **Step 3:** `npm test` → FAIL (modules not found).
- [ ] **Step 4: Implement.** The migration is:

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'trainee')),
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  CHECK ((role = 'admin') = (email = 'admin@code95.com'))
);
CREATE UNIQUE INDEX one_admin ON users (role) WHERE role = 'admin';
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE password_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
```
- [ ] **Step 5:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 6: Commit** `feat: add API skeleton and libSQL database`

---

### Task 2: Candidate register, login, me, logout

**Files (under `backend/`):** Create `src/lib/password.ts`, `src/lib/session.ts`, `src/lib/users.ts`, `src/middleware/auth.ts`, `src/middleware/limit.ts`, `src/schemas.ts`, `src/routes/auth.ts`; modify `src/app.ts`. Test `test/auth.test.ts`.

**Interfaces — Consumes:** Task 1. **Produces:**
- `hashPassword(plain): Promise<string>`, `verifyPassword(plain, hash | undefined): Promise<boolean>` (bcrypt cost 10; compares against a dummy hash when `undefined`).
- `type SessionKind = "candidate" | "admin"`; cookie `skillmetry_${kind}`: HttpOnly, SameSite=Lax, Path `/`, Max-Age 7 days, Secure in production. `createSession(res, userId, kind)`, `readSession(req, kind): Promise<UserRow | undefined>` (expired → undefined; role must be `trainee` for candidate, `admin` for admin), `endSession(req, res, kind)`, `endAllSessions(userId)`. Token: 32 random bytes base64url; store its SHA-256.
- `requireUser(kind): RequestHandler` sets `req.user: UserRow`, else `401 UNAUTHENTICATED`.
- `toUser(row): { id, name, email, role, mustChangePassword: boolean }`.
- Schemas: `email` (trim, lower-case, valid, max 254), `name` (trim, 2–60), `password` (min 8 characters, max 72 **bytes**).
- `POST /auth/register {name,email,password}` → 201 `{ user }` + cookie. `POST /auth/login {email,password}` → 200 `{ user }`. `GET /auth/me` → `{ user }`. `POST /auth/logout` → 204.
- `limit(options)`: login counts failures only, 5 per email+IP per 15 minutes; register 10 per hour per IP.

- [ ] **Step 1: Write failing tests** in `test/auth.test.ts`
  - `register signs the candidate in`: 201; `user.role === "trainee"`; `set-cookie` contains `skillmetry_candidate=` and `HttpOnly`; `GET /auth/me` → same email; body has no `password_hash`.
  - `the password is not stored as text`: the row's `password_hash !== password`; the session's `token_hash` differs from the cookie value.
  - `email ignores case and spaces`: register `"  Sara@Example.com "` → `user.email === "sara@example.com"`; login with `"SARA@example.com"` → 200; registering `sara@EXAMPLE.com` again → 409 `EMAIL_TAKEN`.
  - `the admin address cannot be registered`: `Admin@Code95.com` → 409 `EMAIL_TAKEN`, with no admin seeded.
  - `bad input`: name `"A"`, email `"x@y"`, password `"1234567"` → 400 with `fieldErrors.name`, `.email`, `.password`.
  - `a password over 72 bytes is refused`: `"م".repeat(37)` → 400 `fieldErrors.password`.
  - `wrong password and unknown email look the same`: both 401 `INVALID_CREDENTIALS` with equal `message`.
  - `logout ends the session`: 204, then `/auth/me` with the old cookie value → 401.
  - `an expired session is signed out`: set `expires_at = 0` → 401.
  - `repeated failures are limited per email and IP`: 5 failures from one `ip` → the 6th is 429 `RATE_LIMITED`; the same email from another `ip` → 401.
- [ ] **Step 2:** `npm test` → FAIL (404 on `/auth/register`).
- [ ] **Step 3: Implement.** Check for `config.adminEmail` explicitly and answer `EMAIL_TAKEN` (the database `CHECK` would otherwise surface as a 500). A unique-constraint error on insert also maps to `EMAIL_TAKEN`.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: add candidate registration and sessions`

---

### Task 3: Admin account and admin login

**Files (under `backend/`):** Create `src/db/seed.ts`, `src/db/set-admin-password.ts`, `src/routes/admin-auth.ts`; modify `src/app.ts`, `src/server.ts`, `.env.example`. Test `test/admin.test.ts`.

**Interfaces — Produces:**
- `ensureAdmin(): Promise<void>`: does nothing if an admin exists; otherwise creates `admin@code95.com` (name `Admin`) from `config.adminPassword`, throwing `Set ADMIN_PASSWORD in .env (at least 8 characters)` when missing or short. `server.ts` calls `openDb()` then `ensureAdmin()` before listening.
- `npm run admin:password`: sets the admin's hash from `ADMIN_PASSWORD` and ends the admin's sessions.
- `POST /admin/auth/login`, `GET /admin/auth/me`, `POST /admin/auth/logout`, with cookie `skillmetry_admin`; same bodies and limit as Task 2.

- [ ] **Step 1: Write failing tests** (`startApi({ ADMIN_PASSWORD: "Admin#Test-2026" })`, `ensureAdmin()` in `before`; `origin: "http://localhost:3001"`)
  - `admin signs in`: 200, `user.email === "admin@code95.com"`, `role === "admin"`, cookie `skillmetry_admin=`.
  - `seeding twice keeps one admin`: call `ensureAdmin()` again → count of admins is 1.
  - `a candidate cannot sign in to admin`: register, then admin login with those credentials → 401 `INVALID_CREDENTIALS`.
  - `the admin cannot sign in on the web`: `POST /auth/login` as admin → 401.
  - `a candidate cookie is refused on admin endpoints`: `GET /admin/auth/me` → 401, including when the token is copied into a `skillmetry_admin` cookie.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: add the single admin account and admin login`

---

### Task 4: Password requests, forced change, name change, backend docs

**Files (under `backend/`):** Create `src/routes/password-requests.ts`; modify `src/routes/auth.ts`, `src/middleware/auth.ts`, `src/app.ts`, `docs/*.md`; create `README.md`. Test `test/password.test.ts`.

**Interfaces — Produces:**
- `requireSettled: RequestHandler` → `403 PASSWORD_CHANGE_REQUIRED` while `must_change_password`. Applied to every protected candidate route except `me`, `logout`, `password`.
- `POST /auth/password-requests {email}` → always 202 `{}`; inserts one row only for an existing `trainee` (`INSERT OR IGNORE`); 5 per hour per IP.
- `POST /auth/password {password}` → 200 `{ user }`; only while a change is required (otherwise `403 FORBIDDEN`); same as the temporary one → 400 `fieldErrors.password`; ends all sessions and creates a new one.
- `PATCH /auth/me {name}` → `{ user }`.
- `GET /admin/password-requests` → `{ requests: [{ id, name, email, createdAt }] }`, oldest first. `POST /admin/password-requests/:id/reset {password}` → 204: sets the hash and the flag, ends the candidate's sessions, deletes the request. `DELETE /admin/password-requests/:id` → 204. Unknown id → `404 NOT_FOUND`. All three need `requireUser("admin")`.

- [ ] **Step 1: Write failing tests**
  - `a request is listed once`: request twice, the second as `" SARA@example.com "` → both 202; admin list has 1 entry with Sara's name.
  - `unknown and admin emails answer the same and are not listed`: 202 `{}` each; list unchanged.
  - `the list needs the admin`: no cookie → 401; candidate cookie → 401.
  - `reset signs the candidate out and sets the temporary password`: 204; old cookie → 401; old password → 401; temporary password → 200 with `mustChangePassword === true`; list empty.
  - `a handled request cannot be reused`: reset and delete the same id again → 404 both; login still works with the first temporary password.
  - `a temporary password only allows changing it`: `PATCH /auth/me` → 403 `PASSWORD_CHANGE_REQUIRED`; `POST /auth/password` with the temporary one → 400; with a new one → 200, `mustChangePassword === false`; `PATCH /auth/me` → 200; a second session opened with the temporary password → 401.
  - `no change without a reset`: `POST /auth/password` for a normal session → 403 `FORBIDDEN`.
  - `dismiss removes the request and keeps the password`.
  - `name change`: `"  Sara M  "` → `user.name === "Sara M"`; `"S"` → 400.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `npm test && npm run typecheck` → PASS.
- [ ] **Step 5: Docs.** `README.md`: copy `.env.example` to `.env`, set `ADMIN_PASSWORD`, `npm install`, `npm run dev`, `npm run admin:password`. In `docs/01`–`06`, replace PostgreSQL/`pg`/Argon2id with libSQL/bcrypt, and invite-only, evaluator-account statements with: one admin, self-registering candidates, admin-handled resets.
- [ ] **Step 6: Commit** `feat: add admin-handled password reset`

---

### Task 5: Connect the web app (register, sign in, sign out)

**Files (under `frontend/`):**
- Create: `layers/core/server/api/v1/[...path].ts`, `layers/core/types/auth.ts`, `layers/core/utils/api-error.ts`, `apps/web/app/plugins/auth.ts`, `apps/web/app/pages/register.vue`
- Modify: `layers/core/nuxt.config.ts`, both `apps/*/.env.example`, `apps/web/app/stores/authStore.ts`, `apps/web/app/pages/sign-in.vue`, `apps/web/app/pages/index.vue`, `layers/ui/components/VEmailField.vue` (placeholder `name@example.com`), web and core locales
- Delete: `apps/web/app/mocks/account.mock.ts`
- Test: `layers/core/tests/api-error.test.ts`

**Interfaces — Produces:**
- `AuthUser = { id; name; email; role: "admin" | "trainee"; mustChangePassword: boolean }`; `ApiFailure = { code: string; fieldErrors?: Record<string,string> }`; `AuthResult = { ok: true } | ({ ok: false } & ApiFailure)`.
- `apiFailure(error: unknown): ApiFailure`: `code` and `fieldErrors` from a `$fetch` error's `data`; `"UNREACHABLE"` when there is no `data.code`.
- runtimeConfig: `apiUpstream: "http://localhost:4000"` (server only, `NUXT_API_UPSTREAM`), `public.apiBaseUrl: "/api/v1"`.
- Web `useAuthStore`: `user: Ref<AuthUser | null>`, `signedIn`, `fetchUser()` (uses `useRequestFetch` so SSR sends the cookie), `signIn(email, password)`, `register(name, email, password)` both `Promise<AuthResult>`, `signOut(): Promise<void>`.

- [ ] **Step 1: Commit the pending Users-screen removal** on branch `ui`: `refactor: remove the admin users screen`
- [ ] **Step 2: Write the failing test**
```ts
test("keeps the server's code and field errors", () =>
  assert.deepEqual(apiFailure({ data: { code: "VALIDATION", fieldErrors: { name: "x" } } }),
    { code: "VALIDATION", fieldErrors: { name: "x" } }));
test("no server answer is not a wrong password", () => {
  for (const error of [new TypeError("fetch failed"), { data: "Bad Gateway" }, undefined])
    assert.equal(apiFailure(error).code, "UNREACHABLE");
});
```
- [ ] **Step 3:** `pnpm test` → FAIL.
- [ ] **Step 4: Implement** the util, types and proxy. The proxy passes the visitor's IP for rate limiting:
```ts
export default defineEventHandler((event) =>
  proxyRequest(event, `${useRuntimeConfig(event).apiUpstream}${event.path}`, {
    headers: { "x-forwarded-for": getRequestIP(event) ?? "" },
  }),
);
```
- [ ] **Step 5: Implement the store, plugin (`fetchUser` once) and pages.**
  - `register.vue`: `auth` layout; fields name (`isValidName`), `VEmailField`, password and confirm (`isPassword`, match); redirects to `/home`; a signed-in visitor is redirected. Link to it from sign-in, and back.
  - Error text by code: `INVALID_CREDENTIALS` → `auth.signIn.refused`, `EMAIL_TAKEN`, `RATE_LIMITED`, `UNREACHABLE`, else `auth.genericError` (new keys in core locales).
  - Remove the demo box and `fill`. Rename `auth.email` to "Email". Show a new web-only key `auth.signIn.noAccount` in place of `auth.signIn.help`; replace `landing.invite`, `auth.signIn.lead` ("invited account"), and the landing CTA "Sign in to start" with registration wording linking to `/register`.
- [ ] **Step 6:** `pnpm test` and `pnpm turbo run typecheck --filter=@skillmetry/web` → PASS.
- [ ] **Step 7: Commit** `feat: connect web registration and sign-in to the API`

---

### Task 6: Web password reset and profile

**Files (under `frontend/apps/web/app/`):** Modify `stores/authStore.ts`, `stores/profileStore.ts`, `middleware/trainee.ts`, `pages/forgot-password.vue`, `pages/profile.vue`, `components/profile/profile-editor.vue`, `mocks/portal.mock.ts`, locales; create `pages/change-password.vue`; delete `pages/reset-password.vue`.

**Interfaces — Produces:** `requestReset(email): Promise<AuthResult>`, `changePassword(password): Promise<AuthResult>`, `changeName(name): Promise<AuthResult>`. Profile store: `name` = `auth.user?.name ?? ""`; saved value `{ owner: string; avatar: string }`, `avatar` shown only when `owner === auth.user.id`; `reset()` clears it; `signOut()` calls `reset()`.

- [ ] **Step 1: Forgot password** posts to `/auth/password-requests`; lead and confirmation say the administrator will contact them (override `auth.forgot.*` in the web locales only; the admin app shares the core keys). Show the Task 5 error texts on failure.
- [ ] **Step 2: Change password.** `change-password.vue` uses `VNewPasswordForm` (auth layout, sign-out button). Visitors signed out go to `/sign-in`; without `mustChangePassword` to `/home`. A `VALIDATION` failure shows "Choose a password different from the temporary one". `trainee` middleware sends `mustChangePassword` users to `/change-password`.
- [ ] **Step 3: Profile.** Name and email come from the account; save calls `changeName`; remove `name` and `email` from `portal.mock` and the "(demo only)" wording for the name.
- [ ] **Step 4:** `pnpm test` and web typecheck → PASS.
- [ ] **Step 5: Commit** `feat: add password reset request and forced change`

---

### Task 7: Connect the admin app

**Files (under `frontend/`):** Modify `apps/admin/app/stores/authStore.ts`, `stores/auditStore.ts`, `pages/sign-in.vue`, `components/layout/user-menu.vue`, `components/layout/app-sidebar.vue`, admin locales, `layers/core/utils/validate.ts`, `layers/core/tests/auth.test.ts`, core locales; create `apps/admin/app/plugins/auth.ts`, `stores/passwordRequestStore.ts`, `types/password-request.ts`, `pages/staff/password-requests.vue`, `components/password-requests/reset-dialog.vue`; delete `apps/admin/app/mocks/account.mock.ts`.

**Interfaces — Consumes:** `AuthUser`, `AuthResult`, `apiFailure`. **Produces:**
- Admin `useAuthStore`: `user`, `signedIn`, `fetchUser`, `signIn`, `signOut` against `/admin/auth/*`; read `auth.user?.name ?? ""`.
- `PasswordRequest = { id; name; email; createdAt }`; `usePasswordRequestStore`: `requests`, `load()`, `reset(id, password)`, `dismiss(id)` returning `Promise<AuthResult>`; `reset`/`dismiss` reload the list.

- [ ] **Step 1: Sign in** through the API with the Task 5 error texts; remove the demo box. Remove `matchesAccount`, its test, and the `auth.demo`, `auth.signIn.useDemo` and `auth.signIn.help` keys (now unused). Change `settings.security.body` to say the server now enforces sign-in.
- [ ] **Step 2: Page** `/staff/password-requests`: `VDataTable` (name, email, requested date, actions), empty state, reset dialog with `VPasswordField` (`isPassword`), dismiss behind a `VDialog` confirmation. The reset dialog warns to send the password only to a contact known to be the candidate's. `NOT_FOUND` shows "already handled" and reloads.
- [ ] **Step 3: Sidebar** item `passwordRequests` (icon `lock-reset`) in the administration group, badge = `requests.length`, loaded when the sidebar mounts.
- [ ] **Step 4:** `pnpm test`, `pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: connect admin sign-in and password requests`

---

### Task 8: End-to-end check

- [ ] **Step 1:** `backend/.env` from `.env.example` (ask the user for `ADMIN_PASSWORD`, or generate one and tell them where it is). Start API, web and admin.
- [ ] **Step 2:** In a browser, in both `/en` and `/ar`: register → sign out → sign in → change name → reload (still signed in, no sign-in flash) → request reset → admin signs in, resets → candidate signs in, is forced to change → lands on home. Signed out, `/home` and `/staff` redirect to sign-in.
- [ ] **Step 3:** Stop the API and try to sign in: the "cannot reach the server" message shows.
- [ ] **Step 4:** `npm test && npm run typecheck` (backend); `pnpm test && pnpm typecheck && pnpm build` (frontend) → all PASS.
