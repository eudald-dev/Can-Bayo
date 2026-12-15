# Puesta en marcha — lista paso a paso

Ve marcando las casillas (`[x]`). Las fases están en orden: no pases a la siguiente sin
terminar la anterior. Lo que era **código pendiente ya está hecho** (marcado con ✅); lo que
queda son pasos que solo puedes hacer tú (tu PC, tu cuenta de Enable Banking, tu banco).

---

## Fase 1 — Tenerlo funcionando en tu PC (un solo comando)

- [x] Tener instalados **Python 3.10+** (python.org, marca *Add to PATH*) y **Node.js LTS** (nodejs.org).
- [x] Traer lo último: `git pull` en la rama `claude/expense-tracking-app-27bjma`.
- [x] En VS Code: **Archivo → Abrir carpeta…** → la carpeta `Can-Bayo` (la raíz del repo).
      Acepta instalar las extensiones recomendadas (Python, Angular, Claude Code).
- [x] Pulsar **`Ctrl+Shift+B`** (tarea *Mis Gastos: arrancar*).
      O en una terminal, desde la raíz: `python gastos/arrancar.py`.
      La primera vez instala todo (≈1–2 min), crea `gastos/backend/.env` con una clave de
      sesión segura y abre <http://localhost:4200>. `Ctrl+C` en esa terminal lo para.
- [x] Comprobar los tests: `Ctrl+Shift+P` → *Run Task* → **Mis Gastos: tests** → todos en verde.

## Fase 2 — Seguridad (antes de meter datos reales)

- [ ] En `gastos/backend/.env`, poner una contraseña para entrar: `APP_PASSWORD=una-contraseña-larga`
      (la clave de sesión `JWT_SECRET` ya la generó el arranque).
- [ ] Parar (`Ctrl+C`) y volver a arrancar (`Ctrl+Shift+B`): la app pide la contraseña.
- [x] Comprobar que **`.env` y el `.pem` NO salen** en `git status` (están en `.gitignore`).
- [ ] Guardar una copia del `.pem` en un sitio seguro (gestor de contraseñas, USB…):
      Enable Banking **no permite volver a descargarlo**.

## Fase 3 — Probar la conexión bancaria en Sandbox (bancos de prueba)

- [x] Copiar el `.pem` de tu aplicación Sandbox a `gastos/backend/enablebanking_private.pem`.
- [x] En el `.env`:
  ```
  ENABLE_APPLICATION_ID=bf2aeec4-4657-4fc8-be56-eec32d3bedf2
  ENABLE_PRIVATE_KEY_PATH=./enablebanking_private.pem
  ENABLE_REDIRECT_URL=http://localhost:4200/conexion/callback
  ```
- [x] Reiniciar (`Ctrl+C` y `Ctrl+Shift+B`) → <http://localhost:8000/api/health> dice `"enable_banking_configurado": true`.
      (El arranque avisa si falta el Application ID o no encuentra el `.pem`.)
- [ ] En la app: **Bancos** → "Todos los países" → **Mock ASPSP** → autorizar → vuelve con
      "¡Banco conectado!" y aparecen cuentas y movimientos de prueba.
- [ ] Probar **Sincronizar** (deslizar hacia abajo o botón ↻) sin errores.
- [ ] Si algo falla: copia el error que sale en la app o en la terminal del backend y pásaselo
      a Claude Code (el conector se probó con respuestas simuladas del formato oficial; puede
      que haya que ajustar algún detalle con la API real).

## Fase 4 — Empezar limpio (borrar los datos de prueba)

- [x] ✅ Base de datos limpia (9 dic 2026): sin movimientos, con las categorías por defecto.
      Los tests ya no tocan `gastos.db` (usan una base temporal).
- [ ] No volver a ejecutar `seed_demo.py` en la base de datos real.

## Fase 4B — Publicarla en internet gratis (Vercel + Supabase)

✅ **El código ya está preparado** (15 dic 2026): `vercel.json` con web + API en un solo
proyecto, base de datos Supabase por el *pooler*, sincronización diaria por cron, claves en
variables de entorno, la app publicada **no sirve datos sin contraseña** y
`https://TU-PROYECTO.vercel.app/api/health` te dice en `pendiente_configurar` qué falta.
Lo que queda son tus cuentas y tus claves:

**A. Base de datos en Supabase** (gratis)
- [ ] <https://supabase.com> → **New project** → región **Europa (Frankfurt)** → guarda la
      contraseña de la base de datos en tu gestor de contraseñas.
