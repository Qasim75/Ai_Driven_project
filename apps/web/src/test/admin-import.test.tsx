import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdminImportPage } from "@/pages/admin/AdminImportPage";
import { renderWithAuth } from "./utils";

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));

const preview = {
  rows: [
    { row: 2, name: "Ayesha Khan", email: "ayesha@uni.edu", status: "valid", errors: [] },
    { row: 3, name: "Bilal", email: "nope", status: "invalid", errors: ["Enter a valid email address"] },
    { row: 4, name: "Ayesha Again", email: "ayesha@uni.edu", status: "duplicate", errors: ["Duplicate of row 2 in this file"] },
  ],
  summary: { totalRows: 3, valid: 1, imported: 0, failed: 3, duplicates: 1, invalid: 1, existing: 0 },
};

describe("AdminImportPage", () => {
  it("uploads, previews row errors, commits only valid rows and shows the summary", async () => {
    renderWithAuth(<AdminImportPage />);
    expect(screen.getByRole("link", { name: /Download template/ })).toHaveAttribute("href", "/api/v1/users/import/template");
    fetchMock.mockReturnValueOnce(json(preview));
    const file = new File(["name,email\n..."], "class.csv", { type: "text/csv" });
    await userEvent.upload(screen.getByLabelText("CSV file"), file);

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Duplicate of row 2 in this file")).toBeInTheDocument();

    fetchMock.mockReturnValueOnce(json({ ...preview, summary: { ...preview.summary, imported: 1, failed: 2 } }));
    await userEvent.click(screen.getByRole("button", { name: /Import 1 valid student/ }));
    const body = JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string);
    expect(body.rows).toEqual([{ row: 2, name: "Ayesha Khan", email: "ayesha@uni.edu" }]);
    expect(await screen.findByText(/Imported 1 student\./)).toBeInTheDocument();
    const summary = screen.getByLabelText("Import summary");
    expect(within(summary).getByText("Imported").nextSibling).toHaveTextContent("1");
  });
});
