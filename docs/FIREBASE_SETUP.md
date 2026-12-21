# Firebase setup

Step by step setup of Firebase for this app, starting from nothing. The quick version is in [SETUP.md](./SETUP.md). Use this file when you are creating the project for the first time or something does not work.

Status note: these steps match `firebase.json`, `firestore.rules`, `firestore.indexes.json` and `.env.local.example` in this repo. The rules pass 28 emulator tests (`pnpm test:rules`) that replay every query and write the app makes, and `tests/firestore-indexes.test.ts` checks the indexes. Nothing has been run against a live Firebase project by the authors, so the checklist in step 10 is required, not optional.

## 1. Tools

- Node.js 20 or newer and pnpm
- Firebase CLI: `npm i -g firebase-tools`, then `firebase login`
- Java 21 or newer, only if you want the emulators (the Firestore emulator is a Java program)

## 2. Create the project

1. Open the [Firebase console](https://console.firebase.google.com/) and click Add project. Google Analytics is not needed.
2. Project settings, General, Your apps, click the web icon (`</>`), register an app. Skip Firebase Hosting.
3. Copy the `firebaseConfig` values shown. You need `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`.

## 3. Authentication

1. Build, Authentication, Get started.
2. Sign-in method tab: enable **Email/Password** (leave "Email link" off) and **Google**. For Google, pick a support email.
3. Settings tab, Authorized domains: `localhost` is present by default. Add your production domain and any preview domains (for example `your-app.vercel.app`). Sign-in from a domain that is not listed fails with `auth/unauthorized-domain`.

## 4. Firestore

1. Build, Firestore Database, Create database.
2. Choose production mode and a region close to your users. The region cannot be changed later.
3. Do not edit rules in the console. Deploy them from the repo in step 6.

Storage is not needed and the app does not load the Storage SDK.

## 5. Environment variables

```bash
cp .env.local.example .env.local
```

Fill in the six `NEXT_PUBLIC_FIREBASE_*` values from step 2 and set `NEXT_PUBLIC_BACKEND=firebase`. Then run the self-check:

```bash
pnpm check:firebase            # format checks, offline
pnpm check:firebase --online   # also asks Google whether the API key works for this project
```

It prints one line per variable (`OK`, `MISS`, `BAD`, `WARN`) and never prints a value. It catches the usual mistakes: an empty value, `https://` in the auth domain, an Android or iOS app ID instead of the web one, a sender ID from a different project, quotes or spaces, placeholders. It exits with code 1 when something is wrong. `--online` sends only the API key to `identitytoolkit` and reports whether it is accepted and belongs to `NEXT_PUBLIC_FIREBASE_PROJECT_ID` (the online check has not been run by the authors).

Restart `pnpm dev` after every change, because Next.js reads them at start up. Leave `NEXT_PUBLIC_USE_EMULATOR=false` unless you are running the emulators. For production hosting, set the same variables in the hosting provider's dashboard and rebuild, since they are inlined at build time.

## 6. Deploy rules and indexes

```bash
firebase use <your-project-id>
firebase deploy --only firestore:rules,firestore:indexes
```

`firebase.json` points at `firestore.rules` and `firestore.indexes.json`, so no extra flags are needed. If you have no `.firebaserc`, `firebase use <id>` creates one. Index builds can take a few minutes. Check status in Firestore, Indexes.

## 7. Restrict the web API key

The key is public by design, but restrict it anyway. Google Cloud console, APIs and Services, Credentials, open the "Browser key", set Application restrictions to HTTP referrers and list your domains (including `localhost:3000/*` for development). Do not restrict the API list so tightly that Identity Toolkit is blocked.

## 8. Emulators (optional)

```bash
firebase emulators:start --only auth,firestore
```

Then set `NEXT_PUBLIC_USE_EMULATOR=true` in `.env.local` and run `pnpm dev`. Ports (from `firebase.json`, used by `lib/firebase.ts`): Auth 9099, Firestore 8181. Earlier versions connected to 8080 and failed silently. Emulator data is lost on restart. Google sign-in in the emulator shows a fake account picker. Rules also run in the emulator, so it is the right place to try permission failures safely.

## 9. Granting premium

Clients cannot change `accountType` (rules block it). To grant premium:

1. Firestore Database, collection `users`, open the user's document. The document exists only after the user has signed in once.
2. Set `accountType` to `premium` (string). Optionally set `tier` to `premium`.
3. Ask the user to reload the page.

## 10. Verification checklist

Run these once, in order, with two browsers (or one normal and one private window) for accounts A and B. Each item names what to look at. Keep the browser console open: any `permission-denied` or `requires an index` message is a failure.

Configuration
- [ ] `pnpm check:firebase` ends with "Firebase configuration looks valid."
- [ ] `pnpm check:firebase --online` prints "API key accepted and matches the project ID".
- [ ] `firebase deploy --only firestore:rules,firestore:indexes` succeeded, and Firestore > Indexes shows the two `templates` composite indexes as Enabled.
- [ ] `pnpm build && pnpm start` (or your host) was rebuilt after the last `.env.local` change.

Accounts
- [ ] A signs up with email and password. Firestore shows `users/<uidA>` with `accountType: "free"`, `tier: "standard"`, `totalEarnings: 0`.
- [ ] A finishes onboarding and lands on the dashboard; `onboardingCompleted` is `true`.
- [ ] A signs out and in again. No console errors.
- [ ] Google sign-in works on `localhost` and on the deployed domain.
- [ ] "Forgot password?" sends an email (check spam).

Writing and export
- [ ] A opens a built-in template, edits the title, waits 30 seconds: the header shows "Saved at ..." and `userProjects/<id>` exists with `userId == uidA`.
- [ ] Reload: the text is still there.
- [ ] EPUB, HTML and PDF (print) all download or open.
- [ ] Dashboard: rename, duplicate and delete a project.

Templates and library
- [ ] A creates a template in the builder: `templates/<tid>` with `isPublished: false`, `revenuePercentage: 30`.
- [ ] A publishes it. B sees it in the library (signed in).
- [ ] B uses it: `templates/<tid>.usageCount` becomes 1 and `templates/<tid>/usage/<uidB>` exists.
- [ ] B uses it again (or duplicates the project): `usageCount` stays 1.
- [ ] B sends a suggestion. A sees "1 suggestion" on the dashboard, approves it, and the template name changes.
- [ ] In B's console, `updateDoc` on A's template fails with `permission-denied` (or simply check that B gets no edit page).
- [ ] Premium import is locked for A; after setting `accountType: "premium"` (step 9) and reloading it is open.

If every box is ticked, the Firebase configuration works for this app.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `auth/unauthorized-domain` | Domain not in Authentication, Settings, Authorized domains | Add the exact host, no scheme or path |
| `auth/popup-blocked` or `auth/popup-closed-by-user` | Browser blocked the popup, or the user closed it | Allow popups for the site, retry from a direct click |
| `auth/operation-not-allowed` | Provider not enabled | Enable it in step 3 |
| `auth/invalid-api-key` or "Missing NEXT_PUBLIC_FIREBASE_*" | `.env.local` empty or server not restarted | Fill it in, restart `pnpm dev` |
| `The query requires an index` | Indexes not deployed or still building | Run the deploy in step 6, or open the link in the error |
| `permission-denied` on every read | Rules not deployed, user signed out, or the query does not match the rules | Redeploy rules, check sign-in state, see [SECURITY.md](./SECURITY.md) |
| `permission-denied` when using a template | Usage batch rejected (own template, unpublished, already counted for this user) | The app retries without the usage log, so the project is still created. If it still fails, the deployed rules do not match the repo: redeploy |
| `users/<uid>` missing after sign-in | Profile write blocked by rules, the app falls back to a local profile | Check the console error and rules |
| Premium tab locked after granting | `accountType` is not exactly the string `premium`, or page not reloaded | Fix the value, reload |
| Emulator connection refused | Emulators not running or wrong ports | Start step 8 first (Auth 9099, Firestore 8181), or set `NEXT_PUBLIC_USE_EMULATOR=false` |
| `pnpm check:firebase` says BAD for a value you copied | Extra quotes, spaces, `https://`, or a value from another app/project | Copy again from Project settings > General > Your apps > Web app |
| `pnpm test:rules` fails to start | Java missing, or `HOME` not writable | Install Java 21+, run `HOME=/tmp/fbhome pnpm test:rules` |
| `firebase: command not found` | CLI not installed | `npm i -g firebase-tools` or use `npx firebase-tools` |
