import type { RequestHandler } from "express";
import { config } from "../config";
import { HttpError } from "../lib/http";

const safe = new Set(["GET", "HEAD", "OPTIONS"]);

/** CSRF guard: a browser always sends Origin on writes, so anything else is refused. */
export const originCheck: RequestHandler = (req, _res, next) => {
  if (safe.has(req.method) || config.origins.includes(req.headers.origin ?? "")) return next();
  next(new HttpError(403, "FORBIDDEN", "This origin is not allowed."));
};
