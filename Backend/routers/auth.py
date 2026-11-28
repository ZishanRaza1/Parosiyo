"""Sign-up, staff invites, kitchen PIN login and the "who am I" endpoint."""

import logging
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import AuthUser, current_user
from lib.pg import admin_tx, user_tx
from lib.supa import SupabaseError, admin_create_user, admin_delete_user, admin_magiclink_hash
from models.schemas import (
    AcceptInviteIn, InviteInfo, KitchenLoginIn, KitchenLoginOut, Me, Ok, RegisterIn, RestaurantOut,
)

router = APIRouter()
log = logging.getLogger(__name__)

DEFAULT_CATEGORIES = ["Starters", "Main Course", "Breads", "Rice and Biryani", "Beverages", "Desserts"]
RESTAURANT_COLS = (
    "id::text, name, slug, logo_url, address, phone, city, state, order_routing_mode, is_active, "
    "accepting_orders, tax_percent::float, discount_percent::float, is_demo, created_at"
)


def slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50] or "restaurant"
    return f"{base}-{secrets.token_hex(2)}"


def kitchen_email() -> str:
    return f"kitchen-{secrets.token_hex(6)}@kitchen.parosiyo.app"


async def create_restaurant(conn, owner_id: str, kitchen_id: str, data: RegisterIn, is_demo: bool = False) -> str:
    """Insert a restaurant + owner + kitchen device account. Used by sign-up and the demo seed."""
    rid = await conn.fetchval(
        "insert into restaurants (name, slug, address, phone, city, state, order_routing_mode, is_demo) "
        "values ($1,$2,$3,$4,$5,$6,$7,$8) returning id::text",
        data.restaurant_name.strip(), slugify(data.restaurant_name), data.address.strip(), data.phone.strip(),
        data.city.strip(), data.state.strip(), data.order_routing_mode, is_demo,
    )
    await conn.execute(
        "insert into profiles (id, full_name, email) values ($1,$2,$3), ($4,$5,'') on conflict (id) do nothing",
        owner_id, data.owner_name.strip(), data.email.lower(), kitchen_id, f"{data.restaurant_name} Kitchen",
    )
    await conn.execute(
        "insert into restaurant_members (restaurant_id, user_id, role) values ($1,$2,'owner'), ($1,$3,'kitchen')",
        rid, owner_id, kitchen_id,
    )
    await conn.execute("insert into restaurant_secrets (restaurant_id, kitchen_user_id) values ($1,$2)", rid, kitchen_id)
    await conn.executemany(
        "insert into categories (restaurant_id, name, display_order) values ($1,$2,$3)",
        [(rid, n, i) for i, n in enumerate(DEFAULT_CATEGORIES)],
    )
    return rid


def _auth_error(e: SupabaseError) -> HTTPException:
    if "already" in e.message.lower() or e.status == 422:
        return HTTPException(status_code=409, detail="An account with this email already exists. Please log in.")
    return HTTPException(status_code=400, detail=e.message)


@router.post("/auth/register", response_model=Ok, status_code=201)
async def register(data: RegisterIn):
    # Platform task: creating a brand-new tenant cannot be done under the user's own RLS
    # identity (they don't belong to any restaurant yet), so this is one of the few admin paths.
    try:
        owner_id = await admin_create_user(data.email.lower(), data.password, data.owner_name)
    except SupabaseError as e:
        raise _auth_error(e)
    kitchen_id = None
    try:
        kitchen_id = await admin_create_user(kitchen_email(), secrets.token_urlsafe(32), f"{data.restaurant_name} Kitchen")
        async with admin_tx() as conn:
            await create_restaurant(conn, owner_id, kitchen_id, data)
    except Exception:
        log.exception("registration failed; rolling back auth users")
        await admin_delete_user(owner_id)
        if kitchen_id:
            await admin_delete_user(kitchen_id)
        raise HTTPException(status_code=500, detail="Could not create your restaurant. Please try again.")
    return Ok()


@router.get("/auth/invite/{token}", response_model=InviteInfo)
async def invite_info(token: str):
    async with admin_tx() as conn:
        row = await conn.fetchrow(
            "select r.name as restaurant_name, i.email, i.role from staff_invites i join restaurants r on r.id = i.restaurant_id "
            "where i.token = $1 and i.accepted_at is null and i.expires_at > now()",
            token,
        )
    if not row:
        raise HTTPException(status_code=404, detail="This invite link is invalid or has expired.")
    return InviteInfo(**dict(row))


