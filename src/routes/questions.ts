import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { all, run } from "../db";
import { canMove, questionIssues, type QuestionStatus } from "../lib/assessment-rules";
import { HttpError, parse } from "../lib/http";
import { findQuestion, saveQuestion, selectQuestions, toQuestion, type Row } from "../lib/questions";
import { requireUser } from "../middleware/auth";
import { questionContent } from "../schemas";

const status = z.enum(["draft", "inReview", "published", "archived"]);
const saveBody = z.object({ question: questionContent, status });

const find = async (id: string) => (await findQuestion(id)).question;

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
    const rows = await all<Row>(`${selectQuestions} ORDER BY updated_on DESC, rowid DESC`);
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
    const read = await findQuestion(id);
    const current = read.question;
    const editable = current.status === "draft" || current.status === "inReview";
    if (!editable || (body.status !== current.status && !canMove(current.status, body.status))) throw locked();
    await check(body.question, body.status);
    await saveQuestion(read, body.question, body.status);
    res.json({ question: await find(id) });
  });

  router.post("/:id/status", async (req, res) => {
    const id = String(req.params.id);
    const next = parse(z.object({ status }), req.body).status;
    const read = await findQuestion(id);
    const current = read.question;
    if (!canMove(current.status, next)) throw locked();
    if (next === "inReview" || next === "published") await check(current, next);
    await saveQuestion(read, current, next);
    res.json({ question: await find(id) });
  });

  return router;
};
