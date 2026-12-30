import type { RequestHandler } from "express";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";
import { HttpError } from "../lib/http";

const limit = (options: Partial<Options>): RequestHandler =>
  rateLimit({
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new HttpError(429, "RATE_LIMITED", "Too many attempts. Try again later.")),
    ...options,
  });

/** Counts failed sign-ins only, per email and address. */
export const loginLimit = () =>
  limit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? "")}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
  });

export const hourlyLimit = (max: number) => limit({ windowMs: 60 * 60 * 1000, limit: max });
