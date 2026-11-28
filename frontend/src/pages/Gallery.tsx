import { ArrowUpRight, Images, ScanSearch } from "lucide-react";
import { Link } from "react-router-dom";
import { SampleCard } from "@/components/analysis/SampleCard";
import { EmptyState, ErrorMessage, PageHeader, Spinner, Stat } from "@/components/common/ui";
import { useSamples } from "@/hooks/useSamples";

export default function Gallery() {
  const { result, reload } = useSamples();
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Archive / 38-Cloud"
        title="Sample library"
        description="Real patches from the 38-Cloud dataset. Each has the four-band input the model needs (red, green, blue, near-infrared) and, where shown, the dataset’s manually labelled reference mask for comparison."
        aside={
          <Link to="/analyze" className="ss-btn ss-btn-primary !px-4 !py-2.5">
            Open analysis <ScanSearch size={15} aria-hidden />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Source" value="38-Cloud" note="Landsat 8 patches" />
        <Stat label="Tile size" value="384²" note="pixels per sample" tone="muted" />
        <Stat label="Input bands" value="04" note="R · G · B · NIR" />
        <Stat label="Masks" value="Manual" note="pixel-level labels" tone="ok" />
      </div>

      <div>
        {result.state === "loading" && <Spinner label="Loading samples…" />}
        {result.state === "error" && <ErrorMessage onRetry={reload}>{result.message}</ErrorMessage>}
        {result.state === "ready" && result.samples.length === 0 && (
          <EmptyState title="No sample images are available on this server">
            Samples are prepared from the dataset with <code>python -m ml.prepare_samples</code>. Until then you can{" "}
            <Link to="/analyze" className="ss-link">
              upload your own GeoTIFF
            </Link>
            .
          </EmptyState>
        )}
        {result.state === "ready" && result.samples.length > 0 && (
          <>
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="ss-kicker">Reference gallery</div>
              <span className="ss-mono text-[10px] text-dim">
                {result.samples.length} {result.samples.length === 1 ? "sample" : "samples"}
              </span>
            </div>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {result.samples.map((s) => (
                <SampleCard
                  key={s.id}
                  sample={s}
                  action={
                    <Link to={`/analyze?sample=${s.id}`} className="ss-btn ss-btn-primary !px-3 !py-1.5 !text-xs">
                      Analyze this sample <ArrowUpRight size={13} aria-hidden />
                    </Link>
                  }
                />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-line pt-4 text-[10px] uppercase tracking-[0.14em] text-dim">
        <Images size={12} aria-hidden /> Validation-scene patches · reference masks included where available
      </div>
    </div>
  );
}
