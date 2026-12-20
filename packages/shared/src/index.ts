import { z } from "zod";

/** Role names shared by API and web. Keep in sync with the Role table seed. */
export const ROLES = ["ADMIN", "TEACHER", "STUDENT"] as const;
export type RoleName = (typeof ROLES)[number];

/** Roles an admin may assign. ADMIN accounts are only created by the seed/setup script. */
export const MANAGEABLE_ROLES = ["STUDENT", "TEACHER"] as const;
export type ManageableRole = (typeof MANAGEABLE_ROLES)[number];

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(254, "Email is too long");

export const nameSchema = z
  .string()
  .trim()
  .min(2, "Name must be at least 2 characters")
  .max(80, "Name must be at most 80 characters")
  // Blocks spreadsheet formula prefixes (CSV injection) and control characters.
  .refine((v) => !/^[=+@\t\r-]/.test(v), "Name cannot start with =, +, - or @")
  .refine((v) => !/[\u0000-\u001f]/.test(v), "Name contains invalid characters");

/** Students and teachers. */
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/[0-9]/, "Password must contain a number");

/** Administrators: longer and with mixed character classes. */
export const strongPasswordSchema = z
  .string()
  .min(12, "Admin passwords must be at least 12 characters")
  .max(128, "Password must be at most 128 characters")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[0-9]/, "Password must contain a number")
  .regex(/[^A-Za-z0-9]/, "Password must contain a symbol");

export const passwordSchemaFor = (role: RoleName) => (role === "ADMIN" ? strongPasswordSchema : passwordSchema);

const confirm = <T extends z.ZodRawShape>(shape: T, field: keyof T & string = "password" as keyof T & string) =>
  z.object({ ...shape, confirmPassword: z.string() }).refine((d) => (d as Record<string, unknown>)[field] === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/** Public registration is for students only. Teachers are invited by an admin. */
export const registerSchema = confirm({ name: nameSchema, email: emailSchema, password: passwordSchema });
export type RegisterInput = z.infer<typeof registerSchema>;

export const LOGIN_PORTALS = ["user", "teacher", "admin"] as const;
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
  remember: z.boolean().optional().default(false),
  portal: z.enum(LOGIN_PORTALS).optional().default("user"),
});
export type LoginInput = z.input<typeof loginSchema>;

export const emailOnlySchema = z.object({ email: emailSchema });
export const forgotPasswordSchema = emailOnlySchema;
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });

/** Password strength is checked server-side against the token owner's role. */
export const resetPasswordSchema = z
  .object({ token: z.string().min(20).max(200), password: z.string().min(1).max(128), confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] });
export const acceptInvitationSchema = resetPasswordSchema;

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, "Current password is required").max(128), newPassword: z.string().min(1).max(128), confirmPassword: z.string() })
  .refine((d) => d.newPassword === d.confirmPassword, { message: "Passwords do not match", path: ["confirmPassword"] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: "New password must differ from the current one", path: ["newPassword"] });

/** .strict(): role, email, isActive etc. are rejected, so users cannot change their own role. */
export const profileUpdateSchema = z
  .object({ name: nameSchema.optional(), bio: z.string().trim().max(500, "Bio must be at most 500 characters").optional() })
  .strict();

export const adminCreateUserSchema = z.object({ name: nameSchema, email: emailSchema, role: z.enum(MANAGEABLE_ROLES) }).strict();
export const adminUpdateUserSchema = z
  .object({ name: nameSchema.optional(), bio: z.string().trim().max(500).optional(), role: z.enum(MANAGEABLE_ROLES).optional() })
  .strict();
export const adminStatusSchema = z.object({ isActive: z.boolean() }).strict();
export const adminDeleteSchema = z.object({ confirmEmail: z.string().trim().toLowerCase() }).strict();

export const USER_STATUSES = ["active", "inactive", "pending"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const csvImportRowSchema = z.object({ name: nameSchema, email: emailSchema });
export const CSV_IMPORT_MAX_ROWS = 1000;

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: RoleName;
  emailVerified: boolean;
  createdAt: string;
}

export interface AccountProfile extends PublicUser {
  bio: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  status: UserStatus;
}

export interface AdminUserRow extends AccountProfile {
  activeSessions?: number;
}

export interface UserStats {
  students: number;
  teachers: number;
  admins: number;
  active: number;
  inactive: number;
  pendingInvitations: number;
}

export type ImportRowStatus = "valid" | "invalid" | "duplicate" | "exists";
export interface ImportPreviewRow {
  row: number;
  name: string;
  email: string;
  status: ImportRowStatus;
  errors: string[];
}
export interface ImportSummary {
  totalRows: number;
  valid: number;
  imported: number;
  failed: number;
  duplicates: number;
  invalid: number;
  existing: number;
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
export const ROLE_HOME: Record<RoleName, string> = { ADMIN: "/admin", TEACHER: "/teacher", STUDENT: "/student" };

/** Header the API requires on state-changing requests (CSRF defence, see SECURITY_IMPLEMENTATION.md). */
export const CSRF_HEADER = "X-VN-CSRF";

export * from "./problems";
