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
    <Section title="Cloud coverage (model prediction)">
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3" aria-busy={pending}>
        <div>
          <div className="text-4xl font-semibold tabular-nums" data-testid="cloud-percent">
            {cloud.toFixed(1)}%
          </div>
          <div className="text-sm text-muted">cloud</div>
        </div>
        <div>
          <div className="text-2xl font-medium tabular-nums text-muted" data-testid="clear-percent">
            {coverage.clear_percent.toFixed(1)}%
          </div>
          <div className="text-sm text-muted">clear</div>
        </div>
      </div>

      <div
        role="img"
        aria-label={`Coverage distribution: ${cloud.toFixed(1)} percent cloud, ${coverage.clear_percent.toFixed(1)} percent clear`}
        className="mt-4 flex h-3 overflow-hidden rounded-full border border-line"
      >
        <div className="bg-accent transition-[width] duration-300" style={{ width: `${cloud}%` }} />
        <div className="flex-1 bg-active" />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-6 text-sm">
        {[
          ["Cloud pixels", fmtNumber(coverage.cloud_pixels)],
          ["Valid pixels", fmtNumber(coverage.valid_pixels)],
          ["Processing time", `${analysis.processing_time_seconds.toFixed(2)} s`],
          ["Model", `v${analysis.model_version} (${analysis.device})`],
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-b border-line py-2">
            <dt className="text-muted">{k}</dt>
            <dd className="tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5">
        <Slider
          label="Prediction threshold"
          value={threshold}
          min={0.05}
          max={0.95}
          step={0.01}
          onChange={onThreshold}
          format={(v) => v.toFixed(2)}
        />
        <div className="mt-2 flex items-center justify-between text-xs text-muted">
          <span>
            Model default {analysis.default_threshold.toFixed(2)}, selected on validation scenes. Changing it updates
            the mask and these numbers without re-running the network.
          </span>
          <Button
            variant="ghost"
            className="!px-2 !py-1 text-xs"
            disabled={threshold === analysis.default_threshold}
            onClick={() => onThreshold(analysis.default_threshold)}
          >
            Reset
          </Button>
        </div>
      </div>
      <p className="mt-3 text-xs text-muted">{analysis.disclaimer} Nodata pixels are excluded.</p>
    </Section>
  );
}
