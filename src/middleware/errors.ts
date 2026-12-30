import type { ErrorRequestHandler, RequestHandler } from "express";
import { HttpError } from "../lib/http";

export const notFound: RequestHandler = (_req, _res, next) => next(new HttpError(404, "NOT_FOUND", "Not found."));

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  const { requestId } = res.locals;
  if (err instanceof HttpError) {
    res.status(err.status).json({ code: err.code, message: err.message, fieldErrors: err.fieldErrors, requestId });
    return;
  }
  // body-parser errors (malformed JSON, too large) carry their own status.
  const status = typeof err?.status === "number" && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(requestId, err);
  res.status(status).json({
    code: status === 500 ? "INTERNAL" : "VALIDATION",
    message: status === 500 ? "Something went wrong." : "The request could not be read.",
    requestId,
  });
};
