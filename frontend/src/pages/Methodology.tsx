import { Boxes, GitBranch, ScanLine, Sigma } from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader, Section, Stat } from "@/components/common/ui";

function UNetDiagram() {
  const levels = [32, 64, 128, 256];
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-[radial-gradient(80%_100%_at_50%_0%,var(--accent-soft),transparent_70%)] p-3">
      <svg
        viewBox="0 0 560 250"
        role="img"
        className="mx-auto w-full max-w-xl"
        aria-label="U-Net schematic: encoder blocks going down, bottleneck, decoder blocks coming up, with skip connections between matching levels"
      >
        <defs>
          <linearGradient id="ss-unet-enc" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.2" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0.04" />
          </linearGradient>
          <linearGradient id="ss-unet-dec" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent-strong)" stopOpacity="0.2" />
            <stop offset="1" stopColor="var(--accent-strong)" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        {levels.map((f, i) => {
          const y = 14 + i * 46;
          const wL = 190 - i * 18;
          return (
            <g key={f}>
              <rect x={20} y={y} width={wL} height={30} rx={5} fill="url(#ss-unet-enc)" stroke="var(--accent)" strokeOpacity="0.8" />
              <text x={30} y={y + 20} fontSize="11" fill="var(--text)" fontFamily="var(--font-mono)">{`ENC ${i + 1} · ${f}`}</text>
              <rect x={540 - wL} y={y} width={wL} height={30} rx={5} fill="url(#ss-unet-dec)" stroke="var(--accent-strong)" strokeOpacity="0.8" />
              <text x={550 - wL} y={y + 20} fontSize="11" fill="var(--text)" fontFamily="var(--font-mono)" textAnchor="end">{`DEC ${i + 1} · ${f}`}</text>
              <line x1={20 + wL} y1={y + 15} x2={540 - wL} y2={y + 15} stroke="var(--warn)" strokeOpacity="0.65" strokeDasharray="5 4" />
            </g>
          );
        })}
        <rect x={190} y={206} width={180} height={32} rx={5} fill="var(--panel-strong)" stroke="var(--text-muted)" />
        <text x={280} y={227} fontSize="11" fill="var(--text)" fontFamily="var(--font-mono)" textAnchor="middle">BOTTLENECK · 512</text>
        <text x={280} y={196} fontSize="10" fill="var(--text-muted)" textAnchor="middle">dashed: skip connections</text>
      </svg>
    </div>
  );
}

function Term({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="border-t border-line py-3">
      <dt className="font-medium">{name}</dt>
      <dd className="mt-1 text-sm leading-relaxed text-muted">{children}</dd>
    </div>
  );
}

export default function Methodology() {
  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Method / segmentation pipeline"
        title="Methodology"
        description="How StratoSense turns four spectral bands into a pixel-level cloud mask, and how the result is measured."
        aside={
          <div className="flex flex-wrap gap-2">
            <span className="ss-chip ss-chip-accent">U-Net</span>
            <span className="ss-chip">BCE + Dice</span>
            <span className="ss-chip">Scene-level</span>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Input" value="4-band" note="R · G · B · NIR" />
        <Stat label="Output" value="1 mask" note="per-pixel logits" tone="muted" />
        <Stat label="Loss" value="0.5/0.5" note="BCE + Dice" />
        <Stat label="Threshold" value="0.40" note="validation-selected" tone="ok" />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Section title="Pipeline" eyebrow="Processing">
          <ol className="space-y-3">
            {[
              ["Read", "Read the four bands in the fixed order red, green, blue, near-infrared, and mark nodata pixels."],
              ["Scale", "Scale 16-bit values to 0–1 and normalize with statistics computed from the training scenes only."],
              ["Infer", "Run the U-Net on overlapping 384 × 384 tiles and blend overlaps with a smooth weight window."],
              ["Report", "Threshold the per-pixel cloud score to get a mask, then count cloud pixels among the valid pixels."],
            ].map(([step, text], i) => (
              <li key={step} className="flex gap-3">
                <span className="ss-mono grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line bg-active text-[10px] text-accent">
                  0{i + 1}
                </span>
                <div>
                  <div className="text-sm font-medium">{step}</div>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Evaluation" eyebrow="Metrics">
          <dl>
            <Term name="IoU">TP / (TP + FP + FN): overlap between predicted and reference cloud divided by their union.</Term>
            <Term name="Dice">2·TP / (2·TP + FP + FN): similar to IoU, weighting the overlap more.</Term>
            <Term name="Precision and recall">
              Precision = TP / (TP + FP): of the pixels called cloud, how many are. Recall = TP / (TP + FN): of the real
              cloud pixels, how many were found.
            </Term>
            <Term name="Pixel accuracy">(TP + TN) / all pixels. It can look high when most of a scene is clear.</Term>
            <Term name="Scene-level protocol">
              Official test patches are stitched back into complete scenes and scored against the full reference masks,
              scene by scene, then averaged over the 20 scenes. Validation scenes are held out whole from training so
              that neighbouring tiles never leak between sets, and the decision threshold is chosen on validation data
              only.
            </Term>
          </dl>
        </Section>
      </div>

      <Section title="U-Net" eyebrow="Architecture">
        <UNetDiagram />
        <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
          <Term name="Encoder and decoder">
            The encoder repeatedly applies convolutions and halves the resolution, learning increasingly abstract
            features. The decoder upsamples back to full resolution to produce one prediction per pixel.
          </Term>
          <Term name="Skip connections">
            Each decoder level receives the feature map from the encoder level at the same resolution. This restores the
            fine spatial detail lost by pooling, which is why cloud edges stay sharp.
          </Term>
        </dl>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Loss: binary cross-entropy + Dice" eyebrow="Objective">
          <p className="text-sm leading-relaxed text-muted">
            Training minimizes 0.5 × BCE + 0.5 × Dice loss. BCE gives smooth per-pixel gradients, while Dice measures
            region overlap directly and is not dominated by the more common class. Together they train stably and favour
            accurate cloud regions. Nodata pixels are excluded from both terms.
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            {[
              ["BCE", "0.5", Sigma],
              ["Dice", "0.5", GitBranch],
              ["Nodata", "excluded", Boxes],
            ].map(([label, value, Icon]) => (
              <div key={label as string} className="rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-3 text-center">
                <Icon size={14} className="mx-auto text-accent" aria-hidden />
                <div className="mt-2 text-sm font-medium">{value as string}</div>
                <div className="ss-stat-label">{label as string}</div>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Limitations" eyebrow="Scope">
          <ul className="space-y-2 text-sm leading-relaxed text-muted">
            {[
              "Trained on Landsat 8 Level-1 digital numbers; other sensors or processing levels are not validated.",
              "Thin cloud and haze are labelled as cloud in the training data, so the model treats them as cloud.",
              "The model segments clouds only: it does not predict weather and is not a meteorological product.",
              "Output scores are sigmoid values, not calibrated probabilities.",
              "Bright surfaces such as snow or sand can be confused with cloud; check results visually.",
              "Inference runs on a CPU, so very large images are limited in size and take longer.",
            ].map((item) => (
              <li key={item} className="flex gap-2.5">
                <ScanLine size={13} className="mt-1 shrink-0 text-warn" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}
