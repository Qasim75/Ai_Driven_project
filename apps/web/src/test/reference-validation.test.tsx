import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { ReferencePanel } from "@/pages/teacher/problems/CodePanels";
import type { ReferenceDto } from "@/lib/types";

vi.mock("@/components/code/LazyCodeEditor", () => ({ LazyCodeEditor: ({ value }: { value: string }) => <pre>{value}</pre> }));
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
const ref = (o: Partial<ReferenceDto>): ReferenceDto => ({ id: "r1", language: "PYTHON", sourceCode: "print(1)", validationStatus: "PENDING", validationMessage: null, validatedAt: null, validationDetails: null, ...o });

/** Simulates the editor page: onSaved reloads the problem, which the worker eventually updates. */
function Harness({ sequence }: { sequence: ReferenceDto[] }) {
  const [i, setI] = useState(0);
  return <ReferencePanel problemId="p1" languages={["PYTHON"]} refs={[sequence[Math.min(i, sequence.length - 1)]!]} locked={false} onSaved={() => setI((x) => x + 1)} pendingPublished />;
}

describe("Reference validation panel", () => {
  it("starts validation, polls while RUNNING and shows the per-case result", async () => {
    fetchMock.mockImplementation(() => json({ engineAvailable: true, queued: true, message: "Validation started." }, 202));
    render(<Harness sequence={[
      ref({}),
      ref({ validationStatus: "RUNNING", validationMessage: "Validation queued…" }),
      ref({ validationStatus: "PASSED", validationMessage: "Passed all 2 test cases.", validatedAt: new Date().toISOString(), validationDetails: [{ order: 1, isHidden: false, verdict: "PASSED", timeMs: 10, memoryKb: 100 }, { order: 2, isHidden: true, verdict: "PASSED", timeMs: 11, memoryKb: 100 }] }),
    ]} />);
    expect(screen.getByText(/published while validation was pending/)).toBeInTheDocument();
    expect(screen.getByTestId("validation-status")).toHaveTextContent("Validation pending");
    await userEvent.click(screen.getByRole("button", { name: /Run validation/ }));
    expect(await screen.findByText("Validating…")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("validation-status")).toHaveTextContent("Passed all test cases"), { timeout: 4000 });
    expect(screen.getByText("H2")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/teacher/problems/p1/reference-solutions/validate");
  });

  it("never shows a pass when the engine is unavailable", async () => {
    fetchMock.mockImplementation(() => json({ engineAvailable: false, queued: false, results: [], message: "Validation is pending" }, 202));
    render(<Harness sequence={[ref({}), ref({ validationMessage: "Not validated: the execution engine is not available." })]} />);
    await userEvent.click(screen.getByRole("button", { name: /Run validation/ }));
    expect(await screen.findByText(/execution engine is not available/)).toBeInTheDocument();
    expect(screen.getByTestId("validation-status")).toHaveTextContent("Validation pending");
  });
});
