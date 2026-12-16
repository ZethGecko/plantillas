# Informe del Proyecto — Sistema OGTI

**Municipalidad Provincial de San Román — Juliaca**
**Oficina General de Tecnologías de la Información (OGTI)**

---

## 1. Resumen Ejecutivo

El Sistema OGTI es una aplicación web desarrollada en **Python con Flask** que permite gestionar de manera integral la generación de documentos oficiales de tecnología de la información para la Municipalidad Provincial de San Román. Su objetivo principal es estandarizar, automatizar y dar trazabilidad a dos procesos institucionales críticos:

1. **Especificaciones Técnicas (ET):** Formulación de requisitos y Términos de Referencia (TDR) para la adquisición de bienes informáticos y de redes.
2. **Fichas Técnicas (FT):** Registro, verificación física y asignación de bienes tecnológicos recibidos (computadoras, laptops, impresoras, equipos de red, UPS, etc.), vinculados a cartas de almacén institucionales.

El sistema elimina el manejo manual de documentos en papel y reduce errores de transcripción al generar automáticamente los archivos `.docx` oficiales listos para firma e impresión.

---

## 2. Problema que Soluciona

Antes de este sistema, la Oficina General de Tecnologías de la Información enfrentaba los siguientes problemas:

| Problema | Descripción | Solución del Sistema |
|----------|-------------|----------------------|
| **Documentación dispersa** | Las especificaciones y fichas se redactaban en documentos sueltos sin estandarizar. | Plantillas `.docx` oficiales rellenadas automáticamente con datos validados. |
| **Falta de trazabilidad** | No existía control de quién creó, aprobó o finalizó cada documento. | Auditoría completa con usuario creador, usuario que finalizó, fechas y estados. |
| **Duplicados de equipos** | Se podían registrar varios bienes con el mismo número de serie. | Restricción `UNIQUE` en `numero_serie` y validación AJAX en tiempo real. |
| **Errores en características técnicas** | Las especificaciones de marca/modelo se escribían a mano y con errores. | Búsqueda web automática (Firecrawl / scraping) para extraer specs reales del fabricante. |
| **Numeración desordenada** | Los correlativos de fichas podían repetirse o saltarse. | Generador atómico por año con bloqueo `SELECT ... FOR UPDATE`. |
| **Solo el jefe puede finalizar** | Cualquier operador podía marcar documentos como finalizados. | Control de roles en backend: `JEFE_OGTI` para finalizar/anular fichas y ETs. |

---

## 3. Alcance y Funcionalidades Implementadas

### 3.1 Autenticación y Control de Acceso (`routes/auth.py`)
- Login y logout con sesiones Flask.
- Hash de contraseñas con `pbkdf2:sha256` (Werkzeug).
- Dos roles: `JEFE_OGTI` (control total) y `OPERADOR` (registro y edición).
- Decoradores `@login_required` y `@rol_required` que validan permisos en backend, no solo en la UI.
- Gestión de usuarios (crear, activar/desactivar, listar) solo para `JEFE_OGTI`.

### 3.2 Catálogos de Apoyo (`routes/catalogos.py`)
- Proveedores (con validación de RUC de 11 dígitos).
- Dependencias/oficinas municipales.
- Responsables de recibo de bienes.
- Tipos de bien con características típicas y bandera `requiere_serie`.
- Actividades operativas (código + nombre).
- Plantillas de características por marca + modelo.
- **Búsqueda web de especificaciones:** patrón Cache-Aside que consulta PostgreSQL primero y, si no existe, busca en la web con Firecrawl u Ollama (nivel de extracción profesional) y fallback a scraping de Bing/DuckDuckGo.

### 3.3 Especificaciones Técnicas (ET) (`routes/especificaciones.py`)
- Registro por referencia de documento físico recibido (`REFERENCIA_EXTERNA`).
- Redacción interna completa desde cero.
- Edición solo en estado `BORRADOR`.
- Gestión de ítems del pedido (descripción, cantidad, unidad, tipo de bien, imagen referencial, condiciones previas, reglamentos).
- Imágenes referenciales por ítem.
- Finalización y reapertura de ETs.
- Generación y descarga del documento `.docx` oficial desde plantilla institucional.

### 3.4 Fichas Técnicas (FT) (`routes/fichas.py`)
- Registro manual vinculado a una ET e ítem existente.
- **OCR de PDF:** procesamiento de documentos escaneados (carta de levantamiento, guía de remisión, orden de compra) con `pdftoppm` + `tesseract` para autocompletar marca, modelo, serie, proveedor, RUC, garantía, costo y características.
- Creación de ficha directamente desde PDF sin ET previa (crea ET implícita).
- Validación de unicidad de número de serie.
- Checklist de verificación obligatorio (6 casillas) antes de finalizar.
- Correlativo atómico anual (formato `NNN-AAAA`, ej. `058-2026`).
- Finalización y anulación solo por `JEFE_OGTI`.
- Carga masiva de fichas.
- Generación y descarga del documento `.docx` oficial de ficha técnica.

### 3.5 Historial y Búsqueda (`routes/historial.py`)
- Búsqueda multicriterio de fichas técnicas y especificaciones técnicas.
- Filtros por número, pedido, tipo de bien, proveedor, responsable, año, estado, marca y serie.

### 3.6 Generación de Documentos (`services/docx_service.py`)
- Estrategia híbrida: `docxtpl` para textos simples + `python-docx` para manipulación de tablas e imágenes.
- Plantillas oficiales `.docx` en `plantillas_docx/`.
- Fuente institucional Century Gothic 9pt para características.
- Imágenes referenciales intercaladas con características de cada ítem.
- Exportación listo para firma e impresión.

