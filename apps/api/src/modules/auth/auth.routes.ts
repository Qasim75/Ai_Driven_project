import { Router, type Request, type Response } from "express";
import { loginSchema, registerSchema } from "@vn/shared";
import { env } from "../../config/env";
import { validateBody } from "../../middleware/validate";
import { authLimiter } from "../../middleware/rateLimit";
import { requireAuth } from "../../middleware/auth";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { forbidden } from "../../lib/errors";
import { toPublicUser } from "../users/user.mapper";
import { registerUser, verifyCredentials } from "./auth.service";
import { createSession, findActiveSession, revokeSession } from "./session.service";

export const authRouter = Router();

function setSessionCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true, secure: env.COOKIE_SECURE, sameSite: "lax", path: "/", expires: expiresAt,
  });
}
const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get("user-agent") });

authRouter.post("/register", authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const user = await registerUser(req.body);
    const { token, expiresAt } = await createSession(user.id, meta(req));
    setSessionCookie(res, token, expiresAt);
    await audit({ actorId: user.id, action: "auth.register", entity: "User", entityId: user.id, ipAddress: req.ip });
    res.status(201).json({ user: toPublicUser(user) });
  } catch (e) { next(e); }
});

/** Body may carry `portal: "admin"` from the admin login page; it then only accepts ADMIN accounts. */
authRouter.post("/login", authLimiter, validateBody(loginSchema.passthrough()), async (req, res, next) => {
  try {
    const user = await verifyCredentials(req.body);
    const portal = req.body.portal;
    if (portal === "admin" && user.role.name !== "ADMIN") throw forbidden("This portal is for administrators only");
    if (portal !== "admin" && user.role.name === "ADMIN") throw forbidden("Administrators must sign in through the admin portal");
    const { token, expiresAt } = await createSession(user.id, meta(req));
    setSessionCookie(res, token, expiresAt);
    await audit({ actorId: user.id, action: "auth.login", entity: "User", entityId: user.id, ipAddress: req.ip });
    res.json({ user: toPublicUser(user) });
  } catch (e) { next(e); }
});

authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await revokeSession(req.auth!.sessionId);
    await audit({ actorId: req.auth!.userId, action: "auth.logout", entity: "Session", entityId: req.auth!.sessionId, ipAddress: req.ip });
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: "/" });
    res.status(204).end();
  } catch (e) { next(e); }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, include: { role: true } });
    res.json({ user: toPublicUser(user) });
  } catch (e) { next(e); }
});

/** Bootstrap check for the SPA: 200 with user or null, so anonymous visits don't log 401s in the browser. */
authRouter.get("/session", async (req, res, next) => {
  try {
    const token = req.cookies?.[env.SESSION_COOKIE_NAME];
    const session = typeof token === "string" && token ? await findActiveSession(token) : null;
    res.json({ user: session ? toPublicUser(session.user) : null });
  } catch (e) { next(e); }
});
