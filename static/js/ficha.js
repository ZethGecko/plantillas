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
// Fetch con timeout (evita peticiones colgadas indefinidamente)
// ============================================================
const FETCH_TIMEOUT_MS = 15000;
const FETCH_TIMEOUT_OCR_MS = 300000; // 5 minutos para OCR

function obtenerCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') : '';
}

function fetchConTimeout(url, opciones = {}) {
    const controller = new AbortController();
    const esOCR = url.includes('/ocr-procesar') || url.includes('/crear-desde-ocr');
    const timeoutMs = esOCR ? FETCH_TIMEOUT_OCR_MS : FETCH_TIMEOUT_MS;
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const metodo = (opciones.method || 'GET').toUpperCase();
    const esMutativo = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(metodo);

    const headers = {
        ...(opciones.headers || {}),
    };
    if (esMutativo) {
        const token = obtenerCsrfToken();
        if (token) {
            headers['X-CSRF-Token'] = token;
        }
    }

    const fetchOpciones = {
        ...opciones,
        headers,
        signal: opciones.signal || controller.signal,
    };

    return fetch(url, fetchOpciones)
        .then(respuesta => {
            clearTimeout(timeoutId);
            return respuesta;
        })
        .catch(error => {
            clearTimeout(timeoutId);
            if (error.name === 'AbortError') {
                const err = new Error('La petición tardó demasiado tiempo y se canceló (timeout).');
                err.name = 'TimeoutError';
                throw err;
            }
            throw error;
        });
}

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
    const urlEtId = params.get('et_id');
    const targetEtId = urlEtId || sel.value;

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

            if (urlEtId && typeof cargarItemsET === 'function') {
                cargarItemsET();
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
    const ocrAlt = document.getElementById('paso-ocr-alternativo');

    // Ocultar OCR cuando se selecciona una ET, mostrar cuando no hay ET
    if (etId) {
        if (ocrAlt) ocrAlt.style.display = 'none';
    } else {
        if (ocrAlt) ocrAlt.style.display = 'block';
    }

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
                setTimeout(() => validarCamposRequeridosAlEditar(), 300);
            } else if (items.length > 0) {
                itemSel.value = String(items[0].id);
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
        let chars = itemSeleccionado.caracteristicas || [];
        if (typeof chars === 'string') {
            try { chars = JSON.parse(chars); } catch (e) { chars = []; }
        }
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
        renderizarComparacionETvsBien();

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
            let chars = itemSeleccionado.caracteristicas || [];
            if (typeof chars === 'string') {
                try { chars = JSON.parse(chars); } catch (e) { chars = []; }
            }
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
            renderizarComparacionETvsBien();

            // Verificar si el tipo de bien exige número de serie
            if (itemSeleccionado && itemSeleccionado.tipo_bien_id) {
                actualizarFormatoSerie(itemSeleccionado.tipo_bien_id);
            }

            setTimeout(() => validarCamposRequeridosAlEditar(), 300);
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
    renderizarComparacionETvsBien();

    // Auto-sugerir características desde web/catálogo si la ficha tiene marca+modelo
    // pero no tiene características verificadas (útil al editar fichas creadas por OCR)
    const marca = (ft.marca || '').trim();
    const modelo = (ft.modelo || '').trim();
    if (marca && modelo && (!chars || chars.length === 0)) {
        setTimeout(() => {
            verificarPlantillaExistente(false);
        }, 800);
    }

    const checklist = ft.checklist || {};
    if (typeof checklist === 'string') {
        try { window.__checklistData = JSON.parse(checklist); } catch (e) { window.__checklistData = checklist; }
    } else {
        window.__checklistData = checklist;
    }
    generarChecklistDinamico(chars);

    // Validar campos requeridos al editar (útil para fichas creadas por OCR
    // donde el modelo u otros campos pueden no haberse extraído correctamente)
    setTimeout(() => validarCamposRequeridosAlEditar(), 300);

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

    fetchConTimeout('/api/proveedores', {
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

    fetchConTimeout('/api/responsables', {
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
// OCR: Procesar PDF y autocompletar campos de la ficha
// ============================================================

let datosOCRUltimo = null;

async function procesarOCRPDF() {
    const fileInput = document.getElementById('ocr-pdf-file');
    const btn = document.getElementById('btn-ocr-procesar');
    const btnCrear = document.getElementById('btn-ocr-crear');
    const status = document.getElementById('ocr-status');
    const resultado = document.getElementById('ocr-resultado');
    const acciones = document.getElementById('ocr-acciones');
    const datosDetectados = document.getElementById('ocr-datos-detectados');

    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        showToast('Seleccione un archivo PDF primero', 'warning');
        return;
    }

    const file = fileInput.files[0];
    if (!file.name.toLowerCase().endsWith('.pdf')) {
        showToast('El archivo debe ser un PDF', 'warning');
        return;
    }

    // UI: estado de carga
    const btnOriginalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ Procesando...';
    btnCrear.style.display = 'none';
    status.textContent = '';
    resultado.style.display = 'none';
    resultado.innerHTML = '';
    acciones.style.display = 'none';
    datosDetectados.innerHTML = '';
    datosOCRUltimo = null;

    const formData = new FormData();
    formData.append('file', file);

    try {
        const resp = await fetchConTimeout('/api/fichas/ocr-procesar', {
            method: 'POST',
            body: formData
        });

        const data = await resp.json();

        if (!resp.ok) {
            status.textContent = '❌ ' + (data.error || 'Error al procesar');
            status.style.color = 'var(--red-700)';
            showToast(data.error || 'Error al procesar el PDF', 'error');
            return;
        }

        if (!data.exito) {
            status.textContent = '⚠️ ' + (data.mensaje || 'No se pudieron extraer datos');
            status.style.color = 'var(--yellow-700)';
            showToast(data.mensaje || 'OCR no extrajo datos utilizables', 'warning');
            return;
        }

        const d = data.datos || {};
        datosOCRUltimo = d;

        // Autocompletar campos si tienen valor
        let llenados = 0;

        if (d.marca) {
            document.getElementById('ft-marca').value = d.marca;
            llenados++;
        }
        if (d.modelo) {
            document.getElementById('ft-modelo').value = d.modelo;
            llenados++;
        }
        if (d.numero_serie) {
            document.getElementById('ft-serie').value = d.numero_serie;
            llenados++;
            // Disparar validación de serie duplicada después de autocompletar
            setTimeout(() => validarSerieAjax(), 300);
        }
        if (d.guia_remision) {
            document.getElementById('ft-guia-remision').value = d.guia_remision;
            llenados++;
        }
        if (d.orden_compra) {
            // Orden de compra se muestra en datos heredados si existe el campo
            const el = document.getElementById('h-pedido');
            if (el) el.value = d.orden_compra;
            llenados++;
        }
        if (d.proveedor_ruc) {
            document.getElementById('ft-proveedor-ruc').value = d.proveedor_ruc;
            llenados++;
        }
        if (d.proveedor_razon_oficial) {
            document.getElementById('ft-proveedor-nombre').value = d.proveedor_razon_oficial;
            llenados++;
        } else if (d.proveedor_razon) {
            document.getElementById('ft-proveedor-nombre').value = d.proveedor_razon;
            llenados++;
        }
        if (d.proveedor_id) {
            const provSel = document.getElementById('ft-proveedor-id');
            if (provSel) {
                provSel.value = d.proveedor_id;
                // Disparar cambio para cargar datos del proveedor
                provSel.dispatchEvent(new Event('change'));
            }
        }
        if (d.garantia) {
            document.getElementById('ft-garantia').value = d.garantia;
            llenados++;
        }
        if (d.costo) {
            document.getElementById('ft-costo').value = d.costo.replace(/[^0-9.,]/g, '');
            llenados++;
        }

        // Mostrar características extraídas para revisión
        let charsHtml = '';
        if (d.caracteristicas && d.caracteristicas.length > 0) {
            charsHtml = '<div style="margin-top:0.5rem;"><strong>📋 Características detectadas (revisar y aprobar):</strong>';
            d.caracteristicas.forEach((c, idx) => {
                charsHtml += `
                <div class="char-edit-row" id="ocr-char-${idx}" style="margin-top:0.3rem;">
                    <input type="text" class="form-control char-edit-nombre" value="${c.nombre.replace(/"/g, '&quot;')}" placeholder="Característica">
                    <input type="text" class="form-control char-edit-valor" value="${c.valor.replace(/"/g, '&quot;')}" placeholder="Valor">
                    <button type="button" class="btn-check-char" onclick="this.closest('.char-edit-row').remove()" title="Eliminar">✕</button>
                </div>`;
            });
            charsHtml += '</div>';
        }

        // Mensaje de resultado
        const mensaje = data.mensaje || 'OCR completado';
        const infoHtml = `
            <strong>✅ ${mensaje}</strong><br>
            Campos autocompletados: <strong>${llenados}</strong>
            ${charsHtml ? '<br>' + charsHtml : ''}
        `;
        resultado.innerHTML = infoHtml;
        resultado.style.display = 'block';

        // Insertar características en el contenedor de características editables
        if (d.caracteristicas && d.caracteristicas.length > 0) {
            const container = document.getElementById('ft-caracteristicas-list');
            if (container) {
                // Insertar antes del botón de agregar característica
                const grid = container.querySelector('.char-edit-grid');
                if (grid) {
                    d.caracteristicas.forEach((c, idx) => {
                        const row = document.createElement('div');
                        row.className = 'char-edit-row';
                        row.id = 'ocr-char-row-' + idx;
                        row.innerHTML = `
                            <input type="text" class="form-control char-edit-nombre" value="${c.nombre.replace(/"/g, '&quot;')}" placeholder="Característica">
                            <input type="text" class="form-control char-edit-valor" value="${c.valor.replace(/"/g, '&quot;')}" placeholder="Valor">
                            <div class="char-edit-actions">
                                <button type="button" class="btn-check-char" onclick="aprobarCaracteristicaFT(${idx + 1000})" title="Aprobar">✓</button>
                                <button type="button" class="btn-remove-char" onclick="this.closest('.char-edit-row').remove()" title="Eliminar">✕</button>
                            </div>
                        `;
                        grid.appendChild(row);
                    });
                }
            }
        }

        // Mostrar datos detectados para crear ficha desde PDF
        const camposDetectados = [];
        if (d.marca) camposDetectados.push(`Marca: ${d.marca}`);
        if (d.modelo) camposDetectados.push(`Modelo: ${d.modelo}`);
        if (d.numero_serie) camposDetectados.push(`Serie: ${d.numero_serie}`);
        if (d.orden_compra) camposDetectados.push(`Pedido: ${d.orden_compra}`);
        if (d.proveedor_razon) camposDetectados.push(`Proveedor: ${d.proveedor_razon}`);
        if (d.proveedor_ruc) camposDetectados.push(`RUC: ${d.proveedor_ruc}`);
        if (d.guia_remision) camposDetectados.push(`Guía: ${d.guia_remision}`);
        if (d.garantia) camposDetectados.push(`Garantía: ${d.garantia}`);
        if (d.costo) camposDetectados.push(`Costo: S/. ${d.costo}`);

        if (camposDetectados.length > 0) {
            datosDetectados.innerHTML = camposDetectados.map(c => `<span style="display:inline-block; background:var(--gray-100); padding:2px 6px; border-radius:4px; margin:2px; font-size:0.75rem;">${c}</span>`).join('');
            acciones.style.display = 'block';
        }

        // Habilitar botón "Crear Ficha desde PDF" si hay datos mínimos
        if (d.marca || d.modelo || d.numero_serie || d.orden_compra) {
            btnCrear.style.display = 'inline-block';
        }

        status.textContent = '✅ Datos extraídos correctamente';
        status.style.color = 'var(--green-700)';
        showToast(`OCR completado: ${llenados} campo(s) autocompletado(s)`, 'success', 5000);

        // Sugerir características desde el catálogo si hay marca y modelo
        if (d.marca && d.modelo) {
            setTimeout(() => {
                verificarPlantillaExistente(false);
            }, 800);
        }

    } catch (err) {
        status.textContent = '❌ Error de conexión';
        status.style.color = 'var(--red-700)';
        showToast('Error de conexión al procesar OCR', 'error');
        console.error('OCR error:', err);
    } finally {
        btn.disabled = false;
        btn.textContent = btnOriginalText;
    }
}

// ============================================================
// OCR: Procesar PDF desde el Paso 1 (sin ET previa)
// ============================================================

let datosOCRPaso1 = null;

async function procesarOCRPDFPaso1() {
    const fileInput = document.getElementById('ocr-pdf-file-paso1');
    const btn = document.getElementById('btn-ocr-procesar-paso1');
    const btnCrear = document.getElementById('btn-ocr-crear-paso1');
    const status = document.getElementById('ocr-status-paso1');
    const resultado = document.getElementById('ocr-resultado-paso1');
    const acciones = document.getElementById('ocr-acciones-paso1');
    const datosDetectados = document.getElementById('ocr-datos-detectados-paso1');

    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        showToast('Seleccione un archivo PDF primero', 'warning');
        return;
    }

    const file = fileInput.files[0];
    if (!file.name.toLowerCase().endsWith('.pdf')) {
        showToast('El archivo debe ser un PDF', 'warning');
        return;
    }

    const btnOriginalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ Procesando...';
    btnCrear.style.display = 'none';
    status.textContent = '';
    resultado.style.display = 'none';
    resultado.innerHTML = '';
    acciones.style.display = 'none';
    datosDetectados.innerHTML = '';
    datosOCRPaso1 = null;

    const formData = new FormData();
    formData.append('file', file);

    try {
        const resp = await fetchConTimeout('/api/fichas/ocr-procesar', {
            method: 'POST',
            body: formData
        });

        const data = await resp.json();

        if (!resp.ok) {
            status.textContent = '❌ ' + (data.error || 'Error al procesar');
            status.style.color = 'var(--red-700)';
            showToast(data.error || 'Error al procesar el PDF', 'error');
            return;
        }

        if (!data.exito) {
            status.textContent = '⚠️ ' + (data.mensaje || 'No se pudieron extraer datos');
            status.style.color = 'var(--yellow-700)';
            showToast(data.mensaje || 'OCR no extrajo datos utilizables', 'warning');
            return;
        }

        const d = data.datos || {};
        datosOCRPaso1 = d;

        let llenados = 0;
        const camposDetectados = [];

        if (d.marca) {
            document.getElementById('ft-marca').value = d.marca;
            llenados++;
            camposDetectados.push(`Marca: ${d.marca}`);
        }
        if (d.modelo) {
            document.getElementById('ft-modelo').value = d.modelo;
            llenados++;
            camposDetectados.push(`Modelo: ${d.modelo}`);
        }
        if (d.numero_serie) {
            document.getElementById('ft-serie').value = d.numero_serie;
            llenados++;
            camposDetectados.push(`Serie: ${d.numero_serie}`);
            setTimeout(() => validarSerieAjax(), 300);
        }
        if (d.guia_remision) {
            document.getElementById('ft-guia-remision').value = d.guia_remision;
            llenados++;
            camposDetectados.push(`Guía: ${d.guia_remision}`);
        }
        if (d.orden_compra) {
            const el = document.getElementById('h-pedido');
            if (el) el.value = d.orden_compra;
            llenados++;
            camposDetectados.push(`Pedido: ${d.orden_compra}`);
        }
        if (d.proveedor_ruc) {
            document.getElementById('ft-proveedor-ruc').value = d.proveedor_ruc;
            llenados++;
            camposDetectados.push(`RUC: ${d.proveedor_ruc}`);
        }
        if (d.proveedor_razon_oficial) {
            document.getElementById('ft-proveedor-nombre').value = d.proveedor_razon_oficial;
            llenados++;
            camposDetectados.push(`Proveedor: ${d.proveedor_razon_oficial}`);
        } else if (d.proveedor_razon) {
            document.getElementById('ft-proveedor-nombre').value = d.proveedor_razon;
            llenados++;
            camposDetectados.push(`Proveedor: ${d.proveedor_razon}`);
        }
        if (d.proveedor_id) {
            const provSel = document.getElementById('ft-proveedor-id');
            if (provSel) {
                provSel.value = d.proveedor_id;
                provSel.dispatchEvent(new Event('change'));
            }
        }
        if (d.garantia) {
            document.getElementById('ft-garantia').value = d.garantia;
            llenados++;
            camposDetectados.push(`Garantía: ${d.garantia}`);
        }
        if (d.costo) {
            document.getElementById('ft-costo').value = d.costo.replace(/[^0-9.,]/g, '');
            llenados++;
            camposDetectados.push(`Costo: S/. ${d.costo}`);
        }

        if (camposDetectados.length > 0) {
            datosDetectados.innerHTML = camposDetectados.map(c =>
                `<span style="display:inline-block; background:var(--gray-100); padding:2px 6px; border-radius:4px; margin:2px; font-size:0.75rem;">${c}</span>`
            ).join('');
            acciones.style.display = 'block';
        }

        if (d.marca || d.modelo || d.numero_serie || d.orden_compra) {
            btnCrear.style.display = 'inline-block';
        }

        const mensaje = data.mensaje || 'OCR completado';
        resultado.innerHTML = `<strong>✅ ${mensaje}</strong><br>Campos autocompletados: <strong>${llenados}</strong>`;
        resultado.style.display = 'block';

        status.textContent = '✅ Datos extraídos correctamente';
        status.style.color = 'var(--green-700)';
        showToast(`OCR completado: ${llenados} campo(s) autocompletado(s)`, 'success', 5000);

        if (d.marca && d.modelo) {
            setTimeout(() => { verificarPlantillaExistente(false); }, 800);
        }

    } catch (err) {
        status.textContent = '❌ Error de conexión';
        status.style.color = 'var(--red-700)';
        showToast('Error de conexión al procesar OCR', 'error');
        console.error('OCR Paso1 error:', err);
    } finally {
        btn.disabled = false;
        btn.textContent = btnOriginalText;
    }
}

// ============================================================
// OCR: Crear Ficha Técnica desde el Paso 1 (sin ET previa)
// ============================================================

async function crearFichaDesdeOCRPaso1() {
    const fileInput = document.getElementById('ocr-pdf-file-paso1');
    const btn = document.getElementById('btn-ocr-crear-paso1');
    const status = document.getElementById('ocr-status-paso1');

    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        showToast('Seleccione un archivo PDF primero', 'warning');
        return;
    }

    const file = fileInput.files[0];

    const btnOriginalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ Creando ficha...';
    status.textContent = '';

    const formData = new FormData();
    formData.append('file', file);

    try {
        const resp = await fetchConTimeout('/api/fichas/crear-desde-ocr', {
            method: 'POST',
            body: formData
        });

        const data = await resp.json();

        if (!resp.ok) {
            status.textContent = '❌ ' + (data.error || 'Error al crear ficha');
            status.style.color = 'var(--red-700)';
            showToast(data.error || 'Error al crear ficha desde PDF', 'error');
            return;
        }

        if (!data.exito) {
            status.textContent = '⚠️ ' + (data.error || 'No se pudo crear la ficha');
            status.style.color = 'var(--yellow-700)';
            showToast(data.error || 'No se pudo crear la ficha desde PDF', 'error');
            return;
        }

        showToast(data.mensaje, 'success', 5000);

        setTimeout(() => {
            if (data.redirect_url) {
                window.location.href = data.redirect_url;
            } else {
                window.location.reload();
            }
        }, 1200);

    } catch (err) {
        status.textContent = '❌ Error de conexión';
        status.style.color = 'var(--red-700)';
        showToast('Error de conexión al crear ficha', 'error');
        console.error('Crear ficha desde OCR Paso1 error:', err);
    } finally {
        btn.disabled = false;
        btn.textContent = btnOriginalText;
    }
}

// ============================================================
// Checklist dinámico basado en características de la ET
// ============================================================
// OCR: Crear Ficha Técnica directamente desde PDF (sin crear ET previamente)
// ============================================================

async function crearFichaDesdeOCR() {
    const fileInput = document.getElementById('ocr-pdf-file');
    const btn = document.getElementById('btn-ocr-crear');
    const status = document.getElementById('ocr-status');

    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        showToast('Seleccione un archivo PDF primero', 'warning');
        return;
    }

    const file = fileInput.files[0];

    // UI: estado de carga
    const btnOriginalText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ Creando ficha...';
    status.textContent = '';

    const formData = new FormData();
    formData.append('file', file);

    try {
        const resp = await fetchConTimeout('/api/fichas/crear-desde-ocr', {
            method: 'POST',
            body: formData
        });

        const data = await resp.json();

        if (!resp.ok) {
            status.textContent = '❌ ' + (data.error || 'Error al crear ficha');
            status.style.color = 'var(--red-700)';
            showToast(data.error || 'Error al crear ficha desde PDF', 'error');
            return;
        }

        if (!data.exito) {
            status.textContent = '⚠️ ' + (data.error || 'No se pudo crear la ficha');
            status.style.color = 'var(--yellow-700)';
            showToast(data.error || 'No se pudo crear la ficha desde PDF', 'error');
            return;
        }

        // Éxito: redirigir a editar la ficha creada
        showToast(data.mensaje, 'success', 5000);

        setTimeout(() => {
            if (data.redirect_url) {
                window.location.href = data.redirect_url;
            } else {
                window.location.reload();
            }
        }, 1200);

    } catch (err) {
        status.textContent = '❌ Error de conexión';
        status.style.color = 'var(--red-700)';
        showToast('Error de conexión al crear ficha', 'error');
        console.error('Crear ficha desde OCR error:', err);
    } finally {
        btn.disabled = false;
        btn.textContent = btnOriginalText;
    }
}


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
    let charsData = (recopilarCaracteristicasFT().length > 0)
        ? recopilarCaracteristicasFT()
        : (itemSeleccionado ? (itemSeleccionado.caracteristicas || []) : []);
    if (typeof charsData === 'string') {
        try { charsData = JSON.parse(charsData); } catch (e) { charsData = []; }
    }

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

    fetchConTimeout(url, {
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

// ============================================================
// Validación visual de campos antes de finalizar
// Resalta con borde rojo los campos faltantes o incorrectos
// ============================================================

function limpiarErroresValidacion() {
    // Quitar bordes rojos de todos los campos
    document.querySelectorAll('.campo-invalido').forEach(el => {
        el.classList.remove('campo-invalido');
    });
    // Quitar mensajes de error
    document.querySelectorAll('.mensaje-error-campo').forEach(el => {
        el.remove();
    });
}

function marcarCampoInvalido(id, mensaje) {
    const el = document.getElementById(id);
    if (el) {
        el.classList.add('campo-invalido');
        // Agregar mensaje debajo del campo si no existe ya
        const existeMsg = el.parentNode.querySelector('.mensaje-error-campo');
        if (!existeMsg && mensaje) {
            const msg = document.createElement('div');
            msg.className = 'mensaje-error-campo';
            msg.style.color = 'var(--red-700, #dc2626)';
            msg.style.fontSize = '0.75rem';
            msg.style.marginTop = '0.25rem';
            msg.textContent = '⚠️ ' + mensaje;
            el.parentNode.appendChild(msg);
        }
    }
}

function marcarSerieInvalida(index, mensaje) {
    const inputs = document.querySelectorAll('.ft-serie-input');
    const el = inputs[index];
    if (el) {
        el.classList.add('campo-invalido');
        const existeMsg = el.parentNode.querySelector('.mensaje-error-campo');
        if (!existeMsg && mensaje) {
            const msg = document.createElement('div');
            msg.className = 'mensaje-error-campo';
            msg.style.color = 'var(--red-700, #dc2626)';
            msg.style.fontSize = '0.75rem';
            msg.style.marginTop = '0.25rem';
            msg.textContent = '⚠️ ' + mensaje;
            el.parentNode.appendChild(msg);
        }
    }
}

function validarCamposFinalizar() {
    limpiarErroresValidacion();
    let hayErrores = false;

    // 1. Validar ET seleccionada
    const etSel = document.getElementById('et-selector');
    if (!etSel || !etSel.value) {
        marcarCampoInvalido('et-selector', 'Seleccione una Especificación Técnica');
        hayErrores = true;
    }

    // 2. Validar Ítem seleccionado
    const itemSel = document.getElementById('item-selector');
    if (!itemSel || !itemSel.value) {
        marcarCampoInvalido('item-selector', 'Seleccione un Ítem (Bien)');
        hayErrores = true;
    }

    // 3. Validar Marca
    const marcaEl = document.getElementById('ft-marca');
    const marca = marcaEl ? marcaEl.value.trim() : '';
    if (!marca) {
        marcarCampoInvalido('ft-marca', 'La marca es obligatoria');
        hayErrores = true;
    }

    // 4. Validar Modelo
    const modeloEl = document.getElementById('ft-modelo');
    const modelo = modeloEl ? modeloEl.value.trim() : '';
    if (!modelo) {
        marcarCampoInvalido('ft-modelo', 'El modelo es obligatorio');
        hayErrores = true;
    }

    // 5. Validar Serie(s)
    const seriesInputs = document.querySelectorAll('.ft-serie-input');
    let requiereSerie = true;
    // Verificar si el tipo de bien requiere serie
    const tipoBienId = itemSeleccionado ? itemSeleccionado.tipo_bien_id : null;
    if (tipoBienId) {
        // Asumir que requiere serie por defecto (el backend lo verifica también)
        requiereSerie = true;
    }

    seriesInputs.forEach((inp, idx) => {
        const val = inp.value.trim();
        if (requiereSerie && !val) {
            marcarSerieInvalida(idx, 'El número de serie es obligatorio');
            hayErrores = true;
        }
    });

    // 6. Validar Checklist completo
    const checklistData = recopilarChecklist();
    const casillasVacias = Object.keys(checklistData).filter(k => !checklistData[k]);
    if (casillasVacias.length > 0) {
        // Resaltar los checkboxes sin marcar
        document.querySelectorAll('.check-item input[type="checkbox"]').forEach(cb => {
            if (!cb.checked) {
                cb.style.outline = '2px solid var(--red-700)';
                cb.style.outlineOffset = '2px';
            }
        });
        hayErrores = true;
        // Mostrar toast específico
        showToast('Debe marcar todas las casillas del checklist antes de finalizar', 'warning');
    }

    // 7. Validar Responsable (recomendado)
    const responsableEl = document.getElementById('ft-responsable');
    if (responsableEl && !responsableEl.value) {
        marcarCampoInvalido('ft-responsable', 'Seleccione un responsable');
        hayErrores = true;
    }

    // 8. Validar Proveedor (recomendado)
    const proveedorEl = document.getElementById('ft-proveedor-id');
    if (proveedorEl && !proveedorEl.value) {
        marcarCampoInvalido('ft-proveedor-id', 'Seleccione un proveedor');
        hayErrores = true;
    }

    return !hayErrores;
}

// Agregar listeners para limpiar errores cuando el usuario escribe
document.addEventListener('DOMContentLoaded', function() {
    const camposInput = ['ft-marca', 'ft-modelo', 'ft-serie', 'ft-responsable', 'ft-proveedor-id', 'et-selector', 'item-selector'];
    camposInput.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener('input', function() {
                el.classList.remove('campo-invalido');
                const msg = el.parentNode.querySelector('.mensaje-error-campo');
                if (msg) msg.remove();
            });
            el.addEventListener('change', function() {
                el.classList.remove('campo-invalido');
                const msg = el.parentNode.querySelector('.mensaje-error-campo');
                if (msg) msg.remove();
            });
        }
    });
    // Limpiar outline de checkboxes al marcar
    document.addEventListener('change', function(e) {
        if (e.target.type === 'checkbox') {
            e.target.style.outline = '';
        }
    });
});

