---
doc: 03-arquitectura
titulo: Arquitectura
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# Arquitectura

## Estilo y principios

**Monolito modular** sobre lo que ya existe en Mis Gastos: una sola app Angular (PWA) y un solo backend FastAPI, con módulos `gastos`, `casa` y un núcleo común (ADR-001). Se despliega gratis en Vercel con base de datos en Supabase (ADR-004).

Principios:
1. **Coste cero** (RNF-001): ninguna pieza de pago; nada que tenga que estar encendido en casa.
2. **Los aparatos se controlan por las APIs oficiales en la nube de cada marca**, detrás de una capa de proveedores intercambiable (ADR-002). Nada de APIs no oficiales.
3. **Nunca asumir éxito** de una orden física (RN-007) y degradar por partes (RNF-004).
4. **Los secretos solo en el servidor** (RN-009).
5. **Mantener las convenciones de Mis Gastos** (`gastos/CLAUDE.md`): signals sin zone.js, marca «Precisión cinemática», estilos globales, tests antes de dar algo por hecho.

## Contexto (C4 nivel 1)

```mermaid
flowchart LR
  eu([Eu · móvil]) --> app[App Vida · Casa y Gastos]
  tablet([Tablet de casa · modo panel]) --> app
  app --> eb[Enable Banking · Sabadell, Revolut]
  app --> fab[Nubes de fabricantes · según Q-001]
  app --> music[Spotify Web API]
  app --> push[Servicios Web Push del navegador]
  cron[Cron de Vercel / cron externo] --> app
```

## Contenedores (C4 nivel 2)

```mermaid
flowchart LR
  user([Móvil / tablet · PWA instalada]) -->|HTTPS| web[Frontend Angular 20 · Vercel estático]
  web -->|REST JSON /api| api[Backend FastAPI · función Python en Vercel fra1]
  api --> db[(Postgres · Supabase Free)]
  api -->|PSD2| eb[Enable Banking]
  api -->|OAuth / token personal| fab[APIs de fabricantes]
  api -->|OAuth| sp[Spotify Web API]
  api -->|Web Push cifrado| wp[Servicio push del navegador]
  vcron[Cron Vercel · diario] -->|/api/cron/sync| api
  xcron[Cron externo · cada 5 min · Q-005] -->|/api/cron/casa| api
```

En local todo corre con `python gastos/arrancar.py` (SQLite, backend sirviendo la app compilada con `--movil`).

## Stack

| Capa | Tecnología | Versión | Motivo / ADR |
|---|---|---|---|
| Frontend | Angular (standalone, signals, sin zone.js) + `@angular/service-worker` | 20.3 | Existente (ADR-005) |
| Estilos | SCSS con tokens de la marca de Eu | — | Existente |
| App instalable | PWA (manifest + ngsw); APK con Capacitor en fase posterior | — | ADR-003 |
| Backend | FastAPI + SQLAlchemy 2.0 + pydantic-settings | 0.115 / 2.0 | Existente (ADR-005) |
| HTTP a terceros | httpx | 0.28 | Existente |
| Cifrado | `cryptography` (Fernet para credenciales; ECDH/AES-GCM para push) | 44.0 | Ya en dependencias |
| Base de datos | Postgres en Supabase (prod), SQLite (local) | — | ADR-004 |
| Hosting | Vercel Hobby: servicio `web` (estático) + servicio `api` (Python), región fra1 | — | ADR-004 |
| Tareas programadas | Cron de Vercel (diario) + cron externo gratuito (cada 5 min) | — | ADR-004, Q-005 |
| Tests | pytest (backend), build de Angular | — | Existente |

## Módulos del sistema

| Módulo | Responsabilidad | Entidades | Expone | Requisitos |
|---|---|---|---|---|
| Núcleo | Auth, ajustes, avisos push, inicio, modo panel | Setting, LoginAttempt, PushSubscription | `/api/auth`, `/api/push`, `/api/home` | RF-001, RF-012 a RF-016 |
| Gastos | Bancos, movimientos, clasificación, resumen, presupuestos | Requisition, AuthState, Account, Transaction, Category, Rule, BudgetAlert | `/api/eb`, `/api/banks`, `/api/transactions`, `/api/categories`, `/api/dashboard`, `/api/budgets`, `/api/import`, `/api/cron/sync` | RF-002 a RF-011 |
| Casa | Proveedores, aparatos, órdenes, escenas, vigilancia de ciclos | ProviderConnection, Device, DeviceCommand, Scene | `/api/casa/*`, `/api/cron/casa` | RF-017 a RF-026 |

