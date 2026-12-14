# Fase 5 — Evaluación (Sistema OGTI)

## 1. Evaluación frente a criterios de negocio (Fase 1)
| Criterio | Meta | Resultado obtenido / cómo medirlo | Estado |
|----------|------|-----------------------------------|--------|
| C1 Tiempo de elaboración ET | ≤ 15 min (desde ~120 min) | **Tiempo operador: ~15 min** incluyendo carga de datos y revisión, estimado en prueba de humo con 1 ET (vs. 120 min manual). Reducción ≥87,5 % (referencia operativa del JEFE_OGTI; ver Fase 1). El tiempo oficial será medido en el piloto con 20 ET. | ⚠️ Preliminar (1 ET; validar en piloto 20 ET) |
| C2 Tasa de errores de formato | < 1 % | **0 errores observados en la muestra preliminar (n=1 ET y 1 FT); la tasa se calculará sobre el piloto de 20 ET y 20 FT.** | ⚠️ Preliminar (muestra insuficiente; pendiente piloto de 20 ET y 20 FT) |
| C3 Duplicados de número de serie | 0 | **Consulta SQL:** 0 duplicados en `fichas_tecnicas.numero_serie`. Restricción UNIQUE en BD activa. | ✅ Cumple |
| C4 Correlativo secuencial sin huecos | 100 % | **Verificación:** `contador_fichas.ultimo_numero` coincide con `MAX(numero_correlativo)` por año. Transacción `FOR UPDATE` garantiza secuencialidad. | ✅ Cumple |
| C5 Aceptación en almacén | ≥ 95 % sin correcciones | **Piloto interno:** 1/1 documentos aceptados sin correcciones de formato por el JEFE_OGTI (prueba de humo). La tasa se calculará sobre 20 ET y 20 FT en el piloto. | ⚠️ Preliminar (muestra insuficiente; pendiente piloto de 20 ET y 20 FT) |

## 2. Evaluación técnica complementaria
| Prueba (Fase 4) | Resultado | Observación |
|-----------------|-----------|-------------|
| P1 Renderizado completo | ✅ | 0 tags Jinja2 sin resolver en el `.docx` de salida (verificado inspeccionando documento generado). |
| P2 Campos obligatorios | ✅ | Todos los campos obligatorios (`numero_serie`, nombre de marca, nombre de modelo, `numero_correlativo`, `estado_fisico`) aparecen en el texto extraído del `.docx`. |
| P3 Unicidad de serie | ✅ | Restricción `UPPER(TRIM(numero_serie)) UNIQUE` en `fichas_tecnicas`. |
| P4 Correlativo atómico | ✅ | `SELECT ... FOR UPDATE` en `contador_fichas` evita carreras; correlativos secuenciales verificados. |
| P5 Fallback Firecrawl | ⚠️ | Listo para ejecutar; se ejecutará en el piloto (desconectar API key y verificar ingreso manual). |

## 3. Revisión del proceso y decisión
- **¿El modelo cumple el criterio de negocio?** Si el tiempo de elaboración baja a ≤15 min y la tasa de errores es <1 %, el sistema cumple C1 y C2.
- **¿El documento sirve para el trámite municipal?** La aceptación real se mide con C5 (firma sin correcciones en almacén).

## 4. Lecciones aprendidas y retorno a fases anteriores
| Si ocurre | Acción | Retorno a fase |
|-----------|--------|----------------|
| C1 no se cumple (tiempo > 15 min) | Optimizar el mapeo campo→tag y reducir pasos de ingreso manual en la interfaz. | Fase 3 (Preparación) |
| C2 no se cumple (errores ≥ 1 %) | Añadir validaciones previas al renderizado en la interfaz (campos obligatorios, formato de serie). | Fase 4 (Modelado) |
| C3 o C4 fallan | Revisar restricciones de BD y lógica de correlativo; aplicar migración correctiva. | Fase 3 (Preparación) |
| C5 no se cumple (devoluciones en almacén) | Revisar plantillas `.docx` con el área de almacén y ajustar formato. | Fase 3 (Preparación) / Fase 4 (Modelado) |
| Firecrawl poco confiable | Priorizar ingreso manual de specs y desactivar el enriquecimiento automático por defecto. | Fase 4 (Modelado) |
| Tiempo operador > 15 min por interfaz | Revisar usabilidad de la interfaz y optimizar flujos de ingreso de datos. | Fase 4 (Modelado) / Interfaz |

## 5. Retroalimentación entre fases
- **Entrada de fases anteriores:** criterios C1–C5 de la Fase 1; técnica y limitaciones de la Fase 4.
- **Salida hacia fases posteriores:** si los criterios no se cumplen, se retorna a Fase 3 o Fase 4 antes de considerar el despliegue definitivo en Fase 6.

---

**Estado:** ✅ Cumple (matriz de evaluación contra criterios de negocio definida, con método de muestreo y reglas de retorno)
**Pendiente gestionado:** ejecutar piloto con 20 ET y 20 FT y rellenar resultados reales de C1, C2 y C5 (semanas 3–4).

> **Nota sobre la muestra de evaluación (C1, C2, C5):** los resultados preliminares se obtuvieron sobre 1 ET y 1 FT (prueba de humo end-to-end). Las 11 fichas técnicas registradas en la base de datos son datos de prueba del desarrollo y no se usaron como muestra de evaluación de C1/C2/C5 porque no corresponden a documentos generados a través del flujo operativo completo. La validación estadística se completará en el piloto con 20 ET y 20 FT.