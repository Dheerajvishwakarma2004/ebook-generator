# Firebase setup

Step by step setup of Firebase for this app, starting from nothing. The quick version is in [SETUP.md](./SETUP.md). Use this file when you are creating the project for the first time or something does not work.

Status note: these steps match `firebase.json`, `firestore.rules`, `firestore.indexes.json` and `.env.local.example` in this repo. The flows have not been run against a live Firebase project or the emulator by the authors, so treat the verification checklist at the end as required, not optional.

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

Storage is not needed. `lib/firebase.ts` initialises the Storage client, which does nothing until you use it.

## 5. Environment variables

```bash
cp .env.local.example .env.local
```

Fill in the six `NEXT_PUBLIC_FIREBASE_*` values from step 2. Restart `pnpm dev` after every change, because Next.js reads them at start up. Leave `NEXT_PUBLIC_USE_EMULATOR=false` unless you are running the emulators. For production hosting, set the same variables in the hosting provider's dashboard and rebuild, since they are inlined at build time.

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

Then set `NEXT_PUBLIC_USE_EMULATOR=true` in `.env.local` and run `pnpm dev`. Ports: Auth 9099, Firestore 8080. Emulator data is lost on restart. Google sign-in in the emulator shows a fake account picker. Rules also run in the emulator, so it is the right place to try permission failures safely.

## 9. Granting premium

Clients cannot change `accountType` (rules block it). To grant premium:

1. Firestore Database, collection `users`, open the user's document. The document exists only after the user has signed in once.
2. Set `accountType` to `premium` (string). Optionally set `tier` to `premium`.
3. Ask the user to reload the page.

## 10. Verification checklist

Run these by hand once. Each line is a thing the code assumes but has not been proven against a real project.

- [ ] Sign up with email and password. A document `users/<uid>` appears with `accountType: free`.
- [ ] Sign out, sign in again. No `permission-denied` in the browser console.
- [ ] Sign in with Google from `localhost` and from your production domain.
- [ ] Password reset email arrives (check spam).
- [ ] Create a template in the builder. It appears in `templates` with `isPublished: false`.
- [ ] Publish it. It shows in the library for a second account.
- [ ] As the second account, use the template. `templates/<id>.usageCount` goes up by 1, and `templates/<id>/usage/<uid>_<projectId>` exists.
- [ ] As the second account, try to edit someone else's template from the browser console. It must fail.
- [ ] Library queries load with no "requires an index" error.
- [ ] Premium import is locked for a free user and open after step 9.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `auth/unauthorized-domain` | Domain not in Authentication, Settings, Authorized domains | Add the exact host, no scheme or path |
| `auth/popup-blocked` or `auth/popup-closed-by-user` | Browser blocked the popup, or the user closed it | Allow popups for the site, retry from a direct click |
| `auth/operation-not-allowed` | Provider not enabled | Enable it in step 3 |
| `auth/invalid-api-key` or "Missing NEXT_PUBLIC_FIREBASE_*" | `.env.local` empty or server not restarted | Fill it in, restart `pnpm dev` |
| `The query requires an index` | Indexes not deployed or still building | Run the deploy in step 6, or open the link in the error |
| `permission-denied` on every read | Rules not deployed, user signed out, or the query does not match the rules | Redeploy rules, check sign-in state, see [SECURITY.md](./SECURITY.md) |
| `permission-denied` when using a template | Usage batch rejected (own template, unpublished, duplicate project id) | Expected for those cases. Otherwise check the rules deployed match the repo |
| `users/<uid>` missing after sign-in | Profile write blocked by rules, the app falls back to a local profile | Check the console error and rules |
| Premium tab locked after granting | `accountType` is not exactly the string `premium`, or page not reloaded | Fix the value, reload |
| Emulator connection refused | Emulators not running or wrong ports | Start step 8 first, or set `NEXT_PUBLIC_USE_EMULATOR=false` |
| `firebase: command not found` | CLI not installed | `npm i -g firebase-tools` or use `npx firebase-tools` |
