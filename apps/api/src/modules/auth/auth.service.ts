import argon2 from "argon2";
import type { LoginInput, RegisterInput } from "@vn/shared";
import { prisma } from "../../lib/prisma";
import { conflict, forbidden, unauthorized } from "../../lib/errors";

const HASH_OPTS = { type: argon2.argon2id } as const;
// Used to keep login timing similar when the email does not exist.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= argon2.hash("timing-equaliser-not-a-password", HASH_OPTS));

async function registrationEnabled() {
  const s = await prisma.platformSetting.findUnique({ where: { key: "registration.enabled" } });
  return s ? s.value !== false : true;
}

export async function registerUser(input: RegisterInput) {
  if (!(await registrationEnabled())) throw forbidden("Registration is currently disabled");
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) throw conflict("An account with this email already exists");
  const role = await prisma.role.findUniqueOrThrow({ where: { name: input.role } });
  const passwordHash = await argon2.hash(input.password, HASH_OPTS);
  return prisma.user.create({
    data: { email: input.email, name: input.name, passwordHash, roleId: role.id },
    include: { role: true },
  });
}

export async function verifyCredentials(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email }, include: { role: true } });
  if (!user) {
    await argon2.verify(await getDummyHash(), input.password);
    throw unauthorized("Invalid email or password");
  }
  const ok = await argon2.verify(user.passwordHash, input.password);
  if (!ok) throw unauthorized("Invalid email or password");
  if (!user.isActive) throw forbidden("This account has been deactivated");
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return user;
}
