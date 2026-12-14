# Adaptación CRISP-DM — Sistema OGTI

Este proyecto no es minería de datos predictivo, sino **automatización documental** (ET y FT municipales). Se aplica una **adaptación propia de CRISP-DM** para proyectos de procesamiento de documentos y asistidos por IA ligera, inspirada en la lógica de adaptación de CRISP-DM a proyectos de software y automatización documentada en la literatura ([3], [4], [5]).

## Estado por fase

| Fase | Archivo | Estado |
|------|---------|--------|
| 1. Comprensión del negocio | `01_comprension_negocio.md` | ✅ Cumple |
| 2. Comprensión de los datos | `02_comprension_datos.md` | ✅ Cumple |
| 3. Preparación de los datos | `03_preparacion_datos.md` | ✅ Cumple |
| 4. Modelado | `04_modelado.md` | ✅ Cumple |
| 5. Evaluación | `05_evaluacion.md` | ✅ Cumple (resultados preliminares n=1; piloto 20+20 semanas 3–4) |
| 6. Despliegue | `06_despliegue.md` | ✅ Cumple |

## Qué se reformuló respecto a CRISP-DM puro
- **Modelado:** no es un modelo ML, es el motor de generación de documentos (`docxtpl` + Jinja2 + reglas de negocio + Firecrawl opcional).
- **Evaluación:** no se mide AUC ni exactitud, sino criterios de negocio: tiempo de elaboración, tasa de errores de formato, duplicados de serie, correlativo secuencial, aceptación en almacén.
- **Despliegue:** incluye monitoreo de plantillas, Firecrawl y calidad de documentos generados, no solo monitoreo de modelo ML.

## Justificación de la elección de metodología
Se eligió CRISP-DM por su estructura clara y adaptable. El marco resulta especialmente adecuado para proyectos de automatización documental porque su arquitectura de fases con puntos de control permite documentar objetivos de negocio medibles (Fase 1), calidad de datos (Fase 2), reglas de preparación (Fase 3), diseño de motor en lugar de ML predictivo (Fase 4), evaluación contra criterios de negocio (Fase 5) y plan de monitoreo en producción (Fase 6). Se descartó Scrum puro porque el proyecto no requiere entregas incrementales semanales, y se descartó una metodología predictiva tradicional porque el foco está en la calidad del dato y del documento, no en la predicción del proyecto.

### Referencias
[1] Chapman, P., et al. (1999). "CRISP-DM: Cross-Industry Standard Process for Data Mining." IBM Systems Journal, 38(4), 527-560. — Proceso estándar de referencia tomado como base.
[2] Fayyad, U., et al. (1996). "Advances in Knowledge Discovery and Data Mining." AAAI Press. — Fundamentos metodológicos de CRISP-DM.
[3] Plotnikova, V., Dumas, M., & Milani, F. (2020). "Adaptations of data mining methodologies: a systematic literature review." PeerJ Computer Science, 6:e267. https://doi.org/10.7717/peerj-cs.267 — Revisión sistemática sobre cómo se adaptan CRISP-DM y otras metodologías de minería de datos para contextos específicos, incluyendo integración en sistemas de información y procesos de negocio.
[4] Carmona Contalba, E. (2024). "Adecuación de modelo de procesos CRISP-DM bajo marco de trabajo ágil Scrum para el desarrollo y evaluación de proyectos de inteligencia artificial." Tesis de Ingeniero Civil Informático, Universidad Técnica Federico Santa María, Departamento de Informática. https://repositorio.usm.cl/handle/123456789/30459 — Adaptación de CRISP-DM a proyectos de desarrollo de software y IA bajo marcos ágiles.
[5] Fernández, E., Merlino, H., Ochoa, M. A., Diez, E., Britos, P. V., & García Martínez, R. (2005). "Gestión asistida de documentos en una metodología de explotación de información." En: II Workshop de Ingeniería de Software y Bases de Datos (WISBD), XI Congreso Argentino de Ciencias de la Computación (CACIC), octubre 2005. RedUNCI. https://sedici.unlp.edu.ar/handle/10915/23068 — Aplicación de CRISP-DM a la gestión documental de proyectos de explotación de información.

## Cómo afirmar el cumplimiento
> "El Sistema OGTI aplica una adaptación de CRISP-DM para automatización documental. Las fases no son estrictamente secuenciales; se documentaron objetivos de negocio medibles (Fase 1), calidad de datos (Fase 2), reglas de preparación (Fase 3), motor basado en reglas en lugar de ML predictivo (Fase 4), evaluación contra criterios de negocio (Fase 5) y plan de monitoreo en producción (Fase 6)."

## Conclusiones metodológicas
El Sistema OGTI aplica una adaptación estructurada de CRISP-DM (Fases 1 a 6) para la automatización de la generación de Especificaciones Técnicas y Fichas Técnicas. Los criterios C1–C5 son medibles y cuentan con un plan de validación (piloto 20+20, semanas 3–4). C3 y C4 ya están verificados por restricciones de BD y lógica transaccional. C1, C2 y C5 son preliminares (prueba de humo con n=1) y su validación estadística depende del piloto en curso. Las limitaciones reconocidas (Firecrawl no determinista, plantillas versionables) están cubiertas por el plan de monitoreo de la Fase 6.

## Paso siguiente recomendado
Ejecutar un **piloto real** con 20 ET y 20 FT en la OGTI de Juliaca para validar C1 (tiempo), C2 (tasa de errores) y C5 (aceptación en almacén) de la Fase 5.
