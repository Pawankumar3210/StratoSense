import { Info, Pause, Play, RotateCcw } from "lucide-react";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/ui";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const EarthGlobe = lazy(() => import("./EarthGlobe"));

export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

function GlobeFallback({ note }: { note?: string }) {
  return (
    <div className="relative grid h-full w-full place-items-center overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgb(14_39_66),#02050a_70%)]">
      <span className="ss-hud-corner ss-hud-corner-tl !z-20" />
      <span className="ss-hud-corner ss-hud-corner-tr !z-20" />
      <span className="ss-hud-corner ss-hud-corner-bl !z-20" />
      <span className="ss-hud-corner ss-hud-corner-br !z-20" />
      <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(circle_at_50%_50%,transparent_0_31%,rgb(99_231_255/0.16)_31.3%,transparent_31.6%)]" />
      <div
        role="img"
        aria-label="Illustration of the Earth"
        className="relative aspect-square h-[76%] rounded-full shadow-[0_0_80px_12px_rgb(99_231_255/0.2)]"
        style={{
          backgroundImage: "url(/textures/earth-blue-marble-2k.jpg)",
          backgroundSize: "300% 100%",
          backgroundPosition: "38% 50%",
        }}
      />
      <span className="ss-mono pointer-events-none absolute left-3 top-3 text-[9px] uppercase tracking-[0.16em] text-accent/70">Orbital view</span>
      {note && <p className="absolute bottom-3 left-3 right-3 text-center text-xs text-muted">{note}</p>}
    </div>
  );
}

export function GlobePanel() {
  const reduced = useReducedMotion();
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [webgl] = useState(hasWebGL);
  const [paused, setPaused] = useState(reduced);
  const [info, setInfo] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => setPaused(reduced), [reduced]);

  useEffect(() => {
    const el = host.current;
    if (!el || typeof IntersectionObserver === "undefined") return setVisible(true);
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div>
      <div ref={host} className="relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-bg" data-testid="globe-host">
        {webgl && visible ? (
          <Suspense fallback={<GlobeFallback />}>
            <EarthGlobe paused={paused} resetSignal={resetSignal} />
          </Suspense>
        ) : (
          <GlobeFallback note={webgl ? undefined : "3D view unavailable: this browser has no WebGL support."} />
        )}
        <span className="ss-mono pointer-events-none absolute right-3 top-3 z-20 rounded-full border border-line bg-bg/70 px-2 py-0.5 text-[9px] uppercase tracking-[0.14em] text-muted backdrop-blur-sm">
          Decorative
        </span>
        {info && (
          <div className="absolute inset-x-3 bottom-3 z-20 rounded-xl border border-line-strong bg-bg-raised/95 p-3 text-xs leading-relaxed shadow-[var(--shadow)] backdrop-blur-md">
            <strong className="text-ink">Illustration.</strong> The Earth, cloud layer and orbiting marker are decorative.
            The marker is not live satellite telemetry, and the clouds are not model output. Landsat 8 itself flies a
            sun-synchronous, near-polar orbit at about 705 km.
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-1 text-[10px] text-muted">
        <span className="mr-auto uppercase tracking-[0.1em]">Illustration · drag to rotate, scroll to zoom</span>
        {webgl && (
          <>
            <Button variant="ghost" aria-label={paused ? "Resume animation" : "Pause animation"} onClick={() => setPaused((p) => !p)} className="ss-btn-icon">
              {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
            </Button>
            <Button variant="ghost" aria-label="Reset camera" onClick={() => setResetSignal((n) => n + 1)} className="ss-btn-icon">
              <RotateCcw size={15} aria-hidden />
            </Button>
          </>
        )}
        <Button variant="ghost" aria-label="Mission information" aria-pressed={info} onClick={() => setInfo((v) => !v)} className="ss-btn-icon">
          <Info size={15} aria-hidden />
        </Button>
      </div>
    </div>
  );
}
