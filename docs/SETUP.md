# Setup

How to run the app locally and connect it to your own Firebase project.

For a longer walkthrough with a verification checklist see [FIREBASE_SETUP.md](./FIREBASE_SETUP.md). For the trade-offs between the two backends see [BACKEND_DECISION.md](./BACKEND_DECISION.md).

## Prerequisites

- Node.js 20 or newer
- pnpm (the repo ships `pnpm-lock.yaml`)
- A Firebase project (the free Spark plan is enough), unless you only use the built-in backend
- Node 22.5 or newer for the built-in backend (it uses `node:sqlite`)
- Optional: Firebase CLI (`npm i -g firebase-tools`) to deploy rules and indexes

## 1. Install

```bash
pnpm install
```

pnpm may print `ERR_PNPM_IGNORED_BUILDS` for some packages (sharp, protobufjs, @firebase/util). The install is still usable.

## 2. Create the Firebase project

1. Open the [Firebase console](https://console.firebase.google.com/) and add a project.
2. Add a **Web app** (Project settings, General, Your apps).
3. Copy the web app config values.
4. Enable **Authentication**, Sign-in method: **Email/Password** and **Google**.
5. Create a **Firestore Database** in production mode.
6. In Authentication settings, Authorized domains, add every domain the app is served from (`localhost` is there by default).

The app does not use Firebase Storage for data today, but `lib/firebase.ts` initialises it, so leaving it disabled is fine.

## 3. Environment variables

Copy the template and fill it in. `.env.local` is gitignored and must never be committed.

```bash
cp .env.local.example .env.local
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` | yes | Firebase web config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | yes | Firebase web config |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | yes | Firebase web config |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | yes | Firebase web config |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | yes | Firebase web config |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | yes | Firebase web config |
| `NEXT_PUBLIC_BACKEND` | no | `firebase` (default) or `custom`. The single backend switch, inlined at build time. Rebuild or restart after changing it. `/api/backend/*` returns 404 unless it is `custom` |
| `CUSTOM_DB_DRIVER` | no | `sqlite` (default) or `postgres`. Database for the built-in backend. Server only |
| `CUSTOM_DB_PATH` | no | SQLite file, default `.data/ebook.db` (gitignored). Must end in `.db`, `.sqlite` or `.sqlite3` and must not be inside `public/`, `.next/`, `app/` or `node_modules/`, otherwise the server refuses to start the backend. Server only |
| `CUSTOM_DB_URL` | with `postgres` | PostgreSQL connection string, for example `postgres://user:password@host:5432/ebook?sslmode=require`. Keep it secret (server only, never `NEXT_PUBLIC_`) |
| `CUSTOM_DB_POOL_MAX` | no | PostgreSQL pool size, default 10 |
| `CUSTOM_DB_MIGRATIONS_DIR` | no | Directory with the `.sql` migrations, default `db/migrations/postgres` |
| `CUSTOM_COOKIE_SECURE` | no | `true` or `false` overrides the Secure cookie flag. Default is on in production. Set `false` when serving the production build over plain http (for example local tests) |
| `CUSTOM_ALLOWED_ORIGINS` | no | Extra comma separated origins allowed to send writes. Required behind a TLS-terminating proxy that rewrites the host or scheme, otherwise every write returns `bad-origin`. Set it together with `CUSTOM_TRUST_PROXY`, for example `https://books.example.com` |
| `CUSTOM_TRUST_PROXY` | no | `true` reads the client address from `x-forwarded-for` for rate limiting. Only enable behind a proxy you control. When unset, per-address limits are skipped (so one shared bucket cannot lock out every user) and only the per-address-and-email limits apply. Set it in production |
| `NEXT_PUBLIC_USE_EMULATOR` | no | `true` in development connects the Auth (9099) and Firestore (8181) emulators, the ports in `firebase.json` |
| `NEXT_PUBLIC_AD_REVENUE_PER_USE` | no | Legacy. Only used by an internal estimate that is not shown anywhere (payouts are a future release) |

Check the Firebase values with `pnpm check:firebase` (prints only variable names and problems, never values).

Without the Firebase variables the app still builds and the public pages, compile API and built-in backend work. Firebase features fail at runtime, and `lib/firebase.ts` warns in the console only when Firebase is the active backend.

`NEXT_PUBLIC_` values are embedded in the browser bundle. Firebase web keys are identifiers, not secrets, but see [SECURITY.md](./SECURITY.md) for how to restrict them.

## 4. Deploy Firestore rules and indexes

The rules in `firestore.rules` are required. Without them the app will not work, and with permissive console defaults it would be insecure.

```bash
firebase login
firebase use <your-project-id>
firebase deploy --only firestore:rules,firestore:indexes
```

`firebase.json` already points at `firestore.rules` and `firestore.indexes.json`. The indexes cover the published-templates queries (`isPublished` with `usageCount` or `createdAt`) and the collection group queries on `suggestions` and `usage`. If a query fails with a "requires an index" error, follow the link in the browser console, or redeploy the indexes file.

You can also paste `firestore.rules` into the console (Firestore, Rules) for a quick start.

## 5. Run

```bash
pnpm dev        # http://localhost:3000
pnpm test       # vitest unit tests
pnpm test:rules # Firestore rules tests on the emulator (needs Java 11+, uses port 8181)
pnpm lint       # eslint
pnpm exec tsc --noEmit
pnpm build && pnpm start
```

## Switching backends

Set `NEXT_PUBLIC_BACKEND` to `firebase` or `custom` in `.env.local` (or the build environment) and rebuild or restart. There is no UI control and no `localStorage` override; a stale `ebook.backend` value in a browser is ignored. Data is not migrated: each backend has its own accounts and content.

To run only the built-in backend, set `NEXT_PUBLIC_BACKEND=custom` and no Firebase variables. The SQLite file and tables are created on first request. Hosts with an ephemeral filesystem will lose the data, see [BACKEND_DECISION.md](./BACKEND_DECISION.md).

## Tests

| Command | What it runs |
| --- | --- |
| `pnpm test` | vitest unit and API tests, including the built-in backend (`tests/custom-backend.test.ts`) |
| `pnpm test:e2e` | Playwright tests at 375px and 1280px, see `tests/e2e/`. It deletes `/tmp/e2e.db`, builds with `NEXT_PUBLIC_BACKEND=custom`, and starts the server on port 3100 with `CUSTOM_COOKIE_SECURE=false`. Set `E2E_REUSE_SERVER=1` to reuse a running server. Install a browser once with `pnpm exec playwright install chromium` |
| `pnpm test:rules` | `firestore.rules` on the Firestore emulator (18 tests). Needs Java 11+. The emulator uses port 8181 (set in `firebase.json`). If the home directory is read-only, run with `HOME=/tmp/fbhome` |

The e2e run rebuilds `.next` with the custom backend as default. Run `pnpm build` again before deploying a Firebase default.

## 6. Granting premium

Premium is not self-service. The rules stop clients from changing `accountType`. To enable the premium document import for a user:

1. Firebase console, Firestore Database, collection `users`, the user's document.
2. Set `accountType` to `premium` (you can also set `tier` to `premium`).

Do this with the console or a trusted server using the Admin SDK. The same check is enforced in `firestore.rules` for templates with `source: 'ai'`.

## Running against the emulators

```bash
firebase emulators:start --only auth,firestore
```

Set `NEXT_PUBLIC_USE_EMULATOR=true` in `.env.local` and run `pnpm dev`. The rules are covered by `pnpm test:rules`. Firebase flows in the browser have not been run against a live project.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| "Missing NEXT_PUBLIC_FIREBASE_* environment variables" in the console (Firebase backend active) | `.env.local` missing or dev server not restarted after editing it |
| `permission-denied` on every request | Rules not deployed, or the user is not signed in |
| "requires an index" error | Indexes not deployed, see step 4 |
| Google sign-in popup fails | Domain not in Authorized domains, or popup blocked |
| Premium import tab is locked | The user's `accountType` is not `premium`, see step 6 |
| Built-in login works in dev but not on a production build over http | Secure cookie flag. Set `CUSTOM_COOKIE_SECURE=false` |
| Built-in data vanished after a deploy | Ephemeral filesystem. Set `CUSTOM_DB_PATH` to a persistent disk |

## Password reset on the built-in backend

The built-in backend sends no email and has no reset confirm endpoint. The login page hides the "Forgot password?" link on it and shows "Password reset is not available on this backend". The request endpoint still answers `{ ok: true }` but stores nothing. On Firebase, reset emails work as before.
