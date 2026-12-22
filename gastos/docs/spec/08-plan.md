---
doc: 08-plan
titulo: Plan de desarrollo
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# Plan de desarrollo

> **Para Claude Code:** la siguiente tarea es la primera con `Estado: pendiente` cuyas dependencias estén todas `hecha`. Al empezar, ponla `en curso`; al cumplir todos los criterios de hecho, márcalos `[x]` y ponla `hecha`. Lee antes cada ID de **Cubre**. Si algo de la spec no encaja, para y propone el cambio. Las tareas `bloqueada` esperan una respuesta del usuario (Q): no las empieces.

Estados de tarea: `pendiente` · `en curso` · `hecha` · `bloqueada` (indica por qué) · `descartada`.

## Fases

| Fase | Objetivo | Hito demostrable | Estado |
|---|---|---|---|
| F0 | Base: Gastos en producción y app instalable | Mis Gastos en Vercel con HTTPS, instalada en móvil y tablet, con pestaña Casa | en curso (código hecho; faltan pasos del usuario) |
| F1 | Casa con aparatos simulados | Toda la experiencia de Casa funcionando con el proveedor `fake` | hecha |
| F2 | Aparatos reales | Poner lavadora y lavavajillas, mando de la tele y música desde la app | bloqueada (Q-001, Q-003) |
| F3 | Extras | Avisos de fin, modo panel, historial, escenas, APK | pendiente |
| F4 | Mi dinero y Gastos 2.0 | Dinero total de Sabadell + Revolut en una cifra, informe visual del mes, avisos útiles en el móvil y arranque animado, desplegado en producción | en curso |

## F0 · Base

### T-001 · Mis Gastos v1 (implementado antes de esta spec)
- **Fase:** F0
- **Estado:** hecha
- **Cubre:** RF-001, RF-002, RF-003, RF-004, RF-005, RF-006, RF-007, RF-008, RF-009, RF-010, RF-011, RF-012
- **Depende de:** —

Funcionalidad existente de Mis Gastos documentada desde el código (`gastos/`, rama `claude/expense-tracking-app-27bjma`).

**Archivos / áreas:** `gastos/backend/app/*`, `gastos/frontend/src/app/*`.

**Criterios de hecho**
- [x] 56+ tests de backend en verde
- [x] Build del frontend sin errores
- [x] Funcionalidad descrita en RF-001 a RF-012

### T-002 · Sacar la web de Can Bayó del repositorio
- **Fase:** F0
- **Estado:** en curso
- **Cubre:** ADR-001, Q-002
- **Depende de:** —

Mover la web del restaurante (en la raíz: `index.html`, `fotos/`, `js/`, `fuentes/`, logos e icono) a su propio repositorio, conservando su historial, para que este repositorio quede solo para la app-vida. Mis Gastos no se mueve.

Hecho el 2026-12-15: repositorio local `Documents\can-bayo-web` clonado desde `main` (3 commits de la web) y commit «Sacar la web de Can Bayó a su propio repositorio (T-002)» en la rama de desarrollo. Queda lo que hace el usuario en GitHub y la comprobación de la app.

**Archivos / áreas:** raíz del repositorio, `CLAUDE.md` de la raíz (deja de describir dos proyectos), proyecto de Vercel de la web si lo hay.

**Criterios de hecho**
- [x] La web de Can Bayó está en su repositorio nuevo (`Documents\can-bayo-web`), con su historial
- [x] En este repositorio solo queda la app (`gastos/`) y su documentación
- [x] `CLAUDE.md` de la raíz actualizado
- [ ] `python gastos/arrancar.py`, tests y build siguen funcionando
- [ ] El usuario crea el repositorio `can-bayo-web` en GitHub y sube la web (`git remote add origin …` + `git push -u origin main`)
- [ ] Opcional: renombrar `Can-Bayo` a `app-vida` en GitHub y actualizar el remoto local

### T-003 · Mis Gastos en producción
- **Fase:** F0
- **Estado:** en curso
- **Cubre:** RF-002, RF-003, RNF-001, RNF-006, ADR-004
- **Depende de:** T-001

Completar el despliegue en Vercel con base de datos en Supabase siguiendo `PUESTA_EN_MARCHA.md`. Los pasos de cuentas y bancos los hace el usuario (credenciales, 2FA, claves).

**Archivos / áreas:** `vercel.json`, variables de entorno en Vercel, `migrate_to_postgres.py`, `config.py` (arranque en modo producción).

