# Setup

How to run the app locally and connect it to your own Firebase project.

For a longer walkthrough with a verification checklist see [FIREBASE_SETUP.md](./FIREBASE_SETUP.md). For why auth stays on Firebase see [BACKEND_DECISION.md](./BACKEND_DECISION.md).

## Prerequisites

- Node.js 20 or newer
- pnpm (the repo ships `pnpm-lock.yaml`)
- A Firebase project (the free Spark plan is enough)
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
| `NEXT_PUBLIC_USE_EMULATOR` | no | `true` in development connects Auth (9099), Firestore (8080) and Storage (9199) emulators |
| `NEXT_PUBLIC_AD_REVENUE_PER_USE` | no | Estimated gross ad revenue in USD per template use, default `0.05`. Only used by the backend revenue summary (payouts are a future implementation) |

Without the Firebase variables the app still builds and the public pages and compile API work. Anything that needs Firebase fails at runtime and `lib/firebase.ts` logs an error to the console.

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

## 6. Granting premium

Premium is not self-service. The rules stop clients from changing `accountType`. To enable the premium document import for a user:

1. Firebase console, Firestore Database, collection `users`, the user's document.
2. Set `accountType` to `premium` (you can also set `tier` to `premium`).

Do this with the console or a trusted server using the Admin SDK. The same check is enforced in `firestore.rules` for templates with `source: 'ai'`.

## Running against the emulators

```bash
firebase emulators:start --only auth,firestore
```

Set `NEXT_PUBLIC_USE_EMULATOR=true` in `.env.local` and run `pnpm dev`. The rules have not been exercised against the emulator test suite yet, so test the flows by hand (see [SECURITY.md](./SECURITY.md)).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| "Missing NEXT_PUBLIC_FIREBASE_* environment variables" in the console | `.env.local` missing or dev server not restarted after editing it |
| `permission-denied` on every request | Rules not deployed, or the user is not signed in |
| "requires an index" error | Indexes not deployed, see step 4 |
| Google sign-in popup fails | Domain not in Authorized domains, or popup blocked |
| Premium import tab is locked | The user's `accountType` is not `premium`, see step 6 |
