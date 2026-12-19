import { randomBytes } from "node:crypto";
import { rejectCrossSite, requireSession } from "@/lib/auth";
import { sql } from "@/lib/db";
import {
  cleanText,
  makeCode,
  nextJobPage,
  pageSpan,
  publicOrder,
  sanitizeItems,
  type OrderRow,
} from "@/lib/orders";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  const rows = await sql<OrderRow>("select * from orders order by created_at desc limit 500");
  return Response.json(
    { orders: rows.map(publicOrder), role: session.role },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "bad" }, { status: 400 });
  }
  const job = cleanText(body.job, 120);
  const items = sanitizeItems(body.items);
  if (!job) return Response.json({ error: "job", message: "Add a job name or address." }, { status: 400 });
  if (!items) return Response.json({ error: "items", message: "Add at least one piece." }, { status: 400 });
  const jobNum = cleanText(body.jobNum, 40);
  const existing = await sql<OrderRow>("select id, code, job, job_num, pg_start, pg_end, items from orders");
  let pgStart = nextJobPage(existing, job, jobNum);
  const pages = pageSpan(items);
  let pgEnd = pgStart + pages - 1;
  let code = makeCode(job, pgStart, pgEnd);
  const codes = new Set(existing.map((o) => o.code));
  while (codes.has(code)) {
    pgStart += 1;
    pgEnd += 1;
    code = makeCode(job, pgStart, pgEnd);
  }
  const now = Date.now();
  const id = randomBytes(12).toString("hex");
  await sql(
    `insert into orders (
      id, code, job, job_num, input_by, ordered_by, need, pri, notes, items, status,
      pg_start, pg_end, chk, cut_by, assm_by, checked_by, created_at, updated_at, created_by
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20)`,
    [
      id,
      code,
      job,
      jobNum,
      cleanText(body.inputBy, 80),
      cleanText(body.by, 80),
      cleanText(body.need, 20),
      cleanText(body.pri, 20) || "Normal",
      cleanText(body.notes, 30),
      JSON.stringify(items),
      "new",
      pgStart,
      pgEnd,
      "{}",
      "",
      "",
      "",
      now,
      now,
      session.role,
    ],
  );
  const rows = await sql<OrderRow>("select * from orders where id = $1", [id]);
  return Response.json({ order: publicOrder(rows[0]) }, { status: 201, headers: { "cache-control": "no-store" } });
}