- [ ] **Connect** → copia la cadena **Transaction pooler** (puerto **6543**) y sustituye
      `[YOUR-PASSWORD]`. Esta es la `DATABASE_URL` de Vercel.
- [ ] Pasar tus datos actuales: copia la cadena **Session pooler** (puerto 5432) en
      `gastos/backend/.env` como `SUPABASE_DATABASE_URL=…` y, en `gastos/backend`,
      ejecuta `.venv/Scripts/python.exe migrate_to_postgres.py`. Solo enseña recuentos.

**B. Proyecto en Vercel** (gratis, plan Hobby)
- [ ] La carpeta `gastos/` ya está enlazada a Vercel (`gastos/.vercel`). Si no, desde `gastos/`:
      `npx vercel link`.
- [ ] En el proyecto de Vercel → **Settings → Build and Deployment → Framework Preset:
      Services** (sin esto Vercel no lee los `services` de `vercel.json`).
- [ ] **Settings → Environment Variables** (entorno *Production*):

  | Variable | Valor |
  |---|---|
  | `DATABASE_URL` | la cadena *Transaction pooler* del paso A |
  | `APP_PASSWORD` | una contraseña larga (la que usarás para entrar) |
  | `JWT_SECRET` | `openssl rand -hex 32` (o cualquier texto largo aleatorio) |
  | `CRON_SECRET` | otro texto largo aleatorio (Vercel lo usa solo para llamar al cron) |
  | `ENABLE_APPLICATION_ID` | el de tu aplicación de Enable Banking (Fase 5) |
  | `ENABLE_PRIVATE_KEY` | **el contenido completo** del `.pem` (de `-----BEGIN` a `-----END`) |
  | `PUSH_CONTACT` | `mailto:tu-email` |
  | `CASA_ENCRYPTION_KEY` | para Casa: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"` |

  `ENABLE_REDIRECT_URL` **no hace falta**: en Vercel se usa sola
  `https://TU-PROYECTO.vercel.app/conexion/callback`. Ponla solo si usas un dominio propio.
- [ ] Desplegar desde `gastos/`: `npx vercel --prod`.
- [ ] Abrir `https://TU-PROYECTO.vercel.app/api/health`: `pendiente_configurar` tiene que
      salir **vacío** (`[]`). `redirect_banco` es la dirección que registrarás en Enable Banking.
- [ ] Abrir la app, entrar con la contraseña y, en el móvil y en la tablet,
      **Ajustes → Instalar app**.
- [ ] Activar los avisos de presupuesto en la app publicada (Presupuestos → avisos): las
      suscripciones del ordenador no se copian.

## Fase 5 — Conectar tus bancos de verdad (Sabadell y Revolut)

⚠️ **No importes el CSV de Revolut antes de conectar el banco.** La primera descarga trae todo
el historial que da el banco (normalmente un año o más) y el CSV se duplicaría con ella.

**A. Crear la aplicación de producción** (una vez)
- [ ] <https://enablebanking.com/cp/applications> → **Register new application** →
      entorno **Production**.
- [ ] Nombre (p. ej. «Mis Gastos personal») y **redirect URL**: la `redirect_banco` de
      `https://TU-PROYECTO.vercel.app/api/health` (Fase 4B), es decir
      `https://TU-PROYECTO.vercel.app/conexion/callback`. Si además quieres conectar desde el PC
      en local, añade también `http://localhost:4200/conexion/callback`.
- [ ] Email y URLs de privacidad/términos: en modo restringido **no se revisan**; pon tu email
      y, si las pide obligatorias, cualquier URL tuya.
- [ ] Al crearla, el navegador **descarga una clave `.pem`**: renómbrala a
      `enablebanking_production.pem`, cópiala a `gastos/backend/` y guarda **otra copia en un
      sitio seguro** (no se puede volver a descargar). Apunta el **Application ID**.

**B. Vincular tus cuentas** (activa la aplicación en modo restringido, gratis para uso personal)
- [ ] En la aplicación nueva → **Activate by linking accounts** → elige **Banco Sabadell** →
      entra en tu banco con tu usuario y 2FA → acepta.
- [ ] Repite **Link accounts** con **Revolut**. Vincula **todas** las cuentas que quieras ver:
      las que no estén vinculadas el banco las devuelve vacías.
- [ ] La aplicación debe quedar **Active (Restricted)**. Esto solo da permiso: la app todavía
      tiene que pedir su propia autorización (paso D).

**C. Apuntar la app a producción**
- [ ] En **Vercel** (app publicada): `ENABLE_APPLICATION_ID` y `ENABLE_PRIVATE_KEY` (contenido
      del `.pem`) como en la Fase 4B, y volver a desplegar (`npx vercel --prod`).
      `/api/health` debe decir `"enable_banking_configurado": true`.
