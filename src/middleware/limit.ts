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

const signInFailures = (max: number, key: (address: string, email: string) => string) =>
  limit({
    windowMs: 15 * 60 * 1000,
    limit: max,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => key(ipKeyGenerator(req.ip ?? ""), String(req.body?.email ?? "").trim().toLowerCase()),
  });

/**
 * Counts failed sign-ins only: a tight limit per email and address, and a wide one per email alone,
 * so changing address does not allow endless guessing.
 */
export const loginLimit = (): [RequestHandler, RequestHandler] => [
  signInFailures(5, (address, email) => `${address}|${email}`),
  signInFailures(50, (_address, email) => email),
];

/** Requests per address per hour. A form sent back for correction does not count. */
export const hourlyLimit = (max: number) =>
  limit({
    windowMs: 60 * 60 * 1000,
    limit: max,
    skipSuccessfulRequests: true,
    requestWasSuccessful: (_req, res) => res.statusCode === 400,
  });
