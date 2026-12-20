import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startFakeJudge0, type FakeJudge0 } from "../testing/fake-judge0";
import { Judge0Client } from "../src/judge0";
import { Judge0ExecutionEngine } from "../src/engine";
import { DEFAULT_LANGUAGES, languageMapFromEnv, verifyLanguageMap } from "../src/languages";
import { normalizeJudge0 } from "../src/verdict";
import { isTransient } from "../src/errors";

let fake: FakeJudge0;
beforeAll(async () => { fake = await startFakeJudge0({ authToken: "secret-token" }); });
afterAll(() => fake.close());
beforeEach(() => { fake.mode = {}; fake.received.length = 0; });

const limits = { timeLimitMs: 1000, memoryLimitMb: 128, maxOutputKb: 64 };
const engine = () => new Judge0ExecutionEngine({ client: new Judge0Client({ baseUrl: fake.url, authToken: "secret-token", pollIntervalMs: 10 }), languages: DEFAULT_LANGUAGES });

describe("language mapping", () => {
  it("verifies ids against the installed Judge0 and rejects mismatches", async () => {
    const e = engine();
    expect(await e.checkHealth()).toBe(true);
    expect(e.languageStatus().every((l) => l.ok)).toBe(true);
    const wrong = verifyLanguageMap({ ...DEFAULT_LANGUAGES, PYTHON: { ...DEFAULT_LANGUAGES.PYTHON, judge0Id: 50 } }, [{ id: 50, name: "C (GCC 9.2.0)" }]);
    expect(wrong.find((w) => w.language === "PYTHON")).toMatchObject({ ok: false });
    fake.mode.languages = [{ id: 71, name: "Python (3.8.1)" }];
    expect(await e.checkHealth()).toBe(false); // other languages missing → not available
    expect(e.isLanguageUsable("PYTHON")).toBe(true);
    expect(e.isLanguageUsable("JAVA")).toBe(false);
  });
  it("accepts environment overrides and validates them", () => {
    expect(languageMapFromEnv({ JUDGE0_LANG_PYTHON: "92" }).PYTHON.judge0Id).toBe(92);
    expect(() => languageMapFromEnv({ JUDGE0_LANG_C: "abc" })).toThrow();
  });
});

describe("Judge0 client + engine", () => {
  it("sends base64 source/stdin with limits and no network; never sends expected output", async () => {
    const r = await engine().runCases("PYTHON", "@sum", [{ id: "a", input: "1 2", expectedOutput: "3" }, { id: "b", input: "5 5", expectedOutput: "11" }], limits, "TRAILING_WHITESPACE");
    expect(r.results.map((x) => x.verdict)).toEqual(["PASSED", "WRONG_ANSWER"]);
    const sent = fake.received[0]!;
    expect(sent).toMatchObject({ language_id: 71, source: "@sum", stdin: "1 2" });
    expect(sent.raw).toMatchObject({ cpu_time_limit: 1, memory_limit: 131072, enable_network: false });
    expect(sent.raw.expected_output).toBeUndefined();
  });
  it("normalises compilation, runtime, TLE, MLE, OLE and internal errors", async () => {
    const e = engine();
    const v = async (src: string) => (await e.runOnce("C", src, "", limits)).verdict;
    expect(await v("@compile_error")).toBe("COMPILATION_ERROR");
    expect(await v("@runtime_error")).toBe("RUNTIME_ERROR");
    expect(await v("@tle")).toBe("TIME_LIMIT_EXCEEDED");
    expect(await v("@mle")).toBe("MEMORY_LIMIT_EXCEEDED");
    expect(await v("@ole")).toBe("OUTPUT_LIMIT_EXCEEDED");
    expect(await v("@internal")).toBe("INTERNAL_ERROR");
    expect(await v("@print hi")).toBe("OK");
    const ce = await e.runCases("CPP", "@compile_error", [{ id: "a", input: "", expectedOutput: "" }, { id: "b", input: "", expectedOutput: "" }], limits, "EXACT");
    expect(ce.compileError).toMatch(/expected ';'/);
    expect(ce.results.every((r) => r.verdict === "COMPILATION_ERROR")).toBe(true);
  });
  it("flags output over maxOutputKb even when the program exits normally", () => {
    const n = normalizeJudge0({ status: { id: 3, description: "Accepted" }, stdout: "x".repeat(70_000), stderr: null, compile_output: null, message: null, time: "0.1", memory: 100, exit_code: 0 }, { memoryLimitMb: 64, maxOutputKb: 64 });
    expect(n.verdict).toBe("OUTPUT_LIMIT_EXCEEDED");
    expect(n.stdout.length).toBeLessThan(70_000); // stored output is clipped
  });
  it("polls until finished, and stops after the first failure when configured", async () => {
    fake.mode.slowPolls = 3;
    const r = await engine().runOnce("JAVA", "@print ok", "", limits);
    expect(r).toMatchObject({ verdict: "OK", stdout: "ok" });
    fake.mode.slowPolls = 0;
    const s = await engine().runCases("PYTHON", "@wrong", [{ id: "a", input: "", expectedOutput: "1" }, { id: "b", input: "", expectedOutput: "2" }], limits, "TRAILING_WHITESPACE", { stopOnFirstFailure: true });
    expect(s.results.map((x) => x.verdict)).toEqual(["WRONG_ANSWER", "SKIPPED"]);
  });
  it("reports Judge0 down / 5xx as transient (retryable) and bad credentials as permanent", async () => {
    fake.mode.down = true;
    await expect(engine().runOnce("C", "@print x", "", limits)).rejects.toSatisfy(isTransient);
    expect(await engine().checkHealth()).toBe(false);
    fake.mode = { error500: true };
    await expect(engine().runOnce("C", "@print x", "", limits)).rejects.toSatisfy(isTransient);
    fake.mode = {};
    const bad = new Judge0ExecutionEngine({ client: new Judge0Client({ baseUrl: fake.url, authToken: "wrong" }), languages: DEFAULT_LANGUAGES });
    await expect(bad.runOnce("C", "@print x", "", limits)).rejects.toSatisfy((e: unknown) => !isTransient(e));
  });
  it("runReference passes only when every case passes, with safe messages", async () => {
    const e = engine();
    const ok = await e.runReference({ language: "PYTHON", sourceCode: "@sum", testCases: [{ id: "a", input: "1 2", expectedOutput: "3" }], limits });
    expect(ok).toMatchObject({ passed: true, message: "All 1 test cases passed" });
    const bad = await e.runReference({ language: "PYTHON", sourceCode: "@sum", testCases: [{ id: "a", input: "1 2", expectedOutput: "3" }, { id: "b", input: "SECRET_IN", expectedOutput: "SECRET_OUT" }], limits });
    expect(bad.passed).toBe(false);
    expect(bad.message).toBe("1/2 passed; first failure: case 2 (wrong answer)");
    expect(JSON.stringify(bad)).not.toMatch(/SECRET/);
  });
});
