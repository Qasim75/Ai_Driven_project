import type { Problem, ProblemStarterCode, ReferenceSolution, TestCase } from "@prisma/client";
import { LANGUAGE_INFO, PROBLEM_LIMITS, type ProblemReadiness, type ReadinessCheck } from "@vn/shared";
import { getExecutionEngine } from "../execution/execution.adapter";

type P = Problem & { testCases: TestCase[]; starterCodes: ProblemStarterCode[]; referenceSolutions: ReferenceSolution[] };

const MIN_STATEMENT = 30;

/** Publication checklist. The last check needs a real execution engine and is "pending" until Module 4 provides one. */
export function computeReadiness(p: P): ProblemReadiness {
  const pub = p.testCases.filter((c) => !c.isHidden).length;
  const hidden = p.testCases.filter((c) => c.isHidden).length;
  const missingStarter = p.enabledLanguages.filter((l) => !p.starterCodes.some((s) => s.language === l && s.sourceCode.trim()));
  const refs = p.referenceSolutions.filter((r) => p.enabledLanguages.includes(r.language));
  const engineAvailable = getExecutionEngine().isAvailable();

  const checks: ReadinessCheck[] = [
    { key: "title", label: "Valid title", state: p.title.trim().length >= 3 ? "pass" : "fail" },
    { key: "statement", label: "Complete statement", state: p.statement.trim().length >= MIN_STATEMENT ? "pass" : "fail",
      detail: p.statement.trim().length >= MIN_STATEMENT ? undefined : `Write at least ${MIN_STATEMENT} characters.` },
    { key: "io", label: "Input and output formats", state: p.inputFormat.trim() && p.outputFormat.trim() ? "pass" : "fail",
      detail: !p.inputFormat.trim() ? "Input format is empty." : !p.outputFormat.trim() ? "Output format is empty." : undefined },
    { key: "constraints", label: "Constraints", state: p.constraints.trim() ? "pass" : "fail", detail: p.constraints.trim() ? undefined : "Constraints are empty." },
    { key: "publicCases", label: `At least ${PROBLEM_LIMITS.minPublicCases} public test cases`, state: pub >= PROBLEM_LIMITS.minPublicCases ? "pass" : "fail", detail: `${pub} public` },
    { key: "hiddenCases", label: `At least ${PROBLEM_LIMITS.minHiddenCases} hidden test cases`, state: hidden >= PROBLEM_LIMITS.minHiddenCases ? "pass" : "fail", detail: `${hidden} hidden` },
    { key: "scoring", label: "Valid scoring", state: p.marks >= 1 && p.testCases.length > 0 && p.testCases.every((c) => c.weight >= 1) ? "pass" : "fail",
      detail: `${p.marks} marks, ${p.scoringMode === "PARTIAL" ? "partial (weighted)" : "all-or-nothing"}` },
    { key: "starter", label: "Starter code for every enabled language", state: missingStarter.length === 0 ? "pass" : "fail",
      detail: missingStarter.length ? `Missing: ${missingStarter.map((l) => LANGUAGE_INFO[l].label).join(", ")}` : undefined },
    { key: "reference", label: "Reference solution", state: refs.length > 0 ? "pass" : "fail", detail: refs.length ? refs.map((r) => LANGUAGE_INFO[r.language].label).join(", ") : "Add a reference solution in an enabled language." },
  ];

  let validation: ReadinessCheck;
  if (!engineAvailable) {
    validation = { key: "validation", label: "Reference solution passes every test case", state: "pending",
      detail: "Not run: the execution engine is not available. This is not a pass." };
  } else if (refs.length === 0) {
    validation = { key: "validation", label: "Reference solution passes every test case", state: "fail", detail: "No reference solution to run." };
  } else {
    const failed = refs.filter((r) => r.validationStatus === "FAILED");
    const pending = refs.filter((r) => r.validationStatus === "PENDING" || r.validationStatus === "RUNNING");
    const running = refs.some((r) => r.validationStatus === "RUNNING");
    validation = { key: "validation", label: "Reference solution passes every test case",
      state: failed.length ? "fail" : pending.length ? "pending" : "pass",
      detail: failed.length ? failed.map((r) => r.validationMessage).filter(Boolean).join("; ") || "Validation failed." : pending.length ? (running ? "Validation is running…" : "Run validation.") : undefined };
  }
  checks.push(validation);

  const base = checks.filter((c) => c.key !== "validation").every((c) => c.state === "pass");
  return { ready: base && validation.state === "pass", readyExceptValidation: base, engineAvailable, checks };
}