// ============================================================
// Validación de campos requeridos al EDITAR una ficha
// Resalta visualmente qué falta (especialmente útil para
// fichas creadas por OCR donde el modelo u otros campos
// pueden no haberse extraído correctamente).
// ============================================================

function limpiarAdvertenciasCamposFaltantes() {
    document.querySelectorAll('.campo-faltante-alerta').forEach(el => {
        el.classList.remove('campo-faltante-alerta');
    });
    document.querySelectorAll('.mensaje-campo-faltante').forEach(el => {
        el.remove();
    });
    const alertaExistente = document.getElementById('alerta-campos-faltantes-resumen');
    if (alertaExistente) alertaExistente.remove();
}

function marcarCampoFaltante(id, mensaje) {
    const el = document.getElementById(id);
    if (el) {
        el.classList.add('campo-faltante-alerta');
        const existeMsg = el.parentNode.querySelector('.mensaje-campo-faltante');
        if (!existeMsg && mensaje) {
            const msg = document.createElement('div');
            msg.className = 'mensaje-campo-faltante';
            msg.style.color = 'var(--red-700, #dc2626)';
            msg.style.fontSize = '0.75rem';
            msg.style.marginTop = '0.25rem';
            msg.textContent = '⚠️ ' + mensaje;
            el.parentNode.appendChild(msg);
        }
    }
}

