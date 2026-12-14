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

## Premium caveat

Premium is a field on the user document that clients cannot write. The rules require it for templates with `source: 'ai'`, so importing is protected on the write path. The import itself runs in the browser, so it is a gate on publishing, not on running the heuristic. There is no payment flow: you grant premium by hand.

## Known limits

- Rules have been reviewed but not tested with the Firebase emulator suite. Add rules unit tests before relying on them with real money.
- `usageCount` is a client-assisted counter. A user can create throwaway projects to raise it, so it is unsuitable as a payout basis without server-side checks.
- The compile API has no authentication or rate limiting. It validates and escapes all input and holds no secrets.
- Template `fonts` and `accentColor` are format-checked in the rules and again before the library preview builds CSS. Preview iframes use `sandbox=""`.
- The LaTeX reader strips file, shell and macro commands, escapes its HTML output and previews it in a sandboxed iframe. It never executes TeX.
- Suggestion patches are sanitised and bounded before being applied. Free-text suggestions are never applied automatically.

## Reporting a vulnerability

Open a private security advisory on the GitHub repository, or contact the owner directly. Please do not file public issues for vulnerabilities.
