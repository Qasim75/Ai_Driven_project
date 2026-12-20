import "./setup-env";
import type { Language } from "@prisma/client";
import { prisma } from "../src/lib/prisma";

/** Strings that must never appear in any student-visible response. */
export const SECRETS = { hidden: "HIDDEN_SECRET_", ref: "REFERENCE_SECRET_CODE", notes: "TEACHER_NOTES_SECRET", hiddenOut: "HIDDEN_EXPECTED_" };
const ALL: Language[] = ["PYTHON", "C", "CPP", "JAVA", "JAVASCRIPT"];

/** A problem that satisfies every readiness check except engine validation. */
export async function makeProblem(authorId: string, o: { status?: "DRAFT" | "PUBLISHED" | "ARCHIVED"; title?: string; practice?: boolean; shared?: boolean; languages?: Language[]; ready?: boolean } = {}) {
  const title = o.title ?? `Sum ${Math.random().toString(36).slice(2, 7)}`;
  const languages = o.languages ?? ALL;
  const ready = o.ready ?? true;
  return prisma.problem.create({
    data: {
      title, slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Math.random().toString(36).slice(2, 6),
      statement: ready ? "Read two integers a and b and print their sum. Keep it simple and exact." : "",
      inputFormat: "Two integers a b", outputFormat: "One integer", constraints: "-10^9 <= a, b <= 10^9",
      difficulty: "EASY", tags: ["math"], marks: 100, enabledLanguages: languages, teacherNotes: SECRETS.notes,
      status: o.status ?? "DRAFT", isShared: o.shared ?? true, practiceEnabled: o.practice ?? false, authorId,
      publishedAt: o.status === "PUBLISHED" ? new Date() : null,
      testCases: ready ? {
        create: [
          { input: "1 2", expectedOutput: "3", isHidden: false, order: 0, description: "public one" },
          { input: "5 5", expectedOutput: "10", isHidden: false, order: 1, description: "public two" },
          ...Array.from({ length: 8 }, (_, i) => ({ input: `${SECRETS.hidden}${i}`, expectedOutput: `${SECRETS.hiddenOut}${i}`, isHidden: true, order: 2 + i, weight: 2, category: "EDGE" as const })),
        ],
      } : undefined,
      starterCodes: ready ? { create: languages.map((language) => ({ language, sourceCode: `// starter ${language}` })) } : undefined,
      referenceSolutions: ready ? { create: [{ language: languages[0]!, sourceCode: SECRETS.ref, createdById: authorId }] } : undefined,
    },
  });
}

export async function makeTest(createdById: string, problemIds: string[], o: { status?: "DRAFT" | "PUBLISHED" | "ARCHIVED"; startsInMin?: number; endsInMin?: number; allowCodeJoin?: boolean; passwordHash?: string | null; accessCode?: string } = {}) {
  const now = Date.now();
  return prisma.test.create({
    data: {
      title: `Quiz ${Math.random().toString(36).slice(2, 6)}`, startsAt: new Date(now + (o.startsInMin ?? -10) * 60_000), endsAt: new Date(now + (o.endsInMin ?? 120) * 60_000),
      durationMinutes: 60, accessCode: o.accessCode ?? Math.random().toString(36).slice(2, 10).toUpperCase(), allowCodeJoin: o.allowCodeJoin ?? false,
      passwordHash: o.passwordHash ?? null, status: o.status ?? "PUBLISHED", createdById,
      problems: { create: problemIds.map((problemId, order) => ({ problemId, order, marks: 50 })) },
    },
  });
}

/** Throws if any secret string appears anywhere in a response body. */
export function assertNoSecrets(body: unknown, where: string) {
  const s = JSON.stringify(body);
  for (const v of Object.values(SECRETS)) if (s.includes(v)) throw new Error(`${where} leaked "${v}"`);
}
