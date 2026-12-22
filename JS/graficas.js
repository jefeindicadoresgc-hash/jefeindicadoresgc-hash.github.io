// #region 1. CONFIGURACIÓN GLOBAL, PALETA E INSTANCIAS
const instanciasGraficas = {
    termometro: null,
    proyeccion: null,
    asesores: null,
    taller: null,
    citasDiarias: null,
    noShowDiarios: null,
    sleepingDiarios: null,
    motivosNoShow: null,
    rentabilidadLineas: null,
    asesoresVentasDetalle: null,
    asesoresKpiRef: null,
    asesoresServicios: null,
    asesoresRecepcion: null
};

window.modoGraficaRentabilidad = 'total'; // 'total' | 'divisiones'
window.divisionGraficaRentabilidad = 'ALL';

const PALETA = {
    negro: '#181818',
    verde: '#256d47',
    rojo: '#b83227',
    alerta: '#b7791f',
    grisSuave: '#d6cfc0',
    grisTexto: '#5c5950',
    bordeGrid: '#ece8dc'
};

let timerDebounceGraficas = null;
const graficasYaAnimadas = new Set();
let dashPrimerRenderHecho = false;
let timerDashFallback = null;

function formatearEjeDinero(valor) {
    const num = window.parseNumero ? window.parseNumero(valor) : (parseFloat(valor) || 0);
    if (Math.abs(num) >= 1000000) return '$' + (num / 1000000).toFixed(1) + 'M';
    if (Math.abs(num) >= 1000) return '$' + (num / 1000).toFixed(0) + 'k';
    return '$' + num;
}

function leerPorcentajeDOM(id) {
    const el = document.getElementById(id);
    if (!el) return 0;
    return window.parseNumero(el.textContent);
}

function calcularAvanceIdealMes() {
    const mes = parseInt(document.getElementById('select-mes')?.value || '1', 10) - 1;
    const anio = parseInt(document.getElementById('select-anio')?.value || '2026', 10);
    const diasLV = window.parseNumero(document.getElementById('ret-dias-lv')?.value) || 22;
    const diasSab = window.parseNumero(document.getElementById('ret-dias-sab')?.value) || 4;
    const totalDias = diasLV + diasSab;

    const hoy = new Date();
    let transcurridos = 0;

    if (hoy.getFullYear() > anio || (hoy.getFullYear() === anio && hoy.getMonth() > mes)) {
        transcurridos = totalDias;
    } else if (hoy.getFullYear() < anio || (hoy.getFullYear() === anio && hoy.getMonth() < mes)) {
        transcurridos = 0;
    } else {
        for (let d = 1; d <= hoy.getDate(); d++) {
            if (new Date(anio, mes, d).getDay() !== 0) transcurridos++;
        }
        if (transcurridos > totalDias) transcurridos = totalDias;
    }

    const pctIdeal = totalDias > 0 ? (transcurridos / totalDias) * 100 : 0;
    return { totalDias, transcurridos, restantes: Math.max(0, totalDias - transcurridos), pctIdeal };
}

function renderizarGrafica(clave, canvasId, config) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    try {
        const yaAnimada = graficasYaAnimadas.has(clave);
        config.options = config.options || {};
        config.options.animation = yaAnimada
            ? false
            : { duration: 380, easing: 'easeOutQuart' };

        if (instanciasGraficas[clave]) instanciasGraficas[clave].destroy();
        instanciasGraficas[clave] = new Chart(canvas.getContext('2d'), config);
        graficasYaAnimadas.add(clave);
    } catch (err) {
        console.error(`Error renderizando gráfica (${clave}):`, err);
    }
}

window.GraficasCore = {
    PALETA,
    formatearEjeDinero,
    calcularAvanceIdealMes,
    renderizarGrafica
};
// #endregion

// #region 2. GRÁFICA 1: TERMÓMETRO DE AVANCE VS. DÍA DE HOY (%)
function dibujarTermometro30() {
    const { pctIdeal } = calcularAvanceIdealMes();

    const pill = document.getElementById('dash-dia-ideal-pill');
    if (pill) pill.innerText = `Ritmo ideal hoy: ${pctIdeal.toFixed(0)}%`;

    const ase = window.datosAsesoresGrafica || { objetivos: [], ventas: [] };
    const sumObjAse = (ase.objetivos || []).reduce((a, b) => a + b, 0);
    const sumVenAse = (ase.ventas || []).reduce((a, b) => a + b, 0);
    const alcAsesores = sumObjAse > 0 ? (sumVenAse / sumObjAse) * 100 : 0;

    const labels = [
        'Rentabilidad',
        'Ventas Refacciones',
        'Compras Refacciones',
        'Asesores',
        'Mantenimientos',
        'Órdenes Normales'
    ];

    const alcMant = Number.isFinite(window.alcanceMantPct)
        ? parseFloat(window.alcanceMantPct.toFixed(1))
        : leerPorcentajeDOM('citas-mant-fact-sub');
    const alcOrd = Number.isFinite(window.alcanceOrdPct)
        ? parseFloat(window.alcanceOrdPct.toFixed(1))
        : leerPorcentajeDOM('ret-alcance-ord');

    const valores = [
        leerPorcentajeDOM('kpi-alcance'),
        leerPorcentajeDOM('alcance-tot-ref'),
        leerPorcentajeDOM('tot-alc-comp'),
        parseFloat(alcAsesores.toFixed(1)),
        alcMant,
        alcOrd
    ];

    const colores = valores.map(v => v >= pctIdeal ? PALETA.verde : PALETA.rojo);
    const maxEscala = Math.max(100, Math.ceil(Math.max(...valores, pctIdeal) / 10) * 10);

    const pluginLineaHoy = {
        id: 'lineaRitmoIdeal',
        afterDatasetsDraw(chart) {
            const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
            const xPos = x.getPixelForValue(pctIdeal);
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 2;
            ctx.strokeStyle = PALETA.negro;
            ctx.moveTo(xPos, top);
            ctx.lineTo(xPos, bottom);
            ctx.stroke();

            ctx.fillStyle = PALETA.negro;
            ctx.font = "700 10px 'Inter', sans-serif";
            ctx.textAlign = 'center';
            ctx.fillText(`HOY ${pctIdeal.toFixed(0)}%`, xPos, top - 6);
            ctx.restore();
        }
    };

    renderizarGrafica('termometro', 'chartTermometro30', {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Avance Actual (%)',
                data: valores,
                backgroundColor: colores,
                borderRadius: 6,
                barThickness: 18
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 18, right: 12 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        label: (ctx) => {
                            const val = ctx.parsed.x || 0;
                            const dif = val - pctIdeal;
                            const estado = dif >= 0
                                ? `▲ En ritmo (+${dif.toFixed(1)} pts)`
                                : `▼ Con rezago (${dif.toFixed(1)} pts)`;
                            return [
                                ` Avance actual: ${val.toFixed(1)}% (Esperado hoy: ${pctIdeal.toFixed(0)}%)`,
                                ` ${estado}`
                            ];
                        }
                    }
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    max: maxEscala,
                    grid: { color: PALETA.bordeGrid },
                    ticks: {
                        color: PALETA.grisTexto,
                        font: { family: "'Inter', sans-serif", size: 11 },
                        callback: (v) => v + '%'
                    }
                },
                y: {
                    grid: { display: false },
                    ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                }
            }
        },
        plugins: [pluginLineaHoy]
    });
}
// #endregion

