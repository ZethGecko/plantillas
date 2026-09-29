/**
 * ficha.js
 * Lógica del formulario de Ficha Técnica:
 * - Selección de ET e ítem con autocompletado
 * - Proveedor seleccionable desde la base de datos (con modal para crear nuevo)
 * - Validación AJAX de serie única
 * - Checklist dinámico basado en las características de la ET
 * - Guardado de borrador y finalización
 */

let fichaId = null;
let etSeleccionada = null;
let itemSeleccionado = null;
let serieTimeout = null;
let sugerenciaTimeout = null;
let proveedoresCache = [];

// ============================================================
// Inicialización
// ============================================================

function initFichaForm() {
    cargarETsFinalizadas();
    cargarResponsables();
    cargarProveedoresFT();

    const marcaEl = document.getElementById('ft-marca');
    const modeloEl = document.getElementById('ft-modelo');
    if (marcaEl && modeloEl) {
        marcaEl.addEventListener('blur', () => verificarPlantillaExistente(false));
        modeloEl.addEventListener('blur', () => verificarPlantillaExistente(false));
        modeloEl.addEventListener('change', () => verificarPlantillaExistente(false));
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFichaForm);
} else {
    initFichaForm();
}

if (window.FICHA_EXISTENTE && window.FICHA_EXISTENTE.id) {
    setTimeout(() => cargarFichaExistente(window.FICHA_EXISTENTE), 0);
}

// ============================================================
// Cargar ETs finalizadas
// ============================================================

function cargarETsFinalizadas() {
    const sel = document.getElementById('et-selector');
    if (!sel) return Promise.resolve([]);

    const params = new URLSearchParams(window.location.search);
    const targetEtId = params.get('et_id') || sel.value;

    return fetch('/api/especificaciones/finalizadas?_t=' + Date.now())
        .then(r => r.json())
        .then(data => {
            sel.innerHTML = '<option value="">— Seleccione una Especificación Técnica —</option>';

            if (!Array.isArray(data)) {
                console.error('La respuesta de ETs no es una lista:', data);
                return [];
            }

            if (data.length === 0) {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = '⚠️ No hay Especificaciones Técnicas registradas';
                sel.appendChild(opt);
                return [];
            }

            data.forEach(et => {
                const opt = document.createElement('option');
                opt.value = String(et.id);
                const numPedido = et.numero_pedido ? `Pedido N° ${et.numero_pedido}` : `ET #${et.id}`;
                const denom = et.denominacion_adquisicion ? et.denominacion_adquisicion : 'Sin denominación';
                const itemsCount = (et.total_items !== undefined && et.total_items !== null) ? et.total_items : 0;
                opt.textContent = `${numPedido} — ${denom} (${itemsCount} ítems)`;
                sel.appendChild(opt);
            });

            if (targetEtId) {
                sel.value = String(targetEtId);
            }

            return data;
        })
        .catch(err => {
            console.error('Error al cargar especificaciones técnicas:', err);
            return [];
        });
}

function cargarItemsET() {
    const etId = document.getElementById('et-selector').value;
    const itemSel = document.getElementById('item-selector');

    if (!etId) {
        itemSel.innerHTML = '<option value="">— Primero seleccione una ET —</option>';
        return;
    }

    fetch(`/api/especificaciones/${etId}/items?_t=` + Date.now())
        .then(r => r.json())
        .then(items => {
            itemSel.innerHTML = '<option value="">— Seleccione un ítem —</option>';
            if (!Array.isArray(items) || items.length === 0) {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = '⚠️ No hay ítems en esta ET';
                itemSel.appendChild(opt);
                return;
            }
            items.forEach(item => {
                const opt = document.createElement('option');
                opt.value = item.id;
                const tipoNombre = item.tipo_bien_nombre ? item.tipo_bien_nombre : 'Bien';
                opt.textContent = `${tipoNombre}: ${item.descripcion} (Cant: ${item.cantidad})`;
                opt.dataset.item = JSON.stringify(item);
                itemSel.appendChild(opt);
            });

            if (window.FICHA_EXISTENTE && window.FICHA_EXISTENTE.item_id) {
                itemSel.value = String(window.FICHA_EXISTENTE.item_id);
                cargarDatosItem();
            }
        })
        .catch(err => {
            console.error('Error al cargar ítems de la ET:', err);
        });
}

function cargarDatosItem() {
    const itemSel = document.getElementById('item-selector');
    const selectedOpt = itemSel.options[itemSel.selectedIndex];

    if (!selectedOpt || !selectedOpt.dataset.item) return;

    itemSeleccionado = JSON.parse(selectedOpt.dataset.item);
    const etId = document.getElementById('et-selector').value;

    if (window.FICHA_EXISTENTE && window.FICHA_EXISTENTE.id) {
        etSeleccionada = window.FICHA_EXISTENTE;

        document.getElementById('h-pedido').value = etSeleccionada.numero_pedido || '';
        document.getElementById('h-fecha').value = etSeleccionada.fecha_pedido || '';
        document.getElementById('h-denominacion').value = etSeleccionada.denominacion_adquisicion || '';

        if (etSeleccionada.proveedor_id) {
            const provSel = document.getElementById('ft-proveedor-id');
            if (provSel) {
                provSel.value = etSeleccionada.proveedor_id;
                cargarDatosProveedor();
            }
        }

        document.getElementById('paso-datos-heredados').classList.remove('hidden');
        document.getElementById('paso-datos-manuales').classList.remove('hidden');
        document.getElementById('paso-caracteristicas').classList.remove('hidden');
        document.getElementById('paso-adquisicion').classList.remove('hidden');
        document.getElementById('paso-acciones').classList.remove('hidden');
        document.getElementById('paso-acciones').style.display = 'flex';

        const cantItem = Math.round(parseFloat(itemSeleccionado.cantidad) || 1);
        renderizarCamposSeries(cantItem, true);

        const charsContainer = document.getElementById('h-caracteristicas');
        const chars = itemSeleccionado.caracteristicas || [];
        if (chars.length > 0) {
            charsContainer.innerHTML = chars.map(c =>
                `<div class="char-row">
                    <span class="char-name">${c.nombre}:</span>
                    <span class="char-value">${c.valor || c.valor_sugerido || '-'}</span>
                </div>`
            ).join('');
        } else {
            charsContainer.innerHTML = '<p class="text-muted text-sm">Sin características registradas</p>';
        }

        renderCaracteristicasEditables(chars);

        if (itemSeleccionado && itemSeleccionado.tipo_bien_id) {
            actualizarFormatoSerie(itemSeleccionado.tipo_bien_id);
        }
        return;
    }

    // Cargar datos de la ET para autocompletar campos heredados
    fetch(`/api/especificaciones/finalizadas`)
        .then(r => r.json())
        .then(ets => {
            etSeleccionada = ets.find(e => e.id == etId);

            if (etSeleccionada) {
                document.getElementById('h-pedido').value = etSeleccionada.numero_pedido || '';
                document.getElementById('h-fecha').value = etSeleccionada.fecha_pedido || '';
                document.getElementById('h-denominacion').value = etSeleccionada.denominacion_adquisicion || '';

                // Pre-seleccionar proveedor de la ET si existe
                if (etSeleccionada.proveedor_id) {
                    const provSel = document.getElementById('ft-proveedor-id');
                    if (provSel) {
                        provSel.value = etSeleccionada.proveedor_id;
                        cargarDatosProveedor();
                    }
                }
            }

            // Mostrar SIEMPRE todas las secciones del formulario
            document.getElementById('paso-datos-heredados').classList.remove('hidden');
            document.getElementById('paso-datos-manuales').classList.remove('hidden');
            document.getElementById('paso-caracteristicas').classList.remove('hidden');
            document.getElementById('paso-adquisicion').classList.remove('hidden');
            document.getElementById('paso-acciones').classList.remove('hidden');
            document.getElementById('paso-acciones').style.display = 'flex';

            // Renderizar campos dinámicos de series según la cantidad requerida en el ítem de la ET
            const cantItem = Math.round(parseFloat(itemSeleccionado.cantidad) || 1);
            renderizarCamposSeries(cantItem, true);

            // Mostrar características del ítem en datos heredados
            const charsContainer = document.getElementById('h-caracteristicas');
            const chars = itemSeleccionado.caracteristicas || [];
            if (chars.length > 0) {
                charsContainer.innerHTML = chars.map(c =>
                    `<div class="char-row">
                        <span class="char-name">${c.nombre}:</span>
                        <span class="char-value">${c.valor || c.valor_sugerido || '-'}</span>
                    </div>`
                ).join('');
            } else {
                charsContainer.innerHTML = '<p class="text-muted text-sm">Sin características registradas</p>';
            }

            // Renderizar características editables
            renderCaracteristicasEditables(chars);

            // Verificar si el tipo de bien exige número de serie
            if (itemSeleccionado && itemSeleccionado.tipo_bien_id) {
                actualizarFormatoSerie(itemSeleccionado.tipo_bien_id);
            }
        });
}

