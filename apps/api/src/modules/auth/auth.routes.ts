import { Router, type Request, type Response } from "express";
import type { RateLimitRequestHandler } from "express-rate-limit";
import { acceptInvitationSchema, emailOnlySchema, loginSchema, registerSchema, resetPasswordSchema, tokenSchema } from "@vn/shared";
import { env } from "../../config/env";
import { validateBody } from "../../middleware/validate";
import { requireAuth } from "../../middleware/auth";
import { prisma } from "../../lib/prisma";
import { audit } from "../../lib/audit";
import { toPublicUser } from "../users/user.mapper";
import * as auth from "./auth.service";
import { createSession, findActiveSession, revokeSession } from "./session.service";

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get("user-agent") });
const GENERIC_SENT = "If an account matches that email, we've sent a message to it.";

export function authRouter(limiter: RateLimitRequestHandler) {
  const r = Router();

  function setSessionCookie(res: Response, token: string, expiresAt: Date, persistent: boolean) {
    res.cookie(env.SESSION_COOKIE_NAME, token, {
      httpOnly: true, secure: env.COOKIE_SECURE, sameSite: "lax", path: "/",
      // Without "remember me" the cookie has no expiry and dies with the browser; the server-side TTL still applies.
      ...(persistent ? { expires: expiresAt } : {}),
    });
  }

  r.post("/register", limiter, validateBody(registerSchema), async (req, res, next) => {
    try {
      const user = await auth.registerStudent(req.body, req.ip);
      res.status(201).json({ message: "Account created. Check your email to verify your address.", email: user.email });
    } catch (e) { next(e); }
  });

  r.post("/login", limiter, validateBody(loginSchema), async (req, res, next) => {
    try {
      const user = await auth.authenticate(req.body, req.ip);
      const session = await createSession(user.id, { ...meta(req), persistent: req.body.remember });
      setSessionCookie(res, session.token, session.expiresAt, session.persistent);
      await audit({ actorId: user.id, action: "auth.login", entity: "User", entityId: user.id, metadata: { portal: req.body.portal, remember: req.body.remember }, ipAddress: req.ip });
      res.json({ user: toPublicUser(user) });
    } catch (e) { next(e); }
  });

  r.post("/logout", requireAuth, async (req, res, next) => {
    try {
      await revokeSession(req.auth!.sessionId);
      await audit({ actorId: req.auth!.userId, action: "auth.logout", entity: "Session", entityId: req.auth!.sessionId, ipAddress: req.ip });
      res.clearCookie(env.SESSION_COOKIE_NAME, { path: "/" });
      res.status(204).end();
    } catch (e) { next(e); }
  });

  r.get("/me", requireAuth, async (req, res, next) => {
    try {
      const user = await prisma.user.findUniqueOrThrow({ where: { id: req.auth!.userId }, include: { role: true } });
      res.json({ user: toPublicUser(user) });
    } catch (e) { next(e); }
  });

  /** SPA bootstrap: 200 with user or null, so anonymous visits don't log 401s in the browser. */
  r.get("/session", async (req, res, next) => {
    try {
      const token = req.cookies?.[env.SESSION_COOKIE_NAME];
      const session = typeof token === "string" && token ? await findActiveSession(token) : null;
      res.json({ user: session ? toPublicUser(session.user) : null });
    } catch (e) { next(e); }
  });

  r.post("/verify-email", limiter, validateBody(tokenSchema), async (req, res, next) => {
    try {
      const user = await auth.verifyEmail(req.body.token, req.ip);
      res.json({ message: "Email verified. You can sign in now.", email: user.email });
    } catch (e) { next(e); }
  });

  r.post("/resend-verification", limiter, validateBody(emailOnlySchema), async (req, res, next) => {
    try {
      await auth.resendVerification(req.body.email);
      res.json({ message: GENERIC_SENT });
    } catch (e) { next(e); }
  });

  r.post("/forgot-password", limiter, validateBody(emailOnlySchema), async (req, res, next) => {
    try {
      await auth.requestPasswordReset(req.body.email, req.ip);
      res.json({ message: GENERIC_SENT });
    } catch (e) { next(e); }
  });

  r.post("/reset-password", limiter, validateBody(resetPasswordSchema), async (req, res, next) => {
    try {
      await auth.resetPassword(req.body.token, req.body.password, req.ip);
      res.json({ message: "Password updated. All other sessions were signed out. You can sign in now." });
    } catch (e) { next(e); }
  });

  // POST (not GET /:token) so the token never appears in a URL or request log.
  r.post("/invitations/inspect", limiter, validateBody(tokenSchema), async (req, res, next) => {
    try { res.json({ invitation: await auth.inspectInvitation(req.body.token) }); } catch (e) { next(e); }
  });

  r.post("/invitations/accept", limiter, validateBody(acceptInvitationSchema), async (req, res, next) => {
    try {
      const { role } = await auth.acceptInvitation(req.body.token, req.body.password, req.ip);
      res.json({ message: "Your account is active. Sign in with your new password.", role });
    } catch (e) { next(e); }
  });

  return r;
}
