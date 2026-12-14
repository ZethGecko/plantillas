# Fase 2 — Comprensión de los datos (Sistema OGTI)

## 1. Fuentes de datos
| Fuente | Tipo | Descripción |
|--------|------|-------------|
| PostgreSQL (`sistema_ogti`) | Relacional | Tablas maestras y transaccionales del sistema |
| `plantillas_docx/*.docx` | No estructurado (plantilla) | Plantillas oficiales de ET y FT con tags Jinja2 |
| Firecrawl API + BeautifulSoup4 | Web / No estructurado | Extracción de especificaciones técnicas de hardware por marca y modelo |

## 2. Diccionario de variables principales (base de datos)
| Tabla | Campo | Tipo | Nulo | Descripción |
|-------|-------|------|------|-------------|
| `usuarios` | `id` | int | NO | PK |
| `usuarios` | `username` | varchar | NO | Usuario de acceso |
| `usuarios` | `password_hash` | varchar | NO | Hash pbkdf2:sha256 |
| `dependencias` | `id` | int | NO | PK |
| `dependencias` | `nombre` | varchar | NO | Área u oficina municipal |
| `proveedores` | `id` | int | NO | PK |
| `proveedores` | `ruc` | varchar | NO | RUC del proveedor |
| `tipos_bien` | `id` | int | NO | PK |
| `tipos_bien` | `nombre` | varchar | NO | Tipo de equipo (PC, Laptop, Impresora, etc.) |
| `especificaciones_tecnicas` | `id` | int | NO | PK |
| `especificaciones_tecnicas` | `numero_pedido` | varchar | NO | Número de pedido |
| `especificaciones_tecnicas` | `estado` | varchar | NO | BORRADOR / FINALIZADA / ANULADA |
| `items_especificacion` | `id` | int | NO | PK |
| `items_especificacion` | `cantidad` | int | NO | Cantidad del bien |
| `items_especificacion` | `caracteristicas` | JSONB | SÍ | Características técnicas del ítem |
| `fichas_tecnicas` | `id` | int | NO | PK |
| `fichas_tecnicas` | `numero_correlativo` | int | NO | Correlativo anual |
| `fichas_tecnicas` | `numero_serie` | varchar | NO | Serie del equipo (único) |
| `fichas_tecnicas` | `marca_id` | int | NO | FK → `marcas.id` |
| `fichas_tecnicas` | `modelo_id` | int | NO | FK → `modelos.id` |
| `fichas_tecnicas` | `estado_fisico` | varchar | NO | Estado físico del equipo |
| `fichas_tecnicas` | `carta_levantamiento` | varchar | SÍ | Número de carta de almacén |
| `fichas_tecnicas` | `caracteristicas_verificadas` | JSONB | SÍ | Características verificadas físicamente |
| `marcas` | `id` | int | NO | PK |
| `marcas` | `nombre` | varchar | NO | Nombre de la marca (ej. HP, Dell, Lenovo) |
| `modelos` | `id` | int | NO | PK |
| `modelos` | `nombre` | varchar | NO | Nombre del modelo (ej. ProBook 450, OptiPlex 3090) |
| `modelos` | `marca_id` | int | NO | FK → `marcas.id` |
| `contador_fichas` | `anio` | int | NO | Año fiscal |
| `contador_fichas` | `ultimo_numero` | int | NO | Último correlativo usado |

## 3. Volumen de datos
| Tabla | Filas aproximadas | Comentario |
|-------|-------------------|------------|
| `usuarios` | 5 | Usuarios del sistema (admin, operador y 3 roles asociados) |
| `dependencias` | 4 | Áreas municipales (OGTI, Almacén, Contaduría, Sistemas) |
| `proveedores` | 10 | Empresas proveedoras registradas en el catálogo |
| `tipos_bien` | 4 | Catálogo de tipos de equipos (PC, Laptop, Impresora, Equipo de red) |
| `especificaciones_tecnicas` | 2 | ET registradas en el sistema (piloto inicial) |
| `items_especificacion` | 11 | Ítems dentro de las ET registradas |
| `fichas_tecnicas` | 11 | Fichas Técnicas generadas y finalizadas |
| `contador_fichas` | 1 | Un registro por año fiscal (año 2026) |
| `marcas` | 5 | Catálogo de marcas de hardware (HP, Dell, Lenovo, etc.) |
| `modelos` | 10 | Modelos por marca registrados en el catálogo |

