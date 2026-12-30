// #region 1. VARIABLES GLOBALES DE ASESORES Y CITAS
window.datosCitasRaw = {};
window.citasReagendadasArray = [];
window.citasPerdidasArray = [];
window.datosAsesoresLive = null;
window.datosAsesoresGrafica = { labels: [], objetivos: [], ventas: [] };
window.datosAsesoresDetalleGrafica = { ventas: null, kpiRef: null, servicios: null };

function esMesActualSeleccionado() {
    const hoy = new Date();
    const mesHoy = String(hoy.getMonth() + 1).padStart(2, '0');
    const anioHoy = String(hoy.getFullYear());
    const mesSel = document.getElementById('select-mes')?.value;
    const anioSel = document.getElementById('select-anio')?.value;
    return mesSel === mesHoy && anioSel === anioHoy;
}
// #endregion

// #region 2. MÓDULO ASESORES Y COMISIONES (FIRESTORE)

// #region 2.1 CONSTRUCCIÓN DE LAS 4 TABLAS DE ASESORES
window.construirTablasAsesores = function () {
    const kpiData = window.datosAsesores?.kpi_data || {};
    const caratula = window.datosAsesores?.caratula || {};
    const kpiConfig = window.datosAsesores?.kpi_config || {};
    const servicios = window.datosAsesores?.servicios || {};
    const historial = window.datosAsesores?.historial || {};

    const listaAsesores = Object.keys(kpiData);

    let ultimaFecha = "ESPERANDO DATOS...";
    const fechas = [];
    Object.values(historial).forEach(h => { if (h && h.fecha) fechas.push(String(h.fecha)); });
    if (fechas.length > 0) ultimaFecha = fechas.sort().reverse()[0];

    const labelFecha = document.getElementById('asesores-fecha-act');
    if (labelFecha) labelFecha.innerText = "ÚLTIMA SINCRONIZACIÓN: " + ultimaFecha;

    if (listaAsesores.length === 0) {
        const vacioHtml = `<div style="padding:16px; text-align:center; color:var(--texto-secundario); font-size:0.82rem;">Sin datos registrados en la nube.</div>`;
        ['asesores-ventas-objetivos', 'asesores-pagos-totales', 'asesores-kpi-refacciones', 'asesores-cantidad-servicios'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = vacioHtml;
        });
        window.totalServiciosAsesores = 0;
        window.datosAsesoresGrafica = { labels: [], objetivos: [], ventas: [] };
        window.datosAsesoresDetalleGrafica = { ventas: null, kpiRef: null, servicios: null };
        if (typeof window.actualizarGraficas === 'function') window.actualizarGraficas();
        if (typeof window.dibujarGraficasAsesoresDetalle === 'function') window.dibujarGraficasAsesoresDetalle();
        return;
    }

    // Tabla 1: Objetivo de Ventas (con Faltante y Totales)
    const gLabels = [], gObjs = [], gVentas = [];
    const ventasDetalleAsesores = [];
    let totObjVentas = 0, totVenVentas = 0, totFaltVentas = 0;

    let htmlVentas = `<table><thead><tr>
        <th style="text-align:left;">Asesor</th>
        <th>Objetivo</th>
        <th>Venta</th>
        <th>Faltante</th>
        <th>Alcance</th>
    </tr></thead><tbody>`;

    listaAsesores.forEach(asesor => {
        const datosC = caratula[asesor] || {};
        const obj = window.parseNumero(datosC.objetivo);
        const ven = window.parseNumero(datosC.venta);
        const faltante = Math.max(0, obj - ven);
        const superavit = Math.max(0, ven - obj);
        const alc = obj > 0 ? (ven / obj) * 100 : 0;
        const colorAlc = alc >= 100 ? 'var(--color-ok)' : 'var(--color-error)';
        const colorFalt = faltante === 0 ? 'var(--color-ok)' : 'var(--color-error)';

        totObjVentas += obj;
        totVenVentas += ven;
        totFaltVentas += faltante;

        gLabels.push(asesor);
        gObjs.push(obj);
        gVentas.push(ven);
        ventasDetalleAsesores.push({
            nombre: asesor,
            objetivo: obj,
            venta: ven,
            faltante,
            superavit,
            alcance: alc
        });

        htmlVentas += `<tr>
            <td style="text-align:left; font-weight:700;">${window.escapeHTML(asesor)}</td>
            <td>${window.mxnFormat.format(obj)}</td>
            <td style="font-weight:600;">${window.mxnFormat.format(ven)}</td>
            <td style="color:${colorFalt}; font-weight:700;">${window.mxnFormat.format(faltante)}</td>
            <td style="color:${colorAlc}; font-weight:700;">${alc.toFixed(1)}%</td>
        </tr>`;
    });

    const alcGlobalVentas = totObjVentas > 0 ? (totVenVentas / totObjVentas) * 100 : 0;
    const ventasDetalleTotales = {
        objetivo: totObjVentas,
        venta: totVenVentas,
        faltante: Math.max(0, totObjVentas - totVenVentas),
        superavit: Math.max(0, totVenVentas - totObjVentas),
        alcance: alcGlobalVentas
    };
    htmlVentas += `<tr class="row-total">
        <td style="text-align:left;">TOTALES</td>
        <td>${window.mxnFormat.format(totObjVentas)}</td>
        <td>${window.mxnFormat.format(totVenVentas)}</td>
        <td style="color:${totFaltVentas === 0 ? 'var(--color-ok)' : 'var(--color-error)'};">${window.mxnFormat.format(totFaltVentas)}</td>
        <td style="color:${alcGlobalVentas >= 100 ? 'var(--color-ok)' : 'var(--color-error)'};">${alcGlobalVentas.toFixed(1)}%</td>
    </tr></tbody></table>`;

    window.datosAsesoresGrafica = { labels: gLabels, objetivos: gObjs, ventas: gVentas };

    const divVentas = document.getElementById('asesores-ventas-objetivos');
    if (divVentas) divVentas.innerHTML = htmlVentas;

    // Tabla 2: Objetivos y KPIs (Refacciones)
    let htmlKPI = `<table><thead><tr><th style="text-align:left;">Concepto</th><th>Total</th>`;
    listaAsesores.forEach(a => htmlKPI += `<th>${window.escapeHTML(a)}</th>`);
    htmlKPI += `<th>Objetivo</th><th>Dif.</th></tr></thead><tbody>`;

    let sumaGranTotal = 0, sumaGranObjetivo = 0, sumaGranDiferencia = 0;
    const sumasAsesoresKPI = {};
    const kpiConceptosDetalle = [];
    listaAsesores.forEach(a => sumasAsesoresKPI[a] = 0);

    for (const [concepto, metaRaw] of Object.entries(kpiConfig)) {
        const meta = window.parseNumero(metaRaw);
        let totalFila = 0;
        let celdasAsesores = "";
        const porAsesor = {};

        listaAsesores.forEach(asesor => {
            const valor = window.parseNumero(kpiData[asesor]?.[concepto]);
            totalFila += valor;
            sumasAsesoresKPI[asesor] += valor;
            porAsesor[asesor] = valor;
            celdasAsesores += `<td>${valor}</td>`;
        });

        const diferencia = totalFila - meta;
        const alcanceKpi = meta > 0 ? (totalFila / meta) * 100 : null;
        const colorDif = diferencia < 0 ? 'var(--color-error)' : 'var(--color-ok)';
        sumaGranTotal += totalFila;
        sumaGranObjetivo += meta;
        sumaGranDiferencia += diferencia;

        kpiConceptosDetalle.push({
            concepto,
            meta,
            total: totalFila,
            diferencia,
            alcance: alcanceKpi,
            porAsesor
        });

        htmlKPI += `<tr>
            <td style="text-align:left; font-weight:600;">${window.escapeHTML(concepto)}</td>
            <td style="font-weight:700;">${totalFila}</td>
            ${celdasAsesores}
            <td style="background:var(--fondo-pagina); font-weight:600;">${meta}</td>
            <td style="color:${colorDif}; font-weight:700;">${diferencia > 0 ? '+' + diferencia : diferencia}</td>
        </tr>`;
    }

    const colorTotalDif = sumaGranDiferencia < 0 ? 'var(--color-error)' : 'var(--color-ok)';
    const celdasTotalesAsesores = listaAsesores.map(a => `<td>${sumasAsesoresKPI[a]}</td>`).join('');

    htmlKPI += `<tr class="row-total">
        <td style="text-align:left;">TOTALES</td>
        <td>${sumaGranTotal}</td>
        ${celdasTotalesAsesores}
        <td>${sumaGranObjetivo}</td>
        <td style="color:${colorTotalDif};">${sumaGranDiferencia > 0 ? '+' + sumaGranDiferencia : sumaGranDiferencia}</td>
    </tr></tbody></table>`;

    const divKpi = document.getElementById('asesores-kpi-refacciones');
    if (divKpi) divKpi.innerHTML = htmlKPI;

    // Tabla 3: Desglose de Comisiones
    let totWurth = 0, totSabana = 0, totComisiones = 0;
    let htmlPagos = `<table><thead><tr><th style="text-align:left;">Asesor</th><th>Wurth</th><th>Sábana</th><th>Total</th></tr></thead><tbody>`;

    listaAsesores.forEach(asesor => {
        let pagoWurth = 0;
        const conceptosAsesor = kpiData[asesor] || {};
        for (const [concepto, cantidadRaw] of Object.entries(conceptosAsesor)) {
            const cantidad = window.parseNumero(cantidadRaw);
            const nombreLimpio = String(concepto).trim().toUpperCase();
            if (nombreLimpio.includes("ESTETICA EXTERIOR")) pagoWurth += (cantidad * 25);
            else if (nombreLimpio.includes("KIT")) pagoWurth += (cantidad * 50);
        }
        const pagoSabana = window.parseNumero(caratula[asesor]?.comision);
        const pagoTotal = pagoWurth + pagoSabana;

        totWurth += pagoWurth;
        totSabana += pagoSabana;
        totComisiones += pagoTotal;

        htmlPagos += `<tr>
            <td style="text-align:left; font-weight:700;">${window.escapeHTML(asesor)}</td>
            <td>${window.mxnFormat.format(pagoWurth)}</td>
            <td style="color:var(--texto-secundario);">${window.mxnFormat.format(pagoSabana)}</td>
            <td style="color:var(--color-ok); font-weight:700; background:var(--fondo-pagina);">${window.mxnFormat.format(pagoTotal)}</td>
        </tr>`;
    });

    htmlPagos += `<tr class="row-total">
        <td style="text-align:left;">TOTALES</td>
        <td>${window.mxnFormat.format(totWurth)}</td>
        <td>${window.mxnFormat.format(totSabana)}</td>
        <td style="color:var(--color-ok);">${window.mxnFormat.format(totComisiones)}</td>
    </tr></tbody></table>`;

    const divPagos = document.getElementById('asesores-pagos-totales');
    if (divPagos) divPagos.innerHTML = htmlPagos;

    // Tabla 4: Cantidad de Servicios
    let htmlServ = `<table><thead><tr><th style="text-align:left;">Servicios</th>`;
    listaAsesores.forEach(a => htmlServ += `<th>${window.escapeHTML(a)}</th>`);
    htmlServ += `<th>Total</th></tr></thead><tbody>`;

    const categoriasServicios = ["10", "20", "30", "40", "50", "60", "70", "80", "90", "100 o más"];
    const sumasColumnas = {};
    const serviciosDetalle = [];
    listaAsesores.forEach(a => sumasColumnas[a] = 0);
    let sumaGlobalServicios = 0;

    categoriasServicios.forEach(cat => {
        let totalFila = 0;
        let celdas = "";
        const porAsesor = {};
        listaAsesores.forEach(asesor => {
            const cant = Math.round(window.parseNumero(servicios[asesor]?.[cat]));
            totalFila += cant;
            sumasColumnas[asesor] += cant;
            porAsesor[asesor] = cant;
            celdas += `<td>${cant}</td>`;
        });
        sumaGlobalServicios += totalFila;
        serviciosDetalle.push({ categoria: cat, total: totalFila, porAsesor });
        htmlServ += `<tr>
            <td style="text-align:left; font-weight:600;">${cat}</td>
            ${celdas}
            <td style="font-weight:700; background:var(--fondo-pagina);">${totalFila}</td>
        </tr>`;
    });

    const celdasTotalesServ = listaAsesores.map(a => `<td>${sumasColumnas[a]}</td>`).join('');
    htmlServ += `<tr class="row-total">
        <td style="text-align:left;">TOTALES</td>
        ${celdasTotalesServ}
        <td>${sumaGlobalServicios}</td>
    </tr></tbody></table>`;

    const divServ = document.getElementById('asesores-cantidad-servicios');
    if (divServ) divServ.innerHTML = htmlServ;

    window.datosAsesoresDetalleGrafica = {
        asesores: [...listaAsesores],
        ventas: {
            asesores: ventasDetalleAsesores,
            totales: ventasDetalleTotales
        },
        kpiRef: {
            asesores: [...listaAsesores],
            conceptos: kpiConceptosDetalle,
            totales: {
                total: sumaGranTotal,
                meta: sumaGranObjetivo,
                diferencia: sumaGranDiferencia,
                alcance: sumaGranObjetivo > 0 ? (sumaGranTotal / sumaGranObjetivo) * 100 : 0,
                porAsesor: { ...sumasAsesoresKPI }
            }
        },
        servicios: {
            asesores: [...listaAsesores],
            categorias: [...categoriasServicios],
            porCategoria: serviciosDetalle,
            totalesPorAsesor: { ...sumasColumnas },
            totalGlobal: sumaGlobalServicios
        }
    };

    window.totalServiciosAsesores = sumaGlobalServicios;
    if (typeof window.calcularRetencion === 'function') window.calcularRetencion();
    if (typeof window.actualizarGraficas === 'function') window.actualizarGraficas();
    if (window.vistaAdminActual === 'asesores' && typeof window.dibujarGraficasAsesoresDetalle === 'function') {
        window.dibujarGraficasAsesoresDetalle();
    }
};
// #endregion

