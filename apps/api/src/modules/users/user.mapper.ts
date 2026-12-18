import type { Role, User } from "@prisma/client";
import type { AccountProfile, PublicUser, UserStatus } from "@vn/shared";

type UserWithRole = User & { role: Role };

export const statusOf = (u: User): UserStatus => (!u.passwordHash ? "pending" : u.isActive ? "active" : "inactive");

export const toPublicUser = (u: UserWithRole): PublicUser => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role.name,
  emailVerified: u.emailVerifiedAt !== null,
  createdAt: u.createdAt.toISOString(),
});

export const toAccountProfile = (u: UserWithRole): AccountProfile => ({
  ...toPublicUser(u),
  bio: u.bio,
  isActive: u.isActive,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  status: statusOf(u),
});
