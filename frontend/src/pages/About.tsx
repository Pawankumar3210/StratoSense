import { Check, Compass, Database, Code2, ShieldCheck } from "lucide-react";
import { PageHeader, Section, Stat } from "@/components/common/ui";

export default function About() {
  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Project / field notes"
        title="About StratoSense"
        description="StratoSense is an Earth-observation project that applies deep-learning semantic segmentation to multispectral satellite imagery. It detects cloud-covered pixels in four-band Landsat-8-style images and estimates cloud coverage, with results you can inspect, compare and export."
        aside={
          <div className="flex items-center gap-2 rounded-xl border border-line bg-[rgb(255_255_255/0.02)] px-3 py-2">
            <Compass size={15} className="text-accent" aria-hidden />
            <span className="ss-mono text-[10px] uppercase tracking-[0.14em] text-muted">Research interface</span>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Task" value="Segmentation" note="cloud / clear" />
        <Stat label="Sensor" value="Landsat 8" note="four bands" tone="muted" />
        <Stat label="Dataset" value="38-Cloud" note="scene split" />
        <Stat label="Inference" value="CPU" note="server-side" tone="muted" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <Section title="What it does and does not do" eyebrow="Scope">
          <ul className="space-y-3 text-sm leading-relaxed text-muted">
            <li className="flex gap-3">
              <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-hidden />
              <span>It segments clouds in uploaded four-band GeoTIFFs and in 38-Cloud samples.</span>
            </li>
            <li className="flex gap-3">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
              <span>It does not forecast weather, track satellites in real time, or replace professional meteorological systems.</span>
            </li>
            <li className="flex gap-3">
              <Database size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <span>Coverage numbers are model predictions; see the Methodology page for limitations.</span>
            </li>
            <li className="flex gap-3">
              <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-hidden />
              <span>Uploads and results are stored temporarily on the server and deleted automatically. There are no accounts.</span>
            </li>
          </ul>
        </Section>

        <Section title="Credits and sources" eyebrow="Attribution">
          <ul className="space-y-3 text-sm leading-relaxed text-muted">
            <li className="flex gap-3">
              <Database size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <span>Training data: 38-Cloud by S. Mohajerani and P. Saeedi (Apache 2.0).</span>
            </li>
            <li className="flex gap-3">
              <Compass size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <span>
                Globe texture: an equirectangular Blue Marble Earth image distributed with the MIT-licensed three-globe
                package; the Blue Marble imagery originates from NASA Earth Observatory. Confirm provenance on NASA’s
                Visible Earth site before redistributing.
              </span>
            </li>
            <li className="flex gap-3">
              <Code2 size={15} className="mt-0.5 shrink-0 text-accent" aria-hidden />
              <span>Typeface: IBM Plex Sans (SIL Open Font License). 3D rendering with Three.js and React Three Fiber.</span>
            </li>
            <li className="flex gap-3">
              <Check size={15} className="mt-0.5 shrink-0 text-ok" aria-hidden />
              <span>Team members and course details are listed in the repository README.</span>
            </li>
          </ul>
        </Section>
      </div>

      <div className="ss-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="ss-eyebrow">Signal</div>
          <p className="mt-1 text-sm text-muted">Built for inspection, comparison and honest reporting.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="ss-chip ss-chip-accent">PyTorch</span>
          <span className="ss-chip">FastAPI</span>
          <span className="ss-chip">React</span>
          <span className="ss-chip">38-Cloud</span>
        </div>
      </div>
    </div>
  );
}
