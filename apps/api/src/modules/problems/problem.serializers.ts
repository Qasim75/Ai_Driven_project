import type { Problem, ProblemStarterCode, ReferenceSolution, TestCase, User } from "@prisma/client";

/**
 * Separate serializers per audience. Student serializers list allowed fields explicitly:
 * hidden test cases, reference solutions, teacher notes and test-case weights are never included.
 */
type WithCounts = Problem & { author: Pick<User, "id" | "name">; testCases?: Pick<TestCase, "isHidden">[] };

const counts = (cases: Pick<TestCase, "isHidden">[] = []) => ({
  publicCases: cases.filter((c) => !c.isHidden).length,
  hiddenCases: cases.filter((c) => c.isHidden).length,
});

export const toTeacherProblemListItem = (p: WithCounts, viewerId: string) => ({
  id: p.id, title: p.title, slug: p.slug, difficulty: p.difficulty, tags: p.tags, category: p.category, marks: p.marks,
  status: p.status, isShared: p.isShared, practiceEnabled: p.practiceEnabled, publishedWithPendingValidation: p.publishedWithPendingValidation,
  author: { id: p.author.id, name: p.author.name }, isOwner: p.authorId === viewerId,
  createdAt: p.createdAt, updatedAt: p.updatedAt, ...counts(p.testCases),
});

export const toTestCaseDto = (c: TestCase) => ({
  id: c.id, input: c.input, expectedOutput: c.expectedOutput, description: c.description, isHidden: c.isHidden,
  weight: c.weight, order: c.order, category: c.category, createdAt: c.createdAt, updatedAt: c.updatedAt,
});

export const toStarterDto = (s: ProblemStarterCode) => ({
  language: s.language, sourceCode: s.sourceCode, functionSignature: s.functionSignature, instructions: s.instructions, updatedAt: s.updatedAt,
});

export const toReferenceDto = (r: ReferenceSolution) => ({
  id: r.id, language: r.language, sourceCode: r.sourceCode, validationStatus: r.validationStatus,
  validationMessage: r.validationMessage, validatedAt: r.validatedAt, updatedAt: r.updatedAt,
  validationDetails: r.validationDetails ?? null,
});

type FullProblem = Problem & {
  author: Pick<User, "id" | "name">;
  testCases: TestCase[];
  starterCodes: ProblemStarterCode[];
  referenceSolutions: ReferenceSolution[];
};

/** Owner / admin view: everything. */
export const toTeacherProblemDetail = (p: FullProblem, viewerId: string) => ({
  ...toTeacherProblemListItem(p, viewerId),
  statement: p.statement, inputFormat: p.inputFormat, outputFormat: p.outputFormat, constraints: p.constraints, explanation: p.explanation,
  scoringMode: p.scoringMode, timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb, maxOutputKb: p.maxOutputKb,
  stopOnFirstFailure: p.stopOnFirstFailure, outputComparison: p.outputComparison, enabledLanguages: p.enabledLanguages, teacherNotes: p.teacherNotes,
  sourceProblemId: p.sourceProblemId, publishedAt: p.publishedAt, archivedAt: p.archivedAt,
  testCases: p.testCases.map(toTestCaseDto),
  starterCodes: p.starterCodes.map(toStarterDto),
  referenceSolutions: p.referenceSolutions.map(toReferenceDto),
});

/**
 * Question-bank view for other teachers: statement, public examples and starter code, plus case counts.
 * Hidden cases, reference solutions and teacher notes stay with the author (duplicating copies them).
 */
export const toBankProblemDetail = (p: FullProblem, viewerId: string) => ({
  ...toTeacherProblemListItem(p, viewerId),
  statement: p.statement, inputFormat: p.inputFormat, outputFormat: p.outputFormat, constraints: p.constraints, explanation: p.explanation,
  scoringMode: p.scoringMode, timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb, enabledLanguages: p.enabledLanguages,
  publicExamples: p.testCases.filter((c) => !c.isHidden).map((c) => ({ input: c.input, expectedOutput: c.expectedOutput, description: c.description })),
  starterCodes: p.starterCodes.map(toStarterDto),
  readOnly: true as const,
});

/** Student view. Only public cases are even passed in (see student routes), and only allowlisted fields leave this function. */
export const toStudentProblem = (
  p: Problem,
  publicCases: Pick<TestCase, "input" | "expectedOutput" | "description" | "order">[],
  starters: ProblemStarterCode[],
  languages: string[],
) => ({
  id: p.id, title: p.title, slug: p.slug, difficulty: p.difficulty, tags: p.tags, category: p.category,
  statement: p.statement, inputFormat: p.inputFormat, outputFormat: p.outputFormat, constraints: p.constraints, explanation: p.explanation,
  marks: p.marks, timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb,
  examples: publicCases.map((c, i) => ({ number: i + 1, input: c.input, expectedOutput: c.expectedOutput, description: c.description })),
  starterCode: starters
    .filter((s) => languages.includes(s.language))
    .map((s) => ({ language: s.language, sourceCode: s.sourceCode, functionSignature: s.functionSignature, instructions: s.instructions })),
  languages,
});

export const toStudentProblemListItem = (p: Pick<Problem, "id" | "title" | "difficulty" | "tags" | "category" | "marks">) => ({
  id: p.id, title: p.title, difficulty: p.difficulty, tags: p.tags, category: p.category, marks: p.marks,
});