@router.post("/auth/accept-invite", response_model=Ok, status_code=201)
async def accept_invite(data: AcceptInviteIn):
    async with admin_tx() as conn:
        inv = await conn.fetchrow(
            "select id, restaurant_id, email, role from staff_invites "
            "where token = $1 and accepted_at is null and expires_at > now() for update",
            data.token,
        )
        if not inv:
            raise HTTPException(status_code=404, detail="This invite link is invalid or has expired.")
        try:
            uid = await admin_create_user(inv["email"], data.password, data.full_name)
        except SupabaseError as e:
            raise _auth_error(e)
        try:
            await conn.execute("insert into profiles (id, full_name, email) values ($1,$2,$3)", uid, data.full_name, inv["email"])
            await conn.execute(
                "insert into restaurant_members (restaurant_id, user_id, role) values ($1,$2,$3)",
                inv["restaurant_id"], uid, inv["role"],
            )
            await conn.execute("update staff_invites set accepted_at = now() where id = $1", inv["id"])
        except Exception:
            await admin_delete_user(uid)
            raise
    return Ok()


@router.post("/auth/kitchen-login", response_model=KitchenLoginOut)
async def kitchen_login(data: KitchenLoginIn):
    # Verifies the shared kitchen PIN, then issues a one-time login for the restaurant's
    # kitchen account. After that the device holds a normal Supabase session (role: kitchen).
    generic = HTTPException(status_code=401, detail="Restaurant code or PIN is incorrect.")
    async with admin_tx() as conn:
        row = await conn.fetchrow(
            "select s.restaurant_id, s.kitchen_pin_hash, s.locked_until > now() as locked, u.email, "
            "(s.kitchen_pin_hash is not null and s.kitchen_pin_hash = extensions.crypt($2, s.kitchen_pin_hash)) as pin_ok "
            "from restaurants r join restaurant_secrets s on s.restaurant_id = r.id "
            "join auth.users u on u.id = s.kitchen_user_id "
            "join restaurant_members m on m.user_id = s.kitchen_user_id and m.restaurant_id = r.id and m.is_active "
            "where r.slug = $1 and r.is_active for update of s",
            data.restaurant_code.strip().lower(), data.pin,
        )
        if not row:
            raise generic
        if row["locked"]:
            raise HTTPException(status_code=429, detail="Too many wrong attempts. Please wait 5 minutes.")
        if not row["kitchen_pin_hash"]:
            raise HTTPException(status_code=401, detail="The owner has not set a kitchen PIN yet.")
        if not row["pin_ok"]:
            # 5 wrong PINs in a row lock kitchen login for 5 minutes.
            await conn.execute(
                "update restaurant_secrets set failed_pin_attempts = case when failed_pin_attempts + 1 >= 5 then 0 else failed_pin_attempts + 1 end, "
                "locked_until = case when failed_pin_attempts + 1 >= 5 then now() + interval '5 minutes' else null end "
                "where restaurant_id = $1",
                row["restaurant_id"],
            )
            raise generic
        await conn.execute(
            "update restaurant_secrets set failed_pin_attempts = 0, locked_until = null where restaurant_id = $1",
            row["restaurant_id"],
        )
        email = row["email"]
    return KitchenLoginOut(email=email, token_hash=await admin_magiclink_hash(email))


@router.get("/me", response_model=Me)
async def me(user: AuthUser = Depends(current_user)):
    async with user_tx(user.id) as conn:
        m = await conn.fetchrow(
            "select restaurant_id, role from restaurant_members where user_id = $1 and is_active "
            "order by (role = 'owner') desc, created_at limit 1",
            user.id,
        )
        if not m:
            raise HTTPException(status_code=403, detail="Your account is not linked to an active restaurant.")
        r = await conn.fetchrow(f"select {RESTAURANT_COLS} from restaurants where id = $1", m["restaurant_id"])
        name = await conn.fetchval("select full_name from profiles where id = $1", user.id)
    return Me(user_id=user.id, email=user.email, full_name=name or "", role=m["role"], restaurant=RestaurantOut(**dict(r)))
