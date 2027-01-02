import type { z } from "zod";
import { get, run } from "../db";
import type { questionContent } from "../schemas";
import type { QuestionStatus } from "./assessment-rules";
import { HttpError } from "./http";

export type Content = z.infer<typeof questionContent>;

export interface Row {
  id: string;
  status: QuestionStatus;
  updatedOn: string;
  content: string;
}

export const selectQuestions = "SELECT id, status, updated_on AS updatedOn, content FROM questions";
export const toQuestion = ({ content, ...row }: Row) => ({ ...(JSON.parse(content) as Content), ...row });

/** The question as it is now, with the stored row a later save is checked against. */
export const findQuestion = async (id: string) => {
  const row = await get<Row>(`${selectQuestions} WHERE id = ?`, [id]);
  if (!row) throw new HttpError(404, "NOT_FOUND", "This question does not exist.");
  return { question: toQuestion(row), row };
};

/** Writes only if nobody changed the question since it was read. */
export const saveQuestion = async ({ row }: { row: Row }, content: object, status: QuestionStatus) => {
  const result = await run(
    "UPDATE questions SET status = ?, updated_on = ?, content = ? WHERE id = ? AND status = ? AND content = ?",
    // The stored id, status and date are columns, not part of the content.
    [status, new Date().toISOString().slice(0, 10), JSON.stringify(withoutColumns(content)), row.id, row.status, row.content],
  );
  if (!result.rowsAffected) throw new HttpError(409, "CONFLICT", "This question changed meanwhile. Reload and try again.");
};

const withoutColumns = (value: object) => {
  const { id, status, updatedOn, ...content } = value as Record<string, unknown>;
  return content;
};
