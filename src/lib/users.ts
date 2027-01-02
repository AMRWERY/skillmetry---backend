import { get, run } from "../db";

export type Role = "admin" | "trainee";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  must_change_password: number;
  cohort: string;
  created_at: string;
  last_active_at: string | null;
}

export const findByEmail = (email: string) => get<UserRow>("SELECT * FROM users WHERE email = ?", [email]);
export const findById = (id: string) => get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);

/** Records that the account was just used, at most once a minute. */
export const touch = async (user: Pick<UserRow, "id" | "last_active_at">) => {
  const now = Date.now();
  if (user.last_active_at && now - Date.parse(user.last_active_at) < 60_000) return;
  await run("UPDATE users SET last_active_at = ? WHERE id = ?", [new Date(now).toISOString(), user.id]);
};

/** The only shape of a user that leaves the API. */
export const toUser = (row: UserRow) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  mustChangePassword: row.must_change_password === 1,
});
