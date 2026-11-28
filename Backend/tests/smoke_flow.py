"""Manual end-to-end smoke of the API + security rules (not collected by pytest).
Run: cd /app/backend && python tests/smoke_flow.py
"""
import os
import re
import time
import uuid

import httpx
from dotenv import load_dotenv

load_dotenv("/app/backend/.env")
S, A = os.environ["SUPABASE_URL"], os.environ["SUPABASE_ANON_KEY"]
B = os.environ.get("SMOKE_API", "http://localhost:8001/api")
c = open("/app/memory/test_credentials.md").read()
opw = re.search(r"owner@demo.parosiyo.app \| password `([^`]+)`", c).group(1)
wpw = re.search(r"waiter@demo.parosiyo.app \| password `([^`]+)`", c).group(1)
pin = re.search(r"PIN `(\d+)`", c).group(1)
m4 = re.search(r"Table 4.*code `(\d+)`\): `/r/demo-spice-symphony\?table=([^`]+)`", c)
code, tok = m4.group(1), m4.group(2)
tok1 = re.search(r"Table 1.*table=([^`]+)`", c).group(1)


def login(e, p):
    return {"Authorization": "Bearer " + httpx.post(f"{S}/auth/v1/token?grant_type=password", headers={"apikey": A}, json={"email": e, "password": p}).json()["access_token"]}


def check(label, cond):
    print(("PASS " if cond else "FAIL ") + label)


t0 = time.time()
H = login("owner@demo.parosiyo.app", opw)
W = login("waiter@demo.parosiyo.app", wpw)
check("owner /me", httpx.get(B + "/me", headers=H).json()["role"] == "owner")
menu = httpx.get(B + f"/public/menu/demo-spice-symphony?table={tok}").json()
item = menu["items"][0]
body = {"slug": "demo-spice-symphony", "table": tok, "code": code, "idempotency_key": str(uuid.uuid4()),
        "items": [{"menu_item_id": item["id"], "quantity": 2}], "note": "smoke"}
r1 = httpx.post(B + "/public/orders", json=body).json()
r2 = httpx.post(B + "/public/orders", json=body).json()
check("idempotent retry returns same order", r1["tracking_token"] == r2["tracking_token"] and r2["duplicate"])
check("no session on table 1 blocks order", httpx.post(B + "/public/orders", json=dict(body, table=tok1, idempotency_key=str(uuid.uuid4()))).status_code == 409)
check("wrong code blocks order", httpx.post(B + "/public/orders", json=dict(body, code="0000" if code != "0000" else "1111", idempotency_key=str(uuid.uuid4()))).status_code == 400)
check("invalid QR token", httpx.get(B + "/public/menu/demo-spice-symphony?table=nope").status_code == 404)
tr = httpx.get(B + "/public/orders/" + r1["tracking_token"]).json()
check("server-side price", abs(tr["subtotal"] - item["price"] * 2) < 0.01)
oid = [o for o in httpx.get(B + "/orders?scope=active", headers=H).json() if o["order_number"] == r1["order_number"]][0]["id"]
check("waiter cannot start preparing", httpx.post(B + f"/orders/{oid}/status", headers=W, json={"status": "preparing"}).status_code in (403, 409))
check("waiter accepts", httpx.post(B + f"/orders/{oid}/status", headers=W, json={"status": "accepted"}).json()["order_status"] == "accepted")
check("waiter blocked from settings", httpx.patch(B + "/restaurant", headers=W, json={"tax_percent": 1}).status_code == 403)
k = httpx.post(B + "/auth/kitchen-login", json={"restaurant_code": "demo-spice-symphony", "pin": pin}).json()
K = {"Authorization": "Bearer " + httpx.post(f"{S}/auth/v1/verify", headers={"apikey": A}, json={"type": "magiclink", "token_hash": k["token_hash"]}).json()["access_token"]}
check("kitchen preparing", httpx.post(B + f"/orders/{oid}/status", headers=K, json={"status": "preparing"}).json()["order_status"] == "preparing")
check("kitchen ready", httpx.post(B + f"/orders/{oid}/status", headers=K, json={"status": "ready"}).json()["order_status"] == "ready")
check("kitchen blocked from menu", httpx.get(B + "/menu-items", headers=K).status_code == 403)
check("invalid transition ready->accepted", httpx.post(B + f"/orders/{oid}/status", headers=H, json={"status": "accepted"}).status_code == 409)
check("waiter serves", httpx.post(B + f"/orders/{oid}/status", headers=W, json={"status": "served"}).json()["order_status"] == "served")
check("history recorded", len(httpx.get(B + f"/orders/{oid}", headers=H).json()["history"]) == 5)
check("no auth -> 401", httpx.get(B + "/orders").status_code == 401)
check("anon REST cannot read orders", httpx.get(f"{S}/rest/v1/orders?select=*", headers={"apikey": A}).status_code in (401, 403))

# tenant isolation: a second restaurant must not see or touch the demo restaurant
email = f"iso-{uuid.uuid4().hex[:8]}@test.parosiyo.app"
reg = httpx.post(B + "/auth/register", json={"owner_name": "Iso Owner", "email": email, "password": "Passw0rd!x", "restaurant_name": "TEST Isolation Cafe",
                                              "phone": "9999999999", "address": "1 Test St", "city": "Pune", "state": "Maharashtra", "order_routing_mode": "direct"})
check("register second restaurant", reg.status_code == 201)
X = login(email, "Passw0rd!x")
check("other tenant sees 0 demo orders", all(o["id"] != oid for o in httpx.get(B + "/orders?scope=history", headers=X).json()))
check("other tenant cannot read demo order", httpx.get(B + f"/orders/{oid}", headers=X).status_code == 404)
check("other tenant cannot change demo order", httpx.post(B + f"/orders/{oid}/status", headers=X, json={"status": "cancelled"}).status_code in (403, 404))
xt = httpx.get(f"{S}/rest/v1/orders?select=id", headers={"apikey": A, **X}).json()
check("RLS direct REST: other tenant sees no demo orders", isinstance(xt, list) and all(o["id"] != oid for o in xt))
print(f"done in {time.time() - t0:.1f}s")
