import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, ChefHat, Clock, PartyPopper, Utensils, XCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DemoBadge, FoodMark, Logo, Spinner, StatusBadge } from "@/components/brand";
import { apiGet, errorMessage } from "@/lib/api";
import { clockTime, inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OrderStatus, TrackedOrder } from "@/lib/types";

const TERMINAL: OrderStatus[] = ["served", "rejected", "cancelled"];
const STEPS: { status: OrderStatus; label: (direct: boolean) => string; icon: typeof Check }[] = [
  { status: "pending_staff", label: (d) => (d ? "Order sent to kitchen" : "Order placed · waiting for staff"), icon: Clock },
  { status: "accepted", label: (d) => (d ? "Accepted by kitchen" : "Confirmed by staff"), icon: Check },
  { status: "preparing", label: () => "Being prepared", icon: ChefHat },
  { status: "ready", label: () => "Ready", icon: Utensils },
  { status: "served", label: () => "Served · Enjoy your meal!", icon: PartyPopper },
];
const RANK: Record<OrderStatus, number> = { pending_staff: 0, pending_kitchen: 0, accepted: 1, preparing: 2, ready: 3, served: 4, rejected: -1, cancelled: -1 };

export default function TrackOrder() {
  const { token = "" } = useParams();
  const q = useQuery({
    queryKey: ["track", token],
    queryFn: () => apiGet<TrackedOrder>(`/public/orders/${token}`),
    refetchInterval: (query) => (query.state.data && TERMINAL.includes(query.state.data.order_status) ? false : 3000),
    refetchOnReconnect: true,
    retry: 2,
  });
  const back = localStorage.getItem(`parosiyo:back:${token}`);
  const o = q.data;

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-md px-5 py-6">
        <Logo className="text-lg" />
        {q.isLoading && <div className="py-20 text-center"><Spinner className="text-brand" /></div>}
        {q.isError && !o && (
          <div className="mt-10 space-y-3" data-testid="track-error">
            <h1 className="font-heading text-2xl font-semibold">Order not found</h1>
            <p className="text-slate-600">{errorMessage(q.error, "We couldn't load this order. Check your connection and try again.")}</p>
          </div>
        )}
        {o && (
          <div className="mt-6 space-y-4 animate-fade-up">
            {q.isError && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Connection problem — showing last known status, retrying…</p>}
            <div className="rounded-3xl border bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-slate-500">{o.restaurant_name} · Table {o.table_number}</p>
                  <h1 className="font-heading text-3xl font-semibold" data-testid="track-order-number">Order #{o.order_number}</h1>
                  <p className="text-xs text-slate-400">Placed at {clockTime(o.created_at)}</p>
                </div>
                <StatusBadge status={o.order_status} />
              </div>
              {o.is_demo && <DemoBadge className="mt-3" />}

              {o.order_status === "rejected" || o.order_status === "cancelled" ? (
                <div className="mt-5 flex gap-3 rounded-2xl bg-rose-50 p-4 text-rose-900" data-testid="track-rejected">
                  <XCircle className="size-5 shrink-0" />
                  <div>
                    <p className="font-semibold">{o.order_status === "rejected" ? "The restaurant could not accept this order" : "This order was cancelled"}</p>
                    {o.rejection_reason && <p className="mt-1 text-sm">Reason: {o.rejection_reason}</p>}
                    <p className="mt-1 text-sm">Please speak to your waiter.</p>
                  </div>
                </div>
              ) : (
                <ol className="mt-6 space-y-0" data-testid="track-timeline">
                  {STEPS.map((s, i) => {
                    const rank = RANK[o.order_status];
                    const done = rank >= i;
                    const current = rank === i;
                    return (
                      <li key={s.status} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span className={cn("grid size-8 place-items-center rounded-full border-2 transition-colors", done ? "border-brand bg-brand text-white" : "border-slate-200 text-slate-300", current && "animate-pulse-ring")}>
                            <s.icon className="size-4" />
                          </span>
                          {i < STEPS.length - 1 && <span className={cn("h-7 w-0.5", rank > i ? "bg-brand" : "bg-slate-200")} />}
                        </div>
                        <p className={cn("pt-1 text-sm", done ? "font-semibold text-navy" : "text-slate-400")}>{s.label(o.routing_mode === "direct")}</p>
                      </li>
                    );
                  })}
                </ol>
              )}
              {!TERMINAL.includes(o.order_status) && <p className="mt-4 text-xs text-slate-400">This page updates automatically.</p>}
            </div>

            <div className="rounded-3xl border bg-white p-5" data-testid="track-items">
              <h2 className="font-heading text-lg font-semibold">Items</h2>
              <ul className="mt-3 space-y-3">
                {o.items.map((it, idx) => (
                  <li key={idx} className="flex justify-between gap-3 text-sm">
                    <div>
                      <p className="flex items-center gap-2 font-medium"><FoodMark type={it.food_type} /> {it.quantity} × {it.name}</p>
                      {it.special_instructions && <p className="ml-6 text-xs text-amber-700">“{it.special_instructions}”</p>}
                    </div>
                    <span>{inr(it.line_total)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-1 border-t pt-3 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>{inr(o.subtotal)}</span></div>
                {o.discount_amount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span>− {inr(o.discount_amount)}</span></div>}
                {o.tax_amount > 0 && <div className="flex justify-between"><span>Taxes ({o.tax_percent}%)</span><span>{inr(o.tax_amount)}</span></div>}
                <div className="flex justify-between font-heading text-base font-semibold"><span>Total</span><span data-testid="track-total">{inr(o.total_amount)}</span></div>
              </div>
              {o.customer_note && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Note: {o.customer_note}</p>}
            </div>

            {back && (
              <Link to={back} className={buttonVariants({ variant: "outline", className: "h-11 w-full" })} data-testid="track-back-to-menu">
                Order more from the menu
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
