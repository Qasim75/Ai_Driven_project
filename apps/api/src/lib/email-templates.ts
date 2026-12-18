import { env } from "../config/env";

/** Tokens go in the URL fragment (#token=…), which browsers never send to servers, so they stay out of web-server and proxy logs. */
export const linkFor = (path: string, token: string) => `${env.APP_URL}${path}#token=${encodeURIComponent(token)}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, intro: string, cta: string, url: string, footer: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#100B1F;font-family:Inter,Arial,sans-serif;color:#F5F3FF">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table width="520" cellpadding="0" cellspacing="0" style="background:#1B1430;border:1px solid #33284F;border-radius:16px;padding:32px">
<tr><td style="font-size:14px;color:#C4B5FD;letter-spacing:2px">VIOLET NEXUS</td></tr>
<tr><td style="padding-top:16px;font-size:22px;font-weight:600">${esc(title)}</td></tr>
<tr><td style="padding-top:12px;font-size:15px;line-height:1.6;color:#A69BBF">${esc(intro)}</td></tr>
<tr><td style="padding-top:24px"><a href="${esc(url)}" style="display:inline-block;background:#8B5CF6;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600">${esc(cta)}</a></td></tr>
<tr><td style="padding-top:24px;font-size:12px;color:#A69BBF">${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${title}\n\n${intro}\n\n${cta}: ${url}\n\n${footer}\n`;
  return { html, text };
}

export function verificationEmail(name: string, token: string) {
  return {
    subject: "Verify your Violet Nexus email",
    ...layout(`Welcome, ${name}`, "Confirm your email address to activate your account.", "Verify email",
      linkFor("/verify-email", token), `This link expires in ${env.VERIFICATION_TTL_HOURS} hours and can be used once. If you didn't sign up, ignore this email.`),
  };
}

export function resetEmail(name: string, token: string) {
  return {
    subject: "Reset your Violet Nexus password",
    ...layout(`Password reset for ${name}`, "Someone asked to reset the password for this account. If it was you, choose a new password.", "Reset password",
      linkFor("/reset-password", token), `This link expires in ${env.RESET_TTL_MINUTES} minutes and can be used once. If you didn't ask for this, you can ignore this email; your password stays the same.`),
  };
}

export function invitationEmail(name: string, role: string, token: string) {
  const roleLabel = role === "TEACHER" ? "teacher" : "student";
  return {
    subject: `You're invited to Violet Nexus as a ${roleLabel}`,
    ...layout(`Hi ${name}, you're invited`, `An administrator created a ${roleLabel} account for you on Violet Nexus. Set your password to activate it.`, "Accept invitation",
      linkFor("/invite", token), `This invitation expires in ${env.INVITE_TTL_HOURS} hours and can be used once.`),
  };
}
