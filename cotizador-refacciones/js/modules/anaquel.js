import { db } from "../config/firebase.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { escapeHTML, cleanPartNumber, getTodayDDMMYYYY } from "../utils/formatters.js";

// Todas las zonas y anaqueles están habilitados para acomodo por nivel y sección
const CONFIG_ZONAS = {
    C1:       { niveles: 7, secciones: 7 },
    C2:       { niveles: 7, secciones: 7 },
    ACEITES1: { niveles: 4, secciones: 6 },
    ACEITES2: { niveles: 4, secciones: 6 },
    ADUANA:   { niveles: 4, secciones: 6 },
    BATERIAS: { niveles: 3, secciones: 6 },
    METAL:    { niveles: 4, secciones: 7 },
    FACIAS:   { niveles: 4, secciones: 7 },
    RACK:     { niveles: 3, secciones: 7 }
};

// Espacios unificados con capacidad para múltiples números de parte
const SLOTS_ESPECIALES = {
    G: {
        4: [
            {
                id: "S1-S6",
                label: "S1–S6",
                extra: "NIVEL 4 - S1-S6",
                multi: true,
                span: 6,
                legacySecciones: [1, 2, 3, 4, 5, 6]
            }
        ]
    }
};

export function getConfigZona(anaquelKey) {
    return CONFIG_ZONAS[anaquelKey] || { niveles: 5, secciones: 7 };
}

export function getSlotsNivel(anaquelKey, nivel) {
    const { secciones } = getConfigZona(anaquelKey);
    const especiales = SLOTS_ESPECIALES[anaquelKey]?.[nivel] || [];
    const seccionesCubiertas = new Map();
    especiales.forEach(sp => {
        (sp.legacySecciones || []).forEach(s => seccionesCubiertas.set(s, sp));
    });

    const slots = [];
    const especialesAgregados = new Set();

    for (let sec = secciones; sec >= 1; sec--) {
        const sp = seccionesCubiertas.get(sec);
        if (sp) {
            if (!especialesAgregados.has(sp.id)) {
                especialesAgregados.add(sp.id);
                slots.push({
                    id: sp.id,
                    label: sp.label || sp.id,
                    extra: sp.extra,
                    multi: Boolean(sp.multi),
                    span: sp.span || (sp.legacySecciones ? sp.legacySecciones.length : 1),
                    legacyExtras: (sp.legacySecciones || []).map(ls => `NIVEL ${nivel} - S${ls}`)
                });
            }
        } else {
            const id = `S${sec}`;
            slots.push({
                id,
                label: id,
                extra: `NIVEL ${nivel} - ${id}`,
                multi: false,
                span: 1,
                legacyExtras: []
            });
        }
    }
    return slots;
}

export function resolverSlot(anaquelKey, nivel, slotIdOrSec) {
    const slots = getSlotsNivel(anaquelKey, nivel);
    const rawId = typeof slotIdOrSec === "number" ? `S${slotIdOrSec}` : String(slotIdOrSec || "").trim();
    const extraDirecto = rawId.startsWith("NIVEL ") ? rawId : `NIVEL ${nivel} - ${rawId}`;

    return (
        slots.find(s => s.id === rawId || s.extra === extraDirecto || s.legacyExtras.includes(extraDirecto)) ||
        {
            id: rawId,
            label: rawId,
            extra: extraDirecto,
            multi: false,
            span: 1,
            legacyExtras: []
        }
    );
}

export function tieneSlotsMulti(anaquelKey) {
    const mapa = SLOTS_ESPECIALES[anaquelKey];
    if (!mapa) return false;
    return Object.values(mapa).some(lista => lista.some(sp => sp.multi));
}

