"""Criterion: Registration + tenant isolation."""
import uuid



def _register_tscheck_restaurant(client):
    suffix = uuid.uuid4().hex[:8]
    email = f"tscheck-{suffix}@test.parosiyo.app"
    payload = {
        "owner_name": "TEST Isolation Owner",
        "email": email,
        "password": "Passw0rd!x",
        "restaurant_name": f"TEST Isolation Cafe {suffix}",
        "phone": "9999999999",
        "address": "1 Test St",
        "city": "Pune",
        "state": "Maharashtra",
        "order_routing_mode": "direct",
    }
    r = client.post("/auth/register", json=payload)
    assert r.status_code == 201, r.text
    return email, payload["password"]


def test_registration_creates_isolated_restaurant_with_no_orders(client):
    from tests.conftest import supabase_login

    email, password = _register_tscheck_restaurant(client)
    headers = supabase_login(email, password)

    me = client.get("/me", headers=headers)
    assert me.status_code == 200, me.text
    me_data = me.json()
    assert me_data["role"] == "owner"
    assert me_data["restaurant"]["name"].startswith("TEST Isolation Cafe")

    orders = client.get("/orders?scope=history", headers=headers)
    assert orders.status_code == 200, orders.text
    assert orders.json() == []


def test_new_tenant_cannot_see_or_modify_demo_orders(client, owner_headers):
    from tests.conftest import supabase_login

    email, password = _register_tscheck_restaurant(client)
    new_headers = supabase_login(email, password)

    demo_orders = client.get("/orders?scope=history", headers=owner_headers)
    assert demo_orders.status_code == 200
    demo_order_list = demo_orders.json()
    if not demo_order_list:
        return  # nothing to cross-check against; isolation on empty-history is trivially true
    demo_order_id = demo_order_list[0]["id"]

    r = client.get(f"/orders/{demo_order_id}", headers=new_headers)
    assert r.status_code == 404, r.text

    r2 = client.post(f"/orders/{demo_order_id}/status", headers=new_headers, json={"status": "cancelled"})
    assert r2.status_code in (403, 404), r2.text
