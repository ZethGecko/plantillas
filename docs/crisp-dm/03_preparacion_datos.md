# Fase 3 — Preparación de los datos (Sistema OGTI)

## 1. Capa A — Preparación de la fuente de datos (base de datos)
| Acción | Archivo / Componente | Descripción |
|--------|----------------------|-------------|
| Limpieza de tipos de bien | `sql/migracion_004_limpiar_tipos_bien.sql` | Normalización de nombres, eliminación de duplicados y estandarización de mayúsculas/minúsculas en `tipos_bien`. |
| Registro de referencia y serie | `sql/migracion_011_registro_referencia_y_requiere_serie.sql` | Estandarización de campos relacionados con número de serie y requerimiento de serie por tipo de bien. |
| Correlativo atómico | `services/numeracion.py` | Generación de correlativo anual (`181-2026`) mediante transacción `SELECT ... FOR UPDATE` en `contador_fichas`. |

## 2. Capa B — Preparación del artefacto de salida (mapeo a plantilla)
### 2.1 Tabla de mapeo campo → tag Jinja2
| Tag Jinja2 en plantilla | Campo / tabla de origen | Transformación aplicada |
|-------------------------|-------------------------|-------------------------|
| `{{ numero_correlativo }}` | `fichas_tecnicas.numero_correlativo` + `anio` | Concatenación `{numero}-{anio}` (ej. `181-2026`) |
| `{{ marca }}` | `marcas.nombre` (vía `fichas_tecnicas.marca_id`) | `UPPER(TRIM())` |
| `{{ modelo }}` | `modelos.nombre` (vía `fichas_tecnicas.modelo_id`) | `TRIM()` |
| `{{ numero_serie }}` | `fichas_tecnicas.numero_serie` | `UPPER(TRIM())` |
| `{{ estado_fisico }}` | `fichas_tecnicas.estado_fisico` | Sin transformación (valor catálogo) |
| `{{ carta_levantamiento }}` | `fichas_tecnicas.carta_levantamiento` | `TRIM()`; si es NULL, se renderiza vacía |
| `{{ sufijo_carta }}` | `config.SUFIJO_CARTA` | Constante `MPSR-J/OGA/OL/AC/WDB` |
| `{% for item in items %}` | `items_especificacion` filtrado por `especificacion_id` | Iteración sobre ítems de la ET |
| `{{ item.descripcion }}` | `items_especificacion.descripcion` | Sin transformación |
| `{{ item.cantidad }}` | `items_especificacion.cantidad` | Entero |
| `{{ item.caracteristicas }}` | `items_especificacion.caracteristicas` (JSONB) | Serialización a texto plano: cada característica como `nombre: valor` separada por saltos de línea. Si el JSONB está vacío, se muestra "Sin características registradas." |

### 2.2 Manejo de valores nulos en la generación
| Campo | Valor nulo | Comportamiento en el documento generado |
|-------|------------|-----------------------------------------|
| `carta_levantamiento` | NULL | Se renderiza espacio vacío en la etiqueta correspondiente |
| `caracteristicas_verificadas` | NULL / JSON vacío | Se omite la sección de características verificadas en el documento generado. |
| `caracteristicas` (ítems) | NULL | Se deja en blanco la celda de características del ítem |

> **Decisión registrada:** los campos obligatorios de la BD (`numero_serie`, `marca_id`, `modelo_id`, `estado_fisico`) nunca son NULL; los opcionales se renderizan vacíos o con "N/A" según el diseño de la plantilla, sin bloquear la generación del documento.

## 3. Justificación de variables incluidas en ET y FT
### Especificación Técnica (ET)
| Variable | Incluida | Justificación |
|----------|----------|---------------|
| `denominacion_adquisicion` | Sí | Campo obligatorio en el TDR municipal. |
| `centro_costo_id` | Sí | Requerido para contabilidad y presupuesto. |
| `actividad_operativa_id` | Sí | Requerido para clasificación del gasto. |
| `meta_anio` / `anio_fiscal` | Sí | Identifica el ejercicio presupuestal. |
| `items_especificacion.cantidad` | Sí | Base del requerimiento de compra. |
| `items_especificacion.caracteristicas` | Sí | Detalle técnico que el proveedor debe cumplir. |
| `password_hash` | No | Dato interno de seguridad, no pertenece al documento oficial. |
| `id` técnico de tablas | No | Identificador de base de datos, sin significado para el usuario final. |

### Ficha Técnica (FT)
| Variable | Incluida | Justificación |
|----------|----------|---------------|
| `numero_correlativo` + `anio` | Sí | Identificador único de la ficha (ej. 181-2026). |
| `marca`, `modelo`, `numero_serie` | Sí | Datos de identificación física del equipo. |
| `estado_fisico` | Sí | Condición del bien al ingreso (Nuevo, Bueno, Regular, etc.). |
| `carta_levantamiento` | Sí | Soporte del ingreso al almacén. |
| `caracteristicas_verificadas` | Sí | Evidencia de verificación física del equipo recibido. |
| `password_hash`, timestamps internos | No | No son parte del documento entregable al usuario. |

## 4. Variables excluidas y por qué
- Campos de auditoría interna (`created_at`, `updated_at`, IDs técnicos): no añaden valor al trámite municipal y saturarían el documento.
- **Credenciales de usuarios (`password_hash`): se excluye de toda plantilla de ET o FT; su gestión y almacenamiento corresponde a `routes/auth.py` y no forma parte del documento entregable.**

## 5. Dataset final descrito
El dataset de entrada para la generación de documentos consiste en:
- Una fila de `especificaciones_tecnicas` con sus `items_especificacion` relacionados (para ET).
- Una fila de `fichas_tecnicas` con sus relaciones a `especificaciones_tecnicas`, `items_especificacion`, `marcas`, `modelos`, `responsables`, `dependencias` (para FT).
- Plantillas `.docx` oficiales con tags Jinja2 predefinidos.

## 6. Retroalimentación entre fases
- **Entrada de fases anteriores:** diccionario y calidad de datos de la Fase 2 (define qué campos están disponibles y su calidad).
- **Salida hacia fases posteriores:** tabla de mapeo y reglas de nulos que alimentan el motor de renderizado de la Fase 4 y las pruebas P1–P2.

---

**Estado:** ✅ Cumple (registro de limpieza, mapeo explícito, manejo de nulos resuelto y justificación documentados)
**Pendiente gestionado:** (cierre — decisión registrada en la tabla 2.2: los campos opcionales se renderizan vacíos o con "N/A" según diseño de plantilla, sin bloquear la generación).