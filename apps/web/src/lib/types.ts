import type { Difficulty, Language, ProblemReadiness, ProblemStatus, TestCaseCategory, TestStatus, TestWindowState } from "@vn/shared";

export interface ProblemListItem {
  id: string; title: string; slug: string; difficulty: Difficulty; tags: string[]; category: string | null; marks: number; status: ProblemStatus;
  isShared: boolean; practiceEnabled: boolean; publishedWithPendingValidation: boolean; author: { id: string; name: string }; isOwner: boolean;
  createdAt: string; updatedAt: string; publicCases: number; hiddenCases: number;
}
export interface TestCaseDto { id: string; input: string; expectedOutput: string; description: string | null; isHidden: boolean; weight: number; order: number; category: TestCaseCategory }
export interface StarterDto { language: Language; sourceCode: string; functionSignature: string | null; instructions: string | null }
export interface ReferenceDto { id: string; language: Language; sourceCode: string; validationStatus: "PENDING" | "PASSED" | "FAILED"; validationMessage: string | null; validatedAt: string | null }
export interface ProblemDetail extends ProblemListItem {
  statement: string; inputFormat: string; outputFormat: string; constraints: string; explanation: string | null;
  scoringMode: "PARTIAL" | "ALL_OR_NOTHING"; timeLimitMs: number; memoryLimitMb: number; maxOutputKb: number; stopOnFirstFailure: boolean;
  enabledLanguages: Language[]; teacherNotes: string | null; testCases: TestCaseDto[]; starterCodes: StarterDto[]; referenceSolutions: ReferenceDto[];
  usedInTests: number; publishedAt: string | null; sourceProblemId: string | null;
}
export interface BankProblemDetail extends ProblemListItem {
  statement: string; inputFormat: string; outputFormat: string; constraints: string; explanation: string | null; timeLimitMs: number; memoryLimitMb: number;
  enabledLanguages: Language[]; publicExamples: { input: string; expectedOutput: string; description: string | null }[]; starterCodes: StarterDto[]; readOnly: true;
}
export type { ProblemReadiness };

export interface TestListItem {
  id: string; title: string; status: TestStatus; startsAt: string; endsAt: string; durationMinutes: number; accessCode: string; allowCodeJoin: boolean;
  hasPassword: boolean; windowState: TestWindowState; problemCount: number; assignedCount: number;
}
export interface TestDetail {
  id: string; title: string; description: string | null; status: TestStatus; startsAt: string; endsAt: string; durationMinutes: number;
  allowedLanguages: Language[]; maxSubmissionsPerProblem: number | null; scoringMode: "PARTIAL" | "ALL_OR_NOTHING"; submissionPolicy: "BEST" | "LAST";
  wrongAttemptPenalty: number; accessCode: string; allowCodeJoin: boolean; hasPassword: boolean; windowState: TestWindowState; totalMarks: number;
  problems: { problemId: string; order: number; marks: number; problem: { id: string; title: string; difficulty: Difficulty; status: ProblemStatus; marks: number; enabledLanguages: Language[]; author: { name: string } } }[];
  assignmentCounts: { assigned: number; joined: number };
}
export interface AssignmentRow { studentId: string; name: string; email: string; status: "ASSIGNED" | "JOINED"; source: "TEACHER" | "ACCESS_CODE"; assignedAt: string; joinedAt: string | null }

export interface StudentTest {
  id: string; title: string; description: string | null; teacher: { name: string }; startsAt: string; endsAt: string; durationMinutes: number;
  allowedLanguages: Language[]; maxSubmissionsPerProblem: number | null; scoringMode: string; submissionPolicy: string; wrongAttemptPenalty: number;
  requiresPassword: boolean; archived: boolean; windowState: TestWindowState; problemCount?: number;
  assignment: { status: "ASSIGNED" | "JOINED"; source: string; joinedAt: string | null };
}
export interface StudentProblemItem { id: string; title: string; difficulty: Difficulty; tags: string[]; category: string | null; marks: number }
export interface StudentProblem extends StudentProblemItem {
  slug: string; statement: string; inputFormat: string; outputFormat: string; constraints: string; explanation: string | null; timeLimitMs: number; memoryLimitMb: number;
  examples: { number: number; input: string; expectedOutput: string; description: string | null }[];
  starterCode: { language: Language; sourceCode: string; functionSignature: string | null; instructions: string | null }[];
  languages: Language[];
}
