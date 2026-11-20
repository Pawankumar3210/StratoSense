import { Link } from "react-router-dom";
import { SampleCard } from "@/components/analysis/SampleCard";
import { EmptyState, ErrorMessage, Spinner } from "@/components/common/ui";
import { useSamples } from "@/hooks/useSamples";

export default function Gallery() {
  const { result, reload } = useSamples();
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="text-3xl font-semibold tracking-tight">Sample library</h1>
      <p className="mt-3 max-w-2xl leading-relaxed text-muted">
        Real patches from the 38-Cloud dataset. Each has the four-band input the model needs (red, green, blue,
        near-infrared) and, where shown, the dataset’s manually labelled reference mask for comparison.
      </p>
      <div className="mt-8">
        {result.state === "loading" && <Spinner label="Loading samples…" />}
        {result.state === "error" && <ErrorMessage onRetry={reload}>{result.message}</ErrorMessage>}
        {result.state === "ready" && result.samples.length === 0 && (
          <EmptyState title="No sample images are available on this server">
            Samples are prepared from the dataset with <code>python -m ml.prepare_samples</code>. Until then you can{" "}
            <Link to="/analyze" className="text-accent underline underline-offset-4">
              upload your own GeoTIFF
            </Link>
            .
          </EmptyState>
        )}
        {result.state === "ready" && result.samples.length > 0 && (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {result.samples.map((s) => (
              <SampleCard
                key={s.id}
                sample={s}
                action={
                  <Link
                    to={`/analyze?sample=${s.id}`}
                    className="rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-accent-ink hover:opacity-90"
                  >
                    Analyze this sample
                  </Link>
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
