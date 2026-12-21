# Architecture

Next.js (App Router) front end, Firebase Auth and Firestore for accounts and data, and one stateless route handler that turns an ebook into printable HTML. There is no custom server and no background job.

## Routes

| Route | File | Purpose |
| --- | --- | --- |
| `/` | `app/page.tsx` | Landing page and built-in template picker. Starting a template sends signed-out users to `/login` and keeps the template choice |
| `/login`, `/signup` | `app/login`, `app/signup` | Email/password and Google sign-in. Honour `?redirect=` (same-origin paths only, see `lib/redirect.ts`) |
| `/onboarding` | `app/onboarding/page.tsx` | First-run profile step. Records `premiumInterest` only, never grants premium |
| `/dashboard` | `app/dashboard/page.tsx` | Projects (open, delete, resume draft), published templates, pending suggestion badges |
| `/library` | `app/library/page.tsx` | Browse and search published community templates and built-ins |
| `/library/[id]` | `app/library/[id]/page.tsx` | Template detail, "Use this template", suggestion form for non-creators |
| `/editor` | `app/editor/page.tsx` | Chapter editor, live preview, layout editor, compile and print |
| `/template-builder` | `app/template-builder/page.tsx` | Create a template: visual builder, LaTeX source, or premium document import |
| `/template/[id]/edit` | `app/template/[id]/edit/page.tsx` | Creator only: publish, unpublish, delete, set revenue share, review suggestions. Non-creators are redirected to `/library/[id]` |
| `POST /api/compile-ebook` | `app/api/compile-ebook/route.ts` | Compile to HTML for the preview, see [API.md](./API.md) |
| `POST /api/export` | `app/api/export/route.ts` | EPUB or HTML download (`lib/ebook/epub.ts`, `lib/ebook/html.ts`, `lib/ebook/zip.ts`) |

### Editor query parameters

| Parameter | Meaning |
| --- | --- |
| `?project=<id>` | Open an existing project from `userProjects` |
| `?template=<id>` | Start a new project from a built-in or published community template |
| `?draft=1` | Resume the auto-saved draft from `userDrafts/{uid}` |

The first "Save & Compile" creates the `userProjects` document (and records template usage for community templates). Later saves update it. The editor autosaves a draft every 30 seconds; the draft is cleared once the project exists.

## Backends

`lib/backend/provider.ts` picks the active backend (`getBackend`): it reads only `NEXT_PUBLIC_BACKEND` (`firebase` or `custom`, default `firebase`, invalid values fall back to `firebase`). The value is inlined at build time. `lib/auth.ts`, `lib/auth-context.tsx` and `lib/firestore.ts` (the file name is historical) are facades that dispatch to `lib/backend/firebase` or `lib/backend/custom`, which share the interface in `lib/backend/types.ts`.

