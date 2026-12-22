---
doc: 01-funcional
titulo: Especificación funcional
proyecto: App Vida · Casa y Gastos
version: 0.3.0
estado: borrador
actualizado: 2026-12-22
---

# Especificación funcional

## Módulos

| Módulo | Descripción | Requisitos | Estado |
|---|---|---|---|
| Gastos | «Mis Gastos»: bancos, clasificación, resumen, presupuestos, avisos y «Mi dinero» | RF-001 a RF-012, RF-027 a RF-029 | Implementado (documentado desde el código); RF-027 a RF-029 nuevos en 0.3.0 |
| Núcleo | Inicio, instalación como app, modo panel, ajustes comunes, arranque | RF-013 a RF-016, RF-030 | Nuevo |
| Casa | Conexión con fabricantes, aparatos, tele, música, avisos, escenas | RF-017 a RF-026 | Nuevo |

## Roles y permisos

Hay un solo usuario (Eu). La única distinción es el **modo panel** de la tablet (RF-016).

| Recurso / acción | Eu (sesión iniciada) | Tablet en modo panel |
|---|---|---|
| Gastos: ver y modificar | Sí | No (pide contraseña o PIN, ver Q-004) |
| Casa: ver estado de aparatos | Sí | Sí |
| Casa: órdenes reversibles (volumen, pausa, apagar tele) | Sí | Sí |
| Casa: iniciar lavadora o lavavajillas | Sí, con confirmación (RN-006) | Sí, con confirmación (RN-006) |
| Casa: conectar o desconectar cuentas de fabricantes | Sí | No |
| Ajustes | Sí | Solo salir del modo panel (con contraseña o PIN) |

## Requisitos funcionales

### Módulo: Gastos (implementado)

### RF-001 · Acceso con contraseña
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario introduzca la contraseña configurada (`APP_PASSWORD`), el sistema deberá iniciar sesión con un JWT y mantenerla en el dispositivo.
Si no hay contraseña configurada, entonces el sistema deberá funcionar sin login (solo pensado para uso en local).
Si se superan los intentos permitidos desde una IP, entonces el sistema deberá rechazar nuevos intentos durante un tiempo (tabla `login_attempts`).

### RF-002 · Conexión bancaria con Enable Banking
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario elija un banco (Banco Sabadell, Revolut u otro de la lista de Enable Banking), el sistema deberá redirigirle al banco para autorizar el acceso y, a la vuelta, guardar sus cuentas.
El sistema deberá mostrar la fecha de caducidad de cada permiso (máximo ~90 días por PSD2) y permitir renovarlo.
Al reconectar, el sistema deberá fusionar las cuentas con el mismo IBAN.

### RF-003 · Sincronización de movimientos
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario deslice hacia abajo o pulse ↻, el sistema deberá sincronizar las cuentas conectadas y refrescar todas las pantallas.
El sistema deberá sincronizar automáticamente: cada `AUTO_SYNC_HOURS` en local y una vez al día por cron en producción, respetando el límite de consultas sin el usuario delante que impone el banco.

### RF-004 · Importación de extractos
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario suba un extracto CSV o XLS de una cuenta, el sistema deberá detectar el formato (Sabadell, Revolut o genérico), importar los movimientos y descartar los duplicados.

### RF-005 · Clasificación automática
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando entre un movimiento nuevo, el sistema deberá asignarle categoría según las reglas (RN-002). Si ninguna regla aplica, el movimiento deberá quedar en **Pendientes**.

### RF-006 · Revisión de pendientes con aprendizaje
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario asigne una categoría a un pendiente, el sistema deberá guardar la asignación, aprender una regla por el comercio (`merchant_key`) y permitir deshacerlo durante 5 s.
El sistema deberá ofrecer atajos con las 3 categorías más usadas y una hoja con todas.

### RF-007 · Mover un comercio entero
- **Prioridad:** Should
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario elija «Cambiar también los otros N» o «Mover» en un comercio, el sistema deberá pasar todos sus movimientos a la categoría elegida y aprender la regla, sin tocar Bizum a personas (RN-001).

### RF-008 · Gestión de categorías
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

El sistema deberá permitir crear, editar y borrar categorías con nombre, emoji, color y tipo (`gasto`, `ingreso`, `traspaso`) según RN-003.

### RF-009 · Resumen del mes
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

El sistema deberá mostrar el resumen del periodo: neto por categoría, en qué se va con comparación con el periodo anterior, dónde se gasta más, de dónde entra, ritmo del mes (previsión a fin de mes) y estado de los límites.

