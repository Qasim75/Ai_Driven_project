import { describe, expect, it } from "vitest";
import { applyPenalty, personalDeadline, problemScore, rawScore, type GradedSubmission } from "../src/scoring";

const sub = (n: number, raw: number, marks = 100, extra: Partial<GradedSubmission> = {}): GradedSubmission => ({ id: `s${n}`, attemptNumber: n, rawScore: raw, accepted: raw === marks, compilationError: false, ...extra });

describe("scoring", () => {
  it("partial scoring uses weights; all-or-nothing needs every case", () => {
    const cases = [{ weight: 1, passed: true }, { weight: 1, passed: true }, { weight: 2, passed: false }];
    expect(rawScore(cases, 100, "PARTIAL")).toBe(50);
    expect(rawScore(cases, 30, "PARTIAL")).toBe(15);
    expect(rawScore([{ weight: 1, passed: true }, { weight: 2, passed: true }, { weight: 3, passed: false }], 10, "PARTIAL")).toBe(5);
    expect(rawScore([{ weight: 1, passed: true }, { weight: 2, passed: false }], 10, "PARTIAL")).toBe(3.33);
    expect(rawScore(cases, 100, "ALL_OR_NOTHING")).toBe(0);
    expect(rawScore(cases.map((c) => ({ ...c, passed: true })), 100, "ALL_OR_NOTHING")).toBe(100);
    expect(rawScore([], 100, "PARTIAL")).toBe(0);
  });
  it("penalty subtracts marks × % per previous wrong attempt, floored at 0", () => {
    expect(applyPenalty(100, 100, 10, 2)).toBe(80);
    expect(applyPenalty(30, 100, 20, 2)).toBe(0);
    expect(applyPenalty(50, 40, 0, 5)).toBe(50);
  });
  it("BEST takes the highest penalised score; LAST takes the latest", () => {
    const subs = [sub(1, 40), sub(2, 100), sub(3, 60)];
    expect(problemScore(subs, 100, "BEST", 0)).toMatchObject({ score: 100, countedSubmissionId: "s2", wrongAttempts: 2, graded: 3 });
    expect(problemScore(subs, 100, "LAST", 0)).toMatchObject({ score: 60, countedSubmissionId: "s3" });
  });
  it("penalties depend on earlier wrong attempts only; compilation errors don't count as wrong", () => {
    const subs = [sub(1, 0, 100, { compilationError: true }), sub(2, 50), sub(3, 100)];
    const r = problemScore(subs, 100, "BEST", 10);
    expect(r.perSubmission.map((p) => [p.id, p.score, p.previousWrong])).toEqual([["s1", 0, 0], ["s2", 50, 0], ["s3", 90, 1]]);
    expect(r.score).toBe(90);
  });
  it("is order-independent and idempotent (recomputing gives the same result)", () => {
    const subs = [sub(3, 70), sub(1, 20), sub(2, 100)];
    expect(problemScore(subs, 100, "LAST", 5)).toEqual(problemScore([...subs].reverse(), 100, "LAST", 5));
    expect(problemScore([], 100, "BEST", 0)).toMatchObject({ score: 0, countedSubmissionId: null });
  });
  it("personal deadline = start + duration, capped at test end", () => {
    const start = new Date("2026-01-01T10:00:00Z");
    expect(personalDeadline(start, 60, new Date("2026-01-01T12:00:00Z")).toISOString()).toBe("2026-01-01T11:00:00.000Z");
    expect(personalDeadline(start, 60, new Date("2026-01-01T10:30:00Z")).toISOString()).toBe("2026-01-01T10:30:00.000Z");
  });
});
