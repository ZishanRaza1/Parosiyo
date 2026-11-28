import type { OrderStatus, Role } from "./types";

const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
export const inr = (n: number) => inrFmt.format(n);

export const STATUS_META: Record<OrderStatus, { label: string; className: string }> = {
  pending_staff: { label: "Waiting for staff", className: "bg-amber-50 text-amber-800 border-amber-200" },
  pending_kitchen: { label: "Sent to kitchen", className: "bg-amber-50 text-amber-800 border-amber-200" },
  accepted: { label: "Accepted", className: "bg-sky-50 text-sky-800 border-sky-200" },
  preparing: { label: "Preparing", className: "bg-blue-50 text-blue-800 border-blue-200" },
  ready: { label: "Ready", className: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  served: { label: "Served", className: "bg-slate-100 text-slate-700 border-slate-200" },
  rejected: { label: "Rejected", className: "bg-rose-50 text-rose-800 border-rose-200" },
  cancelled: { label: "Cancelled", className: "bg-slate-100 text-slate-500 border-slate-200" },
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  manager: "Manager",
  waiter: "Waiter / Staff",
  kitchen: "Kitchen",
};

export function timeAgo(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} h ${mins % 60} m ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function minutesSince(iso: string, now = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
}

export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export const tableUrl = (slug: string, token: string) => `${window.location.origin}/r/${slug}?table=${token}`;
