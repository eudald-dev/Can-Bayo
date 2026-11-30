# Mis Gastos — guía para Claude Code

App personal para controlar gastos conectando el banco (Banco Sabadell y Revolut) o
importando CSV. Cada movimiento se clasifica automáticamente en una categoría; lo que
no se reconoce queda en **Pendientes** para que el usuario lo asigne, y la app
**aprende** de esas asignaciones. El usuario es **Eu**, vive solo y lo usa a diario.
Idioma del producto y de los comentarios: **español**.

## Stack
- **Backend:** FastAPI + SQLAlchemy 2.0. SQLite en local, Postgres/Supabase en prod.
- **Frontend:** Angular 20 (standalone components + signals, control flow `@if`/`@for`).
- **Datos bancarios:** Enable Banking (conector principal) y GoCardless (alternativo).

## Estructura
```
gastos/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI, CORS, lifespan (crea tablas + seed)
│   │   ├── config.py          # Settings (pydantic-settings, lee .env)
│   │   ├── database.py        # Modelos: Requisition, Account, Category, Rule, Transaction
│   │   ├── auth.py            # Login de un usuario con contraseña + JWT (opcional)
│   │   ├── categorization.py  # Motor de reglas + aprendizaje (DEFAULT_CATEGORIES/RULES)
│   │   ├── enablebanking.py   # Conector Enable Banking (JWT RS256, /auth, /sessions, sync)
│   │   ├── gocardless.py      # Conector GoCardless (alternativo)
│   │   ├── csv_import.py      # Parser robusto de extractos CSV
│   │   ├── schemas.py         # DTOs pydantic
│   │   └── routers/           # auth_router, banks(GoCardless), enable_router, transactions,
│   │   │                      #   categories, dashboard, import_router
│   │   └── deps.py            # get_db
│   ├── seed_demo.py           # Datos de ejemplo (python seed_demo.py)
│   └── tests/                 # pytest (clasificación, auth, csv, enable banking)
└── frontend/
    └── src/app/
        ├── app.ts, app.routes.ts, app.config.ts
        ├── api.service.ts, auth.service.ts, auth.interceptor.ts, auth.guard.ts
        ├── models.ts, eur.pipe.ts
        └── pages/            # dashboard, pendientes, movimientos, conectar, callback,
                              #   importar, ajustes, login
```

## Cómo arrancar
**Backend** (desde `gastos/backend`, con el venv activado):
```bash
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000   # API en /api, docs en /docs
```
**Frontend** (desde `gastos/frontend`):
```bash
npm install
npm start        # ng serve con proxy /api -> localhost:8000, en localhost:4200
```
**Tests** (backend): `cd gastos/backend && pytest -q` — deben pasar todos (15+).
Tras cambios en el frontend, **compila**: `cd gastos/frontend && npm run build`.

## Configuración (`.env` en `gastos/backend`, ver `.env.example`)
- `ENABLE_APPLICATION_ID`, `ENABLE_PRIVATE_KEY_PATH` → Enable Banking (principal).
- `APP_PASSWORD`, `JWT_SECRET` → si se definen, la app pide login. Vacío = abierta (local).
- `DATABASE_URL` → `sqlite:///./gastos.db` en local; cadena de Supabase en prod.

## Decisiones y contexto importantes
- **Enable Banking es el conector principal**: GoCardless cerró el alta a nuevos
  usuarios en julio de 2025. El del usuario es una app **Sandbox** (Application ID
  `bf2aeec4-4657-4fc8-be56-eec32d3bedf2`), con redirect `http://localhost:4200/conexion/callback`.
- **PSD2:** el consentimiento caduca cada ~90 días (hay que re-autorizar). No es tiempo
  real: se sincroniza por sondeo (`POST /api/eb/sync`, pensado para un cron).
- **CSV import** (`/api/import/csv`) es la vía 100% gratis y sin dependencias: autodetecta
  separador, formato de número y columnas (Sabadell con `;` y decimales europeos; Revolut
  con `,` e inglés). Deduplica por hash.
- **Clasificación:** reglas aprendidas (prioridad 100) ganan a las por defecto (500).
  Al asignar un pendiente se crea una regla (`learn_rule`).

## Convenciones / reglas
- **Prueba antes de dar algo por hecho**: corre `pytest` y `npm run build`; si falla, dilo.
- Producto y comentarios en **español**; código y nombres técnicos en inglés está bien.
- **Seguridad:** nunca commitear secretos (`.env`, `*.pem`, `*.key` están en `.gitignore`).
  Nunca manejar las credenciales ni el 2FA del banco del usuario: eso lo hace él.
- No crear PRs salvo que el usuario lo pida. Commit/push solo en la rama de desarrollo.

## Hoja de ruta (lo siguiente, por prioridad)
1. **Probar el flujo en vivo de Enable Banking** (Sandbox → Mock ASPSP). El conector se
   construyó sin poder probar la API real; si algún formato de respuesta difiere, ajustar
   `enablebanking.py` (`_map_transaction`, `register_session_accounts`).
2. **Evolución mensual + presupuestos por categoría** (gráfico mes a mes, límite por
   categoría con aviso).
3. Cron/sincronización automática y aviso de caducidad del consentimiento (90 días).
4. Más adelante: despliegue (Supabase + hosting), multi-dispositivo.
