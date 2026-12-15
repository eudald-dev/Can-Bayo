---
doc: 07-calidad
titulo: Calidad y pruebas
proyecto: App Vida · Casa y Gastos
version: 0.1.1
estado: borrador
actualizado: 2026-12-15
---

# Calidad y pruebas

## Estrategia de pruebas

| Nivel | Qué cubre | Herramienta | Objetivo |
|---|---|---|---|
| Unitarias backend | Clasificación, CSV, presupuestos, stats, cifrado de credenciales, servicio de órdenes (RN-005, RN-006, RN-007), normalización de cada proveedor | pytest | Todos verdes; cada RN con al menos un test |
| Integración API | Routers con base de datos temporal (`tests/conftest.py`, nunca `gastos.db`) y proveedor `fake` | pytest + TestClient | Todos los endpoints Must de 05-api |
| Proveedores reales | Respuestas grabadas de cada API (fixtures JSON sin datos personales); simulador oficial cuando exista | pytest | Cada proveedor: listar, estado, una orden, error de token |
| Frontend | Compilación estricta y presupuestos de tamaño (`angular.json`) | `npm run build` | Sin errores ni avisos nuevos |
| Manual en dispositivo | Instalación PWA, modo panel, órdenes reales | Móvil y tablet Android | Lista de comprobación de cada tarea de Casa |

Cada criterio de aceptación (CA) de una HU Must debe poder trazarse a un test automático o a un paso de la comprobación manual de su tarea.

## Definition of Done

Una tarea está **hecha** cuando:
- [ ] Cumple todos sus criterios de hecho y los CA de las HU que cubre
- [ ] `cd gastos/backend && pytest -q` en verde (todos, no solo los nuevos)
- [ ] `cd gastos/frontend && npm run build` sin errores
- [ ] Sin secretos, tokens ni datos personales en código, fixtures o logs (RN-008, RN-009)
- [ ] La spec refleja lo implementado (si algo cambió, actualizado en el mismo commit)
- [ ] Estado actualizado en `08-plan.md` y validación de la spec sin errores

## Integración continua

Sin CI por ahora (proyecto personal, 0 €). Antes de cada despliegue a Vercel se ejecutan en local las tareas de VS Code «Mis Gastos: tests» y el build. Si el repositorio está en GitHub, se puede añadir un flujo de GitHub Actions gratuito con pytest y build.

## Datos de prueba

- Tests: base de datos temporal y `seed_demo.py` solo en ella.
- Casa: proveedor `fake` (`CASA_FAKE=1`) con una lavadora, un lavavajillas, una tele y un reproductor simulados que avanzan de fase con el tiempo, para probar UI, sondeo, confirmaciones y avisos sin aparatos reales.
- Nunca datos reales de bancos ni tokens reales en fixtures.
