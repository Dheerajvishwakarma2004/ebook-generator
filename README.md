# eBook Generator

A web app for writing ebooks from templates and for creating and sharing templates. Authors pick a template, write chapters, adjust the layout, and print to PDF. Template creators can publish templates to a shared library.

## Features

- Email/password and Google sign-in with onboarding (Google is Firebase only)
- Choose the Firebase backend or a built-in SQLite backend with the `NEXT_PUBLIC_BACKEND` environment variable (code and env only, no UI switch, no data migration between them, see [docs/BACKEND_DECISION.md](docs/BACKEND_DECISION.md))
- Six built-in templates and a community template library
- Editor with live preview, autosaved drafts, saved projects, and a layout editor for cover and chapter heading positions
- Template builder: visual, LaTeX (safe subset), or premium document import (`.txt`, `.md`)
- Publish templates to the library (creators get a fixed 30 percent revenue share perk; payouts are a future implementation and nothing is paid out today)
- Suggest changes to someone else's template, with creator approval
- Compile API that returns print-ready 6 x 9 in HTML

Some requested ideas were deliberately not built (ad payouts, planned as a future implementation; full TeX, LLM generation, `.docx`/`.pdf` import, self-service premium purchase). See [docs/FEATURES.md](docs/FEATURES.md) for status and reasons.

## Tech stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui (Radix), Firebase Auth and Firestore or a built-in SQLite backend (`node:sqlite`), vitest, Playwright, ESLint.

## Quick start

```bash
pnpm install
cp .env.local.example .env.local   # fill in your Firebase web config
pnpm dev                            # http://localhost:3000
```

Deploy `firestore.rules` and `firestore.indexes.json` to your Firebase project before using the app. Full steps are in [docs/SETUP.md](docs/SETUP.md).

## Environment variables

See `.env.local.example`. Firebase: the six `NEXT_PUBLIC_FIREBASE_*` values, `NEXT_PUBLIC_USE_EMULATOR` (optional) and `NEXT_PUBLIC_AD_REVENUE_PER_USE` (optional, default 0.05). Backend: `NEXT_PUBLIC_BACKEND` (`firebase` or `custom`), and for the built-in backend `CUSTOM_DB_PATH`, `CUSTOM_COOKIE_SECURE`, `CUSTOM_ALLOWED_ORIGINS`, `CUSTOM_TRUST_PROXY`. Descriptions are in [docs/SETUP.md](docs/SETUP.md#3-environment-variables).

## Scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm lint` | ESLint |
| `pnpm test` | Unit tests (vitest) |
| `pnpm test:e2e` | Browser tests (Playwright, built-in backend) |
| `pnpm test:rules` | Firestore rules tests (emulator, needs Java) |
| `pnpm exec tsc --noEmit` | Type check |

## Project structure

```
app/            Routes (landing, auth, onboarding, dashboard, library, editor,
                template-builder, template/[id]/edit), api/compile-ebook, api/backend
components/     App components; components/ui is shadcn/ui
lib/            Backend provider, built-in backend (lib/server), Firebase, auth, Firestore access, types, LaTeX reader,
                document import, validation, revenue share constants
tests/          vitest tests
docs/           Documentation (docs/internal is owner-only notes)
firestore.rules, firestore.indexes.json, firebase.json   Firebase config
```

## Deployment

Any Node host that runs Next.js works (Vercel is the simplest). Set the `NEXT_PUBLIC_*` variables in the host, add the deployed domain to Firebase Auth authorized domains, and deploy the rules and indexes with the Firebase CLI. Restrict the Firebase web API key as described in [docs/SECURITY.md](docs/SECURITY.md).

## Documentation

- [docs/SETUP.md](docs/SETUP.md): Firebase setup, environment, rules and indexes
- [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md): detailed Firebase walkthrough and troubleshooting
- [docs/BACKEND_DECISION.md](docs/BACKEND_DECISION.md): why auth stays on Firebase, cost and migration estimates
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): routes, data model, compile pipeline, LaTeX subset, import
- [docs/FEATURES.md](docs/FEATURES.md): feature status and dropped items
- [docs/API.md](docs/API.md): compile API contract
- [docs/SECURITY.md](docs/SECURITY.md): rules model and caveats
- [docs/CHANGELOG.md](docs/CHANGELOG.md): changes and bug fixes
- [CONTRIBUTING.md](CONTRIBUTING.md): how to contribute
- [DOCS_VISIBILITY.md](DOCS_VISIBILITY.md): which docs are public or private
