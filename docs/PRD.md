# Product requirements: eBook Generator

Status: current as of the `feature/functional-audit` branch. Feature-level status and acceptance criteria are in [FEATURE_LIST.md](./FEATURE_LIST.md).

## 1. Problem

People who want to publish a short book (a guide, a memoir, a recipe collection, course notes) face two bad options: a word processor that produces an unformatted document, or professional tools (InDesign, LaTeX, Vellum) that take days to learn. They need a way to write chapters in plain text, pick a good-looking design, and get a file they can sell, send or print.

A second group designs book layouts and would like other people to use them, with credit and, later, a share of revenue.

## 2. Users

| User | Goal |
| --- | --- |
| Author (default user) | Write a book in chapters, choose a template, download it as EPUB, PDF or HTML |
| Template creator | Design a template (visual form, LaTeX subset, or document import for premium accounts), publish it to the library, see how many people use it, accept improvement suggestions |
| Suggester | Propose an improvement to someone else's template without being able to change it directly |
| Owner / operator | Run the app on Firebase or on the built-in backend, grant premium by hand, keep data safe |

## 3. Goals

1. An author can go from sign-up to a downloaded, valid EPUB and a print-ready PDF in one session, without leaving the app.
2. Writing is safe: work is saved automatically and survives reloads, and a book in one account is never visible to another.
3. Templates are reusable: anyone signed in can use a published template; only its creator can change it.
4. The backend is switchable by one build-time variable (`NEXT_PUBLIC_BACKEND=firebase|custom`) with the same behaviour and the same authorization model on both.
5. The built-in backend can run on SQLite (single server) or PostgreSQL (production).

## 4. Non-goals (this release)

| Non-goal | Reason |
| --- | --- |
| Payouts, earnings, withdrawals | Future release. There is no ad network, payment provider or ledger. Wherever payouts would appear the UI shows a disabled control with "Payouts: available in a future release". |
| Revenue share configuration | The 30% creator revenue share is a fixed perk, mentioned in one line. It cannot be changed by creators. |
| AI generation of templates or text | No AI API is used. Document import is rule-based (`.txt`, `.md`). |
| Full TeX compilation | The LaTeX path reads a documented subset (chapters, sections, emphasis, lists). No TeX engine runs. |
| `.docx` / `.pdf` import | Would need parsers; only `.txt` and `.md` are read. |
| Self-service premium purchase | Premium is granted by the operator. |
| Fixed-layout EPUB, images in books, footnotes | Books are text only. |
| Real-time collaboration on a book | One owner per project. |
| Password reset on the built-in backend | Needs an email provider. Firebase provides reset. |

## 5. User journeys

### J1. First book (author)
1. Sign up with name, email, password (or Google on Firebase).
2. Onboarding: short guide, choose Creator or Author, optional bio. Lands on the dashboard.
3. Pick a template on the home page or in the library.
4. Editor: change title, author, subtitle; write chapters with simple markers (`- ` bullets, `1. ` numbers, `## ` headings, `**bold**`, `*italic*`); add, delete and reorder chapters; move cover elements in the Layout tab.
5. The book saves itself within 30 seconds of a change and when the tab is hidden; the header says "Saved at hh:mm".
6. Save & Compile shows the typeset preview.
7. Download EPUB, download HTML, or PDF (print) which opens the browser print dialog with a 6 x 9 in page size ("Save as PDF").
8. Later: the dashboard lists the book; open, rename, duplicate or delete it.

### J2. Publish a template (creator)
1. Dashboard, My Templates, Create Template.
2. Choose Visual builder (info, design, sample content), LaTeX code, or Import a document (premium).
3. The template is created as a draft; add tags, Publish. It appears in the library.
4. The dashboard shows how many other people have used it and the disabled payouts control.
5. Unpublish, then delete, if needed.

### J3. Suggest a change (other user)
1. Open a community template in the library.
2. Fill in the suggestion form, optionally with ready-to-apply changes (name, description, colour, cover style, tags).
3. The creator sees a badge on the dashboard and the suggestion on the template page, then approves (the patch is applied and the version increases) or rejects it.
4. The suggester sees the status on the template page.

### J4. Operator
1. Choose a backend with `NEXT_PUBLIC_BACKEND` and build.
2. Firebase: fill `.env.local`, run `pnpm check:firebase`, deploy rules and indexes, follow [FIREBASE_SETUP.md](./FIREBASE_SETUP.md).
3. Built-in: pick `CUSTOM_DB_DRIVER=sqlite` (file at `CUSTOM_DB_PATH`) or `postgres` (`CUSTOM_DB_URL`), run behind HTTPS.

## 6. Functional requirements

