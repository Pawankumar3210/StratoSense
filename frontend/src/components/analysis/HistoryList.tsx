import { ArrowUpRight, History } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Button, EmptyState } from "@/components/common/ui";
import { useHistory } from "@/contexts/HistoryContext";

export function HistoryList({ compact = false }: { compact?: boolean }) {
  const { items, clear } = useHistory();
  if (!items.length) {
    return (
      <EmptyState title="No analyses in this session yet">
        {compact ? null : "Run an analysis and it will appear here until you close the tab. Nothing is stored permanently."}
      </EmptyState>
    );
  }
  return (
    <div>
      <ul className="border-t border-line">
        {items.map((h) => (
          <li key={h.analysis_id} className="flex items-center justify-between gap-3 border-b border-line py-3 text-sm last:border-b-0">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-active text-accent">
                <History size={12} aria-hidden />
              </span>
              <div className="min-w-0">
                <div className="truncate">{h.filename}</div>
                <div className="text-[11px] text-muted">
                  {new Date(h.created_at).toLocaleTimeString()} · model v{h.model_version} ·{" "}
                  <span className="tabular-nums">{h.cloud_percent.toFixed(1)}%</span> cloud
                </div>
              </div>
            </div>
            {h.status === "completed" ? (
              <Link to={`/analyze?analysis=${h.analysis_id}`} className="ss-link inline-flex shrink-0 items-center gap-1 text-xs">
                Reopen <ArrowUpRight size={12} aria-hidden />
              </Link>
            ) : (
              <Badge tone="warn">Expired</Badge>
            )}
          </li>
        ))}
      </ul>
      <Button variant="ghost" onClick={clear} className="mt-2 !px-0 !text-xs">
        Clear history
      </Button>
    </div>
  );
}
