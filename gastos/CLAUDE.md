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

## Casa (módulo nuevo, spec en `docs/spec/`)
- Backend `app/casa/`: `router.py` (/api/casa), `service.py` (reglas RN-005 inicio remoto, RN-007 nunca
  asumir éxito, historial), `crypto.py` (tokens de fabricantes cifrados con Fernet, `CASA_ENCRYPTION_KEY`),
  `providers/` (interfaz `base.py`, registro en `__init__.py`, simulado `fake.py` con `CASA_FAKE=1`).
  Tablas `provider_connections`, `devices`, `device_commands`, `scenes` en `database.py`.
- Frontend: `casa.service.ts` (sondeo cada 15 s solo con la pantalla visible, envío y confirmación de
  órdenes), `pages/casa.ts`, `pages/aparato.ts`, sección Casa en `pages/ajustes.ts`. Pestaña Casa en la
  barra (Mes a mes pasa a la barra lateral y a Ajustes).
- Un proveedor real = un archivo en `app/casa/providers/` que implementa `Provider` + registrarlo.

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
**Tests** (backend): `cd gastos/backend && pytest -q` — deben pasar todos (56+). `tests/conftest.py`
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
- **Clasificación:** reglas aprendidas (prioridad 100) > comercios conocidos de Eu (200, solo
  en su base de datos, **nunca en el repo**: son datos personales) > por defecto (500).
  Las por defecto son `match_type="word"` (palabra entera: `normalize()` quita el espacio final,
  así que "bar " como `contains` casaba con "Barcelona"); `_upgrade_default_rules` migra
  bases antiguas al arrancar. Al asignar un pendiente se aprende el **comercio**
  (`merchant_key`: quita "COMPRA TARJ. 1234XXXX…", fechas, ids y la "-CIUDAD" de Sabadell),
  nunca la primera palabra (era "COMPRA"/"PAGO" y lo clasificaba todo igual).
- **Bizum a personas** (`is_personal_bizum`: «PAGO BIZUM X», «Bizum payment to: X», importe
  negativo): **nunca** se clasifican solos ni enseñan reglas; los asigna Eu. Los Bizum a
  comercios («Bizum purchase at: X») sí se clasifican por el comercio. Lo pidió Eu.
- **Tipos de categoría:** `gasto`, `ingreso` y `traspaso` (dinero entre sus cuentas, p. ej.
  recargas Sabadell→Revolut: no cuenta ni como gasto ni como ingreso). En el Resumen
  (`stats.split`) cada categoría cuenta su **neto** (las devoluciones restan del gasto de
  su categoría); el neto va a gastos o a ingresos según su signo; lo pendiente, por signo.
  Cada fila lleva además `entradas`/`salidas`: Eu quiere ver p. ej. juego «Sale 3.000 · Entra
  3.500 → +500».
- **`app/stats.py`** = cuentas compartidas (Resumen, detalle, Mes a mes, presupuestos): `split`,
  `month_flows`/`matrix` (categoría × mes), `top_merchants` (agrupa por `merchant_key`; los Bizum
  a personas como «Bizum · Nombre»), `previous_window` («este mes» vs el mes pasado hasta el
  mismo día). Endpoints: `/api/dashboard` (+`anterior`, `comercios`), `/dashboard/matriz`,
  `/dashboard/categoria/{id}`.
- **Mover un comercio entero** (`categorization.move_merchant`, `POST /api/transactions/mover-comercio`,
  `GET /{id}/similares`): todo lo que contiene la clave pasa a la categoría (status `manual`) y se
  aprende la regla. Nunca toca Bizum a personas. En la hoja de categorías: «Cambiar también los
  otros N»; en el detalle de categoría: botón «Mover» por comercio.
- **Presupuestos** (`app/budgets.py`, `/api/budgets`): límite por categoría de gasto en `eur` o
  `pct` (% de los ingresos: base fija en `settings.presupuesto_base` o, si 0, media de los 3
  meses completos anteriores de categorías `ingreso`). Avisa al cruzar 80 % y 100 % una vez por
  categoría y mes (`budget_alerts`); si cruza los dos de golpe, un solo aviso. Al cambiar un
  límite, lo ya superado se marca como avisado sin enviar (`acknowledge`). Se revisa tras
  asignar, importar CSV y sincronizar (BackgroundTasks / `sync_all`).
