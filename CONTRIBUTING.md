# Contributing

## Setup

Follow [docs/SETUP.md](docs/SETUP.md). You need your own Firebase project or the emulators. Never commit `.env.local` or any key.

## Before opening a pull request

```bash
pnpm exec tsc --noEmit
pnpm lint
pnpm test
pnpm test:e2e
pnpm build
```

All four must pass. `pnpm build` works without Firebase env variables.

## Conventions

- TypeScript strict mode. Do not re-enable `ignoreBuildErrors`.
- Firebase access goes through `lib/firestore.ts` and `lib/auth.ts`. Keep `firestore.rules`, `lib/types.ts` and the data model in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) in sync.
- The fixed 30 percent revenue share lives in `lib/revenue.ts`, `lib/server/api.ts` and `firestore.rules`. Change all three together.
- Built-in backend storage goes through `lib/server/store`. Never build SQL from input; add a method to the `Store` interface and implement it in both adapters.
- `pnpm test:rules` (needs Java, `HOME` writable) must pass when `firestore.rules` or `lib/backend/firebase/*` changes.
- Validate and escape anything user-controlled that reaches the compile API or rendered HTML.
- Add vitest tests in `tests/` for pure logic (parsers, validation, patches).
- Do not hand-edit `components/ui` (shadcn generated); regenerate through the shadcn CLI.
- Commit messages use a type prefix: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`.
- Update [docs/CHANGELOG.md](docs/CHANGELOG.md) for user-visible changes.

## Reporting security issues

See [docs/SECURITY.md](docs/SECURITY.md#reporting-a-vulnerability).