function actualizarFormatoSerie(tipoBienId) {
    if (!tipoBienId) return;
    fetch('/api/tipos-bien')
        .then(r => r.json())
        .then(tipos => {
            const tb = tipos.find(t => t.id == tipoBienId);
            const feedbackSerie = document.getElementById('serie-feedback');
            const cantItem = itemSeleccionado ? Math.round(parseFloat(itemSeleccionado.cantidad) || 1) : 1;
            const requiere = tb ? (tb.requiere_serie !== false) : true;

            renderizarCamposSeries(cantItem, requiere);

            if (feedbackSerie) {
                if (!requiere) {
                    feedbackSerie.innerHTML = '<span class="text-muted">ℹ️ Este tipo de bien no exige número de serie obligatorio.</span>';
                } else {
                    feedbackSerie.innerHTML = '';
                }
            }
        })
}

function cargarFichaExistente(ft) {
    fichaId = ft.id;
    const targetEtId = String(ft.especificacion_id);
    const targetItemId = String(ft.item_id);

    cargarETsFinalizadas().then(() => {
        const etSel = document.getElementById('et-selector');
        const itemSel = document.getElementById('item-selector');

        if (etSel) etSel.value = targetEtId;
        if (itemSel) itemSel.innerHTML = '<option value="">— Cargando ítems...</option>';

        fetch(`/api/especificaciones/${encodeURIComponent(targetEtId)}/items?_t=` + Date.now())
            .then(r => r.json())
            .then(items => {
                if (!itemSel) return;
                itemSel.innerHTML = '<option value="">— Seleccione un ítem —</option>';
                if (!Array.isArray(items) || items.length === 0) {
                    const opt = document.createElement('option');
                    opt.value = '';
                    opt.textContent = '⚠️ No hay ítems en esta ET';
                    itemSel.appendChild(opt);
                    return;
                }
                items.forEach(item => {
                    const opt = document.createElement('option');
                    opt.value = item.id;
                    const tipoNombre = item.tipo_bien_nombre ? item.tipo_bien_nombre : 'Bien';
                    opt.textContent = `${tipoNombre}: ${item.descripcion} (Cant: ${item.cantidad})`;
                    opt.dataset.item = JSON.stringify(item);
                    itemSel.appendChild(opt);
                });
                itemSel.value = targetItemId;
                cargarDatosItem();
                setTimeout(() => aplicarDatosFicha(ft), 0);
            })
            .catch(err => {
                console.error('Error cargando ítems de ET para edición:', err);
            });
    });
}

function aplicarDatosFicha(ft) {
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el && val != null && val !== '') el.value = val;
    };

    setVal('ft-marca', ft.marca);
    setVal('ft-modelo', ft.modelo);
    setVal('ft-color', ft.color);
    setVal('ft-carta', ft.carta_levantamiento);
    setVal('ft-guia-remision', ft.guia_remision);
    setVal('ft-responsable', ft.responsable_id);
    setVal('ft-proveedor-ruc', ft.proveedor_ruc);
    setVal('ft-proveedor-nombre', ft.proveedor_razon);
    setVal('ft-proveedor-dir', ft.proveedor_direccion);
    setVal('ft-proveedor-tel', ft.proveedor_telefono);
    setVal('ft-proveedor-correo', ft.proveedor_correo);
    setVal('ft-observaciones', ft.observaciones);
    setVal('ft-orden-compra', ft.orden_compra);
    setVal('ft-costo', ft.costo);
    setVal('ft-fecha-adquisicion', ft.fecha_adquisicion);
    setVal('ft-garantia', ft.garantia);

    const provIdEl = document.getElementById('ft-proveedor-id');
    if (provIdEl && ft.proveedor_id) provIdEl.value = String(ft.proveedor_id);

    document.getElementById('paso-datos-heredados').classList.remove('hidden');
    document.getElementById('paso-datos-manuales').classList.remove('hidden');
    document.getElementById('paso-caracteristicas').classList.remove('hidden');
    document.getElementById('paso-adquisicion').classList.remove('hidden');
    document.getElementById('paso-acciones').classList.remove('hidden');
    document.getElementById('paso-acciones').style.display = 'flex';

    const chars = ft.caracteristicas_verificadas || ft.caracteristicas_especificadas || [];
    if (typeof chars === 'string') {
        try { chars = JSON.parse(chars); } catch (e) { chars = []; }
    }
    renderCaracteristicasEditables(Array.isArray(chars) ? chars : []);

    const checklist = ft.checklist || {};
    if (typeof checklist === 'string') {
        try { window.__checklistData = JSON.parse(checklist); } catch (e) { window.__checklistData = checklist; }
    } else {
        window.__checklistData = checklist;
    }
    generarChecklistDinamico(chars);

    const btnGuardar = document.getElementById('btn-guardar-ft');
    if (btnGuardar) btnGuardar.textContent = '🔄 Actualizar Borrador';
}

// ============================================================
// Proveedores
// ============================================================

