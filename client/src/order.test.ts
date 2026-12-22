import { describe, expect, it } from "vitest";
import { insertAt } from "../../shared/order";
import type { Task } from "./api";
import { applyMove, columnOf, resolveDrop } from "./order";

const t = (id: string, status: Task["status"], position: number): Task => ({
  id, title: id, description: "", status, labels: [], position, dueDate: null, subtasks: [], createdAt: `2026-01-0${position + 1}`,
});
const board = [t("a", "TODO", 0), t("b", "TODO", 1), t("c", "TODO", 2), t("x", "DONE", 0)];
const ids = (tasks: Task[], status: Task["status"]) => columnOf(tasks, status).map((x) => x.id);

describe("insertAt", () => {
  it("inserts and clamps", () => {
    expect(insertAt(["a", "b"], "z", 1)).toEqual(["a", "z", "b"]);
    expect(insertAt(["a", "b"], "z", 99)).toEqual(["a", "b", "z"]);
    expect(insertAt(["a", "b"], "z", -5)).toEqual(["z", "a", "b"]);
  });
});

describe("applyMove", () => {
  it("reorders within a column", () => {
    expect(ids(applyMove(board, "c", "TODO", 0), "TODO")).toEqual(["c", "a", "b"]);
    expect(ids(applyMove(board, "a", "TODO", 2), "TODO")).toEqual(["b", "c", "a"]);
  });
  it("moves to another column at a position", () => {
    const next = applyMove(board, "b", "DONE", 0);
    expect(ids(next, "DONE")).toEqual(["b", "x"]);
    expect(ids(next, "TODO")).toEqual(["a", "c"]);
    expect(next.find((x) => x.id === "b")?.status).toBe("DONE");
  });
  it("ignores unknown ids and doesn't mutate its input", () => {
    expect(applyMove(board, "nope", "TODO", 0)).toBe(board);
    applyMove(board, "c", "TODO", 0);
    expect(ids(board, "TODO")).toEqual(["a", "b", "c"]);
  });
});

describe("resolveDrop", () => {
  it("same column: takes the slot of the card it was dropped on", () => {
    expect(resolveDrop(board, "c", "a", false)).toEqual({ status: "TODO", index: 0 });
    expect(resolveDrop(board, "a", "c", true)).toEqual({ status: "TODO", index: 2 });
  });
  it("does nothing when dropped on itself or on nothing known", () => {
    expect(resolveDrop(board, "a", "a", false)).toBeNull();
    expect(resolveDrop(board, "a", "???", false)).toBeNull();
  });
  it("other column: before the card, or after it when dropped on its lower half", () => {
    expect(resolveDrop(board, "a", "x", false)).toEqual({ status: "DONE", index: 0 });
    expect(resolveDrop(board, "a", "x", true)).toEqual({ status: "DONE", index: 1 });
  });
  it("dropped on a column itself: goes to the bottom", () => {
    expect(resolveDrop(board, "a", "DONE", false)).toEqual({ status: "DONE", index: 1 });
    expect(resolveDrop(board, "a", "IN_PROGRESS", false)).toEqual({ status: "IN_PROGRESS", index: 0 });
    expect(resolveDrop(board, "a", "TODO", false)).toEqual({ status: "TODO", index: 2 });
  });
});
