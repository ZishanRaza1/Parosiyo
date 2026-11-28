-- Parosiyo — 001 initial schema
-- Tables, constraints, indexes, Row Level Security (RLS) policies and the
-- SECURITY DEFINER functions that perform the few operations which must run
-- with elevated, tightly-scoped rights (customer ordering, status changes).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- tables
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,70}$'),
  logo_url text,
  address text not null default '',
  phone text not null default '',
  city text not null default '',
  state text not null default '',
  order_routing_mode text not null default 'direct'
    check (order_routing_mode in ('direct', 'staff_mediated')),
  is_active boolean not null default true,
  accepting_orders boolean not null default true,
  tax_percent numeric(5,2) not null default 5 check (tax_percent between 0 and 50),
  discount_percent numeric(5,2) not null default 0 check (discount_percent between 0 and 100),
  is_demo boolean not null default false,
  order_seq integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);

create table public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'waiter', 'kitchen')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, user_id)
);
create index restaurant_members_user_idx on public.restaurant_members(user_id);

-- Secrets nobody may read through the API (no RLS policies = no access).
create table public.restaurant_secrets (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  kitchen_user_id uuid references auth.users(id) on delete set null,
  kitchen_pin_hash text,
  failed_pin_attempts integer not null default 0,
  locked_until timestamptz
);

