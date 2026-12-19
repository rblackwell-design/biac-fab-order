import { randomBytes } from "node:crypto";
import { rejectCrossSite, requireSession } from "@/lib/auth";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

const MAX_BYTES = 4_000_000;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "bad", message: "Photo didn’t attach. Try again." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "file", message: "No photo came through. Try again." }, { status: 400 });
  if (file.size < 20 || file.size > MAX_BYTES) {
    return Response.json({ error: "size", message: "That photo is too big to attach. Try a closer shot of just the sketch." }, { status: 400 });
  }
  const mime = ALLOWED.has(file.type) ? file.type : "image/jpeg";
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > MAX_BYTES) {
    return Response.json({ error: "size", message: "That photo is too big to attach. Try a closer shot of just the sketch." }, { status: 400 });
  }
  const id = randomBytes(16).toString("hex");
  await sql("insert into photos (id, mime, bytes, created_at) values ($1, $2, $3, $4)", [id, mime, bytes, Date.now()]);
  return Response.json({ id, url: `/api/photos/${id}` }, { status: 201, headers: { "cache-control": "no-store" } });
}
