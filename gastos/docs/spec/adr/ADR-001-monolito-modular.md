---
doc: ADR-001
titulo: Casa y Gastos en la misma app y backend
proyecto: App Vida · Casa y Gastos
version: 1.0.0
estado: borrador
actualizado: 2026-12-15
---

# ADR-001 · Casa y Gastos en la misma app y backend

- **Estado:** propuesta
- **Fecha:** 2026-12-15
- **Relacionado:** RF-013, RF-016, OBJ-001

## Contexto

Mis Gastos ya existe (Angular + FastAPI). Se añade Casa y, más adelante, otros módulos de la app-vida. En octubre de 2026 se propuso una shell Angular con Native Federation (micro-frontends) y un monorepo Nx. Hay un solo desarrollador y un solo usuario.

## Opciones consideradas

| Opción | Pros | Contras |
|---|---|---|
| A. Una app y un backend con módulos (monolito modular) | Un despliegue, un login, una PWA instalable; reutiliza auth, push, estilos y tests | Hay que mantener la disciplina de módulos |
| B. Shell con Native Federation + apps separadas | Cada módulo con su tecnología y despliegue | Mucha complejidad para 1 persona; varias PWAs o una shell más; más coste de hosting |
| C. Apps totalmente separadas | Independencia total | Dos instalaciones, dos logins, sin pantalla de inicio común |

## Decisión

Opción A. Casa se añade como módulo (`backend/app/casa/`, `frontend/src/app/casa/`) con rutas propias. Si un módulo futuro necesita otra tecnología, se integra por API, no por micro-frontend.

## Consecuencias

- Se reorganiza la navegación con una pantalla de inicio (T-004) manteniendo la ruta `/conexion/callback` que usa Enable Banking.
- Se sustituye la idea de Native Federation de la app-vida mientras no haya una necesidad real.
