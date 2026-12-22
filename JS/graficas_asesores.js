// ============================================================================
// MÓDULO DE GRÁFICAS GERENCIALES — ASESORES Y COMISIONES
// Extraído de graficas.js para mantener el código modular y liviano.
// ============================================================================

(function () {
    const PALETA_ASESORES = ['#181818', '#1d4ed8', '#256d47', '#b7791f', '#7c3aed', '#0f766e'];
    const PALETA_ASESORES_KPI = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777'];

    window.modoGraficaAsesoresVentas = 'montos'; // 'montos' | 'alcance'
    window.modoGraficaAsesoresKpi = 'unidades';  // 'unidades' | 'alcance' | 'penetracion'
    window.vistaAsesoresKpiRef = 'grafica';      // 'grafica' | 'tabla'
    window.vistaAsesoresRecepcion = 'grafica';   // 'grafica' | 'sleeping'
    window.modoGraficaAsesoresServ = 'asesor';   // 'asesor' | 'retencion'

    const core = () => window.GraficasCore || {};
    const getPaleta = () => core().PALETA || {
        negro: '#181818',
        verde: '#256d47',
        rojo: '#b83227',
        alerta: '#b7791f',
        grisSuave: '#d6cfc0',
        grisTexto: '#5c5950',
        bordeGrid: '#ece8dc'
    };

    const TOOLTIP_BASE = {
        backgroundColor: 'rgba(24, 24, 24, 0.94)',
        titleColor: '#ffffff',
        bodyColor: '#f3f1ea',
        padding: 9,
        cornerRadius: 8,
        titleFont: { family: "'Inter', sans-serif", size: 11.5, weight: '700' },
        bodyFont: { family: "'Inter', sans-serif", size: 11 },
        bodySpacing: 3,
        boxPadding: 4
    };

    function capitalizarPalabra(p) {
        if (!p) return '';
        return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
    }

    function construirMapaNombresCortos(listaNombres) {
        const mapa = {};
        const conteo = {};
        (listaNombres || []).forEach(n => {
            const tokens = String(n || '').trim().split(/\s+/).filter(Boolean);
            const base = tokens.length >= 2
                ? `${capitalizarPalabra(tokens[0])} ${capitalizarPalabra(tokens[1])}`
                : capitalizarPalabra(tokens[0] || n);
            conteo[base] = (conteo[base] || 0) + 1;
            mapa[n] = base;
        });
        (listaNombres || []).forEach(n => {
            if (conteo[mapa[n]] > 1) {
                const tokens = String(n || '').trim().split(/\s+/).filter(Boolean);
                mapa[n] = tokens.slice(0, 3).map(capitalizarPalabra).join(' ');
            }
        });
        return mapa;
    }

    function envolverEtiquetaGrafica(texto, maxPorLinea = 22) {
        const limpio = String(texto || '').trim();
        if (limpio.length <= maxPorLinea) return limpio;
        const palabras = limpio.split(/\s+/);
        const lineas = [];
        let actual = '';
        palabras.forEach(pal => {
            if (!actual) actual = pal;
            else if ((actual.length + 1 + pal.length) <= maxPorLinea) actual += ' ' + pal;
            else {
                lineas.push(actual);
                actual = pal;
            }
        });
        if (actual) lineas.push(actual);
        return lineas.length > 2 ? [lineas[0], lineas.slice(1).join(' ').slice(0, maxPorLinea + 4)] : lineas;
    }

    function formatearDineroCorto(valor) {
        const n = window.parseNumero ? window.parseNumero(valor) : (parseFloat(valor) || 0);
        const abs = Math.abs(n);
        const sig = n < 0 ? '-' : '';
        if (abs >= 1000000) return `${sig}$${(abs / 1000000).toFixed(2)}M`;
        if (abs >= 1000) return `${sig}$${(abs / 1000).toFixed(1)}k`;
        return `${sig}$${Math.round(abs)}`;
    }

    function actualizarBotonesModoAsesores() {
        document.querySelectorAll('[data-ase-ventas-modo]').forEach(btn => {
            btn.classList.toggle('pildora-activa', btn.dataset.aseVentasModo === window.modoGraficaAsesoresVentas);
        });
        document.querySelectorAll('[data-ase-kpi-modo]').forEach(btn => {
            btn.classList.toggle('pildora-activa', btn.dataset.aseKpiModo === window.modoGraficaAsesoresKpi);
        });
        document.querySelectorAll('[data-ase-kpi-vista]').forEach(btn => {
            const activo = btn.dataset.aseKpiVista === window.vistaAsesoresKpiRef;
            btn.classList.toggle('activo', activo);
            btn.setAttribute('aria-selected', activo ? 'true' : 'false');
        });
        document.querySelectorAll('[data-ase-rec-vista]').forEach(btn => {
            const activo = btn.dataset.aseRecVista === window.vistaAsesoresRecepcion;
            btn.classList.toggle('activo', activo);
            btn.setAttribute('aria-selected', activo ? 'true' : 'false');
        });
        document.querySelectorAll('[data-ase-serv-modo]').forEach(btn => {
            btn.classList.toggle('pildora-activa', btn.dataset.aseServModo === window.modoGraficaAsesoresServ);
        });
    }

    window.cambiarVistaRecepcionAsesores = function (vista) {
        window.vistaAsesoresRecepcion = vista === 'sleeping' ? 'sleeping' : 'grafica';
        const pGraf = document.getElementById('asesores-rec-vista-grafica');
        const pSlp = document.getElementById('asesores-rec-vista-sleeping');
        if (pGraf) pGraf.classList.toggle('oculto', window.vistaAsesoresRecepcion !== 'grafica');
        if (pSlp) pSlp.classList.toggle('oculto', window.vistaAsesoresRecepcion !== 'sleeping');
        actualizarBotonesModoAsesores();
        if (window.vistaAsesoresRecepcion === 'grafica') {
            setTimeout(() => window.dibujarGraficaAsesoresRecepcion(true), 30);
        }
    };

    window.cambiarVistaKpiRefacciones = function (vista) {
        window.vistaAsesoresKpiRef = vista === 'tabla' ? 'tabla' : 'grafica';
        const panelGraf = document.getElementById('asesores-kpi-ref-vista-grafica');
        const panelTab = document.getElementById('asesores-kpi-ref-vista-tabla');
        if (panelGraf) panelGraf.classList.toggle('oculto', window.vistaAsesoresKpiRef !== 'grafica');
        if (panelTab) panelTab.classList.toggle('oculto', window.vistaAsesoresKpiRef !== 'tabla');
        actualizarBotonesModoAsesores();
        if (window.vistaAsesoresKpiRef === 'grafica') {
            setTimeout(() => window.dibujarGraficaAsesoresKpiRefacciones(), 30);
        }
    };

    // #region 1. GRÁFICA: OBJETIVO DE VENTAS
    window.dibujarGraficaAsesoresVentasDetalle = function () {
        const canvas = document.getElementById('chartAsesoresVentasDetalle');
        if (!canvas || typeof Chart === 'undefined' || !core().renderizarGrafica) return;

        const PALETA = getPaleta();
        actualizarBotonesModoAsesores();
        const modo = window.modoGraficaAsesoresVentas || 'montos';
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('ase_ventas', modo);
        }
        const datos = window.datosAsesoresDetalleGrafica?.ventas;
        const pillEl = document.getElementById('asesores-ventas-ritmo-pill');
        const stripEl = document.getElementById('asesores-ventas-resumen-strip');
        const { totalDias, transcurridos, restantes, pctIdeal } = core().calcularAvanceIdealMes();

        const hayDatos = Boolean(datos && Array.isArray(datos.asesores) && datos.asesores.length > 0);
        if (!hayDatos) {
            if (pillEl) {
                pillEl.innerText = `Ritmo ideal hoy: ${pctIdeal.toFixed(0)}% · Sin datos`;
                pillEl.style.color = 'var(--texto-secundario)';
            }
            if (stripEl) stripEl.innerHTML = '';
            core().renderizarGrafica('asesoresVentasDetalle', 'chartAsesoresVentasDetalle', {
                type: 'bar',
                data: { labels: ['Sin datos'], datasets: [{ label: 'Venta Real', data: [0], backgroundColor: PALETA.bordeGrid }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
            });
            return;
        }

        const tot = datos.totales;
        const esperadoGlobalHoy = tot.objetivo * (pctIdeal / 100);
        const ritmoActualGlobal = transcurridos > 0 ? (tot.venta / transcurridos) : 0;
        const proyGlobal = transcurridos > 0 ? (ritmoActualGlobal * totalDias) : 0;
        const pctProyGlobal = tot.objetivo > 0 ? (proyGlobal / tot.objetivo) * 100 : 0;
        const cuotaRestGlobal = restantes > 0 ? (tot.faltante / restantes) : tot.faltante;
        const vaEnRitmoGlobal = tot.alcance >= pctIdeal;

        if (pillEl) {
            pillEl.innerText = `Ritmo ideal hoy: ${pctIdeal.toFixed(0)}% · Global: ${tot.alcance.toFixed(1)}% (${vaEnRitmoGlobal ? '▲ En ritmo' : '▼ Rezago'})`;
            pillEl.style.color = vaEnRitmoGlobal ? 'var(--color-ok)' : 'var(--color-error)';
        }

        if (stripEl) {
            const clsProy = pctProyGlobal >= 100 ? 'chip-ok' : (pctProyGlobal >= 85 ? 'chip-warn' : 'chip-err');
            const txtCuota = restantes > 0
                ? `Cuota diaria (${restantes}d): <strong>${window.mxnFormat.format(cuotaRestGlobal)}/día</strong>`
                : `Faltante cierre: <strong>${window.mxnFormat.format(tot.faltante)}</strong>`;
            stripEl.innerHTML = `
                <span class="asesores-mini-chip">Esperado hoy: <strong>${window.mxnFormat.format(esperadoGlobalHoy)}</strong></span>
                <span class="asesores-mini-chip">${txtCuota}</span>
                <span class="asesores-mini-chip ${clsProy}">Proy. cierre: <strong>${formatearDineroCorto(proyGlobal)} (${pctProyGlobal.toFixed(0)}%)</strong></span>
            `;
        }

        const nombresCortos = construirMapaNombresCortos(datos.asesores.map(a => a.nombre));
        const filas = [
            ...datos.asesores.map(a => ({
                etiqueta: nombresCortos[a.nombre] || a.nombre,
                objetivo: a.objetivo,
                venta: a.venta,
                faltante: a.faltante,
                superavit: a.superavit,
                alcance: a.alcance,
                esTotal: false
            })),
            {
                etiqueta: 'TOTAL EQUIPO',
                objetivo: tot.objetivo,
                venta: tot.venta,
                faltante: tot.faltante,
                superavit: tot.superavit,
                alcance: tot.alcance,
                esTotal: true
            }
        ];

        const wrap = canvas.parentElement;
        if (wrap) wrap.style.height = `${Math.max(195, filas.length * 56 + 56)}px`;

        // Tooltip compacto (máximo 3 líneas limpias, sin saturación)
        const tooltipVentas = {
            ...TOOLTIP_BASE,
            displayColors: false,
            callbacks: {
                title: (items) => filas[items[0]?.dataIndex]?.etiqueta || '',
                label: (ctx) => {
                    if (ctx.datasetIndex > 0) return null;
                    const f = filas[ctx.dataIndex];
                    if (!f) return null;
                    const ritmoAse = transcurridos > 0 ? (f.venta / transcurridos) : 0;
                    const proyAse = transcurridos > 0 ? (ritmoAse * totalDias) : 0;
                    const pctProyAse = f.objetivo > 0 ? (proyAse / f.objetivo) * 100 : 0;
                    const cuotaAse = restantes > 0 ? (f.faltante / restantes) : f.faltante;

                    const out = [
                        `Venta: ${formatearDineroCorto(f.venta)} de ${formatearDineroCorto(f.objetivo)} (${f.alcance.toFixed(1)}%)`
                    ];
                    if (f.superavit > 0) {
                        out.push(`Arriba de meta: +${formatearDineroCorto(f.superavit)}`);
                    } else {
                        out.push(restantes > 0
                            ? `Falta para meta: ${formatearDineroCorto(f.faltante)} · Diario: ${formatearDineroCorto(cuotaAse)}/día`
                            : `Falta para meta: ${formatearDineroCorto(f.faltante)}`);
                    }
                    if (transcurridos > 0 && f.objetivo > 0) {
                        out.push(`Proyección de cierre: ${formatearDineroCorto(proyAse)} (${pctProyAse.toFixed(0)}%)`);
                    }
                    return out;
                }
            }
        };

        if (modo === 'alcance') {
            const valoresAlc = filas.map(f => Number(f.alcance.toFixed(1)));
            const maxEscala = Math.max(115, Math.ceil(Math.max(...valoresAlc, pctIdeal, 100) / 10) * 10 + 10);

            const pluginLineasAlcance = {
                id: 'lineasAlcanceVentasAsesores',
                afterDatasetsDraw(chart) {
                    const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
                    ctx.save();
                    const x100 = x.getPixelForValue(100);
                    const xHoy = x.getPixelForValue(pctIdeal);
                    const cerca = Math.abs(x100 - xHoy) < 68;

                    ctx.beginPath();
                    ctx.setLineDash([3, 3]);
                    ctx.lineWidth = 1.4;
                    ctx.strokeStyle = 'rgba(37, 109, 71, 0.55)';
                    ctx.moveTo(x100, top);
                    ctx.lineTo(x100, bottom);
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.setLineDash([5, 4]);
                    ctx.lineWidth = 2;
                    ctx.strokeStyle = PALETA.negro;
                    ctx.moveTo(xHoy, top);
                    ctx.lineTo(xHoy, bottom);
                    ctx.stroke();

                    ctx.font = "700 10px 'Inter', sans-serif";
                    if (pctIdeal >= 99.5) {
                        ctx.fillStyle = PALETA.negro;
                        ctx.textAlign = 'center';
                        ctx.fillText('CIERRE / META 100%', x100, top - 6);
                    } else if (cerca) {
                        ctx.fillStyle = PALETA.negro;
                        ctx.textAlign = 'right';
                        ctx.fillText(`HOY ${pctIdeal.toFixed(0)}%`, xHoy - 4, top - 6);
                        ctx.fillStyle = PALETA.verde;
                        ctx.textAlign = 'left';
                        ctx.fillText('META 100%', x100 + 4, top - 6);
                    } else {
                        ctx.fillStyle = PALETA.verde;
                        ctx.textAlign = 'center';
                        ctx.fillText('META 100%', x100, top - 6);
                        ctx.fillStyle = PALETA.negro;
                        ctx.fillText(`HOY ${pctIdeal.toFixed(0)}%`, xHoy, top - 6);
                    }

                    const meta0 = chart.getDatasetMeta(0);
                    ctx.setLineDash([]);
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.font = "700 11px 'Inter', sans-serif";
                    meta0.data.forEach((bar, i) => {
                        const f = filas[i];
                        const difPts = f.alcance - pctIdeal;
                        ctx.fillStyle = f.alcance >= pctIdeal ? PALETA.verde : PALETA.rojo;
                        ctx.fillText(`${f.alcance.toFixed(1)}% (${difPts >= 0 ? '+' : ''}${difPts.toFixed(1)} pts)`, bar.x + 8, bar.y);
                    });
                    ctx.restore();
                }
            };

            core().renderizarGrafica('asesoresVentasDetalle', 'chartAsesoresVentasDetalle', {
                type: 'bar',
                data: {
                    labels: filas.map(f => f.etiqueta),
                    datasets: [{
                        label: '% Alcance',
                        data: valoresAlc,
                        backgroundColor: filas.map(f => f.alcance >= 100 ? '#1b5e3a' : (f.alcance >= pctIdeal ? PALETA.verde : PALETA.rojo)),
                        borderRadius: 7,
                        barThickness: 22
                    }]
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    layout: { padding: { top: 20, right: 118 } },
                    plugins: { legend: { display: false }, tooltip: tooltipVentas },
                    scales: {
                        x: {
                            beginAtZero: true,
                            max: maxEscala,
                            grid: { color: PALETA.bordeGrid },
                            ticks: { color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11 }, callback: (v) => v + '%' }
                        },
                        y: {
                            grid: { display: false },
                            ticks: {
                                color: PALETA.negro,
                                font: (ctx) => ({ family: "'Inter', sans-serif", size: 11, weight: filas[ctx.index]?.esTotal ? '700' : '600' })
                            }
                        }
                    }
                },
                plugins: [pluginLineasAlcance]
            });
            return;
        }

        // Modo Montos ($): Bullet horizontal apilado + marca individual de Esperado Hoy
        const maxMonto = Math.max(...filas.map(f => Math.max(f.objetivo, f.venta)), 1000);
        const pluginBulletVentas = {
            id: 'bulletEsperadoVentasAsesores',
            afterDatasetsDraw(chart) {
                const { ctx, scales: { x } } = chart;
                const metaVenta = chart.getDatasetMeta(0);
                const metaFalt = chart.getDatasetMeta(1);
                ctx.save();

                filas.forEach((f, i) => {
                    const barV = metaVenta.data[i];
                    const barF = metaFalt.data[i];
                    if (!barV) return;

                    if (f.objetivo > 0 && pctIdeal > 0 && pctIdeal < 100) {
                        const xEsp = x.getPixelForValue(f.objetivo * (pctIdeal / 100));
                        const halfH = (barV.height || 22) / 2 + 5;
                        ctx.beginPath();
                        ctx.lineWidth = 2.5;
                        ctx.strokeStyle = PALETA.negro;
                        ctx.moveTo(xEsp, barV.y - halfH);
                        ctx.lineTo(xEsp, barV.y + halfH);
                        ctx.stroke();

                        if (i === 0) {
                            ctx.fillStyle = PALETA.negro;
                            ctx.font = "700 9.5px 'Inter', sans-serif";
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'bottom';
                            ctx.fillText(`Hoy ${pctIdeal.toFixed(0)}%`, xEsp, barV.y - halfH - 2);
                        }
                    }

                    const xFin = Math.max(barV.x, barF ? barF.x : barV.x);
                    const textoDer = f.superavit > 0
                        ? `${f.alcance.toFixed(1)}% (+${formatearDineroCorto(f.superavit)})`
                        : `${f.alcance.toFixed(1)}% (-${formatearDineroCorto(f.faltante)})`;

                    ctx.fillStyle = f.alcance >= pctIdeal ? PALETA.verde : PALETA.rojo;
                    ctx.font = "700 10.5px 'Inter', sans-serif";
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(textoDer, xFin + 8, barV.y);
                });
                ctx.restore();
            }
        };

        core().renderizarGrafica('asesoresVentasDetalle', 'chartAsesoresVentasDetalle', {
            type: 'bar',
            data: {
                labels: filas.map(f => f.etiqueta),
                datasets: [
                    {
                        label: 'Venta Real',
                        data: filas.map(f => Math.round(f.venta)),
                        backgroundColor: filas.map(f => f.esTotal
                            ? (f.alcance >= pctIdeal ? '#1b5e3a' : '#991b1b')
                            : (f.alcance >= pctIdeal ? PALETA.verde : PALETA.rojo)),
                        borderRadius: { topLeft: 6, bottomLeft: 6, topRight: 0, bottomRight: 0 },
                        barThickness: 22,
                        stack: 'meta'
                    },
                    {
                        label: 'Faltante para Meta',
                        data: filas.map(f => Math.round(f.faltante)),
                        backgroundColor: '#ece8dc',
                        borderColor: '#cfc7b2',
                        borderWidth: 1,
                        borderRadius: { topLeft: 0, bottomLeft: 0, topRight: 6, bottomRight: 6 },
                        barThickness: 22,
                        stack: 'meta'
                    }
                ]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                layout: { padding: { top: 18, right: 112 } },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto, font: { size: 11 } }
                    },
                    tooltip: tooltipVentas
                },
                scales: {
                    x: {
                        stacked: true,
                        beginAtZero: true,
                        suggestedMax: maxMonto * 1.05,
                        grid: { color: PALETA.bordeGrid },
                        ticks: { color: PALETA.grisTexto, font: { family: "'Inter', sans-serif", size: 11 }, callback: (v) => core().formatearEjeDinero(v) }
                    },
                    y: {
                        stacked: true,
                        grid: { display: false },
                        ticks: {
                            color: PALETA.negro,
                            font: (ctx) => ({ family: "'Inter', sans-serif", size: 11, weight: filas[ctx.index]?.esTotal ? '700' : '600' })
                        }
                    }
                }
            },
            plugins: [pluginBulletVentas]
        });
    };
    // #endregion

    // #region 2. GRÁFICA: OBJETIVOS Y KPIS (REFACCIONES)
    window.dibujarGraficaAsesoresKpiRefacciones = function () {
        const canvas = document.getElementById('chartAsesoresKpiRefacciones');
        if (!canvas || typeof Chart === 'undefined' || !core().renderizarGrafica) return;

        const PALETA = getPaleta();
        actualizarBotonesModoAsesores();
        const modo = window.modoGraficaAsesoresKpi || 'unidades';
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('ase_kpi_ref', modo);
        }
        const kpi = window.datosAsesoresDetalleGrafica?.kpiRef;
        const serv = window.datosAsesoresDetalleGrafica?.servicios;
        const pillEl = document.getElementById('asesores-kpi-ref-pill');
        const stripEl = document.getElementById('asesores-kpi-ref-strip');
        const { pctIdeal } = core().calcularAvanceIdealMes();

        const hayDatos = Boolean(kpi && Array.isArray(kpi.conceptos) && kpi.conceptos.length > 0);
        if (!hayDatos) {
            if (pillEl) {
                pillEl.innerText = 'Sin KPIs registrados';
                pillEl.style.color = 'var(--texto-secundario)';
            }
            if (stripEl) stripEl.innerHTML = '';
            core().renderizarGrafica('asesoresKpiRef', 'chartAsesoresKpiRefacciones', {
                type: 'bar',
                data: { labels: ['Sin datos'], datasets: [{ label: 'Kits', data: [0], backgroundColor: PALETA.bordeGrid }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
            });
            return;
        }

        const conceptos = kpi.conceptos;
        const asesores = kpi.asesores || [];
        const nombresCortos = construirMapaNombresCortos(asesores);
        const tot = kpi.totales;

        const conMeta = conceptos.filter(c => c.meta > 0);
        const cumplidos = conMeta.filter(c => c.total >= c.meta).length;
        const ordenRezago = [...conMeta].sort((a, b) => a.diferencia - b.diferencia);
        const ordenMejor = [...conMeta].sort((a, b) => (b.alcance || 0) - (a.alcance || 0));
        const totalServicios = serv?.totalGlobal || 0;
        const kitsPorServ = totalServicios > 0 ? (tot.total / totalServicios) : 0;

        if (pillEl) {
            pillEl.innerText = `Cumplidos: ${cumplidos}/${conMeta.length} · Alcance global: ${tot.alcance.toFixed(1)}% (${tot.diferencia >= 0 ? '+' : ''}${tot.diferencia} pz)`;
            pillEl.style.color = tot.diferencia >= 0 ? 'var(--color-ok)' : (tot.alcance >= pctIdeal ? 'var(--color-alerta)' : 'var(--color-error)');
        }

        if (stripEl) {
            const chips = [];
            if (ordenMejor[0]) {
                const m = ordenMejor[0];
                chips.push(`<span class="asesores-mini-chip chip-ok">Mejor avance: <strong>${window.escapeHTML(m.concepto)} (${(m.alcance || 0).toFixed(0)}%)</strong></span>`);
            }
            if (ordenRezago[0] && ordenRezago[0].diferencia < 0) {
                const r = ordenRezago[0];
                chips.push(`<span class="asesores-mini-chip chip-err">Mayor brecha: <strong>${window.escapeHTML(r.concepto)} (${r.diferencia} pz)</strong></span>`);
            }
            if (totalServicios > 0) {
                chips.push(`<span class="asesores-mini-chip">Ratio: <strong>${kitsPorServ.toFixed(2)} kits / servicio</strong></span>`);
            }
            stripEl.innerHTML = chips.join('');
        }

        // Si el usuario está viendo la tabla, no hace falta repintar el canvas oculto
        if (window.vistaAsesoresKpiRef === 'tabla') return;

        const wrap = canvas.parentElement;
        if (wrap) {
            if (modo === 'unidades') {
                wrap.style.height = '360px';
            } else {
                const alturaPorFila = modo === 'penetracion' ? Math.max(52, asesores.length * 22 + 18) : 52;
                wrap.style.height = `${Math.max(260, conceptos.length * alturaPorFila + 64)}px`;
            }
        }

        const etiquetasY = conceptos.map(c => envolverEtiquetaGrafica(c.concepto, 25));

        if (modo === 'penetracion') {
            const totalesServAse = serv?.totalesPorAsesor || {};
            const datasetsPen = asesores.map((ase, idx) => {
                const totServAse = totalesServAse[ase] || 0;
                return {
                    label: nombresCortos[ase] || ase,
                    data: conceptos.map(c => {
                        const cant = c.porAsesor[ase] || 0;
                        return totServAse > 0 ? Number(((cant / totServAse) * 100).toFixed(1)) : 0;
                    }),
                    backgroundColor: PALETA_ASESORES_KPI[idx % PALETA_ASESORES_KPI.length],
                    borderRadius: 5,
                    maxBarThickness: 18
                };
            });

            const allVals = datasetsPen.flatMap(d => d.data);
            const maxPen = Math.max(25, Math.ceil(Math.max(...allVals, 10) / 10) * 10 + 10);

            core().renderizarGrafica('asesoresKpiRef', 'chartAsesoresKpiRefacciones', {
                type: 'bar',
                data: { labels: etiquetasY, datasets: datasetsPen },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: {
                            position: 'top',
                            align: 'end',
                            labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto, font: { size: 11 } }
                        },
                        tooltip: {
                            ...TOOLTIP_BASE,
                            callbacks: {
                                title: (items) => conceptos[items[0]?.dataIndex]?.concepto || '',
                                label: (ctx) => {
                                    const ase = asesores[ctx.datasetIndex];
                                    const cant = conceptos[ctx.dataIndex]?.porAsesor?.[ase] || 0;
                                    const servAse = totalesServAse[ase] || 0;
                                    return ` ${ctx.dataset.label}: ${ctx.parsed.x.toFixed(1)}% (${cant} de ${servAse} servicios)`;
                                }
                            }
                        }
                    },
                    scales: {
                        x: { beginAtZero: true, max: maxPen, grid: { color: PALETA.bordeGrid }, ticks: { color: PALETA.grisTexto, callback: (v) => v + '%' } },
                        y: { grid: { display: false }, ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 10.5, weight: '600' } } }
                    }
                }
            });
            return;
        }

        if (modo === 'alcance') {
            const valsAlc = conceptos.map(c => c.meta > 0 ? Number(((c.total / c.meta) * 100).toFixed(1)) : 0);
            const maxAlc = Math.max(120, Math.ceil(Math.max(...valsAlc, pctIdeal, 100) / 10) * 10 + 10);

            const pluginAlcanceKpi = {
                id: 'lineasAlcanceKpiRef',
                afterDatasetsDraw(chart) {
                    const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
                    ctx.save();
                    const x100 = x.getPixelForValue(100);
                    const xHoy = x.getPixelForValue(pctIdeal);
                    const cerca = Math.abs(x100 - xHoy) < 68;

                    ctx.beginPath();
                    ctx.setLineDash([3, 3]);
                    ctx.lineWidth = 1.5;
                    ctx.strokeStyle = 'rgba(37, 109, 71, 0.6)';
                    ctx.moveTo(x100, top);
                    ctx.lineTo(x100, bottom);
                    ctx.stroke();

                    ctx.beginPath();
                    ctx.setLineDash([5, 4]);
                    ctx.lineWidth = 2;
                    ctx.strokeStyle = PALETA.negro;
                    ctx.moveTo(xHoy, top);
                    ctx.lineTo(xHoy, bottom);
                    ctx.stroke();

                    ctx.font = "700 10px 'Inter', sans-serif";
                    if (pctIdeal >= 99.5) {
                        ctx.fillStyle = PALETA.negro;
                        ctx.textAlign = 'center';
                        ctx.fillText('CIERRE / META 100%', x100, top - 6);
                    } else if (cerca) {
                        ctx.fillStyle = PALETA.negro;
                        ctx.textAlign = 'right';
                        ctx.fillText(`HOY ${pctIdeal.toFixed(0)}%`, xHoy - 4, top - 6);
                        ctx.fillStyle = PALETA.verde;
                        ctx.textAlign = 'left';
                        ctx.fillText('META 100%', x100 + 4, top - 6);
                    } else {
                        ctx.fillStyle = PALETA.verde;
                        ctx.textAlign = 'center';
                        ctx.fillText('META 100%', x100, top - 6);
                        ctx.fillStyle = PALETA.negro;
                        ctx.fillText(`HOY ${pctIdeal.toFixed(0)}%`, xHoy, top - 6);
                    }

                    const meta0 = chart.getDatasetMeta(0);
                    ctx.setLineDash([]);
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'middle';
                    ctx.font = "700 10.5px 'Inter', sans-serif";
                    meta0.data.forEach((bar, i) => {
                        const c = conceptos[i];
                        if (c.meta <= 0) {
                            ctx.fillStyle = PALETA.grisTexto;
                            ctx.fillText(`Sin meta (${c.total} pz)`, bar.x + 8, bar.y);
                        } else {
                            const pct = (c.total / c.meta) * 100;
                            ctx.fillStyle = pct >= 100 ? PALETA.verde : (pct >= pctIdeal ? PALETA.alerta : PALETA.rojo);
                            ctx.fillText(`${pct.toFixed(1)}% (${c.total}/${c.meta})`, bar.x + 8, bar.y);
                        }
                    });
                    ctx.restore();
                }
            };

            core().renderizarGrafica('asesoresKpiRef', 'chartAsesoresKpiRefacciones', {
                type: 'bar',
                data: {
                    labels: etiquetasY,
                    datasets: [{
                        label: '% Alcance',
                        data: valsAlc,
                        backgroundColor: conceptos.map(c => {
                            if (c.meta <= 0) return PALETA.grisSuave;
                            const pct = (c.total / c.meta) * 100;
                            return pct >= 100 ? PALETA.verde : (pct >= pctIdeal ? PALETA.alerta : PALETA.rojo);
                        }),
                        borderRadius: 6,
                        barThickness: 22
                    }]
                },
                options: {
                    indexAxis: 'y',
                    responsive: true,
                    maintainAspectRatio: false,
                    layout: { padding: { top: 20, right: 112 } },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            ...TOOLTIP_BASE,
                            displayColors: false,
                            callbacks: {
                                title: (items) => conceptos[items[0]?.dataIndex]?.concepto || '',
                                label: (ctx) => {
                                    const c = conceptos[ctx.dataIndex];
                                    if (!c) return '';
                                    if (c.meta <= 0) return `Vendidas: ${c.total} unidades (Sin meta asignada)`;
                                    const difTxt = c.diferencia >= 0 ? `Superó por +${c.diferencia}` : `Faltan ${Math.abs(c.diferencia)}`;
                                    return `Alcance: ${((c.total / c.meta) * 100).toFixed(1)}% (${c.total} de ${c.meta} · ${difTxt})`;
                                }
                            }
                        }
                    },
                    scales: {
                        x: { beginAtZero: true, max: maxAlc, grid: { color: PALETA.bordeGrid }, ticks: { color: PALETA.grisTexto, callback: (v) => v + '%' } },
                        y: { grid: { display: false }, ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 10.5, weight: '600' } } }
                    }
                },
                plugins: [pluginAlcanceKpi]
            });
            return;
        }

        // Modo Unidades (default): barras verticales agrupadas (Objetivo + Total + cada Asesor con su color)
        const etiquetasX = conceptos.map(c => envolverEtiquetaGrafica(c.concepto, 18));
        const maxUnidades = Math.max(...conceptos.map(c => Math.max(c.total, c.meta)), 10);

        const datasetsAgrupados = [
            {
                label: 'Objetivo',
                data: conceptos.map(c => c.meta),
                backgroundColor: '#d6cfc0',
                borderColor: '#78716c',
                borderWidth: 1.5,
                borderRadius: 6,
                maxBarThickness: 34,
                _rolKpi: 'objetivo'
            },
            {
                label: 'Total Equipo',
                data: conceptos.map(c => c.total),
                backgroundColor: PALETA.negro,
                borderRadius: 6,
                maxBarThickness: 34,
                _rolKpi: 'total'
            },
            ...asesores.map((ase, idx) => ({
                label: nombresCortos[ase] || ase,
                data: conceptos.map(c => c.porAsesor[ase] || 0),
                backgroundColor: PALETA_ASESORES_KPI[idx % PALETA_ASESORES_KPI.length],
                borderRadius: 6,
                maxBarThickness: 34,
                _rolKpi: 'asesor'
            }))
        ];

        const pluginValoresArribaKpi = {
            id: 'valoresArribaBarrasKpiRef',
            afterDatasetsDraw(chart) {
                const { ctx } = chart;
                ctx.save();
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.font = "700 10.5px 'Inter', sans-serif";

                chart.data.datasets.forEach((ds, dsIdx) => {
                    if (!chart.isDatasetVisible(dsIdx)) return;
                    const meta = chart.getDatasetMeta(dsIdx);
                    meta.data.forEach((bar, i) => {
                        const val = ds.data[i];
                        if (val === null || val === undefined) return;
                        if (ds._rolKpi === 'total') {
                            const c = conceptos[i];
                            ctx.fillStyle = (c && c.meta > 0) ? (c.diferencia >= 0 ? PALETA.verde : PALETA.rojo) : PALETA.negro;
                        } else if (ds._rolKpi === 'objetivo') {
                            ctx.fillStyle = PALETA.grisTexto;
                        } else {
                            ctx.fillStyle = ds.backgroundColor || PALETA.negro;
                        }
                        ctx.fillText(String(val), bar.x, bar.y - 4);
                    });
                });
                ctx.restore();
            }
        };

        core().renderizarGrafica('asesoresKpiRef', 'chartAsesoresKpiRefacciones', {
            type: 'bar',
            data: { labels: etiquetasX, datasets: datasetsAgrupados },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'nearest', intersect: true },
                layout: { padding: { top: 20, right: 8, left: 4 } },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: {
                            boxWidth: 11,
                            padding: 14,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            color: PALETA.negro,
                            font: { family: "'Inter', sans-serif", size: 11.5, weight: '600' }
                        }
                    },
                    tooltip: {
                        ...TOOLTIP_BASE,
                        callbacks: {
                            title: (items) => conceptos[items[0]?.dataIndex]?.concepto || '',
                            label: (ctx) => {
                                const c = conceptos[ctx.dataIndex];
                                const val = ctx.parsed.y || 0;
                                const rol = ctx.dataset._rolKpi;
                                if (rol === 'objetivo') return ` Meta mensual: ${val} unidades`;
                                if (rol === 'total') {
                                    const difTxt = c.diferencia >= 0 ? `Superó por +${c.diferencia}` : `Faltan ${Math.abs(c.diferencia)}`;
                                    return ` Total equipo: ${val} unidades (${difTxt})`;
                                }
                                const pctPart = c && c.total > 0 ? Math.round((val / c.total) * 100) : 0;
                                return ` ${ctx.dataset.label}: ${val} unidades (${pctPart}% del equipo)`;
                            },
                            afterLabel: (ctx) => {
                                const c = conceptos[ctx.dataIndex];
                                if (!c || c.meta <= 0 || ctx.dataset._rolKpi === 'objetivo') return '';
                                return ` Meta: ${c.meta} unidades · Alcance: ${((c.total / c.meta) * 100).toFixed(0)}%`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: PALETA.negro, maxRotation: 0, autoSkip: false, font: { family: "'Inter', sans-serif", size: 10.5, weight: '600' } }
                    },
                    y: {
                        beginAtZero: true,
                        suggestedMax: Math.ceil(maxUnidades * 1.15),
                        grid: { color: PALETA.bordeGrid },
                        border: { display: false },
                        ticks: { color: PALETA.grisTexto, precision: 0, font: { family: "'Inter', sans-serif", size: 11 } }
                    }
                }
            },
            plugins: [pluginValoresArribaKpi]
        });
    };
    // #endregion

    // #region 3. GRÁFICA: CANTIDAD DE SERVICIOS
    window.dibujarGraficaAsesoresServicios = function () {
        const canvas = document.getElementById('chartAsesoresServicios');
        if (!canvas || typeof Chart === 'undefined' || !core().renderizarGrafica) return;

        const PALETA = getPaleta();
        actualizarBotonesModoAsesores();
        const modo = window.modoGraficaAsesoresServ || 'asesor';
        if (typeof window.actualizarAyudaGrafica === 'function') {
            window.actualizarAyudaGrafica('ase_servicios', modo);
        }
        const serv = window.datosAsesoresDetalleGrafica?.servicios;
        const pillEl = document.getElementById('asesores-servicios-pill');
        const stripEl = document.getElementById('asesores-servicios-strip');
        const captionEl = document.getElementById('asesores-servicios-chart-titulo');

        const hayDatos = Boolean(serv && Array.isArray(serv.porCategoria) && serv.totalGlobal > 0);
        if (!hayDatos) {
            if (pillEl) {
                pillEl.innerText = 'Sin servicios registrados';
                pillEl.style.color = 'var(--texto-secundario)';
            }
            if (stripEl) stripEl.innerHTML = '';
            core().renderizarGrafica('asesoresServicios', 'chartAsesoresServicios', {
                type: 'bar',
                data: { labels: ['10k', '20k', '30k', '40k', '50k', '60k', '70k', '80k', '90k', '100k+'], datasets: [{ label: 'Servicios', data: new Array(10).fill(0), backgroundColor: PALETA.bordeGrid }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
            });
            return;
        }

        const asesores = serv.asesores || [];
        const nombresCortos = construirMapaNombresCortos(asesores);
        const cats = serv.porCategoria;
        const labelsKm = cats.map(c => c.categoria === '100 o más' ? '100k+' : `${c.categoria}k`);
        const totalesKm = cats.map(c => c.total);
        const totalGlobal = serv.totalGlobal;

        const sumaRango = (arr) => cats.filter(c => arr.includes(c.categoria)).reduce((s, c) => s + c.total, 0);
        const men = sumaRango(['10', '20', '30']);
        const inter = sumaRango(['40', '50', '60']);
        const may = sumaRango(['70', '80', '90', '100 o más']);
        const promRango = totalGlobal / cats.length;

        if (pillEl) {
            pillEl.innerText = `${totalGlobal} servicios · 10k–30k: ${((men / totalGlobal) * 100).toFixed(0)}% · 40k–60k: ${((inter / totalGlobal) * 100).toFixed(0)}% · 70k+: ${((may / totalGlobal) * 100).toFixed(0)}%`;
            pillEl.style.color = 'var(--texto-principal)';
        }

        if (stripEl) {
            const chipsAse = asesores.map((a, idx) => {
                const cant = serv.totalesPorAsesor[a] || 0;
                const pct = totalGlobal > 0 ? ((cant / totalGlobal) * 100).toFixed(1) : '0.0';
                const dotColor = PALETA_ASESORES[idx % PALETA_ASESORES.length];
                return `<span class="asesores-mini-chip"><span style="width:8px; height:8px; border-radius:50%; background:${dotColor}; display:inline-block;"></span>${window.escapeHTML(nombresCortos[a] || a)}: <strong>${cant} (${pct}%)</strong></span>`;
            });
            const pico = [...cats].sort((a, b) => b.total - a.total)[0];
            if (pico) {
                const lblPico = pico.categoria === '100 o más' ? '100k+' : `${pico.categoria}k`;
                chipsAse.push(`<span class="asesores-mini-chip">Pico: <strong>${lblPico} (${pico.total})</strong></span>`);
            }
            stripEl.innerHTML = chipsAse.join('');
        }

        if (modo === 'retencion') {
            if (captionEl) captionEl.innerText = 'Curva de Retención por Kilometraje (Total Taller)';
            const base10k = cats[0]?.total || 0;

            const pluginRetencionServicios = {
                id: 'promedioYValoresServicios',
                afterDatasetsDraw(chart) {
                    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
                    ctx.save();
                    const yProm = y.getPixelForValue(promRango);
                    ctx.beginPath();
                    ctx.setLineDash([5, 4]);
                    ctx.lineWidth = 1.6;
                    ctx.strokeStyle = PALETA.grisTexto;
                    ctx.moveTo(left, yProm);
                    ctx.lineTo(right, yProm);
                    ctx.stroke();

                    ctx.fillStyle = PALETA.grisTexto;
                    ctx.font = "700 10px 'Inter', sans-serif";
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'bottom';
                    ctx.fillText(`Prom: ${promRango.toFixed(1)}`, right - 2, yProm - 4);

                    const meta0 = chart.getDatasetMeta(0);
                    ctx.setLineDash([]);
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'bottom';
                    ctx.font = "700 10.5px 'Inter', sans-serif";
                    ctx.fillStyle = PALETA.negro;
                    meta0.data.forEach((bar, i) => {
                        if (totalesKm[i] > 0) ctx.fillText(String(totalesKm[i]), bar.x, bar.y - 4);
                    });
                    ctx.restore();
                }
            };

            core().renderizarGrafica('asesoresServicios', 'chartAsesoresServicios', {
                type: 'bar',
                data: {
                    labels: labelsKm,
                    datasets: [
                        {
                            type: 'bar',
                            label: 'Total Servicios',
                            data: totalesKm,
                            backgroundColor: cats.map((c, idx) => idx <= 2 ? PALETA.negro : (idx <= 5 ? '#1d4ed8' : PALETA.alerta)),
                            borderRadius: 6,
                            maxBarThickness: 32
                        },
                        {
                            type: 'line',
                            label: 'Tendencia',
                            data: totalesKm,
                            borderColor: PALETA.rojo,
                            backgroundColor: 'rgba(184, 50, 39, 0.08)',
                            fill: true,
                            borderWidth: 2,
                            tension: 0.3,
                            pointRadius: 3.5,
                            pointBackgroundColor: PALETA.rojo,
                            pointBorderColor: '#ffffff',
                            pointBorderWidth: 1.5
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    layout: { padding: { top: 18 } },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            ...TOOLTIP_BASE,
                            displayColors: false,
                            callbacks: {
                                title: (items) => {
                                    const lbl = labelsKm[items[0]?.dataIndex] || '';
                                    if (!lbl) return '';
                                    return lbl === '100k+' ? 'Servicio de 100,000 km o más' : `Servicio de ${lbl.replace('k', ',000 km')}`;
                                },
                                label: (ctx) => {
                                    if (ctx.datasetIndex !== 0) return null;
                                    const val = ctx.parsed.y || 0;
                                    const pctMes = ((val / totalGlobal) * 100).toFixed(1);
                                    const out = [`Total: ${val} servicios (${pctMes}% del mes)`];
                                    if (base10k > 0 && ctx.dataIndex > 0) {
                                        out.push(`Retención vs 10,000 km: ${((val / base10k) * 100).toFixed(0)}%`);
                                    }
                                    return out;
                                }
                            }
                        }
                    },
                    scales: {
                        x: { grid: { display: false }, ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } } },
                        y: { beginAtZero: true, suggestedMax: Math.max(...totalesKm, 5) + 4, grid: { color: PALETA.bordeGrid }, ticks: { precision: 0, color: PALETA.grisTexto } }
                    }
                },
                plugins: [pluginRetencionServicios]
            });
            return;
        }

        // Modo Por Asesor: barras agrupadas + línea de total
        if (captionEl) captionEl.innerText = 'Comparativo por Asesor + Tendencia Total';
        const datasetsServ = asesores.map((ase, idx) => ({
            type: 'bar',
            label: nombresCortos[ase] || ase,
            data: cats.map(c => c.porAsesor[ase] || 0),
            backgroundColor: PALETA_ASESORES[idx % PALETA_ASESORES.length],
            borderRadius: 5,
            maxBarThickness: 22
        }));

        datasetsServ.push({
            type: 'line',
            label: 'Total',
            data: totalesKm,
            borderColor: PALETA.rojo,
            backgroundColor: PALETA.rojo,
            borderWidth: 2,
            borderDash: [4, 4],
            tension: 0.28,
            pointRadius: 3.5,
            pointHoverRadius: 6,
            pointBackgroundColor: PALETA.rojo,
            pointBorderColor: '#ffffff',
            pointBorderWidth: 1.5
        });

        core().renderizarGrafica('asesoresServicios', 'chartAsesoresServicios', {
            type: 'bar',
            data: { labels: labelsKm, datasets: datasetsServ },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto, font: { size: 11 } }
                    },
                    tooltip: {
                        ...TOOLTIP_BASE,
                        callbacks: {
                            title: (items) => {
                                const lbl = labelsKm[items[0]?.dataIndex] || '';
                                if (!lbl) return '';
                                return lbl === '100k+' ? 'Servicio de 100,000 km o más' : `Servicio de ${lbl.replace('k', ',000 km')}`;
                            },
                            label: (ctx) => {
                                const val = ctx.parsed.y || 0;
                                if (ctx.dataset.type === 'line') {
                                    return ` Total taller: ${val} (${((val / totalGlobal) * 100).toFixed(1)}% del mes)`;
                                }
                                return ` ${ctx.dataset.label}: ${val} servicios`;
                            }
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } } },
                    y: { beginAtZero: true, suggestedMax: Math.max(...totalesKm, 5) + 4, grid: { color: PALETA.bordeGrid }, ticks: { precision: 0, color: PALETA.grisTexto } }
                }
            }
        });
    };
    // #endregion

    // #region 4. GRÁFICA: RECEPCIÓN (SERVICIO / DIAGNÓSTICO / REPARACIÓN) Y SLEEPING OVER
    window.dibujarGraficaAsesoresRecepcion = function (forzar = false) {
        if (!forzar && window.vistaAdminActual && window.vistaAdminActual !== 'asesores') return;
        const canvas = document.getElementById('chartAsesoresRecepcion');
        if (!canvas || typeof Chart === 'undefined' || !core().renderizarGrafica) return;

        const PALETA = getPaleta();
        actualizarBotonesModoAsesores();
        const datos = window.datosAsesoresRecepcionGrafica || {
            asesores: [],
            totales: { servicio: 0, diagnostico: 0, reparacion: 0, sleeping: 0, totalRecibidos: 0 },
            sleepingLista: []
        };
        const pillEl = document.getElementById('asesores-recepcion-pill');
        const stripEl = document.getElementById('asesores-recepcion-strip');
        const sleepEl = document.getElementById('asesores-sleeping-detalle');

        const asesores = Array.isArray(datos.asesores) ? datos.asesores : [];
        const tot = datos.totales || { servicio: 0, diagnostico: 0, reparacion: 0, sleeping: 0, totalRecibidos: 0 };
        const slpLista = Array.isArray(datos.sleepingLista) ? datos.sleepingLista : [];

        if (pillEl) {
            pillEl.innerText = `Recibidos: ${tot.totalRecibidos} · Sleeping Over: ${tot.sleeping}`;
            pillEl.style.color = tot.sleeping > 0 ? 'var(--color-alerta)' : 'var(--color-ok)';
        }

        if (stripEl) {
            const clsSleep = tot.sleeping > 0 ? 'chip-warn' : 'chip-ok';
            stripEl.innerHTML = `
                <span class="asesores-mini-chip">Servicios: <strong>${tot.servicio}</strong></span>
                <span class="asesores-mini-chip">Diagnósticos: <strong>${tot.diagnostico}</strong></span>
                <span class="asesores-mini-chip">Reparaciones: <strong>${tot.reparacion}</strong></span>
                <span class="asesores-mini-chip ${clsSleep}">Sleeping Over: <strong>${tot.sleeping}</strong></span>
            `;
        }

        if (sleepEl) {
            if (slpLista.length === 0) {
                sleepEl.innerHTML = `<div style="padding:18px; text-align:center; color:var(--color-ok); font-weight:600; font-size:0.82rem;">Sin unidades en Sleeping Over este mes.</div>`;
            } else {
                sleepEl.innerHTML = `<table>
                    <thead><tr><th>Fecha</th><th>Folio</th><th style="text-align:left;">Asesor</th><th style="text-align:left;">Cliente / Unidad</th><th>Rezago</th></tr></thead>
                    <tbody>${slpLista.map(s => `<tr>
                        <td><strong>${window.escapeHTML(s.fecha)}</strong></td>
                        <td>${window.escapeHTML(s.folio)}</td>
                        <td style="text-align:left; font-weight:600;">${window.escapeHTML(s.asesor)}</td>
                        <td style="text-align:left;"><strong>${window.escapeHTML(s.cliente)}</strong><div style="font-size:0.7rem; color:var(--texto-secundario);">${window.escapeHTML(s.vehiculo || s.placas)}</div></td>
                        <td><span class="vp-badge ${s.diasRezago >= 3 ? 'vp-badge-err' : 'vp-badge-warn'}">${s.diasRezago}d</span></td>
                    </tr>`).join('')}</tbody>
                </table>`;
            }
        }

        if (window.vistaAsesoresRecepcion === 'sleeping') return;

        if (asesores.length === 0) {
            core().renderizarGrafica('asesoresRecepcion', 'chartAsesoresRecepcion', {
                type: 'bar',
                data: { labels: ['Sin datos'], datasets: [{ label: 'Recibidos', data: [0], backgroundColor: PALETA.bordeGrid }] },
                options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
            });
            return;
        }

        const datasetsRec = [
            { label: 'Servicio', data: asesores.map(a => a.servicio), backgroundColor: PALETA.negro, borderRadius: 5, maxBarThickness: 26 },
            { label: 'Diagnóstico', data: asesores.map(a => a.diagnostico), backgroundColor: '#2563eb', borderRadius: 5, maxBarThickness: 26 },
            { label: 'Reparación', data: asesores.map(a => a.reparacion), backgroundColor: '#059669', borderRadius: 5, maxBarThickness: 26 },
            { label: 'Sin entregar (Sleeping)', data: asesores.map(a => a.sleeping), backgroundColor: '#d97706', borderRadius: 5, maxBarThickness: 26 }
        ];

        const maxVal = Math.max(...datasetsRec.flatMap(d => d.data), 4);

        const pluginValoresRec = {
            id: 'valoresBarrasRecepcionAsesores',
            afterDatasetsDraw(chart) {
                const { ctx } = chart;
                ctx.save();
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.font = "700 10px 'Inter', sans-serif";
                chart.data.datasets.forEach((ds, dsIdx) => {
                    if (!chart.isDatasetVisible(dsIdx)) return;
                    const meta = chart.getDatasetMeta(dsIdx);
                    meta.data.forEach((bar, i) => {
                        const val = ds.data[i];
                        if (!val) return;
                        ctx.fillStyle = ds.backgroundColor || PALETA.negro;
                        ctx.fillText(String(val), bar.x, bar.y - 3);
                    });
                });
                ctx.restore();
            }
        };

        core().renderizarGrafica('asesoresRecepcion', 'chartAsesoresRecepcion', {
            type: 'bar',
            data: { labels: asesores.map(a => a.nombre), datasets: datasetsRec },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'nearest', intersect: true },
                layout: { padding: { top: 16 } },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: { boxWidth: 10, padding: 10, usePointStyle: true, pointStyle: 'circle', color: PALETA.grisTexto, font: { size: 11 } }
                    },
                    tooltip: {
                        ...TOOLTIP_BASE,
                        callbacks: {
                            title: (items) => asesores[items[0]?.dataIndex]?.nombre || '',
                            label: (ctx) => {
                                const a = asesores[ctx.dataIndex];
                                const val = ctx.parsed.y || 0;
                                if (ctx.dataset.label.includes('Sleeping')) {
                                    return ` Sin entregar de días previos (Sleeping Over): ${val} unidad${val === 1 ? '' : 'es'}`;
                                }
                                const pct = a && a.totalRecibidos > 0 ? Math.round((val / a.totalRecibidos) * 100) : 0;
                                return ` ${ctx.dataset.label}: ${val} autos (${pct}% de ${a.totalRecibidos} recibidos)`;
                            }
                        }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: PALETA.negro, font: { family: "'Inter', sans-serif", size: 11, weight: '600' } } },
                    y: { beginAtZero: true, suggestedMax: Math.ceil(maxVal * 1.18), grid: { color: PALETA.bordeGrid }, border: { display: false }, ticks: { precision: 0, color: PALETA.grisTexto } }
                }
            },
            plugins: [pluginValoresRec]
        });
    };
    // #endregion

    window.dibujarGraficasAsesoresDetalle = function (forzar = false) {
        if (!forzar && window.vistaAdminActual && window.vistaAdminActual !== 'asesores') return;
        window.dibujarGraficaAsesoresVentasDetalle();
        window.dibujarGraficaAsesoresKpiRefacciones();
        window.dibujarGraficaAsesoresServicios();
        window.dibujarGraficaAsesoresRecepcion(forzar);
    };

    document.addEventListener('DOMContentLoaded', () => {
        document.addEventListener('click', (e) => {
            const btnVentas = e.target.closest('[data-ase-ventas-modo]');
            if (btnVentas) {
                window.modoGraficaAsesoresVentas = btnVentas.dataset.aseVentasModo || 'montos';
                window.dibujarGraficaAsesoresVentasDetalle();
                return;
            }
            const btnKpiVista = e.target.closest('[data-ase-kpi-vista]');
            if (btnKpiVista) {
                window.cambiarVistaKpiRefacciones(btnKpiVista.dataset.aseKpiVista || 'grafica');
                return;
            }
            const btnRecVista = e.target.closest('[data-ase-rec-vista]');
            if (btnRecVista) {
                window.cambiarVistaRecepcionAsesores(btnRecVista.dataset.aseRecVista || 'grafica');
                return;
            }
            const btnKpi = e.target.closest('[data-ase-kpi-modo]');
            if (btnKpi) {
                window.modoGraficaAsesoresKpi = btnKpi.dataset.aseKpiModo || 'unidades';
                window.dibujarGraficaAsesoresKpiRefacciones();
                return;
            }
            const btnServ = e.target.closest('[data-ase-serv-modo]');
            if (btnServ) {
                window.modoGraficaAsesoresServ = btnServ.dataset.aseServModo || 'asesor';
                window.dibujarGraficaAsesoresServicios();
            }
        });
    });
})();