create table public.staff_invites (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  email text not null,
  role text not null check (role in ('manager', 'waiter')),
  token text not null unique,
  invited_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index staff_invites_restaurant_idx on public.staff_invites(restaurant_id);

create table public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_number text not null check (char_length(table_number) between 1 and 20),
  label text not null default '',
  seats integer not null default 4 check (seats between 1 and 50),
  qr_token text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

create table public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid not null references public.restaurant_tables(id) on delete cascade,
  session_code text not null check (session_code ~ '^[0-9]{4}$'),
  status text not null default 'active' check (status in ('active', 'closed')),
  failed_attempts integer not null default 0,
  opened_by uuid references auth.users(id) on delete set null,
  closed_by uuid references auth.users(id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
-- At most one active session per table.
create unique index table_sessions_one_active on public.table_sessions(table_id) where status = 'active';
create index table_sessions_restaurant_idx on public.table_sessions(restaurant_id, status);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, name)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  price numeric(10,2) not null check (price >= 0 and price <= 100000),
  image_url text,
  food_type text not null default 'veg' check (food_type in ('veg', 'non_veg', 'egg')),
  is_available boolean not null default true,
  is_deleted boolean not null default false,   -- soft delete keeps order history intact
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index menu_items_restaurant_idx on public.menu_items(restaurant_id, category_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  table_number_snapshot text not null,
  session_id uuid references public.table_sessions(id) on delete set null,
  order_number integer not null,
  order_status text not null check (order_status in
    ('pending_staff','pending_kitchen','accepted','preparing','ready','served','rejected','cancelled')),
  routing_mode_snapshot text not null check (routing_mode_snapshot in ('direct','staff_mediated')),
  subtotal numeric(10,2) not null,
  discount_percent_snapshot numeric(5,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  tax_percent_snapshot numeric(5,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  total_amount numeric(10,2) not null,
  customer_note text not null default '',
  rejection_reason text,
  tracking_token text not null unique,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, idempotency_key),
  unique (restaurant_id, order_number)
);
create index orders_restaurant_created_idx on public.orders(restaurant_id, created_at desc);
create index orders_restaurant_status_idx on public.orders(restaurant_id, order_status);
create index orders_session_idx on public.orders(session_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name_snapshot text not null,
  unit_price_snapshot numeric(10,2) not null,
  food_type_snapshot text not null,
  quantity integer not null check (quantity between 1 and 50),
  special_instructions text not null default '',
  line_total numeric(10,2) not null
);
create index order_items_order_idx on public.order_items(order_id);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  previous_status text,
  new_status text not null,
  changed_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history(order_id, created_at);

-- ---------------------------------------------------------------- helpers
-- Does the logged-in user hold one of `roles` in restaurant `rid`?
create or replace function public.has_role(rid uuid, roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.restaurant_members m
    where m.restaurant_id = rid and m.user_id = auth.uid() and m.is_active and m.role = any(roles)
  );
$$;

create or replace function public.is_member(rid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(rid, array['owner','manager','waiter','kitchen']);
$$;

-- ---------------------------------------------------------------- RLS
alter table public.restaurants enable row level security;
alter table public.profiles enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.restaurant_secrets enable row level security;
alter table public.staff_invites enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.table_sessions enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;

revoke all on public.restaurant_secrets from anon, authenticated;

-- restaurants
create policy restaurants_select on public.restaurants for select to authenticated using (public.is_member(id));
create policy restaurants_update on public.restaurants for update to authenticated
  using (public.has_role(id, array['owner'])) with check (public.has_role(id, array['owner']));

-- profiles: yourself, or colleagues in a shared restaurant
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or exists (
    select 1 from public.restaurant_members m
    where m.user_id = profiles.id and public.has_role(m.restaurant_id, array['owner','manager'])
  )
);
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- members
create policy members_select on public.restaurant_members for select to authenticated
  using (user_id = auth.uid() or public.has_role(restaurant_id, array['owner','manager']));
create policy members_update on public.restaurant_members for update to authenticated
  using (public.has_role(restaurant_id, array['owner']) and role <> 'owner')
  with check (public.has_role(restaurant_id, array['owner']) and role <> 'owner');

-- invites
create policy invites_select on public.staff_invites for select to authenticated
  using (public.has_role(restaurant_id, array['owner','manager']));
create policy invites_insert on public.staff_invites for insert to authenticated
  with check (public.has_role(restaurant_id, array['owner']) or
              (public.has_role(restaurant_id, array['manager']) and role = 'waiter'));
create policy invites_delete on public.staff_invites for delete to authenticated
  using (public.has_role(restaurant_id, array['owner','manager']));

-- tables
create policy tables_select on public.restaurant_tables for select to authenticated using (public.is_member(restaurant_id));
create policy tables_insert on public.restaurant_tables for insert to authenticated
  with check (public.has_role(restaurant_id, array['owner','manager']));
create policy tables_update on public.restaurant_tables for update to authenticated
  using (public.has_role(restaurant_id, array['owner','manager']))
  with check (public.has_role(restaurant_id, array['owner','manager']));
create policy tables_delete on public.restaurant_tables for delete to authenticated
  using (public.has_role(restaurant_id, array['owner','manager']));

-- table sessions (waiters open and close them)
create policy sessions_select on public.table_sessions for select to authenticated using (public.is_member(restaurant_id));
create policy sessions_insert on public.table_sessions for insert to authenticated
  with check (public.has_role(restaurant_id, array['owner','manager','waiter']));
create policy sessions_update on public.table_sessions for update to authenticated
  using (public.has_role(restaurant_id, array['owner','manager','waiter']))
  with check (public.has_role(restaurant_id, array['owner','manager','waiter']));

-- categories + menu items (read: all members, write: owner/manager)
create policy categories_select on public.categories for select to authenticated using (public.is_member(restaurant_id));
create policy categories_write on public.categories for all to authenticated
  using (public.has_role(restaurant_id, array['owner','manager']))
  with check (public.has_role(restaurant_id, array['owner','manager']));
create policy menu_items_select on public.menu_items for select to authenticated using (public.is_member(restaurant_id));
create policy menu_items_write on public.menu_items for all to authenticated
  using (public.has_role(restaurant_id, array['owner','manager']))
  with check (public.has_role(restaurant_id, array['owner','manager']));

-- orders: read-only for members. Inserts go through place_order(), status
-- changes through update_order_status(); there is deliberately no
-- insert/update policy, so nobody can write orders directly.
create policy orders_select on public.orders for select to authenticated using (public.is_member(restaurant_id));
create policy order_items_select on public.order_items for select to authenticated using (public.is_member(restaurant_id));
create policy history_select on public.order_status_history for select to authenticated using (public.is_member(restaurant_id));

-- ---------------------------------------------------------------- customer functions
-- Public menu for a QR scan. Returns only public fields.
create or replace function public.public_menu(p_slug text, p_qr_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.restaurants%rowtype; t public.restaurant_tables%rowtype; v_session boolean;
begin
  select * into r from public.restaurants where slug = p_slug and is_active;
  if not found then return jsonb_build_object('ok', false, 'error', 'RESTAURANT_NOT_FOUND'); end if;
  select * into t from public.restaurant_tables where qr_token = p_qr_token and restaurant_id = r.id and is_active;
  if not found then return jsonb_build_object('ok', false, 'error', 'INVALID_TABLE'); end if;
  select exists(select 1 from public.table_sessions s where s.table_id = t.id and s.status = 'active') into v_session;
  return jsonb_build_object(
    'ok', true,
    'restaurant', jsonb_build_object('name', r.name, 'slug', r.slug, 'logo_url', r.logo_url, 'address', r.address,
       'city', r.city, 'state', r.state, 'phone', r.phone, 'is_demo', r.is_demo, 'accepting_orders', r.accepting_orders,
       'tax_percent', r.tax_percent, 'discount_percent', r.discount_percent),
    'table', jsonb_build_object('table_number', t.table_number, 'label', t.label),
    'session_active', v_session,
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.display_order, c.name)
       from public.categories c where c.restaurant_id = r.id and c.is_active), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'category_id', m.category_id, 'name', m.name,
       'description', m.description, 'price', m.price, 'image_url', m.image_url, 'food_type', m.food_type,
       'is_available', m.is_available) order by m.name)
       from public.menu_items m where m.restaurant_id = r.id and not m.is_deleted), '[]'::jsonb)
  );
