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
| `templates/{id}` | Signed-in users if published, else creator | Creator creates (unpublished, `usageCount` 0, share 0 to 70). Creator updates cannot change `creatorId` or `usageCount`. Delete only when unpublished |
| `templates/{id}/usage/*` | Creator and the user | Created once, in the same batch as the project and the counter bump. No update or delete |
| `templates/{id}/suggestions/*` | Suggester and creator | Non-creators create on published templates. Creator can only set `status` and `resolvedAt`. Suggester may delete pending ones |
| `revenue/*` | Creator | Nobody (server only) |

Other design points:

- Emails live only in `users/{uid}`, which only the owner can read. Templates carry a denormalised `creatorName` instead.
- `usageCount` can only rise by exactly one per new usage log, and only for published templates the user does not own.
- A template cannot ask for more than 70 percent revenue share.

## Built-in backend

The built-in backend (`/api/backend`, code in `lib/server/`) replaces the rules with checks in route handlers.

- Passwords: scrypt with a random salt, constant-time compare, minimum 6 characters (matches the UI). Unknown emails are checked against a dummy hash.
- Sessions: random token in the httpOnly `ebook_session` cookie (SameSite=Lax, 7 days). Only the SHA-256 hash is stored.
- CSRF: double submit. Writes need an `x-csrf-token` header equal to the `ebook_csrf` cookie, and the Origin (or Referer) must match the server or `CUSTOM_ALLOWED_ORIGINS`.
- Rate limits: in memory, per process. Login 10 per 15 minutes per address and email pair, signup 5 per hour, password reset 5 per hour, other writes 120 per minute per signed-in user (the per-address ceilings are 5 times the per-account ones). Not shared across instances. The per-address ceilings apply only when `CUSTOM_TRUST_PROXY=true`.
- Usage counting: on the server, once per project id, and never trusts the client's `templateSource`.
- Cookie `Secure` flag: on in production, override with `CUSTOM_COOKIE_SECURE`.
- Password reset: not available on the built-in backend. The request route stores nothing and sends nothing, and the UI hides the link.
- Errors carry Firebase style codes so the UI treats both backends the same.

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
| templates create: unpublished, 0 usage, share 0 to 70, valid style, `ai` needs premium | `POST templates` | `validateTemplate()` |
| templates update: creator, `creatorId` and `usageCount` immutable | `PATCH templates/:id`, `POST .../publish`, `POST .../unpublish` | creator only; forbidden changes get 403 |
| templates usage counter bump | `POST projects` | counted on the server, once per project id |
| templates delete: creator and unpublished | `DELETE templates/:id` | |
| usage read: creator or user | `GET templates/:id/usage` | |
| usage create: once, not own template | `POST projects` | `INSERT OR IGNORE` on user and project |
| suggestions read: suggester or creator | `GET templates/:id/suggestions` | filtered by the session user |
| suggestions create: published, not creator | `POST templates/:id/suggestions` | |
| suggestions update: creator, pending only | `POST templates/:id/suggestions/:sid/resolve` | one transaction with the template patch |
| suggestions delete: suggester, pending only | `DELETE templates/:id/suggestions/:sid` | |
| revenue: read-only for creator | none | not stored |

The built-in backend has not been independently audited. Not verified: secure cookies over HTTPS, and multi-instance deployments (which it does not support).

## Premium caveat

Premium is a field on the user document that clients cannot write. The rules require it for templates with `source: 'ai'`, so importing is protected on the write path. The import itself runs in the browser, so it is a gate on publishing, not on running the heuristic. There is no payment flow: you grant premium by hand.

## Known limits

- Rules are covered by 18 emulator tests (`pnpm test:rules`). They have not been deployed to or run against a live Firebase project here.
- `usageCount` is a client-assisted counter. A user can create throwaway projects to raise it, so it is unsuitable as a payout basis without server-side checks.
- The compile API has no authentication or rate limiting. It validates and escapes all input and holds no secrets.
- Template `fonts` and `accentColor` are format-checked in the rules and again before the library preview builds CSS. Preview iframes use `sandbox=""`.
- The LaTeX reader strips file, shell and macro commands, escapes its HTML output and previews it in a sandboxed iframe. It never executes TeX.
- Suggestion patches are sanitised and bounded before being applied. Free-text suggestions are never applied automatically.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository, or contact the owner directly. Please do not file public issues for vulnerabilities.