function mostrarResumenCamposFaltantes(camposFaltantes) {
    // Remover alerta previa
    const previa = document.getElementById('alerta-campos-faltantes-resumen');
    if (previa) previa.remove();

    if (!camposFaltantes || camposFaltantes.length === 0) return;

    const contenedor = document.getElementById('paso-datos-manuales');
    if (!contenedor) return;

    const alerta = document.createElement('div');
    alerta.id = 'alerta-campos-faltantes-resumen';
    alerta.className = 'alerta-campos-faltantes';

    let itemsHtml = '';
    camposFaltantes.forEach(c => {
        itemsHtml += `<li>${c}</li>`;
    });

    alerta.innerHTML = `
        <div class="alerta-titulo">⚠️ Campos requeridos faltantes</div>
        <ul>${itemsHtml}</ul>
        <p style="margin-top:0.5rem; font-size:0.8rem; color:#dc2626;">
            Complete estos campos antes de finalizar la ficha.
        </p>
    `;

    // Insertar al inicio del contenido del paso de datos manuales
    const cardBody = contenedor.querySelector('.card-body');
    if (cardBody) {
        cardBody.insertBefore(alerta, cardBody.firstChild);
    }

    showToast(`Faltan ${camposFaltantes.length} campo(s) requerido(s). Revise los campos resaltados en rojo.`, 'warning', 8000);
}

