# Puesta en marcha — lista paso a paso

Ve marcando las casillas (`[x]`). Las fases están en orden: no pases a la siguiente sin
terminar la anterior. Las tareas marcadas con 🛠️ son **código que falta por hacer**; puedes
pedírselas a Claude Code en VS Code (está todo el contexto en `CLAUDE.md`).

---

## Fase 1 — Tenerlo funcionando en tu PC

- [ ] Traer lo último: `git pull` en la rama `claude/expense-tracking-app-27bjma`.
- [ ] Comprobar que tienes **Python 3.11+** (`python --version`) y **Node 20+** (`node --version`).
- [ ] Backend:
  ```bash
  cd gastos/backend
  python -m venv .venv
  # Windows: .venv\Scripts\Activate.ps1   ·   Mac/Linux: source .venv/bin/activate
  pip install -r requirements.txt
  ```
- [ ] Crear `gastos/backend/.env` copiando `.env.example`.
- [ ] Frontend: `cd gastos/frontend && npm install`.
- [ ] Arrancar backend (`uvicorn app.main:app --reload --port 8000`) y frontend (`npm start`) en dos terminales.
- [ ] Abrir <http://localhost:8000/api/health> → responde `"ok": true`.
- [ ] Abrir <http://localhost:4200> → se ve la app.
- [ ] Pasar los tests: `cd gastos/backend && pytest -q` → todos en verde.

## Fase 2 — Seguridad (antes de meter datos reales)

- [ ] En el `.env`, poner una contraseña para entrar: `APP_PASSWORD=una-contraseña-larga`.
- [ ] Generar una clave de sesión **fija** (si no, tendrás que volver a entrar cada vez que
      reinicies el backend) y ponerla en `JWT_SECRET=`:
  ```bash
  python -c "import secrets; print(secrets.token_hex(32))"
  ```
- [ ] Reiniciar el backend y comprobar que la app pide la contraseña.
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
- [ ] Reiniciar el backend → <http://localhost:8000/api/health> dice `"enable_banking_configurado": true`.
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

**Opción A — En casa, con el PC encendido (sin cambios de código)**
- [ ] Arrancar el frontend con `npm run start:movil` y averiguar la IP del PC
      (`ipconfig` en Windows), p. ej. `192.168.1.40`.
- [ ] Abrir en el móvil `http://192.168.1.40:4200` (misma wifi).
- [ ] Para conectar el banco desde el móvil: registrar en Enable Banking el redirect
      `http://192.168.1.40:4200/conexion/callback` y ponerlo en `ENABLE_REDIRECT_URL`
      (en el móvil `localhost` no funciona).
- [ ] Añadir la app a la pantalla de inicio (Safari → Compartir → *Añadir a pantalla de
      inicio*; Chrome → *Instalar app*).

**Opción B — Desde cualquier sitio (recomendada para el día a día)**
- [ ] 🛠️ Hacer que el backend **sirva la app compilada** (`npm run build` → FastAPI sirve
      `frontend/dist/frontend/browser` con fallback a `index.html`). Así hay un solo servidor
      y un solo puerto. Ahora mismo solo funciona con `ng serve`, que es para desarrollo.
- [ ] Elegir dónde corre: tu PC siempre encendido, un mini-PC/Raspberry Pi o un servidor.
- [ ] Darle **HTTPS** y acceso desde el móvil. Lo más sencillo y privado: **Tailscale**
      (gratis, solo tus dispositivos ven la app; `tailscale serve` le pone HTTPS).
- [ ] Usar esa dirección HTTPS como redirect en Enable Banking y en `ENABLE_REDIRECT_URL`.
- [ ] Opcional: pasar la base de datos a **Supabase** (`DATABASE_URL`, ver README) en vez del
      fichero SQLite.

## Fase 8 — Que funcione solo (tareas de código pendientes)

- [ ] 🛠️ **Sincronización automática** cada pocas horas. Ojo: el ejemplo de cron del README
      no sirve si tienes contraseña (la API pide login). Mejor: un script
      `python -m app.sync` que sincronice sin pasar por HTTP (para el cron / Programador de
      tareas de Windows) o un planificador dentro del backend.
- [ ] 🛠️ **Copias de seguridad** de `gastos.db` (si sigues con SQLite): copiarla a diario a
      otra carpeta/nube.
- [ ] 🛠️ **Migraciones de base de datos** (Alembic): ahora las tablas se crean solas, pero si
      en el futuro se añade una columna a una tabla existente **no se aplica sola** en tu
      base de datos real.
- [ ] 🛠️ Aviso visible cuando falten pocos días para que caduque el permiso del banco
      (ahora solo se ve en Bancos → Permisos).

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
