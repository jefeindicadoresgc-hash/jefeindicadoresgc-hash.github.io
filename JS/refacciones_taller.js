// #region 1. VARIABLES, FORMATOS Y REFERENCIAS DE FIREBASE
let refRefaccionesActual = null;
let listenerRefacciones = null;

let refRefaccionesManualActual = null;
let listenerRefaccionesManual = null;
let ultimoRespaldoRefacciones = null;

let refAccesoriosActual = null;
let listenerAccesorios = null;

const formatoSimple = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mesesNombres = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

const LINEAS_REF_MANUAL = [
    { id: 'mobis', dbKey: 'MOBIS' },
    { id: 'semi', dbKey: 'SEMI-SINTETICO' },
    { id: 'sint', dbKey: 'SINTETICO' },
    { id: 'wurth', dbKey: 'WURTH' },
    { id: 'llantas', dbKey: 'LLANTAS' },
    { id: 'acc', dbKey: 'ACCESORIOS' }
];

window.datosTallerRaw = {};
window.datosRefaccionesGrafica = { labels: [], objetivos: [], compras: [] };
window.datosTallerGrafica = { mant: 0, rep: 0, diag: 0 };
// #endregion

// #region 2. MÓDULO REFACCIONES (CONTROL MANUAL EXCLUSIVO ERICK + OBSOLETOS)

// #region 2.1 COMPRAS, VENTAS (MANUAL EXCLUSIVO) Y OBSOLETOS
function setInputOValor(id, val) {
    const el = document.getElementById(id);
    if (!el) return;
    const num = window.parseNumero(val);
    if (el.tagName === 'INPUT') {
        if (document.activeElement !== el) {
            el.value = Number.isFinite(num) ? num : 0;
        }
    } else {
        el.innerText = formatoSimple.format(num);
    }
}

function getInputOValor(id) {
    const el = document.getElementById(id);
    if (!el) return 0;
    return window.parseNumero(el.tagName === 'INPUT' ? el.value : el.innerText);
}

window.recalcularTablasRefaccionesManual = function () {
    let totObjComp = 0, totComp = 0;
    const gLabels = [], gObjs = [], gComps = [];

    LINEAS_REF_MANUAL.forEach(linea => {
        const obj = getInputOValor(`obj-${linea.id}`);
        const real = getInputOValor(`comp-${linea.id}`);

        gLabels.push(linea.dbKey);
        gObjs.push(obj);
        gComps.push(real);

        totObjComp += obj;
        totComp += real;
        const alc = obj > 0 ? (real / obj) * 100 : 0;
        const dif = real - obj;

        const elAlc = document.getElementById(`alc-${linea.id}`);
        const elDif = document.getElementById(`dif-${linea.id}`);
        if (elAlc) {
            elAlc.innerText = alc.toFixed(0) + '%';
            elAlc.style.color = alc >= 100 ? 'var(--color-ok)' : 'var(--color-error)';
            elAlc.style.fontWeight = '700';
        }
        if (elDif) {
            elDif.innerText = window.mxnFormat.format(dif);
            elDif.style.color = dif < 0 ? 'var(--color-error)' : 'var(--color-ok)';
        }
    });

    window.datosRefaccionesGrafica = { labels: gLabels, objetivos: gObjs, compras: gComps };

    const totAlcComp = totObjComp > 0 ? (totComp / totObjComp) * 100 : 0;
    const totDifComp = totComp - totObjComp;

    if (document.getElementById('tot-obj-comp')) document.getElementById('tot-obj-comp').innerText = window.mxnFormat.format(totObjComp);
    if (document.getElementById('tot-comp')) document.getElementById('tot-comp').innerText = window.mxnFormat.format(totComp);
    const elTotAlc = document.getElementById('tot-alc-comp');
    if (elTotAlc) { elTotAlc.innerText = totAlcComp.toFixed(0) + '%'; elTotAlc.style.color = totAlcComp >= 100 ? 'var(--color-ok)' : 'var(--color-error)'; }
    const elTotDif = document.getElementById('tot-dif-comp');
    if (elTotDif) { elTotDif.innerText = window.mxnFormat.format(totDifComp); elTotDif.style.color = totDifComp < 0 ? 'var(--color-error)' : 'var(--color-ok)'; }

    // Ventas Mostrador y Taller
    const objMost = getInputOValor('obj-mostrador');
    const venMost = getInputOValor('ven-mostrador');
    const cosMost = getInputOValor('cos-mostrador');
    const objTall = getInputOValor('obj-taller');
    const venTall = getInputOValor('ven-taller');
    const cosTall = getInputOValor('cos-taller');

    const objTotRef = objMost + objTall;
    const venTotRef = venMost + venTall;
    const cosTotRef = cosMost + cosTall;

    if (document.getElementById('obj-tot-ref')) document.getElementById('obj-tot-ref').innerText = window.mxnFormat.format(objTotRef);
    if (document.getElementById('cos-tot-ref')) document.getElementById('cos-tot-ref').innerText = window.mxnFormat.format(cosTotRef);

    const elVenMost = document.getElementById('ven-mostrador');
    if (elVenMost && elVenMost.tagName !== 'INPUT') {
        elVenMost.innerText = formatoSimple.format(venMost);
    }
    if (elVenMost) elVenMost.style.color = venMost >= objMost ? 'var(--color-ok)' : 'var(--color-error)';

    const elVenTall = document.getElementById('ven-taller');
    if (elVenTall && elVenTall.tagName !== 'INPUT') {
        elVenTall.innerText = formatoSimple.format(venTall);
    }
    if (elVenTall) elVenTall.style.color = venTall >= objTall ? 'var(--color-ok)' : 'var(--color-error)';

    const elVenTot = document.getElementById('ven-tot-ref');
    if (elVenTot) {
        elVenTot.innerText = window.mxnFormat.format(venTotRef);
        elVenTot.style.color = venTotRef >= objTotRef ? 'var(--color-ok)' : 'var(--color-error)';
        elVenTot.style.fontWeight = '700';
    }

    const utMost = venMost - cosMost;
    const utTall = venTall - cosTall;
    const utTotRef = utMost + utTall;

    if (document.getElementById('ut-mostrador')) document.getElementById('ut-mostrador').innerText = window.mxnFormat.format(utMost);
    if (document.getElementById('ut-taller')) document.getElementById('ut-taller').innerText = window.mxnFormat.format(utTall);
    if (document.getElementById('ut-tot-ref')) document.getElementById('ut-tot-ref').innerText = window.mxnFormat.format(utTotRef);

    const alcTotRef = objTotRef > 0 ? (venTotRef / objTotRef) * 100 : 0;
    const elAlcTotRef = document.getElementById('alcance-tot-ref');
    if (elAlcTotRef) { elAlcTotRef.innerText = alcTotRef.toFixed(0) + '%'; elAlcTotRef.style.color = alcTotRef >= 100 ? 'var(--color-ok)' : 'var(--color-error)'; }

    // Sincronización con KPI Ejecutivo (Dashboard) y Rentabilidad
    if (document.getElementById('dash-ref-alc')) {
        document.getElementById('dash-ref-alc').innerText = alcTotRef.toFixed(0) + '%';
        document.getElementById('dash-ref-alc').style.color = alcTotRef >= 100 ? 'var(--color-ok)' : 'var(--texto-principal)';
    }
    if (document.getElementById('dash-ref-util')) document.getElementById('dash-ref-util').innerText = 'Utilidad: ' + window.mxnFormat.format(utTotRef);

    window.utilidadMostrador = utMost;
    if (typeof window.calcularRentabilidad === 'function') window.calcularRentabilidad();
    if (typeof window.actualizarGraficas === 'function') window.actualizarGraficas();
};

