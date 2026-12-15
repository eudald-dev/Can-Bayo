---
doc: 08-plan
titulo: Plan de desarrollo
proyecto: App Vida · Casa y Gastos
version: 0.2.0
estado: borrador
actualizado: 2026-12-15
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
