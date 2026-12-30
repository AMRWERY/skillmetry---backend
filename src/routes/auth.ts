import { randomUUID } from "node:crypto";
import { Router } from "express";
import { config } from "../config";
import { run } from "../db";
import { HttpError, parse } from "../lib/http";
import { hashPassword, verifyPassword } from "../lib/password";
import { createSession, endSession } from "../lib/session";
import { findByEmail, findById, toUser } from "../lib/users";
import { requireUser } from "../middleware/auth";
import { hourlyLimit, loginLimit } from "../middleware/limit";
import { loginBody, registerBody } from "../schemas";

const emailTaken = () => new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists.");

export const authRouter = () => {
  const router = Router();

  router.post("/register", hourlyLimit(10), async (req, res) => {
    const body = parse(registerBody, req.body);
    if (body.email === config.adminEmail || (await findByEmail(body.email))) throw emailTaken();
    const id = randomUUID();
    try {
      await run(
        "INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'trainee', ?)",
        [id, body.name, body.email, await hashPassword(body.password), new Date().toISOString()],
      );
    } catch (error) {
      // Two registrations for the same address at once.
      if (String(error).includes("UNIQUE")) throw emailTaken();
      throw error;
    }
    await createSession(res, id, "candidate");
    res.status(201).json({ user: toUser((await findById(id))!) });
  });

  router.post("/login", loginLimit(), async (req, res) => {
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

  return router;
};