**Criterios de hecho**
- [ ] La app abre por HTTPS en el dominio de Vercel y pide contraseña
- [x] En producción la API no sirve datos sin `APP_PASSWORD` ni sin `DATABASE_URL` de Postgres, el cron no existe sin `CRON_SECRET` y `/api/health` lista lo que falta (tests en `test_despliegue.py`)
- [x] La vuelta del banco se deduce del dominio de Vercel (`VERCEL_PROJECT_PRODUCTION_URL`)
- [x] Guía paso a paso: `PUESTA_EN_MARCHA.md` → Fase 4B
- [ ] `DATABASE_URL` apunta a Supabase y los datos persisten entre despliegues
- [ ] El cron diario sincroniza (ver registro de `/api/cron/sync`)
- [ ] Redirect de Enable Banking Production apuntando a `https://<dominio>/conexion/callback`
- [ ] Límites vigentes de Vercel Hobby y Supabase Free revisados y anotados en ADR-004

### T-004 · Casa en la navegación principal
- **Fase:** F0
- **Estado:** hecha
- **Cubre:** RF-013, ADR-001
- **Depende de:** T-001

Pestaña Casa en la barra inferior (sustituye a Mes a mes, que sigue en la barra lateral y en Ajustes), Casa en la barra lateral, orden de transiciones y acceso directo «Casa» en el manifest. Las rutas de Gastos no cambian (cambio 0.2.0, ver RF-013).

**Archivos / áreas:** `frontend/src/app/app.ts`, `app.routes.ts`, `app.config.ts`, `public/manifest.webmanifest`.

**Criterios de hecho**
- [x] Las rutas de Gastos siguen igual y `/conexion/callback` no cambia
- [x] Un único `<router-outlet>` (convención existente)
- [x] Build sin errores ni avisos de tamaño

### T-005 · App instalable en móvil y tablet (PWA)
- **Fase:** F0
- **Estado:** en curso
- **Cubre:** RF-014, ADR-003
- **Depende de:** T-003

Completar el manifest (nombre «Casa y Gastos» o el que elija el usuario, iconos 192/512 y maskable, `display: standalone`, `start_url: /`, colores de la marca) y añadir «Instalar app» en Ajustes usando `beforeinstallprompt`.

**Archivos / áreas:** `frontend/public/manifest.webmanifest`, iconos, `index.html`, página de Ajustes.

**Criterios de hecho**
- [x] Manifest completo (iconos 192/512 y maskable, standalone, accesos directos) y botón «Instalar app» en Ajustes (`install.service.ts`)
- [ ] Instalada en el móvil y en la tablet desde Chrome, abre sin barra del navegador (tras T-003)
- [x] Al desplegar una versión nueva aparece «Versión nueva · Recargar» (existente)

## F1 · Casa con aparatos simulados

### T-006 · Modelo de datos de Casa y cifrado de credenciales
- **Fase:** F1
- **Estado:** hecha
- **Cubre:** RF-017, RNF-006, RN-009
- **Depende de:** T-001

Tablas `provider_connections`, `devices`, `device_commands`, `scenes` y columna `auth_states.purpose` (04-modelo-datos). Módulo `casa/crypto.py` con Fernet y `CASA_ENCRYPTION_KEY`.

**Archivos / áreas:** `backend/app/database.py` (o `casa/models.py`), `backend/app/casa/crypto.py`, `config.py`, `.env.example`, tests.

**Criterios de hecho**
- [x] Las tablas se crean al arrancar en SQLite y en Postgres
- [x] Test: credenciales guardadas no contienen el token en claro
- [x] Test: sin `CASA_ENCRYPTION_KEY` en producción, Casa se desactiva con un error claro en `/api/health` y `/api/casa/status`
- [x] `.env.example` documenta las variables nuevas

### T-007 · Capa de proveedores, proveedor simulado y API de aparatos
- **Fase:** F1
- **Estado:** hecha
- **Cubre:** RF-018, API-001, API-002, API-003, RN-005, RN-006, RN-007, RNF-004
- **Depende de:** T-006

Interfaz `Provider` y tipos normalizados (03-arquitectura), proveedor `fake` con lavadora, lavavajillas, tele y reproductor que avanzan de fase con el tiempo, servicio de órdenes (comprobación de inicio remoto, registro en `device_commands`, bloqueo `busy`) y router `/api/casa/devices`.

**Archivos / áreas:** `backend/app/casa/providers/base.py`, `providers/fake.py`, `casa/service.py`, `casa/router.py`, `main.py`, tests.

**Criterios de hecho**
- [x] Tests de RN-005 (inicio rechazado con `remote_start_disabled`), RN-007 (orden pasa a `no_confirmada` si el estado no cambia) y `busy`
- [x] Test: un proveedor que lanza errores no rompe API-001 (RNF-004)
- [x] El proveedor `fake` solo se registra con `CASA_FAKE=1`

### T-008 · Pantallas de Casa: lista y ficha de aparato
- **Fase:** F1
- **Estado:** hecha
- **Cubre:** UI-010, UI-011, HU-010, HU-011, HU-012
- **Depende de:** T-004, T-007

