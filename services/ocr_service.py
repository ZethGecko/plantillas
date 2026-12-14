"""
Servicio OCR para autocompletado de Fichas Técnicas a partir de PDF.

Estrategia:
  1. Convierte cada página del PDF a imagen con pdftoppm (poppler-utils).
  2. Ejecuta tesseract OCR con el idioma español (spa) usando archivos
     traineddata locales en services/tessdata/ (no depende del idioma del SO).
  3. Parsea el texto extraído para localizar: marca, modelo, número de serie,
     guía de remisión, orden de compra, proveedor (RUC/razón social), garantía,
     costo y características técnicas.

Nunca lanza excepciones que rompan el flujo: si algo falla, devuelve los datos
que logró extraer (posiblemente vacíos) junto con un mensaje de advertencia.
"""
import os
import re
import subprocess
import tempfile
import logging
from config import Config

logger = logging.getLogger(__name__)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TESSDATA_DIR = os.path.join(BASE_DIR, 'tessdata')
TESSERACT_LANG = os.environ.get('TESSERACT_LANG', 'spa')
OCR_DPI = int(os.environ.get('OCR_DPI', '200'))
INCLUDE_TEXTO_OCR = os.environ.get('INCLUDE_TEXTO_OCR', 'false').lower() == 'true'


def _ejecutar(cmd, **kwargs):
    """Ejecuta un comando externo capturando stdout/stderr sin fallar."""
    try:
        resultado = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=300,
            **kwargs
        )
        return resultado
    except FileNotFoundError:
        logger.error(f"Comando no encontrado: {cmd[0]}")
        return None
    except subprocess.TimeoutExpired:
        logger.error(f"Timeout ejecutando: {' '.join(cmd)}")
        return None
    except Exception as e:
        logger.error(f"Error ejecutando {' '.join(cmd)}: {e}")
        return None


def _convertir_pdf_a_imagenes(ruta_pdf, dir_salida):
    """Convierte un PDF a imágenes PNG (una por página) con pdftoppm."""
    cmd = [
        'pdftoppm', '-png', '-r', str(OCR_DPI),
        ruta_pdf,
        os.path.join(dir_salida, 'pagina')
    ]
    res = _ejecutar(cmd)
    if res is None:
        return []
    imagenes = []
    for nombre in sorted(os.listdir(dir_salida)):
        if nombre.startswith('pagina-') and nombre.endswith('.png'):
            imagenes.append(os.path.join(dir_salida, nombre))
    return imagenes


def _ocr_imagen(ruta_imagen):
    """Ejecuta tesseract OCR sobre una imagen y devuelve el texto.

    Usa --tessdata-dir apuntando a services/tessdata/ para no depender
    de los idiomas instalados en el sistema operativo.
    """
    tessdata_arg = TESSDATA_DIR if os.path.isdir(TESSDATA_DIR) else None
    cmd = ['tesseract', ruta_imagen, 'stdout', '-l', TESSERACT_LANG]
    if tessdata_arg:
        cmd.insert(3, '--tessdata-dir')
        cmd.insert(4, tessdata_arg)
    res = _ejecutar(cmd)
    if res is None:
        return ''
    return res.stdout or ''


def _limpiar_valor(valor):
    """Limpia espacios y caracteres de control de un valor extraído."""
    if not valor:
        return ''
    return re.sub(r'\s+', ' ', valor).strip()


