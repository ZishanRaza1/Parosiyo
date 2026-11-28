import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, ChefHat, ClipboardList, Clock, IndianRupee, Timer, Users } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, Spinner } from "@/components/brand";
import { OrderCard, ReasonDialog } from "@/components/orders";
import { OrderDetailDialog } from "@/pages/dashboard/orders";
import { apiGet } from "@/lib/api";
import { inr } from "@/lib/format";
import { pollInterval, useNow } from "@/hooks/uselive";
import type { DashboardSummary, OrderOut, OrderStatus } from "@/lib/types";
import { PageHeader, useDash } from "@/pages/dashboard/Layout";

export default function Overview() {
  const { me, live } = useDash();
  const now = useNow();
  const [open, setOpen] = useState<OrderOut | null>(null);
  const [reason, setReason] = useState<{ o: OrderOut; s: OrderStatus } | null>(null);
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => apiGet<DashboardSummary>("/dashboard/summary"), refetchInterval: pollInterval(live) });
  const active = useQuery({ queryKey: ["orders", "active"], queryFn: () => apiGet<OrderOut[]>("/orders?scope=active"), refetchInterval: pollInterval(live) });
  const s = summary.data;
  const cards = [
    { label: "Orders today", value: s?.orders_today, icon: ClipboardList },
    { label: "Pending", value: s?.pending, icon: Clock, tone: "text-amber-700" },
    { label: "Preparing", value: s?.preparing, icon: ChefHat, tone: "text-blue-700" },
    { label: "Ready to serve", value: s?.ready, icon: Timer, tone: "text-emerald-700" },
    { label: "Served today", value: s?.completed_today, icon: CheckCircle2 },
    { label: "Open tables", value: s?.active_sessions, icon: Users },
  ];
  const list = active.data ?? [];

  return (
    <div className="animate-fade-up">
      <PageHeader title={`Namaste, ${me.full_name.split(" ")[0] || "there"}`} text="Here's what's happening in your restaurant right now." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <div key={c.label} className="rounded-2xl border bg-white p-4" data-testid={`summary-card-${c.label.toLowerCase().replace(/\W+/g, "-")}`}>
            <c.icon className={`size-5 ${c.tone ?? "text-slate-500"}`} />
            <p className="mt-3 font-heading text-3xl font-semibold" data-testid="summary-card-value">{summary.isError ? "—" : (c.value ?? "·")}</p>
            <p className="text-sm text-slate-500">{c.label}</p>
          </div>
        ))}
      </div>
      {s && me.role !== "waiter" && (
        <p className="mt-3 flex items-center gap-1 text-sm text-slate-500" data-testid="revenue-today"><IndianRupee className="size-3.5" /> Served-order value today: <strong className="text-navy">{inr(s.revenue_today)}</strong></p>
      )}

      <div className="mt-8 flex items-center justify-between">
        <h2 className="font-heading text-xl font-semibold">Active orders</h2>
        <Link to="/dashboard/orders" className={buttonVariants({ variant: "ghost", size: "sm" })} data-testid="overview-all-orders-link">All orders <ArrowRight className="size-4" /></Link>
      </div>
      <div className="mt-3">
        {active.isError && <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Couldn't load orders — retrying automatically.</p>}
        {active.isLoading && <Spinner className="text-brand" />}
        {!active.isLoading && list.length === 0 && (
          <EmptyState icon={<ClipboardList className="size-5" />} title="No active orders" text="When guests order from a table QR, their orders appear here instantly." testId="overview-empty">
            <Link to="/dashboard/tables" className={buttonVariants({ size: "sm", className: "mt-2" })}>Go to tables & QR</Link>
          </EmptyState>
        )}
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.slice(0, 9).map((o) => (
            <OrderCard key={o.id} o={o} role={me.role} now={now} onOpen={setOpen} onNeedReason={(o, s) => setReason({ o, s })} />
          ))}
        </div>
      </div>
      <OrderDetailDialog order={open} onClose={() => setOpen(null)} />
      <ReasonDialog order={reason?.o ?? null} status={reason?.s ?? "rejected"} onClose={() => setReason(null)} />
    </div>
  );
}