Página Casa con tarjetas de aparato y acción rápida, ficha de lavadora/lavavajillas con programas y opciones, hoja de confirmación (RN-006), «Enviando…» y confirmación (RN-007), sondeo cada 15 s solo con la pantalla visible (RNF-009). Contador de aparatos en marcha en la cabecera de Casa.

**Archivos / áreas:** `frontend/src/app/casa/*`, `home.ts`, `styles.scss` (solo si falta algún patrón global).

**Criterios de hecho**
- [x] Con `CASA_FAKE=1`, iniciar la lavadora simulada desde el móvil muestra la fase y el tiempo restante (comprobado con capturas a 390 px)
- [x] Con el inicio remoto desactivado en el simulador, «Iniciar» está desactivado con su explicación
- [x] Al ocultar la pestaña se detiene el sondeo (comprobado en la pestaña de red)
- [x] Build sin superar los presupuestos de tamaño

### T-009 · Conexiones de proveedores en Ajustes
- **Fase:** F1
- **Estado:** hecha
- **Cubre:** RF-017, API-004, API-005, API-007, UI-009
- **Depende de:** T-006, T-007

Gestión de conexiones: listar, conectar (sin credenciales o con token personal), desconectar y descubrimiento de aparatos. El OAuth (API-006, `state` en `auth_states` con `purpose`) se hace con el primer proveedor que lo necesite (T-010 o T-012).

**Archivos / áreas:** `backend/app/casa/router.py`, `casa/oauth.py`, página de Ajustes, tests.

**Criterios de hecho**
- [x] Test: API-004 nunca devuelve credenciales
- [x] Desconectar deshabilita los aparatos del proveedor

## F2 · Aparatos reales

### T-010 · Proveedor de lavadora y lavavajillas
- **Fase:** F2
- **Estado:** bloqueada (esperando Q-001)
- **Cubre:** RF-019, RF-020, RN-005, HU-011, HU-012, API-006
- **Depende de:** T-007, T-009

Proveedor de la marca (o marcas) de la lavadora y el lavavajillas confirmadas en Q-001, con su API oficial: descubrimiento, estado normalizado, programas disponibles por API, inicio, pausa y parada. Si ambos son de la misma plataforma (p. ej. Home Connect o LG ThinQ), un solo proveedor.

**Archivos / áreas:** `backend/app/casa/providers/<marca>.py`, fixtures grabadas sin datos personales, tests.

**Criterios de hecho**
- [ ] Iniciar un programa real desde el móvil con el inicio remoto activado en la máquina
- [ ] Sin inicio remoto, la app lo indica y no envía la orden
- [ ] Tests con respuestas grabadas (o simulador oficial) para estado, orden y token caducado
- [ ] Si la marca usa OAuth: callback API-006 con `state` de un solo uso (test: reutilizado o caducado → 400)

### T-011 · Proveedor y mando de la tele
- **Fase:** F2
- **Estado:** bloqueada (esperando Q-001 y Q-007)
- **Cubre:** RF-022, UI-012, HU-013
- **Depende de:** T-007, T-009

Proveedor de la tele según su marca y pantalla de mando.

**Archivos / áreas:** `backend/app/casa/providers/<marca_tv>.py`, `frontend/src/app/casa/tv.page.ts`, tests.

**Criterios de hecho**
- [ ] Volumen, silencio, entradas y apagado funcionan con la tele real
- [ ] El encendido funciona o la app explica por qué no (Q-007)

### T-012 · Música
- **Fase:** F2
- **Estado:** bloqueada (esperando Q-003)
- **Cubre:** RF-023, UI-013, HU-014, API-006
- **Depende de:** T-007, T-009

Proveedor de música (Spotify Web API con OAuth si se confirma Premium) y pantalla de Música: qué suena, controles, volumen, dispositivo de salida y listas favoritas.

**Archivos / áreas:** `backend/app/casa/providers/spotify.py`, `frontend/src/app/casa/music.page.ts`, tests.

**Criterios de hecho**
- [ ] Poner una lista en el altavoz de casa desde la tablet
- [ ] Pausa en menos de 2 s
- [ ] Comprobado que los endpoints de reproducción están disponibles en el modo desarrollo vigente de Spotify

## F3 · Extras

### T-013 · Aviso de fin de ciclo
- **Fase:** F3
- **Estado:** pendiente
- **Cubre:** RF-024, API-013, HU-015
- **Depende de:** T-010

Endpoint `/api/cron/casa` con `CRON_SECRET`, marca `cycle_notified` y envío Web Push. Configurar el cron externo cada 5 min solo si el usuario lo aprueba en Q-005.

**Archivos / áreas:** `backend/app/casa/cycles.py`, `routers/cron_router.py`, tests.