### RF-010 · Detalle de categoría y Mes a mes
- **Prioridad:** Should
- **Módulo:** Gastos
- **Estado:** aprobado

El sistema deberá mostrar para cada categoría entradas, salidas y neto, su evolución de 12 meses y sus comercios; y una vista «Mes a mes» con gráfico o tabla categoría × mes.

### RF-011 · Presupuestos
- **Prioridad:** Should
- **Módulo:** Gastos
- **Estado:** aprobado

El sistema deberá permitir fijar un límite mensual por categoría de gasto en euros o en % de los ingresos, y avisar al cruzar el 80 % y el 100 % según RN-004.

### RF-012 · Avisos push
- **Prioridad:** Should
- **Módulo:** Gastos
- **Estado:** aprobado

Cuando el usuario active los avisos en un dispositivo, el sistema deberá guardar su suscripción Web Push y enviarle los avisos cifrados de extremo a extremo. Deberá permitir enviar un aviso de prueba y darse de baja.

### RF-027 · Mi dinero: saldo total unificado
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

El sistema deberá mostrar cuánto dinero tiene el usuario en total, sumando en euros el saldo de todas sus cuentas incluidas según RN-011, con la fecha de cada saldo y el desglose por cuenta (Sabadell, Revolut y sus bolsillos).
Cuando una cuenta esté conectada al banco, el sistema deberá usar el saldo que da el banco en cada sincronización; cuando no lo esté, deberá permitir escribir un saldo de referencia y sumarle los movimientos posteriores.
El sistema deberá mostrar la evolución del dinero total en los últimos 12 meses y una previsión a fin de mes.

### RF-028 · Informe visual del mes
- **Prioridad:** Must
- **Módulo:** Gastos
- **Estado:** aprobado

Para el mes elegido, el sistema deberá mostrar: el gasto acumulado día a día frente a un mes normal (media de los meses completos anteriores) y frente al mes anterior; un calendario con el gasto de cada día, donde tocar un día muestra sus movimientos; y cada categoría comparada con su media.
En Mes a mes, el sistema deberá mostrar barras mensuales apiladas por categoría (las 6 con más gasto y «Resto») además del gráfico por categoría y la tabla de cifras existentes.

### RF-029 · Avisos útiles y configurables
- **Prioridad:** Should
- **Módulo:** Gastos
- **Estado:** aprobado

El sistema deberá poder avisar de: límites de presupuesto (RF-011), dinero total por debajo de un umbral, un gasto por encima de un importe, movimientos nuevos por clasificar tras sincronizar, un resumen semanal, la llegada de la nómina y un permiso bancario a punto de caducar. Cada tipo se podrá activar o desactivar y ajustar su umbral en Ajustes.
Todos los avisos enviados deberán quedar en un centro de avisos dentro de la app, con los no leídos marcados, también cuando el push no pueda llegar al dispositivo (RN-013).

### Módulo: Núcleo

### RF-013 · Casa en la navegación principal
- **Prioridad:** Must
- **Módulo:** Núcleo
- **Estado:** aprobado

Cuando el usuario abra la app, el sistema deberá mostrar el Resumen de gastos (lo que más se usa) y una pestaña **Casa** en la barra principal, junto a Resumen, Pendientes, Movimientos y Ajustes.
La pantalla de Casa deberá mostrar arriba cuántos aparatos están en marcha.

> Cambio 0.2.0: se descarta una pantalla de inicio aparte (UI-002) para no añadir un toque al uso diario de Gastos.

### RF-014 · Instalación como app (PWA)
- **Prioridad:** Must
- **Módulo:** Núcleo
- **Estado:** propuesto

Cuando el usuario abra la app en Chrome para Android con HTTPS, el sistema deberá poder instalarse en la pantalla de inicio como app (icono propio, pantalla completa sin barra del navegador) en el móvil y en la tablet.
El sistema deberá mostrar en Ajustes un botón «Instalar app» cuando el navegador lo permita.

### RF-015 · APK instalable
- **Prioridad:** Could
- **Módulo:** Núcleo
- **Estado:** propuesto

El sistema deberá poder generarse como archivo APK de Android con el mismo código de la web, para instalarlo pasando el archivo al dispositivo (sin Google Play).

### RF-016 · Modo panel para la tablet
- **Prioridad:** Should
- **Módulo:** Núcleo
- **Estado:** propuesto

Cuando el usuario active el modo panel en un dispositivo, el sistema deberá mostrar solo el módulo Casa a pantalla completa, con botones grandes, y mantener la pantalla encendida mientras la app esté abierta.
Mientras el modo panel esté activo, el sistema deberá pedir contraseña o PIN para abrir Gastos, Ajustes o salir del modo panel (ver Q-004).