function cargarProveedoresFT() {
    return fetch('/api/proveedores')
        .then(r => r.json())
        .then(data => {
            proveedoresCache = data;
            const sel = document.getElementById('ft-proveedor-id');
            if (sel) {
                sel.innerHTML = '<option value="">— Seleccione proveedor —</option>';
                data.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.id;
                    opt.textContent = `${p.razon_social} (RUC: ${p.ruc})`;
                    sel.appendChild(opt);
                });
            }
        });
}

function cargarDatosProveedor() {
    const sel = document.getElementById('ft-proveedor-id');
    const provId = sel ? parseInt(sel.value) : null;

    if (!provId) {
        // Limpiar campos
        document.getElementById('ft-proveedor-ruc').value = '';
        document.getElementById('ft-proveedor-nombre').value = '';
        document.getElementById('ft-proveedor-dir').value = '';
        document.getElementById('ft-proveedor-tel').value = '';
        document.getElementById('ft-proveedor-correo').value = '';
        return;
    }

    const prov = proveedoresCache.find(p => p.id === provId);
    if (prov) {
        document.getElementById('ft-proveedor-ruc').value = prov.ruc || '';
        document.getElementById('ft-proveedor-nombre').value = prov.razon_social || '';
        document.getElementById('ft-proveedor-dir').value = prov.direccion || '';
        document.getElementById('ft-proveedor-tel').value = prov.telefono || '';
        document.getElementById('ft-proveedor-correo').value = prov.correo || '';
    }
}

function abrirModalProveedor() {
    document.getElementById('modal-proveedor').classList.add('show');
}

function guardarProveedor() {
    const body = {
        ruc: document.getElementById('prov-ruc').value.trim(),
        razon_social: document.getElementById('prov-razon').value.trim(),
        direccion: document.getElementById('prov-direccion').value.trim(),
        telefono: document.getElementById('prov-telefono').value.trim(),
        correo: document.getElementById('prov-correo').value.trim(),
    };

    if (!body.ruc || !body.razon_social) {
        showToast('RUC y Razón Social son obligatorios', 'warning');
        return;
    }

    fetch('/api/proveedores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
    .then(r => r.json().then(data => ({ status: r.status, data })))
    .then(({ status, data }) => {
        if (status >= 400) { showToast(data.error || 'Error al guardar proveedor', 'error'); return; }
        cerrarModal('modal-proveedor');
        cargarProveedoresFT().then(() => {
            const sel = document.getElementById('ft-proveedor-id');
            if (sel) {
                sel.value = data.id;
                cargarDatosProveedor();
            }
        });
    });
}

// ============================================================
// Responsables
// ============================================================

function cargarResponsables() {
    fetch('/api/responsables')
        .then(r => r.json())
        .then(data => {
            const sel = document.getElementById('ft-responsable');
            sel.innerHTML = '<option value="">— Seleccione —</option>';
            data.forEach(r => {
                const opt = document.createElement('option');
                opt.value = r.id;
                opt.textContent = `${r.nombre} — ${r.cargo || ''} (${r.dependencia_nombre || ''})`;
                sel.appendChild(opt);
            });
        });

    // Cargar dependencias para el modal
    fetch('/api/dependencias')
        .then(r => r.json())
        .then(data => {
            const sel = document.getElementById('resp-dependencia');
            if (sel) {
                sel.innerHTML = '<option value="">— Seleccione —</option>';
                data.forEach(d => {
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.textContent = d.nombre;
                    sel.appendChild(opt);
                });
            }
        });
}

function abrirModalResponsable() {
    document.getElementById('modal-responsable').classList.add('show');
}

function guardarResponsable() {
    const body = {
        nombre: document.getElementById('resp-nombre').value.trim(),
        cargo: document.getElementById('resp-cargo').value.trim(),
        telefono: document.getElementById('resp-telefono').value.trim(),
        correo: document.getElementById('resp-correo').value.trim(),
        dependencia_id: document.getElementById('resp-dependencia').value || null,
    };

    if (!body.nombre) {
        showToast('El nombre es obligatorio', 'warning');
        return;
    }

    fetch('/api/responsables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
        .then(r => r.json().then(data => ({ status: r.status, data })))
        .then(({ status, data }) => {
            if (status >= 400) {
                alert(data.error || 'Error');
                return;
            }
            cerrarModal('modal-responsable');
            cargarResponsables();
            setTimeout(() => {
                document.getElementById('ft-responsable').value = data.id;
            }, 300);
        });
}

// ============================================================
// Validación AJAX de serie
// ============================================================

function validarSerieAjax() {
    clearTimeout(serieTimeout);
    const serie = document.getElementById('ft-serie').value.trim();
    const feedback = document.getElementById('serie-feedback');

    if (!serie) {
        feedback.textContent = '';
        feedback.className = 'form-help';
        return;
    }

    serieTimeout = setTimeout(() => {
        fetch(`/api/fichas/validar-serie?serie=${encodeURIComponent(serie)}`)
            .then(r => r.json())
            .then(data => {
                if (data.disponible) {
                    feedback.textContent = '✅ ' + data.mensaje;
                    feedback.className = 'form-help';
                    feedback.style.color = 'var(--green-700)';
                } else {
                    feedback.textContent = '❌ ' + data.mensaje;
                    feedback.className = 'form-error';
                }
            });
    }, 400);
}

// ============================================================
// Checklist dinámico basado en características de la ET
// ============================================================

function generarChecklistDinamico(caracteristicas) {
    const container = document.getElementById('checklist-caracteristicas-inline');
    if (!container) return;

    let html = '';

    // Siempre incluir verificaciones base
    const checksBase = [
        { id: 'marca_coincide', label: '¿La marca del bien recibido coincide con lo solicitado?' },
        { id: 'modelo_coincide', label: '¿El modelo del bien recibido coincide con lo solicitado?' },
        { id: 'serie_ingresada', label: '¿El número de serie fue verificado e ingresado correctamente?' },
        { id: 'datos_proveedor_correctos', label: '¿Los datos del proveedor son correctos?' },
    ];

    checksBase.forEach(chk => {
        html += `
            <div class="check-item" onclick="toggleCheck('${chk.id}')">
                <input type="checkbox" id="chk-${chk.id}" onchange="actualizarChecklist()">
                <label for="chk-${chk.id}">${chk.label}</label>
            </div>`;
    });

    // Agregar un checkbox por cada característica de la ET
    if (caracteristicas && caracteristicas.length > 0) {
        html += '<div class="checklist-title" style="margin-top:0.75rem;">📋 Características Técnicas de la ET</div>';
        caracteristicas.forEach((c, idx) => {
            const nombre = c.nombre || '';
            const valor = c.valor || c.valor_sugerido || '';
            const checkId = `caract_${idx}`;
            html += `
                <div class="check-item" onclick="toggleCheck('${checkId}')">
                    <input type="checkbox" id="chk-${checkId}" onchange="actualizarChecklist()">
                    <label for="chk-${checkId}">
                        ¿<strong>${nombre}</strong> cumple con lo especificado? <span class="text-muted text-sm">(Esperado: ${valor || 'según ET'})</span>
                    </label>
                </div>`;
        });
    }

    container.innerHTML = html;
}

function toggleCheck(campo) {
    const chk = document.getElementById(`chk-${campo}`);
    if (chk) {
        chk.checked = !chk.checked;
        actualizarChecklist();
    }
}

function actualizarChecklist() {
    const container = document.getElementById('checklist-caracteristicas-inline');
    if (!container) return;

    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    let todasMarcadas = true;

    checkboxes.forEach(chk => {
        const item = chk.closest('.check-item');
        if (chk.checked) {
            if (item) item.classList.add('checked');
        } else {
            if (item) item.classList.remove('checked');
            todasMarcadas = false;
        }
    });

    const btnFinalizar = document.getElementById('btn-finalizar-ft');
    if (btnFinalizar) {
        btnFinalizar.disabled = !todasMarcadas;
    }
}

// ============================================================
// Guardar Borrador
// ============================================================

function guardarFicha() {
    const etSel = document.getElementById('et-selector');
    const itemSel = document.getElementById('item-selector');
    const etId = etSel ? etSel.value : '';
    const itemId = itemSel ? itemSel.value : '';

    if (!etId || !itemId) {
        showToast('Seleccione una Especificación Técnica y un ítem', 'warning');
        return;
    }

    const seriesInputs = document.querySelectorAll('.ft-serie-input');
    const seriesVals = Array.from(seriesInputs).map(inp => ({
        numero_serie: inp.value.trim(),
        estado_fisico: 'NUEVO'
    }));

    const provIdEl = document.getElementById('ft-proveedor-id');
    const checklistData = recopilarChecklist();
    const charsData = (recopilarCaracteristicasFT().length > 0)
        ? recopilarCaracteristicasFT()
        : (itemSeleccionado ? (itemSeleccionado.caracteristicas || []) : []);

    const body = {
        especificacion_id: parseInt(etId),
        item_id: parseInt(itemId),
        finalizar: false,
        marca: document.getElementById('ft-marca').value.trim(),
        modelo: document.getElementById('ft-modelo').value.trim(),
        color: document.getElementById('ft-color').value.trim(),
        carta_levantamiento: document.getElementById('ft-carta').value.trim(),
        guia_remision: document.getElementById('ft-guia-remision').value.trim(),
        responsable_id: document.getElementById('ft-responsable').value || null,
        proveedor_id: (provIdEl && provIdEl.value) ? parseInt(provIdEl.value) : null,
        proveedor_razon: document.getElementById('ft-proveedor-nombre').value.trim(),
        proveedor_direccion: document.getElementById('ft-proveedor-dir').value.trim(),
        proveedor_telefono: document.getElementById('ft-proveedor-tel').value.trim(),
        proveedor_correo: document.getElementById('ft-proveedor-correo').value.trim(),
        observaciones: document.getElementById('ft-observaciones').value.trim(),
        orden_compra: document.getElementById('ft-orden-compra').value.trim(),
        costo: document.getElementById('ft-costo').value
                  ? parseFloat(document.getElementById('ft-costo').value) : null,
        fecha_adquisicion: document.getElementById('ft-fecha-adquisicion').value || null,
        garantia: document.getElementById('ft-garantia').value.trim(),
        caracteristicas_verificadas: charsData,
        checklist: checklistData,
        series: seriesVals
    };

    const url = fichaId ? ('/api/fichas/' + fichaId) : '/api/fichas/carga-masiva';
    const method = fichaId ? 'PUT' : 'POST';

    fetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    })
    .then(r => r.json().then(data => ({ status: r.status, data })))
    .then(({ status, data }) => {
        if (status >= 400) {
            showToast(data.error || 'Error al guardar', 'error');
            return;
        }
        if (!fichaId && data.fichas && data.fichas.length > 0) {
            fichaId = data.fichas[0].id;
            window.history.replaceState({}, '', '/fichas/' + fichaId + '/editar');
            const btnGuardar = document.getElementById('btn-guardar-ft');
            if (btnGuardar) btnGuardar.textContent = '🔄 Actualizar Borrador';
        }
        showToast(seriesVals.length > 1 ? `Se guardaron ${seriesVals.length} borradores de Ficha Técnica` : 'Ficha guardada como borrador', 'success');
    })
    .catch(err => {
        showToast('Error de conexión al guardar', 'error');
    });
}

