import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { sql } from "./db";

export type Role = "crew" | "owner";

export type Session = {
  role: Role;
  exp: number;
};

const COOKIE = "biac_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 30;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 8;

const published = () => (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";

type PinCache = { shop: string; owner: string };

async function localPins(): Promise<PinCache> {
  const cache = globalThis as unknown as { localPins?: PinCache };
  if (cache.localPins) return cache.localPins;
  try {
    const raw = JSON.parse(await readFile(".local-pins", "utf8")) as PinCache;
    if (raw.shop && raw.owner) {
      cache.localPins = raw;
      return raw;
    }
  } catch {
    /* first local boot */
  }
  const generated = {
    shop: String(100000 + Math.floor(Math.random() * 900000)),
    owner: String(100000 + Math.floor(Math.random() * 900000)),
  };
  await writeFile(".local-pins", JSON.stringify(generated), { mode: 0o600 });
  cache.localPins = generated;
  console.log("Local test PINs written to .local-pins (not used when published).");
  return generated;
}

export async function shopPin(): Promise<string> {
  const fromEnv = process.env.SHOP_PIN?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (published()) return "";
  return (await localPins()).shop;
}

export async function ownerPin(): Promise<string> {
  const fromEnv = process.env.OWNER_PIN?.trim() ?? "";
  if (fromEnv) return fromEnv;
  if (published()) return "";
  return (await localPins()).owner;
}

export async function pinsConfigured(): Promise<boolean> {
  return Boolean((await shopPin()) && (await ownerPin()));
}

async function sessionSecret(): Promise<string> {
  const rows = await sql<{ v: string }>("select v from app_kv where k = $1", ["session_secret"]);
  if (rows[0]?.v) return rows[0].v;
  const secret = randomBytes(32).toString("hex");
  await sql("insert into app_kv (k, v) values ($1, $2) on conflict (k) do nothing", ["session_secret", secret]);
  const again = await sql<{ v: string }>("select v from app_kv where k = $1", ["session_secret"]);
  return again[0]?.v || secret;
}

function b64url(buf: Buffer | string): string {
  const b = typeof buf === "string" ? Buffer.from(buf) : buf;
  return b.toString("base64url");
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const aa = createHmac("sha256", "biac-pin").update(a).digest();
  const bb = createHmac("sha256", "biac-pin").update(b).digest();
  return timingSafeEqual(aa, bb);
}

export async function issueSession(role: Role): Promise<string> {
  const secret = await sessionSecret();
  const payload = b64url(JSON.stringify({ role, exp: Date.now() + MAX_AGE_SEC * 1000 } satisfies Session));
  return `${payload}.${sign(secret, payload)}`;
}

export async function readSession(request: Request): Promise<Session | null> {
  const cookie = request.headers.get("cookie") || "";
  const match = cookie.match(/(?:^|;\s*)biac_session=([^;]+)/);
  if (!match) return null;
  const token = decodeURIComponent(match[1]);
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const secret = await sessionSecret();
  if (!safeEqual(sig, sign(secret, payload))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    if (data.role !== "crew" && data.role !== "owner") return null;
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

export function sessionCookie(token: string, request: Request): string {
  const proto = request.headers.get("x-forwarded-proto") || "";
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SEC}${secure ? "; Secure" : ""}`;
}

export function clearCookie(request: Request): string {
  const proto = request.headers.get("x-forwarded-proto") || "";
  const secure = proto === "https" || new URL(request.url).protocol === "https:";
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

export function clientKey(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  return ip.slice(0, 80);
}

export async function loginAllowed(key: string): Promise<boolean> {
  const rows = await sql<{ fails: number; window_start: string | number }>(
    "select fails, window_start from login_guard where id = $1",
    [key],
  );
  const row = rows[0];
  if (!row) return true;
  const start = Number(row.window_start);
  if (Date.now() - start > WINDOW_MS) return true;
  return Number(row.fails) < MAX_FAILS;
}

export async function recordLoginFail(key: string): Promise<void> {
  const now = Date.now();
  const rows = await sql<{ fails: number; window_start: string | number }>(
    "select fails, window_start from login_guard where id = $1",
    [key],
  );
  const row = rows[0];
  if (!row || now - Number(row.window_start) > WINDOW_MS) {
    await sql(
      "insert into login_guard (id, fails, window_start) values ($1, 1, $2) on conflict (id) do update set fails = 1, window_start = $2",
      [key, now],
    );
    return;
  }
  await sql("update login_guard set fails = fails + 1 where id = $1", [key]);
}

export async function clearLoginFails(key: string): Promise<void> {
  await sql("delete from login_guard where id = $1", [key]);
}

export async function matchPin(pin: string): Promise<Role | null> {
  const shop = await shopPin();
  const owner = await ownerPin();
  if (!shop || !owner) return null;
  const given = pin.trim();
  const ownerHit = safeEqual(given, owner);
  const shopHit = safeEqual(given, shop);
  if (ownerHit) return "owner";
  if (shopHit) return "crew";
  return null;
}

export function rejectCrossSite(request: Request): Response | null {
  if (request.method === "GET" || request.method === "HEAD") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) return Response.json({ error: "forbidden" }, { status: 403 });
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return Response.json({ error: "forbidden" }, { status: 403 });
  return null;
}

export async function requireSession(request: Request): Promise<Session | Response> {
  const session = await readSession(request);
  if (!session) return Response.json({ error: "signin" }, { status: 401 });
  return session;
}

export async function requireOwner(request: Request): Promise<Session | Response> {
  const session = await requireSession(request);
  if (session instanceof Response) return session;
  if (session.role !== "owner") return Response.json({ error: "owner" }, { status: 403 });
  return session;
}

export async function ensureDataDir(): Promise<void> {
  await mkdir(".pglite", { recursive: true }).catch(() => undefined);
}
