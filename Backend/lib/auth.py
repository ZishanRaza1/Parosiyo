"""Request authentication and role checks.

Every protected route depends on `member_ctx`, which:
1. verifies the Supabase access token from the Authorization header, and
2. loads the user's active restaurant membership (under RLS).
Role checks here give friendly errors; the database (RLS + functions) enforces them again.
"""

from dataclasses import dataclass
import time

from fastapi import Depends, Header, HTTPException

from lib.pg import user_tx
from lib.supa import verify_access_token

STAFF_ROLES = {"owner", "manager", "waiter"}
MANAGE_ROLES = {"owner", "manager"}
ALL_ROLES = {"owner", "manager", "waiter", "kitchen"}


@dataclass
class AuthUser:
    id: str
    email: str
    token: str


@dataclass
class Ctx:
    user: AuthUser
    restaurant_id: str
    role: str

    def require(self, roles: set[str]) -> None:
        if self.role not in roles:
            raise HTTPException(status_code=403, detail="You do not have permission for this action.")


async def current_user(authorization: str | None = Header(default=None)) -> AuthUser:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Please log in.")
    token = authorization.split(" ", 1)[1].strip()
    user = await verify_access_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Your session has expired. Please log in again.")
    return AuthUser(id=user["id"], email=user.get("email") or "", token=token)


_member_cache: dict[str, tuple[float, str, str]] = {}


async def member_ctx(user: AuthUser = Depends(current_user)) -> Ctx:
    # Membership is cached for 20s to save a database round trip per request. This is
    # only for friendly errors/routing: RLS re-checks is_active + role on every query.
    hit = _member_cache.get(user.id)
    if hit and hit[0] > time.time():
        return Ctx(user=user, restaurant_id=hit[1], role=hit[2])
    async with user_tx(user.id) as conn:
        row = await conn.fetchrow(
            "select restaurant_id, role from restaurant_members where user_id = $1 and is_active "
            "order by (role = 'owner') desc, created_at limit 1",
            user.id,
        )
    if not row:
        _member_cache.pop(user.id, None)
        raise HTTPException(status_code=403, detail="Your account is not linked to an active restaurant.")
    _member_cache[user.id] = (time.time() + 20, str(row["restaurant_id"]), row["role"])
    return Ctx(user=user, restaurant_id=str(row["restaurant_id"]), role=row["role"])
