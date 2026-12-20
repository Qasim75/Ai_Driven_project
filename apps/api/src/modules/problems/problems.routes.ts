import { Router, type Request } from "express";
import {
  problemCreateSchema, problemListQuerySchema, problemUpdateSchema, publishProblemSchema, referenceSolutionSchema,
  starterCodePutSchema, testCaseImportSchema, testCaseReorderSchema, testCaseSchema, PROBLEM_LIMITS,
} from "@vn/shared";
import { validateBody } from "../../middleware/validate";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { AppError, badRequest, conflict } from "../../lib/errors";
import { assertDraft, FULL_INCLUDE, loadManagedProblem, loadReadableProblem, type Viewer } from "./problem.access";
import { toBankProblemDetail, toReferenceDto, toStarterDto, toTeacherProblemDetail, toTeacherProblemListItem, toTestCaseDto } from "./problem.serializers";
import { computeReadiness } from "./readiness.service";
import { assertSlugFree, duplicateProblem, invalidateValidation, listWhere, uniqueSlug } from "./problems.service";
import { dispatchValidation } from "./validation-dispatch";
import { getExecutionEngine } from "../execution/execution.adapter";
import { QueueUnavailableError } from "../execution/queue";
import { parseImport } from "../test-cases/import.service";
import type { RateLimitRequestHandler } from "express-rate-limit";

const viewer = (req: Request): Viewer => ({ userId: req.auth!.userId, role: req.auth!.role });
/** Fields that stay editable after publication: they don't change what students solve or how it's graded. */
const ALWAYS_EDITABLE = new Set(["isShared", "practiceEnabled", "teacherNotes", "tags", "category"]);
const EXECUTION_FIELDS = new Set(["timeLimitMs", "memoryLimitMb", "maxOutputKb", "outputComparison", "enabledLanguages"]);

