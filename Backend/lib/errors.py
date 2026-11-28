"""Translate the error codes returned by our SQL functions into friendly HTTP errors."""

from fastapi import HTTPException

ERRORS: dict[str, tuple[int, str]] = {
    "RESTAURANT_NOT_FOUND": (404, "This restaurant could not be found."),
    "INVALID_TABLE": (404, "This table QR code is not valid. Please ask the staff for help."),
    "NO_ACTIVE_SESSION": (409, "Your table is not open for ordering yet. Please ask your waiter to start your table."),
    "INVALID_SESSION_CODE": (400, "That table code is not correct. Please check with your waiter."),
    "SESSION_LOCKED": (423, "Too many wrong codes. Please ask your waiter to restart your table."),
    "NOT_ACCEPTING": (409, "The restaurant is not accepting orders right now."),
    "INVALID_REQUEST": (400, "Invalid request."),
    "INVALID_ITEMS": (400, "Your cart is empty or invalid."),
    "INVALID_QUANTITY": (400, "Each item quantity must be between 1 and 50."),
    "ITEM_NOT_FOUND": (400, "An item in your cart is no longer on the menu. Please refresh."),
    "ITEM_UNAVAILABLE": (409, "An item in your cart is currently unavailable."),
    "ORDER_NOT_FOUND": (404, "Order not found."),
    "INVALID_TRANSITION": (409, "This order cannot be moved to that status."),
    "FORBIDDEN": (403, "You do not have permission for this action."),
    "INVALID_PIN": (400, "PIN must be 4 to 6 digits."),
}


def raise_for(result: dict) -> dict:
    """`result` is the jsonb returned by a SQL function: {ok: bool, error?: CODE, ...}."""
    if result.get("ok"):
        return result
    code = result.get("error", "INVALID_REQUEST")
    status, message = ERRORS.get(code, (400, "Request failed."))
    if code == "ITEM_UNAVAILABLE" and result.get("item"):
        message = f"'{result['item']}' is currently unavailable. Please remove it from your cart."
    raise HTTPException(status_code=status, detail={"code": code, "message": message})
