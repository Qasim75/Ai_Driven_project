import { CSV_IMPORT_MAX_ROWS, csvImportRowSchema, type ImportPreviewRow, type ImportSummary } from "@vn/shared";
import { parseCsv } from "../../lib/csv";
import { prisma } from "../../lib/prisma";
import { badRequest } from "../../lib/errors";
import { logger } from "../../lib/logger";
import { createInvitedUser, sendInvitation } from "./users.service";

export const TEMPLATE_HEADERS = ["name", "email"];

function headerIndex(header: string[]) {
  const norm = header.map((h) => h.trim().toLowerCase().replace(/[\s_]+/g, ""));
  const name = norm.findIndex((h) => h === "name" || h === "fullname");
  const email = norm.findIndex((h) => h === "email" || h === "emailaddress");
  if (name < 0 || email < 0) throw badRequest('The first row must be a header containing "name" and "email" columns. Download the template for the exact format.');
  return { name, email };
}

/** Validates rows: required fields, email format, duplicates within the file, and accounts that already exist. */
export async function validateRows(input: { name: string; email: string; row: number }[]): Promise<ImportPreviewRow[]> {
  const seen = new Map<string, number>();
  const out: ImportPreviewRow[] = input.map(({ name, email, row }) => {
    const rawName = (name ?? "").trim();
    const rawEmail = (email ?? "").trim().toLowerCase();
    const errors: string[] = [];
    if (!rawName) errors.push("Name is missing");
    if (!rawEmail) errors.push("Email is missing");
    if (rawName || rawEmail) {
      const r = csvImportRowSchema.safeParse({ name: rawName, email: rawEmail });
      if (!r.success) for (const i of r.error.issues) if (!(i.path[0] === "name" && !rawName) && !(i.path[0] === "email" && !rawEmail)) errors.push(i.message);
    }
    let status: ImportPreviewRow["status"] = errors.length ? "invalid" : "valid";
    if (status === "valid") {
      const first = seen.get(rawEmail);
      if (first !== undefined) { status = "duplicate"; errors.push(`Duplicate of row ${first} in this file`); }
      else seen.set(rawEmail, row);
    }
    return { row, name: rawName, email: rawEmail, status, errors };
  });

  const candidates = out.filter((r) => r.status === "valid").map((r) => r.email);
  if (candidates.length) {
    const existing = await prisma.user.findMany({ where: { email: { in: candidates } }, select: { email: true } });
    const taken = new Set(existing.map((e) => e.email));
    for (const r of out) if (r.status === "valid" && taken.has(r.email)) { r.status = "exists"; r.errors.push("An account with this email already exists"); }
  }
  return out;
}

export async function previewCsv(csv: string) {
  const rows = parseCsv(csv);
  if (rows.length === 0) throw badRequest("The file is empty");
  const idx = headerIndex(rows[0]!);
  const data = rows.slice(1);
  if (data.length === 0) throw badRequest("The file has a header but no student rows");
  if (data.length > CSV_IMPORT_MAX_ROWS) throw badRequest(`At most ${CSV_IMPORT_MAX_ROWS} rows can be imported at once`);
  // Row numbers match what a spreadsheet shows (header = row 1).
  const preview = await validateRows(data.map((r, i) => ({ name: r[idx.name] ?? "", email: r[idx.email] ?? "", row: i + 2 })));
  return { rows: preview, summary: summarize(preview, 0) };
}

export function summarize(rows: ImportPreviewRow[], imported: number): ImportSummary {
  const count = (s: ImportPreviewRow["status"]) => rows.filter((r) => r.status === s).length;
  const valid = count("valid");
  return {
    totalRows: rows.length, valid, imported, duplicates: count("duplicate"), invalid: count("invalid"), existing: count("exists"),
    failed: rows.length - imported,
  };
}

/**
 * Re-validates everything server-side (the preview is never trusted) and imports valid rows.
 * Each student is created with its invitation token in one transaction; invitations are sent after commit.
 */
export async function commitImport(rows: { row: number; name: string; email: string }[], actorId: string) {
  if (rows.length === 0) throw badRequest("No rows to import");
  if (rows.length > CSV_IMPORT_MAX_ROWS) throw badRequest(`At most ${CSV_IMPORT_MAX_ROWS} rows can be imported at once`);
  const checked = await validateRows(rows);
  const toCreate = checked.filter((r) => r.status === "valid");
  const created = await prisma.$transaction(
    async (tx) => {
      const out: { name: string; email: string; token: string }[] = [];
      for (const r of toCreate) {
        const { token } = await createInvitedUser(tx, { name: r.name, email: r.email, role: "STUDENT" }, actorId);
        out.push({ name: r.name, email: r.email, token });
      }
      return out;
    },
    { timeout: 60_000 },
  );
  for (const c of created) sendInvitation(c, "STUDENT", c.token);
  for (const r of checked) if (r.status === "valid") (r as ImportPreviewRow & { imported?: boolean }).imported = true;
  logger.info({ imported: created.length, total: rows.length }, "csv import committed");
  return { rows: checked, summary: summarize(checked, created.length) };
}
