import { PrismaClient, type RoleName } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";
import "dotenv/config";
import { strongPasswordSchema, emailSchema } from "@vn/shared";

/**
 * Idempotent setup: roles, default settings and (optionally) the first administrator.
 * The admin is created only from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD; there is no default password,
 * and the password must pass the strong admin policy.
 */
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  const roles: { name: RoleName; description: string }[] = [
    { name: "ADMIN", description: "Platform administrator: users, settings, system health" },
    { name: "TEACHER", description: "Teacher / judge: creates problems and tests, reviews submissions" },
    { name: "STUDENT", description: "Student: solves problems and takes tests" },
  ];
  for (const r of roles) await prisma.role.upsert({ where: { name: r.name }, update: { description: r.description }, create: r });

  const settings = [
    { key: "platform.name", value: "Violet Nexus", description: "Display name of the platform" },
    { key: "registration.enabled", value: true, description: "Allow public student self-registration" },
    { key: "ai.enabled", value: false, description: "AI Judge on/off (Module: AI Judge)" },
    { key: "execution.enabled", value: true, description: "Code execution (Run and Submit). Turn off to stop accepting new runs and submissions." },
  ];
  for (const s of settings) await prisma.platformSetting.upsert({ where: { key: s.key }, update: { description: s.description }, create: s });

  const rawEmail = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!rawEmail || !password) {
    console.log("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set: no admin user created.");
    return;
  }
  const email = emailSchema.parse(rawEmail);
  const pw = strongPasswordSchema.safeParse(password);
  if (!pw.success) {
    console.error(`SEED_ADMIN_PASSWORD rejected: ${pw.error.issues.map((i) => i.message).join("; ")}`);
    process.exit(1);
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin ${email} already exists; password not changed.`);
    return;
  }
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
  await prisma.user.create({
    data: { email, name: "Platform Admin", passwordHash: await argon2.hash(password, { type: argon2.argon2id }), roleId: adminRole.id, emailVerifiedAt: new Date() },
  });
  console.log(`Seeded admin ${email}. Remove SEED_ADMIN_PASSWORD from your environment now.`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