def _extraer_marca_modelo(texto):
    """
    Extrae marca y modelo.
    Busca líneas tipo 'EPSON L6370 ECOTANK DUPLEX' o 'GRAND STREAM UCM 6363'
    y también etiquetas explícitas 'Marca:' / 'Modelo:'.
    """
    resultado = {'marca': '', 'modelo': ''}

    # 1) Patrones de equipo completo: MARCA MODELO ... (una misma línea)
    # Busca todas las coincidencias y se queda con la que tenga modelo más largo
    marcas_conocidas = r'EPSON|GRAND\s*STREAM|GRANDSTREAM|HP|CANON|BROTHER|XEROX|SAMSUNG|DELL|LENOVO|ACER|APPLE|TOSHIBA|LG|PHILIPS|ZEBRA|HONEYWELL|TP-LINK|UBQUITI|CISCO|ARUBA|RUCKUS|MIKROTIK|DAHUA|HIKVISION'
    mejores = []

    # Patrón: espacio requerido entre marca y modelo (evita falsos positivos
    # como "LG" dentro de otras palabras o "STREAMUCM" sin separador)
    patron_espacio = (
        r'\b(' + marcas_conocidas + r')\b\s+'
        r'([A-Z0-9][A-Z0-9\s\.\,\-\/]{2,40})'
    )

    for m in re.finditer(patron_espacio, texto, re.IGNORECASE | re.MULTILINE):
        marca_c = m.group(1).strip().upper()
        modelo_crudo = m.group(2).strip()
        # Cortar al salto de línea
        modelo_corto = re.split(r'\n', modelo_crudo)[0].strip()
        # Limpiar tokens genéricos finales
        modelo_corto = re.sub(
            r'\s*(ECOTANK|DUPLEX|MULTIFUNCIONAL|IMPRESORA|SCANNER|COPIADORA|FAX|TELEFONICA|TELÉFONICA|CENTRAL\s*IP\s*PBX|IP\s*PBX|CENTRAL\s*TELEFÓNICA|CENTRAL\s*TELEFONICA)\s*$',
            '', modelo_corto, flags=re.IGNORECASE
        ).strip()
        # Quitar número de serie pegado al final (ej: DUPLEXXDPYO77256 -> DUPLEX)
        modelo_corto = re.sub(
            r'\s*[A-Z]{1,3}[0-9]{4,}[A-Z0-9]*\s*$',
            '', modelo_corto
        ).strip()
        # Quitar "N.S:" y similares al final
        modelo_corto = re.sub(
            r'\s*N\.?\s*S\.?\s*$',
            '', modelo_corto, flags=re.IGNORECASE
        ).strip()
        # Quitar caracteres no alfanuméricos al final (guiones, puntos, etc.)
        modelo_corto = re.sub(r'[\s\-\.\,\:]+$', '', modelo_corto).strip()
        # Rechazar modelos que parecen texto administrativo
        if re.match(r'^(Correspondiente|Referente|Atentamente|Presidente|Señor|Señora|Municipalidad|Oficina|Almacén|Almacen|Juliaca|Present|Atento)', modelo_corto, re.IGNORECASE):
            continue
        # Rechazar modelos que parecen precios (ej: 10,000.00)
        if re.match(r'^[\d\.,\s]+$', modelo_corto) and ',' in modelo_corto:
            continue
        if len(modelo_corto) >= 2:
            mejores.append((len(modelo_corto), marca_c, modelo_corto))

    if mejores:
        mejores.sort(key=lambda x: x[0], reverse=True)
        if not resultado['marca']:
            resultado['marca'] = mejores[0][1]
        if not resultado['modelo']:
            resultado['modelo'] = mejores[0][2]

    # 2) Etiquetas explícitas (solo si no se encontró arriba)
    if not resultado['marca']:
        m = re.search(r'marca\s*[:=]\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9\s\-]{2,40})', texto, re.IGNORECASE)
        if m:
            resultado['marca'] = m.group(1).strip().upper()

    if not resultado['modelo']:
        m = re.search(r'modelo\s*[:=]\s*([A-ZÁÉÍÓÚÑ0-9][A-ZÁÉÍÓÚÑ0-9\s\.\-]{2,30})', texto, re.IGNORECASE)
        if m:
            resultado['modelo'] = m.group(1).strip()



    # 3) Intento adicional: buscar modelo después de palabras como
    # "CENTRAL TELEFONICA", "EQUIPO", etc., cuando no hay etiqueta explícita
    if not resultado['modelo']:
        m = re.search(
            r'(?:central\\s*telef[oó]nica|central\\s*ip\\s*pbx|equipo|impresora|'
            r'laptop|computador|monitor|switch|router|access\\s*point)\\s*[-–—]\\s*'
            r'([A-Z0-9][A-Z0-9\\s\\.\\-\\/]{2,30})',
            texto, re.IGNORECASE | re.MULTILINE
        )
        if m:
            cand = m.group(1).strip()
            cand = re.sub(r'\\s*\$', '', cand)
            if len(cand) >= 2 and not re.match(r'^\\d[\\d\\.\\,\\s]*\$', cand):
                resultado['modelo'] = _limpiar_valor(cand)



    # 3b) Intento adicional: detectar marca conocida después de "TIPO - MARCA"
    # (ej: "CENTRAL TELEFONICA - GRAND STREAM" -> marca=GRAND STREAM)
    if not resultado['marca']:
        for marca_key in ['GRAND STREAM', 'GRANDSTREAM', 'HP', 'CANON', 'EPSON',
                          'BROTHER', 'XEROX', 'SAMSUNG', 'DELL', 'LENOVO', 'ACER',
                          'APPLE', 'TOSHIBA', 'LG', 'PHILIPS', 'ZEBRA', 'HONEYWELL',
                          'TP-LINK', 'UBQUITI', 'CISCO', 'ARUBA', 'RUCKUS', 'MIKROTIK',
                          'DAHUA', 'HIKVISION']:
            m = re.search(
                r'(?:central\s*telef[oó]nica|central\s*ip\s*pbx|equipo|impresora|'
                r'laptop|computador|monitor|switch|router|access\s*point)\s*[-–—]\s*'
                + re.escape(marca_key) + r'\b',
                texto, re.IGNORECASE | re.MULTILINE
            )
            if m:
                resultado['marca'] = re.sub(r'GRANDSTREAM', 'GRAND STREAM', marca_key.upper())
                break

    # Rechazar modelo que sean solo palabras administrativas comunes
    PALABRAS_NO_MODELO = {'adjunto', 'remitente', 'destinatario', 'presente',
                          'referencia', 'asunto', 'atentamente', 'señor',
                          'señora', 'municipalidad', 'oficina', 'almacén',
                          'juliaca', 'carta', 'fecha', 'página'}
    if resultado['modelo'].lower().strip() in PALABRAS_NO_MODELO:
        resultado['modelo'] = ''

    resultado['marca'] = _limpiar_valor(resultado['marca'])
    resultado['modelo'] = _limpiar_valor(resultado['modelo'])
    return resultado


