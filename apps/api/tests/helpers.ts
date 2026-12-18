import "./setup-env";
import argon2 from "argon2";
import { prisma } from "../src/lib/prisma";

export async function resetDb() {
  await prisma.auditLog.deleteMany();
  await prisma.session.deleteMany();
  await prisma.platformSetting.deleteMany();
  await prisma.user.deleteMany();
  for (const name of ["ADMIN", "TEACHER", "STUDENT"] as const) {
    await prisma.role.upsert({ where: { name }, update: {}, create: { name, description: name } });
  }
  await prisma.platformSetting.create({ data: { key: "registration.enabled", value: true } });
}

export async function createAdmin(email = "admin@test.dev", password = "AdminPass123") {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
  return prisma.user.create({ data: { email, name: "Admin", roleId: role.id, passwordHash: await argon2.hash(password, { type: argon2.argon2id }) } });
}
