# Skillmetry API

Express 5 + TypeScript over libSQL. Nothing to install besides the npm packages.

## Run it

1. Copy `.env.example` to `.env` and set `ADMIN_PASSWORD` (8 characters or more).
2. `npm install`
3. `npm run dev` — the API listens on http://localhost:4000. The database is created at `data/skillmetry.db`, with the admin account `admin@code95.com`.

## Commands

| Command | Does |
|---|---|
| `npm test` | API tests, each file on a throwaway database |
| `npm run build` | Checks that the project compiles. There is no output folder: `npm start` runs the TypeScript directly |
| `npm run typecheck` | TypeScript check |
| `npm run admin:password` | Sets the admin's password from `ADMIN_PASSWORD` and signs the admin out |
