"""Tables, QR tokens and dine-in table sessions."""

import io
import secrets
import uuid

import qrcode
from asyncpg import UniqueViolationError
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from lib.auth import MANAGE_ROLES, STAFF_ROLES, Ctx, member_ctx
from lib.pg import user_tx
from models.schemas import Ok, SessionBill, TableIn, TableOut, TablePatch

router = APIRouter(prefix="/tables")

TABLE_SELECT = """
select t.id::text, t.table_number, t.label, t.seats, t.qr_token, t.is_active,
  (select json_build_object('id', s.id, 'session_code', s.session_code, 'opened_at', s.opened_at)
     from table_sessions s where s.table_id = t.id and s.status = 'active') as active_session
from restaurant_tables t
"""


def _id(v: str) -> str:
    try:
        return str(uuid.UUID(v))
    except ValueError:
        raise HTTPException(status_code=404, detail="Table not found.")


def _table(row) -> TableOut:
    return TableOut(**dict(row))


def new_qr_token() -> str:
    return secrets.token_urlsafe(18)


async def _get(conn, rid: str, tid: str) -> TableOut:
    row = await conn.fetchrow(f"{TABLE_SELECT} where t.id = $1::uuid and t.restaurant_id = $2", tid, rid)
    if not row:
        raise HTTPException(status_code=404, detail="Table not found.")
    return _table(row)


@router.get("", response_model=list[TableOut])
async def list_tables(ctx: Ctx = Depends(member_ctx)):
    ctx.require(STAFF_ROLES)
    async with user_tx(ctx.user.id) as conn:
        rows = await conn.fetch(
            f"{TABLE_SELECT} where t.restaurant_id = $1 order by length(t.table_number), t.table_number", ctx.restaurant_id
        )
    return [_table(r) for r in rows]


