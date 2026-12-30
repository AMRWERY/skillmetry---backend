import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi();
});
after(() => api?.stop());

const password = "Passw0rd!123";
const register = (email: string, call = api.client(), name = "Sara") =>
  call("POST", "/auth/register", { body: { name, email, password } });
const sessionCookie = (headers: Headers) => headers.getSetCookie().find((c) => c.startsWith("skillmetry_candidate="))!;

test("register signs the candidate in", async () => {
  const call = api.client();
  const res = await register("one@example.com", call);
  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, "trainee");
  assert.equal(res.body.user.mustChangePassword, false);
  assert.match(sessionCookie(res.headers), /HttpOnly/);
  assert.match(sessionCookie(res.headers), /SameSite=Lax/);
  assert.equal("password_hash" in res.body.user, false);
  const me = await call("GET", "/auth/me");
  assert.equal(me.body.user.email, "one@example.com");
});

test("the password and session token are not stored as text", async () => {
  const { get } = await import("../src/db");
  const res = await register("two@example.com");
  const token = sessionCookie(res.headers).split(";")[0]!.split("=")[1]!;
  const user = await get<{ password_hash: string }>("SELECT password_hash FROM users WHERE email = 'two@example.com'");
  assert.notEqual(user!.password_hash, password);
  assert.equal(await get("SELECT 1 FROM sessions WHERE token_hash = ?", [token]), undefined);
});

test("email ignores case and spaces", async () => {
  const res = await register("  Sara@Example.com ");
  assert.equal(res.body.user.email, "sara@example.com");
  const login = await api.client()("POST", "/auth/login", { body: { email: "SARA@example.com", password } });
  assert.equal(login.status, 200);
  const again = await register("sara@EXAMPLE.com");
  assert.equal(again.status, 409);
  assert.equal(again.body.code, "EMAIL_TAKEN");
});

test("the admin address cannot be registered", async () => {
  const res = await register("Admin@Code95.com");
  assert.equal(res.status, 409);
  assert.equal(res.body.code, "EMAIL_TAKEN");
});

test("bad input", async () => {
  const res = await api.call("POST", "/auth/register", { body: { name: "A", email: "x@y", password: "1234567" } });
  assert.equal(res.status, 400);
  assert.ok(res.body.fieldErrors.name && res.body.fieldErrors.email && res.body.fieldErrors.password);
});

test("a password over 72 bytes is refused", async () => {
  const res = await api.call("POST", "/auth/register", {
    body: { name: "Sara", email: "long@example.com", password: "م".repeat(37) },
  });
  assert.equal(res.status, 400);
  assert.ok(res.body.fieldErrors.password);
});

test("wrong password and unknown email look the same", async () => {
  await register("three@example.com");
  const wrong = await api.call("POST", "/auth/login", { body: { email: "three@example.com", password: "nope-nope" } });
  const unknown = await api.call("POST", "/auth/login", { body: { email: "ghost@example.com", password: "nope-nope" } });
  assert.deepEqual([wrong.status, unknown.status], [401, 401]);
  assert.equal(wrong.body.code, "INVALID_CREDENTIALS");
  assert.equal(wrong.body.message, unknown.body.message);
});

test("logout ends the session", async () => {
  const call = api.client();
  const res = await register("four@example.com", call);
  const old = sessionCookie(res.headers).split(";")[0]!;
  assert.equal((await call("POST", "/auth/logout")).status, 204);
  assert.equal((await api.call("GET", "/auth/me", { cookie: old })).status, 401);
});

test("an expired session is signed out", async () => {
  const { run } = await import("../src/db");
  const call = api.client();
  await register("five@example.com", call);
  await run("UPDATE sessions SET expires_at = 0 WHERE user_id = (SELECT id FROM users WHERE email = 'five@example.com')");
  const me = await call("GET", "/auth/me");
  assert.equal(me.status, 401);
  assert.equal(me.body.code, "UNAUTHENTICATED");
});

test("repeated failures are limited per email and IP", async () => {
  const attempt = (ip: string) =>
    api.call("POST", "/auth/login", { ip, body: { email: "six@example.com", password: "nope-nope" } });
  for (let i = 0; i < 5; i++) assert.equal((await attempt("10.9.9.9")).status, 401);
  const blocked = await attempt("10.9.9.9");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.code, "RATE_LIMITED");
  assert.equal((await attempt("10.9.9.10")).status, 401);
});

test("failures are limited per email even when the address keeps changing", async () => {
  const attempt = () => api.call("POST", "/auth/login", { body: { email: "seven@example.com", password: "nope-nope" } });
  for (let i = 0; i < 50; i++) assert.equal((await attempt()).status, 401);
  assert.equal((await attempt()).status, 429);
});

test("a whole class can register from one office, and rejected forms do not count", async () => {
  const ip = "10.20.20.20";
  const send = (body: unknown) => api.call("POST", "/auth/register", { ip, body });
  for (let i = 0; i < 100; i++) assert.equal((await send({})).status, 400);
  for (let i = 0; i < 12; i++) {
    assert.equal((await send({ name: "Class", email: `class${i}@example.com`, password })).status, 201);
  }
});
