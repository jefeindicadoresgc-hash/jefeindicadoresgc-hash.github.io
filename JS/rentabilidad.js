// #region 1. VARIABLES GLOBALES DE RENTABILIDAD Y ÓRDENES
window.objAnioPasado = {};
window.objFilaMemoria = {};
window.objOrdenesFacturadas = {};
window.curvaDiariaRentabilidad = {};
window.ordenesNormalesCount = 0;
window.ultimoExcelOrdenes = null;
let archivosCarpetaPendientes = [];
// #endregion

// #region 2. TELEMETRÍA DE ÓRDENES AL DÍA (FIREBASE EN VIVO)

// #region 2.1 TELEMETRÍA DE NOTAS Y EXCEL COMPARTIDO (R2: ONCE + EXCEL_META + POLLING 90s)
let telemetriaOrdenesIniciada = false;
let telemetriaPoller = null;
let ultimoExcelMetaToken = null;

window.refrescarTelemetriaOrdenes = async function (force = false) {
    if (!window.database) return;
    const statusEl = document.getElementById('sync-status');

    try {
        const [notasSnap, metaSnap] = await Promise.all([
            window.database.ref('notas').once('value'),
            window.database.ref('excel_meta').once('value').catch(() => null)
        ]);

        window.DB_NOTAS_COMPARTIDAS = notasSnap?.val() || {};

        const meta = metaSnap && typeof metaSnap.val === 'function' ? metaSnap.val() : null;
        const token = meta
            ? `${meta.fecha_subida || meta.timestamp || meta.ts || meta.hash || JSON.stringify(meta)}`
            : null;

        const debeDescargarExcel = force || window.ultimoExcelOrdenes === null || !token || token !== ultimoExcelMetaToken;
        if (debeDescargarExcel) {
            const excelSnap = await window.database.ref('excel_compartido').once('value');
            const datosEnNube = excelSnap?.val();
            if (datosEnNube && datosEnNube.datos_json) {
                const excelData = window.safeJSONParse(datosEnNube.datos_json, null);
                if (Array.isArray(excelData)) {
                    window.ultimoExcelOrdenes = excelData;
                    ultimoExcelMetaToken = token || `${datosEnNube.fecha_subida || datosEnNube.ts || 'loaded'}`;
                    if (statusEl) statusEl.innerText = `● En línea (Última carga: ${datosEnNube.fecha_subida || 'Reciente'})`;
                    window.analizarDatos(excelData);
                    return;
                } else if (statusEl) {
                    statusEl.innerText = "○ Formato de datos inválido en la nube.";
                }
            } else if (statusEl) {
                statusEl.innerText = "○ Esperando datos del equipo...";
            }
        }

        if (window.ultimoExcelOrdenes) {
            window.analizarDatos(window.ultimoExcelOrdenes);
        }
    } catch (err) {
        console.error("Error leyendo telemetría de órdenes:", err);
    }
};

window.activarTelemetriaOrdenes = function () {
    if (telemetriaOrdenesIniciada || !window.database) return;
    telemetriaOrdenesIniciada = true;

    if (window.HyundaiSync && typeof window.HyundaiSync.createPeriodicPoller === 'function') {
        telemetriaPoller = window.HyundaiSync.createPeriodicPoller({
            intervalMs: 90000,
            immediate: true,
            onTick: () => window.refrescarTelemetriaOrdenes(false)
        }).start();
    } else {
        window.refrescarTelemetriaOrdenes(true);
        let timerId = null;
        const arm = () => {
            if (timerId) clearInterval(timerId);
            if (document.visibilityState === 'hidden') return;
            timerId = setInterval(() => {
                if (document.visibilityState === 'hidden') {
                    clearInterval(timerId);
                    timerId = null;
                    return;
                }
                window.refrescarTelemetriaOrdenes(false);
            }, 90000);
            if (timerId && typeof timerId.unref === 'function') timerId.unref();
        };
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') {
                if (timerId) { clearInterval(timerId); timerId = null; }
            } else {
                arm();
                window.refrescarTelemetriaOrdenes(false);
            }
        });
        arm();
    }
};

document.addEventListener("DOMContentLoaded", () => {
    const programar = () => setTimeout(() => window.activarTelemetriaOrdenes(), 1600);
    if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(() => window.activarTelemetriaOrdenes(), { timeout: 1800 });
    } else {
        programar();
    }
});
// #endregion

// #region 2.2 ANÁLISIS Y RENDERIZADO DE TABLA ÓRDENES AL DÍA
window.analizarDatos = function (datos) {
    if (!Array.isArray(datos)) return;

    const secciones = {
        'S': { titulo: 'SEMINUEVOS', ordenes: 0, total: 0, countOk: 0, countWarn: 0, countAlert: 0, countBO: 0, moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0 },
        'A': { titulo: 'SINIESTROS', ordenes: 0, total: 0, countOk: 0, countWarn: 0, countAlert: 0, countBO: 0, moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0 },
        'N': { titulo: 'NORMALES', ordenes: 0, total: 0, countOk: 0, countWarn: 0, countAlert: 0, countBO: 0, moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0 },
        'V': { titulo: 'VENTAS', ordenes: 0, total: 0, countOk: 0, countWarn: 0, countAlert: 0, countBO: 0, moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0 },
        'I': { titulo: 'INTERNAS', ordenes: 0, total: 0, countOk: 0, countWarn: 0, countAlert: 0, countBO: 0, moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0 },
        'G': { titulo: 'GARANTÍAS', ordenes: 0, total: 0, countOk: 0, countWarn: 0, countAlert: 0, countBO: 0, moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0 }
    };

    const global = { total: 0, ok: 0, warn: 0, alert: 0, bo: 0, dinero: 0, dineroOk: 0, dineroWarn: 0, dineroAlert: 0, dineroBO: 0 };

    datos.forEach(fila => {
        if (!fila) return;
        const orden = String(fila['Orden'] || "").trim().toUpperCase();
        if (orden.length <= 1) return;
        const sec = secciones[orden.charAt(0)];
        if (!sec) return;

        const nota = (window.DB_NOTAS_COMPARTIDAS && window.DB_NOTAS_COMPARTIDAS[orden]) || {};
        const estatusFiltro = nota.comentario ? String(nota.comentario).trim().toUpperCase() : "";
        const dias = window.parseNumero(fila['Dias']);
        const importe = window.parseNumero(fila['Importe  S/iva '] ?? fila['Importe S/iva'] ?? 0);

        const esBO = (estatusFiltro === "BO");
        const semaforo = esBO ? 'bo' : (dias >= 30 ? 'rojo' : (dias >= 15 ? 'amarillo' : 'verde'));

        sec.ordenes++; sec.total += importe;
        global.total++; global.dinero += importe;

        if (semaforo === 'bo') { sec.countBO++; sec.moneyBO += importe; global.bo++; global.dineroBO += importe; }
        else if (semaforo === 'rojo') { sec.countAlert++; sec.moneyAlert += importe; global.alert++; global.dineroAlert += importe; }
        else if (semaforo === 'amarillo') { sec.countWarn++; sec.moneyWarn += importe; global.warn++; global.dineroWarn += importe; }
        else { sec.countOk++; sec.moneyOk += importe; global.ok++; global.dineroOk += importe; }
    });

    window.ordenesNormalesCount = secciones['N'].ordenes;
    if (typeof window.calcularRetencion === 'function') window.calcularRetencion();

    window.renderizarTablaTelemetria(secciones, global);
};

