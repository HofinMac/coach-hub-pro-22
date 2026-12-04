/**
 * App look: "studio" (light, elegant) and "iron" (dark, industrial). "auto" follows the
 * phone's light/dark mode, so the app turns to Iron at night when the phone does.
 * Iron also sets the `dark` class, so existing `dark:` styles keep working.
 */
import { useEffect, useState } from "react";

export type AppTheme = "studio" | "iron" | "auto";
type ResolvedTheme = Exclude<AppTheme, "auto">;

const STORAGE_KEY = "coach-hub-theme";
const THEME_COLOR: Record<ResolvedTheme, string> = { studio: "#F3F0E9", iron: "#121314" };
const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

export function getStoredTheme(): AppTheme {
  let stored: string | null = null;
  try { stored = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  // Values saved before the redesign: light / dark / system.
  if (stored === "studio" || stored === "light") return "studio";
  if (stored === "iron" || stored === "dark") return "iron";
  return "auto";
}

export const resolveTheme = (theme: AppTheme): ResolvedTheme =>
  theme === "auto" ? (darkQuery().matches ? "iron" : "studio") : theme;

export function applyTheme(theme: AppTheme) {
  const resolved = resolveTheme(theme);
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.classList.toggle("dark", resolved === "iron");
  root.style.colorScheme = resolved === "iron" ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLOR[resolved]);
}

/** Applies the saved theme and keeps "auto" in step with the phone. Call once at startup. */
export function initTheme() {
  applyTheme(getStoredTheme());
  darkQuery().addEventListener("change", () => {
    if (getStoredTheme() === "auto") applyTheme("auto");
  });
}

export function useAppTheme() {
  const [theme, setThemeState] = useState<AppTheme>(getStoredTheme);
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, theme); } catch { /* storage unavailable */ }
    applyTheme(theme);
  }, [theme]);
  return [theme, setThemeState] as const;
}

/** The look currently on screen ("auto" already resolved); follows changes live. */
export function useResolvedTheme(): ResolvedTheme {
  const read = () => (document.documentElement.dataset.theme === "iron" ? "iron" : "studio");
  const [resolved, setResolved] = useState<ResolvedTheme>(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setResolved(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return resolved;
}
