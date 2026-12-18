# Changelog

## Unreleased: switchable backend fixes

- The backend is now selected only by `NEXT_PUBLIC_BACKEND` (build time). The navigation switch and the `ebook.backend` localStorage override were removed, and `/api/backend/*` returns a generic 404 unless the backend is `custom`. `.env.local.example` was regrouped.

- UI/UX audit fixes: labelled form fields (login, signup, onboarding, builder, editor), `aria-label`/`aria-current` on the template builder step buttons, `aria-pressed` on source and style choices, inline validation messages on login and signup, always visible chapter remove button on touch, global visible focus ring, readable warning and success colors, lock overlay on home cards no longer covers the cover text, "Logout" renamed "Sign out", creator copy in onboarding no longer implies earnings. New e2e spec `tests/e2e/ux.spec.ts`. See `.agents/tasks/task-merge-audit-ui-polish/ux-audit.md`.
- Lines starting with `- `, `* ` or `1. ` now render as bullet or numbered lists in compiled books for every template (`contentToHtml` in `lib/latex.ts`).
- The autosave indicator in the editor is visible on small screens.
- Opening an older project or draft repairs duplicate or blank chapter ids and saves the fix.
- A project whose community template was deleted still opens with its saved style.
- Template accents are readable on the dark UI (Portfolio Lookbook gets `darkAccent`, others are lightened to 4.5:1). Print accents are unchanged.
- Revenue share is now a fixed 30 percent creator perk with a short note on the publish page. Earnings estimates were removed from the dashboard and template pages. Payouts are a future implementation.
- Added Firestore rules emulator tests (`pnpm test:rules`, needs Java).
- Added a built-in backend (SQLite, scrypt, session cookies, CSRF, in-memory rate limit, server-side usage counting) under `/api/backend`, and a backend choice (Firebase or Built-in) made with `NEXT_PUBLIC_BACKEND`. Google sign-in is hidden on the built-in backend. Password reset on it is request only. There is no data migration between backends.
- Added 18 Playwright browser tests (`pnpm test:e2e`). They found and fixed two bugs: logout from the dashboard landed on `/login`, and a missing-Firebase error was logged on every page of the built-in backend.
- Rewrote `docs/BACKEND_DECISION.md`, and updated SETUP, ARCHITECTURE, SECURITY (rule to route mapping), API and FEATURES.

## Unreleased: full overhaul

### Tooling
- Enabled strict TypeScript checks (removed `ignoreBuildErrors`), added ESLint 9 flat config, fixed lint errors, fixed a type error in `template-card.tsx`.
- Added vitest and `pnpm test`.
- Package renamed to `ebook-generator`.
- `.gitignore` now ignores `*.tsbuildinfo`, `next-env.d.ts` and `.agents/`.

### Configuration and secrets
- Firebase config is read from `NEXT_PUBLIC_FIREBASE_*` only. Hard-coded values removed. Added `.env.local.example`.
- A real API key that appeared in `BACKEND_SETUP_COMPLETE.md` was removed. If it was pushed earlier it remains in git history, so restrict or rotate it.
- The app builds without Firebase variables (`isFirebaseConfigured`).

### Review fixes
- Library template preview validates fonts and accent colour before building CSS and renders in a sandboxed iframe; the rules reject unsafe `fonts` and `accentColor` on template create and update.
- LaTeX reader escapes all regex metacharacters in environment names; the builder no longer crashes on a parse error.
- Approving a suggestion patches the template and updates the suggestion in one batch. `reviewedSuggestionIds` was removed.
- Fixed the revenue constants description in `docs/ARCHITECTURE.md`.

