import { Router, type Request } from "express";
import argon2 from "argon2";
import { z } from "zod";
import { assignStudentsSchema, LANGUAGE_INFO, testCreateSchema, testListQuerySchema, testProblemsPutSchema, testUpdateSchema } from "@vn/shared";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { AppError, badRequest, conflict } from "../../lib/errors";
import type { Viewer } from "../problems/problem.access";
import { assertEditable, assertUsableProblems, generateAccessCode, loadOwnedTest, windowState } from "./tests.service";

const viewer = (req: Request): Viewer => ({ userId: req.auth!.userId, role: req.auth!.role });
const HASH = { type: argon2.argon2id } as const;

const DETAIL_INCLUDE = {
  problems: { orderBy: { order: "asc" as const }, include: { problem: { select: { id: true, title: true, difficulty: true, status: true, marks: true, enabledLanguages: true, author: { select: { name: true } } } } } },
  _count: { select: { assignments: true } },
};

type TestRow = Awaited<ReturnType<typeof prisma.test.findUniqueOrThrow<{ where: { id: string }; include: typeof DETAIL_INCLUDE }>>>;

/** Teacher serializer: everything except the password hash (exposed only as hasPassword). */
async function toTeacherTest(t: TestRow) {
  const joined = await prisma.testAssignment.count({ where: { testId: t.id, status: "JOINED" } });
  const { passwordHash, problems, _count, ...rest } = t;
  return {
    ...rest, hasPassword: Boolean(passwordHash), windowState: windowState(t),
    totalMarks: problems.reduce((s, p) => s + p.marks, 0),
    problems: problems.map((tp) => ({ problemId: tp.problemId, order: tp.order, marks: tp.marks, problem: tp.problem })),
    assignmentCounts: { assigned: _count.assignments, joined },
  };
}

async function detail(id: string) {
  return toTeacherTest(await prisma.test.findUniqueOrThrow({ where: { id }, include: DETAIL_INCLUDE }));
}

export const testsRouter = Router();

testsRouter.get("/", async (req, res, next) => {
  try {
    const v = viewer(req);
    const q = testListQuerySchema.parse(req.query);
    const where = { ...(v.role === "ADMIN" ? {} : { createdById: v.userId }), ...(q.status ? { status: q.status } : {}), ...(q.q ? { title: { contains: q.q, mode: "insensitive" as const } } : {}) };
    const [items, total] = await prisma.$transaction([
      prisma.test.findMany({ where, orderBy: { startsAt: "desc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { _count: { select: { problems: true, assignments: true } } } }),
      prisma.test.count({ where }),
    ]);
    res.json({
      items: items.map(({ passwordHash, _count, ...t }) => ({ ...t, hasPassword: Boolean(passwordHash), windowState: windowState(t), problemCount: _count.problems, assignedCount: _count.assignments })),
      total, page: q.page, pageSize: q.pageSize, serverTime: new Date(),
    });
  } catch (e) { next(e); }
});

testsRouter.post("/", validateBody(testCreateSchema), async (req, res, next) => {
  try {
    const v = viewer(req);
    const { problems = [], accessPassword, ...rest } = req.body as z.infer<typeof testCreateSchema>;
    const usable = await assertUsableProblems(problems.map((p) => p.problemId), v);
    const t = await prisma.$transaction(async (tx) => {
      const test = await tx.test.create({
        data: { ...rest, accessCode: await generateAccessCode(tx), passwordHash: accessPassword ? await argon2.hash(accessPassword, HASH) : null, createdById: v.userId },
      });
      if (problems.length) {
        await tx.testProblem.createMany({ data: problems.map((p, i) => ({ testId: test.id, problemId: p.problemId, order: i, marks: p.marks ?? usable.find((u) => u.id === p.problemId)!.marks })) });
      }
      return test;
    });
    await audit({ actorId: v.userId, action: "test.create", entity: "Test", entityId: t.id, ipAddress: req.ip });
    res.status(201).json({ test: await detail(t.id) });
  } catch (e) { next(e); }
});

testsRouter.get("/:id", async (req, res, next) => {
  try {
    const t = await loadOwnedTest(req.params.id, viewer(req));
    res.json({ test: await detail(t.id), serverTime: new Date() });
  } catch (e) { next(e); }
});

testsRouter.patch("/:id", validateBody(testUpdateSchema), async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    assertEditable(t);
    const { accessPassword, ...rest } = req.body as z.infer<typeof testUpdateSchema>;
    if (!Object.keys(req.body).length) throw badRequest("Nothing to update");
    // Re-check the time window against the merged values (the schema only sees fields that were sent).
    const startsAt = rest.startsAt ?? t.startsAt, endsAt = rest.endsAt ?? t.endsAt, duration = rest.durationMinutes ?? t.durationMinutes;
    if (endsAt <= startsAt) throw badRequest("Closing time must be after the opening time", [{ path: "endsAt", message: "Closing time must be after the opening time" }]);
    if (duration * 60_000 > endsAt.getTime() - startsAt.getTime()) throw badRequest("Duration is longer than the test window", [{ path: "durationMinutes", message: "Duration can't be longer than the time between opening and closing" }]);
    if (t.status === "PUBLISHED" && startsAt <= new Date()) throw badRequest("A published test's opening time must stay in the future", [{ path: "startsAt", message: "Must be in the future" }]);
    const data: Record<string, unknown> = { ...rest };
    if (accessPassword !== undefined) data.passwordHash = accessPassword ? await argon2.hash(accessPassword, HASH) : null;
    await prisma.test.update({ where: { id: t.id }, data });
    await audit({ actorId: v.userId, action: "test.update", entity: "Test", entityId: t.id, metadata: { fields: Object.keys(req.body).map((k) => (k === "accessPassword" ? "accessPassword(set)" : k)) }, ipAddress: req.ip });
    res.json({ test: await detail(t.id) });
  } catch (e) { next(e); }
});

/** Replaces the problem list: add, remove, order (array order) and marks in one call. */
testsRouter.put("/:id/problems", validateBody(testProblemsPutSchema), async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    assertEditable(t);
    const list = (req.body as z.infer<typeof testProblemsPutSchema>).problems;
    const usable = await assertUsableProblems(list.map((p) => p.problemId), v);
    if (t.status === "PUBLISHED" && usable.some((p) => p.status !== "PUBLISHED")) throw badRequest("A published test can only contain published problems");
    await prisma.$transaction([
      prisma.testProblem.deleteMany({ where: { testId: t.id } }),
      prisma.testProblem.createMany({ data: list.map((p, i) => ({ testId: t.id, problemId: p.problemId, order: i, marks: p.marks })) }),
    ]);
    await audit({ actorId: v.userId, action: "test.problems_update", entity: "Test", entityId: t.id, metadata: { count: list.length }, ipAddress: req.ip });
    res.json({ test: await detail(t.id) });
  } catch (e) { next(e); }
});

