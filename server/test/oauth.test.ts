import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";

const app = createApp();

beforeEach(async () => {
  await prisma.user.deleteMany(); // accounts and tasks cascade
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => prisma.$disconnect());

const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });

/** Pretend to be GitHub. The app calls these three URLs with fetch(); supertest itself doesn't use fetch. */
function fakeGitHub({ id = 4242, emails = [{ email: "Ada@Example.com", primary: true, verified: true }] } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url === "https://github.com/login/oauth/access_token") return json({ access_token: "gho_test" });
    if (url === "https://api.github.com/user") return json({ id });
    if (url === "https://api.github.com/user/emails") return json(emails);
    throw new Error(`unexpected fetch ${url}`);
  });
}

type Agent = ReturnType<typeof request.agent>;

/** Click "Continue with GitHub": returns the `state` the app handed to the provider. */
async function begin(agent: Agent) {
  const res = await agent.get("/api/auth/oauth/github").expect(302);
  return new URL(res.headers.location).searchParams.get("state")!;
}

async function signInWithGitHub(agent: Agent = request.agent(app)) {
  const state = await begin(agent);
  return { agent, res: await agent.get(`/api/auth/oauth/github/callback?code=abc&state=${state}`) };
}

describe("provider list and redirect", () => {
  it("only lists configured providers", async () => {
    const res = await request(app).get("/api/auth/providers").expect(200);
    expect(res.body).toEqual({ google: false, github: true });
  });

  it("sends the browser to GitHub with a random state, and remembers it in an httpOnly cookie", async () => {
    const res = await request(app).get("/api/auth/oauth/github").expect(302);
    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("test-client-id");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:5173/api/auth/oauth/github/callback");
    expect(url.searchParams.get("state")).toMatch(/^[0-9a-f]{48}$/);
    expect(res.headers["set-cookie"][0]).toMatch(/oauth_state=github\.[0-9a-f]+;.*HttpOnly/i);
  });

  it("404s for providers that are not configured or don't exist", async () => {
    await request(app).get("/api/auth/oauth/google").expect(404);
    await request(app).get("/api/auth/oauth/nope").expect(404);
    await request(app).get("/api/auth/oauth/__proto__").expect(404);
  });
});

describe("callback", () => {
  it("creates a verified, password-less user and starts a session", async () => {
    const fetchSpy = fakeGitHub();
    const { agent, res } = await signInWithGitHub();
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("/");
    expect(fetchSpy).toHaveBeenCalledWith("https://github.com/login/oauth/access_token", expect.objectContaining({ method: "POST" }));

    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.email).toBe("ada@example.com"); // lower-cased
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "ada@example.com" } });
    expect(user.passwordHash).toBeNull();
    expect(user.emailVerified).toBe(true);
    expect(await prisma.oAuthAccount.count()).toBe(1);
  });

  it("signs the same GitHub person into the same user next time", async () => {
    fakeGitHub();
    await signInWithGitHub();
    const second = await signInWithGitHub();
    expect(second.res.headers.location).toBe("/");
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.oAuthAccount.count()).toBe(1);
  });

  it("attaches the provider to an existing user whose email is already verified", async () => {
    const existing = await prisma.user.create({ data: { email: "ada@example.com", emailVerified: true } });
    fakeGitHub();
    const { res } = await signInWithGitHub();
    expect(res.headers.location).toBe("/");
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.oAuthAccount.count({ where: { userId: existing.id } })).toBe(1);
  });

  it("refuses to take over a password account whose email was never verified", async () => {
    await request(app).post("/api/auth/register").send({ email: "ada@example.com", password: "correct-horse" }).expect(201);
    fakeGitHub();
    const { agent, res } = await signInWithGitHub();
    expect(res.headers.location).toBe("/?auth_error=email_in_use");
    await agent.get("/api/auth/me").expect(401);
    expect(await prisma.oAuthAccount.count()).toBe(0);
  });

  it("rejects a wrong or missing state (CSRF protection)", async () => {
    fakeGitHub();
    const agent = request.agent(app);
    await begin(agent);
    const bad = await agent.get("/api/auth/oauth/github/callback?code=abc&state=forged").expect(302);
    expect(bad.headers.location).toBe("/?auth_error=state");
    const none = await request(app).get("/api/auth/oauth/github/callback?code=abc&state=whatever").expect(302);
    expect(none.headers.location).toBe("/?auth_error=state");
    await agent.get("/api/auth/me").expect(401);
  });

  it("reports a cancelled sign-in and unverified provider emails with fixed codes", async () => {
    const denied = await request(app).get("/api/auth/oauth/github/callback?error=access_denied").expect(302);
    expect(denied.headers.location).toBe("/?auth_error=denied");

    fakeGitHub({ emails: [{ email: "ada@example.com", primary: true, verified: false }] });
    const { res } = await signInWithGitHub();
    expect(res.headers.location).toBe("/?auth_error=unverified");
  });

  it("an account made through a provider can't be entered with a password", async () => {
    fakeGitHub();
    await signInWithGitHub();
    await request(app).post("/api/auth/login").send({ email: "ada@example.com", password: "anything-at-all" }).expect(401);
  });
});