// Migra automáticamente registros heredados:
// - C1C2 S1..S7 -> C1 (S1..S7), C1C2 S8..S14 -> C2 (S1..S7)
// - G NIVEL 4 - S1..S6 -> G NIVEL 4 - S1-S6
export function normalizarUbicacionesAlmacen(ubicaciones) {
    if (!ubicaciones || typeof ubicaciones !== "object") return { migrados: 0 };
    let migrados = 0;

    for (const numParte in ubicaciones) {
        const ubi = ubicaciones[numParte];
        if (!ubi || typeof ubi !== "object") continue;

        if (ubi.anaquelKey === "C1C2") {
            const extraStr = String(ubi.extra || "").trim();
            const match = extraStr.match(/^NIVEL\s+(\d+)\s*-\s*S(\d+)$/i);
            if (match) {
                const nivel = parseInt(match[1], 10);
                const sec = parseInt(match[2], 10);
                if (sec >= 8 && sec <= 14) {
                    const secC2 = sec - 7;
                    ubi.anaquelKey = "C2";
                    ubi.extra = `NIVEL ${nivel} - S${secC2}`;
                    ubi.ubicacionStr = `ANAQUEL C2 - ${ubi.extra}`;
                } else {
                    ubi.anaquelKey = "C1";
                    ubi.extra = `NIVEL ${nivel} - S${sec}`;
                    ubi.ubicacionStr = `ANAQUEL C1 - ${ubi.extra}`;
                }
            } else {
                ubi.anaquelKey = "C1";
                ubi.ubicacionStr = extraStr ? `ANAQUEL C1 - ${extraStr}` : "ANAQUEL C1";
            }
            migrados++;
            continue;
        }

        if (ubi.anaquelKey === "G") {
            const extraStr = String(ubi.extra || "").trim();
            if (/^NIVEL\s+4\s*-\s*S[1-6]$/i.test(extraStr)) {
                ubi.extra = "NIVEL 4 - S1-S6";
                ubi.ubicacionStr = "ANAQUEL G - NIVEL 4 - S1-S6";
                migrados++;
            }
        }
    }

    return { migrados };
}

window.getConfigZona = getConfigZona;
window.getSlotsNivel = getSlotsNivel;
window.normalizarUbicacionesAlmacen = normalizarUbicacionesAlmacen;
window.cambiosPendientesAnaquel = false;
let snapshotUbicacionesAnaquel = null;

window.cerrarModalAnaquel = async function () {
    const modal = document.getElementById("modal-ver-anaquel");
    if (!modal) return;
    if (window.cambiosPendientesAnaquel) {
        const res = await Swal.fire({
            title: "Movimientos sin guardar",
            text: "Tienes movimientos en el anaquel pendientes de sincronizar. ¿Deseas descartarlos?",
            icon: "warning",
            showCancelButton: true,
            confirmButtonText: "Sí, descartar",
            cancelButtonText: "Seguir editando"
        });
        if (!res.isConfirmed) return;
        if (snapshotUbicacionesAnaquel) {
            window.ubicacionesAlmacen = JSON.parse(snapshotUbicacionesAnaquel);
        }
        window.cambiosPendientesAnaquel = false;
    }
    modal.style.display = "none";
};

// =========================================================================
// FUNCIONES AUXILIARES Y AUDITORÍA ESTRICTA
// =========================================================================
window.obtenerPiezasEnCoordenada = function (anaquelKey, nivel, slotIdOrSec) {
    if (!window.ubicacionesAlmacen) return [];
    const slot = resolverSlot(anaquelKey, nivel, slotIdOrSec);
    const extrasValidos = new Set([slot.extra, ...(slot.legacyExtras || [])]);
    const piezas = [];

    for (const numParte in window.ubicacionesAlmacen) {
        const ubi = window.ubicacionesAlmacen[numParte];
        if (ubi && ubi.anaquelKey === anaquelKey && extrasValidos.has(ubi.extra)) {
            piezas.push(numParte);
        }
    }
    return piezas;
};

window.obtenerPiezaEnCoordenada = function (anaquelKey, nivel, slotIdOrSec) {
    const piezas = window.obtenerPiezasEnCoordenada(anaquelKey, nivel, slotIdOrSec);
    return piezas.length > 0 ? piezas[0] : null;
};

