import type { ReactNode } from "react";
import { Section } from "@/components/common/ui";

function UNetDiagram() {
  const levels = [32, 64, 128, 256];
  return (
    <svg viewBox="0 0 560 250" role="img" className="w-full max-w-xl" aria-label="U-Net schematic: encoder blocks going down, bottleneck, decoder blocks coming up, with skip connections between matching levels">
      {levels.map((f, i) => {
        const y = 14 + i * 46;
        const wL = 190 - i * 18;
        return (
          <g key={f}>
            <rect x={20} y={y} width={wL} height={30} rx={4} fill="var(--panel)" stroke="var(--accent)" />
            <text x={30} y={y + 20} fontSize="12" fill="var(--text)">{`Encoder ${i + 1} · ${f}`}</text>
            <rect x={540 - wL} y={y} width={wL} height={30} rx={4} fill="var(--panel)" stroke="var(--accent-strong)" />
            <text x={550 - wL} y={y + 20} fontSize="12" fill="var(--text)">{`Decoder ${i + 1} · ${f}`}</text>
            <line x1={20 + wL} y1={y + 15} x2={540 - wL} y2={y + 15} stroke="var(--warn)" strokeDasharray="5 4" />
          </g>
        );
      })}
      <rect x={190} y={206} width={180} height={32} rx={4} fill="var(--panel)" stroke="var(--text-muted)" />
      <text x={205} y={227} fontSize="12" fill="var(--text)">Bottleneck · 512</text>
      <text x={228} y={196} fontSize="11" fill="var(--text-muted)">dashed: skip connections</text>
    </svg>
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
    <div className="mx-auto max-w-3xl space-y-12">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Methodology</h1>
        <p className="mt-3 leading-relaxed text-muted">
          How StratoSense turns four spectral bands into a pixel-level cloud mask, and how the result is measured.
        </p>
      </header>

      <Section title="Pipeline">
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
          <li>Read the four bands in the fixed order red, green, blue, near-infrared, and mark nodata pixels.</li>
          <li>Scale 16-bit values to 0–1 and normalize with statistics computed from the training scenes only.</li>
          <li>Run the U-Net on overlapping 384 × 384 tiles and blend overlaps with a smooth weight window.</li>
          <li>Threshold the per-pixel cloud score to get a mask, then count cloud pixels among the valid pixels.</li>
        </ol>
      </Section>

      <Section title="U-Net">
        <UNetDiagram />
        <dl className="mt-4">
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

      <Section title="Loss: binary cross-entropy + Dice">
        <p className="text-sm leading-relaxed text-muted">
          Training minimizes 0.5 × BCE + 0.5 × Dice loss. BCE gives smooth per-pixel gradients, while Dice measures region
          overlap directly and is not dominated by the more common class. Together they train stably and favour accurate
          cloud regions. Nodata pixels are excluded from both terms.
        </p>
      </Section>

      <Section title="Evaluation">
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
            scene by scene, then averaged over the 20 scenes. Validation scenes are held out whole from training so that
            neighbouring tiles never leak between sets, and the decision threshold is chosen on validation data only.
          </Term>
        </dl>
      </Section>

      <Section title="Limitations">
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted">
          <li>Trained on Landsat 8 Level-1 digital numbers; other sensors or processing levels are not validated.</li>
          <li>Thin cloud and haze are labelled as cloud in the training data, so the model treats them as cloud.</li>
          <li>The model segments clouds only: it does not predict weather and is not a meteorological product.</li>
          <li>Output scores are sigmoid values, not calibrated probabilities.</li>
          <li>Bright surfaces such as snow or sand can be confused with cloud; check results visually.</li>
          <li>Inference runs on a CPU, so very large images are limited in size and take longer.</li>
        </ul>
      </Section>
    </div>
  );
}
