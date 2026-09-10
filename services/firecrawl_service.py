"""
Servicio de búsqueda y extracción de especificaciones técnicas.

Arquitectura de 3 niveles:
  1. Crawl4AI (open source, sin Docker) → obtiene HTML limpio de la web
  2. Ollama (modelo local) → extrae y redacta las características en JSON profesional
  3. Fallback web → scraping Bing + regex cuando Crawl4AI u Ollama no están disponibles

Nota sobre Corrección 4 (redacción profesional):
  Cuando Ollama está activo, el prompt pide explícitamente que los valores
  estén redactados en lenguaje formal y profesional.
  Cuando Ollama no está activo, se aplica _redaccion_basica() como limpieza.
"""
import os
import re
import json
import logging
import requests
from urllib.parse import quote
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

# ============================================================
# Configuración
# ============================================================

OLLAMA_URL = os.environ.get('OLLAMA_URL', 'http://localhost:11434')
OLLAMA_MODEL = os.environ.get('OLLAMA_MODEL', 'qwen2.5:7b')
CRAWL4AI_AVAILABLE = False

try:
    from crawl4ai import AsyncWebCrawler
    CRAWL4AI_AVAILABLE = True
except ImportError:
    pass


# ============================================================
# Función principal (llamada desde el endpoint Cache-Aside)
# ============================================================

def buscar_caracteristicas_web(marca: str, modelo: str) -> list:
    """
    Busca especificaciones técnicas en la web.
    Orden: 1) Crawl4AI + Ollama, 2) Fallback web scraping, 3) lista vacía.
    Nunca bloquea el flujo — devuelve lista vacía si todo falla.
    """
    marca = (marca or '').strip()
    modelo = (modelo or '').strip()
    if not marca and not modelo:
        return []

    # Nivel 1: Crawl4AI + Ollama (mejor calidad)
    if CRAWL4AI_AVAILABLE:
        try:
            specs = _buscar_crawl4ai_ollama(marca, modelo)
            if specs:
                return specs
        except Exception as e:
            logger.warning(f"Crawl4AI falló: {e}")

    # Nivel 2: Fallback web scraping (Bing + regex)
    try:
        specs = _buscar_web_fallback(marca, modelo)
        if specs:
            return _redaccion_basica(specs)
    except Exception as e:
        logger.warning(f"Fallback web falló: {e}")

    # Nivel 3: Lista vacía — el operador usará el botón de búsqueda manual
    return []


# ============================================================
# Nivel 1: Crawl4AI + Ollama
# ============================================================

def _run_async(coro):
    """Ejecuta una corrutina de forma segura dentro de hilos de Flask."""
    import asyncio
    try:
        return asyncio.run(coro)
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        try:
            return loop.run_until_complete(coro)
        finally:
            loop.close()


def _buscar_crawl4ai_ollama(marca: str, modelo: str) -> list:
    """Usa Crawl4AI para obtener HTML y Ollama para extraer specs en JSON profesional."""
    query_str = f"{marca} {modelo} especificaciones técnicas ficha técnica"
    urls = _bing_urls(query_str)

    if not urls:
        return []

    # Pre-calentar Ollama para evitar timeout en cold-start
    if _ollama_disponible():
        _warmup_ollama()

    # Crawlear SOLO la primera URL para evitar saturar RAM/CPU con Chromium
    try:
        contenido = _run_async(_crawl_urls(urls[:1]))
    except Exception as e:
        logger.warning(f"Error ejecutando crawl async: {e}")
        contenido = ""

    if not contenido:
        # Intentar con la segunda URL si la primera falló
        if len(urls) > 1:
            try:
                contenido = _run_async(_crawl_urls(urls[1:2]))
            except Exception:
                contenido = ""

    if not contenido:
        return []

    # Intentar extraer con Ollama primero
    if _ollama_disponible():
        specs = _extraer_con_ollama(marca, modelo, contenido)
        if specs:
            return specs

    # Si Ollama no está, extraer con regex
    return _extraer_specs_de_texto(contenido)


