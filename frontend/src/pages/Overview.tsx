import { ArrowRight, ArrowUpRight, Check, Database, Orbit, RefreshCw, Satellite, ScanLine } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { HistoryList } from "@/components/analysis/HistoryList";
import { Section, Stat } from "@/components/common/ui";
import { GlobePanel } from "@/components/globe/GlobePanel";
import { NAV_ITEMS } from "@/components/layout/navigation";
import { useApiStatusContext } from "@/contexts/ApiStatusContext";

type Tone = "ok" | "warn" | "bad" | "idle";

function Readout({ label, tone, children }: { label: string; tone: Tone; children: ReactNode }) {
  const dot = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", idle: "bg-muted" }[tone];
  return (
    <div className="grid grid-cols-[5.2rem_minmax(0,1fr)] gap-x-4 border-b border-line py-3.5 text-sm last:border-b-0">
      <dt className="ss-mono pt-0.5 text-[10px] uppercase tracking-[0.12em] text-dim">{label}</dt>
      <dd className="flex min-w-0 items-start gap-2.5">
        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dot} ${tone === "ok" ? "shadow-[0_0_10px_var(--ok)]" : ""}`} aria-hidden />
        <span className="min-w-0 break-words leading-relaxed">{children}</span>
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
          See <Link to="/performance" className="ss-link">Model performance</Link>.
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
      eyebrow="System link"
      aside={
        <button
          type="button"
          onClick={refresh}
          className="ss-btn ss-btn-ghost !px-2.5 !py-1.5 !text-xs"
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
      <div className="mt-4 flex items-center gap-2 text-[11px] text-dim">
        <Check size={13} className="text-ok" aria-hidden />
        Status is read directly from the backend health and readiness endpoints.
      </div>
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

const HERO_STATS = [
  { label: "Scenes", value: "38", note: "Landsat 8" },
  { label: "Training patches", value: "8,400", note: "384 px tiles" },
  { label: "Spectral bands", value: "04", note: "R · G · B · NIR" },
  { label: "Architecture", value: "U-Net", note: "From scratch" },
];

export default function Overview() {
  return (
    <div className="space-y-8 lg:space-y-10">
      <section className="ss-hero grid gap-8 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-stretch">
        <div className="flex flex-col justify-center py-2">
          <div className="ss-kicker">Orbital cloud intelligence / mission 01</div>
          <h1 className="ss-display ss-grad-text mt-5 max-w-full text-[clamp(3rem,6vw,5.4rem)]">StratoSense</h1>
          <p className="mt-5 text-xl font-medium tracking-tight text-accent sm:text-2xl">
            Satellite Cloud Intelligence, Pixel by Pixel.
          </p>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
            StratoSense segments clouds in four-band Landsat 8 imagery with a U-Net trained on the 38-Cloud dataset, then
            reports cloud coverage over the valid pixels of the scene.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              to="/analyze"
              className="ss-btn ss-btn-primary !px-4 !py-2.5"
            >
              Open the analysis workspace <ArrowRight size={15} aria-hidden />
            </Link>
            <Link to="/samples" className="ss-btn ss-btn-secondary !px-4 !py-2.5">
              Browse sample scenes <ArrowUpRight size={14} aria-hidden />
            </Link>
          </div>

          <div className="mt-8 grid max-w-xl grid-cols-2 gap-2.5 sm:grid-cols-4">
            {HERO_STATS.map((s) => (
              <Stat key={s.label} label={s.label} value={s.value} note={s.note} tone={s.label === "Architecture" ? "muted" : "accent"} />
            ))}
          </div>
        </div>

        <div className="relative flex flex-col">
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="ss-eyebrow">Orbital view</span>
            <span className="ss-mono flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-dim">
              <Orbit size={11} aria-hidden /> Illustrative
            </span>
          </div>
          <div className="ss-panel ss-panel-flush ss-hud relative flex-1 overflow-hidden p-2">
            <span className="ss-hud-corner ss-hud-corner-tl" />
            <span className="ss-hud-corner ss-hud-corner-tr" />
            <span className="ss-hud-corner ss-hud-corner-bl" />
            <span className="ss-hud-corner ss-hud-corner-br" />
            <GlobePanel />
          </div>
          <div className="mt-2 flex items-center justify-between px-1">
            <span className="ss-mono text-[9px] uppercase tracking-[0.14em] text-dim">Decorative globe · not live telemetry</span>
            <span className="ss-mono text-[9px] text-dim">38-Cloud / LC08</span>
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <PipelineStatus />
        <Section title="Training dataset" eyebrow="Corpus">
          <dl className="border-t border-line">
            {DATASET_FACTS.map(([term, detail]) => (
              <div key={term} className="grid grid-cols-[5.2rem_minmax(0,1fr)] gap-x-4 border-b border-line py-3 text-sm last:border-b-0 sm:grid-cols-[6.2rem_minmax(0,1fr)]">
                <dt className="ss-mono pt-0.5 text-[10px] uppercase tracking-[0.1em] text-dim">{term}</dt>
                <dd className="min-w-0 break-words leading-relaxed">{detail}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex items-center gap-2 text-[11px] text-dim">
            <Database size={13} className="text-accent" aria-hidden />
            Scene-level split · nodata excluded from coverage and metrics.
          </div>
        </Section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <Section title="Recent analyses in this session" eyebrow="Session buffer">
          <HistoryList />
        </Section>
        <Section title="What’s inside" eyebrow="Modules">
          <ul className="border-t border-line">
            {NAV_ITEMS.filter((n) => n.id !== "overview").map(({ id, path, label, summary, icon: Icon }) => (
              <li key={id} className="border-b border-line py-3 text-sm last:border-b-0">
                <Link to={path} className="group flex items-start gap-3">
                  <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-[rgb(255_255_255/0.025)] text-muted transition-colors group-hover:border-line-strong group-hover:text-accent">
                    <Icon size={13} aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="font-medium text-accent underline-offset-4 group-hover:underline">{label}</span>
                    <span className="block text-xs leading-relaxed text-muted">{summary}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[10px] uppercase tracking-[0.14em] text-dim">
        <span className="flex items-center gap-2"><Satellite size={12} aria-hidden /> Landsat 8 · Operational Land Imager</span>
        <span className="flex items-center gap-2"><ScanLine size={12} aria-hidden /> Pixel-level segmentation · 384 px tiles</span>
      </div>
    </div>
  );
}
