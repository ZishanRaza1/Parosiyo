import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/brand";
import { apiPatch, errorMessage } from "@/lib/api";
import type { RestaurantOut, RestaurantUpdate, RoutingMode } from "@/lib/types";
import { PageHeader, useDash } from "@/pages/dashboard/Layout";
import { ImageUpload } from "@/pages/dashboard/menu";
import { RoutingChoice } from "@/pages/Register";

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 border-b py-6 last:border-0 lg:grid-cols-[280px_1fr]">
      <div><h2 className="font-heading text-lg font-semibold">{title}</h2>{text && <p className="mt-1 text-sm text-slate-500">{text}</p>}</div>
      <div className="max-w-xl space-y-4">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const { me } = useDash();
  const r = me.restaurant;
  const qc = useQueryClient();
  const [f, setF] = useState({ name: r.name, phone: r.phone, address: r.address, city: r.city, state: r.state });
  const [logo, setLogo] = useState<string | null>(r.logo_url);
  const [mode, setMode] = useState<RoutingMode>(r.order_routing_mode);
  const [tax, setTax] = useState(String(r.tax_percent));
  const [disc, setDisc] = useState(String(r.discount_percent));
  useEffect(() => {
    setF({ name: r.name, phone: r.phone, address: r.address, city: r.city, state: r.state });
    setLogo(r.logo_url); setMode(r.order_routing_mode); setTax(String(r.tax_percent)); setDisc(String(r.discount_percent));
  }, [r]);

  const save = useMutation({
    mutationFn: (body: RestaurantUpdate) => apiPatch<RestaurantOut>("/restaurant", body),
    onSuccess: () => { toast.success("Settings saved"); qc.invalidateQueries({ queryKey: ["me"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const taxOk = tax !== "" && Number(tax) >= 0 && Number(tax) <= 50;
  const discOk = disc !== "" && Number(disc) >= 0 && Number(disc) <= 100;

  return (
    <div className="animate-fade-up">
      <PageHeader title="Settings" text="Only the owner can change these settings." />
      <div className="rounded-2xl border bg-white px-6">
        <Section title="Restaurant profile" text="Shown to customers on the menu.">
          <form className="grid grid-cols-2 gap-4" onSubmit={(e) => { e.preventDefault(); save.mutate({ ...f, logo_url: logo }); }} data-testid="profile-form">
            <div className="col-span-2 space-y-1.5"><Label>Logo</Label><ImageUpload value={logo} onChange={setLogo} testId="logo-upload" /></div>
            {([["name", "Restaurant name", 2], ["phone", "Phone", 2], ["address", "Address", 2], ["city", "City", 1], ["state", "State", 1]] as const).map(([k, label, span]) => (
              <div key={k} className={span === 2 ? "col-span-2 space-y-1.5" : "space-y-1.5"}>
                <Label htmlFor={`s-${k}`}>{label}</Label>
                <Input id={`s-${k}`} required minLength={2} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`settings-${k}-input`} />
              </div>
            ))}
            <Button type="submit" className="col-span-2 w-fit" disabled={save.isPending} data-testid="save-profile-button">{save.isPending ? <Spinner className="size-4" /> : "Save profile"}</Button>
          </form>
        </Section>
        <Section title="Order routing" text="Applies to new orders only. Orders already placed keep their original flow.">
          <RoutingChoice value={mode} onChange={setMode} />
          <Button disabled={mode === r.order_routing_mode || save.isPending} onClick={() => save.mutate({ order_routing_mode: mode })} data-testid="save-routing-button">Save routing</Button>
        </Section>
        <Section title="Ordering & billing" text="Prices, taxes and discounts are always calculated on the server.">
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-[#0D825E]" checked={r.accepting_orders} onChange={(e) => save.mutate({ accepting_orders: e.target.checked })} data-testid="settings-accepting-orders-checkbox" />
            Accepting orders (turn off to pause all QR ordering)
          </label>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5"><Label htmlFor="tax">Tax / GST %</Label><Input id="tax" type="number" min={0} max={50} step="0.01" value={tax} onChange={(e) => setTax(e.target.value)} data-testid="settings-tax-input" /></div>
            <div className="space-y-1.5"><Label htmlFor="disc">Discount % on every order</Label><Input id="disc" type="number" min={0} max={100} step="0.01" value={disc} onChange={(e) => setDisc(e.target.value)} data-testid="settings-discount-input" /></div>
          </div>
          <p className="text-xs text-slate-500">Discount is applied to the subtotal first; tax is then charged on the discounted amount.</p>
          <Button disabled={!taxOk || !discOk || save.isPending} onClick={() => save.mutate({ tax_percent: Number(tax), discount_percent: Number(disc) })} data-testid="save-billing-button">Save billing</Button>
        </Section>
      </div>
    </div>
  );
}
