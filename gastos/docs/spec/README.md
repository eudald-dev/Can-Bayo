---
doc: README
titulo: Índice de la especificación
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# App Vida · Casa y Gastos · Especificación

> Fuente de verdad del proyecto. Claude Code implementa a partir de estos documentos (ver `CLAUDE.md` en la raíz del repo). Si algo no está aquí, no está decidido.

**Versión de la spec:** 0.3.0 · **Estado global:** borrador · **Última actualización:** 2026-12-22

## Resumen

App personal de Eu, instalada en el móvil y en una tablet de casa, para controlar la casa (lavadora, lavavajillas, tele y música) y los gastos (Mis Gastos, ya en marcha). Primer paso de la app-vida. Coste de infraestructura: 0 €.

**Estado:** Gastos en producción en Vercel con Supabase y bancos conectados. En marcha la fase F4 «Mi dinero y Gastos 2.0» (dinero total, informe del mes, avisos, arranque animado y la corrección de Revolut). Casa implementado con aparatos simulados; las integraciones reales esperan las marcas de los aparatos (Q-001).

## Documentos

| Documento | Contenido | Estado |
|---|---|---|
| [00 · Visión](00-vision.md) | Problema, objetivos, actores, alcance, riesgos | borrador |
| [01 · Funcional](01-funcional.md) | Módulos, roles, requisitos, historias, reglas, flujos | borrador |
| [02 · No funcional](02-no-funcional.md) | Rendimiento, seguridad, RGPD, accesibilidad, operación | borrador |
| [03 · Arquitectura](03-arquitectura.md) | Estilo, diagramas, stack, módulos, integraciones, despliegue | borrador |
| [04 · Modelo de datos](04-modelo-datos.md) | Entidades, relaciones, índices, retención | borrador |
| [05 · API](05-api.md) | Convenciones y contratos | borrador |
| [06 · UI/UX](06-ui-ux.md) | Navegación, pantallas y estados | borrador |
| [07 · Calidad](07-calidad.md) | Pruebas, Definition of Done, CI | borrador |
| [08 · Plan](08-plan.md) | Fases y tareas para Claude Code | borrador |
| [ADR](adr/) | Decisiones de arquitectura | — |
| [Preguntas abiertas](preguntas-abiertas.md) | Decisiones pendientes | — |
| [Glosario](glosario.md) | Términos del dominio | — |
| [Trazabilidad](trazabilidad.md) | Matriz requisito → tareas (generada) | — |
| [CHANGELOG](CHANGELOG.md) | Historial de cambios de la spec | — |

## Cómo se trabaja con esta spec

- **Cambiar algo**: pide "actualiza la spec: ..." → se hace análisis de impacto, se tocan todos los documentos afectados y se anota en el CHANGELOG.
- **Validar** (desde la raíz del repo): `python gastos/docs/spec/_tools/validate_spec.py gastos --matriz`
- **Desarrollar**: en Claude Code, "implementa la siguiente tarea" o "implementa T-001".
- **Consultar**: "¿qué dice la spec sobre ...?"
