import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { all, get, run } from "../db";
import { canMove, questionIssues, type QuestionStatus } from "../lib/assessment-rules";
import { HttpError, parse } from "../lib/http";
import { requireUser } from "../middleware/auth";
import { questionContent } from "../schemas";

interface Row {
  id: string;
  status: QuestionStatus;
  updatedOn: string;
  content: string;
}

const select = "SELECT id, status, updated_on AS updatedOn, content FROM questions";
const toQuestion = ({ content, ...row }: Row) => ({ ...(JSON.parse(content) as z.infer<typeof questionContent>), ...row });

const status = z.enum(["draft", "inReview", "published", "archived"]);
const saveBody = z.object({ question: questionContent, status });

const find = async (id: string) => {
  const row = await get<Row>(`${select} WHERE id = ?`, [id]);
  if (!row) throw new HttpError(404, "NOT_FOUND", "This question does not exist.");
  return toQuestion(row);
};

const locked = () => new HttpError(409, "LOCKED", "This question can no longer be changed that way.");

/** Refuses unknown skills, and unfinished content that is on its way to being used. */
const check = async (question: z.infer<typeof questionContent>, next: QuestionStatus) => {
  const known = new Set((await all<{ id: string }>("SELECT id FROM skills")).map((skill) => skill.id));
  const issues = next === "inReview" || next === "published" ? questionIssues(question) : [];
  if (question.skills.some((item) => !known.has(item.skillId))) issues.push("skills");
  if (issues.length) {
    const fields = Object.fromEntries(issues.map((issue) => [issue, issue]));
    throw new HttpError(400, "VALIDATION", "This question is not complete.", fields);
  }
};

const today = () => new Date().toISOString().slice(0, 10);

/** The question bank. It holds answer keys, so it is for the admin only. */
export const questionsRouter = () => {
  const router = Router();
  router.use(requireUser("admin"));

  router.get("/", async (_req, res) => {
    const rows = await all<Row>(`${select} ORDER BY updated_on DESC, rowid DESC`);
    res.json({ questions: rows.map(toQuestion) });
  });

  router.post("/", async (req, res) => {
    const body = parse(saveBody, req.body);
    if (body.status !== "draft" && !canMove("draft", body.status)) throw locked();
    await check(body.question, body.status);
    const id = randomUUID();
    await run("INSERT INTO questions (id, status, updated_on, content) VALUES (?, ?, ?, ?)", [
      id,
      body.status,
      today(),
      JSON.stringify(body.question),
    ]);
    res.status(201).json({ question: await find(id) });
  });

  router.put("/:id", async (req, res) => {
    const id = String(req.params.id);
    const body = parse(saveBody, req.body);
    const current = await find(id);
    const editable = current.status === "draft" || current.status === "inReview";
    if (!editable || (body.status !== current.status && !canMove(current.status, body.status))) throw locked();
    await check(body.question, body.status);
    await run("UPDATE questions SET status = ?, updated_on = ?, content = ? WHERE id = ?", [
      body.status,
      today(),
      JSON.stringify(body.question),
      id,
    ]);
    res.json({ question: await find(id) });
  });

  router.post("/:id/status", async (req, res) => {
    const id = String(req.params.id);
    const next = parse(z.object({ status }), req.body).status;
    const current = await find(id);
    if (!canMove(current.status, next)) throw locked();
    if (next === "inReview" || next === "published") await check(current, next);
    await run("UPDATE questions SET status = ?, updated_on = ? WHERE id = ?", [next, today(), id]);
    res.json({ question: await find(id) });
  });

  return router;
};
