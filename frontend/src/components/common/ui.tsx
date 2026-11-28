import { AlertTriangle } from "lucide-react";
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost";

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const styles: Record<Variant, string> = {
    primary: "ss-btn-primary",
    secondary: "ss-btn-secondary",
    ghost: "ss-btn-ghost",
  };
  return <button type="button" {...props} className={`ss-btn ${styles[variant]} ${className}`} />;
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "warn";
}) {
  const tones = { neutral: "", ok: "ss-badge-ok", warn: "ss-badge-warn" };
  return <span className={`ss-badge ${tones[tone]}`}>{children}</span>;
}

export function Spinner({ label }: { label: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2.5 text-sm text-muted">
      <span className="ss-spinner" aria-hidden /> {label}
    </span>
  );
}

export function ErrorMessage({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-2xl border border-bad/40 bg-bad/5 px-4 py-3 text-sm shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]"
    >
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-bad/30 bg-bad/10 text-bad">
        <AlertTriangle size={15} aria-hidden />
      </span>
      <div className="min-w-0 flex-1 break-words leading-relaxed">{children}</div>
      {onRetry && (
        <Button variant="ghost" onClick={onRetry} className="!px-2 !py-0.5">
          Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-dashed border-line-strong px-6 py-10 text-center">
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(50%_80%_at_50%_0%,var(--accent-soft),transparent_72%)]" />
      <div className="mx-auto mb-4 grid h-10 w-10 place-items-center rounded-full border border-line-strong bg-active">
        <span className="ss-marker !relative !h-1.5 !w-1.5" aria-hidden />
      </div>
      <p className="font-medium tracking-tight">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted">{children}</div>}
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block text-sm">
      <span className="flex items-baseline justify-between gap-4 text-muted">
        <span className="ss-eyebrow !text-muted">{label}</span>
        <span className="ss-mono text-xs text-ink">{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        className="ss-range mt-3"
        style={{ "--pct": `${pct}%` } as CSSProperties}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function Section({
  title,
  children,
  aside,
  eyebrow,
  className = "",
}: {
  title: string;
  children: ReactNode;
  aside?: ReactNode;
  eyebrow?: string;
  className?: string;
}) {
  return (
    <section className={`ss-panel min-w-0 ${className}`}>
      <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
        <div>
          {eyebrow && <div className="ss-eyebrow mb-1.5">{eyebrow}</div>}
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  aside,
  className = "",
}: {
  eyebrow: string;
  title: string;
  description: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`ss-page flex flex-col gap-6 md:flex-row md:items-end md:justify-between ${className}`}>
      <div className="max-w-3xl">
        <div className="ss-kicker">{eyebrow}</div>
        <h1 className="ss-display mt-4 text-4xl sm:text-5xl">{title}</h1>
        <div className="mt-4 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">{description}</div>
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </header>
  );
}

export function Stat({
  label,
  value,
  note,
  tone = "accent",
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "accent" | "muted" | "ok" | "warn";
}) {
  const colors = {
    accent: "text-accent",
    muted: "text-ink",
    ok: "text-ok",
    warn: "text-warn",
  };
  return (
    <div className="ss-stat">
      <div className={`ss-stat-value ${colors[tone]}`}>{value}</div>
      <div className="ss-stat-label">{label}</div>
      {note && <div className="mt-2 text-[11px] leading-relaxed text-dim">{note}</div>}
    </div>
  );
}

export function fmtPercent(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? "n/a" : `${(value * 100).toFixed(digits)}%`;
}
export const fmtNumber = (n: number) => n.toLocaleString("en-US");
