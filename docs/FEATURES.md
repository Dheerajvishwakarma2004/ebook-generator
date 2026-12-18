# Features

Status of the seven features requested for the product, checked against the code. "Implemented" means the code path exists and builds and passes tests. The Firestore flows have not been run against a live project or the emulator in CI, so test them in your own Firebase project before relying on them.

| # | Requested feature | Status |
| --- | --- | --- |
| 1 | User onboarding via authentication | Implemented |
| 2 | Embedding new projects with the user account | Implemented |
| 3 | Create and publish templates, earn an ad revenue percentage by use | Publishing implemented. Revenue share is a fixed perk; payouts are a future implementation |
| 4 | Create a template using LaTeX code | Implemented as a safe subset |
| 5 | Premium users create a template by dropping a document, and publish | Partly implemented. Heuristic import of `.txt` and `.md`, not AI |
| 6 | Edit text positions in your own copy | Implemented |
| 7 | Browse the full library, no editing others' templates, suggest changes with creator approval | Implemented. Suggestions can patch style fields only |

## 1. Onboarding via authentication

Email/password and Google sign-in, then `/onboarding`, then the originally requested page. Open-redirect protection on `?redirect=`. Users cannot grant themselves premium: onboarding only stores `premiumInterest`.

## 2. Projects tied to the account

Every ebook is a `userProjects` document owned by the signed-in user. The dashboard lists, opens and deletes them, and resumes the auto-saved draft. Template usage is recorded when a project is created from a community template.

## 3. Create and publish

Creators build a template (visual builder, LaTeX or import), publish it to the library, and see usage counts. Publishing records a fixed 30 percent revenue share (`DEFAULT_REVENUE_SHARE`), shown only as a short perk note on the publish page. Payouts are a future implementation: there is no ad network or payment provider, and nothing is paid out today. The UI does not show earnings estimates.

## 4. LaTeX templates

Creators paste LaTeX in the builder and see a live preview. The reader supports a documented subset (chapters, sections, bold, italic, lists). Dangerous commands are removed with warnings. See [ARCHITECTURE.md](./ARCHITECTURE.md#latex-subset).

## 5. Premium document import

Premium accounts can drop a `.txt` or `.md` file. The app detects title, author, chapters and a matching style, and the result becomes an editable template draft before publishing. The "AI" here is a deterministic heuristic that runs in the browser. Premium status is enforced by the UI and by the Firestore rules (`source: 'ai'` needs `accountType == 'premium'`).

## 6. Position editing

In the editor, the layout editor moves the cover title, subtitle and author and sets heading alignment and offset, by dragging, arrow keys or typed numbers. The result is stored per project and applied by the compile API.

## 7. Library and suggestions

`/library` lists published templates. Anyone can use one, which copies its content into their own project. Only the creator can edit, publish or delete a template (rules enforce this). Other users can send suggestions, and the creator approves or rejects them. An approved suggestion with a patch updates the template's name, description, accent colour, cover style, fonts or tags and bumps `version`.

## Backend switch

The active backend (Firebase or Built-in) is chosen with `NEXT_PUBLIC_BACKEND`, in code and env only. There is no UI switch. The built-in backend has accounts, projects, templates, usage counting and suggestions, but no Google sign-in, no email delivery (password reset cannot be completed) and no migration of data between backends. See [BACKEND_DECISION.md](./BACKEND_DECISION.md).

## Dropped or limited, with reasons

| Item | Status | Reason |
| --- | --- | --- |
| Real ad network and payouts | Future implementation | Needs an ad provider, a payment provider and server-side accounting |
| Full TeX compilation | Dropped | Needs a TeX engine on a server. Math, packages, tables and figures are not rendered |
| LLM-based AI generation | Dropped. Replaced by heuristic import | Needs a paid model API and key management |
| `.docx` and `.pdf` import | Dropped | Needs a parser dependency. Only `.txt`, `.md`, `.markdown` |
| Self-service premium purchase | Dropped | Needs a payment provider. Set `accountType` in the console, see [SETUP.md](./SETUP.md#6-granting-premium) |
| Editing a template's chapters after creation | Dropped | The builder is create-only. Create a new template instead |
| Suggestions that change chapter text | Dropped | Patches are limited to style fields. Text suggestions are advisory |
| Creator UI for template default element positions | Dropped | The editor reads `Template.elementPositions` but no screen sets it |
| `revenue/{id}` records | Reserved for future payouts | Rules exist, nothing writes them |

## Built-in templates

Fourteen built-in templates ship in `lib/templates.ts`: Classic Novel, Modern Minimal, Academic Textbook, Technical Manual, Personal Memoir, Business Report, Poetry Collection, Children's Story, Cookbook, Self-Help Workbook, Fantasy and Sci-Fi Saga, Whitepaper, Study Guide and Portfolio Lookbook. Each has its own accent colour, font pairing and cover style, and the hover preview and compiled output use them. `tests/templates.test.ts` fails if a template has an invalid style, duplicate ids or empty content.
