// Downloadable ebook files. POST the same JSON as /api/compile-ebook plus
// "format": "epub" | "html". Responds with the file as an attachment.
// Stateless: nothing is stored server side.
import { validateCompileRequest } from "@/lib/compile-validate";
import { buildHtml } from "@/lib/ebook/html";
import { buildEpub, downloadName, EPUB_MIME } from "@/lib/ebook/epub";
import { GuardError, guardResponse, limitBookRequests, readJsonLimited } from "@/lib/server/request-guard";

export const runtime = "nodejs";

const FORMATS = ["epub", "html"] as const;
type Format = (typeof FORMATS)[number];

export async function POST(request: Request) {
  let body: unknown;
  try {
    limitBookRequests(request, "export");
    body = await readJsonLimited(request);
  } catch (error) {
    if (error instanceof GuardError) return guardResponse(error);
    return Response.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }

  const format = (body as { format?: unknown } | null)?.format;
  if (typeof format !== "string" || !(FORMATS as readonly string[]).includes(format)) {
    return Response.json({ error: 'format must be "epub" or "html"' }, { status: 400 });
  }
  const result = validateCompileRequest(body);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  try {
    const name = downloadName(result.data.title, format as Format);
    const headers: Record<string, string> = {
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    };
    if (format === "epub") {
      const file = buildEpub(result.data);
      return new Response(new Uint8Array(file), { status: 200, headers: { ...headers, "content-type": EPUB_MIME } });
    }
    // Downloaded HTML opens from disk, so the CSP below only matters if it is ever served.
    const html = buildHtml(result.data);
    return new Response(html, {
      status: 200,
      headers: { ...headers, "content-type": "text/html; charset=utf-8", "content-security-policy": "script-src 'none'; object-src 'none'" },
    });
  } catch (error) {
    console.error("Export error:", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "Export failed" }, { status: 500 });
  }
}
