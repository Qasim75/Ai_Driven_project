import { Router, type Request } from "express";
import argon2 from "argon2";
import type { RateLimitRequestHandler } from "express-rate-limit";
import { z } from "zod";
import { joinByCodeSchema, joinTestSchema } from "@vn/shared";
import { authorize } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { AppError, notFound } from "../../lib/errors";
import { toStudentProblem, toStudentProblemListItem } from "../problems/problem.serializers";
import { windowState } from "../tests/tests.service";
import { studentExecutionRouter } from "../submissions/student-execution.routes";

/**
 * Student-only area. Every response here goes through allowlisting serializers:
 * no hidden test cases, reference solutions, teacher notes, access codes or password hashes.
 * Anything a student isn't entitled to returns 404, so existence isn't revealed either.
 */
const sid = (req: Request) => req.auth!.userId;
const VISIBLE_TEST_STATUSES = ["PUBLISHED", "ARCHIVED"] as const;

type StudentTestRow = {
  id: string; title: string; description: string | null; startsAt: Date; endsAt: Date; durationMinutes: number; allowedLanguages: string[];
  maxSubmissionsPerProblem: number | null; scoringMode: string; submissionPolicy: string; wrongAttemptPenalty: number; status: string;
  passwordHash: string | null; createdBy: { name: string }; _count?: { problems: number };
};

const toStudentTest = (t: StudentTestRow, a: { status: string; source: string; joinedAt: Date | null }) => ({
  id: t.id, title: t.title, description: t.description, teacher: { name: t.createdBy.name },
  startsAt: t.startsAt, endsAt: t.endsAt, durationMinutes: t.durationMinutes, allowedLanguages: t.allowedLanguages,
  maxSubmissionsPerProblem: t.maxSubmissionsPerProblem, scoringMode: t.scoringMode, submissionPolicy: t.submissionPolicy,
  wrongAttemptPenalty: t.wrongAttemptPenalty, requiresPassword: Boolean(t.passwordHash),
  archived: t.status === "ARCHIVED", windowState: windowState(t), problemCount: t._count?.problems,
  assignment: { status: a.status, source: a.source, joinedAt: a.joinedAt },
});

/** Shared join checks: published, open right now (server time), and password if one is set. */
async function checkJoinable(t: { status: string; startsAt: Date; endsAt: Date; passwordHash: string | null }, password?: string) {
  if (t.status !== "PUBLISHED") throw notFound("Test not found");
  const state = windowState(t);
  if (state === "UPCOMING") throw new AppError(409, "TEST_NOT_OPEN", "This test hasn't opened yet.");
  if (state === "CLOSED") throw new AppError(409, "TEST_CLOSED", "This test has closed.");
  if (t.passwordHash && !(password && (await argon2.verify(t.passwordHash, password)))) {
    throw new AppError(403, "INVALID_TEST_PASSWORD", "The access password is incorrect.");
  }
}

/** A student may open a problem if it's a published practice problem, or part of a test they joined that has opened. */
async function authorizedProblem(studentId: string, problemId: string, testId?: string) {
  const p = await prisma.problem.findUnique({ where: { id: problemId } });
  if (!p) return null;
  const now = new Date();
  const viaTests = await prisma.testProblem.findMany({
    where: { problemId, ...(testId ? { testId } : {}), test: { status: { in: [...VISIBLE_TEST_STATUSES] }, startsAt: { lte: now }, assignments: { some: { studentId, status: "JOINED" } } } },
    include: { test: { select: { allowedLanguages: true } } },
  });
  if (viaTests.length) return { problem: p, languages: p.enabledLanguages.filter((l) => viaTests.some((tp) => tp.test.allowedLanguages.includes(l))) };
  if (!testId && p.status === "PUBLISHED" && p.practiceEnabled) return { problem: p, languages: p.enabledLanguages };
  return null;
}

