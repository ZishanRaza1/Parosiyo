import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Delete, Lock, MessageSquareWarning } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DemoBadge, LiveIndicator, Logo, Spinner } from "@/components/brand";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { clockTime, minutesSince } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import { endSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { pollInterval, useLiveOrders, useMe, useNow } from "@/hooks/uselive";
import type { KitchenLoginOut, OrderOut, OrderStatus } from "@/lib/types";

const ACTION: Partial<Record<OrderStatus, { next: OrderStatus; label: string; className: string }>> = {
  pending_kitchen: { next: "accepted", label: "Accept Order", className: "bg-amber-400 text-amber-950 hover:bg-amber-300" },
  accepted: { next: "preparing", label: "Start Preparing", className: "bg-blue-500 text-white hover:bg-blue-400" },
  preparing: { next: "ready", label: "Mark Ready", className: "bg-emerald-500 text-emerald-950 hover:bg-emerald-400" },
  ready: { next: "served", label: "Mark Served", className: "bg-slate-200 text-slate-900 hover:bg-white" },
};
const STRIP: Record<string, string> = {
  pending_kitchen: "bg-amber-400", accepted: "bg-sky-400", preparing: "bg-blue-500", ready: "bg-emerald-400",
  served: "bg-slate-500", rejected: "bg-rose-500", cancelled: "bg-slate-500",
};
const LABEL: Record<string, string> = {
  pending_kitchen: "NEW", accepted: "ACCEPTED", preparing: "PREPARING", ready: "READY", served: "SERVED", rejected: "REJECTED", cancelled: "CANCELLED",
};

function KitchenLogin() {
  const [code, setCode] = useState(() => localStorage.getItem("parosiyo:kitchen-code") ?? "");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();

  async function submit() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<KitchenLoginOut>("/auth/kitchen-login", { restaurant_code: code.trim().toLowerCase(), pin });
      const sb = await getSupabase();
      const { error: err } = await sb.auth.verifyOtp({ token_hash: res.token_hash, type: "email" });
      if (err) throw new Error(err.message);
      localStorage.setItem("parosiyo:kitchen-code", code.trim().toLowerCase());
      await qc.resetQueries(); // drop any previous account's data and reload "who am I"
    } catch (e) {
      setError(errorMessage(e, e instanceof Error ? e.message : undefined));
      setPin("");
    } finally {
      setLoading(false);
    }
  }

  const press = (d: string) => setPin((p) => (p.length < 6 ? p + d : p));
  return (
    <div className="flex min-h-screen items-center justify-center bg-kds p-6 text-white">
      <div className="w-full max-w-sm">
        <Logo light className="text-2xl" />
        <h1 className="mt-8 font-heading text-3xl font-semibold">Kitchen login</h1>
        <p className="mt-1 text-slate-300">Enter your restaurant code and kitchen PIN.</p>
        <div className="mt-6 space-y-2">
          <Label htmlFor="rcode" className="text-slate-200">Restaurant code</Label>
          <Input id="rcode" value={code} onChange={(e) => setCode(e.target.value)} className="h-14 border-kds-border bg-kds-card text-lg text-white" placeholder="e.g. spice-house-1a2b" data-testid="kitchen-code-input" />
        </div>
        <div className="mt-5 flex h-16 items-center justify-center gap-3 rounded-2xl border border-kds-border bg-kds-card font-mono text-3xl tracking-[0.5em]" data-testid="kitchen-pin-display" aria-label="PIN">
          {pin ? "•".repeat(pin.length) : <span className="text-base tracking-normal text-slate-500">PIN</span>}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} type="button" onClick={() => press(d)} className="h-16 rounded-2xl bg-kds-card text-2xl font-semibold transition-colors hover:bg-[#24304F] active:scale-95" data-testid={`kitchen-pin-key-${d}`}>{d}</button>
          ))}
          <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} className="grid h-16 place-items-center rounded-2xl bg-kds-card hover:bg-[#24304F]" aria-label="Delete" data-testid="kitchen-pin-delete"><Delete /></button>
          <button type="button" onClick={() => press("0")} className="h-16 rounded-2xl bg-kds-card text-2xl font-semibold hover:bg-[#24304F]" data-testid="kitchen-pin-key-0">0</button>
          <button type="button" disabled={pin.length < 4 || code.length < 3 || loading} onClick={submit} className="h-16 rounded-2xl bg-emerald-500 text-lg font-bold text-emerald-950 disabled:opacity-40" data-testid="kitchen-login-submit">
            {loading ? <Spinner className="size-5" /> : "Enter"}
          </button>
        </div>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-500/15 px-4 py-3 text-rose-200" data-testid="kitchen-login-error">{error}</p>}
        <p className="mt-6 text-sm text-slate-400">The owner sets the restaurant code and PIN in Dashboard → Staff.</p>
      </div>
    </div>
  );
}

