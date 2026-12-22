import type { Task } from "./api";

/** Every word typed must appear somewhere in the title, details, labels or checklist items (case-insensitive). */
export function matches(task: Task, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [task.title, task.description, ...task.labels, ...task.subtasks.map((s) => s.title)].join("\n").toLowerCase();
  return words.every((w) => haystack.includes(w));
}
