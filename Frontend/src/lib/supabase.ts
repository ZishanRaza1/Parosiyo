// Supabase browser client. It only ever holds the PUBLIC anon key (fetched from
// /api/config), used for login sessions and Realtime. Secret keys stay on the server.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface PublicConfig {
  supabase_url: string;
  supabase_anon_key: string;
}

let clientPromise: Promise<SupabaseClient> | null = null;
let cachedToken: string | null = null;
let tokenKnown = false;

export function getSupabase(): Promise<SupabaseClient> {
  if (!clientPromise) {
    clientPromise = fetch("/api/config")
      .then((r) => {
        if (!r.ok) throw new Error("config unavailable");
        return r.json() as Promise<PublicConfig>;
      })
      .then((c) => {
        const client = createClient(c.supabase_url, c.supabase_anon_key, {
          auth: { persistSession: true, autoRefreshToken: true, storageKey: "parosiyo-auth" },
        });
        // Keep the latest token in memory (synchronous callback only — no awaits inside).
        client.auth.onAuthStateChange((_event, session) => {
          cachedToken = session?.access_token ?? null;
          tokenKnown = true;
        });
        return client;
      });
    clientPromise.catch(() => {
      clientPromise = null; // allow a retry later
    });
  }
  return clientPromise;
}

export async function getAccessToken(): Promise<string | null> {
  try {
    const sb = await getSupabase();
    if (tokenKnown) return cachedToken;
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}