### RF-030 · Arranque con animación
- **Prioridad:** Should
- **Módulo:** Núcleo
- **Estado:** aprobado

Cuando el usuario abra la app, el sistema deberá mostrar al instante una pantalla de arranque con la marca animada, sin esperar a que cargue el código, y retirarla con una transición en cuanto haya datos que enseñar (de caché o del servidor), como mucho a los 4 s.
Si el sistema operativo pide reducir el movimiento, la pantalla de arranque deberá aparecer sin animación.

### Módulo: Casa

### RF-017 · Conectar cuentas de fabricantes y servicios
- **Prioridad:** Must
- **Módulo:** Casa
- **Estado:** propuesto

Cuando el usuario conecte un proveedor (fabricante o servicio de música) desde Ajustes, el sistema deberá guardar sus credenciales cifradas en el servidor (token personal o autorización OAuth según el proveedor), descubrir sus aparatos y mostrar el estado de la conexión.
Si una conexión caduca o falla, entonces el sistema deberá mostrarlo en Ajustes y en los aparatos afectados con la acción «Reconectar».

### RF-018 · Lista de aparatos con su estado
- **Prioridad:** Must
- **Módulo:** Casa
- **Estado:** propuesto

El sistema deberá mostrar todos los aparatos conectados con su estado: encendido o apagado, programa en curso, tiempo restante, puerta abierta o cerrada e inicio remoto permitido o no.
Mientras la pantalla de Casa esté visible, el sistema deberá refrescar el estado periódicamente (RNF-009). Si no hay conexión, deberá mostrar el último estado conocido con su antigüedad.

### RF-019 · Lavadora: programa e inicio
- **Prioridad:** Must
- **Módulo:** Casa
- **Estado:** propuesto

Cuando el usuario elija un programa (y las opciones que el fabricante permita: temperatura, centrifugado...) y pulse «Iniciar», el sistema deberá enviar la orden a la lavadora según RN-005, RN-006 y RN-007.
Mientras la lavadora esté en marcha, el sistema deberá permitir pausar o detener si el fabricante lo permite.

### RF-020 · Lavavajillas: programa e inicio
- **Prioridad:** Must
- **Módulo:** Casa
- **Estado:** propuesto

Cuando el usuario elija un programa y pulse «Iniciar», el sistema deberá enviar la orden al lavavajillas según RN-005, RN-006 y RN-007, y permitir detenerlo si el fabricante lo permite.

### RF-021 · Inicio diferido
- **Prioridad:** Could
- **Módulo:** Casa
- **Estado:** propuesto

Donde el aparato admita inicio diferido, el sistema deberá permitir elegir a qué hora debe terminar (o empezar) el programa.

### RF-022 · Mando de la tele
- **Prioridad:** Must
- **Módulo:** Casa
- **Estado:** propuesto

El sistema deberá permitir apagar la tele, subir y bajar volumen, silenciar, cambiar de entrada o app y de canal, según lo que exponga su API.
Cuando el usuario intente encender la tele apagada, el sistema deberá hacerlo si el modelo lo permite; si no, deberá indicar por qué (ver Q-007).

### RF-023 · Música
- **Prioridad:** Must
- **Módulo:** Casa
- **Estado:** propuesto

El sistema deberá mostrar qué suena y permitir reproducir, pausar, pasar de canción, cambiar el volumen, elegir el altavoz o dispositivo de salida y poner una de las listas favoritas del usuario.

### RF-024 · Aviso de fin de ciclo
- **Prioridad:** Should
- **Módulo:** Casa
- **Estado:** propuesto

Cuando la lavadora o el lavavajillas terminen un programa, el sistema deberá enviar un aviso push a los dispositivos suscritos (RF-012) como máximo 5 minutos después (ver Q-005).

### RF-025 · Escenas de un toque
- **Prioridad:** Could
- **Módulo:** Casa
- **Estado:** propuesto

El sistema deberá permitir crear escenas con varias órdenes seguidas (p. ej. «Me voy»: apagar tele y pausar música) y lanzarlas con un toque desde Casa o desde el panel.

### RF-026 · Historial de acciones
- **Prioridad:** Should
- **Módulo:** Casa
- **Estado:** propuesto

El sistema deberá registrar cada orden enviada (aparato, acción, origen: app, panel o escena; fecha y resultado) y mostrar las últimas 100.

## Historias de usuario

### HU-001 · Entrar en mi app
- **Prioridad:** Must
- **Cubre:** RF-001

**Como** Eu **quiero** entrar con mi contraseña **para** que nadie más vea mis datos aunque la app esté en internet.

