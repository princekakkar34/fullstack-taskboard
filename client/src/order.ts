import { insertAt } from "../../shared/order";
import type { Status } from "../../shared/schemas";
import type { Task } from "./api";

export const STATUSES: Status[] = ["TODO", "IN_PROGRESS", "DONE"];

/** Column order: by position, then by age for ties (matches the server's ORDER BY). */
export const byPosition = (a: Task, b: Task) => a.position - b.position || a.createdAt.localeCompare(b.createdAt);
export const columnOf = (tasks: Task[], status: Status) => tasks.filter((t) => t.status === status).sort(byPosition);

/** What the board looks like right after moving `id` to `status` at `index`. Mirrors PATCH /tasks/:id/move. */
export function applyMove(tasks: Task[], id: string, status: Status, index: number): Task[] {
  if (!tasks.some((t) => t.id === id)) return tasks;
  const target = columnOf(tasks, status).map((t) => t.id).filter((x) => x !== id);
  const positions = new Map(insertAt(target, id, index).map((tid, i) => [tid, i]));
  return tasks.map((t) => {
    const position = positions.get(t.id);
    if (position === undefined) return t;
    return t.id === id ? { ...t, status, position } : { ...t, position };
  });
}

/**
 * Turn "card X was dropped over Y" into a destination. Y is either another card or a column's id.
 * Same column: the card takes Y's slot. Other column: it goes before Y, or after it if dropped on its lower half.
 * Returns null when nothing would change.
 */
export function resolveDrop(tasks: Task[], activeId: string, overId: string, below: boolean): { status: Status; index: number } | null {
  const active = tasks.find((t) => t.id === activeId);
  if (!active) return null;
  const over = tasks.find((t) => t.id === overId);
  if (!over) {
    if (!STATUSES.includes(overId as Status)) return null;
    const status = overId as Status;
    return { status, index: columnOf(tasks, status).filter((t) => t.id !== activeId).length };
  }
  if (over.id === active.id) return null;
  const overIndex = columnOf(tasks, over.status).findIndex((t) => t.id === over.id);
  if (over.status === active.status) return { status: active.status, index: overIndex };
  return { status: over.status, index: overIndex + (below ? 1 : 0) };
}
