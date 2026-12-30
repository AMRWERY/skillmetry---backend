import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const start = (port: number) => {
  const dir = mkdtempSync(join(tmpdir(), "skillmetry-server-"));
  const env = { ...process.env, PORT: String(port), HOST: "", DB_URL: "", DB_PATH: join(dir, "s.db"), ADMIN_PASSWORD: "Admin#Test-2026" };
  const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], { env });
  let output = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (output += data));
  const exit = new Promise<number | null>((resolve) => child.on("exit", resolve));
  return { child, exit, output: () => output };
};

const listening = () =>
  new Promise<{ port: number; close: () => void }>((resolve) => {
    const server = createServer().listen(0, "127.0.0.1", () =>
      resolve({ port: (server.address() as AddressInfo).port, close: () => server.close() }),
    );
  });

test("a taken port is a failed start", { timeout: 20000 }, async () => {
  const taken = await listening();
  const server = start(taken.port);
  const timer = new Promise<string>((resolve) => setTimeout(resolve, 10000, "still running").unref());
  const code = await Promise.race([server.exit, timer]);
  server.child.kill();
  taken.close();
  assert.notEqual(code, "still running");
  assert.notEqual(code, 0);
  assert.doesNotMatch(server.output(), /listening on/);
});

test("the API is reachable from this machine only", { timeout: 20000 }, async () => {
  const free = await listening();
  free.close();
  const server = start(free.port);
  for (let i = 0; i < 100 && !server.output().includes("listening on"); i++) await new Promise((r) => setTimeout(r, 100));
  const output = server.output();
  const health = await fetch(`http://127.0.0.1:${free.port}/api/v1/health`);
  server.child.kill();
  await server.exit;
  assert.match(output, new RegExp(`listening on http://127\\.0\\.0\\.1:${free.port}`));
  assert.equal(health.status, 200);
});
