import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, resetDb } from "./helpers";
import { makeProblem, makeTest } from "./m3-fixtures";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";
import { resetExecutionEngine, setExecutionEngine } from "../src/modules/execution/execution.adapter";

const api = client();
beforeEach(resetDb);
afterEach(resetExecutionEngine);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });
const P = "/api/v1/teacher/problems";

describe("problem CRUD", () => {
  it("creates a draft with defaults and an auto slug, then edits it", async () => {
    const { cookie } = await loginAs(api, "TEACHER");
    const res = await api.post(P).set("Cookie", cookie).send({ title: "Two Sum!", difficulty: "MEDIUM", tags: ["Arrays", "hash map", "arrays"] });
    expect(res.status).toBe(201);
    expect(res.body.problem).toMatchObject({ slug: "two-sum", status: "DRAFT", marks: 100, tags: ["arrays", "hash map"], timeLimitMs: 2000 });
    const second = await api.post(P).set("Cookie", cookie).send({ title: "Two sum" });
    expect(second.body.problem.slug).toBe("two-sum-2");

    const id = res.body.problem.id;
    const upd = await api.patch(`${P}/${id}`).set("Cookie", cookie).send({ statement: "# Task\nFind **two** numbers.", marks: 50, scoringMode: "ALL_OR_NOTHING", timeLimitMs: 1000, enabledLanguages: ["PYTHON", "CPP"] });
    expect(upd.status).toBe(200);
    expect(upd.body.problem).toMatchObject({ marks: 50, scoringMode: "ALL_OR_NOTHING", enabledLanguages: ["PYTHON", "CPP"] });
    expect((await api.patch(`${P}/${id}`).set("Cookie", cookie).send({ slug: "two-sum-2" })).status).toBe(409);
    expect((await api.patch(`${P}/${id}`).set("Cookie", cookie).send({ timeLimitMs: 10 })).status).toBe(400);
    expect((await api.patch(`${P}/${id}`).set("Cookie", cookie).send({ authorId: "x" })).status).toBe(400); // strict schema
  });

  it("lists with search, difficulty, status, tag filters, sorting and pagination; stats", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    await makeProblem(user.id, { title: "Alpha graph" });
    await makeProblem(user.id, { title: "Beta strings", status: "PUBLISHED" });
    const p3 = await makeProblem(user.id, { title: "Gamma dp", status: "ARCHIVED" });
    await prisma.problem.update({ where: { id: p3.id }, data: { difficulty: "HARD", tags: ["dp"] } });
    const get = (q: string) => api.get(`${P}?${q}`).set("Cookie", cookie);
    expect((await get("q=BETA")).body.total).toBe(1);
    expect((await get("difficulty=HARD")).body.items.map((p: { title: string }) => p.title)).toEqual(["Gamma dp"]);
    expect((await get("status=PUBLISHED")).body.total).toBe(1);
    expect((await get("tag=dp")).body.total).toBe(1);
    expect((await get("sort=title&order=asc&pageSize=2&page=2")).body.items.map((p: { title: string }) => p.title)).toEqual(["Gamma dp"]);
    const item = (await get("q=alpha")).body.items[0];
    expect(item).toMatchObject({ publicCases: 2, hiddenCases: 8, marks: 100, status: "DRAFT", isOwner: true });
    const stats = (await api.get(`${P}/stats`).set("Cookie", cookie)).body.stats;
    expect(stats).toEqual({ mine: 3, published: 1, draft: 1, archived: 1, questionBank: 1 });
  });

  it("duplicates a problem with all its cases, starter code and references (validation reset)", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id, { status: "PUBLISHED" });
    await prisma.referenceSolution.updateMany({ where: { problemId: p.id }, data: { validationStatus: "PASSED" } });
    const res = await api.post(`${P}/${p.id}/duplicate`).set("Cookie", cookie);
    expect(res.status).toBe(201);
    const copy = await prisma.problem.findUniqueOrThrow({ where: { id: res.body.problem.id }, include: { testCases: true, starterCodes: true, referenceSolutions: true } });
    expect(copy).toMatchObject({ status: "DRAFT", sourceProblemId: p.id, authorId: user.id });
    expect(copy.title).toMatch(/^Copy of/);
    expect([copy.testCases.length, copy.starterCodes.length, copy.referenceSolutions.length]).toEqual([10, 5, 1]);
    expect(copy.referenceSolutions[0]!.validationStatus).toBe("PENDING");
  });

  it("deletes safely: drafts yes; published must be archived; problems used in tests are kept", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const draft = await makeProblem(user.id);
    expect((await api.del(`${P}/${draft.id}`).set("Cookie", cookie)).status).toBe(204);
    expect(await prisma.testCase.count({ where: { problemId: draft.id } })).toBe(0);

    const pub = await makeProblem(user.id, { status: "PUBLISHED" });
    expect((await api.del(`${P}/${pub.id}`).set("Cookie", cookie)).body.error.code).toBe("PROBLEM_PUBLISHED");
    await makeTest(user.id, [pub.id], { status: "DRAFT" });
    await api.post(`${P}/${pub.id}/archive`).set("Cookie", cookie);
    const used = await api.del(`${P}/${pub.id}`).set("Cookie", cookie);
    expect(used.status).toBe(409);
    expect(used.body.error.code).toBe("PROBLEM_IN_USE");
  });
});

