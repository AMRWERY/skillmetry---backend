import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi, type Call } from "./helpers";

const origin = "http://localhost:3001";
const account = { name: "Nadia M", email: "nadia@example.com", password: "Passw0rd!123" };

let api: Awaited<ReturnType<typeof startApi>>;
let admin: Call;
let candidate: Call;
let id: string;
before(async () => {
  api = await startApi({ ADMIN_PASSWORD: "Admin#Test-2026" });
  const { ensureAdmin } = await import("../src/db/seed");
  await ensureAdmin();
  admin = api.client();
  await admin("POST", "/admin/auth/login", { origin, body: { email: "admin@code95.com", password: "Admin#Test-2026" } });
  candidate = api.client();
  id = (await candidate("POST", "/auth/register", { body: account })).body.user.id;
});
after(() => api?.stop());

const patch = (body: object, target = id) => admin("PATCH", `/admin/candidates/${target}`, { origin, body });
const detail = async () => (await admin("GET", `/admin/candidates/${id}`)).body.candidate;

test("only the admin reads or changes candidates", async () => {
  for (const call of [api.client(), candidate]) {
    assert.equal((await call("GET", "/admin/candidates")).status, 401);
    assert.equal((await call("GET", `/admin/candidates/${id}`)).status, 401);
    assert.equal((await call("PATCH", `/admin/candidates/${id}`, { origin, body: { cohort: "X" } })).status, 401);
  }
});

test("lists registered candidates, without the admin or anything secret", async () => {
  const { status, body } = await admin("GET", "/admin/candidates");
  assert.equal(status, 200);
  assert.equal(body.candidates.length, 1);
  const [row] = body.candidates;
  assert.deepEqual(Object.keys(row).sort(), ["cohort", "createdAt", "email", "id", "lastActiveAt", "name"]);
  assert.equal(row.email, account.email);
  assert.equal(row.cohort, "");
  assert.ok(Date.parse(row.lastActiveAt));
});

test("the admin sets a cohort and a private note, each on its own", async () => {
  assert.equal((await patch({ cohort: "  Q1-A " })).status, 200);
  const noted = await patch({ note: "Needs help with generics." });
  assert.equal(noted.body.candidate.cohort, "Q1-A");
  assert.equal(noted.body.candidate.note.body, "Needs help with generics.");
  assert.ok(Date.parse(noted.body.candidate.note.updatedAt));
  assert.deepEqual(await detail(), noted.body.candidate);
  assert.equal((await patch({ note: "" })).body.candidate.note, null);
  assert.equal((await detail()).cohort, "Q1-A");
});

test("rejects over-long or empty changes and unknown candidates", async () => {
  assert.equal((await patch({ cohort: "c".repeat(41) })).body.code, "VALIDATION");
  assert.equal((await patch({ note: "n".repeat(2001) })).body.code, "VALIDATION");
  assert.equal((await patch({})).body.code, "VALIDATION");
  assert.equal((await patch({ cohort: "A" }, "nope")).status, 404);
  assert.equal((await admin("GET", "/admin/candidates/nope")).status, 404);
  // The admin account is not a candidate.
  const { user } = (await admin("GET", "/admin/auth/me")).body;
  assert.equal((await patch({ cohort: "A" }, user.id)).status, 404);
});

test("a candidate sees their cohort and start date, never the note", async () => {
  await patch({ cohort: "Q1-B", note: "secret-note" });
  const res = await candidate("GET", "/auth/profile");
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body.profile).sort(), ["cohort", "startedOn"]);
  assert.equal(res.body.profile.cohort, "Q1-B");
  assert.match(res.body.profile.startedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(!JSON.stringify([res.body, (await candidate("GET", "/auth/me")).body]).includes("secret-note"));
  assert.equal((await api.client()("GET", "/auth/profile")).status, 401);
});
