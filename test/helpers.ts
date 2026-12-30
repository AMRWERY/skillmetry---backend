import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface CallOptions {
  body?: unknown;
  origin?: string;
  ip?: string;
  cookie?: string;
}
export type Call = (method: string, path: string, options?: CallOptions) => Promise<{ status: number; body: any; headers: Headers }>;

let nextIp = 0;
const freshIp = () => `10.${(nextIp >> 8) & 255}.${nextIp++ & 255}.1`;

/** Boots the API on a throwaway database. Env must be set before the app is imported. */
export async function startApi(env: Record<string, string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "skillmetry-api-"));
  Object.assign(process.env, { NODE_ENV: "test", DB_PATH: join(dir, "test.db"), DB_URL: "", ADMIN_PASSWORD: "", ...env });
  const { createApp } = await import("../src/app");
  const db = await import("../src/db");
  await db.openDb();
  const server = await new Promise<Server>((resolve) => {
    const s = createApp().listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/v1`;

  /** A caller with its own cookie jar, like one browser. */
  const client = (): Call => {
    const jar = new Map<string, string>();
    return async (method, path, { body, origin = "http://localhost:3002", ip = freshIp(), cookie } = {}) => {
      const sent = cookie ?? [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
      const res = await fetch(base + path, {
        method,
        headers: {
          origin,
          "x-forwarded-for": ip,
          ...(sent ? { cookie: sent } : {}),
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      for (const header of res.headers.getSetCookie()) {
        const [name = "", value = ""] = header.split(";")[0]!.split("=");
        if (value) jar.set(name, value);
        else jar.delete(name);
      }
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : undefined, headers: res.headers };
    };
  };

  const stop = async () => {
    await new Promise((resolve) => server.close(resolve));
    db.closeDb();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows can keep the file locked for a moment; the OS cleans the temp folder later.
    }
  };

  return { call: client(), client, stop };
}
