---
doc: ADR-003
titulo: Instalación como PWA primero; APK con Capacitor después
proyecto: App Vida · Casa y Gastos
version: 1.0.0
estado: borrador
actualizado: 2026-12-15
---

# ADR-003 · Instalación como PWA primero; APK con Capacitor después

- **Estado:** propuesta
- **Fecha:** 2026-12-15
- **Relacionado:** RF-014, RF-015, RF-016

## Contexto

La app debe instalarse en el móvil y en una tablet «pasándole el APK o lo que sea». Mis Gastos ya es una PWA (service worker de Angular). En Android, Chrome instala una PWA servida por HTTPS como una app con icono propio y sin barra del navegador.

## Opciones consideradas

| Opción | Pros | Contras |
|---|---|---|
| A. PWA | Ya hecha a medias; se actualiza sola al desplegar; 0 € | Necesita HTTPS (Vercel lo da); menos control del sistema (p. ej. modo quiosco) |
| B. APK con Capacitor | Archivo instalable sin navegador; acceso a APIs nativas | Hay que compilar y reinstalar en cada cambio; Android Studio/SDK |
| C. Trusted Web Activity (Bubblewrap) | APK ligero que abre la PWA | Igual que A en la práctica; añade firma y herramientas |

## Decisión

A como base (T-005). B como tarea opcional posterior (T-017) con el mismo código, para quien prefiera el archivo APK, por ejemplo la tablet.

## Consecuencias

- `manifest.webmanifest` completo (nombre, iconos 192/512 y maskable, `display: standalone`, `start_url`, colores de la marca).
- El modo panel usa la API Screen Wake Lock (sin plugin nativo) para mantener la pantalla encendida.
