"""Create ONE clearly-labelled demo restaurant ("Spice Symphony — Demo").

Run:  cd /app/backend && python seed.py          (does nothing if the demo already exists)
      cd /app/backend && python seed.py --reset  (deletes the demo restaurant + its accounts, then recreates)

Demo data is isolated from real data: the restaurant row has is_demo = true and the UI
shows a DEMO badge everywhere. Passwords and the kitchen PIN are generated randomly on
each run (nothing is hard-coded) and written to /app/memory/test_credentials.md.
"""

import asyncio
import secrets
import sys
from pathlib import Path

from lib.pg import admin_tx, close_pool
from lib.supa import admin_create_user, admin_delete_user
from models.schemas import RegisterIn
from routers.auth import create_restaurant, kitchen_email
from routers.tables import new_qr_token

DEMO_NAME = "Spice Symphony (Demo)"
OWNER_EMAIL = "owner@demo.parosiyo.app"
WAITER_EMAIL = "waiter@demo.parosiyo.app"
U = "https://images.unsplash.com/"
Q = "?auto=format&fit=crop&w=800&q=70"

MENU = {
    "Starters": [
        ("Paneer Tikka", "Char-grilled cottage cheese marinated in spiced yoghurt.", 280, "veg", "photo-1567188040759-fb8a883dc6d8"),
        ("Chicken 65", "Crispy, fiery South Indian fried chicken with curry leaves.", 320, "non_veg", None),
        ("Hara Bhara Kabab", "Spinach, peas and potato patties, pan-seared.", 220, "veg", None),
    ],
    "Main Course": [
        ("Butter Chicken", "Tandoori chicken simmered in a velvety tomato-butter gravy.", 420, "non_veg", "photo-1708793873401-e8c6c153b76a"),
        ("Dal Makhani", "Black lentils slow-cooked overnight with cream and butter.", 290, "veg", "photo-1767114915989-c6ab3c8fc42e"),
        ("Kadai Paneer", "Paneer and peppers tossed in a freshly ground kadai masala.", 340, "veg", None),
        ("Egg Curry", "Boiled eggs in a home-style onion-tomato gravy.", 240, "egg", None),
    ],
    "Breads": [
        ("Butter Naan", "Soft tandoor-baked naan brushed with butter.", 60, "veg", None),
        ("Garlic Naan", "Naan topped with garlic and coriander.", 75, "veg", None),
    ],
    "Rice and Biryani": [
        ("Hyderabadi Chicken Biryani", "Dum-cooked basmati with tender chicken and saffron.", 380, "non_veg", "photo-1691171047323-37acec85fc84"),
        ("Veg Pulao", "Fragrant basmati rice with seasonal vegetables.", 220, "veg", None),
    ],
    "Beverages": [
        ("Masala Chai", "Assam tea brewed with ginger and cardamom.", 50, "veg", None),
        ("Sweet Lassi", "Chilled churned yoghurt drink.", 90, "veg", None),
    ],
    "Desserts": [
        ("Gulab Jamun", "Two warm milk dumplings in rose-cardamom syrup.", 110, "veg", None),
    ],
}


async def reset() -> None:
    async with admin_tx() as conn:
        rows = await conn.fetch(
            "select m.user_id::text from restaurant_members m join restaurants r on r.id = m.restaurant_id where r.is_demo"
        )
        await conn.execute("delete from restaurants where is_demo")
    for r in rows:
        await admin_delete_user(r["user_id"])


async def main() -> None:
    if "--reset" in sys.argv:
        await reset()
    async with admin_tx() as conn:
        if await conn.fetchval("select 1 from restaurants where is_demo"):
            print("Demo restaurant already exists. Use --reset to recreate it.")
            return

    owner_pw, waiter_pw = secrets.token_urlsafe(9), secrets.token_urlsafe(9)
    pin = f"{secrets.randbelow(9000) + 1000}"
    owner_id = await admin_create_user(OWNER_EMAIL, owner_pw, "Demo Owner")
    waiter_id = await admin_create_user(WAITER_EMAIL, waiter_pw, "Demo Waiter")
    kitchen_id = await admin_create_user(kitchen_email(), secrets.token_urlsafe(32), "Demo Kitchen")

    data = RegisterIn(
        owner_name="Demo Owner", email=OWNER_EMAIL, password=owner_pw, restaurant_name=DEMO_NAME, phone="+91 98765 43210",
        address="12 MG Road, Indiranagar", city="Bengaluru", state="Karnataka", order_routing_mode="staff_mediated",
    )
    async with admin_tx() as conn:
        rid = await create_restaurant(conn, owner_id, kitchen_id, data, is_demo=True)
        await conn.execute("update restaurants set slug = 'demo-spice-symphony' where id = $1", rid)
        await conn.execute("insert into profiles (id, full_name, email) values ($1,'Demo Waiter',$2)", waiter_id, WAITER_EMAIL)
        await conn.execute("insert into restaurant_members (restaurant_id, user_id, role) values ($1,$2,'waiter')", rid, waiter_id)
        await conn.execute(
            "update restaurant_secrets set kitchen_pin_hash = extensions.crypt($2, extensions.gen_salt('bf')) where restaurant_id = $1",
            rid, pin,
        )
        cats = {r["name"]: r["id"] for r in await conn.fetch("select id, name from categories where restaurant_id = $1", rid)}
        for cat, items in MENU.items():
            for name, desc, price, ftype, img in items:
                await conn.execute(
                    "insert into menu_items (restaurant_id, category_id, name, description, price, food_type, image_url) "
                    "values ($1,$2,$3,$4,$5,$6,$7)",
                    rid, cats[cat], name, desc, price, ftype, f"{U}{img}{Q}" if img else None,
                )
        tables = {}
        for n in range(1, 7):
            tables[n] = await conn.fetchval(
                "insert into restaurant_tables (restaurant_id, table_number, label, qr_token) values ($1,$2,$3,$4) returning qr_token",
                rid, str(n), "Window" if n <= 2 else "", new_qr_token(),
            )
        code = f"{secrets.randbelow(10000):04d}"
        tid = await conn.fetchval("select id from restaurant_tables where restaurant_id = $1 and table_number = '4'", rid)
        await conn.execute(
            "insert into table_sessions (restaurant_id, table_id, session_code, opened_by) values ($1,$2,$3,$4)",
            rid, tid, code, waiter_id,
        )

    creds = f"""# Test credentials (DEMO restaurant only — regenerated by `python seed.py --reset`)

Demo restaurant: **{DEMO_NAME}** (slug `demo-spice-symphony`, is_demo = true, routing: staff_mediated)

| Role | Login | Secret |
|---|---|---|
| Owner | {OWNER_EMAIL} | password `{owner_pw}` |
| Waiter | {WAITER_EMAIL} | password `{waiter_pw}` |
| Kitchen (device) | /kitchen → restaurant code `demo-spice-symphony` | PIN `{pin}` |

Customer QR links (open in browser, path relative to the app URL):
- Table 4 (session ACTIVE, table code `{code}`): `/r/demo-spice-symphony?table={tables[4]}`
- Table 1 (no session — ordering blocked): `/r/demo-spice-symphony?table={tables[1]}`

New restaurants: register at /register (any email). Staff join via invite links from Dashboard → Staff.
"""
    Path("/app/memory").mkdir(exist_ok=True)
    Path("/app/memory/test_credentials.md").write_text(creds)
    print("Demo restaurant created. Credentials written to /app/memory/test_credentials.md")


async def run() -> None:
    try:
        await main()
    finally:
        await close_pool()


if __name__ == "__main__":
    asyncio.run(run())
