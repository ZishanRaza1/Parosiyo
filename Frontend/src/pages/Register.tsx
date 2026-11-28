import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChefHat, Check, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/brand";
import { apiPost, errorMessage } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import type { Ok, RegisterIn, RoutingMode } from "@/lib/types";
import { AuthShell, routeAfterLogin } from "@/pages/login";

const FIELDS: { key: keyof RegisterIn; label: string; type?: string; auto?: string; half?: boolean }[] = [
  { key: "owner_name", label: "Your name", auto: "name" },
  { key: "email", label: "Email", type: "email", auto: "email" },
  { key: "password", label: "Password (min 8 characters)", type: "password", auto: "new-password" },
  { key: "restaurant_name", label: "Restaurant name" },
  { key: "phone", label: "Restaurant phone", type: "tel" },
  { key: "address", label: "Address" },
  { key: "city", label: "City", half: true },
  { key: "state", label: "State", half: true },
];

export const ROUTING_OPTIONS: { value: RoutingMode; title: string; text: string; icon: typeof ChefHat }[] = [
  { value: "direct", title: "Direct to Kitchen", text: "Customer orders are automatically sent to the kitchen display system.", icon: ChefHat },
  {
    value: "staff_mediated",
    title: "Through Waiter / Staff",
    text: "Orders first appear on the staff dashboard. Authorised staff review and confirm them before they reach the kitchen.",
    icon: UserCheck,
  },
];

export function RoutingChoice({ value, onChange }: { value: RoutingMode | null; onChange: (v: RoutingMode) => void }) {
  return (
    <div className="grid gap-3" role="radiogroup" aria-label="Order routing">
      {ROUTING_OPTIONS.map((o) => {
        const active = value === o.value;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={active}
            key={o.value}
            onClick={() => onChange(o.value)}
            data-testid={`routing-option-${o.value}`}
            className={cn(
              "flex items-start gap-4 rounded-2xl border-2 bg-white p-5 text-left transition-colors",
              active ? "border-brand bg-brand-soft/40" : "border-border hover:border-slate-300",
            )}
          >
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", active ? "bg-brand text-white" : "bg-slate-100 text-slate-600")}>
              <o.icon className="size-5" />
            </span>
            <span className="flex-1">
              <span className="block font-heading text-lg font-semibold">{o.title}</span>
              <span className="mt-1 block text-sm text-slate-600">{o.text}</span>
            </span>
            {active && <Check className="size-5 text-brand" />}
          </button>
        );
      })}
    </div>
  );
}

export default function Register() {
  const navigate = useNavigate();
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState<Omit<RegisterIn, "order_routing_mode">>({
    owner_name: "", email: "", password: "", restaurant_name: "", phone: "", address: "", city: "", state: "",
  });
  const [mode, setMode] = useState<RoutingMode | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (form.password.length < 8) return setError("Password must be at least 8 characters.");
    setError(null);
    setStep(2);
  }

  async function submit() {
    if (!mode) return setError("Please choose how you want to receive orders.");
    setError(null);
    setLoading(true);
    try {
      await apiPost<Ok>("/auth/register", { ...form, order_routing_mode: mode });
      const sb = await getSupabase();
      const { error: err } = await sb.auth.signInWithPassword({ email: form.email.trim(), password: form.password });
      if (err) throw new Error(err.message);
      await routeAfterLogin(navigate);
      toast.success("Your restaurant is ready. Let's add your menu and tables.");
    } catch (err) {
      setError(errorMessage(err, err instanceof Error ? err.message : undefined));
      if (errorMessage(err).toLowerCase().includes("email")) setStep(1);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={step === 1 ? "Register your restaurant" : "How would you like to receive orders?"}
      subtitle={step === 1 ? "Step 1 of 2 · You'll be the owner of this restaurant account." : "Step 2 of 2 · You can change this later in Settings."}
    >
      {step === 1 ? (
        <form onSubmit={next} className="grid grid-cols-2 gap-4" data-testid="register-form">
          {FIELDS.map((f) => (
            <div key={f.key} className={cn("space-y-1.5", f.half ? "col-span-1" : "col-span-2")}>
              <Label htmlFor={f.key}>{f.label}</Label>
              <Input
                id={f.key}
                type={f.type ?? "text"}
                autoComplete={f.auto}
                required
                minLength={f.key === "password" ? 8 : 2}
                value={form[f.key as keyof typeof form]}
                onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                className="h-11"
                data-testid={`register-${f.key.replace(/_/g, "-")}-input`}
              />
            </div>
          ))}
          <p className="col-span-2 text-xs text-slate-500">You can upload your logo after registration, in Settings.</p>
          {error && <p role="alert" className="col-span-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" data-testid="register-error">{error}</p>}
          <Button type="submit" className="col-span-2 h-11 text-base" data-testid="register-next-button">Continue</Button>
          <p className="col-span-2 text-sm text-slate-600">
            Already registered? <Link to="/login" className="font-semibold text-brand hover:underline">Log in</Link>
          </p>
        </form>
      ) : (
        <div className="space-y-5">
          <RoutingChoice value={mode} onChange={setMode} />
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" data-testid="register-error">{error}</p>}
          <div className="flex gap-3">
            <Button variant="outline" className="h-11" onClick={() => setStep(1)} data-testid="register-back-button">
              <ArrowLeft className="size-4" /> Back
            </Button>
            <Button className="h-11 flex-1 text-base" onClick={submit} disabled={loading} data-testid="register-submit-button">
              {loading ? <Spinner className="size-4" /> : "Create restaurant"}
            </Button>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
