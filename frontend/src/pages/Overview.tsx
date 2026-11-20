import { ArrowRight, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { HistoryList } from "@/components/analysis/HistoryList";
import { Section } from "@/components/common/ui";
import { GlobePanel } from "@/components/globe/GlobePanel";
import { NAV_ITEMS } from "@/components/layout/navigation";
import { useApiStatusContext } from "@/contexts/ApiStatusContext";

type Tone = "ok" | "warn" | "bad" | "idle";

function Readout({ label, tone, children }: { label: string; tone: Tone; children: ReactNode }) {
  const dot = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", idle: "bg-muted" }[tone];
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 border-b border-line py-3.5 text-sm last:border-b-0 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
      <dt className="text-muted">{label}</dt>
      <dd className="flex items-start gap-2.5">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
        <span className="min-w-0 break-words">{children}</span>
      </dd>
    </div>
  );
}

function PipelineStatus() {
  const { status, refresh } = useApiStatusContext();
  let api: ReactNode = "Checking…";
  let apiTone: Tone = "idle";
  let model: ReactNode = "Checking…";
  let modelTone: Tone = "idle";
  let evaluation: ReactNode = "Checking…";

  if (status.state === "offline") {
    api = status.message;
    apiTone = "bad";
    model = "Unknown while the API is unreachable.";
    evaluation = "Unknown while the API is unreachable.";
  } else if (status.state === "online") {
    const { health, ready } = status;
    api = `Online · v${health.version} · ${health.environment}`;
    apiTone = "ok";
    if (ready.ready) {
      model = `Loaded · v${ready.model_version ?? "unknown"} · ${ready.device ?? "unknown device"}`;
      modelTone = "ok";
      evaluation = (
        <>
          See <Link to="/performance" className="text-accent underline underline-offset-4">Model performance</Link>.
        </>
      );
    } else if (ready.state === "loading") {
      model = "Loading the model…";
      evaluation = "Available once the model has loaded.";
    } else {
      model = `Not loaded. ${ready.reason ?? ""}`.trim();
      modelTone = "warn";
      evaluation = "Unavailable until a trained model is loaded.";
    }
  }

  return (
    <Section
      title="Pipeline status"
      aside={
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <RefreshCw size={13} aria-hidden /> Check again
        </button>
      }
    >
      <dl className="border-t border-line">
        <Readout label="API" tone={apiTone}>{api}</Readout>
        <Readout label="Model" tone={modelTone}>{model}</Readout>
        <Readout label="Evaluation" tone="idle">{evaluation}</Readout>
      </dl>
    </Section>
  );
}

const DATASET_FACTS: Array<[string, string]> = [
  ["Source", "38-Cloud, Mohajerani & Saeedi (Simon Fraser University)"],
  ["Satellite", "Landsat 8"],
  ["Scenes", "38"],
  ["Patches", "384 × 384 px · 8,400 for training · 9,201 for testing"],
  ["Model input", "Red (band 4), Green (3), Blue (2), Near infrared (5)"],
  ["Labels", "Manual pixel-level cloud masks; thin cloud and haze count as cloud"],
  ["Licence", "Apache 2.0, as published in the dataset repository"],
];

export default function Overview() {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <header>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">StratoSense</h1>
          <p className="mt-3 text-xl text-accent">Satellite Cloud Intelligence, Pixel by Pixel.</p>
          <p className="mt-5 max-w-xl leading-relaxed text-muted">
            StratoSense segments clouds in four-band Landsat 8 imagery with a U-Net trained on the 38-Cloud dataset, then
            reports cloud coverage over the valid pixels of the scene.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Link
              to="/analyze"
              className="inline-flex items-center gap-2 rounded-md bg-accent px-4 py-2.5 text-sm font-medium text-accent-ink transition-opacity hover:opacity-90"
            >
              Open the analysis workspace <ArrowRight size={15} aria-hidden />
            </Link>
            <Link to="/samples" className="text-sm text-muted underline underline-offset-4 hover:text-ink">
              Browse sample scenes
            </Link>
          </div>
        </header>
        <GlobePanel />
      </div>

      <div className="mt-16 grid gap-12 lg:grid-cols-2">
        <PipelineStatus />
        <Section title="Training dataset">
          <dl className="border-t border-line">
            {DATASET_FACTS.map(([term, detail]) => (
              <div key={term} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 border-b border-line py-3.5 text-sm last:border-b-0 sm:grid-cols-[6rem_minmax(0,1fr)]">
                <dt className="text-muted">{term}</dt>
                <dd className="min-w-0 break-words">{detail}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      <div className="mt-14 grid gap-12 lg:grid-cols-2">
        <Section title="Recent analyses in this session">
          <HistoryList />
        </Section>
        <Section title="What’s inside">
          <ul className="border-t border-line">
            {NAV_ITEMS.filter((n) => n.id !== "overview").map(({ id, path, label, summary }) => (
              <li key={id} className="border-b border-line py-3 text-sm">
                <Link to={path} className="font-medium text-accent underline-offset-4 hover:underline">
                  {label}
                </Link>
                <span className="text-muted"> · {summary}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
