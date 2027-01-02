import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi, type Call } from "./helpers";

const origin = "http://localhost:3001";
const question = {
  title: "Refs",
  prompt: "What does ref() return?",
  type: "short",
  code: "",
  codeLanguage: "ts",
  options: [],
  skills: [{ skillId: "composition", weight: 1 }],
  difficulty: "easy",
  points: 5,
  minutes: 2,
  tags: [],
  explanation: "secret-rationale",
  answer: ["secret-answer"],
  requirements: [],
  criteria: [],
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

const questions = async () => (await admin("GET", "/admin/questions")).body.questions as any[];
const docs = async () => (await admin("GET", "/admin/assessments")).body.assessments as any[];
const doc = async (id: string) => (await docs()).find((item) => item.id === id);
const add = (over: object = {}, status = "draft") =>
  admin("POST", "/admin/questions", { origin, body: { question: { ...question, ...over }, status } });
const post = (path: string, body?: object) => admin("POST", `/admin${path}`, { origin, body });
const put = (path: string, body: object) => admin("PUT", `/admin${path}`, { origin, body });
const register = async (email: string) => {
  const call = api.client();
  const res = await call("POST", "/auth/register", { body: { name: "Cand", email, password: "Passw0rd!123" } });
  return { call, id: res.body.user.id as string };
};
const assigned = async (id: string) => (await admin("GET", `/admin/candidates/${id}/assignments`)).body.assignments as any[];
const content = (name: string, questionIds: string[]) => ({
  name,
  timeLimit: 30,
  randomise: false,
  sections: [{ id: "s1", title: "One", instructions: "", questionIds }],
});

test("starts with the sample questions and assessments, one of them the default", async () => {
  const bank = await questions();
  assert.ok(bank.length >= 12);
  assert.ok(bank.some((item) => item.id === "q-hydration" && item.status === "inReview"));
  const onboarding = await doc("onboarding");
  assert.equal(onboarding.isDefault, true);
  assert.ok(onboarding.versions[0].publishedOn);
  for (const id of onboarding.versions[0].content.sections.flatMap((s: any) => s.questionIds))
    assert.ok(bank.some((item) => item.id === id && item.status === "published"), id);
});

test("candidates cannot reach the bank or assessments", async () => {
  const { call } = await register("outsider@example.com");
  for (const caller of [call, api.client()]) {
    assert.equal((await caller("GET", "/admin/questions")).status, 401);
    assert.equal((await caller("GET", "/admin/assessments")).status, 401);
  }
});

test("a question moves from draft to published and is then locked", async () => {
  const created = (await add({ prompt: "" })).body.question;
  assert.equal(created.status, "draft");
  const path = `/questions/${created.id}`;
  assert.equal((await post(`${path}/status`, { status: "published" })).status, 400);
  assert.equal((await put(path, { question, status: "draft" })).status, 200);
  assert.equal((await post(`${path}/status`, { status: "published" })).body.question.status, "published");
  assert.equal((await put(path, { question, status: "draft" })).status, 409);
  assert.equal((await post(`${path}/status`, { status: "draft" })).status, 409);
  assert.equal((await post(`${path}/status`, { status: "archived" })).body.question.status, "archived");
  assert.equal((await put("/questions/nope", { question, status: "draft" })).status, 404);
});

test("refuses broken questions", async () => {
  assert.equal((await add({ points: 0 })).body.code, "VALIDATION");
  assert.equal((await add({ title: " " })).body.code, "VALIDATION");
  assert.equal((await add({ skills: [{ skillId: "no-such", weight: 1 }] })).body.code, "VALIDATION");
  assert.equal((await add({ type: "single", options: [], answer: [] }, "published")).body.code, "VALIDATION");
});

test("publishing freezes a version; a new draft leaves it unchanged", async () => {
  const id = (await post("/assessments")).body.assessment.id;
  assert.equal((await post(`/assessments/${id}/publish`)).status, 400);
  assert.equal((await put(`/assessments/${id}`, { content: content("Mine", ["q-hydration"]) })).status, 200);
  assert.equal((await post(`/assessments/${id}/publish`)).status, 400, "unpublished question");
  await put(`/assessments/${id}`, { content: content("Mine", ["q-truefalse"]) });
  assert.equal((await put(`/assessments/${id}/default`, {})).status, 409, "a draft cannot be the default");
  const published = (await post(`/assessments/${id}/publish`)).body.assessment;
  assert.ok(published.versions[0].publishedOn);
  assert.equal((await put(`/assessments/${id}`, { content: content("Changed", ["q-multiple"]) })).status, 409);
  const drafted = (await post(`/assessments/${id}/drafts`)).body.assessment;
  assert.equal(drafted.versions.length, 2);
  await put(`/assessments/${id}`, { content: content("Changed", ["q-multiple"]) });
  assert.equal((await doc(id)).versions[0].content.name, "Mine");
});

test("registration assigns the default assessment, and the admin can change the default", async () => {
  const first = await register("first@example.com");
  const [given] = await assigned(first.id);
  assert.equal(given.assessmentId, "onboarding");
  assert.equal(given.version, 1);
  assert.equal(given.name, "Onboarding Assessment");
  const days = (Date.parse(given.dueOn) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000;
  assert.equal(days, 14);

  const id = (await post("/assessments")).body.assessment.id;
  await put(`/assessments/${id}`, { content: content("New default", ["q-truefalse"]) });
  await post(`/assessments/${id}/publish`);
  assert.equal((await put(`/assessments/${id}/default`, {})).status, 200);
  assert.equal((await doc("onboarding")).isDefault, false);
  const second = await register("second@example.com");
  assert.equal((await assigned(second.id))[0].assessmentId, id);
});

test("the admin assigns a published assessment with a due date, once", async () => {
  const { id } = await register("manual@example.com");
  const path = `/candidates/${id}/assignments`;
  const dueOn = "2999-01-01";
  assert.equal((await post(path, { assessmentId: "foundations-check", dueOn })).status, 409, "draft");
  assert.equal((await post(path, { assessmentId: "onboarding", dueOn: "2000-01-01" })).body.code, "VALIDATION");
  assert.equal((await post(path, { assessmentId: "nope", dueOn })).status, 404);
  const before = await assigned(id);
  const other = before.some((a) => a.assessmentId === "onboarding") ? undefined : "onboarding";
  assert.ok(other, "the default changed in the previous test");
  assert.equal((await post(path, { assessmentId: other, dueOn })).status, 201);
  assert.equal((await post(path, { assessmentId: other, dueOn })).status, 409, "already assigned");
  assert.equal((await assigned(id)).length, 2);
});
