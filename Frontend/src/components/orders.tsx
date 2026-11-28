import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FoodMark, StatusBadge } from "@/components/brand";
import { apiPost, errorMessage } from "@/lib/api";
import { clockTime, inr, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OrderOut, OrderStatus, Role } from "@/lib/types";

/** Which buttons a role sees for an order. The database enforces the same rules. */
export function actionsFor(o: OrderOut, role: Role): { status: OrderStatus; label: string; variant: "default" | "outline" | "destructive" }[] {
  const staff = role === "owner" || role === "manager" || role === "waiter";
  const mgr = role === "owner" || role === "manager";
  const out: { status: OrderStatus; label: string; variant: "default" | "outline" | "destructive" }[] = [];
  switch (o.order_status) {
    case "pending_staff":
      if (staff) out.push({ status: "accepted", label: "Accept & send to kitchen", variant: "default" }, { status: "rejected", label: "Reject", variant: "destructive" });
      break;
    case "pending_kitchen":
      if (mgr) out.push({ status: "accepted", label: "Accept (kitchen)", variant: "outline" });
      if (staff) out.push({ status: "rejected", label: "Reject", variant: "destructive" });
      break;
    case "accepted":
      if (mgr) out.push({ status: "preparing", label: "Start preparing", variant: "outline" });
      if (staff) out.push({ status: "cancelled", label: "Cancel", variant: "destructive" });
      break;
    case "preparing":
      if (mgr) out.push({ status: "ready", label: "Mark ready", variant: "outline" });
      break;
    case "ready":
      if (staff) out.push({ status: "served", label: "Mark served", variant: "default" });
      break;
  }
  return out;
}

export function useOrderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: OrderStatus; reason?: string }) =>
      apiPost<OrderOut>(`/orders/${id}/status`, { status, reason: reason ?? "" }),
    onSuccess: (o) => {
      toast.success(`Order #${o.order_number} updated`);
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["summary"] });
      qc.invalidateQueries({ queryKey: ["order"] });
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });
}

export function ReasonDialog({ order, status, onClose }: { order: OrderOut | null; status: OrderStatus; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const m = useOrderStatus();
  return (
    <Dialog open={!!order} onOpenChange={(v) => { if (!v) { setReason(""); onClose(); } }}>
      <DialogContent data-testid="reason-dialog">
        <DialogHeader>
          <DialogTitle>{status === "rejected" ? "Reject" : "Cancel"} order #{order?.order_number}</DialogTitle>
          <DialogDescription>The customer will see this reason on their order screen.</DialogDescription>
        </DialogHeader>
        <Label htmlFor="reason">Reason</Label>
        <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Kitchen closing, item finished" data-testid="reason-input" />
        <DialogFooter>
          <Button
            variant="destructive"
            disabled={!reason.trim() || m.isPending}
            onClick={() => order && m.mutate({ id: order.id, status, reason }, { onSuccess: () => { setReason(""); onClose(); } })}
            data-testid="reason-confirm-button"
          >
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function OrderCard({ o, role, now, onOpen, onNeedReason }: { o: OrderOut; role: Role; now: number; onOpen: (o: OrderOut) => void; onNeedReason: (o: OrderOut, s: OrderStatus) => void }) {
  const m = useOrderStatus();
  const acts = actionsFor(o, role);
  const urgent = o.order_status === "pending_staff";
  return (
    <article className={cn("flex flex-col rounded-2xl border bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-md", urgent && "border-amber-300")} data-testid={`order-card-${o.order_number}`}>
      <button type="button" className="text-left" onClick={() => onOpen(o)} data-testid="order-card-open">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-heading text-lg font-semibold">#{o.order_number} · Table {o.table_number}</p>
            <p className="flex items-center gap-1 text-xs text-slate-500"><Clock className="size-3" /> {clockTime(o.created_at)} · {timeAgo(o.created_at, now)}</p>
          </div>
          <StatusBadge status={o.order_status} />
        </div>
        <ul className="mt-3 space-y-1 text-sm">
          {o.items.map((it) => (
            <li key={it.id}>
              <span className="flex items-center gap-2"><FoodMark type={it.food_type} className="size-3.5" /><strong>{it.quantity}×</strong> {it.name}</span>
              {it.special_instructions && <span className="ml-6 block text-xs text-amber-700">“{it.special_instructions}”</span>}
            </li>
          ))}
        </ul>
        {o.customer_note && <p className="mt-2 flex gap-1.5 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><MessageSquare className="size-3.5 shrink-0" />{o.customer_note}</p>}
        {o.rejection_reason && <p className="mt-2 text-xs text-rose-700">Reason: {o.rejection_reason}</p>}
      </button>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3 mt-3">
        <span className="font-semibold" data-testid="order-card-total">{inr(o.total_amount)}</span>
        <div className="flex flex-wrap gap-2">
          {acts.map((a) => (
            <Button
              key={a.status}
              size="sm"
              variant={a.variant}
              disabled={m.isPending}
              onClick={() => (a.status === "rejected" || a.status === "cancelled" ? onNeedReason(o, a.status) : m.mutate({ id: o.id, status: a.status }))}
              data-testid={`order-action-${a.status}`}
            >
              {a.label}
            </Button>
          ))}
        </div>
      </div>
    </article>
  );
}
