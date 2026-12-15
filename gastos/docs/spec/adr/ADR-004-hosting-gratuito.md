---
doc: ADR-004
titulo: Hosting gratuito con Vercel, Supabase y cron externo
proyecto: App Vida · Casa y Gastos
version: 1.0.0
estado: borrador
actualizado: 2026-12-15
---

# ADR-004 · Hosting gratuito con Vercel, Supabase y cron externo

- **Estado:** propuesta
- **Fecha:** 2026-12-15
- **Relacionado:** RNF-001, RF-003, RF-024, Q-005

## Contexto

El usuario pide «algo gratis» para el servidor. Mis Gastos ya tiene `vercel.json` (servicios `web` y `api`, región fra1, cron diario) y está preparada para Postgres en Supabase. El plan gratuito de Vercel no mantiene procesos vivos y sus cron gratuitos se limitan a ejecuciones diarias; el aviso de fin de ciclo (RF-024) necesita revisar cada pocos minutos.

## Opciones consideradas

| Opción | Pros | Contras |
|---|---|---|
| A. Vercel Hobby + Supabase Free + cron externo gratuito (p. ej. cron-job.org) | 0 €, HTTPS incluido, ya configurado a medias | Sin procesos persistentes; dependemos de un tercero para el cron frecuente |
| B. PC o mini-PC en casa con Tailscale | Procesos persistentes, todo local | Equipo siempre encendido; no es gratis si hay que comprarlo |
| C. VPS propio | Control total | De pago |
| D. Capa gratuita de AWS | Créditos iniciales | Caduca a los 6 meses; después de pago |

## Decisión

Opción A. El cron externo solo se activa si el usuario lo aprueba (Q-005); si no, RF-024 se queda en el aviso de la app del fabricante.

## Consecuencias

- `/api/cron/casa` protegido con `CRON_SECRET`.
- Antes de producción, verificar los límites vigentes del plan Hobby (cron, duración de funciones) y del plan Free de Supabase (pausa por inactividad).
- Copias: exportación semanal (RNF-005).
