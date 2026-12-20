import { expect, test } from "@playwright/test";
import { createStudent, createTeacher, localInput, signIn } from "./helpers";

/**
 * Module 3 full stack: teacher builds a problem and a test entirely through the UI,
 * a student joins and reads the problem; every response the student's browser receives is
 * checked for hidden test data, the reference solution and teacher notes.
 */
const SECRETS = ["E2E_HIDDEN_SECRET", "E2E_HIDDEN_OUT", "E2E_REF_SECRET", "E2E_TEACHER_NOTE"];

test("teacher builds and publishes a problem and a test; student joins without seeing hidden data", async ({ page, browser, baseURL, isMobile }) => {
  test.skip(process.env.E2E_EXECUTION === "1", "This flow publishes with validation pending, which needs a stack WITHOUT an execution engine.");
  test.skip(isMobile, "Authoring flow runs on desktop; student pages are checked on mobile in the next test.");
  test.setTimeout(180_000);
  const teacher = await createTeacher(browser, baseURL);
  const student = await createStudent(browser, baseURL, "Zara Student");
  const title = `E2E Sum ${Date.now()}`;

  // --- Problem studio ---
  await signIn(page, "/teacher/login", teacher.email, teacher.password, "Enter studio");
  await expect(page).toHaveURL(/\/teacher$/);
  await page.goto("/teacher/problems/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Tags (comma separated)").fill("math, intro");
  await page.getByRole("button", { name: "Create draft and continue" }).click();
  await expect(page).toHaveURL(/tab=statement/);

  await page.getByLabel("Problem statement").fill("Read two integers and print their **sum**.\n\n| a | b | out |\n|---|---|---|\n| 1 | 2 | 3 |\n\nNote that $a + b$ fits in 64 bits.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved.").last()).toBeVisible();

  await page.getByRole("tab", { name: /Details/ }).click();
  for (const l of ["C", "C++", "Java", "JavaScript"]) await page.getByRole("checkbox", { name: l, exact: true }).click();
  await page.getByLabel("Private teacher notes").fill("E2E_TEACHER_NOTE: watch for overflow");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved.").last()).toBeVisible();

  await page.getByRole("tab", { name: /I\/O/ }).click();
  await page.getByLabel("Input format").fill("Two integers a and b on one line.");
  await page.getByLabel("Output format").fill("Their sum.");
  await page.getByLabel("Constraints").fill("- $-10^9 \\le a, b \\le 10^9$");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved.").last()).toBeVisible();

  await page.getByRole("tab", { name: /Test cases/ }).click();
  await page.getByRole("button", { name: "Bulk import" }).click();
  const rows = ["visibility,input,expected_output,weight,description,category", "public,1 2,3,1,small,BASIC", "public,-4 10,6,1,negative,BASIC",
    ...Array.from({ length: 8 }, (_, i) => `hidden,E2E_HIDDEN_SECRET_${i},E2E_HIDDEN_OUT_${i},2,,EDGE`)];
  await page.getByLabel("Test case file").setInputFiles({ name: "cases.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await expect(page.getByText(/10 valid/)).toBeVisible();
  await page.getByRole("button", { name: "Import 10 cases" }).click();
  await expect(page.getByText("Imported 10 test cases.")).toBeVisible();

  await page.getByRole("tab", { name: /Starter code/ }).click();
  await page.getByRole("button", { name: "Insert Python template" }).click();
  await page.getByRole("button", { name: "Save starter code" }).click();
  await expect(page.getByText("Starter code saved for 1 language.")).toBeVisible();

  await page.getByRole("tab", { name: /Reference/ }).click();
  const editor = page.locator(".monaco-editor").first();
  await expect(editor).toBeVisible({ timeout: 20_000 }); // bundled Monaco, no CDN
  await editor.click();
  await page.keyboard.type("a, b = map(int, input().split())\nprint(a + b)  # E2E_REF_SECRET");
  await page.getByRole("button", { name: "Save reference solution" }).click();
  await expect(page.getByText("Python reference solution saved.")).toBeVisible();
  await expect(page.getByText("Validation pending")).toBeVisible();

  await page.getByRole("tab", { name: /Publish/ }).click();
  await expect(page.getByText("Not run: the execution engine is not available. This is not a pass.")).toBeVisible();
  await page.getByRole("checkbox", { name: /has not been validated/ }).check();
  await page.getByRole("button", { name: "Publish with validation pending" }).click();
  await expect(page.getByText("Published with reference validation pending.")).toBeVisible();
  await expect(page.getByText("reference validation pending").first()).toBeVisible();

  // --- Test builder ---
  await page.goto("/teacher/tests/new");
  await page.getByLabel("Title").fill(`E2E Quiz ${Date.now()}`);
  await page.getByLabel("Opens").fill(localInput(-5));
  await page.getByLabel("Closes").fill(localInput(120));
  await page.getByLabel("Duration (minutes)").fill("60");
  for (const l of ["C", "C++", "Java", "JavaScript"]) await page.getByRole("checkbox", { name: l, exact: true }).click();
  await page.getByRole("button", { name: "Create test and add problems" }).click();
  await expect(page).toHaveURL(/tab=problems/);
  await page.getByRole("button", { name: "Add problems" }).first().click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("listitem").filter({ hasText: title }).getByRole("button", { name: "Add" }).click();
  await picker.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Save problems" }).click();
  await expect(page.getByText("Problems saved.")).toBeVisible();

  await page.getByRole("tab", { name: /Students/ }).click();
  await page.getByLabel("Search students").fill(student.email);
  await page.getByRole("checkbox", { name: new RegExp(student.name) }).check();
  await page.getByRole("button", { name: "Assign 1 student" }).click();
  await expect(page.getByText("Assigned 1 student.")).toBeVisible();

  await page.getByRole("tab", { name: /Publish/ }).click();
  await page.getByRole("button", { name: "Publish test" }).click();
  await expect(page.getByText("Test published. Assigned students can see it now.")).toBeVisible();

  // --- Student ---
  const sctx = await browser.newContext({ baseURL });
  const sp = await sctx.newPage();
  const bodies: string[] = [];
  const cdnRequests: string[] = [];
  sp.on("request", (r) => { if (/cdn\.jsdelivr|unpkg|cdnjs/.test(r.url())) cdnRequests.push(r.url()); });
  sp.on("response", async (r) => { try { if (r.url().includes("/api/")) bodies.push(await r.text()); } catch { /* redirects have no body */ } });
  await signIn(sp, "/login", student.email, student.password, "Sign in");
  await expect(sp).toHaveURL(/\/student$/);
  await sp.getByRole("link", { name: /E2E Quiz/ }).first().click();
  await sp.getByRole("button", { name: "Join test" }).click();
  await expect(sp.getByText("You've joined the test.")).toBeVisible();
  await sp.getByRole("link", { name: new RegExp(title) }).click();
  await expect(sp.getByRole("heading", { name: title })).toBeVisible();
  await expect(sp.getByText("Example 2")).toBeVisible();
  await expect(sp.locator("table td").first()).toHaveText("1"); // Markdown table rendered
  await expect(sp.locator(".katex").first()).toBeVisible();      // math rendered
  await sp.getByRole("link", { name: "Open in workspace" }).click();
  await expect(sp.locator(".monaco-editor")).toBeVisible({ timeout: 20_000 });
  await expect(sp.locator(".view-lines")).toContainText("def solve()");

  // Manipulated requests: try to pull hidden data directly.
  const problemId = sp.url().match(/problem=([^&]+)/)![1];
  for (const u of [`/api/v1/teacher/problems/${problemId}`, `/api/v1/teacher/problems/${problemId}/test-cases`, `/api/v1/student/problems/${problemId}?include=hidden`]) {
    const r = await sp.request.get(u);
    bodies.push(await r.text());
    if (u.includes("/teacher/")) expect(r.status()).toBe(403);
  }
  const html = await sp.content();
  for (const s of SECRETS) {
    expect(bodies.some((b) => b.includes(s)), `API response leaked ${s}`).toBe(false);
    expect(html.includes(s), `page leaked ${s}`).toBe(false);
  }
  expect(cdnRequests).toEqual([]);
  await sctx.close();
});

test("student pages render without horizontal overflow (incl. mobile)", async ({ page, browser, baseURL }) => {
  const student = await createStudent(browser, baseURL);
  await signIn(page, "/login", student.email, student.password, "Sign in");
  await expect(page).toHaveURL(/\/student$/);
  for (const path of ["/student", "/student/problems", "/student/workspace"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(sw, path).toBeLessThanOrEqual(cw + 1);
  }
  await page.goto("/student");
  await page.getByLabel("Access code").fill("ZZZZ9999");
  await page.getByRole("button", { name: "Join" }).click();
  await expect(page.getByText("That access code isn't valid.")).toBeVisible();
});
