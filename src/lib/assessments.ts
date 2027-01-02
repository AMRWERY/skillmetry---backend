import { randomUUID } from "node:crypto";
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
}

export const selectAssessments = "SELECT id, versions, is_default AS isDefault FROM assessments";

export const toAssessment = (row: { id: string; versions: string; isDefault: number }): Assessment => ({
  id: row.id,
  versions: JSON.parse(row.versions) as Version[],
  isDefault: row.isDefault === 1,
});

export const findAssessment = async (id: string) => {
  const row = await get<Parameters<typeof toAssessment>[0]>(`${selectAssessments} WHERE id = ?`, [id]);
  if (!row) throw new HttpError(404, "NOT_FOUND", "This assessment does not exist.");
  return toAssessment(row);
};

export const latestPublished = (assessment: Assessment) => assessment.versions.findLast((version) => version.publishedOn);

/** Gives a candidate the published version that is current now; later versions do not change it. */
export const assign = async (userId: string, assessment: Assessment, dueOn: string) => {
  const version = latestPublished(assessment);
  if (!version) throw new HttpError(409, "NOT_PUBLISHED", "Publish this assessment first.");
  const result = await run(
    `INSERT OR IGNORE INTO assignments (id, user_id, assessment_id, version, due_on, assigned_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [randomUUID(), userId, assessment.id, version.number, dueOn, new Date().toISOString()],
  );
  if (!result.rowsAffected) throw new HttpError(409, "ALREADY_ASSIGNED", "The candidate already has this assessment.");
};

const DEFAULT_DAYS = 14;

/** What every new candidate starts with. Does nothing while no default is set. */
export const assignDefault = async (userId: string) => {
  const row = await get<Parameters<typeof toAssessment>[0]>(`${selectAssessments} WHERE is_default = 1`);
  if (!row) return;
  const due = new Date(Date.now() + DEFAULT_DAYS * 86_400_000).toISOString().slice(0, 10);
  await assign(userId, toAssessment(row), due);
};
