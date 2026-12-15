---
doc: 00-vision
titulo: Visión y alcance
proyecto: App Vida · Casa y Gastos
version: 0.1.2
estado: borrador
actualizado: 2026-12-15
---

# Visión y alcance

## Resumen

Una sola app personal, instalada en el móvil y en una tablet de casa, para **controlar la casa** (lavadora, lavavajillas, tele y música) y **los gastos** (la app «Mis Gastos», que ya existe). Es el primer paso de la app-vida: varios módulos de la vida diaria bajo un mismo acceso.

## Problema

- Cada aparato tiene su app (una por marca) y la música otra más. Para poner la lavadora, el lavavajillas o la tele hay que saltar de app en app.
- No hay un panel fijo en casa para ver de un vistazo qué está funcionando y cuánto falta.
- Los gastos ya se controlan con «Mis Gastos», pero vive aparte (y dentro del repositorio de otro proyecto, Can-Bayo) y no forma parte de un conjunto.

## Objetivos

### OBJ-001 · Toda la casa desde una app
- **Métrica:** acciones habituales (poner lavadora o lavavajillas, encender/apagar tele, poner música) hechas desde la app en lugar de las apps de cada marca.
- **Objetivo:** cada acción habitual en 3 toques o menos desde la pantalla de inicio, en el primer mes de uso.

### OBJ-002 · Gastos al día sin esfuerzo
- **Métrica:** movimientos en Pendientes con más de 7 días.
- **Objetivo:** 0, de forma sostenida, con la sincronización bancaria en producción.

### OBJ-003 · Coste cero
- **Métrica:** coste mensual de infraestructura y servicios del proyecto.
- **Objetivo:** 0 € al mes (sin contar suscripciones personales que el usuario ya tenga, como Spotify).

## Actores y usuarios

| Actor | Descripción | Necesidades principales | Frecuencia de uso |
|---|---|---|---|
| Eu | Único usuario. Vive solo. Desarrollador. | Controlar aparatos y gastos rápido desde el móvil | Diaria |
| Tablet de casa | Dispositivo fijo en casa usado como panel | Ver y controlar la casa de un vistazo, siempre encendida | Continua |
| Fabricantes (APIs en la nube) | Servicios oficiales de cada marca (p. ej. LG ThinQ, Home Connect, SmartThings) según Q-001 | Recibir órdenes y devolver estado | Por demanda |
| Spotify | Servicio de música (supuesto, ver Q-003) | Control de reproducción | Por demanda |
| Enable Banking | Agregador PSD2 para Sabadell y Revolut | Movimientos y saldos | Diario (cron) |
| Programador de tareas | Cron de Vercel y cron externo gratuito (ver ADR-004) | Sincronizar bancos, vigilar fin de ciclos | Programado |

## Alcance

### Incluido en el MVP
- Mis Gastos tal como está hoy (ver 01-funcional, módulo Gastos), puesta en producción.
- Pantalla de inicio con acceso a Casa y Gastos.
- Instalación como app en Android (móvil y tablet) desde el navegador.
- Casa: conexión con las cuentas de los fabricantes, lista de aparatos con su estado, poner y parar lavadora y lavavajillas, mando básico de la tele y control de música.

### Fuera de alcance (por ahora)
- Más usuarios o cuentas compartidas (el usuario vive solo).
- iPhone/iPad como objetivo (ver Q-006).
- Luces, enchufes, climatización, cámaras, alarmas y cualquier aparato que no sea lavadora, lavavajillas, tele o música.
- Control por voz.
- Publicar la app en Google Play.
- Otros módulos de la app-vida (CookPlan, tareas, entreno, documentos): se integrarán más adelante.

### Versiones posteriores (ideas, sin compromiso)
- APK instalable a mano (RF-015) y modo panel avanzado.
- Escenas de un toque y automatizaciones (RF-025).
- Integrar CookPlan y los demás módulos de la app-vida.
- Home Assistant como proveedor si aparecen aparatos que solo funcionan en la red local (ADR-002).

## Restricciones

| Tipo | Restricción |
|---|---|
| Plazo | Sin fecha fija; avance por fases (ver 08-plan). |
| Presupuesto | 0 €/mes de infraestructura (OBJ-003). Solo planes gratuitos. |
| Legal / normativa | Datos bancarios personales (PSD2, consentimiento de ~90 días). Uso personal de las APIs de fabricantes y de Spotify según sus condiciones para desarrolladores. |
| Técnicas | Se mantiene el stack existente de Mis Gastos (FastAPI + Angular 20, ver ADR-005). Los aparatos solo se pueden controlar con lo que expongan sus APIs oficiales. |

## Supuestos

> **Supuesto:** los aparatos tienen wifi y están dados de alta en la app de su marca. Pendiente de confirmar con las fotos (Q-001).

> **Supuesto:** la tablet de casa es Android y puede quedarse enchufada (Q-006).

> **Supuesto:** el usuario tiene Spotify Premium, necesario para controlar la reproducción por API (Q-003).

## Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación |
|---|---|---|---|
| Algún aparato no tiene API oficial o no permite el arranque remoto | Media | Alto | Revisar modelos (Q-001) antes de construir su proveedor; si solo funciona en red local, valorar Home Assistant (ADR-002). |
| Los aparatos exigen activar «inicio remoto» en la propia máquina antes de cada uso | Alta | Medio | Regla RN-005: la app lo detecta y explica cómo activarlo; no se promete un arranque 100 % a distancia. |
| Cambios en las condiciones de las APIs (Spotify ya restringió su modo desarrollo en 2026) | Media | Medio | Capa de proveedores aislada; cada integración se puede desactivar sin afectar al resto. |
| Límites de los planes gratuitos (cron diario en Vercel, pausa de Supabase por inactividad) | Media | Medio | Cron externo gratuito para tareas frecuentes; sincronización diaria mantiene actividad (ADR-004). |
| Restos de la web de Can Bayó en el repositorio | Baja | Bajo | Web sacada a su propio repositorio el 2026-12-15 (T-002); queda su historial en `main` hasta fusionar. |

## Modelo de negocio

No aplica: proyecto personal sin ánimo de venta.
