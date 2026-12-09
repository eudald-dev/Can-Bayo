# Puesta en marcha — lista paso a paso

Ve marcando las casillas (`[x]`). Las fases están en orden: no pases a la siguiente sin
terminar la anterior. Lo que era **código pendiente ya está hecho** (marcado con ✅); lo que
queda son pasos que solo puedes hacer tú (tu PC, tu cuenta de Enable Banking, tu banco).

---

## Fase 1 — Tenerlo funcionando en tu PC (un solo comando)

- [ ] Tener instalados **Python 3.10+** (python.org, marca *Add to PATH*) y **Node.js LTS** (nodejs.org).
- [ ] Traer lo último: `git pull` en la rama `claude/expense-tracking-app-27bjma`.
- [ ] En VS Code: **Archivo → Abrir carpeta…** → la carpeta `Can-Bayo` (la raíz del repo).
      Acepta instalar las extensiones recomendadas (Python, Angular, Claude Code).
- [ ] Pulsar **`Ctrl+Shift+B`** (tarea *Mis Gastos: arrancar*).
      O en una terminal, desde la raíz: `python gastos/arrancar.py`.
      La primera vez instala todo (≈1–2 min), crea `gastos/backend/.env` con una clave de
      sesión segura y abre <http://localhost:4200>. `Ctrl+C` en esa terminal lo para.
- [ ] Comprobar los tests: `Ctrl+Shift+P` → *Run Task* → **Mis Gastos: tests** → todos en verde.

## Fase 2 — Seguridad (antes de meter datos reales)

- [ ] En `gastos/backend/.env`, poner una contraseña para entrar: `APP_PASSWORD=una-contraseña-larga`
      (la clave de sesión `JWT_SECRET` ya la generó el arranque).
- [ ] Parar (`Ctrl+C`) y volver a arrancar (`Ctrl+Shift+B`): la app pide la contraseña.
- [ ] Comprobar que **`.env` y el `.pem` NO salen** en `git status` (están en `.gitignore`).
- [ ] Guardar una copia del `.pem` en un sitio seguro (gestor de contraseñas, USB…):
      Enable Banking **no permite volver a descargarlo**.

## Fase 3 — Probar la conexión bancaria en Sandbox (bancos de prueba)

- [ ] Copiar el `.pem` de tu aplicación Sandbox a `gastos/backend/enablebanking_private.pem`.
- [ ] En el `.env`:
  ```
  ENABLE_APPLICATION_ID=bf2aeec4-4657-4fc8-be56-eec32d3bedf2
  ENABLE_PRIVATE_KEY_PATH=./enablebanking_private.pem
  ENABLE_REDIRECT_URL=http://localhost:4200/conexion/callback
  ```
- [ ] Reiniciar (`Ctrl+C` y `Ctrl+Shift+B`) → <http://localhost:8000/api/health> dice `"enable_banking_configurado": true`.
      (El arranque avisa si falta el Application ID o no encuentra el `.pem`.)
- [ ] En la app: **Bancos** → "Todos los países" → **Mock ASPSP** → autorizar → vuelve con
      "¡Banco conectado!" y aparecen cuentas y movimientos de prueba.
- [ ] Probar **Sincronizar** (deslizar hacia abajo o botón ↻) sin errores.
- [ ] Si algo falla: copia el error que sale en la app o en la terminal del backend y pásaselo
      a Claude Code (el conector se probó con respuestas simuladas del formato oficial; puede
      que haya que ajustar algún detalle con la API real).

## Fase 4 — Empezar limpio (borrar los datos de prueba)

- [ ] Parar el backend y **borrar `gastos/backend/gastos.db`** (contiene los datos de ejemplo
      de `seed_demo.py`, los CSV de prueba y las cuentas del Sandbox). Al arrancar se crea
      vacía, con las categorías por defecto.
- [ ] No volver a ejecutar `seed_demo.py` en la base de datos real.

## Fase 5 — Conectar tus bancos de verdad (Sabadell y Revolut)