function buscarEnInventario(cleanSerie) {
    if (window.inventarioMap && window.inventarioMap.size > 0) {
        return window.inventarioMap.get(cleanSerie) || null;
    }
    if (Array.isArray(window.piezasInventario)) {
        return window.piezasInventario.find(inv => inv.cleanSerie === cleanSerie) || null;
    }
    return null;
}

// =========================================================================
// 1. MODO ASIGNAR (Todas las zonas habilitadas con niveles y secciones)
// =========================================================================
window.dibujarMicroGridAsignacion = function (anaquelKey) {
    const contenedor = document.getElementById("contenedor-micro-grid-asignar");
    const btnGuardar = document.getElementById("btn-guardar-coordenada");
    if (!contenedor || !btnGuardar) return;

    const { niveles, secciones } = getConfigZona(anaquelKey);
    const piezaActualLimpia = cleanPartNumber(window.piezaEnEdicion);
    const notaEspecial = tieneSlotsMulti(anaquelKey) ? " · Nivel 4 S1–S6 acepta varios N/P" : "";

    let html = `<p style="font-size:12px; margin-bottom:10px; color:var(--texto-secundario); text-align:center;"><b>2. Selecciona el nivel y sección exactos (${niveles} niveles × ${secciones} secciones${notaEspecial}):</b></p>`;
    html += `<div class="rack-mini-frame">`;

    for (let nivel = niveles; nivel >= 1; nivel--) {
        const slotsNivel = getSlotsNivel(anaquelKey, nivel);
        html += `<div class="rack-mini-shelf">`;
        html += `<div class="rack-mini-row">`;

        slotsNivel.forEach(slot => {
            const ocupantes = window.obtenerPiezasEnCoordenada(anaquelKey, nivel, slot.id);
            const esPropia = ocupantes.includes(piezaActualLimpia);
            const otros = ocupantes.filter(p => p !== piezaActualLimpia);
            const safeKey = escapeHTML(anaquelKey);
            const safeSlotId = escapeHTML(slot.id);
            const safeExtra = escapeHTML(slot.extra);
            const flexBase = `flex: ${slot.span}; min-width: ${slot.span > 1 ? 150 : 46}px; justify-content: center;`;

            if (slot.multi) {
                let estiloCelda = "background: #eef7f4; border: 1.5px dashed #1f7a5c; color: #14533e; cursor: pointer;";
                let subTexto = '<span style="font-size:9px; color:#1f7a5c; font-weight:700;">Libre · Múltiples N/P</span>';

                if (esPropia && otros.length > 0) {
                    estiloCelda = "background: #e8eefc; border: 2px solid var(--color-info); color: var(--color-info); cursor: pointer;";
                    subTexto = `<span style="font-size:9px; font-weight:700;">Actual + ${otros.length} más · Múltiple</span>`;
                } else if (esPropia) {
                    estiloCelda = "background: #e8eefc; border: 2px solid var(--color-info); color: var(--color-info); cursor: pointer;";
                    subTexto = '<span style="font-size:9px; font-weight:700;">Actual · Múltiples N/P</span>';
                } else if (ocupantes.length > 0) {
                    estiloCelda = "background: #e4f2e8; border: 1.5px solid #256d47; color: #165233; cursor: pointer;";
                    subTexto = `<span style="font-size:9px; font-weight:700;">${ocupantes.length} ${ocupantes.length === 1 ? "pieza" : "piezas"} · + Agregar aquí</span>`;
                }

                const tooltipPiezas = ocupantes.length > 0
                    ? `Espacio unificado (${ocupantes.length}): ${ocupantes.join(", ")}`
                    : "Espacio unificado S1–S6: permite guardar varios números de parte";

                html += `<div class="micro-sec micro-sec-multi" data-extra="${safeExtra}" data-multi="1" title="${escapeHTML(tooltipPiezas)}" style="${flexBase} ${estiloCelda}" onclick="window.verificarYSeleccionarSeccion('${safeKey}', ${nivel}, '${safeSlotId}', this)">
                            <span style="font-size:11px; font-weight:800;">${escapeHTML(slot.label)} <span class="micro-multi-tag">VARIOS N/P</span></span>
                            ${subTexto}
                         </div>`;
            } else {
                const ocupante = ocupantes[0] || null;
                let estiloCelda = "background: #fff; border: 1px solid #cfc7b2; color: #181818; cursor: pointer;";
                let subTexto = '<span style="font-size:9px; color:var(--color-ok); font-weight:700;">Libre</span>';

                if (esPropia) {
                    estiloCelda = "background: #e8eefc; border: 2px solid var(--color-info); color: var(--color-info); cursor: pointer;";
                    subTexto = '<span style="font-size:9px; font-weight:700;">Actual</span>';
                } else if (ocupante) {
                    estiloCelda = "background: #fbeae8; border: 1px solid var(--color-error); color: var(--color-error); cursor: not-allowed;";
                    subTexto = '<span style="font-size:9px;">Ocupado</span>';
                }

                html += `<div class="micro-sec" data-extra="${safeExtra}" style="${flexBase} ${estiloCelda}" onclick="window.verificarYSeleccionarSeccion('${safeKey}', ${nivel}, '${safeSlotId}', this)">
                            <span style="font-size:11px; font-weight:700;">${escapeHTML(slot.label)}</span>
                            ${subTexto}
                         </div>`;
            }
        });
        html += `<div class="rack-mini-lvl">N${nivel}</div>`;
        html += `</div><div class="rack-mini-beam"></div></div>`;
    }
    html += `</div>`;
    html += `<div id="micro-grid-multi-info" class="micro-multi-info" style="display:none;"></div>`;

    contenedor.innerHTML = html;
    contenedor.style.display = "block";
    btnGuardar.style.display = "none";
};

