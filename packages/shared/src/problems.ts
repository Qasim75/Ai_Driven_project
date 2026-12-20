import { z } from "zod";

// ---------- Languages ----------
export const LANGUAGES = ["PYTHON", "C", "CPP", "JAVA", "JAVASCRIPT"] as const;
export type Language = (typeof LANGUAGES)[number];
/** Display name, Monaco language id and file extension per language. */
export const LANGUAGE_INFO: Record<Language, { label: string; monaco: string; ext: string }> = {
  PYTHON: { label: "Python", monaco: "python", ext: "py" },
  C: { label: "C", monaco: "c", ext: "c" },
  CPP: { label: "C++", monaco: "cpp", ext: "cpp" },
  JAVA: { label: "Java", monaco: "java", ext: "java" },
  JAVASCRIPT: { label: "JavaScript", monaco: "javascript", ext: "js" },
};

export const DIFFICULTIES = ["EASY", "MEDIUM", "HARD"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const PROBLEM_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type ProblemStatus = (typeof PROBLEM_STATUSES)[number];
export const PROBLEM_SCORING = ["PARTIAL", "ALL_OR_NOTHING"] as const;
export const TEST_CASE_CATEGORIES = ["BASIC", "EDGE", "BOUNDARY", "LARGE", "RANDOM"] as const;
export const OUTPUT_COMPARISONS = ["TRAILING_WHITESPACE", "EXACT", "TOKENS"] as const;
export type OutputComparisonMode = (typeof OUTPUT_COMPARISONS)[number];
export type TestCaseCategory = (typeof TEST_CASE_CATEGORIES)[number];

// ---------- Limits ----------
export const PROBLEM_LIMITS = {
  minPublicCases: 2,
  minHiddenCases: 8,
  maxCasesPerProblem: 300,
  /** Characters per test case input / expected output. */
  maxCaseChars: 256_000,
  maxSourceChars: 100_000,
  maxStatementChars: 50_000,
  importMaxBytes: 5_000_000,
  zipMaxUncompressedBytes: 20_000_000,
  zipMaxFiles: 700,
} as const;

const text = (max: number) => z.string().max(max, `Must be at most ${max.toLocaleString()} characters`);
const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100) || "problem";