describe("publication workflow", () => {
  it("reports readiness and blocks incomplete problems", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id, { ready: false });
    const r = await api.get(`${P}/${p.id}`).set("Cookie", cookie);
    const failing = r.body.readiness.checks.filter((c: { state: string }) => c.state === "fail").map((c: { key: string }) => c.key);
    expect(failing).toEqual(expect.arrayContaining(["statement", "publicCases", "hiddenCases", "starter", "reference"]));
    const pub = await api.post(`${P}/${p.id}/publish`).set("Cookie", cookie).send({ acknowledgePendingValidation: true });
    expect(pub.status).toBe(400);
    expect(pub.body.error.code).toBe("NOT_READY");
  });

  it("never reports validation as passed without an engine; publishing needs explicit acknowledgement", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id);
    const r = await api.get(`${P}/${p.id}`).set("Cookie", cookie);
    expect(r.body.readiness).toMatchObject({ ready: false, readyExceptValidation: true, engineAvailable: false });
    expect(r.body.readiness.checks.find((c: { key: string }) => c.key === "validation").state).toBe("pending");

    const v = await api.post(`${P}/${p.id}/reference-solutions/validate`).set("Cookie", cookie);
    expect(v.status).toBe(202);
    expect(v.body.engineAvailable).toBe(false);
    expect((await prisma.referenceSolution.findFirstOrThrow({ where: { problemId: p.id } })).validationStatus).toBe("PENDING");

    const noAck = await api.post(`${P}/${p.id}/publish`).set("Cookie", cookie).send({});
    expect(noAck.status).toBe(409);
    expect(noAck.body.error.code).toBe("VALIDATION_PENDING_ACK");
    const ok = await api.post(`${P}/${p.id}/publish`).set("Cookie", cookie).send({ acknowledgePendingValidation: true });
    expect(ok.status).toBe(200);
    expect(ok.body.problem).toMatchObject({ status: "PUBLISHED", publishedWithPendingValidation: true });
  });

  it("with an execution engine attached, publishing requires a real pass (adapter contract)", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id);
    let pass = false;
    setExecutionEngine({ name: "test-double", isAvailable: () => true, runReference: async () => ({ passed: pass, message: pass ? "All cases passed" : "Case 3: wrong answer", cases: [] }) });
    expect((await api.post(`${P}/${p.id}/publish`).set("Cookie", cookie).send({ acknowledgePendingValidation: true })).body.error.code).toBe("VALIDATION_REQUIRED");
    await api.post(`${P}/${p.id}/reference-solutions/validate`).set("Cookie", cookie);
    expect((await api.get(`${P}/${p.id}/readiness`).set("Cookie", cookie)).body.readiness.checks.at(-1)).toMatchObject({ state: "fail", detail: "Case 3: wrong answer" });
    pass = true;
    await api.post(`${P}/${p.id}/reference-solutions/validate`).set("Cookie", cookie);
    const ok = await api.post(`${P}/${p.id}/publish`).set("Cookie", cookie).send({});
    expect(ok.status).toBe(200);
    expect(ok.body.problem.publishedWithPendingValidation).toBe(false);
  });

  it("locks published content, allows safe toggles, archives and reverts to draft only when unused", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id, { status: "PUBLISHED" });
    expect((await api.patch(`${P}/${p.id}`).set("Cookie", cookie).send({ statement: "changed statement text here" })).body.error.code).toBe("PROBLEM_LOCKED");
    expect((await api.patch(`${P}/${p.id}`).set("Cookie", cookie).send({ practiceEnabled: true, tags: ["math", "intro"] })).status).toBe(200);
    expect((await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "1", expectedOutput: "1", isHidden: true })).status).toBe(409);

    const archived = await api.post(`${P}/${p.id}/archive`).set("Cookie", cookie);
    expect(archived.body.problem).toMatchObject({ status: "ARCHIVED", practiceEnabled: false });
    expect((await api.post(`${P}/${p.id}/revert-to-draft`).set("Cookie", cookie)).body.problem.status).toBe("DRAFT");

    const used = await makeProblem(user.id, { status: "PUBLISHED" });
    await makeTest(user.id, [used.id], { status: "PUBLISHED" });
    expect((await api.post(`${P}/${used.id}/revert-to-draft`).set("Cookie", cookie)).body.error.code).toBe("PROBLEM_IN_USE");
  });

  it("invalidates validation results when test cases or reference code change", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id);
    await prisma.referenceSolution.updateMany({ where: { problemId: p.id }, data: { validationStatus: "PASSED" } });
    await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "2 2", expectedOutput: "4", isHidden: true });
    expect((await prisma.referenceSolution.findFirstOrThrow({ where: { problemId: p.id } })).validationStatus).toBe("PENDING");
  });
});