// #endregion

// #region 3. MÓDULO CITAS, NO SHOW Y RETENCIÓN

// #region 3.1 PROCESAMIENTO DE CITAS Y MOTIVOS NO SHOW
window.datosCitasDiariasGrafica = { dias: [], conteos: [], noShows: [] };
window.datosSleepingGrafica = {
    labels: [], diasNumeros: [], conteos: [], mantConteos: [], diagRepConteos: [],
    carrosPorDia: [], mantCarrosPorDia: [], diagRepCarrosPorDia: [],
    abiertosHoy: 0, abiertosMantHoy: 0, abiertosDiagRepHoy: 0,
    promDias: 0, promDiasMant: 0, promDiasDiagRep: 0
};
window.datosMotivosNoShowGrafica = { items: [], totalNoShow: 0, totalReagendados: 0, totalPerdidos: 0 };
window.datosNoShowRegistros = [];
window.datosHistorialRaw = {};
window.datosSleepingDetalle = [];
window.mapaDetalleUnidades = new Map();
window.alcanceMantPct = 0;
window.alcanceOrdPct = 0;
window.datosAsesoresRecepcionGrafica = { asesores: [], totales: { servicio: 0, diagnostico: 0, reparacion: 0, sleeping: 0, totalRecibidos: 0 }, sleepingLista: [] };

