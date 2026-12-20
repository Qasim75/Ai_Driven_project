import { Router, type Request } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { notFound } from "../../lib/errors";
import { loadOwnedTest } from "../tests/tests.service";
import { loadManagedProblem, type Viewer } from "../problems/problem.access";

const viewer = (req: Request): Viewer => ({ userId: req.auth!.userId, role: req.auth!.role });
const num = (d: unknown) => (d === null || d === undefined ? null : Number(d));
const summary = (s: { id: string; studentId: string; problemId: string; attemptNumber: number; language: string; status: string; passedCount: number; totalCount: number; score: unknown; totalMarks: number; penaltyPercent: number; executionTimeMs: number | null; memoryKb: number | null; submittedAt: Date; completedAt: Date | null; student?: { name: string; email: string } }) => ({
  id: s.id, studentId: s.studentId, student: s.student, problemId: s.problemId, attemptNumber: s.attemptNumber, language: s.language, status: s.status,
  passedCount: s.passedCount, totalCount: s.totalCount, score: num(s.score), totalMarks: s.totalMarks, penaltyPercent: s.penaltyPercent,
  executionTimeMs: s.executionTimeMs, memoryKb: s.memoryKb, submittedAt: s.submittedAt, completedAt: s.completedAt,
});

/** Teacher views of student work: only for tests/problems the teacher owns (admins: all). */
export const teacherResultsRouter = Router();

teacherResultsRouter.get("/tests/:id/results", async (req, res, next) => {
  try {
    const t = await loadOwnedTest(req.params.id, viewer(req));
    const problems = await prisma.testProblem.findMany({ where: { testId: t.id }, orderBy: { order: "asc" }, include: { problem: { select: { id: true, title: true } } } });
    const rows = await prisma.testAssignment.findMany({ where: { testId: t.id }, orderBy: { assignedAt: "asc" }, include: { student: { select: { id: true, name: true, email: true } }, attempt: { include: { problemScores: true } } } });
    const counts = await prisma.submission.groupBy({ by: ["studentId"], where: { testId: t.id }, _count: { _all: true } });
    const now = new Date();
    res.json({
      problems: problems.map((p) => ({ problemId: p.problemId, title: p.problem.title, marks: p.marks })),
      totalMarks: problems.reduce((s, p) => s + p.marks, 0),
      rows: rows.map((a) => ({
        student: a.student, assignmentStatus: a.status,
        attempt: a.attempt ? { startedAt: a.attempt.startedAt, deadlineAt: a.attempt.deadlineAt, completedAt: a.attempt.completedAt, status: a.attempt.status === "IN_PROGRESS" && now >= a.attempt.deadlineAt ? "EXPIRED" : a.attempt.status } : null,
        scores: problems.map((p) => { const ps = a.attempt?.problemScores.find((x) => x.problemId === p.problemId); return { problemId: p.problemId, score: ps ? Number(ps.score) : null, graded: ps?.gradedSubmissions ?? 0 }; }),
        total: a.attempt ? Math.round(a.attempt.problemScores.reduce((s, x) => s + Number(x.score), 0) * 100) / 100 : null,
        submissions: counts.find((c) => c.studentId === a.studentId)?._count._all ?? 0,
      })),
    });
  } catch (e) { next(e); }
});

teacherResultsRouter.get("/tests/:id/submissions", async (req, res, next) => {
  try {
    const t = await loadOwnedTest(req.params.id, viewer(req));
    const q = z.object({ studentId: z.string().max(40).optional(), problemId: z.string().max(40).optional() }).parse(req.query);
    const items = await prisma.submission.findMany({ where: { testId: t.id, ...q }, orderBy: { submittedAt: "desc" }, take: 200, include: { student: { select: { name: true, email: true } } } });
    res.json({ items: items.map(summary) });
  } catch (e) { next(e); }
});

teacherResultsRouter.get("/problems/:id/submissions", async (req, res, next) => {
  try {
    const p = await loadManagedProblem(req.params.id, viewer(req));
    const items = await prisma.submission.findMany({ where: { problemId: p.id }, orderBy: { submittedAt: "desc" }, take: 200, include: { student: { select: { name: true, email: true } } } });
    res.json({ items: items.map(summary) });
  } catch (e) { next(e); }
});

/** Full detail for the owner of the test (or of the problem, for practice submissions), or an admin. */
teacherResultsRouter.get("/submissions/:id", async (req, res, next) => {
  try {
    const v = viewer(req);
    const s = await prisma.submission.findUnique({ where: { id: req.params.id }, include: { results: { orderBy: { ordinal: "asc" } }, student: { select: { name: true, email: true } }, problem: { select: { title: true, authorId: true } }, test: { select: { createdById: true, title: true } } } });
    const allowed = s && (v.role === "ADMIN" || (s.test ? s.test.createdById === v.userId : s.problem.authorId === v.userId));
    if (!s || !allowed) throw notFound("Submission not found");
    res.json({ submission: { ...summary(s), problemTitle: s.problem.title, testTitle: s.test?.title ?? null, sourceCode: s.sourceCode, rawScore: num(s.rawScore), errorMessage: s.errorMessage,
      results: s.results.map((r) => ({ ordinal: r.ordinal, isHidden: r.isHidden, weight: r.weight, status: r.status, executionTimeMs: r.executionTimeMs, memoryKb: r.memoryKb, awardedWeight: r.awardedWeight, testCaseId: r.testCaseId })) } });
  } catch (e) { next(e); }
});
