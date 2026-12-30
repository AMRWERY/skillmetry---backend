import "dotenv/config";
import { z } from "zod";

const env = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    HOST: z.string().optional(),
    DB_URL: z.string().optional(),
    DB_AUTH_TOKEN: z.string().optional(),
    DB_PATH: z.string().default("./data/skillmetry.db"),
    APP_ORIGINS: z.string().default("http://localhost:3001,http://localhost:3002"),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
    ADMIN_PASSWORD: z.string().optional(),
  })
  .parse(process.env);

export const config = {
  production: env.NODE_ENV === "production",
  port: env.PORT,
  // The proxy header is trusted, so only the Nuxt server on this machine should reach the API.
  host: env.HOST || "127.0.0.1",
  dbUrl: env.DB_URL || `file:${env.DB_PATH.replaceAll("\\", "/")}`,
  dbAuthToken: env.DB_AUTH_TOKEN || undefined,
  trustProxy: env.TRUST_PROXY,
  origins: env.APP_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  adminEmail: "admin@code95.com" as const,
  adminPassword: env.ADMIN_PASSWORD || undefined,
  sessionDays: 7,
};
