import { createApp } from "./app";
import { config } from "./config";
import { openDb } from "./db";
import { ensureAdmin } from "./db/seed";

// Fail fast if the database cannot be opened.
await openDb();
await ensureAdmin();

createApp().listen(config.port, () => console.info(`Skillmetry API listening on http://localhost:${config.port}`));