### Capa de proveedores de Casa (ADR-002)

Cada fabricante o servicio es un proveedor que implementa la misma interfaz y traduce a un **modelo normalizado** de aparato:

```python
class Provider(Protocol):                     # backend/app/casa/providers/base.py
    key: str; label: str; help: str
    auth: str                                 # "none" | "token" | "oauth"
    def connect(self, payload: dict) -> dict                 # credenciales a guardar (cifradas)
    def list_devices(self, creds: dict) -> list[DeviceInfo]  # descubre aparatos
    def get_state(self, creds: dict, external_id: str) -> dict       # estado normalizado
    def capabilities(self, creds: dict, external_id: str) -> dict    # programas, opciones, acciones
    def send(self, creds: dict, external_id: str, cmd: Command) -> None  # ProviderError si falla
```

Síncronos (como el resto de routers de FastAPI del proyecto, que corren en el pool de hilos).

- Tipos normalizados (`kind`): `washer`, `dishwasher`, `tv`, `player` (música).
- Estado normalizado de lavadora y lavavajillas: `power`, `phase` (apagado, listo, programado, en_marcha, pausado, terminado, error), `program`, `remaining_min`, `door_open`, `remote_start_allowed`.
- Acciones normalizadas: `start_program{program, options, finish_at?}`, `pause`, `resume`, `stop`, `power_on`, `power_off`, `volume_up`, `volume_down`, `set_volume{level}`, `mute`, `set_input{id}`, `channel{up|down|n}`, `play`, `pause_music`, `next`, `previous`, `play_context{uri, device_id}`, `transfer{device_id}`.
- Un proveedor **`fake`** (simulado, en memoria) permite desarrollar y probar toda la interfaz antes de tener los aparatos reales.
- Qué proveedores concretos se construyen depende de las marcas (Q-001). Candidatos con API oficial: LG ThinQ Connect (token personal), Home Connect (Bosch, Siemens, Balay..., programa de desarrolladores gratuito con OAuth y simulador), SmartThings (Samsung), Spotify Web API (OAuth; el modo desarrollo exige Premium).

Código previsto:

```
backend/app/casa/                 (implementado en 0.2.0)
├── router.py            # /api/casa/*
├── service.py           # conexiones, estado, órdenes (RN-005, RN-007), historial
├── crypto.py            # cifrado de credenciales (Fernet, CASA_ENCRYPTION_KEY)
├── cycles.py            # vigilancia de fin de ciclo (RF-024, pendiente T-013)
└── providers/
    ├── __init__.py      # registro de proveedores disponibles
    ├── base.py          # Protocol, tipos normalizados, ProviderError
    ├── fake.py          # simulado (CASA_FAKE=1)
    └── <proveedor>.py   # uno por marca/servicio (según Q-001)
backend/app/database.py  # tablas de Casa junto a las demás (convención existente)
frontend/src/app/
├── casa.service.ts      # aparatos con caché, sondeo con visibilidad (RNF-009), envío y confirmación
├── pages/casa.ts        # UI-010
├── pages/aparato.ts     # UI-011, UI-012 y UI-013 según el tipo
└── pages/ajustes.ts     # conexiones de Casa (UI-009)
```

## Estructura del repositorio

La app vive en `Can-Bayo/gastos/` y **se queda en este repositorio** (Q-002). La web de Can Bayó se sacó a su propio repositorio (`Documents\can-bayo-web`, T-002); su historial sigue en la rama `main` hasta que se fusione la rama de desarrollo.

