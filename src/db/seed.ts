import { randomUUID } from "node:crypto";
import { get, run } from "./index";
import { config } from "../config";
import { hashPassword } from "../lib/password";
import { endAllSessions } from "../lib/session";

const requirePassword = (value: string | undefined) => {
  if (!value || value.length < 8 || Buffer.byteLength(value) > 72) {
    throw new Error("Set ADMIN_PASSWORD in .env (at least 8 characters)");
  }
  return value;
};

const findAdmin = () => get<{ id: string }>("SELECT id FROM users WHERE role = 'admin'");

/** Creates the one admin account from ADMIN_PASSWORD when it does not exist yet. */
export const ensureAdmin = async () => {
  if (await findAdmin()) return;
  const password = requirePassword(config.adminPassword);
  await run("INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, 'Admin', ?, ?, 'admin', ?)", [
    randomUUID(),
    config.adminEmail,
    await hashPassword(password),
    new Date().toISOString(),
  ]);
  console.info(`Created the admin account ${config.adminEmail}`);
};

export const setAdminPassword = async (value: string | undefined) => {
  const password = requirePassword(value);
  const admin = await findAdmin();
  if (!admin) throw new Error("There is no admin yet: start the API once first.");
  await run("UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(password), admin.id]);
  await endAllSessions(admin.id);
};
