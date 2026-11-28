import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate, useOutletContext } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChefHat, ClipboardList, LayoutDashboard, LogOut, Menu as MenuIcon, QrCode, Settings, UtensilsCrossed, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { DemoBadge, LiveIndicator, Logo, Spinner } from "@/components/brand";
import { ApiError, apiPatch, errorMessage } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import { endSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import { useLiveOrders, useMe, type LiveState } from "@/hooks/uselive";
import type { Me, RestaurantOut, Role } from "@/lib/types";

export interface DashCtx {
  me: Me;
  live: LiveState;
}
export const useDash = () => useOutletContext<DashCtx>();
export const canManage = (r: Role) => r === "owner" || r === "manager";

const NAV: { to: string; label: string; icon: typeof LayoutDashboard; roles: Role[] }[] = [
  { to: "/dashboard", label: "Overview", icon: LayoutDashboard, roles: ["owner", "manager", "waiter"] },
  { to: "/dashboard/orders", label: "Orders", icon: ClipboardList, roles: ["owner", "manager", "waiter"] },
  { to: "/dashboard/tables", label: "Tables & QR", icon: QrCode, roles: ["owner", "manager", "waiter"] },
  { to: "/dashboard/menu", label: "Menu", icon: UtensilsCrossed, roles: ["owner", "manager"] },
  { to: "/dashboard/staff", label: "Staff", icon: Users, roles: ["owner", "manager"] },
  { to: "/dashboard/settings", label: "Settings", icon: Settings, roles: ["owner"] },
];

function Sidebar({ me, onNavigate }: { me: Me; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-6 p-5">
      <Logo />
      <nav className="flex flex-col gap-1" aria-label="Dashboard">
        {NAV.filter((n) => n.roles.includes(me.role)).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === "/dashboard"}
            onClick={onNavigate}
            data-testid={`sidebar-nav-${n.label.toLowerCase().replace(/\W+/g, "-")}`}
            className={({ isActive }) =>
              cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors", isActive ? "bg-brand-soft text-emerald-800" : "text-slate-600 hover:bg-slate-100")
            }
          >
            <n.icon className="size-4" /> {n.label}
          </NavLink>
        ))}
        {canManage(me.role) && (
          <NavLink to="/kitchen" onClick={onNavigate} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100" data-testid="sidebar-nav-kitchen">
            <ChefHat className="size-4" /> Kitchen display
          </NavLink>
        )}
      </nav>
      <div className="mt-auto rounded-2xl border bg-slate-50 p-3">
        <p className="truncate text-sm font-semibold" data-testid="sidebar-user-name">{me.full_name || me.email}</p>
        <p className="text-xs text-slate-500" data-testid="sidebar-user-role">{ROLE_LABEL[me.role]}</p>
        <Button variant="ghost" size="sm" className="mt-2 w-full justify-start px-2" onClick={() => endSession("/login")} data-testid="logout-button">
          <LogOut className="size-4" /> Log out
        </Button>
      </div>
    </div>
  );
}

function OpenToggle({ r, editable }: { r: RestaurantOut; editable: boolean }) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (v: boolean) => apiPatch<RestaurantOut>("/restaurant", { accepting_orders: v }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["me"] });
      toast.success(res.accepting_orders ? "Now accepting orders" : "Ordering paused");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <button
      type="button"
      disabled={!editable || m.isPending}
      onClick={() => m.mutate(!r.accepting_orders)}
      data-testid="accepting-orders-toggle"
      title={editable ? "Click to change" : "Only the owner can change this"}
      className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors", r.accepting_orders ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-100 text-slate-600", editable && "hover:border-slate-400")}
    >
      <span className={cn("size-2 rounded-full", r.accepting_orders ? "bg-emerald-500" : "bg-slate-400")} />
      {r.accepting_orders ? "Open · taking orders" : "Closed · ordering paused"}
    </button>
  );
}

export default function DashboardLayout() {
  const me = useMe();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const live = useLiveOrders(me.data?.restaurant.id, true);

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) navigate("/login", { replace: true });
    if (me.error && !(me.error instanceof ApiError)) navigate("/login", { replace: true });
    if (me.data?.role === "kitchen") navigate("/kitchen", { replace: true });
  }, [me.error, me.data, navigate]);

  if (me.isLoading) return <div className="grid min-h-screen place-items-center"><Spinner className="text-brand" /></div>;
  if (!me.data) {
    return (
      <div className="grid min-h-screen place-items-center px-6 text-center" data-testid="dashboard-access-error">
        <div>
          <Logo />
          <p className="mt-6 text-slate-600">{errorMessage(me.error, "Please log in to continue.")}</p>
          <Button className="mt-4" onClick={() => endSession("/login")}>Go to login</Button>
        </div>
      </div>
    );
  }
  const r = me.data.restaurant;
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r bg-white lg:block">
        <Sidebar me={me.data} />
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <Sidebar me={me.data} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-white/85 px-5 py-3 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu" data-testid="mobile-nav-button">
              <MenuIcon className="size-5" />
            </Button>
            <div>
              <p className="font-heading text-lg font-semibold leading-tight" data-testid="dashboard-restaurant-name">{r.name}</p>
              <p className="text-xs text-slate-500">{r.order_routing_mode === "direct" ? "Orders go direct to kitchen" : "Orders go through staff first"}</p>
            </div>
            {r.is_demo && <DemoBadge />}
          </div>
          <div className="flex items-center gap-2">
            <LiveIndicator state={live} />
            <OpenToggle r={r} editable={me.data.role === "owner"} />
          </div>
        </header>
        <main className="px-5 py-6 sm:px-8">
          <Outlet context={{ me: me.data, live } satisfies DashCtx} />
        </main>
      </div>
    </div>
  );
}

export function PageHeader({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-heading text-3xl font-semibold tracking-[-0.02em]">{title}</h1>
        {text && <p className="mt-1 text-slate-600">{text}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
