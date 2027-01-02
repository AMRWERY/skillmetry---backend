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

const positive = z.number().positive().max(10_000);
const text = (max: number) => z.string().max(max);
const lines = z.array(text(500)).max(30);

export const questionContent = z.object({
  title: z.string().trim().min(1, "Enter a title.").max(120),
  prompt: text(5000),
  type: z.enum(["single", "multiple", "trueFalse", "codeOutput", "short", "debugging", "practical"]),
  code: text(10_000),
  codeLanguage: z.enum(["vue", "ts", "js", "css", "html"]),
  options: z.array(z.object({ id: text(40), text: text(500) })).max(10),
  skills: z.array(z.object({ skillId: text(64), weight: positive })).max(10),
  difficulty: z.enum(["easy", "medium", "hard"]),
  points: positive,
  minutes: positive,
  tags: z.array(text(40)).max(20),
  explanation: text(5000),
  answer: z.array(text(500)).max(10),
  requirements: lines,
  criteria: lines,
});

export const assessmentContent = z.object({
  name: z.string().trim().max(100),
  timeLimit: positive,
  randomise: z.boolean(),
  sections: z
    .array(
      z.object({
        id: text(40),
        title: text(100),
        instructions: text(1000),
        questionIds: z.array(text(64)).max(100),
      }),
    )
    .max(20),
});

export const assignmentBody = z.object({
  assessmentId: text(64),
  dueOn: z.iso.date().refine((value) => value >= new Date().toISOString().slice(0, 10), "Choose today or later."),
});