function aplicarDatosRefaccionesAInputs(data) {
    const compras = (data && data.compras) || {};
    const ventas = (data && data.ventas) || {};

    LINEAS_REF_MANUAL.forEach(linea => {
        setInputOValor(`obj-${linea.id}`, compras[linea.dbKey]?.obj ?? 0);
        setInputOValor(`comp-${linea.id}`, compras[linea.dbKey]?.real ?? 0);
    });

    setInputOValor('obj-mostrador', ventas.mostrador?.obj ?? 0);
    setInputOValor('ven-mostrador', ventas.mostrador?.venta ?? 0);
    setInputOValor('cos-mostrador', ventas.mostrador?.costo ?? 0);
    setInputOValor('obj-taller', ventas.taller?.obj ?? 0);
    setInputOValor('ven-taller', ventas.taller?.venta ?? 0);
    setInputOValor('cos-taller', ventas.taller?.costo ?? 0);

    window.recalcularTablasRefaccionesManual();
}

window.guardarRefaccionesManual = function (silencioso = false) {
    if (!window.appPython) {
        if (!silencioso && window.mostrarToast) window.mostrarToast("Sin conexión a Firebase.");
        return;
    }
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    const llaveMes = `${anio}-${mes}`;

    const compras = {};
    LINEAS_REF_MANUAL.forEach(linea => {
        compras[linea.dbKey] = {
            obj: getInputOValor(`obj-${linea.id}`),
            real: getInputOValor(`comp-${linea.id}`)
        };
    });

    const ventas = {
        mostrador: {
            obj: getInputOValor('obj-mostrador'),
            venta: getInputOValor('ven-mostrador'),
            costo: getInputOValor('cos-mostrador')
        },
        taller: {
            obj: getInputOValor('obj-taller'),
            venta: getInputOValor('ven-taller'),
            costo: getInputOValor('cos-taller')
        }
    };

    const ahoraStr = new Date().toLocaleString('es-MX');
    const payload = {
        compras,
        ventas,
        actualizado_en: ahoraStr,
        actualizado_por: 'Erick',
        ts: Date.now()
    };

    const stEl = document.getElementById('ref-manual-estado');
    if (stEl) stEl.innerText = 'Guardando cambios…';

    window.appPython.database().ref(`refacciones_manual/${llaveMes}`).set(payload)
        .then(() => {
            if (stEl) stEl.innerText = `✓ Guardado por ti (${ahoraStr})`;
            const pill = document.getElementById('refacciones-fecha-act');
            if (pill) pill.innerText = `🔒 Control Manual · ${ahoraStr}`;
            if (!silencioso && window.mostrarToast) window.mostrarToast(`Refacciones ${mes}/${anio} guardadas (control manual exclusivo).`);
        })
        .catch(err => {
            console.error("Error guardando refacciones_manual:", err);
            if (stEl) stEl.innerText = 'Error al guardar';
            if (!silencioso && window.mostrarToast) window.mostrarToast("No se pudo guardar en Firebase.");
        });
};

window.importarRespaldoARefaccionesManual = function () {
    if (!ultimoRespaldoRefacciones || (!ultimoRespaldoRefacciones.compras && !ultimoRespaldoRefacciones.ventas)) {
        if (window.mostrarToast) window.mostrarToast("No hay respaldo anterior para este mes.");
        return;
    }
    aplicarDatosRefaccionesAInputs(ultimoRespaldoRefacciones);
    window.guardarRefaccionesManual(false);
};

window.actualizarRelojRefacciones = function () {
    // Mantenido por compatibilidad con accesorios
};

let refaccionesPoller = null;

function aplicarSnapshotRespaldoRef(data) {
    ultimoRespaldoRefacciones = data || {};
    const obsoletosRaw = ultimoRespaldoRefacciones.obsoletos || [];
    const obsoletos = Array.isArray(obsoletosRaw) ? obsoletosRaw : Object.values(obsoletosRaw);

    let g3_count = 0, g3_imp = 0, g4_count = 0, g4_imp = 0;
    obsoletos.forEach(item => {
        if (!item || !item.clasificacion) return;
        const clas = String(item.clasificacion).toUpperCase();
        if (clas.includes("G3")) { g3_count++; g3_imp += window.parseNumero(item.importe); }
        if (clas.includes("G4")) { g4_count++; g4_imp += window.parseNumero(item.importe); }
    });
    if (document.getElementById('g3-sku-val')) document.getElementById('g3-sku-val').innerText = g3_count;
    if (document.getElementById('g3-monto-val')) document.getElementById('g3-monto-val').innerText = window.mxnFormat.format(g3_imp);
    if (document.getElementById('g4-sku-val')) document.getElementById('g4-sku-val').innerText = g4_count;
    if (document.getElementById('g4-monto-val')) document.getElementById('g4-monto-val').innerText = window.mxnFormat.format(g4_imp);
}

function asegurarPollerRefacciones() {
    if (refaccionesPoller) return refaccionesPoller;
    const tick = () => Promise.all([
        window.escucharRefaccionesEnVivo(true),
        window.cargarAccesoriosEnVivo(true)
    ]);
    if (window.HyundaiSync && typeof window.HyundaiSync.createPeriodicPoller === 'function') {
        refaccionesPoller = window.HyundaiSync.createPeriodicPoller({
            intervalMs: 90000,
            immediate: false,
            onTick: tick
        }).start();
    } else {
        let timerId = null;
        const arm = () => {
            if (timerId) clearInterval(timerId);
            if (document.visibilityState === 'hidden') return;
            timerId = setInterval(() => {
                if (document.visibilityState === 'hidden') { clearInterval(timerId); timerId = null; return; }
                tick().catch(() => {});
            }, 90000);
            if (timerId && typeof timerId.unref === 'function') timerId.unref();
        };
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') { if (timerId) { clearInterval(timerId); timerId = null; } }
            else { arm(); tick().catch(() => {}); }
        });
        arm();
        refaccionesPoller = { refreshNow: tick };
    }
    return refaccionesPoller;
}

window.escucharRefaccionesEnVivo = async function (desdePoller = false) {
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    const llaveMes = `${anio}-${mes}`;
    if (!window.appPython) return;

    if (!desdePoller) asegurarPollerRefacciones();
    const dbPy = window.appPython.database();

    try {
        const [manualSnap, respSnap] = await Promise.all([
            dbPy.ref(`refacciones_manual/${llaveMes}`).once('value'),
            dbPy.ref(`respaldos/${llaveMes}`).once('value')
        ]);

        const manualData = manualSnap.val();
        const stEl = document.getElementById('ref-manual-estado');
        const pill = document.getElementById('refacciones-fecha-act');

        if (manualData) {
            aplicarDatosRefaccionesAInputs(manualData);
            if (stEl) stEl.innerText = `✓ Última captura tuya: ${manualData.actualizado_en || 'Guardado'}`;
            if (pill) pill.innerText = `🔒 Control Manual · ${manualData.actualizado_en || 'Guardado'}`;
        } else {
            aplicarDatosRefaccionesAInputs({ compras: {}, ventas: {} });
            if (stEl) stEl.innerText = 'Sin captura manual aún en este mes (puedes capturar o copiar del respaldo).';
            if (pill) pill.innerText = '🔒 Control Manual (Sin captura en este mes)';
        }

        aplicarSnapshotRespaldoRef(respSnap.val() || {});
    } catch (err) {
        console.error("Error leyendo refacciones_manual/respaldos:", err);
    }
};
// #endregion

