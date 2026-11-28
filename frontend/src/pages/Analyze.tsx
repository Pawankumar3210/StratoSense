import { Cpu, FileCheck2, Layers3, Timer } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BandVerifier } from "@/components/analysis/BandVerifier";
import { CoveragePanel } from "@/components/analysis/CoveragePanel";
import { ExportMenu } from "@/components/analysis/ExportMenu";
import { HistoryList } from "@/components/analysis/HistoryList";
import { ResultViewer } from "@/components/analysis/ResultViewer";
import { SampleCard } from "@/components/analysis/SampleCard";
import { UploadPanel } from "@/components/analysis/UploadPanel";
import { Badge, Button, EmptyState, ErrorMessage, PageHeader, Section, Spinner } from "@/components/common/ui";
import { useApiStatusContext } from "@/contexts/ApiStatusContext";
import { useHistory } from "@/contexts/HistoryContext";
import { useSamples } from "@/hooks/useSamples";
import { ApiError, getAnalysis, predictSample, predictUpload, uploadGeotiff } from "@/services/api";
import type { AnalysisResponse, UploadResponse } from "@/types/api";

type Stage =
  | { kind: "idle" }
  | { kind: "inspecting"; filename: string }
  | { kind: "verify"; upload: UploadResponse }
  | { kind: "running"; label: string }
  | { kind: "result"; analysis: AnalysisResponse }
  | { kind: "error"; message: string };

const THRESHOLD_DEBOUNCE_MS = 250;

const WORKFLOW = [
  ["01", "Select", "A 38-Cloud sample or your own GeoTIFF."],
  ["02", "Verify", "Confirm the four-band order before inference."],
  ["03", "Inspect", "Compare the mask, coverage and exports."],
];

function Running({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="ss-panel relative overflow-hidden px-6 py-12 text-center" aria-live="polite">
      <div className="ss-scanbeam" />
      <div className="relative mx-auto grid h-16 w-16 place-items-center">
        <span className="absolute inset-0 rounded-full border border-line-strong" />
        <span className="ss-orbit absolute inset-2 rounded-full border border-dashed border-accent/40" />
        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_12px_var(--accent)]" />
        <Spinner label="" />
      </div>
      <p className="mt-5 text-sm font-medium">{label}</p>
      <div className="ss-progress mx-auto mt-5 max-w-xs" />
      <p className="mt-4 text-xs tabular-nums text-muted">
        {seconds}s elapsed. The U-Net runs on the server’s CPU, so large scenes can take a minute or more.
      </p>
    </div>
  );
}