end; $$;

-- Customer proves they are at the table by entering the 4-digit code the waiter gives them.
create or replace function public.verify_table_session(p_slug text, p_qr_token text, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.restaurants%rowtype; t public.restaurant_tables%rowtype; s public.table_sessions%rowtype;
begin
  select * into r from public.restaurants where slug = p_slug and is_active;
  if not found then return jsonb_build_object('ok', false, 'error', 'RESTAURANT_NOT_FOUND'); end if;
  select * into t from public.restaurant_tables where qr_token = p_qr_token and restaurant_id = r.id and is_active;
  if not found then return jsonb_build_object('ok', false, 'error', 'INVALID_TABLE'); end if;
  select * into s from public.table_sessions where table_id = t.id and status = 'active' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'NO_ACTIVE_SESSION'); end if;
  if s.failed_attempts >= 10 then return jsonb_build_object('ok', false, 'error', 'SESSION_LOCKED'); end if;
  if s.session_code <> coalesce(p_code, '') then
    update public.table_sessions set failed_attempts = failed_attempts + 1 where id = s.id;
    return jsonb_build_object('ok', false, 'error', 'INVALID_SESSION_CODE');
  end if;
  return jsonb_build_object('ok', true);
end; $$;

-- Place an order. Everything is validated and priced from the database inside
-- one transaction; the idempotency key makes retries return the same order.
create or replace function public.place_order(
  p_slug text, p_qr_token text, p_code text, p_idempotency_key text, p_items jsonb, p_note text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  r public.restaurants%rowtype; t public.restaurant_tables%rowtype; s public.table_sessions%rowtype;
  v_existing public.orders%rowtype; v_item jsonb; m public.menu_items%rowtype;
  v_qty integer; v_sub numeric(10,2) := 0; v_disc numeric(10,2); v_tax numeric(10,2);
  v_status text; v_num integer; v_token text; v_order_id uuid; v_instr text;
begin
  if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 80 then
    return jsonb_build_object('ok', false, 'error', 'INVALID_REQUEST'); end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 40 then
    return jsonb_build_object('ok', false, 'error', 'INVALID_ITEMS'); end if;

  select * into r from public.restaurants where slug = p_slug and is_active;
  if not found then return jsonb_build_object('ok', false, 'error', 'RESTAURANT_NOT_FOUND'); end if;
  select * into t from public.restaurant_tables where qr_token = p_qr_token and restaurant_id = r.id and is_active;
  if not found then return jsonb_build_object('ok', false, 'error', 'INVALID_TABLE'); end if;

  -- A retry of an order that already succeeded returns that same order.
  select * into v_existing from public.orders where restaurant_id = r.id and idempotency_key = p_idempotency_key;
  if found then
    return jsonb_build_object('ok', true, 'tracking_token', v_existing.tracking_token,
      'order_number', v_existing.order_number, 'duplicate', true);
  end if;

  if not r.accepting_orders then return jsonb_build_object('ok', false, 'error', 'NOT_ACCEPTING'); end if;

  select * into s from public.table_sessions where table_id = t.id and status = 'active' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'NO_ACTIVE_SESSION'); end if;
  if s.failed_attempts >= 10 then return jsonb_build_object('ok', false, 'error', 'SESSION_LOCKED'); end if;
  if s.session_code <> coalesce(p_code, '') then
    update public.table_sessions set failed_attempts = failed_attempts + 1 where id = s.id;
    return jsonb_build_object('ok', false, 'error', 'INVALID_SESSION_CODE');
  end if;

  -- validate every line and compute the subtotal from database prices
  for v_item in select * from jsonb_array_elements(p_items) loop
    begin
      v_qty := (v_item->>'quantity')::integer;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'INVALID_ITEMS');
    end;
    if v_qty is null or v_qty not between 1 and 50 then
      return jsonb_build_object('ok', false, 'error', 'INVALID_QUANTITY'); end if;
    select * into m from public.menu_items
      where id::text = (v_item->>'menu_item_id') and restaurant_id = r.id and not is_deleted;
    if not found then return jsonb_build_object('ok', false, 'error', 'ITEM_NOT_FOUND'); end if;
    if not m.is_available then
      return jsonb_build_object('ok', false, 'error', 'ITEM_UNAVAILABLE', 'item', m.name); end if;
    v_sub := v_sub + m.price * v_qty;
  end loop;

  v_disc := round(v_sub * r.discount_percent / 100, 2);
  v_tax := round((v_sub - v_disc) * r.tax_percent / 100, 2);
  v_status := case when r.order_routing_mode = 'direct' then 'pending_kitchen' else 'pending_staff' end;
  update public.restaurants set order_seq = order_seq + 1 where id = r.id returning order_seq into v_num;
  v_token := encode(gen_random_bytes(18), 'hex');

  begin
    insert into public.orders (restaurant_id, table_id, table_number_snapshot, session_id, order_number, order_status,
      routing_mode_snapshot, subtotal, discount_percent_snapshot, discount_amount, tax_percent_snapshot, tax_amount,
      total_amount, customer_note, tracking_token, idempotency_key)
    values (r.id, t.id, t.table_number, s.id, v_num, v_status, r.order_routing_mode, v_sub, r.discount_percent, v_disc,
      r.tax_percent, v_tax, v_sub - v_disc + v_tax, left(coalesce(p_note, ''), 500), v_token, p_idempotency_key)
    returning id into v_order_id;
  exception when unique_violation then
    -- a concurrent retry with the same key won the race
    select * into v_existing from public.orders where restaurant_id = r.id and idempotency_key = p_idempotency_key;
    return jsonb_build_object('ok', true, 'tracking_token', v_existing.tracking_token,
      'order_number', v_existing.order_number, 'duplicate', true);
  end;

  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into m from public.menu_items where id::text = (v_item->>'menu_item_id');
    v_qty := (v_item->>'quantity')::integer;
    v_instr := left(coalesce(v_item->>'special_instructions', ''), 200);
    insert into public.order_items (order_id, restaurant_id, menu_item_id, item_name_snapshot, unit_price_snapshot,
      food_type_snapshot, quantity, special_instructions, line_total)
    values (v_order_id, r.id, m.id, m.name, m.price, m.food_type, v_qty, v_instr, m.price * v_qty);
  end loop;

  insert into public.order_status_history (order_id, restaurant_id, previous_status, new_status, changed_by, note)
  values (v_order_id, r.id, null, v_status, null, 'Order placed by customer');

  return jsonb_build_object('ok', true, 'tracking_token', v_token, 'order_number', v_num, 'duplicate', false);
