import { useId } from "react";

const ORBITAL_S =
  "M33 15.5C33 11.6 29 9 24 9s-9 3-9 6.8c0 3.6 3.6 5.3 9 6.4s9 2.8 9 6.5c0 3.8-4 6.3-9 6.3s-9-2.6-9-6.5";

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
        <linearGradient id={`${uid}-tile`} x1="5" y1="4" x2="43" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--logo-tile-a)" />
          <stop offset="1" stopColor="var(--logo-tile-b)" />
        </linearGradient>
        <linearGradient id={`${uid}-mark`} x1="15" y1="10" x2="34" y2="38" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--logo-mark-a)" />
          <stop offset="0.52" stopColor="var(--logo-mark-b)" />
          <stop offset="1" stopColor="var(--logo-mark-c)" />
        </linearGradient>
        <linearGradient id={`${uid}-edge`} x1="5" y1="4" x2="43" y2="45" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--logo-mark-a)" stopOpacity="0.55" />
          <stop offset="0.55" stopColor="var(--logo-mark-b)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--logo-mark-c)" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient id={`${uid}-shine`} cx="26%" cy="15%" r="85%">
          <stop stopColor="#ffffff" stopOpacity="0.14" />
          <stop offset="0.62" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="50%">
          <stop stopColor="var(--logo-mark-a)" stopOpacity="0.1" />
          <stop offset="0.7" stopColor="var(--logo-mark-a)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="3" y="3" width="42" height="42" rx="12" fill={`url(#${uid}-tile)`} />
      <rect x="3" y="3" width="42" height="42" rx="12" fill={`url(#${uid}-shine)`} />
      <circle cx="24" cy="24" r="20" fill={`url(#${uid}-glow)`} />
      <rect
        x="3.55"
        y="3.55"
        width="40.9"
        height="40.9"
        rx="11.45"
        fill="none"
        stroke={`url(#${uid}-edge)`}
        strokeWidth="1.1"
      />
      <path
        d={ORBITAL_S}
        fill="none"
        stroke={`url(#${uid}-mark)`}
        strokeWidth="4.9"
        strokeLinecap="round"
      />
      <circle cx="36" cy="13" r="2.1" fill="var(--logo-dot)" />
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoMark size={size} />
      <span className="leading-none">
        <span className="block text-[18px] font-semibold tracking-[-0.045em]">
          Strato<span className="text-accent-strong">Sense</span>
        </span>
        <span className="ss-mono mt-1 block text-[8px] font-medium tracking-[0.2em] text-dim">ORBITAL CLOUD INTELLIGENCE</span>
      </span>
    </span>
  );
}
