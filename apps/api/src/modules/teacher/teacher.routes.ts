import { Router } from "express";
import { authorize } from "../../middleware/auth";
import { prisma } from "../../lib/prisma";

/** Teacher-only area. Problem authoring and test management attach here in Module 3. */
export const teacherRouter = Router();
teacherRouter.use(...authorize("TEACHER"));

teacherRouter.get("/overview", async (_req, res, next) => {
  try {
    const students = await prisma.user.count({ where: { role: { name: "STUDENT" }, deletedAt: null, isActive: true, passwordHash: { not: null } } });
    res.json({ activeStudents: students });
  } catch (e) { next(e); }
});
