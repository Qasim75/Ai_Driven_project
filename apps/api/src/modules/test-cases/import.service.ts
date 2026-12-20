import { unzipSync, zipSync, strToU8, strFromU8 } from "fflate";
import { PROBLEM_LIMITS, TEST_CASE_CATEGORIES, testCaseSchema, type TestCaseInput } from "@vn/shared";
import { parseCsv, toCsv } from "../../lib/csv";
import { badRequest } from "../../lib/errors";

export interface ImportRow {
  row: string;          // "Row 3", "Item 2" or a ZIP file name, so errors point at the exact source
  value: TestCaseInput | null;
  errors: string[];
  preview?: { isHidden: boolean; inputPreview: string; outputPreview: string; weight: number; category: string; description: string | null };
}

const trunc = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n)}…` : s);

function validateRow(row: string, raw: Record<string, unknown>): ImportRow {
  const errors: string[] = [];
  const vis = String(raw.visibility ?? (raw.isHidden === true ? "hidden" : raw.isHidden === false ? "public" : "")).trim().toLowerCase();
  if (!["public", "hidden"].includes(vis)) errors.push('visibility must be "public" or "hidden"');
  const category = String(raw.category ?? "BASIC").trim().toUpperCase() || "BASIC";
  if (!(TEST_CASE_CATEGORIES as readonly string[]).includes(category)) errors.push(`category must be one of ${TEST_CASE_CATEGORIES.join(", ")}`);
  const weightRaw = raw.weight === undefined || raw.weight === "" ? 1 : Number(raw.weight);
  if (raw.input === undefined || raw.input === null) errors.push("input is missing");
  if (raw.expectedOutput === undefined || raw.expectedOutput === null || raw.expectedOutput === "") errors.push("expected output is missing");
  if (errors.length) return { row, value: null, errors };

  const candidate = {
    input: String(raw.input), expectedOutput: String(raw.expectedOutput),
    description: raw.description ? String(raw.description) : null,
    isHidden: vis === "hidden", weight: weightRaw, category,
  };
  const r = testCaseSchema.safeParse(candidate);
  if (!r.success) return { row, value: null, errors: r.error.issues.map((i) => `${i.path.join(".") || "row"}: ${i.message}`) };
  return {
    row, value: r.data, errors: [],
    preview: { isHidden: r.data.isHidden, inputPreview: trunc(r.data.input), outputPreview: trunc(r.data.expectedOutput), weight: r.data.weight ?? 1, category: r.data.category ?? "BASIC", description: r.data.description ?? null },
  };
}

/** CSV columns: visibility,input,expected_output,weight,description,category (quoted cells may span lines). */
export function parseCsvCases(text: string): ImportRow[] {
  const rows = parseCsv(text);
  if (rows.length < 2) throw badRequest("The CSV needs a header row and at least one test case");
  const header = rows[0]!.map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const idx = { visibility: col("visibility", "type"), input: col("input"), expected: col("expected_output", "expectedoutput", "output", "expected"),
    weight: col("weight"), description: col("description"), category: col("category") };
  if (idx.visibility < 0 || idx.input < 0 || idx.expected < 0) throw badRequest('CSV header must include "visibility", "input" and "expected_output". Download the template for the exact format.');
  return rows.slice(1).map((r, i) => validateRow(`Row ${i + 2}`, {
    visibility: r[idx.visibility], input: r[idx.input], expectedOutput: r[idx.expected],
    weight: idx.weight >= 0 ? r[idx.weight] : undefined, description: idx.description >= 0 ? r[idx.description] : undefined, category: idx.category >= 0 ? r[idx.category] : undefined,
  }));
}

/** JSON: an array of cases, or { "testCases": [...] }. Keys: visibility|isHidden, input, expectedOutput, weight, description, category. */
export function parseJsonCases(text: string): ImportRow[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch (e) { throw badRequest(`Invalid JSON: ${(e as Error).message}`); }
  const list = Array.isArray(data) ? data : (data as { testCases?: unknown })?.testCases;
  if (!Array.isArray(list) || list.length === 0) throw badRequest('JSON must be a non-empty array of test cases, or an object with a "testCases" array');
  return list.map((item, i) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { row: `Item ${i + 1}`, value: null, errors: ["each item must be an object"] };
    const o = item as Record<string, unknown>;
    return validateRow(`Item ${i + 1}`, { ...o, expectedOutput: o.expectedOutput ?? o.expected_output ?? o.output });
  });
}

/**
 * ZIP layout: public/<name>.in + public/<name>.out and hidden/<name>.in + hidden/<name>.out,
 * optionally under one top-level folder. Optional meta.json: { "<visibility>/<name>": { weight, description, category } }.
 * Sizes are checked from the ZIP headers before anything is decompressed (zip-bomb protection).
 */
export function parseZipCases(base64: string): ImportRow[] {
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(Buffer.from(base64, "base64")); } catch { throw badRequest("The ZIP file could not be read"); }
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw badRequest("Not a ZIP file");
  let files: Record<string, Uint8Array>;
  let total = 0, count = 0, tooBig = false;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (f.name.endsWith("/")) return false;
        count++; total += f.originalSize;
        if (count > PROBLEM_LIMITS.zipMaxFiles || total > PROBLEM_LIMITS.zipMaxUncompressedBytes) { tooBig = true; return false; }
        return true;
      },
    });
  } catch { throw badRequest("The ZIP file is corrupted or uses an unsupported compression method"); }
  if (tooBig) throw badRequest(`The ZIP is too large: at most ${PROBLEM_LIMITS.zipMaxFiles} files and ${PROBLEM_LIMITS.zipMaxUncompressedBytes / 1_000_000} MB uncompressed`);

  // Strip a single shared top-level folder (e.g. "two-sum/public/1.in").
  const names = Object.keys(files).filter((n) => !n.startsWith("__MACOSX/") && !n.split("/").pop()!.startsWith("."));
  const tops = new Set(names.map((n) => n.split("/")[0]));
  const strip = tops.size === 1 && !["public", "hidden", "meta.json"].includes([...tops][0]!) ? `${[...tops][0]}/` : "";
  const entries = new Map<string, Uint8Array>();
  for (const n of names) entries.set(n.slice(strip.length), files[n]!);

  let meta: Record<string, { weight?: number; description?: string; category?: string }> = {};
  if (entries.has("meta.json")) {
    try { meta = JSON.parse(strFromU8(entries.get("meta.json")!)); } catch { throw badRequest("meta.json is not valid JSON"); }
    entries.delete("meta.json");
  }

  const pairs = new Map<string, { vis: string; name: string; in?: string; out?: string }>();
  const rows: ImportRow[] = [];
  for (const [path, data] of entries) {
    const m = path.match(/^(public|hidden)\/([^/]+)\.(in|out)$/i);
    if (!m) { rows.push({ row: path, value: null, errors: ['unexpected file: use public/<name>.in|.out or hidden/<name>.in|.out'] }); continue; }
    const vis = m[1]!.toLowerCase(), name = m[2]!, key = `${vis}/${name}`;
    const p = pairs.get(key) ?? { vis, name };
    let content: string;
    try { content = new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { rows.push({ row: path, value: null, errors: ["file is not UTF-8 text"] }); continue; }
    if (m[3]!.toLowerCase() === "in") p.in = content; else p.out = content;
    pairs.set(key, p);
  }
  const sorted = [...pairs.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  for (const [key, p] of sorted) {
    if (p.in === undefined) { rows.push({ row: `${key}.out`, value: null, errors: [`missing ${key}.in`] }); continue; }
    if (p.out === undefined) { rows.push({ row: `${key}.in`, value: null, errors: [`missing ${key}.out`] }); continue; }
    const m = meta[key] ?? {};
    rows.push(validateRow(key, { visibility: p.vis, input: p.in, expectedOutput: p.out, weight: m.weight, description: m.description, category: m.category }));
  }
  if (rows.length === 0) throw badRequest("The ZIP contains no test cases");
  return rows;
}

export function parseImport(format: "csv" | "json" | "zip", content: string): ImportRow[] {
  const rows = format === "csv" ? parseCsvCases(content) : format === "json" ? parseJsonCases(content) : parseZipCases(content);
  if (rows.length > PROBLEM_LIMITS.maxCasesPerProblem) throw badRequest(`At most ${PROBLEM_LIMITS.maxCasesPerProblem} test cases per problem`);
  return rows;
}

// ---------- Templates ----------
const SAMPLE = [
  { visibility: "public", input: "2 3", expectedOutput: "5", weight: 1, description: "Small positive numbers", category: "BASIC" },
  { visibility: "public", input: "-4 10", expectedOutput: "6", weight: 1, description: "Negative operand", category: "BASIC" },
  { visibility: "hidden", input: "0 0", expectedOutput: "0", weight: 2, description: "Zeros", category: "EDGE" },
  { visibility: "hidden", input: "1000000000 1000000000", expectedOutput: "2000000000", weight: 3, description: "Upper bound", category: "BOUNDARY" },
];

export function template(format: "csv" | "json" | "zip"): { body: Buffer | string; type: string; filename: string } {
  if (format === "csv") {
    return { type: "text/csv; charset=utf-8", filename: "test-cases-template.csv",
      body: toCsv([["visibility", "input", "expected_output", "weight", "description", "category"], ...SAMPLE.map((s) => [s.visibility, s.input, s.expectedOutput, s.weight, s.description, s.category])]) };
  }
  if (format === "json") return { type: "application/json", filename: "test-cases-template.json", body: JSON.stringify({ testCases: SAMPLE }, null, 2) + "\n" };
  const files: Record<string, Uint8Array> = {};
  const meta: Record<string, object> = {};
  SAMPLE.forEach((s, i) => {
    const key = `${s.visibility}/${String(i + 1).padStart(2, "0")}`;
    files[`${key}.in`] = strToU8(`${s.input}\n`);
    files[`${key}.out`] = strToU8(`${s.expectedOutput}\n`);
    meta[key] = { weight: s.weight, description: s.description, category: s.category };
  });
  files["meta.json"] = strToU8(JSON.stringify(meta, null, 2) + "\n");
  return { type: "application/zip", filename: "test-cases-template.zip", body: Buffer.from(zipSync(files)) };
}