export function studentRouter(sensitiveLimiter: RateLimitRequestHandler) {
  const r = Router();
  r.use(...authorize("STUDENT"));
  r.use(studentExecutionRouter());

  r.get("/overview", async (req, res, next) => {
    try {
      const activity = await prisma.auditLog.findMany({ where: { actorId: sid(req) }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, action: true, createdAt: true } });
      res.json({ activity });
    } catch (e) { next(e); }
  });

  r.get("/tests", async (req, res, next) => {
    try {
      const rows = await prisma.testAssignment.findMany({
        where: { studentId: sid(req), OR: [{ test: { status: "PUBLISHED" } }, { test: { status: "ARCHIVED" }, status: "JOINED" }] },
        include: { test: { include: { createdBy: { select: { name: true } }, _count: { select: { problems: true } } } } },
        orderBy: { test: { startsAt: "asc" } },
      });
      res.json({ items: rows.map((a) => toStudentTest(a.test, a)), serverTime: new Date() });
    } catch (e) { next(e); }
  });

  r.post("/tests/join-by-code", sensitiveLimiter, validateBody(joinByCodeSchema), async (req, res, next) => {
    try {
      const t = await prisma.test.findUnique({ where: { accessCode: req.body.accessCode } });
      // One message for "no such code" and "code joining disabled", so codes can't be probed.
      if (!t || !t.allowCodeJoin || t.status !== "PUBLISHED") throw new AppError(404, "INVALID_ACCESS_CODE", "That access code isn't valid.");
      await checkJoinable(t, req.body.password);
      const existing = await prisma.testAssignment.findUnique({ where: { testId_studentId: { testId: t.id, studentId: sid(req) } } });
      if (existing?.status === "JOINED") return res.json({ testId: t.id, alreadyJoined: true });
      await prisma.testAssignment.upsert({
        where: { testId_studentId: { testId: t.id, studentId: sid(req) } },
        update: { status: "JOINED", joinedAt: new Date() },
        create: { testId: t.id, studentId: sid(req), status: "JOINED", source: "ACCESS_CODE", joinedAt: new Date() },
      });
      await audit({ actorId: sid(req), action: "test.join", entity: "Test", entityId: t.id, metadata: { via: "access_code" }, ipAddress: req.ip });
      res.status(201).json({ testId: t.id });
    } catch (e) { next(e); }
  });

  r.get("/tests/:id", async (req, res, next) => {
    try {
      const a = await prisma.testAssignment.findUnique({
        where: { testId_studentId: { testId: req.params.id, studentId: sid(req) } },
        include: { test: { include: { createdBy: { select: { name: true } }, _count: { select: { problems: true } } } } },
      });
      if (!a || !VISIBLE_TEST_STATUSES.includes(a.test.status as never) || (a.test.status === "ARCHIVED" && a.status !== "JOINED")) throw notFound("Test not found");
      const now = new Date();
      // Problem titles are revealed only to joined students once the test has opened.
      const showProblems = a.status === "JOINED" && now >= a.test.startsAt;
      const problems = showProblems
        ? (await prisma.testProblem.findMany({ where: { testId: a.testId }, orderBy: { order: "asc" }, include: { problem: true } }))
            .map((tp) => ({ ...toStudentProblemListItem(tp.problem), marks: tp.marks, order: tp.order }))
        : [];
      res.json({ test: toStudentTest(a.test, a), problems, serverTime: now });
    } catch (e) { next(e); }
  });

  r.post("/tests/:id/join", sensitiveLimiter, validateBody(joinTestSchema), async (req, res, next) => {
    try {
      const a = await prisma.testAssignment.findUnique({ where: { testId_studentId: { testId: req.params.id, studentId: sid(req) } }, include: { test: true } });
      if (!a) throw notFound("Test not found");
      if (a.status === "JOINED") return res.json({ testId: a.testId, alreadyJoined: true });
      await checkJoinable(a.test, req.body.password);
      await prisma.testAssignment.update({ where: { id: a.id }, data: { status: "JOINED", joinedAt: new Date() } });
      await audit({ actorId: sid(req), action: "test.join", entity: "Test", entityId: a.testId, metadata: { via: "assignment" }, ipAddress: req.ip });
      res.json({ testId: a.testId });
    } catch (e) { next(e); }
  });

  /** Library: published practice problems + problems of tests the student joined that have opened. */
  r.get("/problems", async (req, res, next) => {
    try {
      const now = new Date();
      const [practice, viaTests] = await Promise.all([
        prisma.problem.findMany({ where: { status: "PUBLISHED", practiceEnabled: true }, orderBy: { title: "asc" } }),
        prisma.testProblem.findMany({
          where: { test: { status: { in: [...VISIBLE_TEST_STATUSES] }, startsAt: { lte: now }, assignments: { some: { studentId: sid(req), status: "JOINED" } } } },
          include: { problem: true, test: { select: { id: true, title: true } } },
        }),
      ]);
      const map = new Map<string, ReturnType<typeof toStudentProblemListItem> & { sources: { kind: "practice" | "test"; testId?: string; testTitle?: string }[] }>();
      for (const p of practice) map.set(p.id, { ...toStudentProblemListItem(p), sources: [{ kind: "practice" }] });
      for (const tp of viaTests) {
        const item = map.get(tp.problemId) ?? { ...toStudentProblemListItem(tp.problem), sources: [] };
        item.sources.push({ kind: "test", testId: tp.test.id, testTitle: tp.test.title });
        map.set(tp.problemId, item);
      }
      res.json({ items: [...map.values()] });
    } catch (e) { next(e); }
  });

  r.get("/problems/:id", async (req, res, next) => {
    try {
      const { testId } = z.object({ testId: z.string().max(40).optional() }).parse(req.query);
      const auth = await authorizedProblem(sid(req), req.params.id, testId);
      if (!auth) throw notFound("Problem not found");
      const [publicCases, starters] = await Promise.all([
        // Hidden cases are excluded in the query itself, not filtered afterwards.
        prisma.testCase.findMany({ where: { problemId: auth.problem.id, isHidden: false }, orderBy: { order: "asc" }, select: { input: true, expectedOutput: true, description: true, order: true } }),
        prisma.problemStarterCode.findMany({ where: { problemId: auth.problem.id } }),
      ]);
      res.json({ problem: toStudentProblem(auth.problem, publicCases, starters, auth.languages) });
    } catch (e) { next(e); }
  });

  return r;
}
