// Returns the typeset HTML book for the in-app preview (JSON { html }).
// Stateless: nothing is stored. Downloads (EPUB, HTML) live in /api/export.
import { validateCompileRequest } from "@/lib/compile-validate";
import { buildHtml } from "@/lib/ebook/html";
import { GuardError, guardResponse, limitBookRequests, readJsonLimited } from "@/lib/server/request-guard";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    limitBookRequests(request, "compile");
    body = await readJsonLimited(request);
  } catch (error) {
    if (error instanceof GuardError) return guardResponse(error);
    return Response.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const result = validateCompileRequest(body);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 400 });
  }

  try {
    const html = buildHtml(result.data);
    return Response.json({ html }, { status: 200, headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("Compilation error:", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Compilation failed" }, { status: 500 });
  }
}
