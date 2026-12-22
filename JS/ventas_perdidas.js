// #region 1. ESTADO Y NORMALIZADORES DE VENTAS PERDIDAS (EN VIVO DESDE RTDB tablero-pruebas)
window.datosHistorialVpRaw = {};

(function () {
    let vpModoPeriodo = 'mes';       // 'mes' | 'semana'
    let vpSemanaActiva = '';         // clave semana dentro del mes seleccionado
    let vpFiltroModelo = 'ALL';
    let vpFiltroEstatus = 'ALL';

    let vpVistaAsesores = 'grafica'; // 'grafica' | 'tabla'
    let vpVistaPedido = 'grafica';   // 'grafica' | 'partes' | 'tabla'
    let vpVistaPartesCarro = 'grafica'; // 'grafica' | 'tabla'
    let vpVistaDetalle = 'grafica';  // 'grafica' | 'tabla'
    let vpModoDetalle = 'categoria'; // 'categoria' | 'rezago'
    let vpModoMotivos = 'motivos';   // 'motivos' | 'categorias'
    let vpModoModelos = 'modelos';   // 'modelos' | 'tendencia'

    let ultimoTextoPedido = '';
    let ultimoTextoPedidoPartes = '';
    let cotizacionesRefCache = null;
    let cargandoCotizacionesRef = false;

    let chartAsesores = null;
    let chartSinStock = null;
    let chartMotivos = null;
    let chartModelos = null;
    let chartPartesCarro = null;
    let chartDetalleAsesor = null;

    const COLORES_ASESORES_VP = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#0891b2'];

    const TOOLTIP_VP = {
        backgroundColor: 'rgba(24, 24, 24, 0.94)',
        titleColor: '#ffffff',
        bodyColor: '#f3f1ea',
        padding: 9,
        cornerRadius: 8,
        titleFont: { family: "'Inter', sans-serif", size: 11.5, weight: '700' },
        bodyFont: { family: "'Inter', sans-serif", size: 11 },
        bodySpacing: 3
    };

    function normalizarMesAnioVP(fechaStr) {
        const p = String(fechaStr || '').split('/');
        if (p.length !== 3) return '';
        return `${p[1].trim().padStart(2, '0')}/${p[2].trim()}`;
    }

    function fechaCortaVP(fechaStr) {
        const p = String(fechaStr || '').split('/');
        if (p.length < 2) return String(fechaStr || '');
        return `${p[0].trim().padStart(2, '0')}/${p[1].trim().padStart(2, '0')}`;
    }

    function fechaOrdenNumVP(fechaStr) {
        const p = String(fechaStr || '').split('/');
        if (p.length !== 3) return 0;
        return parseInt(`${p[2].trim()}${p[1].trim().padStart(2, '0')}${p[0].trim().padStart(2, '0')}`, 10) || 0;
    }

    function parseFechaMsVP(fechaStr) {
        const p = String(fechaStr || '').split('/');
        if (p.length !== 3) return 0;
        const d = parseInt(p[0], 10), m = parseInt(p[1], 10);
        let y = parseInt(p[2], 10);
        if (y < 100) y += 2000;
        const dt = new Date(y, (m || 1) - 1, d || 1);
        return isNaN(dt.getTime()) ? 0 : dt.getTime();
    }

    function construirSemanasDelMes(mesStr, anioStr) {
        const mesIdx = parseInt(mesStr, 10) - 1;
        const anio = parseInt(anioStr, 10);
        const totalDias = new Date(anio, mesIdx + 1, 0).getDate();
        const semanas = [];
        let inicio = 1;
        let numSem = 1;

        while (inicio <= totalDias) {
            const fechaIni = new Date(anio, mesIdx, inicio);
            const diaSem = fechaIni.getDay(); // 0=Dom..6=Sab
            const diasHastaDom = diaSem === 0 ? 0 : (7 - diaSem);
            const fin = Math.min(totalDias, inicio + diasHastaDom);
            const pad = (n) => String(n).padStart(2, '0');
            semanas.push({
                key: `${anioStr}_${mesStr}_S${numSem}`,
                label: `Sem ${numSem} (${pad(inicio)}–${pad(fin)}/${mesStr})`,
                diaIni: inicio,
                diaFin: fin
            });
            inicio = fin + 1;
            numSem++;
        }
        return semanas;
    }

    function cumpleFiltroPeriodoVP(fechaStr, mesAnio, semanaObj) {
        if (normalizarMesAnioVP(fechaStr) !== mesAnio) return false;
        if (vpModoPeriodo !== 'semana' || !semanaObj) return true;
        const p = String(fechaStr || '').split('/');
        const dia = parseInt(p[0], 10);
        if (isNaN(dia)) return false;
        return dia >= semanaObj.diaIni && dia <= semanaObj.diaFin;
    }

    function normVinVP(vin) {
        const v = String(vin || '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
        if (v.length < 6 || v === 'SINVAL' || v === 'SINVALOR') return '';
        return v;
    }

    function fmtMoneyVP(v) {
        const n = Number(v) || 0;
        return window.mxnFormat ? window.mxnFormat.format(n) : ('$' + n.toFixed(2));
    }

    function obtenerIdAsesorVP(asesorStr) {
        const a = String(asesorStr || '').toUpperCase();
        if (a.includes('JARED')) return 'JARED';
        if (a.includes('EUGENIA')) return 'EUGENIA';
        return 'OTRO';
    }

    function obtenerNombreAsesorVP(asesorStr) {
        const id = obtenerIdAsesorVP(asesorStr);
        if (id === 'JARED') return 'Luis Jared';
        if (id === 'EUGENIA') return 'Eugenia Narcia';
        return String(asesorStr || 'Sin Asesor');
    }

    function normalizarMotivoVP(texto = '') {
        const t = String(texto).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (t.includes('NO HAY') || t.includes('NO HABIA') || t.includes('REFACCION') || t.includes('EXISTENCIA') || t.includes('BACKORDER')) {
            return 'Sin existencia en Refacciones';
        }
        if (t.includes('PRESUPUESTO') || t.includes('DINERO') || t.includes('PRECIO') || t.includes('CARO')) {
            return 'Falta de presupuesto';
        }
        if (t.includes('TIEMPO')) return 'Falta de tiempo';
        if (t.includes('QUISO') || t.includes('MOMENTO') || t.includes('CONSULTA') || t.includes('POSPUSO') || t.includes('DESPUES')) {
            return 'Cliente lo pospuso';
        }
        return 'Otro';
    }

    function normalizarPiezaVP(texto = '', categoriaGuardada = '') {
        if (categoriaGuardada) return categoriaGuardada;
        const t = String(texto).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (t.includes('BALATA') || t.includes('FRENO') || t.includes('DISCO')) return 'Frenos / Balatas';
        if (t.includes('LLANTA') || t.includes('NEUMATICO')) return 'Llantas';
        if (t.includes('BATERIA') || t.includes('ACUMULADOR')) return 'Batería';
        if (t.includes('AMORTIGUADOR') || t.includes('HORQUILLA') || t.includes('SUSPENSION')) return 'Suspensión';
        if (t.includes('BANDA')) return 'Bandas';
        if (t.includes('FILTRO') || t.includes('ACEITE') || t.includes('BUJIA')) return 'Mantenimiento';
        return String(texto).trim() ? String(texto).trim().toUpperCase() : 'Otro';
    }

    function normalizarModeloVP(vehiculo = '') {
        const v = String(vehiculo).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if (!v) return 'OTRO';
        if (v.includes('CRETA GRAND')) return 'CRETA GRAND';
        if (v.includes('CRETA')) return 'CRETA';
        if (v.includes('HB20') || v.includes('HB 20')) return 'HB20';
        if (v.includes('I10') || v.includes('I-10') || v.includes('I 10') || (v.includes('GRAND') && v.includes('10'))) return 'GRAND i10';
        if (v.includes('TUCSON')) return 'TUCSON';
        if (v.includes('ELANTRA')) return 'ELANTRA';
        if (v.includes('ACCENT')) return 'ACCENT';
        if (v.includes('SANTA FE') || v.includes('SANTAFE')) return 'SANTA FE';
        if (v.includes('PALISADE')) return 'PALISADE';
        if (v.includes('KONA')) return 'KONA';
        if (v.includes('IONIQ')) return 'IONIQ';
        if (v.includes('STARGAZER')) return 'STARGAZER';
        if (v.includes('VENUE')) return 'VENUE';
        if (v.includes('IX35') || v.includes('IX 35')) return 'IX35';
        if (v.includes('SEDAN')) return 'SEDÁN';
        return v.split(/\s+/)[0] || 'OTRO';
    }

    function recortarEtiqueta(txt, max = 22) {
        const s = String(txt || '').trim();
        return s.length > max ? s.slice(0, max - 1) + '…' : s;
    }

    function obtenerMesYAnioSeleccionados() {
        const mes = document.getElementById('select-mes')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
        const anio = document.getElementById('select-anio')?.value || String(new Date().getFullYear());
        return { mes, anio, mesAnio: `${mes}/${anio}` };
    }

    function seleccionarModeloVP(modelo) {
        vpFiltroModelo = (vpFiltroModelo === modelo && modelo !== 'ALL') ? 'ALL' : (modelo || 'ALL');
        window.renderizarVentasPerdidasAdmin(true);
    }

    async function copiarTextoSeguro(texto) {
        if (navigator.clipboard && window.isSecureContext) {
            try {
                await navigator.clipboard.writeText(texto);
                return true;
            } catch { /* fallback */ }
        }
        try {
            const ta = document.createElement('textarea');
            ta.value = texto;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand('copy');
            document.body.removeChild(ta);
            return ok;
        } catch {
            return false;
        }
    }

    function asegurarCotizacionesRefVP() {
        if (Array.isArray(cotizacionesRefCache) || cargandoCotizacionesRef) return;
        if (typeof window.obtenerCotizacionesRefaccionesCache !== 'function') return;
        cargandoCotizacionesRef = true;
        window.obtenerCotizacionesRefaccionesCache(false)
            .then(lista => {
                cotizacionesRefCache = Array.isArray(lista) ? lista : [];
                if (window.vistaAdminActual === 'ventas-perdidas') {
                    window.renderizarVentasPerdidasAdmin(true);
                }
            })
            .finally(() => {
                cargandoCotizacionesRef = false;
            });
    }

    function esCotizacionParaAsesoresServicio(cot, vinsServicioSet) {
        if (!cot) return false;
        const vin = normVinVP(cot.vin);
        if (vin && vinsServicioSet.has(vin)) return true;
        const tipo = String(cot.tipoCotizacion || 'MOSTRADOR').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        return Boolean(tipo && !tipo.includes('MOSTRADOR'));
    }

    // Ranking estrictamente de cotizaciones para Asesores de Servicio (sin Mostrador), ordenado de mayor a menor
    function construirRankingPartesVP(baseFiltrada, cotizaciones, filtroModelo, mesAnio, semanaObj) {
        if (!Array.isArray(cotizaciones) || cotizaciones.length === 0) return [];

        // Conjunto de VINs atendidos por Asesores de Servicio
        const vinsServicioSet = new Set();
        Object.values(window.datosCitasRaw || {}).forEach(c => {
            const v = normVinVP(c?.VIN);
            if (v) vinsServicioSet.add(v);
        });
        Object.values(window.datosHistorialVpRaw || {}).forEach(c => {
            const v = normVinVP(c?.VIN);
            if (v) vinsServicioSet.add(v);
        });

        const porVin = new Map();
        cotizaciones.forEach((cot, idx) => {
            if (!esCotizacionParaAsesoresServicio(cot, vinsServicioSet)) return;
            const v = normVinVP(cot?.vin);
            if (!v) return;
            if (!porVin.has(v)) porVin.set(v, []);
            porVin.get(v).push({ cot, idx, ms: parseFechaMsVP(cot.fecha) });
        });
        porVin.forEach(arr => arr.sort((a, b) => b.ms - a.ms));

        const cotUsadas = new Set();
        const mapa = new Map();

        const acumularLinea = (npRaw, descRaw, cantRaw, impRaw, esSinStock, modeloStr, origen, esVP) => {
            const np = String(npRaw || '').trim().toUpperCase();
            if (!np || np === 'SIN-PARTE' || np === '-' || np === 'N/A') return;
            const cant = Math.max(1, parseInt(cantRaw, 10) || 1);
            const imp = Number(impRaw) || 0;
            if (!mapa.has(np)) {
                mapa.set(np, {
                    np,
                    descripcion: String(descRaw || '').trim(),
                    modelos: new Set(),
                    origenes: new Set(),
                    enVP: false,
                    vecesVP: 0,
                    sinStock: 0,
                    conStock: 0,
                    piezas: 0,
                    piezasSinStock: 0,
                    piezasConStock: 0,
                    monto: 0
                });
            }
            const entry = mapa.get(np);
            if (!entry.descripcion && descRaw) entry.descripcion = String(descRaw).trim();
            if (modeloStr) entry.modelos.add(modeloStr);
            if (origen) entry.origenes.add(origen);
            if (esVP) {
                entry.enVP = true;
                entry.vecesVP += 1;
            }
            if (esSinStock) {
                entry.sinStock += 1;
                entry.piezasSinStock += cant;
            } else {
                entry.conStock += 1;
                entry.piezasConStock += cant;
            }
            entry.piezas += cant;
            entry.monto += imp;
        };

        // Capa 1: Cruce exacto por VIN contra Ventas Perdidas de Asesores de Servicio (y No. Parte directo si fue capturado en Prepiking)
        (baseFiltrada || []).forEach(c => {
            const npDirectos = new Set();
            (c.venta_perdida_array || []).forEach(r => {
                const npDir = String(r?.numeroParte || '').trim().toUpperCase();
                if (!npDir) return;
                npDirectos.add(npDir);
                const sinStk = normalizarMotivoVP(r.motivo) === 'Sin existencia en Refacciones';
                acumularLinea(npDir, r.pieza || r.categoria, 1, 0, sinStk, c._modelo, 'VP Directo', true);
            });

            const v = normVinVP(c.VIN);
            if (!v || !porVin.has(v)) return;
            const msCita = parseFechaMsVP(c.Fecha);
            const candidatos = porVin.get(v);
            let elegido = candidatos.find(x => msCita && x.ms >= msCita && (x.ms - msCita) <= 5 * 86400000);
            if (!elegido) elegido = candidatos.find(x => normalizarMesAnioVP(x.cot.fecha) === c._mesAnio);
            if (!elegido) return;

            cotUsadas.add(elegido.idx);
            const refs = Array.isArray(elegido.cot.refacciones) ? elegido.cot.refacciones : [];
            refs.forEach(r => {
                const npCot = String(r.numeroParte || '').trim().toUpperCase();
                if (npDirectos.has(npCot)) return;
                const dn = parseInt(r.disponibilidad, 10);
                const sinStock = isNaN(dn) || dn <= 0;
                const imp = Number(r.importe) || ((Number(r.precioUnitario) || 0) * (parseInt(r.cantidad, 10) || 1));
                acumularLinea(r.numeroParte, r.descripcion, r.cantidad, imp, sinStock, c._modelo, 'VP Asesor', true);
            });
        });

        // Capa 2: Otras cotizaciones de TALLER / SERVICIO (excluyendo MOSTRADOR) del mismo periodo y carro
        cotizaciones.forEach((cot, idx) => {
            if (cotUsadas.has(idx)) return;
            if (!esCotizacionParaAsesoresServicio(cot, vinsServicioSet)) return;
            if (!cumpleFiltroPeriodoVP(cot.fecha, mesAnio, semanaObj)) return;
            const modCot = normalizarModeloVP(cot.modelo || '');
            if (filtroModelo !== 'ALL' && modCot !== filtroModelo) return;
            const refs = Array.isArray(cot.refacciones) ? cot.refacciones : [];
            refs.forEach(r => {
                const dn = parseInt(r.disponibilidad, 10);
                const sinStock = isNaN(dn) || dn <= 0;
                const imp = Number(r.importe) || ((Number(r.precioUnitario) || 0) * (parseInt(r.cantidad, 10) || 1));
                acumularLinea(r.numeroParte, r.descripcion, r.cantidad, imp, sinStock, modCot, 'Cotiz. Taller', false);
            });
        });

        return Array.from(mapa.values()).map(it => {
            let prioRank = 4, prioTxt = 'P4 · Demanda', prioCls = 'vp-badge-neu';
            if (it.sinStock >= 2 || (it.enVP && it.sinStock >= 1 && it.monto >= 3000)) {
                prioRank = 1; prioTxt = 'P1 · Crítica'; prioCls = 'vp-badge-err';
            } else if (it.enVP && it.sinStock >= 1) {
                prioRank = 2; prioTxt = 'P2 · Alta'; prioCls = 'vp-badge-warn';
            } else if (it.sinStock >= 1 || it.piezas >= 2) {
                prioRank = 3; prioTxt = 'P3 · Revisar'; prioCls = 'vp-badge-info';
            }
            return {
                ...it,
                modelosTxt: Array.from(it.modelos).join(', ') || '—',
                origenTxt: Array.from(it.origenes).join(' + '),
                prioRank,
                prioTxt,
                prioCls
            };
        // Ordenado estrictamente de MAYOR a MENOR por piezas cotizadas (desempate por sinStock y monto)
        }).sort((a, b) => (b.piezas - a.piezas) || (b.sinStock - a.sinStock) || (b.monto - a.monto));
    }

    function sincronizarSwitchesVP() {
        document.getElementById('btnVpPeriodoMes')?.classList.toggle('pildora-activa', vpModoPeriodo === 'mes');
        document.getElementById('btnVpPeriodoSemana')?.classList.toggle('pildora-activa', vpModoPeriodo === 'semana');
        document.getElementById('vp-filtro-semana')?.classList.toggle('oculto', vpModoPeriodo !== 'semana');

        document.querySelectorAll('[data-vp-ase-vista]').forEach(b => {
            const act = b.dataset.vpAseVista === vpVistaAsesores;
            b.classList.toggle('activo', act);
            b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        document.getElementById('vp-ase-vista-grafica')?.classList.toggle('oculto', vpVistaAsesores !== 'grafica');
        document.getElementById('vp-ase-vista-tabla')?.classList.toggle('oculto', vpVistaAsesores !== 'tabla');

        document.querySelectorAll('[data-vp-ped-vista]').forEach(b => {
            const act = b.dataset.vpPedVista === vpVistaPedido;
            b.classList.toggle('activo', act);
            b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        document.getElementById('vp-ped-vista-grafica')?.classList.toggle('oculto', vpVistaPedido !== 'grafica');
        document.getElementById('vp-ped-vista-partes')?.classList.toggle('oculto', vpVistaPedido !== 'partes');
        document.getElementById('vp-ped-vista-tabla')?.classList.toggle('oculto', vpVistaPedido !== 'tabla');

        document.querySelectorAll('[data-vp-pc-vista]').forEach(b => {
            const act = b.dataset.vpPcVista === vpVistaPartesCarro;
            b.classList.toggle('activo', act);
            b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        document.getElementById('vp-pc-vista-grafica')?.classList.toggle('oculto', vpVistaPartesCarro !== 'grafica');
        document.getElementById('vp-pc-vista-tabla')?.classList.toggle('oculto', vpVistaPartesCarro !== 'tabla');

        document.querySelectorAll('[data-vp-det-vista]').forEach(b => {
            const act = b.dataset.vpDetVista === vpVistaDetalle;
            b.classList.toggle('activo', act);
            b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
        document.getElementById('vp-det-vista-grafica')?.classList.toggle('oculto', vpVistaDetalle !== 'grafica');
        document.getElementById('vp-det-vista-tabla')?.classList.toggle('oculto', vpVistaDetalle !== 'tabla');
        document.getElementById('vp-det-modos-wrap')?.classList.toggle('oculto', vpVistaDetalle !== 'grafica');

        document.querySelectorAll('[data-vp-det-modo]').forEach(b => {
            b.classList.toggle('pildora-activa', b.dataset.vpDetModo === vpModoDetalle);
        });

        document.querySelectorAll('[data-vp-mot-modo]').forEach(b => {
            const act = b.dataset.vpMotModo === vpModoMotivos;
            b.classList.toggle('activo', act);
            b.setAttribute('aria-selected', act ? 'true' : 'false');
        });

        document.querySelectorAll('[data-vp-mod-modo]').forEach(b => {
            const act = b.dataset.vpModModo === vpModoModelos;
            b.classList.toggle('activo', act);
            b.setAttribute('aria-selected', act ? 'true' : 'false');
        });
    }
    // #endregion

    // #region 2. GRÁFICAS ACCIONABLES
    function actualizarBadgeMenu(rezagadasCount) {
        const badge = document.getElementById('badgeVpAdmin');
        if (!badge) return;
        badge.innerText = String(rezagadasCount);
        badge.classList.toggle('oculto', rezagadasCount === 0);
    }

    function dibujarGraficaAsesoresVP(filasAse) {
        if (vpVistaAsesores !== 'grafica') return;
        const canvas = document.getElementById('chartVpAsesores');
        if (!canvas || typeof Chart === 'undefined') return;
        if (chartAsesores) chartAsesores.destroy();

        const hay = filasAse.length > 0 && filasAse.some(a => a.ordenesVP > 0);
        const labels = hay ? filasAse.map(a => a.nombre) : ['Sin datos'];

        const pluginTotalesAse = {
            id: 'totalesAsesoresVP',
            afterDatasetsDraw(chart) {
                if (!hay) return;
                const { ctx } = chart;
                const lastVisible = [...chart.data.datasets.keys()].reverse().find(i => chart.isDatasetVisible(i));
                if (lastVisible === undefined) return;
                ctx.save();
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.font = "700 10.5px 'Inter', sans-serif";
                ctx.fillStyle = '#181818';
                filasAse.forEach((a, i) => {
                    let topY = chart.chartArea.bottom;
                    chart.data.datasets.forEach((ds, dIdx) => {
                        if (!chart.isDatasetVisible(dIdx)) return;
                        const b = chart.getDatasetMeta(dIdx).data[i];
                        if (b && b.y < topY) topY = b.y;
                    });
                    if (a.ordenesVP > 0) {
                        const pRec = Math.round((a.recuperadas / a.ordenesVP) * 100);
                        ctx.fillText(`${a.ordenesVP} (${pRec}% rec.)`, chart.getDatasetMeta(lastVisible).data[i].x, topY - 4);
                    }
                });
                ctx.restore();
            }
        };

        chartAsesores = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: hay ? [
                    { label: 'Recuperada', data: filasAse.map(a => a.recuperadas), backgroundColor: '#16a34a', borderRadius: 4, maxBarThickness: 46, stack: 'vp' },
                    { label: 'En seguimiento', data: filasAse.map(a => a.enSeguimiento), backgroundColor: '#3b82f6', borderRadius: 4, maxBarThickness: 46, stack: 'vp' },
                    { label: 'Sin contacto', data: filasAse.map(a => a.sinContacto), backgroundColor: '#e05246', borderRadius: 4, maxBarThickness: 46, stack: 'vp' },
                    { label: 'Perdida definitiva', data: filasAse.map(a => a.perdidaDef), backgroundColor: '#94a3b8', borderRadius: 4, maxBarThickness: 46, stack: 'vp' }
                ] : [{ label: 'VP', data: [0], backgroundColor: '#ece8dc' }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { top: 20 } },
                plugins: {
                    legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: '#5c5950' } },
                    tooltip: {
                        ...TOOLTIP_VP,
                        callbacks: {
                            title: (items) => filasAse[items[0]?.dataIndex]?.nombre || '',
                            label: (ctx) => ctx.parsed.y > 0 ? ` ${ctx.dataset.label}: ${ctx.parsed.y}` : null,
                            afterBody: (items) => {
                                const a = filasAse[items[0]?.dataIndex];
                                if (!a || !a.ordenesVP) return [];
                                const pCont = Math.round((a.contactadas / a.ordenesVP) * 100);
                                return [`Contactadas: ${pCont}% · Incidencia: ${a.recibidos > 0 ? ((a.ordenesVP / a.recibidos) * 100).toFixed(1) : '0.0'}% de autos recibidos`];
                            }
                        }
                    }
                },
                scales: {
                    x: { stacked: true, grid: { display: false }, ticks: { color: '#181818', font: { size: 11, weight: '600' } } },
                    y: { stacked: true, beginAtZero: true, grid: { color: '#ece8dc' }, border: { display: false }, ticks: { precision: 0, color: '#5c5950' } }
                }
            },
            plugins: [pluginTotalesAse]
        });
    }

    function dibujarGraficaFaltantesVP(listaPedido) {
        if (vpVistaPedido !== 'grafica') return;
        const canvas = document.getElementById('chartVpSinStock');
        if (!canvas || typeof Chart === 'undefined') return;
        if (chartSinStock) chartSinStock.destroy();

        const porPieza = new Map();
        (listaPedido || []).forEach(it => {
            const cur = porPieza.get(it.pieza) || { pieza: it.pieza, sinStock: 0, otros: 0, total: 0, modelos: new Set() };
            cur.sinStock += it.sinStock;
            cur.total += it.total;
            cur.otros = Math.max(0, cur.total - cur.sinStock);
            cur.modelos.add(it.modelo);
            porPieza.set(it.pieza, cur);
        });
        const top = Array.from(porPieza.values())
            .sort((a, b) => (b.total - a.total) || (b.sinStock - a.sinStock))
            .slice(0, 7);

        const hay = top.length > 0;
        const labels = hay ? top.map(t => recortarEtiqueta(t.pieza, 24)) : ['Sin datos'];
        const maxVal = hay ? Math.max(...top.map(t => t.total), 3) : 3;

        const pluginEtiquetasStock = {
            id: 'etiquetasStockVP',
            afterDatasetsDraw(chart) {
                if (!hay) return;
                const { ctx } = chart;
                const m0 = chart.getDatasetMeta(0);
                const m1 = chart.getDatasetMeta(1);
                ctx.save();
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.font = "700 10.5px 'Inter', sans-serif";
                top.forEach((t, i) => {
                    const xEnd = Math.max(m0.data[i]?.x || 0, m1.data[i]?.x || 0);
                    ctx.fillStyle = t.sinStock > 0 ? '#e05246' : '#5c5950';
                    const lbl = t.sinStock > 0 ? `${t.total} pz (${t.sinStock} sin stock)` : `${t.total} pz`;
                    ctx.fillText(lbl, xEnd + 6, m0.data[i].y);
                });
                ctx.restore();
            }
        };

        chartSinStock = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: hay ? [
                    { label: 'Sin existencia (almacén)', data: top.map(t => t.sinStock), backgroundColor: '#e05246', borderRadius: 4, barThickness: 18, stack: 'pz' },
                    { label: 'Otros motivos', data: top.map(t => t.otros), backgroundColor: '#cbd5e1', borderRadius: 4, barThickness: 18, stack: 'pz' }
                ] : [{ label: 'Piezas', data: [0], backgroundColor: '#ece8dc' }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { right: 112 } },
                plugins: {
                    legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: '#5c5950' } },
                    tooltip: {
                        ...TOOLTIP_VP,
                        callbacks: {
                            title: (items) => top[items[0]?.dataIndex]?.pieza || '',
                            label: (ctx) => ctx.parsed.x > 0 ? ` ${ctx.dataset.label}: ${ctx.parsed.x}` : null,
                            afterBody: (items) => {
                                const t = top[items[0]?.dataIndex];
                                return t ? [`Modelos: ${Array.from(t.modelos).slice(0, 3).join(', ')}`] : [];
                            }
                        }
                    }
                },
                scales: {
                    x: { stacked: true, beginAtZero: true, suggestedMax: maxVal + 1, grid: { color: '#ece8dc' }, ticks: { precision: 0, color: '#5c5950' } },
                    y: { stacked: true, grid: { display: false }, ticks: { color: '#181818', font: { size: 10.5, weight: '600' } } }
                }
            },
            plugins: [pluginEtiquetasStock]
        });
    }

    // Motivos de Rechazo: SIN dona, barras horizontales modernas con riel de fondo y % DENTRO de cada barra
    function dibujarGraficaMotivosOCategoriasVP(ordMotivos, ordPiezas, totalPiezas) {
        const canvas = document.getElementById('chartVpMotivos');
        if (!canvas || typeof Chart === 'undefined') return;
        if (chartMotivos) chartMotivos.destroy();

        const titEl = document.getElementById('vp-motivos-titulo');
        const pillEl = document.getElementById('vp-chart-motivos-pill');
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('vp_motivos', vpModoMotivos);
        }

        if (vpModoMotivos === 'categorias') {
            if (titEl) titEl.innerText = 'Top Categorías Rechazadas';
            if (pillEl) pillEl.innerText = `${totalPiezas} piezas totales`;

            const top = ordPiezas.slice(0, 7);
            const hay = top.length > 0;
            const labels = hay ? top.map(([k]) => recortarEtiqueta(k, 22)) : ['Sin datos'];
            const vals = hay ? top.map(([, v]) => v) : [0];

            const pluginValsCat = {
                id: 'valsCatVP',
                afterDatasetsDraw(chart) {
                    if (!hay) return;
                    const { ctx } = chart;
                    ctx.save();
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.font = "700 10.5px 'Inter', sans-serif";
                    ctx.fillStyle = '#181818';
                    chart.getDatasetMeta(0).data.forEach((bar, i) => {
                        const pct = totalPiezas > 0 ? Math.round((vals[i] / totalPiezas) * 100) : 0;
                        ctx.fillText(`${vals[i]} (${pct}%)`, bar.x + 6, bar.y);
                    });
                    ctx.restore();
                }
            };

            chartMotivos = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: { labels, datasets: [{ label: 'Piezas', data: vals, backgroundColor: '#2563eb', borderRadius: 6, barThickness: 20 }] },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    layout: { padding: { right: 64 } },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            ...TOOLTIP_VP,
                            displayColors: false,
                            callbacks: {
                                title: (items) => top[items[0]?.dataIndex]?.[0] || '',
                                label: (ctx) => `${ctx.parsed.x} piezas (${totalPiezas > 0 ? ((ctx.parsed.x / totalPiezas) * 100).toFixed(1) : 0}%)`
                            }
                        }
                    },
                    scales: {
                        x: { beginAtZero: true, grid: { color: '#ece8dc' }, ticks: { precision: 0, color: '#5c5950' } },
                        y: { grid: { display: false }, ticks: { color: '#181818', font: { size: 10.5, weight: '600' } } }
                    }
                },
                plugins: [pluginValsCat]
            });
            return;
        }

        // Modo Motivos: Barras horizontales 0-100% con riel suave, nueva paleta moderna y % DENTRO de cada barra
        if (titEl) titEl.innerText = 'Motivos de Rechazo (%)';
        if (pillEl) pillEl.innerText = 'Clic en "Sin existencia" para filtrar';

        const hay = ordMotivos.length > 0;
        const totMot = ordMotivos.reduce((s, [, v]) => s + v, 0);
        const labelsBase = hay ? ordMotivos.map(([k]) => k) : ['Sin datos'];
        const labelsCortos = hay ? ordMotivos.map(([k]) => {
            if (k.includes('Sin existencia')) return 'Sin existencia almacén';
            if (k.includes('presupuesto')) return 'Por presupuesto';
            if (k.includes('tiempo')) return 'Falta de tiempo';
            if (k.includes('pospuso')) return 'Cliente lo pospuso';
            return k;
        }) : ['Sin datos'];
        const counts = hay ? ordMotivos.map(([, v]) => v) : [0];
        const pcts = hay ? counts.map(v => totMot > 0 ? Number(((v / totMot) * 100).toFixed(1)) : 0) : [0];

        const colorMotivoModerno = (m) => {
            if (m.includes('Sin existencia')) return '#e05246'; // Coral ejecutivo
            if (m.includes('presupuesto')) return '#3b82f6';    // Azul limpio
            if (m.includes('tiempo')) return '#f59e0b';         // Ámbar moderno
            if (m.includes('pospuso')) return '#6366f1';        // Índigo suave
            return '#64748b';                                    // Slate
        };
        const colores = hay ? labelsBase.map(colorMotivoModerno) : ['#ece8dc'];

        const pluginPorcentajeDentroMotivos = {
            id: 'porcentajeDentroMotivosVP',
            beforeDatasetsDraw(chart) {
                if (!hay) return;
                const { ctx, chartArea: { left, right } } = chart;
                const meta = chart.getDatasetMeta(0);
                ctx.save();
                ctx.fillStyle = '#f3f1ea';
                meta.data.forEach(bar => {
                    const h = bar.height || 26;
                    const y = bar.y - h / 2;
                    ctx.beginPath();
                    if (typeof ctx.roundRect === 'function') ctx.roundRect(left, y, right - left, h, 8);
                    else ctx.rect(left, y, right - left, h);
                    ctx.fill();
                });
                ctx.restore();
            },
            afterDatasetsDraw(chart) {
                if (!hay) return;
                const { ctx, chartArea: { left } } = chart;
                const meta = chart.getDatasetMeta(0);
                ctx.save();
                ctx.textBaseline = 'middle';
                ctx.font = "700 11.5px 'Inter', sans-serif";
                meta.data.forEach((bar, i) => {
                    const pctTxt = `${Math.round(pcts[i])}% · ${counts[i]} pz`;
                    const anchoBarra = bar.x - left;
                    if (anchoBarra >= 86) {
                        ctx.fillStyle = '#ffffff';
                        ctx.textAlign = 'center';
                        ctx.fillText(pctTxt, left + anchoBarra / 2, bar.y);
                    } else if (anchoBarra >= 42) {
                        ctx.fillStyle = '#ffffff';
                        ctx.textAlign = 'center';
                        ctx.fillText(`${Math.round(pcts[i])}%`, left + anchoBarra / 2, bar.y);
                        ctx.fillStyle = '#5c5950';
                        ctx.textAlign = 'left';
                        ctx.font = "600 10.5px 'Inter', sans-serif";
                        ctx.fillText(`${counts[i]} pz`, bar.x + 7, bar.y);
                        ctx.font = "700 11.5px 'Inter', sans-serif";
                    } else {
                        ctx.fillStyle = colores[i] || '#181818';
                        ctx.textAlign = 'left';
                        ctx.fillText(pctTxt, bar.x + 8, bar.y);
                    }
                });
                ctx.restore();
            }
        };

        chartMotivos = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels: labelsCortos,
                datasets: [{
                    label: '% Motivo',
                    data: pcts,
                    backgroundColor: colores,
                    borderRadius: 8,
                    borderSkipped: false,
                    barThickness: 28
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                onClick: (_, els) => {
                    if (!hay || !els.length) return;
                    const mot = labelsBase[els[0].index] || '';
                    if (mot.includes('Sin existencia')) {
                        vpFiltroEstatus = vpFiltroEstatus === 'SIN_STOCK' ? 'ALL' : 'SIN_STOCK';
                        window.renderizarVentasPerdidasAdmin(true);
                    }
                },
                onHover: (evt, els) => {
                    if (!evt?.native?.target) return;
                    const esClick = hay && els.length > 0 && (labelsBase[els[0].index] || '').includes('Sin existencia');
                    evt.native.target.style.cursor = esClick ? 'pointer' : 'default';
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        ...TOOLTIP_VP,
                        enabled: hay,
                        displayColors: false,
                        callbacks: {
                            title: (items) => labelsBase[items[0]?.dataIndex] || '',
                            label: (ctx) => {
                                const mot = labelsBase[ctx.dataIndex] || '';
                                const out = [`${counts[ctx.dataIndex]} piezas rechazadas (${pcts[ctx.dataIndex]}% del total)`];
                                if (mot.includes('Sin existencia')) out.push('(Clic para filtrar solo casos sin stock)');
                                return out;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        max: 100,
                        grid: { display: false },
                        border: { display: false },
                        ticks: { color: '#5c5950', stepSize: 25, callback: (v) => v + '%', font: { size: 10.5 } }
                    },
                    y: {
                        grid: { display: false },
                        border: { display: false },
                        ticks: { color: '#181818', font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                    }
                }
            },
            plugins: [pluginPorcentajeDentroMotivos]
        });
    }

    function dibujarGraficaModelosOTendenciaVP(ordModelosTodos, recibidosPorModelo, baseFiltrada) {
        const canvas = document.getElementById('chartVpModelos');
        if (!canvas || typeof Chart === 'undefined') return;
        if (chartModelos) chartModelos.destroy();

        const titEl = document.getElementById('vp-modelos-titulo');
        const pillEl = document.getElementById('vp-chart-modelos-pill');
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('vp_modelos', vpModoModelos);
        }

        if (vpModoModelos === 'tendencia') {
            if (titEl) titEl.innerText = vpModoPeriodo === 'semana' ? 'Tendencia Diaria (Semana)' : 'Tendencia Diaria del Mes';
            if (pillEl) pillEl.innerText = 'Órdenes VP vs Sin Stock';

            const buckets = new Map();
            baseFiltrada.forEach(c => {
                const key = fechaCortaVP(c.Fecha);
                const ord = fechaOrdenNumVP(c.Fecha);
                if (!buckets.has(key)) buckets.set(key, { key, ord, total: 0, sinStock: 0 });
                const b = buckets.get(key);
                b.total++;
                if (c.venta_perdida_array.some(r => normalizarMotivoVP(r.motivo) === 'Sin existencia en Refacciones')) {
                    b.sinStock++;
                }
            });
            const serie = Array.from(buckets.values()).sort((a, b) => a.ord - b.ord);
            const hay = serie.length > 0;

            chartModelos = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels: hay ? serie.map(s => s.key) : ['Sin datos'],
                    datasets: hay ? [
                        { type: 'bar', label: 'Órdenes con venta perdida', data: serie.map(s => s.total), backgroundColor: '#181818', borderRadius: 5, maxBarThickness: 24 },
                        { type: 'line', label: 'Con falta de existencia', data: serie.map(s => s.sinStock), borderColor: '#e05246', backgroundColor: '#e05246', borderWidth: 2, tension: 0.25, pointRadius: 3.5 }
                    ] : [{ type: 'bar', label: 'Órdenes con venta perdida', data: [0], backgroundColor: '#ece8dc' }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: '#5c5950' } },
                        tooltip: { ...TOOLTIP_VP }
                    },
                    scales: {
                        x: { grid: { display: false }, ticks: { color: '#181818', font: { size: 10.5, weight: '600' } } },
                        y: { beginAtZero: true, grid: { color: '#ece8dc' }, border: { display: false }, ticks: { precision: 0, color: '#5c5950' } }
                    }
                }
            });
            return;
        }

        // Modo Por Modelo (clicable para filtrar)
        if (titEl) titEl.innerText = 'Modelos Hyundai con Más Rechazos';
        if (pillEl) {
            pillEl.innerText = vpFiltroModelo !== 'ALL' ? `Filtrado: ${vpFiltroModelo} (clic para quitar)` : 'Clic en una barra para filtrar';
        }

        const top = ordModelosTodos.slice(0, 8);
        const hay = top.length > 0;
        const labels = hay ? top.map(([k]) => k) : ['Sin datos'];
        const vals = hay ? top.map(([, v]) => v) : [0];

        const pluginValsMod = {
            id: 'valsModelosVP',
            afterDatasetsDraw(chart) {
                if (!hay) return;
                const { ctx } = chart;
                ctx.save();
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.font = "700 10.5px 'Inter', sans-serif";
                chart.getDatasetMeta(0).data.forEach((bar, i) => {
                    const mod = labels[i];
                    const rec = recibidosPorModelo[mod] || 0;
                    const inc = rec > 0 ? ` (${Math.round((vals[i] / rec) * 100)}%)` : '';
                    ctx.fillStyle = (vpFiltroModelo === mod) ? '#e05246' : '#181818';
                    ctx.fillText(`${vals[i]}${inc}`, bar.x + 6, bar.y);
                });
                ctx.restore();
            }
        };

        chartModelos = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Órdenes VP',
                    data: vals,
                    backgroundColor: labels.map(lbl => {
                        if (!hay) return '#ece8dc';
                        if (vpFiltroModelo === 'ALL') return '#3b82f6';
                        return lbl === vpFiltroModelo ? '#e05246' : 'rgba(59, 130, 246, 0.25)';
                    }),
                    borderRadius: 6,
                    barThickness: 18
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                layout: { padding: { right: 66 } },
                onClick: (_, els) => {
                    if (!hay || !els.length) return;
                    if (labels[els[0].index]) seleccionarModeloVP(labels[els[0].index]);
                },
                onHover: (evt, els) => {
                    if (evt?.native?.target) evt.native.target.style.cursor = (hay && els.length > 0) ? 'pointer' : 'default';
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        ...TOOLTIP_VP,
                        displayColors: false,
                        callbacks: {
                            title: (items) => labels[items[0]?.dataIndex] || '',
                            label: (ctx) => {
                                const mod = labels[ctx.dataIndex];
                                const rec = recibidosPorModelo[mod] || 0;
                                const base = rec > 0
                                    ? `${ctx.parsed.x} órdenes con venta perdida de ${rec} autos recibidos (${((ctx.parsed.x / rec) * 100).toFixed(1)}%)`
                                    : `${ctx.parsed.x} órdenes con venta perdida`;
                                return [base, '(Clic para filtrar este modelo)'];
                            }
                        }
                    }
                },
                scales: {
                    x: { beginAtZero: true, grid: { color: '#ece8dc' }, ticks: { precision: 0, color: '#5c5950' } },
                    y: { grid: { display: false }, ticks: { color: '#181818', font: { size: 10.5, weight: '600' } } }
                }
            },
            plugins: [pluginValsMod]
        });
    }

    // Gráfica de Números de Parte Más Cotizados por Carro (Solo Asesores de Servicio, mayor a menor)
    function dibujarGraficaPartesCarroVP(rankingPartes) {
        if (vpVistaPartesCarro !== 'grafica' || vpFiltroModelo === 'ALL') return;
        const canvas = document.getElementById('chartVpPartesCarro');
        if (!canvas || typeof Chart === 'undefined') return;
        if (chartPartesCarro) chartPartesCarro.destroy();

        const top = (rankingPartes || []).slice(0, 10);
        const hay = top.length > 0;
        const wrap = canvas.parentElement;
        if (wrap) wrap.style.height = `${Math.max(240, top.length * 32 + 66)}px`;

        const labels = hay ? top.map(p => `${p.np} · ${recortarEtiqueta(p.descripcion || 'Refacción', 18)}`) : ['Sin cotizaciones de servicio'];
        const maxVal = hay ? Math.max(...top.map(p => p.piezas), 3) : 3;

        const pluginValsPartes = {
            id: 'valsPartesCarroVP',
            afterDatasetsDraw(chart) {
                if (!hay) return;
                const { ctx } = chart;
                const m0 = chart.getDatasetMeta(0);
                const m1 = chart.getDatasetMeta(1);
                ctx.save();
                ctx.textAlign = 'left';
                ctx.textBaseline = 'middle';
                ctx.font = "700 10.5px 'Inter', sans-serif";
                top.forEach((p, i) => {
                    const xEnd = Math.max(m0.data[i]?.x || 0, m1.data[i]?.x || 0);
                    ctx.fillStyle = p.sinStock > 0 ? '#e05246' : '#181818';
                    const suf = p.sinStock > 0 ? ` (${p.piezasSinStock} sin stock)` : '';
                    ctx.fillText(`${p.piezas} pz${suf}`, xEnd + 6, m0.data[i].y);
                });
                ctx.restore();
            }
        };

        chartPartesCarro = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: hay ? [
                    { label: 'Sin existencia (Agotado / Pedido)', data: top.map(p => p.piezasSinStock), backgroundColor: '#e05246', borderRadius: 5, barThickness: 20, stack: 'np' },
                    { label: 'Disponible en almacén', data: top.map(p => p.piezasConStock), backgroundColor: '#3b82f6', borderRadius: 5, barThickness: 20, stack: 'np' }
                ] : [{ label: 'Piezas', data: [0], backgroundColor: '#ece8dc' }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { right: 122 } },
                plugins: {
                    legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: '#5c5950' } },
                    tooltip: {
                        ...TOOLTIP_VP,
                        callbacks: {
                            title: (items) => {
                                const p = top[items[0]?.dataIndex];
                                return p ? `${p.np} — ${p.descripcion || 'Refacción'}` : '';
                            },
                            label: (ctx) => ctx.parsed.x > 0 ? ` ${ctx.dataset.label}: ${ctx.parsed.x} pz` : null,
                            afterBody: (items) => {
                                const p = top[items[0]?.dataIndex];
                                return p ? [`${p.prioTxt} · Monto: ${fmtMoneyVP(p.monto)}`] : [];
                            }
                        }
                    }
                },
                scales: {
                    x: { stacked: true, beginAtZero: true, suggestedMax: maxVal + 1, grid: { color: '#ece8dc' }, ticks: { precision: 0, color: '#5c5950' } },
                    y: { stacked: true, grid: { display: false }, ticks: { color: '#181818', font: { family: "'Inter', sans-serif", size: 10.5, weight: '600' } } }
                }
            },
            plugins: [pluginValsPartes]
        });
    }

    // Detalle de Órdenes con Venta Perdida -> Gráfica dividida por Asesor (Por Categoría o Por Antigüedad/Rezago)
    function dibujarGraficaDetalleAsesorVP(detalleFiltrado, ahora) {
        if (vpVistaDetalle !== 'grafica') return;
        const canvas = document.getElementById('chartVpDetalleAsesor');
        if (!canvas || typeof Chart === 'undefined') return;
        if (chartDetalleAsesor) chartDetalleAsesor.destroy();

        const titEl = document.getElementById('vp-detalle-titulo');
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('vp_detalle_asesor', vpModoDetalle);
        }
        const asesoresSet = new Set();
        detalleFiltrado.forEach(c => asesoresSet.add(c._asesorNom));
        const asesores = Array.from(asesoresSet);
        const hay = detalleFiltrado.length > 0 && asesores.length > 0;

        if (vpModoDetalle === 'rezago') {
            if (titEl) titEl.innerText = 'Detalle de Órdenes VP · Antigüedad y Estatus por Asesor';
            const buckets = ['En tiempo (0–2 días)', 'Alerta (3–6 días)', 'Crítico (+7 días)', 'En seguimiento', 'Recuperadas'];
            const matriz = {};
            asesores.forEach(a => { matriz[a] = [0, 0, 0, 0, 0]; });

            detalleFiltrado.forEach(c => {
                const arr = matriz[c._asesorNom];
                if (!arr) return;
                const seg = c.seguimiento_vp;
                if (seg && seg.estatus === 'Recuperada') arr[4]++;
                else if (seg && seg.estatus === 'En seguimiento') arr[3]++;
                else if (!seg || !seg.estatus) {
                    const dias = c.timestampEntrega ? Math.max(0, Math.floor((ahora - c.timestampEntrega) / 86400000)) : 0;
                    if (dias >= 7) arr[2]++;
                    else if (dias >= 3) arr[1]++;
                    else arr[0]++;
                }
            });

            const datasets = hay ? asesores.map((ase, idx) => ({
                label: ase,
                data: matriz[ase],
                backgroundColor: COLORES_ASESORES_VP[idx % COLORES_ASESORES_VP.length],
                borderRadius: 6,
                maxBarThickness: 32
            })) : [{ label: 'Órdenes', data: [0], backgroundColor: '#ece8dc' }];

            const pluginValsRez = {
                id: 'valsRezagoDetVP',
                afterDatasetsDraw(chart) {
                    if (!hay) return;
                    const { ctx } = chart;
                    ctx.save();
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.font = "700 10.5px 'Inter', sans-serif";
                    chart.data.datasets.forEach((ds, dIdx) => {
                        if (!chart.isDatasetVisible(dIdx)) return;
                        chart.getDatasetMeta(dIdx).data.forEach((bar, i) => {
                            if (ds.data[i] > 0) {
                                ctx.fillStyle = ds.backgroundColor || '#181818';
                                ctx.fillText(String(ds.data[i]), bar.x, bar.y - 3);
                            }
                        });
                    });
                    ctx.restore();
                }
            };

            chartDetalleAsesor = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: { labels: hay ? buckets : ['Sin datos'], datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    layout: { padding: { top: 18 } },
                    plugins: {
                        legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 12, usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: '#181818' } },
                        tooltip: { ...TOOLTIP_VP }
                    },
                    scales: {
                        x: { grid: { display: false }, ticks: { color: '#181818', font: { size: 11, weight: '600' } } },
                        y: { beginAtZero: true, grid: { color: '#ece8dc' }, border: { display: false }, ticks: { precision: 0, color: '#5c5950' } }
                    }
                },
                plugins: [pluginValsRez]
            });
            return;
        }

        // Modo Por Categoría dividido por Asesor (default)
        if (titEl) titEl.innerText = 'Detalle de Órdenes VP · Piezas por Categoría y Asesor';
        const catTotales = {};
        const catPorAsesor = {};
        detalleFiltrado.forEach(c => {
            c.venta_perdida_array.forEach(r => {
                const cat = normalizarPiezaVP(r.pieza, r.categoria);
                catTotales[cat] = (catTotales[cat] || 0) + 1;
                if (!catPorAsesor[cat]) catPorAsesor[cat] = {};
                catPorAsesor[cat][c._asesorNom] = (catPorAsesor[cat][c._asesorNom] || 0) + 1;
            });
        });

        const topCats = Object.entries(catTotales).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => k);
        const datasets = (hay && topCats.length > 0) ? asesores.map((ase, idx) => ({
            label: ase,
            data: topCats.map(cat => catPorAsesor[cat]?.[ase] || 0),
            backgroundColor: COLORES_ASESORES_VP[idx % COLORES_ASESORES_VP.length],
            borderRadius: 6,
            maxBarThickness: 30
        })) : [{ label: 'Piezas', data: [0], backgroundColor: '#ece8dc' }];

        const pluginValsCatAse = {
            id: 'valsCatAsesorDetVP',
            afterDatasetsDraw(chart) {
                if (!hay || !topCats.length) return;
                const { ctx } = chart;
                ctx.save();
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.font = "700 10.5px 'Inter', sans-serif";
                chart.data.datasets.forEach((ds, dIdx) => {
                    if (!chart.isDatasetVisible(dIdx)) return;
                    chart.getDatasetMeta(dIdx).data.forEach((bar, i) => {
                        if (ds.data[i] > 0) {
                            ctx.fillStyle = ds.backgroundColor || '#181818';
                            ctx.fillText(String(ds.data[i]), bar.x, bar.y - 3);
                        }
                    });
                });
                ctx.restore();
            }
        };

        chartDetalleAsesor = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: { labels: (hay && topCats.length) ? topCats.map(c => recortarEtiqueta(c, 18)) : ['Sin datos'], datasets },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { top: 18 } },
                plugins: {
                    legend: { position: 'top', align: 'end', labels: { boxWidth: 10, padding: 12, usePointStyle: true, pointStyle: 'circle', font: { size: 11 }, color: '#181818' } },
                    tooltip: {
                        ...TOOLTIP_VP,
                        callbacks: {
                            title: (items) => topCats[items[0]?.dataIndex] || '',
                            label: (ctx) => ctx.parsed.y > 0 ? ` ${ctx.dataset.label}: ${ctx.parsed.y} pz` : null
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: '#181818', font: { size: 11, weight: '600' } } },
                    y: { beginAtZero: true, grid: { color: '#ece8dc' }, border: { display: false }, ticks: { precision: 0, color: '#5c5950' } }
                }
            },
            plugins: [pluginValsCatAse]
        });
    }
    // #endregion

    // #region 3. MODAL BITÁCORA Y MOTOR PRINCIPAL
    window.abrirModalBitacoraVP = function (idKey) {
        const cita = window.datosHistorialVpRaw?.[idKey];
        const modal = document.getElementById('vp-bitacora-modal');
        if (!cita || !modal) return;

        document.getElementById('vp-modal-titulo').innerText = `Folio ${cita.Folio || '-'} · ${cita.Cliente || 'Cliente'}`;
        document.getElementById('vp-modal-sub').innerText =
            `${obtenerNombreAsesorVP(cita.Asesor)} · ${cita.Fecha || ''} · ${cita.Vehiculo || ''} (${cita.Placas || 'S/P'})`;

        const piezasHtml = (cita.venta_perdida_array || []).map(r => {
            const npTag = r.numeroParte ? `<code style="font-size:0.72rem; background:var(--fondo-suave); padding:1px 5px; border-radius:4px; margin-right:4px;">${window.escapeHTML(r.numeroParte)}</code>` : '';
            return `<div>• ${npTag}<strong style="color:var(--color-error);">${window.escapeHTML(r.pieza || r.categoria || 'Pieza')}</strong> — <em>${window.escapeHTML(r.motivo || 'Sin motivo')}</em></div>`;
        }).join('');
        document.getElementById('vp-modal-piezas').innerHTML =
            `<div style="font-size:0.7rem; font-weight:700; text-transform:uppercase; color:var(--texto-secundario); margin-bottom:4px;">Refacciones / Trabajos Rechazados</div>${piezasHtml}`;

        const seg = cita.seguimiento_vp || {};
        const notasEl = document.getElementById('vp-modal-notas');
        if (seg.bitacora && Object.keys(seg.bitacora).length > 0) {
            const logs = Object.values(seg.bitacora).sort((a, b) => (b.ts || 0) - (a.ts || 0));
            notasEl.innerHTML = logs.map(lg => `
                <div class="vp-modal-log-item">
                    <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:3px; flex-wrap:wrap;">
                        <strong>${window.escapeHTML(lg.fechaStr || '')}${lg.canal ? ` · ${window.escapeHTML(lg.canal)}` : ''}</strong>
                        <span class="status-pill">${window.escapeHTML(lg.estatus || 'Seguimiento')}${lg.proximaFecha ? ` · Próx: ${window.escapeHTML(lg.proximaFecha)}` : ''}</span>
                    </div>
                    <div style="font-size:0.82rem; color:var(--texto-principal);">${window.escapeHTML(lg.nota || '')}</div>
                </div>
            `).join('');
        } else {
            notasEl.innerHTML = `<div style="padding:14px; text-align:center; color:var(--texto-secundario); font-size:0.82rem;">El asesor aún no ha registrado notas de contacto para esta orden.</div>`;
        }

        modal.style.display = 'flex';
    };

    window.renderizarVentasPerdidasAdmin = function (forzarGraficas = false) {
        const { mes, anio, mesAnio } = obtenerMesYAnioSeleccionados();
        const filtroAsesor = document.getElementById('vp-filtro-asesor')?.value || 'ALL';
        const textoBuscar = String(document.getElementById('vp-admin-buscar')?.value || '').trim().toUpperCase();
        const ahora = Date.now();

        // Poblar selector de semanas del mes seleccionado
        const semanasMes = construirSemanasDelMes(mes, anio);
        const selSem = document.getElementById('vp-filtro-semana');
        let semanaObj = semanasMes.find(s => s.key === vpSemanaActiva) || null;
        if (!semanaObj && semanasMes.length > 0) {
            const hoy = new Date();
            const esMesActual = String(hoy.getMonth() + 1).padStart(2, '0') === mes && String(hoy.getFullYear()) === anio;
            if (esMesActual) {
                semanaObj = semanasMes.find(s => hoy.getDate() >= s.diaIni && hoy.getDate() <= s.diaFin) || semanasMes[semanasMes.length - 1];
            } else {
                semanaObj = semanasMes[semanasMes.length - 1];
            }
            vpSemanaActiva = semanaObj.key;
        }
        if (selSem) {
            selSem.innerHTML = semanasMes.map(s =>
                `<option value="${window.escapeHTML(s.key)}" ${s.key === vpSemanaActiva ? 'selected' : ''}>${window.escapeHTML(s.label)}</option>`
            ).join('');
        }

        const todasVP = Object.entries(window.datosHistorialVpRaw || {})
            .map(([key, c]) => ({
                ...c,
                _key: key,
                _mesAnio: normalizarMesAnioVP(c?.Fecha),
                _asesorId: obtenerIdAsesorVP(c?.Asesor),
                _asesorNom: obtenerNombreAsesorVP(c?.Asesor),
                _modelo: normalizarModeloVP(c?.Vehiculo)
            }))
            .filter(c => c && c.Fecha && Array.isArray(c.venta_perdida_array) && c.venta_perdida_array.length > 0)
            .sort((a, b) => (b.timestampEntrega || 0) - (a.timestampEntrega || 0));

        const delPeriodo = todasVP.filter(c => cumpleFiltroPeriodoVP(c.Fecha, mesAnio, semanaObj));

        // Badge rojo del menú: VP del mes seleccionado con >= 3 días sin contacto
        const rezagadasMes = todasVP.filter(c => {
            if (c._mesAnio !== mesAnio) return false;
            const seg = c.seguimiento_vp;
            if (seg && seg.estatus) return false;
            const dias = c.timestampEntrega ? Math.floor((ahora - c.timestampEntrega) / 86400000) : 0;
            return dias >= 3;
        }).length;
        actualizarBadgeMenu(rezagadasMes);

        if (!forzarGraficas && window.vistaAdminActual !== 'ventas-perdidas') return;
        asegurarCotizacionesRefVP();
        sincronizarSwitchesVP();

        const baseParaModelos = filtroAsesor === 'ALL' ? delPeriodo : delPeriodo.filter(c => c._asesorId === filtroAsesor);
        const conteoModelosTodos = {};
        baseParaModelos.forEach(c => {
            conteoModelosTodos[c._modelo] = (conteoModelosTodos[c._modelo] || 0) + 1;
        });
        const ordModelosTodos = Object.entries(conteoModelosTodos).sort((a, b) => b[1] - a[1]);

        if (vpFiltroModelo !== 'ALL' && !conteoModelosTodos[vpFiltroModelo]) {
            vpFiltroModelo = 'ALL';
        }

        const chipsCont = document.getElementById('vp-modelos-chips');
        if (chipsCont) {
            if (ordModelosTodos.length === 0) {
                chipsCont.innerHTML = '';
            } else {
                const chipTodos = `<button type="button" class="vp-modelo-chip ${vpFiltroModelo === 'ALL' ? 'activo' : ''}" data-modelo="ALL">Todos <span>${baseParaModelos.length}</span></button>`;
                const chipsMod = ordModelosTodos.map(([mod, cant]) =>
                    `<button type="button" class="vp-modelo-chip ${vpFiltroModelo === mod ? 'activo' : ''}" data-modelo="${window.escapeHTML(mod)}">${window.escapeHTML(mod)} <span>${cant}</span></button>`
                ).join('');
                chipsCont.innerHTML = `<span class="vp-chips-lbl">Filtrar por carro:</span>${chipTodos}${chipsMod}`;
            }
        }

        const periodoTxt = (vpModoPeriodo === 'semana' && semanaObj) ? semanaObj.label : `Mes ${mesAnio}`;
        const pillPer = document.getElementById('vp-admin-periodo-pill');
        if (pillPer) {
            const sufijoMod = vpFiltroModelo !== 'ALL' ? ` · ${vpFiltroModelo}` : '';
            pillPer.innerText = `● En vivo · ${periodoTxt}${sufijoMod}`;
        }

        // Recibidos del periodo (cruzados por asesor y por modelo para incidencia)
        const recibidosPorAsesor = { JARED: 0, EUGENIA: 0, OTRO: 0 };
        const recibidosPorModelo = {};
        let totalRecibidosPeriodo = 0;
        Object.values(window.datosCitasRaw || {}).forEach(c => {
            if (!c || !c.Fecha) return;
            const asis = String(c.asistio || '').toLowerCase().trim();
            if (asis !== 'sí' && asis !== 'si') return;
            if (!cumpleFiltroPeriodoVP(c.Fecha, mesAnio, semanaObj)) return;
            const idA = obtenerIdAsesorVP(c.Asesor);
            if (filtroAsesor !== 'ALL' && idA !== filtroAsesor) return;
            const mod = normalizarModeloVP(c.Vehiculo);
            recibidosPorModelo[mod] = (recibidosPorModelo[mod] || 0) + 1;
            if (vpFiltroModelo !== 'ALL' && mod !== vpFiltroModelo) return;
            recibidosPorAsesor[idA] = (recibidosPorAsesor[idA] || 0) + 1;
            totalRecibidosPeriodo++;
        });

        const baseFiltrada = vpFiltroModelo === 'ALL' ? baseParaModelos : baseParaModelos.filter(c => c._modelo === vpFiltroModelo);

        let totalPiezas = 0, porFaltaStock = 0, contactadas = 0, recuperadas = 0, enSeguimiento = 0, rezagadas3d = 0;
        let sumaDias = 0, conteoDias = 0;
        const conteoPiezas = {}, conteoMotivos = {};
        const mapaPedido = {};

        const crearAse = (id, nombre) => ({
            id, nombre, recibidos: recibidosPorAsesor[id] || 0,
            ordenesVP: 0, piezas: 0, sinContacto: 0, contactadas: 0,
            recuperadas: 0, enSeguimiento: 0, perdidaDef: 0,
            faltaStock: 0, sumaDias: 0, conteoDias: 0
        });
        const mapaAsesores = {
            JARED: crearAse('JARED', 'Luis Jared'),
            EUGENIA: crearAse('EUGENIA', 'Eugenia Narcia')
        };

        baseFiltrada.forEach(c => {
            if (!mapaAsesores[c._asesorId]) mapaAsesores[c._asesorId] = crearAse(c._asesorId, c._asesorNom);
            const st = mapaAsesores[c._asesorId];
            st.ordenesVP++;

            const seg = c.seguimiento_vp;
            if (seg && seg.estatus) {
                contactadas++;
                st.contactadas++;
                if (seg.estatus === 'Recuperada') {
                    recuperadas++;
                    st.recuperadas++;
                } else if (seg.estatus === 'En seguimiento') {
                    enSeguimiento++;
                    st.enSeguimiento++;
                } else {
                    st.perdidaDef++;
                }
                if (typeof seg.diasPrimerContacto === 'number') {
                    sumaDias += seg.diasPrimerContacto;
                    conteoDias++;
                    st.sumaDias += seg.diasPrimerContacto;
                    st.conteoDias++;
                }
            } else {
                st.sinContacto++;
                const dias = c.timestampEntrega ? Math.floor((ahora - c.timestampEntrega) / 86400000) : 0;
                if (dias >= 3) rezagadas3d++;
            }

            c.venta_perdida_array.forEach(r => {
                totalPiezas++;
                st.piezas++;
                const mot = normalizarMotivoVP(r.motivo);
                const catStd = normalizarPiezaVP(r.pieza, r.categoria);
                const piezaExacta = String(r.pieza || catStd || 'OTRO').trim().toUpperCase();
                const esSinStock = mot === 'Sin existencia en Refacciones';

                conteoMotivos[mot] = (conteoMotivos[mot] || 0) + 1;
                conteoPiezas[catStd] = (conteoPiezas[catStd] || 0) + 1;
                if (esSinStock) {
                    porFaltaStock++;
                    st.faltaStock++;
                }

                const keyPed = `${c._modelo}||${piezaExacta}`;
                if (!mapaPedido[keyPed]) {
                    mapaPedido[keyPed] = { modelo: c._modelo, categoria: catStd, pieza: piezaExacta, sinStock: 0, total: 0 };
                }
                mapaPedido[keyPed].total++;
                if (esSinStock) mapaPedido[keyPed].sinStock++;
            });
        });

        const ordPiezas = Object.entries(conteoPiezas).sort((a, b) => b[1] - a[1]);
        const ordMotivos = Object.entries(conteoMotivos).sort((a, b) => b[1] - a[1]);
        const listaPedido = Object.values(mapaPedido).sort((a, b) => (b.total - a.total) || (b.sinStock - a.sinStock));

        const sinContactoTotal = Math.max(0, baseFiltrada.length - contactadas);
        const pctIncid = totalRecibidosPeriodo > 0 ? ((baseFiltrada.length / totalRecibidosPeriodo) * 100).toFixed(1) : '0.0';
        const pctRecup = baseFiltrada.length > 0 ? Math.round((recuperadas / baseFiltrada.length) * 100) : 0;
        const pctContacto = baseFiltrada.length > 0 ? Math.round((contactadas / baseFiltrada.length) * 100) : 0;
        const promDias = conteoDias > 0 ? (sumaDias / conteoDias).toFixed(1) : '0.0';
        const pctStock = totalPiezas > 0 ? Math.round((porFaltaStock / totalPiezas) * 100) : 0;

        // Barra compacta de KPIs
        const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.innerText = txt; };
        setTxt('vp-kpi-ordenes', String(baseFiltrada.length));
        setTxt('vp-kpi-incidencia', `${pctIncid}% incid. · ${totalPiezas} pz`);
        setTxt('vp-kpi-recup', `${pctRecup}%`);
        setTxt('vp-kpi-recup-sub', `${recuperadas} recup. · ${enSeguimiento} seg.`);

        const elCont = document.getElementById('vp-kpi-contacto');
        if (elCont) {
            elCont.innerText = `${pctContacto}%`;
            elCont.style.color = pctContacto >= 80 ? 'var(--color-ok)' : (pctContacto >= 50 ? 'var(--color-alerta)' : 'var(--color-error)');
        }
        setTxt('vp-kpi-contacto-sub', `Prom: ${promDias} d · ${enSeguimiento} activas`);

        const elSinC = document.getElementById('vp-kpi-sincont');
        if (elSinC) {
            elSinC.innerText = String(sinContactoTotal);
            elSinC.style.color = sinContactoTotal > 0 ? 'var(--color-error)' : 'var(--color-ok)';
        }
        setTxt('vp-kpi-sincont-sub', `${rezagadas3d} rezagadas (+3d)`);

        setTxt('vp-kpi-sinstock', `${pctStock}%`);
        setTxt('vp-kpi-sinstock-sub', `${porFaltaStock} de ${totalPiezas} piezas`);

        setTxt('vp-top-resumen-pill', vpFiltroModelo !== 'ALL'
            ? `Modelo activo: ${vpFiltroModelo} · Pieza top: ${ordPiezas[0]?.[0] || '—'}`
            : `Pieza top: ${ordPiezas[0]?.[0] || '—'} · Modelo top: ${ordModelosTodos[0]?.[0] || '—'}`);

        document.querySelectorAll('#vista-ventas-perdidas [data-vp-filter]').forEach(card => {
            card.classList.toggle('kpi-activo', card.dataset.vpFilter === vpFiltroEstatus);
        });

        // Datos de Pedido a Refacciones
        const conFaltaStock = listaPedido.filter(it => it.sinStock > 0);
        setTxt('vp-pedido-titulo', vpFiltroModelo !== 'ALL' ? `Faltantes Sin Stock · ${vpFiltroModelo}` : 'Faltantes Sin Stock vs Demanda');
        setTxt('vp-pedido-pill', conFaltaStock.length > 0 ? `${conFaltaStock.length} pieza(s) sin stock` : `${listaPedido.length} pieza(s) en demanda`);

        const lineasCopiar = listaPedido.slice(0, 25).map(it => {
            const prio = it.sinStock >= 2 ? '[URGENTE]' : (it.sinStock === 1 ? '[REVISAR STOCK]' : '[DEMANDA]');
            return `• ${it.modelo} | ${it.pieza} (${it.categoria}) — Sin stock: ${it.sinStock} · Total: ${it.total} ${prio}`;
        });
        ultimoTextoPedido = listaPedido.length > 0
            ? `PEDIDO SUGERIDO A REFACCIONES — ${vpFiltroModelo !== 'ALL' ? vpFiltroModelo : 'TODOS LOS MODELOS'} (${periodoTxt})\n${lineasCopiar.join('\n')}`
            : '';

        const tbodyPed = document.getElementById('tbody-vp-pedido');
        if (tbodyPed) {
            if (listaPedido.length === 0) {
                tbodyPed.innerHTML = `<tr><td colspan="5" style="padding:18px; color:var(--texto-secundario);">Sin piezas rechazadas para este filtro.</td></tr>`;
            } else {
                tbodyPed.innerHTML = listaPedido.slice(0, 20).map(it => {
                    let prioBadge = `<span class="vp-badge vp-badge-neu">Demanda</span>`;
                    if (it.sinStock >= 2) prioBadge = `<span class="vp-badge vp-badge-err">Urgente</span>`;
                    else if (it.sinStock === 1) prioBadge = `<span class="vp-badge vp-badge-warn">Revisar</span>`;
                    return `<tr style="${it.sinStock >= 2 ? 'background:#fff7f7;' : ''}">
                        <td style="text-align:left;"><strong>${window.escapeHTML(it.modelo)}</strong></td>
                        <td style="text-align:left; font-weight:700;">${window.escapeHTML(it.pieza)}</td>
                        <td style="color:${it.sinStock > 0 ? 'var(--color-error)' : 'var(--texto-secundario)'}; font-weight:700;">${it.sinStock}</td>
                        <td><strong>${it.total}</strong></td>
                        <td>${prioBadge}</td>
                    </tr>`;
                }).join('');
            }
        }

        // Ranking de Números de Parte (Solo Asesores de Servicio, de mayor a menor)
        const rankingPartes = construirRankingPartesVP(baseFiltrada, cotizacionesRefCache, vpFiltroModelo, mesAnio, semanaObj);
        const lineasPartesCopiar = rankingPartes.slice(0, 25).map(p =>
            `• [${p.prioTxt.toUpperCase()}] ${p.np} — ${p.descripcion || 'Refacción'} (${p.modelosTxt}) | Cotizadas: ${p.piezas} pz · Sin stock: ${p.piezasSinStock} · ${fmtMoneyVP(p.monto)}`
        );
        ultimoTextoPedidoPartes = rankingPartes.length > 0
            ? `PEDIDO PRIORITARIO SERVICIO (NO. DE PARTE) — ${vpFiltroModelo !== 'ALL' ? vpFiltroModelo : 'TODOS LOS MODELOS'} (${periodoTxt})\n${lineasPartesCopiar.join('\n')}`
            : ultimoTextoPedido;

        // Mini-tabla "No. Parte" dentro de la tarjeta superior
        const tbodyPartesMini = document.getElementById('tbody-vp-partes-mini');
        if (tbodyPartesMini) {
            if (cotizacionesRefCache === null && cargandoCotizacionesRef) {
                tbodyPartesMini.innerHTML = `<tr><td colspan="6" style="padding:18px; color:var(--texto-secundario);">Cargando cotizaciones de servicio...</td></tr>`;
            } else if (rankingPartes.length === 0) {
                tbodyPartesMini.innerHTML = `<tr><td colspan="6" style="padding:18px; color:var(--texto-secundario);">Sin números de parte cotizados para Asesores de Servicio en este periodo.</td></tr>`;
            } else {
                tbodyPartesMini.innerHTML = rankingPartes.slice(0, 20).map(p => `<tr style="${p.prioRank === 1 ? 'background:#fff7f7;' : ''}">
                    <td style="text-align:left; font-weight:700; white-space:nowrap;">${window.escapeHTML(p.np)}</td>
                    <td style="text-align:left;">${window.escapeHTML(p.descripcion || '—')}<div style="font-size:0.69rem; color:var(--texto-secundario);">${window.escapeHTML(p.modelosTxt)}</div></td>
                    <td style="color:${p.sinStock > 0 ? 'var(--color-error)' : 'var(--texto-secundario)'}; font-weight:700;">${p.piezasSinStock}</td>
                    <td><strong>${p.piezas}</strong></td>
                    <td>${fmtMoneyVP(p.monto)}</td>
                    <td><span class="vp-badge ${p.prioCls}">${p.prioTxt}</span></td>
                </tr>`).join('');
            }
        }

        // Panel dedicado de Números de Parte por Carro (Gráfica por defecto + switch Tabla)
        const panelPartesCarro = document.getElementById('vp-partes-carro-panel');
        if (panelPartesCarro) {
            const mostrarPorCarro = vpFiltroModelo !== 'ALL';
            panelPartesCarro.classList.toggle('oculto', !mostrarPorCarro);
            if (mostrarPorCarro) {
                const totalPzPartes = rankingPartes.reduce((s, p) => s + p.piezas, 0);
                setTxt('vp-partes-carro-titulo', `Números de Parte Más Cotizados · ${vpFiltroModelo} (Solo Servicio)`);
                setTxt('vp-partes-carro-pill', `${rankingPartes.length} No. Parte · ${totalPzPartes} pz cotizadas`);
                dibujarGraficaPartesCarroVP(rankingPartes);

                const tbodyPC = document.getElementById('tbody-vp-partes-carro');
                if (tbodyPC) {
                    if (cotizacionesRefCache === null && cargandoCotizacionesRef) {
                        tbodyPC.innerHTML = `<tr><td colspan="7" style="padding:18px; color:var(--texto-secundario);">Consultando cotizaciones de servicio...</td></tr>`;
                    } else if (rankingPartes.length === 0) {
                        tbodyPC.innerHTML = `<tr><td colspan="7" style="padding:18px; color:var(--texto-secundario);">Sin cotizaciones de Asesores de Servicio para ${window.escapeHTML(vpFiltroModelo)} en ${window.escapeHTML(periodoTxt)}.</td></tr>`;
                    } else {
                        tbodyPC.innerHTML = rankingPartes.slice(0, 30).map(p => `<tr style="${p.prioRank === 1 ? 'background:#fff7f7;' : ''}">
                            <td><span class="vp-badge ${p.prioCls}">${p.prioTxt}</span></td>
                            <td style="text-align:left; font-weight:700; font-family:monospace; font-size:0.84rem; white-space:nowrap;">${window.escapeHTML(p.np)}</td>
                            <td style="text-align:left;">${window.escapeHTML(p.descripcion || '—')}</td>
                            <td><span class="status-pill">${window.escapeHTML(p.origenTxt)}</span></td>
                            <td><strong>${p.piezas}</strong></td>
                            <td style="color:${p.piezasSinStock > 0 ? 'var(--color-error)' : 'var(--texto-secundario)'}; font-weight:700;">${p.piezasSinStock}</td>
                            <td style="font-weight:700;">${fmtMoneyVP(p.monto)}</td>
                        </tr>`).join('');
                    }
                }
            }
        }

        // Tabla comparativa de asesores (switch Tabla)
        const filasAse = Object.values(mapaAsesores).filter(a => filtroAsesor === 'ALL' || a.id === filtroAsesor);
        const tbodyAse = document.getElementById('tbody-vp-asesores');
        if (tbodyAse) {
            let htmlAse = filasAse.map(a => {
                const inc = a.recibidos > 0 ? ((a.ordenesVP / a.recibidos) * 100).toFixed(1) : '0.0';
                const pCont = a.ordenesVP > 0 ? Math.round((a.contactadas / a.ordenesVP) * 100) : 0;
                const pRec = a.ordenesVP > 0 ? Math.round((a.recuperadas / a.ordenesVP) * 100) : 0;
                const pStk = a.piezas > 0 ? Math.round((a.faltaStock / a.piezas) * 100) : 0;
                const dProm = a.conteoDias > 0 ? (a.sumaDias / a.conteoDias).toFixed(1) + ' d' : '—';
                return `<tr>
                    <td style="text-align:left; font-weight:700;">${window.escapeHTML(a.nombre)}</td>
                    <td>${a.recibidos}</td>
                    <td><strong>${a.ordenesVP}</strong></td>
                    <td>${inc}%</td>
                    <td style="color:${a.sinContacto > 0 ? 'var(--color-error)' : 'var(--color-ok)'}; font-weight:700;">${a.sinContacto}</td>
                    <td style="color:${pCont >= 80 ? 'var(--color-ok)' : 'var(--color-alerta)'}; font-weight:700;">${pCont}%</td>
                    <td style="color:var(--color-ok); font-weight:700;">${a.recuperadas} (${pRec}%)</td>
                    <td>${dProm}</td>
                    <td style="color:var(--color-error); font-weight:600;">${pStk}%</td>
                </tr>`;
            }).join('');

            htmlAse += `<tr class="row-total">
                <td style="text-align:left;">TOTALES</td>
                <td>${totalRecibidosPeriodo}</td>
                <td>${baseFiltrada.length}</td>
                <td>${pctIncid}%</td>
                <td style="color:${sinContactoTotal > 0 ? 'var(--color-error)' : 'var(--color-ok)'};">${sinContactoTotal}</td>
                <td>${pctContacto}%</td>
                <td style="color:var(--color-ok);">${recuperadas} (${pctRecup}%)</td>
                <td>${conteoDias > 0 ? promDias + ' d' : '—'}</td>
                <td style="color:var(--color-error);">${pctStock}%</td>
            </tr>`;
            tbodyAse.innerHTML = htmlAse;
        }

        // Renderizar las 4 gráficas superiores
        dibujarGraficaAsesoresVP(filasAse);
        dibujarGraficaFaltantesVP(listaPedido);
        dibujarGraficaMotivosOCategoriasVP(ordMotivos, ordPiezas, totalPiezas);
        dibujarGraficaModelosOTendenciaVP(ordModelosTodos, recibidosPorModelo, baseFiltrada);

        // Detalle de órdenes filtrado (Gráfica por Asesor por defecto + switch a Tabla)
        const detalleFiltrado = baseFiltrada.filter(c => {
            const seg = c.seguimiento_vp || {};
            if (vpFiltroEstatus === 'SIN_CONTACTO' && seg.estatus) return false;
            if (vpFiltroEstatus === 'EN_SEGUIMIENTO' && seg.estatus !== 'En seguimiento') return false;
            if (vpFiltroEstatus === 'RECUPERADA' && seg.estatus !== 'Recuperada') return false;
            if (vpFiltroEstatus === 'PERDIDA' && seg.estatus !== 'Perdida definitiva') return false;
            if (vpFiltroEstatus === 'SIN_STOCK') {
                const tieneSinStock = c.venta_perdida_array.some(r => normalizarMotivoVP(r.motivo) === 'Sin existencia en Refacciones');
                if (!tieneSinStock) return false;
            }
            if (textoBuscar) {
                const piezasTxt = c.venta_perdida_array.map(r => `${r.pieza || ''} ${r.categoria || ''} ${r.motivo || ''}`).join(' ');
                const hay = `${c.Folio || ''} ${c.Cliente || ''} ${c.Vehiculo || ''} ${c._modelo} ${c.Placas || ''} ${c._asesorNom} ${piezasTxt}`.toUpperCase();
                if (!hay.includes(textoBuscar)) return false;
            }
            return true;
        });

        setTxt('vp-detalle-count', `${detalleFiltrado.length} orden(es) · ${periodoTxt}`);
        dibujarGraficaDetalleAsesorVP(detalleFiltrado, ahora);

        const tbodyDet = document.getElementById('tbody-vp-detalle');
        if (!tbodyDet) return;

        if (detalleFiltrado.length === 0) {
            tbodyDet.innerHTML = `<tr><td colspan="8" style="padding:20px; color:var(--texto-secundario);">Sin ventas perdidas para los filtros seleccionados.</td></tr>`;
            return;
        }

        tbodyDet.innerHTML = detalleFiltrado.map(c => {
            const piezasHtml = c.venta_perdida_array.map(r => {
                const motStd = normalizarMotivoVP(r.motivo);
                const clsMot = motStd === 'Sin existencia en Refacciones' ? 'color:var(--color-error); font-weight:600;' : 'color:var(--texto-secundario);';
                return `• <strong>${window.escapeHTML(r.pieza || r.categoria || 'Pieza')}</strong> <span style="${clsMot}">(${window.escapeHTML(r.motivo || 'Sin motivo')})</span>`;
            }).join('<br>');

            const seg = c.seguimiento_vp;
            const diasTrans = c.timestampEntrega ? Math.max(0, Math.floor((ahora - c.timestampEntrega) / 86400000)) : 0;
            let badgeSeg = '';
            if (!seg || !seg.estatus) {
                const cls = diasTrans >= 7 ? 'vp-badge-err' : (diasTrans >= 3 ? 'vp-badge-warn' : 'vp-badge-neu');
                badgeSeg = `<span class="vp-badge ${cls}">Sin contacto · ${diasTrans}d</span>`;
            } else {
                const cls = seg.estatus === 'Recuperada' ? 'vp-badge-ok' : (seg.estatus === 'Perdida definitiva' ? 'vp-badge-err' : 'vp-badge-info');
                const ordTxt = seg.ordenFactura ? `<div style="font-size:0.7rem; color:var(--color-ok); font-weight:700; margin-top:2px;">Ord: ${window.escapeHTML(seg.ordenFactura)}</div>` : '';
                const dTxt = seg.diasPrimerContacto !== undefined ? `<div style="font-size:0.69rem; color:var(--texto-secundario);">1er contacto: ${seg.diasPrimerContacto}d</div>` : '';
                badgeSeg = `<span class="vp-badge ${cls}">${window.escapeHTML(seg.estatus)}</span>${ordTxt}${dTxt}`;
            }

            const numNotas = seg?.bitacora ? Object.keys(seg.bitacora).length : 0;
            return `<tr>
                <td><strong>${window.escapeHTML(fechaCortaVP(c.Fecha))}</strong></td>
                <td><strong>${window.escapeHTML(c.Folio || '-')}</strong></td>
                <td style="text-align:left;">${window.escapeHTML(c._asesorNom)}</td>
                <td style="text-align:left;"><strong>${window.escapeHTML(c.Cliente || '-')}</strong><div style="font-size:0.72rem; color:var(--texto-secundario);">${window.escapeHTML(c.Vehiculo || '')}</div></td>
                <td><strong>${window.escapeHTML(c.Placas || 'S/P')}</strong></td>
                <td style="text-align:left; font-size:0.78rem; line-height:1.4;">${piezasHtml}</td>
                <td>${badgeSeg}</td>
                <td><button type="button" class="btn-pildora" style="padding:4px 10px; font-size:0.73rem;" onclick="window.abrirModalBitacoraVP('${window.escapeHTML(c._key)}')">Notas (${numNotas})</button></td>
            </tr>`;
        }).join('');
    };
    // #endregion

    // #region 4. SUSCRIPCIÓN DATAHUB Y EVENTOS
    document.addEventListener('DOMContentLoaded', () => {
        if (window.DataHub) {
            window.DataHub.subscribe('historial_completado', (val) => {
                window.datosHistorialVpRaw = val || {};
                window.renderizarVentasPerdidasAdmin();
            });
        }

        document.getElementById('btnVpPeriodoMes')?.addEventListener('click', () => {
            vpModoPeriodo = 'mes';
            window.renderizarVentasPerdidasAdmin(true);
        });
        document.getElementById('btnVpPeriodoSemana')?.addEventListener('click', () => {
            vpModoPeriodo = 'semana';
            window.renderizarVentasPerdidasAdmin(true);
        });
        document.getElementById('vp-filtro-semana')?.addEventListener('change', (e) => {
            vpSemanaActiva = e.target.value || '';
            window.renderizarVentasPerdidasAdmin(true);
        });

        document.getElementById('vp-filtro-asesor')?.addEventListener('change', () => window.renderizarVentasPerdidasAdmin(true));
        document.getElementById('vp-admin-buscar')?.addEventListener('input', () => window.renderizarVentasPerdidasAdmin(true));

        document.getElementById('vp-modelos-chips')?.addEventListener('click', (e) => {
            const chip = e.target.closest('.vp-modelo-chip');
            if (chip) seleccionarModeloVP(chip.dataset.modelo || 'ALL');
        });

        document.getElementById('btnVpCopiarPedido')?.addEventListener('click', async () => {
            const texto = (vpVistaPedido === 'partes' && ultimoTextoPedidoPartes) ? ultimoTextoPedidoPartes : ultimoTextoPedido;
            if (!texto) {
                if (typeof window.mostrarToast === 'function') window.mostrarToast('No hay piezas para copiar en este filtro.');
                return;
            }
            const ok = await copiarTextoSeguro(texto);
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast(ok ? 'Lista de pedido copiada al portapapeles.' : 'No se pudo copiar la lista.');
            }
        });

        document.getElementById('btnVpCopiarPartesCarro')?.addEventListener('click', async () => {
            if (!ultimoTextoPedidoPartes) {
                if (typeof window.mostrarToast === 'function') window.mostrarToast('No hay números de parte para copiar.');
                return;
            }
            const ok = await copiarTextoSeguro(ultimoTextoPedidoPartes);
            if (typeof window.mostrarToast === 'function') {
                window.mostrarToast(ok ? 'Pedido con Números de Parte copiado al portapapeles.' : 'No se pudo copiar la lista.');
            }
        });

        // Delegación unificada para barra KPI y switches de Ventas Perdidas
        document.getElementById('vista-ventas-perdidas')?.addEventListener('click', (e) => {
            const kpiBtn = e.target.closest('[data-vp-filter]');
            if (kpiBtn) {
                const target = kpiBtn.dataset.vpFilter || 'ALL';
                vpFiltroEstatus = (vpFiltroEstatus === target && target !== 'ALL') ? 'ALL' : target;
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnAse = e.target.closest('[data-vp-ase-vista]');
            if (btnAse) {
                vpVistaAsesores = btnAse.dataset.vpAseVista === 'tabla' ? 'tabla' : 'grafica';
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnPed = e.target.closest('[data-vp-ped-vista]');
            if (btnPed) {
                const v = btnPed.dataset.vpPedVista;
                vpVistaPedido = (v === 'tabla' || v === 'partes') ? v : 'grafica';
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnPc = e.target.closest('[data-vp-pc-vista]');
            if (btnPc) {
                vpVistaPartesCarro = btnPc.dataset.vpPcVista === 'tabla' ? 'tabla' : 'grafica';
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnDetV = e.target.closest('[data-vp-det-vista]');
            if (btnDetV) {
                vpVistaDetalle = btnDetV.dataset.vpDetVista === 'tabla' ? 'tabla' : 'grafica';
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnDetM = e.target.closest('[data-vp-det-modo]');
            if (btnDetM) {
                vpModoDetalle = btnDetM.dataset.vpDetModo === 'rezago' ? 'rezago' : 'categoria';
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnMot = e.target.closest('[data-vp-mot-modo]');
            if (btnMot) {
                vpModoMotivos = btnMot.dataset.vpMotModo === 'categorias' ? 'categorias' : 'motivos';
                window.renderizarVentasPerdidasAdmin(true);
                return;
            }
            const btnMod = e.target.closest('[data-vp-mod-modo]');
            if (btnMod) {
                vpModoModelos = btnMod.dataset.vpModModo === 'tendencia' ? 'tendencia' : 'modelos';
                window.renderizarVentasPerdidasAdmin(true);
            }
        });
    });
    // #endregion
})();
