import { pinsConfigured, readSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const configured = await pinsConfigured();
  const session = configured ? await readSession(request) : null;
  return Response.json(
    { configured, signedIn: Boolean(session), role: session?.role ?? null },
    { headers: { "cache-control": "no-store" } },
  );
}