**Criterios de aceptación**
- **CA-1** Dado que hay contraseña configurada, Cuando abro la app sin sesión, Entonces veo el login y ninguna pantalla con datos.
- **CA-2** Dado el login, Cuando pongo la contraseña correcta, Entonces entro y la sesión se mantiene al cerrar y abrir la app.
- **CA-3** Dado varios intentos fallidos seguidos desde la misma IP, Cuando lo intento otra vez, Entonces se rechaza con un mensaje de espera.

**Casos límite:** token caducado a mitad de uso (vuelve al login sin perder la ruta); sin contraseña configurada en producción (no debe ocurrir, ver RNF-006).

### HU-002 · Tener mis bancos al día
- **Prioridad:** Must
- **Cubre:** RF-002, RF-003

**Como** Eu **quiero** conectar Sabadell y Revolut y que se sincronicen solos **para** no tener que meter gastos a mano.

**Criterios de aceptación**
- **CA-1** Dado que elijo Banco Sabadell, Cuando autorizo en el banco y vuelvo, Entonces veo «Banco conectado» y mis cuentas con saldo.
- **CA-2** Dado una cuenta conectada, Cuando deslizo hacia abajo, Entonces aparecen los movimientos nuevos y el indicador muestra «Sync · hace un momento».
- **CA-3** Dado un permiso que caduca en menos de 7 días, Cuando abro Bancos, Entonces veo el aviso y el botón para renovarlo.

**Casos límite:** el banco rechaza por límite de consultas diarias; reconexión con el mismo IBAN; vuelta del banco con `state` caducado o reutilizado.

### HU-003 · Cargar el histórico
- **Prioridad:** Must
- **Cubre:** RF-004

**Como** Eu **quiero** subir un extracto antiguo **para** tener meses anteriores a la conexión bancaria.

**Criterios de aceptación**
- **CA-1** Dado un extracto de Sabadell (`;`, decimales europeos), Cuando lo importo en una cuenta, Entonces se crean sus movimientos con importes correctos.
- **CA-2** Dado que importo el mismo extracto dos veces, Cuando termina, Entonces no se crean duplicados.

**Casos límite:** dos filas idénticas en el mismo extracto (son dos movimientos); Revolut con comisión y movimientos revertidos.

### HU-004 · Revisar pendientes en un minuto
- **Prioridad:** Must
- **Cubre:** RF-005, RF-006, RF-007

**Como** Eu **quiero** una cola de pendientes con atajos **para** clasificar lo que la app no reconoce sin pensar.

**Criterios de aceptación**
- **CA-1** Dado 15 pendientes, Cuando abro Pendientes, Entonces veo «Revisión · 01 / 15» y las 3 categorías que más uso como atajos.
- **CA-2** Dado un pendiente de un comercio, Cuando le asigno categoría, Entonces el siguiente movimiento de ese comercio se clasifica solo.
- **CA-3** Dado que me equivoco, Cuando pulso «Deshacer» en los 5 s siguientes, Entonces el movimiento vuelve a Pendientes y la regla aprendida se descarta.
- **CA-4** Dado un Bizum a una persona, Cuando entra, Entonces queda en Pendientes y asignarlo no crea reglas (RN-001).

### HU-005 · Saber en qué se me va el dinero
- **Prioridad:** Must
- **Cubre:** RF-008, RF-009, RF-010

**Como** Eu **quiero** ver el mes por categorías y compararlo **para** decidir dónde recortar.

**Criterios de aceptación**
- **CA-1** Dado movimientos clasificados este mes, Cuando abro el Resumen, Entonces veo el neto por categoría ordenado de mayor a menor y la comparación con el mes pasado hasta el mismo día.
- **CA-2** Dado una devolución en una categoría de gasto, Cuando veo el Resumen, Entonces resta del gasto de esa categoría (RN-003).
- **CA-3** Dado que toco una categoría, Cuando se abre su detalle, Entonces veo entradas, salidas, neto, 12 meses y sus comercios.

### HU-006 · Límites con aviso
- **Prioridad:** Should
- **Cubre:** RF-011, RF-012

**Como** Eu **quiero** poner un límite por categoría y que me avise **para** no pasarme sin darme cuenta.

**Criterios de aceptación**
- **CA-1** Dado un límite de 200 € en Restaurantes, Cuando el gasto del mes cruza 160 €, Entonces recibo un aviso del 80 % en el móvil.
- **CA-2** Dado que en una sola sincronización cruzo el 80 % y el 100 %, Cuando se revisan los límites, Entonces recibo un único aviso.
- **CA-3** Dado los avisos activados, Cuando pulso «Enviar prueba», Entonces llega un aviso al dispositivo.

