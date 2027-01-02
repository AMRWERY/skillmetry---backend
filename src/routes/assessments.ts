import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { all, openDb, run } from "../db";
import { assessmentIssues } from "../lib/assessment-rules";
import { findAssessment, latestPublished, selectAssessments, toAssessment, type Version } from "../lib/assessments";
import { HttpError, parse } from "../lib/http";
import { requireUser } from "../middleware/auth";
import { assessmentContent } from "../schemas";

const save = (id: string, versions: Version[]) =>
  run("UPDATE assessments SET versions = ? WHERE id = ?", [JSON.stringify(versions), id]);

const published = () => new HttpError(409, "LOCKED", "A published version cannot be changed. Start a new draft.");

export const assessmentsRouter = () => {
  const router = Router();
  router.use(requireUser("admin"));

  router.get("/", async (_req, res) => {
    const rows = await all<Parameters<typeof toAssessment>[0]>(`${selectAssessments} ORDER BY created_at, rowid`);
    res.json({ assessments: rows.map(toAssessment) });
  });

  router.post("/", async (_req, res) => {
    const id = randomUUID();
    const versions = [{ number: 1, content: { name: "", sections: [], timeLimit: 30, randomise: false } }];
    await run("INSERT INTO assessments (id, versions, created_at) VALUES (?, ?, ?)", [
      id,
      JSON.stringify(versions),
      new Date().toISOString(),
    ]);
    res.status(201).json({ assessment: await findAssessment(id) });
  });

  router.put("/:id", async (req, res) => {
    const id = String(req.params.id);
    const { content } = parse(z.object({ content: assessmentContent }), req.body);
    const { versions } = await findAssessment(id);
    const latest = versions.at(-1)!;
    if (latest.publishedOn) throw published();
    latest.content = content;
    await save(id, versions);
    res.json({ assessment: await findAssessment(id) });
  });

  router.post("/:id/publish", async (req, res) => {
    const id = String(req.params.id);
    const { versions } = await findAssessment(id);
    const latest = versions.at(-1)!;
    if (latest.publishedOn) throw published();
    const ready = await all<{ id: string }>("SELECT id FROM questions WHERE status = 'published'");
    const issues = assessmentIssues(latest.content, new Set(ready.map((question) => question.id)));
    if (issues.length) {
      const fields = Object.fromEntries(issues.map((issue) => [issue, issue]));
      throw new HttpError(400, "VALIDATION", "This assessment is not ready.", fields);
    }
    latest.publishedOn = new Date().toISOString().slice(0, 10);
    await save(id, versions);
    res.json({ assessment: await findAssessment(id) });
  });

  router.post("/:id/drafts", async (req, res) => {
    const id = String(req.params.id);
    const { versions } = await findAssessment(id);
    const latest = versions.at(-1)!;
    // Already a draft: nothing to add.
    if (latest.publishedOn) await save(id, [...versions, { number: latest.number + 1, content: latest.content }]);
    res.json({ assessment: await findAssessment(id) });
  });

  router.put("/:id/default", async (req, res) => {
    const id = String(req.params.id);
    if (!latestPublished(await findAssessment(id))) {
      throw new HttpError(409, "NOT_PUBLISHED", "Publish this assessment first.");
    }
    await (await openDb()).batch(
      [
        "UPDATE assessments SET is_default = 0 WHERE is_default = 1",
        { sql: "UPDATE assessments SET is_default = 1 WHERE id = ?", args: [id] },
      ],
      "write",
    );
    res.json({ assessment: await findAssessment(id) });
  });

  return router;
};
