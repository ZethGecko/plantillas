# Fase 1 — Comprensión del negocio (Sistema OGTI)

## 1. Contexto institucional
- **Nombre del proyecto:** Sistema OGTI
- **Entidad:** Municipalidad Provincial de San Román — Juliaca (Puno, Perú)
- **Área responsable:** Oficina General de Tecnologías de la Información (OGTI)
- **Usuario final:** JEFE_OGTI y OPERADOR de la OGTI

## 2. Problema de negocio
La redacción manual de Especificaciones Técnicas (ET) y Fichas Técnicas (FT) para bienes informáticos/TI consume tiempo excesivo del personal administrativo, es propensa a errores de formato (campos obligatorios vacíos, correlativos mal numerados, cartas de almacén mal estructuradas) y permite duplicar números de serie de equipos.

**Cuantificación del problema (datos de la oficina OGTI - Juliaca):**
- Volumen estimado mensual: ~20 ET y ~20 FT por mes (población objetivo para el piloto).
- Tiempo promedio de redacción manual de una ET: ~120 minutos (estimación del JEFE_OGTI basada en registros de la oficina; objetivo ≤15 min). *Nota: estos registros no se adjuntan como fuente documental en esta versión; se trata de una estimación operativa, no un dato estadístico verificado.*
- Tiempo promedio de redacción manual de una FT: ~60 minutos (estimación del JEFE_OGTI basada en registros de la oficina; no es meta C1 pero referente). *Nota: estimación operativa del JEFE_OGTI, no dato estadístico verificado.*
- Costo estimado: **60 h-persona/mes** dedicadas a redacción manual (20 ET × 2 h + 20 FT × 1 h). Datos referenciales del personal administrativo municipal.

## 3. Objetivo de negocio
Automatizar la generación de documentos oficiales de ET y FT mediante plantillas Word parametrizadas y datos de la base de datos institucional, reduciendo el esfuerzo operativo y asegurando el cumplimiento del formato requerido por la municipalidad.

## 4. Criterios de éxito medibles (antes de modelar)
| ID | Criterio de éxito | Meta | Cómo se mide |
|----|-------------------|------|--------------|
| C1 | Tiempo de elaboración de una ET | Reducir de ~120 min a ≤15 min (≥87,5 % de reducción) | Registro de tiempo del operador antes y después del despliegue |
| C2 | Tasa de errores de formato en documentos generados | < 1 % (campos obligatorios vacíos, correlativo incorrecto, carta mal formada) | Revisión de muestra aleatoria de documentos generados por el JEFE_OGTI |
| C3 | Duplicados de número de serie en FT | 0 duplicados | Consulta SQL `SELECT numero_serie, COUNT(*) FROM fichas_tecnicas GROUP BY numero_serie HAVING COUNT(*) > 1` |
| C4 | Correlativo de fichas secuencial sin huecos | 100 % | Verificación de `contador_fichas.ultimo_numero` vs registros existentes por año |
| C5 | Aceptación del documento en la oficina de almacén | ≥ 95 % de documentos firmados sin correcciones de formato | Registro de devoluciones/correcciones del área de almacén |

## 5. Supuestos y restricciones
- **Supuesto 1:** Las plantillas oficiales `.docx` no cambiarán durante el piloto.
- **Supuesto 2:** El sistema no reemplaza la revisión y aprobación del JEFE_OGTI; es una herramienta de apoyo, no de sustitución.
- **Restricción 1:** No se contempla firma digital en esta versión; los documentos se imprimen y firman físicamente.
- **Restricción 2:** La extracción de specs vía Firecrawl es opcional y depende de disponibilidad de API y conectividad.
- **Plan de verificación de estimaciones:** antes del piloto, se solicitará al JEFE_OGTI un registro de los últimos 3 meses con fecha, tipo de documento y tiempo dedicado a la redacción manual, para contrastar las estimaciones de ~120 min (ET) y ~60 min (FT) con datos reales de la oficina.

## 6. Alcance del proyecto
- **In-scope:** ET y FT de bienes informáticos/TI (PCs, laptops, impresoras, equipos de red); generación de documentos Word; correlativos atómicos; validación de unicidad de serie.
- **Out-of-scope:** órdenes de compra, contratos, facturación, firma electrónica, integración con sistemas contables externos, inventario físico completo de bienes no informáticos.

## 7. Roles y responsabilidades
- **JEFE_OGTI:** aprueba y finaliza ET/FT, revisa calidad del documento generado, gestiona catálogos.
- **OPERADOR:** registra y edita ET/FT en borrador, consulta información.

## 8. Plan de proyecto (alto nivel)
Fase 1: Comprensión del negocio → Fase 2: Comprensión de los datos → Fase 3: Preparación de los datos → Fase 4: Modelado (motor de generación) → Fase 5: Evaluación de negocio → Fase 6: Despliegue y monitoreo.

## 9. Retroalimentación entre fases
- **Entrada de fases anteriores:** ninguna (fase inicial).
- **Salida hacia fases posteriores:** criterios C1–C5 guían el diseño de prueba de la Fase 4 y la matriz de evaluación de la Fase 5.

---

**Estado:** ✅ Cumple (criterios de éxito, alcance, supuestos y restricciones documentados)
**Pendiente gestionado:** validar los tiempos históricos con registros oficiales de la OGTI (para futura actualización del piloto, semana 1).