import { useId } from "react";

const CLOUD_PATH =
  "M16 32.8C12.7 32.8 10 30.1 10 26.8c0-3 2.2-5.5 5.1-5.9.9-3.3 3.9-5.7 7.4-5.7 3.2 0 6 1.9 7.3 4.7.6-.2 1.3-.3 2-.3 3.6 0 6.5 2.9 6.5 6.5 0 3.6-2.9 6.7-6.5 6.7H16Z";

export function LogoMark({ size = 36, title }: { size?: number; title?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className="shrink-0"
    >
      <defs>
        <linearGradient id={`${uid}-tile`} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--logo-tile-a)" />
          <stop offset="1" stopColor="var(--logo-tile-b)" />
        </linearGradient>
        <radialGradient id={`${uid}-shine`} cx="28%" cy="18%" r="82%">
          <stop stopColor="#ffffff" stopOpacity="0.2" />
          <stop offset="0.65" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="3" y="3" width="42" height="42" rx="12" fill={`url(#${uid}-tile)`} />
      <rect x="3" y="3" width="42" height="42" rx="12" fill={`url(#${uid}-shine)`} />
      <rect
        x="3.45"
        y="3.45"
        width="41.1"
        height="41.1"
        rx="11.55"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.2"
        strokeWidth="0.9"
      />
      <path d={CLOUD_PATH} fill="var(--logo-cloud)" />
      <circle cx="35" cy="14.5" r="2.2" fill="var(--logo-dot)" />
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoMark size={size} />
      <span className="leading-none">
        <span className="block text-[17px] font-semibold tracking-[-0.04em]">
          Strato<span className="text-accent-strong">Sense</span>
        </span>
        <span className="ss-mono mt-1 block text-[8px] font-medium tracking-[0.2em] text-dim">ORBITAL CLOUD INTELLIGENCE</span>
      </span>
    </span>
  );
}
