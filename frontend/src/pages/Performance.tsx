import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, ErrorMessage, Section, Spinner, fmtNumber, fmtPercent } from "@/components/common/ui";
import { absoluteUrl, getModelInfo, getPerformance } from "@/services/api";
import { METRIC_KEYS } from "@/types/api";
import type { MetricKey, ModelInfo, PerformanceResponse } from "@/types/api";

const LABELS: Record<MetricKey, string> = {
  iou: "IoU",
  dice: "Dice",
  precision: "Precision",
  recall: "Recall",
  pixel_accuracy: "Pixel accuracy",
};
const FIGURE_TITLES: Record<string, string> = {
  "training_loss.png": "Training loss",
  "validation_loss.png": "Validation loss and IoU",
  "confusion_matrix.png": "Confusion matrix (test scenes, valid pixels)",
  "prediction_comparisons.png": "Test-scene predictions vs reference",
  "validation_examples.png": "Validation examples",
};
const AXIS = { stroke: "var(--text-muted)", fontSize: 12 };

type Protocol = "valid_pixels" | "official_all_pixels";

function Architecture({ info }: { info: ModelInfo | null }) {
  const filters = info?.architecture.encoder_filters ?? [32, 64, 128, 256];
  const bottleneck = info?.architecture.bottleneck_filters ?? 512;
  return (
    <Section title="Architecture">
      <p className="max-w-2xl text-sm leading-relaxed text-muted">
        A U-Net built from scratch in PyTorch: an encoder of {filters.length} convolution blocks (
        {filters.join(" → ")} filters) with max-pooling, a {bottleneck}-filter bottleneck, and a decoder that upsamples
        and concatenates the matching encoder features (skip connections). Input is 384 × 384 × 4; the output is one
        cloud logit per pixel, turned into a score with a sigmoid.
      </p>
      {info && (
        <p className="mt-2 text-xs text-muted">
          Loaded model: v{info.model_version} · input bands {info.input_bands.join(", ")} · default threshold{" "}
          {info.threshold.toFixed(2)} (selected on validation scenes)
        </p>
      )}
    </Section>
  );
}

