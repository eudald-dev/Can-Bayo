# Mis Gastos

App para controlar tus gastos conectando **Banco Sabadell** y **Revolut** (y casi cualquier
banco europeo) vía **open banking (PSD2)**. Cada movimiento se asigna automáticamente a una
categoría; lo que no se reconoce queda en **Pendientes** para que lo clasifiques tú, y la app
**aprende** de tus decisiones.

- **Backend:** FastAPI + SQLAlchemy (SQLite en local, Postgres/Supabase en producción).
- **Frontend:** Angular 20 (standalone + signals).
- **Datos bancarios:** GoCardless Bank Account Data (antes Nordigen), plan gratuito.

## Arranque rápido

```bash
python gastos/arrancar.py           # instala lo que falte, arranca todo y abre el navegador
python gastos/arrancar.py --movil   # compila y la sirve en tu red local para el móvil
```
En VS Code: abre la carpeta del repo y pulsa **`Ctrl+Shift+B`**. Hay más tareas en
*Run Task* (tests, sincronizar, copia de seguridad). La lista completa para ponerla en
marcha está en **[PUESTA_EN_MARCHA.md](PUESTA_EN_MARCHA.md)**.

---

## 1. Conseguir las claves de GoCardless (gratis)

1. Crea una cuenta en <https://bankaccountdata.gocardless.com>.
2. Entra en **Developers → User secrets → Create new**.
3. Copia el `secret_id` y el `secret_key`.

> Cubre Banco Sabadell, Revolut y +2.000 bancos de la UE. Incluye un **banco de pruebas**
> (`SANDBOXFINANCE_SFIN0000`) para probar todo el flujo sin usar tu banco real.

## 2. Backend

```bash
cd gastos/backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env          # y rellena GOCARDLESS_SECRET_ID / SECRET_KEY
python seed_demo.py           # (opcional) datos de ejemplo para ver la app ya
uvicorn app.main:app --reload --port 8000
```

API en <http://localhost:8000/api> · documentación automática en <http://localhost:8000/docs>.

## 3. Frontend

```bash
cd gastos/frontend
npm install
npm start                     # ng serve con proxy a :8000
```

Abre <http://localhost:4200>.

---

## ¿Qué cuesta? (opciones gratis)

Leer tu banco siempre pasa por un intermediario con licencia PSD2 (no existe
"conexión directa" gratis para un particular). Vías gratuitas:

| Vía | Gratis | Nota |
|---|---|---|
| **Importar CSV** (pantalla *Importar*) | ✅ garantizado | Tú descargas el extracto de Sabadell/Revolut y lo subes. Sin alta, sin comisiones. |
| **GoCardless Bank Account Data** | ✅ si te admiten | Es el producto de *lectura de cuentas*, **no** "GoCardless Payments" (ese cobra 1%+0,20€, es para cobrar a clientes). |
| **Enable Banking** (modo personal) | ✅ | Requiere revisión de la app y páginas públicas de términos/privacidad. |

> ⚠️ Si en GoCardless ves un plan con comisión por transacción, estás en el
> producto equivocado (Payments). El nuestro es **Bank Account Data**.

## Importar extractos (CSV) — la vía 100% gratis

1. **Sabadell:** banca online → Cuentas → Movimientos → Exportar/Descargar (Excel/CSV).
2. **Revolut:** app o web → cuenta → Extracto (Statement) → formato Excel/CSV → descargar.
3. En la app → **Importar CSV** → pon el nombre de la cuenta, elige el archivo, *Importar*.

El importador detecta solo el separador (`,` o `;`), el formato de número
(europeo `1.234,56` o anglosajón) y las columnas (fecha/concepto/importe, en
español o inglés), y **evita duplicados** si subes el mismo extracto dos veces.

## Conexión automática con Enable Banking (conector principal)

Enable Banking es gratis para uso personal y es la vía recomendada (GoCardless ya
no admite altas nuevas).

**1. Registro (lo haces tú, una vez):**
- Entra en <https://enablebanking.com/> → *Get started* → crea tu cuenta.
- En el Control Panel → *API applications* → *Add a new application*:
  - **Environment:** Sandbox (para probar) — luego Production.
  - **Clave:** *Generate in the browser … and export private key*. Guarda el `.pem`
    que se descarga; **no se puede volver a descargar y no debe subirse a git**.
  - **Application name:** lo que quieras (p. ej. `Mis Gastos`).
  - **Allowed redirect URLs:** `http://localhost:4200/conexion/callback` (exacto).
- Apunta el **Application ID** (un UUID) que te asigna.

**2. Configura el backend** (`.env`):
```
ENABLE_APPLICATION_ID=tu-application-id
ENABLE_PRIVATE_KEY_PATH=./enablebanking_private.pem   # ruta al .pem que descargaste
ENABLE_REDIRECT_URL=http://localhost:4200/conexion/callback
```

**3. Usa la app:** pantalla *Conectar banco* → busca tu banco (en Sandbox aparece
un *Mock ASPSP* de prueba) → autorizas → vuelve y descarga tus movimientos.

> Producción requiere que Enable Banking revise tu aplicación y que el redirect sea
> HTTPS; en "Restricted Production" solo lees las cuentas/IBAN que tú añadas, que
> para uso personal es justo lo que quieres.

