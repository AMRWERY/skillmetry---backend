import type { RequestHandler } from "express";
import { HttpError } from "../lib/http";
import { readSession, type SessionKind } from "../lib/session";
import { touch, type UserRow } from "../lib/users";

declare module "express-serve-static-core" {
  interface Request {
    user?: UserRow;
  }
}

export const requireUser =
  (kind: SessionKind): RequestHandler =>
  async (req, _res, next) => {
    req.user = await readSession(req, kind);
    if (req.user) await touch(req.user);
    next(req.user ? undefined : new HttpError(401, "UNAUTHENTICATED", "Sign in required."));
  };

/** Holds back a candidate on a temporary password. Use after requireUser("candidate"). */
export const requireSettled: RequestHandler = (req, _res, next) =>
  next(req.user?.must_change_password ? new HttpError(403, "PASSWORD_CHANGE_REQUIRED", "Choose a new password first.") : undefined);
