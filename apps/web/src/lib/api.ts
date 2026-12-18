import { CSRF_HEADER, type ApiError } from "@vn/shared";

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export const API_BASE = "/api/v1";
const SAFE = new Set(["GET", "HEAD"]);

/** fetch wrapper: same-origin cookies, CSRF header on writes, JSON in/out, typed errors. */
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const method = (rest.method ?? "GET").toUpperCase();
  let res: Response;
  try {
    res = await fetch(API_BASE + path, {
      credentials: "include",
      ...rest,
      headers: {
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(SAFE.has(method) ? {} : { [CSRF_HEADER]: "1" }),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch {
    throw new ApiRequestError(0, "NETWORK_ERROR", "Cannot reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiRequestError(res.status, err?.code ?? "HTTP_ERROR", err?.message ?? `Request failed (${res.status})`, err?.details);
  }
  return data as T;
}

/** Map server validation details to a { field: message } object. */
export function fieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof ApiRequestError) || !Array.isArray(err.details)) return {};
  const out: Record<string, string> = {};
  for (const d of err.details as { path: string; message: string }[]) out[d.path] ??= d.message;
  return out;
}

export const errorCode = (err: unknown) => (err instanceof ApiRequestError ? err.code : undefined);
