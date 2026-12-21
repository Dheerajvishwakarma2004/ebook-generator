# Security

## Public Firebase config

The `NEXT_PUBLIC_FIREBASE_*` values are shipped to every browser. They identify your project and are not secrets. Real protection comes from Firestore rules and Auth settings. Still:

- Keep `.env.local` out of git (it is in `.gitignore`).
- In Google Cloud console, APIs and Services, Credentials, restrict the browser API key to your site's HTTP referrers and to the Firebase APIs the app uses.
- Add only your own domains to Firebase Auth authorized domains.
- If a key was ever committed, treat it as exposed: restrict or rotate it. Removing it from the latest commit does not remove it from git history.

## Rules model (`firestore.rules`)

| Collection | Read | Write |
| --- | --- | --- |
| `users/{uid}` | Owner | Owner creates with `accountType: 'free'`, `tier: 'standard'`, `totalEarnings: 0`. Updates limited to `displayName`, `photoURL`, `bio`, `premiumInterest`, `onboardingCompleted`, `updatedAt`. No delete |
| `userDrafts/{uid}` | Owner | Owner |
| `userProjects/{id}` | Owner | Owner, `userId` immutable |
| `templates/{id}` | Signed-in users if published, else creator | Creator creates (unpublished, `usageCount` 0, share exactly 30, `creatorName` at most 100 characters). Creator updates cannot change `creatorId` or `usageCount`; the share may stay as stored or become 30. Delete only when unpublished |
| `templates/{id}/usage/{uid}` | Creator and the user (the user may also check that their own log does not exist yet) | One per user, created in the same batch as a project of that user for this template and the counter +1. No update or delete |
| `templates/{id}/suggestions/*` | Suggester and creator | Non-creators create on published templates, title at most 100, description 1000, details 2000 characters. Creator can only set `status` and `resolvedAt`. Suggester may delete pending ones |
| `revenue/*` | Creator | Nobody (server only) |

Other design points:

- Emails live only in `users/{uid}`, which only the owner can read. Templates carry a denormalised `creatorName` instead.
- `usageCount` can only rise by exactly one per new usage log, only once per user, and only for published templates the user does not own.
- The revenue share is a fixed 30 percent perk. Payouts are a future release.

## Built-in backend

The built-in backend (`/api/backend`, code in `lib/server/`) replaces the rules with checks in route handlers. It was audited as an attacker would in the `feature/functional-audit` branch; every check below has an attack-style test in `tests/security-audit.test.ts`.

| Area | Behaviour |
| --- | --- |
| Passwords | scrypt N=2^15, r=8, p=3 (an OWASP setting), 16-byte random salt, constant-time compare, run off the event loop. Older hashes are upgraded on the next login. Unknown emails are checked against a dummy hash so timing does not reveal accounts |
| Sessions | 32 random bytes in the `ebook_session` cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production (`CUSTOM_COOKIE_SECURE` overrides). Only the SHA-256 is stored. 7-day expiry. A new token on every sign-in and sign-up (the previous one is deleted); sign-out deletes it on the server |
| CSRF | Every POST, PUT, PATCH and DELETE needs `x-csrf-token` equal to the `ebook_csrf` cookie and an Origin (or Referer) of this server or `CUSTOM_ALLOWED_ORIGINS`; non-JSON bodies get 415 |
| Rate limits | In memory per process: login 10 per 15 min per address and email, sign-up 5 per hour (and 100 per hour in total without a trusted proxy), reset 5 per hour, writes 120 per minute per user, book rendering 60 per minute per caller. Per-address limits need `CUSTOM_TRUST_PROXY=true` |
| Input | Bodies are capped while streaming (8 KB for auth, 4 MB for books). Chapters, positions, style snapshots, templates and drafts are validated with the same limits as the export routes. Quotas: 500 projects and 200 templates per user, 5 pending suggestions per user and template |
| SQL | Parameterised statements only, in two adapter files (SQLite, PostgreSQL); a test fails if a query interpolates anything but fixed column lists |
| Authorization | Mirrors the rules (table below). Other users' private resources answer 404 |
| Mass assignment | Sign-up ignores `accountType`, `tier`, `totalEarnings`, `uid`. Profile updates accept only `displayName`, `photoURL` (https only), `bio`, `premiumInterest`, `onboardingCompleted`. `creatorName` is set from the account, the share is fixed, `creatorId`, `usageCount` and `userId` cannot change |
| Usage counting | On the server, once per user per template, in a transaction |
| Errors | Internal errors answer a generic 500; SQL, paths and stacks are never returned |
| Database path | `CUSTOM_DB_PATH` must end in `.db`, `.sqlite` or `.sqlite3` and must not be inside a served or build directory |
| Password reset | Not available (no email provider). The request route stores nothing and answers the same for every address |