### HU-007 · Abrir la app y elegir qué hacer
- **Prioridad:** Must
- **Cubre:** RF-013, RF-014

**Como** Eu **quiero** tener la app instalada con un icono y una pantalla de inicio **para** llegar a la casa o a los gastos en un toque.

**Criterios de aceptación**
- **CA-1** Dado Chrome en Android con la app en HTTPS, Cuando pulso «Instalar app», Entonces aparece el icono en la pantalla de inicio y se abre sin barra del navegador.
- **CA-2** Dado la app instalada, Cuando la abro, Entonces veo el Resumen y la pestaña Casa en la barra; en Casa, cuántos aparatos están en marcha.
- **CA-3** Dado que el móvil no tiene conexión, Cuando abro la app, Entonces se ve el último estado conocido con su antigüedad.

### HU-008 · Instalar con un archivo
- **Prioridad:** Could
- **Cubre:** RF-015

**Como** Eu **quiero** un APK **para** instalar la app en la tablet sin depender del navegador.

**Criterios de aceptación**
- **CA-1** Dado el APK generado, Cuando lo paso a la tablet y lo instalo (permitiendo orígenes desconocidos), Entonces la app abre y funciona igual que la versión web.

### HU-009 · La tablet como panel de casa
- **Prioridad:** Should
- **Cubre:** RF-016

**Como** Eu **quiero** dejar la tablet en modo panel **para** controlar la casa sin que se vean mis gastos.

**Criterios de aceptación**
- **CA-1** Dado el modo panel activo, Cuando miro la tablet, Entonces solo veo Casa con botones grandes y la pantalla no se apaga.
- **CA-2** Dado el modo panel activo, Cuando intento abrir Gastos o Ajustes, Entonces se pide contraseña o PIN.

### HU-010 · Conectar mis aparatos
- **Prioridad:** Must
- **Cubre:** RF-017, RF-018

**Como** Eu **quiero** conectar las cuentas de las marcas una vez **para** ver todos mis aparatos en una lista.

**Criterios de aceptación**
- **CA-1** Dado una cuenta de fabricante, Cuando la conecto en Ajustes, Entonces aparecen sus aparatos en Casa con su estado actual.
- **CA-2** Dado un token caducado, Cuando abro Casa, Entonces los aparatos de ese proveedor muestran «Sin conexión · Reconectar» y el resto funciona.
- **CA-3** Dado la pantalla de Casa abierta, Cuando la lavadora cambia de fase, Entonces el estado se actualiza sin recargar (en el intervalo de RNF-009).

### HU-011 · Poner la lavadora desde el sofá
- **Prioridad:** Must
- **Cubre:** RF-019, RF-021

**Como** Eu **quiero** elegir el programa y arrancar la lavadora desde el móvil **para** no tener que ir a la máquina.

**Criterios de aceptación**
- **CA-1** Dado la lavadora con inicio remoto permitido, Cuando elijo «Algodón 40 °» y confirmo, Entonces arranca y veo el tiempo restante.
- **CA-2** Dado la lavadora sin inicio remoto permitido, Cuando abro su ficha, Entonces el botón «Iniciar» está desactivado y se explica cómo activarlo en la máquina (RN-005).
- **CA-3** Dado que el fabricante no confirma la orden en 10 s, Cuando pasa ese tiempo, Entonces veo «Orden no confirmada» y el estado real consultado de nuevo (RN-007).

**Casos límite:** puerta abierta; programa no disponible por API; lavadora apagada; dos órdenes seguidas (doble toque).

### HU-012 · Lavavajillas antes de dormir
- **Prioridad:** Must
- **Cubre:** RF-020, RF-021

**Como** Eu **quiero** poner el lavavajillas desde la cama **para** que esté limpio por la mañana.

**Criterios de aceptación**
- **CA-1** Dado el lavavajillas con inicio remoto permitido, Cuando elijo «Eco» y confirmo, Entonces arranca y aparece en Inicio como «en marcha».
- **CA-2** Dado un aparato con inicio diferido, Cuando elijo «terminar a las 7:00», Entonces el aparato muestra el inicio programado.

### HU-013 · Mando de la tele
- **Prioridad:** Must
- **Cubre:** RF-022

**Como** Eu **quiero** controlar la tele desde el móvil **para** no buscar el mando.