| ID | Requirement |
| --- | --- |
| FR-1 | Email/password sign-up and sign-in on both backends; Google sign-in on Firebase. Sign-out ends the session server side. |
| FR-2 | Onboarding runs once per account and stores bio, role interest and premium interest. It cannot grant premium. |
| FR-3 | Protected pages (dashboard, editor, template builder, template edit, onboarding) send signed-out users to sign-in (or sign-up) and back to the requested page afterwards. Redirect targets are same-origin only. |
| FR-4 | A project belongs to one user. Only that user can read, change or delete it. |
| FR-5 | The editor supports title, author, subtitle, up to 200 chapters, add, delete (with confirmation when the chapter has text), move up/down, and the formatting markers listed in J1. |
| FR-6 | Autosave every 30 s when there are changes, and when the tab is hidden; the first save creates the project. A failed save keeps a draft. Leaving with unsaved changes asks for confirmation. |
| FR-7 | Layout: cover title, subtitle and author position (drag, arrow keys, numbers), size and visibility; chapter heading alignment, offset and size. Stored per project. |
| FR-8 | Preview renders the book (cover, copyright, contents, chapters) in a sandboxed frame with no scripts. |
| FR-9 | Export: EPUB 3 (valid per epubcheck), print-ready HTML file, and PDF through the browser print dialog with `@page` size 6 x 9 in, page breaks per chapter, page numbers, and no clipped text. |
| FR-10 | Dashboard: list projects (newest first), open, rename, duplicate, delete; list own templates with status, usage count and pending suggestion count; show the payouts notice. |
| FR-11 | Template builder: visual (name, description, category, cover style, fonts, accent colour, sample content), LaTeX subset with live preview and warnings, premium document import. New templates are drafts. |
| FR-12 | Template management: tags, publish, unpublish, delete only when unpublished, only by the creator. |
| FR-13 | Library: built-in templates for everyone, community templates for signed-in users; search by name, creator, description and tag; filter by category; sort by most used, newest, name; detail page with preview and "Use this template". |
| FR-14 | Usage count: increases by one the first time a user other than the creator starts a project from a published template. |
| FR-15 | Suggestions: only on published templates, not by the creator, bounded size, at most 5 pending per user and template on the built-in backend; only the creator approves or rejects; only the suggester withdraws while pending. |
| FR-16 | Payouts: shown only as a disabled control and the message "Payouts: available in a future release". The 30% share is a one-line perk. |
| FR-17 | Backend switch: `NEXT_PUBLIC_BACKEND` only. `/api/backend/*` answers 404 unless it is `custom`. |
| FR-18 | Built-in database: `CUSTOM_DB_DRIVER=sqlite|postgres`, schema migrated automatically. |
| FR-19 | `pnpm check:firebase` reports missing or malformed Firebase variables without printing values. |

## 7. Non-functional requirements

| ID | Requirement |
| --- | --- |
| NFR-1 Security | Authorization on the built-in backend matches `firestore.rules`. Passwords use scrypt (OWASP parameters), sessions are random tokens stored hashed in HttpOnly SameSite cookies, writes need a CSRF token and a matching Origin, inputs are size-limited and validated, all SQL is parameterised, privileged fields cannot be set by clients. Security headers (CSP, frame-ancestors, nosniff, Referrer-Policy) on every response. |
| NFR-2 Limits | Book input: 200 chapters, 200,000 characters per chapter, 2,000,000 total; request bodies capped at 4 MB; book rendering rate limited. Firestore documents are capped at 1 MiB by Firebase, so very large books need the built-in backend. |
| NFR-3 Accessibility | Every control has an accessible name; tabs expose tab roles; errors use `role="alert"`; visible focus; no horizontal overflow at 375, 768 and 1280 px. |
| NFR-4 Reliability | No data loss on reload; autosave fallback to draft; transactions for multi-row changes. |
| NFR-5 Privacy | Emails are readable only by their owner. Templates carry only the creator's display name. |
| NFR-6 Quality gates | `tsc --noEmit`, `lint`, `test`, `test:e2e`, `test:rules`, `build` pass. |

## 8. Success criteria

- A new user produces an EPUB that epubcheck 5 reports as "No errors or warnings", a PDF with 6 x 9 in pages, and an HTML file, in one session (covered by `tests/epub.test.ts` and `tests/e2e/features.spec.ts`).
- Every feature in [FEATURE_LIST.md](./FEATURE_LIST.md) has status Working or Fixed with a named test, or is marked Partial/Future with the reason.
- The attack-style suite (`tests/security-audit.test.ts`) and the rules suite (`pnpm test:rules`) pass.
- The built-in backend passes the adapter contract tests on SQLite and on a real PostgreSQL server.
