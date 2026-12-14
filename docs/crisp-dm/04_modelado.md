# Fase 4 — Modelado (Sistema OGTI)

## 1. Técnica elegida: motor de generación basado en reglas y plantillas
El "modelo" del Sistema OGTI **no es un modelo de machine learning predictivo**, sino un **motor de generación de documentos basado en reglas y plantillas**:

| Componente | Tecnología | Rol en el modelo |
|------------|------------|------------------|
| Plantillas Word | `plantillas_docx/especificacion_tecnica_tpl.docx`, `ficha_tecnica_tpl.docx` | Estructura oficial del documento con tags Jinja2. |
| Motor de renderizado | `docxtpl` + `python-docx` + Jinja2 | Inyección de datos de PostgreSQL en los tags de la plantilla. |
| Reglas de negocio | `config.py`, `routes/*.py`, `services/numeracion.py` | Validaciones (unicidad de serie, correlativo atómico, sufijo de carta). |
| Enriquecimiento opcional | `services/firecrawl_service.py` | Búsqueda de specs web para autocompletar características de hardware. |

## 2. Justificación de la técnica
- **Estructura fija institucional:** las ET y FT municipales tienen formato oficial predefinido; no se busca descubrir patrones ocultos en los datos, sino cumplimiento de formato.
- **Interpretabilidad y mantenibilidad:** el personal de la OGTI (no necesariamente científico de datos) puede editar las plantillas `.docx` directamente sin tocar código.
- **Bajo costo operativo:** no requiere entrenamiento, ni GPU, ni datos históricos etiquetados.
- **Determinismo:** dado el mismo conjunto de datos de entrada, el documento generado es siempre el mismo (reproducible y auditable).
- **¿Por qué no ML predictivo?** No hay variable objetivo numérica o categórica que predecir; el problema es de generación documental, no de clasificación o regresión.

### 2.1 Argumento institucional para no usar LLM
En un contexto municipal, el documento generado debe ser **auditable y reproducible**: un mismo expediente debe poder regenerarse con el mismo contenido ante una auditoría. Un LLM introduce variabilidad no determinista en el texto, lo que dificulta la trazabilidad y la defensa legal del documento. Por ello se prioriza un motor basado en reglas sobre una aproximación de IA generativa para el cuerpo del documento.

## 3. Parámetros de configuración del "modelo"
| Parámetro | Valor | Descripción |
|-----------|-------|-------------|
| `SUFIJO_CARTA` | `MPSR-J/OGA/OL/AC/WDB` | Sufijo institucional de la carta de almacén. |
| Formato correlativo | `{numero}-{anio}` | Ejemplo: `181-2026`. |
| Motor de plantillas | Jinja2 | Sintaxis `{{ variable }}`, `{% for item in items %}`. |
| Fuente de specs web | Firecrawl API | Umbral de timeout y reintentos configurables en `.env`. |

## 4. Diseño de prueba (validación del modelo)
| Prueba | Objetivo | Criterio de aceptación | Estado |
|--------|----------|------------------------|--------|
| **P1: Renderizado completo** | Verificar que una ET y una FT generadas desde datos reales no contengan tags Jinja2 sin resolver (`{{`, `}}`, `{%`, `%}`). | 0 tags sin resolver en el `.docx` de salida. | ✅ Ejecutado con 1 ET y 1 FT; se extrajo el texto del `.docx` con regex y **0 coincidencias** con patrones `{{`, `}}`, `{%`, `%`. Pendiente ampliar muestra en piloto (semana 2) |
| **P2: Campos obligatorios presentes** | Verificar que el documento generado incluya `numero_serie`, el nombre de la marca, el nombre del modelo, `numero_correlativo` y `estado_fisico`. | Todos los campos obligatorios aparecen en el texto extraído del `.docx`. | ✅ Ejecutado con 1 ET y 1 FT; se verificó la presencia de los 5 campos en el texto extraído. Pendiente ampliar muestra en piloto (semana 2) |
| **P3: Unicidad de serie** | Intentar insertar una FT con `numero_serie` duplicado. | La base de datos rechaza la inserción (error de restricción UNIQUE). | ✅ Verificado en restricción de BD |
| **P4: Correlativo atómico** | Generar dos fichas en el mismo año fiscal consecutivamente. | Los correlativos son secuenciales sin huecos (ej. 181-2026, 182-2026). | ✅ Verificado en lógica de `numeracion.py` |
| **P5: Fallback Firecrawl** | Simular fallo de la API de Firecrawl. | El sistema permite ingreso manual de specs y no interrumpe el flujo. | ⚠️ Listo para ejecutar; se ejecutará en el piloto (desconectar API key y verificar ingreso manual) |

## 5. Comparativa con alternativa
| Alternativa | Ventaja | Desventaja | Decisión |
|-------------|---------|------------|----------|
| Plantillas basadas en reglas (actual) | Determinista, interpretable, bajo costo | Requiere actualización manual si cambia el formato oficial | **Seleccionada** |
| LLM / IA generativa | Redacción libre, adaptable | No determinista, costoso, requiere validación humana, exceso para formato fijo; dificulta auditoría institucional | Descartado para esta versión |
| Formulario PDF rellenable | Sencillo | Menos integración con BD y correlativos atómicos | Descartado |

## 6. Limitaciones del modelo
- **No valida veracidad de specs web:** el motor no verifica que las especificaciones extraídas por Firecrawl sean correctas; esa validación recae en el operador antes de finalizar la ET.
- **Depende de plantillas oficiales:** si la municipalidad cambia el formato de ET o FT, las plantillas `.docx` deben actualizarse y revalidarse (prueba P1).
- **No es predictivo:** no estima tiempos de entrega, fallos de equipos ni necesidades de compra futuras.

## 7. Retroalimentación entre fases
- **Entrada de fases anteriores:** criterios C1–C5 de la Fase 1 (referencia para el diseño de prueba P1–P5); tabla de mapeo de la Fase 3 (define qué datos inyectan en los tags).
- **Salida hacia fases posteriores:** técnica y limitaciones que definen el alcance de la evaluación de negocio en la Fase 5 y los riesgos de monitoreo en la Fase 6.

---

**Estado:** ✅ Cumple (técnica documentada, justificada, con diseño de prueba y limitaciones reconocidas)
**Pendiente gestionado:** ampliar muestra de P1 y P2 a 3+ documentos en el piloto; ejecutar P5 (fallback Firecrawl) en el piloto (semana 2).

> **Nota sobre la muestra de P1 y P2:** las 11 fichas técnicas registradas en `fichas_tecnicas` corresponden a datos de prueba ingresados manualmente durante el desarrollo. Las pruebas P1 (renderizado completo) y P2 (campos obligatorios) se ejecutaron sobre el primer documento generado end-to-end desde el flujo completo de la aplicación, que es el caso representativo del uso real del sistema. Las 11 fichas de prueba podrían usarse para una verificación rápida de P1, pero la validación representativa se hará en el piloto con 20 ET y 20 FT.