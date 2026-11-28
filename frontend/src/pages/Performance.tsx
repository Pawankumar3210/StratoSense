import { Activity, BarChart3, Clock3, Layers3 } from "lucide-react";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, EmptyState, ErrorMessage, PageHeader, Section, Spinner, fmtNumber, fmtPercent } from "@/components/common/ui";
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
const AXIS = { stroke: "var(--text-muted)", fontSize: 11 };
const TOOLTIP = {
  background: "var(--panel-strong)",
  border: "1px solid var(--line-strong)",
  borderRadius: "10px",
  color: "var(--text)",
  fontSize: "12px",
};

type Protocol = "valid_pixels" | "official_all_pixels";

function Architecture({ info }: { info: ModelInfo | null }) {
  const filters = info?.architecture.encoder_filters ?? [32, 64, 128, 256];
  const bottleneck = info?.architecture.bottleneck_filters ?? 512;
  return (
    <Section title="Architecture" eyebrow="Model">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <p className="max-w-2xl text-sm leading-relaxed text-muted">
          A U-Net built from scratch in PyTorch: an encoder of {filters.length} convolution blocks (
          {filters.join(" → ")} filters) with max-pooling, a {bottleneck}-filter bottleneck, and a decoder that upsamples
          and concatenates the matching encoder features (skip connections). Input is 384 × 384 × 4; the output is one
          cloud logit per pixel, turned into a score with a sigmoid.
        </p>
        <div className="grid grid-cols-2 gap-2 self-start">
          <div className="ss-stat !p-3">
            <div className="ss-stat-value !text-xl">{filters[0]}→{filters[filters.length - 1]}</div>
            <div className="ss-stat-label">Encoder</div>
          </div>
          <div className="ss-stat !p-3">
            <div className="ss-stat-value !text-xl">{bottleneck}</div>
            <div className="ss-stat-label">Bottleneck</div>
          </div>
        </div>
      </div>
      {info && (
        <p className="mt-3 text-xs text-muted">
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
      .catch(() => setInfo(null));
  }, []);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!perf) return <Spinner label="Loading results…" />;

  const m = perf.metrics;
  const data = m?.[protocol];
  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Evaluation / official test scenes"
        title="Model performance"
        description="Measured on the 20 official 38-Cloud test scenes, which are never used for training, validation or threshold selection. Every number on this page is read from saved evaluation files."
        aside={
          m ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="ok">{m.n_scenes} scenes</Badge>
              <Badge>threshold {m.threshold.toFixed(2)}</Badge>
            </div>
          ) : undefined
        }
      />

      <Architecture info={info} />

      {!perf.available || !m || !data ? (
        <EmptyState title="Performance data unavailable">{perf.reason ?? "No evaluation results have been published."}</EmptyState>
      ) : (
        <>
          <Section
            title="Test-scene results"
            eyebrow="Scene average"
            aside={
              <div role="group" aria-label="Evaluation protocol" className="ss-segment !text-xs">
                {(["valid_pixels", "official_all_pixels"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={protocol === p}
                    onClick={() => setProtocol(p)}
                    data-active={protocol === p}
                    className="ss-tab !px-2.5 !py-1.5 !text-xs"
                  >
                    {p === "valid_pixels" ? "Valid pixels" : "Official (all pixels)"}
                  </button>
                ))}
              </div>
            }
          >
            <p className="mb-4 max-w-3xl text-sm leading-relaxed text-muted">{m.protocol_notes[protocol]}</p>
            <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {METRIC_KEYS.map((k) => (
                <div key={k} className="ss-stat">
                  <dt className="ss-stat-label !mt-0">{LABELS[k]}</dt>
                  <dd className="ss-stat-value mt-2 !text-[1.65rem]" data-testid={`metric-${k}`}>
                    {fmtPercent(data.scene_average[k])}
                  </dd>
                  <div className="mt-1.5 text-[10px] text-dim">
                    {data.scenes_counted_per_metric[k]} {data.scenes_counted_per_metric[k] === 1 ? "scene" : "scenes"}
                  </div>
                </div>
              ))}
            </dl>
            <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <Activity size={13} className="text-accent" aria-hidden />
              <span>
                {`Scene averages over ${m.n_scenes} ${m.n_scenes === 1 ? "scene" : "scenes"} · threshold ${m.threshold.toFixed(2)}, ${m.threshold_source} · model v${m.model_version}${m.training_seconds ? ` · trained in ${(m.training_seconds / 60).toFixed(1)} min` : ""}`}
              </span>
            </p>
          </Section>

          <Section title="IoU per scene" eyebrow="Distribution">
            <div className="h-64" role="img" aria-label="Bar chart of intersection over union for each test scene">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.scenes.map((s, i) => ({ name: `S${i + 1}`, scene: s.scene_id, iou: s.iou }))}>
                  <CartesianGrid stroke="var(--line)" vertical={false} />
                  <XAxis dataKey="name" {...AXIS} tickLine={false} axisLine={false} />
                  <YAxis domain={[0, 1]} {...AXIS} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={TOOLTIP} cursor={{ fill: "var(--active)" }} />
                  <Bar dataKey="iou" fill="var(--accent)" name="IoU" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="ss-table min-w-[34rem]">
                <thead>
                  <tr>
                    <th>Scene</th>
                    {METRIC_KEYS.map((k) => (
                      <th key={k} className="text-right">{LABELS[k]}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.scenes.map((s) => (
                    <tr key={s.scene_id}>
                      <td className="max-w-[16rem] truncate">{s.scene_id}</td>
                      {METRIC_KEYS.map((k) => (
                        <td key={k} className="text-right">{fmtPercent(s[k])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <Layers3 size={12} className="text-accent" aria-hidden />
              <span>{`Pooled counts: TP ${fmtNumber(data.pooled_counts.tp)} · FP ${fmtNumber(data.pooled_counts.fp)} · FN ${fmtNumber(data.pooled_counts.fn)} · TN ${fmtNumber(data.pooled_counts.tn)}`}</span>
            </p>
          </Section>

          {perf.history && perf.history.length > 0 && (
            <Section title="Training history" eyebrow="Optimization">
              <div className="h-64" role="img" aria-label="Line chart of training loss, validation loss and validation IoU per epoch">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={perf.history}>
                    <CartesianGrid stroke="var(--line)" vertical={false} />
                    <XAxis dataKey="epoch" {...AXIS} tickLine={false} axisLine={false} />
                    <YAxis {...AXIS} tickLine={false} axisLine={false} />
                    <Tooltip contentStyle={TOOLTIP} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Line type="monotone" dataKey="train_loss" name="Train loss" stroke="var(--accent)" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="val_loss" name="Validation loss" stroke="var(--warn)" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="val_iou" name="Validation IoU" stroke="var(--accent-strong)" dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Section>
          )}

          {perf.figures.length > 0 && (
            <Section title="Figures" eyebrow="Saved artifacts">
              <div className="grid gap-4 sm:grid-cols-2">
                {perf.figures.map((f) => (
                  <figure key={f.name} className="group min-w-0 overflow-hidden rounded-xl border border-line bg-[rgb(255_255_255/0.02)]">
                    <img
                      src={absoluteUrl(f.url)}
                      alt={FIGURE_TITLES[f.name] ?? f.name}
                      className="w-full bg-white transition-transform duration-300 group-hover:scale-[1.01]"
                    />
                    <figcaption className="flex items-center gap-2 border-t border-line px-3 py-2 text-[11px] text-muted">
                      <BarChart3 size={12} className="text-accent" aria-hidden />
                      {FIGURE_TITLES[f.name] ?? f.name}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </Section>
          )}

          {perf.rgb_comparison && (
            <Section title="RGB vs RGB + near-infrared" eyebrow="Ablation">
              <p className="text-sm leading-relaxed text-muted">{perf.rgb_comparison.conclusion}</p>
              <table className="ss-table mt-4 max-w-xl">
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th className="text-right">RGB</th>
                    <th className="text-right">RGB + NIR</th>
                  </tr>
                </thead>
                <tbody>
                  {METRIC_KEYS.map((k) => (
                    <tr key={k}>
                      <td>{LABELS[k]}</td>
                      <td className="text-right">{fmtPercent(perf.rgb_comparison!.rgb[k])}</td>
                      <td className="text-right">{fmtPercent(perf.rgb_comparison!.rgb_nir[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4 text-[10px] uppercase tracking-[0.14em] text-dim">
            <Clock3 size={12} aria-hidden /> Evaluation read from saved artifacts
            {m.evaluated_utc && <span>· {new Date(m.evaluated_utc).toLocaleDateString()}</span>}
          </div>
        </>
      )}
    </div>
  );
}
