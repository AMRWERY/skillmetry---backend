import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { startApi, type Call } from "./helpers";

const origin = "http://localhost:3001";
const original = "Passw0rd!123";
const temporary = "Temp#Pass-123";

let api: Awaited<ReturnType<typeof startApi>>;
let admin: Call;
before(async () => {
  api = await startApi({ ADMIN_PASSWORD: "Admin#Test-2026" });
  const { ensureAdmin } = await import("../src/db/seed");
  await ensureAdmin();
  admin = api.client();
  await admin("POST", "/admin/auth/login", { origin, body: { email: "admin@code95.com", password: "Admin#Test-2026" } });
});
after(() => api?.stop());
beforeEach(async () => {
  const { run } = await import("../src/db");
  await run("DELETE FROM password_requests");
});

const candidate = async (email: string) => {
  const call = api.client();
  await call("POST", "/auth/register", { body: { name: "Sara", email, password: original } });
  return call;
};
const ask = (email: string) => api.call("POST", "/auth/password-requests", { body: { email } });
const login = (email: string, password: string, call: Call = api.client()) =>
  call("POST", "/auth/login", { body: { email, password } });
const listed = async () => (await admin("GET", "/admin/password-requests")).body.requests;
const reset = (id: string) =>
  admin("POST", `/admin/password-requests/${id}/reset`, { origin, body: { password: temporary } });
/** A candidate who has asked for a reset and been given the temporary password. */
const resetCandidate = async (email: string) => {
  const call = await candidate(email);
  await ask(email);
  const [request] = await listed();
  await reset(request.id);
  return call;
};

test("a request is listed once", async () => {
  await candidate("sara@example.com");
  assert.equal((await ask("sara@example.com")).status, 202);
  assert.equal((await ask(" SARA@example.com ")).status, 202);
  const requests = await listed();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].name, "Sara");
  assert.equal(requests[0].email, "sara@example.com");
  assert.ok(requests[0].createdAt);
});

test("unknown and admin emails answer the same and are not listed", async () => {
  for (const email of ["ghost@example.com", "admin@code95.com"]) {
    const res = await ask(email);
    assert.equal(res.status, 202);
    assert.deepEqual(res.body, {});
  }
  assert.deepEqual(await listed(), []);
});

test("the list needs the admin", async () => {
  const call = await candidate("list@example.com");
  assert.equal((await api.call("GET", "/admin/password-requests")).status, 401);
  assert.equal((await call("GET", "/admin/password-requests")).status, 401);
});

test("reset signs the candidate out and sets the temporary password", async () => {
  const call = await candidate("out@example.com");
  await ask("out@example.com");
  const [request] = await listed();
  assert.equal((await reset(request.id)).status, 204);
  assert.equal((await call("GET", "/auth/me")).status, 401);
  assert.equal((await login("out@example.com", original)).status, 401);
  const res = await login("out@example.com", temporary);
  assert.equal(res.status, 200);
  assert.equal(res.body.user.mustChangePassword, true);
  assert.deepEqual(await listed(), []);
});

test("a handled request cannot be reused", async () => {
  await candidate("twice@example.com");
  await ask("twice@example.com");
  const [request] = await listed();
  await reset(request.id);
  const again = await admin("POST", `/admin/password-requests/${request.id}/reset`, {
    origin,
    body: { password: "Different#123" },
  });
  assert.equal(again.status, 404);
  assert.equal((await admin("DELETE", `/admin/password-requests/${request.id}`, { origin })).status, 404);
  assert.equal((await login("twice@example.com", temporary)).status, 200);
});

test("a temporary password only allows changing it", async () => {
  await resetCandidate("temp@example.com");
  const call = api.client();
  const other = api.client();
  await login("temp@example.com", temporary, call);
  await login("temp@example.com", temporary, other);

  const blocked = await call("PATCH", "/auth/me", { body: { name: "New Name" } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, "PASSWORD_CHANGE_REQUIRED");

  const same = await call("POST", "/auth/password", { body: { password: temporary } });
  assert.equal(same.status, 400);
  assert.ok(same.body.fieldErrors.password);
  assert.equal(same.body.code, "PASSWORD_UNCHANGED");

  const changed = await call("POST", "/auth/password", { body: { password: "Brand#New-123" } });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.user.mustChangePassword, false);
  assert.equal((await call("PATCH", "/auth/me", { body: { name: "New Name" } })).status, 200);
  assert.equal((await other("GET", "/auth/me")).status, 401);
});

test("no change without a reset", async () => {
  const call = await candidate("normal@example.com");
  const res = await call("POST", "/auth/password", { body: { password: "Brand#New-123" } });
  assert.equal(res.status, 403);
  assert.equal(res.body.code, "FORBIDDEN");
});

test("dismiss removes the request and keeps the password", async () => {
  await candidate("keep@example.com");
  await ask("keep@example.com");
  const [request] = await listed();
  assert.equal((await admin("DELETE", `/admin/password-requests/${request.id}`, { origin })).status, 204);
  assert.deepEqual(await listed(), []);
  assert.equal((await login("keep@example.com", original)).status, 200);
});

test("name change", async () => {
  const call = await candidate("name@example.com");
  const res = await call("PATCH", "/auth/me", { body: { name: "  Sara M  " } });
  assert.equal(res.body.user.name, "Sara M");
  assert.equal((await call("PATCH", "/auth/me", { body: { name: "S" } })).status, 400);
});

test("keeping the temporary password has its own code", async () => {
  await resetCandidate("samecode@example.com");
  const call = api.client();
  await login("samecode@example.com", temporary, call);
  const same = await call("POST", "/auth/password", { body: { password: temporary } });
  assert.equal(same.body.code, "PASSWORD_UNCHANGED");
  const long = await call("POST", "/auth/password", { body: { password: "م".repeat(40) } });
  assert.equal(long.body.code, "VALIDATION");
  assert.ok(long.body.fieldErrors.password);
});
