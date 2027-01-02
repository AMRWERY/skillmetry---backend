/** Mirrors the frontend's layers/core/utils/skill-rules.ts; the server is the one that enforces them. */
export const categories = [
  "webFoundations",
  "css",
  "javascript",
  "typescript",
  "git",
  "vue3",
  "vueEcosystem",
  "nuxt",
  "engineering",
] as const;

export interface Skill {
  id: string;
  name: string;
  category: (typeof categories)[number];
  description: string;
  required: boolean;
  prerequisiteIds: string[];
  theoryWeight: number;
  practicalWeight: number;
  minCoverage: number;
  active: boolean;
}

export type SkillIssue = "name" | "duplicate" | "weights" | "coverage" | "cycle" | "prerequisiteIds";

const isPercent = (value: number) => Number.isInteger(value) && value >= 0 && value <= 100;

const loops = (skill: Skill, all: Skill[]) => {
  const seen = new Set<string>();
  const queue = [...skill.prerequisiteIds];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === skill.id) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(all.find((item) => item.id === id)?.prerequisiteIds ?? []));
  }
  return false;
};

export const skillIssues = (skill: Skill, all: Skill[]): SkillIssue[] => {
  const issues: SkillIssue[] = [];
  const name = skill.name.trim().toLowerCase();
  if (!name) issues.push("name");
  else if (all.some((item) => item.id !== skill.id && item.name.trim().toLowerCase() === name)) issues.push("duplicate");
  const { theoryWeight, practicalWeight } = skill;
  if (!isPercent(theoryWeight) || !isPercent(practicalWeight) || theoryWeight + practicalWeight !== 100) {
    issues.push("weights");
  }
  if (!isPercent(skill.minCoverage)) issues.push("coverage");
  if (loops(skill, all)) issues.push("cycle");
  if (skill.prerequisiteIds.some((id) => id !== skill.id && !all.some((item) => item.id === id))) {
    issues.push("prerequisiteIds");
  }
  return issues;
};
