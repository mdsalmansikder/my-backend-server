import "dotenv/config";
import { z } from "zod";

function isHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin === value.trim() &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default(process.env.VERCEL ? "production" : "development"),
  MONGODB_URI: z.string().trim().min(1, "MONGODB_URI is required"),
  DB_NAME: z.string().trim().min(1, "DB_NAME is required").default("kindora_db"),
  BETTER_AUTH_URL: z
    .string()
    .trim()
    .url("BETTER_AUTH_URL must be a valid URL")
    .refine(isHttpOrigin, "BETTER_AUTH_URL must be an http(s) origin"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(16, "BETTER_AUTH_SECRET must be at least 16 characters"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  JWT_ISSUER: z.string().min(1).default("kindora-api"),
  JWT_AUDIENCE: z.string().min(1).default("kindora-client"),
  JWT_EXPIRES_IN: z.string().min(1).default("7d"),
  CLIENT_URL: z
    .string()
    .min(1, "CLIENT_URL is required")
    .refine(
      (value) => value.split(",").every(isHttpOrigin),
      "CLIENT_URL must contain comma-separated http(s) origins without paths or wildcards"
    ),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  console.error("Invalid environment configuration:", details);
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = {
  ...parsed.data,
  allowedOrigins: parsed.data.CLIENT_URL.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
