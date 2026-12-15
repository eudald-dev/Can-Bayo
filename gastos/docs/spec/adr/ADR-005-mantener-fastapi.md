---
doc: ADR-005
titulo: Mantener FastAPI + Angular de Mis Gastos
proyecto: App Vida · Casa y Gastos
version: 1.0.0
estado: borrador
actualizado: 2026-12-15
---

# ADR-005 · Mantener FastAPI + Angular de Mis Gastos

- **Estado:** propuesta
- **Fecha:** 2026-12-15
- **Relacionado:** RNF-011

## Contexto

El stack estándar del usuario para proyectos nuevos es Angular + Tailwind y NestJS + TypeScript. Mis Gastos se hizo con FastAPI + SQLAlchemy y Angular 20 con SCSS y tokens de su marca, con más de 56 tests y Web Push propio.

## Opciones consideradas

| Opción | Pros | Contras |
|---|---|---|
| A. Mantener FastAPI y Angular (SCSS) | Nada que reescribir; tests y conocimiento existentes; Python tiene SDKs oficiales de algunos fabricantes | Distinto del stack estándar |
| B. Migrar el backend a NestJS | Stack unificado con otros proyectos | Semanas de reescritura sin valor para el usuario |

## Decisión

A. Casa se construye en FastAPI dentro del mismo backend. Se revisará si la app-vida crece mucho.

## Consecuencias

- Los proveedores de Casa se escriben en Python con `httpx` asíncrono.
- No se introduce Tailwind en este proyecto: se sigue el sistema de estilos existente.
