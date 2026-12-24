import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, "../..");

dotenv.config({ path: path.join(backendRoot, ".env") });

const defaultClientOrigin = process.env.NODE_ENV === "production"
  ? "https://shalmani-tms.vercel.app"
  : "http://localhost:5000";

const optionalString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().optional()
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().url().optional()
);

const booleanString = z.preprocess((value) => {
  if (value === undefined || value === null || value === "") return false;
  if (typeof value === "boolean") return value;
  const text = String(value).trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(text)) return true;
  if (["false", "0", "no", "off"].includes(text)) return false;
  return value;
}, z.boolean());

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),

  MONGODB_URI: z
    .string()
    .trim()
    .min(1)
    .default("mongodb://127.0.0.1:27017/geo_shalmani_tms"),
  TRUST_PROXY: booleanString,
  BODY_LIMIT: z.string().trim().default("1mb"),

  JWT_SECRET: optionalString,
  JWT_EXPIRES_IN: z.string().trim().default("15m"),
  JWT_REFRESH_SECRET: optionalString,
  JWT_REFRESH_EXPIRES_IN: z.string().trim().default("7d"),
  COOKIE_SECRET: optionalString,
  COOKIE_DOMAIN: optionalString,
  CLIENT_ORIGIN: z.string().trim().default(defaultClientOrigin),

  CLOUDINARY_CLOUD_NAME: optionalString,
  CLOUDINARY_API_KEY: optionalString,
  CLOUDINARY_API_SECRET: optionalString,
  CLOUDINARY_FOLDER: z.string().trim().default("geo-shalmani/tms"),
  UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(25).default(5),

  GMAIL_USER: optionalString,
  GMAIL_APP_PASSWORD: optionalString,
  MAIL_FROM: optionalString,
  ADMIN_EMAIL: optionalString,
  ADMIN_PASSWORD: optionalString,
  SEED_ADMIN_PASSWORD: optionalString,

  STATIC_UI_DIR: optionalString,
  CLIENT_ORIGIN_URL: optionalUrl,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid environment configuration:\n${details}`);
}

const data = parsed.data;
const isProd = data.NODE_ENV === "production";
const isTest = data.NODE_ENV === "test";

const DEV_JWT_SECRET = "dev-only-geo-shalmani-jwt-secret-change-before-production-0001";
const DEV_REFRESH_SECRET = "dev-only-geo-shalmani-refresh-secret-change-before-production-0002";

let jwtSecret = data.JWT_SECRET;
let jwtRefreshSecret = data.JWT_REFRESH_SECRET;

if (isProd) {
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters in production.");
  }
  if (!jwtRefreshSecret || jwtRefreshSecret.length < 32) {
    throw new Error("JWT_REFRESH_SECRET must be set to at least 32 characters in production.");
  }
} else {
  if (!jwtSecret) {
    jwtSecret = DEV_JWT_SECRET;
    if (!isTest) {
      console.warn("[env] JWT_SECRET is missing; using the development-only fallback.");
    }
  }
  if (!jwtRefreshSecret) {
    jwtRefreshSecret = DEV_REFRESH_SECRET;
    if (!isTest) {
      console.warn("[env] JWT_REFRESH_SECRET is missing; using the development-only fallback.");
    }
  }
}

const corsOrigins = data.CLIENT_ORIGIN.split(",")
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const frontendDistDir = path.resolve(backendRoot, "../frontend/dist");
const prototypeUiDir = path.resolve(backendRoot, "../ui-desgins");

export const env = Object.freeze({
  ...data,
  JWT_SECRET: jwtSecret,
  JWT_REFRESH_SECRET: jwtRefreshSecret,
  isProd,
  isDev: data.NODE_ENV === "development",
  isTest,
  backendRoot,
  corsOrigins,
  staticUiDir: data.STATIC_UI_DIR
    ? path.resolve(backendRoot, data.STATIC_UI_DIR)
    : existsSync(frontendDistDir)
      ? frontendDistDir
      : prototypeUiDir,
  cloudinaryConfigured: Boolean(
    data.CLOUDINARY_CLOUD_NAME && data.CLOUDINARY_API_KEY && data.CLOUDINARY_API_SECRET
  ),
  mailConfigured: Boolean(data.GMAIL_USER && data.GMAIL_APP_PASSWORD),
});

export default env;