// #region 3. GRÁFICA 2: PROYECCIÓN DE CIERRE A 30 DÍAS (RENTABILIDAD)
function dibujarProyeccion30() {
    const { totalDias, transcurridos, restantes } = calcularAvanceIdealMes();
    const objetivo = window.parseNumero(document.getElementById('input-objetivo')?.value);
    const utilidadReal = window.parseNumero(document.getElementById('kpi-utilidad')?.textContent);

    const metaDiaria = totalDias > 0 ? objetivo / totalDias : 0;
    const esperadoHoy = metaDiaria * transcurridos;
    const ritmoActual = transcurridos > 0 ? utilidadReal / transcurridos : 0;
    const proyeccionCierre = ritmoActual * totalDias;
    const pctProy = objetivo > 0 ? (proyeccionCierre / objetivo) * 100 : 0;

    const faltante = Math.max(0, objetivo - utilidadReal);
    const cuotaRestante = restantes > 0 ? (faltante / restantes) : faltante;
    const elCuota = document.getElementById('dash-cuota-restante');
    if (elCuota) {
        elCuota.innerText = window.mxnFormat.format(cuotaRestante) + ' / día';
        elCuota.style.color = cuotaRestante <= ritmoActual ? 'var(--color-ok)' : 'var(--color-error)';
    }

    const pillProy = document.getElementById('dash-proy-pill');
    if (pillProy) {
        pillProy.innerText = `Proyección cierre: ${pctProy.toFixed(0)}%`;
        pillProy.style.color = pctProy >= 100 ? 'var(--color-ok)' : 'var(--color-error)';
    }

    renderizarGrafica('proyeccion', 'chartProyeccion30', {
        type: 'bar',
        data: {
            labels: ['Utilidad Acumulada', 'Esperado a Hoy', 'Proyección Cierre', 'Meta del Mes'],
            datasets: [{
                label: 'Monto ($)',
                data: [
                    Math.round(utilidadReal),
                    Math.round(esperadoHoy),
                    Math.round(proyeccionCierre),
                    Math.round(objetivo)
                ],
                backgroundColor: [
                    PALETA.negro,
                    PALETA.grisSuave,
                    proyeccionCierre >= objetivo ? PALETA.verde : PALETA.rojo,
                    '#9ca3af'
                ],
                borderRadius: 8,
                maxBarThickness: 46
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        label: (ctx) => {
                            const notas = [
                                'Lo que se lleva ganado hasta hoy',
                                'Lo que debería llevarse hoy según el calendario',
                                'Estimación al cierre si se mantiene el ritmo diario',
                                'Objetivo total configurado para el mes'
                            ];
                            return [
                                ` ${window.mxnFormat.format(ctx.parsed.y || 0)}`,
                                ` ${notas[ctx.dataIndex] || ''}`
                            ];
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: PALETA.bordeGrid },
                    border: { display: false },
                    ticks: {
                        color: PALETA.grisTexto,
                        font: { family: "'Inter', sans-serif", size: 11 },
                        callback: (v) => formatearEjeDinero(v)
                    }
                }
            }
        }
    });
}
// #endregion

// #region 4. GRÁFICAS 3 Y 4: ASESORES Y TALLER
function dibujarGraficaAsesores() {
    const aseData = window.datosAsesoresGrafica || { labels: [], objetivos: [], ventas: [] };
    const hayDatos = Array.isArray(aseData.labels) && aseData.labels.length > 0;

    renderizarGrafica('asesores', 'chartAsesores', {
        type: 'bar',
        data: {
            labels: hayDatos ? aseData.labels : ['Sin datos'],
            datasets: [
                { label: 'Meta Mensual', data: hayDatos ? aseData.objetivos : [0], backgroundColor: PALETA.grisSuave, borderRadius: 6, maxBarThickness: 32 },
                { label: 'Venta Real', data: hayDatos ? aseData.ventas : [0], backgroundColor: PALETA.negro, borderRadius: 6, maxBarThickness: 32 }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { position: 'top', align: 'end', labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto } },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        label: (ctx) => ` ${ctx.dataset.label}: ${window.mxnFormat.format(ctx.parsed.y || 0)}`,
                        afterBody: (items) => {
                            if (!hayDatos || !items.length) return '';
                            const idx = items[0].dataIndex;
                            const obj = aseData.objetivos[idx] || 0;
                            const ven = aseData.ventas[idx] || 0;
                            if (obj <= 0) return '';
                            const pct = ((ven / obj) * 100).toFixed(1);
                            return [` Alcance logrado: ${pct}% de su meta`];
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } } },
                y: { beginAtZero: true, grid: { color: PALETA.bordeGrid }, border: { display: false }, ticks: { color: PALETA.grisTexto, callback: (v) => formatearEjeDinero(v) } }
            }
        }
    });
}

function dibujarGraficaTaller() {
    const mix = window.datosTallerGrafica || { mant: 0, rep: 0, diag: 0 };
    const mant = window.parseNumero(mix.mant);
    const rep = window.parseNumero(mix.rep);
    const diag = window.parseNumero(mix.diag);
    const total = mant + rep + diag;

    renderizarGrafica('taller', 'chartTaller', {
        type: 'doughnut',
        data: {
            labels: ['Mantenimiento', 'Reparación', 'Diagnóstico'],
            datasets: [{
                data: total > 0 ? [mant, rep, diag] : [1],
                backgroundColor: total > 0 ? [PALETA.negro, PALETA.alerta, PALETA.verde] : [PALETA.bordeGrid],
                borderWidth: 2,
                borderColor: '#ffffff',
                hoverOffset: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '64%',
            plugins: {
                legend: { position: 'right', labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto } },
                tooltip: {
                    enabled: total > 0,
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        label: (ctx) => {
                            const val = ctx.parsed || 0;
                            const pct = total > 0 ? ((val / total) * 100).toFixed(1) : 0;
                            return ` ${ctx.label}: ${val} trabajo${val === 1 ? '' : 's'} (${pct}% del total)`;
                        }
                    }
                }
            }
        }
    });
}
// #endregion

// #region 4B. GRÁFICAS DE CITAS (CONTROL DIARIO, NO SHOW EN % Y SLEEPING OVER)
const RANGO_IDEAL_CITAS_KEY = 'hyundai_citas_rango_ideal_v1';

function leerRangoIdealCitasGuardado() {
    try {
        const raw = JSON.parse(localStorage.getItem(RANGO_IDEAL_CITAS_KEY) || 'null');
        if (raw && Number.isFinite(Number(raw.lci)) && Number.isFinite(Number(raw.lcs))) {
            const lci = Math.max(0, Math.min(98, Math.round(Number(raw.lci))));
            const lcs = Math.max(lci + 1, Math.min(99, Math.round(Number(raw.lcs))));
            return { lci, lcs };
        }
    } catch { /* sin storage */ }
    return { lci: 8, lcs: 16 };
}

function inicializarControlesFiltrosCitas() {
    const btn = document.getElementById('btnFiltrosCitasGraf');
    const pop = document.getElementById('popoverFiltrosCitasGraf');
    const selTipo = document.getElementById('select-tipo-citas-graf');

    if (btn && pop && !btn.dataset.boundPopover) {
        btn.dataset.boundPopover = '1';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            pop.classList.toggle('oculto');
        });
        pop.addEventListener('click', (e) => e.stopPropagation());
        document.addEventListener('click', () => pop.classList.add('oculto'));
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') pop.classList.add('oculto');
        });
    }

    if (selTipo && !selTipo.dataset.boundTipo) {
        selTipo.dataset.boundTipo = '1';
        selTipo.addEventListener('change', () => {
            actualizarEtiquetaBotonFiltrosCitas();
            window.dibujarGraficaCitasDiarias();
            window.dibujarGraficaNoShowDiarios();
            window.dibujarGraficaSleepingDiarios();
            window.dibujarGraficaMotivosNoShow();
        });
    }
}

