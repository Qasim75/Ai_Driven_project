import { prisma } from "../../lib/prisma";
import { enqueue } from "../execution/queue";
import { validateReferences } from "./problems.service";

export type ValidationOutcome =
  | { mode: "inline"; engineAvailable: boolean; results: { id: string; language: string; status: string }[] }
  | { mode: "queued" };

type Dispatcher = (problemId: string, actorId: string | null) => Promise<ValidationOutcome>;

/** Default: run in-process through the registered engine (used by tests and when no worker is deployed). */
const inline: Dispatcher = async (problemId, actorId) => ({ mode: "inline", ...(await validateReferences(problemId, actorId)) });

/** Production: mark RUNNING and hand the work to the worker (server.ts installs this when Judge0 is configured). */
export const queueDispatcher: Dispatcher = async (problemId, actorId) => {
  // Already validating: don't re-mark (that would invalidate the running job's write guard) and don't queue twice.
  if (await prisma.referenceSolution.count({ where: { problemId, validationStatus: "RUNNING" } })) return { mode: "queued" };
  const p = await prisma.problem.findUniqueOrThrow({ where: { id: problemId }, select: { enabledLanguages: true } });
  await prisma.referenceSolution.updateMany({ where: { problemId, language: { in: p.enabledLanguages } }, data: { validationStatus: "RUNNING", validationMessage: "Validation queued…" } });
  await enqueue({ kind: "validate", problemId, triggeredById: actorId });
  return { mode: "queued" };
};

let dispatcher: Dispatcher = inline;
export const dispatchValidation = (problemId: string, actorId: string | null) => dispatcher(problemId, actorId);
export function setValidationDispatcher(d: Dispatcher) { dispatcher = d; }
export function resetValidationDispatcher() { dispatcher = inline; }
