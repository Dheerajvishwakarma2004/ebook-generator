# Do we need our own auth backend?

## Verdict

No. Do not build a custom authentication backend. Keep Firebase Auth. Building password handling, sessions and email delivery yourself would cost 2 to 4 weeks, would be less secure than what you have, and fixes none of the real problems in this app. The real problems are elsewhere: the usage counter can be inflated by clients, and nothing in the system can pay anyone. Those need a small trusted server component (a few Next.js route handlers using `firebase-admin`), not a replacement for auth. That component is not worth building until real money or real abuse exists, so this change adds no backend code.

Is it possible? Yes. Is it practical? Not for auth. Is it best? Firebase Auth is the better choice for a solo or small project.

## What the current code actually is

- The app is a Next.js front end that talks to Firestore directly from the browser. Security is `firestore.rules` and nothing else.
- Authentication already works through Firebase Auth. The login flow in `lib/auth.ts` is a thin wrapper. Nothing is wrong with the auth model itself.
- The only server code is `app/api/compile-ebook/route.ts`, which does not check who the caller is.
- The Firebase flows have never been run live, and the rules have never been run against the emulator. The environment used for this work has Java but not `firebase-tools`, and no Firebase project. So even the current design is unproven. Any claim that "Firebase is working" would be a guess.

Being direct about the current state: the rules file is long and clever (batch plus `existsAfter` to gate the counter). Clever rules that have no tests are a liability. The first thing to spend time on is rules tests, not a rewrite.

## What rules cannot enforce

| Concern | Status | Why |
| --- | --- | --- |
| Usage counter integrity | Weak | A signed-in user can create a project with a fresh id, get one usage log, and bump the counter by 1. Loop that and the count grows without limit. Rules cannot rate limit or detect "real" use. Fake accounts make it worse. |
| Revenue share | Not enforced | New templates get a fixed 30 percent share, a number validated on write (0 to 70). Payouts are a future implementation and there is no payout system today. The UI shows no earnings estimate. Do not present it as money owed. |
| Rate limits | None | Firestore rules cannot count requests. Abuse protection is Firebase App Check plus quotas. |
| Account abuse | Weak | Email/Password sign-up has no email verification gate in the rules. Anyone can create many accounts. |
| Compile API | Open | `/api/compile-ebook` runs for anyone. Input is validated, but there is no auth or throttling. |

Where a server would help: the counter (increment only after a server-side check of auth, App Check and a per-user rate limit), any payout calculation, and rate limiting the compile route. All three fit in 3 to 6 route handlers using `firebase-admin`.

## Cost

