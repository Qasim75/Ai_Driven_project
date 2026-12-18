import type { Role, User } from "@prisma/client";
import type { PublicUser } from "@vn/shared";

export const toPublicUser = (u: User & { role: Role }): PublicUser => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role.name,
  emailVerified: u.emailVerifiedAt !== null,
  createdAt: u.createdAt.toISOString(),
});
