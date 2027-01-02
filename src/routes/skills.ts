import { randomUUID } from "node:crypto";
import type { Transaction } from "@libsql/client";
import { Router } from "express";
import { z } from "zod";
import { openDb } from "../db";
import { HttpError, parse } from "../lib/http";
import { categories, skillIssues, type Skill } from "../lib/skill-rules";
import { requireUser } from "../middleware/auth";

const body = z.object({
  name: z.string().trim().max(80),
  category: z.enum(categories),
  description: z.string().trim().max(300),
  required: z.boolean(),
  prerequisiteIds: z.array(z.string().max(100)).max(200),
  theoryWeight: z.number(),
  practicalWeight: z.number(),
  minCoverage: z.number(),
  active: z.boolean(),
});

const readAll = async (db: Pick<Transaction, "execute">): Promise<Skill[]> => {
  const skills = await db.execute("SELECT * FROM skills ORDER BY rowid");
  const links = await db.execute("SELECT skill_id, prerequisite_id FROM skill_prerequisites ORDER BY rowid");
  return skills.rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    category: String(row.category) as Skill["category"],
    description: String(row.description),
    required: row.required === 1,
    prerequisiteIds: links.rows.filter((link) => link.skill_id === row.id).map((link) => String(link.prerequisite_id)),
    theoryWeight: Number(row.theory_weight),
    practicalWeight: Number(row.practical_weight),
    minCoverage: Number(row.min_coverage),
    active: row.active === 1,
  }));
};

/** Checks the rules and writes in one transaction, so nothing changes between the two. */
const save = async (id: string | undefined, input: z.infer<typeof body>) => {
  const transaction = await (await openDb()).transaction("write");
  try {
    const all = await readAll(transaction);
    if (id && !all.some((item) => item.id === id)) throw new HttpError(404, "NOT_FOUND", "There is no such skill.");
    const skill: Skill = { ...input, id: id ?? randomUUID(), prerequisiteIds: [...new Set(input.prerequisiteIds)] };
    const issues = skillIssues(skill, all);
    if (issues.length) {
      const fieldErrors = Object.fromEntries(issues.map((issue) => [issue, issue]));
      throw new HttpError(400, "VALIDATION", "Some fields are not valid.", fieldErrors);
    }
    const values = [
      skill.name,
      skill.category,
      skill.description,
      Number(skill.required),
      skill.theoryWeight,
      skill.practicalWeight,
      skill.minCoverage,
      Number(skill.active),
      skill.id,
    ];
    await transaction.execute({
      sql: id
        ? `UPDATE skills SET name = ?, category = ?, description = ?, required = ?, theory_weight = ?,
           practical_weight = ?, min_coverage = ?, active = ? WHERE id = ?`
        : `INSERT INTO skills (name, category, description, required, theory_weight, practical_weight,
           min_coverage, active, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: values,
    });
    await transaction.execute({ sql: "DELETE FROM skill_prerequisites WHERE skill_id = ?", args: [skill.id] });
    for (const prerequisite of skill.prerequisiteIds) {
      await transaction.execute({
        sql: "INSERT INTO skill_prerequisites (skill_id, prerequisite_id) VALUES (?, ?)",
        args: [skill.id, prerequisite],
      });
    }
    await transaction.commit();
    return skill;
  } finally {
    transaction.close();
  }
};

export const skillsRouter = () => {
  const router = Router();
  router.use(requireUser("admin"));

  router.get("/", async (_req, res) => {
    res.json({ skills: await readAll(await openDb()) });
  });

  router.post("/", async (req, res) => {
    res.status(201).json({ skill: await save(undefined, parse(body, req.body)) });
  });

  router.put("/:id", async (req, res) => {
    res.json({ skill: await save(String(req.params.id), parse(body, req.body)) });
  });

  return router;
};
