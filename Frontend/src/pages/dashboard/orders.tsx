import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState, FoodMark, Spinner, StatusBadge } from "@/components/brand";
import { OrderCard, ReasonDialog } from "@/components/orders";
import { apiGet } from "@/lib/api";
import { STATUS_META, clockTime, inr } from "@/lib/format";
import { pollInterval, useNow } from "@/hooks/uselive";
import type { OrderOut, OrderStatus } from "@/lib/types";
import { PageHeader, useDash } from "@/pages/dashboard/Layout";

export function OrderDetailDialog({ order, onClose }: { order: OrderOut | null; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ["order", order?.id],
    queryFn: () => apiGet<OrderOut>(`/orders/${order!.id}`),
    enabled: !!order,
  });
  const o = detail.data ?? order;
  return (
    <Dialog open={!!order} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg" data-testid="order-detail-dialog">
        {o && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3 font-heading text-xl">Order #{o.order_number} · Table {o.table_number} <StatusBadge status={o.order_status} /></DialogTitle>
            </DialogHeader>
            <p className="text-sm text-slate-500">Placed {new Date(o.created_at).toLocaleString("en-IN")} · {o.routing_mode === "direct" ? "Direct to kitchen" : "Through staff"}</p>
            <ul className="space-y-2 text-sm">
              {o.items.map((it) => (
                <li key={it.id} className="flex justify-between gap-3">
                  <span>
                    <span className="flex items-center gap-2"><FoodMark type={it.food_type} />{it.quantity} × {it.name} <span className="text-slate-400">@ {inr(it.unit_price)}</span></span>
                    {it.special_instructions && <span className="ml-6 block text-xs text-amber-700">“{it.special_instructions}”</span>}
                  </span>
                  <span>{inr(it.line_total)}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-1 border-t pt-3 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>{inr(o.subtotal)}</span></div>
              {o.discount_amount > 0 && <div className="flex justify-between"><span>Discount</span><span>− {inr(o.discount_amount)}</span></div>}
              <div className="flex justify-between"><span>Tax</span><span>{inr(o.tax_amount)}</span></div>
              <div className="flex justify-between font-semibold"><span>Total</span><span>{inr(o.total_amount)}</span></div>
            </div>
            {o.customer_note && <p className="rounded-lg bg-slate-50 p-3 text-sm">Customer note: {o.customer_note}</p>}
            {o.rejection_reason && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">Reason: {o.rejection_reason}</p>}
            <div>
              <p className="mb-2 text-sm font-semibold">Status history</p>
              {detail.isLoading && <Spinner className="size-4" />}
              <ol className="space-y-1.5 text-sm" data-testid="order-history-list">
                {(detail.data?.history ?? []).map((h, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>{h.previous_status ? `${STATUS_META[h.previous_status as OrderStatus]?.label ?? h.previous_status} → ` : ""}<strong>{STATUS_META[h.new_status as OrderStatus]?.label ?? h.new_status}</strong>{h.note ? <span className="text-slate-500"> · {h.note}</span> : null}</span>
                    <span className="shrink-0 text-slate-500">{h.changed_by_name ?? "Customer"} · {clockTime(h.created_at)}</span>
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const ALL = "all";

export default function Orders() {
  const { me, live } = useDash();
  const now = useNow();
  const [tab, setTab] = useState<"active" | "history">("active");
  const [status, setStatus] = useState<string>(ALL);
  const [open, setOpen] = useState<OrderOut | null>(null);
  const [reason, setReason] = useState<{ o: OrderOut; s: OrderStatus } | null>(null);
  const active = useQuery({ queryKey: ["orders", "active"], queryFn: () => apiGet<OrderOut[]>("/orders?scope=active"), refetchInterval: pollInterval(live), enabled: tab === "active" });
  const history = useQuery({
    queryKey: ["orders", "history", status],
    queryFn: () => apiGet<OrderOut[]>(`/orders?scope=history&limit=200${status !== ALL ? `&status=${status}` : ""}`),
    enabled: tab === "history",
  });
  const list = active.data ?? [];
  const needs = list.filter((o) => o.order_status === "pending_staff" || o.order_status === "ready");
  const rest = list.filter((o) => !needs.includes(o));

  return (
    <div className="animate-fade-up">
      <PageHeader title="Orders" text={me.restaurant.order_routing_mode === "staff_mediated" ? "New orders wait here for staff to accept before going to the kitchen." : "New orders go straight to the kitchen. You can follow them here."}>
        <Tabs value={tab} onValueChange={(v) => setTab(v as "active" | "history")}>
          <TabsList>
            <TabsTrigger value="active" data-testid="orders-tab-active">Live ({list.length})</TabsTrigger>
            <TabsTrigger value="history" data-testid="orders-tab-history">History</TabsTrigger>
          </TabsList>
        </Tabs>
      </PageHeader>

      {tab === "active" ? (
        <div className="space-y-8">
          {active.isError && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Connection problem — retrying every few seconds. No orders are lost.</p>}
          {active.isLoading && <Spinner className="text-brand" />}
          {!active.isLoading && list.length === 0 && <EmptyState icon={<ClipboardList className="size-5" />} title="No live orders" text="Orders placed from your table QR codes will show up here automatically." testId="orders-empty" />}
          {needs.length > 0 && (
            <section>
              <h2 className="mb-3 font-heading text-lg font-semibold">Needs your action <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-800">{needs.length}</span></h2>
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" data-testid="orders-needs-action">
                {needs.map((o) => <OrderCard key={o.id} o={o} role={me.role} now={now} onOpen={setOpen} onNeedReason={(o, s) => setReason({ o, s })} />)}
              </div>
            </section>
          )}
          {rest.length > 0 && (
            <section>
              <h2 className="mb-3 font-heading text-lg font-semibold">In the kitchen</h2>
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3" data-testid="orders-in-kitchen">
                {rest.map((o) => <OrderCard key={o.id} o={o} role={me.role} now={now} onOpen={setOpen} onNeedReason={(o, s) => setReason({ o, s })} />)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border bg-white">
          <div className="flex items-center gap-3 border-b p-4">
            <span className="text-sm text-slate-500">Filter</span>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-52" data-testid="history-status-filter">
                <SelectValue>{(v) => (v === ALL ? "All statuses" : STATUS_META[v as OrderStatus]?.label)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {(Object.keys(STATUS_META) as OrderStatus[]).map((s) => <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {history.isLoading ? (
            <div className="p-6"><Spinner className="text-brand" /></div>
          ) : (history.data ?? []).length === 0 ? (
            <p className="p-6 text-sm text-slate-500" data-testid="history-empty">No orders found.</p>
          ) : (
            <Table data-testid="history-table">
              <TableHeader>
                <TableRow><TableHead>Order</TableHead><TableHead>Table</TableHead><TableHead>Time</TableHead><TableHead>Items</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {history.data!.map((o) => (
                  <TableRow key={o.id} className="cursor-pointer" onClick={() => setOpen(o)} data-testid={`history-row-${o.order_number}`}>
                    <TableCell className="font-semibold">#{o.order_number}</TableCell>
                    <TableCell>{o.table_number}</TableCell>
                    <TableCell>{new Date(o.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</TableCell>
                    <TableCell className="max-w-xs truncate">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</TableCell>
                    <TableCell><StatusBadge status={o.order_status} /></TableCell>
                    <TableCell className="text-right">{inr(o.total_amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}
      <OrderDetailDialog order={open} onClose={() => setOpen(null)} />
      <ReasonDialog order={reason?.o ?? null} status={reason?.s ?? "rejected"} onClose={() => setReason(null)} />
    </div>
  );
}