function actualizarEtiquetaBotonFiltrosCitas() {
    const lbl = document.getElementById('lblFiltrosCitasGraf');
    const selSem = document.getElementById('select-semana-citas-graf');
    const selTipo = document.getElementById('select-tipo-citas-graf');
    if (!lbl) return;

    const txtSem = selSem && selSem.value !== 'ALL'
        ? (selSem.options[selSem.selectedIndex]?.text || '').split('(')[0].trim()
        : 'Mes completo';
    const mapaTipo = {
        todos: 'Todos',
        mantenimiento: 'Mant.',
        diag_rep: 'Diag./Rep.'
    };
    const tipoVal = selTipo?.value || 'todos';
    lbl.innerText = `⚙ ${txtSem} · ${mapaTipo[tipoVal] || 'Todos'}`;
}

function obtenerRangoIdealCitas() {
    inicializarControlesFiltrosCitas();
    const inpLci = document.getElementById('input-citas-lci');
    const inpLcs = document.getElementById('input-citas-lcs');
    const guardado = leerRangoIdealCitasGuardado();

    if (inpLci && inpLcs) {
        if (!inpLci.dataset.initRango) {
            inpLci.dataset.initRango = '1';
            inpLci.value = String(guardado.lci);
            inpLcs.value = String(guardado.lcs);
            const onCambioRango = () => {
                let vLci = parseInt(inpLci.value, 10);
                let vLcs = parseInt(inpLcs.value, 10);
                if (isNaN(vLci) || vLci < 0) vLci = 0;
                if (isNaN(vLcs) || vLcs <= vLci) vLcs = vLci + 1;
                if (vLcs > 99) vLcs = 99;
                inpLci.value = String(vLci);
                inpLcs.value = String(vLcs);
                try { localStorage.setItem(RANGO_IDEAL_CITAS_KEY, JSON.stringify({ lci: vLci, lcs: vLcs })); } catch { /* cuota */ }
                window.dibujarGraficaCitasDiarias();
            };
            inpLci.addEventListener('change', onCambioRango);
            inpLcs.addEventListener('change', onCambioRango);
        }
        const lci = Math.max(0, parseInt(inpLci.value, 10) || 0);
        const lcs = Math.max(lci + 1, parseInt(inpLcs.value, 10) || (lci + 1));
        return { lci, lcs };
    }
    return guardado;
}

window.poblarSemanasCitasGrafica = function (mesStr, anioStr) {
    inicializarControlesFiltrosCitas();
    const sel = document.getElementById('select-semana-citas-graf');
    if (!sel) return;

    const clavePeriodo = `${anioStr}_${mesStr}`;
    const prevVal = sel.dataset.periodo === clavePeriodo ? sel.value : 'ALL';
    sel.dataset.periodo = clavePeriodo;

    const mesIdx = parseInt(mesStr, 10) - 1;
    const anio = parseInt(anioStr, 10);
    if (isNaN(mesIdx) || isNaN(anio)) return;

    const totalDias = new Date(anio, mesIdx + 1, 0).getDate();
    const opciones = [`<option value="ALL">Mes completo</option>`];
    let ini = 1;
    let num = 1;
    while (ini <= totalDias) {
        const dSem = new Date(anio, mesIdx, ini).getDay();
        const fin = Math.min(totalDias, ini + (dSem === 0 ? 0 : 7 - dSem));
        const val = `${ini}-${fin}`;
        const lbl = `Sem ${num} (${String(ini).padStart(2, '0')}–${String(fin).padStart(2, '0')}/${mesStr})`;
        opciones.push(`<option value="${val}">${lbl}</option>`);
        ini = fin + 1;
        num++;
    }

    sel.innerHTML = opciones.join('');
    if ([...sel.options].some(o => o.value === prevVal)) sel.value = prevVal;
    else sel.value = 'ALL';

    if (!sel.dataset.boundSemana) {
        sel.dataset.boundSemana = '1';
        sel.addEventListener('change', () => {
            actualizarEtiquetaBotonFiltrosCitas();
            window.dibujarGraficaCitasDiarias();
            window.dibujarGraficaNoShowDiarios();
            window.dibujarGraficaSleepingDiarios();
            window.dibujarGraficaMotivosNoShow();
        });
    }
    actualizarEtiquetaBotonFiltrosCitas();
};

function obtenerSerieCitasFiltrada(dataCitas) {
    const base = dataCitas || { dias: [], diasCompletos: [], diasNumeros: [], diasSemIdx: [], conteos: [], noShows: [], porTipo: {} };
    const tipo = document.getElementById('select-tipo-citas-graf')?.value || 'todos';
    const serieTipo = base.porTipo?.[tipo] || { conteos: base.conteos || [], noShows: base.noShows || [] };

    const sel = document.getElementById('select-semana-citas-graf');
    const val = sel ? sel.value : 'ALL';
    const etiquetasTipo = {
        todos: 'Todos',
        mantenimiento: 'Mantenimientos',
        diag_rep: 'Rep. y Diag.'
    };

    const datosMesTipo = {
        dias: base.dias || [],
        diasCompletos: base.diasCompletos || base.dias || [],
        diasNumeros: base.diasNumeros || [],
        diasSemIdx: base.diasSemIdx || [],
        conteos: serieTipo.conteos || [],
        noShows: serieTipo.noShows || [],
        tipo,
        etiquetaTipo: etiquetasTipo[tipo] || 'Todos'
    };

    if (!val || val === 'ALL' || !Array.isArray(datosMesTipo.diasNumeros)) {
        return { ...datosMesTipo, etiquetaSemana: '', mesCompleto: datosMesTipo };
    }

    const [dIni, dFin] = val.split('-').map(Number);
    const idxs = [];
    for (let i = 0; i < datosMesTipo.diasNumeros.length; i++) {
        const dn = datosMesTipo.diasNumeros[i];
        if (dn >= dIni && dn <= dFin) idxs.push(i);
    }
    const etiquetaSemana = sel.options[sel.selectedIndex]?.text || '';
    return {
        dias: idxs.map(i => datosMesTipo.dias[i]),
        diasCompletos: idxs.map(i => datosMesTipo.diasCompletos[i] || datosMesTipo.dias[i]),
        diasNumeros: idxs.map(i => datosMesTipo.diasNumeros[i]),
        diasSemIdx: idxs.map(i => datosMesTipo.diasSemIdx[i]),
        conteos: idxs.map(i => datosMesTipo.conteos[i]),
        noShows: idxs.map(i => datosMesTipo.noShows[i] || 0),
        tipo,
        etiquetaTipo: datosMesTipo.etiquetaTipo,
        etiquetaSemana,
        mesCompleto: datosMesTipo
    };
}

