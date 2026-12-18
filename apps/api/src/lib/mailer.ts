import nodemailer from "nodemailer";
import { env } from "../config/env";
import { logger, maskEmail } from "./logger";

export interface MailMessage { to: string; subject: string; text: string; html: string }
export interface MailTransport { sendMail(msg: MailMessage & { from: string }): Promise<unknown> }

let transport: MailTransport = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_SECURE,
  auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
});

/** Tests swap in an in-memory transport so no real email is ever sent. */
export function setMailTransport(t: MailTransport) { transport = t; }

const pending = new Set<Promise<void>>();

/**
 * Fire-and-forget delivery: the HTTP response never waits on SMTP, and an SMTP
 * failure is logged (without the message body, which contains tokens) instead of failing the request.
 * Module-ready: this is the seam where a BullMQ `email` queue replaces the in-process dispatch.
 */
export function sendMailInBackground(msg: MailMessage, kind: string) {
  const job = (async () => {
    try {
      await transport.sendMail({ from: env.SMTP_FROM, ...msg });
      logger.info({ kind, to: maskEmail(msg.to) }, "email sent");
    } catch (err) {
      logger.error({ kind, to: maskEmail(msg.to), err: (err as Error).message }, "email delivery failed");
    }
  })();
  pending.add(job);
  void job.finally(() => pending.delete(job));
}

/** Waits for queued emails. Used by tests and graceful shutdown. */
export async function flushMail() { await Promise.all([...pending]); }
