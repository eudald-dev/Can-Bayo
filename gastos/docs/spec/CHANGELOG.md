---
doc: CHANGELOG
titulo: Historial de cambios de la especificación
proyecto: App Vida · Casa y Gastos
version: 0.2.0
estado: borrador
actualizado: 2026-12-15
---

# CHANGELOG de la especificación

Formato: versión, fecha y cambios agrupados en Añadido / Cambiado / Descartado, siempre con los IDs afectados.

## [0.2.0] - 2026-12-15
### Añadido
- Implementado: T-004, T-006, T-007, T-008, T-009 y T-015 (Casa con aparatos simulados, conexiones, historial). T-003, T-005 y T-014 (modo panel) con el código hecho; faltan pasos o pruebas del usuario.
- Endpoints auxiliares de Casa en 05-api; columna `devices.online` en 04-modelo-datos.
### Cambiado
- RF-013: sin pantalla de Inicio aparte; pestaña Casa en la barra y rutas de Gastos sin cambios (06-ui-ux, HU-007).
- 03-arquitectura: interfaz de proveedores síncrona y archivos reales del módulo Casa.
- T-009 sin OAuth; API-006 pasa a T-010 y T-012.
### Descartado
- UI-002 (pantalla de Inicio) y API-014 (resumen de Inicio): no aportan frente a la pestaña Casa.
- API-008: listas y salidas de música vienen en las capacidades del reproductor (API-002).

## [0.1.2] - 2026-12-15
### Cambiado
- T-002 en curso: web de Can Bayó sacada a `Documents\can-bayo-web` con su historial y borrada del repositorio (commit en la rama de desarrollo). Pendiente: subirla a GitHub y comprobar la app.
- 03-arquitectura (estructura del repositorio), 00-vision (riesgos) y Q-002 actualizados.

## [0.1.1] - 2026-12-15
### Cambiado
- Q-002 resuelta: la app se queda en el repositorio Can-Bayo; la web de Can Bayó saldrá más adelante.
- T-002 pasa a ser «Sacar la web de Can Bayó del repositorio», bloqueada hasta que el usuario la pida.
- 03-arquitectura (estructura del repositorio), 00-vision (riesgos) y 07-calidad ajustados a esa decisión.

## [0.1.0] - 2026-12-15
### Añadido
- Primera versión del paquete de especificación.
- Módulo Gastos documentado desde el código existente: RF-001 a RF-012, HU-001 a HU-006, RN-001 a RN-004, T-001.
- Módulos Núcleo y Casa especificados: RF-013 a RF-026, HU-007 a HU-017, RN-005 a RN-009, UI-002, UI-009 a UI-015, API-001 a API-014.
- ADR-001 a ADR-005, Q-001 a Q-007, plan T-002 a T-019.
