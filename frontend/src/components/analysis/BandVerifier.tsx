import { CheckCircle2, Layers3, ScanLine } from "lucide-react";
import { useMemo, useState } from "react";
import { previewUrl } from "@/services/api";
import type { UploadResponse } from "@/types/api";
import { Badge, Button } from "@/components/common/ui";

const ROLES = ["Red", "Green", "Blue", "Near-infrared"] as const;

export function BandVerifier({
  upload,
  busy,
  onConfirm,
  onCancel,
}: {
  upload: UploadResponse;
  busy: boolean;
  onConfirm: (bandMap: number[], confirmed: boolean) => void;
  onCancel: () => void;
}) {
  const initial = upload.suggested_band_map ?? [1, 2, 3, 4];
  const [bands, setBands] = useState<number[]>(initial);
  const [confirmed, setConfirmed] = useState(false);
  const identified = upload.band_map_source === "metadata";

  const distinct = new Set(bands).size === 4;
  const wrongType = bands.filter((b) => upload.dtypes[b - 1] !== "uint16");
  const problem = !distinct
    ? "Choose four different bands."
    : wrongType.length
      ? `Band ${wrongType.join(", ")} is not 16-bit unsigned (uint16); the model cannot use it.`
      : null;
  const canRun = !problem && (identified || confirmed) && !busy;
  const options = useMemo(() => Array.from({ length: upload.band_count }, (_, i) => i + 1), [upload.band_count]);

  const facts: Array<[string, string]> = [
    ["Size", `${upload.width} × ${upload.height} px, ${upload.band_count} bands`],
    ["Sensor", upload.sensor ?? "Unknown (not stated in the file)"],
    ["CRS", upload.crs ?? "None"],
    ["Pixel size", upload.pixel_size ? `${upload.pixel_size[0]} × ${upload.pixel_size[1]}` : "Unknown"],
    ["Nodata", upload.nodata === null ? "Not declared (zero treated as nodata)" : String(upload.nodata)],
  ];

  return (
    <div className="ss-panel space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-active text-accent">
          <Layers3 size={18} aria-hidden />
        </span>
        <div className="min-w-0">
          <div className="ss-eyebrow">Band verification</div>
          <h3 className="break-all font-semibold tracking-tight">{upload.filename}</h3>
        </div>
        {identified ? <Badge tone="ok">Bands identified from file metadata</Badge> : <Badge tone="warn">Bands not identified in file</Badge>}
      </div>

      <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="ss-data-row">
            <dt>{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {upload.warnings.map((w) => (
        <p key={w} className="text-sm text-warn">
          {w}
        </p>
      ))}

      <div>
        <div className="flex items-center gap-2">
          <ScanLine size={14} className="text-accent" aria-hidden />
          <h4 className="text-sm font-medium">Assign the four bands</h4>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          {ROLES.map((role, i) => (
            <div key={role} className="rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-2">
              <label className="block text-sm">
                <span className="ss-eyebrow !text-muted">{role}</span>
                <select
                  className="ss-input mt-1.5 !py-1.5"
                  value={bands[i]}
                  onChange={(e) => setBands(bands.map((b, j) => (j === i ? Number(e.target.value) : b)))}
                >
                  {options.map((n) => (
                    <option key={n} value={n}>
                      Band {n}
                      {upload.band_descriptions[n - 1] ? ` (${upload.band_descriptions[n - 1]})` : ""} · {upload.dtypes[n - 1]}
                    </option>
                  ))}
                </select>
              </label>
              <img
                alt={`${role} band preview`}
                src={previewUrl(upload.upload_id, [bands[i]])}
                className="mt-2 aspect-square w-full rounded-lg border border-line bg-black object-contain"
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-4 rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-3 sm:flex-row sm:items-center">
          <img
            alt="Natural-colour preview of the selected red, green and blue bands"
            src={previewUrl(upload.upload_id, bands.slice(0, 3))}
            className="h-28 w-full rounded-lg border border-line bg-black object-cover sm:w-36"
          />
          <p className="max-w-md text-sm leading-relaxed text-muted">
            Check that this looks like a natural-colour view of the scene and that the near-infrared band looks like a
            plausible grayscale image. A wrong band order gives misleading results.
          </p>
        </div>
      </div>

      {!identified && (
        <label className="flex items-start gap-2.5 rounded-xl border border-line bg-[rgb(255_255_255/0.02)] p-3 text-sm">
          <input type="checkbox" className="mt-1 accent-[var(--accent)]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>I confirm these bands are Red, Green, Blue and Near-infrared, in that order.</span>
        </label>
      )}
      {problem && (
        <p role="alert" className="text-sm text-bad">
          {problem}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={!canRun} onClick={() => onConfirm(bands, confirmed)}>
          <CheckCircle2 size={15} aria-hidden /> Run cloud detection
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Choose a different file
        </Button>
      </div>
    </div>
  );
}
