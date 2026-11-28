"""Criterion: Role restrictions - waiter cannot PATCH /restaurant (403); unauthenticated /api/orders gets 401."""


def test_unauthenticated_orders_401(client):
    r = client.get("/orders?scope=active")
    assert r.status_code == 401, r.text


def test_waiter_cannot_patch_restaurant(client, waiter_headers):
    r = client.patch("/restaurant", headers=waiter_headers, json={"tax_percent": 1})
    assert r.status_code == 403, r.text


def test_waiter_cannot_create_menu_item(client, waiter_headers):
    """Waiters can view the menu but writes (owner/manager-only) must be rejected."""
    r = client.post(
        "/menu-items",
        headers=waiter_headers,
        json={"name": "tscheck-waiter-item", "price": 1.0, "food_type": "veg", "category_id": None},
    )
    assert r.status_code == 403, r.text
