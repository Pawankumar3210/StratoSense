import { Menu, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useApiStatusContext } from "@/contexts/ApiStatusContext";
import { useTheme } from "@/contexts/ThemeContext";
import { NAV_ITEMS } from "./navigation";

function ApiPill() {
  const { status } = useApiStatusContext();
  const map = {
    checking: { dot: "bg-muted", text: "Checking API" },
    offline: { dot: "bg-bad", text: "API offline" },
    online: { dot: "bg-ok", text: "API online" },
  } as const;
  const { dot, text } = map[status.state];
  return (
    <span className="ss-badge gap-2 !py-1.5 !pl-2.5 !pr-3" role="status">
      <span className="relative flex h-2 w-2" aria-hidden>
        <span className={`absolute inset-0 rounded-full ${dot} ${status.state === "online" ? "ss-pulse" : ""}`} />
      </span>
      {text}
    </span>
  );
}

function UtcClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <span className="ss-mono hidden items-center gap-2 text-[10px] tracking-[0.12em] text-dim sm:flex">
      <span className="h-1 w-1 rounded-full bg-accent" aria-hidden />
      {now.toISOString().slice(11, 19)} UTC
    </span>
  );
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const current = NAV_ITEMS.find((item) => (item.path === "/" ? pathname === "/" : pathname.startsWith(item.path)));
  const next = theme === "dark" ? "light" : "dark";

  return (
    <header className="ss-topbar sticky top-0 z-20 flex h-20 shrink-0 items-center justify-between gap-4 border-b border-line px-4 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          aria-label="Open navigation"
          className="rounded-lg border border-line p-2 text-muted transition-colors hover:bg-active hover:text-ink lg:hidden"
          onClick={onMenu}
        >
          <Menu size={18} />
        </button>
        <div className="min-w-0">
          <div className="ss-mono hidden text-[9px] uppercase tracking-[0.2em] text-dim sm:block">Mission control /</div>
          <div className="mt-1 flex items-center gap-2.5">
            <span className="ss-marker !relative !h-1.5 !w-1.5" aria-hidden />
            <span className="truncate text-sm font-medium tracking-tight">{current?.label ?? "StratoSense"}</span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <UtcClock />
        <ApiPill />
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${next} theme`}
          className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-[rgb(255_255_255/0.025)] text-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