### Sandbox vs. tus bancos reales
- Una aplicación **Sandbox** solo ve **bancos de prueba** (son de Finlandia: *Mock ASPSP*,
  *Nordea*…). La pantalla *Bancos* lo detecta y muestra "Todos los países" automáticamente.
- Para leer **tu Sabadell y tu Revolut de verdad** crea en el Control Panel una segunda
  aplicación en **Production**. Para uso personal queda en *restricted production*: solo
  podrás leer las cuentas que vincules tú en el panel. Usa su Application ID y su `.pem`.

## Usarla en el móvil

1. Arranca el frontend escuchando en tu red local: `npm run start:movil`.
2. Averigua la IP de tu PC (`ipconfig` en Windows, `ipconfig getifaddr en0` en Mac),
   por ejemplo `192.168.1.40`, y abre en el móvil `http://192.168.1.40:4200`
   (móvil y PC en la misma wifi).
3. **Añádela a la pantalla de inicio** (Safari → Compartir → *Añadir a pantalla de inicio*;
   Chrome → menú → *Instalar app*). Se abre a pantalla completa, como una app.
4. Para conectar el banco **desde el móvil**, el redirect no puede ser `localhost` (en el
   móvil `localhost` es el propio móvil). Añade en tu aplicación de Enable Banking el redirect
   `http://192.168.1.40:4200/conexion/callback` y pon ese mismo valor en
   `ENABLE_REDIRECT_URL`. En Production es posible que te exija HTTPS: en ese caso habrá que
   publicar la app (p. ej. con un dominio y certificado).

> La comprobación de seguridad del redirect (`state`) se hace en el servidor, así que
> funciona aunque el banco te devuelva desde su app a otro navegador.

## (Alternativa) Conectar con GoCardless por API

1. En la app → **Conectar banco** → busca *Sabadell* o *Revolut* y pulsa.
2. Te redirige a la web de tu banco: inicias sesión y confirmas con el **2FA** del móvil.
3. El banco te devuelve a la app y se descargan tus cuentas y tus movimientos.
4. **Resumen** te muestra en qué se va el dinero; **Pendientes** lo que falta por clasificar.

### Dos límites de PSD2 (no son del código, son de la ley europea)

- **El consentimiento caduca cada ~90 días.** Hay que repetir la autorización con 2FA. La
  pantalla *Conectar banco* te muestra cuándo caduca cada uno.
- **No es en tiempo real.** Los bancos no mandan un aviso al instante del pago. La app
  **sincroniza** (deslizar hacia abajo o botón ↻). La sincronización automática (cron)
  aún está **pendiente de hacer**: ver `PUESTA_EN_MARCHA.md`, fase 8.

---

## Autenticación

La app es de un solo usuario (tú). Para protegerla:

1. En el `.env` del backend define una contraseña y un secreto de firma:
   ```
   APP_PASSWORD=tu-contraseña-larga
   JWT_SECRET=$(openssl rand -hex 32)
   ```
2. Al arrancar, la app pedirá esa contraseña (pantalla de login). Sin token, la API
   responde `401` a todo salvo el login.
3. Si dejas `APP_PASSWORD` vacío, la app es **abierta** (solo para local).

> Para varios usuarios o login con Google, el siguiente paso sería **Supabase Auth**;
> esta base ya deja el backend preparado para verificar tokens.

## Producción (Vercel + Supabase, gratis)

Guía paso a paso en **`PUESTA_EN_MARCHA.md` → Fase 4B**. En resumen:

1. Proyecto en Supabase; su cadena **Transaction pooler** (puerto 6543) es `DATABASE_URL`.
   `migrate_to_postgres.py` copia tu `gastos.db` local.
2. Proyecto en Vercel con el preset **Services** (lee `vercel.json`: servicio `web` estático +
   servicio `api` FastAPI, cron diario a `/api/cron/sync`).
3. Variables de entorno: `DATABASE_URL`, `APP_PASSWORD`, `JWT_SECRET`, `CRON_SECRET`,
   `ENABLE_APPLICATION_ID`, `ENABLE_PRIVATE_KEY` (contenido del `.pem`), `PUSH_CONTACT`.
4. `npx vercel --prod` desde `gastos/` y comprobar `/api/health` → `pendiente_configurar: []`.

Salvaguardas: en Vercel la API responde `503` sin `APP_PASSWORD` o sin `DATABASE_URL` de
Postgres (nunca queda abierta ni intenta usar SQLite); la vuelta del banco se deduce del
dominio de producción.

## Estructura

```
gastos/
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI + arranque
│   │   ├── config.py          # variables de entorno
│   │   ├── database.py        # modelos SQLAlchemy
│   │   ├── gocardless.py      # cliente PSD2 + sincronización
│   │   ├── categorization.py  # motor de reglas + aprendizaje
│   │   ├── schemas.py         # DTOs (pydantic)
│   │   └── routers/           # /banks /transactions /categories /dashboard
│   ├── seed_demo.py           # datos de ejemplo
│   └── tests/                 # tests del motor de clasificación
└── frontend/                  # Angular 20
    └── src/app/pages/         # dashboard, pendientes, movimientos, conectar, ajustes
```
