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

/** Static stand-in: used while the 3D scene loads, without WebGL, and for assistive tech. */
function GlobeFallback({ note }: { note?: string }) {
  return (
    <div className="grid h-full w-full place-items-center bg-bg">
      <div
        role="img"
        aria-label="Illustration of the Earth"
        className="aspect-square h-[78%] rounded-full shadow-[0_0_60px_8px_rgb(104_175_255/0.25)]"
        style={{
          backgroundImage: "url(/textures/earth-blue-marble-2k.jpg)",
          backgroundSize: "300% 100%",
          backgroundPosition: "38% 50%",
        }}
      />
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

  // Load the 3D scene only once the panel is on screen, keeping first paint light.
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
      <div ref={host} className="relative aspect-[4/3] overflow-hidden rounded-md border border-line bg-bg" data-testid="globe-host">
        {webgl && visible ? (
          <Suspense fallback={<GlobeFallback />}>
            <EarthGlobe paused={paused} resetSignal={resetSignal} />
          </Suspense>
        ) : (
          <GlobeFallback note={webgl ? undefined : "3D view unavailable: this browser has no WebGL support."} />
        )}
        {info && (
          <div className="absolute inset-x-3 bottom-3 rounded-md border border-line bg-raised/95 p-3 text-xs leading-relaxed">
            <strong className="text-ink">Illustration.</strong> The Earth, cloud layer and orbiting marker are decorative.
            The marker is not live satellite telemetry, and the clouds are not model output. Landsat 8 itself flies a
            sun-synchronous, near-polar orbit at about 705 km.
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-1 text-xs text-muted">
        <span className="mr-auto">Illustration · drag to rotate, scroll to zoom</span>
        {webgl && (
          <>
            <Button variant="ghost" aria-label={paused ? "Resume animation" : "Pause animation"} onClick={() => setPaused((p) => !p)} className="!p-1.5">
              {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
            </Button>
            <Button variant="ghost" aria-label="Reset camera" onClick={() => setResetSignal((n) => n + 1)} className="!p-1.5">
              <RotateCcw size={15} aria-hidden />
            </Button>
          </>
        )}
        <Button variant="ghost" aria-label="Mission information" aria-pressed={info} onClick={() => setInfo((v) => !v)} className="!p-1.5">
          <Info size={15} aria-hidden />
        </Button>
      </div>
    </div>
  );
}
