import { Router } from "express";
import { z } from "zod";
import type { RateLimitRequestHandler } from "express-rate-limit";
import { authorize } from "../../middleware/auth";
import { prisma } from "../../lib/prisma";
import { problemsRouter } from "../problems/problems.routes";
import { referenceSolutionsRouter, testCasesRouter } from "../test-cases/test-cases.routes";
import { testsRouter } from "../tests/tests.routes";
import { teacherResultsRouter } from "../submissions/teacher-results.routes";

/**
 * /teacher: the overview is teacher-only; authoring routes are open to TEACHER and ADMIN
 * (admins can manage any problem/test; teachers only their own, enforced per record).
 */
export function teacherRouter(sensitiveLimiter: RateLimitRequestHandler) {
  const r = Router();

  r.get("/overview", ...authorize("TEACHER"), async (_req, res, next) => {
    try {
      const students = await prisma.user.count({ where: { role: { name: "STUDENT" }, deletedAt: null, isActive: true, passwordHash: { not: null } } });
      res.json({ activeStudents: students });
    } catch (e) { next(e); }
  });

  const authoring = Router();
  authoring.use(...authorize("TEACHER", "ADMIN"));
  authoring.use("/problems", problemsRouter(sensitiveLimiter));
  authoring.use("/test-cases", testCasesRouter);
  authoring.use("/reference-solutions", referenceSolutionsRouter);
  authoring.use(teacherResultsRouter); // /tests/:id/results, /tests/:id/submissions, /problems/:id/submissions, /submissions/:id
  authoring.use("/tests", testsRouter);

  /** Student picker for assignments: active, activated students only; names and emails, nothing else. */
  authoring.get("/students", async (req, res, next) => {
    try {
      const q = z.object({ q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) }).parse(req.query);
      const where = {
        role: { name: "STUDENT" as const }, isActive: true, deletedAt: null, passwordHash: { not: null },
        ...(q.q ? { OR: [{ name: { contains: q.q, mode: "insensitive" as const } }, { email: { contains: q.q, mode: "insensitive" as const } }] } : {}),
      };
      const [items, total] = await prisma.$transaction([
        prisma.user.findMany({ where, orderBy: { name: "asc" }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, select: { id: true, name: true, email: true } }),
        prisma.user.count({ where }),
      ]);
      res.json({ items, total, page: q.page, pageSize: q.pageSize });
    } catch (e) { next(e); }
  });

  r.use(authoring);
  return r;
}
