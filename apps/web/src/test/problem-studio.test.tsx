import { Route } from "react-router-dom";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProblemEditorPage } from "@/pages/teacher/problems/ProblemEditorPage";
import { TestCaseManager } from "@/pages/teacher/problems/TestCaseManager";
import { fakeUser, renderWithAuth } from "./utils";

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

const problem = {
  id: "p1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["arrays"], category: null, marks: 100, status: "DRAFT", isShared: true, practiceEnabled: false,
  publishedWithPendingValidation: false, author: { id: "u1", name: "Ada" }, isOwner: true, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
  publicCases: 2, hiddenCases: 8, statement: "Find two numbers that add up to the target value.", inputFormat: "n", outputFormat: "x", constraints: "1 <= n", explanation: null,
  scoringMode: "PARTIAL", timeLimitMs: 2000, memoryLimitMb: 256, maxOutputKb: 64, stopOnFirstFailure: false, enabledLanguages: ["PYTHON"], teacherNotes: null,
  testCases: [], starterCodes: [], referenceSolutions: [], usedInTests: 0, publishedAt: null, sourceProblemId: null,
};
const readiness = {
  ready: false, readyExceptValidation: true, engineAvailable: false,
  checks: [{ key: "title", label: "Valid title", state: "pass" }, { key: "validation", label: "Reference solution passes every test case", state: "pending", detail: "Not run: the execution engine arrives in Module 4. This is not a pass." }],
};
const routes = <Route path="/teacher/problems/:id" element={<ProblemEditorPage />} />;

describe("Problem editor publish flow", () => {
  it("shows validation as pending (never passed) and requires explicit acknowledgement to publish", async () => {
    fetchMock.mockImplementation(() => json({ problem, readiness }));
    renderWithAuth(null, { path: "/teacher/problems/p1?tab=publish", routes, user: fakeUser("TEACHER") });
    expect(await screen.findByText("Reference solution passes every test case")).toBeInTheDocument();
    expect(screen.getByLabelText("pending")).toBeInTheDocument();
    expect(screen.getByText(/This is not a pass/)).toBeInTheDocument();
    const publish = screen.getByRole("button", { name: /Publish with validation pending/ });
    expect(publish).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /has not been validated/ }));
    fetchMock.mockImplementationOnce(() => json({ problem: { id: "p1" }, pendingValidation: true }));
    await userEvent.click(publish);
    const call = fetchMock.mock.calls.find(([u]) => String(u).endsWith("/publish"))!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ acknowledgePendingValidation: true });
  });

  it("student preview shows only public examples", async () => {
    const withCases = { ...problem, testCases: [
      { id: "a", input: "1 2", expectedOutput: "3", description: null, isHidden: false, weight: 1, order: 0, category: "BASIC" },
      { id: "b", input: "SECRET_HIDDEN_INPUT", expectedOutput: "SECRET_OUT", description: null, isHidden: true, weight: 1, order: 1, category: "EDGE" },
    ] };
    fetchMock.mockImplementation(() => json({ problem: withCases, readiness }));
    renderWithAuth(null, { path: "/teacher/problems/p1?tab=preview", routes, user: fakeUser("TEACHER") });
    expect(await screen.findByText("Example 1")).toBeInTheDocument();
    expect(screen.queryByText("SECRET_HIDDEN_INPUT")).not.toBeInTheDocument();
  });
});

describe("Test case manager import", () => {
  it("previews row errors and won't import a file with malformed rows", async () => {
    renderWithAuth(<TestCaseManager problemId="p1" cases={[]} locked={false} onChange={() => undefined} />);
    expect(screen.getByText(/public cases/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Bulk import/ }));
    const dialog = screen.getByRole("dialog");
    fetchMock.mockImplementationOnce(() => json({
      summary: { total: 2, valid: 1, invalid: 1, publicCases: 1, hiddenCases: 0 }, imported: 0,
      rows: [{ row: "Row 2", errors: [], preview: { isHidden: false, inputPreview: "1 2", outputPreview: "3", weight: 1, category: "BASIC" } }, { row: "Row 3", errors: ["expected output is missing"], preview: null }],
    }));
    await userEvent.upload(within(dialog).getByLabelText("Test case file"), new File(["visibility,input,expected_output\n"], "cases.csv", { type: "text/csv" }));
    expect(await within(dialog).findByText("expected output is missing")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Import 1 case/ })).toBeDisabled();
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(body).toMatchObject({ format: "csv", dryRun: true, mode: "append" });
  });
});
