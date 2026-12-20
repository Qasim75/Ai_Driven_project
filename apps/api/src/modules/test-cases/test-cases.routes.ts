import { Router, type Request } from "express";
import { referenceSolutionUpdateSchema, testCaseUpdateSchema, TEST_CASE_IMPORT_FORMATS } from "@vn/shared";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { badRequest, conflict, notFound } from "../../lib/errors";
import { assertDraft, loadManagedProblem, type Viewer } from "../problems/problem.access";
import { toReferenceDto, toTestCaseDto } from "../problems/problem.serializers";
import { invalidateValidation } from "../problems/problems.service";
import { template } from "./import.service";

const viewer = (req: Request): Viewer => ({ userId: req.auth!.userId, role: req.auth!.role });

async function loadCase(id: string, v: Viewer) {
  const c = await prisma.testCase.findUnique({ where: { id } });
  if (!c) throw notFound("Test case not found");
  const p = await loadManagedProblem(c.problemId, v);
  return { c, p };
}

/** Routes addressed by test case / reference id: /teacher/test-cases/:id, /teacher/reference-solutions/:id. */
export const testCasesRouter = Router();

testCasesRouter.get("/templates/:format", (req, res, next) => {
  try {
    const format = req.params.format as (typeof TEST_CASE_IMPORT_FORMATS)[number];
    if (!TEST_CASE_IMPORT_FORMATS.includes(format)) throw badRequest("Format must be csv, json or zip");
    const t = template(format);
    res.setHeader("Content-Type", t.type);
    res.setHeader("Content-Disposition", `attachment; filename="${t.filename}"`);
    res.send(t.body);
  } catch (e) { next(e); }
});

testCasesRouter.patch("/:id", validateBody(testCaseUpdateSchema), async (req, res, next) => {
  try {
    const { c, p } = await loadCase(req.params.id, viewer(req));
    assertDraft(p);
    if (!Object.keys(req.body).length) throw badRequest("Nothing to update");
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.testCase.update({ where: { id: c.id }, data: req.body });
      await invalidateValidation(tx, p.id);
      return u;
    });
    res.json({ testCase: toTestCaseDto(updated) });
  } catch (e) { next(e); }
});

testCasesRouter.delete("/:id", async (req, res, next) => {
  try {
    const { c, p } = await loadCase(req.params.id, viewer(req));
    assertDraft(p);
    await prisma.$transaction(async (tx) => {
      await tx.testCase.delete({ where: { id: c.id } });
      await invalidateValidation(tx, p.id);
    });
    res.status(204).end();
  } catch (e) { next(e); }
});

testCasesRouter.post("/:id/duplicate", async (req, res, next) => {
  try {
    const { c, p } = await loadCase(req.params.id, viewer(req));
    assertDraft(p);
    const copy = await prisma.$transaction(async (tx) => {
      const max = await tx.testCase.aggregate({ where: { problemId: p.id }, _max: { order: true } });
      const n = await tx.testCase.create({ data: { problemId: p.id, input: c.input, expectedOutput: c.expectedOutput, description: c.description, isHidden: c.isHidden, weight: c.weight, category: c.category, order: (max._max.order ?? 0) + 1 } });
      await invalidateValidation(tx, p.id);
      return n;
    });
    res.status(201).json({ testCase: toTestCaseDto(copy) });
  } catch (e) { next(e); }
});

export const referenceSolutionsRouter = Router();

async function loadRef(id: string, v: Viewer) {
  const r = await prisma.referenceSolution.findUnique({ where: { id } });
  if (!r) throw notFound("Reference solution not found");
  const p = await loadManagedProblem(r.problemId, v);
  return { r, p };
}

referenceSolutionsRouter.patch("/:id", validateBody(referenceSolutionUpdateSchema), async (req, res, next) => {
  try {
    const v = viewer(req);
    const { r, p } = await loadRef(req.params.id, v);
    assertDraft(p);
    if (req.body.language && req.body.language !== r.language) {
      const clash = await prisma.referenceSolution.findUnique({ where: { problemId_language: { problemId: p.id, language: req.body.language } } });
      if (clash) throw conflict("There is already a reference solution in that language");
    }
    const updated = await prisma.referenceSolution.update({ where: { id: r.id }, data: { ...req.body, validationStatus: "PENDING", validationMessage: null, validatedAt: null } });
    await audit({ actorId: v.userId, action: "problem.reference_update", entity: "Problem", entityId: p.id, metadata: { language: updated.language }, ipAddress: req.ip });
    res.json({ referenceSolution: toReferenceDto(updated) });
  } catch (e) { next(e); }
});

referenceSolutionsRouter.delete("/:id", async (req, res, next) => {
  try {
    const v = viewer(req);
    const { r, p } = await loadRef(req.params.id, v);
    assertDraft(p);
    await prisma.referenceSolution.delete({ where: { id: r.id } });
    await audit({ actorId: v.userId, action: "problem.reference_delete", entity: "Problem", entityId: p.id, metadata: { language: r.language }, ipAddress: req.ip });
    res.status(204).end();
  } catch (e) { next(e); }
});
