/**
 * Scoring formulas (see docs/SCORING_DOCUMENTATION.md). Pure functions: no I/O, fully unit-tested.
 */
export type ScoringMode = "PARTIAL" | "ALL_OR_NOTHING";
export type SubmissionPolicy = "BEST" | "LAST";

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface CaseOutcome { weight: number; passed: boolean }

/** Raw score of one submission: PARTIAL = marks × passedWeight / totalWeight; ALL_OR_NOTHING = marks if all pass else 0. */
export function rawScore(cases: CaseOutcome[], marks: number, mode: ScoringMode): number {
  if (!cases.length) return 0;
  if (mode === "ALL_OR_NOTHING") return cases.every((c) => c.passed) ? marks : 0;
  const total = cases.reduce((s, c) => s + c.weight, 0);
  if (total <= 0) return 0;
  const passed = cases.reduce((s, c) => s + (c.passed ? c.weight : 0), 0);
  return round2((marks * passed) / total);
}

/** Penalised score: raw − marks × penalty% × previousWrongAttempts, never below 0. */
export function applyPenalty(raw: number, marks: number, penaltyPercent: number, previousWrongAttempts: number): number {
  if (penaltyPercent <= 0 || previousWrongAttempts <= 0) return round2(raw);
  return round2(Math.max(0, raw - (marks * penaltyPercent * previousWrongAttempts) / 100));
}

export interface GradedSubmission {
  id: string;
  /** Order of submission (attemptNumber). */
  attemptNumber: number;
  rawScore: number;
  /** Whether the submission earned full marks. */
  accepted: boolean;
  /** Compilation errors don't count as wrong attempts (like ICPC); internal errors are excluded entirely. */
  compilationError: boolean;
}

export interface ProblemScore { score: number; countedSubmissionId: string | null; wrongAttempts: number; graded: number; perSubmission: { id: string; score: number; previousWrong: number }[] }

/**
 * Counted score for one problem in one attempt, recomputed from the full ordered list (idempotent:
 * reprocessing a job or recomputing twice can never double-count).
 * - previousWrong(k) = number of earlier submissions that were neither accepted nor compilation errors.
 * - BEST: max penalised score (earliest wins ties). LAST: the latest graded submission's penalised score.
 */
export function problemScore(subs: GradedSubmission[], marks: number, policy: SubmissionPolicy, penaltyPercent: number): ProblemScore {
  const ordered = [...subs].sort((a, b) => a.attemptNumber - b.attemptNumber);
  let wrong = 0;
  const per: ProblemScore["perSubmission"] = [];
  for (const s of ordered) {
    per.push({ id: s.id, score: applyPenalty(s.rawScore, marks, penaltyPercent, wrong), previousWrong: wrong });
    if (!s.accepted && !s.compilationError) wrong++;
  }
  if (!per.length) return { score: 0, countedSubmissionId: null, wrongAttempts: 0, graded: 0, perSubmission: [] };
  let counted = per[per.length - 1]!;
  if (policy === "BEST") for (const p of per) if (p.score > counted.score || (p.score === counted.score && per.indexOf(p) < per.indexOf(counted))) counted = p;
  return { score: counted.score, countedSubmissionId: counted.id, wrongAttempts: wrong, graded: per.length, perSubmission: per };
}

/** Personal deadline: start + duration, capped at the test's closing time. */
export const personalDeadline = (startedAt: Date, durationMinutes: number, endsAt: Date) => new Date(Math.min(startedAt.getTime() + durationMinutes * 60_000, endsAt.getTime()));