end; $$;

-- Customer order tracking by unguessable token (never by internal id).
create or replace function public.track_order(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o public.orders%rowtype; r public.restaurants%rowtype;
begin
  select * into o from public.orders where tracking_token = p_token;
  if not found then return jsonb_build_object('ok', false, 'error', 'ORDER_NOT_FOUND'); end if;
  select * into r from public.restaurants where id = o.restaurant_id;
  return jsonb_build_object('ok', true, 'order', jsonb_build_object(
    'order_number', o.order_number, 'order_status', o.order_status, 'table_number', o.table_number_snapshot,
    'restaurant_name', r.name, 'restaurant_slug', r.slug, 'restaurant_logo_url', r.logo_url, 'is_demo', r.is_demo,
    'routing_mode', o.routing_mode_snapshot,
    'subtotal', o.subtotal, 'discount_amount', o.discount_amount, 'tax_percent', o.tax_percent_snapshot,
    'tax_amount', o.tax_amount, 'total_amount', o.total_amount, 'customer_note', o.customer_note,
    'rejection_reason', o.rejection_reason, 'created_at', o.created_at, 'updated_at', o.updated_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object('name', i.item_name_snapshot, 'quantity', i.quantity,
        'unit_price', i.unit_price_snapshot, 'line_total', i.line_total, 'food_type', i.food_type_snapshot,
        'special_instructions', i.special_instructions) order by i.item_name_snapshot)
        from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.new_status, 'at', h.created_at) order by h.created_at)
        from public.order_status_history h where h.order_id = o.id), '[]'::jsonb)
  ));
