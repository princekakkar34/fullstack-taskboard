import { describe, expect, it } from "vitest";
import type { Task } from "./api";
import { matches } from "./search";

const task: Task = {
  id: "1", title: "Plan launch", description: "Press kit", status: "TODO", labels: ["marketing"], position: 0,
  dueDate: null, createdAt: "2026-01-01", subtasks: [{ id: "s", title: "Book venue", done: false }],
};

describe("matches", () => {
  it("matches title, details, labels and checklist items, ignoring case", () => {
    for (const q of ["launch", "PRESS", "market", "venue"]) expect(matches(task, q)).toBe(true);
  });
  it("requires every word, in any order", () => {
    expect(matches(task, "venue launch")).toBe(true);
    expect(matches(task, "launch zebra")).toBe(false);
  });
  it("an empty query matches everything", () => {
    expect(matches(task, "   ")).toBe(true);
  });
});
