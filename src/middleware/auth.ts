import type { RequestHandler } from "express";
import { HttpError } from "../lib/http";
import { readSession, type SessionKind } from "../lib/session";
import type { UserRow } from "../lib/users";

declare module "express-serve-static-core" {
  interface Request {
    user?: UserRow;
  }
}

export const requireUser =
  (kind: SessionKind): RequestHandler =>
  async (req, _res, next) => {
    req.user = await readSession(req, kind);
    next(req.user ? undefined : new HttpError(401, "UNAUTHENTICATED", "Sign in required."));
  };