@router.post("", response_model=TableOut, status_code=201)
async def create_table(data: TableIn, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    try:
        async with user_tx(ctx.user.id) as conn:
            tid = await conn.fetchval(
                "insert into restaurant_tables (restaurant_id, table_number, label, seats, qr_token) "
                "values ($1,$2,$3,$4,$5) returning id::text",
                ctx.restaurant_id, data.table_number.strip(), data.label.strip(), data.seats, new_qr_token(),
            )
            return await _get(conn, ctx.restaurant_id, tid)
    except UniqueViolationError:
        raise HTTPException(status_code=409, detail="A table with this number already exists.")


@router.patch("/{tid}", response_model=TableOut)
async def update_table(tid: str, data: TablePatch, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    fields = data.model_dump(exclude_unset=True, exclude_none=True)
    if not fields:
        raise HTTPException(status_code=400, detail="Nothing to update.")
    sets = ", ".join(f"{k} = ${i + 3}" for i, k in enumerate(fields))
    try:
        async with user_tx(ctx.user.id) as conn:
            res = await conn.execute(
                f"update restaurant_tables set {sets} where id = $1::uuid and restaurant_id = $2",
                _id(tid), ctx.restaurant_id, *fields.values(),
            )
            if res.endswith(" 0"):
                raise HTTPException(status_code=404, detail="Table not found.")
            if fields.get("is_active") is False:  # deactivating a table also closes its session
                await conn.execute(
                    "update table_sessions set status = 'closed', closed_at = now(), closed_by = $2 "
                    "where table_id = $1::uuid and status = 'active'", _id(tid), ctx.user.id,
                )
            return await _get(conn, ctx.restaurant_id, _id(tid))
    except UniqueViolationError:
        raise HTTPException(status_code=409, detail="A table with this number already exists.")


@router.delete("/{tid}", response_model=Ok)
async def delete_table(tid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    async with user_tx(ctx.user.id) as conn:
        res = await conn.execute("delete from restaurant_tables where id = $1::uuid and restaurant_id = $2", _id(tid), ctx.restaurant_id)
    if res.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Table not found.")
    return Ok()


@router.post("/{tid}/regenerate-qr", response_model=TableOut)
async def regenerate_qr(tid: str, ctx: Ctx = Depends(member_ctx)):
    """Revokes the old QR (printed copies stop working) and closes any open session."""
    ctx.require(MANAGE_ROLES)
    async with user_tx(ctx.user.id) as conn:
        res = await conn.execute(
            "update restaurant_tables set qr_token = $3 where id = $1::uuid and restaurant_id = $2",
            _id(tid), ctx.restaurant_id, new_qr_token(),
        )
        if res.endswith(" 0"):
            raise HTTPException(status_code=404, detail="Table not found.")
        await conn.execute(
            "update table_sessions set status = 'closed', closed_at = now(), closed_by = $2 "
            "where table_id = $1::uuid and status = 'active'", _id(tid), ctx.user.id,
        )
        return await _get(conn, ctx.restaurant_id, _id(tid))


@router.post("/{tid}/session/start", response_model=TableOut)
async def start_session(tid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(STAFF_ROLES)
    async with user_tx(ctx.user.id) as conn:
        t = await _get(conn, ctx.restaurant_id, _id(tid))
        if not t.is_active:
            raise HTTPException(status_code=409, detail="This table is inactive.")
        if t.active_session:
            raise HTTPException(status_code=409, detail="This table already has an active session.")
        try:
            await conn.execute(
                "insert into table_sessions (restaurant_id, table_id, session_code, opened_by) values ($1,$2::uuid,$3,$4)",
                ctx.restaurant_id, t.id, f"{secrets.randbelow(10000):04d}", ctx.user.id,
            )
        except UniqueViolationError:
            raise HTTPException(status_code=409, detail="This table already has an active session.")
        return await _get(conn, ctx.restaurant_id, t.id)


async def _bill(conn, rid: str, tid: str) -> SessionBill:
    row = await conn.fetchrow(
        """select s.id::text as session_id, t.table_number,
             count(o.id) filter (where o.order_status not in ('rejected','cancelled'))::int as order_count,
             count(o.id) filter (where o.order_status in ('pending_staff','pending_kitchen','accepted','preparing','ready'))::int as open_order_count,
             coalesce(sum(o.subtotal) filter (where o.order_status not in ('rejected','cancelled')), 0)::float as subtotal,
             coalesce(sum(o.discount_amount) filter (where o.order_status not in ('rejected','cancelled')), 0)::float as discount_amount,
             coalesce(sum(o.tax_amount) filter (where o.order_status not in ('rejected','cancelled')), 0)::float as tax_amount,
             coalesce(sum(o.total_amount) filter (where o.order_status not in ('rejected','cancelled')), 0)::float as total_amount
           from table_sessions s join restaurant_tables t on t.id = s.table_id
           left join orders o on o.session_id = s.id
           where s.table_id = $1::uuid and s.restaurant_id = $2 and s.status = 'active'
           group by s.id, t.table_number""",
        tid, rid,
    )
    if not row:
        raise HTTPException(status_code=404, detail="This table has no active session.")
    return SessionBill(**dict(row))


@router.get("/{tid}/session/bill", response_model=SessionBill)
async def session_bill(tid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(STAFF_ROLES)
    async with user_tx(ctx.user.id) as conn:
        return await _bill(conn, ctx.restaurant_id, _id(tid))


@router.post("/{tid}/session/end", response_model=SessionBill)
async def end_session(tid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(STAFF_ROLES)
    async with user_tx(ctx.user.id) as conn:
        bill = await _bill(conn, ctx.restaurant_id, _id(tid))
        await conn.execute(
            "update table_sessions set status = 'closed', closed_at = now(), closed_by = $2 where id = $1::uuid",
            bill.session_id, ctx.user.id,
        )
    return bill


@router.get("/qr-pdf")
async def qr_pdf(origin: str, ctx: Ctx = Depends(member_ctx)):
    """A printable A4 PDF with one QR card per active table (2 x 3 per page)."""
    ctx.require(MANAGE_ROLES)
    if not origin.startswith(("https://", "http://")) or len(origin) > 200:
        raise HTTPException(status_code=400, detail="Invalid origin.")
    async with user_tx(ctx.user.id) as conn:
        r = await conn.fetchrow("select name, slug from restaurants where id = $1", ctx.restaurant_id)
        tables = await conn.fetch(
            "select table_number, label, qr_token from restaurant_tables where restaurant_id = $1 and is_active "
            "order by length(table_number), table_number", ctx.restaurant_id,
        )
    if not tables:
        raise HTTPException(status_code=400, detail="Add at least one active table first.")
    buf = io.BytesIO()
    pdf = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    cw, ch = w / 2, h / 3
    for idx, t in enumerate(tables):
        if idx and idx % 6 == 0:
            pdf.showPage()
        col, row = idx % 2, (idx % 6) // 2
        x, y = col * cw, h - (row + 1) * ch
        url = f"{origin.rstrip('/')}/r/{r['slug']}?table={t['qr_token']}"
        img = qrcode.make(url, box_size=8, border=1)
        ib = io.BytesIO(); img.save(ib, format="PNG"); ib.seek(0)
        pdf.setStrokeColorRGB(0.85, 0.87, 0.9)
        pdf.roundRect(x + 14, y + 14, cw - 28, ch - 28, 10)
        pdf.setFont("Helvetica-Bold", 13)
        pdf.drawCentredString(x + cw / 2, y + ch - 40, r["name"][:40])
        pdf.drawImage(ImageReader(ib), x + cw / 2 - 75, y + ch / 2 - 70, 150, 150)
        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawCentredString(x + cw / 2, y + 48, f"Table {t['table_number']}")
        pdf.setFont("Helvetica", 9)
        pdf.drawCentredString(x + cw / 2, y + 32, "Scan to view the menu & order  -  Powered by Parosiyo")
    pdf.save()
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": 'attachment; filename="parosiyo-table-qr-codes.pdf"'})
