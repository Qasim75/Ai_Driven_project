import { expect, test } from "@playwright/test";

test("landing page loads and shows demo-labelled stats", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Write code.");
  await expect(page.getByText("Demo values")).toBeVisible();
  expect(errors).toEqual([]);
});

test("student registers, lands on the student arena, cannot open admin, logs out", async ({ page }) => {
  const email = `e2e-${Date.now()}@test.dev`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("E2E Student");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("E2ePass123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/student$/);
  await expect(page.getByText("Ready to compete, E2E?")).toBeVisible();

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/student$/);
  const res = await page.request.get("/api/v1/admin/overview");
  expect(res.status()).toBe(403);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("guarded route redirects anonymous visitors to login", async ({ page }) => {
  await page.goto("/teacher");
  await expect(page).toHaveURL(/\/login$/);
});
