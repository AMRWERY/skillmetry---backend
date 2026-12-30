import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi();
});
after(() => api?.stop());

test("health reports the database", async () => {
  const res = await api.call("GET", "/health");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
});

test("unknown route", async () => {
  const res = await api.call("GET", "/nope");
  assert.equal(res.status, 404);
  assert.equal(res.body.code, "NOT_FOUND");
  assert.equal(typeof res.body.requestId, "string");
});

test("writes from another origin are refused", async () => {
  const res = await api.call("POST", "/health", { origin: "http://evil.example" });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, "FORBIDDEN");
});

test("the database allows one admin only", async () => {
  const { run } = await import("../src/db");
  const insert = (id: string, email: string, role: string) =>
    run("INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, 'N', ?, 'h', ?, 'now')", [id, email, role]);
  await insert("1", "admin@code95.com", "admin");
  await assert.rejects(insert("2", "admin@code95.com", "admin"));
  await assert.rejects(insert("3", "other@code95.com", "admin"));
  await assert.rejects(insert("4", "Upper@example.com", "trainee"));
  await run("DELETE FROM users");
  await assert.rejects(insert("5", "admin@code95.com", "trainee"));
});
