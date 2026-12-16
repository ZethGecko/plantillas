# Guía de Uso — Sistema OGTI

**Municipalidad Provincial de San Román — Juliaca**
**Oficina General de Tecnologías de la Información (OGTI)**

---

> 📸 **Convención:** En cada sección encontrarás la señal **[CAPTURA AQUÍ]** indicando el lugar recomendado para insertar una captura de pantalla de la interfaz correspondiente.

---

## Tabla de Contenidos

1. [Requisitos Previos e Instalación](#1-requisitos-previos-e-instalación)
2. [Inicio de Sesión](#2-inicio-de-sesión)
3. [Panel de Control (Dashboard)](#3-panel-de-control-dashboard)
4. [Gestión de Usuarios](#4-gestión-de-usuarios)
5. [Catálogos de Apoyo](#5-catálogos-de-apoyo)
6. [Especificaciones Técnicas (ET)](#6-especificaciones-técnicas-et)
7. [Fichas Técnicas (FT)](#7-fichas-técnicas-ft)
8. [OCR — Crear Ficha desde PDF](#8-ocr---crear-ficha-desde-pdf)
9. [Historial y Búsqueda](#9-historial-y-búsqueda)
10. [Descarga de Documentos .docx](#10-descarga-de-documentos-docx)
11. [Roles y Permisos](#11-roles-y-permisos)

---

## 1. Requisitos Previos e Instalación

### 1.1 Prerrequisitos del sistema

- Sistema operativo Linux (Ubuntu/Debian recomendado).
- Python 3.10 o superior.
- PostgreSQL 14 o superior instalado y en ejecución.
- `pdftoppm` (poppler-utils) y `tesseract-ocr` con datos de idioma español (`spa.traineddata`).
- Permisos de `sudo` para configurar la base de datos.

### 1.2 Pasos de instalación

```bash
# 1. Clonar o posicionarse en el proyecto
cd /ruta/al/proyecto/Sistema_OGTI

# 2. Crear y activar entorno virtual
python3 -m venv venv
source venv/bin/activate

# 3. Instalar dependencias Python
pip install --upgrade pip
pip install -r requirements.txt

# 4. Configurar variables de entorno
cp .env.example .env
# Editar .env con las credenciales de PostgreSQL
```

### 1.3 Configuración de PostgreSQL

**Opción A (script automatizado):**
```bash
sudo bash setup_postgres.sh
```

**Opción B (manual):**
```bash
sudo -u postgres psql -c "CREATE ROLE fulanito WITH LOGIN CREATEDB PASSWORD 'ogti2026';"
sudo -u postgres createdb -O fulanito sistema_ogti
PGPASSWORD=ogti2026 psql -h localhost -U fulanito -d sistema_ogti -f sql/schema.sql
export DB_PASSWORD=ogti2026
python3 init_db.py
```

### 1.4 Iniciar la aplicación

```bash
export DB_PASSWORD=ogti2026
python3 app.py
```

La aplicación estará disponible en: **`http://localhost:8000`**

**[CAPTURA AQUÍ]** — Terminal mostrando el mensaje de Flask corriendo en `http://localhost:8000` y los logs de validación de entorno (`=== Validación de entorno completada: TODO OK ===`).

---

## 2. Inicio de Sesión

Al acceder a `http://localhost:8000` se muestra la pantalla de login.

**Credenciales predeterminadas:**

| Usuario | Contraseña | Rol |
|---------|-----------|-----|
| `admin` | `ogti2026` | `JEFE_OGTI` |
| `operador` | `ogti2026` | `OPERADOR` |

### Pasos

1. Ingresar el usuario en el campo **Usuario**.
2. Ingresar la contraseña en el campo **Contraseña**.
3. Hacer clic en **🔐 Iniciar Sesión**.
4. Si las credenciales son correctas, se redirige al Panel de Control.
5. Si son incorrectas, se muestra un mensaje de error.

**[CAPTURA AQUÍ]** — Pantalla de login con el escudo institucional y los campos de usuario/contraseña.

**[CAPTURA AQUÍ]** — Mensaje de error "Usuario o contraseña incorrectos" (opcional, para documentar el caso de fallo).

---

## 3. Panel de Control (Dashboard)

Es la página principal tras iniciar sesión. Muestra un resumen rápido del estado del sistema.

### Elementos principales

- **Estadísticas:** cantidad de ET y FT en estado `BORRADOR` y `FINALIZADA`.
- **Botones de acción rápida:** "Nueva Especificación Técnica" y "Nueva Ficha Técnica".
- **Últimas fichas finalizadas:** listado de las 10 fichas más recientes con número, descripción, marca/modelo, serie, creador, fecha y estado.

### Pasos

1. Desde el dashboard, ver los indicadores estadísticos.
2. Hacer clic en "➕ Nueva Especificación Técnica" para crear una ET.
3. Hacer clic en "➕ Nueva Ficha Técnica" para crear una FT.
4. Hacer clic en "Ver todas" para ir al listado de fichas.
5. Hacer clic en "Ver" de cualquier ficha para ver su detalle.

**[CAPTURA AQUÍ]** — Panel de control mostrando las 4 tarjetas de estadísticas y la tabla de últimas fichas finalizadas.

---

## 4. Gestión de Usuarios

Solo disponible para el rol `JEFE_OGTI`. Permite crear, listar y activar/desactivar cuentas de usuario.

### Rutas
- Vista: `/usuarios` (requiere rol `JEFE_OGTI`)
- API: `/api/usuarios` (GET listar, POST crear, PUT toggle-activo)

### Pasos (crear usuario)

1. Ir a la sección de Gestión de Usuarios.
2. Ingresar username, contraseña, nombre completo, cargo y rol (`OPERADOR` o `JEFE_OGTI`).
3. Hacer clic en Guardar.
4. El usuario queda registrado con contraseña hasheada.

### Pasos (activar/desactivar)

1. En el listado de usuarios, localizar la cuenta.
2. Cambiar el estado activo/inactivo.
3. No se puede desactivar la propia cuenta.

**[CAPTURA AQUÍ]** — Pantalla de gestión de usuarios con el formulario de creación y el listado de cuentas existentes.

---

## 5. Catálogos de Apoyo

Permiten administrar los datos maestros del sistema: proveedores, dependencias, responsables, tipos de bien y actividades operativas.

### 5.1 Proveedores

- RUC de exactamente 11 dígitos numéricos (validado).
- Razón social, dirección, teléfono y correo.
- El RUC debe ser único.

**[CAPTURA AQUÍ]** — Listado de proveedores y formulario de registro de nuevo proveedor.

### 5.2 Dependencias

- Nombre de la oficina/dependencia municipal.
- Edificio y pabellón/piso.

**[CAPTURA AQUÍ]** — Listado de dependencias y formulario de nueva dependencia.

### 5.3 Responsables

- Nombre, cargo, teléfono, correo.
- Asociación con una dependencia.

**[CAPTURA AQUÍ]** — Listado de responsables y formulario de nuevo responsable.

### 5.4 Tipos de Bien

- Nombre del tipo de bien (ej. Laptop, Impresora, Switch de Red).
- Características típicas en formato JSON (se sugieren al crear ítems).
- Bandera `requiere_serie`: si está activa, la ficha técnica obligará a ingresar número de serie.

**[CAPTURA AQUÍ]** — Listado de tipos de bien con sus características típicas y el checkbox "Requiere Número de Serie".

### 5.5 Actividades Operativas

- Código y nombre de la actividad operativa (para la tabla superior de la ET).

**[CAPTURA AQUÍ]** — Listado de actividades operativas.

### 5.6 Búsqueda web de especificaciones

Al crear un ítem o editar características de una ficha, se puede usar el botón **🔍 Buscar en web** para obtener automáticamente las especificaciones técnicas del fabricante (marca + modelo).

**[CAPTURA AQUÍ]** — Modal o sección de búsqueda web mostrando las características sugeridas desde internet.

---

## 6. Especificaciones Técnicas (ET)

La ET es el documento que formaliza los requisitos de compra de un bien. Existen dos modos de creación:

### 6.1 Registrar ET recibida (desde documento físico)

Para cuando otra oficina entrega una ET impresa o escaneada.

**Ruta:** `/especificaciones/nueva`

**Pasos:**

1. Ir a **Nueva Especificación Técnica** (desde el dashboard o el listado).
2. Seleccionar la opción de registrar ET recibida.
3. Llenar los datos del pedido de compra:
   - N° Pedido de Compra (solo dígitos).
   - Fecha del pedido.
   - Oficina / Dependencia solicitante.
   - Denominación de la Adquisición.
   - Meta presupuestal y año fiscal.
   - Adjunto del documento recibido (PDF, JPG, PNG — opcional pero recomendado).
   - Finalidad / Objetivo (opcional).
4. Agregar ítems del pedido (descripción, cantidad, unidad de medida).
5. Hacer clic en **💾 Registrar Especificación**.
6. El sistema crea la ET en estado `FINALIZADA` (origen `REFERENCIA_EXTERNA`).

**[CAPTURA AQUÍ]** — Formulario de registro de ET recibida con los campos del pedido y la tabla de ítems.

**[CAPTURA AQUÍ]** — Mensaje de confirmación "Especificación registrada exitosamente".

### 6.2 Redactar ET interna

Para cuando la OGTI redacta la especificación desde cero.

**Ruta:** `/especificaciones/nueva-interna`

**Pasos:**

1. Ir a **📝 Redactar ET Interna**.
2. Llenar los campos generales (centro de costo, actividad operativa, denominación, pedido, fecha, año, proveedor).
3. Agregar ítems con sus características, clasificador, unidad, cantidad, condiciones previas y reglamentos.
4. Subir imagen referencial por ítem (opcional).
5. Guardar como borrador.
6. Editar mientras esté en `BORRADOR`.
7. Finalizar la ET (cambia a `FINALIZADA`).

**[CAPTURA AQUÍ]** — Formulario de redacción interna de ET con la tabla de ítems y características.

**[CAPTURA AQUÍ]** — Vista de detalle de una ET mostrando ítems, características y avance de fichas vinculadas.

### 6.3 Gestión de ítems de una ET

- Agregar, editar y eliminar ítems solo si la ET está en `BORRADOR`.
- Cada ítem puede tener una imagen referencial.
- Las características pueden buscarse en la web.

### 6.4 Finalizar y reabrir ET

- **Finalizar:** requiere al menos un ítem. Cambia estado a `FINALIZADA`.
- **Reabrir:** permite editar una ET finalizada (vuelve a `BORRADOR`).

**[CAPTURA AQUÍ]** — Botones de "Finalizar" y "Reabrir" en la vista de detalle de una ET.

---

## 7. Fichas Técnicas (FT)

La FT registra el bien físico recibido, verifica sus características y asigna el correlativo oficial.

### 7.1 Crear Ficha Técnica manual

**Ruta:** `/fichas/nueva`

**Pasos:**

1. Ir a **➕ Nueva Ficha Técnica**.
2. **Paso 1 — Seleccionar ET e Ítem:**
   - Seleccionar la Especificación Técnica del pedido correspondiente.
   - Seleccionar el Ítem (bien) dentro de esa ET.
   - Los datos del proveedor y características se cargan automáticamente.
3. **Paso 2 — Datos heredados:** se muestran automáticamente (solo lectura).
4. **Paso 3 — Datos del bien recibido:**
   - Marca, modelo, color.
   - Número de serie (validación en tiempo real de unicidad).
   - N° Carta de Almacén.
   - Guía de remisión del proveedor.
   - Datos del proveedor (RUC, razón social, dirección, teléfono, correo).
   - Responsable que recibe.
   - Observaciones.
5. **Paso 3.5 — Características técnicas verificadas:** editar las características específicas del bien recibido.
6. **Paso 3.5a — Comparación:** comparar especificación vs bien recibido.
7. **Paso 3.5b — Datos de adquisición:** orden de compra, costo, fecha de adquisición, garantía.
8. **Paso 4 — Acciones:**
   - **💾 Guardar Borrador:** guarda la ficha en estado `BORRADOR`.
   - **🔒 Finalizar Ficha Técnica:** solo `JEFE_OGTI`. Requiere checklist completo y campos obligatorios. Asigna el correlativo atómico.

**[CAPTURA AQUÍ]** — Formulario de nueva ficha mostrando el selector de ET e ítem.

**[CAPTURA AQUÍ]** — Paso de datos del bien recibido (marca, modelo, serie, carta de almacén, proveedor).

**[CAPTURA AQUÍ]** — Paso de características técnicas verificadas y checklist.

**[CAPTURA AQUÍ]** — Botones "Guardar Borrador" y "Finalizar Ficha Técnica".

**[CAPTURA AQUÍ]** — Mensaje de éxito al finalizar con el número correlativo asignado (ej. `058-2026`).

### 7.2 Listado de Fichas Técnicas

**Ruta:** `/fichas`

Permite buscar y filtrar fichas por:
- Búsqueda general (ficha, marca, modelo, serie, proveedor, descripción).
- N° de pedido.
- Año.
- Estado (Borrador / Finalizada / Anulada).
- Responsable.
- Dependencia.

**[CAPTURA AQUÍ]** — Listado de fichas técnicas con el formulario de filtros y la tabla de resultados.

### 7.3 Ver detalle de una ficha

Muestra todos los datos de la ficha, incluyendo el documento generado y el estado actual.

**[CAPTURA AQUÍ]** — Vista de detalle de una ficha técnica con todos sus campos.

### 7.4 Editar ficha

Solo posible si la ficha está en `BORRADOR`.

### 7.5 Finalizar ficha

- Requiere rol `JEFE_OGTI`.
- Valida checklist completo (6 casillas marcadas).
- Valida marca y modelo obligatorios.
- Si el tipo de bien requiere serie, valida que esté presente.
- Asigna correlativo atómico anual.
- Puede finalizar automáticamente la ET si todos sus ítems están cubiertos.

### 7.6 Anular ficha

- Requiere rol `JEFE_OGTI`.
- Solo fichas en estado `FINALIZADA`.
- Requiere motivo de anulación.
- Se conserva el correlativo original para trazabilidad.

### 7.7 Reabrir ficha

- Vuelve una ficha `FINALIZADA` a `BORRADOR` para editarla.
- Conserva el correlativo asignado.

### 7.8 Carga masiva de fichas

Permite crear múltiples fichas para uno o varios ítems de una ET en una sola operación.

**[CAPTURA AQUÍ]** — Interfaz de carga masiva de fichas.

---

## 8. OCR — Crear Ficha desde PDF

Permite crear una ficha técnica directamente desde un documento PDF escaneado (carta de levantamiento, guía de remisión, orden de compra) sin necesidad de crear una ET previa.

**Requisitos:** `pdftoppm` y `tesseract` instalados con `spa.traineddata`.

**Pasos:**

1. Desde el formulario de nueva ficha, en la sección **Opción Alternativa: Crear Ficha Técnica desde PDF (OCR)**.
2. Seleccionar el archivo PDF con el botón de carga.
3. Hacer clic en **🔍 Procesar OCR**.
4. El sistema convierte el PDF a imágenes y ejecuta OCR en español.
5. Se extraen automáticamente: marca, modelo, número de serie, guía de remisión, orden de compra, proveedor (RUC y razón social), garantía, costo y características.
6. Revisar y corregir los datos detectados (el OCR puede tener errores en documentos escaneados).
7. Hacer clic en **✅ Crear Ficha desde PDF**.
8. El sistema crea la ET implícita si no existe y genera la ficha en estado `BORRADOR`.
9. Redirige al formulario de edición de la ficha para completar y finalizar.

**[CAPTURA AQUÍ]** — Sección de carga de PDF y botón "Procesar OCR".

**[CAPTURA AQUÍ]** — Resultado del OCR mostrando los datos detectados (marca, modelo, serie, proveedor, etc.).

**[CAPTURA AQUÍ]** — Mensaje de éxito "Ficha Técnica creada desde PDF (OCR)".

---

## 9. Historial y Búsqueda

**Ruta:** `/historial`

Permite realizar búsquedas multicriterio tanto de fichas técnicas como de especificaciones técnicas.

### Búsqueda de Fichas

Filtros disponibles:
- Número de ficha.
- Número de pedido.
- Tipo de bien.
- Proveedor.
- Responsable.
- Año.
- Estado.
- Marca.
- Número de serie.

### Búsqueda de Especificaciones

Filtros disponibles:
- Número de pedido.
- Proveedor.
- Año.
- Estado.

Los resultados se muestran en tabla con los datos principales de cada documento.

**[CAPTURA AQUÍ]** — Página de historial con los formularios de búsqueda de fichas y especificaciones.

**[CAPTURA AQUÍ]** — Tabla de resultados de búsqueda histórica.

---

## 10. Descarga de Documentos .docx

El sistema genera los documentos oficiales en formato Microsoft Word listos para firma e impresión.

### 10.1 Descargar Especificación Técnica

Desde la vista de detalle de una ET, hacer clic en la opción de descargar documento. Se genera el `.docx` con:
- Tabla superior: centro de costo, actividad operativa, denominación, número de pedido, meta-año.
- Finalidad y objetivo generados automáticamente.
- Tabla de ítems con descripciones, cantidades y unidades.
- Características técnicas e imágenes referenciales por ítem.

### 10.2 Descargar Ficha Técnica

Desde la vista de detalle de una FT finalizada, hacer clic en la opción de descargar documento. Se genera el `.docx` con:
- Número correlativo y descripción del bien.
- Marca, modelo, color, número de serie.
- Características verificadas.
- Carta de levantamiento.
- Datos del responsable y proveedor.
- Datos de adquisición (orden de compra, costo, fecha, garantía).

**[CAPTURA AQUÍ]** — Botón de descarga de documento .docx en la vista de detalle de una ET o FT.

**[CAPTURA AQUÍ]** — Vista previa del documento .docx generado (opcional).

---

## 11. Roles y Permisos

| Acción | OPERADOR | JEFE_OGTI |
|--------|----------|-----------|
| Iniciar sesión | ✅ | ✅ |
| Ver dashboard | ✅ | ✅ |
| Crear ET (borrador) | ✅ | ✅ |
| Editar ET (borrador) | ✅ | ✅ |
| Finalizar ET | ✅ | ✅ |
| Crear FT (borrador) | ✅ | ✅ |
| Editar FT (borrador) | ✅ | ✅ |
| Finalizar FT | ❌ | ✅ |
| Anular FT | ❌ | ✅ |
| Reabrir FT | ✅ | ✅ |
| OCR de PDF | ✅ | ✅ |
| Gestionar usuarios | ❌ | ✅ |
| Gestionar catálogos | ✅ | ✅ |
| Descargar documentos .docx | ✅ | ✅ |

---

## Flujo de Trabajo Típico

```
1. Operador recibe documento físico de compra
   │
   ▼
2. Registrar Especificación Técnica (ET) desde el documento
   │
   ▼
3. Operador crea Ficha Técnica (FT) vinculada a la ET e ítem
   │
   ▼
4. (Opcional) Procesar PDF con OCR para autocompletar datos
   │
   ▼
5. Operador completa datos del bien, características y checklist
   │
   ▼
6. Operador guarda como borrador
   │
   ▼
7. Jefe de OGTI revisa y finaliza la FT (asigna correlativo)
   │
   ▼
8. Descargar documento .docx oficial para firma e impresión
   │
   ▼
9. Archivado y trazabilidad en el historial
```

---

*Guía de uso del Sistema OGTI — Municipalidad Provincial de San Román, Juliaca.  
Insertar capturas de pantalla en los lugares marcados con **[CAPTURA AQUÍ]** según avanza la implementación y pruebas del sistema.*
