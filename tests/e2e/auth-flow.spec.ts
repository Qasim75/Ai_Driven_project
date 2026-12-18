import { expect, test, type Page } from "@playwright/test";
import { latestLink } from "./mail";

/**
 * Full-stack flows. Needs: API + web dev servers, Postgres, Redis, Mailpit, and a seeded admin
 * (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD, defaults match docs/README example values).
 */
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? "admin@violetnexus.dev", password: process.env.E2E_ADMIN_PASSWORD ?? "E2e!Admin-Passw0rd" };
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const toLocal = (link: string, baseURL?: string) => (baseURL ? link.replace(/^https?:\/\/[^/]+/, baseURL) : link);

function collectConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("landing loads without console errors and labels demo stats", async ({ page }) => {
  const errors = collectConsoleErrors(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Write code.");
  await expect(page.getByText("Demo values")).toBeVisible();
  expect(errors).toEqual([]);
});

test("guarded routes redirect anonymous visitors to the right login", async ({ page }) => {
  await page.goto("/teacher");
  await expect(page).toHaveURL(/\/teacher\/login$/);
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/student");
  await expect(page).toHaveURL(/\/login$/);
});

test("student: register → verify email → sign in → profile → blocked from admin → logout", async ({ page, baseURL }) => {
  const email = `e2e-${uid()}@test.dev`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("E2E Student");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("E2ePass123");
  await page.getByLabel("Confirm password").fill("E2ePass123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your inbox")).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("E2ePass123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Verify your email address before signing in.")).toBeVisible();

  await page.goto(toLocal(await latestLink(email, "/verify-email"), baseURL));
  await expect(page.getByText("Email verified. You can sign in now.")).toBeVisible();
  await expect(page).not.toHaveURL(/token=/); // token removed from the address bar

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("E2ePass123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/student$/);

  await page.goto("/student/account");
  await page.getByLabel("Full name").fill("E2E Renamed");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/student$/);
  expect((await page.request.get("/api/v1/users")).status()).toBe(403);
  expect((await page.request.get("/api/v1/teacher/overview")).status()).toBe(403);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("password recovery: generic response, reset link, old password stops working", async ({ page, baseURL }) => {
  const email = `e2e-reset-${uid()}@test.dev`;
  // Create a verified student through the real flow.
  await page.request.post("/api/v1/auth/register", { headers: { "X-VN-CSRF": "1" }, data: { name: "Reset Person", email, password: "OldPass123", confirmPassword: "OldPass123" } });
  await page.goto(toLocal(await latestLink(email, "/verify-email"), baseURL));
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If an account matches that email/)).toBeVisible();

  await page.goto(toLocal(await latestLink(email, "/reset-password"), baseURL));
  await page.getByLabel("New password", { exact: true }).fill("NewPass456");
  await page.getByLabel("Confirm new password").fill("NewPass456");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText(/Password updated/)).toBeVisible();

  const old = await page.request.post("/api/v1/auth/login", { headers: { "X-VN-CSRF": "1" }, data: { email, password: "OldPass123" } });
  expect(old.status()).toBe(401);
  const fresh = await page.request.post("/api/v1/auth/login", { headers: { "X-VN-CSRF": "1" }, data: { email, password: "NewPass456" } });
  expect(fresh.status()).toBe(200);
});

test("admin invites a teacher; teacher accepts and signs in to the studio; CSV import works", async ({ page, browser, baseURL }) => {
  const teacherEmail = `e2e-teacher-${uid()}@uni.edu`;
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Authenticate" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Create user" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Teacher" }).click();
  await dialog.getByLabel("Full name").fill("Tess Teacher");
  await dialog.getByLabel("Email").fill(teacherEmail);
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  await expect(page.getByText(`Invitation sent to ${teacherEmail}.`)).toBeVisible();
  await page.getByLabel("Search users").fill(teacherEmail);
  await expect(page.getByRole("row", { name: new RegExp(teacherEmail) })).toBeVisible();

  // Teacher accepts in a separate browser context.
  const tctx = await browser.newContext();
  const tpage = await tctx.newPage();
  await tpage.goto(toLocal(await latestLink(teacherEmail, "/invite"), baseURL));
  await expect(tpage.getByText("Welcome, Tess")).toBeVisible();
  await tpage.getByLabel("Create password").fill("Studio123x");
  await tpage.getByLabel("Confirm password").fill("Studio123x");
  await tpage.getByRole("button", { name: "Activate account" }).click();
  await tpage.getByRole("link", { name: "Open the teacher studio" }).click();
  await tpage.getByLabel("Email").fill(teacherEmail);
  await tpage.getByLabel("Password", { exact: true }).fill("Studio123x");
  await tpage.getByRole("button", { name: "Enter studio" }).click();
  await expect(tpage).toHaveURL(/\/teacher$/);
  expect((await tpage.request.get("/api/v1/admin/overview")).status()).toBe(403);
  await tctx.close();

  // CSV import
  const a = `e2e-csv-${uid()}@uni.edu`;
  await page.goto("/admin/users/import");
  await page.getByLabel("CSV file").setInputFiles({ name: "class.csv", mimeType: "text/csv", buffer: Buffer.from(`name,email\nCsv Student,${a}\nBad Row,not-an-email\nDup,${a}\n`) });
  await expect(page.getByText("Enter a valid email address")).toBeVisible();
  await expect(page.getByText("Duplicate of row 2 in this file")).toBeVisible();
  await page.getByRole("button", { name: "Import 1 valid student" }).click();
  await expect(page.getByText(/Imported 1 student\./)).toBeVisible();
  await latestLink(a, "/invite"); // invitation email was delivered
});
