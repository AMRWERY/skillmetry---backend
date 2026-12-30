import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import { config } from "../config";
import { get, run } from "../db";
import type { UserRow } from "./users";

export type SessionKind = "candidate" | "admin";

const roles = { candidate: "trainee", admin: "admin" } as const;
const cookieName = (kind: SessionKind) => `skillmetry_${kind}`;
const cookie = (): CookieOptions => ({ httpOnly: true, sameSite: "lax", path: "/", secure: config.production });
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const createSession = async (res: Response, userId: string, kind: SessionKind) => {
  const token = randomBytes(32).toString("base64url");
  const maxAge = config.sessionDays * 24 * 60 * 60 * 1000;
  await run("DELETE FROM sessions WHERE expires_at <= ?", [Date.now()]);
  await run("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)", [
    hashToken(token),
    userId,
    Date.now() + maxAge,
    new Date().toISOString(),
  ]);
  res.cookie(cookieName(kind), token, { ...cookie(), maxAge });
};

/** The signed-in user for this app's cookie; the role must match the app. */
export const readSession = async (req: Request, kind: SessionKind) => {
  const token: unknown = req.cookies?.[cookieName(kind)];
  if (typeof token !== "string" || !token) return undefined;
  return get<UserRow>(
    `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
     WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND users.role = ?`,
    [hashToken(token), Date.now(), roles[kind]],
  );
};

export const endSession = async (req: Request, res: Response, kind: SessionKind) => {
  const token: unknown = req.cookies?.[cookieName(kind)];
  if (typeof token === "string") await run("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
  res.clearCookie(cookieName(kind), cookie());
};

export const endAllSessions = (userId: string) => run("DELETE FROM sessions WHERE user_id = ?", [userId]);
