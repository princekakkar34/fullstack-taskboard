import fs from "node:fs";
import path from "node:path";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { ZodError } from "zod";
import { authRouter } from "./auth";
import { env } from "./env";
import { HttpError } from "./http";
import { requireAuth } from "./session";
import { tasksRouter } from "./tasks";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1); // Render terminates TLS in front of us

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          "upgrade-insecure-requests": null, // would break plain-http localhost
        },
      },
    }),
  );
  app.use(express.json({ limit: "10kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use(
    "/api/auth",
    rateLimit({ windowMs: 15 * 60 * 1000, limit: env.NODE_ENV === "test" ? 1000 : 50, standardHeaders: "draft-7", legacyHeaders: false }),
    authRouter,
  );
  app.use("/api/tasks", requireAuth, tasksRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // In production the same container serves the built React app.
  const dist = env.CLIENT_DIST ?? path.resolve(process.cwd(), "client/dist");
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.use((req, res, next) => (req.method === "GET" ? res.sendFile(path.join(dist, "index.html")) : next()));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({ error: "Please fix the highlighted fields", fieldErrors: err.flatten().fieldErrors });
    } else if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
    } else if (err instanceof SyntaxError) {
      res.status(400).json({ error: "Invalid JSON" });
    } else {
      console.error(err);
      res.status(500).json({ error: "Something went wrong" });
    }
  });

  return app;
}