```
Can-Bayo/                 (repositorio; se puede renombrar a app-vida)
├── CLAUDE.md             (raíz: apunta a gastos/)
├── .vscode/              (tareas «Mis Gastos: …»)
└── gastos/               (App Vida · Casa y Gastos)
    ├── CLAUDE.md
    ├── docs/spec/
    ├── backend/          (FastAPI)
    ├── frontend/         (Angular)
    ├── arrancar.py
    └── vercel.json
```

## Integraciones externas

| Servicio | Propósito | Autenticación | Límites / coste | Si falla |
|---|---|---|---|---|
| Enable Banking | Movimientos y saldos (Sabadell, Revolut) | JWT RS256 con clave `.pem` + consentimiento PSD2 (~90 días) | Gratis en modo restringido; el banco limita consultas sin el usuario (~4/día) | Se muestra el último sync; CSV como alternativa |
| Fabricantes (según Q-001) | Estado y órdenes de lavadora, lavavajillas y tele | Token personal u OAuth según marca | Programas gratuitos; respetar límites de cada API | Aparato «sin conexión» con último estado; resto sigue (RNF-004) |
| Spotify Web API | Control de música | OAuth (PKCE en servidor) con refresh token | Modo desarrollo: requiere Premium, 1 app, hasta 5 usuarios, endpoints limitados | Música «sin conexión»; resto sigue |
| Web Push (navegador) | Avisos de presupuesto y fin de ciclo | VAPID ES256 (implementación propia) | Gratis | Aviso visible al abrir la app |
| Supabase | Base de datos de producción | Cadena de conexión en `DATABASE_URL` | Free; pausa por inactividad | La app no funciona en prod; local sigue |
| BCE (tipos de cambio de referencia) | Pasar a euros movimientos en otra moneda (RN-010) | Ninguna (ficheros públicos `eurofxref-hist-90d.xml` y `eurofxref-hist.zip`) | Gratis; solo se descargan datos públicos, nunca se envía nada del usuario | Se usa el último cambio guardado; sin ninguno, el movimiento queda «sin cambio» y fuera de las sumas |
| Cron externo (Q-005) | Llamar a `/api/cron/casa` cada 5 min | Secreto compartido en cabecera | Gratis | Sin aviso de fin de ciclo; el estado se ve al abrir la app |

## Seguridad

- Auth existente: contraseña única + JWT (`auth.py`, `auth.interceptor.ts`, `auth.guard.ts`). Todos los routers nuevos con `dependencies=[Depends(require_auth)]`.
- Modo panel: la tablet guarda una sesión normal, pero el frontend bloquea Gastos y Ajustes tras un PIN local (Q-004). La protección real de los datos la da el backend; el PIN es una barrera de uso cotidiano, no de seguridad fuerte, y así se documenta.
- Credenciales de proveedores: cifradas con Fernet (`CASA_ENCRYPTION_KEY`, 32 bytes en base64 en variables de entorno de Vercel). Nunca salen del backend (RN-009).
- OAuth de proveedores: `state` de un solo uso y caducidad corta, igual que `auth_states` de Enable Banking.
- Endpoints de cron: cabecera `Authorization: Bearer <CRON_SECRET>` (Vercel la envía de forma nativa; el cron externo se configura con la misma).
- CORS: mismo origen en producción (Vercel sirve web y api en el mismo dominio).

## Errores y logging

- API: errores con `HTTPException` y cuerpo `{"detail": ...}` (convención FastAPI existente). Para Casa, `detail` incluye `code` estable (`remote_start_disabled`, `provider_unavailable`, `token_expired`, `not_supported`, `timeout`) para que la UI muestre el mensaje adecuado.
- Frontend: `store.toast()` para errores y confirmaciones; estados de error en cada pantalla (06-ui-ux).
- Logs: los de Vercel; nunca tokens, IBAN completos ni descripciones completas de movimientos.

## Procesos en segundo plano

