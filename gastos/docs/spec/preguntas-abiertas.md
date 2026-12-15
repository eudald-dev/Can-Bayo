---
doc: preguntas-abiertas
titulo: Preguntas abiertas
proyecto: App Vida · Casa y Gastos
version: 0.2.0
estado: borrador
actualizado: 2026-12-15
---

# Preguntas abiertas

## Abiertas

### Q-001 · Marcas y modelos de los aparatos
- **Estado:** abierta
- **Impacta:** RF-019, RF-020, RF-022, ADR-002, T-010, T-011

¿Qué marca y modelo tienen la lavadora, el lavavajillas, la tele y el equipo de música? ¿Tienen wifi y están dados de alta en la app de su marca? El usuario enviará fotos (de la etiqueta del modelo o del frontal). Con eso se decide qué proveedor construir y qué se puede controlar de verdad.
**Por defecto:** se desarrolla con el proveedor simulado hasta tener la respuesta.
**Respuesta:** _(pendiente: fotos)_

### Q-003 · Música: servicio y cuenta
- **Estado:** abierta
- **Impacta:** RF-023, T-012

¿Usas Spotify y con cuenta Premium? Desde 2026 el modo desarrollo de su API exige Premium y limita los endpoints disponibles. ¿Con qué altavoz o equipo suena la música en casa?
**Por defecto:** Spotify Premium con Spotify Connect.
**Respuesta:** _(pendiente)_

### Q-004 · Quién usa la tablet y protección de Gastos
- **Estado:** abierta
- **Impacta:** RF-016, T-014

¿La tablet la puede usar alguien más (visitas)? ¿Basta un PIN de 4 dígitos para abrir Gastos y Ajustes en modo panel?
**Por defecto:** sí, PIN de 4 dígitos. **Aplicado en 0.2.0** (T-014); se cambia si respondes otra cosa.
**Respuesta:** _(pendiente)_

### Q-005 · Aviso de fin de ciclo
- **Estado:** abierta
- **Impacta:** RF-024, ADR-004, API-013, T-013

El plan gratuito de Vercel solo permite tareas diarias. Para avisar al terminar la lavadora hace falta revisar cada pocos minutos. ¿Vale usar un servicio de cron externo gratuito (p. ej. cron-job.org) que llame a la app cada 5 min, o te basta con los avisos de la app del fabricante?
**Por defecto:** cron externo gratuito.
**Respuesta:** _(pendiente)_

### Q-006 · Dispositivos: ¿solo Android?
- **Estado:** abierta
- **Impacta:** RNF-009, RF-014, RF-015

¿El móvil y la tablet son Android? ¿Hay algún iPhone o iPad que deba funcionar?
**Por defecto:** solo Android.
**Respuesta:** _(pendiente)_

### Q-007 · Encender la tele a distancia
- **Estado:** abierta
- **Impacta:** RF-022, T-011

Muchas teles solo aceptan el encendido remoto si tienen activado un modo de espera en red, y algunas no lo permiten por la nube. Se resuelve con el modelo (Q-001) y revisando sus ajustes.
**Por defecto:** encendido si el modelo lo permite; si no, mensaje explicativo.
**Respuesta:** _(pendiente)_

## Resueltas

### Q-002 · ¿Separar Mis Gastos del repositorio Can-Bayo?
- **Estado:** resuelta
- **Impacta:** T-002, ADR-001

Hoy Mis Gastos vive en `Can-Bayo/gastos/` junto a la web del restaurante.
**Respuesta (2026-12-15):** Mis Gastos (y con ella Casa) se queda en este repositorio y la web de Can Bayó sale a su propio repositorio. Hecho el mismo día (T-002).
