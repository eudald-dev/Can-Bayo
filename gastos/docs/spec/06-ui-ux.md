---
doc: 06-ui-ux
titulo: UI/UX
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# UI/UX

## Principios y sistema de diseño

- **Sistema de diseño v2 «Claro y calmado»** (dic 2026, el que está en el código): lienzo gris frío muy claro (o azul noche en oscuro), tarjetas blancas sin borde con sombra suave, tipografía **Inter** servida por la app, y color solo con significado: **azul** para acciones, **verde** para lo que entra, **rojo** para avisos y límites pasados, y el color de cada categoría para los datos. Cifras con `app-money` (euros grandes, céntimos pequeños). Tokens en `src/styles/tokens.css` y sistema global en `src/styles.scss`; nunca valores sueltos en componentes.
- **Gráficos** según la guía `dataviz`: barras ordenadas para comparar, líneas para evolución, un solo eje, leyenda cuando hay dos series o más y lectura exacta al tocar (equivale al tooltip). La proyección se dibuja discontinua.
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
  resumen --> dinero[UI-016 Mi dinero]
  resumen --> avisos[UI-017 Avisos]
  inicio --> ajustes[UI-009 Ajustes]
  ajustes --> avisos
  ajustes --> bancos[UI-008 Bancos e importar]
  ajustes --> panel[UI-014 Modo panel]