Known accepted risks: sign-up answers "email already in use" (as Firebase does by default), so an attacker can test whether an address has an account, at 5 tries per hour per address and email; the per-email login limit can lock a victim out of password sign-in for 15 minutes; rate limits are per process and reset on restart.

Rule to route mapping (also in the header of `lib/server/api.ts`):

| firestore.rules | Route | Enforcement |
| --- | --- | --- |
| users read: owner only | `GET users/:uid` | uid must equal the session user, else 404 |
| users create: free, standard, 0 earnings | `POST auth/signup` | server sets `accountType`, `tier`, `totalEarnings` |
| users update: allowed keys only | `PATCH users/:uid` | `EDITABLE_USER_FIELDS` whitelist, else 403 |
| users delete: never | no route | |
| userDrafts: owner | `GET/PUT/DELETE drafts/me` | keyed by the session user |
| userProjects: owner | `GET/PATCH/DELETE projects/:id` | owner only, else 404; `userId` immutable |
| userProjects create | `POST projects` | `userId` from the session |
| templates read: published or creator | `GET templates`, `GET templates/:id` | signed in; unpublished only for the creator |
| templates create: unpublished, 0 usage, share 30, valid style, `ai` needs premium | `POST templates` | `validateTemplate()` |
| templates update: creator, `creatorId` and `usageCount` immutable | `PATCH templates/:id`, `POST .../publish`, `POST .../unpublish` | creator only; forbidden changes get 403 |
| templates usage counter bump | `POST projects` | counted on the server, once per user |
| templates delete: creator and unpublished | `DELETE templates/:id` | |
| usage read: creator or user | `GET templates/:id/usage` | |
| usage create: once per user, not own template | `POST projects` | `insertUsageIfFirst` |
| suggestions read: suggester or creator | `GET templates/:id/suggestions` | filtered by the session user |
| suggestions create: published, not creator | `POST templates/:id/suggestions` | |
| suggestions update: creator, pending only | `POST templates/:id/suggestions/:sid/resolve` | one transaction with the template patch |
| suggestions delete: suggester, pending only | `DELETE templates/:id/suggestions/:sid` | |
| revenue: read-only for creator | none | not stored |

The audit was done by the same team that wrote the code; it is not an independent review. Not verified: `Secure` cookies over a real HTTPS deployment, behaviour behind a real reverse proxy, and multi-instance deployments (the rate limiter is per process).

## Whole app

- Security headers on every response (`security-headers.mjs`, applied in `next.config.mjs`): `Content-Security-Policy` with `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`; `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy`; `Cross-Origin-Opener-Policy: same-origin-allow-popups`; HSTS. `X-Powered-By` is off. The CSP still allows inline scripts because statically rendered Next.js pages need them; a nonce-based policy would make every page dynamic.
- Book previews render in iframes with `sandbox="allow-same-origin allow-modals"` (no scripts); template previews use `sandbox=""`.
- All user text in books is escaped; font and colour values are format-checked before they reach CSS; XML-invalid characters are removed from EPUB output.
- `/api/compile-ebook` and `/api/export` are stateless, capped at 4 MB, JSON only, and rate limited.

## Premium caveat

Premium is a field on the user document that clients cannot write. The rules require it for templates with `source: 'ai'`, so importing is protected on the write path. The import itself runs in the browser, so it is a gate on publishing, not on running the heuristic. There is no payment flow: you grant premium by hand.

## Known limits

- Rules are covered by 28 emulator tests (`pnpm test:rules`), including every query and write the client makes. They have not been deployed to or run against a live Firebase project here.
- On Firebase, `usageCount` counts one use per account. Someone with many accounts can still raise it, so it is not a payout basis.
- Firestore limits documents to 1 MiB, so a very large book cannot be saved on the Firebase backend (export still works).
- The book routes are open to anyone (no account needed). They validate and escape all input, are size and rate limited, and hold no secrets.
- Template `fonts` and `accentColor` are format-checked in the rules and again before the library preview builds CSS. Preview iframes use `sandbox=""`.
- The LaTeX reader strips file, shell and macro commands, escapes its HTML output and previews it in a sandboxed iframe. It never executes TeX.
- Suggestion patches are sanitised and bounded before being applied. Free-text suggestions are never applied automatically.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository, or contact the owner directly. Please do not file public issues for vulnerabilities.
