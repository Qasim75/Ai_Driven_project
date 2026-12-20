import type { Prisma } from "@prisma/client";
import { slugify } from "@vn/shared";
import { prisma, type Tx } from "../../lib/prisma";
import { conflict } from "../../lib/errors";
import { getExecutionEngine } from "../execution/execution.adapter";

/** Finds a free slug: base, base-2, base-3… */
export async function uniqueSlug(base: string, db: Tx | typeof prisma = prisma) {
  const root = slugify(base).slice(0, 100);
  const taken = new Set((await db.problem.findMany({ where: { slug: { startsWith: root } }, select: { slug: true } })).map((p) => p.slug));
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

export async function assertSlugFree(slug: string, exceptId?: string) {
  const other = await prisma.problem.findUnique({ where: { slug } });
  if (other && other.id !== exceptId) throw conflict("Another problem already uses this slug");
}

/** Any change to test cases or reference code makes earlier validation results meaningless. */
export async function invalidateValidation(db: Tx, problemId: string) {
  await db.referenceSolution.updateMany({
    where: { problemId, validationStatus: { not: "PENDING" } },
    data: { validationStatus: "PENDING", validationMessage: "Test cases or code changed; validate again.", validatedAt: null },
  });
}

/** Copies a problem with all test cases, starter code and reference solutions into a new draft owned by `authorId`. */
export async function duplicateProblem(sourceId: string, authorId: string) {
  return prisma.$transaction(async (tx) => {
    const src = await tx.problem.findUniqueOrThrow({ where: { id: sourceId }, include: { testCases: true, starterCodes: true, referenceSolutions: true } });
    const title = `Copy of ${src.title}`.slice(0, 150);
    const copy = await tx.problem.create({
      data: {
        title, slug: await uniqueSlug(`${src.slug}-copy`, tx), statement: src.statement, inputFormat: src.inputFormat, outputFormat: src.outputFormat,
        constraints: src.constraints, explanation: src.explanation, category: src.category, difficulty: src.difficulty, tags: src.tags,
        marks: src.marks, scoringMode: src.scoringMode, timeLimitMs: src.timeLimitMs, memoryLimitMb: src.memoryLimitMb, maxOutputKb: src.maxOutputKb,
        stopOnFirstFailure: src.stopOnFirstFailure, enabledLanguages: src.enabledLanguages,
        teacherNotes: src.authorId === authorId ? src.teacherNotes : null, // another teacher's private notes are not copied
        isShared: src.isShared, practiceEnabled: false, authorId, sourceProblemId: src.id, status: "DRAFT",
      },
    });
    if (src.testCases.length) {
      await tx.testCase.createMany({ data: src.testCases.map((c) => ({ problemId: copy.id, input: c.input, expectedOutput: c.expectedOutput, description: c.description, isHidden: c.isHidden, weight: c.weight, order: c.order, category: c.category })) });
    }
    if (src.starterCodes.length) {
      await tx.problemStarterCode.createMany({ data: src.starterCodes.map((s) => ({ problemId: copy.id, language: s.language, sourceCode: s.sourceCode, functionSignature: s.functionSignature, instructions: s.instructions })) });
    }
    if (src.referenceSolutions.length) {
      // Validation results never carry over to a copy.
      await tx.referenceSolution.createMany({ data: src.referenceSolutions.map((r) => ({ problemId: copy.id, language: r.language, sourceCode: r.sourceCode, createdById: authorId })) });
    }
    return copy;
  });
}

/**
 * Runs every reference solution (in an enabled language) against every test case through the registered engine.
 * Without an engine nothing runs and the status stays PENDING: no simulated or assumed pass.
 * Writes the latest per-case details, a history row, and clears publishedWithPendingValidation only when all pass.
 */
export async function validateReferences(problemId: string, actorId: string | null = null) {
  const engine = getExecutionEngine();
  const p = await prisma.problem.findUniqueOrThrow({ where: { id: problemId }, include: { testCases: { orderBy: [{ order: "asc" }, { createdAt: "asc" }] }, referenceSolutions: true } });
  const refs = p.referenceSolutions.filter((r) => p.enabledLanguages.includes(r.language));
  if (!engine.isAvailable()) {
    await prisma.referenceSolution.updateMany({ where: { problemId }, data: { validationStatus: "PENDING", validationMessage: "Not validated: the execution engine is not available.", validatedAt: null } });
    return { engineAvailable: false, results: p.referenceSolutions.map((r) => ({ id: r.id, language: r.language, status: "PENDING" as const })) };
  }
  const results = [];
  for (const r of refs) {
    const out = await engine.runReference({
      language: r.language, sourceCode: r.sourceCode,
      testCases: p.testCases.map((c) => ({ id: c.id, input: c.input, expectedOutput: c.expectedOutput })),
      limits: { timeLimitMs: p.timeLimitMs, memoryLimitMb: p.memoryLimitMb, maxOutputKb: p.maxOutputKb },
    });
    const status = out.passed ? "PASSED" : "FAILED";
    const details = p.testCases.map((c, i) => ({ order: i + 1, isHidden: c.isHidden, verdict: out.cases[i]?.verdict ?? "SKIPPED", timeMs: null, memoryKb: null }));
    const passedCount = details.filter((d) => d.verdict === "PASSED").length;
    await prisma.referenceSolution.update({ where: { id: r.id }, data: { validationStatus: status, validationMessage: out.message.slice(0, 500), validatedAt: new Date(), validationDetails: details } });
    await prisma.referenceValidation.create({ data: { referenceSolutionId: r.id, status, message: out.message.slice(0, 500), passedCount, totalCount: details.length, details, triggeredById: actorId } });
    results.push({ id: r.id, language: r.language, status });
  }
  if (refs.length && results.every((r) => r.status === "PASSED") && p.publishedWithPendingValidation) {
    await prisma.problem.update({ where: { id: problemId }, data: { publishedWithPendingValidation: false } });
  }
  return { engineAvailable: true, results };
}

export const listWhere = (scope: "mine" | "bank", viewer: { userId: string; role: string }, f: { q?: string; difficulty?: string; status?: string; tag?: string; pendingValidation?: string }): Prisma.ProblemWhereInput => ({
  ...(f.pendingValidation === "true" ? { publishedWithPendingValidation: true } : {}),
  ...(scope === "bank" ? { isShared: true, status: "PUBLISHED" } : viewer.role === "ADMIN" ? {} : { authorId: viewer.userId }),
  ...(f.q ? { title: { contains: f.q, mode: "insensitive" } } : {}),
  ...(f.difficulty ? { difficulty: f.difficulty as never } : {}),
  ...(scope === "mine" && f.status ? { status: f.status as never } : {}),
  ...(f.tag ? { tags: { has: f.tag } } : {}),
});