window.renderizarTablaTelemetria = function (secciones, global) {
    const cont = document.getElementById('tabla-resumen-container');
    if (!cont) return;

    let html = `<table>
        <thead>
            <tr>
                <th style="text-align:left;">Departamento</th>
                <th>&lt; 15 Días</th>
                <th>15-29 Días</th>
                <th>≥ 30 Días</th>
                <th>Back Order</th>
                <th>Total</th>
            </tr>
        </thead>
        <tbody>`;

    ['A', 'S', 'N', 'V', 'G', 'I'].forEach(k => {
        const sec = secciones[k];
        if (sec.ordenes > 0) {
            html += `<tr>
                <td style="text-align:left; font-weight:700;">${sec.titulo}</td>
                <td style="color:var(--color-ok); font-weight:700;">${sec.countOk}<br><span style="color:var(--texto-secundario); font-size:0.72rem; font-weight:500;">${window.mxnFormat.format(sec.moneyOk)}</span></td>
                <td style="color:var(--color-alerta); font-weight:700;">${sec.countWarn}<br><span style="color:var(--texto-secundario); font-size:0.72rem; font-weight:500;">${window.mxnFormat.format(sec.moneyWarn)}</span></td>
                <td style="color:var(--color-error); font-weight:700;">${sec.countAlert}<br><span style="color:var(--texto-secundario); font-size:0.72rem; font-weight:500;">${window.mxnFormat.format(sec.moneyAlert)}</span></td>
                <td style="color:var(--color-info); font-weight:700;">${sec.countBO}<br><span style="color:var(--texto-secundario); font-size:0.72rem; font-weight:500;">${window.mxnFormat.format(sec.moneyBO)}</span></td>
                <td style="font-weight:700;">${sec.ordenes}<br><span style="color:var(--texto-secundario); font-size:0.75rem; font-weight:500;">${window.mxnFormat.format(sec.total)}</span></td>
            </tr>`;
        }
    });

    html += `<tr class="row-total">
        <td style="text-align:left;">TOTAL AGENCIA</td>
        <td>${global.ok}</td>
        <td>${global.warn}</td>
        <td style="color:var(--color-error);">${global.alert}</td>
        <td style="color:var(--color-info);">${global.bo}</td>
        <td>${global.total}<br><span style="font-size:0.76rem; font-weight:600;">${window.mxnFormat.format(global.dinero)}</span></td>
    </tr></tbody></table>`;

    cont.innerHTML = html;
};
// #endregion

// #endregion

// #region 3. CARGA DE ARCHIVOS EXCEL (VENTAS Y ÓRDENES FACTURADAS)

// #region 3.1 REPORTE DE VENTAS
window.procesarExcelVentas = async function (event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (typeof XLSX === 'undefined') {
        window.mostrarToast("Cargando lector de Excel...");
        const ok = await window.asegurarLibreria?.('xlsx');
        if (!ok) return window.mostrarToast("No se pudo cargar la librería de Excel.");
    }
    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const jsonRows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: 0 });
            window.extraerDatosDeResumen(jsonRows);
        } catch (err) {
            console.error("Error leyendo Excel de ventas:", err);
            window.mostrarToast("No se pudo leer el archivo de ventas. Verifica el formato.");
        }
    };
    reader.readAsArrayBuffer(file);
};

window.extraerDatosDeResumen = function (rows) {
    let rowCabeceras = -1;
    for (let i = rows.length - 1; i >= 0; i--) {
        const filaTexto = (rows[i] || []).join(" ").toUpperCase();
        if (filaTexto.includes("NORMAL") && filaTexto.includes("TOTAL")) {
            rowCabeceras = i;
            break;
        }
    }

    if (rowCabeceras === -1 || !rows[rowCabeceras + 1] || !rows[rowCabeceras + 2]) {
        window.mostrarToast("No se encontró la sección de Totales al final del Excel.");
        return;
    }

    const headers = rows[rowCabeceras];
    const ventasRow = rows[rowCabeceras + 1];
    const costosRow = rows[rowCabeceras + 2];

    const buscarCol = (nombre) => headers.findIndex(c => String(c || "").toUpperCase().includes(nombre));
    const seccionesInfo = [
        { nombre: 'Aseguradoras', idx: buscarCol("ASEGURADORA") },
        { nombre: 'Garantías', idx: buscarCol("GARANTIA") },
        { nombre: 'Normal', idx: buscarCol("NORMAL") },
        { nombre: 'Previas', idx: buscarCol("PREVIA") },
        { nombre: 'Seminuevos', idx: buscarCol("SEMINUEVO") }
    ];

    let totalVentasC_IVA = 0;
    window.datosRentabilidad.items = [];

    seccionesInfo.forEach(sec => {
        if (sec.idx !== -1) {
            const ventaBruta = window.parseNumero(ventasRow[sec.idx]);
            const costo = window.parseNumero(costosRow[sec.idx]);
            totalVentasC_IVA += ventaBruta;
            const ventaSinIva = ventaBruta / 1.16;
            window.datosRentabilidad.items.push({
                nombre: sec.nombre,
                ventaBruta,
                costo,
                utilidad: (ventaSinIva - costo)
            });
        } else {
            window.datosRentabilidad.items.push({ nombre: sec.nombre, ventaBruta: 0, costo: 0, utilidad: 0 });
        }
    });

    window.datosRentabilidad.items.push({ nombre: 'Internas', ventaBruta: 0, costo: 0, utilidad: 0 });
    window.datosRentabilidad.totalGlobal = totalVentasC_IVA;
    window.registrarCorteDiarioRentabilidad();
    window.calcularRentabilidad();
    if (typeof window.sincronizarSiniestrosWilliamsLive === 'function') {
        window.sincronizarSiniestrosWilliamsLive('excel_ventas');
    }
    window.mostrarToast("Reporte de ventas procesado y corte del día registrado.");
};
// #endregion

