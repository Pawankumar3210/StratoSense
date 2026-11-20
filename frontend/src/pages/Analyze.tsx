import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BandVerifier } from "@/components/analysis/BandVerifier";
import { CoveragePanel } from "@/components/analysis/CoveragePanel";
import { ExportMenu } from "@/components/analysis/ExportMenu";
import { HistoryList } from "@/components/analysis/HistoryList";
import { ResultViewer } from "@/components/analysis/ResultViewer";
import { SampleCard } from "@/components/analysis/SampleCard";
import { UploadPanel } from "@/components/analysis/UploadPanel";
import { Badge, Button, EmptyState, ErrorMessage, Section, Spinner } from "@/components/common/ui";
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

function Running({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="rounded-md border border-line px-6 py-10 text-center" aria-live="polite">
      <Spinner label={label} />
      <div className="mx-auto mt-4 h-1.5 max-w-xs overflow-hidden rounded-full bg-active">
        <div className="h-full w-1/3 animate-[slide_1.4s_ease-in-out_infinite] rounded-full bg-accent" />
      </div>
      <p className="mt-3 text-xs text-muted tabular-nums">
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

  // Deep links: /analyze?sample=<id> starts a sample run; /analyze?analysis=<id> reopens a result.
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

  // Changing the threshold re-queries the backend (no model re-run) after a short pause. A refetch
  // only happens when the threshold differs from the one the shown result was computed at.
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

  return (
    <div className="mx-auto max-w-6xl">
      <header className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Analyze</h1>
        <p className="mt-3 leading-relaxed text-muted">
          Pick a 38-Cloud sample or upload your own four-band GeoTIFF. The model labels every pixel as cloud or clear and
          reports coverage over the valid pixels.
        </p>
      </header>

      {blockedReason && (
        <div className="mt-6">
          <ErrorMessage>{blockedReason}</ErrorMessage>
        </div>
      )}

      <div className="mt-8">
        {stage.kind === "idle" && (
          <>
            <div role="tablist" aria-label="Image source" className="mb-5 flex gap-1 border-b border-line">
              {(["upload", "samples"] as const).map((t) => (
                <button
                  key={t}
                  role="tab"
                  type="button"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
                >
                  {t === "upload" ? "Upload GeoTIFF" : "Sample library"}
                </button>
              ))}
            </div>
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
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {samples.result.samples.map((s) => (
                  <SampleCard
                    key={s.id}
                    sample={s}
                    action={
                      <Button variant="primary" disabled={!modelReady} onClick={() => void runSample(s.id)}>
                        Analyze sample
                      </Button>
                    }
                  />
                ))}
              </div>
            )}
          </>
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
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold break-all">{stage.analysis.filename}</h2>
              <Badge>{stage.analysis.source === "sample" ? "38-Cloud sample" : "Your upload"}</Badge>
              <Badge>Sensor: {stage.analysis.sensor ?? "unknown"}</Badge>
              <Button variant="secondary" onClick={reset} className="ml-auto">
                New analysis
              </Button>
            </div>
            {stage.analysis.warnings.map((w) => (
              <p key={w} className="text-sm text-warn">
                {w}
              </p>
            ))}
            <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <ResultViewer key={stage.analysis.analysis_id} analysis={stage.analysis} threshold={applied} />
              <div className="space-y-8">
                {thresholdError && <ErrorMessage>{thresholdError}</ErrorMessage>}
                <CoveragePanel analysis={stage.analysis} threshold={threshold} pending={pending} onThreshold={setThreshold} />
                <ExportMenu analysisId={stage.analysis.analysis_id} threshold={applied} />
              </div>
            </div>
            <p className="text-xs text-muted">
              Results are kept on the server only temporarily (until {new Date(stage.analysis.expires_at).toLocaleTimeString()})
              and then deleted. <Link to="/" className="underline underline-offset-4">Session history</Link> lists recent runs.
            </p>
          </div>
        )}
      </div>

      {stage.kind !== "idle" && stage.kind !== "result" ? null : (
        <div className="mt-14">
          <Section title="Recent analyses in this session">
            <HistoryList compact />
          </Section>
        </div>
      )}
    </div>
  );
}
