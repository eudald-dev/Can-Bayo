---
doc: 05-api
titulo: API
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# API

## Convenciones

| Aspecto | Decisión |
|---|---|
| Base URL | `/api` (mismo dominio que la web; en local, proxy de `ng serve` a `localhost:8000`) |
| Formato | JSON. Nombres de campo como en los esquemas pydantic existentes (`schemas.py`) |
| Autenticación | `Authorization: Bearer <JWT>` en todos los routers salvo `/api/auth/*`, `/api/health` y `/api/cron/*` (estos con `CRON_SECRET`) |
| Errores | Los de FastAPI: `{"detail": ...}`. En Casa, `detail = {"code": "...", "message": "..."}` con códigos estables: `remote_start_disabled`, `door_open`, `provider_unavailable`, `token_expired`, `not_supported`, `timeout`, `busy` |
| Fechas | ISO 8601 en UTC; fechas bancarias `YYYY-MM-DD` |
| Documentación generada | OpenAPI de FastAPI en `/docs` (fuente de verdad de los esquemas exactos) |

## Endpoints existentes (Gastos y núcleo)

Documentados desde los routers. Sin cambios salvo los indicados en el plan.

| Router | Endpoints | Requisitos |
|---|---|---|
| `/api/auth` | `GET /status`, `POST /login`, `GET /me` | RF-001 |
| `/api/eb` (Enable Banking) | `GET /status`, `GET /aspsps`, `POST /connect`, `POST /callback`, `POST /sync` | RF-002, RF-003 |
| `/api/banks` (GoCardless, alternativo) | `GET /institutions`, `POST /connect`, `POST /callback/{requisition_id}`, `GET /accounts`, `POST /sync`, `GET /consents` | RF-002, RF-003 |
| `/api/import` | `POST /csv` | RF-004 |
| `/api/transactions` | `GET ""`, `GET /pendientes`, `GET /{id}/similares`, `POST /mover-comercio`, `POST /{id}/assign`, `POST /{id}/unassign` | RF-005, RF-006, RF-007 |
| `/api/categories` | `GET`, `POST`, `PUT /{id}`, `DELETE /{id}` | RF-008 |
| `/api/dashboard` | `GET ""` (con `anterior`, `comercios`), `GET /mensual`, `GET /matriz`, `GET /categoria/{id}`, `GET /mes` (API-017) | RF-009, RF-010, RF-028 |
| `/api/budgets` | `GET /budgets`, `PUT /budgets/base`, `PUT /budgets/{category_id}` | RF-011 |
| `/api/push` | `GET /clave`, `POST /suscribir`, `POST /baja`, `POST /prueba` | RF-012 |
| `/api/cron` | `GET /sync` (Vercel cron de la mañana) y `GET /tarde` (API-020) | RF-003, RF-029 |
| `/api/dinero` | `GET ""` (API-015), `PATCH /cuentas/{id}` (API-016) | RF-027 |
| `/api/avisos` | `GET ""`, `POST /leidos` (API-018), `GET/PUT /preferencias` (API-019) | RF-029 |
| Salud | `GET /api/health` | RNF-010 |

## Endpoints nuevos

### Módulo: Gastos (0.3.0)

### API-015 · GET /api/dinero
- **Prioridad:** Must
- **Cubre:** RF-027, RN-010, RN-011
- **Auth:** sesión

Dinero total, desglose por cuenta, evolución diaria de los últimos 12 meses y previsión a fin de mes. Todo en euros.

**Response 200**
```json
{"total": 155.75, "actualizado": "2026-12-22T15:02:11Z",
 "cuentas": [{"id": "f249…", "nombre": "Sabadell", "banco": "Banco de Sabadell", "moneda": "EUR",
              "saldo": 120.5, "saldo_moneda": 120.5, "fuente": "banco", "fecha": "2026-12-22T15:02:11Z",
              "incluida": true, "conectada": true, "ultimo_movimiento": "2026-12-22"}],
 "historia": [{"dia": "2025-12-23", "total": 312.40}],
 "prevision": {"fin_mes": -120.0, "gasto_restante": 380.0, "ingresos_esperados": 2140.0, "con_nomina": 2020.0,
               "dia_nomina": 26},
 "sin_cambio": 0}
```
`fuente`: `banco` (RN-011, saldo de la sincronización), `manual` (saldo de referencia + movimientos posteriores) o `sin_saldo`.

**Errores**
| Código | Cuándo |
|---|---|
| 401 | Sin sesión válida |

### API-016 · PATCH /api/dinero/cuentas/{id}
- **Prioridad:** Must
- **Cubre:** RF-027
- **Auth:** sesión

Cambia el alias, si la cuenta cuenta en el total y su saldo de referencia.

