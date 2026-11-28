"""Pydantic request/response models. Each one has a hand-written TypeScript twin in
frontend/src/lib/types.ts — change both in the same edit."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, EmailStr, Field

RoutingMode = Literal["direct", "staff_mediated"]
FoodType = Literal["veg", "non_veg", "egg"]
Role = Literal["owner", "manager", "waiter", "kitchen"]
OrderStatus = Literal[
    "pending_staff", "pending_kitchen", "accepted", "preparing", "ready", "served", "rejected", "cancelled"
]


class Ok(BaseModel):
    ok: bool = True


class PublicConfig(BaseModel):
    supabase_url: str
    supabase_anon_key: str


# ---------------------------------------------------------------- auth / onboarding
class RegisterIn(BaseModel):
    owner_name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)
    restaurant_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=6, max_length=20)
    address: str = Field(min_length=3, max_length=300)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(min_length=2, max_length=80)
    order_routing_mode: RoutingMode


class InviteInfo(BaseModel):
    restaurant_name: str
    email: str
    role: Role


class AcceptInviteIn(BaseModel):
    token: str = Field(min_length=10, max_length=100)
    full_name: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=8, max_length=72)


class KitchenLoginIn(BaseModel):
    restaurant_code: str = Field(min_length=3, max_length=70)
    pin: str = Field(pattern=r"^[0-9]{4,6}$")


class KitchenLoginOut(BaseModel):
    email: str
    token_hash: str


class RestaurantOut(BaseModel):
    id: str
    name: str
    slug: str
    logo_url: Optional[str] = None
    address: str
    phone: str
    city: str
    state: str
    order_routing_mode: RoutingMode
    is_active: bool
    accepting_orders: bool
    tax_percent: float
    discount_percent: float
    is_demo: bool
    created_at: datetime


class RestaurantUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    logo_url: Optional[str] = Field(default=None, max_length=500)
    address: Optional[str] = Field(default=None, min_length=3, max_length=300)
    phone: Optional[str] = Field(default=None, min_length=6, max_length=20)
    city: Optional[str] = Field(default=None, min_length=2, max_length=80)
    state: Optional[str] = Field(default=None, min_length=2, max_length=80)
    order_routing_mode: Optional[RoutingMode] = None
    accepting_orders: Optional[bool] = None
    tax_percent: Optional[float] = Field(default=None, ge=0, le=50)
    discount_percent: Optional[float] = Field(default=None, ge=0, le=100)


class Me(BaseModel):
    user_id: str
    email: str
    full_name: str
    role: Role
    restaurant: RestaurantOut


# ---------------------------------------------------------------- menu
class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    display_order: int = Field(default=0, ge=0, le=1000)
    is_active: bool = True


class CategoryOut(CategoryIn):
    id: str
    item_count: int = 0


class MenuItemIn(BaseModel):
    category_id: Optional[str] = None
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    price: float = Field(ge=0, le=100000)
    image_url: Optional[str] = Field(default=None, max_length=500)
    food_type: FoodType = "veg"
    is_available: bool = True


class MenuItemPatch(BaseModel):
    category_id: Optional[str] = None
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=500)
    price: Optional[float] = Field(default=None, ge=0, le=100000)
    image_url: Optional[str] = Field(default=None, max_length=500)
    food_type: Optional[FoodType] = None
    is_available: Optional[bool] = None


class MenuItemOut(BaseModel):
    id: str
    category_id: Optional[str] = None
    name: str
    description: str
    price: float
    image_url: Optional[str] = None
    food_type: FoodType
    is_available: bool
    updated_at: datetime


class UploadOut(BaseModel):
    url: str


# ---------------------------------------------------------------- tables
class TableIn(BaseModel):
    table_number: str = Field(min_length=1, max_length=20)
    label: str = Field(default="", max_length=60)
    seats: int = Field(default=4, ge=1, le=50)


class TablePatch(BaseModel):
    table_number: Optional[str] = Field(default=None, min_length=1, max_length=20)
    label: Optional[str] = Field(default=None, max_length=60)
    seats: Optional[int] = Field(default=None, ge=1, le=50)
    is_active: Optional[bool] = None


class SessionOut(BaseModel):
    id: str
    session_code: str
    opened_at: datetime


class TableOut(BaseModel):
    id: str
    table_number: str
    label: str
    seats: int
    qr_token: str
    is_active: bool
    active_session: Optional[SessionOut] = None


class SessionBill(BaseModel):
    session_id: str
    table_number: str
    order_count: int
    open_order_count: int
    subtotal: float
    discount_amount: float
    tax_amount: float
    total_amount: float


# ---------------------------------------------------------------- orders
class OrderItemOut(BaseModel):
    id: str
    name: str
    quantity: int
    unit_price: float
    line_total: float
    food_type: str
    special_instructions: str


class StatusHistoryOut(BaseModel):
    previous_status: Optional[str] = None
    new_status: str
    changed_by_name: Optional[str] = None
    note: Optional[str] = None
    created_at: datetime


class OrderOut(BaseModel):
    id: str
    order_number: int
    order_status: OrderStatus
    table_number: str
    routing_mode: RoutingMode
    subtotal: float
    discount_amount: float
    tax_amount: float
    total_amount: float
    customer_note: str
    rejection_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemOut]
    history: Optional[list[StatusHistoryOut]] = None


class StatusChangeIn(BaseModel):
    status: OrderStatus
    reason: str = Field(default="", max_length=300)


class DashboardSummary(BaseModel):
    orders_today: int
    pending: int
    preparing: int
    ready: int
    completed_today: int
    revenue_today: float
    active_sessions: int


# ---------------------------------------------------------------- staff
class StaffMember(BaseModel):
    id: str
    user_id: str
    full_name: str
    email: str
    role: Role
    is_active: bool


class InviteIn(BaseModel):
    email: EmailStr
    role: Literal["manager", "waiter"]


class InviteOut(BaseModel):
    id: str
    email: str
    role: Role
    token: str
    expires_at: datetime


class StaffOverview(BaseModel):
    members: list[StaffMember]
    invites: list[InviteOut]
    kitchen_pin_set: bool
    restaurant_code: str


class MemberPatch(BaseModel):
    is_active: bool


class KitchenPinIn(BaseModel):
    pin: str = Field(pattern=r"^[0-9]{4,6}$")


# ---------------------------------------------------------------- public (customers)
class PublicRestaurant(BaseModel):
    name: str
    slug: str
    logo_url: Optional[str] = None
    address: str
    city: str
    state: str
    phone: str
    is_demo: bool
    accepting_orders: bool
    tax_percent: float
    discount_percent: float


class PublicTable(BaseModel):
    table_number: str
    label: str


class PublicCategory(BaseModel):
    id: str
    name: str


class PublicItem(BaseModel):
    id: str
    category_id: Optional[str] = None
    name: str
    description: str
    price: float
    image_url: Optional[str] = None
    food_type: FoodType
    is_available: bool


class PublicMenu(BaseModel):
    restaurant: PublicRestaurant
    table: PublicTable
    session_active: bool
    categories: list[PublicCategory]
    items: list[PublicItem]


class VerifySessionIn(BaseModel):
    slug: str = Field(max_length=70)
    table: str = Field(max_length=100)
    code: str = Field(pattern=r"^[0-9]{4}$")


class CartLineIn(BaseModel):
    menu_item_id: str = Field(max_length=40)
    quantity: int = Field(ge=1, le=50)
    special_instructions: str = Field(default="", max_length=200)


class PlaceOrderIn(BaseModel):
    slug: str = Field(max_length=70)
    table: str = Field(max_length=100)
    code: str = Field(pattern=r"^[0-9]{4}$")
    idempotency_key: str = Field(min_length=8, max_length=80)
    items: list[CartLineIn] = Field(min_length=1, max_length=40)
    note: str = Field(default="", max_length=500)


class PlaceOrderOut(BaseModel):
    tracking_token: str
    order_number: int
    duplicate: bool


class TrackItem(BaseModel):
    name: str
    quantity: int
    unit_price: float
    line_total: float
    food_type: str
    special_instructions: str


class TrackHistory(BaseModel):
    status: str
    at: datetime


class TrackedOrder(BaseModel):
    order_number: int
    order_status: OrderStatus
    table_number: str
    restaurant_name: str
    restaurant_slug: str
    restaurant_logo_url: Optional[str] = None
    is_demo: bool
    routing_mode: RoutingMode
    subtotal: float
    discount_amount: float
    tax_percent: float
    tax_amount: float
    total_amount: float
    customer_note: str
    rejection_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    items: list[TrackItem]
    history: list[TrackHistory]