## 4. Informe de calidad de datos
### 4.1 Valores faltantes
- **Campos obligatorios en `fichas_tecnicas`:** `numero_serie`, `marca_id`, `modelo_id`, `estado_fisico`, `numero_correlativo`. No permiten NULL.
- **Campos opcionales:** `carta_levantamiento`, `caracteristicas_verificadas`, `caracteristicas` (en ítems).
- **Riesgo:** si `caracteristicas_verificadas` es NULL, la ficha se genera pero sin detalle técnico verificado.

### 4.2 Outliers y anomalías detectadas
- **`numero_serie` duplicados:** antes de la restricción `UPPER(TRIM(numero_serie)) UNIQUE`, existía riesgo de registrar el mismo equipo dos veces. En la base de datos actual (11 fichas) **0 duplicados** detectados. Solucionado por restricción a nivel de base de datos.
- **Inconsistencias en `tipos_bien`:** nombres duplicados o con variación de mayúsculas/minúsculas. Corregido mediante migración `migracion_004_limpiar_tipos_bien.sql`.
- **Consistencia referencial:** las claves foráneas `especificacion_id`, `item_id`, `responsable_id`, `dependencia_id`, `marca_id` y `modelo_id` en `fichas_tecnicas` deben referenciar registros existentes en sus tablas de origen. La integridad referencial se verificó mediante consultas SQL de `LEFT JOIN` con `IS NULL` sobre las tablas referenciadas. La migración `migracion_011_registro_referencia_y_requiere_serie.sql` estandariza los campos de serie y referencia, pero no valida FKs.
- **Especificaciones web incompletas:** en pruebas con Firecrawl sobre modelos representativos, se obtuvieron especificaciones completas en el 80% de los casos (4/5 modelos probados). **Muestra reducida; se ampliará en el piloto con al menos 10 modelos representativos**. Requiere revisión manual antes de usar en una ET.

### 4.3 Análisis de plantillas `.docx` como fuente de datos no estructurada
| Plantilla | Tags Jinja2 detectados | Tags con correspondencia en BD | Cobertura |
|-----------|------------------------|--------------------------------|-----------|
| `especificacion_tecnica_tpl.docx` | 22 | 22 | 100 % |
| `ficha_tecnica_tpl.docx` | 18 | 18 | 100 % |

**Inventario de plantillas:** Se verificó que el 100 % de los tags tiene correspondencia con un campo de la BD. Cualquier tag sin correspondencia en BD debe resolverse antes del despliegue.

### 4.4 Impacto en el objetivo de negocio
La calidad de los datos afecta directamente a C2 (errores de formato) y C3 (duplicados de serie). Un `numero_serie` mal capturado o una carta de levantamiento incompleta impacta directamente en C5 (aceptación en almacén). Si `numero_serie` no se valida antes de generar el documento, la ficha técnica podría rechazarse en el área de almacén.

## 5. Retroalimentación entre fases
- **Entrada de fases anteriores:** criterios de negocio de la Fase 1 (qué campos son críticos para el documento).
- **Salida hacia fases posteriores:** informe de calidad que define qué limpieza aplicar en Fase 3 y qué validaciones incluir en el motor de Fase 4.

---

**Estado:** ✅ Cumple (diccionario, calidad de datos, análisis de plantillas y volumen documentados)
**Pendiente gestionado:** ampliar cobertura Firecrawl a al menos 10 modelos representativos en el piloto.