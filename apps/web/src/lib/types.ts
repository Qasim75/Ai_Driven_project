import type { Difficulty, Language, OutputComparisonMode, ProblemReadiness, SubmissionStatus, ProblemStatus, TestCaseCategory, TestStatus, TestWindowState } from "@vn/shared";

export interface ProblemListItem {
  id: string; title: string; slug: string; difficulty: Difficulty; tags: string[]; category: string | null; marks: number; status: ProblemStatus;
  isShared: boolean; practiceEnabled: boolean; publishedWithPendingValidation: boolean; author: { id: string; name: string }; isOwner: boolean;
  createdAt: string; updatedAt: string; publicCases: number; hiddenCases: number;
}
export interface TestCaseDto { id: string; input: string; expectedOutput: string; description: string | null; isHidden: boolean; weight: number; order: number; category: TestCaseCategory }
export interface StarterDto { language: Language; sourceCode: string; functionSignature: string | null; instructions: string | null }
export type CaseVerdict = "PASSED" | "WRONG_ANSWER" | "COMPILATION_ERROR" | "RUNTIME_ERROR" | "TLE" | "MLE" | "OLE" | "INTERNAL_ERROR" | "SKIPPED";
export interface ReferenceDto {
  id: string; language: Language; sourceCode: string; validationStatus: "PENDING" | "RUNNING" | "PASSED" | "FAILED"; validationMessage: string | null; validatedAt: string | null;
  validationDetails?: { order: number; isHidden: boolean; verdict: CaseVerdict; timeMs: number | null; memoryKb: number | null }[] | null;
}
export interface ValidationHistoryItem { id: string; language: Language; status: string; message: string | null; passedCount: number; totalCount: number; triggeredBy: string | null; createdAt: string }
export interface ProblemDetail extends ProblemListItem {
  statement: string; inputFormat: string; outputFormat: string; constraints: string; explanation: string | null;
  scoringMode: "PARTIAL" | "ALL_OR_NOTHING"; timeLimitMs: number; memoryLimitMb: number; maxOutputKb: number; stopOnFirstFailure: boolean;
  outputComparison: OutputComparisonMode; enabledLanguages: Language[]; teacherNotes: string | null; testCases: TestCaseDto[]; starterCodes: StarterDto[]; referenceSolutions: ReferenceDto[];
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

// ---------- Module 4: execution ----------
export interface StudentRun {
  id: string; problemId: string | null; language: Language; status: SubmissionStatus; stdin: string; stdout: string | null; stderr: string | null;
  compileOutput: string | null; executionTimeMs: number | null; memoryKb: number | null; exitCode: number | null; createdAt: string; completedAt: string | null;
}
export interface SubmissionSummary {
  id: string; problemId: string; testId: string | null; attemptNumber: number; language: Language; status: SubmissionStatus; passedCount: number; totalCount: number;
  score: number | null; totalMarks: number; penaltyPercent: number; executionTimeMs: number | null; memoryKb: number | null; submittedAt: string; completedAt: string | null;
}
/** Hidden results carry only ordinal/status/time/memory: the API never sends more. */
export interface CaseResultDto { ordinal: number; hidden: boolean; status: CaseVerdict; executionTimeMs: number | null; memoryKb: number | null; input?: string | null; expectedOutput?: string | null; actualOutput?: string | null; description?: string | null }
export interface SubmissionDetail extends SubmissionSummary { rawScore: number | null; sourceCode: string; errorMessage: string | null; results: CaseResultDto[] }
export interface AttemptDto {
  id: string; startedAt: string; deadlineAt: string; completedAt: string | null; status: "IN_PROGRESS" | "COMPLETED" | "EXPIRED"; remainingMs: number;
  totalScore: number; totalMarks: number; maxSubmissionsPerProblem: number | null;
  problems: { problemId: string; marks: number; score: number; gradedSubmissions: number; wrongAttempts: number }[];
}
