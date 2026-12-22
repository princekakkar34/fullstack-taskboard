import { describe, expect, it } from "vitest";
import { dueState, formatDue, todayISO } from "./dates";

describe("dates", () => {
  it("formats today in local time as YYYY-MM-DD", () => {
    expect(todayISO(new Date(2026, 11, 5, 23, 59))).toBe("2026-12-05");
  });
  it("labels overdue, today and upcoming; Done tasks are never flagged", () => {
    expect(dueState("2026-12-04", "TODO", "2026-12-05")).toBe("overdue");
    expect(dueState("2026-12-05", "IN_PROGRESS", "2026-12-05")).toBe("today");
    expect(dueState("2026-12-06", "TODO", "2026-12-05")).toBe("upcoming");
    expect(dueState("2020-01-01", "DONE", "2026-12-05")).toBeNull();
    expect(dueState(null, "TODO", "2026-12-05")).toBeNull();
  });
  it("shows the year only when it isn't this year", () => {
    expect(formatDue("2026-12-31", "en-GB", "2026-06-01")).toBe("31 Dec");
    expect(formatDue("2027-01-02", "en-GB", "2026-06-01")).toBe("2 Jan 2027");
  });
});