function diffDiasCalendario(fechaIni, fechaFin) {
    if (!fechaIni || !fechaFin) return 0;
    const a = new Date(fechaIni.getFullYear(), fechaIni.getMonth(), fechaIni.getDate());
    const b = new Date(fechaFin.getFullYear(), fechaFin.getMonth(), fechaFin.getDate());
    return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function modeloCortoSleeping(veh = '') {
    const raw = String(veh || '').trim();
    if (!raw) return 'Unidad';
    const up = raw.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const comp = up.replace(/[^A-Z0-9]/g, '');
    if (comp.includes('CRETAGRAND')) return 'CRETA GRAND';
    if (comp.includes('CRETA')) return 'CRETA';
    if (comp.includes('GRANDI10') || (up.includes('GRAND') && up.includes('10'))) return 'GRAND i10';
    if (comp.includes('HB20')) return 'HB20';
    if (comp.includes('TUCSON')) return 'TUCSON';
    if (comp.includes('SANTAFE')) return 'SANTA FE';
    if (comp.includes('ELANTRA')) return 'ELANTRA';
    if (comp.includes('ACCENT')) return 'ACCENT';
    if (comp.includes('PALISADE')) return 'PALISADE';
    if (comp.includes('IONIQ')) return 'IONIQ';
    if (comp.includes('STARIA')) return 'STARIA';
    return up.split(/\s+/)[0] || raw;
}

function normalizarNombreAsesorRecepcion(raw) {
    const limpio = String(raw || '').replace(/\[.*?\]/g, '').trim();
    const up = limpio.toUpperCase();
    if (!up) return 'Sin Asignar';
    if (up.includes('JARED')) return 'Luis Jared';
    if (up.includes('EUGENIA')) return 'Eugenia Narcia';
    return limpio
        .split(/\s+/)
        .slice(0, 2)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ');
}

function construirMapaCategoriaTallerPorFolio() {
    const mapa = new Map();
    const raw = window.datosTallerRaw || {};
    Object.entries(raw).forEach(([llave, trabajo]) => {
        if (!trabajo) return;
        const parts = String(llave).split('_');
        const folio = String(trabajo.Folio || parts[0] || '').trim().toUpperCase();
        if (!folio) return;
        const cat = String(trabajo.categoria || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        let tipo = '';
        if (cat.includes('mantenimiento')) tipo = 'servicio';
        else if (cat.includes('diagnostico')) tipo = 'diagnostico';
        else if (cat.includes('reparacion')) tipo = 'reparacion';
        if (!tipo) return;
        // Si un folio tiene mantenimiento y también diagnóstico/reparación, conservar el más específico o mantenimiento
        if (!mapa.has(folio) || (mapa.get(folio) === 'servicio' && tipo !== 'servicio')) {
            mapa.set(folio, tipo);
        }
    });
    return mapa;
}

function clasificarTipoRecepcionCita(cita, mapaTaller) {
    const folio = String(cita?.Folio || '').trim().toUpperCase();
    if (folio && mapaTaller && mapaTaller.has(folio)) {
        return mapaTaller.get(folio);
    }
    const txt = `${cita?.Servicio || cita?.servicio || ''} ${cita?.TipoIngreso || ''}`
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

    if (/DIAGN|REVISI|FALLA|RUIDO|TESTIGO|CHECK\s*ENGINE|VIBRA|SCANNER|ESCANER|NO\s+PRENDE|NO\s+ENCIENDE|GARANT/.test(txt)) {
        return 'diagnostico';
    }
    if (/REPARA|BALATA|FRENO|AMORTIG|SUSPEN|CLUTCH|EMBRAG|TRANSMIS|BATERIA|BANDA|HOJALAT|PINTURA|SUSTITUC|CORRECC|PARABRISAS|ALINEACION|BALANCEO|LLANTA|CLIMA|AIRE\s+ACOND/.test(txt)) {
        return 'reparacion';
    }
    return 'servicio';
}

window.calcularRecepcionYSleepingAsesores = function () {
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    const todasCitas = Object.values(window.datosCitasRaw || {}).filter(c => c && c.Fecha);

    const hoyDate = new Date();
    const hoyInt = parseInt(`${hoyDate.getFullYear()}${String(hoyDate.getMonth() + 1).padStart(2, '0')}${String(hoyDate.getDate()).padStart(2, '0')}`, 10);
    const fechasValidas = todasCitas
        .map(c => {
            const p = String(c.Fecha).split('/');
            return p.length === 3 ? parseInt(`${p[2].trim()}${p[1].trim().padStart(2, '0')}${p[0].trim().padStart(2, '0')}`, 10) : 0;
        })
        .filter(v => v > 0 && v <= hoyInt)
        .sort((a, b) => b - a);
    const fechaOpInt = fechasValidas.includes(hoyInt) ? hoyInt : (fechasValidas[0] || hoyInt);

    const mapaTaller = construirMapaCategoriaTallerPorFolio();
    const porAsesor = new Map();
    const asegurarAsesor = (nombre) => {
        if (!porAsesor.has(nombre)) {
            porAsesor.set(nombre, { nombre, servicio: 0, diagnostico: 0, reparacion: 0, sleeping: 0, totalRecibidos: 0 });
        }
        return porAsesor.get(nombre);
    };

    const sleepingLista = [];
    const hoyMs = Date.now();

    todasCitas.forEach(cita => {
        const parts = String(cita.Fecha).split('/');
        if (parts.length < 3) return;
        const cMes = parts[1].trim().padStart(2, '0');
        const cAnio = parts[2].trim();
        if (cMes !== mes || cAnio !== anio) return;

        const asesorNom = normalizarNombreAsesorRecepcion(cita.Asesor || cita.asesor);
        const asistio = String(cita.asistio || '').toLowerCase().trim();
        const esNoShow = asistio === 'no' || asistio === 'no show';
        const esRecibido = !esNoShow && (
            cita.asistio === true ||
            asistio === 'sí' || asistio === 'si' ||
            asistio.startsWith('sí ') || asistio.startsWith('si ') ||
            asistio.startsWith('asist') || asistio.startsWith('lleg')
        );

        if (esRecibido) {
            const st = asegurarAsesor(asesorNom);
            const tipo = clasificarTipoRecepcionCita(cita, mapaTaller);
            st[tipo]++;
            st.totalRecibidos++;
        }

        const fechaCitaInt = parseInt(`${cAnio}${cMes}${parts[0].trim().padStart(2, '0')}`, 10) || 0;
        if (!cita.oculto && !esNoShow && fechaCitaInt > 0 && fechaCitaInt < fechaOpInt) {
            const st = asegurarAsesor(asesorNom);
            st.sleeping++;
            const dObj = new Date(parseInt(cAnio, 10), parseInt(cMes, 10) - 1, parseInt(parts[0].trim(), 10));
            const diasRezago = isNaN(dObj.getTime()) ? 0 : Math.max(1, Math.floor((hoyMs - dObj.getTime()) / 86400000));
            sleepingLista.push({
                fecha: cita.Fecha,
                fechaVal: parseInt(`${cAnio}${cMes}${parts[0].trim().padStart(2, '0')}`, 10) || 0,
                folio: String(cita.Folio || '-'),
                asesor: asesorNom,
                cliente: String(cita.Cliente || cita.cliente || 'Sin cliente'),
                vehiculo: String(cita.Vehiculo || cita.vehiculo || ''),
                placas: String(cita.Placas || cita.placas || 'S/P'),
                servicio: String(cita.Servicio || cita.servicio || '-'),
                diasRezago
            });
        }
    });

    sleepingLista.sort((a, b) => a.fechaVal - b.fechaVal);

    const listaOrdenada = Array.from(porAsesor.values())
        .filter(a => a.totalRecibidos > 0 || a.sleeping > 0)
        .sort((a, b) => {
            if (a.nombre === 'Sin Asignar') return 1;
            if (b.nombre === 'Sin Asignar') return -1;
            return b.totalRecibidos - a.totalRecibidos;
        });

    const totales = listaOrdenada.reduce((acc, a) => {
        acc.servicio += a.servicio;
        acc.diagnostico += a.diagnostico;
        acc.reparacion += a.reparacion;
        acc.sleeping += a.sleeping;
        acc.totalRecibidos += a.totalRecibidos;
        return acc;
    }, { servicio: 0, diagnostico: 0, reparacion: 0, sleeping: 0, totalRecibidos: 0 });

    window.datosAsesoresRecepcionGrafica = {
        asesores: listaOrdenada,
        totales,
        sleepingLista
    };

    if (typeof window.dibujarGraficaAsesoresRecepcion === 'function') {
        window.dibujarGraficaAsesoresRecepcion();
    }
};

window.procesarDatosCitas = function () {
    const mes = document.getElementById('select-mes')?.value || '01';
    const anio = document.getElementById('select-anio')?.value || '2026';
    const dia = document.getElementById('select-dia-citas')?.value || 'ALL';

    let totCitas = 0, citasRecibidas = 0, totNoShow = 0, citasPendientes = 0, totSinCita = 0;
    let mantRecibidos = 0, diagRecibidos = 0, repRecibidos = 0;
    window.citasReagendadasArray = [];
    window.citasPerdidasArray = [];
    const motivosCount = {};
    const noShowRegistros = [];

    const diasSet = new Set();
    const citasPorDia = { todos: {}, mantenimiento: {}, diag_rep: {} };
    const noShowPorDia = { todos: {}, mantenimiento: {}, diag_rep: {} };
    const sleepingPorDia = {};
    const mapaTaller = construirMapaCategoriaTallerPorFolio();

    const todasCitas = Object.values(window.datosCitasRaw || {}).filter(c => c && c.Fecha);

    // Corte estricto hasta HOY: excluir citas futuras ya cargadas (ej. mañana/lunes)
    const hoyDate = new Date();
    const hoyInt = parseInt(`${hoyDate.getFullYear()}${String(hoyDate.getMonth() + 1).padStart(2, '0')}${String(hoyDate.getDate()).padStart(2, '0')}`, 10);

    todasCitas.forEach(cita => {
        const parts = String(cita.Fecha).split('/');
        if (parts.length < 3) return;

        const cDia = parts[0].trim().padStart(2, '0');
        const cMes = parts[1].trim().padStart(2, '0');
        const cAnio = parts[2].trim();
        const fechaCitaInt = parseInt(`${cAnio}${cMes}${cDia}`, 10) || 0;

        if (cMes !== mes || cAnio !== anio) return;
        if (fechaCitaInt === 0 || fechaCitaInt > hoyInt) return; // Nunca mezclar días futuros

        const asistio = String(cita.asistio || '').toLowerCase().trim();
        const esNoShow = asistio === 'no' || asistio === 'no show';
        const esRecibido = !esNoShow && (
            cita.asistio === true ||
            asistio === 'sí' || asistio === 'si' ||
            asistio.startsWith('sí ') || asistio.startsWith('si ') ||
            asistio.startsWith('asist') || asistio.startsWith('lleg')
        );
        const esSinCita = String(cita.tipo_ingreso || '').toUpperCase().includes('SIN CITA');
        const tipoRec = clasificarTipoRecepcionCita(cita, mapaTaller);
        const grupoTipo = tipoRec === 'servicio' ? 'mantenimiento' : 'diag_rep';

        // Gráficas diarias de Citas y No Show: solo citas programadas (sin Sin Cita) hasta hoy
        if (!esSinCita) {
            diasSet.add(cDia);
            citasPorDia.todos[cDia] = (citasPorDia.todos[cDia] || 0) + 1;
            citasPorDia[grupoTipo][cDia] = (citasPorDia[grupoTipo][cDia] || 0) + 1;

            if (esNoShow) {
                noShowPorDia.todos[cDia] = (noShowPorDia.todos[cDia] || 0) + 1;
                noShowPorDia[grupoTipo][cDia] = (noShowPorDia[grupoTipo][cDia] || 0) + 1;
            }
        }

        // Sleeping Over: unidades activas (!oculto), no No Show, con fecha estrictamente anterior a hoy
        if (!cita.oculto && !esNoShow && fechaCitaInt < hoyInt) {
            diasSet.add(cDia);
            sleepingPorDia[cDia] = (sleepingPorDia[cDia] || 0) + 1;
        }

        if (dia === 'ALL' || cDia === dia) {
            if (esRecibido) {
                if (tipoRec === 'servicio') mantRecibidos++;
                else if (tipoRec === 'diagnostico') diagRecibidos++;
                else repRecibidos++;
            }

            if (esSinCita) {
                totSinCita++;
            } else {
                totCitas++;
                if (esRecibido) {
                    citasRecibidas++;
                } else if (esNoShow) {
                    totNoShow++;
                    const reagendo = String(cita.reagendo || '').toLowerCase().trim();
                    if (reagendo === 'sí' || reagendo === 'si' || reagendo === 'yes') {
                        window.citasReagendadasArray.push(cita);
                    } else {
                        window.citasPerdidasArray.push(cita);
                    }
                    const mot = String(cita.motivo || 'No Especificado').trim() || 'No Especificado';
                    const esReag = reagendo === 'sí' || reagendo === 'si' || reagendo === 'yes';
                    noShowRegistros.push({
                        diaNum: parseInt(cDia, 10) || 0,
                        grupoTipo,
                        motivo: mot,
                        reagendo: esReag
                    });
                    if (!motivosCount[mot]) motivosCount[mot] = { total: 0, reagendados: 0, perdidos: 0 };
                    motivosCount[mot].total++;
                    if (esReag) {
                        motivosCount[mot].reagendados++;
                    } else {
                        motivosCount[mot].perdidos++;
                    }
                } else {
                    citasPendientes++;
                }
            }
        }
    });

    // Datos ordenados para Citas Diarias y No Show Diarios (mismo eje X + tipo de servicio + día de semana)
    const nombresDia = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const nombresDiaLargo = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const mesNum = parseInt(mes, 10) - 1;
    const anioNum = parseInt(anio, 10);

    const diasOrdenados = Array.from(diasSet).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    const diasConCitas = diasOrdenados.filter(d => (citasPorDia.todos[d] || 0) > 0);

    const armarSerie = (tipo) => ({
        conteos: diasConCitas.map(d => citasPorDia[tipo][d] || 0),
        noShows: diasConCitas.map(d => noShowPorDia[tipo][d] || 0)
    });

    window.datosCitasDiariasGrafica = {
        mes,
        anio,
        diasNumeros: diasConCitas.map(d => parseInt(d, 10)),
        diasSemIdx: diasConCitas.map(d => new Date(anioNum, mesNum, parseInt(d, 10)).getDay()),
        dias: diasConCitas.map(d => {
            const diaNum = parseInt(d, 10);
            const diaSem = new Date(anioNum, mesNum, diaNum).getDay();
            return `${nombresDia[diaSem]} ${diaNum}`;
        }),
        diasCompletos: diasConCitas.map(d => {
            const diaNum = parseInt(d, 10);
            const diaSem = new Date(anioNum, mesNum, diaNum).getDay();
            return `${nombresDiaLargo[diaSem]} ${diaNum}`;
        }),
        conteos: diasConCitas.map(d => citasPorDia.todos[d] || 0),
        noShows: diasConCitas.map(d => noShowPorDia.todos[d] || 0),
        porTipo: {
            todos: armarSerie('todos'),
            mantenimiento: armarSerie('mantenimiento'),
            diag_rep: armarSerie('diag_rep')
        }
    };

    if (typeof window.poblarSemanasCitasGrafica === 'function') {
        window.poblarSemanasCitasGrafica(mes, anio);
    }

    // Sleeping Over detallado (abiertas en citas_diarias + entregadas >= 1 día en historial_completado)
    const mapaSleepUnico = new Map();
    const hoyMid = new Date(hoyDate.getFullYear(), hoyDate.getMonth(), hoyDate.getDate());

    const registrarUnidadSleep = (cita, estado, fechaEntregaObj) => {
        if (!cita || !cita.Fecha) return;
        const p = String(cita.Fecha).split('/');
        if (p.length < 3) return;
        const cDia = parseInt(p[0].trim(), 10);
        const cMes = p[1].trim().padStart(2, '0');
        const cAnio = p[2].trim();
        if (cMes !== mes || cAnio !== anio || isNaN(cDia)) return;

        const fechaIni = new Date(parseInt(cAnio, 10), parseInt(cMes, 10) - 1, cDia);
        if (isNaN(fechaIni.getTime()) || fechaIni >= hoyMid) {
            if (estado === 'abierta') return;
        }
        const fechaFin = estado === 'entregada' && fechaEntregaObj ? fechaEntregaObj : hoyMid;
        const dias = diffDiasCalendario(fechaIni, fechaFin);
        if (dias < 1) return;

        const folio = String(cita.Folio || '').trim().toUpperCase();
        const clave = `${folio || (cita.Cliente || '')}_${cita.Fecha}`;
        if (mapaSleepUnico.has(clave) && estado === 'abierta') return;

        const tipoRec = clasificarTipoRecepcionCita(cita, mapaTaller);
        const grupo = tipoRec === 'servicio' ? 'mantenimiento' : 'diag_rep';
        const dIn = `${String(cDia).padStart(2, '0')}/${cMes}`;
        const dOut = estado === 'entregada' && fechaEntregaObj
            ? `${String(fechaEntregaObj.getDate()).padStart(2, '0')}/${String(fechaEntregaObj.getMonth() + 1).padStart(2, '0')}`
            : 'Sigue en taller';

        const obsRaw = [
            cita.observaciones,
            cita.Observaciones,
            cita.comentario,
            cita.comentarios,
            cita.comentarioAsesor,
            cita.nota
        ].filter(Boolean).map(s => String(s).trim()).filter(Boolean).join(' · ');

        const techRaw = String(cita.tecnico || cita.tecnico_ultimo_comentario || '').trim();
        const techNom = techRaw ? techRaw.charAt(0).toUpperCase() + techRaw.slice(1).toLowerCase() : '';
        const bitacora = Array.isArray(cita.bitacora_taller) ? cita.bitacora_taller : [];
        const ultBit = bitacora.length > 0 ? bitacora[bitacora.length - 1] : null;
        const ultComTec = String(cita.ultimo_comentario_tecnico || ultBit?.comentario || '').trim();
        const minsNeto = Math.round(Number(cita.tiempo_trabajado_ms || 0) / 60000);

        mapaSleepUnico.set(clave, {
            clave,
            folio: folio || '—',
            cliente: String(cita.Cliente || cita.cliente || 'Sin cliente'),
            telefono: String(cita.Telefono || cita.telefono || cita.celular || '').trim(),
            asesor: normalizarNombreAsesorRecepcion(cita.Asesor || cita.asesor),
            vehiculoCorto: modeloCortoSleeping(cita.Vehiculo || cita.vehiculo),
            vehiculoFull: String(cita.Vehiculo || cita.vehiculo || ''),
            placas: String(cita.Placas || cita.placas || 'S/P').toUpperCase(),
            servicio: String(cita.Servicio || cita.servicio || '—'),
            observaciones: obsRaw,
            tecnico: techNom,
            estadoTaller: String(cita.estado_taller || '').toLowerCase(),
            pausaMotivo: String(cita.pausa_motivo || '').trim(),
            pausaHora: String(cita.pausa_hora || '').trim(),
            ultimoComentarioTecnico: ultComTec,
            ultimaHoraComentario: String(cita.ultima_hora_comentario || (ultBit ? `${ultBit.fecha || ''} ${ultBit.hora || ''}`.trim() : '')).trim(),
            minsTrabajadosNeto: minsNeto,
            bitacoraTaller: bitacora,
            grupo,
            tipoRec,
            estado,
            fechaIni,
            fechaFin,
            ingresoTxt: dIn,
            salidaTxt: dOut,
            diasEstancia: dias
        });
    };

    // 1. Entregadas que durmieron >= 1 día en historial_completado
    Object.values(window.datosHistorialRaw || {}).forEach(h => {
        if (!h || !h.Fecha || !h.timestampEntrega) return;
        const asis = String(h.asistio || '').toLowerCase().trim();
        if (asis === 'no' || asis === 'no show') return;
        const fEnt = new Date(Number(h.timestampEntrega));
        if (isNaN(fEnt.getTime())) return;
        registrarUnidadSleep(h, 'entregada', fEnt);
    });

    // 2. Abiertas actuales en citas_diarias
    todasCitas.forEach(c => {
        if (!c || !c.Fecha || c.oculto) return;
        const asis = String(c.asistio || '').toLowerCase().trim();
        if (asis === 'no' || asis === 'no show') return;
        registrarUnidadSleep(c, 'abierta', null);
    });

    const listaSleep = Array.from(mapaSleepUnico.values()).sort((a, b) => {
        if (a.estado !== b.estado) return a.estado === 'abierta' ? -1 : 1;
        return b.diasEstancia - a.diasEstancia || a.fechaIni - b.fechaIni;
    });
    window.datosSleepingDetalle = listaSleep;

    // Construir ocupación nocturna real día a día (permite detectar si es el mismo carro varios días)
    const totalDiasMes = new Date(anioNum, mesNum + 1, 0).getDate();
    const esMesActual = (hoyDate.getFullYear() === anioNum && hoyDate.getMonth() === mesNum);
    const ultimoDiaEval = esMesActual ? Math.max(1, hoyDate.getDate() - 1) : totalDiasMes;

    const sleepLabels = [];
    const sleepDiasNumeros = [];
    const sleepMantConteos = [];
    const sleepDiagRepConteos = [];
    const sleepTotConteos = [];
    const carrosPorDia = [];
    const mantCarrosPorDia = [];
    const diagRepCarrosPorDia = [];

    for (let dNum = 1; dNum <= ultimoDiaEval; dNum++) {
        const dObj = new Date(anioNum, mesNum, dNum);
        const diaSem = dObj.getDay();
        if (diaSem === 0) continue; // Excluir domingos

        let cntM = 0;
        let cntDR = 0;
        const carrosEseDia = [];
        const carrosMantEseDia = [];
        const carrosDrEseDia = [];

        listaSleep.forEach(u => {
            const fFinMid = new Date(u.fechaFin.getFullYear(), u.fechaFin.getMonth(), u.fechaFin.getDate());
            if (u.fechaIni <= dObj && dObj < fFinMid) {
                const diaN = diffDiasCalendario(u.fechaIni, dObj) + 1;
                const etq = `${u.vehiculoCorto} (${u.placas}) · Día ${diaN}${u.estado === 'abierta' ? ' [Abierto]' : ''}`;
                if (u.grupo === 'mantenimiento') {
                    cntM++;
                    carrosMantEseDia.push(etq);
                } else {
                    cntDR++;
                    carrosDrEseDia.push(etq);
                }
                carrosEseDia.push(etq);
            }
        });

        sleepLabels.push(`${nombresDia[diaSem]} ${dNum}`);
        sleepDiasNumeros.push(dNum);
        sleepMantConteos.push(cntM);
        sleepDiagRepConteos.push(cntDR);
        sleepTotConteos.push(cntM + cntDR);
        carrosPorDia.push(carrosEseDia);
        mantCarrosPorDia.push(carrosMantEseDia);
        diagRepCarrosPorDia.push(carrosDrEseDia);
    }

    const listaMantSleep = listaSleep.filter(u => u.grupo === 'mantenimiento');
    const listaDrSleep = listaSleep.filter(u => u.grupo === 'diag_rep');
    const abiertosHoy = listaSleep.filter(u => u.estado === 'abierta').length;
    const abiertosMantHoy = listaMantSleep.filter(u => u.estado === 'abierta').length;
    const abiertosDiagRepHoy = listaDrSleep.filter(u => u.estado === 'abierta').length;
    const promDias = listaSleep.length > 0
        ? (listaSleep.reduce((s, u) => s + u.diasEstancia, 0) / listaSleep.length)
        : 0;
    const promDiasMant = listaMantSleep.length > 0
        ? (listaMantSleep.reduce((s, u) => s + u.diasEstancia, 0) / listaMantSleep.length)
        : 0;
    const promDiasDiagRep = listaDrSleep.length > 0
        ? (listaDrSleep.reduce((s, u) => s + u.diasEstancia, 0) / listaDrSleep.length)
        : 0;

    window.datosSleepingGrafica = {
        labels: sleepLabels,
        diasNumeros: sleepDiasNumeros,
        conteos: sleepTotConteos,
        mantConteos: sleepMantConteos,
        diagRepConteos: sleepDiagRepConteos,
        carrosPorDia,
        mantCarrosPorDia,
        diagRepCarrosPorDia,
        abiertosHoy,
        abiertosMantHoy,
        abiertosDiagRepHoy,
        promDias,
        promDiasMant,
        promDiasDiagRep
    };

    if (typeof window.renderizarTablasSleepingOver === 'function') {
        window.renderizarTablasSleepingOver();
    }

    window.citasMantRecibidosActual = mantRecibidos;

    if (document.getElementById('taller-citas-tot')) document.getElementById('taller-citas-tot').innerText = totCitas;
    const pctAsist = totCitas > 0 ? Math.round((citasRecibidas / totCitas) * 100) : 0;
    const elAsistSub = document.getElementById('citas-kpi-asist-sub');
    if (elAsistSub) {
        const extraSC = totSinCita > 0 ? ` · SC: ${totSinCita}` : '';
        const extraPend = citasPendientes > 0 ? ` · Pend: ${citasPendientes}` : '';
        elAsistSub.innerText = `Rec: ${citasRecibidas} (${pctAsist}%)${extraSC}${extraPend}`;
    }

    if (document.getElementById('citas-mant-recibidos')) document.getElementById('citas-mant-recibidos').innerText = mantRecibidos;
    if (document.getElementById('citas-diag-rep')) document.getElementById('citas-diag-rep').innerText = diagRecibidos + repRecibidos;
    if (document.getElementById('citas-diag-rep-sub')) document.getElementById('citas-diag-rep-sub').innerText = `D:${diagRecibidos} · R:${repRecibidos}`;

    if (document.getElementById('taller-noshow-tot')) document.getElementById('taller-noshow-tot').innerText = totNoShow;
    if (document.getElementById('taller-reagendadas')) document.getElementById('taller-reagendadas').innerText = window.citasReagendadasArray.length;
    if (document.getElementById('taller-perdidas')) document.getElementById('taller-perdidas').innerText = window.citasPerdidasArray.length;

    const pctNoShow = totCitas > 0 ? (totNoShow / totCitas) * 100 : 0;
    const elNoShowPill = document.getElementById('citas-noshow-pct-pill');
    if (elNoShowPill) {
        elNoShowPill.innerText = pctNoShow.toFixed(1) + '%';
        elNoShowPill.className = `kpi-pct-pill ${pctNoShow > 5 ? 'pct-alerta' : 'pct-ok'}`;
    }

    const mantFact = window.parseNumero(window.totalServiciosAsesores);
    if (document.getElementById('citas-mant-facturados')) document.getElementById('citas-mant-facturados').innerText = mantFact;
    const elFactSub = document.getElementById('citas-mant-fact-sub');
    if (elFactSub) {
        elFactSub.innerText = mantRecibidos > 0
            ? `${Math.round((mantFact / mantRecibidos) * 100)}% vs rec.`
            : 'Asesores';
    }
    const elDashPct = document.getElementById('dash-noshow-pct');
    if (elDashPct) {
        elDashPct.innerText = pctNoShow.toFixed(1) + '%';
        elDashPct.style.color = pctNoShow > 5 ? 'var(--color-error)' : 'var(--color-ok)';
    }
    const elDashTot = document.getElementById('dash-citas-tot');
    if (elDashTot) elDashTot.innerText = `${totCitas} citas (${totNoShow} No Show)`;

    const itemsMotivos = Object.entries(motivosCount)
        .map(([motivo, info]) => ({
            motivo,
            total: info.total || 0,
            reagendados: info.reagendados || 0,
            perdidos: info.perdidos || 0
        }))
        .sort((a, b) => b.total - a.total);

    window.datosNoShowRegistros = noShowRegistros;
    window.datosMotivosNoShowGrafica = {
        items: itemsMotivos,
        totalNoShow: totNoShow,
        totalReagendados: window.citasReagendadasArray.length,
        totalPerdidos: window.citasPerdidasArray.length
    };

    if (window.vistaAdminActual === 'citas') {
        if (typeof window.dibujarGraficaCitasDiarias === 'function') window.dibujarGraficaCitasDiarias();
        if (typeof window.dibujarGraficaNoShowDiarios === 'function') window.dibujarGraficaNoShowDiarios();
        if (typeof window.dibujarGraficaSleepingDiarios === 'function') window.dibujarGraficaSleepingDiarios();
        if (typeof window.dibujarGraficaMotivosNoShow === 'function') window.dibujarGraficaMotivosNoShow();
    }
    if (window.vistaAdminActual === 'asesores' && typeof window.calcularRecepcionYSleepingAsesores === 'function') {
        window.calcularRecepcionYSleepingAsesores();
    }
    if (window.vistaAdminActual === 'prepiking' && typeof window.renderizarPrepiking === 'function') {
        window.renderizarPrepiking();
    }
};

window.abrirModalDetalleUnidad = function (clave) {
    const u = window.mapaDetalleUnidades.get(clave);
    const modal = document.getElementById('unidad-detalle-modal');
    if (!u || !modal) return;

    const tit = document.getElementById('unidad-modal-titulo');
    const sub = document.getElementById('unidad-modal-sub');
    const meta = document.getElementById('unidad-modal-meta');
    const serv = document.getElementById('unidad-modal-servicio');
    const obsWrap = document.getElementById('unidad-modal-obs-wrap');
    const obsEl = document.getElementById('unidad-modal-obs');

    if (tit) tit.innerText = `${u.vehiculoCorto || 'Unidad'} · ${u.placas || 'S/P'}`;
    if (sub) {
        const vehFull = u.vehiculoFull && u.vehiculoFull.toUpperCase() !== (u.vehiculoCorto || '').toUpperCase()
            ? `${u.vehiculoFull} · `
            : '';
        sub.innerText = `${vehFull}Folio #${u.folio || '—'}`;
    }

    if (meta) {
        const chips = [
            { lbl: 'Cliente', val: u.cliente || 'Sin cliente' },
            { lbl: 'Asesor', val: u.asesor || 'Sin asignar' }
        ];
        if (u.tecnico) chips.push({ lbl: 'Técnico en Taller', val: u.tecnico });
        if (u.fechaTxt) chips.push({ lbl: 'Fecha / Ingreso', val: u.fechaTxt });
        if (u.estatusTxt) chips.push({ lbl: 'Estatus / Permanencia', val: u.estatusTxt });
        if (u.tipoTxt) chips.push({ lbl: 'Tipo', val: u.tipoTxt });
        if (u.minsTrabajadosNeto > 0) {
            const h = Math.floor(u.minsTrabajadosNeto / 60);
            const m = u.minsTrabajadosNeto % 60;
            chips.push({ lbl: 'Tiempo Neto Trabajado', val: h > 0 ? `${h}h ${m}m` : `${m} min` });
        }
        if (u.telefono) chips.push({ lbl: 'Teléfono', val: u.telefono });
        meta.innerHTML = chips.map(c =>
            `<div class="unidad-meta-chip"><span>${window.escapeHTML(c.lbl)}</span><strong>${window.escapeHTML(c.val)}</strong></div>`
        ).join('');
    }

    if (serv) serv.innerText = u.servicio || 'Sin descripción de servicio registrada.';

    // Bloque dedicado de Control de Taller y Bitácora por Voz del Técnico
    const tallerWrap = document.getElementById('unidad-modal-taller-wrap');
    const tallerEl = document.getElementById('unidad-modal-taller');
    if (tallerWrap && tallerEl) {
        const bit = Array.isArray(u.bitacoraTaller) ? u.bitacoraTaller : [];
        if (u.tecnico || u.ultimoComentarioTecnico || bit.length > 0) {
            let estadoBadge = 'Sin asignar';
            if (u.estadoTaller === 'pausado') estadoBadge = `⏸ Pausado${u.pausaMotivo ? ` (${u.pausaMotivo})` : ''}`;
            else if (u.estadoTaller === 'confirmado') estadoBadge = '🔧 Trabajando en bahía';
            else if (u.estadoTaller === 'asignado') estadoBadge = '⏳ Asignado (por aceptar)';
            else if (u.estadoTaller === 'terminado') estadoBadge = '✓ Trabajo terminado';

            let htmlT = `<div style="font-size:0.78rem; margin-bottom:8px;"><strong>Técnico:</strong> ${window.escapeHTML(u.tecnico || 'Sin asignar')} · <strong>Estado:</strong> ${window.escapeHTML(estadoBadge)}</div>`;
            if (bit.length > 0) {
                htmlT += `<div class="taller-bitacora-list">${bit.slice().reverse().map(b => {
                    const icono = b.tipo === 'pausa' ? '⏸' : (b.tipo === 'termino' ? '✓' : '▶');
                    const mot = b.motivo ? ` · <strong>${window.escapeHTML(b.motivo)}</strong>` : '';
                    const neto = b.minutos_acumulados > 0 ? ` · Neto: ${b.minutos_acumulados}m` : '';
                    return `<div class="taller-bitacora-item">
                        <div class="tbi-head">${icono} ${window.escapeHTML(b.tecnico || u.tecnico || 'Técnico')}${mot} <span style="color:var(--texto-secundario);">(${window.escapeHTML(b.fecha || '')} ${window.escapeHTML(b.hora || '')}${neto})</span></div>
                        <div class="tbi-body">${window.escapeHTML(b.comentario || '')}</div>
                    </div>`;
                }).join('')}</div>`;
            } else if (u.ultimoComentarioTecnico) {
                htmlT += `<div class="taller-bitacora-item"><div class="tbi-head">🎙️ Reporte técnico ${u.ultimaHoraComentario ? `(${window.escapeHTML(u.ultimaHoraComentario)})` : ''}</div><div class="tbi-body">${window.escapeHTML(u.ultimoComentarioTecnico)}</div></div>`;
            } else {
                htmlT += `<div style="font-size:0.76rem; color:var(--texto-secundario);">Aún sin comentario por voz registrado por el técnico.</div>`;
            }
            tallerEl.innerHTML = htmlT;
            tallerWrap.classList.remove('oculto');
        } else {
            tallerWrap.classList.add('oculto');
        }
    }

    // Buscar también comentarios compartidos del tablero de órdenes si coincide el folio
    let obsFinal = u.observaciones || '';
    if (!obsFinal && u.folio && window.DB_NOTAS_COMPARTIDAS) {
        const notaMatch = Object.entries(window.DB_NOTAS_COMPARTIDAS).find(([k]) =>
            String(k).toUpperCase().includes(String(u.folio).toUpperCase())
        );
        if (notaMatch && notaMatch[1]?.observaciones) {
            obsFinal = String(notaMatch[1].observaciones).trim();
        }
    }

    if (obsWrap && obsEl) {
        if (obsFinal) {
            obsEl.innerText = obsFinal;
            obsWrap.classList.remove('oculto');
        } else {
            obsWrap.classList.add('oculto');
        }
    }

    modal.style.display = 'flex';
};

window.renderizarTablasSleepingOver = function () {
    const lista = Array.isArray(window.datosSleepingDetalle) ? window.datosSleepingDetalle : [];
    // Solo las unidades que actualmente siguen en taller (>= 1 día)
    const abiertas = lista.filter(u => u.estado === 'abierta');

    const mantArr = abiertas.filter(u => u.grupo === 'mantenimiento');
    const drArr = abiertas.filter(u => u.grupo === 'diag_rep');

    abiertas.forEach(u => {
        const tipoLbl = u.tipoRec === 'servicio' ? 'Mantenimiento' : (u.tipoRec === 'diagnostico' ? 'Diagnóstico' : 'Reparación');
        window.mapaDetalleUnidades.set(`sleep_${u.clave}`, {
            folio: u.folio,
            cliente: u.cliente,
            telefono: u.telefono || '',
            asesor: u.asesor,
            vehiculoCorto: u.vehiculoCorto,
            vehiculoFull: u.vehiculoFull,
            placas: u.placas,
            servicio: u.servicio,
            observaciones: u.observaciones || '',
            tecnico: u.tecnico || '',
            estadoTaller: u.estadoTaller || '',
            pausaMotivo: u.pausaMotivo || '',
            ultimoComentarioTecnico: u.ultimoComentarioTecnico || '',
            ultimaHoraComentario: u.ultimaHoraComentario || '',
            minsTrabajadosNeto: u.minsTrabajadosNeto || 0,
            bitacoraTaller: u.bitacoraTaller || [],
            fechaTxt: `Ingresó ${u.ingresoTxt}`,
            estatusTxt: `🔴 Sigue en taller · ${u.diasEstancia} ${u.diasEstancia === 1 ? 'día' : 'días'}`,
            tipoTxt: tipoLbl
        });
    });

    const promTotal = abiertas.length > 0
        ? (abiertas.reduce((s, u) => s + u.diasEstancia, 0) / abiertas.length)
        : 0;
    const resumenTxt = abiertas.length > 0
        ? `${abiertas.length} en taller · Prom: ${promTotal.toFixed(1)} d`
        : '✓ 0 unidades rezagadas hoy';
    const resumenColor = abiertas.length > 0 ? 'var(--color-error)' : 'var(--color-ok)';

    ['citas-sleep-resumen-pill', 'dash-sleep-resumen-pill'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.innerText = resumenTxt;
            el.style.color = resumenColor;
        }
    });

    // En KPI Ejecutivo, si no hay ninguna unidad abierta, colapsar la grilla para ahorrar espacio
    const dashGrid = document.getElementById('dashSleepGrid');
    if (dashGrid) dashGrid.classList.toggle('oculto', abiertas.length === 0);

    const generarFilas = (arr, vacioMsg, mostrarTecnicoVoz = false) => {
        const cols = mostrarTecnicoVoz ? 6 : 4;
        if (arr.length === 0) {
            return `<tr><td colspan="${cols}" style="padding:14px; color:var(--texto-secundario);">${vacioMsg}</td></tr>`;
        }
        return arr.map(u => {
            const clsDias = u.diasEstancia >= 3 ? 'd-err' : (u.diasEstancia === 2 ? 'd-warn' : 'd-ok');
            const keyModal = `sleep_${u.clave}`;

            if (!mostrarTecnicoVoz) {
                return `<tr>
                    <td style="text-align:left;">
                        <button type="button" class="sleep-link-btn" data-unidad-key="${window.escapeHTML(keyModal)}" title="Clic para ver a qué llegó esta unidad">
                            <strong>${window.escapeHTML(u.vehiculoCorto)}</strong>
                            <span style="font-size:0.69rem; color:var(--texto-secundario);">${window.escapeHTML(u.placas)} · #${window.escapeHTML(u.folio)}</span>
                        </button>
                    </td>
                    <td style="text-align:left;">
                        <button type="button" class="sleep-link-btn" data-unidad-key="${window.escapeHTML(keyModal)}" title="Clic para ver a qué llegó esta unidad">
                            <span class="sleep-cli-nom" style="font-weight:600; font-size:0.76rem;">${window.escapeHTML(u.cliente)}</span>
                            <span style="font-size:0.68rem; color:var(--texto-secundario);">${window.escapeHTML(u.asesor)}</span>
                        </button>
                    </td>
                    <td style="font-size:0.74rem; white-space:nowrap;">${window.escapeHTML(u.ingresoTxt)}</td>
                    <td><span class="sleep-dias-pill ${clsDias}">${u.diasEstancia} ${u.diasEstancia === 1 ? 'día' : 'días'}</span></td>
                </tr>`;
            }

            let estPill = `<span class="tec-est-pill est-sin">⏳ Sin asignar</span>`;
            if (u.estadoTaller === 'pausado') {
                estPill = `<span class="tec-est-pill est-pausa" title="${window.escapeHTML(u.pausaMotivo || 'Pausado')}">⏸ ${window.escapeHTML(u.pausaMotivo || 'Pausado')}</span>`;
            } else if (u.estadoTaller === 'confirmado') {
                estPill = `<span class="tec-est-pill est-trab">🔧 Trabajando</span>`;
            } else if (u.estadoTaller === 'asignado') {
                estPill = `<span class="tec-est-pill est-asig">🕒 Por aceptar</span>`;
            } else if (u.estadoTaller === 'terminado') {
                estPill = `<span class="tec-est-pill est-fin">✓ Terminado</span>`;
            }

            const comTxt = u.ultimoComentarioTecnico
                ? (u.ultimoComentarioTecnico.length > 68 ? u.ultimoComentarioTecnico.slice(0, 68) + '…' : u.ultimoComentarioTecnico)
                : '';

            return `<tr>
                <td style="text-align:left;">
                    <button type="button" class="sleep-link-btn" data-unidad-key="${window.escapeHTML(keyModal)}" title="Clic para ver bitácora completa del técnico">
                        <strong>${window.escapeHTML(u.vehiculoCorto)}</strong>
                        <span style="font-size:0.69rem; color:var(--texto-secundario);">${window.escapeHTML(u.placas)} · Ing. ${window.escapeHTML(u.ingresoTxt)}</span>
                    </button>
                </td>
                <td style="text-align:left;">
                    <button type="button" class="sleep-link-btn" data-unidad-key="${window.escapeHTML(keyModal)}">
                        <span class="sleep-cli-nom" style="font-weight:600; font-size:0.75rem;">${window.escapeHTML(u.cliente)}</span>
                        <span style="font-size:0.68rem; color:var(--texto-secundario);">${window.escapeHTML(u.asesor)}</span>
                    </button>
                </td>
                <td style="text-align:left;">
                    <div style="font-weight:700; font-size:0.75rem;">${window.escapeHTML(u.tecnico || 'Sin asignar')}</div>
                    <div>${estPill}</div>
                </td>
                <td style="text-align:left; max-width:210px;">
                    <button type="button" class="sleep-link-btn" data-unidad-key="${window.escapeHTML(keyModal)}" title="${window.escapeHTML(u.ultimoComentarioTecnico || 'Sin comentario aún')}">
                        ${comTxt
                            ? `<span style="font-size:0.73rem; color:var(--texto-principal); line-height:1.3;">🎙️ ${window.escapeHTML(comTxt)}</span>`
                            : `<span style="font-size:0.71rem; color:var(--texto-secundario); font-style:italic;">Sin reporte técnico aún</span>`}
                    </button>
                </td>
                <td><span class="sleep-dias-pill ${clsDias}">${u.diasEstancia} ${u.diasEstancia === 1 ? 'día' : 'días'}</span></td>
                <td>
                    ${(() => {
                        const stats = typeof window.obtenerStatsChatUnidadAdmin === 'function'
                            ? window.obtenerStatsChatUnidadAdmin({ folio: u.folio, placas: u.placas, cliente: u.cliente })
                            : { total: 0, noLeidos: 0 };
                        const clsBtn = stats.noLeidos > 0 ? 'tiene-nuevos' : (stats.total > 0 ? 'tiene-hilo' : '');
                        const badge = stats.noLeidos > 0
                            ? `<span class="sleep-msg-badge unread">${stats.noLeidos > 9 ? '9+' : stats.noLeidos}</span>`
                            : (stats.total > 0 ? `<span class="sleep-msg-badge">${stats.total > 9 ? '9+' : stats.total}</span>` : '');
                        return `<button type="button" class="sleep-msg-btn ${clsBtn}" data-chat-unidad-key="${window.escapeHTML(keyModal)}" title="Preguntar al técnico (con copia al Jefe de Taller)">
                            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>
                            ${badge}
                        </button>`;
                    })()}
                </td>
            </tr>`;
        }).join('');
    };

    const pintarPar = (tbodyId, pillId, arr, vacioMsg, mostrarTecnicoVoz = false) => {
        const tbody = document.getElementById(tbodyId);
        const pill = document.getElementById(pillId);
        const prom = arr.length > 0 ? (arr.reduce((s, u) => s + u.diasEstancia, 0) / arr.length) : 0;

        if (pill) {
            pill.innerText = arr.length > 0 ? `${arr.length} uds · Prom: ${prom.toFixed(1)} d` : '0 uds';
            pill.style.color = arr.length > 0 ? 'var(--color-error)' : 'var(--color-ok)';
        }
        if (tbody) tbody.innerHTML = generarFilas(arr, vacioMsg, mostrarTecnicoVoz);
    };

    // Tablas en Citas y Retención
    pintarPar('tbody-sleep-mant', 'pill-sleep-mant', mantArr, 'Sin mantenimientos en taller (≥ 1 día).', false);
    pintarPar('tbody-sleep-diagrep', 'pill-sleep-diagrep', drArr, 'Sin reparaciones/diagnósticos en taller (≥ 1 día).', true);

    // Tablas espejo en KPI Ejecutivo
    pintarPar('tbody-dash-sleep-mant', 'pill-dash-sleep-mant', mantArr, 'Sin mantenimientos rezagados hoy.', false);
    pintarPar('tbody-dash-sleep-diagrep', 'pill-dash-sleep-diagrep', drArr, 'Sin reparaciones/diagnósticos rezagados hoy.', true);
};
// #endregion

