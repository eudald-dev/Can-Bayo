---
doc: 06-ui-ux
titulo: UI/UX
proyecto: App Vida · Casa y Gastos
version: 0.2.0
estado: borrador
actualizado: 2026-12-15
---

# UI/UX

## Principios y sistema de diseño

- **Se mantiene el sistema de Mis Gastos** (`gastos/CLAUDE.md`, sección Diseño): marca de Eu «Precisión cinemática», grafito/papel según el sistema, Mona Sans + Geist Mono, lecturas HUD en mono, **un solo acento ámbar** para lo que pide acción, sin degradados, sombras ni emojis decorativos. Tokens en `src/styles/tokens.css` (no se editan) y sistema global en `src/styles.scss`.
- Mobile-first; la tablet usa el mismo diseño con más columnas (horizontal) y el **modo panel** (UI-014) con objetivos táctiles de 64 px o más.
- Casa sigue el mismo lenguaje: cada aparato es una `.card` con una lectura HUD («En marcha · quedan 42 min») y una acción principal.
- Estados siempre con icono + texto (RNF-008). Las órdenes muestran «Enviando…» y luego el resultado real (RN-007).

## Mapa de navegación

```mermaid
flowchart TD
  login[UI-001 Login] --> inicio[UI-002 Inicio]
  inicio --> casa[UI-010 Casa]
  inicio --> resumen[UI-003 Gastos · Resumen]
  casa --> ficha[UI-011 Lavadora / lavavajillas]
  casa --> tele[UI-012 Tele]
  casa --> musica[UI-013 Música]
  casa --> escenas[UI-015 Escenas e historial]
  resumen --> pend[UI-004 Pendientes]
  resumen --> movs[UI-005 Movimientos]
  resumen --> mes[UI-006 Mes a mes y categoría]
  resumen --> pres[UI-007 Presupuestos]
  inicio --> ajustes[UI-009 Ajustes]
  ajustes --> bancos[UI-008 Bancos e importar]
  ajustes --> panel[UI-014 Modo panel]
```

**Barra inferior (móvil):** Resumen · Pendientes · Movimientos · **Casa** · Ajustes. Mes a mes pasa a la barra lateral y a Ajustes → Control. En escritorio y tablet horizontal, barra lateral con Resumen, Pendientes, Movimientos, Mes a mes, Casa, Presupuestos, Bancos, Importar y Ajustes.

**Rutas:** las de Gastos no cambian (`/`, `/pendientes`, `/movimientos`, `/evolucion`, `/categoria/:id`, `/presupuestos`, `/importar`, `/conexion`, `/ajustes`). Nuevas: `/casa`, `/casa/:id` (ficha de cualquier aparato, también tele y música), `/casa/escenas` y `/panel` (pendientes). **`/conexion/callback` se mantiene tal cual** (redirect registrado en Enable Banking).

## Pantallas

### Pantallas existentes (Gastos y núcleo)

Ya implementadas; se documentan para trazabilidad. Detalle de diseño en `gastos/CLAUDE.md`.

### UI-001 · Login
- **Prioridad:** Must
- **Cubre:** HU-001
- **Ruta:** `/login`
- **Roles:** sin sesión

**Propósito:** entrar con la contraseña. Tarjeta `.scene` en grafito.
**Estados:** error de contraseña; demasiados intentos (mensaje de espera).

### UI-003 · Gastos · Resumen
- **Prioridad:** Must
- **Cubre:** HU-005
- **Ruta:** `/gastos` (hoy `/`)
- **Roles:** Eu

**Contenido:** cifra del periodo, ritmo del mes, límites, en qué se va (barras ordenadas con comparación), dónde más, de dónde entra, gráfico de 6 meses.
**Estados:** caché instantánea + refresco; vacío («Sin movimientos este mes»); deslizar para sincronizar.

### UI-004 · Gastos · Pendientes
- **Prioridad:** Must
- **Cubre:** HU-004
- **Ruta:** `/gastos/pendientes`
- **Roles:** Eu

**Contenido:** cola «Revisión · 03 / 15», atajos con las 3 categorías más usadas, «Otra…» abre la hoja de categorías, «Deshacer» 5 s.
**Estados:** vacío («Todo revisado»).

### UI-005 · Gastos · Movimientos
- **Prioridad:** Must
- **Cubre:** HU-004
- **Ruta:** `/gastos/movimientos`
- **Roles:** Eu

**Contenido:** lista con búsqueda (espera 120 ms) y pintado por tramos de 60; cambio de categoría con la hoja y «Cambiar también los otros N».

