# API: compile-ebook and export

`POST /api/compile-ebook` turns an ebook into one self-contained HTML document sized 6 x 9 in, ready to print or save as PDF from the browser. It answers `{ "html": "..." }` and is used by the editor preview.

`POST /api/export` takes the same body plus `"format": "epub"` or `"format": "html"` and answers the file as an attachment (`Content-Disposition: attachment; filename="<title-slug>.epub|html"`). EPUB files are EPUB 3 (with an EPUB 2 NCX for older readers) and pass epubcheck 5.1.0. PDF is produced by the browser print dialog on the compiled HTML.

Both routes need no authentication and store nothing. Limits shared by both:

| Limit | Value | Answer |
| --- | --- | --- |
| Body size | 4 MB, enforced while streaming | 413 |
| Content type | `application/json` only | 415 |
| Rate | 60 requests per minute per session (or per address behind `CUSTOM_TRUST_PROXY`), 600 per minute in total per server process | 429 with `Retry-After` |

## Request

`Content-Type: application/json`

```json
{
  "title": "My Book",
  "author": "A. Writer",
  "subtitle": "Optional",
  "templateId": "classic-novel",
  "style": {
    "fonts": { "heading": "Georgia, serif", "body": "Georgia, serif" },
    "accentColor": "#2563EB",
    "coverStyle": "classic"
  },
  "positions": {
    "title": { "x": 50, "y": 30, "fontSize": 40, "align": "center" },
    "chapter-title": { "align": "left", "y": 10 }
  },
  "chapters": [
    { "id": "1", "title": "Chapter 1", "content": "Paragraph one.\n\nParagraph two." }
  ]
}
```

| Field | Rules |
| --- | --- |
| `title`, `author` | Required strings, max 200 characters, not blank |
| `subtitle` | Optional string, max 300 |
| `templateId` | Optional string, max 128. Selects a built-in style. Unknown ids use defaults |
| `style` | Optional. When present it wins over `templateId`. `fonts.heading` and `fonts.body` match `^[A-Za-z0-9 ,_-]{1,100}$`. `accentColor` is `#RGB` or `#RRGGBB`. `coverStyle` is one of `classic`, `modern`, `bold`, `elegant`, `technical`, `creative` |
| `positions` | Optional. Keys: `title`, `subtitle`, `author`, `chapter-title`. Each may have `x`, `y` (0 to 100), `fontSize` (6 to 96), `hidden` (boolean), `align` (`left`, `center`, `right`) |
| `chapters` | Required array, 1 to 200 items. Each: `title` (max 200), `content` (max 200,000), `id` (optional, trimmed to 64) |
| Total content | Max 2,000,000 characters across chapters |

Blank lines separate paragraphs. Single newlines become line breaks. All text is HTML-escaped.

## Responses

| Status | Body |
| --- | --- |
| 200 | `{ "html": "<!doctype html>..." }` |
| 400 | `{ "error": "<reason>" }` for invalid JSON, a missing or wrongly typed field, a limit breach, an invalid style, an unsupported position key or an out-of-range value |
| 500 | `{ "error": "Compilation failed" }` |

## Example

```bash
curl -s -X POST http://localhost:3000/api/compile-ebook \
  -H 'Content-Type: application/json' \
  -d '{"title":"T","author":"A","chapters":[{"id":"1","title":"One","content":"Hello"}]}'
```

## Notes

- There is no rate limiting. Put the app behind your host's limits if you expose it widely.
- The validation code is `lib/compile-validate.ts`; the renderer is `app/api/compile-ebook/route.ts`.

# API: built-in backend

Used only when the Built-in backend is selected. Everything is under `/api/backend/` and handled by `lib/server/api.ts`. Bodies are JSON. Errors are `{ "error": "<message>", "code": "<firebase style code>" }`.

Authentication is the `ebook_session` httpOnly cookie. For `POST`, `PUT`, `PATCH` and `DELETE`, send the `ebook_csrf` cookie value in an `x-csrf-token` header (`GET /api/backend/csrf` sets it), from an allowed Origin. Rate limited calls return 429 with `Retry-After`.

| Method and path | Purpose |
| --- | --- |
| `GET health` | `{ ok: true, backend: "custom" }` |
| `GET csrf` | Returns `{ csrfToken }` and sets the cookie if missing |
| `POST auth/signup` | Create account and session |
| `POST auth/login` | Start session |
| `POST auth/logout` | End session |
| `GET auth/me` | Current user |
| `POST auth/password-reset-request` | Always `{ ok: true }`. Stores nothing, sends no email, and there is no confirm endpoint |
| `GET`, `PATCH users/:uid` | Own profile (whitelisted fields) |
| `GET`, `POST templates` | List visible templates, create |
| `GET`, `PATCH`, `DELETE templates/:id` | Read, update (creator), delete (creator, unpublished) |
| `POST templates/:id/publish`, `POST templates/:id/unpublish` | Creator only |
| `GET templates/:id/usage` | Usage logs (creator or user) |
| `GET`, `POST projects` | List own, create (also counts template usage on the server) |
| `GET`, `PATCH`, `DELETE projects/:id` | Own project |
| `GET`, `PUT`, `DELETE drafts/me` | Own editor draft |
| `GET suggestions/pending-counts` | Pending suggestions per own template |
| `GET`, `POST templates/:id/suggestions` | List (own or creator), create |
| `POST templates/:id/suggestions/:sid/resolve` | Creator approves or rejects |
| `DELETE templates/:id/suggestions/:sid` | Suggester deletes a pending one |

Authorization per route is listed in [SECURITY.md](./SECURITY.md#built-in-backend).
