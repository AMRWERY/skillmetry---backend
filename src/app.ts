import cookieParser from "cookie-parser";
import express, { Router } from "express";
import helmet from "helmet";
import { config } from "./config";
import { run } from "./db";
import { errorHandler, notFound } from "./middleware/errors";
import { originCheck } from "./middleware/origin";
import { requestId } from "./middleware/request-id";
import { adminAuthRouter } from "./routes/admin-auth";
import { assessmentsRouter } from "./routes/assessments";
import { authRouter } from "./routes/auth";
import { candidatesRouter } from "./routes/candidates";
import { passwordRequestsRouter } from "./routes/password-requests";
import { questionsRouter } from "./routes/questions";
import { skillsRouter } from "./routes/skills";

export const createApp = () => {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(requestId, helmet(), originCheck, express.json({ limit: "100kb" }), cookieParser());

  const api = Router();
  api.get("/health", async (_req, res) => {
    await run("SELECT 1");
    res.json({ ok: true });
  });
  api.use("/auth", authRouter());
  api.use("/admin/auth", adminAuthRouter());
  api.use("/admin/password-requests", passwordRequestsRouter());
  api.use("/admin/candidates", candidatesRouter());
  api.use("/admin/questions", questionsRouter());
  api.use("/admin/assessments", assessmentsRouter());
  api.use("/admin/skills", skillsRouter());
  app.use("/api/v1", api);

  app.use(notFound, errorHandler);
  return app;
};
