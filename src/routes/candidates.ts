import { Router } from "express";
import { all, get, run } from "../db";
import { assign, findAssessment, type Version } from "../lib/assessments";
import { HttpError, parse } from "../lib/http";
import { requireUser } from "../middleware/auth";
import { assignmentBody, candidateBody } from "../schemas";

const columns = `id, name, email, cohort, created_at AS createdAt, last_active_at AS lastActiveAt`;

interface Row {
  id: string;
  name: string;
  email: string;
  cohort: string;
  createdAt: string;
  lastActiveAt: string | null;
}

/** One candidate with the admin's private note. Only ever sent to the admin. */
const find = async (id: string) => {
  const row = await get<Row & { noteBody: string; noteAt: string | null }>(
    `SELECT ${columns}, admin_note AS noteBody, admin_note_at AS noteAt FROM users WHERE id = ? AND role = 'trainee'`,
    [id],
  );
  if (!row) throw new HttpError(404, "NOT_FOUND", "This candidate does not exist.");
  const { noteBody, noteAt, ...candidate } = row;
  return { ...candidate, note: noteBody ? { body: noteBody, updatedAt: noteAt } : null };
};

const assignments = async (userId: string) => {
  const rows = await all<{ id: string; assessmentId: string; version: number; versions: string; dueOn: string; assignedAt: string }>(
    `SELECT a.id, a.assessment_id AS assessmentId, a.version, s.versions, a.due_on AS dueOn, a.assigned_at AS assignedAt
     FROM assignments a JOIN assessments s ON s.id = a.assessment_id WHERE a.user_id = ? ORDER BY a.assigned_at, a.rowid`,
    [userId],
  );
  return rows.map(({ versions, ...row }) => ({
    ...row,
    name: (JSON.parse(versions) as Version[]).find((version) => version.number === row.version)!.content.name,
  }));
};

export const candidatesRouter = () => {
  const router = Router();
  router.use(requireUser("admin"));

  router.get("/", async (_req, res) => {
    const candidates = await all<Row>(`SELECT ${columns} FROM users WHERE role = 'trainee' ORDER BY created_at DESC`);
    res.json({ candidates });
  });

  router.get("/:id", async (req, res) => {
    res.json({ candidate: await find(String(req.params.id)) });
  });

  router.patch("/:id", async (req, res) => {
    const id = String(req.params.id);
    const { cohort, note } = parse(candidateBody, req.body);
    await find(id);
    if (cohort !== undefined) await run("UPDATE users SET cohort = ? WHERE id = ?", [cohort, id]);
    if (note !== undefined) {
      await run("UPDATE users SET admin_note = ?, admin_note_at = ? WHERE id = ?", [note, new Date().toISOString(), id]);
    }
    res.json({ candidate: await find(id) });
  });

  router.get("/:id/assignments", async (req, res) => {
    const { id } = await find(String(req.params.id));
    res.json({ assignments: await assignments(id) });
  });

  router.post("/:id/assignments", async (req, res) => {
    const { id } = await find(String(req.params.id));
    const body = parse(assignmentBody, req.body);
    await assign(id, await findAssessment(body.assessmentId), body.dueOn);
    res.status(201).json({ assignments: await assignments(id) });
  });

  return router;
};