// #region 3.2 MODAL DETALLE DE CITAS (REAGENDADAS / PERDIDAS)
window.mostrarDetalleCitas = function (tipo) {
    const arr = tipo === 'reagendadas' ? window.citasReagendadasArray : window.citasPerdidasArray;
    const titulo = tipo === 'reagendadas' ? 'Citas Reagendadas' : 'Citas Perdidas Definitivas';
    const tituloEl = document.getElementById('modal-titulo');
    if (tituloEl) tituloEl.innerText = titulo;

    let html = "";
    if (!arr || arr.length === 0) {
        html = `<tr><td colspan="5" style="padding:20px; color:var(--texto-secundario);">No hay clientes en esta categoría para la fecha seleccionada.</td></tr>`;
    } else {
        arr.forEach(c => {
            const cliente = c.Cliente || c.cliente || c.Nombre || c.nombre || "SIN REGISTRO";
            const telefono = c.Telefono || c.telefono || c.celular || c.Placas || "SIN REGISTRO";
            const vehiculo = c.Vehiculo || c.vehiculo || c.Unidad || c.unidad || c.modelo || "SIN REGISTRO";
            const fechaOrig = c.Fecha || "SIN FECHA";
            const motivo = c.motivo || "No especificado";

            html += `<tr>
                <td style="text-align:left; font-weight:700;">${window.escapeHTML(cliente)}</td>
                <td>${window.escapeHTML(telefono)}</td>
                <td style="color:var(--texto-secundario);">${window.escapeHTML(vehiculo)}</td>
                <td>${window.escapeHTML(fechaOrig)}</td>
                <td style="color:var(--color-error); font-weight:600;">${window.escapeHTML(motivo)}</td>
            </tr>`;
        });
    }

    const tbody = document.getElementById('modal-tbody');
    if (tbody) tbody.innerHTML = html;
    const modal = document.getElementById('citas-modal');
    if (modal) modal.style.display = 'flex';
};
// #endregion