export default function Analyze() {
  const [params, setParams] = useSearchParams();
  const { status } = useApiStatusContext();
  const history = useHistory();
  const samples = useSamples();
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [tab, setTab] = useState<"upload" | "samples">("upload");
  const [threshold, setThreshold] = useState(0.5);
  const [applied, setApplied] = useState(0.5);
  const [pending, setPending] = useState(false);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const handled = useRef<string | null>(null);

  const modelReady = status.state === "online" && status.ready.ready;
  const blockedReason =
    status.state === "offline"
      ? "The StratoSense API can’t be reached, so nothing can be analyzed right now."
      : status.state === "online" && !status.ready.ready
        ? `The model isn’t available: ${status.ready.reason ?? "it is still loading."}`
        : null;

  const fail = (e: unknown) => setStage({ kind: "error", message: e instanceof ApiError ? e.message : "Something went wrong." });

  const showResult = useCallback(
    (a: AnalysisResponse, record: boolean) => {
      setThreshold(a.threshold);
      setApplied(a.threshold);
      setStage({ kind: "result", analysis: a });
      if (record) {
        history.add({
          analysis_id: a.analysis_id,
          filename: a.filename,
          created_at: a.created_at,
          cloud_percent: a.coverage.cloud_percent,
          model_version: a.model_version,
        });
      }
    },
    [history],
  );

  const runSample = useCallback(
    async (id: string) => {
      setStage({ kind: "running", label: "Running the model on the sample…" });
      try {
        showResult(await predictSample(id), true);
      } catch (e) {
        fail(e);
      }
    },
    [showResult],
  );

  useEffect(() => {
    const sample = params.get("sample");
    const analysis = params.get("analysis");
    const key = sample ? `s:${sample}` : analysis ? `a:${analysis}` : null;
    if (!key || handled.current === key) return;
    if (sample && !modelReady) return;
    handled.current = key;
    setParams({}, { replace: true });
    if (sample) void runSample(sample);
    else if (analysis) {
      setStage({ kind: "running", label: "Reopening the analysis…" });
      getAnalysis(analysis)
        .then((a) => showResult(a, false))
        .catch((e) => {
          if (e instanceof ApiError && e.status === 404) history.markExpired(analysis);
          fail(e);
        });
    }
  }, [params, modelReady, runSample, setParams, showResult, history]);

  const analysisId = stage.kind === "result" ? stage.analysis.analysis_id : null;
  const shownThreshold = stage.kind === "result" ? stage.analysis.threshold : null;
  useEffect(() => {
    if (!analysisId || threshold === applied) return;
    const t = setTimeout(() => setApplied(threshold), THRESHOLD_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [analysisId, threshold, applied]);
  useEffect(() => {
    if (!analysisId || shownThreshold === null || shownThreshold === applied) return;
    let cancelled = false;
    setPending(true);
    setThresholdError(null);
    getAnalysis(analysisId, applied)
      .then((a) => {
        if (!cancelled) setStage((s) => (s.kind === "result" && s.analysis.analysis_id === a.analysis_id ? { kind: "result", analysis: a } : s));
      })
      .catch((e) => {
        if (!cancelled) setThresholdError(e instanceof ApiError ? e.message : "Could not update the threshold.");
      })
      .finally(() => {
        if (!cancelled) setPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [analysisId, shownThreshold, applied]);

  async function onFile(file: File) {
    setStage({ kind: "inspecting", filename: file.name });
    try {
      setStage({ kind: "verify", upload: await uploadGeotiff(file) });
    } catch (e) {
      fail(e);
    }
  }

  async function onConfirm(upload: UploadResponse, bandMap: number[], confirmed: boolean) {
    setStage({ kind: "running", label: "Preprocessing and running the model…" });
    try {
      showResult(await predictUpload({ upload_id: upload.upload_id, band_map: bandMap, confirm_band_order: confirmed }), true);
    } catch (e) {
      fail(e);
    }
  }

  const reset = () => setStage({ kind: "idle" });
  const modelBadge = status.state === "checking" ? "Checking model" : modelReady ? "Model ready" : "Model unavailable";

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Analysis console / 4-band inference"
        title="Analyze"
        description="Pick a 38-Cloud sample or upload your own four-band GeoTIFF. The model labels every pixel as cloud or clear and reports coverage over the valid pixels."
        aside={
          <div className="flex items-center gap-2">
            <span className={`h-1.5 w-1.5 rounded-full ${modelReady ? "bg-ok shadow-[0_0_10px_var(--ok)]" : "bg-warn"}`} aria-hidden />
            <Badge tone={modelReady ? "ok" : "warn"}>{modelBadge}</Badge>
          </div>
        }
      />

      <div className="grid gap-2.5 sm:grid-cols-3">
        {WORKFLOW.map(([n, title, body]) => (
          <div key={n} className="flex items-start gap-3 rounded-xl border border-line bg-[rgb(255_255_255/0.02)] px-3.5 py-3">
            <span className="ss-mono text-[10px] text-accent">{n}</span>
            <div>
              <div className="text-xs font-medium">{title}</div>
              <div className="mt-0.5 text-[11px] leading-relaxed text-muted">{body}</div>
            </div>
          </div>
        ))}
      </div>

      {blockedReason && <ErrorMessage>{blockedReason}</ErrorMessage>}

      <div>
        {stage.kind === "idle" && (
          <div className="ss-panel ss-panel-flush overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
              <div>
                <div className="ss-eyebrow">Image source</div>
                <p className="mt-1 text-xs text-muted">Choose a bundled scene or inspect your own raster.</p>
              </div>
              <div role="tablist" aria-label="Image source" className="ss-segment">
                {(["upload", "samples"] as const).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    type="button"
                    aria-selected={tab === t}
                    data-active={tab === t}
                    onClick={() => setTab(t)}
                    className="ss-tab"
                  >
                    {t === "upload" ? "Upload GeoTIFF" : "Sample library"}
                  </button>
                ))}
              </div>
            </div>
            <div className="p-4 sm:p-5">
              {tab === "upload" ? (
                <UploadPanel disabled={!modelReady} onFile={onFile} />
              ) : samples.result.state === "loading" ? (
                <Spinner label="Loading samples…" />
              ) : samples.result.state === "error" ? (
                <ErrorMessage onRetry={samples.reload}>{samples.result.message}</ErrorMessage>
              ) : samples.result.samples.length === 0 ? (
                <EmptyState title="No sample images are available on this server">
                  Samples are real 38-Cloud patches prepared with <code>python -m ml.prepare_samples</code>. You can still
                  upload your own GeoTIFF.
                </EmptyState>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {samples.result.samples.map((s) => (
                    <SampleCard
                      key={s.id}
                      sample={s}
                      action={
                        <Button variant="primary" disabled={!modelReady} onClick={() => void runSample(s.id)} className="!px-3 !py-1.5 !text-xs">
                          Analyze sample
                        </Button>
                      }
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {stage.kind === "inspecting" && <Running label={`Checking ${stage.filename}…`} />}
        {stage.kind === "running" && <Running label={stage.label} />}
        {stage.kind === "verify" && (
          <BandVerifier upload={stage.upload} busy={false} onConfirm={(b, c) => void onConfirm(stage.upload, b, c)} onCancel={reset} />
        )}
        {stage.kind === "error" && (
          <div className="space-y-4">
            <ErrorMessage>{stage.message}</ErrorMessage>
            <Button onClick={reset}>Start over</Button>
          </div>
        )}

        {stage.kind === "result" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0">
                <div className="ss-eyebrow">Analysis complete</div>
                <h2 className="mt-1 break-all text-lg font-semibold tracking-tight">{stage.analysis.filename}</h2>
              </div>
              <Badge>{stage.analysis.source === "sample" ? "38-Cloud sample" : "Your upload"}</Badge>
              <Badge>Sensor: {stage.analysis.sensor ?? "unknown"}</Badge>
              <Button variant="secondary" onClick={reset} className="ml-auto">
                New analysis
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="ss-stat">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim"><Layers3 size={12} aria-hidden /> Raster</div>
                <div className="ss-stat-value mt-2 text-lg">{stage.analysis.width} × {stage.analysis.height}</div>
              </div>
              <div className="ss-stat">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim"><Cpu size={12} aria-hidden /> Device</div>
                <div className="ss-stat-value mt-2 text-lg uppercase">{stage.analysis.device}</div>
              </div>
              <div className="ss-stat">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim"><Timer size={12} aria-hidden /> Runtime</div>
                <div className="ss-stat-value mt-2 text-lg">{stage.analysis.processing_time_seconds.toFixed(2)}s</div>
              </div>
              <div className="ss-stat">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim"><FileCheck2 size={12} aria-hidden /> Threshold</div>
                <div className="ss-stat-value mt-2 text-lg">{applied.toFixed(2)}</div>
              </div>
            </div>

            {stage.analysis.warnings.map((w) => (
              <p key={w} className="rounded-xl border border-warn/30 bg-warn/5 px-3.5 py-2.5 text-sm text-warn">
                {w}
              </p>
            ))}

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]">
              <div className="min-w-0">
                <ResultViewer key={stage.analysis.analysis_id} analysis={stage.analysis} threshold={applied} />
              </div>
              <div className="space-y-5">
                {thresholdError && <ErrorMessage>{thresholdError}</ErrorMessage>}
                <CoveragePanel analysis={stage.analysis} threshold={threshold} pending={pending} onThreshold={setThreshold} />
                <ExportMenu analysisId={stage.analysis.analysis_id} threshold={applied} />
              </div>
            </div>

            <p className="text-xs leading-relaxed text-muted">
              Results are kept on the server only temporarily (until {new Date(stage.analysis.expires_at).toLocaleTimeString()})
              and then deleted. <Link to="/" className="ss-link">Session history</Link> lists recent runs.
            </p>
          </div>
        )}
      </div>

      {stage.kind !== "idle" && stage.kind !== "result" ? null : (
        <Section title="Recent analyses in this session" eyebrow="Session buffer">
          <HistoryList compact />
        </Section>
      )}
    </div>
  );
}