**Request**
```json
{"alias": "Revolut", "incluida": true, "saldo_referencia": 35.25, "fecha_referencia": "2026-12-22"}
```
`saldo_referencia: null` borra el saldo de referencia.

**Errores**
| Código | Cuándo |
|---|---|
| 404 | Cuenta inexistente |
| 422 | Fecha futura o importe no numérico |

### API-017 · GET /api/dashboard/mes
- **Prioridad:** Must
- **Cubre:** RF-028, RNF-012
- **Auth:** sesión

Informe de un mes (`?mes=YYYY-MM`, por defecto el actual): gasto e ingreso de cada día, curva acumulada del mes, del mes anterior y de un mes normal (media de los 6 meses completos anteriores con datos), y categorías frente a su media.

Se cuenta igual que el Resumen (RNF-012): el gasto de un día es lo que sube la curva ese día (una devolución puede dejarlo en negativo) y la suma de los días es el total del mes. `hoy` y la curva hasta hoy solo en el mes en curso (`hoy: null` en meses pasados); `dias` trae siempre el mes entero. En el mes en curso, la media de cada categoría es la de esos meses hasta el mismo día. `acumulado_normal` va vacío y `meses_normal` a 0 si no hay meses anteriores con gasto.

**Response 200**
```json
{"mes": "2026-12", "dias_mes": 31, "hoy": 22,
 "dias": [{"dia": 1, "gasto": 12.5, "ingreso": 0.0, "movimientos": 3}],
 "acumulado": [12.5, 40.1],
 "acumulado_anterior": [8.0, 30.2],
 "acumulado_normal": [10.3, 35.0],
 "categorias": [{"category_id": 2, "nombre": "Restaurantes y bares", "color": "#FF7043", "emoji": "",
                 "total": 210.0, "media": 160.0, "diferencia": 50.0}],
 "meses_normal": 6}
```

**Errores**
| Código | Cuándo |
|---|---|
| 422 | Mes con formato distinto de `YYYY-MM` |

Los movimientos de un día se piden con el endpoint existente `GET /api/transactions?desde=…&hasta=…`.

### API-018 · GET /api/avisos
- **Prioridad:** Should
- **Cubre:** RF-029, RN-013
- **Auth:** sesión

Centro de avisos: los últimos 50 (`?limit=`, máx. 200) y el número de no leídos. `POST /api/avisos/leidos` marca todos como leídos (o los `ids` del cuerpo).

**Response 200**
```json
{"no_leidos": 2,
 "avisos": [{"id": 9, "kind": "saldo_bajo", "title": "Te quedan 38 €", "body": "Entre Sabadell y Revolut",
             "url": "/dinero", "created_at": "2026-12-22T17:01:00Z", "read_at": null}]}
```

### API-019 · GET/PUT /api/avisos/preferencias
- **Prioridad:** Should
- **Cubre:** RF-029
- **Auth:** sesión

Preferencias por tipo de aviso.

**Request (PUT)**
```json
{"saldo_bajo": {"activo": true, "umbral": 50}, "gasto_grande": {"activo": true, "umbral": 100},
 "nuevos": {"activo": true}, "resumen_semanal": {"activo": true}, "nomina": {"activo": true},
 "permiso": {"activo": true}, "presupuesto": {"activo": true}}
```

**Errores**
| Código | Cuándo |
|---|---|
| 422 | Tipo desconocido o umbral negativo |

### API-020 · GET /api/cron/tarde
- **Prioridad:** Should
- **Cubre:** RF-029, RF-003, RN-013
- **Auth:** `Authorization: Bearer <CRON_SECRET>`

Segundo cron diario de Vercel (17:00 UTC): sincroniza como `/api/cron/sync` y los dos revisan lo mismo: lo que entró desde la última revisión (gasto grande, movimientos por clasificar y nómina; solo movimientos de la última semana), dinero bajo y permisos que caducan. La tarde de los domingos, además, el resumen semanal. `POST /api/push/prueba` guarda también su aviso en el centro (tipo `prueba`).

**Response 200**
```json
{"ok": true, "banco": {"nuevos": 4, "errores": []}, "avisos": ["nuevos", "saldo_bajo"]}
```

**Errores**
| Código | Cuándo |
|---|---|
| 401 | Secreto ausente o incorrecto |
| 404 | Sin `CRON_SECRET` configurado |

### Módulo: Núcleo

### API-014 · GET /api/home/summary
- **Prioridad:** Must
- **Estado:** descartado
- **Cubre:** RF-013
- **Auth:** sesión

> Descartado en 0.2.0 junto con la pantalla de Inicio (UI-002). Casa usa `GET /api/casa/running`.

Resumen para la pantalla de inicio. Usa el último estado guardado de cada aparato (no consulta a los fabricantes para responder rápido).

