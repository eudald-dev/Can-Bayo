---
doc: 04-modelo-datos
titulo: Modelo de datos
proyecto: App Vida · Casa y Gastos
version: 0.2.0
estado: borrador
actualizado: 2026-12-15
---

# Modelo de datos

## Motor y criterios generales

- SQLAlchemy 2.0 (`Mapped`/`mapped_column`) en `backend/app/database.py`. SQLite en local, Postgres (Supabase) en producción.
- Fechas `DateTime(timezone=True)` en UTC; `Date` para fechas bancarias.
- Tablas en inglés y plural (`transactions`); valores de estado en español cuando son del dominio (`pendiente`, `manual`).
- Migraciones: `Base.metadata.create_all()` al arrancar crea tablas nuevas; `_ensure_columns()` añade columnas nuevas a tablas existentes (solo añade). Cambios destructivos o de tipo requieren Alembic (no instalado: introducirlo en la primera tarea que lo necesite, con ADR).
- Un solo usuario: no hay `user_id` en las tablas.
- Importes en `Float` (existente). Las comparaciones y totales se redondean a 2 decimales en `stats.py`.

## Diagrama entidad-relación

```mermaid
erDiagram
  REQUISITIONS ||--o{ ACCOUNTS : autoriza
  ACCOUNTS ||--o{ TRANSACTIONS : tiene
  CATEGORIES ||--o{ TRANSACTIONS : clasifica
  CATEGORIES ||--o{ RULES : aplica
  CATEGORIES ||--o{ BUDGET_ALERTS : avisa
  PROVIDER_CONNECTIONS ||--o{ DEVICES : descubre
  DEVICES ||--o{ DEVICE_COMMANDS : recibe
  SCENES ||--o{ DEVICE_COMMANDS : origina
```

Tablas sin relaciones: `settings`, `login_attempts`, `push_subscriptions`, `auth_states`.

## Entidades existentes (Gastos y núcleo)

Documentadas desde `database.py`. Se mantienen sin cambios salvo lo indicado.

| Tabla | Qué representa | Campos clave | Usada por |
|---|---|---|---|
| `requisitions` | Consentimiento bancario (GoCardless o Enable Banking, `reference` empieza por `eb:`) | `id`, `reference`, `institution_id`, `institution_name`, `status`, `link`, `created_at`, `expires_at` | RF-002 |
| `accounts` | Cuenta bancaria | `id`, `requisition_id` → requisitions, `iban`, `name`, `owner_name`, `institution_name`, `currency`, `balance`, `last_synced_at` | RF-002, RF-003 |
| `transactions` | Movimiento | `id`, `account_id` → accounts, `external_id` (índice), `booking_date`, `value_date`, `amount` (negativo = gasto), `currency`, `description`, `counterparty`, `mcc`, `bank_status`, `category_id` → categories (nulo = pendiente), `status` (índice; `pendiente` por defecto, `manual` cuando lo asigna el usuario y el valor de `categorization.py` cuando se clasifica solo), `created_at` | RF-003 a RF-007, RF-009 |
| `categories` | Categoría | `id`, `name` (único), `emoji`, `color`, `kind` (`gasto`/`ingreso`/`traspaso`), `is_system`, `budget_mode` (`eur`/`pct`/vacío), `budget_value` | RF-008, RF-011 |
| `rules` | Regla de clasificación | `id`, `pattern`, `match_type` (`contains`/`equals`/`regex`/`word`), `field` (`texto`/`comercio`), `category_id`, `priority`, `is_learned`, `created_at` | RF-005, RF-006, RN-002 |
| `budget_alerts` | Aviso de presupuesto enviado | `id`, `category_id`, `mes` (`YYYY-MM`), `level` (80/100), `sent_at` | RF-011, RN-004 |
| `settings` | Ajustes clave/valor | `key`, `value` | Varios (p. ej. `presupuesto_base`) |
| `login_attempts` | Intentos de login por IP | `id`, `ip`, `at` | RF-001 |
| `push_subscriptions` | Suscripción Web Push de un dispositivo | `id`, `endpoint` (único), `p256dh`, `auth`, `created_at` | RF-012, RF-024 |
| `auth_states` | `state` OAuth de Enable Banking (un uso, 30 min) | `state`, `aspsp_name`, `created_at` | RF-002 |

**Cambio propuesto en `auth_states`:** añadir `purpose` (`eb`, `casa:<proveedor>`) para reutilizarla en los OAuth de Casa (API-005, API-006). Se añade con `_ensure_columns()` con valor por defecto `eb`.

## Entidades nuevas (Casa)

### Entidad: ProviderConnection (`provider_connections`)

Conexión con un fabricante o servicio.

| Campo | Tipo | Nulo | Por defecto | Descripción |
|---|---|---|---|---|
| id | integer | no | autoincremental | |
| provider | string | no | — | Clave del proveedor: `fake`, `lg_thinq`, `home_connect`, `smartthings`, `spotify`… (único) |
| status | string | no | `ok` | `ok`, `caducada`, `error` |
| credentials_enc | text | no | — | Credenciales cifradas con Fernet (token personal o tokens OAuth + caducidad). Nunca se devuelve por la API (RN-009) |
| expires_at | timestamptz | sí | — | Caducidad conocida del acceso |
| last_error | text | sí | — | Último error legible (sin secretos) |
| created_at | timestamptz | no | now | |
| updated_at | timestamptz | no | now | |

