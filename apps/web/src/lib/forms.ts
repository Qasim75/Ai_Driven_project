import type { ZodTypeAny } from "zod";

/** Client-side validation with the same zod schemas the API uses. */
export function validate<T>(schema: ZodTypeAny, data: unknown): { ok: true; data: T } | { ok: false; errors: Record<string, string> } {
  const r = schema.safeParse(data);
  if (r.success) return { ok: true, data: r.data as T };
  const errors: Record<string, string> = {};
  for (const i of r.error.issues) errors[i.path.join(".")] ??= i.message;
  return { ok: false, errors };
}
