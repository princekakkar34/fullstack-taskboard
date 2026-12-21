import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "./api";
import Board from "./Board";
import { applyMove } from "./order";

type Call = { method: string; url: string; body?: any };
let tasks: Task[];
let calls: Call[];

const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const base = { description: "", labels: [], subtasks: [], dueDate: null };

beforeEach(() => {
  tasks = [
    {
      ...base,
      id: "t1",
      title: "Write the README",
      status: "TODO",
      position: 0,
      labels: ["docs", "urgent"],
      dueDate: "2020-01-01", // long past, so always overdue
      createdAt: "2026-01-01",
      subtasks: [
        { id: "s1", title: "Outline", done: true },
        { id: "s2", title: "Draft", done: false },
      ],
    },
    { ...base, id: "t2", title: "Write tests", status: "TODO", position: 1, createdAt: "2026-01-02" },
    { ...base, id: "t3", title: "Ship it", status: "DONE", position: 0, dueDate: "2020-01-01", createdAt: "2026-01-03" },
  ];
  calls = [];
  // A tiny in-memory API so the real components, hooks and cache run end to end.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, body });
    const task = (id: string) => tasks.find((t) => t.id === id)!;

    if (url === "/api/tasks" && method === "GET") return reply(tasks);
    let m = url.match(/^\/api\/tasks\/(\w+)\/move$/);
    if (m && method === "PATCH") {
      tasks = applyMove(tasks, m[1], body.status, body.index);
      return new Response(null, { status: 204 });
    }
    m = url.match(/^\/api\/tasks\/(\w+)\/subtasks$/);
    if (m && method === "POST") {
      const item = { id: "s3", title: body.title, done: false };
      task(m[1]).subtasks.push(item);
      return reply(item, 201);
    }
    m = url.match(/^\/api\/tasks\/(\w+)\/subtasks\/(\w+)$/);
    if (m && method === "PATCH") {
      Object.assign(task(m[1]).subtasks.find((s) => s.id === m![2])!, body);
      return reply({});
    }
    m = url.match(/^\/api\/tasks\/(\w+)$/);
    if (m && method === "PATCH") {
      Object.assign(task(m[1]), body);
      return reply(task(m[1]));
    }
    return reply({ error: `unhandled ${method} ${url}` }, 500);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Board />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const titlesIn = (column: string) =>
  within(screen.getByRole("region", { name: column }))
    .getAllByRole("heading", { level: 3 })
    .map((h) => h.textContent);

describe("Board", () => {
  it("shows labels, checklist progress and an overdue due date", async () => {
    setup();
    expect(await screen.findByText("Write the README")).toBeInTheDocument();
    expect(screen.getByText("docs")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checklist 1/2" })).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("value", "1");
    expect(screen.getByText(/overdue/)).toBeInTheDocument(); // "Ship it" is Done, so only one is flagged
  });

  it("edits a task in place, including its due date", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Edit Write the README" }));
    await user.clear(screen.getByLabelText("Edit title"));
    await user.type(screen.getByLabelText("Edit title"), "Ship the README");
    await user.clear(screen.getByLabelText("Edit labels (comma-separated)"));
    await user.type(screen.getByLabelText("Edit labels (comma-separated)"), "Docs, release ,docs");
    await user.clear(screen.getByLabelText("Edit due date"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Ship the README" })).toBeInTheDocument();
    const patch = calls.find((c) => c.method === "PATCH" && c.url === "/api/tasks/t1");
    expect(patch?.body).toEqual({ title: "Ship the README", description: "", labels: ["docs", "release"], dueDate: null });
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

describe("ordering", () => {
  it("moves a card down within its column", async () => {
    const user = setup();
    await screen.findByText("Write the README");
    expect(screen.getByRole("button", { name: "Move Write the README up" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Move Write the README down" }));

    await waitFor(() => expect(titlesIn("To do")).toEqual(["Write tests", "Write the README"]));
    expect(calls).toContainEqual({ method: "PATCH", url: "/api/tasks/t1/move", body: { status: "TODO", index: 1 } });
  });

  it("the Status menu sends a card to the bottom of another column", async () => {
    const user = setup();
    await user.selectOptions(await screen.findByLabelText("Status for Write tests"), "DONE");

    await waitFor(() => expect(titlesIn("Done")).toEqual(["Ship it", "Write tests"]));
    expect(calls).toContainEqual({ method: "PATCH", url: "/api/tasks/t2/move", body: { status: "DONE", index: 1 } });
  });
});

describe("search", () => {
  it("filters across titles, labels and checklist items, and keeps the query in the URL", async () => {
    const user = setup();
    await screen.findByText("Write the README");
    await user.type(screen.getByRole("searchbox", { name: "Search tasks" }), "draft"); // a checklist item of t1

    expect(await screen.findByText("1 of 3 tasks")).toBeInTheDocument();
    expect(screen.getByText("Write the README")).toBeInTheDocument();
    expect(screen.queryByText("Write tests")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?q=draft");
    // reordering a filtered list would be ambiguous, so it's switched off
    expect(screen.getByRole("button", { name: "Move Write the README down" })).toBeDisabled();

    await user.clear(screen.getByRole("searchbox", { name: "Search tasks" }));
    expect(await screen.findByText("Write tests")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("says when nothing matches", async () => {
    const user = setup();
    await screen.findByText("Write the README");
    await user.type(screen.getByRole("searchbox", { name: "Search tasks" }), "zebra");
    expect(await screen.findByText("No tasks match “zebra”.")).toBeInTheDocument();
  });
});
