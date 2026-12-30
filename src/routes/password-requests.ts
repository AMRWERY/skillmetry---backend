import { Router } from "express";
import { z } from "zod";
import { all, openDb, run } from "../db";
import { HttpError, parse } from "../lib/http";
import { hashPassword } from "../lib/password";
import { requireUser } from "../middleware/auth";
import { password } from "../schemas";

const handled = () => new HttpError(404, "NOT_FOUND", "This request was already handled.");

/** The admin side of password reset. Candidates file requests through /auth/password-requests. */
export const passwordRequestsRouter = () => {
  const router = Router();
  router.use(requireUser("admin"));

  router.get("/", async (_req, res) => {
    const requests = await all(
      `SELECT r.id, u.name, u.email, r.created_at AS createdAt
       FROM password_requests r JOIN users u ON u.id = r.user_id ORDER BY r.created_at`,
    );
    res.json({ requests });
  });

  router.post("/:id/reset", async (req, res) => {
    const body = parse(z.object({ password }), req.body);
    const hash = await hashPassword(body.password);
    const id = String(req.params.id);
    const owner = "(SELECT user_id FROM password_requests WHERE id = ?)";
    // One transaction, so a double click cannot apply a second password.
    const [updated] = await (await openDb()).batch(
      [
        { sql: `UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ${owner}`, args: [hash, id] },
        { sql: `DELETE FROM sessions WHERE user_id = ${owner}`, args: [id] },
        { sql: "DELETE FROM password_requests WHERE id = ?", args: [id] },
      ],
      "write",
    );
    if (!updated?.rowsAffected) throw handled();
    res.status(204).end();
  });

  router.delete("/:id", async (req, res) => {
    const result = await run("DELETE FROM password_requests WHERE id = ?", [String(req.params.id)]);
    if (!result.rowsAffected) throw handled();
    res.status(204).end();
  });

  return router;
};