function validarCamposRequeridosAlEditar() {
    limpiarAdvertenciasCamposFaltantes();

    const camposFaltantes = [];

    // 1. Marca (siempre obligatoria)
    const marcaEl = document.getElementById('ft-marca');
    const marca = marcaEl ? marcaEl.value.trim() : '';
    if (!marca) {
        camposFaltantes.push('Marca');
        marcarCampoFaltante('ft-marca', 'La marca es obligatoria');
    }

    // 2. Modelo (siempre obligatorio)
    const modeloEl = document.getElementById('ft-modelo');
    const modelo = modeloEl ? modeloEl.value.trim() : '';
    if (!modelo) {
        camposFaltantes.push('Modelo');
        marcarCampoFaltante('ft-modelo', 'El modelo es obligatorio');
    }

    // 3. Número de serie (si el tipo de bien lo requiere)
    let requiereSerie = true;
    if (itemSeleccionado && itemSeleccionado.tipo_bien_id) {
        // Asumir que requiere serie por defecto; el backend lo valida finalmente
        requiereSerie = true;
    }

    const serieInputs = document.querySelectorAll('.ft-serie-input');
    let seriesVacias = 0;
    seriesInputs.forEach((inp, idx) => {
        const val = inp.value.trim();
        if (requiereSerie && !val) {
            seriesVacias++;
            inp.classList.add('campo-faltante-alerta');
            const existeMsg = inp.parentNode.querySelector('.mensaje-campo-faltante');
            if (!existeMsg) {
                const msg = document.createElement('div');
                msg.className = 'mensaje-campo-faltante';
                msg.style.color = 'var(--red-700, #dc2626)';
                msg.style.fontSize = '0.75rem';
                msg.style.marginTop = '0.25rem';
                msg.textContent = '⚠️ Número de serie obligatorio';
                inp.parentNode.appendChild(msg);
            }
        }
    });
    if (seriesVacias > 0) {
        camposFaltantes.push(`Número de serie (${seriesVacias} unidad(es))`);
    }

    // 4. Checklist completo
    const checklistData = recopilarChecklist();
    const casillasVacias = Object.keys(checklistData).filter(k => !checklistData[k]);
    if (casillasVacias.length > 0) {
        camposFaltantes.push(`Checklist: ${casillasVacias} casilla(s) sin marcar`);
        document.querySelectorAll('.check-item input[type="checkbox"]').forEach(cb => {
            if (!cb.checked) {
                cb.style.outline = '2px solid var(--red-700)';
                cb.style.outlineOffset = '2px';
            }
        });
    }

    // Mostrar resumen si hay faltantes
    if (camposFaltantes.length > 0) {
        mostrarResumenCamposFaltantes(camposFaltantes);
        return camposFaltantes;
    }

    return [];
}

