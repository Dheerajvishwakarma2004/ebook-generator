# Security audit: built-in backend and book routes (PRIVATE)

Branch: `feature/functional-audit`. Method: read every route in `lib/server/api.ts`, `app/api/compile-ebook`, `app/api/export`, the client wrappers and `firestore.rules`, then wrote an attack for each area in `tests/security-audit.test.ts` (IDs below match the `describe` blocks). Done by the authors, not an independent reviewer. Keep this file out of the public repo (see DOCS_VISIBILITY.md).

## Findings

| ID | Area | Finding before the fix | Severity | Fix | Test |
| --- | --- | --- | --- | --- | --- |
| A1-1 | Passwords | scrypt N=2^14, r=8, p=1, below every OWASP scrypt setting; `scryptSync` blocked the event loop for every login (easy CPU DoS with parallel logins) | Medium | N=2^15, r=8, p=3, async `crypto.scrypt`, rehash on login (`needsRehash`) | A1 "upgrades a legacy hash" |
| A1-2 | Passwords | Stored parameters were trusted: a tampered row with N=2^30 would try to allocate huge memory per verification | Low (needs DB write) | `parseHash` bounds N (power of two, at most 2^20), r, p, salt and key length | A1 "refuses absurd scrypt parameters" |
| A1-3 | Sessions | Rotation on login, server-side logout and expiry were already correct | - | none | A1 tests |
| A2-1 | CSRF / Origin | Already enforced on every mutating route. Missing: content-type check, so `application/x-www-form-urlencoded` bodies (sendable cross-site without preflight) reached the JSON parser; still blocked by CSRF, now also by type | Low | 415 for non-JSON on mutating routes | A2 (all routes enumerated with `routeList()`) |
| A3-1 | Body size | `request.text()` buffered the whole body before checking the size when `Content-Length` was absent or false (chunked) | Medium (memory DoS) | Streaming reader that cancels past the limit | A3 "oversized bodies" |
| A3-2 | Validation | Projects, drafts and template `defaultContent` accepted any JSON: chapters of any shape and size, arbitrary `customizations` and `elementPositions` objects (stored XSS was not possible because rendering escapes, but junk and oversized data could be stored and later broke compile with 400) | Medium | `validateBookContent`, `parsePositions`, `parseStyle` reused from the compile validator; unknown chapter keys dropped; `customizations` only `{ style }` | A3 "applies the compile limits" |
| A3-3 | Storage DoS | No per-user quotas: one account could create unlimited projects, templates and suggestions (120 writes/min) | Medium | 500 projects, 200 templates per user; 5 pending suggestions per user per template (429) | A3 "caps pending suggestions" |
| A3-4 | Sign-up | Without `CUSTOM_TRUST_PROXY`, sign-up was limited per address+email only, so unlimited accounts with different emails | Medium | Shared cap of 100 sign-ups per hour when the client address is unknown | code review (limit constant) |
| A4-1 | SQL injection | All queries were already parameterised. One dynamic column name (`suggested_by`/`creator_id`) came from a fixed ternary | - | Now two fixed statements; a test scans both adapters for interpolation | A4 |
| A5-1 | IDOR | Projects, drafts, profiles, templates, suggestions, usage already matched the rules | - | none | A5 |
| A6-1 | Mass assignment: revenue | Clients could create or publish with any share from 0 to 70 (`revenuePercentage`) | Medium (revenue field) | Fixed 30 on create; on update keep stored value or 30. Same in firestore.rules | A6, custom-backend, rules |
| A6-2 | Mass assignment: identity | `creatorName` was taken from the client, so a template could claim to be by "Official Staff" | Medium (impersonation) | Server sets it from the session display name on create and every creator update. Firestore: bounded string (cannot be verified against the private profile in rules; accepted risk) | A6 "creatorName is the account name" |
| A6-3 | accentBg | Free string up to 200 chars rendered into `className` | Low | `^[a-z0-9 :/_.-]{0,200}$` | A6 |
| A6-4 | photoURL | `http:` accepted | Low | https only, no quotes or angle brackets | A6 "photoURL must be https" |
| A6-5 | Usage inflation | One user could raise any template's `usageCount` by 1 per new project (120/min), on both backends | Medium (metric used for the revenue perk) | Count unique users: SQLite `INSERT ... WHERE NOT EXISTS` in an IMMEDIATE transaction, PostgreSQL `UNIQUE (template_id, user_id)`, Firestore usage doc id = uid | A6, store-contract (concurrent), rules |
| A7-1 | Enumeration | Login and reset already answer identically. Sign-up answers 409 for an existing email | Low (accepted) | Documented; rate limited | A7 |
| A7-2 | Error leakage | 500s were already generic | - | none | A7 |
| A8-1 | CUSTOM_DB_PATH | Any path accepted, including `public/x.db` (downloadable by anyone) or an existing non-database file | Low (operator mistake) | `resolveDbPath`: `.db/.sqlite/.sqlite3` only, not inside `public/`, `.next/`, `app/`, `node_modules/`, no NUL | A8 |
| A9-1 | XSS: preview iframe | Compiled HTML ran in a same-origin iframe without `sandbox`. Output was escaped, so no exploit was found, but any future escaping bug would run script with the app's cookies and CSRF token | Medium (defence in depth) | `sandbox="allow-same-origin allow-modals"` (no scripts) | A9, e2e F-SEC-01 |
| A9-2 | XSS: output | All strings escaped; fonts/colours regex-checked | - | EPUB path added with the same escaping plus XML-invalid character removal | A9 |
| A10-1 | DoS: compile | `request.json()` with no size cap and no rate limit on an open route | Medium | 4 MB streaming cap, 415 for non-JSON, 60/min per caller and 600/min per process | A10 |
| A10-2 | Header injection | n/a before; new export route sets `Content-Disposition` from the title | - | ASCII slug only | A10 "safe file name" |
| A11-1 | Headers | No CSP, no `frame-ancestors` (clickjacking of the editor/dashboard possible), no nosniff on pages, `X-Powered-By: Next.js` | Medium | `security-headers.mjs` via `next.config.mjs`, `poweredByHeader: false` | A11, e2e F-SEC-01 |

## Firebase-side findings

| Finding | Fix |
| --- | --- |
| `lib/firebase.ts` connected to the Firestore emulator on port 8080 while `firebase.json` runs it on 8181; no Auth emulator in `firebase.json` | Ports aligned (Auth 9099, Firestore 8181), auth emulator added |
| Revenue share 0..70 writable | Fixed 30 (legacy kept) |
| Suggestion sizes unbounded in rules | title 100, description 1000, changes 2000 |
| Usage inflation | One usage doc per user |

## Accepted risks and follow-ups

1. CSP keeps `'unsafe-inline'` for scripts (static App Router pages). Follow-up: nonce CSP via `proxy.ts` if pages become dynamic anyway.
2. Rate limiter is per process. Behind several instances use a shared store (Redis) or the proxy's limiter.
3. Session cookie name has no `__Host-` prefix (the client reads the CSRF cookie by name; prefix would differ between http dev and https prod).
4. Sign-up reveals registered emails (409). Firebase "email enumeration protection" can be turned on in the Firebase console for the Firebase backend.
5. Per-email login limit allows a 15-minute lockout of a victim's password sign-in.
6. `creatorName` on Firebase is client supplied (bounded only).
7. Not verified: HTTPS deployment, real reverse proxy with `CUSTOM_TRUST_PROXY`, load behaviour.
