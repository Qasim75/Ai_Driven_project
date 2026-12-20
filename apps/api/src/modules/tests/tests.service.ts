import crypto from "node:crypto";
import type { Test } from "@prisma/client";
import type { TestWindowState } from "@vn/shared";
import { prisma, type Tx } from "../../lib/prisma";
import { AppError, notFound } from "../../lib/errors";
import type { Viewer } from "../problems/problem.access";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

export async function generateAccessCode(db: Tx | typeof prisma = prisma) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = Array.from({ length: 8 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join("");
    if (!(await db.test.findUnique({ where: { accessCode: code } }))) return code;
  }
  throw new Error("Could not generate a unique access code");
}

/** Server time is the source of truth for every time-window decision. */
export function windowState(t: Pick<Test, "startsAt" | "endsAt">, now = new Date()): TestWindowState {
  if (now < t.startsAt) return "UPCOMING";
  if (now >= t.endsAt) return "CLOSED";
  return "OPEN";
}

export async function loadOwnedTest(id: string, v: Viewer) {
  const t = await prisma.test.findUnique({ where: { id } });
  if (!t || (v.role !== "ADMIN" && t.createdById !== v.userId)) throw notFound("Test not found");
  return t;
}

/** Drafts are freely editable; published tests only until they open; archived never. */
export function assertEditable(t: Test) {
  if (t.status === "ARCHIVED") throw new AppError(409, "TEST_LOCKED", "Archived tests can't be changed.");
  if (t.status === "PUBLISHED" && new Date() >= t.startsAt) throw new AppError(409, "TEST_LOCKED", "This test has already opened, so its settings and problems are locked.");
}

/** Problems a teacher may put in a test: their own non-archived problems, or published question-bank problems. */
export async function assertUsableProblems(ids: string[], v: Viewer) {
  if (!ids.length) return [];
  const problems = await prisma.problem.findMany({ where: { id: { in: ids } } });
  const bad = ids.filter((id) => {
    const p = problems.find((x) => x.id === id);
    if (!p || p.status === "ARCHIVED") return true;
    const own = v.role === "ADMIN" || p.authorId === v.userId;
    return !(own || (p.isShared && p.status === "PUBLISHED"));
  });
  if (bad.length) throw new AppError(400, "INVALID_PROBLEMS", "Some problems can't be added (not found, archived, or another teacher's unpublished problem).", bad);
  return problems;
}
