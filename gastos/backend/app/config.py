from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # GoCardless (conector alternativo; cerrado a altas nuevas desde 2025)
    gocardless_secret_id: str = ""
    gocardless_secret_key: str = ""
    gocardless_redirect_url: str = "http://localhost:4200/conexion/callback"
    gocardless_base_url: str = "https://bankaccountdata.gocardless.com/api/v2"
    default_country: str = "ES"

    # Enable Banking (conector principal)
    enable_application_id: str = ""
    enable_private_key_path: str = ""  # ruta al .pem descargado al registrar la app
    # Alternativa para Vercel (no hay disco): el CONTENIDO del .pem en una variable de entorno.
    enable_private_key: str = ""
    enable_base_url: str = "https://api.enablebanking.com"
    enable_redirect_url: str = "http://localhost:4200/conexion/callback"  # = LOCAL_CALLBACK
    enable_consent_days: int = 90

    # DB
    database_url: str = "sqlite:///./gastos.db"

    # CORS
    cors_origins: str = "http://localhost:4200,http://127.0.0.1:4200"

    # Autenticación. Si defines APP_PASSWORD, la app pide contraseña para entrar.
    # Si lo dejas vacío (p. ej. en local), la app es abierta.
    app_password: str = ""
    jwt_secret: str = ""  # vacío -> se genera uno aleatorio al arrancar
    token_days: int = 30

    # Tareas automáticas dentro del backend (sin cron)
    # Cada cuántas horas sincroniza el banco (0 = nunca). 8 h = 3 al día: muchos bancos solo
    # permiten unas 4 consultas diarias sin el usuario delante.
    auto_sync_hours: float = 8
    backup_dir: str = "./backups"  # copias diarias de la base de datos (solo SQLite)
    backup_keep: int = 30  # cuántas copias se guardan
    background_tasks: bool = True  # False para desactivar sincronización y copias automáticas

    # Avisos (Web Push). La clave se crea sola la primera vez y se guarda en la base de datos;
    # el contacto lo ven los servicios de push (Google, Apple…) solo si hay problemas.
    push_contact: str = "mailto:avisos@example.com"

    # Despliegue en Vercel. Vercel pone VERCEL=1 solo; ahí no hay proceso permanente (nada de
    # bucles en segundo plano) y la app NUNCA puede ser abierta: exige APP_PASSWORD.
    vercel: str = ""
    # Contraseña del cron de Vercel (que llama a /api/cron/sync). Vacío = ese endpoint no existe.
    cron_secret: str = ""
    # Vercel lo pone solo: dominio de producción del proyecto, sin https:// (p. ej. mis-gastos.vercel.app).
    # Sirve para deducir la vuelta del banco si no se ha configurado ENABLE_REDIRECT_URL.
    vercel_project_production_url: str = ""

    # Casa (control de aparatos). Clave Fernet para cifrar los tokens de fabricantes en la base de
    # datos (genera una con: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())").
    # En local, si falta, se deriva del secreto de sesión; en Vercel es obligatoria para usar Casa.
    # Tus nombres tal como salen en el banco, separados por comas. Lo que se mueve entre
    # cuentas a tu nombre se clasifica en «Entre mis cuentas» (ni gasto ni ingreso).
    owner_names: str = "eudald"
    casa_encryption_key: str = ""
    # Aparatos simulados (lavadora, lavavajillas, tele y música) para probar sin aparatos reales.
    casa_fake: bool = False

    # App compilada (npm run build). Si existe, el backend la sirve en "/".
    frontend_dist: str = "../frontend/dist/frontend/browser"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def gocardless_configured(self) -> bool:
        return _real(self.gocardless_secret_id) and _real(self.gocardless_secret_key)

    @property
    def enable_configured(self) -> bool:
        # Hace falta un Application ID de verdad y la clave (en variable o en un .pem que exista).
        return _real(self.enable_application_id) and (
            bool(self.enable_private_key.strip())
            or (bool(self.enable_private_key_path) and Path(self.enable_private_key_path).is_file())
        )

    @property
    def auth_required(self) -> bool:
        return bool(self.app_password)

    @property
    def serverless(self) -> bool:
        return bool(self.vercel)

    @property
    def public_base_url(self) -> str:
        """https://dominio de producción en Vercel; vacío en local."""
        host = self.vercel_project_production_url.strip().removeprefix("https://").strip("/")
        return f"https://{host}" if host else ""

    @property
    def bank_redirect_url(self) -> str:
        """Dirección de vuelta que se envía a Enable Banking. En Vercel, si sigue la de local,
        se usa el dominio de producción: así basta con registrar esa misma URL en Enable Banking."""
        if self.serverless and self.enable_redirect_url == LOCAL_CALLBACK and self.public_base_url:
            return f"{self.public_base_url}/conexion/callback"
        return self.enable_redirect_url

    @property
    def config_problems(self) -> list[str]:
        """Lo que falta para que la app publicada funcione (solo en Vercel; en local, nada)."""
        if not self.serverless:
            return []
        problems = []
        if not self.is_postgres:
            problems.append("DATABASE_URL: falta la cadena de Supabase (en Vercel no se puede usar SQLite)")
        if not self.auth_required:
            problems.append("APP_PASSWORD: sin contraseña la app publicada no sirve datos")
        if not self.cron_secret:
            problems.append("CRON_SECRET: sin él no hay sincronización diaria automática")
        if not self.enable_configured:
            problems.append("ENABLE_APPLICATION_ID y ENABLE_PRIVATE_KEY: el banco no está configurado")
        if self.bank_redirect_url.startswith("http://localhost"):
            problems.append("ENABLE_REDIRECT_URL: apunta a localhost; pon https://TU-DOMINIO/conexion/callback")
        return problems

    @property
    def sqlalchemy_url(self) -> str:
        """Supabase da `postgresql://…`; SQLAlchemy necesita el driver (psycopg 3)."""
        url = self.database_url.strip()
        for prefix in ("postgresql://", "postgres://"):
            if url.startswith(prefix):
                return "postgresql+psycopg://" + url[len(prefix):]
        return url

    @property
    def is_postgres(self) -> bool:
        return self.sqlalchemy_url.startswith("postgresql")


LOCAL_CALLBACK = "http://localhost:4200/conexion/callback"


def _real(value: str) -> bool:
    """Un valor de ejemplo del .env ("pon-aqui-...") no cuenta como configurado."""
    return bool(value) and not value.startswith("pon-aqui")


@lru_cache
def get_settings() -> Settings:
    return Settings()
