import nodemailer from "nodemailer";
import { env, smtpConfigured } from "../config/env";
import { HttpError } from "./http-error";

const transporter = smtpConfigured
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
    })
  : null;

export async function sendEmail(input: { to: string; subject: string; text: string }) {
  if (!transporter || !env.SMTP_FROM) throw new HttpError(503, "Email delivery is not configured");
  await transporter.sendMail({ from: env.SMTP_FROM, ...input });
}
