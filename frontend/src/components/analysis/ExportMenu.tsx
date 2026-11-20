import { Download } from "lucide-react";
import { Section } from "@/components/common/ui";
import { exportUrl } from "@/services/api";
import type { ExportType } from "@/services/api";

const ITEMS: Array<{ type: ExportType; label: string; note: string }> = [
  { type: "mask", label: "Segmentation mask (PNG)", note: "White = cloud, black = clear, transparent = nodata." },
  { type: "report_json", label: "Coverage report (JSON)", note: "Coverage, counts, threshold, model and input metadata." },
  { type: "report_csv", label: "Coverage report (CSV)", note: "The same report as one spreadsheet row." },
  { type: "probability", label: "Probability map (PNG)", note: "Grayscale sigmoid scores; not statistically calibrated." },
  { type: "comparison", label: "Visual comparison (PNG)", note: "Original, mask and overlay at native resolution." },
];

export function ExportMenu({ analysisId, threshold }: { analysisId: string; threshold: number }) {
  return (
    <Section title="Export">
      <ul className="space-y-2">
        {ITEMS.map(({ type, label, note }) => (
          <li key={type} className="flex items-start justify-between gap-4 border-b border-line pb-2 text-sm">
            <div className="min-w-0">
              <div>{label}</div>
              <div className="text-xs text-muted">{note}</div>
            </div>
            <a
              href={exportUrl(analysisId, type, threshold)}
              download
              aria-label={`Download ${label}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs transition-colors hover:bg-active"
            >
              <Download size={13} aria-hidden /> Download
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">Exports use the threshold currently selected ({threshold.toFixed(2)}).</p>
    </Section>
  );
}
