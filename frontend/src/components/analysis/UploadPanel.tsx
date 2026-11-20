import { UploadCloud } from "lucide-react";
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
        className={`rounded-md border border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? "border-accent bg-active" : "border-line"
        } ${disabled ? "opacity-50" : ""}`}
      >
        <UploadCloud className="mx-auto text-accent" size={28} aria-hidden />
        <p className="mt-3 font-medium">Drop a four-band GeoTIFF here</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted">
          Required band order: <strong className="text-ink">Red, Green, Blue, Near-infrared</strong>. 16-bit unsigned
          values, as in Landsat 8 Level-1 data. You will verify the bands before anything runs.
        </p>
        <button
          type="button"
          disabled={disabled}
          onClick={() => input.current?.click()}
          className="mt-4 rounded-md border border-line px-3.5 py-2 text-sm font-medium transition-colors hover:bg-active disabled:cursor-not-allowed"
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
