import dotenv from "dotenv";
import { z } from "zod";
dotenv.config({ path: "../.env" });
dotenv.config();
const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(7),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  PUBLIC_APP_URL: z.string().url().default("http://localhost:5173"),
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  SMTP_FROM: z.string().email().optional(),
  SMTP_SECURE: z.enum(["true", "false"]).default("false").transform(value => value === "true"),
  UPLOAD_DIR: z.string().min(1).default("private-uploads")
}).superRefine((config, context) => {
  const smtpValues = [config.SMTP_HOST, config.SMTP_PORT, config.SMTP_USER, config.SMTP_PASSWORD, config.SMTP_FROM];
  const configuredValues = smtpValues.filter(value => value !== undefined).length;
  if (configuredValues !== 0 && configuredValues !== smtpValues.length) {
    context.addIssue({ code: "custom", message: "Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM together" });
  }
});
export const env = schema.parse(process.env);
export const smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_PORT && env.SMTP_USER && env.SMTP_PASSWORD && env.SMTP_FROM);