testsRouter.post("/:id/duplicate", async (req, res, next) => {
  try {
    const v = viewer(req);
    const src = await loadOwnedTest(req.params.id, v);
    const problems = await prisma.testProblem.findMany({ where: { testId: src.id }, orderBy: { order: "asc" }, include: { problem: { select: { status: true } } } });
    const copy = await prisma.$transaction(async (tx) => {
      const t = await tx.test.create({
        data: {
          title: `Copy of ${src.title}`.slice(0, 150), description: src.description, startsAt: src.startsAt, endsAt: src.endsAt, durationMinutes: src.durationMinutes,
          allowedLanguages: src.allowedLanguages, maxSubmissionsPerProblem: src.maxSubmissionsPerProblem, scoringMode: src.scoringMode,
          submissionPolicy: src.submissionPolicy, wrongAttemptPenalty: src.wrongAttemptPenalty, allowCodeJoin: src.allowCodeJoin,
          accessCode: await generateAccessCode(tx), createdById: v.userId, sourceTestId: src.id, // password and assignments are not copied
        },
      });
      const keep = problems.filter((p) => p.problem.status !== "ARCHIVED");
      if (keep.length) await tx.testProblem.createMany({ data: keep.map((p, i) => ({ testId: t.id, problemId: p.problemId, order: i, marks: p.marks })) });
      return t;
    });
    await audit({ actorId: v.userId, action: "test.duplicate", entity: "Test", entityId: copy.id, metadata: { sourceId: src.id }, ipAddress: req.ip });
    res.status(201).json({ test: await detail(copy.id) });
  } catch (e) { next(e); }
});

testsRouter.post("/:id/publish", async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    if (t.status !== "DRAFT") throw conflict(t.status === "PUBLISHED" ? "Already published" : "Archived tests can't be published");
    const problems = await prisma.testProblem.findMany({ where: { testId: t.id }, include: { problem: true } });
    const issues: { path: string; message: string }[] = [];
    const now = new Date();
    if (!problems.length) issues.push({ path: "problems", message: "Add at least one problem" });
    for (const tp of problems) {
      if (tp.problem.status !== "PUBLISHED") issues.push({ path: "problems", message: `"${tp.problem.title}" is not published` });
      const missing = t.allowedLanguages.filter((l) => !tp.problem.enabledLanguages.includes(l));
      if (missing.length) issues.push({ path: "allowedLanguages", message: `"${tp.problem.title}" doesn't support ${missing.map((l) => LANGUAGE_INFO[l].label).join(", ")}` });
    }
    if (t.endsAt <= now) issues.push({ path: "endsAt", message: "The closing time has already passed" });
    if (t.endsAt <= t.startsAt) issues.push({ path: "endsAt", message: "Closing time must be after the opening time" });
    if (t.durationMinutes * 60_000 > t.endsAt.getTime() - t.startsAt.getTime()) issues.push({ path: "durationMinutes", message: "Duration is longer than the test window" });
    if (issues.length) throw new AppError(400, "NOT_READY", "The test is not ready to publish.", issues);
    await prisma.test.update({ where: { id: t.id }, data: { status: "PUBLISHED", publishedAt: now } });
    await audit({ actorId: v.userId, action: "test.publish", entity: "Test", entityId: t.id, ipAddress: req.ip });
    res.json({ test: await detail(t.id) });
  } catch (e) { next(e); }
});

