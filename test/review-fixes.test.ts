import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startApi } from "./helpers";

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => {
  api = await startApi();
});
after(() => api?.stop());

const account = { name: "Half Way", email: "half@example.com", password: "Passw0rd!123" };

test("registration leaves nothing behind when assigning the default fails", async () => {
  const db = await import("../src/db");
  await db.run("CREATE TRIGGER no_assign BEFORE INSERT ON assignments BEGIN SELECT RAISE(ABORT, 'forced'); END");
  assert.equal((await api.client()("POST", "/auth/register", { body: account })).status, 500);
  await db.run("DROP TRIGGER no_assign");
  const retry = await api.client()("POST", "/auth/register", { body: account });
  assert.equal(retry.status, 201);
  assert.equal((await db.all("SELECT 1 FROM assignments")).length, 1);
});

test("a save based on an outdated assessment is refused", async () => {
  const { findAssessment, saveVersions } = await import("../src/lib/assessments");
  const read = await findAssessment("onboarding");
  await saveVersions(read, [...read.versions, { number: 2, content: read.versions[0]!.content }]);
  await assert.rejects(saveVersions(read, read.versions), { code: "CONFLICT" });
  assert.equal((await findAssessment("onboarding")).versions.length, 2);
});

test("a save based on an outdated question is refused", async () => {
  const { findQuestion, saveQuestion } = await import("../src/lib/questions");
  const read = await findQuestion("q-debug");
  await saveQuestion(read, { ...read.question, title: "First" }, "published");
  await assert.rejects(saveQuestion(read, { ...read.question, title: "Late" }, "draft"), { code: "CONFLICT" });
  const now = await findQuestion("q-debug");
  assert.deepEqual([now.question.title, now.question.status], ["First", "published"]);
});