// #region 3.3 CALCULADORA DE RETENCIÓN Y CAPACIDAD
window.calcularRetencion = function () {
    const diasLV = window.parseNumero(document.getElementById('ret-dias-lv')?.value);
    const diasSab = window.parseNumero(document.getElementById('ret-dias-sab')?.value);
    const tecnicos = window.parseNumero(document.getElementById('ret-tecnicos')?.value);
    const objMant = window.parseNumero(document.getElementById('ret-obj-mant')?.value);
    const objOrd = window.parseNumero(document.getElementById('ret-obj-ord')?.value);

    localStorage.setItem('spiderRetencionConfig', JSON.stringify({
        lv: diasLV, sab: diasSab, tec: tecnicos, om: objMant, oo: objOrd
    }));

    const totalDiasTaller = diasLV + diasSab;
    const objDiario = totalDiasTaller > 0 ? (objMant / totalDiasTaller) : 0;
    const horasTotales = ((diasLV * 8.5) + (diasSab * 5.5)) * tecnicos;

    const mantReales = window.parseNumero(window.totalServiciosAsesores);
    const ordReales = window.objOrdenesFacturadas ? window.parseNumero(window.objOrdenesFacturadas['Normal']) : 0;

    const alcMant = objMant > 0 ? (mantReales / objMant) * 100 : 0;
    const alcOrd = objOrd > 0 ? (ordReales / objOrd) * 100 : 0;
    window.alcanceMantPct = alcMant;
    window.alcanceOrdPct = alcOrd;

    if (document.getElementById('ret-mant-real')) document.getElementById('ret-mant-real').innerText = mantReales;
    if (document.getElementById('citas-mant-facturados')) document.getElementById('citas-mant-facturados').innerText = mantReales;
    const elFactSub = document.getElementById('citas-mant-fact-sub');
    if (elFactSub) {
        elFactSub.innerText = `${alcMant.toFixed(0)}% meta`;
        elFactSub.style.color = alcMant >= 100 ? 'var(--color-ok)' : 'var(--color-error)';
    }
    if (document.getElementById('ret-alcance-mant')) {
        document.getElementById('ret-alcance-mant').innerText = alcMant.toFixed(1) + "%";
        document.getElementById('ret-alcance-mant').style.color = alcMant >= 100 ? 'var(--color-ok)' : 'var(--color-error)';
    }

    if (document.getElementById('ret-ord-real')) document.getElementById('ret-ord-real').innerText = ordReales;
    if (document.getElementById('ret-alcance-ord')) {
        document.getElementById('ret-alcance-ord').innerText = `${alcOrd.toFixed(0)}% meta`;
        document.getElementById('ret-alcance-ord').style.color = alcOrd >= 100 ? 'var(--color-ok)' : 'var(--color-error)';
    }

    if (document.getElementById('ret-obj-diario')) document.getElementById('ret-obj-diario').innerText = objDiario.toFixed(1);
    if (document.getElementById('ret-hrs-disp')) document.getElementById('ret-hrs-disp').innerText = horasTotales.toFixed(0) + " Hrs Disp.";
};
// #endregion

