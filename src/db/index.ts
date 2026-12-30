import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type Client, type InValue } from "@libsql/client";
import { config } from "../config";

const migrations = fileURLToPath(new URL("../../database/migrations/", import.meta.url));

let opening: Promise<Client> | undefined;
let client: Client | undefined;

const migrate = async (db: Client) => {
  await db.execute("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)");
  const applied = new Set((await db.execute("SELECT name FROM schema_migrations")).rows.map((row) => row.name));
  for (const file of readdirSync(migrations).filter((name) => name.endsWith(".sql")).sort()) {
    if (applied.has(file)) continue;
    // One transaction, so a failed migration leaves nothing half-applied.
    const sql = readFileSync(migrations + file, "utf8");
    await db.executeMultiple(`BEGIN;\n${sql}\nINSERT INTO schema_migrations (name) VALUES ('${file}');\nCOMMIT;`);
  }
};

/** Opens the database and applies pending migrations. Safe to call many times. */
export const openDb = (): Promise<Client> => {
  opening ??= (async () => {
    const url = config.dbUrl;
    if (url.startsWith("file:")) mkdirSync(dirname(url.slice("file:".length)), { recursive: true });
    client = createClient({ url, authToken: config.dbAuthToken });
    await migrate(client);
    return client;
  })();
  return opening;
};

export const closeDb = () => {
  client?.close();
  client = undefined;
  opening = undefined;
};

export const run = async (sql: string, args: InValue[] = []) => (await openDb()).execute({ sql, args });
export const all = async <T>(sql: string, args: InValue[] = []) => (await run(sql, args)).rows as unknown as T[];
export const get = async <T>(sql: string, args: InValue[] = []) => (await all<T>(sql, args))[0];
