"""Configuración común de los tests.

Los tests NUNCA deben tocar la base de datos real (gastos.db) ni la carpeta de copias:
antes de importar la app, se apunta a una base de datos temporal y desechable. Las
variables de entorno tienen prioridad sobre el .env (pydantic-settings).
"""

import os
import tempfile

_tmp = tempfile.mkdtemp(prefix="gastos-tests-")
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(_tmp, "test.db").replace("\\", "/")
os.environ["BACKUP_DIR"] = os.path.join(_tmp, "backups")
os.environ["AUTO_SYNC_HOURS"] = "0"  # sin sincronización automática durante los tests

# Nunca hablar con bancos ni servicios reales desde los tests, aunque el .env local tenga claves.
os.environ["ENABLE_APPLICATION_ID"] = ""
os.environ["ENABLE_PRIVATE_KEY_PATH"] = ""
os.environ["ENABLE_PRIVATE_KEY"] = ""
os.environ["FX_OFFLINE"] = "1"  # ni el BCE: los cambios se simulan en cada test
