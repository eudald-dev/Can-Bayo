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
    enable_base_url: str = "https://api.enablebanking.com"
    enable_redirect_url: str = "http://localhost:4200/conexion/callback"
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

    # Avisos (Web Push). La clave se crea sola la primera vez; el contacto lo ven los
    # servicios de push (Google, Apple…) solo si hay un problema con los envíos.
    vapid_private_key_path: str = "./vapid_private.pem"
    push_contact: str = "mailto:avisos@example.com"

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
        # Hace falta un Application ID de verdad y que el .pem exista.
        return (
            _real(self.enable_application_id)
            and bool(self.enable_private_key_path)
            and Path(self.enable_private_key_path).is_file()
        )

    @property
    def auth_required(self) -> bool:
        return bool(self.app_password)


def _real(value: str) -> bool:
    """Un valor de ejemplo del .env ("pon-aqui-...") no cuenta como configurado."""
    return bool(value) and not value.startswith("pon-aqui")


@lru_cache
def get_settings() -> Settings:
    return Settings()
