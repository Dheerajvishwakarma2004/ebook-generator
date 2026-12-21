# Feature list

Every feature of the app with its acceptance criteria, status and how it was verified. Requirements and scope are in [PRD.md](./PRD.md). This file replaces the former `docs/FEATURES.md`.

Status values:
- **Working**: worked before this audit and is covered by a test.
- **Fixed**: was broken or missing and was fixed or added in the `feature/functional-audit` branch.
- **Partial**: works with a stated limitation.
- **Future**: deliberately not built in this release.

Test locations: `e2e:` = `tests/e2e/*.spec.ts` (Playwright, Chromium, 375 px and 1280 px projects, some tests also resize to 768 px, built-in backend), `unit:` = `tests/*.test.ts` (vitest), `rules:` = `tests/rules/firestore.rules.test.ts` (Firestore emulator).

## Accounts and access

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-AUTH-01 | Sign up | Name, email, password with inline validation; duplicate email rejected with a message | Working | e2e: auth.spec "signup validation, wrong password..."; ux.spec "login and signup show inline validation" |
| F-AUTH-02 | Sign in / sign out | Wrong password shows an error; sign-out returns home and the old session cookie stops working server side | Working | e2e: auth.spec; unit: security-audit A1 "logout invalidates the session" |
| F-AUTH-03 | Google sign-in | Button on Firebase only, hidden on the built-in backend | Partial | Hidden state: e2e public.spec. Google flow itself needs a live Firebase project; not run |
| F-AUTH-04 | Protected routes | Signed-out users on /dashboard, /editor, /template-builder, /template/:id/edit go to /login (onboarding to /signup) and return to the page after sign-in | Working | e2e: features.spec "F-AUTH-04" |
| F-AUTH-05 | Session persistence | Reload keeps the session; sessions expire after 7 days; login rotates the token | Working | e2e: flow.spec "session survives a reload"; unit: security-audit A1 |
| F-AUTH-06 | Password reset | Firebase sends the reset email. Built-in backend hides the link (no email provider) | Partial | e2e: auth.spec "does not offer a password reset on the built-in backend". Firebase email not run |
| F-ONB-01 | Onboarding | Guide, role choice, profile; runs once; premium choice records interest only | Working | e2e: helpers.signUpAndOnboard used by every flow; unit: security-audit A6 |

## Writing and editing

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-EDIT-01 | Start a book from a template | Home and library cards open the editor with the template's sample content | Working | e2e: features.spec F-EDIT, F-EXP; flow.spec |
| F-EDIT-02 | Edit metadata and chapters | Title, author, subtitle, chapter title and text; length limits match the export limits | Working | e2e: flow.spec; features.spec F-EDIT |
| F-EDIT-03 | Add / delete chapters | Add up to 200; delete asks for confirmation when the chapter has text; last chapter cannot be deleted | Fixed (confirmation added) | e2e: features.spec F-EDIT |
| F-EDIT-04 | Reorder chapters | Move up / move down buttons with accessible names; order is saved and used in the preview and exports | Fixed (was missing) | e2e: features.spec F-EDIT |
| F-EDIT-05 | Autosave | Saves within 30 s of a change and when the tab is hidden; the first save creates the project; status shows Unsaved / Saving / Saved at hh:mm / failure; leaving with unsaved changes asks | Fixed (before: only a draft was saved for new books, and the header said "Click Save & Compile to store changes") | e2e: features.spec F-EDIT (tab-hide save, reload) |
| F-EDIT-06 | Layout positions | Drag, arrow keys or numbers for cover title/subtitle/author; size and hide; chapter heading alignment, offset, size; saved per project | Working | e2e: features.spec F-EDIT (keyboard move, hide subtitle, reload) |
| F-EDIT-07 | Text formatting | `- ` bullets, `1. ` numbers, `## `/`### ` headings, `**bold**`, `*italic*`; everything else escaped | Fixed (headings and emphasis added) | unit: latex.test, epub.test; e2e: features.spec F-EDIT |
| F-EDIT-08 | Preview | Save & Compile renders cover, copyright, contents and chapters in a sandboxed iframe that runs no scripts | Fixed (iframe was not sandboxed) | e2e: flow.spec, features.spec F-SEC-01 |
| F-EDIT-09 | Resume draft | Dashboard offers "Resume unsaved draft" when a draft exists | Working | Code path unchanged; drafts are now only written when an account save fails, so no dedicated e2e |

