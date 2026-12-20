import "dotenv/config"; // loads server/.env in dev/test; no-op in production
import { z } from "zod";

// An empty value in .env ("GITHUB_CLIENT_ID=") means "not configured".
const optional = z.preprocess((v) => (v === "" ? undefined : v), z.string().min(1).optional());

// Fail fast at boot with a readable message instead of failing later at runtime.
const schema = z
  .object({
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
    PORT: z.coerce.number().default(3000),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    CLIENT_DIST: z.string().optional(),
    // Public origin of the site, used to build the OAuth redirect URI (never taken from request headers).
    BASE_URL: z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional()),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    GITHUB_CLIENT_ID: optional,
    GITHUB_CLIENT_SECRET: optional,
  })
  .superRefine((e, ctx) => {
    const oauthOn = (e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET) || (e.GITHUB_CLIENT_ID && e.GITHUB_CLIENT_SECRET);
    if (e.NODE_ENV === "production" && oauthOn && !e.BASE_URL) {
      ctx.addIssue({ code: "custom", path: ["BASE_URL"], message: "BASE_URL is required in production when OAuth sign-in is enabled" });
    }
  })
  .transform((e) => ({ ...e, BASE_URL: (e.BASE_URL ?? "http://localhost:5173").replace(/\/$/, "") }));

export const env = schema.parse(process.env);
