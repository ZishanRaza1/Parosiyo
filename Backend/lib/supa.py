"""Thin wrappers around the Supabase Auth + Storage REST APIs.

The service-role key is used ONLY for: creating accounts at sign-up / invite
acceptance, deleting a half-created account if sign-up fails, and issuing a
one-time login link for a kitchen device after its PIN is verified.
Image uploads use the *user's own* access token so Storage RLS applies.
"""

import hashlib
import os
import time

import httpx

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
ANON_KEY = os.environ.get("SUPABASE_ANON_KEY", "")
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

_http = httpx.AsyncClient(timeout=15)
_token_cache: dict[str, tuple[float, dict]] = {}


class SupabaseError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _admin_headers() -> dict:
    return {"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"}


def _err(res: httpx.Response) -> SupabaseError:
    try:
        body = res.json()
        msg = body.get("msg") or body.get("message") or body.get("error_description") or body.get("error") or res.text
    except Exception:
        msg = res.text
    return SupabaseError(res.status_code, str(msg))


async def verify_access_token(token: str) -> dict | None:
    """Return the Supabase user for a valid access token (cached for 60s), else None."""
    key = hashlib.sha256(token.encode()).hexdigest()
    hit = _token_cache.get(key)
    now = time.time()
    if hit and hit[0] > now:
        return hit[1]
    res = await _http.get(f"{SUPABASE_URL}/auth/v1/user", headers={"apikey": ANON_KEY, "Authorization": f"Bearer {token}"})
    if res.status_code != 200:
        return None
    user = res.json()
    if len(_token_cache) > 5000:
        _token_cache.clear()
    _token_cache[key] = (now + 60, user)
    return user


async def admin_create_user(email: str, password: str, full_name: str) -> str:
    res = await _http.post(
        f"{SUPABASE_URL}/auth/v1/admin/users",
        headers=_admin_headers(),
        json={"email": email, "password": password, "email_confirm": True, "user_metadata": {"full_name": full_name}},
    )
    if res.status_code not in (200, 201):
        raise _err(res)
    return res.json()["id"]


async def admin_delete_user(user_id: str) -> None:
    await _http.delete(f"{SUPABASE_URL}/auth/v1/admin/users/{user_id}", headers=_admin_headers())


async def admin_magiclink_hash(email: str) -> str:
    """One-time token hash the browser exchanges for a session (supabase.auth.verifyOtp). Sends no email."""
    res = await _http.post(
        f"{SUPABASE_URL}/auth/v1/admin/generate_link", headers=_admin_headers(), json={"type": "magiclink", "email": email}
    )
    if res.status_code != 200:
        raise _err(res)
    body = res.json()
    return body.get("hashed_token") or body["properties"]["hashed_token"]


async def storage_upload(user_token: str, path: str, data: bytes, content_type: str) -> str:
    res = await _http.post(
        f"{SUPABASE_URL}/storage/v1/object/media/{path}",
        headers={"apikey": ANON_KEY, "Authorization": f"Bearer {user_token}", "Content-Type": content_type},
        content=data,
    )
    if res.status_code not in (200, 201):
        raise _err(res)
    return f"{SUPABASE_URL}/storage/v1/object/public/media/{path}"
