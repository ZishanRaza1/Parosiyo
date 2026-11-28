"""Orders for staff, kitchen and owners, plus the dashboard summary. All queries run
under the user's own identity (RLS); status changes go through update_order_status()."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException

from lib.auth import ALL_ROLES, Ctx, member_ctx
from lib.errors import raise_for
from lib.pg import user_tx
from models.schemas import DashboardSummary, OrderOut, StatusChangeIn, StatusHistoryOut

router = APIRouter()

ACTIVE = ["pending_staff", "pending_kitchen", "accepted", "preparing", "ready"]
KITCHEN_ACTIVE = ["pending_kitchen", "accepted", "preparing", "ready"]
IST_TODAY = "(date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')"

ORDER_SELECT = """
select o.id::text, o.order_number, o.order_status, o.table_number_snapshot as table_number,
  o.routing_mode_snapshot as routing_mode, o.subtotal::float, o.discount_amount::float, o.tax_amount::float,
  o.total_amount::float, o.customer_note, o.rejection_reason, o.created_at, o.updated_at,
  coalesce((select json_agg(json_build_object('id', i.id, 'name', i.item_name_snapshot, 'quantity', i.quantity,
     'unit_price', i.unit_price_snapshot, 'line_total', i.line_total, 'food_type', i.food_type_snapshot,
     'special_instructions', i.special_instructions) order by i.item_name_snapshot)
   from order_items i where i.order_id = o.id), '[]'::json) as items
from orders o
"""


def _order(row) -> OrderOut:
    return OrderOut(**dict(row))


@router.get("/orders", response_model=list[OrderOut])
async def list_orders(
    scope: Literal["active", "history", "kitchen_active", "kitchen_done"] = "active",
    status: str | None = None,
    limit: int = 100,
    ctx: Ctx = Depends(member_ctx),
):
    ctx.require(ALL_ROLES)
    limit = max(1, min(limit, 300))
    where, args = ["o.restaurant_id = $1"], [ctx.restaurant_id]
    if scope == "active":
        where.append("o.order_status = any($2::text[])"); args.append(ACTIVE)
        order = "o.created_at asc"
    elif scope == "kitchen_active":
        where.append("o.order_status = any($2::text[])"); args.append(KITCHEN_ACTIVE)
        order = "o.created_at asc"
    elif scope == "kitchen_done":
        where.append(f"o.order_status in ('served','rejected','cancelled') and o.updated_at >= {IST_TODAY}")
        order = "o.updated_at desc"
    else:
        order = "o.created_at desc"
    if status:
        args.append(status); where.append(f"o.order_status = ${len(args)}")
    sql = f"{ORDER_SELECT} where {' and '.join(where)} order by {order} limit {limit}"
    async with user_tx(ctx.user.id) as conn:
        rows = await conn.fetch(sql, *args)
    return [_order(r) for r in rows]


@router.get("/orders/{order_id}", response_model=OrderOut)
async def get_order(order_id: str, ctx: Ctx = Depends(member_ctx)):
    async with user_tx(ctx.user.id) as conn:
        try:
            row = await conn.fetchrow(f"{ORDER_SELECT} where o.id = $1::uuid and o.restaurant_id = $2", order_id, ctx.restaurant_id)
        except Exception:
            row = None
        if not row:
            raise HTTPException(status_code=404, detail="Order not found.")
        hist = await conn.fetch(
            "select h.previous_status, h.new_status, p.full_name as changed_by_name, h.note, h.created_at "
            "from order_status_history h left join profiles p on p.id = h.changed_by "
            "where h.order_id = $1::uuid order by h.created_at",
            order_id,
        )
    out = _order(row)
    out.history = [StatusHistoryOut(**dict(h)) for h in hist]
    return out


@router.post("/orders/{order_id}/status", response_model=OrderOut)
async def change_status(order_id: str, data: StatusChangeIn, ctx: Ctx = Depends(member_ctx)):
    if data.status == "rejected" and not data.reason.strip():
        raise HTTPException(status_code=400, detail="Please give a reason for rejecting the order.")
    async with user_tx(ctx.user.id) as conn:
        try:
            res = await conn.fetchval("select public.update_order_status($1::uuid, $2, $3)", order_id, data.status, data.reason)
        except Exception:
            res = {"ok": False, "error": "ORDER_NOT_FOUND"}
        raise_for(res)
        row = await conn.fetchrow(f"{ORDER_SELECT} where o.id = $1::uuid", order_id)
    return _order(row)


@router.get("/dashboard/summary", response_model=DashboardSummary)
async def summary(ctx: Ctx = Depends(member_ctx)):
    async with user_tx(ctx.user.id) as conn:
        row = await conn.fetchrow(
            f"""select
              count(*) filter (where created_at >= {IST_TODAY}) as orders_today,
              count(*) filter (where order_status in ('pending_staff','pending_kitchen','accepted')) as pending,
              count(*) filter (where order_status = 'preparing') as preparing,
              count(*) filter (where order_status = 'ready') as ready,
              count(*) filter (where order_status = 'served' and created_at >= {IST_TODAY}) as completed_today,
              coalesce(sum(total_amount) filter (where order_status = 'served' and created_at >= {IST_TODAY}), 0)::float as revenue_today
            from orders where restaurant_id = $1""",
            ctx.restaurant_id,
        )
        sessions = await conn.fetchval(
            "select count(*) from table_sessions where restaurant_id = $1 and status = 'active'", ctx.restaurant_id
        )
    return DashboardSummary(**dict(row), active_sessions=sessions)
