import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

from lib.pg import close_pool  # noqa: E402
from models.schemas import PublicConfig  # noqa: E402
from routers import auth, menu, orders, public, staff, tables  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
    await close_pool()


app = FastAPI(title="Parosiyo API", lifespan=lifespan)
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"message": "Parosiyo API"}


@api_router.get("/config", response_model=PublicConfig)
async def public_config():
    """Browser-safe Supabase settings (URL + anon key only) used for login and Realtime."""
    return PublicConfig(supabase_url=os.environ["SUPABASE_URL"], supabase_anon_key=os.environ["SUPABASE_ANON_KEY"])


api_router.include_router(auth.router)
api_router.include_router(public.router)
api_router.include_router(orders.router)
api_router.include_router(menu.router)
api_router.include_router(tables.router)
api_router.include_router(staff.router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")

# Include the router in the main app (keep last)
app.include_router(api_router)