// #region 3.2 ÓRDENES FACTURADAS (RESUMEN + DETALLE EN FIREBASE PARA PSFU)
function normalizarFechaOrdenExcel(val) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'number') {
        const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
        if (!isNaN(utc.getTime())) {
            const dd = String(utc.getUTCDate()).padStart(2, '0');
            const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
            const yy = utc.getUTCFullYear();
            return `${dd}/${mm}/${yy}`;
        }
    }
    const str = String(val).trim();
    const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (m) {
        const y = m[3].length === 2 ? `20${m[3]}` : m[3];
        return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${y}`;
    }
    return str;
}

window.guardarDetalleOrdenesFacturadasFirebase = function (jsonRows) {
    if (!window.appPython || !Array.isArray(jsonRows) || jsonRows.length < 2) return 0;

    // Detectar índices de columnas de ordenes.xls (NO. ORDEN, Factura, CLIENTE, ASESOR, Dias, STATUS, AUTO, MODELO, PLACAS, No. SERIE, CONO, FECHA, Hora, Importe)
    let headerIdx = -1;
    for (let i = 0; i < Math.min(10, jsonRows.length); i++) {
        const rowTxt = (jsonRows[i] || []).map(c => String(c || '').toUpperCase().trim());
        if (rowTxt.some(c => c.includes('ORDEN')) && rowTxt.some(c => c.includes('FACTURA'))) {
            headerIdx = i;
            break;
        }
    }
    if (headerIdx === -1) return 0;

    const ordenesPorMes = {};
    let totalGuardadas = 0;

    for (let i = headerIdx + 1; i < jsonRows.length; i++) {
        const fila = jsonRows[i] || [];
        const ordenRaw = String(fila[0] || '').trim().toUpperCase();
        if (!ordenRaw || ordenRaw.length < 4) continue;
        if (!/^[NGAVSI]\d+/.test(ordenRaw)) continue;

        const facturaRaw = String(fila[1] || '').trim().toUpperCase();
        const cliente = String(fila[2] || '').trim();
        const asesor = String(fila[3] || '').trim();
        const dias = window.parseNumero(fila[4]);
        const status = String(fila[5] || '').trim().toUpperCase();
        const auto = String(fila[6] || '').trim();
        const modelo = String(fila[7] || '').trim();
        const placas = String(fila[8] || '').trim().toUpperCase();
        const vin = String(fila[9] || '').trim().toUpperCase();
        const fecha = normalizarFechaOrdenExcel(fila[11]);
        const hora = String(fila[12] || '').trim();
        const importe = window.parseNumero(fila[13]);

        // Determinar clave YYYY_MM desde la fecha de facturación (o selector activo de main)
        let claveMes = `${document.getElementById('select-anio')?.value || new Date().getFullYear()}_${document.getElementById('select-mes')?.value || String(new Date().getMonth() + 1).padStart(2, '0')}`;
        const pFecha = fecha.split('/');
        if (pFecha.length === 3 && pFecha[2].length === 4) {
            claveMes = `${pFecha[2]}_${pFecha[1].padStart(2, '0')}`;
        }

        if (!ordenesPorMes[claveMes]) ordenesPorMes[claveMes] = {};
        const keyFirebase = ordenRaw.replace(/[.#$\[\]\/]/g, '_');

        ordenesPorMes[claveMes][keyFirebase] = {
            orden: ordenRaw,
            tipo: ordenRaw.charAt(0),
            factura: facturaRaw,
            cliente,
            asesor,
            dias,
            status,
            vehiculo: auto,
            anio: modelo,
            placas,
            vin,
            fecha,
            hora,
            importe
        };
        totalGuardadas++;
    }

    const ahoraStr = new Date().toLocaleString('es-MX');
    Object.entries(ordenesPorMes).forEach(([claveMes, mapaOrdenes]) => {
        const lista = Object.values(mapaOrdenes);
        const totalNormales = lista.filter(o => o.tipo === 'N').length;
        window.appPython.database().ref(`ordenes_facturadas_detalle/${claveMes}`).set({
            claveMes,
            ultima_act: ahoraStr,
            ts: Date.now(),
            total_ordenes: lista.length,
            total_normales: totalNormales,
            ordenes: mapaOrdenes
        }).then(() => {
            if (typeof window.sincronizarCitasEfectivasCRM === 'function') {
                window.sincronizarCitasEfectivasCRM(claveMes, 'ordenes_facturadas');
            }
        }).catch(err => console.error('Error publicando ordenes_facturadas_detalle:', err));
    });

    return totalGuardadas;
};

// #region 3.2.1 SINCRONIZACIÓN AUTOMÁTICA MISMO MES: MAIN (ÓRDENES + SÁBANA) → CRM (CITAS EFECTIVAS)
const _crmSyncEnCurso = new Set();

function normFolioFacturaCRM(raw) {
    return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

function parseFechaCRM(val) {
    if (!val && val !== 0) return null;
    if (val instanceof Date && !isNaN(val.getTime())) {
        return new Date(val.getFullYear(), val.getMonth(), val.getDate());
    }
    if (typeof val === 'number') {
        const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
        if (!isNaN(utc.getTime())) {
            return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
        }
        return null;
    }
    const str = String(val).trim();
    if (!str || str === 'Sin Fecha' || str === 'N/D') return null;
    const mDMY = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (mDMY) {
        const y = mDMY[3].length === 2 ? parseInt(`20${mDMY[3]}`, 10) : parseInt(mDMY[3], 10);
        const d = new Date(y, parseInt(mDMY[2], 10) - 1, parseInt(mDMY[1], 10));
        return isNaN(d.getTime()) ? null : d;
    }
    const mISO = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mISO) {
        const d = new Date(parseInt(mISO[1], 10), parseInt(mISO[2], 10) - 1, parseInt(mISO[3], 10));
        return isNaN(d.getTime()) ? null : d;
    }
    return null;
}

function formatFechaDDMMYYYY_CRM(d) {
    if (!d || isNaN(d.getTime())) return '';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function formatLogTimestampCRM(d) {
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

window.sincronizarCitasEfectivasCRM = async function (claveMes, origen = '') {
    if (!claveMes || !/^\d{4}_\d{2}$/.test(claveMes)) return { ok: false, motivo: 'clave_invalida' };
    if (!window.appPython || !window.dbFirestoreCRM || typeof firebase === 'undefined') {
        return { ok: false, motivo: 'sin_conexion' };
    }
    if (_crmSyncEnCurso.has(claveMes)) return { ok: false, motivo: 'en_curso' };

    _crmSyncEnCurso.add(claveMes);
    try {
        const rtdb = window.appPython.database();
        const [snapOrd, snapSab] = await Promise.all([
            rtdb.ref(`ordenes_facturadas_detalle/${claveMes}`).once('value'),
            rtdb.ref(`sabana_mantenimientos_mes/${claveMes}`).once('value')
        ]);

        const valOrd = snapOrd.val();
        const valSab = snapSab.val();
        const ordenesObj = valOrd && valOrd.ordenes ? valOrd.ordenes : null;
        const asesoresObj = valSab && valSab.asesores ? valSab.asesores : null;

        if (!ordenesObj || !asesoresObj) {
            console.info(`[CRM Auto-Sync ${claveMes}] Esperando par del mismo mes (${!ordenesObj ? 'falta Órdenes Facturadas' : 'falta Sábana de Asesores'}).`);
            return { ok: false, motivo: 'falta_par', claveMes };
        }

        // 1. Mapa Factura → { vin, fechaFac, factura, orden } SOLO del mismo mes (claveMes)
        const mapFacturaData = {};
        Object.values(ordenesObj).forEach(ord => {
            if (!ord) return;
            const factura = normFolioFacturaCRM(ord.factura);
            const orden = String(ord.orden || '').trim();
            const vin = String(ord.vin || '').trim().toUpperCase();
            const fechaFac = ord.fecha || '';
            if (factura && vin) {
                const info = { vin, fechaFac, factura, orden };
                mapFacturaData[factura] = info;
                const sinCeros = factura.replace(/^0+/, '');
                if (sinCeros && !mapFacturaData[sinCeros]) mapFacturaData[sinCeros] = info;
            }
        });

        // 2. Cruce Sábana de Asesores (MO DE MANTENIMIENTO) del MISMO MES → VIN
        const mapVinToServicio = {};
        Object.values(asesoresObj).forEach(bloqueAsesor => {
            const filas = Array.isArray(bloqueAsesor?.filas) ? bloqueAsesor.filas : [];
            filas.forEach(row => {
                const factura = normFolioFacturaCRM(row.factura);
                const clasif = String(row.clasificacion || '').trim().toUpperCase();
                const desc = String(row.descripcion || '').trim();
                if (!factura || !clasif.includes('MO DE MANTENIMIENTO')) return;

                const facData = mapFacturaData[factura] || mapFacturaData[factura.replace(/^0+/, '')];
                if (!facData || !facData.vin) return;

                const fechaActualObj = parseFechaCRM(facData.fechaFac);
                if (!mapVinToServicio[facData.vin]) {
                    mapVinToServicio[facData.vin] = {
                        descripciones: [],
                        fecha_factura: facData.fechaFac,
                        fechaObj: fechaActualObj,
                        factura: facData.factura || factura,
                        orden: facData.orden || ''
                    };
                } else if (fechaActualObj && (!mapVinToServicio[facData.vin].fechaObj || fechaActualObj > mapVinToServicio[facData.vin].fechaObj)) {
                    mapVinToServicio[facData.vin].fecha_factura = facData.fechaFac;
                    mapVinToServicio[facData.vin].fechaObj = fechaActualObj;
                    mapVinToServicio[facData.vin].factura = facData.factura || factura;
                    mapVinToServicio[facData.vin].orden = facData.orden || mapVinToServicio[facData.vin].orden;
                }
                if (desc) mapVinToServicio[facData.vin].descripciones.push(desc);
            });
        });

        const totalVinsCruzados = Object.keys(mapVinToServicio).length;
        if (totalVinsCruzados === 0) {
            console.info(`[CRM Auto-Sync ${claveMes}] Sin facturas de MO DE MANTENIMIENTO cruzadas con VIN.`);
            return { ok: true, actualizados: 0, claveMes };
        }

        // 3. Consultar clientes elegibles en CRM Firestore (ventana del mes + Inactivos + Citados Pendientes)
        const [anioNum, mesNum] = claveMes.split('_').map(Number);
        const mesTrabajo = `${anioNum}-${String(mesNum).padStart(2, '0')}`;
        const ventanaMeses = [];
        for (let offset = -1; offset <= 2; offset++) {
            const d = new Date(anioNum, mesNum - 1 + offset, 1);
            ventanaMeses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        }

        const colClientes = window.dbFirestoreCRM.collection('clientes');
        const [snapVentana, snapInactivos, snapCitados] = await Promise.all([
            colClientes.where('mes_anio', 'in', ventanaMeses).get(),
            colClientes.where('tab_type', '==', 'inactivos').get(),
            colClientes.where('agendo', '==', 'SI').get()
        ]);

        const clientesMap = new Map();
        [snapVentana, snapInactivos, snapCitados].forEach(snap => {
            snap.forEach(docSnap => {
                if (!clientesMap.has(docSnap.id)) {
                    clientesMap.set(docSnap.id, { firebaseId: docSnap.id, ...docSnap.data() });
                }
            });
        });

        // 4. Evaluar reglas exactas de CRM (misma lógica que activosLogic.markEffectiveAppointments)
        const ops = [];
        const resumen = { activos: 0, primer: 0, rezagados: 0, inactivos: 0, citados: 0 };
        const ahora = new Date();
        const fechaLog = formatLogTimestampCRM(ahora);

        clientesMap.forEach(client => {
            if (!client || client.tab_type === 'papelera') return;
            if (client.contactado === 'CITA_EFECTIVA' || (client.contactado === 'PROACTIVO_CONFIRMADO' && client.factura_efectiva && client.servicio_realizado)) return;

            const dbVin = String(client.vin || '').trim().toUpperCase();
            if (!dbVin || dbVin === 'N/D') return;
            const dataServicio = mapVinToServicio[dbVin];
            if (!dataServicio || !dataServicio.descripciones.length) return;

            let maxKms = -1;
            let mejorServicio = 'Mantenimiento Confirmado';
            dataServicio.descripciones.forEach(desc => {
                const match = desc.match(/([\d,]+)\s*KMS/i);
                if (match) {
                    const kmsNumber = parseInt(match[1].replace(/,/g, ''), 10);
                    if (kmsNumber > maxKms) {
                        maxKms = kmsNumber;
                        mejorServicio = desc;
                    }
                } else if (maxKms === -1) {
                    mejorServicio = desc;
                }
            });

            const fechaFactura = dataServicio.fechaObj || parseFechaCRM(dataServicio.fecha_factura);
            const fechaProxServicio = parseFechaCRM(client.proximo_servicio);
            const esRezagado = Boolean(client.es_rezagado || client.contactado === 'DEMORADO');
            const esInactivo = client.tab_type === 'inactivos';
            const yaEstabaCitado = client.agendo === 'SI';

            let estatusFinal = 'CITA_EFECTIVA';
            if (!yaEstabaCitado && !esRezagado && !esInactivo && fechaFactura && fechaProxServicio) {
                const fechaCorte45 = new Date(
                    fechaProxServicio.getFullYear(),
                    fechaProxServicio.getMonth(),
                    fechaProxServicio.getDate() - 45
                );
                if (fechaFactura < fechaCorte45) {
                    estatusFinal = 'PROACTIVO_CONFIRMADO';
                }
            }

            const fechaPrint = fechaFactura
                ? formatFechaDDMMYYYY_CRM(fechaFactura)
                : String(dataServicio.fecha_factura || '').trim();
            const pasoFinal = esInactivo ? 8 : (esRezagado ? 3 : 7);
            const facTxt = dataServicio.factura ? ` · Fac. ${dataServicio.factura}` : '';
            const logMsg = `${fechaLog} | ${estatusFinal} CONFIRMADA POR TALLER (${fechaPrint}${facTxt}): ${mejorServicio}.`;

            const updateData = {
                servicio_realizado: mejorServicio,
                fecha_factura_efectiva: fechaPrint,
                contactado: estatusFinal,
                agendo: (estatusFinal === 'CITA_EFECTIVA' || estatusFinal === 'PROACTIVO_CONFIRMADO') ? 'SI' : (client.agendo || 'NO'),
                paso_actual: pasoFinal,
                motivo_pausa: '',
                llamadas: firebase.firestore.FieldValue.arrayUnion(logMsg)
            };
            if (dataServicio.factura) updateData.factura_efectiva = dataServicio.factura;

            if (estatusFinal === 'PROACTIVO' || estatusFinal === 'PROACTIVO_CONFIRMADO') {
                updateData.servicio_proactivo = 'Proactivo';
                updateData.fecha_proactivo = fechaPrint;
                if (dataServicio.factura) updateData.factura_proactivo = dataServicio.factura;
                if (dataServicio.orden) updateData.orden_proactivo = dataServicio.orden;
            } else if (estatusFinal === 'CITA_EFECTIVA' && Boolean(client.servicio_proactivo || client.orden_proactivo || client.factura_proactivo)) {
                updateData.servicio_proactivo = null;
                updateData.orden_proactivo = null;
                updateData.factura_proactivo = null;
                updateData.fecha_proactivo = null;
                updateData.asesor_proactivo = null;
            }

            ops.push({ id: client.firebaseId, data: updateData });

            const seccion = esInactivo ? 'inactivos' : (esRezagado ? 'rezagados' : (client.tab_type === 'primer' ? 'primer' : 'activos'));
            if (resumen[seccion] !== undefined) resumen[seccion]++;
            if (yaEstabaCitado) resumen.citados++;
        });

        // 5. Commit en lotes de hasta 400 escrituras hacia Firestore del CRM
        if (ops.length > 0) {
            const CHUNK = 400;
            for (let i = 0; i < ops.length; i += CHUNK) {
                const batch = window.dbFirestoreCRM.batch();
                ops.slice(i, i + CHUNK).forEach(op => {
                    batch.update(colClientes.doc(op.id), op.data);
                });
                await batch.commit();
            }

            // Registrar traza ligera de sincronización
            rtdb.ref(`crm_sync_log/${claveMes}`).set({
                claveMes,
                mesTrabajo,
                origen,
                ultima_sync: ahora.toLocaleString('es-MX'),
                ts: Date.now(),
                total_vins_cruzados: totalVinsCruzados,
                total_actualizados: ops.length,
                resumen
            }).catch(() => {});

            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast(`✅ CRM (${mesTrabajo}): ${ops.length} cita(s) efectiva(s) confirmadas automáticamente (${resumen.citados} citados).`);
            }
            console.info(`[CRM Auto-Sync ${claveMes}] ${ops.length} registros actualizados automáticamente en CRM.`, resumen);
        } else {
            console.info(`[CRM Auto-Sync ${claveMes}] Cruce completado (${totalVinsCruzados} VINs), sin citas nuevas pendientes por confirmar.`);
        }

        return { ok: true, actualizados: ops.length, claveMes, resumen };
    } catch (err) {
        console.error(`[CRM Auto-Sync ${claveMes}] Error:`, err);
        return { ok: false, error: err.message, claveMes };
    } finally {
        _crmSyncEnCurso.delete(claveMes);
    }
};
// #endregion

window.extraerOrdenesFacturadasDesdeRows = function (jsonRows, mostrarAviso = true) {
    const conteo = { 'Aseguradoras': 0, 'Garantías': 0, 'Normal': 0, 'Previas': 0, 'Seminuevos': 0, 'Internas': 0 };
    for (let i = jsonRows.length - 1; i >= 0; i--) {
        const fila = jsonRows[i] || [];
        const col0 = String(fila[0] || "").toUpperCase();
        const val = Math.round(window.parseNumero(fila[1]) || window.parseNumero(fila[2]) || window.parseNumero(fila[3]));
        if (col0.includes("ASEGURADORA")) conteo['Aseguradoras'] = val;
        else if (col0.includes("GARANTIA") || col0.includes("GARANTÍA")) conteo['Garantías'] = val;
        else if (col0.includes("NORMAL")) conteo['Normal'] = val;
        else if (col0.includes("PREVIA")) conteo['Previas'] = val;
        else if (col0.includes("SEMINUEVO")) conteo['Seminuevos'] = val;
        else if (col0.includes("INTERNA")) conteo['Internas'] = val;
    }
    window.objOrdenesFacturadas = conteo;
    const totalDetalle = window.guardarDetalleOrdenesFacturadasFirebase(jsonRows);
    window.calcularRentabilidad();
    if (typeof window.sincronizarSiniestrosWilliamsLive === 'function') {
        window.sincronizarSiniestrosWilliamsLive('excel_ordenes');
    }

    if (typeof window.calcularRetencion === 'function') window.calcularRetencion();
    if (mostrarAviso) {
        window.mostrarToast(totalDetalle > 0
            ? `Órdenes facturadas cargadas (${totalDetalle} sincronizadas con PSFU).`
            : "Órdenes facturadas cargadas.");
    }
};

window.procesarExcelOrdenesFacturadas = async function (event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (typeof XLSX === 'undefined') {
        window.mostrarToast("Cargando lector de Excel...");
        const ok = await window.asegurarLibreria?.('xlsx');
        if (!ok) return window.mostrarToast("No se pudo cargar la librería de Excel.");
    }
    const reader = new FileReader();
    reader.onload = function (e) {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            const jsonRows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1 });
            window.extraerOrdenesFacturadasDesdeRows(jsonRows, true);
        } catch (err) {
            console.error("Error leyendo órdenes facturadas:", err);
            window.mostrarToast("No se pudo leer el archivo de órdenes facturadas.");
        }
    };
    reader.readAsArrayBuffer(file);
};
// #endregion

// #region 3.3 CARGA INTELIGENTE DE CARPETA (DETECCIÓN AUTOMÁTICA DE EXCEL)
function detectarTipoExcelRentabilidad(nombreArchivo, rows) {
    if (!Array.isArray(rows) || rows.length === 0) return 'ignorar';

    // 1. Verificar firma de Reporte de Ventas (cabecera con NORMAL + TOTAL y 2 filas debajo)
    for (let i = rows.length - 1; i >= 0; i--) {
        const filaTexto = (rows[i] || []).join(" ").toUpperCase();
        if (filaTexto.includes("NORMAL") && filaTexto.includes("TOTAL") && rows[i + 1] && rows[i + 2]) {
            const headers = rows[i].map(c => String(c || '').toUpperCase());
            const tieneSecciones = headers.some(c => c.includes('ASEGURADORA') || c.includes('GARANTIA') || c.includes('PREVIA'));
            if (tieneSecciones) return 'ventas';
        }
    }

    // 2. Verificar firma de Órdenes Facturadas (secciones en col 0 + conteos numéricos en cols 1..3)
    let coincidenciasOrdenes = 0;
    for (let i = rows.length - 1; i >= 0; i--) {
        const fila = rows[i] || [];
        const col0 = String(fila[0] || '').toUpperCase();
        const tieneNum = (window.parseNumero(fila[1]) || window.parseNumero(fila[2]) || window.parseNumero(fila[3])) > 0;
        if (tieneNum && (col0.includes('NORMAL') || col0.includes('GARANTIA') || col0.includes('GARANTÍA') || col0.includes('ASEGURADORA') || col0.includes('SEMINUEVO') || col0.includes('PREVIA'))) {
            coincidenciasOrdenes++;
        }
    }
    if (coincidenciasOrdenes >= 2) return 'ordenes';

    // 3. Respaldo por nombre de archivo
    const nom = String(nombreArchivo || '').toLowerCase();
    if (nom.includes('venta') || nom.includes('rentab')) return 'ventas';
    if (nom.includes('orden') || nom.includes('factur')) return 'ordenes';

    return 'ignorar';
}

function leerExcelComoRows(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { header: 1, defval: 0 });
                resolve({ ok: true, rows });
            } catch (err) {
                resolve({ ok: false, rows: [] });
            }
        };
        reader.onerror = () => resolve({ ok: false, rows: [] });
        reader.readAsArrayBuffer(file);
    });
}

window.procesarCarpetaRentabilidad = async function (event) {
    const files = Array.from(event.target.files || []).filter(f => {
        const name = f.name || '';
        if (name.startsWith('~$')) return false;
        return /\.(xlsx|xls|csv)$/i.test(name);
    });
    event.target.value = '';

    if (files.length === 0) {
        window.mostrarToast("No se encontraron archivos Excel (.xls, .xlsx, .csv) en la carpeta.");
        return;
    }

    if (typeof XLSX === 'undefined') {
        window.mostrarToast("Cargando lector de Excel...");
        const ok = await window.asegurarLibreria?.('xlsx');
        if (!ok) return window.mostrarToast("No se pudo cargar la librería de Excel.");
    }

    window.mostrarToast(`Analizando ${files.length} archivo(s) de la carpeta...`);

    const resultados = await Promise.all(files.map(async (file) => {
        const parsed = await leerExcelComoRows(file);
        const tipo = parsed.ok ? detectarTipoExcelRentabilidad(file.name, parsed.rows) : 'ignorar';
        return {
            nombre: file.name,
            ruta: file.webkitRelativePath || file.name,
            rows: parsed.rows,
            ok: parsed.ok,
            tipoDetectado: tipo,
            tipoSeleccionado: tipo
        };
    }));

    // Evitar duplicados auto-asignados: dejar solo el primero detectado por tipo
    const usados = new Set();
    resultados.forEach(item => {
        if (item.tipoSeleccionado !== 'ignorar') {
            if (usados.has(item.tipoSeleccionado)) item.tipoSeleccionado = 'ignorar';
            else usados.add(item.tipoSeleccionado);
        }
    });

    archivosCarpetaPendientes = resultados;
    renderizarModalCarpeta();
};

function renderizarModalCarpeta() {
    const cont = document.getElementById('carpeta-modal-lista');
    const sub = document.getElementById('carpeta-modal-sub');
    const modal = document.getElementById('carpeta-modal');
    if (!cont || !modal) return;

    const detectados = archivosCarpetaPendientes.filter(a => a.tipoSeleccionado !== 'ignorar').length;
    if (sub) sub.innerText = `${archivosCarpetaPendientes.length} Excel encontrado(s) · ${detectados} detectado(s) automáticamente`;

    cont.innerHTML = archivosCarpetaPendientes.map((item, idx) => {
        const badgeAuto = item.tipoDetectado !== 'ignorar'
            ? `<span class="badge-tipo badge-reagendado">Auto-detectado</span>`
            : `<span class="badge-tipo badge-cita">Sin asignar</span>`;

        return `<div class="carpeta-archivo-row">
            <div class="carpeta-archivo-info">
                <div class="carpeta-archivo-nombre" title="${window.escapeHTML(item.ruta)}">${window.escapeHTML(item.nombre)}</div>
                <div class="carpeta-archivo-meta">${badgeAuto} ${item.ok ? `${item.rows.length} filas` : 'Error de lectura'}</div>
            </div>
            <select class="admin-select" data-carpeta-idx="${idx}" aria-label="Tipo de reporte">
                <option value="ignorar" ${item.tipoSeleccionado === 'ignorar' ? 'selected' : ''}>Ignorar</option>
                <option value="ventas" ${item.tipoSeleccionado === 'ventas' ? 'selected' : ''}>Reporte de Ventas</option>
                <option value="ordenes" ${item.tipoSeleccionado === 'ordenes' ? 'selected' : ''}>Órdenes Facturadas</option>
            </select>
        </div>`;
    }).join('');

    cont.querySelectorAll('select[data-carpeta-idx]').forEach(sel => {
        sel.addEventListener('change', (e) => {
            const i = parseInt(e.target.dataset.carpetaIdx, 10);
            if (!isNaN(i) && archivosCarpetaPendientes[i]) {
                archivosCarpetaPendientes[i].tipoSeleccionado = e.target.value;
            }
        });
    });

    modal.style.display = 'flex';
}

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('btnConfirmarCargaCarpeta')?.addEventListener('click', () => {
        const archivoVentas = archivosCarpetaPendientes.find(a => a.tipoSeleccionado === 'ventas' && a.ok);
        const archivoOrdenes = archivosCarpetaPendientes.find(a => a.tipoSeleccionado === 'ordenes' && a.ok);

        if (!archivoVentas && !archivoOrdenes) {
            window.mostrarToast("Selecciona al menos un archivo como Reporte de Ventas u Órdenes Facturadas.");
            return;
        }

        const cargados = [];
        if (archivoVentas) {
            window.extraerDatosDeResumen(archivoVentas.rows);
            cargados.push('Reporte de Ventas');
        }
        if (archivoOrdenes) {
            window.extraerOrdenesFacturadasDesdeRows(archivoOrdenes.rows, false);
            cargados.push('Órdenes Facturadas');
        }

        const modal = document.getElementById('carpeta-modal');
        if (modal) modal.style.display = 'none';
        window.mostrarToast(`Cargado desde carpeta: ${cargados.join(' y ')}.`);
    });
});
// #endregion

// #region 3.4 REGISTRO DE CORTES DIARIOS REALES (LOCAL + MISMO SNAPSHOT FIRESTORE)
window.registrarCorteDiarioRentabilidad = function (diaForzado = null) {
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    const hoy = new Date();
    const mesHoy = String(hoy.getMonth() + 1).padStart(2, '0');
    const anioHoy = String(hoy.getFullYear());

    if (!window.curvaDiariaRentabilidad || Object.keys(window.curvaDiariaRentabilidad).length === 0) {
        window.curvaDiariaRentabilidad = window.safeJSONParse(localStorage.getItem(`curvaRent_${anio}_${mes}`), {});
    }

    let diaClave = diaForzado;
    if (!diaClave) {
        if (mes === mesHoy && anio === anioHoy) {
            diaClave = String(hoy.getDate()).padStart(2, '0');
        } else {
            const ultimoDia = new Date(parseInt(anio, 10), parseInt(mes, 10), 0).getDate();
            diaClave = String(ultimoDia).padStart(2, '0');
        }
    }

    const divisiones = {};
    let totalVenta = 0;
    (window.datosRentabilidad?.items || []).forEach(item => {
        const vSinIva = window.parseNumero(item.ventaBruta) / 1.16;
        divisiones[item.nombre] = Math.round(vSinIva);
        totalVenta += vSinIva;
    });

    if (totalVenta > 0 || Object.keys(divisiones).length > 0) {
        window.curvaDiariaRentabilidad[diaClave] = {
            totalVenta: Math.round(totalVenta),
            divisiones
        };
        localStorage.setItem(`curvaRent_${anio}_${mes}`, JSON.stringify(window.curvaDiariaRentabilidad));
    }
};
// #endregion

// #endregion

// #region 4. CÁLCULO DE RENTABILIDAD, RITMO Y ACTUALIZACIÓN DE KPIS
const fmtObjetivoEntero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });

window.actualizarObjetivoMensualManual = function (valor) {
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    localStorage.setItem(`objetivo_${anio}_${mes}`, window.parseNumero(valor));
    window.calcularRentabilidad();
};

window.actualizarObjFila = function (el) {
    const seccion = el.getAttribute('data-seccion');
    window.objFilaMemoria[seccion] = window.parseNumero(el.value);

    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    localStorage.setItem(`objFila_${anio}_${mes}`, JSON.stringify(window.objFilaMemoria));
    window.calcularRentabilidad();
    if (String(seccion || '').toUpperCase().includes('ASEGURADORA') && typeof window.sincronizarSiniestrosWilliamsLive === 'function') {
        window.sincronizarSiniestrosWilliamsLive('objetivo');
    }
};

// #region 3.5 SINCRONIZACIÓN EN VIVO DE SINIESTROS (ASEGURADORAS) PARA WILLIAMS (PREPIKING)
const NOMBRES_MESES_SINIESTROS = {
    '01': 'Enero', '02': 'Febrero', '03': 'Marzo', '04': 'Abril',
    '05': 'Mayo', '06': 'Junio', '07': 'Julio', '08': 'Agosto',
    '09': 'Septiembre', '10': 'Octubre', '11': 'Noviembre', '12': 'Diciembre'
};
let timerSyncSiniestros = null;

window.sincronizarSiniestrosWilliamsLive = function (origen = 'main') {
    if (!window.database) return;

    const ejecutar = () => {
        const selectMes = document.getElementById('select-mes');
        const mes = String(selectMes?.value || String(new Date().getMonth() + 1).padStart(2, '0')).padStart(2, '0');
        const anio = String(document.getElementById('select-anio')?.value || new Date().getFullYear());
        const claveMes = `${anio}_${mes}`;

        const items = Array.isArray(window.datosRentabilidad?.items) ? window.datosRentabilidad.items : [];
        const itemAseg = items.find(it => String(it?.nombre || '').toUpperCase().includes('ASEGURADORA'));
        if (!itemAseg && origen !== 'guardar_mes') return;

        const ventaBruta = window.parseNumero(itemAseg?.ventaBruta);
        const costo = window.parseNumero(itemAseg?.costo);
        const ventaSinIva = ventaBruta / 1.16;
        const utilidad = itemAseg && itemAseg.utilidad !== undefined
            ? window.parseNumero(itemAseg.utilidad)
            : (ventaSinIva - costo);
        const objetivo = window.parseNumero(window.objFilaMemoria?.['Aseguradoras']);
        const ordenesFacturadas = Math.round(window.parseNumero(window.objOrdenesFacturadas?.['Aseguradoras']));

        if (ventaBruta === 0 && costo === 0 && objetivo === 0 && ordenesFacturadas === 0 && origen !== 'guardar_mes') {
            return;
        }

        const alcance = objetivo > 0 ? (ventaSinIva / objetivo) * 100 : 0;
        const comisionPct = 5;
        const comisionEstimada = Math.max(0, utilidad * (comisionPct / 100));
        const mesNombre = NOMBRES_MESES_SINIESTROS[mes] || mes;
        const actualizado_en = new Date().toLocaleString('es-MX', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });

        const payload = {
            claveMes,
            mes,
            anio,
            mesNombre,
            ventaBruta: Number(ventaBruta.toFixed(2)),
            ventaSinIva: Number(ventaSinIva.toFixed(2)),
            costo: Number(costo.toFixed(2)),
            utilidad: Number(utilidad.toFixed(2)),
            objetivo: Number(objetivo.toFixed(2)),
            alcance: Number(alcance.toFixed(2)),
            ordenesFacturadas,
            comisionPct,
            comisionEstimada: Number(comisionEstimada.toFixed(2)),
            actualizado_en,
            ts: Date.now(),
            origen
        };

        const hoy = new Date();
        const esMesEnCurso = (mes === String(hoy.getMonth() + 1).padStart(2, '0') && anio === String(hoy.getFullYear()));
        const actualizarActual = esMesEnCurso || ['excel_ventas', 'excel_ordenes', 'objetivo', 'guardar_mes'].includes(origen);

        const updates = {};
        updates[`rentabilidad_siniestros/meses/${claveMes}`] = payload;
        if (actualizarActual) {
            updates['rentabilidad_siniestros/actual'] = payload;
        }

        window.database.ref().update(updates).catch(err => {
            console.error('Error sincronizando rentabilidad_siniestros:', err);
        });
    };

    clearTimeout(timerSyncSiniestros);
    timerSyncSiniestros = setTimeout(ejecutar, 220);
};
// #endregion

window.actualizarAnioPasado = function (el) {
    const seccion = el.getAttribute('data-seccion');
    window.objAnioPasado[seccion] = Math.round(window.parseNumero(el.value));

    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    localStorage.setItem(`anioPasado_${anio}_${mes}`, JSON.stringify(window.objAnioPasado));
    window.calcularRentabilidad();
};

window.calcularRentabilidad = function () {
    const objetivoMensual = window.parseNumero(document.getElementById('input-objetivo')?.value);
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';

    if (Object.keys(window.objFilaMemoria).length === 0) {
        window.objFilaMemoria = window.safeJSONParse(localStorage.getItem(`objFila_${anio}_${mes}`), {});
    }
    if (Object.keys(window.objAnioPasado).length === 0) {
        window.objAnioPasado = window.safeJSONParse(localStorage.getItem(`anioPasado_${anio}_${mes}`), {});
    }
    if (!window.curvaDiariaRentabilidad || Object.keys(window.curvaDiariaRentabilidad).length === 0) {
        window.curvaDiariaRentabilidad = window.safeJSONParse(localStorage.getItem(`curvaRent_${anio}_${mes}`), {});
    }

    let html = "";
    let sumVentasS_IVA = 0, sumCostos = 0, sumUtilidad = 0;
    let sumOrdTotal = 0, sumAnioPasTotal = 0, sumObjFilaTotal = 0;
    const divisionesGrafica = [];

    if (window.datosRentabilidad && Array.isArray(window.datosRentabilidad.items) && window.datosRentabilidad.items.length > 0) {
        window.datosRentabilidad.items.forEach(item => {
            const ventaBruta = window.parseNumero(item.ventaBruta);
            const costo = window.parseNumero(item.costo);
            const utilidad = window.parseNumero(item.utilidad);
            const ventaSinIva = ventaBruta / 1.16;
            const participacion = window.datosRentabilidad.totalGlobal > 0 ? (ventaBruta / window.datosRentabilidad.totalGlobal) : 0;

            const objSeccion = window.parseNumero(window.objFilaMemoria[item.nombre]);
            sumObjFilaTotal += objSeccion;
            divisionesGrafica.push({
                nombre: item.nombre,
                ventaSinIva,
                objetivo: objSeccion,
                utilidad
            });

            const alcance = objSeccion > 0 ? (ventaSinIva / objSeccion) * 100 : 0;
            sumVentasS_IVA += ventaSinIva;
            sumCostos += costo;
            sumUtilidad += utilidad;

            const colorAlcance = alcance >= 100 ? 'var(--color-ok)' : (alcance >= 50 ? 'var(--color-alerta)' : 'var(--color-error)');
            const ordVal = Math.round(window.parseNumero(window.objOrdenesFacturadas[item.nombre]));
            const anioPasVal = Math.round(window.parseNumero(window.objAnioPasado[item.nombre]));
            sumOrdTotal += ordVal;
            sumAnioPasTotal += anioPasVal;

            let colorOrd = 'var(--texto-principal)';
            if (ordVal > 0 || anioPasVal > 0) {
                colorOrd = ordVal >= anioPasVal ? 'var(--color-ok)' : 'var(--color-error)';
            }

            const nombreSeguro = window.escapeHTML(item.nombre);
            const objFormateado = fmtObjetivoEntero.format(objSeccion);

            html += `<tr>
                <td style="text-align:left; font-weight:700;">${nombreSeguro}</td>
                <td>${window.mxnFormat.format(ventaSinIva)}</td>
                <td>${window.mxnFormat.format(costo)}</td>
                <td style="font-weight:700;">${window.mxnFormat.format(utilidad)}</td>
                <td>${(participacion * 100).toFixed(0)}%</td>
                <td>
                    <input type="text" class="input-limpio" data-seccion="${nombreSeguro}" value="${objFormateado}"
                        onfocus="this.value = window.parseNumero(this.value) || ''; this.select();"
                        onblur="window.actualizarObjFila(this)"
                        onkeydown="if(event.key==='Enter') this.blur();"
                        style="width:115px;">
                </td>
                <td style="color:${colorAlcance}; font-weight:700;">${alcance.toFixed(0)}%</td>
                <td style="color:${colorOrd}; font-weight:700;">${ordVal}</td>
                <td>
                    <input type="text" class="input-limpio anio-pas-input" data-seccion="${nombreSeguro}" value="${anioPasVal}"
                        onfocus="this.select();"
                        onblur="window.actualizarAnioPasado(this)"
                        onkeydown="if(event.key==='Enter') this.blur();"
                        style="width:68px;">
                </td>
            </tr>`;
        });
    } else {
        html += `<tr><td colspan="9" style="padding:20px; color:var(--texto-secundario);">Sin datos de ventas para este mes. Mostrando solo utilidad de Refacciones.</td></tr>`;
    }

    const alcanceFilaGlobal = sumObjFilaTotal > 0 ? (sumVentasS_IVA / sumObjFilaTotal) * 100 : 0;

    html += `<tr class="row-total">
        <td style="text-align:left;">TOTALES</td>
        <td>${window.mxnFormat.format(sumVentasS_IVA)}</td>
        <td>${window.mxnFormat.format(sumCostos)}</td>
        <td>${window.mxnFormat.format(sumUtilidad)}</td>
        <td>100%</td>
        <td>${window.mxnFormat.format(sumObjFilaTotal)}</td>
        <td style="color:${alcanceFilaGlobal >= 100 ? 'var(--color-ok)' : 'var(--color-error)'};">${alcanceFilaGlobal.toFixed(0)}%</td>
        <td>${sumOrdTotal}</td>
        <td>${sumAnioPasTotal}</td>
    </tr>`;

    const tbody = document.getElementById('tbody-rentabilidad');
    if (tbody) tbody.innerHTML = html;

    sumUtilidad += window.parseNumero(window.utilidadMostrador);

    const alcanceRealTop = objetivoMensual > 0 ? (sumUtilidad / objetivoMensual) * 100 : 0;
    const faltanteRealTop = Math.max(0, objetivoMensual - sumUtilidad);

    const diasLV = window.parseNumero(document.getElementById('ret-dias-lv')?.value) || 22;
    const diasSab = window.parseNumero(document.getElementById('ret-dias-sab')?.value) || 4;
    const totalDiasMes = diasLV + diasSab;
    const metaDiaria = totalDiasMes > 0 ? (objetivoMensual / totalDiasMes) : 0;

    const mesObj = parseInt(mes, 10) - 1;
    const anioObj = parseInt(anio, 10);
    const hoy = new Date();
    let diasTranscurridos = 0;

    if (hoy.getFullYear() > anioObj || (hoy.getFullYear() === anioObj && hoy.getMonth() > mesObj)) {
        diasTranscurridos = totalDiasMes;
    } else if (hoy.getFullYear() < anioObj || (hoy.getFullYear() === anioObj && hoy.getMonth() < mesObj)) {
        diasTranscurridos = 0;
    } else {
        for (let d = 1; d <= hoy.getDate(); d++) {
            const diaCiclo = new Date(anioObj, mesObj, d);
            if (diaCiclo.getDay() !== 0) diasTranscurridos++;
        }
        if (diasTranscurridos > totalDiasMes) diasTranscurridos = totalDiasMes;
    }

    const ritmoActual = diasTranscurridos > 0 ? (sumUtilidad / diasTranscurridos) : 0;
    const utilidadEsperada = metaDiaria * diasTranscurridos;
    const colorRitmo = ritmoActual >= metaDiaria ? 'var(--color-ok)' : 'var(--color-error)';

    if (document.getElementById('kpi-utilidad')) document.getElementById('kpi-utilidad').innerText = window.mxnFormat.format(sumUtilidad);
    if (document.getElementById('kpi-alcance')) document.getElementById('kpi-alcance').innerText = alcanceRealTop.toFixed(1) + "%";
    if (document.getElementById('kpi-faltante')) document.getElementById('kpi-faltante').innerText = window.mxnFormat.format(faltanteRealTop);
    if (document.getElementById('kpi-ritmo')) {
        document.getElementById('kpi-ritmo').innerText = window.mxnFormat.format(ritmoActual) + ' / Día';
        document.getElementById('kpi-ritmo').style.color = colorRitmo;
    }
    if (document.getElementById('kpi-meta-diaria')) document.getElementById('kpi-meta-diaria').innerText = 'META DIARIA: ' + window.mxnFormat.format(metaDiaria);
    if (document.getElementById('kpi-utilidad-esperada')) document.getElementById('kpi-utilidad-esperada').innerText = 'ESPERADO: ' + window.mxnFormat.format(utilidadEsperada);

    if (document.getElementById('dash-utilidad')) document.getElementById('dash-utilidad').innerText = window.mxnFormat.format(sumUtilidad);
    if (document.getElementById('dash-utilidad-esp')) document.getElementById('dash-utilidad-esp').innerText = 'Esperado hoy: ' + window.mxnFormat.format(utilidadEsperada);
    if (document.getElementById('dash-ritmo')) document.getElementById('dash-ritmo').innerText = 'Ritmo actual: ' + window.mxnFormat.format(ritmoActual) + ' / día';

    window.datosRentabilidadGrafica = {
        divisiones: divisionesGrafica,
        totalVenta: sumVentasS_IVA,
        totalObjetivo: sumObjFilaTotal,
        utilidadTotal: sumUtilidad
    };

    if (window.vistaAdminActual === 'rentabilidad' && typeof window.dibujarGraficaRentabilidad === 'function') {
        window.dibujarGraficaRentabilidad();
    }
    if (typeof window.actualizarGraficas === 'function') window.actualizarGraficas();
};
// #endregion

// #region 5. EXPORTACIÓN COMPLETA A EXCEL (EXCELJS · SOPORTE PESTAÑAS OCULTAS)
function extraerTextoCeldaSeguro(cell) {
    const input = cell.querySelector('input');
    if (input) return input.value;
    const clon = cell.cloneNode(true);
    clon.querySelectorAll('br').forEach(br => br.replaceWith(' | '));
    return (clon.textContent || '').replace(/\s+/g, ' ').trim();
}

window.exportarTodoAExcel = async function () {
    if (typeof window.activarVistaTaller === 'function') window.activarVistaTaller();
    if (typeof window.activarTelemetriaOrdenes === 'function') window.activarTelemetriaOrdenes();
    if (typeof ExcelJS === 'undefined' || typeof saveAs === 'undefined') {
        window.mostrarToast("Preparando motor de Excel...");
        const [okEx, okFs] = await Promise.all([
            window.asegurarLibreria?.('exceljs'),
            window.asegurarLibreria?.('filesaver')
        ]);
        if (!okEx || !okFs) {
            window.mostrarToast("No se pudo cargar el motor de Excel.");
            return;
        }
    }

    const selectMes = document.getElementById('select-mes');
    const mesTxt = selectMes ? selectMes.options[selectMes.selectedIndex].text : "";
    const anioTxt = document.getElementById('select-anio')?.value || "";

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Reporte KPI', { views: [{ showGridLines: false }] });
    sheet.columns = [
        { width: 26 }, { width: 16 }, { width: 16 }, { width: 16 },
        { width: 16 }, { width: 16 }, { width: 16 }, { width: 14 }, { width: 14 }
    ];

    function addSectionTitle(titleStr) {
        const titleRow = sheet.addRow([titleStr.toUpperCase()]);
        titleRow.font = { size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
        titleRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF181818' } };
        titleRow.alignment = { horizontal: 'center', vertical: 'middle' };
        sheet.mergeCells(`A${titleRow.number}:I${titleRow.number}`);
        sheet.addRow([]);
    }

    function extractTableToSheet(tableElement) {
        const table = typeof tableElement === 'string' ? document.querySelector(tableElement) : tableElement;
        if (!table) { sheet.addRow(["Sin datos"]); sheet.addRow([]); return; }

        table.querySelectorAll('tr').forEach((tr) => {
            const rowData = [];
            tr.querySelectorAll('th, td').forEach(cell => rowData.push(extraerTextoCeldaSeguro(cell)));
            const excelRow = sheet.addRow(rowData);
            const textoFila = rowData.join(' ').toUpperCase();

            if (tr.closest('thead')) {
                excelRow.font = { bold: true, color: { argb: 'FF181818' } };
                excelRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECE8DC' } };
            } else if (tr.classList.contains('row-total') || textoFila.includes('TOTALES') || textoFila.includes('TOTAL ACUMULADO') || textoFila.includes('TOTAL AGENCIA')) {
                excelRow.font = { bold: true, color: { argb: 'FF181818' } };
                excelRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDFD9C8' } };
            } else {
                excelRow.border = { bottom: { style: 'thin', color: { argb: 'FFE5E1D5' } } };
            }
        });
        sheet.addRow([]);
    }

    addSectionTitle(`REPORTE KPI HYUNDAI COATZACOALCOS - ${mesTxt} ${anioTxt}`);
    addSectionTitle("1. Rentabilidad General");
    extractTableToSheet('#tabla-rentabilidad');

    addSectionTitle("2. Refacciones (Compras y Ventas)");
    const tablasManuales = document.querySelectorAll('.manual-table');
    if (tablasManuales.length > 0) extractTableToSheet(tablasManuales[0]);
    if (tablasManuales.length > 1) extractTableToSheet(tablasManuales[1]);

    addSectionTitle("3. Asesores y Comisiones");
    const divAsesores = document.querySelector('.asesores-content-container');
    if (divAsesores) {
        divAsesores.querySelectorAll('table').forEach(t => extractTableToSheet(t));
    }

    addSectionTitle("4. Órdenes al Día");
    extractTableToSheet('#tabla-resumen-container table');

    addSectionTitle("5. Venta de Accesorios");
    extractTableToSheet('#tabla-accesorios-container table');

    addSectionTitle("6. Citas (Motivos No Show)");
    extractTableToSheet('#taller-motivos-container table');

    addSectionTitle("7. Taller (Rendimiento Técnico)");
    extractTableToSheet('#taller-tecnicos-container table');

    try {
        const buffer = await workbook.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `Reporte_KPI_Hyundai_${mesTxt}_${anioTxt}.xlsx`);
        window.mostrarToast("Excel exportado correctamente.");
    } catch (e) {
        console.error("Error al generar Excel:", e);
        window.mostrarToast("Error al exportar Excel.");
    }
};
// #endregion