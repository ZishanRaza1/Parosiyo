"""Customer-facing endpoints (no login). They run as the Postgres `anon` role and can
only call the vetted SQL functions — anon has no direct access to any table."""

from fastapi import APIRouter, HTTPException

from lib.errors import raise_for
from lib.pg import anon_tx
from models.schemas import Ok, PlaceOrderIn, PlaceOrderOut, PublicMenu, TrackedOrder, VerifySessionIn

router = APIRouter(prefix="/public")


@router.get("/menu/{slug}", response_model=PublicMenu)
async def public_menu(slug: str, table: str = ""):
    if not table:
        raise HTTPException(status_code=400, detail={"code": "INVALID_TABLE", "message": "Please scan the QR code on your table."})
    async with anon_tx() as conn:
        res = await conn.fetchval("select public.public_menu($1, $2)", slug, table)
    raise_for(res)
    return PublicMenu(**res)


@router.post("/session/verify", response_model=Ok)
async def verify_session(data: VerifySessionIn):
    async with anon_tx() as conn:
        res = await conn.fetchval("select public.verify_table_session($1, $2, $3)", data.slug, data.table, data.code)
    raise_for(res)
    return Ok()


@router.post("/orders", response_model=PlaceOrderOut)
async def place_order(data: PlaceOrderIn):
    items = [i.model_dump() for i in data.items]
    async with anon_tx() as conn:
        res = await conn.fetchval(
            "select public.place_order($1, $2, $3, $4, $5::jsonb, $6)",
            data.slug, data.table, data.code, data.idempotency_key, items, data.note,
        )
    raise_for(res)
    return PlaceOrderOut(tracking_token=res["tracking_token"], order_number=res["order_number"], duplicate=res["duplicate"])


@router.get("/orders/{token}", response_model=TrackedOrder)
async def track_order(token: str):
    async with anon_tx() as conn:
        res = await conn.fetchval("select public.track_order($1)", token)
    raise_for(res)
    return TrackedOrder(**res["order"])
