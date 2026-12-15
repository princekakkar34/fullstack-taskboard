import { beforeEach, describe, expect, it } from "vitest";
import { currentTheme, initTheme, setTheme } from "./theme";

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
});

describe("theme", () => {
  it("defaults to light when nothing is saved and the OS has no preference", () => {
    initTheme();
    expect(currentTheme()).toBe("light");
  });

  it("applies and remembers the user's choice", () => {
    setTheme("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    delete document.documentElement.dataset.theme;
    initTheme(); // simulates the next visit
    expect(currentTheme()).toBe("dark");
  });
});