```

**Barra inferior (móvil):** Resumen · Pendientes · Movimientos · **Casa** · Ajustes. Mes a mes pasa a la barra lateral y a Ajustes → Control. En escritorio y tablet horizontal, barra lateral con Resumen, Pendientes, Movimientos, Mes a mes, Casa, Presupuestos, Bancos, Importar y Ajustes.

**Rutas:** las de Gastos no cambian (`/`, `/pendientes`, `/movimientos`, `/evolucion`, `/categoria/:id`, `/presupuestos`, `/importar`, `/conexion`, `/ajustes`). Nuevas: `/casa`, `/casa/:id` (ficha de cualquier aparato, también tele y música), `/casa/escenas` y `/panel` (pendientes); en 0.3.0, `/dinero` (UI-016) y `/avisos` (UI-017). **`/conexion/callback` se mantiene tal cual** (redirect registrado en Enable Banking).

**Cabecera (0.3.0):** campana de avisos con el número de no leídos (abre UI-017) junto al botón ↻, en móvil y en escritorio. «Mi dinero» entra en la barra lateral de escritorio; en el móvil se llega desde la tarjeta «Tu dinero» del Resumen.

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
**Cambios en 0.3.0 (RF-027, RF-028):**
- Arriba, tarjeta **«Tu dinero»** con el total de todas las cuentas (HU-018), la hora del saldo más antiguo y una fila por cuenta; tocarla abre UI-016.
- En la vista de un mes, **«Curva del mes»**: gasto acumulado día a día (línea sólida) frente a un mes normal (línea gris) y al mes anterior (línea fina), con hoy marcado y la previsión a fin de mes discontinua. Sustituye a la barra de ritmo. Tocar o pasar por la curva lee el día exacto.
- **Calendario del mes**: rejilla de lunes a domingo con la intensidad de un solo color según lo gastado cada día y el importe en cada celda; tocar un día abre una hoja con sus movimientos y su total.
- **Categorías frente a su media**: en cada fila, «+X € sobre tu media» o «−X € bajo tu media» (texto, no solo color).
- Las secciones entran escalonadas solo en la primera carga (`transform`/`opacity`, sin animar al refrescar).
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
**Cambio en 0.3.0 (RF-028):** encabeza Mes a mes un gráfico de **barras mensuales apiladas** por categoría (las 6 con más gasto en el periodo y «Resto» en gris), con leyenda, el total de cada mes y la media como regla; tocar una barra lee el mes y marca su columna en la tabla.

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

### UI-016 · Mi dinero
- **Prioridad:** Must
- **Cubre:** HU-018
- **Ruta:** `/dinero`
- **Roles:** Eu

**Propósito:** saber cuánto dinero hay en total y cómo evoluciona.

**Contenido:** cifra grande con el total (`app-money`) y la hora del saldo; una fila por cuenta (nombre o alias, banco, moneda, saldo en euros y en su moneda si no es euro, origen «Del banco · hace 2 h» o «Saldo escrito el 22/12 + movimientos»); gráfico de líneas con el total diario de los últimos 12 meses (mínimo y máximo rotulados, lectura exacta al tocar); previsión a fin de mes con y sin la nómina esperada.

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Abrir | Muestra total, cuentas, historia y previsión | API-015 |
| Editar cuenta | Hoja con alias, «Contar en el total» y saldo de referencia con su fecha | API-016 |
| Deslizar hacia abajo | Sincroniza y recalcula (saldos nuevos del banco) | existente (`/api/eb/sync`) |

**Validaciones:** saldo de referencia numérico (acepta coma decimal) y fecha no futura.
**Estados:** cuenta con movimientos sin importar desde hace más de 3 días y sin conexión → aviso «Faltan movimientos desde el 9 dic: importa el extracto»; saldo de banco de hace más de 24 h → hora en rojo; sin ninguna cuenta con saldo → «Escribe el saldo de tus cuentas para ver tu dinero».

### UI-017 · Avisos
- **Prioridad:** Should
- **Cubre:** HU-020, HU-006
- **Ruta:** `/avisos`
- **Roles:** Eu

**Propósito:** ver todos los avisos (aunque el push no llegara) y decidir cuáles recibir.

**Contenido:** pestañas «Recibidos» y «Ajustes». Recibidos: lista con icono del tipo, título, texto y hora; los no leídos marcados (punto azul y texto); al abrir la pantalla se marcan leídos; tocar uno abre su pantalla. Ajustes: activar los avisos en este dispositivo (lo que hoy está en Presupuestos), un interruptor por tipo con su umbral (dinero bajo, gasto grande), «Enviar aviso de prueba» (sin ningún móvil activado, queda en Recibidos) y ayuda para instalar la app en Android y iPhone. Se abre en Ajustes con `?tab=ajustes` (enlace desde Presupuestos).

**Acciones:**
| Acción | Resultado | Endpoint |
|---|---|---|
| Abrir Recibidos | Lista y marca leídos | API-018 |
| Cambiar un tipo o umbral | Se guarda al momento | API-019 |
| Activar en este dispositivo | Permiso del navegador y suscripción | existente (`/api/push/suscribir`) |

**Estados:** sin avisos («Aún no hay avisos»); push no disponible (motivo y cómo arreglarlo, como hoy en Presupuestos); permiso del navegador bloqueado.

### UI-018 · Pantalla de arranque
- **Prioridad:** Should
- **Cubre:** HU-021
- **Ruta:** — (en `index.html`, antes de Angular)
- **Roles:** todos

**Contenido:** fondo del tema (claro u oscuro, según el ajuste guardado o el sistema), icono de la app que se dibuja y se asienta (≈ 700 ms) y una barra fina de progreso indeterminado que solo aparece si la carga pasa de 0,8 s. Sin textos que cambien.
**Comportamiento:** se ve antes de cargar el JavaScript. Angular la retira con un fundido (≈ 250 ms) en cuanto la primera pantalla pinta datos de caché o del servidor. El Resumen avisa al pintar sus datos y cualquier otra pantalla al pintarse. Nunca se retira antes de que el icono acabe de dibujarse, y como mucho a los 4 s. Detrás de ella las entradas de la pantalla esperan y empiezan mientras se funde: el Resumen entra por secciones (UI-003) y su cifra principal cuenta. Con `prefers-reduced-motion`, icono fijo, sin barra y fundido instantáneo, en cuanto hay datos.

## Componentes compartidos

| Componente | Uso | Notas |
|---|---|---|
| `device-card` | Tarjeta de aparato en Casa, Inicio y panel | Variante `large` para el panel |
| `confirm-sheet` | Confirmación de órdenes físicas | Basado en el `dialog.sheet` existente |
| `hud-readout` | Lecturas tipo «En marcha · 42 min» | Usa `.hud` existente |
| `casa.store` | Estado de aparatos + sondeo con visibilidad | Mismo patrón SWR que `StoreService` |
| Existentes | `category-sheet`, `app-icon`, `app-money`, `month-chart`, `flow-chart`, `budget-meter`, `donut-chart`, `toast` | Sin cambios |
| `line-chart` | Curva del mes (UI-003) y evolución de Mi dinero (UI-016) | SVG propio, un eje, hasta 3 series con leyenda, lectura al tocar, proyección discontinua |
| `calendar-heatmap` | Calendario del mes (UI-003) | Un solo color con intensidad por gasto, importe en la celda, hoja con los movimientos del día |
| `stacked-bars` | Barras mensuales apiladas (UI-006) | 6 categorías + «Resto», separación de 2 px entre trozos, leyenda |
| `day-sheet` | Movimientos de un día | Basado en `dialog.sheet` |

## Textos y mensajes

- Tono directo y corto, en español: «Lavadora en marcha · quedan 42 min», «Inicio remoto desactivado: actívalo en la lavadora y vuelve a intentarlo».
- Confirmación de órdenes físicas: «Lavadora · Algodón 40 ° · 1 h 59 min · ¿Iniciar?» con botones «Iniciar» (ámbar) y «Cancelar».
- Errores con código estable (05-api) traducidos a un texto fijo por código.
