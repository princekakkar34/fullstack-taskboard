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

* **Accounts**: email + password, or **Continue with Google / GitHub** (optional, see below). JWT in an httpOnly cookie.
* **Board**: three columns (To do / In progress / Done). **Drag the ⠿ handle** to reorder within a column or move to another
  one; the ↑ ↓ buttons and the Status menu do the same from the keyboard. Order is saved.
* **Due dates**: pick a date on any task; overdue and due-today tasks are highlighted (finished tasks never are).
* **Search**: filters by title, details, labels and checklist items; every word must match. The query lives in the URL
  (`?q=`), so a filtered board survives a reload. Reordering is paused while a search is active.
* **Edit in place**: the *Edit* button turns a card into a form for title, details, labels and due date.
* **Labels**: up to 5 per task, comma-separated; trimmed, lower-cased, de-duplicated (`"Bug, bug, URGENT"` becomes `bug, urgent`).
* **Checklist**: each task has its own items (max 30) with a progress bar.
* **Dark mode**: follows your OS the first time, then remembers your choice (☾ / ☀).

### API

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/logout` | email + password session |
| GET | `/api/auth/me` | current user |
| GET | `/api/auth/providers` | which of Google / GitHub are configured |
| GET | `/api/auth/oauth/:provider`, `/api/auth/oauth/:provider/callback` | start / finish "Continue with ..." |
| GET / POST | `/api/tasks` | list (ordered, with checklist items) / create (bottom of To do) |
| PATCH / DELETE | `/api/tasks/:id` | edit title, details, labels, due date / delete |
| PATCH | `/api/tasks/:id/move` | `{ status, index }`: change column and/or position (re-numbers the column) |
| POST | `/api/tasks/:id/subtasks` | add a checklist item |
| PATCH / DELETE | `/api/tasks/:id/subtasks/:subId` | tick or rename / remove an item |

## Project layout

```
shared/schemas.ts      Zod schemas used by BOTH server and client (one source of truth for validation)
shared/order.ts        insertAt(): the one reordering rule the server and the optimistic UI both use
server/
  prisma/              schema.prisma + SQL migrations
  src/env.ts           validates environment variables at boot
  src/session.ts       start a session (JWT cookie) + requireAuth, shared by both sign-in methods
  src/auth.ts          register / login / logout / me / providers
  src/oauth.ts         "Continue with Google / GitHub": authorization-code flow, state check, account linking
  src/tasks.ts         tasks + checklist CRUD, every query scoped to the signed-in user
  src/app.ts           middleware, routes, error handler, static file serving
  test/api.test.ts     Vitest + Supertest against a real Postgres (auth, tasks, ordering, due dates, checklist)
  test/oauth.test.ts   the OAuth flow with GitHub's servers faked
client/src/
  api.ts               the only file that calls fetch
  useTaskActions.ts    TanStack Query mutations with optimistic updates + rollback
  AuthForm.tsx         React Hook Form + Zod login/register
  Board.tsx            columns (drop targets) + new-task form
  TaskCard.tsx         one card: drag handle, edit-in-place form, labels, status menu
  Checklist.tsx        checklist items + progress bar
  order.ts             column order, optimistic move, "where did the drop land?" (pure, unit-tested)
  dates.ts, search.ts  due-date state / formatting, search matching (pure, unit-tested)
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

## Sign in with Google / GitHub (optional)

The buttons only appear for providers you configure; with nothing set, the app is email + password only.
You need a client ID and secret from each provider (free, no card). Redirect URLs are
`<BASE_URL>/api/auth/oauth/<provider>/callback`, where `BASE_URL` is where your browser reaches the app
(`http://localhost:5173` locally, your Render URL in production).

**GitHub**
1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Homepage URL: your `BASE_URL`. Authorization callback URL: `http://localhost:5173/api/auth/oauth/github/callback`.
3. Generate a client secret. A GitHub OAuth App takes **one** callback URL, so make a second app for production
   (callback `https://<your-service>.onrender.com/api/auth/oauth/github/callback`).

**Google**
1. Google Cloud Console → create a project → Google Auth Platform (the OAuth consent screen): app name, support email,
   audience **External**.
2. Credentials → Create credentials → OAuth client ID → Web application. Under Authorized redirect URIs add both
   `http://localhost:5173/api/auth/oauth/google/callback` and `https://<your-service>.onrender.com/api/auth/oauth/google/callback`.
3. This app asks only for the basic `openid email` scopes. Per Google's docs, apps in *Testing* status that request only
   basic identity scopes can be used by any Google account, but visitors see a "testing" warning. Press **Publish app** to
   remove it. No verification is needed for these scopes, though your app name and logo only show once brand verification is done.

**Set the variables** (in `server/.env` locally, in the Render service's Environment tab in production):
```
BASE_URL=http://localhost:5173        # production: https://<your-service>.onrender.com  (required there)
GITHUB_CLIENT_ID=...    GITHUB_CLIENT_SECRET=...
GOOGLE_CLIENT_ID=...    GOOGLE_CLIENT_SECRET=...
```
Restart the server; the buttons show up on the sign-in page.

**How it works and what it protects against**
* `GET /api/auth/oauth/:provider` creates a random `state`, stores it in a 10-minute httpOnly cookie and redirects to the provider.
* The callback only continues if the `state` in the URL matches that cookie (blocks forged "login CSRF" callbacks). The server then swaps
  the `code` for a token **server to server** with the client secret, asks the provider for a *verified* email, and starts the same JWT cookie session as a password login.
* The redirect URI comes from `BASE_URL`, never from request headers. Failures redirect to `/?auth_error=<fixed code>`, never echoing provider text.
* **Account linking policy**: an email the provider has verified is linked to an existing account only if that account's email was
  itself verified (i.e. created through a provider). A password account whose email was never verified is **not** taken over, because
  otherwise someone could register your address with a password first and then inherit your Google sign-in. Those users see
  "That email already has a password account" and sign in with their password. Accounts created through a provider have no password.
* Not done: PKCE (optional for a server-side client with a secret), and linking a provider from inside a signed-in session.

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

**Ordering.** Each task has an integer `position` within its column. `PATCH /tasks/:id/move` takes `{ status, index }`, inserts the task
at that index in the target column and re-numbers the column 0..n in one transaction. The browser applies the same `insertAt` rule
optimistically and rolls back on error. New tasks go to the bottom of To do. Due dates are a Postgres `DATE` and travel as `"YYYY-MM-DD"`
strings, so there are no time-zone surprises; "overdue" is judged in the viewer's own time zone.

**One origin.** In production Express serves `client/dist`, so no CORS and cookies "just work". In development Vite proxies `/api` to Express to mimic that.

**Migrations.** The whole schema (users, provider accounts, tasks, checklist items) is one baseline migration,
`server/prisma/migrations/0001_init`. The container runs `prisma migrate deploy` before starting, so every deploy brings the
database up to date. From here on, change the schema with `npm run migrate:dev -w server -- --name what_changed` and commit the new
folder; Prisma applies migrations in folder-name order and remembers which ones each database has already run.

**Starting from a fresh database.** The baseline only works on an empty database (or one that already ran this exact `0001_init`).
If a database ran the earlier multi-migration history, Prisma will report drift. Either create a new empty database
(Neon: a new database or branch, then update `DATABASE_URL`), or wipe the old one, which **deletes all its data**:
```bash
cd server && npx prisma migrate reset
```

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
   For Google/GitHub sign-in also set `BASE_URL` (your `https://<service>.onrender.com` address) and the client IDs/secrets from the section above.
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
