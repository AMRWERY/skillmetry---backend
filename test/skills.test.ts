import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi, type Call } from "./helpers";

const origin = "http://localhost:3001";
const input = {
  name: "Testing Library",
  category: "engineering",
  description: "",
  required: false,
  prerequisiteIds: ["composition"],
  theoryWeight: 40,
  practicalWeight: 60,
  minCoverage: 70,
  active: true,
};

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

const list = async () => (await admin("GET", "/admin/skills")).body.skills as any[];
const find = async (id: string) => (await list()).find((skill) => skill.id === id);
const add = (over: object = {}) => admin("POST", "/admin/skills", { origin, body: { ...input, ...over } });
const edit = async (id: string, over: object) =>
  admin("PUT", `/admin/skills/${id}`, { origin, body: { ...(await find(id)), ...over } });

test("the catalog starts with the sample skills", async () => {
  const skills = await list();
  assert.equal(skills.length, 16);
  for (const id of ["composition", "pinia", "typescript", "nuxtSsr"]) assert.ok(skills.some((s) => s.id === id), id);
  assert.deepEqual((await find("a11y")).prerequisiteIds, ["html"]);
  assert.equal((await find("git")).theoryWeight, 100);
  assert.equal((await find("debugging")).active, false);
});

test("needs the admin", async () => {
  const candidate = api.client();
  await candidate("POST", "/auth/register", { body: { name: "Cand", email: "c@example.com", password: "Passw0rd!123" } });
  for (const call of [api.client(), candidate]) {
    assert.equal((await call("GET", "/admin/skills")).status, 401);
    assert.equal((await call("POST", "/admin/skills", { origin, body: input })).status, 401);
    assert.equal((await call("PUT", "/admin/skills/html", { origin, body: input })).status, 401);
  }
});

test("adds a skill", async () => {
  const res = await add({ id: "chosen-by-client", name: "  Testing Library  " });
  assert.equal(res.status, 201);
  assert.equal(res.body.skill.name, "Testing Library");
  assert.notEqual(res.body.skill.id, "chosen-by-client");
  assert.deepEqual((await list()).at(-1), res.body.skill);
});

test("edits a skill and its prerequisites", async () => {
  const res = await edit("router", { name: "Vue Router 5", prerequisiteIds: ["composition", "typescript"] });
  assert.equal(res.status, 200);
  const router = await find("router");
  assert.equal(router.name, "Vue Router 5");
  assert.deepEqual([...router.prerequisiteIds].sort(), ["composition", "typescript"]);
});

test("names are unique", async () => {
  const res = await add({ name: " PINIA state management " });
  assert.equal(res.status, 400);
  assert.ok(res.body.fieldErrors.duplicate);
  assert.equal((await edit("pinia", {})).status, 200);
});

test("rules", async () => {
  assert.ok((await add({ name: "A", theoryWeight: 50 })).body.fieldErrors.weights);
  assert.ok((await add({ name: "B", minCoverage: 101 })).body.fieldErrors.coverage);
  assert.ok((await add({ name: "  " })).body.fieldErrors.name);
  assert.ok((await add({ name: "C", category: "cooking" })).body.fieldErrors.category);
});

test("bad prerequisites change nothing", async () => {
  assert.ok((await edit("html", { prerequisiteIds: ["a11y"] })).body.fieldErrors.cycle);
  assert.ok((await edit("html", { prerequisiteIds: ["html"] })).body.fieldErrors.cycle);
  assert.ok((await edit("html", { prerequisiteIds: ["nope"] })).body.fieldErrors.prerequisiteIds);
  assert.deepEqual((await find("html")).prerequisiteIds, []);
});

test("unknown id", async () => {
  const res = await admin("PUT", "/admin/skills/nope", { origin, body: input });
  assert.equal(res.status, 404);
  assert.equal(res.body.code, "NOT_FOUND");
});

test("a restart keeps edits", async () => {
  await edit("html", { name: "Semantic HTML" });
  const count = (await list()).length;
  const { closeDb, openDb } = await import("../src/db");
  closeDb();
  await openDb();
  assert.equal((await find("html")).name, "Semantic HTML");
  assert.equal((await list()).length, count);
});
