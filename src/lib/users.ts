import { get } from "../db";

export type Role = "admin" | "trainee";

export interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  role: Role;
  must_change_password: number;
}

export const findByEmail = (email: string) => get<UserRow>("SELECT * FROM users WHERE email = ?", [email]);
export const findById = (id: string) => get<UserRow>("SELECT * FROM users WHERE id = ?", [id]);

/** The only shape of a user that leaves the API. */
export const toUser = (row: UserRow) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  mustChangePassword: row.must_change_password === 1,
});