async def _crawl_urls(urls: list) -> str:
    """Crawlea URLs con Crawl4AI y devuelve el contenido concatenado."""
    contenido_total = ""
    try:
        async with AsyncWebCrawler() as crawler:
            for url in urls:
                try:
                    result = await crawler.arun(url=url)
                    if result and result.markdown:
                        # Clean navigation/menu/cookie noise before truncating
                        md = result.markdown or ''
                        # Remove markdown links that are navigation
                        md = re.sub(r'\[([^\]]{0,30})\]\(https?://[^)]+\)', '', md)
                        # Remove cookie/privacy blocks
                        for noise in ['cookie', 'privacy', 'privacidad', 'política', 'terms']:
                            idx = md.lower().find(noise)
                            if idx > 0:
                                # Find the paragraph boundary and remove
                                end = md.find('\n\n', idx)
                                if end > 0:
                                    md = md[:idx] + md[end:]
                        contenido_total += md[:5000] + "\n\n"
                        if len(contenido_total) > 10000:
                            break
                except Exception:
                    continue
    except Exception as e:
        logger.warning(f"Error en Crawl4AI: {e}")
    return contenido_total


# ============================================================
# Ollama: extracción + redacción profesional (Corrección 4)
# ============================================================

def _ollama_disponible() -> bool:
    """Verifica si Ollama está corriendo."""
    try:
        resp = requests.get(f"{OLLAMA_URL}/api/tags", timeout=2)
        return resp.status_code == 200
    except Exception:
        return False


def _warmup_ollama():
    """
    Pre-carga el modelo en VRAM enviando un prompt mínimo.
    Evita que la primera extracción real sufra cold-start timeout.
    """
    try:
        requests.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model": OLLAMA_MODEL,
                "prompt": "OK",
                "stream": False,
                "options": {"num_predict": 1}
            },
            timeout=60
        )
        logger.info("Ollama warmup completado")
    except Exception as e:
        logger.warning(f"Ollama warmup falló (no crítico): {e}")


def _extraer_con_ollama(marca: str, modelo: str, texto: str) -> list:
    """
    Usa Ollama (Qwen 2.5 7B) para extraer características de texto web y redactarlas
    en formato estructurado profesional para el Sistema OGTI.
    """
    prompt = f"""Analiza las especificaciones técnicas del producto "{marca} {modelo}".
Extrae las características técnicas reales en este formato JSON exacto:
{{
  "caracteristicas": [
    {{"nombre": "Nombre de la característica", "valor": "Valor técnico exacto"}}
  ]
}}

REGLAS OBLIGATORIAS:
1. Devuelve ÚNICAMENTE el objeto JSON sin texto antes ni después.
2. Cada elemento debe tener las llaves "nombre" y "valor".
3. Copia los valores técnicos EXACTAMENTE como aparecen en el texto fuente sin inventar datos.
4. Máximo 8 características principales que definan al bien.
5. Si el texto NO contiene especificaciones técnicas sobre "{marca} {modelo}", devuelve {{"caracteristicas": []}}.

TEXTO DE LA PÁGINA WEB:
{texto[:3500]}"""

    try:
        resp = requests.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model": OLLAMA_MODEL,
                "prompt": prompt,
                "format": "json",
                "stream": False,
                "options": {
                    "temperature": 0.1,
                    "num_predict": 450
                }
            },
            timeout=120
        )
        if resp.status_code == 200:
            respuesta = resp.json().get('response', '{}')
            try:
                data = json.loads(respuesta)
                specs = data.get('caracteristicas', [])
                if isinstance(specs, list) and len(specs) > 0:
                    return [
                        {'nombre': str(s.get('nombre', '')).strip(), 'valor': str(s.get('valor', '')).strip()}
                        for s in specs
                        if s.get('nombre') and s.get('valor')
                    ][:10]
            except Exception:
                # Respaldo con regex si viniera como array plano
                match = re.search(r'\[[\s\S]*?\]', respuesta)
                if match:
                    specs = json.loads(match.group())
                    if isinstance(specs, list) and len(specs) > 0:
                        return [
                            {'nombre': str(s.get('nombre', '')).strip(), 'valor': str(s.get('valor', '')).strip()}
                            for s in specs
                            if s.get('nombre') and s.get('valor')
                        ][:10]
    except Exception as e:
        logger.warning(f"Error en Ollama: {e}")
    return []