// #endregion

// #region 4. INICIALIZACIÓN Y LISTENERS EN TIEMPO REAL
document.addEventListener("DOMContentLoaded", () => {
    const selectDia = document.getElementById('select-dia-citas');
    const elMes = document.getElementById('select-mes');
    const elAnio = document.getElementById('select-anio');

    if (selectDia) selectDia.addEventListener('change', window.procesarDatosCitas);
    if (elMes) elMes.addEventListener('change', window.procesarDatosCitas);
    if (elAnio) elAnio.addEventListener('change', window.procesarDatosCitas);

    document.addEventListener('click', (e) => {
        const chatTrigger = e.target.closest('[data-chat-unidad-key]');
        if (chatTrigger && chatTrigger.dataset.chatUnidadKey) {
            e.stopPropagation();
            const u = window.mapaDetalleUnidades.get(chatTrigger.dataset.chatUnidadKey);
            if (u && typeof window.abrirChatUnidadAdmin === 'function') {
                window.abrirChatUnidadAdmin(u);
            }
            return;
        }
        const trigger = e.target.closest('[data-unidad-key]');
        if (trigger && trigger.dataset.unidadKey) {
            window.abrirModalDetalleUnidad(trigger.dataset.unidadKey);
        }
    });

    let timerCitasSync = null;
    const programarProcesarCitas = () => {
        if (timerCitasSync) clearTimeout(timerCitasSync);
        timerCitasSync = setTimeout(() => window.procesarDatosCitas(), 35);
    };

    if (window.DataHub) {
        window.DataHub.subscribe('citas_diarias', (val) => {
            window.datosCitasRaw = val || {};
            programarProcesarCitas();
            if (window.vistaAdminActual === 'ventas-perdidas' && typeof window.renderizarVentasPerdidasAdmin === 'function') {
                window.renderizarVentasPerdidasAdmin();
            }
        });

        window.DataHub.subscribe('historial_completado', (val) => {
            window.datosHistorialRaw = val || {};
            programarProcesarCitas();
        });

        window.DataHub.subscribe('kpi_taller', (val) => {
            window.datosTallerRaw = val || {};
            if (window.vistaAdminActual === 'asesores' && typeof window.calcularRecepcionYSleepingAsesores === 'function') {
                window.calcularRecepcionYSleepingAsesores();
            }
        });

        window.DataHub.subscribe('comisiones_app', ({ docs, empty }) => {
            if (empty || !docs) return;
            const live = {
                caratula: docs.datos_caratula || {},
                kpi_config: docs.kpi_config || {},
                kpi_data: docs.kpi_data || {},
                servicios: docs.servicios_data || {},
                historial: docs.historial_auditorias || {}
            };
            window.datosAsesoresLive = live;

            if (esMesActualSeleccionado()) {
                window.datosAsesores = live;
                window.construirTablasAsesores();
            }
        });
    }

    const conf = window.safeJSONParse(localStorage.getItem('spiderRetencionConfig'), null);
    if (conf) {
        if (document.getElementById('ret-dias-lv') && conf.lv !== undefined) document.getElementById('ret-dias-lv').value = conf.lv;
        if (document.getElementById('ret-dias-sab') && conf.sab !== undefined) document.getElementById('ret-dias-sab').value = conf.sab;
        if (document.getElementById('ret-tecnicos') && conf.tec !== undefined) document.getElementById('ret-tecnicos').value = conf.tec;
        if (document.getElementById('ret-obj-mant') && conf.om !== undefined) document.getElementById('ret-obj-mant').value = conf.om;
        if (document.getElementById('ret-obj-ord') && conf.oo !== undefined) document.getElementById('ret-obj-ord').value = conf.oo;
    }

    window.calcularRetencion();
});
// #endregion

// #region 5. MÓDULO PREPIKING (EN VIVO DESDE CITAS_DIARIAS)
window.modoPrepikingMes = false;
window.filtroPrepikingKPI = 'all'; // 'all' | 'citas' | 'extras' | 'asistieron' | 'noshow' | 'reincidentes'

function parsearFechaObjPrepiking(fechaStr) {
    const p = String(fechaStr || '').split('/');
    if (p.length < 3) return null;
    const d = parseInt(p[0].trim(), 10);
    const m = parseInt(p[1].trim(), 10);
    const a = parseInt(p[2].trim(), 10);
    if (isNaN(d) || isNaN(m) || isNaN(a)) return null;
    return new Date(a, m - 1, d);
}

function parsearFechaValorPrepiking(fechaStr) {
    const p = String(fechaStr || '').split('/');
    if (p.length < 3) return Number.MAX_SAFE_INTEGER;
    const d = p[0].trim().padStart(2, '0');
    const m = p[1].trim().padStart(2, '0');
    const a = p[2].trim();
    const num = parseInt(`${a}${m}${d}`, 10);
    return isNaN(num) ? Number.MAX_SAFE_INTEGER : num;
}

function formatearFechaCortaPrepiking(fechaStr) {
    const p = String(fechaStr || '').split('/');
    if (p.length < 2) return String(fechaStr || '');
    return `${p[0].trim().padStart(2, '0')}/${p[1].trim().padStart(2, '0')}`;
}

function parsearHoraMinutosPrepiking(horaStr) {
    const texto = String(horaStr || '').trim().toLowerCase();
    if (!texto) return Number.MAX_SAFE_INTEGER;

    const match = texto.match(/(\d{1,2})(?::(\d{2}))?/);
    if (!match) return Number.MAX_SAFE_INTEGER;

    let horas = parseInt(match[1], 10);
    const minutos = match[2] !== undefined ? parseInt(match[2], 10) : 0;
    if (isNaN(horas) || isNaN(minutos)) return Number.MAX_SAFE_INTEGER;

    const esPM = /(?:^|[\s\d])p\s*\.?\s*m\.?(?:\b|$)/i.test(texto);
    const esAM = /(?:^|[\s\d])a\s*\.?\s*m\.?(?:\b|$)/i.test(texto);

    if (esPM && horas < 12) horas += 12;
    else if (esAM && horas === 12) horas = 0;

    return (horas * 60) + minutos;
}

function obtenerTipoIngresoPrepiking(cita) {
    const rawTipo = String(cita?.TipoIngreso || '').toUpperCase().trim();
    const rawAsesor = String(cita?.Asesor || cita?.asesor || '').toUpperCase();
    const rawServicio = String(cita?.Servicio || cita?.servicio || '').toUpperCase();
    const rawFolio = String(cita?.Folio || '').toUpperCase().trim();

    if (
        rawTipo.includes('GARANT') ||
        rawAsesor.includes('[GARANT') ||
        rawAsesor.includes('GARANTÍA') ||
        rawAsesor.includes('GARANTIA') ||
        rawServicio.includes('GARANTÍA') ||
        rawServicio.includes('GARANTIA') ||
        /^G\d+/.test(rawFolio)
    ) {
        return 'GARANTÍA';
    }
    if (
        rawTipo.includes('SIN CITA') ||
        rawTipo.includes('WALK') ||
        rawAsesor.includes('[SIN CITA') ||
        rawServicio.includes('SIN CITA')
    ) {
        return 'SIN CITA';
    }
    return rawTipo || 'CITA';
}

function esExtraPrepiking(cita) {
    const tipo = obtenerTipoIngresoPrepiking(cita);
    return tipo === 'GARANTÍA' || tipo === 'SIN CITA' || tipo.includes('GARANT') || tipo.includes('SIN CITA');
}

function esNoShowPrepiking(cita) {
    const asistio = String(cita?.asistio || '').toLowerCase().trim();
    return asistio === 'no' || asistio === 'no show';
}

function esAsistioPrepiking(cita) {
    if (esNoShowPrepiking(cita)) return false;
    if (cita?.asistio === true) return true;
    const asistio = String(cita?.asistio || '').toLowerCase().trim();
    return asistio === 'sí' || asistio === 'si' || asistio.startsWith('sí ') || asistio.startsWith('si ') || asistio.startsWith('asist') || asistio.startsWith('lleg');
}

function fueReagendadaPrepiking(cita) {
    if (cita?.reagendo === true) return true;
    const reag = String(cita?.reagendo || '').toLowerCase().trim();
    return reag === 'sí' || reag === 'si' || reag === 'yes';
}

function normalizarTextoClave(str) {
    return String(str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/\s+/g, ' ')
        .trim();
}

function obtenerClavesClientePrepiking(cita) {
    const placas = normalizarTextoClave(cita?.Placas || cita?.placas).replace(/[^A-Z0-9]/g, '');
    const placasInvalidas = new Set(['', 'NA', 'SN', 'NONE', 'SINPLACA', 'SINPLACAS', 'PENDIENTE', '0000', 'XXXX']);
    const placaValida = (placas.length >= 4 && !placasInvalidas.has(placas)) ? placas : '';

    const telDigitos = String(cita?.Telefono || cita?.telefono || cita?.celular || '').replace(/\D/g, '');
    const telValido = telDigitos.length >= 7 ? telDigitos.slice(-10) : '';

    const cliente = normalizarTextoClave(cita?.Cliente || cita?.cliente || cita?.Nombre || cita?.nombre);
    const clientesInvalidos = new Set(['', 'NA', 'SIN REGISTRO', 'PENDIENTE', 'CLIENTE', 'MOSTRADOR', 'PUBLICO GENERAL']);
    const clienteValido = (cliente.length >= 4 && !clientesInvalidos.has(cliente)) ? cliente : '';

    return { placa: placaValida, tel: telValido, cliente: clienteValido };
}

