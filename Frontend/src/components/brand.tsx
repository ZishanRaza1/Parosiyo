
import { cn } from "@/lib/utils";
import { STATUS_META } from "@/lib/format";
import type { FoodType, OrderStatus } from "@/lib/types";
import type { LiveState } from "@/hooks/uselive";

export function Logo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <span
      className={cn("inline-flex items-center", className)}
      data-testid="brand-logo"
    >
      <img
        src="/brand/parosiyo-logo.png"
        alt="Parosiyo"
        className="h-9 w-auto max-w-full object-contain"
      />
    </span>
  );
}

const FOOD: Record<FoodType, { label: string; color: string }> = {
  veg: { label: "Vegetarian", color: "#059669" },
  non_veg: { label: "Non-Vegetarian", color: "#BE123C" },
  egg: { label: "Contains egg", color: "#B45309" },
};

/** Indian FSSAI-style food mark: outlined square with a dot (veg) or triangle (non-veg). */
export function FoodMark({ type, className }: { type: FoodType | string; className?: string }) {
  const f = FOOD[(type as FoodType) in FOOD ? (type as FoodType) : "veg"];
  return (
    <span
      role="img"
      aria-label={f.label}
      title={f.label}
      className={cn("inline-grid size-4 shrink-0 place-items-center rounded-[3px] border-[1.5px] bg-white", className)}
      style={{ borderColor: f.color }}
    >
      {type === "non_veg" ? (
        <span className="size-0 border-x-[4px] border-b-[7px] border-x-transparent" style={{ borderBottomColor: f.color }} />
      ) : (
        <span className="size-2 rounded-full" style={{ background: f.color }} />
      )}
    </span>
  );
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span
      data-testid={`order-status-${status}`}
      className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold", m.className, className)}
    >
      {m.label}
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      data-testid="demo-badge"
      className={cn("inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800", className)}
    >
      Demo data
    </span>
  );
}

export function LiveIndicator({ state, dark = false }: { state: LiveState; dark?: boolean }) {
  const label = state === "live" ? "Live" : state === "connecting" ? "Connecting…" : "Reconnecting · auto-refresh every 3s";
  const dot = state === "live" ? "bg-emerald-500" : state === "connecting" ? "bg-slate-400" : "bg-amber-500";
  return (
    <span
      data-testid="live-indicator"
      className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium", dark ? "border-kds-border text-slate-200" : "bg-white text-slate-600")}
    >
      <span className={cn("size-2 rounded-full", dot, state === "live" && "animate-pulse")} />
      {label}
    </span>
  );
}

export function EmptyState({ icon, title, text, children, testId }: { icon?: React.ReactNode; title: string; text?: string; children?: React.ReactNode; testId?: string }) {
  return (
    <div data-testid={testId ?? "empty-state"} className="flex flex-col items-start gap-2 rounded-2xl border border-dashed bg-white/60 p-8">
      {icon && <div className="mb-1 grid size-10 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</div>}
      <p className="font-heading text-lg font-semibold">{title}</p>
      {text && <p className="max-w-md text-sm text-muted-foreground">{text}</p>}
      {children}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn("inline-block size-5 animate-spin rounded-full border-2 border-current border-t-transparent", className)} aria-label="Loading" />;
}
