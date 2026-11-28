import { FileUp, ScanLine, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";

export function UploadPanel({ disabled, onFile }: { disabled?: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function accept(file: File | undefined) {
    if (!file) return;
    if (!/\.tiff?$/i.test(file.name)) {
      setProblem("Please choose a GeoTIFF file (.tif or .tiff). Ordinary photos are not valid input.");
      return;
    }
    setProblem(null);
    onFile(file);
  }

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) accept(e.dataTransfer.files[0]);
        }}
        data-dragging={dragging}
        className={`ss-drop px-6 py-10 text-center ${disabled ? "opacity-50" : ""}`}
      >
        <div className="relative mx-auto grid h-14 w-14 place-items-center">
          <span className="absolute inset-0 rounded-full border border-dashed border-line-strong" />
          <span className="absolute inset-2 rounded-full bg-accent-soft" />
          <UploadCloud className="relative text-accent" size={24} aria-hidden />
        </div>
        <p className="mt-4 font-medium tracking-tight">Drop a four-band GeoTIFF here</p>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-muted">
          Required band order: <strong className="text-ink">Red, Green, Blue, Near-infrared</strong>. 16-bit unsigned
          values, as in Landsat 8 Level-1 data. You will verify the bands before anything runs.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[10px] uppercase tracking-[0.12em] text-dim">
          <span className="ss-chip"><FileUp size={11} aria-hidden /> .tif / .tiff</span>
          <span className="ss-chip"><ScanLine size={11} aria-hidden /> 4 bands</span>
          <span className="ss-chip">uint16</span>
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className="ss-btn ss-btn-secondary mt-5 !px-4 !py-2"
        >
          Choose file
        </button>
        <input
          ref={input}
          type="file"
          accept=".tif,.tiff,image/tiff"
          aria-label="GeoTIFF file"
          className="sr-only"
          onChange={(e) => {
            accept(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {problem && (
        <p role="alert" className="mt-2 text-sm text-bad">
          {problem}
        </p>
      )}
    </div>
  );
}
