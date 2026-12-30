import express, { Router } from "express";
import helmet from "helmet";
import { config } from "./config";
import { run } from "./db";
import { errorHandler, notFound } from "./middleware/errors";
import { originCheck } from "./middleware/origin";
import { requestId } from "./middleware/request-id";

export const createApp = () => {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(requestId, helmet(), originCheck, express.json({ limit: "100kb" }));

  const api = Router();
  api.get("/health", async (_req, res) => {
    await run("SELECT 1");
    res.json({ ok: true });
  });
  app.use("/api/v1", api);

  app.use(notFound, errorHandler);
  return app;
};