def _extraer_numero_serie(texto):
    """Extrae número de serie de patrones como 'N.S:', 'Nº Serie', 'S/N', etc."""
    patrones = [
        r'n\.?\s*s\.?\s*[:=]\s*([A-Z0-9][A-Z0-9\-]{3,30})',
        r'n\.?\s*serie\s*[:=]\s*([A-Z0-9][A-Z0-9\-]{3,30})',
        r'número\s*de\s*serie\s*[:=]\s*([A-Z0-9][A-Z0-9\-]{3,30})',
        r'n\.?\s*º\s*serie\s*[:=]\s*([A-Z0-9][A-Z0-9\-]{3,30})',
        r's/n\s*[:=]\s*([A-Z0-9][A-Z0-9\-]{3,30})',
        r'serie\s*[:=]\s*([A-Z0-9][A-Z0-9\-]{3,30})',
    ]
    for patron in patrones:
        m = re.search(patron, texto, re.IGNORECASE | re.MULTILINE)
        if m:
            return _limpiar_valor(m.group(1))
    return ''


def _extraer_guia_remision(texto):
    """Extrae guía de remisión de patrones como 'TOO1-0032', 'Guía de remisión', etc."""
    patrones = [
        # Patrones institucionales conocidos (más específicos, van primero)
        r'(TOO1-\d{4,6})',
        r'(T001-\d{4,6})',
        r'(GR[-\s]?\d{3,8})',
        # Con etiqueta explícita
        r'gu[ií]a\s*de\s*remisi[oó]n\s*[:=]\s*([A-Z0-9\-]{3,20})',
        r'gu[ií]a\s*remisi[oó]n\s*[:=]\s*([A-Z0-9\-]{3,20})',
        r'gr\s*[:=]\s*([A-Z0-9\-]{3,20})',
        r'(GR\s*[:=]\s*\d{3,20})',
    ]
    for patron in patrones:
        m = re.search(patron, texto, re.IGNORECASE | re.MULTILINE)
        if m:
            return _limpiar_valor(m.group(1))
    return ''

