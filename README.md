# SISTEMA OGTI

**Municipalidad Provincial de San Román — Juliaca**
**Oficina General de Tecnologías de la Información (OGTI)**

Sistema web para la gestión administrativa de fichas técnicas de bienes tecnológicos, incorporando reconocimiento óptico de caracteres (OCR) para autocompletado automático de datos desde PDFs.

Permite generar estandarizar Especificaciones Técnicas (ET) y Fichas Técnicas (FT) vinculadas a cartas de almacén institucionales, con trazabilidad completa de usuarios, estados y correlativos anuales.

## Módulos Principales

| Módulo | Descripción |
|--------|-------------|
| **Fichas Técnicas** | Registro y gestión de bienes recibidos (marca, modelo, serie, proveedor, responsable, checklist, correlativo anual). |
| **Especificaciones Técnicas** | Formulación de requisitos de compra, ítems del pedido y generación de documento oficial `.docx`. |
| **Usuarios y Roles** | Control de acceso con roles `OPERADOR` y `JEFE_OGTI` (hash de contraseñas pbkdf2:sha256). |
| **Catálogos** | Proveedores, dependencias, responsables, tipos de bien y actividades operativas. |
| **Historial** | Búsqueda multicriterio de fichas y especificaciones. |
| **OCR Automatizado** | Lectura de PDFs escaneados (pdftoppm + tesseract, idioma español) para autocompletar marca, modelo, serie, proveedor, garantía, costo, etc. |

## Tecnologías

- **Backend:** Flask 3.0.3 (Python 3.10+)
- **Base de Datos:** PostgreSQL 14+ con JSONB
- **Documentos:** docxtpl + python-docx (plantillas `.docx` oficiales)
- **OCR:** poppler-utils + tesseract-ocr (`spa.traineddata`)
- **Frontend:** HTML5, CSS3, JavaScript vanilla
- **Seguridad:** Werkzeug Security, sesiones Flask, CSRF

## Documentación

- **`INSTRUCCIONES.md`** — Guía completa de despliegue, configuración de base de datos, migraciones, funcionalidades y solución de problemas.
- **`GUIA_USO.md`** — Manual de uso parte por parte con lugares para capturas de pantalla.
- **`INFORME_PROYECTO.md`** — Informe general del proyecto, problema que soluciona y alcance.

---

*Desarrollado para la Oficina General de Tecnologías de la Información — Municipalidad Provincial de San Román, Juliaca.*
