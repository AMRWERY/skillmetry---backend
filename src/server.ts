import { createApp } from "./app";
import { config } from "./config";
import { openDb } from "./db";
import { ensureAdmin } from "./db/seed";

// Fail fast if the database cannot be opened.
await openDb();
await ensureAdmin();

// Express passes listen errors, such as a taken port, to this callback.
createApp().listen(config.port, config.host, (error) => {
  if (error) throw error;
  console.info(`Skillmetry API listening on http://${config.host}:${config.port}`);
});
