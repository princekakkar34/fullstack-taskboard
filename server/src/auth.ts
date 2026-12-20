import { Router } from "express";
import { compare, hash } from "bcryptjs";
import { credentialsSchema } from "../../shared/schemas";
import { prisma } from "./db";
import { HttpError } from "./http";
import { enabledProviders, oauthRouter } from "./oauth";
import { COOKIE, requireAuth, startSession } from "./session";

export const authRouter = Router();

// Which "Continue with ..." buttons the page should show.
authRouter.get("/providers", (_req, res) => {
  res.json(enabledProviders());
});
authRouter.use("/oauth", oauthRouter);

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
  // Accounts created through Google/GitHub have no password hash, so password sign-in can't succeed for them.
  if (!user || !user.passwordHash || !(await compare(password, user.passwordHash))) {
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
