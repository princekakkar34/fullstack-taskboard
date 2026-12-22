import type { Status } from "../../shared/schemas";

/** Today as "YYYY-MM-DD" in the viewer's own time zone. */
export function todayISO(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** "31 Dec" this year, "31 Dec 2027" otherwise (format follows the viewer's locale). */
export function formatDue(iso: string, locale?: string, today = todayISO()) {
  const [y, m, d] = iso.split("-").map(Number);
  const sameYear = y === Number(today.slice(0, 4));
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(
    new Date(y, m - 1, d),
  );
}

export type DueState = "overdue" | "today" | "upcoming";

/** Done tasks are never overdue. ISO dates compare correctly as plain strings. */
export function dueState(iso: string | null, status: Status, today = todayISO()): DueState | null {
  if (!iso || status === "DONE") return null;
  return iso < today ? "overdue" : iso === today ? "today" : "upcoming";
}