**Response 200**
```json
{
  "casa": {"en_marcha": [{"device_id": 3, "name": "Lavadora", "phase": "en_marcha", "remaining_min": 42}],
           "proveedores_con_error": ["spotify"]},
  "gastos": {"gasto_mes": 812.40, "ritmo": {"prevision_fin_mes": 1350.0, "vs_habitual_pct": 8.0},
             "pendientes": 4, "ultima_sync": "2026-12-15T05:00:12Z"}
}
```

**Errores**
| Código | Cuándo |
|---|---|
| 401 | Sin sesión válida |

### Módulo: Casa

### API-001 · GET /api/casa/devices
- **Prioridad:** Must
- **Cubre:** RF-018
- **Auth:** sesión

Lista de aparatos habilitados con su estado. Con `?refresh=1` consulta a los proveedores (en paralelo, con tiempo máximo de 5 s por proveedor); sin él, devuelve el último estado guardado.

**Response 200**
```json
[{"id": 3, "provider": "home_connect", "kind": "washer", "name": "Lavadora", "room": "",
  "online": true, "last_seen_at": "2026-12-15T10:30:05Z",
  "state": {"power": true, "phase": "en_marcha", "program": "Algodón 40 °",
            "remaining_min": 42, "door_open": false, "remote_start_allowed": false}}]
```

**Errores**
| Código | Cuándo |
|---|---|
| 401 | Sin sesión válida |

Un proveedor caído no da error global: sus aparatos vienen con `online: false` y el último estado (RNF-004).

### API-002 · GET /api/casa/devices/{id}
- **Prioridad:** Must
- **Cubre:** RF-018, RF-019, RF-020, RF-022
- **Auth:** sesión

Ficha del aparato: estado actual (siempre consultado al proveedor) y capacidades (programas, opciones con sus valores permitidos y acciones).

**Response 200**
```json
{"id": 3, "kind": "washer", "name": "Lavadora", "state": {"...": "..."},
 "capabilities": {"actions": ["start_program", "pause", "stop"],
                  "programs": [{"id": "cotton", "label": "Algodón",
                                "options": [{"id": "temp", "label": "Temperatura", "values": [20, 30, 40, 60]}]}],
                  "finish_at": true}}
```

**Errores**
| Código | Cuándo |
|---|---|
| 404 | Aparato inexistente |
| 503 | `provider_unavailable` o `token_expired` (con último estado conocido en el cuerpo) |

### API-003 · POST /api/casa/devices/{id}/commands
- **Prioridad:** Must
- **Cubre:** RF-019, RF-020, RF-021, RF-022, RF-023, RN-005, RN-006, RN-007
- **Auth:** sesión

Envía una orden normalizada. El backend comprueba RN-005 antes de enviar, registra la orden en `device_commands` y devuelve su estado inicial. El cliente consulta API-002 hasta 10 s para confirmar (RN-007).

**Request**
```json
{"action": "start_program", "params": {"program": "cotton", "options": {"temp": 40}, "finish_at": null},
 "source": "app"}
```

**Response 202**
```json
{"command_id": 51, "status": "enviando"}
```

**Errores**
| Código | Cuándo |
|---|---|
| 400 | Acción o parámetros no válidos para las capacidades del aparato (`not_supported`) |
| 409 | `remote_start_disabled`, `door_open` o `busy` (ya hay una orden en curso para el aparato) |
| 503 | `provider_unavailable`, `token_expired`, `timeout` |

### API-004 · GET /api/casa/providers
- **Prioridad:** Must
- **Cubre:** RF-017
- **Auth:** sesión

Proveedores disponibles en esta instalación y estado de su conexión. Nunca devuelve credenciales (RN-009).

**Response 200**
```json
[{"provider": "home_connect", "label": "Home Connect", "auth": "oauth", "status": "ok",
  "expires_at": null, "devices": 2, "last_error": null},
 {"provider": "lg_thinq", "label": "LG ThinQ", "auth": "token", "status": null}]
```

**Errores**
| Código | Cuándo |
|---|---|
| 401 | Sin sesión válida |

### API-005 · POST /api/casa/providers/{provider}/connect
- **Prioridad:** Must
- **Cubre:** RF-017
- **Auth:** sesión

Para proveedores con token personal guarda el token cifrado, prueba la conexión y descubre aparatos. Para proveedores OAuth crea un `state` de un solo uso y devuelve la URL de autorización.

**Request (token)**
```json
{"token": "…", "country": "ES"}
```

**Response 200**
```json
{"status": "ok", "devices": 2}
```
o, para OAuth:
```json
{"authorize_url": "https://…"}
```

**Errores**
| Código | Cuándo |
|---|---|
| 400 | Token rechazado por el proveedor |
| 404 | Proveedor no disponible |

