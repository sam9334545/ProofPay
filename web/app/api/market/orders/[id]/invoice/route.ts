import { NextResponse, type NextRequest } from "next/server";
import { authed, reply, run } from "@/lib/market-api";
import { invoiceFor } from "@/lib/market-ops";
import { renderInvoiceHtml } from "@/lib/gst";

type Ctx = { params: Promise<{ id: string }> };

/**
 * GET /api/market/orders/:id/invoice            printable GST invoice page (illustrative, simulated money)
 * GET /api/market/orders/:id/invoice?format=json the same data as JSON
 * Only the owner or the vendor of the order can read it, and only after it is paid.
 */
export async function GET(req: NextRequest, { params }: Ctx) {
  const s = await authed(req);
  if (s instanceof NextResponse) return s;
  const { id } = await params;
  const res = await run(false, (db) => invoiceFor(db, s, id.slice(0, 40)));
  if (new URL(req.url).searchParams.get("format") === "json") return reply(res);
  if (!res.ok) return reply(res);
  return new NextResponse(renderInvoiceHtml(res.data), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      // Self-contained page: nothing may load from anywhere else, and only its own print button may run script.
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
}
