import { Download, FileJson, FileSpreadsheet, Image, Layers, ScanLine } from "lucide-react";
import { Section } from "@/components/common/ui";
import { exportUrl } from "@/services/api";
import type { ExportType } from "@/services/api";

const ITEMS: Array<{ type: ExportType; label: string; note: string; icon: typeof Download }> = [
  { type: "mask", label: "Segmentation mask (PNG)", note: "White = cloud, black = clear, transparent = nodata.", icon: Layers },
  { type: "report_json", label: "Coverage report (JSON)", note: "Coverage, counts, threshold, model and input metadata.", icon: FileJson },
  { type: "report_csv", label: "Coverage report (CSV)", note: "The same report as one spreadsheet row.", icon: FileSpreadsheet },
  { type: "probability", label: "Probability map (PNG)", note: "Grayscale sigmoid scores; not statistically calibrated.", icon: ScanLine },
  { type: "comparison", label: "Visual comparison (PNG)", note: "Original, mask and overlay at native resolution.", icon: Image },
];

export function ExportMenu({ analysisId, threshold }: { analysisId: string; threshold: number }) {
  return (
    <Section title="Export" eyebrow="Artifacts">
      <ul className="space-y-1.5">
        {ITEMS.map(({ type, label, note, icon: Icon }) => (
          <li key={type} className="flex items-start justify-between gap-3 rounded-xl border border-transparent px-1 py-2 transition-colors hover:border-line hover:bg-[rgb(255_255_255/0.02)]">
            <div className="flex min-w-0 gap-2.5">
              <Icon size={14} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <div className="min-w-0">
                <div className="text-sm">{label}</div>
                <div className="text-[11px] leading-relaxed text-muted">{note}</div>
              </div>
            </div>
            <a
              href={exportUrl(analysisId, type, threshold)}
              download
              aria-label={`Download ${label}`}
              className="ss-btn ss-btn-secondary ss-btn-icon shrink-0 !p-2"
            >
              <Download size={13} aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-muted">Exports use the threshold currently selected ({threshold.toFixed(2)}).</p>
    </Section>
  );
}