// #region 2.2 VENTA DE ACCESORIOS (R2: ONCE + POLLING 90s)
window.cargarAccesoriosEnVivo = async function (desdePoller = false) {
    const mesIdx = parseInt(document.getElementById('select-mes')?.value || '01', 10) - 1;
    const anio = document.getElementById('select-anio')?.value || '2026';
    const mesNombre = mesesNombres[mesIdx] || "ENERO";
    if (!window.appPython) return;
    if (!desdePoller) asegurarPollerRefacciones();

    try {
        const snapshot = await window.appPython.database().ref(`accesorios/ventas_${anio}/${mesNombre}`).once('value');
        window.actualizarRelojRefacciones();
        const data = snapshot.val();
        const agregados = {};

        if (data) {
            const registros = Array.isArray(data) ? data : Object.values(data);
            registros.forEach(tx => {
                if (!tx) return;
                const vendedor = String(tx.nombreAsesor || tx.ASESOR || tx.asesor || tx.VENDEDOR || tx.vendedor || tx.Nombre || "SIN ASIGNAR").trim();
                const costoRaw = tx.costo_M ?? tx['COSTO ACUM.'] ?? tx.costo_acum ?? tx.costo ?? tx.COSTO ?? tx.Costo ?? 0;
                const ventaRaw = tx.venta_J ?? tx.venta ?? 0;
                const utilRaw = tx.utilidad_N ?? tx.utilidad ?? 0;
                if (!agregados[vendedor]) agregados[vendedor] = { costo: 0, venta: 0, utilidad: 0, facturas: 0 };
                agregados[vendedor].costo += window.parseNumero(costoRaw);
                agregados[vendedor].venta += window.parseNumero(ventaRaw);
                agregados[vendedor].utilidad += window.parseNumero(utilRaw);
                agregados[vendedor].facturas += 1;
            });
        }

        let html = `<table><thead><tr><th style="text-align:left;">Asesor</th><th>Facturas</th><th>Costo Acum.</th><th>Venta Neta</th><th>Utilidad</th></tr></thead><tbody>`;
        let totCosto = 0, totVenta = 0, totUtil = 0, totFac = 0;

        Object.entries(agregados)
            .sort((a, b) => (b[1].utilidad - a[1].utilidad) || (b[1].costo - a[1].costo))
            .forEach(([vendedor, vals]) => {
                if (vals.costo > 0 || vals.venta > 0) {
                    totCosto += vals.costo;
                    totVenta += vals.venta;
                    totUtil += vals.utilidad;
                    totFac += vals.facturas;
                    html += `<tr><td style="text-align:left; font-weight:700;">${window.escapeHTML(vendedor)}</td><td>${vals.facturas}</td><td>${window.mxnFormat.format(vals.costo)}</td><td>${window.mxnFormat.format(vals.venta)}</td><td style="font-weight:700; color:var(--color-ok);">${window.mxnFormat.format(vals.utilidad)}</td></tr>`;
                }
            });

        if (totCosto === 0 && totVenta === 0) {
            html += `<tr><td colspan="5" style="padding:16px; color:var(--texto-secundario);">No hay datos en la nube para ${mesNombre} ${anio}.</td></tr>`;
        } else {
            html += `<tr class="row-total"><td style="text-align:left;">TOTAL ACUMULADO</td><td>${totFac}</td><td>${window.mxnFormat.format(totCosto)}</td><td>${window.mxnFormat.format(totVenta)}</td><td>${window.mxnFormat.format(totUtil)}</td></tr>`;
        }
        html += `</tbody></table>`;

        const cont = document.getElementById('tabla-accesorios-container');
        if (cont) cont.innerHTML = html;
    } catch (err) {
        console.error("Error leyendo accesorios:", err);
    }
};
// #endregion

// #endregion

// #region 3. MÓDULO TALLER (PRODUCTIVIDAD, DESTAJO Y RESUMEN POR TÉCNICO)
let rawOrdenesTaller = {};
let rawHistorialTaller = {};
let rawCitasLiveTaller = {};
let costosMoTallerMap = new Map();
let modoRangoTaller = 'mes'; // 'mes' | 'corte_actual' | 'corte_anterior' | 'custom'

function normVinTaller(v) {
    const limpio = String(v || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    return limpio.length >= 8 ? limpio : '';
}

function normPlacaTaller(p) {
    const limpio = String(p || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    return limpio.length >= 5 && limpio !== 'SINPLACAS' ? limpio : '';
}

function normFacTaller(f) {
    const raw = String(f || '').trim().toUpperCase();
    if (!raw || raw === 'NAN') return '';
    const dig = raw.replace(/\D/g, '').replace(/^0+/, '');
    return dig || raw;
}

function parseFechaTaller(val) {
    if (!val && val !== 0) return null;
    if (typeof val === 'number') {
        if (val > 100000000000) {
            const d = new Date(val);
            return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
        }
        const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
        return isNaN(utc.getTime()) ? null : new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    }
    const str = String(val).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        const [y, m, d] = str.slice(0, 10).split('-').map(Number);
        return new Date(y, m - 1, d);
    }
    const p = str.split('/');
    if (p.length === 3) {
        const d = parseInt(p[0], 10), m = parseInt(p[1], 10);
        let y = parseInt(p[2], 10);
        if (y < 100) y += 2000;
        if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m - 1, d);
    }
    return null;
}

