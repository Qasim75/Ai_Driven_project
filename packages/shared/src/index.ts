import { z } from "zod";

/** Role names shared by API and web. Keep in sync with the Role table seed. */
export const ROLES = ["ADMIN", "TEACHER", "STUDENT"] as const;
export type RoleName = (typeof ROLES)[number];

/** Roles a user may pick during public self-registration. ADMIN is never self-assignable. */
export const SELF_REGISTER_ROLES = ["STUDENT", "TEACHER"] as const;

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/[0-9]/, "Password must contain a number");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(SELF_REGISTER_ROLES).default("STUDENT"),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: RoleName;
  emailVerified: boolean;
  createdAt: string;
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}

export interface HealthReport {
  status: "ok" | "degraded";
  uptimeSeconds: number;
  timestamp: string;
  services: Record<string, { status: "up" | "down"; latencyMs?: number }>;
}

/** Where each role lands after login. */
export const ROLE_HOME: Record<RoleName, string> = {
  ADMIN: "/admin",
  TEACHER: "/teacher",
  STUDENT: "/student",
};
