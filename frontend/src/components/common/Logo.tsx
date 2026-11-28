import { useId } from "react";

const CLOUD_PATH =
  "M15.2 30.1c-2.2 0-4-1.8-4-4 0-2.1 1.6-3.9 3.7-4.1.5-2.4 2.5-4.2 5-4.2 2 0 3.8 1.1 4.7 2.7.5-.2 1-.3 1.5-.3 2.2 0 4 1.8 4 4 0 .2 0 .4-.1.6 1.6.4 2.9 1.8 2.9 3.6 0 2-1.6 3.7-3.6 3.7H15.2Z";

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
        <linearGradient id={`${uid}-orbit`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-strong)" />
        </linearGradient>
        <linearGradient id={`${uid}-cloud`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--logo-cloud-a)" />
          <stop offset="1" stopColor="var(--logo-cloud-b)" />
        </linearGradient>
        <radialGradient id={`${uid}-lens`} cx="38%" cy="30%" r="78%">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.24" />
          <stop offset="0.65" stopColor="var(--accent)" stopOpacity="0.05" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${uid}-disc`}>
          <circle cx="24" cy="24" r="14.5" />
        </clipPath>
      </defs>

      <circle cx="24" cy="24" r="20.8" fill="none" stroke="var(--line-strong)" strokeWidth="0.55" opacity="0.55" />
      <g transform="rotate(-28 24 24)">
        <ellipse
          cx="24"
          cy="24"
          rx="21.6"
          ry="7"
          fill="none"
          stroke={`url(#${uid}-orbit)`}
          strokeWidth="1.15"
        />
      </g>

      <circle cx="24" cy="24" r="14.5" fill={`url(#${uid}-lens)`} stroke={`url(#${uid}-orbit)`} strokeWidth="1.35" />
      <g clipPath={`url(#${uid}-disc)`}>
        <path d={CLOUD_PATH} fill={`url(#${uid}-cloud)`} />
        <g fill="var(--accent)">
          <rect x="31.4" y="26.7" width="2" height="2" rx="0.35" opacity="0.85" />
          <rect x="33.7" y="24.5" width="2" height="2" rx="0.35" opacity="0.6" />
          <rect x="35.8" y="22.1" width="2" height="2" rx="0.35" opacity="0.38" />
        </g>
      </g>

      <circle cx="42.4" cy="27.2" r="4" fill="none" stroke="var(--warn)" strokeWidth="0.45" opacity="0.4" />
      <circle cx="42.4" cy="27.2" r="1.9" fill="var(--warn)" />
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoMark size={size} />
      <span className="leading-none">
        <span className="block text-[17px] font-semibold tracking-[-0.04em]">
          Strato<span className="text-accent">Sense</span>
        </span>
        <span className="ss-mono mt-1 block text-[8px] font-medium tracking-[0.2em] text-dim">ORBITAL CLOUD INTELLIGENCE</span>
      </span>
    </span>
  );
}
