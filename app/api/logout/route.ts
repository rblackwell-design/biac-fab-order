import { clearCookie, rejectCrossSite } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  return Response.json({ ok: true }, { headers: { "set-cookie": clearCookie(request), "cache-control": "no-store" } });
}