## Export

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-EXP-01 | EPUB download | EPUB 3 file named after the title: `mimetype` first and stored, `container.xml`, OPF with identifier, title, author, language, modified date, nav document, NCX, one XHTML per chapter; passes epubcheck 5.1.0 with no errors or warnings | Fixed (did not exist) | unit: epub.test (structure, well-formedness, escaping, epubcheck with `EPUBCHECK_JAR`); e2e: features.spec F-EXP (download unzipped) |
| F-EXP-02 | HTML download | Print-ready HTML file with `<title>`, all chapters, embedded CSS | Fixed (did not exist) | e2e: features.spec F-EXP; unit: epub.test "print-ready HTML" |
| F-EXP-03 | PDF via print | "PDF (print)" opens the print dialog on the compiled book; `@page` 6 x 9 in, each chapter starts a page, page numbers, long chapters flow across pages | Fixed (print CSS clipped every page to 9 in, so long chapters were cut off in the PDF) | e2e: features.spec F-EXP renders the HTML to PDF with Chromium and checks page size 432 x 648 pt and page count |
| F-EXP-04 | Export limits | 200 chapters, 200k characters per chapter, 2M total, 4 MB body, 60 requests a minute per caller | Fixed (no body cap or rate limit before) | unit: security-audit A10 |

## Dashboard

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-DASH-01 | List projects | Own projects, newest first, chapter count, status, last edit date | Working | e2e: flow.spec, features.spec F-DASH |
| F-DASH-02 | Open project | Opens the editor with the saved content | Working | e2e: features.spec F-DASH |
| F-DASH-03 | Rename project | Inline form, saved to the account | Fixed (was missing) | e2e: features.spec F-DASH |
| F-DASH-04 | Duplicate project | Creates "<title> (copy)" with the same content and layout; does not count as another template use | Fixed (was missing) | e2e: features.spec F-DASH; unit: security-audit A6, store-contract |
| F-DASH-05 | Delete project | Asks for confirmation, removes it | Working | e2e: features.spec F-DASH |
| F-DASH-06 | My templates | Status, usage count, pending suggestion badge, link to manage | Working | e2e: flow.spec, features.spec F-SUG-03 |
| F-DASH-07 | Load errors visible | A failed load shows an error instead of an empty list | Fixed | Code review; no fault injection test |

## Templates

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-TPL-01 | Visual builder | Info, design (cover style, fonts, accent), sample content; creates a draft | Working | e2e: flow.spec, ux.spec, features.spec |
| F-TPL-02 | LaTeX builder | Subset parser with live preview and warnings; Back returns to the info step | Fixed (Back and switching to LaTeX on the design step showed an empty page) | e2e: features.spec F-TPL-02; unit: latex.test |
| F-TPL-03 | Premium document import | `.txt`/`.md` up to 2 MB, rule-based detection of title, author, chapters and style; locked for free accounts on the client and the server | Working | e2e: features.spec F-TPL-03 (locked, then premium); unit: document-import.test, custom-backend, rules |
| F-TPL-04 | Publish | Tags, publish; appears in the library; fixed 30% share | Working | e2e: flow.spec, features.spec |
| F-TPL-05 | Unpublish and delete | Delete only when unpublished, only by the creator | Working | e2e: features.spec F-TPL-05; unit: custom-backend; rules |
| F-TPL-06 | Only creators edit | Others are redirected from the edit page; server and rules reject writes | Working | e2e: flow.spec; unit: security-audit A5; rules |
| F-TPL-07 | Usage count | +1 the first time another user starts a project from a published template | Fixed (before: +1 per project, so one user could inflate it) | unit: custom-backend, security-audit A6, store-contract (concurrent); rules "usage counter (one per user)" |

## Library and suggestions

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-LIB-01 | Browse | Built-in templates for everyone; community templates when signed in | Working | e2e: public.spec, features.spec F-LIB |
| F-LIB-02 | Search | Name, description, tag and creator name | Fixed (creator name was not searched) | e2e: features.spec F-LIB |
| F-LIB-03 | Filter and sort | Category; most used, newest, name; empty state | Working | e2e: public.spec, features.spec F-LIB |
| F-LIB-04 | Detail and use | Preview, metadata, "Use this template" creates a project | Working | e2e: flow.spec, features.spec F-TPL-02 |
| F-LIB-05 | Signed-out gate | Community detail asks to sign in | Working | e2e: features.spec F-LIB |
| F-SUG-01 | Submit suggestion | Title, description, optional ready-to-apply patch; not for own or unpublished templates; size limits | Working | e2e: flow.spec; unit: suggestion-patch.test, security-audit |
| F-SUG-02 | Approve | Creator approves; patch applied and version bumped in one transaction | Working | e2e: flow.spec; unit: store-contract |
| F-SUG-03 | Reject | Creator rejects; template unchanged; suggester sees "rejected" | Working | e2e: features.spec F-SUG-03 |
| F-SUG-04 | Withdraw | Suggester deletes while pending (API only, no button) | Partial | unit: security-audit A5, rules. No UI control |

