export type Theme = "light" | "dark";
const KEY = "taskboard-theme";

function preferred(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // storage can be blocked (private mode); fall through to the OS setting
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Run once before React renders: saved choice first, otherwise follow the operating system. */
export function initTheme() {
  document.documentElement.dataset.theme = preferred();
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // not persisted, still applied for this visit
  }
}