function fechaIsoTaller(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fechaDmyTaller(d) {
    if (!d || isNaN(d.getTime())) return '—';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function parseHoraAMinutos(str) {
    if (!str) return null;
    const limpio = String(str).toLowerCase().replace(/\u00a0/g, ' ').replace(/\./g, '').replace(/\s+/g, ' ').trim();
    const m = limpio.match(/(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([ap])\s*m)?/);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const ap = m[3];
    if (isNaN(h) || isNaN(min) || min > 59) return null;
    if (ap === 'p' && h < 12) h += 12;
    if (ap === 'a' && h === 12) h = 0;
    if (h > 23) return null;
    return h * 60 + min;
}

function calcularMinutosTrabajoTaller(trabajo) {
    if (!trabajo) return 0;
    const tsIni = Number(trabajo.ts_confirmacion || trabajo.ts_asignacion || 0);
    const tsFin = Number(trabajo.ts_termino || 0);
    if (tsIni > 0 && tsFin > tsIni) {
        const mins = Math.round((tsFin - tsIni) / 60000);
        if (mins >= 1 && mins <= 600) return mins;
    }
    const mIni = parseHoraAMinutos(trabajo.hora_confirmacion || trabajo.hora_asignacion);
    const mFin = parseHoraAMinutos(trabajo.hora_termino);
    if (mIni !== null && mFin !== null && mFin >= mIni) {
        const diff = mFin - mIni;
        if (diff >= 1 && diff <= 600) return diff;
    }
    return 0;
}

function formatearMinutos(mins) {
    if (!mins || mins <= 0) return '—';
    const r = Math.round(mins);
    if (r < 60) return `${r} min`;
    const h = Math.floor(r / 60);
    const m = r % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function detectarServicioKmTaller(servicioTxt, categoriaTxt, descSabana = '') {
    const combo = `${descSabana} ${servicioTxt}`.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const m = combo.match(/\b(\d{2,3})[,\.\s]*000\b/);
    if (m) {
        const km = parseInt(m[1], 10);
        if (km >= 100) return 'Mant. 100k+';
        if (km >= 10 && km <= 90) return `Mant. ${km}k`;
    }
    const catUp = String(categoriaTxt || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (catUp.includes('MANTENIMIENTO')) return 'Mant. Otro';
    if (catUp.includes('REPARACION')) return 'Reparación';
    if (catUp.includes('DIAGNOSTICO')) return 'Diagnóstico';
    return 'Otro Servicio';
}

function normalizarModeloTaller(vehiculo = '') {
    const v = String(vehiculo || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (!v || v === '—') return 'OTRO';
    if (v.includes('CRETA GRAND')) return 'CRETA GRAND';
    if (v.includes('CRETA')) return 'CRETA';
    if (v.includes('HB20')) return 'HB20';
    if (v.includes('GRAND') && v.includes('10')) return 'GRAND i10';
    if (v.includes('TUCSON')) return 'TUCSON';
    if (v.includes('ELANTRA')) return 'ELANTRA';
    if (v.includes('ACCENT')) return 'ACCENT';
    if (v.includes('SANTA FE')) return 'SANTA FE';
    if (v.includes('PALISADE')) return 'PALISADE';
    if (v.includes('STARIA')) return 'STARIA';
    if (v.includes('IONIQ')) return 'IONIQ';
    if (v.includes('KONA')) return 'KONA';
    return v.split(/\s+/)[0] || 'OTRO';
}

function calcularCorteSemanalTaller(refDate = new Date()) {
    const base = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    const diasDesdeVie = (base.getDay() + 2) % 7;
    const inicio = new Date(base.getFullYear(), base.getMonth(), base.getDate() - diasDesdeVie);
    const fin = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() + 6);
    const pago = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate() + 9);
    return { inicio, fin, pago };
}

function extraerCostosMoDeSnapTaller(mapa, filas) {
    if (!Array.isArray(filas)) return;
    const temp = new Map();
    filas.forEach(r => {
        if (!r || typeof r !== 'object') return;
        const clas = String(r.CLASIFICACION || r.clasificacion || '').trim().toUpperCase();
        const esMto = clas.includes('MANTENIMIENTO');
        const esRep = clas.includes('MO DE REPARACION') || clas.includes('MO DE REPARACIÓN') ||
            (!esMto && (clas.startsWith('MO DE ') || clas.startsWith('MO ') || clas.includes('MANO DE OBRA')));
        if (!esMto && !esRep) return;

        const kFac = normFacTaller(r['NO.FACTURA'] || r.NO_FACTURA || r.factura);
        if (!kFac) return;

        let costoTot = window.parseNumero(r['COSTO TOTAL'] ?? r.COSTO_TOTAL ?? 0);
        const cantHrs = window.parseNumero(r['CANT./HRS.'] ?? r.CANT_HRS ?? 0);
        if (costoTot === 0) {
            const cUni = window.parseNumero(r['COSTO UNI.'] ?? r.COSTO_UNI ?? 0);
            if (cUni > 0 && cantHrs > 0) costoTot = cUni * cantHrs;
        }
        if (!temp.has(kFac)) temp.set(kFac, { mto: 0, rep: 0, total: 0, desc: '' });
        const entry = temp.get(kFac);
        if (esMto) {
            entry.mto += costoTot;
            if (!entry.desc && r.DESCRIPCION) entry.desc = String(r.DESCRIPCION).trim();
        } else {
            entry.rep += costoTot;
        }
        entry.total = entry.mto + entry.rep;
    });
    temp.forEach((v, k) => { if (!mapa.has(k)) mapa.set(k, v); });
}

function actualizarBotonesRangoTaller(activo) {
    modoRangoTaller = activo;
    document.getElementById('btnTallerCorteActual')?.classList.toggle('pildora-activa', activo === 'corte_actual');
    document.getElementById('btnTallerCorteAnterior')?.classList.toggle('pildora-activa', activo === 'corte_anterior');
    document.getElementById('btnTallerMesCompleto')?.classList.toggle('pildora-activa', activo === 'mes');
}

// #region 3.1 RANGO DE FECHAS AUTOMÁTICO Y CORTES SEMANALES
window.establecerFechasDefaultTaller = function () {
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    const inputDesde = document.getElementById('taller-fecha-desde');
    const inputHasta = document.getElementById('taller-fecha-hasta');

    const hoy = new Date();
    const mesActualStr = String(hoy.getMonth() + 1).padStart(2, '0');
    const anioActualStr = String(hoy.getFullYear());

    if (inputDesde) inputDesde.value = `${anio}-${mes}-01`;

    if (inputHasta) {
        if (mes === mesActualStr && anio === anioActualStr) {
            inputHasta.value = `${anio}-${mes}-${String(hoy.getDate()).padStart(2, '0')}`;
        } else {
            const ultimoDia = new Date(parseInt(anio, 10), parseInt(mes, 10), 0).getDate();
            inputHasta.value = `${anio}-${mes}-${String(ultimoDia).padStart(2, '0')}`;
        }
    }
    actualizarBotonesRangoTaller('mes');
    const pill = document.getElementById('taller-corte-pago-pill');
    if (pill) pill.innerText = `Rango mensual (${mes}/${anio})`;
    window.procesarDatosTaller();
};

function aplicarCorteSemanalTaller(semanasAtras) {
    const ref = new Date();
    ref.setDate(ref.getDate() - semanasAtras * 7);
    const corte = calcularCorteSemanalTaller(ref);
    const inputDesde = document.getElementById('taller-fecha-desde');
    const inputHasta = document.getElementById('taller-fecha-hasta');
    if (inputDesde) inputDesde.value = fechaIsoTaller(corte.inicio);
    if (inputHasta) inputHasta.value = fechaIsoTaller(corte.fin);
    actualizarBotonesRangoTaller(semanasAtras === 0 ? 'corte_actual' : 'corte_anterior');
    const pill = document.getElementById('taller-corte-pago-pill');
    if (pill) pill.innerText = `Corte ${fechaDmyTaller(corte.inicio)} – ${fechaDmyTaller(corte.fin)} · Pago Sáb ${fechaDmyTaller(corte.pago)}`;
    window.procesarDatosTaller();
}
// #endregion

// #region 3.2 PROCESAMIENTO DE PRODUCTIVIDAD, DESTAJO Y DETALLE
window.procesarDatosTaller = function () {
    const valDesde = document.getElementById('taller-fecha-desde')?.value;
    const valHasta = document.getElementById('taller-fecha-hasta')?.value;

    const timeDesde = valDesde ? new Date(valDesde + 'T00:00:00').getTime() : null;
    const timeHasta = valHasta ? new Date(valHasta + 'T23:59:59').getTime() : null;

    // Estado en vivo de citas_diarias hoy (bahías y espera)
    let liveBahias = 0, liveEspera = 0;
    Object.values(rawCitasLiveTaller || {}).forEach(c => {
        if (!c || c.asistio !== 'Sí' || c.oculto || c.estado_taller === 'archivado' || c.estado_taller === 'terminado') return;
        if (String(c.tecnico || '').trim()) liveBahias++;
        else liveEspera++;
    });
    const elVivo = document.getElementById('taller-vivo-sub');
    if (elVivo) elVivo.innerText = `En bahía hoy: ${liveBahias} · En espera: ${liveEspera}`;

    // Índices auxiliares para conciliar facturación y costos MO
    const histPorFolio = new Map();
    Object.values(rawHistorialTaller || {}).forEach(h => {
        if (h && h.Folio) histPorFolio.set(String(h.Folio).trim(), h);
    });

    const ordPorOrden = new Map();
    const ordPorVin = new Map();
    const ordPorPlaca = new Map();
    Object.values(rawOrdenesTaller || {}).forEach(mesObj => {
        if (!mesObj || !mesObj.ordenes) return;
        Object.values(mesObj.ordenes).forEach(ord => {
            if (!ord || !ord.orden) return;
            const dFac = parseFechaTaller(ord.fecha);
            const item = { ...ord, _fechaDate: dFac };
            ordPorOrden.set(String(ord.orden).trim().toUpperCase(), item);
            const kv = normVinTaller(ord.vin);
            if (kv) { if (!ordPorVin.has(kv)) ordPorVin.set(kv, []); ordPorVin.get(kv).push(item); }
            const kp = normPlacaTaller(ord.placas);
            if (kp) { if (!ordPorPlaca.has(kp)) ordPorPlaca.set(kp, []); ordPorPlaca.get(kp).push(item); }
        });
    });

    const buscarOrden = (cands, refDate) => {
        if (!Array.isArray(cands) || cands.length === 0) return null;
        if (!refDate) return cands[cands.length - 1];
        let best = null, bestDiff = Infinity;
        for (const ord of cands) {
            if (!ord._fechaDate) continue;
            const diff = (ord._fechaDate.getTime() - refDate.getTime()) / 86400000;
            if (diff >= -3 && diff <= 45 && Math.abs(diff) < bestDiff) {
                bestDiff = Math.abs(diff);
                best = ord;
            }
        }
        return best;
    };

    const mix = { mant: 0, rep: 0, diag: 0 };
    const tecnicos = {};
    const detalleLista = [];
    let totalTrabajos = 0;
    let totalConAdicional = 0;
    let totalFactMant = 0;
    let totalDestajo = 0;
    let sumaMinsGlobal = 0;
    let countMinsGlobal = 0;

    for (const [llave, trabajo] of Object.entries(window.datosTallerRaw || {})) {
        if (!trabajo) continue;
        const parts = String(llave).split('_');
        let timestamp = Number(trabajo.ts_termino || 0);
        if (!timestamp && parts.length >= 2) timestamp = parseInt(parts[parts.length - 1], 10);
        if (!timestamp || isNaN(timestamp)) continue;

        const fechaFinDate = parseFechaTaller(timestamp);
        const folio = String(trabajo.Folio || parts[0] || '').trim();
        const hist = folio ? histPorFolio.get(folio) : null;
        const vin = normVinTaller(trabajo.VIN || hist?.VIN);
        const placaNorm = normPlacaTaller(trabajo.Placas || hist?.Placas);
        const ordRep = String(trabajo.OrdenReparacion || hist?.OrdenReparacion || '').trim().toUpperCase();

        let ordMatch = null;
        if (ordRep && ordPorOrden.has(ordRep)) ordMatch = ordPorOrden.get(ordRep);
        if (!ordMatch && vin && ordPorVin.has(vin)) ordMatch = buscarOrden(ordPorVin.get(vin), fechaFinDate);
        if (!ordMatch && placaNorm && ordPorPlaca.has(placaNorm)) ordMatch = buscarOrden(ordPorPlaca.get(placaNorm), fechaFinDate);

        // Si estamos en un corte semanal (Vie-Jue) y está facturado, usar fecha de facturación para alinear con Destajo; si no, timestamp de término
        const tsFiltro = (modoRangoTaller.startsWith('corte_') && ordMatch?._fechaDate)
            ? ordMatch._fechaDate.getTime() + 43200000
            : timestamp;

        if (timeDesde && timeHasta && (tsFiltro < timeDesde || tsFiltro > timeHasta)) continue;

        totalTrabajos++;
        const cat = String(trabajo.categoria || '').toLowerCase().trim();
        const esMant = cat.includes('mantenimiento');
        const esDiag = cat.includes('diagnostico') || cat.includes('diagnóstico');
        const esRep = cat.includes('reparacion') || cat.includes('reparación');
        const esMantDiag = esMant && esDiag;

        if (esMant) mix.mant++;
        if (esRep) mix.rep++;
        if (esDiag) mix.diag++;

        const adicLista = Array.isArray(trabajo.adicionales?.lista) ? trabajo.adicionales.lista.filter(Boolean) : [];
        const diagAdi = String(trabajo.adicionales?.diagnostico_adicional || '').trim();
        const tieneAdic = adicLista.length > 0 || Boolean(diagAdi);
        if (tieneAdic) totalConAdicional++;

        const minsTrabajo = calcularMinutosTrabajoTaller(trabajo);
        if (minsTrabajo > 0) {
            sumaMinsGlobal += minsTrabajo;
            countMinsGlobal++;
        }

        let costoMo = 0;
        let tieneSabana = false;
        let descSabana = '';
        const factMant = Boolean(esMant && ordMatch);
        if (factMant && ordMatch.factura) {
            const sab = costosMoTallerMap.get(normFacTaller(ordMatch.factura));
            if (sab) {
                costoMo = sab.total || 0;
                descSabana = sab.desc || '';
                tieneSabana = true;
            }
        }
        if (factMant) {
            totalFactMant++;
            totalDestajo += costoMo;
        }

        const tec = String(trabajo.tecnico || 'Sin Asignar').trim().toUpperCase();
        if (!tecnicos[tec]) {
            tecnicos[tec] = { m: 0, md: 0, r: 0, d: 0, tot: 0, adic: 0, minsSum: 0, minsCnt: 0, factMant: 0, destajo: 0 };
        }
        const td = tecnicos[tec];
        if (esMantDiag) td.md++;
        else if (esMant) td.m++;
        else if (esRep) td.r++;
        else if (esDiag) td.d++;
        td.tot++;
        if (tieneAdic) td.adic++;
        if (minsTrabajo > 0) { td.minsSum += minsTrabajo; td.minsCnt++; }
        if (factMant) { td.factMant++; td.destajo += costoMo; }

        detalleLista.push({
            fechaDate: ordMatch?._fechaDate || fechaFinDate,
            fechaStr: fechaDmyTaller(ordMatch?._fechaDate || fechaFinDate),
            folio,
            orden: ordMatch?.orden || '',
            factura: ordMatch?.factura || '',
            placas: trabajo.Placas || ordMatch?.placas || 'S/P',
            vehiculo: trabajo.Vehiculo || ordMatch?.vehiculo || '—',
            modeloStd: normalizarModeloTaller(trabajo.Vehiculo || ordMatch?.vehiculo || ''),
            servicioKm: detectarServicioKmTaller(trabajo.Servicio || '', trabajo.categoria || '', descSabana),
            cliente: trabajo.Cliente || ordMatch?.cliente || '',
            tec,
            categoria: trabajo.categoria || '—',
            esMant, esRep, esDiag,
            adicionalesTxt: [...adicLista, ...(diagAdi ? [`Diag: ${diagAdi}`] : [])].join(' | '),
            minsTrabajo,
            facturado: Boolean(ordMatch),
            factMant,
            costoMo,
            tieneSabana,
            ts: tsFiltro
        });
    }

    window.datosTallerGrafica = mix;

    // Actualizar KPI cards
    if (document.getElementById('mix-total')) document.getElementById('mix-total').innerText = totalTrabajos;
    if (document.getElementById('mix-mant')) document.getElementById('mix-mant').innerText = mix.mant;
    if (document.getElementById('mix-rep')) document.getElementById('mix-rep').innerText = mix.rep;
    if (document.getElementById('mix-diag')) document.getElementById('mix-diag').innerText = mix.diag;
    const pctMant = totalTrabajos > 0 ? ((mix.mant / totalTrabajos) * 100).toFixed(0) : 0;
    if (document.getElementById('mix-mant-pct')) document.getElementById('mix-mant-pct').innerText = `${pctMant}% del mix`;
    const promGlobal = countMinsGlobal > 0 ? `${Math.round(sumaMinsGlobal / countMinsGlobal)} min` : 'Sin tiempos aún';
    if (document.getElementById('taller-tiempo-prom')) document.getElementById('taller-tiempo-prom').innerText = `Tiempo prom.: ${promGlobal}`;
    if (document.getElementById('taller-destajo-total')) document.getElementById('taller-destajo-total').innerText = window.mxnFormat.format(totalDestajo);
    if (document.getElementById('taller-destajo-sub')) document.getElementById('taller-destajo-sub').innerText = `${totalFactMant} facturados · ${totalConAdicional} con adicional`;
    const syncPill = document.getElementById('taller-sync-sabana-pill');
    if (syncPill) syncPill.innerText = `Sábana MO: ${costosMoTallerMap.size} facturas`;

    // Poblar selector de técnicos manteniendo selección actual
    const selTec = document.getElementById('taller-filtro-tec');
    const prevTec = selTec?.value || 'ALL';
    if (selTec) {
        const nombres = Object.keys(tecnicos).sort();
        selTec.innerHTML = `<option value="ALL">Todos los técnicos</option>` +
            nombres.map(n => `<option value="${window.escapeHTML(n)}" ${n === prevTec ? 'selected' : ''}>${window.escapeHTML(n)}</option>`).join('');
    }

    // Tabla 1: Productividad y Destajo por Técnico
    let htmlTec = `<table>
        <thead>
            <tr>
                <th style="text-align:left;">Técnico</th>
                <th>Mant</th>
                <th>Mant+Diag</th>
                <th>Rep</th>
                <th>Diag</th>
                <th>Total</th>
                <th>Adicionales</th>
                <th>Tiempo Prom.</th>
                <th>Mant. Fact.</th>
                <th>Destajo Est.</th>
            </tr>
        </thead>
        <tbody>`;

    const tKeys = Object.keys(tecnicos);
    if (tKeys.length === 0) {
        htmlTec += `<tr><td colspan="10" style="padding:18px; color:var(--texto-secundario);">Sin trabajos en este periodo.</td></tr>`;
    } else {
        let sumM = 0, sumMd = 0, sumR = 0, sumD = 0, sumTot = 0, sumAdic = 0, sumFact = 0, sumDest = 0;
        Object.entries(tecnicos)
            .sort((a, b) => b[1].tot - a[1].tot)
            .forEach(([t, d]) => {
                sumM += d.m; sumMd += d.md; sumR += d.r; sumD += d.d;
                sumTot += d.tot; sumAdic += d.adic; sumFact += d.factMant; sumDest += d.destajo;
                const tProm = d.minsCnt > 0 ? `${Math.round(d.minsSum / d.minsCnt)} min` : '—';
                htmlTec += `<tr>
                    <td style="text-align:left; font-weight:700;">${window.escapeHTML(t)}</td>
                    <td style="font-weight:600;">${d.m}</td>
                    <td style="color:var(--color-alerta); font-weight:600;">${d.md}</td>
                    <td style="color:var(--color-error); font-weight:600;">${d.r}</td>
                    <td style="color:var(--color-info); font-weight:600;">${d.d}</td>
                    <td style="font-weight:700; background:var(--fondo-pagina);">${d.tot}</td>
                    <td>${d.adic}</td>
                    <td>${tProm}</td>
                    <td style="font-weight:700; color:var(--color-ok);">${d.factMant}</td>
                    <td style="font-weight:700; color:var(--color-ok);">${window.mxnFormat.format(d.destajo)}</td>
                </tr>`;
            });
        htmlTec += `<tr class="row-total">
            <td style="text-align:left;">TOTAL EQUIPO</td>
            <td>${sumM}</td><td>${sumMd}</td><td>${sumR}</td><td>${sumD}</td>
            <td>${sumTot}</td><td>${sumAdic}</td><td>${promGlobal}</td>
            <td>${sumFact}</td><td>${window.mxnFormat.format(sumDest)}</td>
        </tr>`;
    }
    htmlTec += `</tbody></table>`;
    const contTec = document.getElementById('taller-tecnicos-container');
    if (contTec) contTec.innerHTML = htmlTec;

    // Tabla 2: Detalle de trabajos filtrable
    const filtroTec = selTec?.value || 'ALL';
    const filtroCat = document.getElementById('taller-filtro-cat')?.value || 'ALL';
    const query = (document.getElementById('taller-buscar')?.value || '').trim().toLowerCase();

    const detFiltrado = detalleLista
        .filter(it => {
            if (filtroTec !== 'ALL' && it.tec !== filtroTec) return false;
            if (filtroCat === 'MANT' && !it.esMant) return false;
            if (filtroCat === 'FACT' && !it.factMant) return false;
            if (filtroCat === 'REP' && !it.esRep) return false;
            if (filtroCat === 'DIAG' && !it.esDiag) return false;
            if (query) {
                const hay = [it.folio, it.orden, it.factura, it.placas, it.vehiculo, it.cliente, it.tec, it.categoria, it.adicionalesTxt].join(' ').toLowerCase();
                if (!hay.includes(query)) return false;
            }
            return true;
        })
        .sort((a, b) => b.ts - a.ts);

    let htmlDet = `<table>
        <thead>
            <tr>
                <th>Fecha</th>
                <th>Folio / Orden</th>
                <th>Placas</th>
                <th style="text-align:left;">Vehículo / Cliente</th>
                <th>Técnico</th>
                <th>Categoría</th>
                <th style="text-align:left;">Adicionales</th>
                <th>Duración</th>
                <th>Destajo MO Est.</th>
            </tr>
        </thead><tbody>`;

    if (detFiltrado.length === 0) {
        htmlDet += `<tr><td colspan="9" style="padding:18px; color:var(--texto-secundario);">Sin trabajos que coincidan con el filtro.</td></tr>`;
    } else {
        detFiltrado.forEach(it => {
            let celdaDestajo = '<span style="color:var(--texto-secundario); font-size:0.74rem;">Pend. facturar</span>';
            if (it.factMant) {
                celdaDestajo = it.tieneSabana
                    ? `<strong style="color:var(--color-ok);">${window.mxnFormat.format(it.costoMo)}</strong>`
                    : `<span style="color:var(--color-alerta); font-weight:600; font-size:0.74rem;">Fact. · Sin Sábana</span>`;
            } else if (!it.esMant) {
                celdaDestajo = `<span style="color:var(--texto-secundario); font-size:0.74rem;">${it.facturado ? 'Fact. (No Mant.)' : 'Informativo'}</span>`;
            }

            htmlDet += `<tr>
                <td>${window.escapeHTML(it.fechaStr)}</td>
                <td><strong>${window.escapeHTML(it.orden || it.folio)}</strong>${it.factura ? `<br><span style="font-size:0.71rem; color:var(--texto-secundario);">Fac: ${window.escapeHTML(it.factura)}</span>` : ''}</td>
                <td><strong>${window.escapeHTML(it.placas)}</strong></td>
                <td style="text-align:left;"><strong>${window.escapeHTML(it.vehiculo)}</strong><br><span style="font-size:0.72rem; color:var(--texto-secundario);">${window.escapeHTML(it.cliente)}</span></td>
                <td><strong>${window.escapeHTML(it.tec)}</strong></td>
                <td>${window.escapeHTML(it.categoria)}</td>
                <td style="text-align:left; font-size:0.76rem;">${window.escapeHTML(it.adicionalesTxt || 'Ninguno')}</td>
                <td>${it.minsTrabajo > 0 ? `${it.minsTrabajo} min` : '—'}</td>
                <td>${celdaDestajo}</td>
            </tr>`;
        });
    }
    htmlDet += `</tbody></table>`;
    const contDet = document.getElementById('taller-detalle-container');
    if (contDet) contDet.innerHTML = htmlDet;

    renderizarAnalisisTiemposTaller(detalleLista);

    if (typeof window.actualizarGraficas === 'function') window.actualizarGraficas();
};

function renderizarAnalisisTiemposTaller(lista) {
    const conTiempo = (lista || []).filter(it => it.minsTrabajo > 0);
    const tecs = Array.from(new Set(conTiempo.map(it => it.tec))).sort();

    // 1. Por Técnico y Categoría (Mant / Rep / Diag / Global / Min-Max)
    const pTec = document.getElementById('taller-tt-panel-tecnico');
    if (pTec) {
        if (conTiempo.length === 0) {
            pTec.innerHTML = `<div style="padding:18px; text-align:center; color:var(--texto-secundario);">Sin registros con horas de inicio y término en este periodo.</div>`;
        } else {
            const acc = {};
            conTiempo.forEach(it => {
                if (!acc[it.tec]) acc[it.tec] = { all: [], mant: [], rep: [], diag: [] };
                acc[it.tec].all.push(it.minsTrabajo);
                if (it.esMant) acc[it.tec].mant.push(it.minsTrabajo);
                if (it.esRep) acc[it.tec].rep.push(it.minsTrabajo);
                if (it.esDiag) acc[it.tec].diag.push(it.minsTrabajo);
            });
            const prom = (arr) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

            let html = `<table><thead><tr>
                <th style="text-align:left;">Técnico</th>
                <th>Mantenimiento (prom)</th>
                <th>Reparación (prom)</th>
                <th>Diagnóstico (prom)</th>
                <th>Promedio Global</th>
                <th>Mín / Máx</th>
                <th>Trabajos medidos</th>
            </tr></thead><tbody>`;

            tecs.forEach(t => {
                const a = acc[t];
                const minV = Math.min(...a.all);
                const maxV = Math.max(...a.all);
                html += `<tr>
                    <td style="text-align:left; font-weight:700;">${window.escapeHTML(t)}</td>
                    <td style="color:var(--color-ok); font-weight:700;">${formatearMinutos(prom(a.mant))}${a.mant.length ? ` <span style="font-size:0.7rem; color:var(--texto-secundario);">(${a.mant.length})</span>` : ''}</td>
                    <td>${formatearMinutos(prom(a.rep))}${a.rep.length ? ` <span style="font-size:0.7rem; color:var(--texto-secundario);">(${a.rep.length})</span>` : ''}</td>
                    <td>${formatearMinutos(prom(a.diag))}${a.diag.length ? ` <span style="font-size:0.7rem; color:var(--texto-secundario);">(${a.diag.length})</span>` : ''}</td>
                    <td style="font-weight:700; background:var(--fondo-pagina);">${formatearMinutos(prom(a.all))}</td>
                    <td style="font-size:0.76rem; color:var(--texto-secundario);">${formatearMinutos(minV)} / ${formatearMinutos(maxV)}</td>
                    <td>${a.all.length}</td>
                </tr>`;
            });
            html += `</tbody></table>`;
            pTec.innerHTML = html;
        }
    }

    // Helper matriz cruzada (fila = Servicio o Modelo, columnas = Técnicos)
    const construirMatriz = (items, keyFn, tituloCol, ordenFijo = null) => {
        if (!items.length) {
            return `<div style="padding:18px; text-align:center; color:var(--texto-secundario);">Sin datos de tiempo para esta vista en el periodo seleccionado.</div>`;
        }
        const tecsLocal = Array.from(new Set(items.map(it => it.tec))).sort();
        const grupos = {};
        items.forEach(it => {
            const k = keyFn(it);
            if (!grupos[k]) grupos[k] = { all: [], porTec: {} };
            grupos[k].all.push(it.minsTrabajo);
            if (!grupos[k].porTec[it.tec]) grupos[k].porTec[it.tec] = [];
            grupos[k].porTec[it.tec].push(it.minsTrabajo);
        });

        let keys = Object.keys(grupos);
        if (ordenFijo) {
            keys.sort((a, b) => {
                const ia = ordenFijo.indexOf(a), ib = ordenFijo.indexOf(b);
                if (ia !== -1 && ib !== -1) return ia - ib;
                if (ia !== -1) return -1;
                if (ib !== -1) return 1;
                return grupos[b].all.length - grupos[a].all.length;
            });
        } else {
            keys.sort((a, b) => grupos[b].all.length - grupos[a].all.length);
        }

        const prom = (arr) => arr && arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

        let html = `<table><thead><tr>
            <th style="text-align:left;">${tituloCol}</th>
            <th>Unid.</th>
            <th>Prom. Taller</th>
            ${tecsLocal.map(t => `<th>${window.escapeHTML(t)}</th>`).join('')}
        </tr></thead><tbody>`;

        keys.forEach(k => {
            const g = grupos[k];
            const promGlobal = prom(g.all);
            const celdasTec = tecsLocal.map(t => {
                const arr = g.porTec[t];
                if (!arr || !arr.length) return `<td style="color:var(--texto-secundario);">—</td>`;
                const p = prom(arr);
                const color = p <= promGlobal ? 'var(--color-ok)' : 'var(--color-alerta)';
                return `<td style="color:${color}; font-weight:700;">${formatearMinutos(p)} <span style="font-size:0.7rem; color:var(--texto-secundario); font-weight:500;">(${arr.length})</span></td>`;
            }).join('');
            html += `<tr>
                <td style="text-align:left; font-weight:700;">${window.escapeHTML(k)}</td>
                <td>${g.all.length}</td>
                <td style="font-weight:700; background:var(--fondo-pagina);">${formatearMinutos(promGlobal)}</td>
                ${celdasTec}
            </tr>`;
        });

        html += `</tbody></table>`;
        return html;
    };

    // 2. Por Servicio / Mantenimiento (10k..100k+, Rep, Diag)
    const pServ = document.getElementById('taller-tt-panel-servicio');
    if (pServ) {
        const ordenServ = ['Mant. 10k', 'Mant. 20k', 'Mant. 30k', 'Mant. 40k', 'Mant. 50k', 'Mant. 60k', 'Mant. 70k', 'Mant. 80k', 'Mant. 90k', 'Mant. 100k+', 'Mant. Otro', 'Reparación', 'Diagnóstico'];
        pServ.innerHTML = construirMatriz(conTiempo, it => it.servicioKm, 'Servicio / Kilometraje', ordenServ);
    }

    // 3. Por Carro / Modelo
    const pMod = document.getElementById('taller-tt-modelo-table');
    if (pMod) {
        const soloMant = document.getElementById('taller-modelo-solo-mant')?.checked !== false;
        const baseMod = soloMant ? conTiempo.filter(it => it.esMant) : conTiempo;
        pMod.innerHTML = construirMatriz(baseMod, it => it.modeloStd, 'Modelo de Vehículo');
    }
}
// #endregion

// #endregion

// #region 4. INICIALIZACIÓN Y EVENTOS GLOBALES
document.addEventListener("DOMContentLoaded", () => {
    const elMes = document.getElementById('select-mes');
    const elAnio = document.getElementById('select-anio');
    const inputDesde = document.getElementById('taller-fecha-desde');
    const inputHasta = document.getElementById('taller-fecha-hasta');

    const refrescarPeriodo = () => {
        window.escucharRefaccionesEnVivo();
        window.cargarAccesoriosEnVivo();
        window.establecerFechasDefaultTaller();
    };

    if (elMes) elMes.addEventListener('change', refrescarPeriodo);
    if (elAnio) elAnio.addEventListener('change', refrescarPeriodo);
    if (inputDesde) inputDesde.addEventListener('change', () => { actualizarBotonesRangoTaller('custom'); window.procesarDatosTaller(); });
    if (inputHasta) inputHasta.addEventListener('change', () => { actualizarBotonesRangoTaller('custom'); window.procesarDatosTaller(); });

    document.getElementById('btnTallerCorteActual')?.addEventListener('click', () => aplicarCorteSemanalTaller(0));
    document.getElementById('btnTallerCorteAnterior')?.addEventListener('click', () => aplicarCorteSemanalTaller(1));
    document.getElementById('btnTallerMesCompleto')?.addEventListener('click', () => window.establecerFechasDefaultTaller());
    document.getElementById('taller-filtro-tec')?.addEventListener('change', window.procesarDatosTaller);
    document.getElementById('taller-filtro-cat')?.addEventListener('change', window.procesarDatosTaller);
    document.getElementById('taller-buscar')?.addEventListener('input', window.procesarDatosTaller);
    document.getElementById('taller-modelo-solo-mant')?.addEventListener('change', window.procesarDatosTaller);

    document.getElementById('taller-tiempos-tabs')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-tt-tab]');
        if (!btn) return;
        const tab = btn.dataset.ttTab;
        document.querySelectorAll('[data-tt-tab]').forEach(b => b.classList.toggle('pildora-activa', b === btn));
        ['tecnico', 'servicio', 'modelo'].forEach(id => {
            document.getElementById(`taller-tt-panel-${id}`)?.classList.toggle('oculto', id !== tab);
        });
    });

    let timerTallerSync = null;
    let vistaTallerActivada = false;

    function actualizarMixRapidoDashboard() {
        const valDesde = document.getElementById('taller-fecha-desde')?.value;
        const valHasta = document.getElementById('taller-fecha-hasta')?.value;
        const timeDesde = valDesde ? new Date(valDesde + 'T00:00:00').getTime() : null;
        const timeHasta = valHasta ? new Date(valHasta + 'T23:59:59').getTime() : null;
        const mix = { mant: 0, rep: 0, diag: 0 };
        Object.values(window.datosTallerRaw || {}).forEach(trabajo => {
            if (!trabajo || !trabajo.categoria) return;
            const dFin = parseFechaTaller(trabajo.fecha_termino) || (trabajo.timestamp ? new Date(trabajo.timestamp) : null);
            const ts = dFin ? dFin.getTime() : (trabajo.timestamp || 0);
            if (timeDesde && ts < timeDesde) return;
            if (timeHasta && ts > timeHasta) return;
            const cat = String(trabajo.categoria).toLowerCase();
            if (cat.includes('mantenimiento')) mix.mant++;
            else if (cat.includes('reparaci')) mix.rep++;
            else if (cat.includes('diagn')) mix.diag++;
        });
        window.datosTallerGrafica = mix;
        if (typeof window.actualizarGraficas === 'function') window.actualizarGraficas();
    }

    const programarProcesarTaller = () => {
        if (!vistaTallerActivada && window.vistaAdminActual !== 'taller') {
            actualizarMixRapidoDashboard();
            return;
        }
        if (timerTallerSync) clearTimeout(timerTallerSync);
        timerTallerSync = setTimeout(() => window.procesarDatosTaller(), 45);
    };

    window.activarVistaTaller = function () {
        if (vistaTallerActivada) {
            programarProcesarTaller();
            return;
        }
        vistaTallerActivada = true;
        if (window.DataHub) {
            window.DataHub.subscribe('ordenes_facturadas_detalle', (val) => {
                rawOrdenesTaller = val || {};
                programarProcesarTaller();
            });
            window.DataHub.subscribe('historial_completado', (val) => {
                rawHistorialTaller = val || {};
                programarProcesarTaller();
            });
            window.DataHub.subscribe('citas_diarias', (val) => {
                rawCitasLiveTaller = val || {};
                programarProcesarTaller();
            });
            window.DataHub.subscribe('comisiones_app', ({ docs }) => {
                if (!docs) return;
                const mapa = new Map();
                const costosAcum = (docs.costos_mo_facturas && typeof docs.costos_mo_facturas === 'object')
                    ? docs.costos_mo_facturas
                    : null;
                if (costosAcum) {
                    Object.entries(costosAcum).forEach(([k, v]) => {
                        if (!v || typeof v !== 'object') return;
                        const kf = normFacTaller(v.factura || k);
                        if (!kf) return;
                        const mto = window.parseNumero(v.costo_mto);
                        const rep = window.parseNumero(v.costo_rep);
                        mapa.set(kf, { mto, rep, total: window.parseNumero(v.costo_total_mo) || (mto + rep), desc: v.descripcion_mto || '' });
                    });
                }
                Object.entries(docs).forEach(([id, d]) => {
                    if (id.startsWith('snap_crudo_') && Array.isArray(d)) {
                        extraerCostosMoDeSnapTaller(mapa, d);
                    }
                });
                costosMoTallerMap = mapa;
                programarProcesarTaller();
            });
        }
        programarProcesarTaller();
    };

    if (window.DataHub) {
        window.DataHub.subscribe('kpi_taller', (val) => {
            window.datosTallerRaw = val || {};
            programarProcesarTaller();
        });
    }

    document.getElementById('btnGuardarRefManual')?.addEventListener('click', () => window.guardarRefaccionesManual(false));
    document.getElementById('btnImportarRespaldoRef')?.addEventListener('click', () => window.importarRespaldoARefaccionesManual());
    document.querySelectorAll('.ref-man-inp').forEach(inp => {
        inp.addEventListener('input', () => {
            window.recalcularTablasRefaccionesManual();
            const stEl = document.getElementById('ref-manual-estado');
            if (stEl) stEl.innerText = 'Cambios sin guardar…';
        });
        inp.addEventListener('change', () => window.guardarRefaccionesManual(true));
    });

    setTimeout(refrescarPeriodo, 400);
});
// #endregion