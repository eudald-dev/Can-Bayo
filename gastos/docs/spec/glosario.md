---
doc: glosario
titulo: Glosario
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# Glosario

| Término | Definición | En el código |
|---|---|---|
| App-vida | Conjunto de módulos personales de Eu bajo una misma app (Casa, Gastos y, más adelante, CookPlan y otros) | — |
| Módulo | Parte funcional de la app con sus rutas, endpoints y tablas | `casa`, `gastos` |
| Pendiente | Movimiento sin categoría que espera revisión | `Transaction.status = "pendiente"` |
| Comercio | Clave normalizada del comercio de un movimiento, usada para aprender reglas | `merchant_key` |
| Regla | Patrón que asigna categoría a un movimiento | `Rule` |
| Traspaso | Movimiento entre cuentas propias; no cuenta como gasto ni ingreso | `Category.kind = "traspaso"` |
| Consentimiento / permiso bancario | Autorización PSD2 para leer una cuenta; caduca (~90 días) | `Requisition` |
| Proveedor | Integración con un fabricante o servicio que controla aparatos | `Provider`, `ProviderConnection` |
| Aparato | Lavadora, lavavajillas, tele o reproductor de música controlable | `Device` |
| Orden | Acción enviada a un aparato y su resultado | `DeviceCommand` |
| Inicio remoto | Permiso que el aparato concede para arrancar un programa desde fuera; suele activarse en la propia máquina | `remote_start_allowed` |
| Fase | Estado normalizado del ciclo de lavadora o lavavajillas | `DeviceState.phase` |
| Escena | Grupo de órdenes que se lanzan con un toque | `Scene` |
| Modo panel | Uso de un dispositivo (la tablet) solo para Casa, a pantalla completa | ruta `/panel` |
| Simulado | Proveedor falso para desarrollo y pruebas | `providers/fake.py`, `CASA_FAKE=1` |
| Tu dinero / dinero total | Suma en euros de los saldos de las cuentas incluidas (RN-011) | `dinero.py`, `/api/dinero` |
| Saldo de referencia | Saldo que escribe el usuario para una cuenta sin conexión, con su fecha; se le suman los movimientos posteriores | `accounts.manual_balance` |
| Bolsillo | Subcuenta de Revolut en otra moneda; comparte IBAN con la principal pero es otra cuenta (RN-012) | `accounts` con otra `currency` |
| Mes normal | Media de los meses completos anteriores con datos, para comparar el mes en curso | `/api/dashboard/mes` |
| Centro de avisos | Lista de avisos enviados dentro de la app, con no leídos | `notifications`, `/avisos` |
