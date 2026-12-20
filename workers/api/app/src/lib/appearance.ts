// Mode (System, Light, Dark) and Theme (Normal, Arcade), kept in localStorage and put on <html>, and in the `spectral-look` cookie (T-0194)
// so that the server paints the first frame in them (workers/api/src/look.ts). The cookie holds only these two words, is no secret and no
// sign-in signal, and is written from here, so it is not HttpOnly. An external store for
// useSyncExternalStore (FDN-027: no effect subscribes to anything). Every storage call tolerates refusal: a browser may refuse
// localStorage (private windows, a blocked setting), and the choice then lasts for the page only.
import { useSyncExternalStore } from "react";

export type Mode = "system" | "light" | "dark";
export type Theme = "normal" | "arcade";

const MODE_KEY = "spectral-mode";
const THEME_KEY = "spectral-theme";

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key);
    return allowed.find((a) => a === value) ?? fallback;
  } catch {
    return fallback;
  }
}
function keep(key: string, value: string, fallback: string) {
  try {
    if (value === fallback) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Refused: the choice holds until the page is closed.
  }
}

const LOOK_COOKIE = "spectral-look";
function writeCookie() {
  const none = mode === "system" && theme === "normal";
  try {
    document.cookie = `${LOOK_COOKIE}=${none ? "" : `${mode}.${theme}`}; Path=/; SameSite=Lax; Secure; Max-Age=${none ? 0 : 31536000}`;
  } catch {
    // Refused: the first paint follows the device.
  }
}

const dark = matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();
let mode: Mode = stored(MODE_KEY, ["system", "light", "dark"], "system");
let theme: Theme = stored(THEME_KEY, ["normal", "arcade"], "normal");

function apply() {
  const root = document.documentElement;
  root.classList.toggle("dark", mode === "dark" || (mode === "system" && dark.matches));
  // The attribute is always there, so that a rule can name either theme.
  root.dataset.theme = theme;
  root.dataset.mode = mode;
  for (const listener of listeners) listener();
}
// System follows the device, live.
dark.addEventListener("change", apply);
apply();
// A choice stored before the cookie existed gets its cookie here, on the first load.
writeCookie();

export function setMode(next: Mode) {
  mode = next;
  keep(MODE_KEY, next, "system");
  writeCookie();
  apply();
}
export function setTheme(next: Theme) {
  theme = next;
  keep(THEME_KEY, next, "normal");
  writeCookie();
  apply();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useMode = () => useSyncExternalStore(subscribe, () => mode);
export const useTheme = () => useSyncExternalStore(subscribe, () => theme);