function recopilarChecklist() {
    const container = document.getElementById('checklist-caracteristicas-inline');
    if (!container) return {};

    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    const resultado = {};
    checkboxes.forEach(chk => {
        resultado[chk.id.replace('chk-', '')] = chk.checked;
    });
    return resultado;
}

// ============================================================
// Finalizar Ficha(s) Técnica(s)
// ============================================================

async function finalizarFicha() {
    const etSel = document.getElementById('et-selector');
    const itemSel = document.getElementById('item-selector');
    const etId = etSel ? etSel.value : '';
    const itemId = itemSel ? itemSel.value : '';

    if (!etId || !itemId) {
        showToast('Seleccione una Especificación Técnica y un ítem', 'warning');
        return;
    }

    const seriesInputs = document.querySelectorAll('.ft-serie-input');
    const seriesVals = Array.from(seriesInputs).map(inp => ({
        numero_serie: inp.value.trim(),
        estado_fisico: 'NUEVO'
    }));

    const marca = document.getElementById('ft-marca').value.trim();
    const modelo = document.getElementById('ft-modelo').value.trim();

    if (!marca || !modelo) {
        showToast('Debe ingresar la Marca y Modelo del bien recibido', 'warning');
        return;
    }

    const cant = seriesVals.length;
    const confirmMsg = cant > 1 
        ? `Se finalizarán ${cant} Fichas Técnicas. Se asignarán números correlativos permanentes.`
        : 'Se finalizará esta Ficha Técnica y se asignará un número correlativo permanente.';

    const ok = await showConfirm('Finalizar Ficha Técnica', confirmMsg, {
        confirmText: 'Finalizar',
        type: 'success',
        icon: '🔒'
    });
    if (!ok) return;

    const provIdEl = document.getElementById('ft-proveedor-id');
    const checklistData = recopilarChecklist();
    const charsData = (recopilarCaracteristicasFT().length > 0) 
        ? recopilarCaracteristicasFT() 
        : (itemSeleccionado ? (itemSeleccionado.caracteristicas || []) : []);

    const body = {
        especificacion_id: parseInt(etId),
        item_id: parseInt(itemId),
        finalizar: true,
        marca: marca,
        modelo: modelo,
        color: document.getElementById('ft-color').value.trim(),
        carta_levantamiento: document.getElementById('ft-carta').value.trim(),
        guia_remision: document.getElementById('ft-guia-remision').value.trim(),
        responsable_id: document.getElementById('ft-responsable').value || null,
        proveedor_id: (provIdEl && provIdEl.value) ? parseInt(provIdEl.value) : null,
        proveedor_razon: document.getElementById('ft-proveedor-nombre').value.trim(),
        proveedor_direccion: document.getElementById('ft-proveedor-dir').value.trim(),
        proveedor_telefono: document.getElementById('ft-proveedor-tel').value.trim(),
        proveedor_correo: document.getElementById('ft-proveedor-correo').value.trim(),
        observaciones: document.getElementById('ft-observaciones').value.trim(),
        orden_compra: document.getElementById('ft-orden-compra').value.trim(),
        costo: document.getElementById('ft-costo').value
                  ? parseFloat(document.getElementById('ft-costo').value) : null,
        fecha_adquisicion: document.getElementById('ft-fecha-adquisicion').value || null,
        garantia: document.getElementById('ft-garantia').value.trim(),
        caracteristicas_verificadas: charsData,
        checklist: checklistData,
        series: seriesVals
    };

    const btnFinalizar = document.getElementById('btn-finalizar-ft');
    if (btnFinalizar) {
        btnFinalizar.disabled = true;
        btnFinalizar.textContent = '⏳ Finalizando...';
    }

    if (fichaId) {
        const updateBody = {
            marca: marca,
            modelo: modelo,
            color: document.getElementById('ft-color').value.trim(),
            carta_levantamiento: document.getElementById('ft-carta').value.trim(),
            guia_remision: document.getElementById('ft-guia-remision').value.trim(),
            responsable_id: document.getElementById('ft-responsable').value || null,
            proveedor_id: (provIdEl && provIdEl.value) ? parseInt(provIdEl.value) : null,
            proveedor_razon: document.getElementById('ft-proveedor-nombre').value.trim(),
            proveedor_direccion: document.getElementById('ft-proveedor-dir').value.trim(),
            proveedor_telefono: document.getElementById('ft-proveedor-tel').value.trim(),
            proveedor_correo: document.getElementById('ft-proveedor-correo').value.trim(),
            observaciones: document.getElementById('ft-observaciones').value.trim(),
            orden_compra: document.getElementById('ft-orden-compra').value.trim(),
            costo: document.getElementById('ft-costo').value
                      ? parseFloat(document.getElementById('ft-costo').value) : null,
            fecha_adquisicion: document.getElementById('ft-fecha-adquisicion').value || null,
            garantia: document.getElementById('ft-garantia').value.trim(),
            caracteristicas_verificadas: charsData,
            checklist: checklistData,
            numero_serie: seriesVals[0] ? seriesVals[0].numero_serie : ''
        };

        fetch(`/api/fichas/${fichaId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updateBody),
        })
        .then(r => {
            if (!r.ok) throw new Error('No se pudo actualizar la ficha');
            return fetch(`/api/fichas/${fichaId}/finalizar`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });
        })
        .then(r => r.json().then(data => ({ status: r.status, data })))
        .then(({ status, data }) => {
            if (status >= 400) {
                showToast(data.error || 'Error al finalizar', 'error');
                if (btnFinalizar) {
                    btnFinalizar.disabled = false;
                    btnFinalizar.textContent = '🔒 Finalizar Ficha Técnica';
                }
                return;
            }

            showToast(`Ficha Técnica finalizada — N° ${data.numero_correlativo}`, 'success', 6000);

            setTimeout(() => {
                window.location.href = `/fichas/${fichaId}`;
            }, 1200);
        })
        .catch(err => {
            if (btnFinalizar) {
                btnFinalizar.disabled = false;
                btnFinalizar.textContent = '🔒 Finalizar Ficha Técnica';
            }
            showToast('Error de conexión al finalizar', 'error');
        });
        return;
    }

    fetch('/api/fichas/carga-masiva', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    })
    .then(r => r.json().then(data => ({ status: r.status, data })))
    .then(({ status, data }) => {
        if (status >= 400) {
            showToast(data.error || 'Error al finalizar', 'error');
            if (btnFinalizar) {
                btnFinalizar.disabled = false;
                btnFinalizar.textContent = cant > 1 ? `🔒 Finalizar ${cant} Fichas Técnicas` : '🔒 Finalizar Ficha Técnica';
            }
            return;
        }

        let downloadUrl = '';
        if (cant === 1 && data.fichas && data.fichas.length > 0) {
            downloadUrl = `/api/fichas/${data.fichas[0].id}/documento`;
        } else {
            downloadUrl = `/api/especificaciones/${etId}/fichas/zip`;
        }

        // Iniciar descarga automática del documento Word o ZIP
        const downloadAnchor = document.createElement('a');
        downloadAnchor.href = downloadUrl;
        downloadAnchor.download = '';
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        document.body.removeChild(downloadAnchor);

        let msgFinal = cant === 1 
            ? `Ficha Técnica finalizada — N° ${data.fichas[0].correlativo_formateado}`
            : `${cant} Fichas Técnicas finalizadas exitosamente`;

        if (data.et_finalizada) {
            msgFinal += '. ¡La ET ha sido marcada como FINALIZADA!';
        }

        showToast(msgFinal, 'success', 6000);

        setTimeout(() => {
            if (cant === 1 && data.fichas && data.fichas.length > 0) {
                window.location.href = `/fichas/${data.fichas[0].id}`;
            } else {
                window.location.href = '/fichas';
            }
        }, 1200);
    })
    .catch(err => {
        if (btnFinalizar) {
            btnFinalizar.disabled = false;
            btnFinalizar.textContent = cant > 1 ? `🔒 Finalizar ${cant} Fichas Técnicas` : '🔒 Finalizar Ficha Técnica';
        }
        showToast('Error de conexión al finalizar', 'error');
    });
}

// ============================================================
// Modal helper
// ============================================================

function cerrarModal(id) {
    document.getElementById(id).classList.remove('show');
}

// ============================================================
// Preview de Carta de Almacén (formato institucional automático)
// ============================================================

function previsualizarCarta() {
    const num = (document.getElementById('ft-carta').value || '').trim();
    const preview = document.getElementById('carta-preview');
    if (!preview) return;
    
    if (num) {
        const anio = new Date().getFullYear();
        preview.textContent = `→ CARTA N°${num} -${anio}-MPSR-J/OGA/OL/AC/WDB`;
    } else {
        preview.textContent = '';
    }
}

// ============================================================
// Corrección de modelo y búsqueda de especificaciones
// ============================================================

let webSearchController = null;

function debounceSugerirModelo() {
    if (sugerenciaTimeout) clearTimeout(sugerenciaTimeout);
    sugerenciaTimeout = setTimeout(() => {
        autoSugerirModelo();
    }, 400);
}

function autoSugerirModelo() {
    const marca = (document.getElementById('ft-marca').value || '').trim();
    const modelo = (document.getElementById('ft-modelo').value || '').trim();

    if (!marca && !modelo) {
        ocultarSugerenciasModelo();
        return;
    }

    if ((marca + modelo).length < 2) return;

    const dropdown = document.getElementById('sugerencias-modelo');
    if (!dropdown) return;

    // Skeleton loading
    dropdown.innerHTML = `
        <div class="skeleton-row"><div class="skeleton-circle"></div><div style="flex:1"><div class="skeleton-line skeleton-line-long" style="margin-bottom:4px"></div><div class="skeleton-line skeleton-line-short"></div></div></div>
        <div class="skeleton-row"><div class="skeleton-circle"></div><div style="flex:1"><div class="skeleton-line skeleton-line-long" style="margin-bottom:4px"></div><div class="skeleton-line skeleton-line-short"></div></div></div>`;

    const q = new URLSearchParams({ marca, modelo });
    fetch(`/api/catalogos/sugerir-modelo?${q.toString()}`)
        .then(r => r.json())
        .then(res => {
            if (res.error) { dropdown.innerHTML = ''; return; }

            const sugerencias = res.sugerencias || [];
            let html = '';

            // Grupo: coincidencias verificadas
            const verificadas = sugerencias.filter(s => s.verificado);
            const noVerificadas = sugerencias.filter(s => !s.verificado);

            if (verificadas.length > 0) {
                html += '<div class="sugerencia-divider">Del catálogo verificado</div>';
                verificadas.forEach(s => {
                    html += _renderSugerencia(s, 'verified', '✓', 'Carga inmediata');
                });
            }

            if (noVerificadas.length > 0) {
                html += '<div class="sugerencia-divider">Registrados previamente</div>';
                noVerificadas.forEach(s => {
                    html += _renderSugerencia(s, 'web', '☁', 'Datos de búsqueda web');
                });
            }

            // Opción: registrar como nuevo
            const searchTerm = (marca + ' ' + modelo).trim();
            html += `<div class="sugerencia-item sugerencia-item-new" onclick="registrarNuevoModelo()">
                <div class="sugerencia-icon sugerencia-icon-new">+</div>
                <div class="sugerencia-info">
                    <div class="sugerencia-titulo">Registrar "${searchTerm}" como nuevo</div>
                    <div class="sugerencia-sub">⏱ Buscará especificaciones en la web (5-15s)</div>
                </div>
            </div>`;

            dropdown.innerHTML = html;
        })
        .catch(err => { dropdown.innerHTML = ''; });
}

function _renderSugerencia(s, tipo, icon, subtexto) {
    const m = (s.marca || '').replace(/"/g, '&quot;');
    const mo = (s.modelo || '').replace(/"/g, '&quot;');
    return `<div class="sugerencia-item" onclick="seleccionarSugerencia('${m}', '${mo}')">
        <div class="sugerencia-icon sugerencia-icon-${tipo}">${icon}</div>
        <div class="sugerencia-info">
            <div class="sugerencia-titulo">${m} ${mo}</div>
            <div class="sugerencia-sub">${subtexto}</div>
        </div>
    </div>`;
}

function registrarNuevoModelo() {
    ocultarSugerenciasModelo();
    verificarPlantillaExistente(true);
}

document.addEventListener('click', function(e) {
    const dropdown = document.getElementById('sugerencias-modelo');
    const inputModelo = document.getElementById('ft-modelo');
    const inputMarca = document.getElementById('ft-marca');
    if (dropdown && !dropdown.contains(e.target) && e.target !== inputModelo && e.target !== inputMarca) {
        ocultarSugerenciasModelo();
    }
});

function ocultarSugerenciasModelo() {
    const dropdown = document.getElementById('sugerencias-modelo');
    if (dropdown) dropdown.innerHTML = '';
}

function seleccionarSugerencia(marca, modelo) {
    document.getElementById('ft-marca').value = marca;
    document.getElementById('ft-modelo').value = modelo;
    ocultarSugerenciasModelo();
    // Auto-cargar características desde el catálogo
    verificarPlantillaExistente(false);
}

// ============================================================
// Búsqueda de Especificaciones en la Web (Firecrawl / Scraper)
// ============================================================

function buscarCaracteristicasWeb() {
    const marca = (document.getElementById('ft-marca').value || '').trim();
    const modelo = (document.getElementById('ft-modelo').value || '').trim();

    if (!marca && !modelo) {
        showToast('Ingrese la marca y/o modelo para buscar en la web.', 'warning');
        return;
    }

    showToast('⏳ Buscando especificaciones en la web...', 'info');
    
    webSearchController = new AbortController();

    const q = new URLSearchParams({ marca, modelo });
    fetch(`/api/catalogos/caracteristicas-web?${q.toString()}`, { signal: webSearchController.signal })
        .then(r => {
            if (!r.ok) {
                return r.text().then(t => { throw new Error(`HTTP ${r.status}: ${t || r.statusText}`); });
            }
            return r.json();
        })
        .then(res => {
            if (res.error) {
                showToast(res.error, 'error');
                return;
            }
            const specs = res.caracteristicas || [];

            if (specs.length === 0) {
                showToast('No se encontraron especificaciones en la web para este modelo.', 'info');
                return;
            }

            renderCaracteristicasEditables(specs, {
                origen: res.fuente || 'WEB',
                verificado: res.verificado || false,
                mensaje: res.verificado ? 'Cargado del catálogo oficial verificado' : 'Sugerido desde la web — verificar contra el bien físico'
            });
            showToast(`Se cargaron ${specs.length} especificaciones.`, 'success');
        })
        .catch(err => {
            if (err.name === 'AbortError') {
                showToast('Búsqueda cancelada.', 'info');
                return;
            }
            showToast('No se pudo consultar la web. Verifique conexión.', 'error');
        });
}

function cancelarBusquedaWeb() {
    if (webSearchController) {
        webSearchController.abort();
        webSearchController = null;
    }
}

// ============================================================
// Normalización y Léxico para Municipio (Institucional)
// ============================================================

const DICCIONARIO_NORMALIZACION = {
    'procesador': 'Procesador',
    'tipo de procesador': 'Procesador',
    'cpu': 'Procesador',
    'memoria ram': 'Memoria RAM',
    'ram': 'Memoria RAM',
    'memoria': 'Memoria RAM',
    'almacenamiento': 'Almacenamiento',
    'capacidad de almacenamiento': 'Almacenamiento',
    'disco': 'Almacenamiento',
    'disco duro': 'Almacenamiento',
    'ssd': 'Almacenamiento',
    'pantalla': 'Pantalla',
    'tamaño de pantalla': 'Pantalla',
    'resolución': 'Resolución de Pantalla',
    'resolucion': 'Resolución de Pantalla',
    'resolución de pantalla': 'Resolución de Pantalla',
    'tarjeta gráfica': 'Tarjeta Gráfica',
    'tarjeta grafica': 'Tarjeta Gráfica',
    'tarjeta de video': 'Tarjeta Gráfica',
    'gráficos': 'Tarjeta Gráfica',
    'sistema operativo': 'Sistema Operativo',
    'conectividad': 'Conectividad',
    'batería': 'Batería',
    'bateria': 'Batería',
    'peso': 'Peso',
    'dimensiones': 'Dimensiones',
    'puertos': 'Puertos',
    'garantía': 'Garantía',
    'garantia': 'Garantía',
    'tecnología': 'Tecnología de Impresión',
    'tecnologia': 'Tecnología de Impresión',
    'velocidad': 'Velocidad de Impresión',
    'categoría': 'Categoría de Cable',
    'categoria': 'Categoría de Cable',
    'calibre': 'Calibre del Conductor',
    'frecuencia': 'Frecuencia de Trabajo',
    'cubierta': 'Cubierta Exterior',
    'normas': 'Normas Técnicas'
};

const ORDEN_CARACTERISTICAS = {
    'laptop': ['Procesador', 'Memoria RAM', 'Almacenamiento', 'Pantalla', 'Tarjeta Gráfica', 'Sistema Operativo', 'Conectividad', 'Batería', 'Peso'],
    'computadora': ['Procesador', 'Memoria RAM', 'Almacenamiento', 'Tarjeta Gráfica', 'Sistema Operativo', 'Conectividad', 'Puertos'],
    'impresora': ['Tecnología de Impresión', 'Resolución de Impresión', 'Velocidad de Impresión', 'Conectividad', 'Capacidad', 'Garantía'],
    'monitor': ['Pantalla', 'Resolución de Pantalla', 'Frecuencia', 'Puertos', 'Garantía'],
    'cable': ['Categoría de Cable', 'Calibre del Conductor', 'Frecuencia de Trabajo', 'Velocidad', 'Cubierta Exterior', 'Normas Técnicas'],
    '_default': ['Tipo', 'Modelo', 'Procesador', 'Memoria RAM', 'Almacenamiento', 'Conectividad', 'Garantía']
};

function _detectarTipoProducto(marca, modelo, descripcion) {
    const texto = ((marca || '') + ' ' + (modelo || '') + ' ' + (descripcion || '')).toLowerCase();
    if (/laptop|notebook|thinkpad|ideapad|pavilion/.test(texto)) return 'laptop';
    if (/pc|desktop|computador|vission/.test(texto)) return 'computadora';
    if (/impresora|printer|ecotank|l\d{4,5}|multifuncional/.test(texto)) return 'impresora';
    if (/monitor|pantalla|display/.test(texto)) return 'monitor';
    if (/cable|utp|cat\s*\d|fibra/.test(texto)) return 'cable';
    return '_default';
}

function _filtrarYNormalizarCaracteristicas(chars) {
    if (!chars || !Array.isArray(chars)) return [];

    const DISCARD_WORDS = [
        'crítica', 'critica', 'aspecto', 'común', 'comun', 'reseña', 'review',
        'opinión', 'opinion', 'desventaja', 'ventaja', 'pros', 'cons',
        'cookie', 'privacidad', 'http', 'www', 'enlace', 'borde grueso'
    ];

    const normalizadas = [];
    const vistas = new Set();

    chars.forEach(c => {
        let nombre = (c.nombre || '').trim();
        let valor = (c.valor || c.valor_sugerido || '').trim();

        if (!nombre || !valor) return;

        // Descartar si el nombre es una oración o contiene palabras de opinión
        const nombreLower = nombre.toLowerCase();
        const valorLower = valor.toLowerCase();

        if (nombre.length > 40 || nombre.split(' ').length > 4 || valor.length > 150) return;

        const tieneDescarte = DISCARD_WORDS.some(w => nombreLower.includes(w) || valorLower.includes(w));
        if (tieneDescarte) return;

        // Normalizar nombre a estándar municipal
        let nombreNormalizado = nombre;
        for (const [clave, estandar] of Object.entries(DICCIONARIO_NORMALIZACION)) {
            if (nombreLower === clave || nombreLower.startsWith(clave + ' ')) {
                nombreNormalizado = estandar;
                break;
            }
        }

        // Evitar duplicados del mismo concepto
        const keyDedup = nombreNormalizado.toLowerCase();
        if (vistas.has(keyDedup)) return;
        vistas.add(keyDedup);

        normalizadas.push({
            nombre: nombreNormalizado,
            valor: valor
        });
    });

    // Ordenar según el tipo de producto
    const marca = (document.getElementById('ft-marca')?.value || '').trim();
    const modelo = (document.getElementById('ft-modelo')?.value || '').trim();
    const desc = itemSeleccionado ? (itemSeleccionado.descripcion || '') : '';
    const tipo = _detectarTipoProducto(marca, modelo, desc);
    const orden = ORDEN_CARACTERISTICAS[tipo] || ORDEN_CARACTERISTICAS['_default'];
    const ordenMap = {};
    orden.forEach((k, idx) => { ordenMap[k.toLowerCase()] = idx; });

    normalizadas.sort((a, b) => {
        const na = a.nombre.toLowerCase();
        const nb = b.nombre.toLowerCase();
        const ia = ordenMap[na] !== undefined ? ordenMap[na] : 999;
        const ib = ordenMap[nb] !== undefined ? ordenMap[nb] : 999;
        return ia - ib;
    });

    // Limitar a 8 características clave para mantener concisa la Ficha Técnica
    return normalizadas.slice(0, 8);
}

// ============================================================
// Renderizado de Características Editables (Filas Cómodas)
// ============================================================

function renderCaracteristicasEditables(chars, origenInfo) {
    const container = document.getElementById('ft-caracteristicas-list');
    if (!container) return;

    let badgeHtml = '';
    if (origenInfo) {
        if (origenInfo.verificado) {
            badgeHtml = `<div class="alert alert-success mb-2" style="padding:6px 12px;font-size:0.82rem;">✅ ${origenInfo.mensaje}</div>`;
        } else if (origenInfo.origen === 'WEB') {
            badgeHtml = `<div class="alert alert-warning mb-2" style="padding:6px 12px;font-size:0.82rem;">🌐 ${origenInfo.mensaje}</div>`;
        }
    }

    const validChars = _filtrarYNormalizarCaracteristicas(chars);

    if (!validChars || validChars.length === 0) {
        container.innerHTML = badgeHtml + `
            <p class="text-muted text-sm">No hay características asociadas. Use "➕ Agregar característica" o "🔍 Buscar en web".</p>`;
        return;
    }

    let html = badgeHtml + '<div class="char-edit-grid" id="char-edit-grid">';
    validChars.forEach((c, idx) => {
        const nombre = (c.nombre || '').replace(/"/g, '&quot;');
        const valor = (c.valor || '').replace(/"/g, '&quot;');
        html += `
            <div class="char-edit-row" id="char-row-${idx}">
                <input type="text" class="form-control char-edit-nombre" value="${nombre}" placeholder="Característica (ej: Procesador)">
                <input type="text" class="form-control char-edit-valor" value="${valor}" placeholder="Especificación / Detalle">
                <div class="char-edit-actions">
                    <button type="button" class="btn-check-char" onclick="aprobarCaracteristicaFT(${idx})" title="Aprobar">✓</button>
                    <button type="button" class="btn-remove-char" onclick="this.closest('.char-edit-row').remove()" title="Eliminar característica">✕</button>
                </div>
            </div>`;
    });
    html += '</div>';

    container.innerHTML = html;
}

function agregarCaracteristicaFT() {
    agregarFilaCaracteristica('', '');
}

function agregarFilaCaracteristica(nombre = '', valor = '') {
    const container = document.getElementById('ft-caracteristicas-list');
    if (!container) return;

    let grid = container.querySelector('.char-edit-grid');
    if (!grid) {
        grid = document.createElement('div');
        grid.className = 'char-edit-grid';
        grid.id = 'char-edit-grid';
        container.innerHTML = '';
        container.appendChild(grid);
    }

    const idx = grid.children.length;
    const row = document.createElement('div');
    row.className = 'char-edit-row';
    row.id = `char-row-${idx}`;
    const n = nombre.replace(/"/g, '&quot;');
    const v = valor.replace(/"/g, '&quot;');
    row.innerHTML = `
        <input type="text" class="form-control char-edit-nombre" value="${n}" placeholder="Característica (ej: Procesador)">
        <input type="text" class="form-control char-edit-valor" value="${v}" placeholder="Especificación / Detalle">
        <div class="char-edit-actions">
            <button type="button" class="btn-check-char" onclick="aprobarCaracteristicaFT(${idx})" title="Aprobar">✓</button>
            <button type="button" class="btn-remove-char" onclick="this.closest('.char-edit-row').remove()" title="Eliminar característica">✕</button>
        </div>
    `;
    grid.appendChild(row);
    if (!nombre) row.querySelector('.char-edit-nombre').focus();
}

function quitarCaracteristicaFT(idx) {
    const row = document.getElementById(`char-row-${idx}`);
    if (row) row.remove();
}

function aprobarCaracteristicaFT(idx) {
    const row = document.getElementById(`char-row-${idx}`);
    if (row) {
        row.classList.add('char-edit-row-aprobada');
        const actions = row.querySelector('.char-edit-actions');
        if (actions) {
            actions.innerHTML = '<span style="color:green;font-size:0.8rem;">✓ Aprobado</span>';
        }
    }
}

// ============================================================
// Recopilar características desde las filas para el backend
// ============================================================

function recopilarCaracteristicasFT() {
    const rows = document.querySelectorAll('.char-edit-row');
    const chars = [];
    rows.forEach(row => {
        const nombreInput = row.querySelector('.char-edit-nombre');
        const valorInput = row.querySelector('.char-edit-valor');
        const nombre = nombreInput ? nombreInput.value.trim() : '';
        const valor = valorInput ? valorInput.value.trim() : '';
        if (nombre) {
            chars.push({ nombre, valor });
        }
    });
    return chars;
}

async function guardarComoPlantilla() {
    const marca = (document.getElementById('ft-marca').value || '').trim();
    const modelo = (document.getElementById('ft-modelo').value || '').trim();
    const chars = recopilarCaracteristicasFT();

    if (!marca || !modelo) {
        showToast('Ingrese marca y modelo antes de guardar como plantilla', 'warning');
        return;
    }
    if (chars.length === 0) {
        showToast('Agregue al menos una característica antes de guardar como plantilla', 'warning');
        return;
    }

    const saveOk = await showConfirm('Guardar Plantilla', `¿Guardar ${chars.length} características como plantilla para "${marca} ${modelo}"? Esta plantilla se sugerirá automáticamente en futuras fichas.`, {
        confirmText: 'Guardar', type: 'info', icon: '💾'
    });
    if (!saveOk) return;

    fetch('/api/plantillas-caracteristicas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ marca, modelo, caracteristicas: chars }),
    })
    .then(r => r.json().then(data => ({ status: r.status, data })))
    .then(({ status, data }) => {
        if (status >= 400) {
            showToast(data.error || 'Error al guardar plantilla', 'error');
            return;
        }
        showToast(`Plantilla guardada para ${marca} ${modelo}`, 'success');
    })
    .catch(err => {
        showToast('Error de conexión al guardar plantilla', 'error');
    });
}

function verificarPlantillaExistente(forzarNotificacion = false) {
    const marca = (document.getElementById('ft-marca').value || '').trim();
    const modelo = (document.getElementById('ft-modelo').value || '').trim();

    if (!marca || !modelo) return;

    fetch(`/api/catalogos/buscar-modelo?marca=${encodeURIComponent(marca)}&modelo=${encodeURIComponent(modelo)}`)
        .then(r => r.json())
        .then(res => {
            if (res && res.caracteristicas && res.caracteristicas.length > 0) {
                renderCaracteristicasComoChips(res.caracteristicas, {
                    origen: res.origen,
                    verificado: res.verificado,
                    mensaje: res.mensaje
                });
            } else if (forzarNotificacion) {
                showToast('No se encontraron especificaciones automáticas para este modelo', 'info');
            }
        })
}


// ============================================================
// Renderizado dinámico de campos de Series según cantidad del ítem
// ============================================================

function renderizarCamposSeries(cant, requiereSerie = true) {
    const contenedor = document.getElementById('contenedor-series-dinamicas');
    const lbl = document.getElementById('lbl-serie');
    const btnFinalizar = document.getElementById('btn-finalizar-ft');

    if (!contenedor) return;

    const serieExistente = (window.FICHA_EXISTENTE && window.FICHA_EXISTENTE.numero_serie || '').trim();

    if (cant > 1) {
        if (lbl) lbl.innerHTML = `Número(s) de Serie (${cant} Unidades) ${requiereSerie ? '<span class="req">*</span>' : ''}`;
        if (btnFinalizar) btnFinalizar.textContent = `🔒 Finalizar ${cant} Fichas Técnicas`;

        let html = '';
        for (let i = 1; i <= cant; i++) {
            const val = i === 1 ? serieExistente : '';
            html += `
                <div class="form-group" style="margin-bottom: 0;">
                    <label class="text-sm font-semibold" style="display:block; margin-bottom: 0.25rem; font-size: 0.825rem; color: var(--text-color, #374151);">Unidad #${i} ${requiereSerie ? '<span class="req">*</span>' : ''}</label>
                    <input type="text" class="form-control ft-serie-input" data-index="${i}" value="${val}"
                           placeholder="${requiereSerie ? 'Ej: ADV1253S20512603...' : 'Opcional / Cod. Patrimonial'}">
                </div>
            `;
        }
        contenedor.innerHTML = html;
    } else {
        if (lbl) lbl.innerHTML = `Número de Serie ${requiereSerie ? '<span class="req">*</span>' : ''}`;
        if (btnFinalizar) btnFinalizar.textContent = `🔒 Finalizar Ficha Técnica`;

        contenedor.innerHTML = `
            <input type="text" id="ft-serie" class="form-control ft-serie-input" value="${serieExistente}"
                   placeholder="${requiereSerie ? 'Ej: ADV1253S205126030423' : 'Opcional o Código Patrimonial'}"
                   oninput="validarSerieAjax()">
        `;
    }
}