| | Firebase | Built-in |
| --- | --- | --- |
| Where it runs | Browser to Firebase | Browser to `/api/backend/[...path]` (`app/api/backend/[...path]/route.ts`), handled by `lib/server/api.ts` |
| Storage | Firestore | SQLite file (`CUSTOM_DB_PATH`, default `.data/ebook.db`) via `node:sqlite` (`lib/server/db.ts`) |
| Auth | Firebase Auth (email, Google) | scrypt passwords, session cookie, CSRF (`lib/server/security.ts`). No Google sign-in |
| Authorization | `firestore.rules` | Route handlers, mapped in [SECURITY.md](./SECURITY.md#built-in-backend) |
| Abuse limits | Firebase quotas | In-memory rate limit (`lib/server/rate-limit.ts`) |

There is no UI switch and no `localStorage` override. `/api/backend/*` answers a generic 404 for every method unless `NEXT_PUBLIC_BACKEND=custom`, so server and client always agree. Data is not shared between backends. Limits are in [BACKEND_DECISION.md](./BACKEND_DECISION.md).

## Auth flow

1. `AuthProvider` (`lib/auth-context.tsx`) subscribes to the active backend (Firebase Auth, or `GET /api/backend/auth/me` for the built-in one) and loads the user profile. The steps below describe the Firebase flow; the built-in backend enforces the same values on the server.
2. Sign-up creates `users/{uid}` with `accountType: 'free'`, `tier: 'standard'`, `totalEarnings: 0` (the only values the rules allow on create).
3. The dashboard sends users whose `onboardingCompleted` is `false` to `/onboarding`, and sign-in and sign-up forward the original target in `?redirect=`.
4. After onboarding the user lands on the redirect target or `/dashboard`.
5. Clients can edit only `displayName`, `photoURL`, `bio`, `premiumInterest`, `onboardingCompleted`, `updatedAt`. Premium is set out of band.

## Data model

| Path | Contents | Access |
| --- | --- | --- |
| `users/{uid}` | Profile, `accountType`, `tier`, `totalEarnings` | Owner read, limited owner update |
| `userDrafts/{uid}` | Editor autosave | Owner only |
| `userProjects/{id}` | Ebook (title, author, subtitle, chapters, `templateId`, `templateSource`, `customizations`, `elementPositions`, `status`) with a `userId` field | Owner only |
| `templates/{id}` | Template (see `Template` in `lib/types.ts`): style, `defaultContent`, optional `latex`, `source`, `isPublished`, `usageCount`, `revenuePercentage`, `creatorName`, `version` | Published: any signed-in user. Unpublished: creator |
| `templates/{id}/usage/{uid}_{projectId}` | One log per project that used the template | Creator and the user who made it |
| `templates/{id}/suggestions/{id}` | Suggestion with `status` pending, approved or rejected, optional `patch` | Suggester and template creator |
| `revenue/{id}` | Reserved for server-written payout records. Nothing writes it today | Creator read, no client writes |

Built-in templates live in `lib/templates.ts` and are not in Firestore. `UserProject.templateSource` is `'builtin'` or `'user'`.

Indexes are in `firestore.indexes.json`. Rules are in `firestore.rules` and are described in [SECURITY.md](./SECURITY.md).

### Template usage and revenue share

Using a community template runs one batched write: create the project, create the usage log, and increment `usageCount` by 1. The rules require all three together, so each project counts once and creators cannot change their own counter.

Publishing stores a fixed creator revenue share of 30 percent (`DEFAULT_REVENUE_SHARE` in `lib/revenue.ts`). New templates must use 30; an older template may keep its stored value or move to 30 (`isAllowedRevenueShare`, mirrored in `firestore.rules` and `lib/server/api.ts`). Payouts are a future implementation: there is no ad network and nothing is paid out. `estimateEarnings` (`usageCount x AD_REVENUE_PER_USE_USD x revenuePercentage / 100`) remains for the backend revenue summary but is not shown in the UI.

## Compile pipeline

1. The editor builds a payload: title, author, subtitle, chapters, `templateId`, and for community templates an inline `style`, plus `positions` for layout overrides.
2. `lib/compile-validate.ts` validates types, lengths and ranges and rejects anything else with HTTP 400.
3. `route.ts` picks the style (inline style, else built-in by `templateId`, else defaults), renders a cover and chapters in a 6 x 9 in page, applies position CSS, and escapes all text.
4. The response is `{ html }`. The editor loads it in a hidden iframe and calls `print()` so the user can save a PDF. No server-side PDF is produced.

Fonts and colours go into a `<style>` block, so they are restricted to a conservative character set and hex colours. Positions are numbers and enum values only.

## Layout editor

`components/layout-editor.tsx` lets the user drag, use arrow keys, or type numbers to place the cover title, subtitle, author, and chapter headings. Values are percentages (0 to 100), stored in `userProject.elementPositions` and merged over the template defaults by `lib/positions.ts`. Chapter headings support alignment and a vertical offset.

## LaTeX subset

`lib/latex.ts` is a small reader. It does not run TeX.

- Supported: `\title`, `\author`, `\subtitle`, `\chapter`, `\section`, `\subsection`, `\subsubsection`, `\textbf`, `\textit`, `\emph`, `\underline`, `\texttt`, `\textsc`, `itemize` and `enumerate` (nestable) with `\item`, `\\`, `\newline`, `\par`, escaped characters (`\% \& \$ \# \_ \{ \}`), `%` comments, `~`, `--`, `---`.
- Ignored silently: preamble and layout commands such as `\documentclass`, `\maketitle`, `\tableofcontents`, `\newpage`, `\vspace`, size switches.
- Removed with a warning: file, shell and macro commands (`\input`, `\include`, `\write`, `\def`, `\newcommand`, `\usepackage`, `\href`, `\url`, `\includegraphics` and similar).
- Not supported: math, tables, figures, packages, custom macros. These are dropped or shown as text.
- Limit: 200,000 characters (truncated with a warning). Output is escaped HTML shown in a sandboxed iframe.

## Document import (premium)

`lib/document-import.ts` turns a `.txt` or `.md` file into a template draft. It is a deterministic heuristic, not an AI model, and nothing leaves the browser.

- Chapter detection: Markdown headings (`#` to `###`), lines such as "Chapter 3", "Part II", "Section one", numbered headings like `4. Title`, and short all-caps heading lines.
- Title taken from a single top-level Markdown heading or a short first line without end punctuation. Author from a "By ..." or "Author: ..." line in the first 15 lines. Subtitle from a short line right after the title.
- Style hints (cover style, fonts, accent colour, category) chosen by the heuristic from the text (one of six cover styles, each with preset fonts, colour and category).
- Limits: 2 MB upload, 500,000 characters, 100 chapters. Accepted extensions: `.txt`, `.md`, `.markdown`.
- The UI is limited to `accountType === 'premium'`, and the rules require premium for `source: 'ai'` templates.

## Suggestions

Non-creators send a suggestion (title, description, free-text changes, optional patch) to a published template. The creator sees pending ones on `/template/[id]/edit`. On approval, `lib/suggestion-patch.ts` sanitises the patch, which may change only name, description, accent colour, cover style, fonts and tags. The template patch (version incremented) and the suggestion status change are committed in one `writeBatch`. Free-text changes are advisory; the creator applies them by hand.

## Tests

`pnpm test` runs vitest tests in `tests/` for the LaTeX reader, document import, suggestion patches, compile validation, templates and the built-in backend. `pnpm test:rules` runs `firestore.rules` on the emulator. `pnpm test:e2e` runs Playwright against a build with the built-in backend (see [SETUP.md](./SETUP.md#tests)).

## Built-in backend data access

`lib/server/api.ts` holds the routes and authorization. It reads and writes only through the `Store` interface in `lib/server/store/types.ts`. Adapters:

| Driver | File | Selected by |
| --- | --- | --- |
| SQLite (`node:sqlite`) | `lib/server/store/sqlite.ts`, schema in `lib/server/db.ts` | `CUSTOM_DB_DRIVER=sqlite` (default), `CUSTOM_DB_PATH` |
| PostgreSQL (`pg`) | `lib/server/store/postgres.ts`, schema in `db/migrations/postgres/*.sql` | `CUSTOM_DB_DRIVER=postgres`, `CUSTOM_DB_URL` |

`tests/store-contract.test.ts` runs the same flows on both (PostgreSQL when `TEST_POSTGRES_URL` is set). A new adapter implements `Store` and passes that suite.

## Export pipeline

`lib/ebook/html.ts` builds the HTML book (preview, HTML download, print to PDF). `lib/ebook/epub.ts` builds the EPUB from the same validated input and `contentToHtml` output, and `lib/ebook/zip.ts` writes the archive (stored `mimetype` first, deflate for the rest, CRC-32 from `node:zlib`).

## Design system

One light "paper and ink" theme suited to a writing product: warm off-white paper, near-black ink text, an ink-blue primary and a terracotta highlight used only for decoration. There is no dark mode: `next-themes` is installed but not mounted, and the Toaster is fixed to `theme="light"`. Supporting a second theme would double the visual QA for no user request; the tokens are CSS variables, so a `.dark` block can be added later.

| Layer | Where | Notes |
| --- | --- | --- |
| Colour tokens | `app/globals.css` `:root` | HSL channels for shadcn names (`--background`, `--primary`, `--muted-foreground`, ...) plus `--primary-soft`, `--highlight`, `--surface-sunken`, `--canvas` (behind book previews) and `--success`/`--warning`/`--destructive` with `-soft` backgrounds. Contrast: body text 16:1, muted text >= 5.5:1, status text on soft backgrounds >= 4.8:1 |
| Shadows, radius | `app/globals.css`, `tailwind.config.ts` | `--shadow-xs..lg`, `--shadow-book` (`shadow-book`), `--radius` 10 px |
| Type | `app/fonts.ts`, `globals.css` `@layer components` | Geist (UI sans) and Source Serif 4 (headings, `font-serif`) through `next/font`. Scale classes: `type-display`, `type-h1`, `type-h2`, `type-h3`, `type-lead`, `type-eyebrow` |
| Template fonts | `app/fonts.ts` `COVER_FONTS_HREF`, `lib/cover-fonts.ts` | The eight families the compiled book uses, loaded as a Google Fonts stylesheet so cover previews use the real typefaces. Not `next/font`: fetching them at build time was flaky |
| Form controls | `.field-label`, `.field-control`, `.field-hint` | 44 px tall on phones; native `<select>` gets the same look |
| Links | `.link-quiet`, `.link-primary` | `.link-quiet` has a 44 px hit area on phones |
| Buttons | `components/ui/button.tsx` | Variants `default`, `outline`, `secondary`, `soft`, `ghost`, `ghost-danger`, `destructive`, `link`; sizes are 44 px tall below `sm` |
| Badges | `components/ui/badge.tsx` | `info`, `success`, `warning`, `destructive`, `outline`, `secondary` and `soon` (dashed "Coming soon", used for payouts and premium) |

Shared components in `components/app/`:

| Component | Purpose |
| --- | --- |
| `app-header.tsx` | Sticky header: logo, main navigation (md and up), account dropdown, and a right-hand sheet menu with `aria-label="Open menu"` below md. `variant="minimal"` for auth and onboarding |
| `app-footer.tsx`, `logo.tsx` | Footer and wordmark |
| `page-header.tsx` | Eyebrow, serif h1, description and actions |
| `empty-state.tsx`, `notice.tsx` | Empty states and inline banners (`role="alert"` for errors, `status` for confirmations) |
| `skeletons.tsx` | Page and card-grid loading placeholders |
| `confirm-dialog.tsx` | `useConfirm()`: in-app replacement for `window.confirm` (Radix AlertDialog) |
| `auth-shell.tsx` | Sign-in and sign-up layout |
| `../book-cover.tsx` | HTML/CSS front cover in the template's fonts, accent and cover style (mirrors `lib/ebook/html.ts`); used for cards, thumbnails and the builder preview |

`components/ui/*` is shadcn output. The redesign edited `button.tsx` and `badge.tsx` (variants above) and the overlay colour in `sheet.tsx` and `alert-dialog.tsx`; regenerate with care.

Layout rules: content width `max-w-content` (72 rem); no element scrolls sideways at 375/768/1280 (filter chips become a `<select>` on phones); every control outside running text is at least 44 x 44 px on phones. `tests/e2e/layout.spec.ts` checks overflow, touch targets and axe (WCAG 2.1 AA, serious and critical) on every page.
