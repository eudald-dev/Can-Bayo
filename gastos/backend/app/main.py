import asyncio
import contextlib
import re
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from . import categorization as cat
from .config import get_settings
from .database import SessionLocal, init_db
from .routers import (
    auth_router,
    banks,
    budgets_router,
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
    # Sincronización con el banco cada AUTO_SYNC_HOURS y copia diaria de la base de datos.
    task = None
    if settings.background_tasks:
        from .sync import background_loop

        task = asyncio.create_task(background_loop())
    yield
    if task:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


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
app.include_router(budgets_router.router)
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
        "sincronizacion_automatica_horas": settings.auto_sync_hours if settings.enable_configured else 0,
        "app_compilada": _dist().is_dir(),
    }


# ---------------------------------------------------------------------------
# App compilada (npm run build): el backend la sirve en "/" para que baste un solo
# servidor y un solo puerto (p. ej. para usarla desde el móvil). En desarrollo
# (ng serve) esto no se usa.
# ---------------------------------------------------------------------------
def _dist() -> Path:
    return (Path(__file__).resolve().parent.parent / settings.frontend_dist).resolve()


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    dist = _dist()
    if full_path.startswith("api/") or not dist.is_dir():
        raise HTTPException(status_code=404, detail="No encontrado")
    target = (dist / full_path).resolve()
    if full_path and target.is_file() and dist in target.parents:
        # Los ficheros con hash en el nombre no cambian nunca: caché larga.
        immutable = re.search(r"-[A-Z0-9]{8}$", target.stem) is not None
        headers = {"Cache-Control": "public, max-age=31536000, immutable"} if immutable else {}
        return FileResponse(target, headers=headers)
    # Rutas de la app (/pendientes, /conexion/callback…): siempre index.html.
    return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})