function construirIndiceAnalisisNoShow() {
    const porPlaca = new Map();
    const porTel = new Map();
    const porCliente = new Map();

    const agregar = (mapa, clave, item) => {
        if (!clave) return;
        if (!mapa.has(clave)) mapa.set(clave, []);
        mapa.get(clave).push(item);
    };

    Object.values(window.datosCitasRaw || {}).forEach(cita => {
        if (!cita || !cita.Fecha) return;
        const fechaDate = parsearFechaObjPrepiking(cita.Fecha);
        if (!fechaDate) return;

        const claves = obtenerClavesClientePrepiking(cita);
        const item = {
            cita,
            fechaDate,
            fechaVal: parsearFechaValorPrepiking(cita.Fecha),
            fechaCorta: formatearFechaCortaPrepiking(cita.Fecha),
            horaMin: parsearHoraMinutosPrepiking(cita.Hora),
            esNoShow: esNoShowPrepiking(cita),
            asistio: esAsistioPrepiking(cita)
        };

        agregar(porPlaca, claves.placa, item);
        agregar(porTel, claves.tel, item);
        agregar(porCliente, claves.cliente, item);
    });

    return { porPlaca, porTel, porCliente };
}

function analizarHistorialClientePrepiking(cita, indice) {
    const fechaActual = parsearFechaObjPrepiking(cita?.Fecha);
    if (!fechaActual || !indice) {
        return { tieneAlerta: false, vecesNoShow: 0, noShowsPrevios: [], regresoPosterior: null };
    }

    const claves = obtenerClavesClientePrepiking(cita);
    const relacionadosSet = new Set();

    if (claves.placa && indice.porPlaca.has(claves.placa)) {
        indice.porPlaca.get(claves.placa).forEach(r => relacionadosSet.add(r));
    }
    if (claves.tel && indice.porTel.has(claves.tel)) {
        indice.porTel.get(claves.tel).forEach(r => relacionadosSet.add(r));
    }
    if (claves.cliente && indice.porCliente.has(claves.cliente)) {
        indice.porCliente.get(claves.cliente).forEach(r => relacionadosSet.add(r));
    }

    const actualVal = parsearFechaValorPrepiking(cita.Fecha);
    const actualHora = parsearHoraMinutosPrepiking(cita.Hora);
    const actualNoShow = esNoShowPrepiking(cita);

    // Ventana inteligente: mes actual + hasta 15 días del mes anterior / hasta día 15 del mes siguiente
    const anio = fechaActual.getFullYear();
    const mes = fechaActual.getMonth();
    const inicioVentanaAtras = new Date(anio, mes, 1 - 15);
    const finVentanaAdelante = new Date(anio, mes + 1, 15, 23, 59, 59);

    const ordenados = Array.from(relacionadosSet)
        .filter(r => r.cita !== cita)
        .sort((a, b) => (a.fechaVal - b.fechaVal) || (a.horaMin - b.horaMin));

    const noShowsPrevios = ordenados.filter(r =>
        r.esNoShow &&
        r.fechaDate >= inicioVentanaAtras &&
        (r.fechaVal < actualVal || (r.fechaVal === actualVal && r.horaMin < actualHora))
    );

    const regresosPosteriores = ordenados.filter(r =>
        r.fechaDate <= finVentanaAdelante &&
        (r.fechaVal > actualVal || (r.fechaVal === actualVal && r.horaMin > actualHora))
    );

    const vecesNoShow = actualNoShow ? (noShowsPrevios.length + 1) : noShowsPrevios.length;
    const regresoPosterior = actualNoShow && regresosPosteriores.length > 0 ? regresosPosteriores[0] : null;
    const esReincidenteNoShow = actualNoShow && vecesNoShow >= 2;
    const esRegresoTrasNoShow = !actualNoShow && noShowsPrevios.length > 0;
    const tieneAlerta = esReincidenteNoShow || esRegresoTrasNoShow || Boolean(regresoPosterior);

    return {
        tieneAlerta,
        esReincidenteNoShow,
        esRegresoTrasNoShow,
        vecesNoShow,
        noShowsPrevios,
        regresoPosterior
    };
}

function actualizarEstilosFiltrosPrepiking() {
    const filtro = window.filtroPrepikingKPI || 'all';

    document.querySelectorAll('#prepTopStrip [data-prep-filter]').forEach(card => {
        const tipo = card.dataset.prepFilter;
        const activo = tipo === filtro;
        card.classList.toggle('kpi-activo', activo && tipo !== 'noshow');
        card.classList.toggle('kpi-activo-error', activo && tipo === 'noshow');
    });

    const btnNoShow = document.getElementById('btnPrepikingNoShow');
    if (btnNoShow) {
        const activo = filtro === 'noshow';
        btnNoShow.style.background = activo ? 'var(--color-error)' : '';
        btnNoShow.style.color = activo ? '#ffffff' : '';
        btnNoShow.style.borderColor = activo ? 'var(--color-error)' : '';
    }

    const btnReinc = document.getElementById('btnPrepikingReincidentes');
    if (btnReinc) {
        const activo = filtro === 'reincidentes';
        btnReinc.style.background = activo ? '#c2410c' : '';
        btnReinc.style.color = activo ? '#ffffff' : '';
        btnReinc.style.borderColor = activo ? '#c2410c' : '';
    }

    const btnMes = document.getElementById('btnPrepikingMes');
    if (btnMes) {
        btnMes.style.background = window.modoPrepikingMes ? 'var(--texto-principal)' : '';
        btnMes.style.color = window.modoPrepikingMes ? '#ffffff' : '';
        btnMes.style.borderColor = window.modoPrepikingMes ? 'var(--texto-principal)' : '';
    }
}

window.seleccionarFiltroPrepikingKPI = function (nuevoFiltro) {
    if (nuevoFiltro === 'all' || window.filtroPrepikingKPI === nuevoFiltro) {
        window.filtroPrepikingKPI = 'all';
    } else {
        window.filtroPrepikingKPI = nuevoFiltro;
    }
    actualizarEstilosFiltrosPrepiking();
    window.renderizarPrepiking();
};

