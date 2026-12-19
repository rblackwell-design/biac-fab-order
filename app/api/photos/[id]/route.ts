import { requireSession } from "@/lib/auth";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

const ID = /^[a-f0-9]{16,64}$/;

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const { id } = await ctx.params;
  if (!ID.test(id)) return new Response("Not found", { status: 404 });
  const rows = await sql<{ mime: string; bytes: Buffer | Uint8Array }>("select mime, bytes from photos where id = $1", [id]);
  const row = rows[0];
  if (!row) return new Response("Not found", { status: 404 });
  const body = Buffer.isBuffer(row.bytes) ? new Uint8Array(row.bytes) : new Uint8Array(row.bytes);
  return new Response(body, {
    headers: {
      "content-type": row.mime || "image/jpeg",
      "cache-control": "private, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
