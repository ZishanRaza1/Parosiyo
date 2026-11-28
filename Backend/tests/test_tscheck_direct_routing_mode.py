"""Criterion: Direct routing mode - owner switches routing; new orders start as pending_kitchen
and are not routed through waiter "needs action" queue. Mode is restored to staff_mediated after."""
import uuid

import pytest

from tests.conftest import DEMO_SLUG, TABLE4_CODE, TABLE4_TOKEN


@pytest.fixture
def temporarily_direct_routing(client, owner_headers):
    r = client.patch("/restaurant", headers=owner_headers, json={"order_routing_mode": "direct"})
    assert r.status_code == 200, r.text
    assert r.json()["order_routing_mode"] == "direct"
    try:
        yield
    finally:
        restore = client.patch("/restaurant", headers=owner_headers, json={"order_routing_mode": "staff_mediated"})
        assert restore.status_code == 200, restore.text
        assert restore.json()["order_routing_mode"] == "staff_mediated"


def test_direct_routing_order_is_pending_kitchen_not_waiter_queue(client, owner_headers, temporarily_direct_routing):
    menu = client.get(f"/public/menu/{DEMO_SLUG}?table={TABLE4_TOKEN}")
    item = menu.json()["items"][0]
    body = {
        "slug": DEMO_SLUG,
        "table": TABLE4_TOKEN,
        "code": TABLE4_CODE,
        "idempotency_key": str(uuid.uuid4()),
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
        "note": "tscheck-direct-routing",
    }
    created = client.post("/public/orders", json=body)
    assert created.status_code == 200, created.text
    order_number = created.json()["order_number"]

    active = client.get("/orders?scope=active", headers=owner_headers)
    assert active.status_code == 200
    match = [o for o in active.json() if o["order_number"] == order_number]
    assert len(match) == 1, active.text
    assert match[0]["order_status"] == "pending_kitchen", match[0]