### Templates
- 14 built-in templates (was 6 with near-identical looks): added Poetry Collection, Children's Story, Cookbook, Self-Help Workbook, Fantasy and Sci-Fi Saga, Whitepaper, Study Guide and Portfolio Lookbook. All appear on `/` and `/library` with category filters.
- Refined the original six: distinct font pairings (Libre Baskerville, Inter, Merriweather, Playfair Display, Source Code Pro), original sample text, no `X%` placeholders.
- Added Lora, Nunito and Cormorant Garamond to the compile output and preview font links.
- Style values from legacy or malformed templates fall back per field to safe defaults (`sanitizeStyle`) instead of failing the compile call. Chapter ids are made unique when a project is started from a template. Long titles wrap instead of overflowing.
- `tests/templates.test.ts` checks every built-in style against the compile validator, compiles every template (including special characters, emoji and CJK text), and covers empty chapters, missing subtitle, duplicate ids and unknown template ids. Added `vitest.config.mjs` with the `@` alias.

### Features
- Template library (`/library`, `/library/[id]`) with a "Use this template" flow that creates a project and records usage in one batch.
- Template builder with three sources: visual, LaTeX subset, and premium document import (`.txt`, `.md`).
- Chapter editing in the builder.
- Publish, unpublish and delete from `/template/[id]/edit`, with revenue share capped at 70 percent (default 30) and an estimated earnings figure.
- Editor loads projects (`?project=`), templates (`?template=`) and drafts (`?draft=1`), creates projects on first save, autosaves every 30 seconds.
- Layout editor for cover title, subtitle, author and chapter headings, stored per project and applied by the compile API.
- Suggestions with creator review. Approved style patches update the template and bump its version.
- Dashboard: open and delete projects, resume draft, per-template estimates, pending suggestion badges, library link.
- Compile API accepts an inline `style` and `positions`.
- Premium rule for `source: 'ai'` templates in Firestore rules.
- Firestore: indexes file and `firebase.json` added.

### Bugs fixed
1. Open redirect through `?redirect=` on login, signup and onboarding.
2. Signup and Google sign-in ignored the redirect target.
3. No onboarding gating for new users.
4. `router.push` called during render in onboarding and the template builder.
5. Template edit page sent signed-in users to `/login` on refresh and lost the return URL.
6. Profile was null right after signup (race).
7. Premium could be self-assigned through onboarding and `updateUserProfile`.
8. User profiles (with email) were readable by everyone.
9. Template usage was written to an unruled `templateUsage` collection and non-owners could not bump `usageCount`.
10. Rules allowed anyone to create or update suggestions and usage logs, creators to set `usageCount`, and `userProjects` updates to change `userId`.
11. Unpublished templates were readable by everyone.
12. Builder produced an invalid Tailwind class (`from-#hex`).
13. Editor read an unvalidated, stale template from `sessionStorage`.
14. Compile API: no validation (500 on bad JSON), CRLF paragraphs not split, no size limits, no custom style. Fonts and colours are now sanitised against CSS injection.
15. Dashboard showed a permanently zero earnings total. It now shows a labelled estimate.
16. Non-null assertions on email in `lib/auth.ts`.
17. `updateTemplate` and `updateUserProject` could send immutable fields.
18. The home page lost the `template` parameter when redirecting to login.
19. The editor autosave interval did not behave correctly (fixed to a 30 second autosave).
20. Dashboard project links pointed to a non-existent `/project/{id}` route.

### Data model
- Removed `templateUsage` and `users/{uid}/projects`. Added `userProjects`, `userDrafts`, `templates/{id}/usage`, `templates/{id}/suggestions`.

### Documentation
- Added README, CONTRIBUTING, DOCS_VISIBILITY, and `docs/` (SETUP, ARCHITECTURE, FEATURES, API, SECURITY, CHANGELOG).
- `FIREBASE_SETUP.md` became `docs/SETUP.md`, rewritten. `BACKEND_SETUP_COMPLETE.md` and `FIREBASE_IMPLEMENTATION.md` moved to `docs/internal/` and corrected.

### Not done
See the dropped list in [FEATURES.md](./FEATURES.md#dropped-or-limited-with-reasons).
