import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { client, loginAs, resetDb } from "./helpers";
import { makeProblem } from "./m3-fixtures";
import { prisma } from "../src/lib/prisma";
import { redis } from "../src/lib/redis";

const api = client();
beforeEach(resetDb);
afterAll(async () => { await prisma.$disconnect(); redis.disconnect(); });
const P = "/api/v1/teacher/problems";
const TC = "/api/v1/teacher/test-cases";

async function setup() {
  const t = await loginAs(api, "TEACHER");
  const p = await makeProblem(t.user.id, { ready: false });
  return { ...t, p };
}
const zipB64 = (files: Record<string, string>) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])))).toString("base64");

describe("test case manager", () => {
  it("creates public and hidden cases, updates, duplicates, reorders and deletes", async () => {
    const { cookie, p } = await setup();
    const pub = await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "1 2\n", expectedOutput: "3\n", isHidden: false, description: "basic", weight: 1 });
    const hid = await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "0 0", expectedOutput: "0", isHidden: true, weight: 5, category: "EDGE" });
    expect([pub.status, hid.status]).toEqual([201, 201]);
    expect(hid.body.testCase).toMatchObject({ isHidden: true, weight: 5, category: "EDGE", order: 1 });

    expect((await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "1", expectedOutput: "", isHidden: true })).status).toBe(400);
    expect((await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "1", expectedOutput: "1", isHidden: true, weight: 0 })).status).toBe(400);

    const upd = await api.patch(`${TC}/${hid.body.testCase.id}`).set("Cookie", cookie).send({ isHidden: false, expectedOutput: "zero" });
    expect(upd.body.testCase).toMatchObject({ isHidden: false, expectedOutput: "zero" });

    const dup = await api.post(`${TC}/${pub.body.testCase.id}/duplicate`).set("Cookie", cookie);
    expect(dup.status).toBe(201);
    const ids = (await api.get(`${P}/${p.id}/test-cases`).set("Cookie", cookie)).body.items.map((c: { id: string }) => c.id);
    expect(ids).toHaveLength(3);
    const reversed = [...ids].reverse();
    expect((await api.put(`${P}/${p.id}/test-cases/order`).set("Cookie", cookie).send({ ids: reversed })).status).toBe(200);
    expect((await api.get(`${P}/${p.id}/test-cases`).set("Cookie", cookie)).body.items.map((c: { id: string }) => c.id)).toEqual(reversed);
    expect((await api.put(`${P}/${p.id}/test-cases/order`).set("Cookie", cookie).send({ ids: reversed.slice(1) })).status).toBe(400);

    expect((await api.del(`${TC}/${ids[0]}`).set("Cookie", cookie)).status).toBe(204);
    expect(await prisma.testCase.count({ where: { problemId: p.id } })).toBe(2);
  });

  it("enforces the 2 public / 8 hidden minimum through readiness", async () => {
    const { cookie, p } = await setup();
    for (let i = 0; i < 2; i++) await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: `${i}`, expectedOutput: `${i}`, isHidden: false });
    for (let i = 0; i < 7; i++) await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: `${i}`, expectedOutput: `${i}`, isHidden: true });
    const checks = (await api.get(`${P}/${p.id}/readiness`).set("Cookie", cookie)).body.readiness.checks;
    expect(checks.find((c: { key: string }) => c.key === "publicCases").state).toBe("pass");
    expect(checks.find((c: { key: string }) => c.key === "hiddenCases")).toMatchObject({ state: "fail", detail: "7 hidden" });
    await api.post(`${P}/${p.id}/test-cases`).set("Cookie", cookie).send({ input: "x", expectedOutput: "x", isHidden: true });
    expect((await api.get(`${P}/${p.id}/readiness`).set("Cookie", cookie)).body.readiness.checks.find((c: { key: string }) => c.key === "hiddenCases").state).toBe("pass");
  });
});

