"use client";
import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
export type Theme = "system" | "light" | "dark";
const Context = createContext<{
  theme: Theme;
  setTheme: (theme: Theme) => void;
}>({ theme: "system", setTheme: () => {} });
export const themeScript = `(function(){try{var t=localStorage.getItem('checked-chain-theme');if(t!=='light'&&t!=='dark')t='system';document.documentElement.dataset.theme=t==='system'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):t;}catch(e){document.documentElement.dataset.theme=matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light';}})();`;
let memoryTheme: Theme | null = null;
function readTheme(): Theme {
  if (memoryTheme) return memoryTheme;
  try {
    const saved = localStorage.getItem("checked-chain-theme");
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("checked-theme-change", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("checked-theme-change", listener);
  };
}
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore<Theme>(
    subscribe,
    readTheme,
    () => "system",
  );
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      document.documentElement.dataset.theme =
        theme === "system" ? (media.matches ? "dark" : "light") : theme;
    }
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
  return (
    <Context
      value={{
        theme,
        setTheme(next) {
          memoryTheme = next;
          try {
            localStorage.setItem("checked-chain-theme", next);
          } catch {
            /* Storage is optional. */
          }
          window.dispatchEvent(new Event("checked-theme-change"));
        },
      }}
    >
      {children}
    </Context>
  );
}
export function ThemeSelect() {
  const { theme, setTheme } = useContext(Context);
  return (
    <label className="theme-control">
      <span>Appearance</span>
      <select
        aria-label="Appearance"
        value={theme}
        onChange={(event) => setTheme(event.target.value as Theme)}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
