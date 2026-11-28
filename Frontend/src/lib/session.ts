// Session boundary: the Supabase client owns the login session; we also wipe the
// react-query cache so one account's data never renders for the next.
import { queryClient } from "./queryClient";
import { getSupabase } from "./supabase";

export function beginSession(): void {
  queryClient.clear();
}

export async function endSession(redirectTo: string = "/login"): Promise<void> {
  try {
    const sb = await getSupabase();
    await sb.auth.signOut();
  } catch {
    /* ignore — we still clear local state */
  } finally {
    queryClient.clear();
    window.location.assign(redirectTo);
  }
}
