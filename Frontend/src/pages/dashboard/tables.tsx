import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import { Download, ExternalLink, FileDown, Pencil, Play, Plus, Printer, QrCode, RefreshCw, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, Spinner } from "@/components/brand";
import { apiBlob, apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "@/lib/api";
import { inr, tableUrl, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { pollInterval, useNow } from "@/hooks/uselive";
import type { Ok, SessionBill, TableIn, TableOut } from "@/lib/types";
import { PageHeader, canManage, useDash } from "@/pages/dashboard/Layout";

function TableForm({ initial, onClose }: { initial: TableOut | "new" | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<TableIn>({ table_number: "", label: "", seats: 4 });
  useEffect(() => {
    if (initial && initial !== "new") setForm({ table_number: initial.table_number, label: initial.label, seats: initial.seats });
    else setForm({ table_number: "", label: "", seats: 4 });
  }, [initial]);
  const m = useMutation({
    mutationFn: () => (initial === "new" ? apiPost<TableOut>("/tables", form) : apiPatch<TableOut>(`/tables/${(initial as TableOut).id}`, form)),
    onSuccess: () => {
      toast.success(initial === "new" ? "Table added" : "Table updated");
      qc.invalidateQueries({ queryKey: ["tables"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open={!!initial} onOpenChange={(v) => !v && onClose()}>
      <DialogContent data-testid="table-form-dialog">
        <DialogHeader><DialogTitle>{initial === "new" ? "Add table" : "Edit table"}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="tn">Table number</Label><Input id="tn" required maxLength={20} value={form.table_number} onChange={(e) => setForm({ ...form, table_number: e.target.value })} data-testid="table-number-input" /></div>
            <div className="space-y-1.5"><Label htmlFor="ts">Seats</Label><Input id="ts" type="number" min={1} max={50} value={form.seats} onChange={(e) => setForm({ ...form, seats: Number(e.target.value) || 1 })} data-testid="table-seats-input" /></div>
          </div>
          <div className="space-y-1.5"><Label htmlFor="tl">Label (optional)</Label><Input id="tl" maxLength={60} placeholder="e.g. Window, Terrace" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} data-testid="table-label-input" /></div>
          <DialogFooter><Button type="submit" disabled={m.isPending} data-testid="table-form-submit">{m.isPending ? <Spinner className="size-4" /> : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function QrDialog({ table, slug, name, manage, onClose }: { table: TableOut | null; slug: string; name: string; manage: boolean; onClose: () => void }) {
  const [src, setSrc] = useState<string>("");
  const qc = useQueryClient();
  const url = table ? tableUrl(slug, table.qr_token) : "";
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { width: 720, margin: 1, color: { dark: "#0F172A" } }).then(setSrc);
  }, [url]);
  const regen = useMutation({
    mutationFn: () => apiPost<TableOut>(`/tables/${table!.id}/regenerate-qr`),
    onSuccess: () => {
      toast.success("New QR created. Old printed QR codes for this table no longer work.");
      qc.invalidateQueries({ queryKey: ["tables"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  function print() {
    const w = window.open("", "_blank", "width=600,height=800");
    if (!w) return toast.error("Please allow pop-ups to print.");
    w.document.write(`<html><head><title>Table ${table?.table_number}</title></head><body style="font-family:sans-serif;text-align:center;padding:40px"><h2>${name}</h2><img src="${src}" style="width:320px"/><h1>Table ${table?.table_number}</h1><p>Scan to view the menu &amp; order</p><small>Powered by Parosiyo</small><script>window.onload=()=>{window.print()}</script></body></html>`);
    w.document.close();
  }
  return (
    <Dialog open={!!table} onOpenChange={(v) => !v && onClose()}>
      <DialogContent data-testid="qr-dialog">
        <DialogHeader>
          <DialogTitle>QR code · Table {table?.table_number}</DialogTitle>
          <DialogDescription>Customers scan this to open your menu for this table. They can order only after staff start the table.</DialogDescription>
        </DialogHeader>
        <div className="grid place-items-center rounded-2xl border bg-white p-5">
          {src ? <img src={src} alt={`QR for table ${table?.table_number}`} className="size-60" data-testid="qr-image" /> : <Spinner />}
          <p className="mt-3 font-heading text-xl font-semibold">Table {table?.table_number}</p>
        </div>
        <p className="break-all rounded-lg bg-slate-50 p-2 font-mono text-xs text-slate-600" data-testid="qr-url">{url}</p>
        <div className="flex flex-wrap gap-2">
          <a href={src} download={`table-${table?.table_number}-qr.png`} className="inline-flex"><Button variant="outline" data-testid="qr-download-button"><Download className="size-4" /> Download PNG</Button></a>
          <Button variant="outline" onClick={print} data-testid="qr-print-button"><Printer className="size-4" /> Print</Button>
          <a href={url} target="_blank" rel="noreferrer"><Button variant="ghost" data-testid="qr-open-link"><ExternalLink className="size-4" /> Open menu</Button></a>
          {manage && (
            <Button variant="ghost" className="text-rose-700" disabled={regen.isPending} onClick={() => { if (confirm("Create a new QR for this table? The old QR will stop working immediately.")) regen.mutate(); }} data-testid="qr-regenerate-button">
              <RefreshCw className="size-4" /> Regenerate
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EndSessionDialog({ table, onClose }: { table: TableOut | null; onClose: () => void }) {
  const qc = useQueryClient();
  const bill = useQuery({ queryKey: ["bill", table?.id], queryFn: () => apiGet<SessionBill>(`/tables/${table!.id}/session/bill`), enabled: !!table });
  const end = useMutation({
    mutationFn: () => apiPost<SessionBill>(`/tables/${table!.id}/session/end`),
    onSuccess: () => {
      toast.success(`Table ${table?.table_number} closed`);
      qc.invalidateQueries({ queryKey: ["tables"] });
      qc.invalidateQueries({ queryKey: ["summary"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const b = bill.data;
  return (
    <Dialog open={!!table} onOpenChange={(v) => !v && onClose()}>
      <DialogContent data-testid="end-session-dialog">
        <DialogHeader>
          <DialogTitle>Close Table {table?.table_number}</DialogTitle>
          <DialogDescription>Closing stops new orders from this table until a waiter starts it again.</DialogDescription>
        </DialogHeader>
        {bill.isLoading && <Spinner />}
        {b && (
          <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-sm" data-testid="session-bill">
            <div className="flex justify-between"><span>Orders</span><span>{b.order_count}</span></div>
            <div className="flex justify-between"><span>Subtotal</span><span>{inr(b.subtotal)}</span></div>
            {b.discount_amount > 0 && <div className="flex justify-between"><span>Discount</span><span>− {inr(b.discount_amount)}</span></div>}
            <div className="flex justify-between"><span>Tax</span><span>{inr(b.tax_amount)}</span></div>
            <div className="flex justify-between border-t pt-2 font-heading text-lg font-semibold"><span>Bill total</span><span data-testid="session-bill-total">{inr(b.total_amount)}</span></div>
            {b.open_order_count > 0 && <p className="pt-1 text-amber-700">{b.open_order_count} order(s) are still in progress.</p>}
            <p className="text-xs text-slate-500">Rejected and cancelled orders are not included. Collect payment at the counter.</p>
          </div>
        )}
        <DialogFooter>
          <Button onClick={() => end.mutate()} disabled={end.isPending || !b} data-testid="end-session-confirm">{end.isPending ? <Spinner className="size-4" /> : "Close table"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function Tables() {
  const { me, live } = useDash();
  const manage = canManage(me.role);
  const now = useNow();
  const qc = useQueryClient();
  const [form, setForm] = useState<TableOut | "new" | null>(null);
  const [qr, setQr] = useState<TableOut | null>(null);
  const [ending, setEnding] = useState<TableOut | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const tables = useQuery({ queryKey: ["tables"], queryFn: () => apiGet<TableOut[]>("/tables"), refetchInterval: pollInterval(live) * 2 });
  const start = useMutation({
    mutationFn: (t: TableOut) => apiPost<TableOut>(`/tables/${t.id}/session/start`),
    onSuccess: (t) => {
      toast.success(`Table ${t.table_number} started. Tell the guests their code: ${t.active_session?.session_code}`);
      qc.invalidateQueries({ queryKey: ["tables"] });
      qc.invalidateQueries({ queryKey: ["summary"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const patch = useMutation({
    mutationFn: ({ t, is_active }: { t: TableOut; is_active: boolean }) => apiPatch<TableOut>(`/tables/${t.id}`, { is_active }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tables"] }),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (t: TableOut) => apiDelete<Ok>(`/tables/${t.id}`),
    onSuccess: () => { toast.success("Table removed"); qc.invalidateQueries({ queryKey: ["tables"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  async function downloadPdf() {
    setPdfLoading(true);
    try {
      const blob = await apiBlob(`/tables/qr-pdf?origin=${encodeURIComponent(window.location.origin)}`);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "parosiyo-table-qr-codes.pdf";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setPdfLoading(false);
    }
  }

  const list = tables.data ?? [];
  return (
    <div className="animate-fade-up">
      <PageHeader title="Tables & QR codes" text="Start a table when guests sit down and tell them the 4-digit code. Orders are only accepted from started tables.">
        {manage && (
          <>
            <Button variant="outline" onClick={downloadPdf} disabled={pdfLoading || list.length === 0} data-testid="download-all-qr-pdf"><FileDown className="size-4" /> {pdfLoading ? "Preparing…" : "All QR codes (PDF)"}</Button>
            <Button onClick={() => setForm("new")} data-testid="add-table-button"><Plus className="size-4" /> Add table</Button>
          </>
        )}
      </PageHeader>
      {tables.isLoading && <Spinner className="text-brand" />}
      {tables.isError && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{errorMessage(tables.error)}</p>}
      {!tables.isLoading && list.length === 0 && (
        <EmptyState icon={<QrCode className="size-5" />} title="No tables yet" text="Add your tables to generate a unique QR code for each one." testId="tables-empty">
          {manage && <Button className="mt-2" onClick={() => setForm("new")}>Add your first table</Button>}
        </EmptyState>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {list.map((t) => {
          const s = t.active_session;
          return (
            <article key={t.id} className={cn("flex flex-col rounded-2xl border bg-white p-5", s && "border-brand/40 ring-1 ring-brand/20", !t.is_active && "opacity-60")} data-testid={`table-card-${t.table_number}`}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-heading text-2xl font-semibold">Table {t.table_number}</p>
                  <p className="text-sm text-slate-500">{[t.label, `${t.seats} seats`].filter(Boolean).join(" · ")}</p>
                </div>
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", !t.is_active ? "bg-slate-100 text-slate-500" : s ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600")} data-testid="table-status">
                  {!t.is_active ? "Inactive" : s ? "Open" : "Free"}
                </span>
              </div>
              {s ? (
                <div className="mt-4 rounded-xl bg-brand-soft/60 p-3">
                  <p className="text-xs font-medium uppercase tracking-wider text-emerald-800">Table code for guests</p>
                  <p className="font-mono text-3xl font-semibold tracking-[0.3em] text-navy" data-testid="table-session-code">{s.session_code}</p>
                  <p className="text-xs text-slate-500">Started {timeAgo(s.opened_at, now)}</p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-dashed p-3 text-sm text-slate-500">Not started — guests can browse but not order.</div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {t.is_active && (s ? (
                  <Button variant="outline" size="sm" onClick={() => setEnding(t)} data-testid="end-session-button"><Square className="size-3.5" /> Close table</Button>
                ) : (
                  <Button size="sm" onClick={() => start.mutate(t)} disabled={start.isPending} data-testid="start-session-button"><Play className="size-3.5" /> Start table</Button>
                ))}
                <Button variant="ghost" size="sm" onClick={() => setQr(t)} data-testid="show-qr-button"><QrCode className="size-3.5" /> QR</Button>
                {manage && (
                  <>
                    <Button variant="ghost" size="icon-sm" aria-label="Edit table" onClick={() => setForm(t)} data-testid="edit-table-button"><Pencil className="size-3.5" /></Button>
                    <Button variant="ghost" size="sm" onClick={() => patch.mutate({ t, is_active: !t.is_active })} data-testid="toggle-table-active-button">{t.is_active ? "Deactivate" : "Activate"}</Button>
                    {!t.is_active && (
                      <Button variant="ghost" size="icon-sm" aria-label="Delete table" onClick={() => { if (confirm(`Remove table ${t.table_number}? Past orders are kept.`)) del.mutate(t); }} data-testid="delete-table-button"><Trash2 className="size-3.5 text-rose-600" /></Button>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
      <TableForm initial={form} onClose={() => setForm(null)} />
      <QrDialog table={qr} slug={me.restaurant.slug} name={me.restaurant.name} manage={manage} onClose={() => setQr(null)} />
      <EndSessionDialog table={ending} onClose={() => setEnding(null)} />
    </div>
  );
}
