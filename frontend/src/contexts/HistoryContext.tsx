import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

/** Metadata only: images never enter browser storage. History lives for the browser session. */
export interface HistoryItem {
  analysis_id: string;
  filename: string;
  created_at: string;
  cloud_percent: number;
  model_version: string;
  status: "completed" | "expired";
}

export const HISTORY_KEY = "stratosense-history";
export const HISTORY_LIMIT = 10;

interface Value {
  items: HistoryItem[];
  add: (item: Omit<HistoryItem, "status">) => void;
  markExpired: (id: string) => void;
  clear: () => void;
}

const HistoryContext = createContext<Value | null>(null);

function read(): HistoryItem[] {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.slice(0, HISTORY_LIMIT) : [];
  } catch {
    return [];
  }
}

export function HistoryProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<HistoryItem[]>(read);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(HISTORY_KEY, JSON.stringify(items));
    } catch {
      /* storage unavailable: history simply won't persist across reloads */
    }
  }, [items]);

  const add = useCallback((item: Omit<HistoryItem, "status">) => {
    setItems((prev) =>
      [{ ...item, status: "completed" as const }, ...prev.filter((p) => p.analysis_id !== item.analysis_id)].slice(
        0,
        HISTORY_LIMIT,
      ),
    );
  }, []);
  const markExpired = useCallback(
    (id: string) => setItems((prev) => prev.map((p) => (p.analysis_id === id ? { ...p, status: "expired" } : p))),
    [],
  );
  const clear = useCallback(() => setItems([]), []);
  const value = useMemo(() => ({ items, add, markExpired, clear }), [items, add, markExpired, clear]);
  return <HistoryContext.Provider value={value}>{children}</HistoryContext.Provider>;
}

export function useHistory(): Value {
  const ctx = useContext(HistoryContext);
  if (!ctx) throw new Error("useHistory must be used inside <HistoryProvider>");
  return ctx;
}
