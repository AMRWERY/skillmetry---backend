import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { openDb, run } from "../db";
import { defaultAssignment } from "../lib/assessments";
import { HttpError, parse } from "../lib/http";
import { hashPassword, verifyPassword } from "../lib/password";
import { createSession, endAllSessions, endSession } from "../lib/session";
import { findByEmail, findById, toUser, touch } from "../lib/users";
import { requireSettled, requireUser } from "../middleware/auth";
import { hourlyLimit, loginLimit } from "../middleware/limit";
import { email, loginBody, name, password, registerBody } from "../schemas";

const emailTaken = () => new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists.");

export const authRouter = () => {
  const router = Router();

  router.post("/register", hourlyLimit(100), async (req, res) => {
    const body = parse(registerBody, req.body);
    if (body.email === config.adminEmail || (await findByEmail(body.email))) throw emailTaken();
    const id = randomUUID();
    try {
      const now = new Date().toISOString();
      const account = {
        sql: `INSERT INTO users (id, name, email, password_hash, role, created_at, last_active_at)
          VALUES (?, ?, ?, ?, 'trainee', ?, ?)`,
        args: [id, body.name, body.email, await hashPassword(body.password), now, now],
      };
      // One batch, so a failure cannot leave an account without its first assessment.
      await (await openDb()).batch([account, ...(await defaultAssignment(id))], "write");
    } catch (error) {
      // Two registrations for the same address at once.
      if (String(error).includes("UNIQUE")) throw emailTaken();
      throw error;
    }
    await createSession(res, id, "candidate");
    res.status(201).json({ user: toUser((await findById(id))!) });
  });

  router.post("/login", ...loginLimit(), async (req, res) => {
    const body = parse(loginBody, req.body);
    const user = await findByEmail(body.email);
    const ok = await verifyPassword(body.password, user?.password_hash);
    if (!user || !ok || user.role !== "trainee") {
      throw new HttpError(401, "INVALID_CREDENTIALS", "The email or password is not correct.");
    }
    await createSession(res, user.id, "candidate");
    res.json({ user: toUser(user) });
  });

  router.get("/me", requireUser("candidate"), (req, res) => {
    res.json({ user: toUser(req.user!) });
  });

  router.post("/logout", async (req, res) => {
    await endSession(req, res, "candidate");
    res.status(204).end();
  });

  router.get("/profile", requireUser("candidate"), requireSettled, (req, res) => {
    const { cohort, created_at } = req.user!;
    // Never the admin's note: this answer goes to the candidate.
    res.json({ profile: { cohort, startedOn: created_at.slice(0, 10) } });
  });

  router.patch("/me", requireUser("candidate"), requireSettled, async (req, res) => {
    const body = parse(z.object({ name }), req.body);
    await run("UPDATE users SET name = ? WHERE id = ?", [body.name, req.user!.id]);
    res.json({ user: toUser((await findById(req.user!.id))!) });
  });

  /** Only for replacing the temporary password the admin set. */
  router.post("/password", requireUser("candidate"), async (req, res) => {
    const user = req.user!;
    if (!user.must_change_password) throw new HttpError(403, "FORBIDDEN", "No password change is required.");
    const body = parse(z.object({ password }), req.body);
    if (await verifyPassword(body.password, user.password_hash)) {
      const message = "Choose a password different from the temporary one.";
      throw new HttpError(400, "PASSWORD_UNCHANGED", message, { password: message });
    }
    await run("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?", [
      await hashPassword(body.password),
      user.id,
    ]);
    await endAllSessions(user.id);
    await createSession(res, user.id, "candidate");
    res.json({ user: toUser((await findById(user.id))!) });
  });

  /** Always answers the same, so it cannot be used to find out which emails are registered. */
  router.post("/password-requests", hourlyLimit(30), async (req, res) => {
    const body = parse(z.object({ email }), req.body);
    await run(
      `INSERT OR IGNORE INTO password_requests (id, user_id, created_at)
       SELECT ?, id, ? FROM users WHERE email = ? AND role = 'trainee'`,
      [randomUUID(), new Date().toISOString(), body.email],
    );
    res.status(202).json({});
  });

  return router;
};
