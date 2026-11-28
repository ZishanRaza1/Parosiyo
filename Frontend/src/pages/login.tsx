import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo, Spinner } from "@/components/brand";
import { apiGet, errorMessage } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import { beginSession } from "@/lib/session";
import type { Me } from "@/lib/types";

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link to="/" className="w-fit">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center">
          <div className="w-full max-w-md animate-fade-up py-10">
            <h1 className="font-heading text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
            {subtitle && <p className="mt-2 text-slate-600">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>
        </div>
      </div>
      <div className="relative hidden bg-navy lg:block">
        <img
          src="https://images.unsplash.com/photo-1648462908676-8305f0eff8e0?auto=format&fit=crop&w=1200&q=70"
          alt=""
          className="absolute inset-0 h-full w-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-navy/90 to-slate-800/80" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <p className="max-w-md font-heading text-3xl font-semibold leading-tight">
            From table to kitchen in seconds — without a single missed order.
          </p>
          <p className="mt-3 max-w-md text-slate-300">QR menus, staff order inbox and kitchen display, built for Indian restaurants.</p>
        </div>
      </div>
    </div>
  );
}

export async function routeAfterLogin(navigate: ReturnType<typeof useNavigate>) {
  beginSession();
  const me = await apiGet<Me>("/me");
  navigate(me.role === "kitchen" ? "/kitchen" : me.role === "waiter" ? "/dashboard/orders" : "/dashboard", { replace: true });
}

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const sb = await getSupabase();
      const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (err) throw new Error(err.message === "Invalid login credentials" ? "Email or password is incorrect." : err.message);
      await routeAfterLogin(navigate);
      toast.success("Welcome back");
    } catch (err) {
      setError(err instanceof Error && !("status" in err) ? err.message : errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Log in to Parosiyo" subtitle="For restaurant owners, managers and staff.">
      <form onSubmit={onSubmit} className="space-y-5" data-testid="login-form">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" data-testid="login-email-input" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" data-testid="login-password-input" />
        </div>
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" data-testid="login-error">{error}</p>}
        <Button type="submit" disabled={loading} className="h-11 w-full text-base" data-testid="login-submit-button">
          {loading ? <Spinner className="size-4" /> : "Log in"}
        </Button>
      </form>
      <div className="mt-8 space-y-2 text-sm text-slate-600">
        <p>
          New restaurant? <Link to="/register" className="font-semibold text-brand hover:underline" data-testid="login-register-link">Register here</Link>
        </p>
        <p>
          Kitchen tablet? <Link to="/kitchen" className="font-semibold text-brand hover:underline" data-testid="login-kitchen-link">Use kitchen PIN login</Link>
        </p>
      </div>
    </AuthShell>
  );
}
