import "dotenv/config"; // loads server/.env in dev/test; no-op in production
import { z } from "zod";

// Fail fast at boot with a readable message instead of failing later at runtime.
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CLIENT_DIST: z.string().optional(),
});

export const env = schema.parse(process.env);
