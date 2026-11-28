"""Criterion: Customer QR menu + dine-in session guard; Cart and order placement (tax calc)."""
import uuid

from tests.conftest import DEMO_SLUG, TABLE1_TOKEN, TABLE4_CODE, TABLE4_TOKEN


def test_table_without_session_blocks_order(client):
    """Table 1 has no active session -> placing an order must be rejected (409)."""
    menu = client.get(f"/public/menu/{DEMO_SLUG}?table={TABLE1_TOKEN}")
    assert menu.status_code == 200
    item = menu.json()["items"][0]
    body = {
        "slug": DEMO_SLUG,
        "table": TABLE1_TOKEN,
        "code": "0000",
        "idempotency_key": str(uuid.uuid4()),
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
        "note": "tscheck no-session",
    }
    r = client.post("/public/orders", json=body)
    assert r.status_code == 409, r.text


def test_table4_wrong_code_rejected(client):
    menu = client.get(f"/public/menu/{DEMO_SLUG}?table={TABLE4_TOKEN}")
    item = menu.json()["items"][0]
    bad_code = "0000" if TABLE4_CODE != "0000" else "1111"
    body = {
        "slug": DEMO_SLUG,
        "table": TABLE4_TOKEN,
        "code": bad_code,
        "idempotency_key": str(uuid.uuid4()),
        "items": [{"menu_item_id": item["id"], "quantity": 1}],
        "note": "tscheck wrong-code",
    }
    r = client.post("/public/orders", json=body)
    assert r.status_code == 400, r.text


def test_table4_correct_code_order_has_correct_tax(client):
    """Placing a tscheck order at Table 4 with the correct code succeeds and the server
    computes subtotal/tax (5%) correctly, independent of client-sent prices."""
    menu = client.get(f"/public/menu/{DEMO_SLUG}?table={TABLE4_TOKEN}")
    assert menu.status_code == 200
    item = menu.json()["items"][0]
    qty = 2
    body = {
        "slug": DEMO_SLUG,
        "table": TABLE4_TOKEN,
        "code": TABLE4_CODE,
        "idempotency_key": str(uuid.uuid4()),
        "items": [{"menu_item_id": item["id"], "quantity": qty}],
        "note": "tscheck-order-tax",
    }
    r = client.post("/public/orders", json=body)
    assert r.status_code == 200, r.text
    created = r.json()
    tracking_token = created["tracking_token"]

    tr = client.get(f"/public/orders/{tracking_token}")
    assert tr.status_code == 200, tr.text
    data = tr.json()
    expected_subtotal = item["price"] * qty
    assert abs(data["subtotal"] - expected_subtotal) < 0.01, data
    expected_tax = round(expected_subtotal * 0.05, 2)
    assert abs(data["tax_amount"] - expected_tax) < 0.05, data
    expected_total = expected_subtotal + expected_tax
    assert abs(data["total_amount"] - expected_total) < 0.05, data
    assert str(data["table_number"]) == "4", data
