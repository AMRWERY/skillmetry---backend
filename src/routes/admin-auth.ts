import { Router } from "express";
import { HttpError, parse } from "../lib/http";
import { verifyPassword } from "../lib/password";
import { createSession, endSession } from "../lib/session";
import { findByEmail, toUser } from "../lib/users";
import { requireUser } from "../middleware/auth";
import { loginLimit } from "../middleware/limit";
import { loginBody } from "../schemas";

export const adminAuthRouter = () => {
  const router = Router();

  router.post("/login", ...loginLimit(), async (req, res) => {
    const body = parse(loginBody, req.body);
    const user = await findByEmail(body.email);
    const ok = await verifyPassword(body.password, user?.password_hash);
    if (!user || !ok || user.role !== "admin") {
      throw new HttpError(401, "INVALID_CREDENTIALS", "The email or password is not correct.");
    }
    await createSession(res, user.id, "admin");
    res.json({ user: toUser(user) });
  });

  router.get("/me", requireUser("admin"), (req, res) => {
    res.json({ user: toUser(req.user!) });
  });

  router.post("/logout", async (req, res) => {
    await endSession(req, res, "admin");
    res.status(204).end();
  });

  return router;
};