def _extraer_orden_compra(texto):
    """Extrae orden de compra / número de pedido.

    Acepta variaciones de OCR como "orden de-compra", "orden de compra N*",
    "N° 2774-2026", etc. Evita capturar números aislados largos que no sean
    claramente un pedido (ej. RUC, teléfonos).
    """
    patrones = [
        # Etiqueta explícita con dos puntos o igual
        r'orden\s*de\s*compra\s*[:=]\s*([A-Z0-9\-]{3,20})',
        r'o\.?\s*c\.?\s*[:=]\s*([A-Z0-9\-]{3,20})',
        r'o/c\s*[:=]\s*([A-Z0-9\-]{3,20})',
        r'pedido\s*[:=]\s*([A-Z0-9\-]{3,20})',
        # "orden de-compra N*2711" o "orden de compra N° 2774-2026"
        r'orden\s*de\s*[-–]?\s*compra\s*[Nn°º]\*?\s*([0-9\-]{3,10})',
        # "N° 2774-2026" (con año)
        r'[Nn]°?\s*(\d{4,6})\s*-?\s*20\d{2}',
        # "N*2711" solo (número de 4-8 dígitos después de N* o N°)
        r'[Nn°º]\*?\s*(\d{4,8})',
    ]
    for patron in patrones:
        m = re.search(patron, texto, re.IGNORECASE | re.MULTILINE)
        if m:
            val = _limpiar_valor(m.group(1))
            # Rechazar si parece RUC (10-13 dígitos) o teléfono largo
            if len(val) >= 10 and val.isdigit():
                continue
            return val
    return ''

def _extraer_proveedor(texto):
    """Extrae RUC y razón social del proveedor."""
    resultado = {'ruc': '', 'razon_social': ''}

    m = re.search(r'ruc\s*[:=]\s*(\d{10,13})', texto, re.IGNORECASE)
    if m:
        resultado['ruc'] = _limpiar_valor(m.group(1))

    m = re.search(r'se[iñ]or\(es\)\s*[:=]\s*([A-ZÁÉÍÓÚÑ0-9\s\.\-]{3,80})', texto, re.IGNORECASE)
    if m:
        razon = _limpiar_valor(m.group(1))
        # Recortar basura de OCR después del nombre (cuadro, códigos, etc.)
        razon = re.sub(r'\s*n\s*cuadro.*$', '', razon, flags=re.IGNORECASE)
        razon = re.sub(r'\s*\d{3,}.*$', '', razon).strip()
        resultado['razon_social'] = razon
    else:
        # Tolerar errores de OCR en "Señor(es)"
        m2 = re.search(r'se[a-z]{0,4}\(?es\)?\s*[:=]\s*([A-ZÁÉÍÓÚÑ0-9\s\.\-]{3,80})', texto, re.IGNORECASE)
        if m2:
            razon = _limpiar_valor(m2.group(1))
            razon = re.sub(r'\s*n\s*cuadro.*$', '', razon, flags=re.IGNORECASE)
            razon = re.sub(r'\s*\d{3,}.*$', '', razon).strip()
            resultado['razon_social'] = razon
        else:
            m3 = re.search(r'raz[ió]n\s*social\s*[:=]\s*([A-ZÁÉÍÓÚÑ0-9\s\.\-]{3,80})', texto, re.IGNORECASE)
            if m3:
                resultado['razon_social'] = _limpiar_valor(m3.group(1))

    return resultado


