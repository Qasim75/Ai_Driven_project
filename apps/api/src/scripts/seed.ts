import { PrismaClient, RoleName } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const roles: { name: RoleName; description: string }[] = [
    { name: "ADMIN", description: "Platform administrator: users, settings, system health" },
    { name: "TEACHER", description: "Teacher / judge: creates problems and tests, reviews submissions" },
    { name: "STUDENT", description: "Student: solves problems and takes tests" },
  ];
  for (const r of roles) {
    await prisma.role.upsert({ where: { name: r.name }, update: { description: r.description }, create: r });
  }

  const settings = [
    { key: "platform.name", value: "Violet Nexus", description: "Display name of the platform" },
    { key: "registration.enabled", value: true, description: "Allow public self-registration" },
    { key: "ai.enabled", value: false, description: "AI Judge on/off (Module: AI Judge)" },
    { key: "execution.enabled", value: false, description: "Code execution on/off (Module: Execution)" },
  ];
  for (const s of settings) {
    await prisma.platformSetting.upsert({ where: { key: s.key }, update: {}, create: s });
  }

  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (email && password) {
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await prisma.user.upsert({
      where: { email: email.toLowerCase() },
      update: {},
      create: { email: email.toLowerCase(), name: "Platform Admin", passwordHash, roleId: adminRole.id, emailVerifiedAt: new Date() },
    });
    console.log(`Seeded admin ${email}`);
  } else {
    console.log("SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set: no admin user created.");
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
