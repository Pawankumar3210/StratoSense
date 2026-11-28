import { CloudSun, ScanLine } from "lucide-react";
import { Button, Section, Slider, fmtNumber } from "@/components/common/ui";
import type { AnalysisResponse } from "@/types/api";

export function CoveragePanel({
  analysis,
  threshold,
  pending,
  onThreshold,
}: {
  analysis: AnalysisResponse;
  threshold: number;
  pending: boolean;
  onThreshold: (v: number) => void;
}) {
  const { coverage } = analysis;
  const cloud = coverage.cloud_percent;
  return (
    <Section title="Cloud coverage (model prediction)" eyebrow="Coverage">
      <div className="flex items-end gap-3" aria-busy={pending}>
        <div className="ss-stat flex-1 border-accent/30 bg-[linear-gradient(150deg,var(--accent-soft),transparent_70%)]">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-accent">
            <CloudSun size={12} aria-hidden /> Cloud
          </div>
          <div className="ss-stat-value mt-2 text-[2.4rem] text-accent" data-testid="cloud-percent">
            {cloud.toFixed(1)}%
          </div>
          <div className="ss-stat-label">of valid pixels</div>
        </div>
        <div className="ss-stat flex-1">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim">
            <ScanLine size={12} aria-hidden /> Clear
          </div>
          <div className="ss-stat-value mt-2 text-[1.8rem] text-muted" data-testid="clear-percent">
            {coverage.clear_percent.toFixed(1)}%
          </div>
          <div className="ss-stat-label">of valid pixels</div>
        </div>
      </div>

      <div
        role="img"
        aria-label={`Coverage distribution: ${cloud.toFixed(1)} percent cloud, ${coverage.clear_percent.toFixed(1)} percent clear`}
        className="mt-4 flex h-2.5 overflow-hidden rounded-full border border-line bg-active"
      >
        <div className="bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))] transition-[width] duration-300" style={{ width: `${cloud}%` }} />
        <div className="flex-1 bg-transparent" />
      </div>

      <dl className="mt-4">
        {[
          ["Cloud pixels", fmtNumber(coverage.cloud_pixels)],
          ["Valid pixels", fmtNumber(coverage.valid_pixels)],
          ["Processing time", `${analysis.processing_time_seconds.toFixed(2)} s`],
          ["Model", `v${analysis.model_version} (${analysis.device})`],
        ].map(([k, v]) => (
          <div key={k} className="ss-data-row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5 rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-3">
        <Slider
          label="Prediction threshold"
          value={threshold}
          min={0.05}
          max={0.95}
          step={0.01}
          onChange={onThreshold}
          format={(v) => v.toFixed(2)}
        />
        <div className="mt-3 flex items-start justify-between gap-3 text-[11px] leading-relaxed text-muted">
          <span>
            Model default {analysis.default_threshold.toFixed(2)}, selected on validation scenes. Changing it updates
            the mask and these numbers without re-running the network.
          </span>
          <Button
            variant="ghost"
            className="!shrink-0 !px-2 !py-1 !text-xs"
            disabled={threshold === analysis.default_threshold}
            onClick={() => onThreshold(analysis.default_threshold)}
          >
            Reset
          </Button>
        </div>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted">{analysis.disclaimer} Nodata pixels are excluded.</p>
    </Section>
  );
}