window.dibujarGraficaCitasDiarias = function () {
    const canvas = document.getElementById('chartCitasDiarias');
    if (!canvas || typeof Chart === 'undefined') return;

    const { lci: LCI, lcs: LCS } = obtenerRangoIdealCitas();
    const dataCitas = obtenerSerieCitasFiltrada(window.datosCitasDiariasGrafica);
    const hayDatos = Array.isArray(dataCitas.dias) && dataCitas.dias.length > 0;

    const tit = document.getElementById('titulo-citas-diarias');
    if (tit) {
        tit.innerText = dataCitas.tipo === 'todos'
            ? 'Control de Citas Diarias'
            : `Control de Citas · ${dataCitas.etiquetaTipo}`;
    }

    const conteos = hayDatos ? dataCitas.conteos : [0];
    const suma = conteos.reduce((acc, n) => acc + n, 0);
    const promedio = hayDatos ? (suma / conteos.length) : 0;

    const maxDato = Math.max(...conteos, LCS);
    const ejeYMax = Math.ceil((maxDato + 2) / 2) * 2;

    const coloresPuntos = conteos.map(v => (v < LCI || v > LCS) ? PALETA.rojo : '#1d4ed8');
    const radiosPuntos = conteos.map(v => (v < LCI || v > LCS) ? 5.5 : 4);

    const pluginLimitesControl = {
        id: 'limitesControlCitas',
        afterDatasetsDraw(chart) {
            const { ctx, chartArea: { left, right, top, bottom }, scales: { y } } = chart;
            const lineas = [
                { valor: LCS, color: PALETA.rojo, texto: `Máx. ${LCS}`, yReal: y.getPixelForValue(LCS) },
                { valor: promedio, color: PALETA.verde, texto: `Prom. ${promedio.toFixed(1)}`, yReal: y.getPixelForValue(promedio) },
                { valor: LCI, color: PALETA.rojo, texto: `Mín. ${LCI}`, yReal: y.getPixelForValue(LCI) }
            ].filter(l => !(l.valor === 0 && !hayDatos));

            ctx.save();
            lineas.forEach(l => {
                ctx.beginPath();
                ctx.lineWidth = 1.7;
                ctx.strokeStyle = l.color;
                ctx.moveTo(left, l.yReal);
                ctx.lineTo(right, l.yReal);
                ctx.stroke();
            });

            const ordenadas = [...lineas].sort((a, b) => a.yReal - b.yReal);
            ordenadas.forEach((l, idx) => {
                l.yTexto = Math.max(top + 7, Math.min(bottom - 7, l.yReal));
                if (idx > 0 && (l.yTexto - ordenadas[idx - 1].yTexto) < 13) {
                    l.yTexto = Math.min(bottom - 7, ordenadas[idx - 1].yTexto + 13);
                }
            });

            ctx.font = "700 10.5px 'Inter', sans-serif";
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ordenadas.forEach(l => {
                ctx.fillStyle = l.color;
                ctx.fillText(l.texto, right + 7, l.yTexto);
            });
            ctx.restore();
        }
    };

    renderizarGrafica('citasDiarias', 'chartCitasDiarias', {
        type: 'line',
        data: {
            labels: hayDatos ? dataCitas.dias : ['Sin citas'],
            datasets: [{
                label: 'Citas del día',
                data: conteos,
                borderColor: '#1d4ed8',
                backgroundColor: '#1d4ed8',
                borderWidth: 2,
                tension: 0,
                pointBackgroundColor: coloresPuntos,
                pointBorderColor: '#ffffff',
                pointBorderWidth: 1.5,
                pointRadius: radiosPuntos,
                pointHoverRadius: 7
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 82, top: 8 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        title: (items) => {
                            if (!hayDatos || !items.length) return '';
                            const idx = items[0].dataIndex;
                            return (dataCitas.diasCompletos && dataCitas.diasCompletos[idx]) || items[0].label;
                        },
                        label: (ctx) => {
                            const val = ctx.parsed.y || 0;
                            const estado = val < LCI
                                ? ` (Por debajo del mínimo de ${LCI})`
                                : (val > LCS ? ` (Arriba del máximo de ${LCS})` : ` (En rango ideal ${LCI}–${LCS})`);
                            return ` Citas (${dataCitas.etiquetaTipo}): ${val}${estado}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                },
                y: {
                    beginAtZero: true,
                    max: ejeYMax,
                    grid: { color: PALETA.bordeGrid },
                    ticks: { stepSize: 2, color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11 } }
                }
            }
        },
        plugins: [pluginLimitesControl]
    });
};

window.dibujarGraficaNoShowDiarios = function () {
    const canvas = document.getElementById('chartNoShowDiarios');
    if (!canvas || typeof Chart === 'undefined') return;

    const dataCitas = obtenerSerieCitasFiltrada(window.datosCitasDiariasGrafica);
    const hayDatos = Array.isArray(dataCitas.dias) && dataCitas.dias.length > 0;
    const conteos = hayDatos ? (dataCitas.conteos || []) : [0];
    const noShows = hayDatos ? (dataCitas.noShows || []) : [0];

    // Porcentaje diario real: (No Show del día / Citas del día) * 100
    const pctDiarios = hayDatos
        ? noShows.map((ns, i) => {
            const c = conteos[i] || 0;
            return c > 0 ? Number(((ns / c) * 100).toFixed(1)) : 0;
        })
        : [0];

    const totNsPeriodo = noShows.reduce((acc, n) => acc + n, 0);
    const totCitasPeriodo = conteos.reduce((acc, n) => acc + n, 0);
    const promedioPct = totCitasPeriodo > 0 ? (totNsPeriodo / totCitasPeriodo) * 100 : 0;

    const titNs = document.getElementById('titulo-noshow-diarios');
    if (titNs) {
        titNs.innerText = dataCitas.tipo === 'todos'
            ? 'No Show Diario (%)'
            : `No Show (%) · ${dataCitas.etiquetaTipo}`;
    }

    const pill = document.getElementById('noshow-promedio-pill');
    if (pill) {
        const pref = dataCitas.etiquetaSemana ? `${dataCitas.etiquetaSemana.split(' ')[0]} ${dataCitas.etiquetaSemana.split(' ')[1]} · ` : '';
        pill.innerText = `${pref}Prom: ${promedioPct.toFixed(1)}%`;
        pill.style.color = promedioPct > 5 ? 'var(--color-error)' : 'var(--color-ok)';
    }

    // Tira fija de % promedio por día de la semana (todos los Lunes, todos los Martes, ..., Sábados del mes)
    const stripEl = document.getElementById('noshow-dias-semana-strip');
    if (stripEl) {
        const baseMes = dataCitas.mesCompleto || dataCitas;
        const accDiaSem = {
            1: { lbl: 'Lun', largo: 'Lunes', citas: 0, ns: 0 },
            2: { lbl: 'Mar', largo: 'Martes', citas: 0, ns: 0 },
            3: { lbl: 'Mié', largo: 'Miércoles', citas: 0, ns: 0 },
            4: { lbl: 'Jue', largo: 'Jueves', citas: 0, ns: 0 },
            5: { lbl: 'Vie', largo: 'Viernes', citas: 0, ns: 0 },
            6: { lbl: 'Sáb', largo: 'Sábados', citas: 0, ns: 0 }
        };
        const semIdxs = baseMes.diasSemIdx || [];
        for (let i = 0; i < semIdxs.length; i++) {
            const slot = accDiaSem[semIdxs[i]];
            if (!slot) continue;
            slot.citas += (baseMes.conteos[i] || 0);
            slot.ns += (baseMes.noShows[i] || 0);
        }
        stripEl.innerHTML = [1, 2, 3, 4, 5, 6].map(k => {
            const d = accDiaSem[k];
            if (d.citas === 0) {
                return `<div class="ns-dia-chip" title="Sin citas registradas en ${d.largo}"><span>${d.lbl}</span><strong>—</strong></div>`;
            }
            const pct = (d.ns / d.citas) * 100;
            const cls = pct > 5 ? 'ns-alerta' : 'ns-ok';
            return `<div class="ns-dia-chip ${cls}" title="Todos los ${d.largo}: ${d.ns} No Show de ${d.citas} citas (${pct.toFixed(1)}%)">
                <span>${d.lbl}</span>
                <strong>${pct.toFixed(1)}%</strong>
            </div>`;
        }).join('');
    }

    const maxPct = Math.max(...pctDiarios, 10);
    const yMaxPct = Math.min(100, Math.ceil((maxPct + 5) / 5) * 5);

    const pluginLineasNoShowPct = {
        id: 'lineasNoShowPct',
        afterDatasetsDraw(chart) {
            const { ctx, chartArea: { left, right, top, bottom }, scales: { y } } = chart;
            const lineas = [
                { valor: promedioPct, color: PALETA.rojo, texto: `Prom. ${promedioPct.toFixed(1)}%`, dashed: false, yReal: y.getPixelForValue(promedioPct) },
                { valor: 5, color: PALETA.verde, texto: 'Meta 5%', dashed: true, yReal: y.getPixelForValue(5) }
            ].filter(l => !(l.valor === 0 && !hayDatos));

            ctx.save();
            lineas.forEach(l => {
                ctx.beginPath();
                ctx.lineWidth = 1.5;
                ctx.strokeStyle = l.color;
                ctx.setLineDash(l.dashed ? [4, 4] : []);
                ctx.moveTo(left, l.yReal);
                ctx.lineTo(right, l.yReal);
                ctx.stroke();
            });
            ctx.setLineDash([]);

            const ordenadas = [...lineas].sort((a, b) => a.yReal - b.yReal);
            ordenadas.forEach((l, idx) => {
                l.yTexto = Math.max(top + 7, Math.min(bottom - 7, l.yReal));
                if (idx > 0 && (l.yTexto - ordenadas[idx - 1].yTexto) < 13) {
                    l.yTexto = Math.min(bottom - 7, ordenadas[idx - 1].yTexto + 13);
                }
            });

            ctx.font = "700 10.5px 'Inter', sans-serif";
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ordenadas.forEach(l => {
                ctx.fillStyle = l.color;
                ctx.fillText(l.texto, right + 7, l.yTexto);
            });
            ctx.restore();
        }
    };

    renderizarGrafica('noShowDiarios', 'chartNoShowDiarios', {
        type: 'line',
        data: {
            labels: hayDatos ? dataCitas.dias : ['Sin datos'],
            datasets: [{
                label: '% No Show del día',
                data: pctDiarios,
                borderColor: PALETA.rojo,
                backgroundColor: 'rgba(184, 50, 39, 0.09)',
                fill: true,
                borderWidth: 2,
                tension: 0,
                pointBackgroundColor: pctDiarios.map(p => p > 5 ? PALETA.rojo : PALETA.verde),
                pointBorderColor: '#ffffff',
                pointBorderWidth: 1.5,
                pointRadius: 4.2,
                pointHoverRadius: 6.5
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 82, top: 8 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        title: (items) => {
                            if (!hayDatos || !items.length) return '';
                            const idx = items[0].dataIndex;
                            return (dataCitas.diasCompletos && dataCitas.diasCompletos[idx]) || items[0].label;
                        },
                        label: (ctx) => {
                            const pct = ctx.parsed.y || 0;
                            const nsDia = noShows[ctx.dataIndex] || 0;
                            const citasDia = conteos[ctx.dataIndex] || 0;
                            return ` No Show: ${pct.toFixed(1)}% (${nsDia} de ${citasDia} citas)`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                },
                y: {
                    beginAtZero: true,
                    max: yMaxPct,
                    grid: { color: PALETA.bordeGrid },
                    ticks: {
                        color: PALETA.grisTexto,
                        font: { family: "'Inter', sans-serif", size: 11 },
                        callback: (v) => `${v}%`
                    }
                }
            }
        },
        plugins: [pluginLineasNoShowPct]
    });
};

window.dibujarGraficaSleepingDiarios = function () {
    const canvas = document.getElementById('chartSleepingDiarios');
    if (!canvas || typeof Chart === 'undefined') return;

    const dataSleep = window.datosSleepingGrafica || {
        labels: [], diasNumeros: [], conteos: [], mantConteos: [], diagRepConteos: [],
        carrosPorDia: [], mantCarrosPorDia: [], diagRepCarrosPorDia: [],
        abiertosHoy: 0, abiertosMantHoy: 0, abiertosDiagRepHoy: 0,
        promDias: 0, promDiasMant: 0, promDiasDiagRep: 0
    };

    const tipo = document.getElementById('select-tipo-citas-graf')?.value || 'todos';
    const selSem = document.getElementById('select-semana-citas-graf')?.value || 'ALL';

    let idxs = (dataSleep.labels || []).map((_, i) => i);
    if (selSem !== 'ALL' && Array.isArray(dataSleep.diasNumeros)) {
        const [dIni, dFin] = selSem.split('-').map(Number);
        idxs = idxs.filter(i => {
            const dn = dataSleep.diasNumeros[i];
            return dn >= dIni && dn <= dFin;
        });
    }

    const labels = idxs.map(i => dataSleep.labels[i]);
    const hayDatos = labels.length > 0;
    const mantArr = hayDatos ? idxs.map(i => dataSleep.mantConteos?.[i] || 0) : [0];
    const drArr = hayDatos ? idxs.map(i => dataSleep.diagRepConteos?.[i] || 0) : [0];
    const carrosRef = tipo === 'mantenimiento'
        ? idxs.map(i => dataSleep.mantCarrosPorDia?.[i] || [])
        : (tipo === 'diag_rep'
            ? idxs.map(i => dataSleep.diagRepCarrosPorDia?.[i] || [])
            : idxs.map(i => dataSleep.carrosPorDia?.[i] || []));

    const tit = document.getElementById('titulo-sleeping-diarios');
    if (tit) {
        tit.innerText = tipo === 'mantenimiento'
            ? 'Autos sin Entregar · Mantenimientos'
            : (tipo === 'diag_rep' ? 'Autos sin Entregar · Rep. y Diag.' : 'Autos sin Entregar (Sleeping Over)');
    }

    const ab = tipo === 'mantenimiento'
        ? (dataSleep.abiertosMantHoy || 0)
        : (tipo === 'diag_rep' ? (dataSleep.abiertosDiagRepHoy || 0) : (dataSleep.abiertosHoy || 0));
    const prom = tipo === 'mantenimiento'
        ? Number(dataSleep.promDiasMant || 0)
        : (tipo === 'diag_rep' ? Number(dataSleep.promDiasDiagRep || 0) : Number(dataSleep.promDias || 0));

    const pill = document.getElementById('sleeping-total-pill');
    if (pill) {
        pill.innerText = `Abiertos hoy: ${ab} · Prom. estancia: ${prom.toFixed(1)} d`;
        pill.style.color = ab > 0 ? 'var(--color-error)' : 'var(--color-ok)';
    }

    const datasets = [];
    if (tipo === 'todos' || tipo === 'mantenimiento') {
        datasets.push({
            label: 'Mantenimientos',
            data: mantArr,
            backgroundColor: '#1d4ed8',
            borderRadius: 4,
            maxBarThickness: 26
        });
    }
    if (tipo === 'todos' || tipo === 'diag_rep') {
        datasets.push({
            label: 'Rep. y Diagnóstico',
            data: drArr,
            backgroundColor: PALETA.alerta,
            borderRadius: 4,
            maxBarThickness: 26
        });
    }

    const totArr = hayDatos
        ? idxs.map((_, pos) => (tipo === 'mantenimiento' ? mantArr[pos] : (tipo === 'diag_rep' ? drArr[pos] : mantArr[pos] + drArr[pos])))
        : [0];

    renderizarGrafica('sleepingDiarios', 'chartSleepingDiarios', {
        type: 'bar',
        data: {
            labels: hayDatos ? labels : ['Sin datos'],
            datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: datasets.length > 1,
                    position: 'top',
                    align: 'end',
                    labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 10.5 } }
                },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        afterBody: (items) => {
                            if (!hayDatos || !items.length) return '';
                            const idx = items[0].dataIndex;
                            const carros = carrosRef[idx] || [];
                            if (carros.length === 0) return '\nSin autos durmiendo en taller.';
                            const top = carros.slice(0, 6).map(c => `• ${c}`);
                            if (carros.length > 6) top.push(`+ ${carros.length - 6} más...`);
                            return ['\nUnidades en taller esa noche:', ...top];
                        }
                    }
                }
            },
            scales: {
                x: {
                    stacked: true,
                    grid: { display: false },
                    ticks: { color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 10.5, weight: '600' } }
                },
                y: {
                    stacked: true,
                    beginAtZero: true,
                    suggestedMax: Math.max(...totArr, 3) + 1,
                    grid: { color: PALETA.bordeGrid },
                    ticks: { stepSize: 1, precision: 0, color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11 } }
                }
            }
        }
    });
};

window.dibujarGraficaMotivosNoShow = function () {
    const canvas = document.getElementById('chartMotivosNoShow');
    if (!canvas || typeof Chart === 'undefined') return;

    const tipo = document.getElementById('select-tipo-citas-graf')?.value || 'todos';
    const selSem = document.getElementById('select-semana-citas-graf')?.value || 'ALL';
    const registros = Array.isArray(window.datosNoShowRegistros) ? window.datosNoShowRegistros : null;

    const tit = document.getElementById('titulo-motivos-noshow');
    if (tit) {
        tit.innerText = tipo === 'mantenimiento'
            ? 'Motivos de No Show · Mantenimientos'
            : (tipo === 'diag_rep' ? 'Motivos de No Show · Rep. y Diag.' : 'Motivos de No Show (Reagendados vs. Perdidos)');
    }

    let items = [];
    let tot = 0;
    let reag = 0;

    if (registros) {
        let filtrados = registros;
        if (tipo !== 'todos') {
            filtrados = filtrados.filter(r => r.grupoTipo === tipo);
        }
        if (selSem !== 'ALL') {
            const [dIni, dFin] = selSem.split('-').map(Number);
            filtrados = filtrados.filter(r => r.diaNum >= dIni && r.diaNum <= dFin);
        }

        const conteo = {};
        filtrados.forEach(r => {
            const m = r.motivo || 'No Especificado';
            if (!conteo[m]) conteo[m] = { total: 0, reagendados: 0, perdidos: 0 };
            conteo[m].total++;
            tot++;
            if (r.reagendo) {
                conteo[m].reagendados++;
                reag++;
            } else {
                conteo[m].perdidos++;
            }
        });
        items = Object.entries(conteo)
            .map(([motivo, info]) => ({ motivo, ...info }))
            .sort((a, b) => b.total - a.total)
            .slice(0, 8);
    } else {
        const dataMot = window.datosMotivosNoShowGrafica || { items: [], totalNoShow: 0, totalReagendados: 0 };
        items = Array.isArray(dataMot.items) ? dataMot.items.slice(0, 8) : [];
        tot = dataMot.totalNoShow || 0;
        reag = dataMot.totalReagendados || 0;
    }

    const hayDatos = items.length > 0;

    const pill = document.getElementById('motivos-reag-pill');
    if (pill) {
        const pct = tot > 0 ? Math.round((reag / tot) * 100) : 0;
        pill.innerText = `Reagendados: ${reag} de ${tot} (${pct}%)`;
        pill.style.color = pct >= 50 ? 'var(--color-ok)' : (tot > 0 ? 'var(--color-error)' : 'var(--texto-secundario)');
    }

    const labels = hayDatos
        ? items.map(it => it.motivo.length > 26 ? `${it.motivo.slice(0, 25)}…` : it.motivo)
        : ['Sin No Show registrados'];
    const reagData = hayDatos ? items.map(it => it.reagendados) : [0];
    const perdData = hayDatos ? items.map(it => it.perdidos) : [0];
    const maxTot = hayDatos ? Math.max(...items.map(it => it.total), 2) : 2;

    const pluginEtiquetasMotivos = {
        id: 'etiquetasMotivosNoShow',
        afterDatasetsDraw(chart) {
            if (!hayDatos) return;
            const { ctx, scales: { x, y } } = chart;
            ctx.save();
            ctx.font = "700 10.5px 'Inter', sans-serif";
            ctx.fillStyle = PALETA.negro;
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            items.forEach((it, idx) => {
                const xPos = x.getPixelForValue(it.total);
                const yPos = y.getPixelForValue(idx);
                ctx.fillText(`${it.total} (${it.reagendados} reag.)`, xPos + 6, yPos);
            });
            ctx.restore();
        }
    };

    renderizarGrafica('motivosNoShow', 'chartMotivosNoShow', {
        type: 'bar',
        data: {
            labels,
            datasets: [
                {
                    label: 'Reagendó',
                    data: reagData,
                    backgroundColor: PALETA.verde,
                    borderRadius: 4,
                    maxBarThickness: 20
                },
                {
                    label: 'Perdida (Sin reagendar)',
                    data: perdData,
                    backgroundColor: PALETA.rojo,
                    borderRadius: 4,
                    maxBarThickness: 20
                }
            ]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 76 } },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    align: 'end',
                    labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', font: { size: 10.5 } }
                },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: {
                        title: (tItems) => {
                            if (!hayDatos || !tItems.length) return '';
                            return items[tItems[0].dataIndex]?.motivo || '';
                        },
                        afterBody: (tItems) => {
                            if (!hayDatos || !tItems.length) return '';
                            const it = items[tItems[0].dataIndex];
                            if (!it) return '';
                            const pctR = it.total > 0 ? Math.round((it.reagendados / it.total) * 100) : 0;
                            return `Total: ${it.total} · Reagendados: ${it.reagendados} (${pctR}%) · Perdidos: ${it.perdidos}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    stacked: true,
                    beginAtZero: true,
                    suggestedMax: maxTot + 1,
                    grid: { color: PALETA.bordeGrid },
                    ticks: { stepSize: 1, precision: 0, color: PALETA.grisTexto, font: { size: 10.5 } }
                },
                y: {
                    stacked: true,
                    grid: { display: false },
                    ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 10.5, weight: '600' } }
                }
            }
        },
        plugins: [pluginEtiquetasMotivos]
    });
};
// #endregion