**Criterios de hecho**
- [ ] Test: un ciclo que termina genera un aviso y solo uno
- [ ] Test: sin secreto → 401
- [ ] El endpoint responde en menos de 10 s con aparatos reales

### T-014 · Modo panel de la tablet
- **Fase:** F3
- **Estado:** en curso
- **Cubre:** RF-016, UI-014, HU-009
- **Depende de:** T-008

Ruta `/panel` con Casa a pantalla completa, tarjetas grandes, reloj HUD, Screen Wake Lock y PIN local de 4 cifras para salir (Q-004, valor por defecto). En modo panel solo se ven `/panel` y `/casa`; para Gastos o Ajustes hay que salir con el PIN. Hecho el código (`panel.service.ts`, `pages/panel.ts`, Ajustes → Modo panel).

**Archivos / áreas:** `frontend/src/app/casa/panel.page.ts`, guard del modo panel, Ajustes.

**Criterios de hecho**
- [ ] En la tablet real, la pantalla no se apaga con el panel abierto (Screen Wake Lock implementado; falta probarlo allí)
- [x] Gastos y Ajustes no se abren en modo panel sin salir con el PIN (comprobado en navegador)
- [x] Objetivos táctiles de 64 px o más

### T-015 · Historial de órdenes
- **Fase:** F3
- **Estado:** hecha
- **Cubre:** RF-026, API-012, HU-017
- **Depende de:** T-007

Endpoint de historial, «Últimas órdenes» al final de Casa y recorte a las últimas 1.000 órdenes. La pestaña Historial completa va con las escenas (T-016).

**Archivos / áreas:** `casa/router.py`, `frontend/src/app/casa/scenes.page.ts`, tests.

**Criterios de hecho**
- [x] Límite de 100 en API-012 y recorte a 1.000 en `service._trim_history`
- [x] Cada orden muestra origen y tiempo hasta confirmación

### T-016 · Escenas
- **Fase:** F3
- **Estado:** pendiente
- **Cubre:** RF-025, API-009, API-010, API-011, UI-015, HU-016
- **Depende de:** T-015, T-010

Crear, editar, ordenar y lanzar escenas; atajos en Inicio y en el panel.

**Archivos / áreas:** `casa/router.py`, `casa/service.py`, `frontend/src/app/casa/scenes.page.ts`, tests.

**Criterios de hecho**
- [ ] Test: un paso fallido no detiene los demás
- [ ] Escena «Me voy» funcionando con aparatos reales

### T-017 · APK con Capacitor
- **Fase:** F3
- **Estado:** pendiente
- **Cubre:** RF-015, HU-008, ADR-003
- **Depende de:** T-005

Envolver el frontend con Capacitor apuntando a la API de producción y generar un APK firmado para instalar a mano.

**Archivos / áreas:** `frontend/capacitor.config.ts`, `frontend/android/` (generado), instrucciones en README.

**Criterios de hecho**
- [ ] APK instalado en la tablet y funcionando contra producción
- [ ] Login, Casa y Gastos funcionan igual que en la PWA
- [ ] Instrucciones para regenerar el APK en el README

### T-018 · Inicio diferido
- **Fase:** F3
- **Estado:** pendiente
- **Cubre:** RF-021
- **Depende de:** T-010

«Terminar a las…» en la ficha si el aparato lo admite por API.

**Archivos / áreas:** proveedor de la marca, `casa/device.page.ts`, tests.

**Criterios de hecho**
- [ ] El aparato real muestra el inicio programado
- [ ] La opción no aparece si el aparato no la admite

### T-019 · Exportación semanal de datos
- **Fase:** F3
- **Estado:** pendiente
- **Cubre:** RNF-005
- **Depende de:** T-003

Exportar los datos de producción (movimientos, categorías, reglas, presupuestos, configuración de Casa sin credenciales) a un archivo descargable desde Ajustes, y probar su restauración en local.

**Archivos / áreas:** `backend/app/routers/` (exportación), Ajustes, script de restauración.

**Criterios de hecho**
- [ ] Exportación descargable desde Ajustes
- [ ] Restauración probada en una base SQLite local
- [ ] La exportación no contiene credenciales ni tokens

## F4 · Mi dinero y Gastos 2.0

> Pedido por el usuario el 2026-12-22: mejor carga inicial con animación, visualización de gastos por mes mucho mejor, avisos en el móvil, cálculo por categoría y mes, y ver el dinero total unificando Sabadell y Revolut. Al terminar y probarlo todo, desplegar. Se hacen en este orden, una a una. Las comprobaciones con los datos reales de Revolut (T-020, T-022 y T-023) se cierran tras desplegar, en T-027: dependen de que la sincronización recupere la cuenta en euros.

### T-020 · Revolut completo: bolsillos con el mismo IBAN
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RN-012, RF-002, RF-003, RNF-012
- **Depende de:** T-001

