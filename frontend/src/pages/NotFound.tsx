import { ArrowLeft, Orbit } from "lucide-react";
import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="ss-page mx-auto flex min-h-[60vh] max-w-3xl items-center">
      <div className="w-full">
        <div className="ss-kicker">Signal lost / 404</div>
        <div className="mt-6 flex items-center gap-5">
          <div className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full border border-line-strong bg-[radial-gradient(circle,var(--accent-soft),transparent_70%)]">
            <span className="ss-orbit absolute inset-2 rounded-full border border-dashed border-accent/40" />
            <Orbit size={24} className="text-accent" aria-hidden />
          </div>
          <div>
            <h1 className="ss-display text-4xl">Page not found</h1>
            <p className="mt-3 text-muted">That address doesn’t match any StratoSense page.</p>
          </div>
        </div>
        <Link to="/" className="ss-btn ss-btn-primary mt-8 !px-4 !py-2.5">
          <ArrowLeft size={15} aria-hidden /> Go to the overview
        </Link>
      </div>
    </div>
  );
}