// #region 4C. GRÁFICA DE LÍNEAS: RENTABILIDAD (VENTA S/IVA VS OBJETIVO TOTAL Y POR DIVISIONES)
function actualizarControlesRentabilidadGrafica() {
    const modo = window.modoGraficaRentabilidad || 'total';
    const divSel = window.divisionGraficaRentabilidad || 'ALL';

    const btnTotal = document.getElementById('btnRentModoTotal');
    const btnDiv = document.getElementById('btnRentModoDiv');
    const selectDiv = document.getElementById('select-rent-division');

    if (btnTotal) btnTotal.classList.toggle('pildora-activa', modo === 'total' && divSel === 'ALL');
    if (btnDiv) btnDiv.classList.toggle('pildora-activa', modo === 'divisiones' && divSel === 'ALL');
    if (selectDiv && selectDiv.value !== divSel) selectDiv.value = divSel;
}

window.dibujarGraficaRentabilidad = function () {
    const canvas = document.getElementById('chartRentabilidadLineas');
    if (!canvas || typeof Chart === 'undefined') return;

    const datos = window.datosRentabilidadGrafica || { divisiones: [], totalVenta: 0, totalObjetivo: 0 };
    const divisiones = Array.isArray(datos.divisiones) ? datos.divisiones : [];
    const modo = window.modoGraficaRentabilidad || 'total';
    const divSel = window.divisionGraficaRentabilidad || 'ALL';
    const tituloEl = document.getElementById('rent-chart-titulo');
    const pillEl = document.getElementById('rent-chart-estado-pill');

    actualizarControlesRentabilidadGrafica();

    // MODO COMPARATIVO POR DIVISIONES (Todas las divisiones en eje X)
    if (modo === 'divisiones' && divSel === 'ALL') {
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('rentabilidad', 'divisiones');
        }
        const hayDatos = divisiones.length > 0;
        const labels = hayDatos ? divisiones.map(d => d.nombre) : ['Sin datos'];
        const ventas = hayDatos ? divisiones.map(d => Math.round(d.ventaSinIva)) : [0];
        const objetivos = hayDatos ? divisiones.map(d => Math.round(d.objetivo)) : [0];

        const puntosColor = hayDatos
            ? divisiones.map(d => (d.objetivo > 0 && d.ventaSinIva >= d.objetivo) ? PALETA.verde : PALETA.rojo)
            : [PALETA.grisTexto];

        const arribaCount = divisiones.filter(d => d.objetivo > 0 && d.ventaSinIva >= d.objetivo).length;
        const conObjCount = divisiones.filter(d => d.objetivo > 0).length;
        const alcGlobal = datos.totalObjetivo > 0 ? (datos.totalVenta / datos.totalObjetivo) * 100 : 0;

        if (tituloEl) tituloEl.innerText = 'Rentabilidad · Venta sin IVA vs Meta por División';
        if (pillEl) {
            if (!hayDatos) {
                pillEl.innerText = 'Carga ventas para visualizar';
                pillEl.style.color = 'var(--texto-secundario)';
            } else {
                const difGlobal = datos.totalVenta - datos.totalObjetivo;
                pillEl.innerText = `${arribaCount}/${conObjCount || divisiones.length} arriba · Global ${alcGlobal.toFixed(0)}% (${difGlobal >= 0 ? '+' : ''}${window.mxnFormat.format(difGlobal)})`;
                pillEl.style.color = difGlobal >= 0 ? 'var(--color-ok)' : 'var(--color-error)';
            }
        }

        renderizarGrafica('rentabilidadLineas', 'chartRentabilidadLineas', {
            type: 'line',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Meta del Mes ($)',
                        data: objetivos,
                        borderColor: PALETA.negro,
                        backgroundColor: 'transparent',
                        borderWidth: 2,
                        borderDash: [6, 4],
                        tension: 0.2,
                        pointRadius: 4,
                        pointBackgroundColor: PALETA.negro,
                        pointBorderColor: '#ffffff',
                        pointBorderWidth: 1.5
                    },
                    {
                        label: 'Venta Real sin IVA ($)',
                        data: ventas,
                        borderColor: datos.totalVenta >= datos.totalObjetivo ? PALETA.verde : PALETA.rojo,
                        backgroundColor: datos.totalVenta >= datos.totalObjetivo ? 'rgba(37, 109, 71, 0.10)' : 'rgba(184, 50, 39, 0.08)',
                        fill: true,
                        borderWidth: 2.5,
                        tension: 0.25,
                        pointRadius: 6,
                        pointHoverRadius: 8,
                        pointBackgroundColor: puntosColor,
                        pointBorderColor: '#ffffff',
                        pointBorderWidth: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: { boxWidth: 12, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto }
                    },
                    tooltip: {
                        backgroundColor: PALETA.negro,
                        padding: 11,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => ` ${ctx.dataset.label}: ${window.mxnFormat.format(ctx.parsed.y || 0)}`,
                            afterBody: (items) => {
                                if (!hayDatos || !items.length) return '';
                                const idx = items[0].dataIndex;
                                const d = divisiones[idx];
                                if (!d) return '';
                                const dif = d.ventaSinIva - d.objetivo;
                                const alc = d.objetivo > 0 ? ((d.ventaSinIva / d.objetivo) * 100).toFixed(1) + '%' : 'N/A';
                                const estado = dif >= 0 ? '▲ Arriba' : '▼ Abajo';
                                return [` ${estado}: ${dif >= 0 ? '+' : ''}${window.mxnFormat.format(dif)} (Alcance: ${alc})`];
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                    },
                    y: {
                        beginAtZero: true,
                        grid: { color: PALETA.bordeGrid },
                        border: { display: false },
                        ticks: { color: PALETA.grisTexto, callback: (v) => formatearEjeDinero(v) }
                    }
                }
            }
        });
        return;
    }

    // MODO CURVA DEL MES CON CORTES DIARIOS REALES (TOTAL O UNA DIVISIÓN INDIVIDUAL)
    if (typeof window.actualizarAyudaGrafica === 'function') {
        window.actualizarAyudaGrafica('rentabilidad', divSel !== 'ALL' ? 'division_individual' : 'total');
    }
    let ventaRealActual = datos.totalVenta || 0;
    let objetivoTotal = datos.totalObjetivo || 0;
    let etiquetaNombre = 'Total Agencia';

    if (divSel !== 'ALL') {
        const divObj = divisiones.find(d => d.nombre === divSel);
        etiquetaNombre = `División ${divSel}`;
        ventaRealActual = divObj ? divObj.ventaSinIva : 0;
        objetivoTotal = divObj ? divObj.objetivo : 0;
    }

    const mesNum = parseInt(document.getElementById('select-mes')?.value || '1', 10) - 1;
    const anioNum = parseInt(document.getElementById('select-anio')?.value || '2026', 10);
    const ultimoDiaMes = new Date(anioNum, mesNum + 1, 0).getDate();
    const hoy = new Date();
    const esMesActual = (hoy.getFullYear() === anioNum && hoy.getMonth() === mesNum);
    const esMesPasado = (hoy.getFullYear() > anioNum || (hoy.getFullYear() === anioNum && hoy.getMonth() > mesNum));

    const nombresDia = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const nombresDiaLargo = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
    const curvaGuardada = window.curvaDiariaRentabilidad || {};

    // Construir días laborales reales del mes (L-S, incluyendo domingos solo si hubo corte ese día)
    const diasHabiles = [];
    for (let d = 1; d <= ultimoDiaMes; d++) {
        const clave = String(d).padStart(2, '0');
        const diaSem = new Date(anioNum, mesNum, d).getDay();
        if (diaSem !== 0 || curvaGuardada[clave]) {
            diasHabiles.push({ dia: d, clave, diaSem });
        }
    }

    const totalSlots = Math.max(1, diasHabiles.length);
    const labels = ['Inicio'];
    const labelsLargo = ['Inicio de mes'];
    const serieObjetivo = [0];
    const serieReal = [0];
    const radiosReales = [0];

    let cortesRealesCount = 0;
    let ultimoIdxReal = 0;
    let ultimoValorReal = 0;
    let idxHoy = 0;

    diasHabiles.forEach((info, i) => {
        const slot = i + 1;
        labels.push(`${nombresDia[info.diaSem]} ${info.dia}`);
        labelsLargo.push(`${nombresDiaLargo[info.diaSem]} ${info.dia}`);
        serieObjetivo.push(Math.round((objetivoTotal / totalSlots) * slot));

        if (esMesActual && info.dia <= hoy.getDate()) idxHoy = slot;
        else if (esMesPasado) idxHoy = totalSlots;

        const corte = curvaGuardada[info.clave];
        if (corte) {
            const valCorte = divSel === 'ALL'
                ? window.parseNumero(corte.totalVenta)
                : window.parseNumero(corte.divisiones?.[divSel]);
            serieReal.push(Math.round(valCorte));
            radiosReales.push(5.5);
            cortesRealesCount++;
            ultimoIdxReal = slot;
            ultimoValorReal = valCorte;
        } else {
            serieReal.push(null);
            radiosReales.push(0);
        }
    });

    // Respaldo si el mes tiene venta cargada pero todavía sin cortes en curvaDiaria
    if (cortesRealesCount === 0 && ventaRealActual > 0) {
        const slotRespaldo = idxHoy > 0 ? idxHoy : totalSlots;
        serieReal[slotRespaldo] = Math.round(ventaRealActual);
        radiosReales[slotRespaldo] = 6;
        ultimoIdxReal = slotRespaldo;
        ultimoValorReal = ventaRealActual;
    }

    // Proyección al cierre desde el último corte real registrado
    const serieProyeccion = new Array(totalSlots + 1).fill(null);
    if (ultimoIdxReal > 0 && ultimoIdxReal < totalSlots && ultimoValorReal > 0) {
        const ritmoReal = ultimoValorReal / ultimoIdxReal;
        for (let s = ultimoIdxReal; s <= totalSlots; s++) {
            serieProyeccion[s] = Math.round(ritmoReal * s);
        }
    }

    const idxRefComparacion = ultimoIdxReal > 0 ? ultimoIdxReal : (idxHoy > 0 ? idxHoy : totalSlots);
    const esperadoRef = serieObjetivo[idxRefComparacion] || 0;
    const difRef = ultimoValorReal - esperadoRef;
    const vaArriba = objetivoTotal > 0 ? (ultimoValorReal >= esperadoRef) : (ultimoValorReal > 0);
    const pctVsIdeal = esperadoRef > 0 ? (ultimoValorReal / esperadoRef) * 100 : (objetivoTotal > 0 ? (ultimoValorReal / objetivoTotal) * 100 : 0);

    const colorLineaReal = vaArriba ? PALETA.verde : PALETA.rojo;
    const colorRellenoReal = vaArriba ? 'rgba(37, 109, 71, 0.12)' : 'rgba(184, 50, 39, 0.10)';

    if (tituloEl) tituloEl.innerText = `Rentabilidad · ${etiquetaNombre} (Curva Real vs Objetivo)`;
    if (pillEl) {
        if (ultimoValorReal === 0 && objetivoTotal === 0) {
            pillEl.innerText = 'Carga ventas u objetivo para visualizar';
            pillEl.style.color = 'var(--texto-secundario)';
        } else {
            const flecha = vaArriba ? '▲ Arriba del objetivo' : '▼ Abajo del objetivo';
            const txtCortes = cortesRealesCount > 0
                ? `${cortesRealesCount} corte${cortesRealesCount > 1 ? 's' : ''} real${cortesRealesCount > 1 ? 'es' : ''}`
                : 'corte actual';
            pillEl.innerText = `${flecha} (${difRef >= 0 ? '+' : ''}${window.mxnFormat.format(difRef)} · ${pctVsIdeal.toFixed(0)}%) · ${txtCortes}`;
            pillEl.style.color = vaArriba ? 'var(--color-ok)' : 'var(--color-error)';
        }
    }

    const pluginLineaDiaHoy = {
        id: 'lineaDiaHoyRentabilidad',
        afterDatasetsDraw(chart) {
            const marca = idxHoy > 0 ? idxHoy : ultimoIdxReal;
            if (marca <= 0 || marca > totalSlots) return;
            const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
            const xPos = x.getPixelForValue(marca);
            ctx.save();
            ctx.beginPath();
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = PALETA.grisTexto;
            ctx.moveTo(xPos, top);
            ctx.lineTo(xPos, bottom);
            ctx.stroke();

            ctx.fillStyle = PALETA.negro;
            ctx.font = "700 10px 'Inter', sans-serif";
            ctx.textAlign = 'center';
            ctx.fillText(esMesActual ? `HOY (${labels[marca]})` : labels[marca], xPos, top - 6);
            ctx.restore();
        }
    };

    renderizarGrafica('rentabilidadLineas', 'chartRentabilidadLineas', {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'Meta Ideal Acumulada ($)',
                    data: serieObjetivo,
                    borderColor: PALETA.negro,
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    borderDash: [6, 4],
                    tension: 0,
                    pointRadius: (ctx) => (ctx.dataIndex === totalSlots ? 4 : 0),
                    pointBackgroundColor: PALETA.negro,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 1.5
                },
                {
                    label: 'Venta Real sin IVA ($)',
                    data: serieReal,
                    borderColor: colorLineaReal,
                    backgroundColor: colorRellenoReal,
                    fill: true,
                    spanGaps: true,
                    borderWidth: 3,
                    tension: 0.18,
                    pointRadius: radiosReales,
                    pointHoverRadius: 7,
                    pointBackgroundColor: colorLineaReal,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 2
                },
                {
                    label: 'Proyección al Cierre ($)',
                    data: serieProyeccion,
                    borderColor: colorLineaReal,
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    borderDash: [4, 4],
                    spanGaps: true,
                    tension: 0,
                    pointRadius: (ctx) => (ctx.dataIndex === totalSlots ? 4.5 : 0),
                    pointBackgroundColor: colorLineaReal,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 1.5
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 18, right: 12 } },
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    position: 'top',
                    align: 'end',
                    labels: { boxWidth: 12, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto }
                },
                tooltip: {
                    backgroundColor: PALETA.negro,
                    padding: 11,
                    cornerRadius: 8,
                    callbacks: {
                        title: (items) => {
                            if (!items.length) return '';
                            const idx = items[0].dataIndex;
                            return labelsLargo[idx] || items[0].label;
                        },
                        label: (ctx) => {
                            if (ctx.parsed.y === null || ctx.parsed.y === undefined) return null;
                            return ` ${ctx.dataset.label}: ${window.mxnFormat.format(ctx.parsed.y)}`;
                        },
                        afterBody: (items) => {
                            if (!items.length) return '';
                            const idx = items[0].dataIndex;
                            const real = serieReal[idx];
                            const ideal = serieObjetivo[idx];
                            if (real === null || real === undefined || !ideal) return '';
                            const dif = real - ideal;
                            const pct = ((real / ideal) * 100).toFixed(0);
                            const estado = dif >= 0 ? '▲ Arriba de la meta' : '▼ Abajo de la meta';
                            return [` ${estado}: ${dif >= 0 ? '+' : ''}${window.mxnFormat.format(dif)} (${pct}%)`];
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: {
                        color: PALETA.grisTexto,
                        maxTicksLimit: 12,
                        font: { family: "'Inter', sans-serif", size: 11, weight: '600' }
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: PALETA.bordeGrid },
                    border: { display: false },
                    ticks: { color: PALETA.grisTexto, callback: (v) => formatearEjeDinero(v) }
                }
            }
        },
        plugins: [pluginLineaDiaHoy]
    });
};
// #endregion

