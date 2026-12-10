import 'server-only';
import nodemailer from 'nodemailer';

/**
 * Sends from the Normal Shoes mailbox over SMTP, so it works with whoever
 * hosts it (Google Workspace, Microsoft 365, or any other provider).
 * Configured with Netlify environment variables, never stored in the database:
 *   SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER, SMTP_PASS, SMTP_FROM ("Normal Shoes <hello@…>")
 * Without them the app still issues invoices; Callum downloads the PDF and
 * emails it himself, then marks it as sent.
 */
export function emailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function emailFrom(): string {
  return process.env.SMTP_FROM || process.env.SMTP_USER || '';
}

export async function sendEmail(m: {
  to: string; cc?: string | null; replyTo?: string | null; subject: string; text: string;
  attachments?: { filename: string; content: Buffer; contentType: string }[];
}): Promise<{ id: string }> {
  if (!emailConfigured()) throw new Error('Email isn’t set up yet.');
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  });
  const info = await transport.sendMail({
    from: emailFrom(),
    to: m.to,
    cc: m.cc || undefined,
    bcc: emailFrom() || undefined,        // a copy for Callum's own sent records
    replyTo: m.replyTo || undefined,
    subject: m.subject,
    text: m.text,
    attachments: m.attachments,
  });
  return { id: info.messageId };
}

/** Basic check for one or more comma-separated addresses. */
export function validEmails(s: string): boolean {
  return s.split(',').map((x) => x.trim()).filter(Boolean).every((x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
}
