import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Pencil, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState, FoodMark, Spinner } from "@/components/brand";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, apiUpload, errorMessage } from "@/lib/api";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CategoryOut, FoodType, MenuItemIn, MenuItemOut, Ok, UploadOut } from "@/lib/types";
import { PageHeader } from "@/pages/dashboard/Layout";

const FOOD_LABEL: Record<FoodType, string> = { veg: "Vegetarian", non_veg: "Non-vegetarian", egg: "Contains egg" };
const NONE = "none";
const EMPTY: MenuItemIn = { category_id: null, name: "", description: "", price: 0, image_url: null, food_type: "veg", is_available: true };

export function ImageUpload({ value, onChange, testId }: { value: string | null; onChange: (url: string | null) => void; testId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      const res = await apiUpload<UploadOut>("/uploads", f);
      onChange(res.url);
      toast.success("Image uploaded");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }
  return (
    <div className="flex items-center gap-3">
      {value ? <img src={value} alt="" className="size-16 rounded-xl border object-cover" /> : <div className="grid size-16 place-items-center rounded-xl border border-dashed text-slate-400"><ImagePlus className="size-5" /></div>}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} data-testid={`${testId}-file`} />
      <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()} data-testid={`${testId}-button`}>{busy ? <Spinner className="size-4" /> : value ? "Change" : "Upload image"}</Button>
      {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} data-testid={`${testId}-remove`}>Remove</Button>}
    </div>
  );
}