// #region 5. ORQUESTADOR GLOBAL (SIN PARPADEO EN CARGA INICIAL)
function ejecutarRenderDashboard() {
    dibujarTermometro30();
    dibujarProyeccion30();
    dibujarGraficaAsesores();
    dibujarGraficaTaller();

    if (!dashPrimerRenderHecho) {
        dashPrimerRenderHecho = true;
        if (timerDashFallback) {
            clearTimeout(timerDashFallback);
            timerDashFallback = null;
        }
        const grid = document.getElementById('dashGraficasGrid');
        if (grid) {
            grid.classList.remove('dash-charts-loading');
            grid.classList.add('dash-charts-ready');
        }
    }
}

window.actualizarGraficas = function (forzar = false) {
    if (!forzar && window.vistaAdminActual && window.vistaAdminActual !== 'dashboard') return;

    // En la primera carga agrupamos todos los listeners de Firebase antes de pintar por primera vez
    const esperaMs = dashPrimerRenderHecho ? (forzar ? 60 : 220) : 450;
    if (timerDebounceGraficas) clearTimeout(timerDebounceGraficas);
    timerDebounceGraficas = setTimeout(ejecutarRenderDashboard, esperaMs);
};

document.addEventListener("DOMContentLoaded", () => {
    document.getElementById('btnRentModoTotal')?.addEventListener('click', () => {
        window.modoGraficaRentabilidad = 'total';
        window.divisionGraficaRentabilidad = 'ALL';
        window.dibujarGraficaRentabilidad();
    });
    document.getElementById('btnRentModoDiv')?.addEventListener('click', () => {
        window.modoGraficaRentabilidad = 'divisiones';
        window.divisionGraficaRentabilidad = 'ALL';
        window.dibujarGraficaRentabilidad();
    });
    document.getElementById('select-rent-division')?.addEventListener('change', (e) => {
        window.divisionGraficaRentabilidad = e.target.value || 'ALL';
        if (window.divisionGraficaRentabilidad !== 'ALL') {
            window.modoGraficaRentabilidad = 'total';
        }
        window.dibujarGraficaRentabilidad();
    });

    // Respaldo máximo: si Firebase tarda o no hay datos, mostrar gráficas a los 1.25s sin bloquear
    timerDashFallback = setTimeout(() => {
        if (!dashPrimerRenderHecho) {
            ejecutarRenderDashboard();
        }
        if (window.vistaAdminActual === 'rentabilidad') window.dibujarGraficaRentabilidad();
        if (window.vistaAdminActual === 'asesores' && typeof window.dibujarGraficasAsesoresDetalle === 'function') {
            window.dibujarGraficasAsesoresDetalle(true);
        }
    }, 1250);
});
// #endregion