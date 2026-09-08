/* ============================================================
   JavaScript para Registro de ET Recibida (Físico / Referencia)
   Optimizado para transcripción rápida desde documento físico.
   v2 — Sin Tipo de Bien ni Clasificador, con toast notifications
   ============================================================ */

let tiposBienCache = [];
let filaCounter = 0;

document.addEventListener('DOMContentLoaded', async () => {
    await cargarCatalogos();
    agregarFilaItem(); // Una fila por defecto
});

// ============================================================
// Carga de catálogos (dependencias, proveedores, tipos de bien)
// ============================================================

async function cargarCatalogos() {
    try {
        const [respDep, respTipos] = await Promise.all([
            fetch('/api/dependencias'),
            fetch('/api/tipos-bien')
        ]);

        if (respDep.ok) {
            const deps = await respDep.json();
            const sel = document.getElementById('centro_costo_id');
            const valActual = sel.value;
            sel.innerHTML = '<option value="">-- Seleccionar --</option>';
            deps.forEach(d => {
                sel.innerHTML += `<option value="${d.id}">${d.nombre}</option>`;
            });
            if (valActual) sel.value = valActual;
        }


        if (respTipos.ok) {
            tiposBienCache = await respTipos.json();
        }
    } catch (err) {
        console.error('Error al cargar catálogos:', err);
    }
}

// ============================================================
// Tabla dinámica de ítems del pedido (sin Tipo de Bien ni Clasificador)
// ============================================================

function agregarFilaItem() {
    const tbody = document.getElementById('items-tbody');
    const idx = filaCounter++;

    const tr = document.createElement('tr');
    tr.id = `fila-item-${idx}`;
    tr.innerHTML = `
        <td>
            <input type="text" class="form-control" id="item-desc-${idx}"
                   placeholder="Ej: IMPRESORA MULTIFUNCIÓN ECOTANK" required>
        </td>
        <td>
            <input type="number" class="form-control text-center" id="item-cant-${idx}"
                   value="1" min="1" step="1" required style="width:80px;">
        </td>
        <td>
            <input type="text" class="form-control" id="item-unidad-${idx}"
                   value="UNIDAD" style="width:100px;">
        </td>
        <td class="text-center">
            <button type="button" class="btn btn-danger btn-sm"
                    onclick="eliminarFilaItem(${idx})" title="Quitar ítem">🗑️</button>
        </td>
    `;
    tbody.appendChild(tr);
}

function eliminarFilaItem(idx) {
    const fila = document.getElementById(`fila-item-${idx}`);
    if (fila) {
        // No permitir eliminar si solo queda una fila
        const filas = document.querySelectorAll('#items-tbody tr');
        if (filas.length <= 1) {
            showToast('Debe haber al menos un ítem en el pedido', 'warning');
            return;
        }
        fila.remove();
    }
}

// ============================================================
// Modales inline (Dependencia, Proveedor)
// ============================================================

function abrirModal(id) {
    document.getElementById(id).classList.add('active');
}

function cerrarModal(id) {
    document.getElementById(id).classList.remove('active');
}

async function guardarDependenciaModal() {
    const nombre = document.getElementById('modal-dep-nombre').value.trim();
    if (!nombre) { showToast('Ingrese el nombre de la oficina', 'warning'); return; }

    try {
        const resp = await fetch('/api/dependencias', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                nombre,
                edificio: document.getElementById('modal-dep-edificio').value.trim(),
                pabellon: document.getElementById('modal-dep-pabellon').value.trim()
            })
        });
        const res = await resp.json();
        if (!resp.ok) { showToast(res.error || 'Error al guardar', 'error'); return; }

        cerrarModal('modal-dependencia');
        // Limpiar campos del modal
        document.getElementById('modal-dep-nombre').value = '';
        document.getElementById('modal-dep-edificio').value = '';
        document.getElementById('modal-dep-pabellon').value = '';
        await cargarCatalogos();
        document.getElementById('centro_costo_id').value = res.id;
        showToast('Oficina registrada correctamente', 'success');
    } catch (e) {
        showToast('Error de conexión al servidor', 'error');
    }
}


// ============================================================
// Guardar Registro por Referencia
// ============================================================

async function guardarEspecificacionReferencia() {
    const numero_pedido = document.getElementById('numero_pedido').value.trim();
    const fecha_pedido = document.getElementById('fecha_pedido').value;
    const denominacion = document.getElementById('denominacion_adquisicion').value.trim();

    // Validaciones con toasts
    if (!numero_pedido) { showToast('Ingrese el número de pedido de compra', 'warning'); return; }
    if (!fecha_pedido) { showToast('Ingrese la fecha del pedido', 'warning'); return; }
    if (!denominacion) { showToast('Ingrese la denominación de la adquisición', 'warning'); return; }

    // Recolectar ítems visibles (sin tipo_bien ni clasificador)
    const items = [];
    const filas = document.querySelectorAll('#items-tbody tr');

    for (const fila of filas) {
        const idx = fila.id.replace('fila-item-', '');
        const descripcion = document.getElementById(`item-desc-${idx}`)?.value.trim();
        const cantidad = parseInt(document.getElementById(`item-cant-${idx}`)?.value || '1', 10);
        const unidad = document.getElementById(`item-unidad-${idx}`)?.value.trim() || 'UNIDAD';

        if (!descripcion) {
            showToast(`Ingrese la descripción en el ítem ${items.length + 1}`, 'warning'); return;
        }
        if (cantidad <= 0) {
            showToast(`La cantidad debe ser mayor a 0 en el ítem ${items.length + 1}`, 'warning'); return;
        }

        items.push({
            descripcion,
            cantidad,
            unidad_medida: unidad,
        });
    }

    if (items.length === 0) {
        showToast('Debe registrar al menos un ítem del pedido', 'warning'); return;
    }

    // Construir FormData (multipart para adjunto)
    const formData = new FormData();
    formData.append('numero_pedido', numero_pedido);
    formData.append('fecha_pedido', fecha_pedido);
    formData.append('denominacion_adquisicion', denominacion);
    formData.append('centro_costo_id', document.getElementById('centro_costo_id').value || '');
    formData.append('meta_codigo', document.getElementById('meta_codigo').value.trim());
    formData.append('anio_fiscal', document.getElementById('anio_fiscal').value.trim());
    formData.append('finalidad_publica', document.getElementById('finalidad_publica').value.trim());
    formData.append('origen', 'REFERENCIA_EXTERNA');
    formData.append('items', JSON.stringify(items));

    const fileInput = document.getElementById('documento_adjunto');
    if (fileInput && fileInput.files[0]) {
        formData.append('documento_adjunto', fileInput.files[0]);
    }

    // Deshabilitar botón mientras se guarda
    const btn = document.getElementById('btn-guardar-ref');
    btn.disabled = true;
    btn.innerHTML = '⌛ Registrando...';

    try {
        const resp = await fetch('/api/especificaciones/referencia', {
            method: 'POST',
            body: formData
        });
        const res = await resp.json();

        if (resp.ok) {
            showToast('Especificación Técnica registrada exitosamente. Ya puede crear Fichas Técnicas.', 'success', 5000);
            setTimeout(() => {
                window.location.href = '/especificaciones';
            }, 1200);
        } else {
            showToast(res.error || 'Error al registrar', 'error');
            btn.disabled = false;
            btn.innerHTML = '💾 Registrar Especificación';
        }
    } catch (err) {
        showToast('Error de conexión con el servidor', 'error');
        btn.disabled = false;
        btn.innerHTML = '💾 Registrar Especificación';
    }
}