export function problemsRouter(sensitiveLimiter: RateLimitRequestHandler) {
  const r = Router();

  r.get("/stats", async (req, res, next) => {
    try {
      const v = viewer(req);
      const mine = { authorId: v.userId };
      const [own, published, draft, archived, bank, recent] = await prisma.$transaction([
        prisma.problem.count({ where: mine }),
        prisma.problem.count({ where: { ...mine, status: "PUBLISHED" } }),
        prisma.problem.count({ where: { ...mine, status: "DRAFT" } }),
        prisma.problem.count({ where: { ...mine, status: "ARCHIVED" } }),
        prisma.problem.count({ where: { isShared: true, status: "PUBLISHED" } }),
        prisma.problem.findMany({ where: mine, orderBy: { updatedAt: "desc" }, take: 6, include: { author: { select: { id: true, name: true } }, testCases: { select: { isHidden: true } } } }),
      ]);
      res.json({ stats: { mine: own, published, draft, archived, questionBank: bank }, recent: recent.map((p) => toTeacherProblemListItem(p, v.userId)) });
    } catch (e) { next(e); }
  });

  r.get("/tags", async (req, res, next) => {
    try {
      const v = viewer(req);
      const rows = await prisma.problem.findMany({ where: { OR: [{ authorId: v.userId }, { isShared: true, status: "PUBLISHED" }] }, select: { tags: true } });
      res.json({ tags: [...new Set(rows.flatMap((r) => r.tags))].sort() });
    } catch (e) { next(e); }
  });

  r.get("/", async (req, res, next) => {
    try {
      const v = viewer(req);
      const q = problemListQuerySchema.parse(req.query);
      const where = listWhere(q.scope, v, q);
      const [items, total] = await prisma.$transaction([
        prisma.problem.findMany({ where, orderBy: { [q.sort]: q.order }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
          include: { author: { select: { id: true, name: true } }, testCases: { select: { isHidden: true } } } }),
        prisma.problem.count({ where }),
      ]);
      res.json({ items: items.map((p) => toTeacherProblemListItem(p, v.userId)), total, page: q.page, pageSize: q.pageSize });
    } catch (e) { next(e); }
  });

  r.post("/", validateBody(problemCreateSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const { slug, ...rest } = req.body;
      if (slug) await assertSlugFree(slug);
      const p = await prisma.problem.create({ data: { ...rest, slug: slug ?? (await uniqueSlug(rest.title)), authorId: v.userId } });
      await audit({ actorId: v.userId, action: "problem.create", entity: "Problem", entityId: p.id, ipAddress: req.ip });
      res.status(201).json({ problem: p });
    } catch (e) { next(e); }
  });

  r.get("/:id", async (req, res, next) => {
    try {
      const v = viewer(req);
      const { problem, access } = await loadReadableProblem(req.params.id, v);
      if (access === "bank") return res.json({ problem: toBankProblemDetail(problem, v.userId) });
      const usedInTests = await prisma.testProblem.count({ where: { problemId: problem.id } });
      res.json({ problem: { ...toTeacherProblemDetail(problem, v.userId), usedInTests }, readiness: computeReadiness(problem) });
    } catch (e) { next(e); }
  });

  r.patch("/:id", validateBody(problemUpdateSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      const keys = Object.keys(req.body);
      if (!keys.length) throw badRequest("Nothing to update");
      if (keys.some((k) => !ALWAYS_EDITABLE.has(k))) assertDraft(p);
      if (req.body.slug && req.body.slug !== p.slug) await assertSlugFree(req.body.slug, p.id);
      const updated = await prisma.$transaction(async (tx) => {
        const u = await tx.problem.update({ where: { id: p.id }, data: req.body });
        // Execution settings decide what "passing" means: earlier validation results no longer apply.
        if (keys.some((k) => EXECUTION_FIELDS.has(k))) await invalidateValidation(tx, p.id);
        return u;
      });
      await audit({ actorId: v.userId, action: "problem.update", entity: "Problem", entityId: p.id, metadata: { fields: keys }, ipAddress: req.ip });
      res.json({ problem: updated });
    } catch (e) { next(e); }
  });

  /** Safe delete: drafts and archived problems that no test references. Published problems must be archived first. */
  r.delete("/:id", async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      if (p.status === "PUBLISHED") throw new AppError(409, "PROBLEM_PUBLISHED", "Archive the problem before deleting it.");
      const used = await prisma.testProblem.count({ where: { problemId: p.id } });
      if (used) throw new AppError(409, "PROBLEM_IN_USE", `This problem is used in ${used} test${used === 1 ? "" : "s"}. Archive it instead so results stay intact.`);
      await prisma.problem.delete({ where: { id: p.id } }); // cascades only to its own test cases, starter code and references
      await audit({ actorId: v.userId, action: "problem.delete", entity: "Problem", entityId: p.id, metadata: { title: p.title }, ipAddress: req.ip });
      res.status(204).end();
    } catch (e) { next(e); }
  });

  r.post("/:id/duplicate", async (req, res, next) => {
    try {
      const v = viewer(req);
      await loadReadableProblem(req.params.id, v); // owner/admin, or bank access
      const copy = await duplicateProblem(req.params.id, v.userId);
      await audit({ actorId: v.userId, action: "problem.duplicate", entity: "Problem", entityId: copy.id, metadata: { sourceId: req.params.id }, ipAddress: req.ip });
      res.status(201).json({ problem: copy });
    } catch (e) { next(e); }
  });

  r.get("/:id/readiness", async (req, res, next) => {
    try {
      const v = viewer(req);
      await loadManagedProblem(req.params.id, v);
      const p = await prisma.problem.findUniqueOrThrow({ where: { id: req.params.id }, include: FULL_INCLUDE });
      res.json({ readiness: computeReadiness(p) });
    } catch (e) { next(e); }
  });

  r.post("/:id/publish", validateBody(publishProblemSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const base = await loadManagedProblem(req.params.id, v);
      if (base.status === "PUBLISHED") throw conflict("Already published");
      if (base.status === "ARCHIVED") throw conflict("Restore the problem to draft before publishing it again");
      const p = await prisma.problem.findUniqueOrThrow({ where: { id: base.id }, include: FULL_INCLUDE });
      const readiness = computeReadiness(p);
      if (!readiness.readyExceptValidation) throw new AppError(400, "NOT_READY", "The problem is not ready to publish.", readiness.checks.filter((c) => c.state === "fail"));
      let pendingValidation = false;
      if (!readiness.ready) {
        if (readiness.engineAvailable) throw new AppError(400, "VALIDATION_REQUIRED", "The reference solution must pass every test case before publishing. Run validation.", readiness.checks.filter((c) => c.key === "validation"));
        // No engine yet: allowed only with explicit acknowledgement, and recorded as pending.
        if (!req.body.acknowledgePendingValidation) {
          throw new AppError(409, "VALIDATION_PENDING_ACK", "Reference validation can't run until the execution engine exists (Module 4). Confirm that you want to publish with validation pending.");
        }
        pendingValidation = true;
      }
      const updated = await prisma.problem.update({ where: { id: p.id }, data: { status: "PUBLISHED", publishedAt: new Date(), archivedAt: null, publishedWithPendingValidation: pendingValidation } });
      await audit({ actorId: v.userId, action: "problem.publish", entity: "Problem", entityId: p.id, metadata: { pendingValidation }, ipAddress: req.ip });
      res.json({ problem: updated, pendingValidation });
    } catch (e) { next(e); }
  });

  r.post("/:id/archive", async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      if (p.status === "ARCHIVED") throw conflict("Already archived");
      const updated = await prisma.problem.update({ where: { id: p.id }, data: { status: "ARCHIVED", archivedAt: new Date(), practiceEnabled: false } });
      await audit({ actorId: v.userId, action: "problem.archive", entity: "Problem", entityId: p.id, ipAddress: req.ip });
      res.json({ problem: updated });
    } catch (e) { next(e); }
  });

  /** Back to draft for editing, only when no published/archived test depends on the current version. */
  r.post("/:id/revert-to-draft", async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      if (p.status === "DRAFT") throw conflict("Already a draft");
      const used = await prisma.testProblem.count({ where: { problemId: p.id, test: { status: { not: "DRAFT" } } } });
      if (used) throw new AppError(409, "PROBLEM_IN_USE", "A published or archived test uses this problem, so it can't change. Duplicate it instead.");
      const updated = await prisma.problem.update({ where: { id: p.id }, data: { status: "DRAFT", publishedAt: null, archivedAt: null, practiceEnabled: false, publishedWithPendingValidation: false } });
      await audit({ actorId: v.userId, action: "problem.revert_to_draft", entity: "Problem", entityId: p.id, ipAddress: req.ip });
      res.json({ problem: updated });
    } catch (e) { next(e); }
  });

  // ---------- Test cases ----------
  r.get("/:id/test-cases", async (req, res, next) => {
    try {
      const p = await loadManagedProblem(req.params.id, viewer(req));
      const cases = await prisma.testCase.findMany({ where: { problemId: p.id }, orderBy: [{ order: "asc" }, { createdAt: "asc" }] });
      res.json({ items: cases.map(toTestCaseDto) });
    } catch (e) { next(e); }
  });

  r.post("/:id/test-cases", validateBody(testCaseSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      assertDraft(p);
      const created = await prisma.$transaction(async (tx) => {
        const count = await tx.testCase.count({ where: { problemId: p.id } });
        if (count >= PROBLEM_LIMITS.maxCasesPerProblem) throw badRequest(`At most ${PROBLEM_LIMITS.maxCasesPerProblem} test cases per problem`);
        const max = await tx.testCase.aggregate({ where: { problemId: p.id }, _max: { order: true } });
        const c = await tx.testCase.create({ data: { ...req.body, problemId: p.id, order: (max._max.order ?? -1) + 1 } });
        await invalidateValidation(tx, p.id);
        return c;
      });
      res.status(201).json({ testCase: toTestCaseDto(created) });
    } catch (e) { next(e); }
  });

  r.put("/:id/test-cases/order", validateBody(testCaseReorderSchema), async (req, res, next) => {
    try {
      const p = await loadManagedProblem(req.params.id, viewer(req));
      assertDraft(p);
      const existing = await prisma.testCase.findMany({ where: { problemId: p.id }, select: { id: true } });
      const ids: string[] = req.body.ids;
      if (ids.length !== existing.length || new Set(ids).size !== ids.length || !existing.every((c) => ids.includes(c.id))) {
        throw badRequest("Send every test case id of this problem exactly once");
      }
      await prisma.$transaction(ids.map((id, order) => prisma.testCase.update({ where: { id }, data: { order } })));
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  /** dryRun=true: validate and preview. dryRun=false: import only if every row is valid (malformed cases are never accepted). */
  r.post("/:id/test-cases/import", sensitiveLimiter, validateBody(testCaseImportSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      assertDraft(p);
      const { format, content, mode, dryRun } = req.body;
      if (Buffer.byteLength(content) > PROBLEM_LIMITS.importMaxBytes * (format === "zip" ? 1.37 : 1)) throw badRequest("The file is too large (max 5 MB)");
      const rows = parseImport(format, content);
      const invalid = rows.filter((r) => r.errors.length);
      const valid = rows.filter((r) => r.value);
      const existing = mode === "append" ? await prisma.testCase.count({ where: { problemId: p.id } }) : 0;
      const after = { public: valid.filter((r) => !r.value!.isHidden).length, hidden: valid.filter((r) => r.value!.isHidden).length };
      const summary = { total: rows.length, valid: valid.length, invalid: invalid.length, publicCases: after.public, hiddenCases: after.hidden, mode };
      const preview = rows.map(({ row, errors, preview }) => ({ row, errors, preview: preview ?? null }));
      if (existing + valid.length > PROBLEM_LIMITS.maxCasesPerProblem) throw badRequest(`This import would exceed ${PROBLEM_LIMITS.maxCasesPerProblem} test cases for the problem`);
      if (dryRun) return res.json({ summary, rows: preview, imported: 0 });
      if (invalid.length) throw new AppError(400, "INVALID_IMPORT", `${invalid.length} row${invalid.length === 1 ? "" : "s"} have errors. Fix them and upload again; nothing was saved.`, preview.filter((r) => r.errors.length));
      await prisma.$transaction(async (tx) => {
        if (mode === "replace") await tx.testCase.deleteMany({ where: { problemId: p.id } });
        const max = mode === "append" ? (await tx.testCase.aggregate({ where: { problemId: p.id }, _max: { order: true } }))._max.order ?? -1 : -1;
        await tx.testCase.createMany({ data: valid.map((r, i) => ({ ...r.value!, description: r.value!.description ?? null, problemId: p.id, order: max + 1 + i })) });
        await invalidateValidation(tx, p.id);
      });
      await audit({ actorId: v.userId, action: "testcase.import", entity: "Problem", entityId: p.id, metadata: { format, mode, imported: valid.length }, ipAddress: req.ip });
      res.json({ summary, rows: preview, imported: valid.length });
    } catch (e) { next(e); }
  });

  // ---------- Starter code ----------
  r.get("/:id/starter-code", async (req, res, next) => {
    try {
      const p = await loadManagedProblem(req.params.id, viewer(req));
      const items = await prisma.problemStarterCode.findMany({ where: { problemId: p.id }, orderBy: { language: "asc" } });
      res.json({ items: items.map(toStarterDto), enabledLanguages: p.enabledLanguages });
    } catch (e) { next(e); }
  });

  /** Replaces the whole set: languages not listed are removed. */
  r.put("/:id/starter-code", validateBody(starterCodePutSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      assertDraft(p);
      const entries = req.body.entries as { language: string; sourceCode: string; functionSignature?: string | null; instructions?: string | null }[];
      if (new Set(entries.map((e) => e.language)).size !== entries.length) throw badRequest("Each language can appear once");
      const items = await prisma.$transaction(async (tx) => {
        await tx.problemStarterCode.deleteMany({ where: { problemId: p.id, language: { notIn: entries.map((e) => e.language as never) } } });
        for (const e of entries) {
          const data = { sourceCode: e.sourceCode, functionSignature: e.functionSignature ?? null, instructions: e.instructions ?? null };
          await tx.problemStarterCode.upsert({ where: { problemId_language: { problemId: p.id, language: e.language as never } }, update: data, create: { ...data, problemId: p.id, language: e.language as never } });
        }
        return tx.problemStarterCode.findMany({ where: { problemId: p.id }, orderBy: { language: "asc" } });
      });
      await audit({ actorId: v.userId, action: "problem.starter_code_update", entity: "Problem", entityId: p.id, metadata: { languages: entries.map((e) => e.language) }, ipAddress: req.ip });
      res.json({ items: items.map(toStarterDto) });
    } catch (e) { next(e); }
  });

  // ---------- Reference solutions ----------
  r.get("/:id/reference-solutions", async (req, res, next) => {
    try {
      const p = await loadManagedProblem(req.params.id, viewer(req));
      const items = await prisma.referenceSolution.findMany({ where: { problemId: p.id }, orderBy: { language: "asc" } });
      res.json({ items: items.map(toReferenceDto) });
    } catch (e) { next(e); }
  });

  r.post("/:id/reference-solutions", validateBody(referenceSolutionSchema), async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      assertDraft(p);
      if (await prisma.referenceSolution.findUnique({ where: { problemId_language: { problemId: p.id, language: req.body.language } } })) {
        throw conflict("This problem already has a reference solution in that language. Edit it instead.");
      }
      const ref = await prisma.referenceSolution.create({ data: { ...req.body, problemId: p.id, createdById: v.userId } });
      await audit({ actorId: v.userId, action: "problem.reference_create", entity: "Problem", entityId: p.id, metadata: { language: req.body.language }, ipAddress: req.ip });
      res.status(201).json({ referenceSolution: toReferenceDto(ref) });
    } catch (e) { next(e); }
  });

  /** Validation history (teacher-only): latest 20 runs across this problem's reference solutions. */
  r.get("/:id/reference-solutions/validations", async (req, res, next) => {
    try {
      const p = await loadManagedProblem(req.params.id, viewer(req));
      const items = await prisma.referenceValidation.findMany({ where: { referenceSolution: { problemId: p.id } }, orderBy: { createdAt: "desc" }, take: 20, include: { referenceSolution: { select: { language: true } }, triggeredBy: { select: { name: true } } } });
      res.json({ items: items.map((v) => ({ id: v.id, language: v.referenceSolution.language, status: v.status, message: v.message, passedCount: v.passedCount, totalCount: v.totalCount, details: v.details, triggeredBy: v.triggeredBy?.name ?? null, createdAt: v.createdAt })) });
    } catch (e) { next(e); }
  });

  r.post("/:id/reference-solutions/validate", sensitiveLimiter, async (req, res, next) => {
    try {
      const v = viewer(req);
      const p = await loadManagedProblem(req.params.id, v);
      const refs = await prisma.referenceSolution.count({ where: { problemId: p.id } });
      if (!refs) throw badRequest("Add a reference solution first");
      if (!getExecutionEngine().isAvailable()) {
        await prisma.referenceSolution.updateMany({ where: { problemId: p.id }, data: { validationStatus: "PENDING", validationMessage: "Not validated: the execution engine is not available.", validatedAt: null } });
        await audit({ actorId: v.userId, action: "problem.reference_validate", entity: "Problem", entityId: p.id, metadata: { engineAvailable: false }, ipAddress: req.ip });
        return res.status(202).json({ engineAvailable: false, queued: false, results: [], message: "Validation is pending: the execution engine is not available right now. No result was produced." });
      }
      let outcome;
      try { outcome = await dispatchValidation(p.id, v.userId); }
      catch (e) { if (e instanceof QueueUnavailableError) throw new AppError(503, "QUEUE_UNAVAILABLE", "The execution queue is unavailable. Try again shortly."); throw e; }
      await audit({ actorId: v.userId, action: "problem.reference_validate", entity: "Problem", entityId: p.id, metadata: { engineAvailable: true, mode: outcome.mode }, ipAddress: req.ip });
      if (outcome.mode === "queued") return res.status(202).json({ engineAvailable: true, queued: true, results: [], message: "Validation started. Results appear here in a moment." });
      res.json({ ...outcome, queued: false, message: "Validation finished." });
    } catch (e) { next(e); }
  });

  return r;
}
