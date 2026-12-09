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
os.environ["VAPID_PRIVATE_KEY_PATH"] = os.path.join(_tmp, "vapid_private.pem")  # nunca la real
