import { expect, test, type Page } from "@playwright/test";
import { createStudent, createTeacher, signIn } from "./helpers";

/**
 * Module 4 full stack: teacher validates a reference solution and publishes; student starts a timed test,
 * runs code with custom input and submits; scores reach the student and the teacher.
 *
 * Runs only with E2E_EXECUTION=1, i.e. against an API + worker whose JUDGE0_URL points at a Judge0 server.
 * With the Judge0 TEST DOUBLE (packages/execution/testing/fake-judge0.ts) the programs are directives
 * ("@echo"), so this verifies the pipeline and UI, NOT real compilation/execution. With a real Judge0
 * set E2E_REAL_JUDGE0=1 and the spec submits real Python instead.
 */
const REAL = process.env.E2E_REAL_JUDGE0 === "1";
const ECHO = REAL ? "import sys\nsys.stdout.write(sys.stdin.read())" : "@echo";
const SECRETS = ["E2E4_HIDDEN_SECRET", "E2E4_REF_SECRET", "E2E4_NOTE_SECRET"];
const CSRF = { "X-VN-CSRF": "1" };

test.skip(process.env.E2E_EXECUTION !== "1", "Needs an API + worker connected to a Judge0 server (E2E_EXECUTION=1).");

async function typeInMonaco(page: Page, text: string) {
  const editor = page.locator(".monaco-editor").first();
  await expect(editor).toBeVisible({ timeout: 20_000 });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Delete");
  await page.keyboard.type(text);
}

