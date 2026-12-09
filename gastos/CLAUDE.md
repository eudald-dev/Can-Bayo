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
        ├── store.service.ts  # estado compartido (categorías, nº pendientes, toast) + utilidades de fecha
        ├── icon.ts           # iconos SVG inline (<app-icon name="...">)
        ├── category-sheet.ts # hoja inferior para asignar categoría (Pendientes y Movimientos)
        └── pages/            # dashboard, pendientes, movimientos, conectar, callback,
                              #   importar, ajustes, login
```

## Cómo arrancar
**Lo normal:** `python gastos/arrancar.py` (o `Ctrl+Shift+B` en VS Code, ver `.vscode/tasks.json`).
Instala dependencias, crea el `.env` y arranca todo. `--movil` compila y sirve la app desde el backend.

A mano:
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
**Tests** (backend): `cd gastos/backend && pytest -q` — deben pasar todos (29+). `tests/conftest.py`
los aísla en una base de datos temporal: **ningún test debe usar `gastos.db`**.
Tras cambios en el frontend, **compila**: `cd gastos/frontend && npm run build`.

## Configuración (`.env` en `gastos/backend`, ver `.env.example`)
- `ENABLE_APPLICATION_ID`, `ENABLE_PRIVATE_KEY_PATH` → Enable Banking (principal).
- `APP_PASSWORD`, `JWT_SECRET` → si se definen, la app pide login. Vacío = abierta (local).
- `DATABASE_URL` → `sqlite:///./gastos.db` en local; cadena de Supabase en prod.

## Operación (backend)
- `app/sync.py`: `sync_all()` (lo usa `/api/eb/sync`), `python -m app.sync`, y `background_loop()`
  arrancado en el lifespan: sincroniza cada `AUTO_SYNC_HOURS` y hace copia diaria.
- `app/backup.py`: copia de SQLite con la API de backup (`backups/`, rota `BACKUP_KEEP`).
- `database._ensure_columns()`: al arrancar añade a tablas existentes las columnas nuevas del
  modelo (migración ligera, solo añade). Para cambios más complejos haría falta Alembic.
- `main.spa()`: si existe `frontend/dist/frontend/browser`, el backend sirve la app (SPA fallback).
- `enablebanking._merge_previous_account()`: al reconectar, cuentas con el mismo IBAN se fusionan.
- `config.enable_configured` exige Application ID real (no "pon-aqui…") y que el `.pem` exista.

## Decisiones y contexto importantes
- **Enable Banking es el conector principal**: GoCardless cerró el alta a nuevos
  usuarios en julio de 2025. El del usuario es una app **Sandbox** (Application ID
  `bf2aeec4-4657-4fc8-be56-eec32d3bedf2`), con redirect `http://localhost:4200/conexion/callback`.
- **PSD2:** el consentimiento caduca cada ~90 días (hay que re-autorizar). No es tiempo
  real: se sincroniza por sondeo (`POST /api/eb/sync`, pensado para un cron).
- **CSV import** (`/api/import/csv`) es la vía 100% gratis y sin dependencias: autodetecta
  separador, formato de número y columnas (Sabadell con `;` y decimales europeos; Revolut
  con `,` e inglés; en Revolut suma la comisión e ignora revertidos). Deduplica por hash; dos
  filas idénticas en un mismo extracto son movimientos distintos (`external_ids` numera la 2.ª).
- **Clasificación:** reglas aprendidas (prioridad 100) ganan a las por defecto (500).
  Al asignar un pendiente se crea una regla (`learn_rule`).

## Diseño (mobile-first) · marca de Eu «Precisión cinemática»
- **Marca:** la de Eu para apps (skill `marca-eu`), en versión de app diaria: grafito (oscuro)
  o papel (claro) según el sistema, **Mona Sans + Geist Mono**, lecturas HUD en mono
  (`.hud`, «Sync · hace 5 min»), cifras con `.num`/`app-money`, y **un solo acento ámbar** para
  lo que pide acción (pendientes, botón primario, pestaña activa). Nada de degradados, sombras
  ni emojis decorativos (los emojis son solo de las categorías, que son datos del usuario).
- **Tokens:** `src/styles/tokens.css` es copia literal de la marca (fuente de verdad de color,
  curvas y duraciones); no se edita aquí. Los tokens propios de la app van al principio de
  `src/styles.scss`. Nunca valores sueltos en componentes.
- **Sistema global en `src/styles.scss`** (`.page-head`, `h2` numerado con regla, `.card`,
  `.list`/`.item`, `.avatar` (`.mono .pending` = monograma de comercio sin categoría), `.chip`,
  `.segmented`, `.btn`, `.alert`, `.badge`, `.empty .readout`, `.toggle`, `dialog.sheet`,
  `.toast`…). Componentes con estilos pequeños (límite de 4 kB en `angular.json`).
  `.scene` = tarjeta siempre en grafito (la cifra del Resumen, login, vuelta del banco).
