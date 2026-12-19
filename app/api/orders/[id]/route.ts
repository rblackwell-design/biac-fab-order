import { rejectCrossSite, requireOwner } from "@/lib/auth";
import { sql } from "@/lib/db";
import { cleanText, pageSpan, publicOrder, sanitizeItems, validStatus, type OrderRow } from "@/lib/orders";

export const runtime = "nodejs";

const ID = /^[a-f0-9]{16,64}$/;

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  const { id } = await ctx.params;
  if (!ID.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const rows = await sql<OrderRow>("select * from orders where id = $1", [id]);
  if (!rows[0]) return Response.json({ error: "not_found", message: "That order was deleted from the queue." }, { status: 404 });
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "bad" }, { status: 400 });
  }
  const cur = rows[0];
  let job = cur.job;
  let jobNum = cur.job_num;
  let orderedBy = cur.ordered_by;
  let need = cur.need;
  let pri = cur.pri;
  let notes = cur.notes;
  let items = cur.items;
  let status = cur.status;
  let pgStart = cur.pg_start;
  let pgEnd = cur.pg_end;
  let chk = cur.chk;
  let cutBy = cur.cut_by;
  let assmBy = cur.assm_by;
  let checkedBy = cur.checked_by;

  if ("job" in body || "items" in body) {
    job = cleanText(body.job ?? cur.job, 120);
    const nextItems = sanitizeItems(body.items ?? cur.items);
    if (!job || !nextItems) return Response.json({ error: "bad", message: "That edit is missing a job or pieces." }, { status: 400 });
    items = nextItems;
    jobNum = cleanText(body.jobNum ?? cur.job_num, 40);
    orderedBy = cleanText(body.by ?? cur.ordered_by, 80);
    need = cleanText(body.need ?? cur.need, 20);
    pri = cleanText(body.pri ?? cur.pri, 20) || "Normal";
    notes = cleanText(body.notes ?? cur.notes, 30);
    if (pgStart) pgEnd = pgStart + pageSpan(nextItems) - 1;
  }
  if ("status" in body) {
    const next = validStatus(body.status);
    if (!next) return Response.json({ error: "status" }, { status: 400 });
    status = next;
  }
  if ("chk" in body) {
    if (!body.chk || typeof body.chk !== "object" || Array.isArray(body.chk)) {
      return Response.json({ error: "chk" }, { status: 400 });
    }
    chk = body.chk;
  }
  if ("cutBy" in body) cutBy = cleanText(body.cutBy, 80);
  if ("assmBy" in body) assmBy = cleanText(body.assmBy, 80);
  if ("checkedBy" in body) checkedBy = cleanText(body.checkedBy, 80);

  const now = Date.now();
  await sql(
    `update orders set job=$2, job_num=$3, ordered_by=$4, need=$5, pri=$6, notes=$7, items=$8::jsonb,
      status=$9, pg_start=$10, pg_end=$11, chk=$12::jsonb, cut_by=$13, assm_by=$14, checked_by=$15, updated_at=$16
     where id=$1`,
    [id, job, jobNum, orderedBy, need, pri, notes, JSON.stringify(items), status, pgStart, pgEnd, JSON.stringify(chk || {}), cutBy, assmBy, checkedBy, now],
  );
  const updated = await sql<OrderRow>("select * from orders where id = $1", [id]);
  return Response.json({ order: publicOrder(updated[0]) }, { headers: { "cache-control": "no-store" } });
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const session = await requireOwner(request);
  if (session instanceof Response) return session;
  const { id } = await ctx.params;
  if (!ID.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const rows = await sql<{ id: string }>("delete from orders where id = $1 returning id", [id]);
  if (!rows[0]) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