testsRouter.post("/:id/archive", async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    if (t.status === "ARCHIVED") throw conflict("Already archived");
    await prisma.test.update({ where: { id: t.id }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    await audit({ actorId: v.userId, action: "test.archive", entity: "Test", entityId: t.id, ipAddress: req.ip });
    res.json({ test: await detail(t.id) });
  } catch (e) { next(e); }
});

testsRouter.post("/:id/access-code", async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    if (t.status === "ARCHIVED" || windowState(t) === "CLOSED") throw conflict("This test is closed");
    await prisma.test.update({ where: { id: t.id }, data: { accessCode: await generateAccessCode() } });
    await audit({ actorId: v.userId, action: "test.access_code_regenerate", entity: "Test", entityId: t.id, ipAddress: req.ip });
    res.json({ test: await detail(t.id) });
  } catch (e) { next(e); }
});

// ---------- Assignments ----------
testsRouter.get("/:id/assignments", async (req, res, next) => {
  try {
    const t = await loadOwnedTest(req.params.id, viewer(req));
    const rows = await prisma.testAssignment.findMany({ where: { testId: t.id }, orderBy: { assignedAt: "asc" }, include: { student: { select: { id: true, name: true, email: true } } } });
    res.json({ items: rows.map((a) => ({ studentId: a.studentId, name: a.student.name, email: a.student.email, status: a.status, source: a.source, assignedAt: a.assignedAt, joinedAt: a.joinedAt })) });
  } catch (e) { next(e); }
});

testsRouter.post("/:id/assignments", validateBody(assignStudentsSchema), async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    if (t.status === "ARCHIVED" || windowState(t) === "CLOSED") throw conflict("Students can't be assigned to a closed or archived test");
    const ids = [...new Set<string>(req.body.studentIds)];
    const students = await prisma.user.findMany({ where: { id: { in: ids }, role: { name: "STUDENT" }, isActive: true, deletedAt: null, passwordHash: { not: null } }, select: { id: true } });
    const validIds = students.map((s) => s.id);
    const invalid = ids.filter((id) => !validIds.includes(id));
    const existing = (await prisma.testAssignment.findMany({ where: { testId: t.id, studentId: { in: validIds } }, select: { studentId: true } })).map((a) => a.studentId);
    const fresh = validIds.filter((id) => !existing.includes(id));
    if (!fresh.length) {
      throw new AppError(409, "ALREADY_ASSIGNED", existing.length ? "These students are already assigned to this test." : "No valid students to assign.", { alreadyAssigned: existing, invalid });
    }
    // skipDuplicates + the unique (testId, studentId) index keep this safe under concurrent requests.
    const { count } = await prisma.testAssignment.createMany({ data: fresh.map((studentId) => ({ testId: t.id, studentId, assignedById: v.userId })), skipDuplicates: true });
    await audit({ actorId: v.userId, action: "test.assign", entity: "Test", entityId: t.id, metadata: { assigned: count, alreadyAssigned: existing.length, invalid: invalid.length }, ipAddress: req.ip });
    res.status(201).json({ assigned: count, alreadyAssigned: existing, invalid });
  } catch (e) { next(e); }
});

testsRouter.delete("/:id/assignments/:studentId", async (req, res, next) => {
  try {
    const v = viewer(req);
    const t = await loadOwnedTest(req.params.id, v);
    const a = await prisma.testAssignment.findUnique({ where: { testId_studentId: { testId: t.id, studentId: req.params.studentId } } });
    if (!a) throw new AppError(404, "NOT_FOUND", "This student is not assigned");
    if (windowState(t) !== "UPCOMING") throw new AppError(409, "TEST_STARTED", "Assignments can only be removed before the test opens.");
    if (a.status === "JOINED") throw new AppError(409, "ALREADY_JOINED", "This student has already joined; the record is kept.");
    await prisma.testAssignment.delete({ where: { id: a.id } });
    await audit({ actorId: v.userId, action: "test.unassign", entity: "Test", entityId: t.id, metadata: { studentId: a.studentId }, ipAddress: req.ip });
    res.status(204).end();
  } catch (e) { next(e); }
});
