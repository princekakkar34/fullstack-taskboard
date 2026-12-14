import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { prisma } from "../src/db";

const app = createApp();
const creds = { email: "ada@example.com", password: "correct-horse" };

beforeEach(async () => {
  await prisma.user.deleteMany(); // tasks cascade
});
afterAll(() => prisma.$disconnect());

// An "agent" keeps cookies between requests, like a browser.
async function signUp(email = creds.email) {
  const agent = request.agent(app);
  await agent.post("/api/auth/register").send({ ...creds, email }).expect(201);
  return agent;
}

describe("auth", () => {
  it("rejects invalid input with per-field errors", async () => {
    const res = await request(app).post("/api/auth/register").send({ email: "nope", password: "short" }).expect(400);
    expect(res.body.fieldErrors.email).toBeDefined();
    expect(res.body.fieldErrors.password).toBeDefined();
  });

  it("registers, sets an httpOnly cookie, and recognises the session", async () => {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/register").send(creds).expect(201);
    expect(res.headers["set-cookie"][0]).toMatch(/HttpOnly/i);
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.email).toBe(creds.email);
  });

  it("refuses duplicate emails and wrong passwords", async () => {
    await signUp();
    await request(app).post("/api/auth/register").send(creds).expect(409);
    await request(app).post("/api/auth/login").send({ ...creds, password: "wrong-password" }).expect(401);
  });

  it("blocks anonymous access to tasks", async () => {
    await request(app).get("/api/tasks").expect(401);
  });
});

describe("tasks", () => {
  it("creates, updates, lists and deletes", async () => {
    const agent = await signUp();
    const created = await agent.post("/api/tasks").send({ title: "Ship it" }).expect(201);
    expect(created.body.status).toBe("TODO");

    await agent.patch(`/api/tasks/${created.body.id}`).send({ status: "DONE" }).expect(200);
    const list = await agent.get("/api/tasks").expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].status).toBe("DONE");

    await agent.delete(`/api/tasks/${created.body.id}`).expect(204);
    expect((await agent.get("/api/tasks")).body).toHaveLength(0);
  });

  it("never exposes or modifies another user's tasks", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const task = (await ada.post("/api/tasks").send({ title: "Private" }).expect(201)).body;

    expect((await bob.get("/api/tasks")).body).toHaveLength(0);
    await bob.patch(`/api/tasks/${task.id}`).send({ status: "DONE" }).expect(404);
    await bob.delete(`/api/tasks/${task.id}`).expect(404);
  });
});
