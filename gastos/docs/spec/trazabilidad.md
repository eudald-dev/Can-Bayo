# Matriz de trazabilidad

> Generado por `validate_spec.py --matriz` el 2026-12-22. No editar a mano.

## Requisitos funcionales

| RF | Título | Prioridad | HU | UI | API | Tareas | Implementación |
|---|---|---|---|---|---|---|---|
| RF-001 | Acceso con contraseña | Must | HU-001 | UI-001 | — | T-001 | ✅ hecho |
| RF-002 | Conexión bancaria con Enable Banking | Must | HU-002 | UI-008 | — | T-001, T-003, T-020 | 🟡 en curso |
| RF-003 | Sincronización de movimientos | Must | HU-002 | UI-008 | API-020 | T-001, T-003, T-020, T-025 | 🟡 en curso |
| RF-004 | Importación de extractos | Must | HU-003 | UI-008 | — | T-001 | ✅ hecho |
| RF-005 | Clasificación automática | Must | HU-004 | UI-004, UI-005 | — | T-001 | ✅ hecho |
| RF-006 | Revisión de pendientes con aprendizaje | Must | HU-004 | UI-004, UI-005 | — | T-001 | ✅ hecho |
| RF-007 | Mover un comercio entero | Should | HU-004 | UI-004, UI-005 | — | T-001 | ✅ hecho |
| RF-008 | Gestión de categorías | Must | HU-005 | UI-003, UI-006 | — | T-001, T-022, T-024 | 🟡 en curso |
| RF-009 | Resumen del mes | Must | HU-005 | UI-003, UI-006 | — | T-001, T-022, T-023, T-024 | 🟡 en curso |
| RF-010 | Detalle de categoría y Mes a mes | Should | HU-005 | UI-003, UI-006 | — | T-001, T-022, T-023, T-024 | 🟡 en curso |
| RF-011 | Presupuestos | Should | HU-006 | UI-007, UI-017 | — | T-001, T-025 | 🟡 en curso |
| RF-012 | Avisos push | Should | HU-006, HU-020 | UI-007, UI-017 | — | T-001, T-025 | 🟡 en curso |
| RF-027 | Mi dinero: saldo total unificado | Must | HU-018 | UI-016 | API-015, API-016 | T-021, T-022 | ⏳ pendiente |
| RF-028 | Informe visual del mes | Must | HU-019 | — | API-017 | T-024 | ⏳ pendiente |
| RF-029 | Avisos útiles y configurables | Should | HU-020 | UI-017 | API-018, API-019, API-020 | T-025 | ⏳ pendiente |
| RF-013 | Casa en la navegación principal | Must | HU-007 | UI-009 | — | T-004, T-009 | ✅ hecho |
| RF-014 | Instalación como app (PWA) | Must | HU-007 | UI-009 | — | T-005, T-009, T-027 | 🟡 en curso |
| RF-015 | APK instalable | Could | HU-008 | — | — | T-017 | ⏳ pendiente |
| RF-016 | Modo panel para la tablet | Should | HU-009 | UI-009, UI-014 | — | T-009, T-014 | 🟡 en curso |
| RF-030 | Arranque con animación | Should | HU-021 | UI-018 | — | T-026 | ⏳ pendiente |
| RF-017 | Conectar cuentas de fabricantes y servicios | Must | HU-010 | UI-009, UI-010 | API-004, API-005, API-006, API-007 | T-006, T-008, T-009, T-010, T-012 | ⛔ bloqueado |
| RF-018 | Lista de aparatos con su estado | Must | HU-010 | UI-009, UI-010 | API-001, API-002 | T-007, T-008, T-009 | ✅ hecho |
| RF-019 | Lavadora: programa e inicio | Must | HU-011 | UI-010, UI-011 | API-002, API-003 | T-007, T-008, T-010 | ⛔ bloqueado |
| RF-020 | Lavavajillas: programa e inicio | Must | HU-012 | UI-010, UI-011 | API-002, API-003 | T-007, T-008, T-010 | ⛔ bloqueado |
| RF-021 | Inicio diferido | Could | HU-011, HU-012 | UI-010, UI-011 | API-003 | T-007, T-008, T-010, T-018 | ⛔ bloqueado |
| RF-022 | Mando de la tele | Must | HU-013 | UI-012 | API-002, API-003 | T-007, T-011 | ⛔ bloqueado |
| RF-023 | Música | Must | HU-014 | UI-013 | API-003 | T-007, T-012 | ⛔ bloqueado |
| RF-024 | Aviso de fin de ciclo | Should | HU-015 | — | API-013 | T-013 | ⏳ pendiente |
| RF-025 | Escenas de un toque | Could | HU-016 | UI-015 | API-009, API-010, API-011 | T-016 | ⏳ pendiente |
| RF-026 | Historial de acciones | Should | HU-017 | UI-015 | API-012 | T-015, T-016 | 🟡 en curso |

## Requisitos no funcionales

| RNF | Título | Tareas | Implementación |
|---|---|---|---|
| RNF-001 | Coste cero de infraestructura | T-003 | 🟡 en curso |
| RNF-002 | Respuesta de las órdenes | — | ⚪ sin tareas |
| RNF-003 | Arranque y fluidez | T-026 | ⏳ pendiente |
| RNF-004 | Degradación por partes | T-007 | ✅ hecho |
| RNF-005 | Copias de seguridad | T-019 | ⏳ pendiente |
| RNF-006 | Seguridad de acceso y secretos | T-003, T-006, T-027 | 🟡 en curso |
| RNF-007 | Privacidad personal | — | ⚪ sin tareas |
| RNF-008 | Uso táctil cómodo | — | ⚪ sin tareas |
| RNF-009 | Dispositivos y consultas de estado | — | ⚪ sin tareas |
| RNF-010 | Registro y diagnóstico | — | ⚪ sin tareas |
| RNF-011 | Calidad del código | T-027 | ⏳ pendiente |
| RNF-012 | Exactitud de las cifras | T-020, T-021, T-023, T-024, T-027 | ⏳ pendiente |

## Progreso del plan

- Tareas: 27 · hechas: 7 · progreso: 25.9 %
- En curso: T-002, T-003, T-005, T-014
- Siguiente: T-020 · Revolut completo: bolsillos con el mismo IBAN