### UI-006 · Gastos · Mes a mes y detalle de categoría
- **Prioridad:** Should
- **Cubre:** HU-005
- **Ruta:** `/gastos/evolucion`, `/gastos/categoria/:id`
- **Roles:** Eu

**Contenido:** gráfico por categoría o tabla categoría × mes con totales; detalle con entra/sale/neto, 12 meses, comercios con botón «Mover», límite.

### UI-007 · Gastos · Presupuestos
- **Prioridad:** Should
- **Cubre:** HU-006
- **Ruta:** `/gastos/presupuestos`
- **Roles:** Eu

**Contenido:** límite por categoría (€ o %), base del %, medidor de límite, activación de avisos.

### UI-008 · Bancos e importar
- **Prioridad:** Must
- **Cubre:** HU-002, HU-003
- **Ruta:** `/ajustes/bancos` (hoy `/conexion`), `/gastos/importar`, `/conexion/callback`
- **Roles:** Eu

**Contenido:** bancos conectados, permisos con caducidad, conectar banco (España / todos los países), importar CSV/XLS por cuenta.
**Estados:** permiso a punto de caducar; vuelta del banco con éxito o error.

### Pantallas nuevas

### UI-002 · Inicio
- **Prioridad:** Must
- **Estado:** descartado
- **Cubre:** HU-007
- **Ruta:** —
- **Roles:** Eu

> Descartada en 0.2.0 (ver RF-013): el Resumen sigue siendo la primera pantalla y Casa tiene pestaña propia.

**Propósito:** llegar a la casa o a los gastos en un toque y ver lo importante sin entrar.

**Contenido:**
- Tarjeta **Casa**: aparatos en marcha con fase y tiempo restante («Lavadora · quedan 42 min»), aviso si algún proveedor está sin conexión, y hasta 4 atajos (escenas o aparatos fijados).
- Tarjeta **Gastos**: gasto del mes, ritmo («+8 % sobre lo habitual a día 15»), pendientes por revisar (en ámbar si hay) y hora de la última sincronización.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Tocar tarjeta Casa | Abre UI-010 | API-014 |
| Tocar tarjeta Gastos | Abre UI-003 | API-014 |
| Tocar pendientes | Abre UI-004 | — |

**Estados:**
- Carga: datos de caché al instante (SWR) y refresco en segundo plano.
- Vacío: sin aparatos conectados → «Conecta tus aparatos» (lleva a Ajustes).
- Error: sin red → último estado con su antigüedad («hace 3 h»).

### UI-009 · Ajustes
- **Prioridad:** Must
- **Cubre:** HU-007, HU-009, HU-010
- **Ruta:** `/ajustes`
- **Roles:** Eu

**Contenido:** tema, avisos push, **Instalar app** (si el navegador lo permite), **Conexiones de Casa** (lista de proveedores con estado, conectar con token u OAuth, desconectar), **Bancos** (UI-008), **Modo panel** (activar en este dispositivo, PIN), cerrar sesión.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Conectar proveedor con token | Pide el token y la región, prueba y muestra aparatos encontrados | API-005 |
| Conectar proveedor OAuth | Abre la autorización del proveedor; vuelve con «Conectado» | API-005, API-006 |
| Desconectar | Confirma y borra la conexión | API-007 |
| Ver estado | Lista con estado y último error | API-004 |

**Validaciones:** token no vacío; región obligatoria donde aplique.
**Estados:** conexión caducada en ámbar con «Reconectar»; error del proveedor con su mensaje.

### UI-010 · Casa
- **Prioridad:** Must
- **Cubre:** HU-010, HU-011, HU-012
- **Ruta:** `/casa`
- **Roles:** Eu, panel

**Propósito:** ver todos los aparatos y actuar rápido.

**Contenido:** una tarjeta por aparato (orden configurable): icono del tipo, nombre, lectura HUD con fase y tiempo restante, indicador de inicio remoto permitido, y una acción principal según tipo y estado (Iniciar… / Pausar / Apagar tele / Play-Pausa). Fila de escenas arriba si existen.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Abrir | Muestra último estado y consulta con `refresh=1` | API-001 |
| Tocar aparato | Abre su ficha (UI-011, UI-012 o UI-013) | API-002 |
| Acción rápida | Envía la orden (con confirmación si RN-006) | API-003 |

**Estados:**
- Carga: último estado guardado al instante, con «Actualizando…».
- Vacío: «Aún no hay aparatos · Conectar» (a UI-009).
- Error: aparatos de un proveedor caído con «Sin conexión · hace 20 min · Reconectar»; el resto funciona (RNF-004).
- Sondeo cada 15 s solo con la pantalla visible (RNF-009).

