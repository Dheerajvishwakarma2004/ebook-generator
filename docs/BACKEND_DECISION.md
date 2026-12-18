# Backend decision: Firebase and a built-in backend

## Current state

The app has two backends behind one interface. You can switch between them from the navigation (Firebase or Built-in), and the choice is remembered in the browser.

- **Firebase** (default): Firebase Auth and Firestore, accessed from the browser, protected by `firestore.rules`.
- **Built-in**: a SQLite database and route handlers under `/api/backend`, with its own accounts and sessions. It is a scoped version of what the earlier verdict below called a large job.

Neither backend is a hosted production service as shipped. See [Limits of the built-in backend](#limits-of-the-built-in-backend) before using it for real users.

## Previous verdict, and what changed

The earlier version of this document said: keep Firebase Auth and do not build a custom backend. A full replacement (auth, email, Google sign-in, data access, migration, review) was estimated at 21 to 27 working days, and that estimate still holds for a production grade replacement. Firebase also had no usage counter protection or payout system, and its flows had never been run live.

What changed: you asked for a backend you can switch to and from Firebase. A scoped version now exists. It trades completeness for a small surface: SQLite through Node's built-in `node:sqlite`, scrypt password hashes, hashed session tokens in an httpOnly cookie, CSRF double-submit plus an Origin check, an in-memory rate limiter, and server-side usage counting. It has automated tests (`pnpm test`, plus 18 browser tests with `pnpm test:e2e`), but it is not a replacement for the 21 to 27 day estimate. Anything outside the list below was left out on purpose.

The verdict for production use has not changed: for a small hosted project, Firebase Auth is still the lower risk choice, because it covers email delivery, Google sign-in, throttling and revocation.

## Limits of the built-in backend

- Single node. SQLite is a file on one machine. Several app instances cannot share it safely.
- The rate limiter is in memory. Counts reset on restart and are not shared across instances.
- No email delivery. A password reset request stores a one hour token and, outside production, prints the link to the server console. There is no confirm endpoint and no `/reset-password` page, so a reset cannot be completed yet.
- No Google sign-in. The button is hidden on the built-in backend.
- No data migration between backends. Accounts, projects and templates in one backend do not appear in the other. Switching signs you out.
- SQLite is not durable on serverless hosting (Vercel, most edge hosts), where the filesystem is ephemeral. Use a host with a persistent disk and set `CUSTOM_DB_PATH`.
- Not security audited. It follows common practice, but nobody independent has reviewed it.
- Not verified here: secure cookies over HTTPS, `CUSTOM_TRUST_PROXY` behind a real proxy, and behavior under load.

Also unverified on the Firebase side in this work: live Firebase (no project was available), Google sign-in, and switching to Firebase when it is configured. The Firestore rules were run against the emulator (`pnpm test:rules`, 18 tests).

## What the Firebase backend cannot enforce

| Concern | Status | Why |
| --- | --- | --- |
| Usage counter integrity | Weak | A signed-in user can create a project with a fresh id, get one usage log, and bump the counter by 1. Loop that and the count grows without limit. Rules cannot rate limit or detect real use. The built-in backend counts usage on the server, once per project id, and ignores any client claim about the template source. |
| Revenue share | Fixed perk | New templates get a fixed 30 percent share. Payouts are a future implementation and there is no payout system today. The UI shows no earnings estimate. |
| Rate limits | None | Firestore rules cannot count requests. Abuse protection is Firebase App Check plus quotas. |
| Account abuse | Weak | Email/Password sign-up has no email verification gate in the rules. |
| Compile API | Open | `/api/compile-ebook` runs for anyone. Input is validated, but there is no auth or throttling. |

## Cost

Numbers are approximate. Check [Firebase pricing](https://firebase.google.com/pricing) before relying on them.

| Option | Monthly cost | Notes |
| --- | --- | --- |
| Firebase Spark (free) | 0 USD | Firestore: 50k reads, 20k writes, 20k deletes per day, 1 GiB stored. Email/password and Google auth are free. |
| Firebase Blaze | Often 0 to 5 USD for a small app | Same free quota, then pay as you go. Needed for Cloud Functions. |
| Built-in backend on a small VM or container host | About 5 to 10 USD | Needs a persistent disk. You run backups. Add transactional email (0 to 20 USD) if you want password reset to work. |

## Risks of running your own auth

- Passwords: scrypt is used, but parameters need review as hardware changes.
- Sessions: 7 day expiry, tokens stored hashed. There is no "log out everywhere" action.
- Email: not implemented.
- Abuse: login, signup and reset are rate limited per process only.
- OAuth: not implemented.
- Compliance: you hold the password hashes and answer for a breach.

## Migration effort for a full production replacement

Estimates are working days for one developer who knows the stack. The built-in backend covers part of the data access and auth rows, not email, Google, migration or review.

| Task | Days |
| --- | --- |
| Library, database, schema | 2 |
| Email/password with hashing, verification, reset, rate limiting | 4 |
| Google OAuth and account linking | 1 to 2 |
| Data access and authorization on the server | 6 to 10 |
| Client call sites and pages | 3 |
| Data migration and cutover, including users | 2 |
| Tests, security review, deployment | 3 to 4 |
| Total | 21 to 27 days |

Firebase users can be exported with `firebase auth:export users.json --format=json`. The hashes use Firebase's modified scrypt with project specific parameters, so importing them needs custom verification, then a rehash on next login. Google users would need matching by verified email.

## What to do next (ordered)

1. Run [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) against a real Firebase project and test Google sign-in and the switch to Firebase. About 0.5 day.
2. Turn on Firebase App Check and require verified email before publishing.
3. If you use the built-in backend for real users: add a password reset confirm endpoint and page, an email provider, a shared rate limit store, and an independent security review.
4. Treat usage counts as an estimate. Payouts are a future implementation and need an authoritative ledger first.
5. Add auth and a rate limit to `/api/compile-ebook` if hosting costs or abuse show up.

## What would change the verdict

Prefer the built-in backend over Firebase if you must self-host, need relational queries, or Firebase costs pass roughly 100 to 150 USD a month. Then budget the missing pieces above first.
