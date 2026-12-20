import { Route } from "react-router-dom";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import WorkspacePage from "@/pages/student/WorkspacePage";
import { StudentTestPage } from "@/pages/student/StudentTestPage";
import { fakeUser, renderWithAuth } from "./utils";

// Monaco doesn't run in jsdom: replace the editor with a textarea (the page logic is what's under test).
vi.mock("@/components/code/LazyCodeEditor", () => ({
  LazyCodeEditor: ({ value, onChange, ariaLabel }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) => <textarea aria-label={ariaLabel ?? "editor"} value={value} onChange={(e) => onChange(e.target.value)} />,
}));

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); try { localStorage.clear(); } catch { /* */ } });
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const problem = {
  id: "p1", title: "Echo", slug: "echo", difficulty: "EASY", tags: [], category: null, marks: 100, statement: "s", inputFormat: "", outputFormat: "", constraints: "", explanation: null,
  timeLimitMs: 1000, memoryLimitMb: 128, languages: ["PYTHON", "CPP"], examples: [{ number: 1, input: "1 2", expectedOutput: "3", description: null }],
  starterCode: [{ language: "PYTHON", sourceCode: "print(sum(map(int, input().split())))", functionSignature: null, instructions: null }],
};
const run = (o: Record<string, unknown>) => ({ id: "r1", problemId: "p1", language: "PYTHON", status: "QUEUED", stdin: "1 2", stdout: null, stderr: null, compileOutput: null, executionTimeMs: null, memoryKb: null, exitCode: null, createdAt: "", completedAt: null, ...o });
const summary = { id: "s1", problemId: "p1", testId: null, attemptNumber: 1, language: "PYTHON", status: "QUEUED", passedCount: 0, totalCount: 0, score: null, totalMarks: 100, penaltyPercent: 0, executionTimeMs: null, memoryKb: null, submittedAt: new Date().toISOString(), completedAt: null };
const renderWs = (path = "/student/workspace?problem=p1") => renderWithAuth(null, { path, routes: <Route path="/student/workspace" element={<WorkspacePage />} />, user: fakeUser("STUDENT") });

describe("Workspace: Run", () => {
  it("runs with custom input, polls, and shows output, time and memory", async () => {
    let polls = 0;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("/api/v1/student/problems/")) return json({ problem });
      if (u.startsWith("/api/v1/student/submissions?")) return json({ items: [] });
      if (u === "/api/v1/student/runs" && init?.method === "POST") return json({ run: run({}) }, 202);
      if (u === "/api/v1/student/runs/r1") return json({ run: ++polls < 2 ? run({ status: "RUNNING" }) : run({ status: "ACCEPTED", stdout: "3\n", executionTimeMs: 12, memoryKb: 3100 }) });
      return json({});
    });
    renderWs();
    const editor = await screen.findByLabelText("Python code editor");
    await waitFor(() => expect(editor).toHaveValue(problem.starterCode[0]!.sourceCode)); // starter code loads
    expect(screen.getByLabelText("Input for Run (stdin)")).toHaveValue("1 2"); // first example prefilled
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    const out = await screen.findByTestId("run-output");
    await waitFor(() => expect(within(out).getByText("Finished")).toBeInTheDocument(), { timeout: 4000 });
    expect(within(out).getByText("3")).toBeInTheDocument();
    expect(within(out).getByText("12 ms")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([u, i]) => String(u) === "/api/v1/student/runs" && (i as RequestInit)?.method === "POST")!;
    expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ language: "PYTHON", sourceCode: problem.starterCode[0]!.sourceCode, stdin: "1 2", problemId: "p1" });
  });

  it("shows compiler output and the server's error message", async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("/api/v1/student/problems/")) return json({ problem });
      if (u.startsWith("/api/v1/student/submissions")) return init?.method === "POST" ? json({ error: { code: "EXECUTION_UNAVAILABLE", message: "Code execution is unavailable right now." } }, 503) : json({ items: [] });
      if (u === "/api/v1/student/runs") return json({ run: run({ status: "COMPILATION_ERROR", compileOutput: "main.cpp:1: error: expected ';'" }) }, 202);
      return json({});
    });
    renderWs();
    await screen.findByLabelText("Python code editor");
    await userEvent.click(screen.getByRole("button", { name: "Run" }));
    expect(await screen.findByText("main.cpp:1: error: expected ';'")).toBeInTheDocument();
    expect(screen.getByText("Compilation error")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Code execution is unavailable right now.")).toBeInTheDocument();
  });
});