window.renderizarPrepiking = function () {
    const tbody = document.getElementById('tbody-prepiking-admin');
    if (!tbody) return;

    const inputFecha = document.getElementById('prepiking-fecha');
    const buscar = (document.getElementById('prepiking-buscar')?.value || '').trim().toLowerCase();
    const mesSel = document.getElementById('select-mes')?.value || '01';
    const anioSel = document.getElementById('select-anio')?.value || '2026';

    let fechaFiltro = '';
    if (!window.modoPrepikingMes && inputFecha?.value) {
        const [a, m, d] = inputFecha.value.split('-');
        fechaFiltro = `${d}/${m}/${a}`;
    }

    const hist = window.prepHistRango || { active: false, fromISO: '', toISO: '', text: '' };
    const histFromInt = hist.active && hist.fromISO ? parseInt(hist.fromISO.replace(/-/g, ''), 10) : 0;
    const histToInt = hist.active && hist.toISO ? parseInt(hist.toISO.replace(/-/g, ''), 10) : 0;
    const histTxt = hist.active && hist.text ? hist.text.trim().toLowerCase() : '';

    const indiceAnalisis = construirIndiceAnalisisNoShow();

    const listaBase = Object.values(window.datosCitasRaw || {}).filter(c => {
        if (!c || !c.Fecha) return false;
        const p = String(c.Fecha).split('/');
        if (p.length < 3) return false;
        const fNorm = `${p[0].trim().padStart(2, '0')}/${p[1].trim().padStart(2, '0')}/${p[2].trim()}`;
        const fInt = parsearFechaValorPrepiking(fNorm);

        if (hist.active) {
            if (histFromInt && fInt < histFromInt) return false;
            if (histToInt && fInt > histToInt) return false;
            if (histTxt) {
                const hayH = `${c.Folio || ''} ${c.Cliente || c.cliente || ''} ${c.Placas || ''} ${c.Vehiculo || c.vehiculo || ''} ${c.Asesor || ''} ${c.Servicio || c.servicio || ''}`.toLowerCase();
                if (!hayH.includes(histTxt)) return false;
            }
        } else if (window.modoPrepikingMes) {
            if (p[1].trim().padStart(2, '0') !== mesSel || p[2].trim() !== anioSel) return false;
        } else if (fechaFiltro && fNorm !== fechaFiltro) {
            return false;
        }

        if (buscar) {
            const texto = `${c.Folio || ''} ${c.Cliente || c.cliente || ''} ${c.Placas || ''} ${c.Vehiculo || c.vehiculo || ''} ${c.Asesor || ''} ${c.Servicio || c.servicio || ''}`.toLowerCase();
            if (!texto.includes(buscar)) return false;
        }
        return true;
    }).sort((a, b) => {
        const diffFecha = parsearFechaValorPrepiking(a.Fecha) - parsearFechaValorPrepiking(b.Fecha);
        if (diffFecha !== 0) return diffFecha;

        const diffHora = parsearHoraMinutosPrepiking(a.Hora) - parsearHoraMinutosPrepiking(b.Hora);
        if (diffHora !== 0) return diffHora;

        return String(a.Folio || '').localeCompare(String(b.Folio || ''), 'es', { numeric: true });
    });

    const analisisPorCita = new Map();
    let cCitas = 0, cExtras = 0, cGarantias = 0, cSinCita = 0;
    let cAsist = 0, cNoShow = 0, cReag = 0, cNoReag = 0;
    let cReincidentes = 0, cRegresosNoShow = 0, cTotalAlertas = 0;

    listaBase.forEach(c => {
        const tipo = obtenerTipoIngresoPrepiking(c);
        if (tipo === 'GARANTÍA') {
            cExtras++;
            cGarantias++;
        } else if (tipo === 'SIN CITA' || tipo.includes('SIN CITA')) {
            cExtras++;
            cSinCita++;
        } else {
            cCitas++;
        }

        if (esAsistioPrepiking(c)) {
            cAsist++;
        } else if (esNoShowPrepiking(c)) {
            cNoShow++;
            if (fueReagendadaPrepiking(c)) cReag++;
            else cNoReag++;
        }

        const analisis = analizarHistorialClientePrepiking(c, indiceAnalisis);
        analisisPorCita.set(c, analisis);
        if (analisis.esReincidenteNoShow) cReincidentes++;
        if (analisis.esRegresoTrasNoShow || analisis.regresoPosterior) cRegresosNoShow++;
        if (analisis.tieneAlerta) cTotalAlertas++;
    });

    const totalLista = listaBase.length;
    const pctNoShow = totalLista > 0 ? (cNoShow / totalLista) * 100 : 0;
    const pctAsist = totalLista > 0 ? (cAsist / totalLista) * 100 : 0;
    const etiquetaPeriodo = window.modoPrepikingMes ? 'del mes' : 'del día';

    if (document.getElementById('prep-tot')) document.getElementById('prep-tot').innerText = totalLista;
    if (document.getElementById('prep-citas')) document.getElementById('prep-citas').innerText = cCitas;
    if (document.getElementById('prep-extras')) document.getElementById('prep-extras').innerText = cExtras;
    if (document.getElementById('prep-extras-gar')) document.getElementById('prep-extras-gar').innerText = cGarantias;
    if (document.getElementById('prep-extras-sc')) document.getElementById('prep-extras-sc').innerText = cSinCita;
    if (document.getElementById('prep-asist')) document.getElementById('prep-asist').innerText = cAsist;
    if (document.getElementById('prep-asist-sub')) {
        document.getElementById('prep-asist-sub').innerText = `${pctAsist.toFixed(1)}% asistencia`;
    }
    if (document.getElementById('prep-noshow')) document.getElementById('prep-noshow').innerText = cNoShow;
    const elNoShowPct = document.getElementById('prep-noshow-pct');
    if (elNoShowPct) {
        elNoShowPct.innerText = `${pctNoShow.toFixed(1)}%`;
        elNoShowPct.classList.toggle('pct-ok', pctNoShow <= 5);
    }
    if (document.getElementById('prep-noshow-pct-lbl')) {
        document.getElementById('prep-noshow-pct-lbl').innerText = `${pctNoShow.toFixed(1)}% ${etiquetaPeriodo}`;
    }
    if (document.getElementById('prep-noshow-reag')) document.getElementById('prep-noshow-reag').innerText = cReag;
    if (document.getElementById('prep-noshow-noreag')) document.getElementById('prep-noshow-noreag').innerText = cNoReag;

    // Indicador inline compacto de análisis No Show
    const resumenEl = document.getElementById('prep-analisis-resumen');
    if (resumenEl) {
        if (cTotalAlertas === 0) {
            resumenEl.innerHTML = '';
        } else {
            const partes = [];
            if (cReincidentes > 0) {
                partes.push(`<span class="badge-tipo badge-reincidente-critico">${cReincidentes} reinc.</span>`);
            }
            if (cRegresosNoShow > 0) {
                partes.push(`<span class="badge-tipo badge-retorno">${cRegresosNoShow} regreso${cRegresosNoShow > 1 ? 's' : ''}</span>`);
            }
            resumenEl.innerHTML = partes.join(' ');
        }
    }
    const btnReinc = document.getElementById('btnPrepikingReincidentes');
    if (btnReinc) btnReinc.innerText = `Alertas (${cTotalAlertas})`;

    actualizarEstilosFiltrosPrepiking();

    // Aplicar filtro KPI activo
    const filtro = window.filtroPrepikingKPI || 'all';
    const lista = listaBase.filter(c => {
        if (filtro === 'citas') return !esExtraPrepiking(c);
        if (filtro === 'extras') return esExtraPrepiking(c);
        if (filtro === 'asistieron') return esAsistioPrepiking(c);
        if (filtro === 'noshow') return esNoShowPrepiking(c);
        if (filtro === 'reincidentes') return Boolean(analisisPorCita.get(c)?.tieneAlerta);
        return true;
    });

    if (lista.length === 0) {
        const mensajes = {
            citas: 'Sin unidades Con Cita para este filtro.',
            extras: 'Sin unidades Sin Cita ni Garantías para este filtro.',
            asistieron: 'Sin unidades que hayan asistido para este filtro.',
            noshow: 'Sin registros No Show para este filtro.',
            reincidentes: 'Sin alertas de reincidencia No Show para este filtro.'
        };
        const msgVacio = mensajes[filtro] || 'Sin unidades para este filtro.';
        tbody.innerHTML = `<tr><td colspan="8" style="padding:18px; color:var(--texto-secundario);">${msgVacio}</td></tr>`;
        return;
    }

    tbody.innerHTML = lista.map((c, idx) => {
        const tipo = obtenerTipoIngresoPrepiking(c);
        const badgeCls = tipo.includes('GARANT') ? 'badge-garantia' : (tipo.includes('SIN') ? 'badge-sincita' : 'badge-cita');
        const noShow = esNoShowPrepiking(c);
        const asistio = esAsistioPrepiking(c);
        const reagendada = fueReagendadaPrepiking(c);
        const analisis = analisisPorCita.get(c) || { tieneAlerta: false, noShowsPrevios: [] };

        const asistRaw = String(c.asistio || 'Pendiente').trim();
        const asistLabel = noShow ? 'No Show' : (asistio ? (asistRaw || 'Sí') : asistRaw);
        const colorAsist = asistio
            ? 'var(--color-ok)'
            : (noShow ? 'var(--color-error)' : 'var(--texto-secundario)');

        const badgesSeguimiento = [];
        const detallesSeguimiento = [];

        if (noShow) {
            badgesSeguimiento.push(
                reagendada
                    ? `<span class="badge-tipo badge-reagendado">Reag.</span>`
                    : `<span class="badge-tipo badge-noreagendado">Perd.</span>`
            );
            if (analisis.vecesNoShow >= 2) {
                const clsReinc = analisis.vecesNoShow >= 3 ? 'badge-reincidente-critico' : 'badge-reincidente';
                badgesSeguimiento.push(`<span class="badge-tipo ${clsReinc}">${analisis.vecesNoShow}ª NS</span>`);
                const fechasPrev = analisis.noShowsPrevios.map(r => r.fechaCorta).join(', ');
                detallesSeguimiento.push(`Prev: ${window.escapeHTML(fechasPrev)}`);
            }
            if (analisis.regresoPosterior) {
                const reg = analisis.regresoPosterior;
                const clsReg = reg.esNoShow ? 'badge-noreagendado' : (reg.asistio ? 'badge-reagendado' : 'badge-retorno');
                badgesSeguimiento.push(`<span class="badge-tipo ${clsReg}">Volvió ${window.escapeHTML(reg.fechaCorta)}</span>`);
            }
        } else {
            if (reagendada) {
                badgesSeguimiento.push(`<span class="badge-tipo badge-reagendado">Reag.</span>`);
            }
            if (analisis.esRegresoTrasNoShow) {
                const nPrev = analisis.noShowsPrevios.length;
                const clsPrev = nPrev >= 2 ? 'badge-reincidente-critico' : 'badge-retorno';
                badgesSeguimiento.push(`<span class="badge-tipo ${clsPrev}">Regreso (${nPrev} NS)</span>`);
            }
        }

        const rp = c.refacciones_prepiking;
        let celdaRef = `<span class="badge-tipo" style="background:#ece8dc; color:#5c5950;">⏳ Pend.</span>`;
        if (rp && rp.estatus === 'confirmada') {
            celdaRef = `<span class="badge-tipo badge-reagendado">✓ Conf.</span>`;
        } else if (rp && rp.estatus === 'rechazada') {
            celdaRef = `<span class="badge-tipo badge-noreagendado">✕ Rech.</span>${rp.faltante ? `<div class="prep-seguimiento-detalle" style="color:var(--color-error);">${window.escapeHTML(rp.faltante)}</div>` : ''}`;
        }

        const estiloFila = (rp && rp.estatus === 'rechazada')
            ? 'background:#fff2f1;'
            : (noShow
                ? (analisis.vecesNoShow >= 2 ? 'background:#fef0f0;' : 'background:#fff7f7;')
                : (analisis.esRegresoTrasNoShow ? 'background:#f7faff;' : ''));

        const vehCorto = modeloCortoSleeping(c.Vehiculo || c.vehiculo);
        const vehFull = String(c.Vehiculo || c.vehiculo || '-');
        const placas = String(c.Placas || 'S/P').toUpperCase();
        const asesorCorto = normalizarNombreAsesorRecepcion(c.Asesor || c.asesor);
        const servFull = String(c.Servicio || c.servicio || '—').trim();
        const servCorto = servFull.length > 42 ? `${servFull.slice(0, 41)}…` : servFull;
        const prepKey = `prep_${c.Folio || idx}_${c.Fecha || ''}_${idx}`;

        window.mapaDetalleUnidades.set(prepKey, {
            folio: String(c.Folio || '—'),
            cliente: String(c.Cliente || c.cliente || 'Sin cliente'),
            telefono: String(c.Telefono || c.telefono || c.celular || '').trim(),
            asesor: asesorCorto,
            vehiculoCorto: vehCorto,
            vehiculoFull: vehFull,
            placas,
            servicio: servFull,
            observaciones: [c.observaciones, c.Observaciones, c.comentario, c.motivo ? `Motivo No Show: ${c.motivo}` : ''].filter(Boolean).join(' · '),
            fechaTxt: `${c.Fecha || ''} · ${c.Hora || ''}`.trim(),
            estatusTxt: asistLabel,
            tipoTxt: tipo
        });

        const fechaExtra = window.modoPrepikingMes
            ? `<div style="font-size:0.66rem; color:var(--texto-secundario);">${window.escapeHTML(formatearFechaCortaPrepiking(c.Fecha))}</div>`
            : '';

        return `<tr style="${estiloFila}">
            <td style="white-space:nowrap;">
                <strong>${window.escapeHTML(c.Hora || '-')}</strong>
                ${fechaExtra}
                <div style="font-size:0.66rem; color:var(--texto-secundario);">#${window.escapeHTML(c.Folio || '-')}</div>
            </td>
            <td style="text-align:left; white-space:nowrap;">${window.escapeHTML(asesorCorto)}</td>
            <td><span class="badge-tipo ${badgeCls}">${window.escapeHTML(tipo)}</span></td>
            <td style="text-align:left; font-weight:600;">${window.escapeHTML(c.Cliente || c.cliente || '-')}</td>
            <td style="text-align:left; white-space:nowrap;">
                <strong title="${window.escapeHTML(vehFull)}">${window.escapeHTML(vehCorto)}</strong>
                <div style="font-size:0.68rem; color:var(--texto-secundario);">${window.escapeHTML(placas)}</div>
            </td>
            <td style="text-align:left;">
                <button type="button" class="prep-serv-btn" data-unidad-key="${window.escapeHTML(prepKey)}" title="Clic para leer completo">
                    ${window.escapeHTML(servCorto)}${servFull.length > 42 ? `<span class="prep-serv-mas">ver +</span>` : ''}
                </button>
            </td>
            <td>${celdaRef}</td>
            <td>
                <div style="color:${colorAsist}; font-weight:700; font-size:0.75rem;">${window.escapeHTML(asistLabel)}</div>
                ${badgesSeguimiento.length > 0 ? `<div style="display:flex; gap:3px; flex-wrap:wrap; justify-content:center; margin-top:2px;">${badgesSeguimiento.join('')}</div>` : ''}
                ${detallesSeguimiento.length > 0 ? `<div class="prep-seguimiento-detalle">${detallesSeguimiento.join(' · ')}</div>` : ''}
            </td>
        </tr>`;
    }).join('');
};

document.addEventListener("DOMContentLoaded", () => {
    const inputFecha = document.getElementById('prepiking-fecha');
    const hoy = new Date();
    const hoyISO = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    const limpiarPrepHistRango = () => {
        window.prepHistRango = { active: false, fromISO: '', toISO: '', text: '' };
        if (document.getElementById('prepHistFrom')) document.getElementById('prepHistFrom').value = '';
        if (document.getElementById('prepHistTo')) document.getElementById('prepHistTo').value = '';
        if (document.getElementById('prepHistText')) document.getElementById('prepHistText').value = '';
    };

    if (inputFecha) {
        inputFecha.value = hoyISO;
        inputFecha.addEventListener('change', () => {
            limpiarPrepHistRango();
            window.modoPrepikingMes = false;
            window.renderizarPrepiking();
        });
    }
    document.getElementById('btnPrepikingHoy')?.addEventListener('click', () => {
        limpiarPrepHistRango();
        window.modoPrepikingMes = false;
        if (inputFecha) inputFecha.value = hoyISO;
        window.renderizarPrepiking();
    });
    const prox = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    if (prox.getDay() === 0) prox.setDate(prox.getDate() + 1); // Sin domingos -> salta a lunes
    const proxISO = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, '0')}-${String(prox.getDate()).padStart(2, '0')}`;
    const btnProx = document.getElementById('btnPrepikingManana');
    if (btnProx) {
        btnProx.innerText = prox.getDay() === 1 && hoy.getDay() === 6 ? 'Próximo (Lunes)' : 'Mañana';
        btnProx.addEventListener('click', () => {
            limpiarPrepHistRango();
            window.modoPrepikingMes = false;
            if (inputFecha) inputFecha.value = proxISO;
            window.renderizarPrepiking();
        });
    }
    document.getElementById('btnPrepikingMes')?.addEventListener('click', () => {
        limpiarPrepHistRango();
        window.modoPrepikingMes = true;
        window.renderizarPrepiking();
    });
    document.getElementById('btnPrepikingNoShow')?.addEventListener('click', () => {
        window.seleccionarFiltroPrepikingKPI('noshow');
    });
    document.getElementById('btnPrepikingReincidentes')?.addEventListener('click', () => {
        window.seleccionarFiltroPrepikingKPI('reincidentes');
    });
    document.querySelectorAll('#prepTopStrip [data-prep-filter]').forEach(card => {
        card.addEventListener('click', () => {
            window.seleccionarFiltroPrepikingKPI(card.dataset.prepFilter);
        });
    });
    document.getElementById('prepiking-buscar')?.addEventListener('input', window.renderizarPrepiking);

    document.getElementById('btnPrepHistToggle')?.addEventListener('click', () => {
        document.getElementById('prepHistBox')?.classList.toggle('oculto');
    });
    document.getElementById('btnPrepHistBuscar')?.addEventListener('click', () => {
        window.prepHistRango = {
            active: true,
            fromISO: document.getElementById('prepHistFrom')?.value || '',
            toISO: document.getElementById('prepHistTo')?.value || '',
            text: document.getElementById('prepHistText')?.value || ''
        };
        window.renderizarPrepiking();
    });
    document.getElementById('btnPrepHistLimpiar')?.addEventListener('click', () => {
        limpiarPrepHistRango();
        window.renderizarPrepiking();
    });
});
// #endregion