export const tagSchema = z.string().trim().toLowerCase().min(1).max(30).regex(/^[a-z0-9+#.\- ]+$/, "Tags may contain letters, numbers, spaces and + # . -");

/** Fields shared by create and update. Everything is optional on drafts; completeness is checked at publish time. */
const problemFields = {
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(150),
  slug: z.string().trim().toLowerCase().min(3).max(120).regex(slugRegex, "Use lowercase letters, numbers and single hyphens"),
  statement: text(PROBLEM_LIMITS.maxStatementChars),
  inputFormat: text(10_000),
  outputFormat: text(10_000),
  constraints: text(10_000),
  explanation: text(20_000).nullable(),
  category: z.string().trim().max(60).nullable(),
  difficulty: z.enum(DIFFICULTIES),
  tags: z.array(tagSchema).max(12, "At most 12 tags").transform((t) => [...new Set(t)]),
  marks: z.coerce.number().int().min(1, "Marks must be at least 1").max(1000),
  scoringMode: z.enum(PROBLEM_SCORING),
  timeLimitMs: z.coerce.number().int().min(100, "At least 100 ms").max(20_000, "At most 20 s"),
  memoryLimitMb: z.coerce.number().int().min(16, "At least 16 MB").max(1024, "At most 1024 MB"),
  maxOutputKb: z.coerce.number().int().min(1).max(10_240),
  stopOnFirstFailure: z.boolean(),
  outputComparison: z.enum(OUTPUT_COMPARISONS),
  enabledLanguages: z.array(z.enum(LANGUAGES)).min(1, "Enable at least one language").transform((l) => [...new Set(l)]),
  teacherNotes: text(10_000).nullable(),
  isShared: z.boolean(),
  practiceEnabled: z.boolean(),
};

export const problemCreateSchema = z.object({ ...problemFields, slug: problemFields.slug.optional() }).partial().required({ title: true }).strict();
export const problemUpdateSchema = z.object(problemFields).partial().strict();
export type ProblemCreateInput = z.input<typeof problemCreateSchema>;
export type ProblemUpdateInput = z.input<typeof problemUpdateSchema>;

export const PROBLEM_SORTS = ["createdAt", "updatedAt", "title"] as const;
export const problemListQuerySchema = z.object({
  scope: z.enum(["mine", "bank"]).default("mine"),
  /** Only published problems whose reference validation is still pending (Module 4 revalidation). */
  pendingValidation: z.enum(["true", "false"]).optional(),
  q: z.string().trim().max(100).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
  status: z.enum(PROBLEM_STATUSES).optional(),
  tag: tagSchema.optional(),
  sort: z.enum(PROBLEM_SORTS).default("updatedAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------- Test cases ----------
export const testCaseSchema = z
  .object({
    input: z.string().max(PROBLEM_LIMITS.maxCaseChars, "Input is too large"),
    expectedOutput: z.string().min(1, "Expected output is required").max(PROBLEM_LIMITS.maxCaseChars, "Expected output is too large"),
    description: z.string().trim().max(300).nullable().optional(),
    isHidden: z.boolean(),
    weight: z.coerce.number().int().min(1, "Weight must be at least 1").max(100, "Weight must be at most 100").default(1),
    category: z.enum(TEST_CASE_CATEGORIES).default("BASIC"),
  })
  .strict();
export type TestCaseInput = z.input<typeof testCaseSchema>;
export const testCaseUpdateSchema = z
  .object({
    input: testCaseSchema.shape.input,
    expectedOutput: testCaseSchema.shape.expectedOutput,
    description: z.string().trim().max(300).nullable(),
    isHidden: z.boolean(),
    weight: z.coerce.number().int().min(1).max(100),
    category: z.enum(TEST_CASE_CATEGORIES),
  })
  .partial()
  .strict();
export const testCaseReorderSchema = z.object({ ids: z.array(z.string().min(1)).min(1).max(PROBLEM_LIMITS.maxCasesPerProblem) }).strict();

export const TEST_CASE_IMPORT_FORMATS = ["csv", "json", "zip"] as const;
export const testCaseImportSchema = z
  .object({
    format: z.enum(TEST_CASE_IMPORT_FORMATS),
    /** CSV/JSON as text; ZIP as base64. */
    content: z.string().min(1, "The file is empty"),
    mode: z.enum(["append", "replace"]).default("append"),
    /** true = validate and return the preview without saving. */
    dryRun: z.boolean().default(true),
  })
  .strict();

// ---------- Starter code / reference ----------
export const starterCodeEntrySchema = z
  .object({
    language: z.enum(LANGUAGES),
    sourceCode: z.string().max(PROBLEM_LIMITS.maxSourceChars),
    functionSignature: z.string().trim().max(500).nullable().optional(),
    instructions: z.string().trim().max(5_000).nullable().optional(),
  })
  .strict();
export const starterCodePutSchema = z.object({ entries: z.array(starterCodeEntrySchema).max(LANGUAGES.length) }).strict();

export const referenceSolutionSchema = z
  .object({ language: z.enum(LANGUAGES), sourceCode: z.string().min(1, "Source code is required").max(PROBLEM_LIMITS.maxSourceChars) })
  .strict();
export const referenceSolutionUpdateSchema = z
  .object({ language: z.enum(LANGUAGES), sourceCode: z.string().min(1).max(PROBLEM_LIMITS.maxSourceChars) })
  .partial()
  .strict();
export const publishProblemSchema = z.object({ acknowledgePendingValidation: z.boolean().default(false) }).strict();

// ---------- Readiness ----------
export type ReadinessState = "pass" | "fail" | "pending";
export interface ReadinessCheck { key: string; label: string; state: ReadinessState; detail?: string }
export interface ProblemReadiness {
  /** All checks pass, including real reference validation. */
  ready: boolean;
  /** Everything passes except validation that needs the (unavailable) execution engine. */
  readyExceptValidation: boolean;
  engineAvailable: boolean;
  checks: ReadinessCheck[];
}

// ---------- Tests ----------
export const TEST_STATUSES = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export type TestStatus = (typeof TEST_STATUSES)[number];
export const TEST_SCORING = ["PARTIAL", "ALL_OR_NOTHING"] as const;
export const SUBMISSION_POLICIES = ["BEST", "LAST"] as const;

const isoDate = z.coerce.date({ errorMap: () => ({ message: "Enter a valid date and time" }) });
const testFields = {
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(150),
  description: z.string().trim().max(10_000).nullable(),
  startsAt: isoDate,
  endsAt: isoDate,
  durationMinutes: z.coerce.number().int().min(5, "At least 5 minutes").max(24 * 60, "At most 24 hours"),
  allowedLanguages: z.array(z.enum(LANGUAGES)).min(1, "Allow at least one language").transform((l) => [...new Set(l)]),
  maxSubmissionsPerProblem: z.coerce.number().int().min(1).max(500).nullable(),
  scoringMode: z.enum(TEST_SCORING),
  submissionPolicy: z.enum(SUBMISSION_POLICIES),
  wrongAttemptPenalty: z.coerce.number().int().min(0).max(100),
  allowCodeJoin: z.boolean(),
  /** Plain text in the request only; stored as an Argon2id hash. null removes the password. */
  accessPassword: z.string().min(4, "Use at least 4 characters").max(64).nullable(),
};
const windowCheck = (d: { startsAt?: Date; endsAt?: Date; durationMinutes?: number }, ctx: z.RefinementCtx) => {
  if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) ctx.addIssue({ code: "custom", path: ["endsAt"], message: "Closing time must be after the opening time" });
  if (d.startsAt && d.endsAt && d.durationMinutes && d.durationMinutes * 60_000 > d.endsAt.getTime() - d.startsAt.getTime())
    ctx.addIssue({ code: "custom", path: ["durationMinutes"], message: "Duration can't be longer than the time between opening and closing" });
};
export const testCreateSchema = z
  .object({ ...testFields, problems: z.array(z.object({ problemId: z.string().min(1), marks: z.coerce.number().int().min(1).max(1000).optional() }).strict()).max(50).optional() })
  .partial({ description: true, allowedLanguages: true, maxSubmissionsPerProblem: true, scoringMode: true, submissionPolicy: true, wrongAttemptPenalty: true, allowCodeJoin: true, accessPassword: true })
  .strict()
  .superRefine(windowCheck);
export const testUpdateSchema = z.object(testFields).partial().strict().superRefine(windowCheck);
export const testProblemsPutSchema = z
  .object({ problems: z.array(z.object({ problemId: z.string().min(1), marks: z.coerce.number().int().min(1).max(1000) }).strict()).max(50) })
  .strict()
  .refine((d) => new Set(d.problems.map((p) => p.problemId)).size === d.problems.length, { message: "A problem can only be added once", path: ["problems"] });
export const testListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(TEST_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export const assignStudentsSchema = z.object({ studentIds: z.array(z.string().min(1)).min(1, "Select at least one student").max(500) }).strict();
export const joinTestSchema = z.object({ accessCode: z.string().trim().toUpperCase().max(12).optional(), password: z.string().max(64).optional() }).strict();
export const joinByCodeSchema = z.object({ accessCode: z.string().trim().toUpperCase().min(4, "Enter the access code").max(12), password: z.string().max(64).optional() }).strict();

/** Student-facing state of a test, computed from server time. */
export type TestWindowState = "UPCOMING" | "OPEN" | "CLOSED";

// ---------- Module 4: execution ----------
export const SUBMISSION_STATUSES = ["QUEUED", "RUNNING", "ACCEPTED", "WRONG_ANSWER", "COMPILATION_ERROR", "RUNTIME_ERROR", "TIME_LIMIT_EXCEEDED", "MEMORY_LIMIT_EXCEEDED", "OUTPUT_LIMIT_EXCEEDED", "INTERNAL_ERROR", "CANCELLED"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];
export const TERMINAL_STATUSES: SubmissionStatus[] = ["ACCEPTED", "WRONG_ANSWER", "COMPILATION_ERROR", "RUNTIME_ERROR", "TIME_LIMIT_EXCEEDED", "MEMORY_LIMIT_EXCEEDED", "OUTPUT_LIMIT_EXCEEDED", "INTERNAL_ERROR", "CANCELLED"];
export const EXECUTION_LIMITS = { maxSourceChars: PROBLEM_LIMITS.maxSourceChars, maxStdinChars: 65_536 } as const;

export const runCodeSchema = z.object({
  language: z.enum(LANGUAGES),
  sourceCode: z.string().min(1, "Write some code first").max(EXECUTION_LIMITS.maxSourceChars, "Source code is too large"),
  stdin: z.string().max(EXECUTION_LIMITS.maxStdinChars, "Custom input is too large (max 64 KB)").default(""),
  problemId: z.string().min(1).max(40).optional(),
  testId: z.string().min(1).max(40).optional(),
}).strict();

export const submitCodeSchema = z.object({
  problemId: z.string().min(1).max(40),
  testId: z.string().min(1).max(40).optional(),
  language: z.enum(LANGUAGES),
  sourceCode: z.string().min(1, "Write some code first").max(EXECUTION_LIMITS.maxSourceChars, "Source code is too large"),
}).strict();

export const submissionListQuerySchema = z.object({
  problemId: z.string().max(40).optional(),
  testId: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export const IDEMPOTENCY_HEADER = "Idempotency-Key";