Error encontrado: Revolut da el mismo IBAN a sus bolsillos (euros y florines) y `_merge_previous_account()` fusiona solo por IBAN, así que al registrar el bolsillo en florines borró la cuenta en euros: ningún movimiento de Revolut en euros ha llegado a la app. Se corrige la fusión (mismo IBAN **y** moneda, y solo entre conexiones distintas), las cuentas que falten de una sesión vigente se recuperan solas en cada sincronización (`GET /sessions/{id}` de Enable Banking, sin volver a autorizar) y se recupera la cuenta en euros en los datos reales, con copia de seguridad previa (`migrate_to_postgres.py --descargar`). Después se completa el historial de Revolut anterior al primer movimiento que da el banco con los del CSV ya clasificados en la base de datos local (aceptado por el usuario el 22/12): sin solapes ni duplicados y conservando categorías y estados.

**Archivos / áreas:** `backend/app/enablebanking.py`, `backend/app/sync.py`, `backend/tests/test_operacion.py`.

Código desplegado el 2026-12-22 (fusión por IBAN y moneda, recuperación en cada sincronización). Copia de Supabase descargada antes de tocar nada.

Cerrado el 2026-12-22, tras la primera sincronización con el código nuevo (solo recuentos): la sesión de Revolut recuperó la cuenta en euros (y un bolsillo en libras, a 0) con su saldo y 117 movimientos del banco desde el 24/09/2026. Con copia previa, se completó el historial anterior desde el CSV local: 639 movimientos del 09/12/2025 al 19/09/2026 (606 automáticos, 27 pendientes, 6 asignados a mano), sin solapes con los del banco, sin `external_id` repetidos, todos con `amount_eur` y ninguno clasificado sin categoría. Una segunda pasada no inserta nada. Las categorías locales sin el mismo nombre van a la equivalente del mismo tipo (Traspasos entre cuentas → Entre mis cuentas, Bizum recibidos → Bizum y reembolsos, Cafés y panadería → Restaurantes y bares, Ocio y fiesta → Fiestas, Combustible → Transporte).

**Criterios de hecho**
- [x] Test: dos bolsillos con el mismo IBAN en una misma sesión quedan como dos cuentas
- [x] Test: al reconectar, mismo IBAN y moneda se fusionan; distinta moneda no
- [x] Test: una cuenta de la sesión que falta en la base de datos se recupera en la siguiente sincronización
- [x] Copia de seguridad de Supabase descargada antes de tocar los datos reales
- [x] La cuenta de Revolut en euros aparece con sus movimientos y su saldo (comprobado solo con recuentos)
- [x] Historial anterior completado desde el CSV sin solapes ni duplicados (comprobado solo con recuentos)

### T-021 · Todo en euros
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RN-010, RNF-012, RF-027
- **Depende de:** T-001

Tabla `fx_rates` con los cambios del BCE, columna `transactions.amount_eur` (al guardar cada movimiento y relleno de los antiguos) y todas las sumas de `stats.py` y `budgets.py` en euros. Los saldos en otra moneda se convierten igual.

**Archivos / áreas:** `backend/app/fx.py` (nuevo), `database.py`, `enablebanking.py`, `routers/import_router.py`, `stats.py`, `budgets.py`, `tests/test_fx.py`.

Hecho el 2026-12-22: `app/fx.py` (ficheros públicos del BCE: 90 días o histórico completo, una descarga al día por moneda como mucho), `fx_rates`, `transactions.amount_eur` (al guardar, tras cada sincronización y, los de euros, al arrancar) y `eur_of()` en todas las sumas. Comprobado con el histórico real del BCE: 2.560 HUF del 19/12/2025 son 6,62 €.

**Criterios de hecho**
- [x] Test: un movimiento en florines se suma convertido con el cambio de su fecha (o el último anterior)
- [x] Test: sin cambio disponible, el movimiento queda fuera de las sumas y se cuenta como «sin cambio»
- [x] Test de coherencia con una cuenta en florines: ninguna suma usa el importe sin convertir
- [x] El acceso al BCE solo descarga ficheros públicos (no envía datos del usuario)

### T-022 · Mi dinero: saldo total unificado
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RF-027, RN-011, HU-018, UI-016, UI-003, API-015, API-016
- **Depende de:** T-020, T-021

Campos nuevos de `accounts` (04-modelo-datos), cálculo del saldo de cada cuenta y del total (RN-011), evolución diaria de 12 meses y previsión a fin de mes con la nómina esperada (importe y día habituales según los últimos meses). Tarjeta «Tu dinero» en el Resumen y pantalla Mi dinero con su gráfico de líneas.

