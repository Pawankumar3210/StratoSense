import { useState } from "react";
import { Badge } from "@/components/common/ui";
import { absoluteUrl } from "@/services/api";
import type { SampleInfo } from "@/types/api";

/** One 38-Cloud sample with its RGB preview, optional reference mask, and an action slot. */
export function SampleCard({ sample, action }: { sample: SampleInfo; action: React.ReactNode }) {
  const [showRef, setShowRef] = useState(false);
  const src = showRef && sample.ground_truth_url ? sample.ground_truth_url : sample.preview_url;
  return (
    <article className="flex min-w-0 flex-col border-t border-line pt-3">
      <img
        src={absoluteUrl(src)}
        alt={showRef ? `Reference cloud mask for ${sample.name}` : `RGB preview of ${sample.name}`}
        className="aspect-square w-full rounded-md border border-line bg-black object-contain"
      />
      <h3 className="mt-3 font-medium">{sample.name}</h3>
      <dl className="mt-1 space-y-0.5 text-xs text-muted">
        <div>Scene {sample.scene_id}</div>
        <div>
          {sample.satellite} · {sample.width} × {sample.height} px
        </div>
        <div>{sample.split_note}</div>
      </dl>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {sample.bands.map((b) => (
          <Badge key={b}>{b === "nir" ? "NIR" : b}</Badge>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        {action}
        {sample.ground_truth_url && (
          <button
            type="button"
            aria-pressed={showRef}
            onClick={() => setShowRef((v) => !v)}
            className="text-xs text-muted underline underline-offset-4 hover:text-ink"
          >
            {showRef ? "Show RGB" : "Show reference mask"}
          </button>
        )}
      </div>
    </article>
  );
}