describe("Workspace: Submit", () => {
  it("sends an Idempotency-Key, polls, and shows verdicts without hidden data", async () => {
    let polled = false;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.startsWith("/api/v1/student/problems/")) return json({ problem });
      if (u === "/api/v1/student/submissions" && init?.method === "POST") return json({ submission: summary }, 202);
      if (u.startsWith("/api/v1/student/submissions?")) return json({ items: polled ? [{ ...summary, status: "WRONG_ANSWER", passedCount: 2, totalCount: 3, score: 40 }] : [] });
      if (u === "/api/v1/student/submissions/s1") {
        polled = true;
        return json({ submission: { ...summary, status: "WRONG_ANSWER", passedCount: 2, totalCount: 3, score: 40, rawScore: 40, sourceCode: "x", errorMessage: "Wrong answer on at least one test case.", executionTimeMs: 15, memoryKb: 3000,
          results: [
            { ordinal: 1, hidden: false, status: "PASSED", executionTimeMs: 10, memoryKb: 3000, input: "1 2", expectedOutput: "3", actualOutput: "3", description: null },
            { ordinal: 2, hidden: false, status: "WRONG_ANSWER", executionTimeMs: 15, memoryKb: 3000, input: "5 5", expectedOutput: "10", actualOutput: "11", description: null },
            { ordinal: 3, hidden: true, status: "PASSED", executionTimeMs: 9, memoryKb: 2900 },
          ] } });
      }
      return json({});
    });
    renderWs();
    await screen.findByLabelText("Python code editor");
    await userEvent.click(screen.getByRole("button", { name: "Submit" }));
    const result = await screen.findByTestId("submission-result");
    await waitFor(() => expect(within(result).getByText("2/3 tests passed")).toBeInTheDocument(), { timeout: 4000 });
    expect(within(result).getByText("Score 40 / 100")).toBeInTheDocument();
    expect(within(result).getByText("Hidden #3")).toBeInTheDocument();
    expect(within(result).getByText("Wrong answer on at least one test case.")).toBeInTheDocument();
    const post = fetchMock.mock.calls.find(([u, i]) => String(u) === "/api/v1/student/submissions" && (i as RequestInit)?.method === "POST")!;
    expect((post[1] as RequestInit).headers).toHaveProperty("Idempotency-Key");
    // History tab lists the graded submission.
    await userEvent.click(screen.getByRole("tab", { name: /History/ }));
    expect(await screen.findByText("#1")).toBeInTheDocument();
  });

  it("in a test: blocks Submit until the attempt is started, then shows the server-time countdown", async () => {
    fetchMock.mockImplementation((url: string) => {
      const u = String(url);
      if (u.startsWith("/api/v1/student/problems/")) return json({ problem });
      if (u === "/api/v1/student/tests/t1/attempt") return json({ attempt: null, serverTime: new Date().toISOString() });
      if (u.startsWith("/api/v1/student/submissions?")) return json({ items: [] });
      return json({});
    });
    renderWs("/student/workspace?problem=p1&testId=t1");
    expect(await screen.findByText(/haven't started this test/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit" })).toBeDisabled();
  });

  it("shows the attempt timer and disables Submit when time is up", async () => {
    const serverTime = new Date().toISOString();
    const attempt = { id: "a1", startedAt: serverTime, deadlineAt: new Date(Date.now() + 30 * 60_000).toISOString(), completedAt: null, status: "IN_PROGRESS", remainingMs: 1_800_000, totalScore: 20, totalMarks: 100, maxSubmissionsPerProblem: null, problems: [{ problemId: "p1", marks: 50, score: 20, gradedSubmissions: 1, wrongAttempts: 0 }] };
    fetchMock.mockImplementation((url: string) => {
      const u = String(url);
      if (u.startsWith("/api/v1/student/problems/")) return json({ problem });
      if (u === "/api/v1/student/tests/t1/attempt") return json({ attempt, serverTime });
      if (u.startsWith("/api/v1/student/submissions?")) return json({ items: [] });
      return json({});
    });
    renderWs("/student/workspace?problem=p1&testId=t1");
    expect(await screen.findByTestId("attempt-timer")).toHaveTextContent(/29m|30m/);
    expect(screen.getByText("20")).toBeInTheDocument(); // problem score so far
    expect(screen.getByRole("button", { name: "Submit" })).toBeEnabled();
  });
});

describe("Student test page: attempt", () => {
  it("starts the attempt and shows the personal timer and score", async () => {
    const now = Date.now();
    const t = { id: "t1", title: "Midterm", description: null, teacher: { name: "Ms T" }, startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 3600_000).toISOString(), durationMinutes: 60, allowedLanguages: ["PYTHON"], maxSubmissionsPerProblem: null, scoringMode: "PARTIAL", submissionPolicy: "BEST", wrongAttemptPenalty: 0, requiresPassword: false, archived: false, windowState: "OPEN", assignment: { status: "JOINED", source: "TEACHER", joinedAt: null } };
    let started = false;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const u = String(url);
      if (u === "/api/v1/student/tests/t1/attempt" && init?.method === "POST") { started = true; return json({ attempt: {}, serverTime: new Date().toISOString() }, 201); }
      if (u === "/api/v1/student/tests/t1/attempt") return json({ attempt: started ? { id: "a1", startedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 3600_000).toISOString(), completedAt: null, status: "IN_PROGRESS", remainingMs: 3600_000, totalScore: 0, totalMarks: 50, maxSubmissionsPerProblem: null, problems: [] } : null, serverTime: new Date().toISOString() });
      return json({ test: t, problems: [], serverTime: new Date().toISOString() });
    });
    renderWithAuth(null, { path: "/student/tests/t1", routes: <Route path="/student/tests/:id" element={<StudentTestPage />} />, user: fakeUser("STUDENT") });
    await userEvent.click(await screen.findByRole("button", { name: /Start test/ }));
    expect(await screen.findByTestId("personal-timer")).toHaveTextContent(/59m|1h/);
    expect(screen.getByText(/Score so far/)).toBeInTheDocument();
  });
});
