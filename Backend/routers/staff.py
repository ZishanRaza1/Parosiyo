"""Staff management, kitchen PIN and restaurant settings."""

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from asyncpg import UniqueViolationError
from fastapi import APIRouter, Depends, HTTPException

from lib.auth import MANAGE_ROLES, Ctx, member_ctx
from lib.errors import raise_for
from lib.pg import user_tx
from models.schemas import (
    InviteIn, InviteOut, KitchenPinIn, MemberPatch, Ok, RestaurantOut, RestaurantUpdate, StaffMember, StaffOverview,
)
from routers.auth import RESTAURANT_COLS

router = APIRouter()


@router.get("/staff", response_model=StaffOverview)
async def staff_overview(ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    async with user_tx(ctx.user.id) as conn:
        members = await conn.fetch(
            "select m.id::text, m.user_id::text, coalesce(p.full_name, '') as full_name, coalesce(p.email, '') as email, "
            "m.role, m.is_active from restaurant_members m left join profiles p on p.id = m.user_id "
            "where m.restaurant_id = $1 order by array_position(array['owner','manager','waiter','kitchen'], m.role), p.full_name",
            ctx.restaurant_id,
        )
        invites = await conn.fetch(
            "select id::text, email, role, token, expires_at from staff_invites "
            "where restaurant_id = $1 and accepted_at is null and expires_at > now() order by created_at desc",
            ctx.restaurant_id,
        )
        pin_set = await conn.fetchval("select public.kitchen_pin_is_set($1::uuid)", ctx.restaurant_id)
        slug = await conn.fetchval("select slug from restaurants where id = $1", ctx.restaurant_id)
    return StaffOverview(
        members=[StaffMember(**dict(m)) for m in members],
        invites=[InviteOut(**dict(i)) for i in invites],
        kitchen_pin_set=bool(pin_set),
        restaurant_code=slug,
    )


@router.post("/staff/invites", response_model=InviteOut, status_code=201)
async def create_invite(data: InviteIn, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    if ctx.role == "manager" and data.role != "waiter":
        raise HTTPException(status_code=403, detail="Managers can only invite waiters.")
    expires = datetime.now(timezone.utc) + timedelta(days=7)
    async with user_tx(ctx.user.id) as conn:
        exists = await conn.fetchval(
            "select 1 from restaurant_members m join profiles p on p.id = m.user_id "
            "where m.restaurant_id = $1 and lower(p.email) = lower($2)", ctx.restaurant_id, data.email,
        )
        if exists:
            raise HTTPException(status_code=409, detail="This person is already on your team.")
        row = await conn.fetchrow(
            "insert into staff_invites (restaurant_id, email, role, token, invited_by, expires_at) "
            "values ($1,$2,$3,$4,$5,$6) returning id::text, email, role, token, expires_at",
            ctx.restaurant_id, data.email.lower(), data.role, secrets.token_urlsafe(24), ctx.user.id, expires,
        )
    return InviteOut(**dict(row))


@router.delete("/staff/invites/{iid}", response_model=Ok)
async def revoke_invite(iid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    try:
        iid = str(uuid.UUID(iid))
    except ValueError:
        raise HTTPException(status_code=404, detail="Invite not found.")
    async with user_tx(ctx.user.id) as conn:
        res = await conn.execute("delete from staff_invites where id = $1::uuid and restaurant_id = $2", iid, ctx.restaurant_id)
    if res.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Invite not found.")
    return Ok()


@router.patch("/staff/members/{mid}", response_model=Ok)
async def update_member(mid: str, data: MemberPatch, ctx: Ctx = Depends(member_ctx)):
    ctx.require({"owner"})
    try:
        mid = str(uuid.UUID(mid))
    except ValueError:
        raise HTTPException(status_code=404, detail="Team member not found.")
    async with user_tx(ctx.user.id) as conn:
        # RLS also forbids changing the owner row.
        res = await conn.execute(
            "update restaurant_members set is_active = $3 where id = $1::uuid and restaurant_id = $2 and role <> 'owner'",
            mid, ctx.restaurant_id, data.is_active,
        )
    if res.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Team member not found.")
    return Ok()


@router.post("/staff/kitchen-pin", response_model=Ok)
async def set_kitchen_pin(data: KitchenPinIn, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    async with user_tx(ctx.user.id) as conn:
        res = await conn.fetchval("select public.set_kitchen_pin($1::uuid, $2)", ctx.restaurant_id, data.pin)
    raise_for(res)
    return Ok()


@router.patch("/restaurant", response_model=RestaurantOut)
async def update_restaurant(data: RestaurantUpdate, ctx: Ctx = Depends(member_ctx)):
    ctx.require({"owner"})
    fields = data.model_dump(exclude_unset=True)
    fields = {k: v for k, v in fields.items() if v is not None or k == "logo_url"}
    if not fields:
        raise HTTPException(status_code=400, detail="Nothing to update.")
    # Routing changes only affect NEW orders: each order stores routing_mode_snapshot.
    sets = ", ".join(f"{k} = ${i + 2}" for i, k in enumerate(fields))
    try:
        async with user_tx(ctx.user.id) as conn:
            row = await conn.fetchrow(
                f"update restaurants set {sets}, updated_at = now() where id = $1 returning {RESTAURANT_COLS}",
                ctx.restaurant_id, *fields.values(),
            )
    except UniqueViolationError:
        raise HTTPException(status_code=409, detail="Conflict.")
    if not row:
        raise HTTPException(status_code=403, detail="Only the owner can change settings.")
    return RestaurantOut(**dict(row))
