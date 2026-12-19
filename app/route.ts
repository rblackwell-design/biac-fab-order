import { readFile } from "node:fs/promises";
import path from "node:path";
import { pinsConfigured, readSession } from "@/lib/auth";

export const runtime = "nodejs";

async function htmlFile(name: string): Promise<string> {
  return readFile(path.join(process.cwd(), "server", name), "utf8");
}

export async function GET(request: Request) {
  const configured = await pinsConfigured();
  const session = configured ? await readSession(request) : null;
  const html = await htmlFile(session ? "app.html" : "lock.html");
  const body = configured
    ? html
    : html.replace("<!--LOCKMSG-->", "This app is locked until the shop PINs are configured.");
  return new Response(body, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
