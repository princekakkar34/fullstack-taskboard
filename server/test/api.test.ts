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

    await agent.patch(`/api/tasks/${created.body.id}/move`).send({ status: "DONE", index: 0 }).expect(204);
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
    await bob.patch(`/api/tasks/${task.id}`).send({ title: "Hijacked" }).expect(404);
    await bob.patch(`/api/tasks/${task.id}/move`).send({ status: "DONE", index: 0 }).expect(404);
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

describe("due dates", () => {
  it("stores and returns YYYY-MM-DD, and can clear it", async () => {
    const agent = await signUp();
    const task = (await agent.post("/api/tasks").send({ title: "Pay rent", dueDate: "2026-12-31" }).expect(201)).body;
    expect(task.dueDate).toBe("2026-12-31");
    expect((await agent.get("/api/tasks")).body[0].dueDate).toBe("2026-12-31");

    const moved = await agent.patch(`/api/tasks/${task.id}`).send({ dueDate: "2027-01-15" }).expect(200);
    expect(moved.body.dueDate).toBe("2027-01-15");
    const cleared = await agent.patch(`/api/tasks/${task.id}`).send({ dueDate: null }).expect(200);
    expect(cleared.body.dueDate).toBeNull();
  });

  it("defaults to no due date and rejects impossible dates", async () => {
    const agent = await signUp();
    expect((await agent.post("/api/tasks").send({ title: "Whenever" }).expect(201)).body.dueDate).toBeNull();
    await agent.post("/api/tasks").send({ title: "Bad", dueDate: "2026-02-30" }).expect(400);
    await agent.post("/api/tasks").send({ title: "Bad", dueDate: "tomorrow" }).expect(400);
  });
});

describe("ordering", () => {
  const titles = async (agent: ReturnType<typeof request.agent>, status: string) =>
    (await agent.get("/api/tasks")).body.filter((t: { status: string }) => t.status === status).map((t: { title: string }) => t.title);

  async function threeTasks() {
    const agent = await signUp();
    const ids: Record<string, string> = {};
    for (const title of ["A", "B", "C"]) ids[title] = (await agent.post("/api/tasks").send({ title }).expect(201)).body.id;
    return { agent, ids };
  }

  it("puts new tasks at the bottom of To do", async () => {
    const { agent } = await threeTasks();
    expect(await titles(agent, "TODO")).toEqual(["A", "B", "C"]);
  });

  it("reorders within a column", async () => {
    const { agent, ids } = await threeTasks();
    await agent.patch(`/api/tasks/${ids.C}/move`).send({ status: "TODO", index: 0 }).expect(204);
    expect(await titles(agent, "TODO")).toEqual(["C", "A", "B"]);
    await agent.patch(`/api/tasks/${ids.A}/move`).send({ status: "TODO", index: 2 }).expect(204);
    expect(await titles(agent, "TODO")).toEqual(["C", "B", "A"]);
  });

  it("moves between columns at a chosen position", async () => {
    const { agent, ids } = await threeTasks();
    await agent.patch(`/api/tasks/${ids.A}/move`).send({ status: "DONE", index: 0 }).expect(204);
    await agent.patch(`/api/tasks/${ids.B}/move`).send({ status: "DONE", index: 0 }).expect(204);
    expect(await titles(agent, "DONE")).toEqual(["B", "A"]);
    expect(await titles(agent, "TODO")).toEqual(["C"]);
    // an index past the end just means "bottom"
    await agent.patch(`/api/tasks/${ids.C}/move`).send({ status: "DONE", index: 500 }).expect(204);
    expect(await titles(agent, "DONE")).toEqual(["B", "A", "C"]);
  });

  it("validates input and only moves your own tasks", async () => {
    const { agent, ids } = await threeTasks();
    const bob = await signUp("bob@example.com");
    await agent.patch(`/api/tasks/${ids.A}/move`).send({ status: "TODO", index: -1 }).expect(400);
    await agent.patch(`/api/tasks/${ids.A}/move`).send({ status: "NOPE", index: 0 }).expect(400);
    await bob.patch(`/api/tasks/${ids.A}/move`).send({ status: "DONE", index: 0 }).expect(404);
    await agent.patch("/api/tasks/does-not-exist/move").send({ status: "DONE", index: 0 }).expect(404);
  });
});
