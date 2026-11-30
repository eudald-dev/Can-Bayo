from functools import lru_cache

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

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def gocardless_configured(self) -> bool:
        return bool(self.gocardless_secret_id and self.gocardless_secret_key)

    @property
    def enable_configured(self) -> bool:
        return bool(self.enable_application_id and self.enable_private_key_path)

    @property
    def auth_required(self) -> bool:
        return bool(self.app_password)


@lru_cache
def get_settings() -> Settings:
    return Settings()