### UI-011 · Ficha de lavadora o lavavajillas
- **Prioridad:** Must
- **Cubre:** HU-011, HU-012
- **Ruta:** `/casa/:id`
- **Roles:** Eu, panel

**Contenido:** estado grande (fase, programa, tiempo restante, puerta, inicio remoto), selector de programa y opciones según capacidades, «Terminar a las…» si el aparato lo admite, botones según estado (Iniciar / Pausar / Reanudar / Detener), aviso de fin activable.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Elegir programa y opciones | Actualiza el resumen y la duración estimada | API-002 |
| Iniciar | Hoja de confirmación (RN-006) → «Enviando…» → estado confirmado | API-003 |
| Detener | Confirmación → orden | API-003 |

**Validaciones:** «Iniciar» desactivado si `remote_start_allowed` es falso o la puerta está abierta, con el texto de cómo activarlo en la máquina (RN-005).
**Estados:** orden no confirmada (RN-007); aparato sin conexión; programa no disponible por API (se oculta).

### UI-012 · Tele
- **Prioridad:** Must
- **Cubre:** HU-013
- **Ruta:** `/casa/:id` (tipo `tv`)
- **Roles:** Eu, panel

**Contenido:** mando: encendido/apagado, volumen −/+ y silencio, canal −/+, lista de entradas y apps disponibles.
**Estados:** tele apagada sin encendido remoto → mensaje explicativo (Q-007); sin conexión.

### UI-013 · Música
- **Prioridad:** Must
- **Cubre:** HU-014
- **Ruta:** `/casa/:id` (tipo `player`)
- **Roles:** Eu, panel

**Contenido:** qué suena (portada, título, artista, dispositivo), controles (anterior, play/pausa, siguiente), volumen, selector de dispositivo de salida, listas favoritas.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Tocar lista | Suena en el dispositivo elegido | API-003 (listas y salidas en las capacidades de API-002) |
| Cambiar dispositivo | Pasa la reproducción | API-003 |

**Estados:** sin dispositivos activos («Abre Spotify en un altavoz o en el móvil para que aparezca»); cuenta sin Premium (Q-003); sin conexión.

### UI-014 · Modo panel
- **Prioridad:** Should
- **Cubre:** HU-009
- **Ruta:** `/panel`
- **Roles:** panel

**Contenido:** Casa a pantalla completa en rejilla de tarjetas grandes (2-3 columnas en horizontal), escenas, reloj y fecha en HUD. Sin barra de navegación. Botón discreto «Salir» que pide PIN.
**Estados:** pantalla siempre encendida (Screen Wake Lock) mientras está visible; si el navegador no lo permite, aviso en Ajustes.

### UI-015 · Escenas e historial
- **Prioridad:** Could
- **Cubre:** HU-016, HU-017
- **Ruta:** `/casa/escenas`
- **Roles:** Eu

**Contenido:** lista de escenas (crear, editar pasos eligiendo aparato y acción, ordenar, lanzar) y pestaña Historial con las últimas 100 órdenes y su resultado. Mientras tanto, las 5 últimas órdenes se ven al final de UI-010.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Lanzar escena | Resultado por paso | API-011 |
| Guardar escena | Valida y guarda | API-009, API-010 |
| Ver historial | Lista de órdenes | API-012 |

## Componentes compartidos

| Componente | Uso | Notas |
|---|---|---|
| `device-card` | Tarjeta de aparato en Casa, Inicio y panel | Variante `large` para el panel |
| `confirm-sheet` | Confirmación de órdenes físicas | Basado en el `dialog.sheet` existente |
| `hud-readout` | Lecturas tipo «En marcha · 42 min» | Usa `.hud` existente |
| `casa.store` | Estado de aparatos + sondeo con visibilidad | Mismo patrón SWR que `StoreService` |
| Existentes | `category-sheet`, `app-icon`, `app-money`, `month-chart`, `flow-chart`, `budget-meter`, `toast` | Sin cambios |

## Textos y mensajes

- Tono directo y corto, en español: «Lavadora en marcha · quedan 42 min», «Inicio remoto desactivado: actívalo en la lavadora y vuelve a intentarlo».
- Confirmación de órdenes físicas: «Lavadora · Algodón 40 ° · 1 h 59 min · ¿Iniciar?» con botones «Iniciar» (ámbar) y «Cancelar».
- Errores con código estable (05-api) traducidos a un texto fijo por código.