function KitchenCard({ o, now, onAction, onReject, busy }: { o: OrderOut; now: number; onAction: (o: OrderOut, s: OrderStatus) => void; onReject: (o: OrderOut) => void; busy: boolean }) {
  const mins = minutesSince(o.created_at, now);
  const action = ACTION[o.order_status];
  return (
    <article className={cn("flex flex-col overflow-hidden rounded-2xl border border-kds-border bg-kds-card", mins < 1 && o.order_status === "pending_kitchen" && "animate-pulse-ring")} data-testid={`kitchen-order-card-${o.order_number}`}>
      <div className={cn("h-2", STRIP[o.order_status])} />
      <div className="flex items-start justify-between p-5 pb-3">
        <div>
          <p className="font-heading text-3xl font-bold leading-none">Table {o.table_number}</p>
          <p className="mt-2 text-base text-slate-300">Order #{o.order_number} · {clockTime(o.created_at)}</p>
        </div>
        <div className="text-right">
          <span className="rounded-lg bg-white/10 px-2.5 py-1 text-sm font-bold tracking-wide" data-testid="kitchen-order-status">{LABEL[o.order_status]}</span>
          <p className={cn("mt-2 text-lg font-semibold", mins >= 20 ? "text-rose-300" : mins >= 10 ? "text-amber-300" : "text-slate-300")}>{mins} min</p>
        </div>
      </div>
      <ul className="flex-1 space-y-2 px-5 pb-4">
        {o.items.map((it) => (
          <li key={it.id}>
            <p className="text-xl font-semibold"><span className="mr-2 text-emerald-300">{it.quantity}×</span>{it.name}</p>
            {it.special_instructions && <p className="mt-1 rounded-lg bg-amber-400/15 px-3 py-1.5 text-base font-semibold text-amber-200">⚠ {it.special_instructions}</p>}
          </li>
        ))}
        {o.customer_note && (
          <li className="flex gap-2 rounded-lg bg-amber-400/15 px-3 py-2 text-base text-amber-200"><MessageSquareWarning className="size-5 shrink-0" /> {o.customer_note}</li>
        )}
      </ul>
      {action && (
        <div className="flex gap-2 p-4 pt-0">
          <button type="button" disabled={busy} onClick={() => onAction(o, action.next)} className={cn("h-16 flex-1 rounded-xl text-xl font-bold transition-colors active:scale-[0.98] disabled:opacity-50", action.className)} data-testid={`kitchen-action-${action.next}`}>
            {action.label}
          </button>
          {o.order_status === "pending_kitchen" && (
            <button type="button" disabled={busy} onClick={() => onReject(o)} className="h-16 rounded-xl border border-rose-400/50 px-4 text-lg font-semibold text-rose-200 hover:bg-rose-500/15" data-testid="kitchen-action-reject">
              Reject
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function KitchenBoard({ restaurantId, name, isDemo }: { restaurantId: string; name: string; isDemo: boolean }) {
  const [tab, setTab] = useState<"active" | "done">("active");
  const [rejecting, setRejecting] = useState<OrderOut | null>(null);
  const [reason, setReason] = useState("");
  const live = useLiveOrders(restaurantId, true);
  const now = useNow(20_000);
  const qc = useQueryClient();
  const key = ["orders", tab === "active" ? "kitchen_active" : "kitchen_done"];
  const orders = useQuery({
    queryKey: key,
    queryFn: () => apiGet<OrderOut[]>(`/orders?scope=${tab === "active" ? "kitchen_active" : "kitchen_done"}`),
    refetchInterval: pollInterval(live),
    refetchOnReconnect: true,
  });
  const mutate = useMutation({
    mutationFn: ({ o, status, reason }: { o: OrderOut; status: OrderStatus; reason?: string }) =>
      apiPost<OrderOut>(`/orders/${o.id}/status`, { status, reason: reason ?? "" }),
    // Optimistic: the card moves on instantly; the server answer (or a refetch) corrects it.
    onMutate: ({ o, status }) => {
      qc.setQueryData<OrderOut[]>(key, (old) => old?.map((x) => (x.id === o.id ? { ...x, order_status: status } : x)));
    },
    onSuccess: (o) => {
      toast.success(`Order #${o.order_number}: ${LABEL[o.order_status]}`);
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const list = orders.data ?? [];
  return (
    <div className="dark min-h-screen bg-kds text-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-kds-border px-5 py-4">
        <div className="flex items-center gap-4">
          <Logo light />
          <span className="hidden text-lg font-semibold text-slate-200 sm:inline" data-testid="kitchen-restaurant-name">{name}</span>
          {isDemo && <DemoBadge />}
        </div>
        <div className="flex items-center gap-3">
          <LiveIndicator state={live} dark />
          <div className="flex rounded-xl bg-kds-card p-1" role="tablist">
            {(["active", "done"] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("h-12 rounded-lg px-5 text-base font-semibold transition-colors", tab === t ? "bg-white text-navy" : "text-slate-300")} data-testid={`kitchen-tab-${t}`}>
                {t === "active" ? `Active${tab === "active" ? ` (${list.length})` : ""}` : "Completed today"}
              </button>
            ))}
          </div>
          <Button variant="outline" className="h-12 border-kds-border bg-transparent text-white" onClick={() => endSession("/kitchen")} data-testid="kitchen-lock-button">
            <Lock className="size-4" /> Lock
          </Button>
        </div>
      </header>
      <main className="p-5">
        {orders.isError && <p className="mb-4 rounded-xl bg-amber-400/15 px-4 py-3 text-amber-200" data-testid="kitchen-load-error">Can't reach the server — retrying. Orders are safe and will appear once connected.</p>}
        {orders.isLoading && <div className="py-20 text-center"><Spinner /></div>}
        {!orders.isLoading && list.length === 0 && (
          <div className="grid place-items-center py-24 text-center" data-testid="kitchen-empty">
            <p className="font-heading text-3xl font-semibold">{tab === "active" ? "No orders right now" : "Nothing completed yet today"}</p>
            <p className="mt-2 text-lg text-slate-400">{tab === "active" ? "New orders will appear here automatically." : ""}</p>
          </div>
        )}
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {list.map((o) => (
            <KitchenCard key={o.id} o={o} now={now} busy={mutate.isPending && mutate.variables?.o.id === o.id} onAction={(o, status) => mutate.mutate({ o, status })} onReject={(o) => { setReason(""); setRejecting(o); }} />
          ))}
        </div>
      </main>
      <Dialog open={!!rejecting} onOpenChange={(v) => !v && setRejecting(null)}>
        <DialogContent className="dark bg-kds-card text-white">
          <DialogHeader><DialogTitle>Reject order #{rejecting?.order_number}?</DialogTitle></DialogHeader>
          <Label htmlFor="kr">Reason (the customer will see this)</Label>
          <Input id="kr" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Item finished for today" className="h-12" data-testid="kitchen-reject-reason-input" />
          <DialogFooter>
            <Button variant="destructive" className="h-12" disabled={!reason.trim()} onClick={() => { if (rejecting) mutate.mutate({ o: rejecting, status: "rejected", reason }); setRejecting(null); }} data-testid="kitchen-reject-confirm">
              Reject order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function Kitchen() {
  const me = useMe();
  if (me.isLoading) return <div className="grid min-h-screen place-items-center bg-kds text-white"><Spinner /></div>;
  if (!me.data || !["kitchen", "owner", "manager"].includes(me.data.role)) return <KitchenLogin />;
  return <KitchenBoard restaurantId={me.data.restaurant.id} name={me.data.restaurant.name} isDemo={me.data.restaurant.is_demo} />;
}