- **Restricciones:** `provider` único.
- **Usada por:** RF-017.

### Entidad: Device (`devices`)

Aparato descubierto en un proveedor.

| Campo | Tipo | Nulo | Por defecto | Descripción |
|---|---|---|---|---|
| id | integer | no | autoincremental | |
| provider | string | no | — | → `provider_connections.provider` |
| external_id | string | no | — | Id del aparato en el proveedor |
| kind | string | no | — | `washer`, `dishwasher`, `tv`, `player` |
| name | string | no | — | Nombre editable («Lavadora») |
| room | string | no | `''` | Estancia, opcional |
| capabilities | json/text | no | `{}` | Programas, opciones y acciones admitidas (caché de `capabilities()`) |
| last_state | json/text | no | `{}` | Último estado normalizado (03-arquitectura) |
| last_seen_at | timestamptz | sí | — | Fecha del último estado obtenido |
| online | boolean | no | true | Falso si la última consulta al proveedor falló (RNF-004) |
| enabled | boolean | no | true | Ocultar sin desconectar |
| notify_finish | boolean | no | true | Aviso de fin de ciclo (RF-024) |
| sort_order | integer | no | 0 | Orden en Casa y panel |

- **Índices:** único (`provider`, `external_id`).
- **Usada por:** RF-018 a RF-024.

### Entidad: DeviceCommand (`device_commands`)

Orden enviada a un aparato (historial, RN-007, RF-026).

| Campo | Tipo | Nulo | Por defecto | Descripción |
|---|---|---|---|---|
| id | integer | no | autoincremental | |
| device_id | integer | no | — | → devices (ON DELETE CASCADE) |
| action | string | no | — | Acción normalizada (`start_program`, `volume_up`…) |
| params | json/text | no | `{}` | Parámetros |
| source | string | no | `app` | `app`, `panel`, `escena` |
| scene_id | integer | sí | — | → scenes si viene de una escena |
| status | string | no | `enviando` | `enviando`, `confirmada`, `fallida`, `no_confirmada` |
| error_code | string | sí | — | Código estable (03-arquitectura, Errores) |
| requested_at | timestamptz | no | now | |
| confirmed_at | timestamptz | sí | — | Cuando el estado reflejó el cambio (RNF-002) |

- **Índices:** (`device_id`, `requested_at` desc).
- **Retención:** se conservan las últimas 1.000; el resto se borra al insertar.
- **Usada por:** RF-019 a RF-023, RF-025, RF-026.

### Entidad: Scene (`scenes`)

| Campo | Tipo | Nulo | Por defecto | Descripción |
|---|---|---|---|---|
| id | integer | no | autoincremental | |
| name | string | no | — | «Me voy» |
| icon | string | no | `''` | Nombre de icono de `<app-icon>` |
| steps | json/text | no | `[]` | Lista ordenada de `{device_id, action, params}` |
| sort_order | integer | no | 0 | |

- **Usada por:** RF-025.

### Vigilancia de ciclos

No necesita tabla: `devices.last_state` guarda `phase` y `cycle_notified` (true cuando ya se avisó del fin del ciclo actual). Al pasar a `en_marcha` se pone `cycle_notified=false`; al pasar a `terminado` se envía el push y se pone `true` (HU-015 CA-2).

## Enumeraciones

| Enum | Valores | Descripción |
|---|---|---|
| Category.kind | gasto, ingreso, traspaso | RN-003 |
| Transaction.status | pendiente, manual y el valor automático de `categorization.py` | Origen de la categoría |
| Device.kind | washer, dishwasher, tv, player | Tipos normalizados |
| DeviceState.phase | apagado, listo, programado, en_marcha, pausado, terminado, error | Ciclo normalizado (01-funcional) |
| DeviceCommand.status | enviando, confirmada, fallida, no_confirmada | RN-007 |
| ProviderConnection.status | ok, caducada, error | |

## Migraciones y datos iniciales

- Tablas de Casa: creadas por `create_all()` en el arranque (T-006).
- `auth_states.purpose`: por `_ensure_columns()`.
- Paso de SQLite a Supabase: `backend/migrate_to_postgres.py` (existente).
- Semilla: categorías por defecto (existente). `seed_demo.py` nunca contra la base real.
- Proveedor `fake`: se activa solo con `CASA_FAKE=1` (desarrollo y tests), nunca en producción.

## Retención y borrado

- Movimientos y categorías: indefinido (son el histórico del usuario).
- `login_attempts`: se limpian los de más de 24 h.
- `device_commands`: últimas 1.000.
- Desconectar un proveedor borra su `provider_connections` (credenciales) y deja sus aparatos con `enabled=false` hasta reconectar o borrarlos.
- Datos de comercios conocidos del usuario: solo en su base de datos (RN-008).
