"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

export type ThemePreference = "light" | "dark" | "system";

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: "light" | "dark";
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: "system",
  resolved: "light",
  setPreference: () => {},
});

const STORAGE_KEY = "miracol-theme";

function applyTheme(pref: ThemePreference): "light" | "dark" {
  const prefersDark =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const resolved = pref === "system" ? (prefersDark ? "dark" : "light") : pref;
  document.documentElement.setAttribute("data-theme", resolved);
  document.documentElement.classList.toggle("dark", resolved === "dark");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", resolved === "dark" ? "#000000" : "#f2f2f7");
  }
  return resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>("system");
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  useEffect(() => {
    const saved = (localStorage.getItem(STORAGE_KEY) as ThemePreference | null) || "system";
    const valid: ThemePreference =
      saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
    setPreferenceState(valid);
    setResolved(applyTheme(valid));

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      const current = (localStorage.getItem(STORAGE_KEY) as ThemePreference | null) || "system";
      if (current === "system") {
        setResolved(applyTheme("system"));
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  function setPreference(pref: ThemePreference) {
    setPreferenceState(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // Ignore storage restrictions
    }
    setResolved(applyTheme(pref));
  }

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeSegmentedToggle() {
  const { preference, setPreference } = useTheme();
  const options: { key: ThemePreference; label: string; Icon: typeof Sun }[] = [
    { key: "light", label: "Light", Icon: Sun },
    { key: "system", label: "Auto", Icon: Monitor },
    { key: "dark", label: "Dark", Icon: Moon },
  ];

  return (
    <div
      role="group"
      aria-label="Appearance theme"
      className="grid grid-cols-3 gap-0.5 p-0.5 rounded-full"
      style={{ backgroundColor: "var(--surface-2)" }}
    >
      {options.map(({ key, label, Icon }) => {
        const active = preference === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => setPreference(key)}
            aria-pressed={active}
            className="h-7 px-2 rounded-full text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition"
            style={
              active
                ? {
                    backgroundColor: "var(--surface)",
                    color: "var(--label)",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
                  }
                : {
                    color: "var(--label-2)",
                  }
            }
          >
            <Icon className="h-3 w-3 shrink-0" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ThemeIconButton() {
  const { resolved, setPreference } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setPreference(resolved === "dark" ? "light" : "dark")}
      aria-label={`Switch to ${resolved === "dark" ? "light" : "dark"} mode`}
      title={`Switch to ${resolved === "dark" ? "light" : "dark"} mode`}
      className="h-9 w-9 rounded-full bg-[var(--surface)] text-[var(--label-2)] hover:text-[var(--label)] flex items-center justify-center cursor-pointer transition active:scale-95"
      style={{ boxShadow: "var(--shadow-card)" }}
    >
      {resolved === "dark" ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </button>
  );
}