**Criterios de aceptación**
- **CA-1** Dado la tele encendida, Cuando pulso volumen + tres veces, Entonces el volumen sube tres pasos.
- **CA-2** Dado la tele encendida, Cuando elijo una entrada o app, Entonces la tele cambia a ella.
- **CA-3** Dado la tele apagada y un modelo que no permite encendido remoto, Cuando pulso encender, Entonces se explica por qué no es posible.

### HU-014 · Poner música
- **Prioridad:** Must
- **Cubre:** RF-023

**Como** Eu **quiero** poner mis listas en el altavoz de casa desde la app **para** no cambiar de app.

**Criterios de aceptación**
- **CA-1** Dado mi cuenta de música conectada, Cuando abro Música, Entonces veo qué suena y en qué dispositivo.
- **CA-2** Dado una lista favorita, Cuando la toco y elijo el altavoz, Entonces empieza a sonar allí.
- **CA-3** Dado música sonando, Cuando pulso pausa, Entonces se pausa en menos de 2 s.

### HU-015 · Saber cuándo ha terminado
- **Prioridad:** Should
- **Cubre:** RF-024

**Como** Eu **quiero** un aviso cuando acabe la lavadora o el lavavajillas **para** tender o vaciar a tiempo.

**Criterios de aceptación**
- **CA-1** Dado una lavadora en marcha y los avisos activados, Cuando termina, Entonces recibo «Lavadora terminada» en el móvil en menos de 5 minutos.
- **CA-2** Dado un ciclo ya avisado, Cuando se vuelve a revisar, Entonces no llega un segundo aviso.

### HU-016 · Escenas
- **Prioridad:** Could
- **Cubre:** RF-025

**Como** Eu **quiero** botones como «Me voy» **para** hacer varias cosas de una vez.

**Criterios de aceptación**
- **CA-1** Dado la escena «Me voy» (apagar tele, pausar música), Cuando la lanzo, Entonces se ejecutan las dos órdenes y veo el resultado de cada una.
- **CA-2** Dado que una orden de la escena falla, Cuando termina, Entonces las demás se ejecutan igualmente y se muestra cuál falló.

### HU-017 · Ver qué se ha hecho
- **Prioridad:** Should
- **Cubre:** RF-026

**Como** Eu **quiero** un historial de órdenes **para** saber si algo se envió y qué respondió el aparato.

**Criterios de aceptación**
- **CA-1** Dado varias órdenes enviadas, Cuando abro el historial, Entonces veo las últimas 100 con aparato, acción, origen, hora y resultado.

### HU-018 · Saber cuánto dinero tengo
- **Prioridad:** Must
- **Cubre:** RF-027

**Como** Eu **quiero** ver en una sola cifra el dinero de Sabadell y Revolut **para** saber con cuánto cuento hasta la nómina.

**Criterios de aceptación**
- **CA-1** Dado Sabadell con 120,50 € y Revolut con 35,25 € según el banco, Cuando abro el Resumen, Entonces veo «Tu dinero · 155,75 €» y, al tocarlo, el desglose por cuenta con la hora de cada saldo.
- **CA-2** Dado un bolsillo de Revolut en florines, Cuando se suma al total, Entonces cuenta convertido a euros (RN-010).
- **CA-3** Dado una cuenta sin conexión con saldo de referencia de 100 € el día 10, Cuando entra un gasto de 20 € con fecha 12, Entonces esa cuenta muestra 80 €.
- **CA-4** Dado el historial de movimientos, Cuando abro Mi dinero, Entonces veo la evolución de los últimos 12 meses y la previsión a fin de mes.

**Casos límite:** saldo del banco de hace horas (se ve su hora); cuenta excluida del total; ninguna cuenta con saldo (se pide escribirlo); los dos bolsillos de Revolut con el mismo IBAN (RN-012).

### HU-019 · Ver mi mes de un vistazo
- **Prioridad:** Must
- **Cubre:** RF-028

**Como** Eu **quiero** ver mi mes en gráficos claros **para** entender en qué días y en qué cosas se me va el dinero.

**Criterios de aceptación**
- **CA-1** Dado el mes en curso, Cuando abro el Resumen, Entonces veo la curva del gasto acumulado frente a un mes normal y al mes pasado, con el día de hoy marcado.
- **CA-2** Dado el calendario del mes, Cuando toco un día, Entonces veo sus movimientos y su total.
- **CA-3** Dado una categoría en la que este mes gasto más que de media, Cuando miro el mes, Entonces aparece con «+X € sobre tu media».
- **CA-4** Dado Mes a mes, Cuando lo abro, Entonces veo 12 barras mensuales apiladas por categoría y puedo tocar un mes para verlo.

### HU-020 · Avisos que me sirven
- **Prioridad:** Should
- **Cubre:** RF-029, RF-012

