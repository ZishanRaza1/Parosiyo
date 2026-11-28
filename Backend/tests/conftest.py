"""Pre-scaffolded pytest fixtures for the FastAPI backend.

Tests hit the live uvicorn process managed by supervisor (not an in-process ASGI app), so
the app under test is the same one the frontend and Playwright see. Do NOT re-create this
file — add app-specific fixtures below the marker at the bottom.
"""

import os

import httpx
import pytest
import pytest_asyncio

BACKEND_URL = os.environ.get("BACKEND_URL", "http://localhost:8001")
API_URL = f"{BACKEND_URL}/api"


def api_url(path: str = "") -> str:
    """Absolute URL for an /api route: api_url("/status") -> http://localhost:8001/api/status."""
    return f"{API_URL}{path}"


@pytest.fixture(scope="session")
def backend_url() -> str:
    return BACKEND_URL


@pytest.fixture
def client():
    """Sync httpx client rooted at /api — the default for endpoint tests.

    Example:
        def test_status(client):
            assert client.get("/status").status_code == 200
    """
    with httpx.Client(base_url=API_URL, timeout=30.0) as c:
        yield c


@pytest_asyncio.fixture
async def aclient():
    """Async variant, for tests that also await motor/backend helpers directly."""
    async with httpx.AsyncClient(base_url=API_URL, timeout=30.0) as c:
        yield c


# --- app-specific fixtures below this line ---

import re

from dotenv import load_dotenv

load_dotenv("/app/backend/.env")

SUPABASE_URL = os.environ.get("SUPABASE_URL")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY")

_creds_text = open("/app/memory/test_credentials.md").read()
OWNER_EMAIL = "owner@demo.parosiyo.app"
WAITER_EMAIL = "waiter@demo.parosiyo.app"
OWNER_PW = re.search(r"owner@demo.parosiyo.app \| password `([^`]+)`", _creds_text).group(1)
WAITER_PW = re.search(r"waiter@demo.parosiyo.app \| password `([^`]+)`", _creds_text).group(1)
KITCHEN_PIN = re.search(r"PIN `(\d+)`", _creds_text).group(1)
DEMO_SLUG = "demo-spice-symphony"
TABLE4_MATCH = re.search(r"Table 4.*code `(\d+)`\): `/r/demo-spice-symphony\?table=([^`]+)`", _creds_text)
TABLE4_CODE, TABLE4_TOKEN = TABLE4_MATCH.group(1), TABLE4_MATCH.group(2)
TABLE1_TOKEN = re.search(r"Table 1.*table=([^`]+)`", _creds_text).group(1)


def supabase_login(email: str, password: str) -> dict:
    """Return an Authorization header dict for the given demo user via Supabase password grant."""
    r = httpx.post(
        f"{SUPABASE_URL}/auth/v1/token?grant_type=password",
        headers={"apikey": SUPABASE_ANON_KEY},
        json={"email": email, "password": password},
        timeout=30.0,
    )
    r.raise_for_status()
    return {"Authorization": "Bearer " + r.json()["access_token"]}


@pytest.fixture(scope="session")
def owner_headers():
    return supabase_login(OWNER_EMAIL, OWNER_PW)


@pytest.fixture(scope="session")
def waiter_headers():
    return supabase_login(WAITER_EMAIL, WAITER_PW)
