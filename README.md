# Taskboard

A small but complete full-stack app: sign up, sign in, and manage tasks on a three-column board.
Built to be **deployed for $0** from a personal GitHub account.

| Layer | Choice | Why |
|---|---|---|
| UI | React 18 + Vite, React Hook Form + Zod, TanStack Query | Typed forms, cached server state, optimistic moves |
| API | Node 22 + Express 5, JWT in an httpOnly cookie | Small surface, easy to read |
| DB | PostgreSQL via Prisma | Typed queries, versioned migrations |
| Tests | Vitest (API + React), React Testing Library, Playwright | Unit, component and real-browser coverage |
| Packaging | One Docker image serves API **and** built UI | One free service to host, no CORS |
| Hosting | **Render** (free web service, Docker) + **Neon** (free Postgres) | See "Free-tier decisions" |
| CI/CD | GitHub Actions | Test, build image, then trigger the deploy |

## How the pieces fit

```
Browser ──HTTPS──▶ Render (Docker container: Express)
                     ├─ /api/*   JSON API  ──▶ Neon Postgres (Prisma)
                     └─ /*       built React app (static files + SPA fallback)

GitHub push ─▶ Actions: typecheck ▶ unit tests ▶ build ▶ Playwright ▶ docker build ▶ deploy hook ─▶ Render redeploys
```

### Free-tier decisions (checked December 2026, limits change, so re-check before relying on them)

* **Render free web service**: runs Docker images, no card needed. It **sleeps after 15 minutes without traffic**
  and takes about a minute to wake. Its own free Postgres **expires after 30 days**, so we don't use it.
* **Neon free Postgres**: no expiry, no card, 1 GB per project, compute scales to zero after 5 minutes idle
  (the first query after a pause is a little slower).
* **AWS: deliberately skipped.** Sign-up requires a payment method, and the free plan lasts up to 6 months
  (or until credits run out). That isn't "free forever", and nothing in this app needs S3 or Lambda.
  If you later want file attachments, S3 presigned uploads slot into `server/src/tasks.ts` as one extra route.
* **Docker: used.** Docker is free; Render builds our `Dockerfile` for free; GitHub Actions also builds it to
  prove it works. For local development you only need Docker for Postgres (optional).

## Features

* **Accounts**: register, sign in, sign out (JWT in an httpOnly cookie).
* **Board**: three columns (To do / In progress / Done). Move cards by **dragging the ⠿ handle** or with the card's
  Status menu (the menu is the keyboard- and screen-reader-friendly route).
* **Edit in place**: the *Edit* button turns a card into a form for title, details and labels.
* **Labels**: up to 5 per task, comma-separated; trimmed, lower-cased and de-duplicated (`"Bug, bug, URGENT"` becomes `bug, urgent`).
* **Checklist**: each task has its own items (max 30) with a progress bar; tick, add and remove them.
* **Dark mode**: follows your OS the first time, then remembers your choice (☾ / ☀ button).

### API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/logout` | session |
| GET | `/api/auth/me` | current user |
| GET / POST | `/api/tasks` | list (with checklist items) / create |
| PATCH / DELETE | `/api/tasks/:id` | edit title, details, status, labels / delete |
| POST | `/api/tasks/:id/subtasks` | add a checklist item |
| PATCH / DELETE | `/api/tasks/:id/subtasks/:subId` | tick or rename / remove an item |

## Project layout

```
shared/schemas.ts      Zod schemas used by BOTH server and client (one source of truth for validation)
server/
  prisma/              schema.prisma + SQL migrations
  src/env.ts           validates environment variables at boot
  src/auth.ts          register / login / logout / me + requireAuth middleware
  src/tasks.ts         tasks + checklist CRUD, every query scoped to the signed-in user
  src/app.ts           middleware, routes, error handler, static file serving
  test/api.test.ts     Vitest + Supertest against a real Postgres
client/src/
  api.ts               the only file that calls fetch
  useTaskActions.ts    TanStack Query mutations with optimistic updates + rollback
  AuthForm.tsx         React Hook Form + Zod login/register
  Board.tsx            columns (drop targets) + new-task form
  TaskCard.tsx         one card: drag handle, edit-in-place form, labels, status menu
  Checklist.tsx        checklist items + progress bar
  theme.ts, ThemeToggle.tsx   dark mode (saved choice, else OS setting)
  *.test.tsx           Vitest + React Testing Library
e2e/board.spec.ts      Playwright: the whole journey in a real browser
Dockerfile             multi-stage production image
.github/workflows/ci.yml
```

## Run it locally

Prerequisites: Node 22+, and either Docker (for Postgres) or a free Neon database.

```bash
npm run setup                      # install + generate Prisma client
docker compose up -d               # local Postgres on :5432 (skip if using Neon)
cp server/.env.example server/.env # then edit JWT_SECRET
npm run migrate:deploy -w server   # create tables
npm run dev                        # API on :3000, UI on http://localhost:5173
```

Run the tests:

```bash
npm run typecheck
npm test                           # API tests need Postgres + migrations applied
npx playwright install chromium    # once
npm run build && npm run e2e
```

## How it works

**Auth.** `POST /api/auth/register|login` verifies input with Zod, hashes passwords with bcrypt (cost 10),
and sets a 7-day JWT in an **httpOnly, SameSite=Lax, Secure (in production)** cookie. Scripts on the page can't read it,
which blunts XSS token theft. `requireAuth` verifies the cookie and stores the user id in `res.locals`.
Login returns the same message for unknown email and wrong password, and the auth routes are rate limited.

