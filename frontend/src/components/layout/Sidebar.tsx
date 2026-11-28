import { X } from "lucide-react";
import { NavLink } from "react-router-dom";
import { Logo } from "@/components/common/Logo";
import { NAV_ITEMS } from "./navigation";

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <>
      {open && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`ss-sidebar ${
          open ? "fixed inset-y-0 left-0 z-40 flex" : "hidden"
        } w-[19rem] shrink-0 flex-col border-r border-line lg:static lg:flex`}
      >
        <div className="flex h-20 shrink-0 items-center justify-between border-b border-line px-5">
          <Logo />
          <button
            type="button"
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-muted transition-colors hover:bg-active hover:text-ink lg:hidden"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-3 pb-4 pt-5">
          <div className="ss-kicker px-2">Mission control</div>
          <nav aria-label="Primary" className="mt-4 flex-1 overflow-y-auto">
            <ul className="space-y-1">
              {NAV_ITEMS.map(({ id, path, label, icon: Icon }, index) => (
                <li key={id}>
                  <NavLink
                    to={path}
                    end={path === "/"}
                    className={({ isActive }) =>
                      `ss-nav-link group text-sm ${isActive ? "ss-nav-active" : ""}`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="ss-nav-icon">
                          <Icon size={16} aria-hidden />
                        </span>
                        <span className="flex-1">{label}</span>
                        <span className={`ss-mono text-[9px] ${isActive ? "text-accent" : "text-dim"}`} aria-hidden>
                          0{index + 1}
                        </span>
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div className="mt-6 rounded-2xl border border-line bg-[linear-gradient(150deg,var(--accent-soft),transparent_70%)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="ss-eyebrow">Platform</span>
              <span className="ss-mono text-[9px] text-dim">SS-01</span>
            </div>
            <div className="mt-3 space-y-2 text-[11px] leading-snug text-muted">
              <div className="flex items-center justify-between gap-2">
                <span>Sensor</span>
                <span className="text-ink">Landsat 8 · OLI</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Dataset</span>
                <span className="text-ink">38-Cloud</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span>Bands</span>
                <span className="ss-mono text-ink">R G B NIR</span>
              </div>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-line">
              <div className="h-full w-[68%] rounded-full bg-[linear-gradient(90deg,var(--accent),var(--accent-strong))]" />
            </div>
          </div>

          <p className="mt-4 px-2 text-[10px] leading-relaxed text-dim">
            Research interface · predictions are model output, not weather data.
          </p>
        </div>
      </aside>
    </>
  );
}
