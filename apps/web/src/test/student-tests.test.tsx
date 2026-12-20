import { Route } from "react-router-dom";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StudentTestPage } from "@/pages/student/StudentTestPage";
import { StudentProblemPage } from "@/pages/student/StudentProblemPage";
import { fakeUser, renderWithAuth } from "./utils";

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const now = Date.now();
const test = {
  id: "t1", title: "Midterm", description: null, teacher: { name: "Ms T" }, startsAt: new Date(now - 60_000).toISOString(), endsAt: new Date(now + 3600_000).toISOString(),
  durationMinutes: 60, allowedLanguages: ["PYTHON"], maxSubmissionsPerProblem: null, scoringMode: "PARTIAL", submissionPolicy: "BEST", wrongAttemptPenalty: 0,
  requiresPassword: true, archived: false, windowState: "OPEN", assignment: { status: "ASSIGNED", source: "TEACHER", joinedAt: null },
};

describe("Student test page", () => {
  it("asks for the password to join an open test and shows the server's error", async () => {
    fetchMock.mockImplementation((url: string) => (String(url).endsWith("/join") ? json({ error: { code: "INVALID_TEST_PASSWORD", message: "The access password is incorrect." } }, 403) : json({ test, problems: [], serverTime: new Date().toISOString() })));
    renderWithAuth(null, { path: "/student/tests/t1", routes: <Route path="/student/tests/:id" element={<StudentTestPage />} />, user: fakeUser("STUDENT") });
    await userEvent.type(await screen.findByLabelText("Test password"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Join test" }));
    expect(await screen.findByText("The access password is incorrect.")).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/join"))!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ password: "nope" });
  });

  it("hides problems until joined; shows them after", async () => {
    fetchMock.mockImplementation(() => json({ test: { ...test, requiresPassword: false, assignment: { ...test.assignment, status: "JOINED" } }, serverTime: new Date().toISOString(),
      problems: [{ id: "p1", title: "Two Sum", difficulty: "EASY", tags: [], category: null, marks: 50, order: 0 }] }));
    renderWithAuth(null, { path: "/student/tests/t1", routes: <Route path="/student/tests/:id" element={<StudentTestPage />} />, user: fakeUser("STUDENT") });
    expect(await screen.findByRole("link", { name: /Two Sum/ })).toHaveAttribute("href", "/student/problems/p1?testId=t1");
  });
});

describe("Student problem page", () => {
  it("renders statement, public examples and starter code, passing the test context to the API", async () => {
    fetchMock.mockImplementation(() => json({ problem: {
      id: "p1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["arrays"], category: null, marks: 50, statement: "Add **two** numbers.", inputFormat: "a b", outputFormat: "sum",
      constraints: "small", explanation: null, timeLimitMs: 1000, memoryLimitMb: 128, languages: ["PYTHON"],
      examples: [{ number: 1, input: "1 2", expectedOutput: "3", description: null }],
      starterCode: [{ language: "PYTHON", sourceCode: "def solve(): pass", functionSignature: "def solve()", instructions: null }],
    } }));
    renderWithAuth(null, { path: "/student/problems/p1?testId=t1", routes: <Route path="/student/problems/:id" element={<StudentProblemPage />} />, user: fakeUser("STUDENT") });
    expect(await screen.findByRole("heading", { name: "Two Sum" })).toBeInTheDocument();
    expect(screen.getByText("two").tagName).toBe("STRONG");
    expect(screen.getByText("Example 1")).toBeInTheDocument();
    expect(screen.getByText("def solve(): pass")).toBeInTheDocument();
    expect(String(fetchMock.mock.calls[0]![0])).toBe("/api/v1/student/problems/p1?testId=t1");
    expect(screen.getByRole("link", { name: /Open in workspace/ })).toHaveAttribute("href", "/student/workspace?problem=p1&testId=t1&lang=PYTHON");
  });
});