## Monetisation

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-PAY-01 | Payouts disabled | Dashboard creator stats, template publish sidebar (before and after publishing) and onboarding show "Payouts: available in a future release"; the dashboard "Withdraw earnings" button is disabled; no money amounts are shown | Fixed (there was only a text note on the publish page) | e2e: features.spec F-PAY-01 |
| F-PAY-02 | Fixed 30% revenue share | One-line perk note; clients cannot set another value (server and rules) | Fixed (clients could set 0 to 70%) | unit: custom-backend, security-audit A6; rules |
| F-PAY-03 | Ad revenue, payouts, ledgers | Not built | Future | - |

## Backends and operations

| ID | Feature | Acceptance criteria | Status | Verified by |
| --- | --- | --- | --- | --- |
| F-OPS-01 | Backend switch | `NEXT_PUBLIC_BACKEND=firebase|custom`, no UI switch, `/api/backend` 404 on Firebase | Working | e2e: public.spec; unit: custom-backend |
| F-OPS-02 | SQLite driver | Default; file at `CUSTOM_DB_PATH` (validated) | Working | unit: custom-backend, store-contract, security-audit A8; e2e suite |
| F-OPS-03 | PostgreSQL driver | `CUSTOM_DB_DRIVER=postgres`, `CUSTOM_DB_URL`, migration applied on start | Fixed (new) | unit: store-contract against PostgreSQL 17.5; e2e suite (desktop, 25 tests) run against PostgreSQL once by hand |
| F-OPS-04 | Firebase config check | `pnpm check:firebase` reports missing/malformed variables, never prints values; `--online` checks the key | Fixed (new) | unit: check-firebase.test. `--online` not run (no live project) |
| F-OPS-05 | Firestore rules match client | Every client query and write allowed for its owner; indexes declared | Fixed (rules updated, emulator port fixed) | rules: 28 tests; unit: firestore-indexes.test |
| F-SEC-01 | Security headers | CSP, frame-ancestors, nosniff, Referrer-Policy, X-Frame-Options, no X-Powered-By | Fixed (none before) | e2e: features.spec F-SEC-01; unit: security-audit A11 |
| F-A11Y-01 | Accessibility basics | Names on all controls, visible focus, tab roles, alerts, no overflow at 375/768/1280, 44 px touch targets on phones, no serious or critical axe (WCAG 2.1 AA) violations | Working (touch targets and axe added in `feature/ui-redesign`) | e2e: ux.spec, layout.spec |
| F-UI-01 | Site navigation | Shared header on every page except the editor; main links and account menu from 768 px, a sheet menu below; current page marked with `aria-current` | Fixed (pages had different or no headers) | e2e: layout.spec "mobile menu", "desktop header" |
| F-UI-02 | Confirmation dialogs | Deleting a project, a template or a chapter with text asks in an in-app dialog (was `window.confirm`) | Fixed | e2e: features.spec F-EDIT, F-DASH, F-TPL-05 |

## Future and dropped

| Item | Status | Reason |
| --- | --- | --- |
| Payouts, earnings, withdrawals, ad network | Future | Needs an ad provider, a payment provider and a ledger |
| AI generation | Not planned now | No AI API; import is rule-based |
| Full TeX, math, tables, figures | Dropped | Needs a TeX engine |
| `.docx`/`.pdf` import | Dropped | Needs parser dependencies |
| Self-service premium purchase | Future | Needs payments; premium is granted by the operator |
| Images in books, footnotes, fixed-layout EPUB | Future | Text-only books in this release |
| Editing a template's chapters after creation | Dropped | Builder is create-only |
| Suggestions that change chapter text | Dropped | Patches cover style fields only |
| Creator UI for template default element positions | Dropped | The editor reads them, no screen sets them |
| Password reset on the built-in backend | Future | Needs email delivery |
| Suggestion withdraw button | Future | API and rules exist |

## Built-in templates

Fourteen built-in templates ship in `lib/templates.ts` (Classic Novel, Modern Minimal, Academic Textbook, Technical Manual, Personal Memoir, Business Report, Poetry Collection, Children's Story, Cookbook, Self-Help Workbook, Fantasy and Sci-Fi Saga, Whitepaper, Study Guide, Portfolio Lookbook). `tests/templates.test.ts` fails if one has an invalid style, duplicate ids or empty content.
