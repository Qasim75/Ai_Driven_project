import "./setup-env";
import argon2 from "argon2";
import request from "supertest";
import type { RoleName } from "@vn/shared";
import { createApp, type AppOptions } from "../src/app";
import { prisma } from "../src/lib/prisma";
import { flushMail, setMailTransport, type MailMessage } from "../src/lib/mailer";

/** In-memory mail transport: nothing ever leaves the test process. */
export const outbox: (MailMessage & { from: string })[] = [];
setMailTransport({ sendMail: async (m) => { outbox.push(m); } });

export async function resetDb() {
  // Destructive: refuse anything but a *_test database (protects a dev DB if DATABASE_URL leaks into the test run).
  const db = new URL(process.env.DATABASE_URL!).pathname;
  if (!db.endsWith("_test")) throw new Error(`Refusing to wipe ${db}: test database names must end in _test`);
  // Module 4 tables reference attempts/problems/users with RESTRICT, so they go first.
  await prisma.testProblemScore.deleteMany();
  await prisma.submission.deleteMany(); // cascades to submission_results
  await prisma.testAttempt.deleteMany();
  await prisma.codeRun.deleteMany();
  // Module 3 tables reference users with RESTRICT, so they go first.
  await prisma.testAssignment.deleteMany();
  await prisma.testProblem.deleteMany();
  await prisma.test.deleteMany();
  await prisma.problem.deleteMany(); // cascades to test cases, starter code, reference solutions
  await prisma.auditLog.deleteMany();
  await prisma.authToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.platformSetting.deleteMany();
  await prisma.user.deleteMany();
  for (const name of ["ADMIN", "TEACHER", "STUDENT"] as const) {
    await prisma.role.upsert({ where: { name }, update: {}, create: { name, description: name } });
  }
  await prisma.platformSetting.create({ data: { key: "registration.enabled", value: true } });
  outbox.length = 0;
}

/** Waits for background emails, then returns the token from the newest email to `to`. */
export async function tokenFromMail(to: string) {
  await flushMail();
  const mail = [...outbox].reverse().find((m) => m.to === to);
  if (!mail) throw new Error(`no email to ${to}`);
  const match = mail.text.match(/#token=([A-Za-z0-9_%-]+)/);
  if (!match) throw new Error("no token in email");
  return decodeURIComponent(match[1]!);
}

export const PASSWORDS = { ADMIN: "Adm1n!Strong-Pass", TEACHER: "Teach3rPass", STUDENT: "Stud3ntPass" } as const;

export async function makeUser(role: RoleName, opts: { email?: string; verified?: boolean; active?: boolean; password?: string | null; name?: string } = {}) {
  const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const password = opts.password === undefined ? PASSWORDS[role] : opts.password;
  return prisma.user.create({
    data: {
      email: opts.email ?? `${role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.dev`,
      name: opts.name ?? `${role[0]}${role.slice(1).toLowerCase()} User`,
      roleId: r.id,
      passwordHash: password ? await argon2.hash(password, { type: argon2.argon2id }) : null,
      emailVerifiedAt: opts.verified === false ? null : new Date(),
      isActive: opts.active ?? true,
    },
    include: { role: true },
  });
}

/** Supertest client that sends the CSRF header like the real frontend does. */
export function client(opts?: AppOptions) {
  const app = createApp(opts);
  const withCsrf = (t: request.Test) => t.set("X-VN-CSRF", "1");
  return {
    app,
    get: (p: string) => request(app).get(p),
    post: (p: string) => withCsrf(request(app).post(p)),
    patch: (p: string) => withCsrf(request(app).patch(p)),
    put: (p: string) => withCsrf(request(app).put(p)),
    del: (p: string) => withCsrf(request(app).delete(p)),
  };
}

export const cookieOf = (res: request.Response) => {
  const c = res.headers["set-cookie"] as unknown as string[] | undefined;
  if (!c) throw new Error(`no cookie (status ${res.status}: ${JSON.stringify(res.body)})`);
  return c[0]!.split(";")[0]!;
};

export async function loginAs(api: ReturnType<typeof client>, role: RoleName, opts: Parameters<typeof makeUser>[1] = {}) {
  const user = await makeUser(role, opts);
  const portal = role === "ADMIN" ? "admin" : "user";
  const res = await api.post("/api/v1/auth/login").send({ email: user.email, password: opts.password ?? PASSWORDS[role], portal });
  return { user, cookie: cookieOf(res) };
}