function ItemDialog({ initial, categories, onClose }: { initial: MenuItemOut | "new" | null; categories: CategoryOut[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<MenuItemIn>(EMPTY);
  const [price, setPrice] = useState("");
  useEffect(() => {
    const v = initial && initial !== "new" ? initial : { ...EMPTY, category_id: categories[0]?.id ?? null };
    setF({ category_id: v.category_id, name: v.name, description: v.description, price: v.price, image_url: v.image_url, food_type: v.food_type, is_available: v.is_available });
    setPrice(initial && initial !== "new" ? String(initial.price) : "");
  }, [initial, categories]);
  const m = useMutation({
    mutationFn: () => {
      const body = { ...f, price: Number(price) };
      return initial === "new" ? apiPost<MenuItemOut>("/menu-items", body) : apiPatch<MenuItemOut>(`/menu-items/${(initial as MenuItemOut).id}`, body);
    },
    onSuccess: () => {
      toast.success("Menu item saved");
      qc.invalidateQueries({ queryKey: ["menu-items"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const priceOk = price !== "" && Number(price) >= 0 && Number(price) <= 100000;
  return (
    <Dialog open={!!initial} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-testid="menu-item-dialog">
        <DialogHeader><DialogTitle>{initial === "new" ? "Add menu item" : "Edit menu item"}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (priceOk) m.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="in">Name</Label><Input id="in" required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="item-name-input" /></div>
          <div className="space-y-1.5"><Label htmlFor="id">Description</Label><Textarea id="id" maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} data-testid="item-description-input" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="ip">Price (₹)</Label><Input id="ip" required type="number" min={0} max={100000} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} data-testid="item-price-input" /></div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={f.food_type} onValueChange={(v) => setF({ ...f, food_type: v as FoodType })}>
                <SelectTrigger className="w-full" data-testid="item-food-type-select"><SelectValue>{(v) => FOOD_LABEL[v as FoodType]}</SelectValue></SelectTrigger>
                <SelectContent>{(Object.keys(FOOD_LABEL) as FoodType[]).map((k) => <SelectItem key={k} value={k}>{FOOD_LABEL[k]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={f.category_id ?? NONE} onValueChange={(v) => setF({ ...f, category_id: v === NONE ? null : v })}>
              <SelectTrigger className="w-full" data-testid="item-category-select"><SelectValue>{(v) => categories.find((c) => c.id === v)?.name ?? "No category"}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No category</SelectItem>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label>Photo</Label><ImageUpload value={f.image_url} onChange={(url) => setF({ ...f, image_url: url })} testId="item-image" /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_available} onChange={(e) => setF({ ...f, is_available: e.target.checked })} className="size-4 accent-[#0D825E]" data-testid="item-available-checkbox" /> Available to order</label>
          <DialogFooter><Button type="submit" disabled={m.isPending || !priceOk} data-testid="item-save-button">{m.isPending ? <Spinner className="size-4" /> : "Save item"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CategoryDialog({ initial, onClose }: { initial: CategoryOut | "new" | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [order, setOrder] = useState(0);
  useEffect(() => {
    if (initial && initial !== "new") { setName(initial.name); setOrder(initial.display_order); } else { setName(""); setOrder(0); }
  }, [initial]);
  const m = useMutation({
    mutationFn: () => {
      const body = { name, display_order: order, is_active: initial && initial !== "new" ? initial.is_active : true };
      return initial === "new" ? apiPost<CategoryOut>("/categories", body) : apiPut<CategoryOut>(`/categories/${(initial as CategoryOut).id}`, body);
    },
    onSuccess: () => { toast.success("Category saved"); qc.invalidateQueries({ queryKey: ["categories"] }); onClose(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog open={!!initial} onOpenChange={(v) => !v && onClose()}>
      <DialogContent data-testid="category-dialog">
        <DialogHeader><DialogTitle>{initial === "new" ? "Add category" : "Edit category"}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="cn">Name</Label><Input id="cn" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} data-testid="category-name-input" /></div>
          <div className="space-y-1.5"><Label htmlFor="co">Display order (lower shows first)</Label><Input id="co" type="number" min={0} max={1000} value={order} onChange={(e) => setOrder(Number(e.target.value) || 0)} data-testid="category-order-input" /></div>
          <DialogFooter><Button type="submit" disabled={m.isPending} data-testid="category-save-button">Save</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function MenuPage() {
  const qc = useQueryClient();
  const [cat, setCat] = useState<string>("all");
  const [item, setItem] = useState<MenuItemOut | "new" | null>(null);
  const [catEdit, setCatEdit] = useState<CategoryOut | "new" | null>(null);
  const cats = useQuery({ queryKey: ["categories"], queryFn: () => apiGet<CategoryOut[]>("/categories") });
  const items = useQuery({ queryKey: ["menu-items"], queryFn: () => apiGet<MenuItemOut[]>("/menu-items") });
  const toggle = useMutation({
    mutationFn: (i: MenuItemOut) => apiPatch<MenuItemOut>(`/menu-items/${i.id}`, { is_available: !i.is_available }),
    onSuccess: (i) => { toast.success(`${i.name} is now ${i.is_available ? "available" : "unavailable"}`); qc.invalidateQueries({ queryKey: ["menu-items"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const delItem = useMutation({
    mutationFn: (i: MenuItemOut) => apiDelete<Ok>(`/menu-items/${i.id}`),
    onSuccess: () => { toast.success("Item deleted"); qc.invalidateQueries({ queryKey: ["menu-items"] }); qc.invalidateQueries({ queryKey: ["categories"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const delCat = useMutation({
    mutationFn: (c: CategoryOut) => apiDelete<Ok>(`/categories/${c.id}`),
    onSuccess: () => { toast.success("Category deleted"); setCat("all"); qc.invalidateQueries({ queryKey: ["categories"] }); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const categories = cats.data ?? [];
  const list = (items.data ?? []).filter((i) => cat === "all" || (cat === NONE ? !i.category_id : i.category_id === cat));
  const selected = categories.find((c) => c.id === cat);

  return (
    <div className="animate-fade-up">
      <PageHeader title="Menu" text="Changes appear on your customers' menu right away. Unavailable items can't be ordered.">
        <Button variant="outline" onClick={() => setCatEdit("new")} data-testid="add-category-button"><Plus className="size-4" /> Category</Button>
        <Button onClick={() => setItem("new")} data-testid="add-menu-item-button"><Plus className="size-4" /> Menu item</Button>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <aside className="space-y-1 rounded-2xl border bg-white p-2" data-testid="category-list">
          {[{ id: "all", name: "All items", item_count: items.data?.length ?? 0 }, ...categories].map((c) => (
            <button key={c.id} type="button" onClick={() => setCat(c.id)} className={cn("flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors", cat === c.id ? "bg-brand-soft font-semibold text-emerald-800" : "hover:bg-slate-50")} data-testid={`category-filter-${c.name.toLowerCase().replace(/\W+/g, "-")}`}>
              <span className="truncate">{c.name}</span><span className="text-xs text-slate-400">{c.item_count}</span>
            </button>
          ))}
        </aside>
        <section>
          {selected && (
            <div className="mb-3 flex items-center gap-2">
              <h2 className="font-heading text-lg font-semibold">{selected.name}</h2>
              <Button variant="ghost" size="icon-sm" aria-label="Edit category" onClick={() => setCatEdit(selected)} data-testid="edit-category-button"><Pencil className="size-3.5" /></Button>
              <Button variant="ghost" size="icon-sm" aria-label="Delete category" onClick={() => { if (confirm(`Delete category "${selected.name}"?`)) delCat.mutate(selected); }} data-testid="delete-category-button"><Trash2 className="size-3.5 text-rose-600" /></Button>
            </div>
          )}
          {items.isLoading && <Spinner className="text-brand" />}
          {!items.isLoading && list.length === 0 && (
            <EmptyState icon={<UtensilsCrossed className="size-5" />} title="No items here yet" text="Add dishes with a price, photo and veg/non-veg type." testId="menu-items-empty">
              <Button className="mt-2" onClick={() => setItem("new")}>Add menu item</Button>
            </EmptyState>
          )}
          <div className="divide-y rounded-2xl border bg-white">
            {list.map((i) => (
              <div key={i.id} className="flex items-center gap-4 p-4" data-testid={`menu-row-${i.id}`}>
                {i.image_url ? <img src={i.image_url} alt="" className="size-14 rounded-xl object-cover" /> : <div className="size-14 rounded-xl bg-slate-100" />}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-semibold"><FoodMark type={i.food_type} /> <span className="truncate">{i.name}</span></p>
                  <p className="text-sm text-slate-500">{inr(i.price)} · {categories.find((c) => c.id === i.category_id)?.name ?? "No category"}</p>
                </div>
                <button type="button" onClick={() => toggle.mutate(i)} disabled={toggle.isPending} className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors", i.is_available ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-100 text-slate-500")} data-testid="item-availability-toggle">
                  {i.is_available ? "Available" : "Unavailable"}
                </button>
                <Button variant="ghost" size="icon-sm" aria-label="Edit item" onClick={() => setItem(i)} data-testid="edit-item-button"><Pencil className="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Delete item" onClick={() => { if (confirm(`Delete "${i.name}"? Past orders keep their details.`)) delItem.mutate(i); }} data-testid="delete-item-button"><Trash2 className="size-4 text-rose-600" /></Button>
              </div>
            ))}
          </div>
        </section>
      </div>
      <ItemDialog initial={item} categories={categories} onClose={() => setItem(null)} />
      <CategoryDialog initial={catEdit} onClose={() => setCatEdit(null)} />
    </div>
  );
}