**Como** Eu **quiero** que el móvil me avise de lo importante (poco dinero, un gasto grande, cosas por clasificar) **para** reaccionar a tiempo sin abrir la app.

**Criterios de aceptación**
- **CA-1** Dado el aviso de dinero bajo a 50 €, Cuando mi dinero total baja de 50 €, Entonces recibo un aviso y no otro hasta que vuelva a superar el umbral.
- **CA-2** Dado el umbral de gasto grande en 100 €, Cuando entra un gasto de 150 €, Entonces recibo «Gasto de 150 € en <comercio>».
- **CA-3** Dado avisos que no llegaron al móvil, Cuando abro la app, Entonces los veo en el centro de avisos marcados como no leídos.
- **CA-4** Dado que desactivo un tipo de aviso, Cuando ocurre su hecho, Entonces no recibo ese aviso.

### HU-021 · Abrir la app sin esperar
- **Prioridad:** Should
- **Cubre:** RF-030

**Como** Eu **quiero** que la app se abra al momento y con una animación cuidada **para** que se sienta rápida y propia.

**Criterios de aceptación**
- **CA-1** Dado la app instalada, Cuando la abro, Entonces aparece al instante la pantalla de arranque con la marca animada y en menos de 1 s veo el Resumen con los datos guardados.
- **CA-2** Dado «reducir movimiento» activado en el móvil, Cuando abro la app, Entonces la pantalla de arranque aparece sin animación.

## Reglas de negocio

### RN-001 · Bizum a personas
Los Bizum a personas («PAGO BIZUM X», «Bizum payment to: X», importe negativo) nunca se clasifican solos ni enseñan reglas: los asigna el usuario. Los Bizum a comercios («Bizum purchase at: X») sí se clasifican por el comercio.

### RN-002 · Prioridad de clasificación
Reglas aprendidas (prioridad 100) > comercios conocidos del usuario (200, solo en su base de datos, nunca en el repositorio) > reglas por defecto (500, por palabra entera). Al aprender se usa el comercio (`merchant_key`), nunca la primera palabra de la descripción.

### RN-003 · Tipos de categoría y cálculo neto
`gasto`, `ingreso` y `traspaso`. Los traspasos (entre cuentas propias) no cuentan ni como gasto ni como ingreso. Es traspaso lo que lleva tu nombre en el concepto, o lo que sale hacia una cuenta a tu nombre; lo que entra con tu nombre solo como receptor (una nómina) no lo es. Cada categoría cuenta su neto: las devoluciones restan del gasto de su categoría; el neto va a gastos o ingresos según su signo. Cada fila muestra además entradas y salidas.

### RN-004 · Avisos de presupuesto
Avisos al cruzar el 80 % y el 100 %, una vez por categoría y mes. Si se cruzan los dos a la vez, un solo aviso. Al cambiar un límite, lo ya superado se marca como avisado sin enviar. La base del % es un valor fijo o, si es 0, la media de ingresos de los 3 meses completos anteriores.

### RN-005 · Inicio remoto
Solo se envía una orden de inicio de programa si el aparato informa que el inicio remoto está permitido (y la puerta cerrada, si lo informa). Si no, la app desactiva «Iniciar» y explica cómo activarlo en el aparato. Muchos fabricantes exigen activarlo en la máquina antes de cada uso: la app no lo puede saltar.

### RN-006 · Confirmación de órdenes con efecto físico
Iniciar o detener lavadora y lavavajillas pide confirmación con un resumen («Lavadora · Algodón 40 ° · 1 h 59 min · ¿Iniciar?»). Las órdenes reversibles e inmediatas (volumen, pausa, siguiente canción, apagar tele) no piden confirmación.

### RN-007 · Nunca asumir éxito
Tras enviar una orden, la app muestra «Enviando…» y vuelve a consultar el estado. Si el fabricante no confirma en 10 s, la orden queda como «no confirmada» y se muestra el estado real. Se ignoran toques repetidos mientras una orden del mismo aparato está en curso.

### RN-008 · Datos personales fuera del repositorio
Comercios conocidos, tokens, claves `.pem`, `.env` y bases de datos nunca se suben al repositorio.

### RN-009 · Credenciales de proveedores
Los tokens de fabricantes y servicios solo viven cifrados en el servidor. Nunca se envían al navegador ni aparecen en logs.

### RN-010 · Todo en euros
Las sumas y los saldos se hacen en euros. Un movimiento en otra moneda (p. ej. el bolsillo de florines de Revolut) se convierte con el cambio de referencia del BCE de su fecha, o el último publicado antes. Si no hay cambio disponible, no entra en las sumas y se marca «sin cambio». Del BCE solo se descargan sus cambios públicos: no se envía ningún dato del usuario.