### 3.7 Infraestructura y Base de Datos
- **PostgreSQL 14+** con soporte JSONB para características dinámicas.
- Esquema en `sql/schema.sql` con 13 tablas principales.
- 10+ archivos de migración para evolución del esquema.
- Scripts de instalación automatizada: `setup_postgres.sh` y `init_db.py`.
- Validación de entorno al iniciar (`services/validar_entorno.py`): binarios OCR, tessdata, plantillas y directorios.
- Variables de entorno centralizadas en `config.py` y `.env`.

---

## 4. Stack Tecnológico

| Capa | Tecnología | Versión | Rol |
|------|-----------|---------|-----|
| Backend | Python | 3.10+ | Lógica de negocio |
| Framework Web | Flask | 3.0.3 | API REST y plantillas HTML |
| Base de Datos | PostgreSQL | 14+ | Almacenamiento relacional con JSONB |
| Conector DB | psycopg2-binary | 2.9.9 | Conexión a PostgreSQL |
| Documentos .docx | docxtpl + python-docx | 0.18.0 / 1.1.2 | Rellenado de plantillas oficiales |
| OCR | pdftoppm + tesseract | poppler-utils / tesseract-ocr | Extracción de datos de PDF escaneados |
| Búsqueda Web | Firecrawl API / Ollama / BeautifulSoup4 | - | Especificaciones técnicas de hardware |
| Seguridad | Werkzeug Security | - | Hash de contraseñas y sesiones |
| Frontend | HTML5 + CSS3 + Vanilla JS | - | Interfaz institucional responsiva |

---

## 5. Usuarios Predeterminados

| Usuario | Contraseña | Rol | Permisos |
|---------|-----------|-----|----------|
| `admin` | `ogti2026` | `JEFE_OGTI` | Control total, aprobación, catálogos, finalización/anulación |
| `operador` | `ogti2026` | `OPERADOR` | Registro y edición de ET/FT en borrador, consultas |

> ⚠️ Cambiar las contraseñas en producción.

---

## 6. Estados de los Documentos

| Estado | Descripción | ¿Editable? | ¿Quién puede finalizar? |
|--------|-------------|------------|------------------------|
| `BORRADOR` | Documento en creación o modificación | Sí | JEFE_OGTI (FT) / Cualquier autenticado (ET) |
| `FINALIZADA` | Documento cerrado y listo para usar | No | — |
| `ANULADA` | Documento anulado con motivo registrado | No | — |

---

## 7. Estructura del Proyecto

```
Sistema_OGTI/
├── app.py                      # Entry point y factoría Flask
├── config.py                   # Configuración centralizada
├── .env / .env.example         # Variables de entorno
├── requirements.txt            # Dependencias Python
├── setup_postgres.sh           # Instalación automática PostgreSQL
├── init_db.py                  # Inicialización BD y datos semilla
├── preparar_plantillas.py      # Preparación de plantillas .docx
├── test_import.py
├── sql/
│   ├── schema.sql              # Esquema DDL completo
│   └── migracion_*.sql         # Migraciones 001 a 010
├── routes/
│   ├── auth.py                 # Autenticación, usuarios, dashboard
│   ├── catalogos.py            # CRUD catálogos y búsqueda web
│   ├── especificaciones.py     # Gestión de ET
│   ├── fichas.py               # Gestión de FT, OCR, carga masiva
│   └── historial.py            # Búsqueda histórica
├── services/
│   ├── __init__.py / db.py     # Conexión y helpers DB
│   ├── docx_service.py         # Generación de documentos .docx
│   ├── firecrawl_service.py    # Búsqueda specs técnicas web
│   ├── numeracion.py           # Correlativo atómico anual
│   ├── ocr_service.py          # OCR de PDF con tesseract
│   ├── validar_entorno.py      # Validación de dependencias al iniciar
│   └── tessdata/               # Idiomas tesseract (spa, eng)
├── plantillas_docx/
│   ├── especificacion_tecnica_tpl.docx
│   └── ficha_tecnica_tpl.docx
├── templates/                  # Plantillas HTML (Jinja2)
├── static/                     # CSS, JS, imágenes
├── docs/                       # Documentación técnica y ejemplos
├── tests/                      # Archivos de prueba
├── temp_uploads/               # Subidas temporales
└── venv/                       # Entorno virtual Python
```

---

## 8. Reglas de Negocio Clave

1. **Unicidad de número de serie:** No se permite registrar dos fichas con el mismo número de serie (normalizado a mayúsculas y sin espacios).
2. **Correlativo atómico:** El número de ficha (`NNN-AAAA`) se asigna con bloqueo de fila por año fiscal para evitar duplicados en concurrencia.
3. **Finalización restringida:** Solo `JEFE_OGTI` puede finalizar y anular Fichas Técnicas.
4. **Checklist obligatorio:** Una ficha no puede finalizar sin completar todas las casillas del checklist de verificación.
5. **Solo borradores editables:** ETs y FTs solo se pueden editar mientras estén en estado `BORRADOR`.
6. **Carta de almacén:** Se forma con el correlativo más el sufijo institucional `MPSR-J/OGA/OL/AC/WDB`.

---

## 9. Métricas y Resultados Esperados

- Reducción del tiempo de redactado de Especificaciones Técnicas gracias a la búsqueda web automática de características.
- Cero duplicados de número de serie en el inventario de bienes.
- Trazabilidad completa de quién creó, modificó y finalizó cada documento.
- Documentos oficiales `.docx` generados en segundos, listos para firma institucional.
- Separación clara de responsabilidades entre operador (registro) y jefe de OGTI (aprobación/finalización).

---

*Documento generado como parte de la documentación del Sistema OGTI — Municipalidad Provincial de San Román, Juliaca.*