// Limpiar advertencias cuando el usuario escribe en un campo
document.addEventListener('input', function(e) {
    const id = e.target.id;
    if (id && (id.startsWith('ft-') || id === 'et-selector' || id === 'item-selector')) {
        const el = e.target;
        el.classList.remove('campo-faltante-alerta');
        const msg = el.parentNode.querySelector('.mensaje-campo-faltante');
        if (msg) msg.remove();
    }
});

// Limpiar outline de checkboxes al marcar
document.addEventListener('change', function(e) {
    if (e.target.type === 'checkbox') {
        e.target.style.outline = '';
    }
});

async function finalizarFicha() {
    // Validar campos antes de continuar
    if (!validarCamposFinalizar()) {
        showToast('Corrija los campos resaltados en rojo antes de finalizar', 'warning');
        return;
    }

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
    let charsData = (recopilarCaracteristicasFT().length > 0)
        ? recopilarCaracteristicasFT()
        : (itemSeleccionado ? (itemSeleccionado.caracteristicas || []) : []);
    if (typeof charsData === 'string') {
        try { charsData = JSON.parse(charsData); } catch (e) { charsData = []; }
    }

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

    fetchConTimeout('/api/fichas/carga-masiva', {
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
    const url = `/api/catalogos/caracteristicas-web?${q.toString()}`;
    console.info('[WebSearch] GET', url, { marca, modelo });

    fetch(url, { signal: webSearchController.signal })
        .then(r => {
            console.info('[WebSearch] HTTP', r.status, r.statusText);
            if (!r.ok) {
                return r.text().then(t => {
                    console.error('[WebSearch] Response body:', t);
                    throw new Error(`HTTP ${r.status}: ${t || r.statusText}`);
                });
            }
            return r.json();
        })
        .then(res => {
            console.info('[WebSearch] JSON:', res);
            if (res.error) {
                showToast(res.error, 'error');
                return;
            }
            const specs = res.caracteristicas || [];

            if (specs.length === 0) {
                showToast('No se encontraron especificaciones en la web para este modelo.', 'info');
                return;
            }

            // Agregar campo de origen a cada característica para badge visual
            const specsConOrigen = specs.map(s => ({
                ...s,
                origen: res.fuente || 'WEB'
            }));

            renderCaracteristicasEditables(specsConOrigen, {
                origen: res.fuente || 'WEB',
                verificado: res.verificado || false,
                mensaje: res.verificado ? 'Cargado del catálogo oficial verificado' : 'Sugerido desde la web — verificar contra el bien físico'
            });
            showToast(`Se cargaron ${specs.length} especificaciones.`, 'success');
        })
        .catch(err => {
            console.error('[WebSearch] Error:', err);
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
        // Badge de origen por característica (WEB, ET, OCR, MANUAL)
        const origenBadge = c.origen
            ? `<span class="char-origin-badge" title="Origen: ${c.origen}">🌐 ${c.origen}</span>`
            : '';
        html += `
            <div class="char-edit-row" id="char-row-${idx}">
                <input type="text" class="form-control char-edit-nombre" value="${nombre}" placeholder="Característica (ej: Procesador)">
                <input type="text" class="form-control char-edit-valor" value="${valor}" placeholder="Especificación / Detalle">
                ${origenBadge}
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

// ============================================================
// Comparación Visual: Especificación Técnica vs Bien Recibido
// ============================================================

function renderizarComparacionETvsBien() {
    const container = document.getElementById('comparacion-tabla-container');
    const pasoComparacion = document.getElementById('paso-comparacion');
    if (!container || !pasoComparacion) return;

    // Características de la ET (del ítem seleccionado)
    let etChars = [];
    if (itemSeleccionado && itemSeleccionado.caracteristicas) {
        const raw = itemSeleccionado.caracteristicas;
        etChars = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    }

    // Características del bien recibido (actuales en el formulario)
    const bienChars = recopilarCaracteristicasFT();

    // Si no hay nada que comparar, ocultar la sección
    if (!etChars.length && !bienChars.length) {
        pasoComparacion.style.display = 'none';
        return;
    }

    pasoComparacion.style.display = 'block';

    // Crear mapas por nombre (lowercase) para búsqueda rápida
    const bienMap = {};
    bienChars.forEach(c => { bienMap[c.nombre.toLowerCase()] = c.valor; });

    const etMap = {};
    etChars.forEach(c => { etMap[c.nombre.toLowerCase()] = c.valor || c.valor_sugerido || ''; });

    // Unir todas las claves únicas
    const todasLasClaves = new Set([...Object.keys(etMap), ...Object.keys(bienMap)]);

    let html = `
        <table class="table comparacion-tabla">
            <thead>
                <tr>
                    <th style="width:50%;">📋 Especificación Técnica (ET)</th>
                    <th style="width:50%;">📦 Bien Recibido (Editable)</th>
                    <th style="width:auto; text-align:center;">Estado</th>
                </tr>
            </thead>
            <tbody>
    `;

    todasLasClaves.forEach(clave => {
        const etVal = etMap[clave] || '';
        const bienVal = bienMap[clave] || '';
        const nombreMostrar = clave.charAt(0).toUpperCase() + clave.slice(1);

        let estado = '⚠️ Diferente';
        let estadoClass = 'estado-diferente';
        if (!etVal && bienVal) {
            estado = '➕ Solo en bien';
            estadoClass = 'estado-solo-bien';
        } else if (etVal && !bienVal) {
            estado = '➖ Falta en bien';
            estadoClass = 'estado-falta';
        } else if (etVal.toLowerCase().trim() === bienVal.toLowerCase().trim()) {
            estado = '✅ Coincide';
            estadoClass = 'estado-coincide';
        }

        html += `
            <tr>
                <td>${etVal || '<span class="text-muted">—</span>'}</td>
                <td>
                    <input type="text" class="form-control comp-valor-bien" 
                           data-clave="${clave.replace(/"/g, '&quot;')}"
                           value="${bienVal.replace(/"/g, '&quot;')}"
                           placeholder="Editar valor...">
                </td>
                <td class="estado-cell ${estadoClass}" title="${estado}">${estado}</td>
            </tr>
        `;
    });

    html += `</tbody></table>`;
    container.innerHTML = html;

    // Agregar listeners para editar valores de comparación
    document.querySelectorAll('.comp-valor-bien').forEach(input => {
        input.addEventListener('change', (e) => {
            const clave = e.target.dataset.clave;
            const nuevoValor = e.target.value.trim();
            actualizarCaracteristicaPorNombre(clave, nuevoValor);
            setTimeout(() => renderizarComparacionETvsBien(), 100);
        });
    });
}

function actualizarCaracteristicaPorNombre(nombreBuscado, nuevoValor) {
    if (!nuevoValor) return;
    const rows = document.querySelectorAll('.char-edit-row');
    let encontrado = false;
    rows.forEach(row => {
        const nombreInput = row.querySelector('.char-edit-nombre');
        if (nombreInput && nombreInput.value.trim().toLowerCase() === nombreBuscado.toLowerCase()) {
            const valorInput = row.querySelector('.char-edit-valor');
            if (valorInput) valorInput.value = nuevoValor;
            encontrado = true;
        }
    });
    // Si no se encontró, agregarla como nueva fila
    if (!encontrado) {
        agregarFilaCaracteristica(nombreBuscado, nuevoValor);
    }
}

// Llamar a la comparación después de OCR en el Paso 1
const _procesarOCRPDFPaso1_original = window.procesarOCRPDFPaso1;
window.procesarOCRPDFPaso1 = async function() {
    const result = await _procesarOCRPDFPaso1_original.apply(this, arguments);
    setTimeout(() => renderizarComparacionETvsBien(), 500);
    setTimeout(() => validarCamposRequeridosAlEditar(), 800);
    return result;
};

// Llamar a la comparación después de OCR en el formulario normal (Paso 3)
const _procesarOCRPDF_original = window.procesarOCRPDF;
window.procesarOCRPDF = async function() {
    const result = await _procesarOCRPDF_original.apply(this, arguments);
    setTimeout(() => renderizarComparacionETvsBien(), 500);
    setTimeout(() => validarCamposRequeridosAlEditar(), 800);
    return result;
};



