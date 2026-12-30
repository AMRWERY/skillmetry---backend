import { createApp } from "./app";
import { config } from "./config";
import { openDb } from "./db";

// Fail fast if the database cannot be opened.
await openDb();

createApp().listen(config.port, () => console.info(`Skillmetry API listening on http://localhost:${config.port}`));
