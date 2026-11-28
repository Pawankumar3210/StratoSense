import { Minus, Plus, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { Button, Slider } from "@/components/common/ui";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { absoluteUrl } from "@/services/api";
import type { AnalysisResponse } from "@/types/api";

const MAX_SCALE = 8;
const REVEAL_MS = 1500;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function useLoadedSrc(src: string): string | null {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => !cancelled && setShown(src);
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  return shown;
}

interface View {
  scale: number;
  x: number;
  y: number;
}
const HOME: View = { scale: 1, x: 0, y: 0 };

function constrain(v: View, w: number, h: number): View {
  return { scale: v.scale, x: clamp(v.x, w * (1 - v.scale), 0), y: clamp(v.y, h * (1 - v.scale), 0) };
}

export function ResultViewer({ analysis, threshold }: { analysis: AnalysisResponse; threshold: number }) {
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const raf = useRef<number | null>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const [split, setSplit] = useState(reduced ? 50 : 100);
  const [revealing, setRevealing] = useState(false);
  const [opacity, setOpacity] = useState(0.85);
  const [showMask, setShowMask] = useState(true);
  const [showProb, setShowProb] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const [view, setView] = useState<View>(HOME);

  const { image_urls: urls, analysis_id: id } = analysis;
  const rgbSrc = absoluteUrl(urls.rgb);
  const cloudShown = useLoadedSrc(absoluteUrl(urls.cloud_layer, { threshold }));
  const probSrc = absoluteUrl(urls.probability);
  const refSrc = urls.ground_truth ? absoluteUrl(urls.ground_truth) : null;
  const aspect = analysis.width / analysis.height;

  const stopReveal = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    setRevealing(false);
  }, []);

  useEffect(() => {
    setView(HOME);
    if (reduced) {
      setSplit(50);
      return;
    }
    setSplit(100);
    setRevealing(true);
    const start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / REVEAL_MS, 0, 1);
      setSplit(100 - 50 * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf.current = requestAnimationFrame(step);
      else stopReveal();
    };
    raf.current = requestAnimationFrame(step);
    return stopReveal;
  }, [id, reduced, stopReveal]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      setView((v) => {
        const scale = clamp(v.scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1, MAX_SCALE);
        const k = scale / v.scale;
        return constrain({ scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }, rect.width, rect.height);
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const zoomBy = (factor: number) => {
    const rect = stage.current?.getBoundingClientRect();
    if (!rect) return;
    setView((v) => {
      const scale = clamp(v.scale * factor, 1, MAX_SCALE);
      const k = scale / v.scale;
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      return constrain({ scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }, rect.width, rect.height);
    });
  };

  const splitFromPointer = (clientX: number) => {
    const rect = stage.current!.getBoundingClientRect();
    return clamp(((clientX - rect.left - view.x) / (view.scale * rect.width)) * 100, 0, 100);
  };

  const onHandleDown = (e: ReactPointerEvent) => {
    e.stopPropagation();
    stopReveal();
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e: ReactPointerEvent) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) setSplit(splitFromPointer(e.clientX));
  };
  const onHandleKey = (e: KeyboardEvent) => {
    const delta = e.key === "ArrowLeft" ? -2 : e.key === "ArrowRight" ? 2 : 0;
    if (!delta) return;
    e.preventDefault();
    stopReveal();
    setSplit((s) => clamp(s + delta, 0, 100));
  };

  const onPanDown = (e: ReactPointerEvent) => {
    if (view.scale <= 1) return;
    stage.current?.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  };
  const onPanMove = (e: ReactPointerEvent) => {
    if (!drag.current || !stage.current) return;
    const rect = stage.current.getBoundingClientRect();
    const d = drag.current;
    setView((v) => constrain({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }, rect.width, rect.height));
  };
  const onPanUp = () => {
    drag.current = null;
  };

  const resetView = () => {
    stopReveal();
    setView(HOME);
    setSplit(50);
  };

  const rightLayer = showProb ? probSrc : showRef && refSrc ? refSrc : showMask ? cloudShown : null;
  const rightIsOverlay = !showProb && !(showRef && refSrc);
  const pixelated = view.scale > 3;

  return (
    <div className="ss-panel ss-panel-flush overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-3 sm:px-4" role="toolbar" aria-label="Viewer controls">
        <Button aria-pressed={showMask} onClick={() => setShowMask((v) => !v)} className={showMask ? "!border-accent !bg-accent-soft !text-accent" : ""}>
          Cloud mask
        </Button>
        <Button aria-pressed={showProb} onClick={() => setShowProb((v) => !v)} className={showProb ? "!border-accent !bg-accent-soft !text-accent" : ""}>
          Probability map
        </Button>
        {refSrc && (
          <Button aria-pressed={showRef} onClick={() => setShowRef((v) => !v)} className={showRef ? "!border-accent !bg-accent-soft !text-accent" : ""}>
            Reference mask
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)} disabled={view.scale <= 1} className="ss-btn-icon">
            <Minus size={16} aria-hidden />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-muted" aria-live="polite">
            {Math.round(view.scale * 100)}%
          </span>
          <Button variant="ghost" aria-label="Zoom in" onClick={() => zoomBy(1.5)} disabled={view.scale >= MAX_SCALE} className="ss-btn-icon">
            <Plus size={16} aria-hidden />
          </Button>
          <Button variant="ghost" aria-label="Reset view" onClick={resetView} className="ss-btn-icon">
            <RotateCcw size={16} aria-hidden />
          </Button>
        </div>
      </div>

      <div className="p-3 sm:p-4">
        <div
          ref={stage}
          data-testid="viewer-stage"
          className={`relative mx-auto touch-none select-none overflow-hidden rounded-xl border border-line bg-black ${
            view.scale > 1 ? "cursor-grab active:cursor-grabbing" : ""
          }`}
          style={{ aspectRatio: String(aspect), width: `min(100%, calc(64vh * ${aspect}))` }}
          onPointerDown={onPanDown}
          onPointerMove={onPanMove}
          onPointerUp={onPanUp}
          onPointerCancel={onPanUp}
        >
          <span className="ss-hud-corner ss-hud-corner-tl !z-20" />
          <span className="ss-hud-corner ss-hud-corner-tr !z-20" />
          <span className="ss-hud-corner ss-hud-corner-bl !z-20" />
          <span className="ss-hud-corner ss-hud-corner-br !z-20" />
          <div
            className="absolute inset-0 origin-top-left"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
          >
            <img
              src={rgbSrc}
              alt="Original RGB composite"
              draggable={false}
              className="absolute inset-0 h-full w-full"
              style={{ imageRendering: pixelated ? "pixelated" : "auto" }}
            />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }} data-testid="prediction-layer">
              {rightLayer && (
                <img
                  src={rightLayer}
                  alt={showProb ? "Cloud probability map" : showRef && refSrc ? "Reference cloud mask" : "Predicted cloud mask"}
                  draggable={false}
                  className="absolute inset-0 h-full w-full"
                  style={{ opacity: rightIsOverlay ? opacity : 1, imageRendering: pixelated ? "pixelated" : "auto" }}
                />
              )}
            </div>
            <div
              role="slider"
              tabIndex={0}
              aria-label="Comparison position: original on the left, prediction on the right"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(split)}
              onPointerDown={onHandleDown}
              onPointerMove={onHandleMove}
              onKeyDown={onHandleKey}
              className="absolute top-0 bottom-0 z-10 flex cursor-ew-resize items-center justify-center"
              style={{ left: `${split}%`, width: `${28 / view.scale}px`, transform: "translateX(-50%)" }}
            >
              <span
                className={`absolute top-0 bottom-0 bg-ink/90 ${revealing ? "shadow-[0_0_14px_2px_var(--accent)]" : ""}`}
                style={{ width: `${2 / view.scale}px` }}
              />
              <span
                className="relative grid h-7 w-7 place-items-center rounded-full border border-ink/80 bg-bg/90 text-[10px] text-ink shadow-[0_0_18px_rgb(99_231_255/0.35)]"
                style={{ transform: `scale(${1 / view.scale})` }}
                aria-hidden
              >
                ◂▸
              </span>
            </div>
          </div>
          <span className="ss-badge pointer-events-none absolute left-2 top-2 z-20 border-white/20 bg-black/60 !text-white backdrop-blur-sm">Original</span>
          <span className="ss-badge pointer-events-none absolute right-2 top-2 z-20 border-accent/30 bg-black/60 !text-accent backdrop-blur-sm">
            {showProb ? "Probability" : showRef && refSrc ? "Reference" : "Prediction"}
          </span>
          <span className="ss-mono pointer-events-none absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/55 px-2.5 py-1 text-[9px] uppercase tracking-[0.14em] text-white/75 backdrop-blur-sm">
            Model output · threshold {threshold.toFixed(2)}
          </span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_18rem] sm:items-end">
          <div className="max-w-sm">
            <Slider
              label="Overlay opacity"
              value={opacity}
              min={0.1}
              max={1}
              step={0.05}
              onChange={setOpacity}
              format={(v) => `${Math.round(v * 100)}%`}
            />
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            Scroll to zoom, drag to pan, and drag the line (or use ← →) to compare. The overlay shows the model’s actual
            prediction at the selected threshold.
          </p>
        </div>
      </div>
    </div>
  );
}