- [ ] En el Control Panel de Enable Banking (<https://enablebanking.com/cp/applications>)
      crear una **segunda aplicación en *Production*** (la Sandbox no ve bancos reales).
      Para uso personal queda en modo restringido: solo podrás leer **las cuentas que
      vincules tú** en el panel.
- [ ] Rellenar lo que pida su formulario. Para Production es posible que exija:
      redirect en **HTTPS**, email y URLs de privacidad/términos. Si exige HTTPS, haz antes la
      **Fase 7** (acceso desde el móvil) y usa esa dirección.
- [ ] Guardar el nuevo `.pem` (y su copia de seguridad) y apuntar el nuevo **Application ID**.
- [ ] Vincular en el panel tus cuentas de **Sabadell** y **Revolut** (según te indique el panel).
- [ ] Cambiar en el `.env` `ENABLE_APPLICATION_ID`, `ENABLE_PRIVATE_KEY_PATH` y
      `ENABLE_REDIRECT_URL` por los de la aplicación de Production. Reiniciar el backend.
- [ ] En la app: **Bancos** → "España" → **Banco Sabadell** → login + 2FA en tu banco → vuelve conectado.
- [ ] Repetir con **Revolut**.
- [ ] Revisar en **Bancos → Permisos** la fecha de caducidad (máx. ~90 días, es ley PSD2).

## Fase 6 — Histórico antiguo con CSV (opcional)

La conexión bancaria trae **los últimos 90 días**. Para meses anteriores:

- [ ] Descargar de Sabadell y Revolut el extracto **solo de las fechas anteriores** a lo que ya
      trajo la conexión. ⚠️ Si importas un CSV que se solapa con lo descargado por el banco,
      **los movimientos se duplicarán** (no se reconocen como el mismo movimiento).
- [ ] **Importar CSV** → elegir cuenta → subir el archivo.
- [ ] Repasar **Pendientes** y clasificarlos (la app aprende y los parecidos se clasifican solos).

## Fase 7 — Usarla desde el móvil

Elige **una** opción:

**Opción A — En casa, con el PC encendido**
- [ ] Arrancar con `Ctrl+Shift+P` → *Run Task* → **Mis Gastos: arrancar para el móvil**
      (o `python gastos/arrancar.py --movil`). Compila la app y la sirve en un solo servidor;
      en la terminal te dice la dirección para el móvil, p. ej. `http://192.168.1.40:8000`.
- [ ] Abrirla en el móvil (misma wifi) y añadirla a la pantalla de inicio
      (Safari → Compartir → *Añadir a pantalla de inicio*; Chrome → *Instalar app*).
- [ ] Para conectar el banco desde el móvil: registrar en Enable Banking el redirect que te
      indica el arranque (`http://TU-IP:8000/conexion/callback`) y ponerlo en `ENABLE_REDIRECT_URL`.
- [ ] Si Windows pregunta por el **firewall** al arrancar, permitir el acceso en redes privadas.

**Opción B — Desde cualquier sitio (recomendada para el día a día)**
- [x] ✅ El backend ya **sirve la app compilada** (un solo servidor y puerto: lo hace `--movil`).
- [ ] Elegir dónde corre: tu PC siempre encendido, un mini-PC/Raspberry Pi o un servidor.
- [ ] Darle **HTTPS** y acceso desde el móvil. Lo más sencillo y privado: **Tailscale**
      (gratis, solo tus dispositivos ven la app; `tailscale serve` le pone HTTPS).
- [ ] Usar esa dirección HTTPS como redirect en Enable Banking y en `ENABLE_REDIRECT_URL`.
- [ ] Opcional: pasar la base de datos a **Supabase** (`DATABASE_URL`, ver README) en vez del
      fichero SQLite.

## Fase 8 — Que funcione solo ✅ (ya hecho en el código)

- [x] **Sincronización automática** cada 4 horas dentro del backend, sin cron
      (`AUTO_SYNC_HOURS` en el `.env`; funciona mientras el backend esté encendido).
      A mano: tarea **Mis Gastos: sincronizar el banco ahora** (`python -m app.sync`).
- [x] **Copia de seguridad diaria** de `gastos.db` en `gastos/backend/backups/` (guarda las
      últimas 30). A mano: tarea **Mis Gastos: copia de seguridad**.
- [x] **Migraciones**: si una versión nueva añade columnas, tu base de datos se actualiza
      sola al arrancar, sin perder datos.
- [x] **Aviso en el Resumen** cuando a un banco le queden 10 días o menos de permiso.
- [x] **Reconectar un banco no duplica movimientos** (se fusiona la cuenta antigua).
- [ ] Copiar de vez en cuando la carpeta `backups/` fuera del PC (nube, USB).

## Fase 9 — Mejoras para más adelante

- [ ] Presupuestos por categoría con aviso al pasarte.
- [ ] Editar reglas aprendidas (ver/borrar qué comercio va a qué categoría).
- [ ] Notificaciones push de pendientes al final del día.
- [ ] Exportar a Excel/CSV.

---

## Rutina diaria (cuando ya esté en marcha)

1. Abrir la app → deslizar hacia abajo para actualizar.
2. **Pendientes** → clasificar lo que falte (cada vez serán menos: la app aprende).
3. Cada ~90 días: **Bancos** → volver a conectar cada banco cuando caduque el permiso.
