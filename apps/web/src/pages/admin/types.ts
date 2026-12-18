import type { PublicUser, RoleName } from "@vn/shared";

export interface AdminOverview {
  users: Record<RoleName, number>;
  activeSessions: number;
  recentAudit: { id: string; action: string; entity: string; entityId: string | null; createdAt: string; actor: { name: string; email: string } | null }[];
}
export interface AdminUser extends PublicUser { isActive: boolean; lastLoginAt: string | null }
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface Setting { key: string; value: unknown; description: string | null; updatedAt: string }