IGNORED_DOMAINS = [
    'manualowl', 'manualslib', 'manual.do', 'manual.ec', 'user-manual',
    'nodevice', 'scribd', 'manualsdir', 'safe-manuals',
    'manual-hub', 'central-manuales', 'instrucciones-de-uso', 'ebay.com'
]

# ============================================================
# Nivel 2: Fallback web scraping (sin Crawl4AI)
# ============================================================

def _buscar_web_fallback(marca: str, modelo: str) -> list:
    """Scraping directo de Bing/DuckDuckGo con Ollama o regex."""
    query_str = f"{marca} {modelo} ficha tecnica especificaciones"
    urls = _bing_urls(query_str)
    specs = []
    seen = set()
    ollama_intentado = False  # Solo intentar Ollama UNA vez para evitar cascada de timeouts

    for url in urls[:4]:
        try:
            resp = requests.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"},
                timeout=8,
            )
            if resp.status_code != 200:
                continue

            soup = BeautifulSoup(resp.text, 'html.parser')
            for tag in soup(['script', 'style', 'nav', 'header', 'footer', 'noscript']):
                tag.decompose()
            texto_pagina = soup.get_text(separator=' ', strip=True)

            # Intentar Ollama SOLO en la primera URL con contenido suficiente
            if not ollama_intentado and _ollama_disponible() and len(texto_pagina) > 200:
                ollama_intentado = True
                _warmup_ollama()
                ollama_specs = _extraer_con_ollama(marca, modelo, texto_pagina[:3500])
                if ollama_specs:
                    return ollama_specs

            # Si no hay Ollama, fallback a regex
            page_specs = _extraer_specs_de_html(resp.text)
            for sp in page_specs:
                key = sp['nombre'].lower()
                if key not in seen and len(specs) < 15:
                    seen.add(key)
                    specs.append(sp)
            if len(specs) >= 8:
                break
        except Exception:
            continue
    return specs


# ============================================================
# Buscador de URLs específicas (DuckDuckGo + Bing)
# ============================================================

def _bing_urls(query_str: str) -> list:
    """Obtiene URLs específicas de fichas técnicas ignorando portadas y sitios de manuales."""
    import base64
    from urllib.parse import unquote, urlparse

    urls = []
    seen = set()

    # 1. DuckDuckGo HTML (Devuelve páginas de productos muy precisas)
    try:
        resp = requests.post(
            'https://html.duckduckgo.com/html/',
            data={'q': query_str},
            headers={'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36'},
            timeout=8
        )
        if resp.status_code == 200:
            soup = BeautifulSoup(resp.text, 'html.parser')
            for a in soup.find_all('a', class_='result__url'):
                href = a.get('href', '').strip()
                if 'uddg=' in href:
                    m = re.search(r'uddg=([^&]+)', href)
                    if m:
                        href = unquote(m.group(1))
                if href.startswith('http'):
                    parsed = urlparse(href)
                    if any(bad in href.lower() for bad in IGNORED_DOMAINS):
                        continue
                    if parsed.path and parsed.path != '/' and not href.lower().endswith('.pdf'):
                        if href not in seen:
                            seen.add(href)
                            urls.append(href)
    except Exception as e:
        logger.warning(f"DuckDuckGo search error: {e}")

    # 2. Bing Search (Respaldo)
    try:
        resp = requests.get(
            "https://www.bing.com/search",
            params={"q": query_str},
            headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"},
            timeout=8,
        )
        if resp.status_code == 200:
            for match in re.finditer(r'href="https?://[^"]+u=a1([^&"]+)', resp.text):
                s = match.group(1)
                s += "=" * (-len(s) % 4)
                try:
                    decoded = base64.urlsafe_b64decode(s).decode("utf-8", "ignore")
                    if decoded.startswith("http"):
                        parsed = urlparse(decoded)
                        if any(bad in decoded.lower() for bad in IGNORED_DOMAINS):
                            continue
                        if parsed.path and parsed.path != '/' and not decoded.lower().endswith('.pdf'):
                            if decoded not in seen:
                                seen.add(decoded)
                                urls.append(decoded)
                except Exception:
                    continue
    except Exception as e:
        logger.warning(f"Bing search error: {e}")

    return urls[:6]


