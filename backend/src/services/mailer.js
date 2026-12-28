// Email adapter. With SMTP_URL set, mail is sent. Otherwise messages are written to .outbox/ for local use.
import { mkdir, writeFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { env, isProduction } from '../config/env.js';
import { logger } from '../config/logger.js';

const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
export const mailerMode = transport ? 'smtp' : 'outbox';

export async function sendMail({ to, subject, text }) {
  if (transport) return transport.sendMail({ from: env.MAIL_FROM, to, subject, text });
  if (isProduction) {
    logger.error({ subject }, 'email not sent: SMTP_URL is not configured');
    return null;
  }
  const folder = new URL('../../.outbox/', import.meta.url);
  await mkdir(folder, { recursive: true });
  await writeFile(new URL(`${Date.now()}-${subject.toLowerCase().replace(/[^a-z]+/g, '-')}.txt`, folder), `To: ${to}\nSubject: ${subject}\n\n${text}\n`);
  return null;
}