**Authorisation.** Every task query includes `userId` in its `where` clause. A user asking for someone else's task
gets a 404, not a 403, so ids can't be probed. `api.test.ts` proves it.

**Validation, twice.** `shared/schemas.ts` feeds React Hook Form in the browser (instant feedback) and the API
(the real gatekeeper, since clients can be bypassed). Invalid API input returns `400` with `fieldErrors`.

**TanStack Query.** `["me"]` holds the session, `["tasks"]` holds the board (each task includes its checklist).
`useTaskActions.ts` wraps every mutation: moving, editing, deleting, ticking or removing a checklist item **updates the cache
immediately and rolls back if the server rejects it** (`onMutate` / `onError`), then re-fetches so the cache matches the server.

**Drag and drop.** `@dnd-kit/core`: each card's handle is a draggable, each column a droppable. Dropping on a different column
runs the same `update` mutation as the Status menu. A 6px activation distance keeps plain clicks from becoming drags.

**Labels and checklist data.** Labels are a Postgres `text[]` column on `Task`. Checklist items are their own `Subtask` table
(`ON DELETE CASCADE`, so deleting a task removes its items). Item routes check ownership of the parent task first.

**Dark mode.** All colours are CSS variables; `theme.ts` sets `data-theme` on `<html>` before React renders, so there's no flash.

**One origin.** In production Express serves `client/dist`, so no CORS and cookies "just work". In development Vite proxies `/api` to Express to mimic that.

**Migrations.** The container runs `prisma migrate deploy` before starting, so each deploy brings the schema up to date.
Change the schema locally with `npm run migrate:dev -w server -- --name what_changed` and commit the new folder.
After pulling an update that adds a migration (like `0002_labels_subtasks`), run `npm install`, `npm run generate`
and `npm run migrate:deploy -w server` locally. In production the container applies it on the next deploy.

## Deploy for free

### 1. Put the code on your personal GitHub
```bash
git init && git add . && git commit -m "Taskboard"
git branch -M main
git remote add origin git@github.com:<you>/taskboard.git
git push -u origin main
```
Public repos get free Actions minutes; private repos have a monthly free allowance.

### 2. Create the database (Neon)
1. Sign up at neon.com (GitHub login works), create a project.
2. Copy the **direct** connection string (turn off "Connection pooling" in the dashboard; Prisma migrations
   need a direct connection). Append `&connect_timeout=15&connection_limit=5` so a sleeping database has time to wake:
   `postgresql://USER:PASS@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require&connect_timeout=15&connection_limit=5`

### 3. Create the web service (Render)
1. New → **Web Service** → connect your GitHub repo.
2. Language/runtime: **Docker**. Instance type: **Free**. Health check path: `/api/health`.
3. Environment variables: `DATABASE_URL` (from Neon) and `JWT_SECRET` (e.g. `openssl rand -base64 48`).
4. Create it. The first build takes a few minutes; the container applies migrations on start.
5. In the service settings set **Auto-Deploy to Off** (Actions will deploy after tests pass) and copy the **Deploy Hook** URL.

### 4. Connect Actions to Render
GitHub repo → Settings → Secrets and variables → Actions → New secret:
`RENDER_DEPLOY_HOOK_URL` = the hook URL. From now on, every push to `main` that passes CI redeploys the app.

## The workflow, step by step (`.github/workflows/ci.yml`)

| Job | What it does |
|---|---|
| `test` | Starts a throwaway Postgres 16 service container, installs deps (`npm ci`), generates Prisma client, applies migrations, typechecks, runs Vitest (API + React/RTL), builds, installs Chromium, runs Playwright against the built app. Uploads the Playwright report if anything fails. |
| `docker` | Builds the production image (with layer caching) so a broken Dockerfile fails on the PR, not at deploy time. |
| `deploy` | Only on pushes to `main`, only if `test` and `docker` passed: `curl -X POST` to Render's deploy hook. |

Pull requests run `test` and `docker` but never deploy.

## Things to know

* **Cold starts.** Idle for 15 minutes and the first visit takes about a minute while Render wakes the container
  (the UI shows an error with "give it a minute" if the first request times out). Good enough for a portfolio piece.
* **Secrets.** `server/.env` is git-ignored. Never commit real `DATABASE_URL` or `JWT_SECRET` values.
* **Dependency audit.** `npm audit` currently flags the Zod 3 line (memory use when validating very large constrained
  arrays; the labels array is validated, but request bodies are capped at 10 kB, which keeps it small) and transitive packages inside Prisma's CLI (dev tooling, not in the request path).
  Moving to Zod 4 and a newer Prisma major is the way to clear them, and would also need `@hookform/resolvers` 5 and Prisma config changes.
* **Not verified in my sandbox:** the real-Postgres API tests, Playwright and the Docker build could not run there
  (no access to Prisma's engine download host or Docker). The client tests, build and an in-memory run of the Express layer did pass.
  Your first CI run is the real check.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `prisma generate` errors about OpenSSL on Linux | install `openssl`; the Dockerfile already does |
| Render deploy loops on "migrate deploy" | `DATABASE_URL` is the pooled URL, use the direct one |
| Sign-in works locally but not on Render | `JWT_SECRET` missing/short (< 16 chars): check the service logs |
| Playwright can't find the app | run `npm run build` first; E2E serves `client/dist` |
