import { randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { prisma } from "./db";
import { env } from "./env";
import { HttpError } from "./http";
import { startSession } from "./session";

// Plain OAuth 2.0 "authorization code" flow, no Passport needed:
//   1. /oauth/:provider          -> remember a random `state`, send the browser to the provider
//   2. provider -> /callback     -> check `state`, swap the `code` for a token (server to server),
//                                   ask the provider who the user is, then start our own JWT session.

const STATE_COOKIE = "oauth_state";
const COOKIE_PATH = "/api/auth/oauth";

class OAuthFlowError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

type Profile = { id: string; email: string };
type Provider = {
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
  extraAuthParams?: Record<string, string>;
  clientId?: string;
  clientSecret?: string;
  profile: (accessToken: string) => Promise<Profile>;
};

async function getJson(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return (await res.json()) as any;
}

async function googleProfile(token: string): Promise<Profile> {
  const me = await getJson("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${token}` } });
  if (!me.sub || !me.email || me.email_verified !== true) throw new OAuthFlowError("unverified");
  return { id: String(me.sub), email: me.email };
}

async function githubProfile(token: string): Promise<Profile> {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "taskboard" };
  const [me, emails] = await Promise.all([
    getJson("https://api.github.com/user", { headers }),
    getJson("https://api.github.com/user/emails", { headers }),
  ]);
  const verified = (emails as { email: string; primary: boolean; verified: boolean }[]).filter((e) => e.verified);
  const email = (verified.find((e) => e.primary) ?? verified[0])?.email;
  if (!me.id || !email) throw new OAuthFlowError("unverified");
  return { id: String(me.id), email };
}

const providers: Record<string, Provider> = {
  google: {
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scope: "openid email",
    extraAuthParams: { prompt: "select_account" },
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    profile: googleProfile,
  },
  github: {
    authorizeUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    scope: "read:user user:email",
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    profile: githubProfile,
  },
};

const isEnabled = (p: Provider) => Boolean(p.clientId && p.clientSecret);
export const enabledProviders = () => ({ google: isEnabled(providers.google), github: isEnabled(providers.github) });

function lookup(name: string) {
  if (!Object.hasOwn(providers, name) || !isEnabled(providers[name])) throw new HttpError(404, "Unknown sign-in provider");
  return providers[name];
}

const redirectUri = (name: string) => `${env.BASE_URL}/api/auth/oauth/${name}/callback`;
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

async function exchangeCode(p: Provider, code: string, redirect: string) {
  const data = await getJson(p.tokenUrl, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: p.clientId!,
      client_secret: p.clientSecret!,
      code,
      redirect_uri: redirect,
      grant_type: "authorization_code",
    }),
  });
  if (typeof data.access_token !== "string") throw new Error("token response had no access_token");
  return data.access_token;
}

/**
 * Who is this person in our database?
 *  1. Already signed in with this provider before -> that user.
 *  2. Someone owns this email and a provider has verified it -> attach this provider to them.
 *  3. Someone owns this email but it was never verified (a password sign-up) -> refuse. Otherwise an attacker
 *     could register your address with a password first, then wait for you to "Continue with Google".
 *  4. New email -> create a password-less, already-verified user.
 */
async function resolveUser(provider: string, profile: Profile) {
  const linked = await prisma.oAuthAccount.findFirst({
    where: { provider, providerAccountId: profile.id },
    select: { userId: true },
  });
  if (linked) return linked.userId;

  const email = profile.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, emailVerified: true } });
  if (existing) {
    if (!existing.emailVerified) throw new OAuthFlowError("email_in_use");
    await prisma.oAuthAccount.create({ data: { provider, providerAccountId: profile.id, userId: existing.id } });
    return existing.id;
  }
  const user = await prisma.user.create({
    data: { email, emailVerified: true, accounts: { create: { provider, providerAccountId: profile.id } } },
    select: { id: true },
  });
  return user.id;
}

export const oauthRouter = Router();

oauthRouter.get("/:provider", (req, res) => {
  const name = req.params.provider;
  const p = lookup(name);
  const state = randomBytes(24).toString("hex");
  // Lax is required here: the provider sends the browser back with a cross-site top-level GET.
  res.cookie(STATE_COOKIE, `${name}.${state}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    maxAge: 10 * 60 * 1000,
    path: COOKIE_PATH,
  });
  const url = new URL(p.authorizeUrl);
  url.search = new URLSearchParams({
    client_id: p.clientId!,
    redirect_uri: redirectUri(name),
    response_type: "code",
    scope: p.scope,
    state,
    ...p.extraAuthParams,
  }).toString();
  res.redirect(url.toString());
});

oauthRouter.get("/:provider/callback", async (req, res) => {
  const name = req.params.provider;
  const p = lookup(name);
  const expected = req.cookies?.[STATE_COOKIE];
  res.clearCookie(STATE_COOKIE, { path: COOKIE_PATH });
  // Only fixed codes are ever sent back to the page, never text from the provider.
  const fail = (code: string) => res.redirect(`/?auth_error=${code}`);

  const { code, state, error } = req.query;
  if (typeof error === "string") return fail("denied");
  if (typeof code !== "string" || typeof state !== "string" || typeof expected !== "string" || !safeEqual(expected, `${name}.${state}`)) {
    return fail("state");
  }
  try {
    const token = await exchangeCode(p, code, redirectUri(name));
    const profile = await p.profile(token);
    startSession(res, await resolveUser(name, profile));
    res.redirect("/");
  } catch (err) {
    if (err instanceof OAuthFlowError) return fail(err.code);
    console.error(`OAuth sign-in with ${name} failed:`, err instanceof Error ? err.message : err);
    fail("failed");
  }
});
