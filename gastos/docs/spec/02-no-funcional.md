---
doc: 02-no-funcional
titulo: Requisitos no funcionales
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# Requisitos no funcionales

## Costes

### RNF-001 · Coste cero de infraestructura
- **Prioridad:** Must
- **Categoría:** Costes

El proyecto deberá funcionar con 0 € al mes de infraestructura y servicios, usando solo planes gratuitos (ver ADR-004).
**Cómo se verifica:** revisión mensual de los paneles de Vercel y Supabase sin cargos; ninguna dependencia de pago en 03-arquitectura.

| Servicio | Coste estimado/mes | Notas |
|---|---|---|
| Vercel (Hobby) | 0 € | Frontend + API Python; uso personal no comercial |
| Supabase (Free) | 0 € | Postgres; los proyectos gratuitos se pausan tras un tiempo sin actividad: la sincronización diaria lo mantiene activo |
| Enable Banking (modo restringido) | 0 € | Solo cuentas propias vinculadas |
| APIs de fabricantes | 0 € | Programas para desarrolladores gratuitos (según marcas, Q-001) |
| Cron externo (p. ej. cron-job.org) | 0 € | Solo si se aprueba en Q-005 |
| Spotify | 0 € de infraestructura | Exige que el usuario tenga Premium (Q-003) |

## Rendimiento y escalabilidad

### RNF-002 · Respuesta de las órdenes
- **Prioridad:** Must
- **Categoría:** Rendimiento

La interfaz deberá reaccionar a cada toque en menos de 100 ms («Enviando…») y mostrar la confirmación real del aparato en menos de 10 s en el 95 % de las órdenes (RN-007).
**Cómo se verifica:** registro de `requested_at` y `confirmed_at` en el historial de órdenes; revisión del p95 tras 2 semanas de uso.

### RNF-003 · Arranque y fluidez
- **Prioridad:** Should
- **Categoría:** Rendimiento

La app instalada deberá pintar la pantalla de inicio con datos de caché en menos de 1 s y con datos frescos en menos de 3 s con 4G. La pantalla de arranque (RF-030) va escrita en el propio `index.html` (HTML y CSS en línea) para verse antes de que cargue el JavaScript. El Resumen pide sus datos en paralelo, no en cascada. Las animaciones solo usan `transform` y `opacity` (convenciones existentes de Mis Gastos) y respetan `prefers-reduced-motion`.
**Cómo se verifica:** Lighthouse en móvil (modo PWA), tiempos medidos con Playwright en la versión compilada (primer pintado y Resumen con datos) y prueba manual en el móvil.

## Disponibilidad y recuperación

### RNF-004 · Degradación por partes
- **Prioridad:** Must
- **Categoría:** Disponibilidad

Si un proveedor (banco, fabricante, música) falla, el resto de la app deberá seguir funcionando y mostrar el último estado conocido del proveedor caído con su antigüedad.
**Cómo se verifica:** test con un proveedor simulado que devuelve errores; la pantalla de Casa sigue mostrando los demás aparatos.

### RNF-005 · Copias de seguridad
- **Prioridad:** Should
- **Categoría:** Disponibilidad

En local se mantiene la copia diaria de SQLite (`backups/`, rotación `BACKUP_KEEP`). En producción, los datos deberán poder exportarse a un archivo al menos una vez por semana (el plan gratuito de Supabase no garantiza copias recuperables por el usuario). RPO objetivo: 7 días; RTO: 1 día.
**Cómo se verifica:** restauración de prueba en local a partir de la exportación.

## Seguridad

### RNF-006 · Seguridad de acceso y secretos
- **Prioridad:** Must
- **Categoría:** Seguridad

- En producción la app deberá exigir contraseña (`APP_PASSWORD`) y no arrancar sin ella ni sin `JWT_SECRET`.
- Todo el tráfico por HTTPS. Cabeceras de seguridad ya definidas en `vercel.json`.
- Límite de intentos de login por IP (existente).
- Tokens de proveedores cifrados en reposo con una clave de la variable de entorno `CASA_ENCRYPTION_KEY` (RN-009).
- Los endpoints de cron exigen un secreto compartido.
- Ningún secreto en el repositorio (RN-008).

