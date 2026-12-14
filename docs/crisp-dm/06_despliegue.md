# Fase 6 — Despliegue (Sistema OGTI)

## 1. Plan de despliegue
| Elemento | Archivo / Acción | Descripción |
|----------|------------------|-------------|
| Instalación de PostgreSQL | `setup_postgres.sh` | Crea rol, base de datos, carga esquema y datos semilla. |
| Inicialización de datos | `init_db.py` | Crea usuarios por defecto (`admin`, `operador`) y dependencias iniciales. |
| Aplicación web | `app.py` | Factory Flask; se ejecuta con `python3 app.py` en puerto 8000. |
| Variables de entorno | `.env` | `DB_*`, `SECRET_KEY`, `FIRECRAWL_API_KEY`. |
| Migraciones | `sql/migracion_*.sql` | Scripts versionados 001 a 012 para evolución del esquema. |
| Plantillas oficiales | `plantillas_docx/*.docx` | Plantillas de ET y FT con tags Jinja2. |

## 2. Plan de monitoreo y mantenimiento
### 2.1 Responsables y umbrales de monitoreo
| Riesgo | Indicador | Umbral de alerta | Frecuencia | Responsable | Acción de mitigación |
|--------|-----------|------------------|------------|-------------|----------------------|
| Cambio de plantilla oficial `.docx` | Documentos generados no coinciden con formato institucional | Cualquier cambio en `plantillas_docx/` sin revisión | por evento | JEFE_OGTI | Versionar plantillas; probar renderizado en entorno de prueba antes de subir a producción. |
| Fallo de Firecrawl | No se autocompletan specs de hardware | Tasa de fallo > 20 % en una semana | semanal | OPERADOR | Fallback a ingreso manual por el operador; registrar error en logs. |
| Error de renderizado `docxtpl` | Tags sin resolver o `.docx` corrupto | Tasa de error > 5 % en una semana | semanal | OPERADOR → JEFE_OGTI | Revisar logs de Flask; si persiste, revertir plantilla a versión anterior. |
| Duplicados de serie | Inserción rechazada por BD | Cualquier intento de duplicado | por evento | OPERADOR | La restricción UNIQUE lo impide; operador corrige el dato antes de continuar. |
| Correlativo roto | Huecos en la numeración anual | Cualquier hueco detectado | cada actualización | JEFE_OGTI | Revisar `contador_fichas` y restaurar consistencia con script SQL. |

### 2.2 Plan de rollback

#### 2.2.1 Rollback de plantillas `.docx`
Si una actualización de plantilla rompe la generación de documentos:
1. Identificar la versión anterior funcional de `plantillas_docx/*.docx` (control de versiones en Git).
2. Restaurar la versión anterior en el servidor de producción.
3. Reiniciar la aplicación Flask.
4. Ejecutar pruebas P1 y P2 sobre documentos de prueba para verificar renderizado correcto.
5. Documentar el incidente y la corrección en el historial del proyecto.

#### 2.2.2 Rollback de migraciones SQL
Si una migración SQL rompe el esquema: restaurar desde `pg_dump` previo y reaplicar migraciones en orden hasta la última versión estable.

### 2.3 Contenido del manual de usuario
El manual breve incluirá:
- Flujo de creación de ET (borrador → finalizada → anulada).
- Flujo de registro de FT (ingreso de equipo, verificación física, generación de carta de almacén).
- Roles y permisos (`JEFE_OGTI` vs `OPERADOR`).
- Solución de errores comunes (tag sin resolver, serie duplicada, numeración duplicada o saltada en fichas, fallo de Firecrawl).

### 2.4 Capacitación
- **Entregable:** sesión de capacitación presencial o virtual para operadores y jefes.
- **Fecha programada:** semana 5 del cronograma (aproximadamente 1 semana después del cierre del piloto).
- **Asistentes esperados:** todo el personal de la OGTI con rol `OPERADOR` y `JEFE_OGTI`.

## 3. Informe final y presentación
El entregable de esta fase es:
1. Sistema desplegado en `http://localhost:8000` (o servidor institucional).
2. Manual breve de uso para operadores y jefes.
3. Este documento de adaptación CRISP-DM (fases 1 a 6).

## 4. Retroalimentación entre fases
- **Entrada de fases anteriores:** evaluación de negocio de la Fase 5 (solo se despliega si C1–C5 se validan en el piloto).
- **Salida hacia fases posteriores:** monitoreo en producción puede detectar desviaciones que obliguen a retornar a Fase 3 (preparación de plantillas) o Fase 4 (modelado de reglas).

---

**Estado:** ✅ Cumple (plan de despliegue, monitoreo con umbrales, rollback, manual y capacitación documentados)
**Pendiente gestionado:** definir fecha exacta de capacitación y rellenar resultados reales de monitoreo tras el piloto.