// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type RoutingMode = "direct" | "staff_mediated";
export type FoodType = "veg" | "non_veg" | "egg";
export type Role = "owner" | "manager" | "waiter" | "kitchen";
export type OrderStatus =
  | "pending_staff"
  | "pending_kitchen"
  | "accepted"
  | "preparing"
  | "ready"
  | "served"
  | "rejected"
  | "cancelled";

export interface Ok {
  ok: boolean;
}

export interface RegisterIn {
  owner_name: string;
  email: string;
  password: string;
  restaurant_name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  order_routing_mode: RoutingMode;
}

export interface InviteInfo {
  restaurant_name: string;
  email: string;
  role: Role;
}

export interface KitchenLoginOut {
  email: string;
  token_hash: string;
}

export interface RestaurantOut {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  address: string;
  phone: string;
  city: string;
  state: string;
  order_routing_mode: RoutingMode;
  is_active: boolean;
  accepting_orders: boolean;
  tax_percent: number;
  discount_percent: number;
  is_demo: boolean;
  created_at: string;
}

export type RestaurantUpdate = Partial<
  Pick<
    RestaurantOut,
    | "name"
    | "logo_url"
    | "address"
    | "phone"
    | "city"
    | "state"
    | "order_routing_mode"
    | "accepting_orders"
    | "tax_percent"
    | "discount_percent"
  >
>;

export interface Me {
  user_id: string;
  email: string;
  full_name: string;
  role: Role;
  restaurant: RestaurantOut;
}

export interface CategoryOut {
  id: string;
  name: string;
  display_order: number;
  is_active: boolean;
  item_count: number;
}

export interface MenuItemIn {
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  food_type: FoodType;
  is_available: boolean;
}

export interface MenuItemOut extends MenuItemIn {
  id: string;
  updated_at: string;
}

export interface UploadOut {
  url: string;
}

export interface TableIn {
  table_number: string;
  label: string;
  seats: number;
}

export interface SessionOut {
  id: string;
  session_code: string;
  opened_at: string;
}

export interface TableOut {
  id: string;
  table_number: string;
  label: string;
  seats: number;
  qr_token: string;
  is_active: boolean;
  active_session: SessionOut | null;
}

export interface SessionBill {
  session_id: string;
  table_number: string;
  order_count: number;
  open_order_count: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
}

export interface OrderItemOut {
  id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  food_type: string;
  special_instructions: string;
}

export interface StatusHistoryOut {
  previous_status: string | null;
  new_status: string;
  changed_by_name: string | null;
  note: string | null;
  created_at: string;
}

export interface OrderOut {
  id: string;
  order_number: number;
  order_status: OrderStatus;
  table_number: string;
  routing_mode: RoutingMode;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  customer_note: string;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItemOut[];
  history: StatusHistoryOut[] | null;
}

export interface DashboardSummary {
  orders_today: number;
  pending: number;
  preparing: number;
  ready: number;
  completed_today: number;
  revenue_today: number;
  active_sessions: number;
}

export interface StaffMember {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  role: Role;
  is_active: boolean;
}

export interface InviteOut {
  id: string;
  email: string;
  role: Role;
  token: string;
  expires_at: string;
}

export interface StaffOverview {
  members: StaffMember[];
  invites: InviteOut[];
  kitchen_pin_set: boolean;
  restaurant_code: string;
}

// ---- public (customer)
export interface PublicRestaurant {
  name: string;
  slug: string;
  logo_url: string | null;
  address: string;
  city: string;
  state: string;
  phone: string;
  is_demo: boolean;
  accepting_orders: boolean;
  tax_percent: number;
  discount_percent: number;
}

export interface PublicItem {
  id: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  food_type: FoodType;
  is_available: boolean;
}

export interface PublicMenu {
  restaurant: PublicRestaurant;
  table: { table_number: string; label: string };
  session_active: boolean;
  categories: { id: string; name: string }[];
  items: PublicItem[];
}

export interface CartLineIn {
  menu_item_id: string;
  quantity: number;
  special_instructions: string;
}

export interface PlaceOrderIn {
  slug: string;
  table: string;
  code: string;
  idempotency_key: string;
  items: CartLineIn[];
  note: string;
}

export interface PlaceOrderOut {
  tracking_token: string;
  order_number: number;
  duplicate: boolean;
}

export interface TrackedOrder {
  order_number: number;
  order_status: OrderStatus;
  table_number: string;
  restaurant_name: string;
  restaurant_slug: string;
  restaurant_logo_url: string | null;
  is_demo: boolean;
  routing_mode: RoutingMode;
  subtotal: number;
  discount_amount: number;
  tax_percent: number;
  tax_amount: number;
  total_amount: number;
  customer_note: string;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
  items: { name: string; quantity: number; unit_price: number; line_total: number; food_type: string; special_instructions: string }[];
  history: { status: string; at: string }[];
}