**Archivos / áreas:** `backend/app/dinero.py` (nuevo), `routers/dinero_router.py` (nuevo), `database.py`, `enablebanking.py` (`balance_at`), `schemas.py`, `frontend/src/app/pages/dinero.ts` (nuevo), `line-chart.ts` (nuevo), `pages/dashboard.ts`, `api.service.ts`, `models.ts`, `app.routes.ts`, `app.ts`.

Código hecho el 2026-12-22 (`dinero.py`, `/api/dinero`, `line-chart.ts`, `pages/dinero.ts`, tarjeta en el Resumen); falta comprobar el total con los saldos reales cuando se recupere Revolut en producción (T-020).

Comprobado el 2026-12-22 tras sincronizar: «Tu dinero» (`dinero.totals`) es exactamente la suma de los saldos de Sabadell y Revolut en euros que da el banco; los bolsillos en florines y libras están a 0.

**Criterios de hecho**
- [x] Tests de RN-011: saldo del banco, saldo de referencia más movimientos posteriores, cuenta excluida, bolsillo en otra moneda, evolución hacia atrás y previsión
- [x] Tras sincronizar, «Tu dinero» es la suma de los saldos de Sabadell y Revolut que da el banco (HU-018 CA-1)
- [x] Mi dinero comprobada con capturas a 390 px en claro y oscuro
- [x] Build sin superar los presupuestos de tamaño

### T-023 · Cifras por categoría y mes, revisadas
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RNF-012, RN-003, RF-009, RF-010
- **Depende de:** T-020, T-021

Tests de coherencia entre `/api/dashboard`, `/dashboard/mensual`, `/dashboard/matriz`, `/dashboard/categoria/{id}`, `/budgets` y `/dashboard/mes`; un cargo «en curso» y su confirmación cuentan una vez; recargas de Revolut desde Sabadell reconocidas como traspaso en los dos lados con los textos de Enable Banking; auditoría de los datos reales (solo recuentos y totales).

**Archivos / áreas:** `backend/app/stats.py`, `categorization.py` (reglas de traspaso para los textos de Enable Banking), `enablebanking.py`, `tests/test_coherencia.py` (nuevo).

Hecho el 2026-12-22: la auditoría (copia local de producción, solo recuentos) encontró 12 ingresos guardados como «Entre mis cuentas»: el banco pone al receptor (tú) como contraparte de lo que entra y `is_own_transfer` lo tomaba por un traspaso. Corregido en los dos sitios (`_map_transaction`: la contraparte de un ingreso es quien paga; `is_own_transfer`: en un ingreso tu nombre solo cuenta si va en el concepto) y, con el catálogo `2026-12-22`, se reclasifican solos al arrancar (simulado sobre la copia: 12 cambios, ninguno de lo asignado a mano). Las reglas se cargan una vez por lote (`classification_context`). Recargas: en Sabadell, todas como traspaso; en Revolut, los textos de Enable Banking del bolsillo en florines («Exchanged to/from») ya lo son y «Top-Up» está en el catálogo. Quedan para T-027: ver los textos reales de la cuenta en euros cuando se recupere y decidir con Eu 4 recargas a Revolut que asignó a mano a otras categorías (contarían doble cuando lleguen los movimientos de Revolut).

Cerrado el 2026-12-22 con los datos reales de la cuenta en euros (solo recuentos): en Sabadell, los 384 movimientos que mencionan Revolut son traspaso (las 4 recargas asignadas a mano pasaron a «Entre mis cuentas» con el visto bueno de Eu); en Revolut, las entradas de esas recargas y los 25 textos de recarga del banco son traspaso. Los 14 «Payment from» de otras personas van a «Bizum y reembolsos» (ninguno lleva tu nombre). Sin anomalías pendientes.

**Criterios de hecho**
- [x] Test: para cada mes, la suma por categorías coincide con el total del mes en todos los endpoints (`/dashboard/mes` se añade al test en T-024)
- [x] Test: un cargo en curso y su confirmación cuentan una sola vez
- [x] Recargas Sabadell → Revolut como traspaso en los dos lados (textos reales de Enable Banking)
- [x] Auditoría de los datos reales sin anomalías pendientes, anotada solo con recuentos

### T-024 · Informe visual del mes
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RF-028, HU-019, UI-003, UI-006, API-017
- **Depende de:** T-023

Endpoint del informe del mes y, en el frontend, curva del mes, calendario con hoja del día, categorías frente a su media y barras mensuales apiladas en Mes a mes.

**Archivos / áreas:** `backend/app/routers/dashboard.py` (`/mes`), `stats.py`, `frontend/src/app/line-chart.ts`, `calendar-heatmap.ts`, `stacked-bars.ts`, `day-sheet.ts` (nuevos), `pages/dashboard.ts`, `pages/evolucion.ts`.