| Proceso | Dónde | Frecuencia | Qué hace |
|---|---|---|---|
| Sincronización bancaria (mañana) | Vercel cron → `/api/cron/sync` | Diario 05:00 UTC | `sync_all()` (con recuperación de cuentas que falten, RN-012) + importes en euros (RN-010) + presupuestos y avisos (dinero bajo, gasto grande, nuevos, nómina) |
| Sincronización y resúmenes (tarde) | Vercel cron → `/api/cron/tarde` (API-020) | Diario 17:00 UTC | `sync_all()` + dinero bajo + permisos que caducan + resumen semanal los domingos |
| Sincronización local | `background_loop()` en el lifespan | Cada `AUTO_SYNC_HOURS` | Igual + copia SQLite diaria |
| Vigilancia de ciclos | Cron externo → `/api/cron/casa` | Cada 5 min (Q-005) | Consulta aparatos en marcha; si pasan a `terminado`, envía push una sola vez |

Vercel en plan gratuito no mantiene procesos vivos: nada de bucles ni conexiones persistentes en producción.

## Entornos y despliegue

| Entorno | Propósito | URL | Despliegue |
|---|---|---|---|
| local | desarrollo | localhost:4200 (web) / :8000 (api) | `python gastos/arrancar.py` |
| local móvil | probar en el móvil en la wifi | IP local o `tailscale serve` (HTTPS) | `arrancar.py --movil` |
| producción | uso diario | dominio de Vercel (HTTPS) | `vercel deploy` desde la carpeta del proyecto (`vercel.json` con servicios `web` y `api`) |

**Una sola dirección de producción.** Cada despliegue de Vercel sigue vivo en su URL fija (`mis-gastos-<id>-….vercel.app`), con su código y contra la misma base de datos. La app se instala y se abre siempre desde la dirección de producción, que apunta al último despliegue. Los antiguos se borran (`vercel remove`), salvo el anterior, que sirve para volver atrás. Por si alguno se abre, el catálogo de categorías solo avanza: un código antiguo nunca deshace el de uno nuevo (`upgrade_catalog`).

**Arrancar en local:**
```bash
python gastos/arrancar.py          # instala, crea .env, arranca backend y frontend
cd gastos/backend && pytest -q     # tests
cd gastos/frontend && npm run build
```

**CI/CD:** sin CI por ahora; antes de cada despliegue, tests y build en local (07-calidad).

## Configuración

| Variable | Descripción | Ejemplo | Obligatoria |
|---|---|---|---|
| `DATABASE_URL` | Base de datos | `sqlite:///./gastos.db` / cadena Supabase | Sí |
| `APP_PASSWORD` | Contraseña de acceso | — | Sí en prod |
| `JWT_SECRET` | Firma de sesiones | — | Sí en prod |
| `ENABLE_APPLICATION_ID`, `ENABLE_PRIVATE_KEY_PATH`, `ENABLE_REDIRECT_URL` | Enable Banking | — | Para bancos |
| `AUTO_SYNC_HOURS`, `BACKUP_KEEP` | Operación local | `6`, `14` | No |
| `CRON_SECRET` | Protege `/api/cron/*` | — | Sí en prod |
| `CASA_ENCRYPTION_KEY` | Cifra credenciales de proveedores | Fernet key | Sí si hay Casa |
| `<PROVEEDOR>_CLIENT_ID`, `<PROVEEDOR>_CLIENT_SECRET` | OAuth de fabricantes o Spotify | — | Según Q-001 / Q-003 |
| `CASA_POLL_SECONDS` | Intervalo de sondeo del frontend | `15` | No |

## Convenciones de código

Las de `gastos/CLAUDE.md` (fuente de verdad para estilo, diseño y operación). Además:
- Commits con ID de tarea: `feat(casa): lista de aparatos (T-008)`.
- Cada proveedor en su archivo, sin imports entre proveedores.
- Nombres técnicos en inglés; textos y comentarios en español.

## Decisiones (ADR)

| ADR | Decisión | Estado |
|---|---|---|
| ADR-001 | Casa y Gastos en la misma app y backend (monolito modular) | propuesta |
| ADR-002 | Aparatos por APIs oficiales en la nube con capa de proveedores; Home Assistant aplazado | propuesta |
| ADR-003 | Instalación como PWA primero; APK con Capacitor después | propuesta |
| ADR-004 | Hosting gratuito: Vercel Hobby + Supabase Free + cron externo | propuesta |
| ADR-005 | Mantener FastAPI + Angular de Mis Gastos (no migrar a NestJS) | propuesta |