- [ ] En **local** (opcional), en `gastos/backend/.env`:
  ```
  ENABLE_APPLICATION_ID=<el Application ID nuevo>
  ENABLE_PRIVATE_KEY_PATH=./enablebanking_production.pem
  ENABLE_REDIRECT_URL=http://localhost:4200/conexion/callback
  ```
  y reiniciar (`Ctrl+C` y `Ctrl+Shift+B`).

**D. Conectar desde la app** (⏱️ ten un rato: el banco da todo el historial solo ~1 hora tras autorizar)
- [ ] **Bancos** → «España» → **Banco Sabadell** → login + 2FA → vuelve a «Banco conectado».
      La primera descarga pide **todo el historial** que dé el banco (hasta 2 años); puede tardar
      un poco.
- [ ] Repetir con **Revolut** (si no sale en «España», búscalo en «Todos los países»).
- [ ] Revisar en **Bancos → Permisos** la fecha de caducidad (máx. ~90 días, es ley PSD2).
- [ ] Ojo con los límites del banco: **unas 4 consultas al día** sin ti delante. La app
      sincroniza sola cada 8 h y, al deslizar para actualizar, no repite la consulta si se hizo
      hace menos de 30 min.

## Fase 6 — Histórico antiguo con CSV (solo si el banco dio poco)

Mira en **Movimientos** desde qué fecha llegan los datos de cada banco. Solo si quieres meses
**anteriores** a esa fecha:

- [ ] Descargar el extracto **solo de las fechas anteriores** a lo que ya trajo la conexión.
      ⚠️ Si se solapa, **los movimientos se duplicarán** (el CSV y el banco no comparten
      identificadores).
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
- [ ] Es la **Fase 4B**: la app publicada en Vercel con HTTPS. Ábrela en el móvil y en la
      tablet y pulsa **Ajustes → Instalar app** (en iPhone: Safari → Compartir → *Añadir a
      pantalla de inicio*).

## Fase 8 — Que funcione solo ✅ (ya hecho en el código)

- [x] **Sincronización automática**: en local, cada `AUTO_SYNC_HOURS` dentro del backend;
      **publicada en Vercel**, una vez al día por cron (05:00 UTC) y cada vez que deslizas para
      actualizar.
      A mano: tarea **Mis Gastos: sincronizar el banco ahora** (`python -m app.sync`).
- [x] **Copia de seguridad diaria** de `gastos.db` en `gastos/backend/backups/` (guarda las
      últimas 30). A mano: tarea **Mis Gastos: copia de seguridad**.
- [x] **Migraciones**: si una versión nueva añade columnas, tu base de datos se actualiza
      sola al arrancar, sin perder datos.
- [x] **Aviso en el Resumen** cuando a un banco le queden 10 días o menos de permiso.
- [x] **Reconectar un banco no duplica movimientos** (se fusiona la cuenta antigua).
- [ ] Copiar de vez en cuando la carpeta `backups/` fuera del PC (nube, USB). Con Supabase:
      `migrate_to_postgres.py --descargar` guarda una copia en `backups/` (hazlo cada semana).

## Casa (lavadora, lavavajillas, tele y música)

- [x] ✅ Pestaña **Casa**, ficha de cada aparato, conexiones en **Ajustes → Casa** e historial de
      órdenes. Spec: `docs/spec/` (módulo Casa).
- [ ] Probarla en local con aparatos simulados: añade `CASA_FAKE=1` al `gastos/backend/.env`,
      arranca y en **Ajustes → Casa → Aparatos simulados → Conectar**.
- [ ] Mandar las **fotos o modelos** de lavadora, lavavajillas, tele y equipo de música: con eso
      se añade el proveedor real de cada marca (spec Q-001).
- [ ] En Vercel, `CASA_ENCRYPTION_KEY` (Fase 4B) antes de conectar aparatos reales.

## Fase 9 — Mejoras para más adelante

- [x] ✅ Presupuestos por categoría con aviso al pasarte.
- [ ] Editar reglas aprendidas (ver/borrar qué comercio va a qué categoría).
- [ ] Notificaciones push de pendientes al final del día.
- [ ] Exportar a Excel/CSV.

---

## Rutina diaria (cuando ya esté en marcha)

1. Abrir la app → deslizar hacia abajo para actualizar.
2. **Pendientes** → clasificar lo que falte (cada vez serán menos: la app aprende).
3. Cada ~90 días: **Bancos** → volver a conectar cada banco cuando caduque el permiso.