Hecho el 2026-12-22: `stats.month_report` (una consulta para los 6 meses anteriores; curvas de gasto e ingreso con `cumulative_flows`), `GET /api/dashboard/mes`, curva del mes en la tarjeta del gasto (sustituye a la barra de ritmo; la previsión sigue la forma de un mes normal desde hoy), calendario «Día a día» con hoja del día, «+X € sobre tu media» en cada categoría y barras apiladas al frente de Mes a mes (12 meses por defecto). El informe del mes, Mi dinero y los límites se guardan en la caché persistente para pintar al instante. Revisado contra los antipatrones de `dataviz`: un eje, colores por categoría (no por puesto), 6 + «Resto», 2 px entre trozos, leyenda con 2 series o más y cifras también en la tabla.

**Criterios de hecho**
- [x] Test de API-017: días, acumulados (mes, anterior y normal) y categorías frente a su media
- [x] `/dashboard/mes` añadido al test de coherencia (RNF-012)
- [x] Curva, calendario con hoja del día y categorías frente a su media en el Resumen; barras apiladas en Mes a mes
- [x] Gráficos revisados contra los antipatrones de la guía `dataviz` y comprobados con capturas a 390 px en claro y oscuro
- [x] Build sin superar los presupuestos de tamaño

### T-025 · Avisos útiles en el móvil
- **Fase:** F4
- **Estado:** en curso
- **Cubre:** RF-029, RF-012, RN-013, HU-020, UI-017, API-018, API-019, API-020
- **Depende de:** T-022

Tipos de aviso nuevos con preferencias, centro de avisos con campana en la cabecera, segundo cron diario (tarde) y avisos de presupuesto guardados también en el centro. Los ajustes de avisos pasan de Presupuestos a la pantalla Avisos.

**Archivos / áreas:** `backend/app/avisos.py` (nuevo), `routers/avisos_router.py` (nuevo), `routers/cron_router.py` (`/tarde`), `budgets.py`, `routers/budgets_router.py` (prueba), `dinero.py` (`totals`), `database.py`, `gastos/vercel.json`, `frontend/src/app/pages/avisos.ts` (nuevo), `avisos.service.ts` (nuevo), `app.ts`, `pages/presupuestos.ts`.

Código hecho el 2026-12-22: centro de avisos (`notifications`, único por hecho, últimos 200), preferencias, revisiones en los dos cron (lo nuevo se repasa desde una marca, así que también cuenta lo que trae una sincronización manual), avisos de límites en el centro, campana con no leídos en la cabecera (y «Avisos» en la barra lateral) y pantalla Avisos con Recibidos y Ajustes. Falta probar el aviso de prueba en el móvil de Eu tras desplegar.

**Criterios de hecho**
- [x] Tests: cada tipo se envía una sola vez por hecho, respeta las preferencias y queda en el centro aunque no haya dispositivos
- [x] Test: `/api/cron/tarde` exige el secreto
- [x] Campana con no leídos y pantalla Avisos comprobadas a 390 px
- [ ] Aviso de prueba recibido en el móvil tras desplegar

### T-026 · Arranque con animación
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RF-030, RNF-003, HU-021, UI-018
- **Depende de:** T-001

Pantalla de arranque en `index.html` (HTML y CSS en línea) que Angular retira al pintar datos; entrada escalonada del Resumen solo en la primera carga; peticiones del Resumen en paralelo.

**Archivos / áreas:** `frontend/src/index.html`, `splash.ts` (nuevo), `app.ts`, `pages/dashboard.ts`, `money.ts`, `styles.scss`. `store.service.ts` no ha hecho falta: la caché persistente ya guardaba lo que pinta el Resumen, y sus siete peticiones ya salían a la vez en `load()`.

Hecho el 2026-12-22. El icono se dibuja solo con `transform` y `opacity`, así que va por la GPU y no se para mientras el navegador carga el JavaScript. Mientras se ve el arranque, las entradas esperan en su primer fotograma (clase `boot` en `<html>`). Al retirarse, el Resumen entra por secciones (clase `first`, solo esa vez), las barras crecen y la cifra principal cuenta.

Tiempos medidos con Playwright sobre la versión compilada, servida por el backend local con una copia de los datos, a 390 px:

| Escenario | Arranque visible (FCP) | Datos pintados | Se retira |
|---|---|---|---|
| Primera vez, sin caché | 44 ms | 225 ms | 712 ms |
| App instalada (service worker y caché) | 88 ms | 112 ms | 711 ms |
| App instalada, 4G lento y CPU ×4 | 432 ms | 674 ms | 951 ms |
| Primera vez, 4G lento y CPU ×4 | 804 ms | 3,4 s | 3,4 s |
| Reducir movimiento, app instalada | 28 ms | 114 ms | 114 ms, sin animación |

