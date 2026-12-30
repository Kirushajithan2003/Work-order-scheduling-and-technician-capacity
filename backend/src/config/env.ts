import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

if (process.env.NODE_ENV === "test") {
  process.env.DATABASE_URL ??= "postgresql://postgres:postgres@localhost:5432/workorder_scheduling_test";
  process.env.JWT_SECRET ??= "test-jwt-secret-key-at-least-32-chars";
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  CORS_ORIGIN: z.string().default("http://localhost:5173,http://127.0.0.1:5173,http://[::1]:5173")
});

const parsed = envSchema.safeParse({
  NODE_ENV: process.env.NODE_ENV,
  PORT: process.env.PORT,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    (process.env.NODE_ENV === "test"
      ? "postgresql://postgres:postgres@localhost:5432/workorder_scheduling_test"
      : undefined),
  JWT_SECRET:
    process.env.JWT_SECRET ??
    (process.env.NODE_ENV === "test" ? "test-jwt-secret-key-at-least-32-chars" : undefined),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN,
  CORS_ORIGIN: process.env.CORS_ORIGIN
});

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${details}`);
}

export const env = parsed.data;
