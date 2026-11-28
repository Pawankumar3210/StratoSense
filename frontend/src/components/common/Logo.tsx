import { useId } from "react";

export function LogoMark({ size = 36, title }: { size?: number; title?: string }) {
  const uid = useId().replace(/:/g, "");
  const cloud: Array<[number, number]> = [
    [2, 1], [3, 1], [4, 1],
    [1, 2], [2, 2], [3, 2], [4, 2], [5, 2],
    [2, 3], [3, 3], [4, 3],
    [3, 4],
  ];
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
        <linearGradient id={`${uid}-core`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-strong)" />
        </linearGradient>
        <clipPath id={`${uid}-disc`}>
          <circle cx="24" cy="24" r="12.5" />
        </clipPath>
        <filter id={`${uid}-glow`} x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="1.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <circle cx="24" cy="24" r="21" fill="none" stroke="var(--line-strong)" strokeWidth="0.7" strokeDasharray="2 5" />
      <circle cx="24" cy="24" r="17.5" fill="none" stroke="var(--line)" strokeWidth="0.6" />
      <g transform="rotate(-24 24 24)">
        <ellipse cx="24" cy="24" rx="21.5" ry="7.2" fill="none" stroke={`url(#${uid}-core)`} strokeWidth="1.1" opacity="0.9" />
      </g>

      <g clipPath={`url(#${uid}-disc)`}>
        <rect width="48" height="48" fill="var(--accent)" fillOpacity="0.12" />
        {cloud.map(([c, r]) => (
          <rect
            key={`${c}-${r}`}
            x={10.5 + c * 4.5 + 0.45}
            y={10.5 + r * 4.5 + 0.45}
            width={3.6}
            height={3.6}
            rx="0.45"
            fill="var(--text)"
            opacity={0.9}
          />
        ))}
      </g>

      <circle cx="24" cy="24" r="12.5" fill="none" stroke={`url(#${uid}-core)`} strokeWidth="1.2" />
      <circle cx="24" cy="24" r="15" fill="none" stroke="var(--accent)" strokeWidth="0.5" opacity="0.45" />

      <g filter={`url(#${uid}-glow)`}>
        <circle cx="42.2" cy="27.2" r="2.2" fill="var(--warn)" />
        <circle cx="42.2" cy="27.2" r="4.5" fill="none" stroke="var(--warn)" strokeWidth="0.5" opacity="0.5" />
      </g>
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoMark size={size} />
      <span className="leading-none">
        <span className="block text-[17px] font-semibold tracking-[-0.035em]">StratoSense</span>
        <span className="ss-mono mt-1 block text-[8px] font-medium tracking-[0.2em] text-dim">ORBITAL CLOUD INTELLIGENCE</span>
      </span>
    </span>
  );
}
