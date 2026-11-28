import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/brand";
import { apiGet, apiPost, errorMessage } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import { getSupabase } from "@/lib/supabase";
import type { InviteInfo, Ok } from "@/lib/types";
import { AuthShell, routeAfterLogin } from "@/pages/login";

export default function JoinInvite() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => apiGet<InviteInfo>(`/auth/invite/${token}`), retry: false });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!invite.data) return;
    setLoading(true);
    setError(null);
    try {
      await apiPost<Ok>("/auth/accept-invite", { token, full_name: name, password });
      const sb = await getSupabase();
      const { error: err } = await sb.auth.signInWithPassword({ email: invite.data.email, password });
      if (err) throw new Error(err.message);
      await routeAfterLogin(navigate);
      toast.success(`Welcome to ${invite.data.restaurant_name}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      title={invite.data ? `Join ${invite.data.restaurant_name}` : "Join your restaurant team"}
      subtitle={invite.data ? `You were invited as ${ROLE_LABEL[invite.data.role]}.` : undefined}
    >
      {invite.isLoading && <Spinner />}
      {invite.isError && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" data-testid="invite-error">{errorMessage(invite.error)}</p>
      )}
      {invite.data && (
        <form onSubmit={submit} className="space-y-4" data-testid="join-form">
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input value={invite.data.email} disabled className="h-11" data-testid="join-email" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Your name</Label>
            <Input id="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className="h-11" data-testid="join-name-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw">Create a password (min 8 characters)</Label>
            <Input id="pw" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" data-testid="join-password-input" />
          </div>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <Button type="submit" disabled={loading} className="h-11 w-full" data-testid="join-submit-button">
            {loading ? <Spinner className="size-4" /> : "Create account & join"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
