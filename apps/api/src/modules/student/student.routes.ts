import { Router } from "express";
import { authorize } from "../../middleware/auth";
import { prisma } from "../../lib/prisma";

/** Student-only area. Problems, tests and submissions attach here in later modules. */
export const studentRouter = Router();
studentRouter.use(...authorize("STUDENT"));

studentRouter.get("/overview", async (req, res, next) => {
  try {
    const activity = await prisma.auditLog.findMany({
      where: { actorId: req.auth!.userId },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, action: true, createdAt: true },
    });
    res.json({ activity });
  } catch (e) { next(e); }
});
