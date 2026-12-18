# Documentation visibility

The repository is public. This file says which documents to keep in it (PUBLIC) and which to keep only for yourself (PRIVATE). Nothing here has been deleted from disk.

## Every markdown file

| File | Label | Reason |
| --- | --- | --- |
| `README.md` | PUBLIC | Front page for visitors and contributors |
| `CONTRIBUTING.md` | PUBLIC | Contribution rules |
| `docs/SETUP.md` | PUBLIC | Setup for anyone running their own copy. Contains placeholders only |
| `docs/FIREBASE_SETUP.md` | PUBLIC | Step by step Firebase setup for anyone running their own copy. Placeholders only, no keys |
| `docs/BACKEND_DECISION.md` | PUBLIC | Explains the Firebase and built-in backend trade-offs, limits and what to harden. Contains no secrets, and it tells contributors where the known weaknesses are, which the public rules file and source already show. Move it to `docs/internal/` if you prefer not to publish the weaknesses list |
| `docs/ARCHITECTURE.md` | PUBLIC | Explains routes and data model. Security does not depend on hiding it |
| `docs/FEATURES.md` | PUBLIC | Honest feature status and dropped items |
| `docs/API.md` | PUBLIC | Compile API and built-in backend route contract. The backend is selected only by `NEXT_PUBLIC_BACKEND` (env only, no UI switch); `/api/backend/*` is 404 unless it is `custom` |
| `docs/SECURITY.md` | PUBLIC | Rules model, built-in backend rule to route mapping and vulnerability reporting. Keep it public so reporters know where to go |
| `docs/CHANGELOG.md` | PUBLIC | Change history |
| `DOCS_VISIBILITY.md` | PRIVATE | Owner guidance about what to publish. Remove from the public repo once you have acted on it |
| `docs/internal/BACKEND_SETUP_COMPLETE.md` | PRIVATE | Internal status note that mentions a previously exposed key and known gaps |
| `docs/internal/FIREBASE_IMPLEMENTATION.md` | PRIVATE | Developer scratch notes, not useful to outside readers |
| `.agents/` (task files, not markdown) | PRIVATE | Agent task state and planning notes. Now in `.gitignore` |

## Keep private files out of git

Files already committed stay tracked even if listed in `.gitignore`. To stop tracking while keeping them on disk:

```bash
git rm --cached DOCS_VISIBILITY.md
git rm -r --cached docs/internal
printf 'DOCS_VISIBILITY.md\ndocs/internal/\n' >> .gitignore
git commit -m "chore: stop tracking private docs"
```

If any of these were already pushed, they remain in git history and on GitHub until you rewrite history (for example with `git filter-repo`) and force push. Do that only if the content is sensitive. None of the current files contain secrets, but an earlier version of `BACKEND_SETUP_COMPLETE.md` contained a Firebase API key (see below).

`.agents/` is already ignored. If it was committed on your branch history, remove it with `git rm -r --cached .agents`.

## Pre-publish checklist

- [ ] `git ls-files | xargs grep -ln "AIza[S]y"` prints nothing
- [ ] No `.env*` file other than `.env.local.example` is tracked (`git ls-files | grep env`)
- [ ] `.env.local` is not tracked and is in `.gitignore`
- [ ] The Firebase API key that appeared in an old version of `BACKEND_SETUP_COMPLETE.md` is restricted by HTTP referrer and API in Google Cloud console, or rotated, because it is still in git history
- [ ] Firestore rules from `firestore.rules` are deployed (`firebase deploy --only firestore:rules,firestore:indexes`)
- [ ] Firebase Auth authorized domains list only your domains
- [ ] Premium accounts are granted only by you in the console
- [ ] `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test` and `pnpm build` pass
