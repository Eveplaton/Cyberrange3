import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import "./theme.css";

const key = "cyberrange.theme";
export function ThemeToggle() {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  function apply(next: boolean) {
    document.documentElement.dataset.theme = next ? "dark" : "light";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", next ? "#000000" : "#087c5e");
    setDark(next);
  }
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === key || e.key === null) apply(e.newValue === "dark");
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const label = dark ? "浅色模式" : "深色模式";
  return (
    <button
      type="button"
      className="theme-toggle"
      title={"切换到" + label}
      aria-label={"切换到" + label}
      onClick={() => {
        apply(!dark);
        try {
          localStorage.setItem(key, dark ? "light" : "dark");
        } catch {}
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
      <span>{label}</span>
    </button>
  );
}