end; $$;

-- ---------------------------------------------------------------- staff functions
-- The single gate for order status changes: checks the caller's role in the
-- order's restaurant and the allowed transition, then records history.
create or replace function public.update_order_status(p_order_id uuid, p_new_status text, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare o public.orders%rowtype; v_allowed text[];
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found or not public.is_member(o.restaurant_id) then
    return jsonb_build_object('ok', false, 'error', 'ORDER_NOT_FOUND'); end if;

  v_allowed := case
    when o.order_status = 'pending_staff'   and p_new_status = 'accepted'  then array['owner','manager','waiter']
    when o.order_status = 'pending_staff'   and p_new_status = 'rejected'  then array['owner','manager','waiter']
    when o.order_status = 'pending_staff'   and p_new_status = 'cancelled' then array['owner','manager','waiter']
    when o.order_status = 'pending_kitchen' and p_new_status = 'accepted'  then array['owner','manager','kitchen']
    when o.order_status = 'pending_kitchen' and p_new_status = 'rejected'  then array['owner','manager','waiter','kitchen']
    when o.order_status = 'pending_kitchen' and p_new_status = 'cancelled' then array['owner','manager','waiter']
    when o.order_status = 'accepted'        and p_new_status = 'preparing' then array['owner','manager','kitchen']
    when o.order_status = 'accepted'        and p_new_status = 'cancelled' then array['owner','manager','waiter']
    when o.order_status = 'preparing'       and p_new_status = 'ready'     then array['owner','manager','kitchen']
    when o.order_status = 'ready'           and p_new_status = 'served'    then array['owner','manager','waiter','kitchen']
    else null end;

  if v_allowed is null then
    return jsonb_build_object('ok', false, 'error', 'INVALID_TRANSITION', 'from', o.order_status, 'to', p_new_status); end if;
  if not public.has_role(o.restaurant_id, v_allowed) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN'); end if;

  update public.orders set order_status = p_new_status, updated_at = now(),
    rejection_reason = case when p_new_status in ('rejected','cancelled') then left(coalesce(p_reason, ''), 300) else rejection_reason end
  where id = o.id;
  insert into public.order_status_history (order_id, restaurant_id, previous_status, new_status, changed_by, note)
  values (o.id, o.restaurant_id, o.order_status, p_new_status, auth.uid(), nullif(left(coalesce(p_reason, ''), 300), ''));
  return jsonb_build_object('ok', true, 'order_status', p_new_status);
end; $$;

-- Owner/manager sets the shared kitchen PIN (stored only as a bcrypt hash).
create or replace function public.set_kitchen_pin(p_restaurant_id uuid, p_pin text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.has_role(p_restaurant_id, array['owner','manager']) then
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN'); end if;
  if p_pin !~ '^[0-9]{4,6}$' then return jsonb_build_object('ok', false, 'error', 'INVALID_PIN'); end if;
  update public.restaurant_secrets set kitchen_pin_hash = crypt(p_pin, gen_salt('bf')), failed_pin_attempts = 0,
    locked_until = null where restaurant_id = p_restaurant_id;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.kitchen_pin_is_set(p_restaurant_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_restaurant_id, array['owner','manager'])
     and exists(select 1 from public.restaurant_secrets where restaurant_id = p_restaurant_id and kitchen_pin_hash is not null);
$$;

-- Only the intended callers may run these functions.
revoke execute on function public.place_order(text,text,text,text,jsonb,text) from public;
revoke execute on function public.public_menu(text,text) from public;
revoke execute on function public.verify_table_session(text,text,text) from public;
revoke execute on function public.track_order(text) from public;
revoke execute on function public.update_order_status(uuid,text,text) from public, anon;
revoke execute on function public.set_kitchen_pin(uuid,text) from public, anon;
revoke execute on function public.kitchen_pin_is_set(uuid) from public, anon;
grant execute on function public.place_order(text,text,text,text,jsonb,text) to anon, authenticated;
grant execute on function public.public_menu(text,text) to anon, authenticated;
grant execute on function public.verify_table_session(text,text,text) to anon, authenticated;
grant execute on function public.track_order(text) to anon, authenticated;
grant execute on function public.update_order_status(uuid,text,text) to authenticated;
grant execute on function public.set_kitchen_pin(uuid,text) to authenticated;
grant execute on function public.kitchen_pin_is_set(uuid) to authenticated;

-- ---------------------------------------------------------------- realtime
-- Staff/kitchen screens subscribe to order changes; RLS decides who sees what.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
