# Parosiyo — living spec

Multi-tenant QR dine-in ordering SaaS for Indian restaurants. One React app with three interfaces: Customer (mobile), Restaurant Dashboard (owner/manager/waiter), Kitchen Display (kitchen tablet).

## Stack / architecture
- Frontend: Vite + React 19 + TS + Tailwind v4 + shadcn (base-ui). Calls only relative `/api/*` (src/lib/api.ts) and attaches the Supabase access token. Uses supabase-js only for login sessions and Realtime (public anon key fetched from `GET /api/config`).
- Backend: FastAPI (`backend/`) = the "edge functions" layer. Connects to **Supabase Postgres** (asyncpg, `SUPABASE_DB_URL`, transaction pooler → statement_cache_size=0). No MongoDB.
  - `lib/pg.py`: `user_tx(user_id)` → `SET LOCAL ROLE authenticated` + jwt claims so **RLS applies to every user query**; `anon_tx()` for customers (anon can only execute whitelisted SECURITY DEFINER functions); `admin_tx()` only for sign-up, invite acceptance, kitchen PIN verify, seed.
  - `lib/supa.py`: verifies tokens via Supabase `/auth/v1/user`; service-role key used only for admin user creation, kitchen magic-link hash, compensation deletes. Uploads go to Storage bucket `media` with the *user's* token (Storage RLS).
- Migrations: `backend/migrations/*.sql`, applied by `cd backend && python migrate.py` (tracked in `schema_migrations`). 001 schema+RLS+functions, 002 storage bucket/policies, 003 grants.
- Env (backend, via secrets): SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL.

## Data model (public schema)
restaurants (routing mode `direct|staff_mediated`, accepting_orders, tax_percent, discount_percent, is_demo, order_seq), profiles, restaurant_members (role owner|manager|waiter|kitchen), restaurant_secrets (kitchen PIN bcrypt hash, no API access), staff_invites, restaurant_tables (qr_token), table_sessions (4-digit session_code, one active per table, failed_attempts lock at 10), categories, menu_items (soft delete), orders (snapshots of routing/tax/discount, tracking_token, idempotency_key unique per restaurant), order_items (name/price snapshots), order_status_history.

## Key flows
- Register (`/register`): owner + restaurant + routing choice → creates owner user, kitchen device user, default categories.
- Staff invite: owner/manager creates invite link (`/join/:token`), invitee sets password.
- Kitchen: `/kitchen` → restaurant code (slug) + PIN → backend verifies → one-time magic-link hash → browser `verifyOtp` → normal Supabase session with role kitchen. 5 wrong PINs → 5 min lock.
- Dine-in security: QR `/r/:slug?table=<qr_token>` shows menu; ordering requires an ACTIVE table session started by staff AND the 4-digit table code (verify_table_session / place_order). QR can be regenerated (revokes old QR, closes session).
- place_order() SQL function: validates restaurant/table/session/code/items/availability, prices from DB, discount then tax, idempotent by key, atomic. Status: direct → pending_kitchen, staff_mediated → pending_staff.
- update_order_status() SQL function: single gate with transition + role matrix, writes history.
  pending_staff→accepted/rejected/cancelled (owner,manager,waiter); pending_kitchen→accepted (owner,manager,kitchen), rejected (+waiter), cancelled; accepted→preparing (owner,manager,kitchen), cancelled; preparing→ready (owner,manager,kitchen); ready→served (all).
- Tracking: `/track/:tracking_token` polls every 3s.
- Live: dashboards/KDS subscribe to Supabase Realtime `orders` (RLS-filtered) → refetch; fallback polling 3s when channel not live, 15s otherwise; refetch on reconnect.
- Table close shows session bill (sum of non-rejected/cancelled orders).

## Roles (UI + API + DB)
owner: everything. manager: orders, tables, menu, staff (invite waiters only), no settings. waiter: orders, tables sessions, overview. kitchen: /kitchen only.

## Demo data
`python seed.py [--reset]` creates "Spice Symphony (Demo)" (is_demo=true, slug demo-spice-symphony, staff_mediated), 14 items, 6 tables, active session on Table 4. Random credentials → memory/test_credentials.md.
