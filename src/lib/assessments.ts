import { randomUUID } from "node:crypto";
import type { InStatement } from "@libsql/client";
import { get, run } from "../db";
import { HttpError } from "./http";

export interface Version {
  number: number;
  content: { name: string; timeLimit: number; randomise: boolean; sections: { questionIds: string[] }[] };
  publishedOn?: string;
}

export interface Assessment {
  id: string;
  versions: Version[];
  isDefault: boolean;
  /** The stored versions, which a later save is checked against. */
  stored: string;
}

export const selectAssessments = "SELECT id, versions, is_default AS isDefault FROM assessments";

export const toAssessment = (row: { id: string; versions: string; isDefault: number }): Assessment => ({
  id: row.id,
  versions: JSON.parse(row.versions) as Version[],
  isDefault: row.isDefault === 1,
  stored: row.versions,
});

export const findAssessment = async (id: string) => {
  const row = await get<Parameters<typeof toAssessment>[0]>(`${selectAssessments} WHERE id = ?`, [id]);
  if (!row) throw new HttpError(404, "NOT_FOUND", "This assessment does not exist.");
  return toAssessment(row);
};

/** What the admin app receives. */
export const toResponse = ({ stored, ...assessment }: Assessment) => assessment;

/** Writes only if nobody changed the assessment since it was read, so a late save cannot undo a publish. */
export const saveVersions = async ({ id, stored }: Assessment, versions: Version[]) => {
  const result = await run("UPDATE assessments SET versions = ? WHERE id = ? AND versions = ?", [
    JSON.stringify(versions),
    id,
    stored,
  ]);
  if (!result.rowsAffected) throw new HttpError(409, "CONFLICT", "This assessment changed meanwhile. Reload and try again.");
};

export const latestPublished = (assessment: Assessment) => assessment.versions.findLast((version) => version.publishedOn);

const assignmentInsert = (userId: string, assessment: Assessment, dueOn: string): InStatement => {
  const version = latestPublished(assessment);
  if (!version) throw new HttpError(409, "NOT_PUBLISHED", "Publish this assessment first.");
  return {
    sql: `INSERT OR IGNORE INTO assignments (id, user_id, assessment_id, version, due_on, assigned_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    args: [randomUUID(), userId, assessment.id, version.number, dueOn, new Date().toISOString()],
  };
};

/** Gives a candidate the published version that is current now; later versions do not change it. */
export const assign = async (userId: string, assessment: Assessment, dueOn: string) => {
  const statement = assignmentInsert(userId, assessment, dueOn) as { sql: string; args: string[] };
  const result = await run(statement.sql, statement.args);
  if (!result.rowsAffected) throw new HttpError(409, "ALREADY_ASSIGNED", "The candidate already has this assessment.");
};

const DEFAULT_DAYS = 14;

/** What every new candidate starts with: to run in the same batch that creates them. Empty while no default is set. */
export const defaultAssignment = async (userId: string): Promise<InStatement[]> => {
  const row = await get<Parameters<typeof toAssessment>[0]>(`${selectAssessments} WHERE is_default = 1`);
  if (!row) return [];
  const due = new Date(Date.now() + DEFAULT_DAYS * 86_400_000).toISOString().slice(0, 10);
  return [assignmentInsert(userId, toAssessment(row), due)];
};
