# eBook Generator

A web app for writing ebooks from templates and for creating and sharing templates. Authors pick a template, write chapters, adjust the layout, and download the book as EPUB, HTML or PDF. Template creators can publish templates to a shared library.

## Features

- Email/password and Google sign-in with onboarding (Google is Firebase only)
- Choose the Firebase backend or the built-in backend with the `NEXT_PUBLIC_BACKEND` environment variable (env only, no UI switch, no data migration between them). The built-in backend runs on SQLite or PostgreSQL (`CUSTOM_DB_DRIVER`), see [docs/BACKEND_DECISION.md](docs/BACKEND_DECISION.md)
- Fourteen built-in templates and a community template library with search by name or creator
- Editor with autosave (every 30 seconds and when the tab is hidden), add, delete and reorder chapters, simple formatting (`- ` lists, `## ` headings, `**bold**`, `*italic*`), a layout editor for cover and chapter heading positions, and a live preview
- Export: EPUB 3 (passes epubcheck), print-ready HTML, and PDF through the browser print dialog (6 x 9 in pages)
- Dashboard: open, rename, duplicate and delete books
- Template builder: visual, LaTeX (safe subset), or premium document import (`.txt`, `.md`)
- Publish templates to the library (creator perk: a fixed 30% revenue share. Payouts: available in a future release)
- Suggest changes to someone else's template, with creator approval

Some ideas were deliberately not built (payouts, AI generation, full TeX, `.docx`/`.pdf` import, self-service premium purchase). See [docs/PRD.md](docs/PRD.md) for scope and [docs/FEATURE_LIST.md](docs/FEATURE_LIST.md) for the status of every feature and how it was tested.

## Screenshots

| Landing page | Editor |
| --- | --- |
| ![Landing page with hero and template covers](docs/screenshots/home.webp) | ![Editor with chapter outline, writing area and typeset preview](docs/screenshots/editor.webp) |
| **Dashboard** | **Editor on a phone** |
| ![Dashboard with overview stats and books](docs/screenshots/dashboard.webp) | ![Editor at 375 px with Content, Layout and Preview tabs](docs/screenshots/editor-mobile.webp) |

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui (Radix), Firebase Auth and Firestore or a built-in backend on SQLite (`node:sqlite`) or PostgreSQL (`pg`), vitest, Playwright, ESLint.

## Quick start

```bash
pnpm install
cp .env.local.example .env.local   # fill in your Firebase web config
pnpm dev                            # http://localhost:3000
```

Run `pnpm check:firebase` to check the values (it never prints them), and deploy `firestore.rules` and `firestore.indexes.json` before using the app. Full steps and a verification checklist are in [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md). To try the app without Firebase, set `NEXT_PUBLIC_BACKEND=custom`.

## Environment variables

See `.env.local.example`. Firebase: the six `NEXT_PUBLIC_FIREBASE_*` values and `NEXT_PUBLIC_USE_EMULATOR` (optional). Backend: `NEXT_PUBLIC_BACKEND` (`firebase` or `custom`), and for the built-in backend `CUSTOM_DB_DRIVER`, `CUSTOM_DB_PATH` or `CUSTOM_DB_URL`, `CUSTOM_DB_POOL_MAX`, `CUSTOM_DB_MIGRATIONS_DIR`, `CUSTOM_COOKIE_SECURE`, `CUSTOM_ALLOWED_ORIGINS`, `CUSTOM_TRUST_PROXY`. Descriptions are in [docs/SETUP.md](docs/SETUP.md#3-environment-variables).

## Scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (vitest) |
| `pnpm test:e2e` | Browser tests (Playwright, built-in backend) |
| `pnpm test:rules` | Firestore rules tests (emulator, needs Java; `HOME` must be writable) |
| `pnpm check:firebase` | Check `.env.local` Firebase values without printing them (`--online` to test the key) |
| `pnpm exec tsc --noEmit` | Type check |

## Project structure

```
app/            Routes (landing, auth, onboarding, dashboard, library, editor,
                template-builder, template/[id]/edit), api/compile-ebook, api/export, api/backend
components/     App components; components/ui is shadcn/ui
lib/            Backend provider, built-in backend (lib/server, adapters in lib/server/store), Firebase,
                auth, Firestore access, types, LaTeX reader, document import, validation, ebook export (lib/ebook)
db/             PostgreSQL migrations
scripts/        check-firebase
tests/          vitest tests
docs/           Documentation (docs/internal is owner-only notes)
firestore.rules, firestore.indexes.json, firebase.json   Firebase config
```

## Deployment

Any Node host that runs Next.js works (Vercel is the simplest). Set the `NEXT_PUBLIC_*` variables in the host, add the deployed domain to Firebase Auth authorized domains, and deploy the rules and indexes with the Firebase CLI. Restrict the Firebase web API key as described in [docs/SECURITY.md](docs/SECURITY.md).

## Documentation

- [docs/SETUP.md](docs/SETUP.md): Firebase setup, environment, rules and indexes
- [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md): detailed Firebase walkthrough and troubleshooting
- [docs/PRD.md](docs/PRD.md): problem, users, goals, non-goals, journeys and requirements
- [docs/FEATURE_LIST.md](docs/FEATURE_LIST.md): every feature with acceptance criteria, status and test
- [docs/BACKEND_DECISION.md](docs/BACKEND_DECISION.md): Firebase or built-in backend, PostgreSQL recommendation, cost and migration estimates
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): routes, data model, compile pipeline, LaTeX subset, import
- [docs/API.md](docs/API.md): compile and export API contract
- [docs/SECURITY.md](docs/SECURITY.md): rules model and caveats
- [docs/CHANGELOG.md](docs/CHANGELOG.md): changes and bug fixes
- [CONTRIBUTING.md](CONTRIBUTING.md): how to contribute
- [DOCS_VISIBILITY.md](DOCS_VISIBILITY.md): which docs are public or private
