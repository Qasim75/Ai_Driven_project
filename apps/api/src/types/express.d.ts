import type { RoleName } from "@vn/shared";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; sessionId: string; role: RoleName };
    }
  }
}
export {};