window.verificarYSeleccionarSeccion = function (anaquelKey, nivel, slotIdOrSec, divDOM) {
    const slot = resolverSlot(anaquelKey, nivel, slotIdOrSec);
    const ocupantes = window.obtenerPiezasEnCoordenada(anaquelKey, nivel, slot.id);
    const piezaActualLimpia = cleanPartNumber(window.piezaEnEdicion);

    if (!slot.multi) {
        const ocupante = ocupantes[0] || null;
        if (ocupante && ocupante !== piezaActualLimpia) {
            Swal.fire({
                icon: "error",
                title: "UBICACIÓN OCUPADA",
                html: `La sección <b>${escapeHTML(slot.label)}</b> está reservada para:<br><br><b style="font-size:20px; color:#181818;">${escapeHTML(ocupante)}</b>`,
                showCancelButton: true,
                confirmButtonText: `Modificar ${ocupante}`,
                cancelButtonText: "Cancelar"
            }).then((result) => {
                if (result.isConfirmed) {
                    const matchInv = buscarEnInventario(ocupante);
                    window.abrirModalAsignacion(matchInv ? matchInv.serie : ocupante);
                }
            });
            return;
        }
    }

    document.querySelectorAll("#contenedor-micro-grid-asignar .micro-sec").forEach(d => {
        d.style.boxShadow = "none";
        if (!d.style.cursor.includes("not-allowed") && !d.dataset.multi) {
            d.style.borderColor = "#cfc7b2";
        }
    });

    if (divDOM) {
        divDOM.style.boxShadow = "0 0 0 3px rgba(24, 24, 24, 0.18)";
        divDOM.style.borderColor = "#181818";
    }

    const multiInfoEl = document.getElementById("micro-grid-multi-info");
    if (multiInfoEl) {
        if (slot.multi) {
            const listaChips = ocupantes.length > 0
                ? ocupantes.map(np => `<span class="micro-multi-chip">${escapeHTML(np)}</span>`).join("")
                : `<span style="color:var(--texto-secundario); font-weight:600;">Aún sin piezas asignadas.</span>`;
            multiInfoEl.innerHTML = `
                <div class="micro-multi-info-head">📦 Espacio compartido <strong>${escapeHTML(slot.extra)}</strong> (${ocupantes.length} ${ocupantes.length === 1 ? "pieza actual" : "piezas actuales"}) — Puedes agregar varios números de parte aquí:</div>
                <div class="micro-multi-chips">${listaChips}</div>
            `;
            multiInfoEl.style.display = "block";
        } else {
            multiInfoEl.style.display = "none";
        }
    }

    document.getElementById("modal-ubi-extra").value = slot.extra;
    document.getElementById("btn-guardar-coordenada").style.display = "block";
};

