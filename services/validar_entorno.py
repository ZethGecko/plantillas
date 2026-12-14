"""
Validación de entorno del Sistema OGTI.
Se ejecuta al iniciar la aplicación para verificar que todas las
dependencias externas y archivos críticos estén disponibles antes
de aceptar peticiones.

Verifica:
  1. Binarios externos: pdftoppm, tesseract
  2. Tessdata: idioma español (spa.traineddata)
  3. Plantillas DOCX oficiales
  4. Directorio de subidas temporales
"""
import os
import shutil
import logging
from config import Config

logger = logging.getLogger(__name__)

TESSDATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'tessdata')
OCR_LANG = os.environ.get('TESSERACT_LANG', 'afr')
MAX_UPLOAD_MB = int(os.environ.get('MAX_UPLOAD_MB', '15'))


def _verificar_binario(nombre, ruta=None):
    """Verifica que un binario externo exista y sea ejecutable."""
    path = ruta or shutil.which(nombre)
    if path and os.access(path, os.X_OK):
        logger.info("Binario OK: %s -> %s", nombre, path)
        return True
    logger.error("Binario NO ENCONTRADO: %s (buscado en %s)", nombre, ruta or 'PATH')
    return False


def _verificar_tessdata():
    """Verifica que existan los archivos de idioma de tesseract."""
    archivos = ['spa.traineddata', 'eng.traineddata']
    todos_ok = True
    for archivo in archivos:
        ruta = os.path.join(TESSDATA_DIR, archivo)
        if os.path.exists(ruta) and os.path.getsize(ruta) > 1000:
            logger.info("Tessdata OK: %s (%s bytes)", archivo, os.path.getsize(ruta))
        else:
            logger.warning("Tessdata FALTANTE o vacío: %s", ruta)
            todos_ok = False
    return todos_ok


def _verificar_plantillas():
    """Verifica que existan las plantillas DOCX oficiales."""
    plantillas = [
        ('PLANTILLA_FICHA', Config.PLANTILLA_FICHA),
        ('PLANTILLA_ET', Config.PLANTILLA_ET),
    ]
    todos_ok = True
    for nombre, ruta in plantillas:
        if os.path.exists(ruta) and os.path.getsize(ruta) > 0:
            logger.info("Plantilla OK: %s -> %s", nombre, ruta)
        else:
            logger.error("Plantilla FALTANTE: %s -> %s", nombre, ruta)
            todos_ok = False
    return todos_ok


def _verificar_directorio_subidas():
    """Verifica/crea el directorio de archivos temporales de subida."""
    upload_dir = os.path.join(Config.BASE_DIR, 'temp_uploads')
    try:
        os.makedirs(upload_dir, exist_ok=True)
        logger.info("Directorio de subidas OK: %s", upload_dir)
        return True
    except Exception as e:
        logger.error("No se pudo crear directorio de subidas: %s", e)
        return False


def validar_entorno():
    """
    Ejecuta todas las verificaciones de entorno.
    Retorna True si todo está OK, False si hay faltas críticas.
    """
    logger.info("=== Iniciando validación de entorno OGTI ===")

    resultados = {}

    # 1. Binarios externos
    resultados['pdftoppm'] = _verificar_binario('pdftoppm')
    resultados['tesseract'] = _verificar_binario('tesseract')

    # 2. Tessdata
    resultados['tessdata'] = _verificar_tessdata()

    # 3. Plantillas DOCX
    resultados['plantillas'] = _verificar_plantillas()

    # 4. Directorio de subidas
    resultados['subidas'] = _verificar_directorio_subidas()

    # 5. Configuración de tamaño máximo
    logger.info("Límite de subida configurado: %s MB", MAX_UPLOAD_MB)

    criticos_fallan = [
        k for k, v in resultados.items() if not v
    ]

    if criticos_fallan:
        logger.warning("=== Validación completada con FALTAS: %s ===", criticos_fallan)
        return False

    logger.info("=== Validación de entorno completada: TODO OK ===")
    return True
