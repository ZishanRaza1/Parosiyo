import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/brand";
import { apiDelete, apiGet, apiPatch, apiPost, errorMessage } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import type { InviteOut, Ok, Role, StaffOverview } from "@/lib/types";
import { PageHeader, useDash } from "@/pages/dashboard/Layout";

const inviteLink = (token: string) => `${window.location.origin}/join/${token}`;
function copy(text: string) {
  navigator.clipboard?.writeText(text).then(() => toast.success("Copied"), () => toast.error("Couldn't copy — please select and copy manually"));
}

export default function Staff() {
  const { me } = useDash();
  const qc = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"waiter" | "manager">("waiter");
  const [created, setCreated] = useState<InviteOut | null>(null);
  const [pin, setPin] = useState("");
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => apiGet<StaffOverview>("/staff") });
  const invite = useMutation({
    mutationFn: () => apiPost<InviteOut>("/staff/invites", { email, role }),
    onSuccess: (inv) => { setCreated(inv); setEmail(""); qc.invalidateQueries({ queryKey: ["staff"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => apiDelete<Ok>(`/staff/invites/${id}`),
    onSuccess: () => { toast.success("Invite revoked"); qc.invalidateQueries({ queryKey: ["staff"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const member = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) => apiPatch<Ok>(`/staff/members/${id}`, { is_active }),
    onSuccess: () => { toast.success("Access updated"); qc.invalidateQueries({ queryKey: ["staff"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setKitchenPin = useMutation({
    mutationFn: () => apiPost<Ok>("/staff/kitchen-pin", { pin }),
    onSuccess: () => { toast.success("Kitchen PIN saved"); setPin(""); qc.invalidateQueries({ queryKey: ["staff"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const d = staff.data;

  return (
    <div className="animate-fade-up">
      <PageHeader title="Staff" text="Invite waiters and managers by email. Kitchen tablets use a shared PIN.">
        <Button onClick={() => { setCreated(null); setInviteOpen(true); }} data-testid="invite-staff-button"><Plus className="size-4" /> Invite staff</Button>
      </PageHeader>
      {staff.isLoading && <Spinner className="text-brand" />}
      {staff.isError && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{errorMessage(staff.error)}</p>}
      {d && (
        <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
          <div className="space-y-6">
            <section className="rounded-2xl border bg-white">
              <h2 className="border-b p-4 font-heading text-lg font-semibold">Team</h2>
              <ul className="divide-y" data-testid="staff-member-list">
                {d.members.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center gap-3 p-4" data-testid={`staff-member-${m.role}`}>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{m.role === "kitchen" ? "Kitchen tablet (shared PIN)" : m.full_name || m.email}</p>
                      <p className="text-sm text-slate-500">{m.role === "kitchen" ? "Signs in with restaurant code + PIN" : m.email}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">{ROLE_LABEL[m.role]}</span>
                    {!m.is_active && <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">Access removed</span>}
                    {me.role === "owner" && m.role !== "owner" && (
                      <Button variant="ghost" size="sm" onClick={() => member.mutate({ id: m.id, is_active: !m.is_active })} data-testid="toggle-member-access-button">
                        {m.is_active ? "Remove access" : "Restore access"}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            {d.invites.length > 0 && (
              <section className="rounded-2xl border bg-white">
                <h2 className="border-b p-4 font-heading text-lg font-semibold">Pending invites</h2>
                <ul className="divide-y" data-testid="pending-invite-list">
                  {d.invites.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1"><p className="font-medium">{i.email}</p><p className="text-xs text-slate-500">{ROLE_LABEL[i.role]} · expires {new Date(i.expires_at).toLocaleDateString("en-IN")}</p></div>
                      <Button variant="outline" size="sm" onClick={() => copy(inviteLink(i.token))} data-testid="copy-invite-link-button"><Copy className="size-3.5" /> Copy link</Button>
                      <Button variant="ghost" size="icon-sm" aria-label="Revoke invite" onClick={() => revoke.mutate(i.id)} data-testid="revoke-invite-button"><Trash2 className="size-4 text-rose-600" /></Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <section className="h-fit rounded-2xl border bg-white p-5" data-testid="kitchen-pin-card">
            <div className="flex items-center gap-2"><KeyRound className="size-5 text-brand" /><h2 className="font-heading text-lg font-semibold">Kitchen display login</h2></div>
            <p className="mt-1 text-sm text-slate-600">On the kitchen tablet, open <strong>/kitchen</strong> and enter:</p>
            <div className="mt-3 rounded-xl bg-slate-50 p-3">
              <p className="text-xs uppercase tracking-wider text-slate-500">Restaurant code</p>
              <p className="flex items-center justify-between font-mono font-semibold" data-testid="restaurant-code">{d.restaurant_code}<Button variant="ghost" size="icon-sm" aria-label="Copy code" onClick={() => copy(d.restaurant_code)}><Copy className="size-3.5" /></Button></p>
            </div>
            <p className="mt-3 text-sm">PIN status: <strong data-testid="kitchen-pin-status">{d.kitchen_pin_set ? "Set" : "Not set yet"}</strong></p>
            <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); setKitchenPin.mutate(); }}>
              <Input inputMode="numeric" maxLength={6} placeholder="New 4–6 digit PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono" aria-label="New kitchen PIN" data-testid="kitchen-pin-input" />
              <Button type="submit" disabled={pin.length < 4 || setKitchenPin.isPending} data-testid="kitchen-pin-save-button">Save</Button>
            </form>
            <p className="mt-2 text-xs text-slate-500">The PIN is stored encrypted. 5 wrong tries lock kitchen login for 5 minutes.</p>
          </section>
        </div>
      )}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent data-testid="invite-dialog">
          <DialogHeader>
            <DialogTitle>Invite a team member</DialogTitle>
            <DialogDescription>We'll create a private invite link. Share it with them on WhatsApp or SMS — they set their own password.</DialogDescription>
          </DialogHeader>
          {created ? (
            <div className="space-y-3">
              <p className="text-sm">Invite for <strong>{created.email}</strong> ({ROLE_LABEL[created.role]}) is ready:</p>
              <p className="break-all rounded-lg bg-slate-50 p-2 font-mono text-xs" data-testid="invite-link">{inviteLink(created.token)}</p>
              <Button onClick={() => copy(inviteLink(created.token))} data-testid="invite-copy-button"><Copy className="size-4" /> Copy invite link</Button>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); invite.mutate(); }}>
              <div className="space-y-1.5"><Label htmlFor="ie">Email</Label><Input id="ie" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="invite-email-input" /></div>
              <div className="space-y-1.5">
                <Label>Role</Label>
                <Select value={role} onValueChange={(v) => setRole(v as "waiter" | "manager")}>
                  <SelectTrigger className="w-full" data-testid="invite-role-select"><SelectValue>{(v) => ROLE_LABEL[v as Role]}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="waiter">Waiter / Staff — accept orders, start tables</SelectItem>
                    {me.role === "owner" && <SelectItem value="manager">Manager — also menu, tables & staff</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter><Button type="submit" disabled={invite.isPending} data-testid="invite-submit-button">{invite.isPending ? <Spinner className="size-4" /> : "Create invite"}</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
