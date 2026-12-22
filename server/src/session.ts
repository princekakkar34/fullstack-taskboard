import type { RequestHandler, Response } from "express";
import { sign, verify } from "jsonwebtoken";
import { env } from "./env";
import { HttpError } from "./http";

export const COOKIE = "token";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// The JWT lives in an httpOnly cookie: JavaScript (and therefore XSS) can't read it.
// The UI and API share one origin, so SameSite=Lax is enough and no CORS is needed.
export function startSession(res: Response, userId: string) {
  const token = sign({}, env.JWT_SECRET, { subject: userId, expiresIn: "7d" });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: SEVEN_DAYS_MS,
  });
}

export const requireAuth: RequestHandler = (req, res, next) => {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, "Not signed in");
  let userId: string | undefined;
  try {
    const payload = verify(token, env.JWT_SECRET);
    userId = typeof payload === "object" ? payload.sub : undefined;
  } catch {
    // expired or tampered token
  }
  if (!userId) throw new HttpError(401, "Session expired");
  res.locals.userId = userId;
  next();
};
