import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import type { Me } from "@/lib/types";

export function useMe() {
  return useQuery({ queryKey: ["me"], queryFn: () => apiGet<Me>("/me"), retry: false, staleTime: 60_000 });
}

export type LiveState = "live" | "connecting" | "offline";

/**
 * Live order sync. The database is the source of truth: screens always load the full
 * current list from /api. Supabase Realtime (RLS-filtered to this restaurant) tells us
 * *when* something changed so we refetch immediately. If the realtime channel is down,
 * callers poll every 3 seconds instead, and we refetch as soon as the network returns —
 * so a missed notification can never lose an order.
 */
export function useLiveOrders(restaurantId: string | undefined, notifyNew = false): LiveState {
  const qc = useQueryClient();
  const [state, setState] = useState<LiveState>("connecting");

  useEffect(() => {
    if (!restaurantId) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    const refresh = () => {
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["summary"] });
      qc.invalidateQueries({ queryKey: ["tables"] });
    };
    getSupabase()
      .then(async (sb) => {
        if (cancelled) return;
        const { data } = await sb.auth.getSession();
        if (data.session) sb.realtime.setAuth(data.session.access_token);
        const channel = sb
          .channel(`orders-${restaurantId}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` },
            (payload) => {
              refresh();
              if (notifyNew && payload.eventType === "INSERT") {
                const n = (payload.new as { order_number?: number }).order_number;
                toast.success(`New order${n ? ` #${n}` : ""} received`);
              }
            },
          )
          .subscribe((status) => {
            if (status === "SUBSCRIBED") {
              setState("live");
              refresh(); // catch anything that happened while we were disconnected
            } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
              setState("offline");
            }
          });
        cleanup = () => {
          sb.removeChannel(channel);
        };
      })
      .catch(() => setState("offline"));

    const onOnline = () => refresh();
    const onOffline = () => setState("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      cancelled = true;
      cleanup?.();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [restaurantId, notifyNew, qc]);

  return state;
}

/** Polling interval to use alongside useLiveOrders. */
export const pollInterval = (state: LiveState) => (state === "live" ? 15_000 : 3_000);

/** Re-render every `ms` (for "5 min ago" timers). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}