def _extraer_garantia(texto):
    """Extrae tiempo de garantía."""
    patrones = [
        r'garant[ií]a\s*[:=]\s*([0-9]+\s*(mes|a[aã]o|d[ií]a)s?)',
        r'(\d+\s*meses?)\s*de\s*garant[ií]a',
        r'garant[ií]a\s*de\s*(\d+\s*meses?)',
        r'(\d+)\s*meses?\b',
    ]
    for patron in patrones:
        m = re.search(patron, texto, re.IGNORECASE | re.MULTILINE)
        if m:
            val = _limpiar_valor(m.group(1))
            # Asegurar que incluye la unidad (meses/años)
            if re.search(r'\d', val) and not re.search(r'mes|a[aã]o|d[ií]a', val, re.IGNORECASE):
                continue
            return val
    return ''


def _extraer_costo(texto):
    """Extrae costo/valor del bien."""
    patrones = [
        r'costo\s*[:=]\s*([\d\.,]+)',
        r'valor\s*[:=]\s*([\d\.,]+)',
        r'precio\s*[:=]\s*([\d\.,]+)',
        r'total\s*[:=]\s*([\d\.,]+)',
        r's/[\s\.]?([\d\.,]+)',
    ]
    for patron in patrones:
        m = re.search(patron, texto, re.IGNORECASE | re.MULTILINE)
        if m:
            return _limpiar_valor(m.group(1))
    return ''


DESCARTE_CARACT = [
    'fecha', 'pagina', 'página', 'carta', 'asunto', 'referencia',
    'señor', 'señora', 'señor(es)', 'seftortes', 'presente', 'atentamente',
    'juliaca', 'municipalidad', 'oficina', 'almacen', 'almacén', 'adjunto',
    'consideración', 'skynet', 'cyberdyne', 'gmail', 'cel.', 'email', 'correo',
    'unidad ejecutora', 'nro. identificación', 'direcci', 'ruc', 'teléfono',
    'fax', 'moneda', 'concepto', 'tipo de proceso', 'cuadro', 'contrato',
    'hora', 'página', 'pagina', 'exp.', 'siaf', 'identificación',
    'denominación', 'remitente', 'destinatario', 'transportista', 'conductor',
    'licencia', 'vehículo', 'peso bruto', 'modalidad', 'motivo',
    'punto de partida', 'punto de llegada', 'datos del', 'cod', 'descripción',
    'udm', 'cant', 'factura', 'documento relacionado', 'observaciones',
    'entregar a', 'actividad operativa', 'meta', 'función', 'división',
    'grupo', 'programa', 'prod/', 'pry', 'actividad', 'operativa',
]


def _es_campo_administrativo(clave):
    """Determina si una clave de característica es un campo administrativo (no técnica)."""
    k = clave.lower().strip()
    for d in DESCARTE_CARACT:
        if d in k:
            return True
    return False


PALABRAS_NORMALIZAR = {
    'procesador': 'Procesador',
    'cpu': 'Procesador',
    'memoria ram': 'Memoria RAM',
    'ram': 'Memoria RAM',
    'memoria': 'Memoria RAM',
    'almacenamiento': 'Almacenamiento',
    'disco duro': 'Almacenamiento',
    'ssd': 'Almacenamiento',
    'hdd': 'Almacenamiento',
    'pantalla': 'Pantalla',
    'tamaño de pantalla': 'Pantalla',
    'resolución': 'Resolución de Pantalla',
    'resolucion': 'Resolución de Pantalla',
    'tarjeta gráfica': 'Tarjeta Gráfica',
    'tarjeta grafica': 'Tarjeta Gráfica',
    'sistema operativo': 'Sistema Operativo',
    'conectividad': 'Conectividad',
    'batería': 'Batería',
    'bateria': 'Batería',
    'peso': 'Peso',
    'dimensiones': 'Dimensiones',
    'puertos': 'Puertos',
    'garantía': 'Garantía',
    'garantia': 'Garantía',
    'tecnología': 'Tecnología de Impresión',
    'tecnologia': 'Tecnología de Impresión',
    'velocidad': 'Velocidad de Impresión',
    'funciones': 'Funciones',
    'sistema de tinta': 'Sistema de Tinta',
    'formato': 'Formatos de Papel',
    'formato de papel': 'Formatos de Papel',
}


