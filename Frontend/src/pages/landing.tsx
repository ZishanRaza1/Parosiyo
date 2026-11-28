import { Link } from "react-router-dom";
import { ArrowRight, ChefHat, QrCode, ShieldCheck, Smartphone, UserCheck, Zap } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/brand";
import { cn } from "@/lib/utils";

const HERO_IMG =
  "https://images.unsplash.com/photo-1728761390316-935ffeb3fbcc?auto=format&fit=crop&w=1400&q=70";

const FEATURES = [
  { icon: QrCode, title: "QR menu per table", text: "Every table gets its own secure QR. Guests browse your menu on their phone — no app, no sign-up." },
  { icon: UserCheck, title: "Dine-in only ordering", text: "Orders open only after your waiter starts the table and shares a 4-digit table code. No remote or prank orders." },
  { icon: ChefHat, title: "Kitchen display", text: "Big, clear order cards with three simple buttons: Accept, Start Preparing, Mark Ready." },
  { icon: Zap, title: "Live updates", text: "New orders and status changes appear instantly on staff, kitchen and customer screens." },
  { icon: ShieldCheck, title: "Your data stays yours", text: "Every restaurant's menu, tables, orders and staff are fully isolated at the database level." },
  { icon: Smartphone, title: "Works on any device", text: "Phones for guests, tablets for the kitchen, laptops for the owner." },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link to="/kitchen" data-testid="nav-kitchen-link" className={cn(buttonVariants({ variant: "ghost" }), "hidden sm:inline-flex")}>
            Kitchen login
          </Link>
          <Link to="/login" data-testid="nav-login-link" className={buttonVariants({ variant: "outline" })}>
            Log in
          </Link>
          <Link to="/register" data-testid="nav-register-link" className={buttonVariants()}>
            Register restaurant
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-7xl gap-10 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:pt-16">
        <div className="animate-fade-up">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[0.15em] text-brand">QR ordering for Indian restaurants</p>
          <h1 className="font-heading text-4xl font-semibold leading-[1.05] tracking-[-0.03em] text-navy sm:text-5xl lg:text-[56px]">
            Table orders that go straight where they need to.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Parosiyo gives your restaurant a QR menu for every table, an order inbox for your staff and a simple kitchen
            screen — all connected, all live.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" data-testid="hero-register-button" className={cn(buttonVariants({ size: "lg" }), "h-12 px-6 text-base")}>
              Set up your restaurant <ArrowRight className="ml-1 size-4" />
            </Link>
            <Link to="/login" data-testid="hero-login-button" className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-12 px-6 text-base")}>
              Staff log in
            </Link>
          </div>
          <div className="mt-10 grid max-w-lg grid-cols-2 gap-3">
            <div className="rounded-2xl border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Mode A</p>
              <p className="mt-1 font-heading text-lg font-semibold">Direct to kitchen</p>
              <p className="text-sm text-slate-500">Guest → Kitchen display</p>
            </div>
            <div className="rounded-2xl border bg-white p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Mode B</p>
              <p className="mt-1 font-heading text-lg font-semibold">Through waiter</p>
              <p className="text-sm text-slate-500">Guest → Staff → Kitchen</p>
            </div>
          </div>
        </div>
        <div className="relative animate-fade-up [animation-delay:120ms]">
          <img src={HERO_IMG} alt="Restaurant dining room" className="h-[420px] w-full rounded-3xl object-cover shadow-xl lg:h-[520px]" />
          <div className="absolute -bottom-6 left-6 w-64 rounded-2xl border bg-white/95 p-4 shadow-lg backdrop-blur">
            <div className="flex items-center justify-between">
              <p className="font-heading text-sm font-semibold">Order #42 · Table 4</p>
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">Preparing</span>
            </div>
            <p className="mt-2 text-sm text-slate-600">2 × Paneer Tikka · 1 × Butter Naan</p>
            <p className="mt-1 text-[11px] text-slate-400">Illustration only</p>
          </div>
        </div>
      </section>

      <section className="border-t bg-white">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <h2 className="max-w-xl font-heading text-3xl font-semibold tracking-[-0.02em]">Everything a busy floor needs. Nothing it doesn't.</h2>
          <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <f.icon className="size-5" />
                </div>
                <div>
                  <p className="font-heading text-lg font-semibold">{f.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-slate-500 sm:px-8">
          <Logo className="text-base" />
          <p>© {new Date().getFullYear()} Parosiyo. Made for Indian restaurants.</p>
        </div>
      </footer>
    </div>
  );
}
