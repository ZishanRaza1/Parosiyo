"""Menu categories and items (read: all staff, write: owner/manager)."""

import uuid

from asyncpg import UniqueViolationError
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from lib.auth import MANAGE_ROLES, STAFF_ROLES, Ctx, member_ctx
from lib.pg import user_tx
from lib.supa import SupabaseError, storage_upload
from models.schemas import CategoryIn, CategoryOut, MenuItemIn, MenuItemOut, MenuItemPatch, Ok, UploadOut

router = APIRouter()

ITEM_COLS = "id::text, category_id::text, name, description, price::float, image_url, food_type, is_available, updated_at"


def _uuid(v: str | None) -> str | None:
    if v in (None, ""):
        return None
    try:
        return str(uuid.UUID(v))
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid id.")


async def _check_category(conn, rid: str, category_id: str | None) -> None:
    if category_id and not await conn.fetchval(
        "select 1 from categories where id = $1::uuid and restaurant_id = $2", category_id, rid
    ):
        raise HTTPException(status_code=400, detail="Category not found.")


@router.get("/categories", response_model=list[CategoryOut])
async def list_categories(ctx: Ctx = Depends(member_ctx)):
    ctx.require(STAFF_ROLES)
    async with user_tx(ctx.user.id) as conn:
        rows = await conn.fetch(
            "select c.id::text, c.name, c.display_order, c.is_active, "
            "(select count(*) from menu_items m where m.category_id = c.id and not m.is_deleted)::int as item_count "
            "from categories c where c.restaurant_id = $1 order by c.display_order, c.name",
            ctx.restaurant_id,
        )
    return [CategoryOut(**dict(r)) for r in rows]


@router.post("/categories", response_model=CategoryOut, status_code=201)
async def create_category(data: CategoryIn, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    try:
        async with user_tx(ctx.user.id) as conn:
            row = await conn.fetchrow(
                "insert into categories (restaurant_id, name, display_order, is_active) values ($1,$2,$3,$4) "
                "returning id::text, name, display_order, is_active",
                ctx.restaurant_id, data.name.strip(), data.display_order, data.is_active,
            )
    except UniqueViolationError:
        raise HTTPException(status_code=409, detail="A category with this name already exists.")
    return CategoryOut(**dict(row))


@router.put("/categories/{cid}", response_model=CategoryOut)
async def update_category(cid: str, data: CategoryIn, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    try:
        async with user_tx(ctx.user.id) as conn:
            row = await conn.fetchrow(
                "update categories set name = $3, display_order = $4, is_active = $5 where id = $1::uuid and restaurant_id = $2 "
                "returning id::text, name, display_order, is_active",
                _uuid(cid), ctx.restaurant_id, data.name.strip(), data.display_order, data.is_active,
            )
    except UniqueViolationError:
        raise HTTPException(status_code=409, detail="A category with this name already exists.")
    if not row:
        raise HTTPException(status_code=404, detail="Category not found.")
    return CategoryOut(**dict(row))


@router.delete("/categories/{cid}", response_model=Ok)
async def delete_category(cid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    async with user_tx(ctx.user.id) as conn:
        used = await conn.fetchval(
            "select count(*) from menu_items where category_id = $1::uuid and not is_deleted", _uuid(cid)
        )
        if used:
            raise HTTPException(status_code=409, detail="Move or delete the items in this category first.")
        res = await conn.execute("delete from categories where id = $1::uuid and restaurant_id = $2", _uuid(cid), ctx.restaurant_id)
    if res.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Category not found.")
    return Ok()


@router.get("/menu-items", response_model=list[MenuItemOut])
async def list_items(ctx: Ctx = Depends(member_ctx)):
    ctx.require(STAFF_ROLES)
    async with user_tx(ctx.user.id) as conn:
        rows = await conn.fetch(
            f"select {ITEM_COLS} from menu_items where restaurant_id = $1 and not is_deleted order by name", ctx.restaurant_id
        )
    return [MenuItemOut(**dict(r)) for r in rows]


@router.post("/menu-items", response_model=MenuItemOut, status_code=201)
async def create_item(data: MenuItemIn, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    cat = _uuid(data.category_id)
    async with user_tx(ctx.user.id) as conn:
        await _check_category(conn, ctx.restaurant_id, cat)
        row = await conn.fetchrow(
            "insert into menu_items (restaurant_id, category_id, name, description, price, image_url, food_type, is_available) "
            f"values ($1,$2::uuid,$3,$4,$5,$6,$7,$8) returning {ITEM_COLS}",
            ctx.restaurant_id, cat, data.name.strip(), data.description.strip(), round(data.price, 2),
            data.image_url, data.food_type, data.is_available,
        )
    return MenuItemOut(**dict(row))


@router.patch("/menu-items/{iid}", response_model=MenuItemOut)
async def update_item(iid: str, data: MenuItemPatch, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    fields = data.model_dump(exclude_unset=True)
    if "category_id" in fields:
        fields["category_id"] = _uuid(fields["category_id"])
    if "price" in fields and fields["price"] is not None:
        fields["price"] = round(fields["price"], 2)
    if not fields:
        raise HTTPException(status_code=400, detail="Nothing to update.")
    sets = ", ".join(f"{k} = ${i + 3}" + ("::uuid" if k == "category_id" else "") for i, k in enumerate(fields))
    async with user_tx(ctx.user.id) as conn:
        if "category_id" in fields:
            await _check_category(conn, ctx.restaurant_id, fields["category_id"])
        row = await conn.fetchrow(
            f"update menu_items set {sets}, updated_at = now() where id = $1::uuid and restaurant_id = $2 and not is_deleted "
            f"returning {ITEM_COLS}",
            _uuid(iid), ctx.restaurant_id, *fields.values(),
        )
    if not row:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    return MenuItemOut(**dict(row))


@router.delete("/menu-items/{iid}", response_model=Ok)
async def delete_item(iid: str, ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    # Soft delete: past orders keep their own name/price snapshots either way.
    async with user_tx(ctx.user.id) as conn:
        res = await conn.execute(
            "update menu_items set is_deleted = true, is_available = false, updated_at = now() "
            "where id = $1::uuid and restaurant_id = $2 and not is_deleted",
            _uuid(iid), ctx.restaurant_id,
        )
    if res.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Menu item not found.")
    return Ok()


ALLOWED_IMAGES = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}


@router.post("/uploads", response_model=UploadOut)
async def upload_image(file: UploadFile = File(...), ctx: Ctx = Depends(member_ctx)):
    ctx.require(MANAGE_ROLES)
    ext = ALLOWED_IMAGES.get(file.content_type or "")
    if not ext:
        raise HTTPException(status_code=400, detail="Please upload a PNG, JPG or WEBP image.")
    data = await file.read()
    if len(data) > 3 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image must be smaller than 3 MB.")
    path = f"{ctx.restaurant_id}/{uuid.uuid4().hex}.{ext}"
    try:
        url = await storage_upload(ctx.user.token, path, data, file.content_type or "image/png")
    except SupabaseError as e:
        raise HTTPException(status_code=400, detail=f"Upload failed: {e.message}")
    return UploadOut(url=url)
