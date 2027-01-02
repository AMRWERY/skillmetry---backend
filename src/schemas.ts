import { z } from "zod";

export const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.").max(254));
export const name = z.string().trim().min(2, "Use 2 to 60 characters.").max(60, "Use 2 to 60 characters.");
export const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .refine((value) => Buffer.byteLength(value) <= 72, "This password is too long.");

export const registerBody = z.object({ name, email, password });
/** Sign-in does not repeat the password rules: a wrong password is simply wrong. */
export const loginBody = z.object({ email, password: z.string().min(1).max(200) });

export const candidateBody = z
  .object({
    cohort: z.string().trim().max(40, "Use at most 40 characters.").optional(),
    note: z.string().trim().max(2000, "Use at most 2000 characters.").optional(),
  })
  .refine((body) => body.cohort !== undefined || body.note !== undefined, "Nothing to change.");