// =========================================================================
// 2. MODO ZOOM — COMMAND CENTER ANAQUEL FÍSICO + ANCHO HORIZONTAL INTELIGENTE
// =========================================================================
window.abrirModalZoomAnaquel = function (anaquelKey, nombreMostrar) {
    window.cambiosPendientesAnaquel = false;
    snapshotUbicacionesAnaquel = JSON.stringify(window.ubicacionesAlmacen || {});
    document.getElementById("titulo-ver-anaquel").innerHTML = `🔍 COMMAND CENTER: <span style="color:var(--color-ok);">${escapeHTML(nombreMostrar)}</span>`;
    window.renderizarInteriorAnaquel(anaquelKey, nombreMostrar);
    document.getElementById("modal-ver-anaquel").style.display = "flex";
};

function renderBinCard(p, anaquelKey, nombreMostrar) {
    let estadoClase = "rack-bin-gray";
    let dispTxt = "? pz";
    let descCorta = "Sin registro en inventario";

    if (p.inv) {
        dispTxt = `${p.inv.disponible} pz`;
        estadoClase = p.inv.disponible > 0 ? "rack-bin-green" : "rack-bin-red";
        descCorta = p.inv.descripcion || "";
    }

    const safeParte = escapeHTML(p.numParte);
    const safeDesc = escapeHTML(descCorta);
    const safeKey = escapeHTML(anaquelKey);
    const safeNombre = escapeHTML(nombreMostrar);

    return `
        <div class="rack-bin ${estadoClase}"
             draggable="true"
             ondragstart="window.iniciarArrastre(event, '${safeParte}')"
             title="${safeParte} — ${safeDesc} (${escapeHTML(dispTxt)}) | Arrastra para mover">
            <div class="rack-bin-top">
                <span class="rack-bin-handle"></span>
                <span class="rack-bin-delete" onclick="window.borrarUbicacionRapida('${safeParte}', '${safeKey}', '${safeNombre}')" title="Liberar ubicación">✖</span>
            </div>
            <div class="rack-bin-body-flex">
                <div style="min-width:0; flex:1;">
                    <div class="rack-bin-code">${safeParte}</div>
                    <div class="rack-bin-desc">${safeDesc}</div>
                </div>
                <div class="rack-bin-qty">${escapeHTML(dispTxt)}</div>
            </div>
        </div>
    `;
}

