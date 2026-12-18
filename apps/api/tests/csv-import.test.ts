import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { client, loginAs, makeUser, resetDb, tokenFromMail } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";
import { parseCsv, safeCell, toCsv } from "../src/lib/csv";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });

const CSV = [
  "Name,Email",
  "Ayesha Khan,ayesha@uni.edu",          // row 2 valid
  "Bilal Ahmed,not-an-email",            // row 3 invalid email
  ",missing@uni.edu",                    // row 4 missing name
  "Ayesha Again,AYESHA@uni.edu",         // row 5 duplicate of row 2
  "Existing Person,taken@uni.edu",       // row 6 already registered
  '"Khan, Sara",sara@uni.edu',           // row 7 valid, quoted comma
  "=HYPERLINK(1),evil@uni.edu",          // row 8 formula-looking name -> invalid
].join("\r\n");

describe("CSV library", () => {
  it("parses quotes, commas, CRLF and BOM", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","he said ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'he said "hi"']]);
  });
  it("neutralises formula injection on export", () => {
    expect(safeCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(safeCell("+1")).toBe("'+1");
    expect(safeCell("@cmd")).toBe("'@cmd");
    expect(safeCell("a,b")).toBe('"a,b"');
    expect(toCsv([["=1", "ok"]])).toBe("'=1,ok\r\n");
  });
});

describe("CSV student import", () => {
  it("serves a template", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    const res = await api.get("/api/v1/users/import/template").set("Cookie", cookie);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.text.split("\r\n")[0]).toBe("name,email");
  });

  it("previews with row-specific errors, duplicates, missing fields and existing accounts", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    await makeUser("STUDENT", { email: "taken@uni.edu" });
    const res = await api.post("/api/v1/users/import/preview").set("Cookie", cookie).send({ csv: CSV });
    expect(res.status).toBe(200);
    const byRow = Object.fromEntries(res.body.rows.map((r: { row: number; status: string }) => [r.row, r.status]));
    expect(byRow).toEqual({ 2: "valid", 3: "invalid", 4: "invalid", 5: "duplicate", 6: "exists", 7: "valid", 8: "invalid" });
    expect(res.body.rows.find((r: { row: number }) => r.row === 4).errors).toContain("Name is missing");
    expect(res.body.summary).toMatchObject({ totalRows: 7, valid: 2, invalid: 3, duplicates: 1, existing: 1 });
    expect(await prisma.user.count()).toBe(2); // preview writes nothing
  });

  it("imports only valid rows, re-validating server-side, and sends invitations (no passwords anywhere)", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    await makeUser("STUDENT", { email: "taken@uni.edu" });
    const { body: preview } = await api.post("/api/v1/users/import/preview").set("Cookie", cookie).send({ csv: CSV });
    // Send every row, including bad ones, as a tampered client would: the server must filter.
    const rows = preview.rows.map((r: { row: number; name: string; email: string }) => ({ row: r.row, name: r.name, email: r.email }));
    const res = await api.post("/api/v1/users/import/commit").set("Cookie", cookie).send({ rows });
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({ totalRows: 7, valid: 2, imported: 2, failed: 5, duplicates: 1, invalid: 3, existing: 1 });

    const imported = await prisma.user.findMany({ where: { email: { in: ["ayesha@uni.edu", "sara@uni.edu"] } }, include: { role: true } });
    expect(imported.map((u) => [u.role.name, u.passwordHash])).toEqual([["STUDENT", null], ["STUDENT", null]]);
    expect(await tokenFromMail("sara@uni.edu")).toBeTruthy();
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: "user.import" } });
    expect(log.metadata).toMatchObject({ imported: 2, totalRows: 7 });
    expect(JSON.stringify(log.metadata)).not.toMatch(/@/); // no emails in the audit entry

    // Importing the same file again: everything now exists or is invalid.
    const again = await api.post("/api/v1/users/import/commit").set("Cookie", cookie).send({ rows });
    expect(again.body.summary.imported).toBe(0);
  });

  it("rejects files without the required header", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    const res = await api.post("/api/v1/users/import/preview").set("Cookie", cookie).send({ csv: "first,last\nA,B" });
    expect(res.status).toBe(400);
  });

  it("exports a spreadsheet-safe CSV", async () => {
    const { cookie } = await loginAs(api, "ADMIN");
    await prisma.user.create({ data: { email: "x@uni.edu", name: "=cmd|' /C calc'!A0", roleId: (await prisma.role.findUniqueOrThrow({ where: { name: "STUDENT" } })).id } });
    const res = await api.get("/api/v1/users/export.csv?role=STUDENT").set("Cookie", cookie);
    expect(res.text).toContain("'=cmd");
    expect(res.text).not.toMatch(/^=cmd/m);
  });
});
