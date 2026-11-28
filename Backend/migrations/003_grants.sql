-- Parosiyo — 003 explicit table privileges
-- Postgres privileges decide WHICH operations a role may attempt; RLS policies then
-- decide WHICH ROWS. Customers (anon) get no table access at all — only functions.
revoke all on all tables in schema public from anon;

grant select on public.restaurants, public.profiles, public.restaurant_members, public.staff_invites,
  public.restaurant_tables, public.table_sessions, public.categories, public.menu_items,
  public.orders, public.order_items, public.order_status_history to authenticated;

grant update on public.restaurants, public.profiles, public.restaurant_members to authenticated;
grant insert, delete on public.staff_invites to authenticated;
grant insert, update, delete on public.restaurant_tables, public.categories, public.menu_items to authenticated;
grant insert, update on public.table_sessions to authenticated;

-- Orders are written only through place_order() / update_order_status().
revoke insert, update, delete on public.orders, public.order_items, public.order_status_history from authenticated;
revoke all on public.restaurant_secrets, public.schema_migrations from anon, authenticated;