- **Avisos Web Push** (`app/push.py`): implementación propia (RFC 8291 aes128gcm + VAPID ES256)
  con cryptography + PyJWT + httpx. **No usar pywebpush**: arrastra aiohttp/requests y sube
  `cryptography` (fijada a 44). La clave `vapid_private.pem` se crea sola (ignorada por git). El
  mensaje va cifrado para el navegador: el servicio de push no ve las cifras (privacidad de Eu).
  Solo funciona en la **app compilada** (ngsw) y en contexto seguro: `localhost` o HTTPS. En el
  móvil por IP de la red local (http) no hay service worker → hace falta HTTPS (Tailscale).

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
- **Pantalla de arranque** (UI-018): en línea en `index.html` (CSS y script), con un tope de 4 s y
  sin irse antes de que el icono acabe de dibujarse. `splash.ts` → `splashDone()`: la llama el
  Resumen al pintar datos y `app.ts` en cualquier otra ruta. Las clases `boot` y `first` de
  `<html>` pausan las entradas y dan la del Resumen por secciones (`styles.scss`). `app-money`
  cuenta cuando se retira. Si se cambia el icono, cambia también la copia de `index.html`.
- **Refrescar:** deslizar hacia abajo (móvil) o botón ↻ → `store.refreshAll()` sincroniza el
  banco y sube `store.refreshTick`; las páginas recargan con
  `effect(() => { store.refreshTick(); untracked(() => this.load()); })`.
- Estilos del marco (barras, pestañas, menú) en `src/shell.scss`; tema claro/oscuro/automático
  con `data-theme` en `<html>` (script en `index.html` sin destello; colores en `THEME_COLOR`).
- `month-chart.ts`: gasto de los últimos 6 meses con la media como regla discontinua; tocar
  una barra filtra el Resumen por ese mes. El Resumen muestra el **ritmo del mes** (previsión a
  fin de mes y comparación con lo que sueles llevar gastado a ese día).
- Importes con `eur` (signo menos tipográfico «−»; `'sign'` añade «+», `'int'` sin céntimos).
- **Gráficos** (skill `dataviz`): nada de donuts; barras ordenadas para «en qué se va».
  `flow-chart.ts` = entradas suben / salidas cuelgan de una línea cero (un solo eje) con raya de
  neto en meses mixtos; `mini` para filas. `budget-meter.ts` = medidor de límite: relleno gastado,
  marca = lo que tocaría llevar hoy, exceso aparte en `--danger`; estado siempre con icono +
  texto. Periodos compartidos en `period.ts`.
- **Pantallas:** Resumen (límites del mes, en qué se va con comparación, dónde más, de dónde
  entra), `categoria/:id` (detalle: entra/sale/neto, 12 meses, comercios, límite), `evolucion`
  («Mes a mes»: gráfico por categoría o tabla de cifras con totales), `presupuestos` (límites,
  base de %, avisos). En la barra inferior del móvil **Mes a mes sustituye a Bancos** (que sigue
  en Ajustes y en la barra lateral).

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
2. **HTTPS para el móvil** (p. ej. `tailscale serve`): sin él no hay service worker en el
   teléfono y los avisos de presupuesto solo llegan al ordenador (localhost).
3. Más adelante: Supabase + hosting.

<!-- spec-proyecto:inicio -->
## Especificación del proyecto (fuente de verdad)

Este proyecto ya no es solo Mis Gastos: es **App Vida · Casa y Gastos** (módulos Gastos, Núcleo y Casa). Lo que diga la spec manda sobre la hoja de ruta de arriba.

Toda la documentación funcional y técnica está en `gastos/docs/spec/` y manda sobre cualquier suposición.

**Antes de implementar**
1. Lee `gastos/docs/spec/README.md`.
2. Localiza la tarea en `gastos/docs/spec/08-plan.md` y lee cada ID que cita en **Cubre** (búscalo en `gastos/docs/spec/`), además de las RN y RNF que esos IDs mencionen.
3. Respeta el stack, la estructura y las convenciones de `gastos/docs/spec/03-arquitectura.md` y los ADR de `gastos/docs/spec/adr/`.

**Mientras trabajas**
- Se trabaja por tareas `T-xxx`. "Siguiente tarea" = la primera `pendiente` cuyas dependencias estén todas `hecha`.
- Al empezar, pon la tarea en `en curso`. Al terminar y cumplir sus criterios de hecho, márcalos `[x]` y pon `hecha`.
- Commits con el ID de tarea: `feat(modulo): descripción (T-xxx)`.
- Si la spec es ambigua, se contradice o el código necesita algo distinto: **para y pregunta**, proponiendo el cambio concreto en la spec. No te desvíes en silencio ni añadas funcionalidad que no esté especificada.
- Si al implementar se concreta algo nuevo (un campo, un endpoint, un código de error), actualiza el documento de la spec correspondiente en el mismo commit.
- Al cerrar una tarea, valida la spec: `python gastos/docs/spec/_tools/validate_spec.py gastos --matriz`
<!-- spec-proyecto:fin -->
