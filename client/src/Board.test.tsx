import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "./api";
import Board from "./Board";

type Call = { method: string; url: string; body?: any };
let tasks: Task[];
let calls: Call[];

const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

beforeEach(() => {
  tasks = [
    {
      id: "t1",
      title: "Write the README",
      description: "",
      status: "TODO",
      labels: ["docs", "urgent"],
      createdAt: "2026-01-01",
      subtasks: [
        { id: "s1", title: "Outline", done: true },
        { id: "s2", title: "Draft", done: false },
      ],
    },
  ];
  calls = [];
  // A tiny in-memory API so the real components, hooks and cache run end to end.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });

    if (url === "/api/tasks" && method === "GET") return reply(tasks);
    if (/^\/api\/tasks\/\w+\/subtasks$/.test(url) && method === "POST") {
      const item = { id: "s3", title: body.title, done: false };
      tasks[0].subtasks.push(item);
      return reply(item, 201);
    }
    const sub = url.match(/^\/api\/tasks\/\w+\/subtasks\/(\w+)$/);
    if (sub && method === "PATCH") {
      Object.assign(tasks[0].subtasks.find((s) => s.id === sub[1])!, body);
      return reply({});
    }
    if (/^\/api\/tasks\/\w+$/.test(url) && method === "PATCH") {
      Object.assign(tasks[0], body);
      return reply(tasks[0]);
    }
    return reply({ error: "unhandled" }, 500);
  });
});
afterEach(() => vi.restoreAllMocks());

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Board />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("Board", () => {
  it("shows labels and checklist progress", async () => {
    setup();
    expect(await screen.findByText("Write the README")).toBeInTheDocument();
    expect(screen.getByText("docs")).toBeInTheDocument();
    expect(screen.getByText("urgent")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checklist 1/2" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "1");
  });

  it("edits a task in place and saves the normalised labels", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Edit Write the README" }));
    await user.clear(screen.getByLabelText("Edit title"));
    await user.type(screen.getByLabelText("Edit title"), "Ship the README");
    await user.clear(screen.getByLabelText("Edit labels (comma-separated)"));
    await user.type(screen.getByLabelText("Edit labels (comma-separated)"), "Docs, release ,docs");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Ship the README" })).toBeInTheDocument();
    const patch = calls.find((c) => c.method === "PATCH" && c.url === "/api/tasks/t1");
    expect(patch?.body).toEqual({ title: "Ship the README", description: "", labels: ["docs", "release"] });
  });

  it("explains label limits instead of saving", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Edit Write the README" }));
    await user.clear(screen.getByLabelText("Edit labels (comma-separated)"));
    await user.type(screen.getByLabelText("Edit labels (comma-separated)"), "a,b,c,d,e,f");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/Up to 5 labels/)).toBeInTheDocument();
    expect(calls.some((c) => c.method === "PATCH")).toBe(false);
  });

  it("ticks a checklist item (optimistically) and tells the server", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Checklist 1/2" }));
    await user.click(screen.getByRole("checkbox", { name: "Draft" }));

    expect(screen.getByRole("checkbox", { name: "Draft" })).toBeChecked();
    await waitFor(() =>
      expect(calls).toContainEqual({ method: "PATCH", url: "/api/tasks/t1/subtasks/s2", body: { done: true } }),
    );
    expect(await screen.findByRole("button", { name: "Checklist 2/2" })).toBeInTheDocument();
  });

  it("adds a checklist item and rejects an empty one", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Checklist 1/2" }));
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(await screen.findByText("Write the item")).toBeInTheDocument();

    await user.type(screen.getByLabelText("New checklist item"), "Review");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    expect(await screen.findByText("Review")).toBeInTheDocument();
    expect(calls).toContainEqual({ method: "POST", url: "/api/tasks/t1/subtasks", body: { title: "Review" } });
  });
});