describe("starter code and reference solutions", () => {
  it("replaces starter code per language and manages one reference per language", async () => {
    const { cookie, user } = await loginAs(api, "TEACHER");
    const p = await makeProblem(user.id, { ready: false, languages: ["PYTHON", "JAVA"] });
    const put = await api.put(`${P}/${p.id}/starter-code`).set("Cookie", cookie).send({ entries: [
      { language: "PYTHON", sourceCode: "def solve(a, b):\n    pass\n", functionSignature: "def solve(a: int, b: int) -> int", instructions: "Return the sum." },
      { language: "JAVA", sourceCode: "class Main {}" },
    ] });
    expect(put.status).toBe(200);
    expect(put.body.items.map((s: { language: string }) => s.language)).toEqual(["PYTHON", "JAVA"]);
    const again = await api.put(`${P}/${p.id}/starter-code`).set("Cookie", cookie).send({ entries: [{ language: "PYTHON", sourceCode: "pass" }] });
    expect(again.body.items).toHaveLength(1);
    expect((await api.put(`${P}/${p.id}/starter-code`).set("Cookie", cookie).send({ entries: [{ language: "RUBY", sourceCode: "x" }] })).status).toBe(400);

    const ref = await api.post(`${P}/${p.id}/reference-solutions`).set("Cookie", cookie).send({ language: "PYTHON", sourceCode: "print(sum(map(int, input().split())))" });
    expect(ref.status).toBe(201);
    expect(ref.body.referenceSolution.validationStatus).toBe("PENDING");
    expect((await api.post(`${P}/${p.id}/reference-solutions`).set("Cookie", cookie).send({ language: "PYTHON", sourceCode: "x" })).status).toBe(409);
    const edit = await api.patch(`/api/v1/teacher/reference-solutions/${ref.body.referenceSolution.id}`).set("Cookie", cookie).send({ sourceCode: "a, b = map(int, input().split())\nprint(a + b)" });
    expect(edit.status).toBe(200);
    expect((await api.get(`${P}/${p.id}/reference-solutions`).set("Cookie", cookie)).body.items[0].sourceCode).toContain("print(a + b)");
  });
});

