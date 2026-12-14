import { Router, type RequestHandler, type Response } from "express";
import { compare, hash } from "bcryptjs";
import { sign, verify } from "jsonwebtoken";
import { credentialsSchema } from "../../shared/schemas";
import { prisma } from "./db";
import { env } from "./env";
import { HttpError } from "./http";

const COOKIE = "token";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// The JWT lives in an httpOnly cookie: JavaScript (and therefore XSS) can't read it.
// The UI and API share one origin, so SameSite=Lax is enough and no CORS is needed.
function startSession(res: Response, userId: string) {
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

export const authRouter = Router();

authRouter.post("/register", async (req, res) => {
  const { email, password } = credentialsSchema.parse(req.body);
  if (await prisma.user.findUnique({ where: { email } })) {
    throw new HttpError(409, "That email is already registered");
  }
  const user = await prisma.user.create({
    data: { email, passwordHash: await hash(password, 10) },
    select: { id: true, email: true },
  });
  startSession(res, user.id);
  res.status(201).json(user);
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = credentialsSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  // Same message for "no such user" and "wrong password" so emails can't be probed.
  if (!user || !(await compare(password, user.passwordHash))) {
    throw new HttpError(401, "Wrong email or password");
  }
  startSession(res, user.id);
  res.json({ id: user.id, email: user.email });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (_req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: res.locals.userId },
    select: { id: true, email: true },
  });
  if (!user) throw new HttpError(401, "Not signed in");
  res.json(user);
});