test("validate → publish → timed test → run → submit → scores, without leaking hidden data", async ({ page, browser, baseURL, isMobile }) => {
  test.skip(isMobile, "The teacher part runs on desktop; the student workspace is checked on mobile below.");
  test.setTimeout(240_000);
  const teacher = await createTeacher(browser, baseURL);
  const student = await createStudent(browser, baseURL, "Exec Student");
  const title = `E2E Echo ${Date.now()}`;

  // ---- Teacher: build the problem through the API (Module 3 UI authoring is covered by module3.spec) ----
  await signIn(page, "/teacher/login", teacher.email, teacher.password, "Enter studio");
  await expect(page).toHaveURL(/\/teacher$/);
  const rq = page.request;
  const created = await (await rq.post("/api/v1/teacher/problems", { headers: CSRF, data: { title } })).json();
  const pid = created.problem.id as string;
  expect((await rq.patch(`/api/v1/teacher/problems/${pid}`, { headers: CSRF, data: {
    statement: "Print the input exactly as given. Nothing more and nothing less.", inputFormat: "One line", outputFormat: "The same line", constraints: "Short lines only",
    enabledLanguages: ["PYTHON"], marks: 100, teacherNotes: "E2E4_NOTE_SECRET",
  } })).status()).toBe(200);
  const cases = [
    { input: "hello", expectedOutput: "hello", isHidden: false, weight: 1 }, { input: "world", expectedOutput: "world", isHidden: false, weight: 1 },
    ...Array.from({ length: 8 }, (_, i) => ({ input: `E2E4_HIDDEN_SECRET_${i}`, expectedOutput: `E2E4_HIDDEN_SECRET_${i}`, isHidden: true, weight: 2, description: `E2E4_HIDDEN_SECRET desc ${i}` })),
  ];
  for (const c of cases) expect((await rq.post(`/api/v1/teacher/problems/${pid}/test-cases`, { headers: CSRF, data: c })).status()).toBe(201);
  expect((await rq.put(`/api/v1/teacher/problems/${pid}/starter-code`, { headers: CSRF, data: { entries: [{ language: "PYTHON", sourceCode: "# write your solution here\n" }] } })).status()).toBe(200);
  expect((await rq.post(`/api/v1/teacher/problems/${pid}/reference-solutions`, { headers: CSRF, data: { language: "PYTHON", sourceCode: `${ECHO}\n# E2E4_REF_SECRET` } })).status()).toBe(201);

  // ---- Teacher UI: validate through the engine, then publish (strict gate) ----
  await page.goto(`/teacher/problems/${pid}?tab=reference`);
  await expect(page.getByTestId("validation-status")).toHaveText(/Validation pending/);
  await page.getByRole("button", { name: /Run validation/ }).click();
  await expect(page.getByTestId("validation-status")).toHaveText(/Passed all test cases/, { timeout: 60_000 });
  await page.getByRole("button", { name: "Validation history" }).click();
  await expect(page.getByText("10/10").first()).toBeVisible();
  await page.getByRole("tab", { name: /Publish/ }).click();
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByText(/^Published/).first()).toBeVisible();

  // ---- Teacher: a timed test anyone with the code can join ----
  const now = Date.now();
  const t = await (await rq.post("/api/v1/teacher/tests", { headers: CSRF, data: {
    title: `E2E Exec Quiz ${now}`, startsAt: new Date(now - 5 * 60_000).toISOString(), endsAt: new Date(now + 120 * 60_000).toISOString(), durationMinutes: 30,
    allowedLanguages: ["PYTHON"], allowCodeJoin: true, wrongAttemptPenalty: 10, problems: [{ problemId: pid, marks: 50 }],
  } })).json();
  expect((await rq.post(`/api/v1/teacher/tests/${t.test.id}/publish`, { headers: CSRF })).status()).toBe(200);

  // ---- Student ----
  const sctx = await browser.newContext({ baseURL });
  const sp = await sctx.newPage();
  const bodies: string[] = [];
  sp.on("response", async (r) => { try { if (r.url().includes("/api/")) bodies.push(await r.text()); } catch { /* no body */ } });
  await signIn(sp, "/login", student.email, student.password, "Sign in");
  await expect(sp).toHaveURL(/\/student$/);
  await sp.getByLabel("Access code").fill(t.test.accessCode);
  await sp.getByRole("button", { name: "Join" }).click();
  await expect(sp).toHaveURL(new RegExp(`/student/tests/${t.test.id}`));
  await sp.getByRole("button", { name: /Start test/ }).click();
  await expect(sp.getByTestId("personal-timer")).toHaveText(/29m|30m/);
  await sp.reload(); // the deadline survives a refresh (server-side)
  await expect(sp.getByTestId("personal-timer")).toHaveText(/29m|30m/);
  await sp.getByRole("link", { name: new RegExp(title) }).click();
  await sp.getByRole("link", { name: "Open in workspace" }).click();
  await expect(sp.getByTestId("attempt-timer")).toBeVisible();

  // Run with custom input (not graded).
  await typeInMonaco(sp, ECHO);
  await sp.getByLabel("Input for Run (stdin)").fill("custom e2e input");
  await sp.getByRole("button", { name: "Run" }).click();
  const out = sp.getByTestId("run-output");
  await expect(out.getByText("Finished")).toBeVisible({ timeout: 60_000 });
  await expect(out.getByText("custom e2e input")).toBeVisible();

  // A wrong submission first (penalty), then the right one.
  await typeInMonaco(sp, REAL ? "print('nope')" : "@wrong");
  await sp.getByRole("button", { name: "Submit" }).click();
  const result = sp.getByTestId("submission-result");
  await expect(result.getByText("Wrong answer").first()).toBeVisible({ timeout: 60_000 });
  await expect(result.getByText("Hidden #3")).toBeVisible();
  await typeInMonaco(sp, ECHO);
  await sp.getByRole("button", { name: "Submit" }).click();
  await expect(result.getByText("Accepted")).toBeVisible({ timeout: 60_000 });
  await expect(result.getByText("10/10 tests passed")).toBeVisible();
  await expect(result.getByText("Score 45 / 50")).toBeVisible(); // 50 − 10% for one wrong attempt
  await sp.getByRole("tab", { name: /History/ }).click();
  await expect(sp.getByText("#2")).toBeVisible();

  await sp.goto(`/student/tests/${t.test.id}`);
  await expect(sp.getByText(/Score so far/)).toContainText("45");

  // Manipulated requests for hidden data.
  for (const u of [`/api/v1/teacher/problems/${pid}`, `/api/v1/teacher/tests/${t.test.id}/results`]) {
    const r = await sp.request.get(u);
    expect(r.status()).toBe(403);
    bodies.push(await r.text());
  }
  const html = await sp.content();
  for (const s of SECRETS) {
    expect(bodies.some((b) => b.includes(s)), `API response leaked ${s}`).toBe(false);
    expect(html.includes(s), `page leaked ${s}`).toBe(false);
  }
  await sctx.close();

  // ---- Teacher sees the score ----
  await page.goto(`/teacher/tests/${t.test.id}?tab=results`);
  await expect(page.getByRole("cell", { name: "45" }).first()).toBeVisible();
});

test("workspace runs code on mobile without horizontal overflow", async ({ page, browser, baseURL }) => {
  const student = await createStudent(browser, baseURL);
  await signIn(page, "/login", student.email, student.password, "Sign in");
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/student/workspace");
  await typeInMonaco(page, REAL ? "print(input())" : "@echo");
  await page.getByLabel("Input for Run (stdin)").fill("mobile");
  await page.getByRole("button", { name: "Run" }).click();
  await expect(page.getByTestId("run-output").getByText("Finished")).toBeVisible({ timeout: 60_000 });
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw + 1);
});
