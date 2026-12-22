---
doc: CHANGELOG
titulo: Historial de cambios de la especificación
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# CHANGELOG de la especificación

Formato: versión, fecha y cambios agrupados en Añadido / Cambiado / Descartado, siempre con los IDs afectados.

## [0.3.0] - 2026-12-22
### Añadido
- Fase F4 «Mi dinero y Gastos 2.0» (petición del usuario del 22/12): T-020 a T-027.
- RF-027 (Mi dinero), RF-028 (informe visual del mes), RF-029 (avisos configurables y centro de avisos), RF-030 (arranque con animación); HU-018 a HU-021; RN-010 (todo en euros), RN-011 (saldo total), RN-012 (cuentas y bolsillos), RN-013 (avisos sin ruido); RNF-012 (exactitud de las cifras).
- UI-016 (Mi dinero), UI-017 (Avisos), UI-018 (pantalla de arranque); API-015 a API-020.
- 04-modelo-datos: campos nuevos de `accounts` y `transactions.amount_eur`; tablas `fx_rates` y `notifications`; `deleted_transactions` documentada (ya existía).
- 03-arquitectura: BCE como fuente pública de cambios y segundo cron diario (tarde).
- Implementado T-024: informe del mes (API-017) con curva, calendario con hoja del día, categorías frente a su media y barras apiladas en Mes a mes.
- Implementado T-025 (falta la prueba en el móvil): centro de avisos, preferencias por tipo, revisiones en los cron de mañana y tarde (API-018 a API-020) y pantalla Avisos con campana.
- Implementado T-026: pantalla de arranque en `index.html` (UI-018) y entrada del Resumen por secciones al retirarse (UI-003). Tiempos medidos con Playwright anotados en la tarea.
- Desplegado en producción el 2026-12-22 y comprobado con los datos reales tras la primera sincronización (T-027): cuenta de Revolut en euros recuperada con su historial completado desde el CSV (T-020), «Tu dinero» igual a los saldos del banco (T-022) y recargas como traspaso en los dos lados (T-023). De T-025 queda la prueba del aviso en el móvil.
- 03-arquitectura: una sola dirección de producción; los despliegues antiguos se borran salvo el anterior.
### Cambiado
- 06-ui-ux: el sistema de diseño descrito pasa a ser el v2 «Claro y calmado» que ya estaba en el código (Inter, azul para acciones, verde y rojo con significado). UI-003 y UI-006 con la curva del mes, el calendario y las barras apiladas.
- RNF-003 concreta la pantalla de arranque en `index.html` y la medición con Playwright.
### Corregido (encontrado al planificar)
- Revolut: la cuenta en euros se borró al registrar el bolsillo en florines (mismo IBAN); ningún movimiento de Revolut en euros llegaba a la app (T-020, RN-012).
- Los movimientos del bolsillo en florines se sumaban como euros (T-021, RN-010).
- Ingresos con tu nombre como receptor (nóminas, devoluciones) se contaban como traspaso entre tus cuentas y no salían en los ingresos: se reclasifican solos al arrancar (T-023, RN-003).
### Corregido (encontrado al desplegar)
- Un despliegue antiguo abierto desde su URL fija volvía a poner su catálogo y deshacía T-023: `upgrade_catalog` ya no retrocede (T-027).
- Tests, spec y un mensaje de ejemplo usaban datos reales (saldos y nombres): pasan a valores inventados (T-027).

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
