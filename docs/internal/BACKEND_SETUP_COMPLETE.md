# Backend status notes (internal)

Internal status note for the owner. For user-facing setup see [../SETUP.md](../SETUP.md). This file replaces an older version that listed a `.env.local` with live credentials; that key was removed from the repo. If the key was ever pushed, rotate or restrict it in the Google Cloud console (see [../SECURITY.md](../SECURITY.md)).

## What the backend consists of

- Firebase Auth: email and password, Google sign-in (`lib/auth.ts`)
- Firestore: data layer in `lib/firestore.ts`, rules in `firestore.rules`, indexes in `firestore.indexes.json`
- Next.js route handler `app/api/compile-ebook/route.ts` (no database access)

## Current Firestore collections

```
users/{uid}
userDrafts/{uid}
userProjects/{projectId}
templates/{templateId}
templates/{templateId}/usage/{uid}_{projectId}
templates/{templateId}/suggestions/{suggestionId}
revenue/{id}                      (server-written only, unused today)
```

Removed from the earlier design: the top-level `templateUsage` collection and `users/{uid}/projects`.

## Known gaps

- No ad network, no payouts. Earnings are estimates (`lib/revenue.ts`).
- Premium is assigned by hand in the console.
- Firestore rules are untested in the emulator.
- `revenue/{id}` has rules but nothing writes to it.