# ============================================================
# Extractores de texto
# ============================================================

SPEC_KEYWORDS = [
    'resolución', 'resolucion', 'velocidad', 'memoria', 'procesador', 'pantalla',
    'batería', 'bateria', 'dimensiones', 'peso', 'sistema operativo', 'capacidad',
    'almacenamiento', 'conectividad', 'puertos', 'puerto', 'cámara', 'camara',
    'garantía', 'garantia', 'escaneo', 'impresión', 'impresion',
    'wifi', 'wi-fi', 'bluetooth', 'tinta', 'cartucho', 'toner',
    'voltaje', 'consumo', 'frecuencia', 'tecnología', 'tecnologia', 'interfaz',
    'alimentación', 'alimentacion', 'autonomía', 'autonomia', 'rango',
    'temperatura', 'rendimiento', 'formato', 'conexión', 'conexion',
    'sensor', 'marca', 'modelo', 'color', 'tamaño', 'tamano', 'pulgadas',
    'escáner', 'escaner', 'dpi', 'ppm', 'ram', 'disco', 'ssd', 'hdd',
]

UNIT_PATTERN = re.compile(
    r'(\d+\s*(x|\*|×)\s*\d+|\b\d+(\.\d+)?\s*'
    r'(dpi|ppm|ghz|mhz|hz|gb|mb|tb|mp|kg|g|cm|mm|pulg|inch|mah|db|mbps|gbps|w|v|a)\b)',
    re.IGNORECASE,
)


DISCARD_PHRASES = [
    'http://', 'https://', 'www.', 'cookie', 'privacidad', 'privacy',
    'derechos reservados', 'all rights reserved', 'términos', 'terms',
    'política', 'policy', 'suscrib', 'navegador', 'browser', 'javascript',
    'iniciar sesión', 'login', 'registrar', 'cart', 'carrito', 'checkout',
    'crítica', 'critica', 'reseña', 'review', 'opinión', 'opinion',
    'comentario', 'desventaja', 'ventaja', 'pros', 'cons', 'defecto',
    'queja', 'borde', 'común', 'comun', 'incluyen', 'aspecto',
    'tamaño de archivo', 'tamano de archivo', 'file size', 'descargar manual'
]

def _es_valida_spec(key: str, val: str) -> bool:
    if not key or not val:
        return False
    key_clean = key.strip()
    val_clean = val.strip()

    # Una clave técnica no es una oración ni párrafo
    if len(key_clean) > 35 or len(val_clean) > 120:
        return False
    if len(key_clean.split()) > 4:
        return False
    if len(key_clean) < 2 or len(val_clean) < 2:
        return False

    if 'http://' in key.lower() or 'https://' in key.lower() or 'http://' in val.lower() or 'https://' in val.lower():
        return False
    if re.search(r'\[.*?\]\(.*?\)', key) or re.search(r'\[.*?\]\(.*?\)', val):
        return False

    combined = (key + ' ' + val).lower()
    for phrase in DISCARD_PHRASES:
        if phrase in combined:
            return False

    return True