export default function Performance() {
  const [perf, setPerf] = useState<PerformanceResponse | null>(null);
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [protocol, setProtocol] = useState<Protocol>("valid_pixels");

  useEffect(() => {
    getPerformance()
      .then(setPerf)
      .catch((e: Error) => setError(e.message));
    getModelInfo()
      .then(setInfo)
      .catch(() => setInfo(null)); // model details are optional context
  }, []);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!perf) return <Spinner label="Loading results…" />;

  const m = perf.metrics;
  const data = m?.[protocol];
  return (
    <div className="mx-auto max-w-5xl space-y-12">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Model performance</h1>
        <p className="mt-3 max-w-2xl leading-relaxed text-muted">
          Measured on the 20 official 38-Cloud test scenes, which are never used for training, validation or threshold
          selection. Every number on this page is read from saved evaluation files.
        </p>
      </header>

      <Architecture info={info} />

      {!perf.available || !m || !data ? (
        <EmptyState title="Performance data unavailable">{perf.reason ?? "No evaluation results have been published."}</EmptyState>
      ) : (
        <>
          <Section
            title="Test-scene results"
            aside={
              <div role="group" aria-label="Evaluation protocol" className="flex rounded-md border border-line text-xs">
                {(["valid_pixels", "official_all_pixels"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={protocol === p}
                    onClick={() => setProtocol(p)}
                    className={`px-3 py-1.5 ${protocol === p ? "bg-active text-ink" : "text-muted"}`}
                  >
                    {p === "valid_pixels" ? "Valid pixels" : "Official (all pixels)"}
                  </button>
                ))}
              </div>
            }
          >
            <p className="mb-4 text-sm text-muted">{m.protocol_notes[protocol]}</p>
            <dl className="grid grid-cols-2 gap-6 sm:grid-cols-5">
              {METRIC_KEYS.map((k) => (
                <div key={k}>
                  <dt className="text-sm text-muted">{LABELS[k]}</dt>
                  <dd className="text-2xl font-semibold tabular-nums" data-testid={`metric-${k}`}>
                    {fmtPercent(data.scene_average[k])}
                  </dd>
                  <div className="text-xs text-muted">{data.scenes_counted_per_metric[k]} {data.scenes_counted_per_metric[k] === 1 ? "scene" : "scenes"}</div>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs text-muted">
              Scene averages over {m.n_scenes} {m.n_scenes === 1 ? "scene" : "scenes"} · threshold {m.threshold.toFixed(2)}, {m.threshold_source} · model v
              {m.model_version}
              {m.training_seconds ? ` · trained in ${(m.training_seconds / 60).toFixed(1)} min` : ""}
            </p>
          </Section>

          <Section title="IoU per scene">
            <div className="h-64" role="img" aria-label="Bar chart of intersection over union for each test scene">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.scenes.map((s, i) => ({ name: `S${i + 1}`, scene: s.scene_id, iou: s.iou }))}>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="name" {...AXIS} />
                  <YAxis domain={[0, 1]} {...AXIS} />
                  <Tooltip contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)" }} />
                  <Bar dataKey="iou" fill="var(--accent)" name="IoU" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-normal">Scene</th>
                    {METRIC_KEYS.map((k) => (
                      <th key={k} className="py-2 pr-3 text-right font-normal">
                        {LABELS[k]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.scenes.map((s) => (
                    <tr key={s.scene_id} className="border-t border-line">
                      <td className="max-w-[16rem] truncate py-2 pr-3">{s.scene_id}</td>
                      {METRIC_KEYS.map((k) => (
                        <td key={k} className="py-2 pr-3 text-right tabular-nums">
                          {fmtPercent(s[k])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted tabular-nums">
              Pooled counts: TP {fmtNumber(data.pooled_counts.tp)} · FP {fmtNumber(data.pooled_counts.fp)} · FN{" "}
              {fmtNumber(data.pooled_counts.fn)} · TN {fmtNumber(data.pooled_counts.tn)}
            </p>
          </Section>

          {perf.history && perf.history.length > 0 && (
            <Section title="Training history">
              <div className="h-64" role="img" aria-label="Line chart of training loss, validation loss and validation IoU per epoch">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={perf.history}>
                    <CartesianGrid stroke="var(--line)" />
                    <XAxis dataKey="epoch" {...AXIS} />
                    <YAxis {...AXIS} />
                    <Tooltip contentStyle={{ background: "var(--panel)", border: "1px solid var(--line)" }} />
                    <Legend />
                    <Line type="monotone" dataKey="train_loss" name="Train loss" stroke="var(--accent)" dot={false} />
                    <Line type="monotone" dataKey="val_loss" name="Validation loss" stroke="var(--warn)" dot={false} />
                    <Line type="monotone" dataKey="val_iou" name="Validation IoU" stroke="var(--accent-strong)" dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Section>
          )}

          {perf.figures.length > 0 && (
            <Section title="Figures">
              <div className="grid gap-6 sm:grid-cols-2">
                {perf.figures.map((f) => (
                  <figure key={f.name} className="min-w-0">
                    <img
                      src={absoluteUrl(f.url)}
                      alt={FIGURE_TITLES[f.name] ?? f.name}
                      className="w-full rounded-md border border-line bg-white"
                    />
                    <figcaption className="mt-1 text-xs text-muted">{FIGURE_TITLES[f.name] ?? f.name}</figcaption>
                  </figure>
                ))}
              </div>
            </Section>
          )}

          {perf.rgb_comparison && (
            <Section title="RGB vs RGB + near-infrared">
              <p className="text-sm text-muted">{perf.rgb_comparison.conclusion}</p>
              <table className="mt-3 w-full max-w-xl text-left text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="py-2 font-normal">Metric</th>
                    <th className="py-2 text-right font-normal">RGB</th>
                    <th className="py-2 text-right font-normal">RGB + NIR</th>
                  </tr>
                </thead>
                <tbody>
                  {METRIC_KEYS.map((k) => (
                    <tr key={k} className="border-t border-line">
                      <td className="py-2">{LABELS[k]}</td>
                      <td className="py-2 text-right tabular-nums">{fmtPercent(perf.rgb_comparison!.rgb[k])}</td>
                      <td className="py-2 text-right tabular-nums">{fmtPercent(perf.rgb_comparison!.rgb_nir[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
