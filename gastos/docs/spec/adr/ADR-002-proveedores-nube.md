---
doc: ADR-002
titulo: Aparatos por APIs oficiales en la nube con capa de proveedores
proyecto: App Vida · Casa y Gastos
version: 1.0.0
estado: borrador
actualizado: 2026-12-15
---

# ADR-002 · Aparatos por APIs oficiales en la nube con capa de proveedores

- **Estado:** propuesta
- **Fecha:** 2026-12-15
- **Relacionado:** RF-017, RF-018, RF-019, RF-020, RF-022, RF-023, RNF-001, Q-001

## Contexto

Hay que controlar lavadora, lavavajillas, tele y música con coste 0 € (RNF-001) y sin nada en casa aún («nada todavía»). Las marcas exactas están pendientes (Q-001). Muchas marcas ofrecen API oficial en la nube para uso personal: LG ThinQ Connect con token personal, Home Connect (Bosch, Siemens, Balay…) con programa de desarrolladores gratuito y simulador, SmartThings para Samsung, Spotify Web API para música.

## Opciones consideradas

| Opción | Pros | Contras |
|---|---|---|
| A. APIs oficiales en la nube llamadas desde el backend, con capa de proveedores propia | 0 €, sin hardware en casa, funciona en Vercel; control total de la UI | Una integración por marca; solo aparatos con API en la nube |
| B. Home Assistant en un equipo de casa como puente | Cientos de integraciones listas, también locales | Necesita un equipo encendido siempre (coste de hardware y luz), mantenimiento, acceso remoto con túnel |
| C. Home Assistant en un VPS/nube gratuita | Integraciones listas sin hardware | No ve aparatos de la red local; otro servicio que mantener |

## Decisión

Opción A, con un proveedor simulado (`fake`) para desarrollar sin aparatos. La interfaz `Provider` (03-arquitectura) permite añadir más adelante un proveedor `home_assistant` si algún aparato solo funciona en la red local, sin tocar la UI.

## Consecuencias

- Construir un proveedor por marca confirmada en Q-001 (T-010, T-011).
- Hay que aceptar las limitaciones de cada fabricante (p. ej. inicio remoto que se activa en la máquina, RN-005; encendido de la tele, Q-007).
- Los tokens de proveedores se guardan cifrados en la base de datos (RN-009).