window.renderizarInteriorAnaquel = function (anaquelKey, nombreMostrar) {
    const contenedor = document.getElementById("contenedor-micro-grid-ver");
    if (!contenedor) return;

    const { niveles, secciones } = getConfigZona(anaquelKey);
    const piezasEnEsteAnaquel = [];
    const aliasToSlotExtra = new Map();
    let totalEspacios = 0;

    for (let n = 1; n <= niveles; n++) {
        const slots = getSlotsNivel(anaquelKey, n);
        totalEspacios += slots.length;
        slots.forEach(s => {
            aliasToSlotExtra.set(s.extra, s.extra);
            (s.legacyExtras || []).forEach(le => aliasToSlotExtra.set(le, s.extra));
        });
    }

    let countConStock = 0;
    let countAgotado = 0;
    const slotsOcupadosSet = new Set();

    for (const numParte in window.ubicacionesAlmacen) {
        if (window.ubicacionesAlmacen[numParte]?.anaquelKey === anaquelKey) {
            const inv = buscarEnInventario(numParte);
            if (inv) {
                if (inv.disponible > 0) countConStock++;
                else countAgotado++;
            }
            const extraRaw = window.ubicacionesAlmacen[numParte].extra || "";
            const extraCanon = aliasToSlotExtra.get(extraRaw) || extraRaw;
            if (aliasToSlotExtra.has(extraRaw)) {
                slotsOcupadosSet.add(extraCanon);
            }
            piezasEnEsteAnaquel.push({
                numParte: numParte,
                extra: extraCanon,
                inv
            });
        }
    }

    // Piezas que estaban asignadas solo a zona general (sin nivel/sección): no se pierden y se pueden arrastrar al rack
    const piezasSinCajon = piezasEnEsteAnaquel.filter(p => !aliasToSlotExtra.has(p.extra));

    const espaciosOcupados = slotsOcupadosSet.size;
    const ocupacionPct = totalEspacios > 0 ? Math.round((espaciosOcupados / totalEspacios) * 100) : 0;
    const safeKey = escapeHTML(anaquelKey);
    const safeNombre = escapeHTML(nombreMostrar);
    const subtituloPlaca = tieneSlotsMulti(anaquelKey)
        ? `${niveles} NIVELES · ${secciones} SECCIONES · N4 S1–S6 MÚLTIPLE`
        : `${niveles} NIVELES · ${secciones} SECCIONES · ANCHO INTELIGENTE`;

    let html = `
        <div class="rack-toolbar">
            <div class="rack-stats">
                <span class="rack-stat-pill">📦 <strong>${piezasEnEsteAnaquel.length}</strong> ${piezasEnEsteAnaquel.length === 1 ? "pieza" : "piezas"} · <strong>${espaciosOcupados} / ${totalEspacios}</strong> espacios (${ocupacionPct}%)</span>
                <span class="rack-stat-pill rack-pill-green">🟢 ${countConStock} con stock</span>
                <span class="rack-stat-pill rack-pill-red">🔴 ${countAgotado} agotadas</span>
            </div>
            <div class="rack-hint">↔️ Ancho inteligente: las cajas ocupan el espacio horizontal disponible · Arrastra para reubicar</div>
        </div>

        <div id="btn-guardar-movs" class="rack-save-banner" style="display:${window.cambiosPendientesAnaquel ? "flex" : "none"};" onclick="window.confirmarMovimientosDragDrop('${safeKey}')">
            <span>⚠️ Movimientos detectados en ${safeNombre}. Clic aquí para guardar en la Nube.</span>
            <span class="rack-save-cta">💾 Guardar Cambios</span>
        </div>
    `;

    if (piezasSinCajon.length > 0) {
        html += `
            <div class="rack-unassigned-tray">
                <div class="rack-unassigned-head">
                    <span>📥 Piezas en zona general sin entrepaño asignado (${piezasSinCajon.length}) — Arrastra hacia un nivel del anaquel:</span>
                </div>
                <div class="rack-unassigned-grid">
                    ${piezasSinCajon.map(p => renderBinCard(p, anaquelKey, nombreMostrar)).join("")}
                </div>
            </div>
        `;
    }

    html += `
        <div class="rack-scroll-wrapper">
            <div class="rack-unit">
                <!-- Cabezal metálico superior -->
                <div class="rack-top-plate">
                    <span class="rack-rivet"></span>
                    <div class="rack-plate-title">
                        ${safeNombre}
                        <small>${escapeHTML(subtituloPlaca)}</small>
                    </div>
                    <span class="rack-rivet"></span>
                </div>

                <!-- Cuerpo con postes metálicos verticales -->
                <div class="rack-frame-body">
                    <div class="rack-post rack-post-left"></div>
                    <div class="rack-shelves-column">
    `;

    for (let nivel = niveles; nivel >= 1; nivel--) {
        const slotsNivel = getSlotsNivel(anaquelKey, nivel);
        let ocupadasEnNivel = 0;
        let piezasEnNivel = 0;
        const baysData = [];

        slotsNivel.forEach(slot => {
            const piezasSlot = piezasEnEsteAnaquel.filter(p => p.extra === slot.extra);
            const binsHtml = piezasSlot.map(p => renderBinCard(p, anaquelKey, nombreMostrar)).join("");
            const ocupada = piezasSlot.length > 0;
            if (ocupada) ocupadasEnNivel++;
            piezasEnNivel += piezasSlot.length;
            baysData.push({ slot, binsHtml, ocupada, count: piezasSlot.length });
        });

        const tieneMultiEnNivel = baysData.some(b => b.slot.multi);
        const rowClass = (ocupadasEnNivel === 0 || tieneMultiEnNivel)
            ? (ocupadasEnNivel === 0 ? "rack-bays-row rack-row-all-empty" : "rack-bays-row rack-row-smart")
            : "rack-bays-row rack-row-smart";

        html += `<div class="rack-shelf-level">`;
        html += `<div class="${rowClass}">`;

        baysData.forEach(({ slot, binsHtml, ocupada, count }) => {
            const safeSlotId = escapeHTML(slot.id);
            let bayClass = ocupada
                ? "rack-bay rack-bay-occupied"
                : (ocupadasEnNivel > 0 ? "rack-bay rack-bay-empty-slim" : "rack-bay rack-bay-empty");
            let bayStyle = "";

            if (slot.multi) {
                bayClass = ocupada ? "rack-bay rack-bay-occupied rack-bay-multi" : "rack-bay rack-bay-empty rack-bay-multi";
                bayStyle = `style="flex: ${slot.span} 1 0;"`;
            }

            const codigoHeader = slot.multi
                ? `<div class="rack-bay-code rack-bay-code-multi"><span>N${nivel}·${escapeHTML(slot.label)}</span><span class="rack-multi-badge">MÚLTIPLE · ${count} ${count === 1 ? "pieza" : "piezas"}</span></div>`
                : `<div class="rack-bay-code">${ocupada || ocupadasEnNivel === 0 ? `N${nivel}·${escapeHTML(slot.label)}` : escapeHTML(slot.label)}</div>`;

            const contenidoSlot = slot.multi
                ? (ocupada
                    ? `<div class="rack-bay-slot rack-bay-slot-multi">${binsHtml}</div><div class="rack-multi-drop-hint">+ Suelta aquí para agregar más piezas</div>`
                    : `<div class="rack-bay-slot"><span class="rack-empty-slot">ESPACIO COMPARTIDO (${escapeHTML(slot.label)}) · MÚLTIPLES NÚMEROS DE PARTE</span></div>`)
                : `<div class="rack-bay-slot">${ocupada ? binsHtml : `<span class="rack-empty-slot">${ocupadasEnNivel === 0 ? "LIBRE" : "+"}</span>`}</div>`;

            html += `
                <div class="${bayClass}" ${bayStyle}
                     ondragover="event.preventDefault(); this.classList.add('rack-drag-over');"
                     ondragleave="this.classList.remove('rack-drag-over');"
                     ondrop="this.classList.remove('rack-drag-over'); window.soltarPieza(event, ${nivel}, '${safeSlotId}', '${safeKey}', '${safeNombre}')"
                     title="Nivel ${nivel} - Sección ${escapeHTML(slot.label)}${slot.multi ? " (Múltiples piezas)" : ""}">
                    ${codigoHeader}
                    ${contenidoSlot}
                </div>
            `;
        });

        html += `</div>`;
        html += `
                <div class="rack-beam">
                    <span class="rack-beam-bolt"></span>
                    <span class="rack-beam-label">ENTREPAÑO · NIVEL ${nivel} ${piezasEnNivel > 0 ? `(${piezasEnNivel} ${piezasEnNivel === 1 ? "pieza" : "piezas"})` : "(Vacío)"}</span>
                    <span class="rack-beam-bolt"></span>
                </div>
            </div>
        `;
    }

    html += `
                    </div>
                    <div class="rack-post rack-post-right"></div>
                </div>

                <div class="rack-floor-line">
                    <div class="rack-foot"></div>
                    <span class="rack-floor-label">NIVEL DE PISO · ALMACÉN HYUNDAI</span>
                    <div class="rack-foot"></div>
                </div>
            </div>
        </div>
    `;

    contenedor.innerHTML = html;
};