Numbers are approximate and current as of writing. Check [Firebase pricing](https://firebase.google.com/pricing) before relying on them.

| Option | Monthly cost | Notes |
| --- | --- | --- |
| Firebase Spark (free) | 0 USD | Firestore: 50k reads, 20k writes, 20k deletes per day, 1 GiB stored. Auth: email/password and Google are free with no cap on users for these providers. |
| Firebase Blaze (pay as you go) | Often 0 to 5 USD for a small app | Same free quota, then about 0.03 to 0.06 USD per 100k reads and 0.09 to 0.18 USD per 100k writes depending on region. Needed for Cloud Functions and for SMS or phone auth. |
| Own backend: small VM or container host | 5 to 10 USD | You also run the app. Does not include the database. |
| Own backend: managed Postgres | 0 to 15 USD | Free tiers exist and sleep or limit. Production tiers start near 15 to 25 USD. |
| Own backend: transactional email | 0 to 20 USD | Needed for verification and password reset. Free tiers are small. Deliverability (SPF, DKIM, DMARC) is your job. |
| Own backend total | About 10 to 40 USD plus your time | Compared with 0 to 5 USD on Firebase. |

The cost that matters is time. At the lowest realistic rate for your time, 3 weeks of auth work costs far more than years of Firebase fees at this scale.

At the Spark limits, one active user doing 200 reads and 30 writes a day gives room for roughly 250 daily users before the read quota binds. If you pass that, Blaze is cents per day, not a crisis.

## Risks of rolling your own auth

- Password hashing: you must pick and tune argon2id or bcrypt, handle upgrades, and never log passwords. Mistakes here leak every user.
- Sessions: cookie flags, rotation, revocation, CSRF, logout on all devices. Firebase gives ID tokens and refresh tokens with revocation.
- Email: verification and reset mail, link expiry, deliverability, bounce handling.
- Abuse: credential stuffing, enumeration through error messages, lockouts, CAPTCHA. Firebase has built-in throttling (`auth/too-many-requests`) and supports App Check.
- OAuth: Google sign-in needs its own implementation, state and PKCE handling, account linking rules.
- Compliance: you become the party that stores password hashes and responds to breach notices.

None of these are impossible. Each is a place where a solo developer ships a vulnerability. Using a library like Auth.js or Lucia reduces the work, but you still own the database, the email and the operations.

## Migration effort, if you did it anyway

Estimates are in working days for one developer who knows the stack.

| Task | Days |
| --- | --- |
| Choose and set up library (Auth.js or similar), database, schema | 2 |
| Email/password with hashing, verification, reset, rate limiting | 4 |
| Google OAuth and account linking | 1 to 2 |
| Replace Firestore data access and rules with server routes and SQL authorization | 6 to 10 |
| Rewrite `lib/auth-context.tsx`, `lib/auth.ts`, `lib/firestore.ts` call sites and pages | 3 |
| Data migration and cutover, including users | 2 |
| Tests, security review, deployment | 3 to 4 |
| Total | 21 to 27 days |

Users: `firebase auth:export users.json --format=json` gives you password hashes, but they use Firebase's modified scrypt with project specific parameters (hash key, salt separator, rounds, memory cost) that you obtain from the console. You can import these into your own system and verify them, then rehash on next login. Google users migrate by matching verified email, with the risk of duplicate accounts if the email differs. Plan on a forced password reset for anyone you cannot verify.

Lock-in: Firebase Auth is the lowest lock-in part of Firebase because `auth:export` exists. Firestore is the sticky part, because the data model and the rules are Firestore specific. If you ever leave, the data layer is the expensive move, not auth.

## What to do instead (ordered)

1. Run the rules against the emulator with `@firebase/rules-unit-testing` (done: `pnpm test:rules`, tests in `tests/rules/`) and cover: profile write limits, template create, creator-only edits, the usage batch (allowed once, rejected twice, rejected for own template), suggestions, revenue is read-only. About 1 to 2 days. This is the highest value item.
2. Run the checklist in [FIREBASE_SETUP.md](./FIREBASE_SETUP.md) against a real project. About 0.5 day.
3. Turn on Firebase App Check (reCAPTCHA Enterprise or v3) and enforce it for Firestore and Auth. About 0.5 day.
4. Require verified email before users can publish templates or have uses counted (`request.auth.token.email_verified` in rules). About 0.5 day.
5. Treat usage counts as an estimate in the UI and docs until step 6 exists. Never promise payouts.
6. Only when money is involved: add a route handler using `firebase-admin` that records usage, applies per-user and per-template throttling, and is the only writer of `usageCount` and `revenue`. Then deny client writes to `usageCount`. About 3 to 5 days, and it requires a service account kept in server environment variables, plus Blaze if you move it to Cloud Functions.
7. Add auth and a rate limit to `/api/compile-ebook` if hosting costs or abuse show up.

## What would change the verdict

Move to a custom backend only if one of these becomes true:

- You must pay creators real money. Then you need an authoritative ledger, tax and payout records, and fraud review. That is a server and a SQL database, though you can keep Firebase Auth in front of it.
- You need relational queries that Firestore cannot do (joins, reporting, full text search) and the workarounds cost more than the move.
- You must run in a region or on infrastructure Firebase cannot serve, or a customer requires self-hosting.
- Firebase costs pass roughly 100 to 150 USD a month with no revenue offset, where a flat-priced server and database would be cheaper.
- You need enterprise SSO (SAML, SCIM) beyond what Identity Platform offers at an acceptable price.

Even then, the first move is adding a server next to Firebase. Replacing Firebase Auth is the last step, not the first.
