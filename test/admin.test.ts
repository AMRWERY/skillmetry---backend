import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi } from "./helpers";

const credentials = { email: "admin@code95.com", password: "Admin#Test-2026" };
const origin = "http://localhost:3001";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi({ ADMIN_PASSWORD: credentials.password });
  const { ensureAdmin } = await import("../src/db/seed");
  await ensureAdmin();
});
after(() => api?.stop());

test("admin signs in", async () => {
  const call = api.client();
  const res = await call("POST", "/admin/auth/login", { origin, body: credentials });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, "admin@code95.com");
  assert.equal(res.body.user.role, "admin");
  assert.ok(res.headers.getSetCookie().some((c) => c.startsWith("skillmetry_admin=")));
  assert.equal((await call("GET", "/admin/auth/me")).status, 200);
  assert.equal((await call("POST", "/admin/auth/logout", { origin })).status, 204);
  assert.equal((await call("GET", "/admin/auth/me")).status, 401);
});

test("seeding twice keeps one admin", async () => {
  const { ensureAdmin } = await import("../src/db/seed");
  const { get } = await import("../src/db");
  await ensureAdmin();
  assert.equal((await get<{ n: number }>("SELECT count(*) AS n FROM users WHERE role = 'admin'"))!.n, 1);
});

test("a candidate cannot sign in to admin", async () => {
  const body = { email: "cand@example.com", password: "Passw0rd!123" };
  await api.call("POST", "/auth/register", { body: { name: "Cand", ...body } });
  const res = await api.call("POST", "/admin/auth/login", { origin, body });
  assert.equal(res.status, 401);
  assert.equal(res.body.code, "INVALID_CREDENTIALS");
});

test("the admin cannot sign in on the web", async () => {
  assert.equal((await api.call("POST", "/auth/login", { body: credentials })).status, 401);
});

test("a candidate cookie is refused on admin endpoints", async () => {
  const res = await api.call("POST", "/auth/register", {
    body: { name: "Other", email: "other@example.com", password: "Passw0rd!123" },
  });
  const [own = ""] = res.headers.getSetCookie()[0]!.split(";");
  assert.equal((await api.call("GET", "/admin/auth/me", { cookie: own })).status, 401);
  const forged = own.replace("skillmetry_candidate", "skillmetry_admin");
  assert.equal((await api.call("GET", "/admin/auth/me", { cookie: forged })).status, 401);
});

test("changing the admin password ends the admin's sessions", async () => {
  const { setAdminPassword } = await import("../src/db/seed");
  const call = api.client();
  await call("POST", "/admin/auth/login", { origin, body: credentials });
  await setAdminPassword("Another#Pass-2026");
  assert.equal((await call("GET", "/admin/auth/me")).status, 401);
  const res = await api.call("POST", "/admin/auth/login", { origin, body: { ...credentials, password: "Another#Pass-2026" } });
  assert.equal(res.status, 200);
  await assert.rejects(setAdminPassword("short"), /ADMIN_PASSWORD/);
});