def _es_label_spec(key: str) -> bool:
    kl = (key or '').lower()
    return any(kw in kl for kw in SPEC_KEYWORDS)


def _extraer_specs_de_html(html: str) -> list:
    """Extrae specs de HTML buscando tablas y listas clave:valor."""
    specs = []
    seen = set()

    # Limpiar HTML
    clean = re.sub(r'<script.*?>.*?</script>', '', html, flags=re.DOTALL)
    clean = re.sub(r'<style.*?>.*?</style>', '', clean, flags=re.DOTALL)

    # Buscar tablas con specs
    for match in re.finditer(r'<tr[^>]*>(.*?)</tr>', clean, re.DOTALL):
        row = match.group(1)
        cells = re.findall(r'<t[hd][^>]*>(.*?)</t[hd]>', row, re.DOTALL)
        if len(cells) >= 2:
            key = re.sub(r'<[^>]+>', '', cells[0]).strip()
            val = re.sub(r'<[^>]+>', '', cells[1]).strip()
            if _es_label_spec(key) and _es_valida_spec(key, val) and len(val) <= 100:
                k = key.lower()
                if k not in seen:
                    seen.add(k)
                    specs.append({'nombre': key, 'valor': val})

    # Buscar listas con dos puntos
    text = re.sub(r'<[^>]+>', '\n', clean)
    for line in text.splitlines():
        line = line.strip()
        if ':' in line and len(line) < 150:
            parts = line.split(':', 1)
            key = parts[0].strip()
            val = parts[1].strip()
            if _es_label_spec(key) and _es_valida_spec(key, val) and len(val) <= 100:
                k = key.lower()
                if k not in seen and len(specs) < 15:
                    seen.add(k)
                    specs.append({'nombre': key, 'valor': val})

    return specs


def _extraer_specs_de_texto(text: str) -> list:
    """Extrae specs de texto markdown o plano."""
    specs = []
    seen = set()

    for line in text.splitlines():
        clean = re.sub(r'^[*\-•#\s]+', '', line).strip()
        # Tablas markdown
        if '|' in clean:
            parts = [p.strip() for p in clean.split('|') if p.strip()]
            if len(parts) >= 2:
                key, val = parts[0], parts[1]
                if _es_label_spec(key) and _es_valida_spec(key, val) and len(val) <= 100:
                    k = key.lower()
                    if k not in seen:
                        seen.add(k)
                        specs.append({'nombre': key, 'valor': val})
            continue
        # Listas clave:valor
        if ':' in clean:
            key, val = clean.split(':', 1)
            key, val = key.strip(), val.strip()
            if _es_label_spec(key) and _es_valida_spec(key, val) and len(val) <= 100:
                k = key.lower()
                if k not in seen and len(specs) < 15:
                    seen.add(k)
                    specs.append({'nombre': key, 'valor': val})

    return specs


# ============================================================
# Corrección 4: Redacción profesional básica (sin Ollama)
# ============================================================

def _redaccion_basica(specs: list) -> list:
    """
    Limpieza y capitalización profesional cuando Ollama no está disponible.
    Convierte 'ram 16gb ddr4' → 'RAM de 16 GB DDR4'.
    """
    result = []
    for sp in specs:
        nombre = sp.get('nombre', '').strip()
        valor = sp.get('valor', '').strip()

        if not _es_valida_spec(nombre, valor):
            continue

        # Capitalizar nombre
        nombre = nombre.title() if nombre.islower() else nombre

        # Limpiar valor: espaciar unidades pegadas (16GB → 16 GB)
        valor = re.sub(r'(\d)(GB|MB|TB|GHz|MHz|Hz|DPI|PPM|MP)', r'\1 \2', valor, flags=re.IGNORECASE)
        # Capitalizar primera letra si todo está en minúsculas
        if valor and valor[0].islower():
            valor = valor[0].upper() + valor[1:]

        result.append({'nombre': nombre, 'valor': valor})
    return result