describe("question bank and ownership", () => {
  it("other teachers can browse and duplicate shared published problems but not edit or see hidden data", async () => {
    const owner = await loginAs(api, "TEACHER");
    const other = await loginAs(api, "TEACHER");
    const shared = await makeProblem(owner.user.id, { status: "PUBLISHED", title: "Shared one" });
    const priv = await makeProblem(owner.user.id, { title: "Private draft" });
    await makeProblem(owner.user.id, { status: "PUBLISHED", shared: false, title: "Unshared" });

    const bank = await api.get(`${P}?scope=bank`).set("Cookie", other.cookie);
    expect(bank.body.items.map((p: { title: string }) => p.title)).toEqual(["Shared one"]);

    const view = await api.get(`${P}/${shared.id}`).set("Cookie", other.cookie);
    expect(view.status).toBe(200);
    expect(view.body.problem.readOnly).toBe(true);
    expect(view.body.problem.publicExamples).toHaveLength(2);
    const body = JSON.stringify(view.body);
    expect(body).not.toContain("HIDDEN_SECRET_");
    expect(body).not.toContain("REFERENCE_SECRET_CODE");
    expect(body).not.toContain("TEACHER_NOTES_SECRET");

    expect((await api.patch(`${P}/${shared.id}`).set("Cookie", other.cookie).send({ title: "Hijacked" })).status).toBe(403);
    expect((await api.get(`${P}/${shared.id}/test-cases`).set("Cookie", other.cookie)).status).toBe(403);
    expect((await api.get(`${P}/${priv.id}`).set("Cookie", other.cookie)).status).toBe(404);
    expect((await api.patch(`${P}/${priv.id}`).set("Cookie", other.cookie).send({ title: "Hijacked" })).status).toBe(404);

    const dup = await api.post(`${P}/${shared.id}/duplicate`).set("Cookie", other.cookie);
    expect(dup.status).toBe(201);
    const copy = await prisma.problem.findUniqueOrThrow({ where: { id: dup.body.problem.id }, include: { testCases: true } });
    expect(copy.authorId).toBe(other.user.id);
    expect(copy.teacherNotes).toBeNull(); // private notes don't travel
    expect(copy.testCases.filter((c) => c.isHidden)).toHaveLength(8);
    expect((await api.patch(`${P}/${copy.id}`).set("Cookie", other.cookie).send({ title: "Mine now" })).status).toBe(200);
    expect((await prisma.problem.findUniqueOrThrow({ where: { id: shared.id } })).title).toBe("Shared one");
  });

  it("admins can manage any teacher's problem", async () => {
    const t = await loginAs(api, "TEACHER");
    const admin = await loginAs(api, "ADMIN");
    const p = await makeProblem(t.user.id);
    expect((await api.patch(`${P}/${p.id}`).set("Cookie", admin.cookie).send({ title: "Fixed by admin" })).status).toBe(200);
    expect((await api.get(`${P}?scope=mine`).set("Cookie", admin.cookie)).body.total).toBe(1);
  });

  it("students and anonymous users are rejected", async () => {
    const t = await loginAs(api, "TEACHER");
    const s = await loginAs(api, "STUDENT");
    const p = await makeProblem(t.user.id, { status: "PUBLISHED" });
    expect((await api.post(P).send({ title: "Nope" })).status).toBe(401);
    expect((await api.post(P).set("Cookie", s.cookie).send({ title: "Nope" })).status).toBe(403);
    expect((await api.patch(`${P}/${p.id}`).set("Cookie", s.cookie).send({ title: "Nope" })).status).toBe(403);
    expect((await api.get(`${P}/${p.id}/test-cases`).set("Cookie", s.cookie)).status).toBe(403);
    expect((await api.get("/api/v1/teacher/tests").set("Cookie", s.cookie)).status).toBe(403);
  });
});
