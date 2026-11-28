import { Eye, Layers3 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/common/ui";
import { absoluteUrl } from "@/services/api";
import type { SampleInfo } from "@/types/api";

export function SampleCard({ sample, action }: { sample: SampleInfo; action: React.ReactNode }) {
  const [showRef, setShowRef] = useState(false);
  const src = showRef && sample.ground_truth_url ? sample.ground_truth_url : sample.preview_url;
  return (
    <article className="ss-panel ss-panel-hover group flex min-w-0 flex-col !p-2.5">
      <div className="relative overflow-hidden rounded-xl border border-line bg-black">
        <img
          src={absoluteUrl(src)}
          alt={showRef ? `Reference cloud mask for ${sample.name}` : `RGB preview of ${sample.name}`}
          className="aspect-square w-full object-contain transition-transform duration-500 group-hover:scale-[1.015]"
        />
        <span className="ss-badge pointer-events-none absolute left-2 top-2 border-white/15 bg-black/60 !text-white backdrop-blur-sm">
          {showRef ? "Reference" : "RGB"}
        </span>
        <span className="ss-mono pointer-events-none absolute bottom-2 right-2 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[9px] text-white/75 backdrop-blur-sm">
          {sample.width}²
        </span>
      </div>
      <div className="flex flex-1 flex-col px-1 pb-1 pt-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 font-medium leading-snug">{sample.name}</h3>
          <Layers3 size={14} className="mt-0.5 shrink-0 text-dim" aria-hidden />
        </div>
        <dl className="mt-1.5 space-y-0.5 text-[11px] leading-relaxed text-muted">
          <div className="truncate">Scene {sample.scene_id}</div>
          <div>{sample.satellite} · {sample.width} × {sample.height} px</div>
          <div>{sample.split_note}</div>
        </dl>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {sample.bands.map((b) => (
            <Badge key={b}>{b === "nir" ? "NIR" : b}</Badge>
          ))}
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
          {action}
          {sample.ground_truth_url && (
            <button
              type="button"
              aria-pressed={showRef}
              onClick={() => setShowRef((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] text-muted underline underline-offset-4 transition-colors hover:text-ink"
            >
              <Eye size={11} aria-hidden /> {showRef ? "Show RGB" : "Show reference mask"}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
