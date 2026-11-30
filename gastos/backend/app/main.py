from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import categorization as cat
from .config import get_settings
from .database import SessionLocal, init_db
from .routers import (
    auth_router,
    banks,
    categories,
    dashboard,
    enable_router,
    import_router,
    transactions,
)

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    with SessionLocal() as session:
        cat.seed_categories_and_rules(session)
    yield


app = FastAPI(title="Mis Gastos", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router.router)
app.include_router(banks.router)
app.include_router(transactions.router)
app.include_router(categories.router)
app.include_router(dashboard.router)
app.include_router(import_router.router)
app.include_router(enable_router.router)


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "gocardless_configurado": settings.gocardless_configured,
        "enable_banking_configurado": settings.enable_configured,
        "base_datos": settings.database_url.split("://")[0],
        "auth_required": settings.auth_required,
    }