### API-006 · GET /api/casa/providers/{provider}/callback
- **Prioridad:** Must
- **Cubre:** RF-017
- **Auth:** pública, validada por `state` de un solo uso (`auth_states`, `purpose = casa:<provider>`)

Recibe el `code` OAuth, obtiene y cifra los tokens, descubre aparatos y redirige a la app (`/ajustes?conectado=<provider>`).

**Errores**
| Código | Cuándo |
|---|---|
| 400 | `state` inexistente, caducado o usado |
| 502 | El proveedor rechaza el intercambio del `code` |

### API-007 · DELETE /api/casa/providers/{provider}
- **Prioridad:** Should
- **Cubre:** RF-017
- **Auth:** sesión

Borra las credenciales y deshabilita sus aparatos.

**Errores**
| Código | Cuándo |
|---|---|
| 404 | No estaba conectado |

### API-008 · GET /api/casa/music/playlists
- **Prioridad:** Must
- **Estado:** descartado
- **Cubre:** RF-023
- **Auth:** sesión

> Descartado en 0.2.0: listas (`playlists`) y salidas (`outputs`) vienen en las capacidades del reproductor (API-002).

Listas favoritas del usuario y dispositivos de salida disponibles (para `play_context` y `transfer` en API-003).

**Response 200**
```json
{"playlists": [{"uri": "spotify:playlist:…", "name": "Cocinar", "image": "https://…"}],
 "outputs": [{"id": "…", "name": "Altavoz salón", "active": true, "volume": 35}]}
```

**Errores**
| Código | Cuándo |
|---|---|
| 503 | `provider_unavailable`, `token_expired` |

### API-009 · GET /api/casa/scenes
- **Prioridad:** Could
- **Cubre:** RF-025
- **Auth:** sesión

Lista de escenas con sus pasos.

### API-010 · PUT /api/casa/scenes/{id}
- **Prioridad:** Could
- **Cubre:** RF-025
- **Auth:** sesión

Crea (`id = new`) o edita una escena. Valida que cada paso sea una acción admitida por su aparato.

**Errores**
| Código | Cuándo |
|---|---|
| 400 | Paso con aparato inexistente o acción no admitida |

### API-011 · POST /api/casa/scenes/{id}/run
- **Prioridad:** Could
- **Cubre:** RF-025
- **Auth:** sesión

Ejecuta los pasos en orden con `source = escena`. Un paso fallido no detiene los demás (HU-016 CA-2).

**Response 200**
```json
{"results": [{"device_id": 5, "action": "power_off", "status": "enviando"},
             {"device_id": 7, "action": "pause_music", "status": "fallida", "error_code": "provider_unavailable"}]}
```

### API-012 · GET /api/casa/history
- **Prioridad:** Should
- **Cubre:** RF-026
- **Auth:** sesión

Últimas órdenes (`?limit=100`, máx. 100) con aparato, acción, origen, estado, `requested_at` y `confirmed_at`.

### API-013 · GET /api/cron/casa
- **Prioridad:** Should
- **Cubre:** RF-024
- **Auth:** `Authorization: Bearer <CRON_SECRET>`

Consulta solo los aparatos con `phase` en `en_marcha`, `pausado` o `programado` y `notify_finish = true`. Si alguno ha pasado a `terminado` y no se ha avisado, envía Web Push y marca `cycle_notified`. Pensado para un cron externo cada 5 min (Q-005). Debe terminar en menos de 10 s.

**Response 200**
```json
{"checked": 1, "notified": ["Lavadora"]}
```

**Errores**
| Código | Cuándo |
|---|---|
| 401 | Secreto ausente o incorrecto |

### Endpoints auxiliares de Casa (implementados en 0.2.0)

| Endpoint | Para qué |
|---|---|
| `GET /api/casa/status` | ¿Casa activa? (falta `CASA_ENCRYPTION_KEY` en Vercel) y proveedores disponibles |
| `GET /api/casa/running` | Aparatos en marcha según el último estado guardado (no consulta a los fabricantes) |
| `PATCH /api/casa/devices/{id}` | Renombrar un aparato o activar/desactivar su aviso de fin (`name`, `notify_finish`) |

`/api/health` incluye además `casa` (estado), `redirect_banco` y `pendiente_configurar`.

## Eventos y webhooks

- No hay webhooks entrantes en el MVP: los fabricantes ofrecen eventos (p. ej. flujos de eventos o suscripciones push), pero requieren conexiones persistentes o endpoints públicos que no encajan en Vercel gratis. Se revisará si un proveedor concreto ofrece webhooks sencillos (Q-005).
- Vuelta de Enable Banking: `/conexion/callback` en el frontend, que llama a `POST /api/eb/callback`. **Esta ruta no puede cambiar** sin actualizar el redirect registrado en Enable Banking.
