import { expect, type Browser, type Page } from "@playwright/test";
import { latestLink } from "./mail";

export const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? "admin@violetnexus.dev", password: process.env.E2E_ADMIN_PASSWORD ?? "E2e!Admin-Passw0rd" };
export const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
export const toLocal = (link: string, baseURL?: string) => (baseURL ? link.replace(/^https?:\/\/[^/]+/, baseURL) : link);
const CSRF = { "X-VN-CSRF": "1" };

/** Admin invites a teacher; the teacher accepts the emailed invitation. Returns credentials. */
export async function createTeacher(browser: Browser, baseURL?: string) {
  const email = `e2e-teacher-${uid()}@uni.edu`, password = "Studio123x";
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  const login = await page.request.post("/api/v1/auth/login", { headers: CSRF, data: { ...ADMIN, portal: "admin" } });
  expect(login.status()).toBe(200);
  expect((await page.request.post("/api/v1/users", { headers: CSRF, data: { name: "Tess Teacher", email, role: "TEACHER" } })).status()).toBe(201);
  await page.goto(toLocal(await latestLink(email, "/invite"), baseURL));
  await page.getByLabel("Create password").fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: "Activate account" }).click();
  await expect(page.getByText("You're all set")).toBeVisible();
  await ctx.close();
  return { email, password };
}

/** Registers and verifies a student through the real flow. */
export async function createStudent(browser: Browser, baseURL?: string, name = "E2E Student") {
  const email = `e2e-student-${uid()}@uni.edu`, password = "Learn1234";
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  expect((await page.request.post("/api/v1/auth/register", { headers: CSRF, data: { name, email, password, confirmPassword: password } })).status()).toBe(201);
  await page.goto(toLocal(await latestLink(email, "/verify-email"), baseURL));
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
  await ctx.close();
  return { email, password, name };
}

export async function signIn(page: Page, path: string, email: string, password: string, button: string) {
  await page.goto(path);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: button }).click();
}

/** "YYYY-MM-DDTHH:mm" in the browser's local time for <input type="datetime-local">. */
export function localInput(offsetMinutes: number) {
  const d = new Date(Date.now() + offsetMinutes * 60_000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