### RN-011 · Saldo total
El saldo de una cuenta conectada es el que da el banco en la última sincronización (el disponible si lo hay; si no, el contable), con su fecha y hora. El de una cuenta sin conexión es el saldo de referencia que escribe el usuario, con su fecha, más los movimientos con fecha posterior; los de ese día o anteriores se consideran ya incluidos. El total suma en euros las cuentas incluidas: los traspasos entre cuentas propias se compensan solos. La evolución se reconstruye hacia atrás desde el saldo actual restando los movimientos.

### RN-012 · Cuentas y bolsillos
Una cuenta se identifica por su `uid` del banco: dos cuentas con el mismo IBAN y distinta moneda (bolsillos de Revolut) son cuentas distintas. Al reconectar un banco, una cuenta nueva solo se fusiona con una anterior si viene de otra conexión y coincide en IBAN y moneda. Las cuentas de una conexión vigente que falten en la base de datos se recuperan solas en la siguiente sincronización.

### RN-013 · Avisos sin ruido
Cada aviso se envía una sola vez por hecho (el mismo cruce de umbral, el mismo movimiento o la misma semana) y respeta las preferencias de su tipo. Los avisos programados salen como mucho dos veces al día, con las sincronizaciones de la mañana y de la tarde. Todos quedan en el centro de avisos, que guarda los últimos 200.

## Estados de las entidades principales

Orden enviada a un aparato (`DeviceCommand`):

```mermaid
stateDiagram-v2
  [*] --> enviando
  enviando --> confirmada: el aparato refleja el cambio
  enviando --> fallida: el proveedor devuelve error
  enviando --> no_confirmada: 10 s sin reflejo (RN-007)
  no_confirmada --> confirmada: una consulta posterior lo refleja
```

Ciclo de lavadora o lavavajillas (normalizado entre fabricantes):

```mermaid
stateDiagram-v2
  [*] --> apagado
  apagado --> listo: encendido
  listo --> en_marcha: inicio (local o remoto)
  listo --> programado: inicio diferido
  programado --> en_marcha
  en_marcha --> pausado
  pausado --> en_marcha
  en_marcha --> terminado
  terminado --> listo: puerta abierta / nuevo programa
  en_marcha --> error
```

## Flujos principales

Poner la lavadora desde el móvil:

```mermaid
sequenceDiagram
  actor Eu
  participant App
  participant API as Backend (FastAPI)
  participant Fab as Nube del fabricante
  Eu->>App: Casa › Lavadora › Algodón 40 °
  App->>API: GET estado del aparato
  API->>Fab: estado actual
  Fab-->>API: inicio remoto permitido, puerta cerrada
  App->>Eu: ¿Iniciar? (RN-006)
  Eu->>App: Confirmar
  App->>API: POST orden start_program
  API->>Fab: orden con token cifrado (RN-009)
  Fab-->>API: aceptada
  API-->>App: orden enviando
  App->>API: consulta de estado (hasta 10 s)
  API-->>App: en marcha · 1 h 59 min → confirmada
```

## Notificaciones

| Evento | Destinatario | Canal | Contenido | Se puede desactivar |
|---|---|---|---|---|
| Presupuesto al 80 % / 100 % | Eu | Web Push + centro de avisos | Categoría, gastado y límite | Sí (Ajustes → Avisos) |
| Dinero total por debajo del umbral (50 € por defecto) | Eu | Web Push + centro de avisos | «Te quedan 38 € entre tus cuentas» | Sí, con umbral |
| Gasto grande (100 € por defecto) | Eu | Web Push + centro de avisos | Importe, comercio y cuenta | Sí, con umbral |
| Movimientos nuevos por clasificar | Eu | Web Push + centro de avisos | «6 movimientos nuevos · 2 por clasificar» | Sí |
| Resumen semanal (domingo por la tarde) | Eu | Web Push + centro de avisos | Gastado en la semana y frente a lo habitual | Sí |
| Nómina recibida | Eu | Web Push + centro de avisos | Importe y dinero total tras cobrar | Sí |
| Permiso bancario a punto de caducar | Eu | Aviso en la app (Bancos) + Web Push a 7 y a 1 día | Banco y fecha | Sí (el aviso en Bancos no) |
| Lavadora o lavavajillas terminado | Eu | Web Push | «Lavadora terminada · hace 2 min» | Sí (por aparato) |
| Conexión con fabricante caída | Eu | Aviso en la app (Ajustes y Casa) | Proveedor y acción «Reconectar» | No |