def _normalizar_nombre_caracteristica(nombre):
    """Normaliza el nombre de una característica al estándar municipal."""
    n = nombre.strip().lower()
    for clave, estandar in PALABRAS_NORMALIZAR.items():
        if n == clave or n.startswith(clave + ' '):
            return estandar
    return nombre.strip().title()


def _extraer_caracteristicas(texto):
    """Extrae características técnicas (clave: valor) del texto OCR."""
    caracteristicas = []
    vistos = set()

    for linea in texto.splitlines():
        linea = linea.strip()
        if not linea or ':' not in linea:
            continue
        partes = linea.split(':', 1)
        clave = partes[0].strip()
        valor = partes[1].strip()

        if len(clave) < 2 or len(clave) > 50:
            continue
        if len(valor) < 1 or len(valor) > 150:
            continue

        if _es_campo_administrativo(clave):
            continue

        clave_norm = clave.lower()
        if clave_norm in vistos:
            continue
        vistos.add(clave_norm)

        clave_normalizada = _normalizar_nombre_caracteristica(clave)
        caracteristicas.append({
            'nombre': clave_normalizada,
            'valor': valor,
            'origen': 'OCR'
        })

    return caracteristicas[:12]


def procesar_pdf_ocr(ruta_pdf):
    """
    Procesa un PDF con OCR y devuelve un diccionario con los campos extraídos
    para autocompletar la Ficha Técnica.
    """
    if not ruta_pdf or not os.path.exists(ruta_pdf):
        return {
            'exito': False,
            'mensaje': 'El archivo PDF no existe',
            'texto_ocr': '',
            'paginas_procesadas': 0,
            'datos': {}
        }

    tmpdir = tempfile.mkdtemp(prefix='ocr_ogti_')
    texto_completo = ''
    paginas_procesadas = 0

    try:
        imagenes = _convertir_pdf_a_imagenes(ruta_pdf, tmpdir)
        if not imagenes:
            return {
                'exito': False,
                'mensaje': 'No se pudo convertir el PDF a imágenes (¿pdftoppm instalado?)',
                'texto_ocr': '',
                'paginas_procesadas': 0,
                'datos': {}
            }

        for img_path in imagenes:
            texto_pagina = _ocr_imagen(img_path)
            if texto_pagina:
                texto_completo += f"\n--- PÁGINA {paginas_procesadas + 1} ---\n{texto_pagina}"
            paginas_procesadas += 1

    finally:
        for nombre in os.listdir(tmpdir):
            try:
                os.remove(os.path.join(tmpdir, nombre))
            except Exception:
                pass
        try:
            os.rmdir(tmpdir)
        except Exception:
            pass

    if not texto_completo.strip():
        return {
            'exito': False,
            'mensaje': 'El OCR no extrajo texto del PDF',
            'texto_ocr': texto_completo if INCLUDE_TEXTO_OCR else '',
            'paginas_procesadas': paginas_procesadas,
            'datos': {}
        }

    mm = _extraer_marca_modelo(texto_completo)
    proveedor = _extraer_proveedor(texto_completo)

    datos = {
        'marca': mm['marca'],
        'modelo': mm['modelo'],
        'numero_serie': _extraer_numero_serie(texto_completo),
        'guia_remision': _extraer_guia_remision(texto_completo),
        'orden_compra': _extraer_orden_compra(texto_completo),
        'proveedor_ruc': proveedor['ruc'],
        'proveedor_razon': proveedor['razon_social'],
        'garantia': _extraer_garantia(texto_completo),
        'costo': _extraer_costo(texto_completo),
        'caracteristicas': _extraer_caracteristicas(texto_completo),
    }

    respuesta = {
        'exito': True,
        'mensaje': f'OCR completado en {paginas_procesadas} página(s)',
        'texto_ocr': texto_completo if INCLUDE_TEXTO_OCR else '',
        'paginas_procesadas': paginas_procesadas,
        'datos': datos
    }
    return respuesta
