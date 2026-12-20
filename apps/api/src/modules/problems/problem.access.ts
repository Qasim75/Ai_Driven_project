import type { RoleName } from "@vn/shared";
import { prisma } from "../../lib/prisma";
import { AppError, forbidden, notFound } from "../../lib/errors";

export type Viewer = { userId: string; role: RoleName };

export const FULL_INCLUDE = {
  author: { select: { id: true, name: true } },
  testCases: { orderBy: [{ order: "asc" as const }, { createdAt: "asc" as const }] },
  starterCodes: { orderBy: { language: "asc" as const } },
  referenceSolutions: { orderBy: { language: "asc" as const } },
};

export const canManage = (p: { authorId: string }, v: Viewer) => v.role === "ADMIN" || p.authorId === v.userId;
/** Other teachers see a problem only through the question bank: shared and published. */
export const inBank = (p: { isShared: boolean; status: string }) => p.isShared && p.status === "PUBLISHED";

/** Loads a problem the viewer may read: "manage" = owner/admin; "bank" = read-only question-bank access. */
export async function loadReadableProblem(id: string, v: Viewer) {
  const p = await prisma.problem.findUnique({ where: { id }, include: FULL_INCLUDE });
  if (!p) throw notFound("Problem not found");
  if (canManage(p, v)) return { problem: p, access: "manage" as const };
  if (inBank(p)) return { problem: p, access: "bank" as const };
  throw notFound("Problem not found"); // private drafts of other teachers don't even reveal existence
}

/** For write operations: only the author or an admin. */
export async function loadManagedProblem(id: string, v: Viewer) {
  const p = await prisma.problem.findUnique({ where: { id } });
  if (!p) throw notFound("Problem not found");
  if (!canManage(p, v)) {
    if (inBank(p)) throw forbidden("This problem belongs to another teacher. Duplicate it to make your own copy.");
    throw notFound("Problem not found");
  }
  return p;
}

/** Content (statement, test cases, starter code, references) can only change while the problem is a draft. */
export function assertDraft(p: { status: string }) {
  if (p.status !== "DRAFT") {
    throw new AppError(409, "PROBLEM_LOCKED", p.status === "PUBLISHED"
      ? "Published problems are locked. Move it back to draft (if no test uses it) or duplicate it to make changes."
      : "Archived problems are locked. Restore it to draft or duplicate it to make changes.");
  }
}
