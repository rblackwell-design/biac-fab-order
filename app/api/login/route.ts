import {
  clearLoginFails,
  clientKey,
  issueSession,
  loginAllowed,
  matchPin,
  pinsConfigured,
  recordLoginFail,
  rejectCrossSite,
  sessionCookie,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const blocked = rejectCrossSite(request);
  if (blocked) return blocked;
  if (!(await pinsConfigured())) {
    return Response.json({ error: "locked", message: "This app is locked until the shop PINs are configured." }, { status: 503 });
  }
  const key = clientKey(request);
  if (!(await loginAllowed(key))) {
    return Response.json({ error: "rate", message: "Too many tries. Wait a few minutes and try again." }, { status: 429 });
  }
  let pin = "";
  try {
    const body = (await request.json()) as { pin?: unknown };
    pin = String(body.pin ?? "");
  } catch {
    return Response.json({ error: "bad", message: "Enter the PIN." }, { status: 400 });
  }
  if (!pin || pin.length > 64) {
    await recordLoginFail(key);
    return Response.json({ error: "pin", message: "That PIN didn’t work." }, { status: 401 });
  }
  const role = await matchPin(pin);
  if (!role) {
    await recordLoginFail(key);
    return Response.json({ error: "pin", message: "That PIN didn’t work." }, { status: 401 });
  }
  await clearLoginFails(key);
  const token = await issueSession(role);
  return Response.json(
    { ok: true, role },
    { headers: { "set-cookie": sessionCookie(token, request), "cache-control": "no-store" } },
  );
}
