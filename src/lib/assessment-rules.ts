// The same rules the admin app applies before sending; the server's answer is the one that counts.
export type QuestionStatus = "draft" | "inReview" | "published" | "archived";

export interface QuestionContent {
  title: string;
  prompt: string;
  type: "single" | "multiple" | "trueFalse" | "codeOutput" | "short" | "debugging" | "practical";
  options: { id: string; text: string }[];
  answer: string[];
  skills: { skillId: string; weight: number }[];
  requirements: string[];
  criteria: string[];
}

export interface AssessmentContent {
  name: string;
  timeLimit: number;
  sections: { questionIds: string[] }[];
}

const filled = (lines: string[]) => lines.some((line) => line.trim());

/** What blocks publishing or sending for review. Points and minutes are checked by the schema. */
export const questionIssues = (question: QuestionContent) => {
  const { type, options, answer } = question;
  const issues: string[] = [];
  if (!question.prompt.trim()) issues.push("prompt");
  if (!question.skills.length) issues.push("skills");
  if (type === "single" || type === "multiple" || type === "trueFalse") {
    if (options.length < 2 || options.some((option) => !option.text.trim())) issues.push("options");
    const known = answer.every((id) => options.some((option) => option.id === id));
    if (!known || !(type === "multiple" ? answer.length >= 1 : answer.length === 1)) issues.push("answer");
  }
  if (type === "codeOutput" && !filled(answer)) issues.push("answer");
  if (type === "practical" && !(filled(question.requirements) && filled(question.criteria))) issues.push("requirements");
  return issues;
};

const moves: Record<QuestionStatus, QuestionStatus[]> = {
  draft: ["inReview", "published"],
  inReview: ["draft", "published"],
  published: ["archived"],
  archived: [],
};
export const canMove = (from: QuestionStatus, to: QuestionStatus) => moves[from].includes(to);

export const assessmentIssues = (content: AssessmentContent, published: Set<string>) => {
  const issues: string[] = [];
  if (!content.name.trim()) issues.push("name");
  if (!content.sections.length) issues.push("noSections");
  if (content.sections.some((section) => !section.questionIds.length)) issues.push("emptySection");
  if (content.sections.some((section) => section.questionIds.some((id) => !published.has(id))))
    issues.push("unpublishedQuestion");
  return issues;
};
