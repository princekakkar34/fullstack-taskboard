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

describe("labels", () => {
  it("normalises labels: trims, lower-cases, de-duplicates", async () => {
    const agent = await signUp();
    const res = await agent.post("/api/tasks").send({ title: "Tag me", labels: ["Bug ", "bug", "URGENT"] }).expect(201);
    expect(res.body.labels).toEqual(["bug", "urgent"]);
    const edited = await agent.patch(`/api/tasks/${res.body.id}`).send({ labels: ["docs"] }).expect(200);
    expect(edited.body.labels).toEqual(["docs"]);
  });

  it("rejects more than five labels", async () => {
    const agent = await signUp();
    const labels = ["a", "b", "c", "d", "e", "f"];
    await agent.post("/api/tasks").send({ title: "Too many", labels }).expect(400);
  });

  it("edits title and description in place", async () => {
    const agent = await signUp();
    const { body } = await agent.post("/api/tasks").send({ title: "Old" }).expect(201);
    const edited = await agent.patch(`/api/tasks/${body.id}`).send({ title: "New", description: "More detail" }).expect(200);
    expect(edited.body).toMatchObject({ title: "New", description: "More detail" });
  });
});

describe("checklist", () => {
  it("adds, ticks, lists and removes items; deleting the task removes them", async () => {
    const agent = await signUp();
    const task = (await agent.post("/api/tasks").send({ title: "Release" }).expect(201)).body;

    const item = (await agent.post(`/api/tasks/${task.id}/subtasks`).send({ title: "Write changelog" }).expect(201)).body;
    expect(item.done).toBe(false);
    await agent.patch(`/api/tasks/${task.id}/subtasks/${item.id}`).send({ done: true }).expect(200);

    const list = (await agent.get("/api/tasks").expect(200)).body;
    expect(list[0].subtasks).toEqual([expect.objectContaining({ title: "Write changelog", done: true })]);

    await agent.delete(`/api/tasks/${task.id}/subtasks/${item.id}`).expect(204);
    expect((await agent.get("/api/tasks")).body[0].subtasks).toHaveLength(0);

    await agent.post(`/api/tasks/${task.id}/subtasks`).send({ title: "Again" }).expect(201);
    await agent.delete(`/api/tasks/${task.id}`).expect(204);
    expect(await prisma.subtask.count()).toBe(0);
  });

  it("validates items and keeps them private to the owner", async () => {
    const ada = await signUp("ada@example.com");
    const bob = await signUp("bob@example.com");
    const task = (await ada.post("/api/tasks").send({ title: "Private" }).expect(201)).body;
    await ada.post(`/api/tasks/${task.id}/subtasks`).send({ title: "  " }).expect(400);
    const item = (await ada.post(`/api/tasks/${task.id}/subtasks`).send({ title: "Secret step" }).expect(201)).body;

    await bob.post(`/api/tasks/${task.id}/subtasks`).send({ title: "Intruder" }).expect(404);
    await bob.patch(`/api/tasks/${task.id}/subtasks/${item.id}`).send({ done: true }).expect(404);
    await bob.delete(`/api/tasks/${task.id}/subtasks/${item.id}`).expect(404);
  });
});