**Cómo se verifica:** test que comprueba que la app en modo producción rechaza peticiones sin token; test de que las credenciales guardadas no son legibles en claro en la base de datos; revisión de `git ls-files` sin `.env`, `.pem` ni `.db`.

## Privacidad y RGPD

### RNF-007 · Privacidad personal
- **Prioridad:** Must
- **Categoría:** Privacidad

Datos solo del usuario y para su propio uso (uso doméstico). Sin analítica de terceros. Avisos push cifrados para el navegador (el servicio de push no ve cifras). La app no se indexa (`noindex`). Los proveedores externos (Enable Banking, Supabase, Vercel, fabricantes, Spotify) solo reciben lo necesario para su función.
**Cómo se verifica:** revisión de dependencias del frontend (sin SDKs de analítica) y de las cabeceras.

## Accesibilidad

### RNF-008 · Uso táctil cómodo
- **Prioridad:** Should
- **Categoría:** Accesibilidad

Objetivos táctiles de al menos 44 px (al menos 64 px en modo panel), texto de entrada a 16 px, contraste AA en tema claro y oscuro, estados siempre con icono + texto (no solo color).
**Cómo se verifica:** revisión con Lighthouse (accesibilidad ≥ 90) y prueba en la tablet a un brazo de distancia.

## Compatibilidad

### RNF-009 · Dispositivos y consultas de estado
- **Prioridad:** Must
- **Categoría:** Compatibilidad

- Objetivo: Chrome para Android actual en móvil y tablet (vertical y horizontal); Chrome y Edge de escritorio. iPhone/iPad no es objetivo (Q-006), pero la web no debe romperse en Safari.
- El estado de los aparatos se consulta cada 15 s solo mientras la pantalla de Casa o el panel están visibles (API de visibilidad de página) y nunca más de lo que permitan los límites de cada API. Con la app en segundo plano no se consulta.

**Cómo se verifica:** prueba manual en los dos dispositivos; test del servicio de sondeo que se detiene al ocultar la página.

## Internacionalización

Solo español (producto y textos). Moneda EUR, formatos `es-ES`, zona horaria `Europe/Madrid` para mostrar; UTC en base de datos.

## Observabilidad y operación

### RNF-010 · Registro y diagnóstico
- **Prioridad:** Should
- **Categoría:** Observabilidad

Cada orden a aparatos y cada sincronización bancaria deberán quedar registradas con resultado y error (sin tokens ni datos bancarios completos). La salud del sistema se consulta en `/api/health` (ya existe) ampliado con el estado de cada proveedor de Casa.
**Cómo se verifica:** test de `/api/health`; los logs de Vercel no contienen tokens.

## Mantenibilidad

### RNF-011 · Calidad del código
- **Prioridad:** Must
- **Categoría:** Mantenibilidad

Todos los tests de backend en verde (`pytest -q`, hoy 56+) y `npm run build` sin errores tras cada tarea. Cada proveedor de Casa tiene tests con respuestas grabadas o con el simulador oficial cuando exista (p. ej. Home Connect ofrece un simulador de aparatos). Añadir un proveedor no debe tocar el código de los demás.
**Cómo se verifica:** CI o ejecución local antes de cada commit (ver 07-calidad).

### RNF-012 · Exactitud de las cifras
- **Prioridad:** Must
- **Categoría:** Calidad

Las cifras de gasto, ingreso y neto por categoría y mes deberán coincidir en todas las pantallas (Resumen, informe del mes, Mes a mes, detalle de categoría y presupuestos), estar en euros (RN-010), no contar dos veces un cargo «en curso» y su confirmación, no perder movimientos de ninguna cuenta conectada (RN-012) y excluir los traspasos (RN-003).
**Cómo se verifica:** tests de coherencia que comparan los endpoints sobre los mismos datos; auditoría de los datos reales antes de cada despliegue que solo muestra recuentos y totales, nunca movimientos (RNF-007).