window.obtenerChipsDePiezas = function (piezasDelAnaquel, nivel, slotIdOrSec, anaquelKey, nombreMostrar) {
    const slot = resolverSlot(anaquelKey, nivel, slotIdOrSec);
    const extrasValidos = new Set([slot.extra, ...(slot.legacyExtras || [])]);
    let bins = "";
    piezasDelAnaquel.forEach(p => {
        if (extrasValidos.has(p.extra)) {
            bins += renderBinCard(p, anaquelKey, nombreMostrar);
        }
    });
    return bins;
};

// =========================================================================
// 3. LÓGICA DE DRAG & DROP
// =========================================================================
window.iniciarArrastre = function (e, numParte) {
    e.dataTransfer.setData("text/plain", numParte);
};

window.soltarPieza = function (e, nivelDestino, slotIdOrSec, anaquelKey, nombreMostrar) {
    e.preventDefault();
    const numParte = e.dataTransfer.getData("text/plain");
    if (!numParte || !window.ubicacionesAlmacen || !window.ubicacionesAlmacen[numParte]) return;

    const slot = resolverSlot(anaquelKey, nivelDestino, slotIdOrSec);

    if (!slot.multi) {
        const ocupante = window.obtenerPiezaEnCoordenada(anaquelKey, nivelDestino, slot.id);
        if (ocupante && ocupante !== numParte) {
            Swal.fire({ toast: true, position: "top", icon: "error", title: `N${nivelDestino}·${slot.label} ocupado por ${ocupante}`, showConfirmButton: false, timer: 3000 });
            return;
        }
    }

    if (window.ubicacionesAlmacen[numParte].anaquelKey === anaquelKey && window.ubicacionesAlmacen[numParte].extra === slot.extra) {
        return;
    }

    window.ubicacionesAlmacen[numParte].anaquelKey = anaquelKey;
    window.ubicacionesAlmacen[numParte].extra = slot.extra;
    window.ubicacionesAlmacen[numParte].ubicacionStr = `${nombreMostrar} - ${slot.extra}`;
    window.ubicacionesAlmacen[numParte].fecha = getTodayDDMMYYYY();
    window.cambiosPendientesAnaquel = true;

    window.renderizarInteriorAnaquel(anaquelKey, nombreMostrar);
};