describe("bulk import", () => {
  const imp = (cookie: string, id: string, body: object) => api.post(`${P}/${id}/test-cases/import`).set("Cookie", cookie).send(body);

  it("CSV: previews (nothing saved), then imports with multi-line cells", async () => {
    const { cookie, p } = await setup();
    const csv = 'visibility,input,expected_output,weight,description,category\npublic,"1 2\n3 4","3\n7",1,two lines,BASIC\nhidden,5,5,3,,EDGE\n';
    const preview = await imp(cookie, p.id, { format: "csv", content: csv, dryRun: true });
    expect(preview.status).toBe(200);
    expect(preview.body.summary).toMatchObject({ total: 2, valid: 2, invalid: 0, publicCases: 1, hiddenCases: 1 });
    expect(await prisma.testCase.count()).toBe(0);
    const done = await imp(cookie, p.id, { format: "csv", content: csv, dryRun: false });
    expect(done.body.imported).toBe(2);
    const cases = await prisma.testCase.findMany({ where: { problemId: p.id }, orderBy: { order: "asc" } });
    expect(cases[0]).toMatchObject({ input: "1 2\n3 4", expectedOutput: "3\n7", isHidden: false });
    expect(cases[1]).toMatchObject({ isHidden: true, weight: 3, category: "EDGE" });
    expect(await prisma.auditLog.count({ where: { action: "testcase.import" } })).toBe(1);
  });

  it("reports row-specific errors and rejects the whole import when any row is malformed", async () => {
    const { cookie, p } = await setup();
    const csv = "visibility,input,expected_output,weight,category\npublic,1,1,1,BASIC\nsecret,2,2,1,BASIC\nhidden,3,,1,BASIC\nhidden,4,4,500,BASIC\nhidden,5,5,1,WEIRD\n";
    const preview = await imp(cookie, p.id, { format: "csv", content: csv, dryRun: true });
    const errs = Object.fromEntries(preview.body.rows.map((r: { row: string; errors: string[] }) => [r.row, r.errors.join(" | ")]));
    expect(errs["Row 2"]).toBe("");
    expect(errs["Row 3"]).toMatch(/visibility/);
    expect(errs["Row 4"]).toMatch(/expected output is missing/);
    expect(errs["Row 5"]).toMatch(/Weight must be at most 100/);
    expect(errs["Row 6"]).toMatch(/category/);
    const commit = await imp(cookie, p.id, { format: "csv", content: csv, dryRun: false });
    expect(commit.status).toBe(400);
    expect(commit.body.error.code).toBe("INVALID_IMPORT");
    expect(await prisma.testCase.count()).toBe(0);
    expect((await imp(cookie, p.id, { format: "csv", content: "a,b\n1,2", dryRun: true })).status).toBe(400); // missing header columns
  });

  it("JSON: accepts an array or {testCases}, replace mode swaps the set", async () => {
    const { cookie, p } = await setup();
    await imp(cookie, p.id, { format: "json", content: JSON.stringify([{ visibility: "public", input: "a", expectedOutput: "A" }]), dryRun: false });
    const body = JSON.stringify({ testCases: [{ isHidden: true, input: "b", expectedOutput: "B", weight: 4 }, { isHidden: false, input: "c", expected_output: "C" }] });
    const res = await imp(cookie, p.id, { format: "json", content: body, mode: "replace", dryRun: false });
    expect(res.body.imported).toBe(2);
    expect((await prisma.testCase.findMany({ where: { problemId: p.id } })).map((c) => c.input).sort()).toEqual(["b", "c"]);
    expect((await imp(cookie, p.id, { format: "json", content: "{nope", dryRun: true })).body.error.message).toMatch(/Invalid JSON/);
    expect((await imp(cookie, p.id, { format: "json", content: JSON.stringify([42]), dryRun: true })).body.rows[0].errors[0]).toMatch(/object/);
  });

  it("ZIP: pairs .in/.out files, reads meta.json, strips a top folder, flags unmatched files", async () => {
    const { cookie, p } = await setup();
    const good = zipB64({ "sum/public/1.in": "1 2\n", "sum/public/1.out": "3\n", "sum/hidden/big.in": "9 9\n", "sum/hidden/big.out": "18\n", "sum/meta.json": JSON.stringify({ "hidden/big": { weight: 7, category: "LARGE", description: "large" } }) });
    const res = await imp(cookie, p.id, { format: "zip", content: good, dryRun: false });
    expect(res.status).toBe(200);
    expect(res.body.imported).toBe(2);
    expect(await prisma.testCase.findFirst({ where: { problemId: p.id, isHidden: true } })).toMatchObject({ weight: 7, category: "LARGE", input: "9 9\n" });

    const bad = zipB64({ "public/1.in": "1", "hidden/2.out": "2", "notes.txt": "hi" });
    const preview = await imp(cookie, p.id, { format: "zip", content: bad, dryRun: true });
    const rows = Object.fromEntries(preview.body.rows.map((r: { row: string; errors: string[] }) => [r.row, r.errors[0]]));
    expect(rows["notes.txt"]).toMatch(/unexpected file/);
    expect(rows["public/1.in"]).toMatch(/missing public\/1\.out/);
    expect(rows["hidden/2.out"]).toMatch(/missing hidden\/2\.in/);
    expect((await imp(cookie, p.id, { format: "zip", content: Buffer.from("not a zip").toString("base64"), dryRun: true })).body.error.message).toMatch(/Not a ZIP/);
  });

  it("templates download in all three formats and import back cleanly", async () => {
    const { cookie, p } = await setup();
    for (const format of ["csv", "json", "zip"] as const) {
      const t = await api.get(`${TC}/templates/${format}`).set("Cookie", cookie).buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on("data", (c) => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks))); });
      expect(t.status).toBe(200);
      const content = format === "zip" ? (t.body as Buffer).toString("base64") : (t.body as Buffer).toString("utf8");
      const res = await imp(cookie, p.id, { format, content, dryRun: true });
      expect(res.body.summary, format).toMatchObject({ total: 4, valid: 4, invalid: 0 });
    }
    expect((await api.get(`${TC}/templates/xml`).set("Cookie", cookie)).status).toBe(400);
  });

  it("rejects oversized payloads and is limited to the problem owner", async () => {
    const { cookie, p } = await setup();
    const other = await loginAs(api, "TEACHER");
    expect((await imp(other.cookie, p.id, { format: "json", content: "[]", dryRun: true })).status).toBe(404);
    const huge = JSON.stringify([{ visibility: "hidden", input: "x".repeat(300_000), expectedOutput: "1" }]);
    const res = await imp(cookie, p.id, { format: "json", content: huge, dryRun: true });
    expect(res.body.rows[0].errors[0]).toMatch(/too large/);
  });
});