- «Se retira» es el inicio del fundido de 250 ms. Antes de los ~700 ms se espera a que el icono acabe de dibujarse.
- En los cinco escenarios las entradas del Resumen están en 0 ms cuando se retira: no se gastan detrás.
- Con el JavaScript bloqueado se retira sola a los 4,0 s.
- Abriendo directamente Movimientos, Avisos, Mi dinero, Mes a mes o el login también se retira (≈ 715 ms), sin errores en la consola.
- El caso «primera vez con 4G» lo frena el backend local, que no comprime: baja 411 kB de JavaScript en vez de los ~119 kB comprimidos que sirve Vercel.

**Criterios de hecho**
- [x] La pantalla de arranque se ve antes de cargar el JavaScript y se retira al pintar datos o a los 4 s
- [x] Con «reducir movimiento» no hay animación
- [x] Tiempos medidos con Playwright en la versión compilada y anotados en esta tarea

### T-027 · Pruebas completas y despliegue
- **Fase:** F4
- **Estado:** hecha
- **Cubre:** RNF-011, RNF-012, RNF-006, RF-014
- **Depende de:** T-020, T-021, T-022, T-023, T-024, T-025, T-026

Tests, build, recorrido de extremo a extremo con Playwright contra una copia local de los datos (nunca contra producción), `npx vercel --prod` desde `gastos/`, comprobación de `/api/health` y de los dos cron.

**Archivos / áreas:** todo el proyecto; `gastos/vercel.json`; Vercel.

Desplegado el 2026-12-22:
- **Antes de desplegar.** Pasan los 124 tests del backend y el build sale sin avisos. Recorrido con Playwright a 390 y a 1280 px sobre la copia local, sin errores en la consola: Resumen (también la hoja de un día y el mes anterior), Mi dinero, Mes a mes y Avisos (Recibidos y Ajustes).
- **Producción después del despliegue.** `/api/health` responde `ok` con `pendiente_configurar` vacío, y `vercel crons ls` muestra `/api/cron/sync` (05:00 UTC) y `/api/cron/tarde` (17:00 UTC).
- **Lo que hizo el arranque en la base de datos.** Creó `notifications` y `fx_rates` y rellenó `amount_eur` de todos los movimientos en euros. Los 3 del bolsillo en florines se rellenan en la siguiente sincronización. Aplicó la reclasificación de T-023 (`catalogo` = 2026-12-22).
- **Lo que falta.** La cuenta de Revolut en euros aún no está, porque no ha habido ninguna sincronización desde el arreglo de T-020. El historial del CSV se completará después con un script probado sobre una copia: 639 movimientos en la prueba, sin solapes, sin duplicados y sin repetir nada si se ejecuta dos veces.
- **La app del móvil abría un despliegue antiguo.** Estaba instalada desde la URL fija de un despliegue de hace 7 días, y cada despliegue de Vercel sigue vivo en la suya. Esa versión sincronizó sin el arreglo de T-020 y, al arrancar, volvió a poner su catálogo (`2026-12-15`), con lo que deshizo T-023. Lo asignado a mano no cambió: mismos recuentos por categoría que la copia previa. Con el visto bueno de Eu se borraron los 10 despliegues antiguos y la app se instala desde la dirección de producción. Al arrancar de nuevo, el código actual volvió a poner `2026-12-22`. Además, `upgrade_catalog` ya no retrocede: solo trabaja si la versión guardada es una fecha anterior a la del código (`test_catalogo_nunca_retrocede`, 03-arquitectura · Entornos y despliegue).
- **Las 4 recargas a Revolut asignadas a mano** a otras categorías pasaron a «Entre mis cuentas» con el visto bueno de Eu, con copia previa de producción. Se quedan como asignadas a mano.
- **Cerrado el 2026-12-22.** La primera sincronización desde la app nueva recuperó Revolut en euros y se completó su historial (T-020); «Tu dinero» cuadra con el banco (T-022) y las recargas son traspaso en los dos lados (T-023). La contraseña de acceso se cambió en Vercel (variable secreta) y se volvió a desplegar; quedan solo el despliegue actual y el anterior. De T-025 queda la prueba del aviso en el móvil, que hace Eu.

**Criterios de hecho**
- [x] Todos los tests de backend en verde y build sin errores ni avisos
- [x] Recorrido con Playwright por Resumen, Mi dinero, Mes a mes y Avisos sobre una copia local de los datos
- [x] Desplegado con `npx vercel --prod` y `/api/health` sin nada pendiente de configurar
- [x] Los dos cron diarios aparecen en Vercel
- [x] Tras sincronizar en producción (solo recuentos): cuenta de Revolut en euros recuperada, historial completado, recargas como traspaso en los dos lados y «Tu dinero» igual a los saldos del banco (cierra T-020, T-022 y T-023)
- [x] Spec validada y CHANGELOG 0.3.0 cerrado
