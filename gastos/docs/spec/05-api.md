---
doc: 05-api
titulo: API
proyecto: App Vida · Casa y Gastos
version: 0.2.0
estado: borrador
actualizado: 2026-12-15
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
| `/api/dashboard` | `GET ""` (con `anterior`, `comercios`), `GET /mensual`, `GET /matriz`, `GET /categoria/{id}` | RF-009, RF-010 |
| `/api/budgets` | `GET /budgets`, `PUT /budgets/base`, `PUT /budgets/{category_id}` | RF-011 |
| `/api/push` | `GET /clave`, `POST /suscribir`, `POST /baja`, `POST /prueba` | RF-012 |
| `/api/cron` | `GET /sync` (Vercel cron) | RF-003 |
| Salud | `GET /api/health` | RNF-010 |

## Endpoints nuevos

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