window.confirmarMovimientosDragDrop = async function () {
    Swal.fire({ title: "Sincronizando Nube...", didOpen: () => Swal.showLoading() });
    try {
        await setDoc(doc(db, "configuracion", "ubicaciones_almacen"), { datos: window.ubicacionesAlmacen }, { merge: true });
        window.cambiosPendientesAnaquel = false;
        snapshotUbicacionesAnaquel = JSON.stringify(window.ubicacionesAlmacen || {});

        if (window.renderTablaInventario) window.renderTablaInventario();
        Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Movimientos Sincronizados", showConfirmButton: false, timer: 2000 });
        const btnMovs = document.getElementById("btn-guardar-movs");
        if (btnMovs) btnMovs.style.display = "none";
    } catch (e) {
        console.error("Error sincronizando drag&drop:", e);
        Swal.fire("Error", "Fallo de red al sincronizar.", "error");
    }
};

window.borrarUbicacionRapida = function (numParte, anaquelKey, nombreMostrar) {
    Swal.fire({
        title: "¿LIBERAR ESPACIO?",
        text: `La pieza ${numParte} quedará "Sin Asignar".`,
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "Sí, liberar",
        cancelButtonText: "Cancelar"
    }).then(async (result) => {
        if (result.isConfirmed) {
            delete window.ubicacionesAlmacen[numParte];
            Swal.fire({ title: "Liberando...", didOpen: () => Swal.showLoading() });
            try {
                await setDoc(doc(db, "configuracion", "ubicaciones_almacen"), { datos: window.ubicacionesAlmacen }, { merge: false });
                window.renderizarInteriorAnaquel(anaquelKey, nombreMostrar);
                if (window.renderTablaInventario) window.renderTablaInventario();
                Swal.fire({ toast: true, position: "top-end", icon: "success", title: "Espacio Liberado", showConfirmButton: false, timer: 2000 });
            } catch (e) {
                console.error("Error liberando ubicación:", e);
                Swal.fire("Error", "Fallo al borrar ubicación.", "error");
            }
        }
    });
};
