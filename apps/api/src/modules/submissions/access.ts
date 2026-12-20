import { prisma } from "../../lib/prisma";
import { AppError, notFound } from "../../lib/errors";
import { windowState } from "../tests/tests.service";
import type { Language } from "@prisma/client";

/**
 * Decides whether a student may run/submit code for a problem, and in which context.
 * Test context: assigned + JOINED, test PUBLISHED, problem in the test, attempt in progress, before the personal deadline.
 * Practice context: published practice problem. Anything else → 404 (existence isn't revealed).
 */
export async function resolveContext(studentId: string, problemId: string, testId: string | undefined, purpose: "run" | "submit") {
  const problem = await prisma.problem.findUnique({ where: { id: problemId } });
  if (!problem) throw notFound("Problem not found");
  const now = new Date();

  if (testId) {
    const a = await prisma.testAssignment.findUnique({
      where: { testId_studentId: { testId, studentId } },
      include: { test: { include: { problems: { where: { problemId } } } }, attempt: true },
    });
    const t = a?.test;
    if (!a || !t || a.status !== "JOINED" || !t.problems.length || !["PUBLISHED", "ARCHIVED"].includes(t.status) || now < t.startsAt) throw notFound("Problem not found");
    const languages = problem.enabledLanguages.filter((l) => t.allowedLanguages.includes(l));
    if (purpose === "submit") {
      if (t.status !== "PUBLISHED" || windowState(t, now) !== "OPEN") throw new AppError(409, "TEST_CLOSED", "This test is closed; submissions are no longer accepted.");
      if (!a.attempt) throw new AppError(409, "ATTEMPT_REQUIRED", "Start the test before submitting.");
      if (a.attempt.status === "COMPLETED") throw new AppError(409, "ATTEMPT_FINISHED", "You've finished this test; submissions are closed.");
      if (now >= a.attempt.deadlineAt) throw new AppError(409, "DEADLINE_PASSED", "Your time for this test is over.");
    }
    return { problem, test: t, testProblem: t.problems[0]!, attempt: a.attempt, languages: languages as Language[] };
  }

  if (problem.status !== "PUBLISHED" || !problem.practiceEnabled) throw notFound("Problem not found");
  return { problem, test: null, testProblem: null, attempt: null, languages: problem.enabledLanguages };
}