- Táctil: objetivos ≥44px, inputs a 16px (evita el zoom de iOS), `safe-area` para el notch.
- Hay **un único `<router-outlet>`** en `app.ts` (con dos, cada página se crearía dos veces).
- `npm run start:movil` sirve en la red local para probar desde el teléfono.
- **Rendimiento:** sin zone.js (todo con signals); los gestos (deslizar para actualizar, arrastrar
  la hoja) escriben `transform` en `requestAnimationFrame` con listeners pasivos, **sin signals
  por fotograma**. Solo se animan `transform`/`opacity`. Movimientos pinta por tramos de 60
  (`in-view.ts`); el gráfico va en `@defer (on viewport)`; búsqueda con espera de 120 ms.
- **Transiciones:** View Transitions direccionales según el orden de pestañas
  (`onViewTransitionCreated` en `app.config.ts` pone `data-vt`); barras con
  `view-transition-name` propio, quietas. Cambiar solo query params no anima.
  `store.listChange(fn)` anima listas (las filas llevan `.vt-row` y `--vtn`).
- **Hoja de categorías** (`category-sheet.ts`): `<dialog>` nativo con `showModal()`, entrada y
  salida con `@starting-style` + `allow-discrete`, arrastrar para cerrar (30 % o gesto rápido).
- **Avisos** (`store.toast(msg, { label, run })`): popover para quedar sobre las hojas; con
  acción («Deshacer») duran 5 s.
- **Pendientes = cola de revisión** (estilo Copilot): progreso «Revisión · 03 / 15», atajos de
  un toque con las 3 categorías más usadas (`store.topCategories`, desempata por id = orden
  por defecto), «Otra…» abre la hoja, y «Deshacer».
- **Caché "stale-while-revalidate" persistente** en `StoreService`: lo pequeño (`dash:*`,
  `recent`, `pend`, `cats`…) se guarda en `localStorage` (`swr:v1`) para pintar al instante al
  abrir la app; `store.forget()` al cerrar sesión. Tras cualquier cambio, `store.invalidate()`.
- **Service worker** (`ngsw-config.json`, solo en la versión compilada): arranque instantáneo,
  API con estrategia `freshness` (sin red, lo último conocido) y aviso «Versión nueva · Recargar».
- **Refrescar:** deslizar hacia abajo (móvil) o botón ↻ → `store.refreshAll()` sincroniza el
  banco y sube `store.refreshTick`; las páginas recargan con
  `effect(() => { store.refreshTick(); untracked(() => this.load()); })`.
- Estilos del marco (barras, pestañas, menú) en `src/shell.scss`; tema claro/oscuro/automático
  con `data-theme` en `<html>` (script en `index.html` sin destello; colores en `THEME_COLOR`).
- `month-chart.ts`: gasto de los últimos 6 meses con la media como regla discontinua; tocar
  una barra filtra el Resumen por ese mes. El Resumen muestra el **ritmo del mes** (previsión a
  fin de mes y comparación con lo que sueles llevar gastado a ese día).
- Importes con `eur` (signo menos tipográfico «−»; `'sign'` añade «+», `'int'` sin céntimos).

## Enable Banking (verificado contra el ejemplo oficial)
Coincide con `enablebanking-api-samples/python_example/account_information.py`: JWT RS256
(`kid`=application id, `iss`/`aud`, 1 h), `GET /aspsps` → `aspsps`, `POST /auth` → `url`,
`POST /sessions {code}` → `session_id` + `accounts[].uid`, `/balances`, `/transactions` con
`date_from` y `continuation_key`. Además: `valid_until` se recorta a `maximum_consent_validity`
del banco; el `state` se valida en servidor (tabla `auth_states`, un solo uso, 30 min);
`/api/eb/sync` solo toca cuentas de sesiones Enable Banking (`reference` empieza por `eb:`).

## Convenciones / reglas
- **Prueba antes de dar algo por hecho**: corre `pytest` y `npm run build`; si falla, dilo.
- Producto y comentarios en **español**; código y nombres técnicos en inglés está bien.
- **Seguridad:** nunca commitear secretos (`.env`, `*.pem`, `*.key` están en `.gitignore`).
  Nunca manejar las credenciales ni el 2FA del banco del usuario: eso lo hace él.
- No crear PRs salvo que el usuario lo pida. Commit/push solo en la rama de desarrollo.

## Hoja de ruta (lo siguiente, por prioridad)
La lista completa para ponerla en marcha está en **`PUESTA_EN_MARCHA.md`** (lo de código ya está hecho; quedan pasos del usuario).

1. **Probar el flujo en vivo de Enable Banking** (Sandbox → "Todos los países" → Mock ASPSP)
   y después crear la aplicación de **Production** para los bancos reales (Sabadell, Revolut).
2. **Presupuestos por categoría** con aviso al pasarse (la evolución mensual ya está hecha).
3. Más adelante: despliegue con HTTPS (p. ej. Tailscale) o Supabase + hosting.
