import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock, KeyRound, MapPin, Minus, Plus, Search, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DemoBadge, FoodMark, Logo, Spinner } from "@/components/brand";
import { apiGet, apiPost, errorCode, errorMessage } from "@/lib/api";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Ok, PlaceOrderIn, PlaceOrderOut, PublicItem, PublicMenu } from "@/lib/types";

type Cart = Record<string, { qty: number; instructions: string }>;
interface PlacedOrder { token: string; number: number; at: string }

const SESSION_ERRORS = ["NO_ACTIVE_SESSION", "INVALID_SESSION_CODE", "SESSION_LOCKED"];

function loadJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const v = storage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function Stepper({ qty, onChange, name, big = false }: { qty: number; onChange: (n: number) => void; name: string; big?: boolean }) {
  return (
    <div className={cn("inline-flex items-center rounded-xl border-2 border-brand bg-white", big ? "h-11" : "h-10")}>
      <button type="button" aria-label={`Remove one ${name}`} onClick={() => onChange(qty - 1)} className="grid h-full w-10 place-items-center text-brand active:scale-90 transition-transform" data-testid="cart-qty-decrease">
        <Minus className="size-4" />
      </button>
      <span className="min-w-6 text-center font-semibold" data-testid="cart-qty-value">{qty}</span>
      <button type="button" aria-label={`Add one ${name}`} onClick={() => onChange(Math.min(50, qty + 1))} className="grid h-full w-10 place-items-center text-brand active:scale-90 transition-transform" data-testid="cart-qty-increase">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

export default function CustomerMenu() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const table = params.get("table") ?? "";
  const navigate = useNavigate();
  const codeKey = `parosiyo:code:${table}`;
  const cartKey = `parosiyo:cart:${slug}:${table}`;
  const ordersKey = `parosiyo:orders:${slug}:${table}`;

  const menu = useQuery({
    queryKey: ["public-menu", slug, table],
    queryFn: () => apiGet<PublicMenu>(`/public/menu/${slug}?table=${encodeURIComponent(table)}`),
    refetchInterval: 20_000,
    retry: 1,
  });
  const [code, setCode] = useState<string>(() => sessionStorage.getItem(codeKey) ?? "");
  const [codeInput, setCodeInput] = useState("");
  const [cart, setCart] = useState<Cart>(() => loadJson(localStorage, cartKey, {}));
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [placed] = useState<PlacedOrder[]>(() => loadJson(localStorage, ordersKey, []));
  const idemKey = useRef<string | null>(null);

  useEffect(() => {
    localStorage.setItem(cartKey, JSON.stringify(cart));
    idemKey.current = null; // a changed cart is a new order attempt
  }, [cart, cartKey]);

  const data = menu.data;
  const sessionActive = !!data?.session_active;
  useEffect(() => {
    if (data && !data.session_active && code) {
      sessionStorage.removeItem(codeKey);
      setCode("");
    }
  }, [data, code, codeKey]);

  const canOrder = !!data && sessionActive && data.restaurant.accepting_orders && !!code;
  const itemsById = useMemo(() => new Map((data?.items ?? []).map((i) => [i.id, i])), [data]);
  const lines = Object.entries(cart).filter(([id]) => itemsById.has(id));
  const count = lines.reduce((s, [, l]) => s + l.qty, 0);
  const subtotal = lines.reduce((s, [id, l]) => s + (itemsById.get(id)?.price ?? 0) * l.qty, 0);
  const discount = data ? Math.round(subtotal * data.restaurant.discount_percent) / 100 : 0;
  const tax = data ? Math.round((subtotal - discount) * data.restaurant.tax_percent) / 100 : 0;

  const setQty = (id: string, qty: number) =>
    setCart((c) => {
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = { qty, instructions: c[id]?.instructions ?? "" };
      return next;
    });

  const verify = useMutation({
    mutationFn: (c: string) => apiPost<Ok>("/public/session/verify", { slug, table, code: c }),
    onSuccess: (_d, c) => {
      sessionStorage.setItem(codeKey, c);
      setCode(c);
      setCodeInput("");
      toast.success("Table confirmed. You can order now.");
    },
    onError: (e) => {
      toast.error(errorMessage(e));
      menu.refetch();
    },
  });

  const place = useMutation({
    mutationFn: () => {
      if (!idemKey.current) idemKey.current = crypto.randomUUID();
      const body: PlaceOrderIn = {
        slug, table, code, note: note.trim(), idempotency_key: idemKey.current,
        items: lines.map(([id, l]) => ({ menu_item_id: id, quantity: l.qty, special_instructions: l.instructions.trim() })),
      };
      return apiPost<PlaceOrderOut>("/public/orders", body);
    },
    onSuccess: (res) => {
      const list: PlacedOrder[] = [{ token: res.tracking_token, number: res.order_number, at: new Date().toISOString() }, ...placed].slice(0, 20);
      localStorage.setItem(ordersKey, JSON.stringify(list));
      localStorage.setItem(`parosiyo:back:${res.tracking_token}`, `/r/${slug}?table=${table}`);
      setCart({});
      setNote("");
      idemKey.current = null;
      navigate(`/track/${res.tracking_token}`);
    },
    onError: (e) => {
      const c = errorCode(e);
      if (c && SESSION_ERRORS.includes(c)) {
        sessionStorage.removeItem(codeKey);
        setCode("");
        setCartOpen(false);
      }
      if (c) idemKey.current = null; // the server answered: the order was NOT created, a new attempt is safe
      // network errors keep the same key, so a retry can never create a duplicate order
      if (c === "ITEM_UNAVAILABLE" || c === "ITEM_NOT_FOUND") menu.refetch();
      toast.error(errorMessage(e));
    },
  });

  if (menu.isLoading) {
    return <div className="grid min-h-screen place-items-center"><Spinner className="text-brand" /></div>;
  }
  if (menu.isError || !data) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-6" data-testid="menu-error">
        <Logo />
        <h1 className="font-heading text-2xl font-semibold">We couldn't open this menu</h1>
        <p className="text-slate-600">{errorMessage(menu.error, "Please scan the QR code on your table again, or ask the staff for help.")}</p>
        <Button variant="outline" onClick={() => menu.refetch()} data-testid="menu-retry-button">Try again</Button>
      </div>
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = data.items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q));
  const groups = [...data.categories, { id: "__other", name: "More" }]
    .map((c) => ({ ...c, items: filtered.filter((i) => (c.id === "__other" ? !data.categories.some((x) => x.id === i.category_id) : i.category_id === c.id)) }))
    .filter((g) => g.items.length > 0);
  const r = data.restaurant;

  const renderItem = (item: PublicItem) => {
    const qty = cart[item.id]?.qty ?? 0;
    return (
      <article key={item.id} className={cn("flex gap-4 border-b py-5 last:border-0", !item.is_available && "opacity-55")} data-testid={`menu-item-${item.id}`}>
        <div className="min-w-0 flex-1">
          <FoodMark type={item.food_type} />
          <h3 className="mt-1.5 font-heading text-[17px] font-semibold leading-snug">{item.name}</h3>
          <p className="mt-0.5 font-semibold text-navy" data-testid="menu-item-price">{inr(item.price)}</p>
          {item.description && <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">{item.description}</p>}
          {!item.is_available && <p className="mt-2 text-xs font-semibold text-rose-700">Currently unavailable</p>}
        </div>
        <div className="relative flex w-32 shrink-0 flex-col items-center">
          {item.image_url ? (
            <img src={item.image_url} alt={item.name} loading="lazy" className="h-28 w-32 rounded-2xl object-cover" />
          ) : (
            <div className="h-20 w-32 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-50" />
          )}
          <div className="-mt-5">
            {qty > 0 ? (
              <Stepper qty={qty} name={item.name} onChange={(n) => setQty(item.id, n)} />
            ) : (
              <button
                type="button"
                disabled={!item.is_available || !canOrder}
                onClick={() => setQty(item.id, 1)}
                data-testid={`add-to-cart-${item.id}`}
                className="h-10 w-24 rounded-xl border-2 border-brand bg-white font-bold text-brand shadow-sm transition-transform active:scale-95 disabled:border-slate-200 disabled:text-slate-400"
              >
                ADD
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-white pb-28">
      <div className="mx-auto max-w-md">
        <header className="px-5 pt-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {r.logo_url ? (
                <img src={r.logo_url} alt="" className="size-12 rounded-xl border object-cover" />
              ) : (
                <div className="grid size-12 place-items-center rounded-xl bg-navy font-heading text-lg font-semibold text-white">{r.name[0]}</div>
              )}
              <div>
                <h1 className="font-heading text-xl font-semibold leading-tight" data-testid="restaurant-name">{r.name}</h1>
                <p className="flex items-center gap-1 text-xs text-slate-500"><MapPin className="size-3" />{[r.city, r.state].filter(Boolean).join(", ")}</p>
              </div>
            </div>
            <span className="rounded-full bg-navy px-3 py-1 text-xs font-semibold text-white" data-testid="table-pill">
              Table {data.table.table_number}
            </span>
          </div>
          {r.is_demo && <DemoBadge className="mt-3" />}

          {!r.accepting_orders ? (
            <div className="mt-4 flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm" data-testid="closed-banner">
              <Clock className="size-5 shrink-0 text-slate-500" />
              <p><strong>Not taking orders right now.</strong> You can still browse the menu.</p>
            </div>
          ) : !sessionActive ? (
            <div className="mt-4 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="session-inactive-banner">
              <AlertTriangle className="size-5 shrink-0" />
              <p><strong>Ask your waiter to start your table.</strong> Ordering opens once staff have started your table session. You can browse the menu meanwhile.</p>
            </div>
          ) : !code ? (
            <form
              onSubmit={(e) => { e.preventDefault(); if (/^\d{4}$/.test(codeInput)) verify.mutate(codeInput); }}
              className="mt-4 rounded-2xl border border-brand/30 bg-brand-soft/50 p-4"
              data-testid="session-code-form"
            >
              <p className="flex items-center gap-2 font-semibold text-navy"><KeyRound className="size-4 text-brand" /> Enter your 4-digit table code</p>
              <p className="mt-1 text-sm text-slate-600">Your waiter will tell you this code. It confirms you are seated at this table.</p>
              <div className="mt-3 flex gap-2">
                <Input
                  inputMode="numeric" maxLength={4} pattern="\d{4}" placeholder="0000" value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ""))}
                  className="h-12 flex-1 bg-white text-center font-mono text-xl tracking-[0.5em]" aria-label="Table code"
                  data-testid="session-code-input"
                />
                <Button type="submit" className="h-12 px-5" disabled={codeInput.length !== 4 || verify.isPending} data-testid="session-code-submit">
                  {verify.isPending ? <Spinner className="size-4" /> : "Start ordering"}
                </Button>
              </div>
            </form>
          ) : (
            <p className="mt-4 rounded-xl bg-brand-soft px-3 py-2 text-sm font-medium text-emerald-800" data-testid="session-active-note">Your table is open — add items and place your order.</p>
          )}

          {placed.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2" data-testid="previous-orders">
              {placed.slice(0, 4).map((o) => (
                <Link key={o.token} to={`/track/${o.token}`} className="rounded-full border px-3 py-1 text-xs font-medium text-slate-700 hover:border-brand" data-testid="previous-order-link">
                  Track order #{o.number}
                </Link>
              ))}
            </div>
          )}

          <div className="relative mt-5">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
            <Input placeholder="Search dishes" value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 rounded-xl pl-9" data-testid="menu-search-input" />
          </div>
        </header>

        <nav className="sticky top-0 z-10 mt-3 flex gap-2 overflow-x-auto border-b bg-white/95 px-5 py-3 backdrop-blur" aria-label="Categories">
          {groups.map((g) => (
            <a key={g.id} href={`#cat-${g.id}`} className="shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:border-brand hover:text-brand" data-testid={`category-chip-${g.name.toLowerCase().replace(/\W+/g, "-")}`}>
              {g.name}
            </a>
          ))}
        </nav>

        <main className="px-5">
          {groups.length === 0 && <p className="py-12 text-center text-slate-500" data-testid="menu-empty">{q ? "No dishes match your search." : "The menu is being prepared. Please check back soon."}</p>}
          {groups.map((g) => (
            <section key={g.id} id={`cat-${g.id}`} className="scroll-mt-16 pt-6">
              <h2 className="font-heading text-lg font-semibold">{g.name} <span className="text-sm font-normal text-slate-400">({g.items.length})</span></h2>
              {g.items.map(renderItem)}
            </section>
          ))}
          <p className="py-8 text-center text-xs text-slate-400">Powered by Parosiyo</p>
        </main>
      </div>

      {count > 0 && canOrder && (
        <div className="fixed inset-x-0 bottom-0 z-20 p-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="mx-auto flex h-14 w-full max-w-md items-center justify-between rounded-2xl bg-brand px-5 text-white shadow-xl transition-transform active:scale-[0.98]"
            data-testid="view-cart-button"
          >
            <span className="text-sm font-medium">{count} item{count > 1 ? "s" : ""} · {inr(subtotal)}</span>
            <span className="flex items-center gap-2 font-semibold"><ShoppingBag className="size-5" /> View cart</span>
          </button>
        </div>
      )}

      <Sheet open={cartOpen} onOpenChange={setCartOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[90vh] max-w-md overflow-y-auto rounded-t-3xl" data-testid="cart-sheet">
          <SheetHeader>
            <SheetTitle className="font-heading text-xl">Your order · Table {data.table.table_number}</SheetTitle>
            <SheetDescription>Review items before placing the order.</SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4">
            {lines.map(([id, l]) => {
              const item = itemsById.get(id)!;
              return (
                <div key={id} className="rounded-2xl border p-3" data-testid={`cart-line-${id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold"><FoodMark type={item.food_type} />{item.name}</p>
                      <p className="text-sm text-slate-500">{inr(item.price)} × {l.qty} = <span className="font-semibold text-navy">{inr(item.price * l.qty)}</span></p>
                      {!item.is_available && <p className="text-xs font-semibold text-rose-700">Now unavailable — please remove</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <Stepper qty={l.qty} name={item.name} onChange={(n) => setQty(id, n)} />
                      <Button variant="ghost" size="icon" aria-label={`Remove ${item.name}`} onClick={() => setQty(id, 0)} data-testid="cart-remove-item">
                        <Trash2 className="size-4 text-slate-500" />
                      </Button>
                    </div>
                  </div>
                  <Input
                    placeholder="Instructions (e.g. less spicy)" maxLength={200} value={l.instructions}
                    onChange={(e) => setCart((c) => ({ ...c, [id]: { ...c[id], instructions: e.target.value } }))}
                    className="mt-2 h-9 text-sm" data-testid="cart-item-instructions-input"
                  />
                </div>
              );
            })}
            <Textarea placeholder="Note for the restaurant (optional)" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="cart-note-input" />
            <div className="space-y-1.5 rounded-2xl bg-slate-50 p-4 text-sm" data-testid="cart-summary">
              <div className="flex justify-between"><span>Subtotal</span><span>{inr(subtotal)}</span></div>
              {discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount ({r.discount_percent}%)</span><span>− {inr(discount)}</span></div>}
              {r.tax_percent > 0 && <div className="flex justify-between"><span>Taxes ({r.tax_percent}%)</span><span>{inr(tax)}</span></div>}
              <div className="flex justify-between border-t pt-2 font-heading text-base font-semibold"><span>Total</span><span data-testid="cart-total">{inr(subtotal - discount + tax)}</span></div>
              <p className="text-xs text-slate-500">Final amount is confirmed by the restaurant's system using current menu prices.</p>
            </div>
          </div>
          <div className="p-4">
            <Button className="h-13 w-full rounded-2xl py-4 text-base" disabled={place.isPending || lines.length === 0} onClick={() => place.mutate()} data-testid="place-order-button">
              {place.isPending ? <Spinner className="size-5" /> : `Place order · ${inr(subtotal - discount + tax)}`}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
