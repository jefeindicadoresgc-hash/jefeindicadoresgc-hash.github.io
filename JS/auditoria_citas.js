// =====================================================================
// ARCHIVO: /JS/auditoria_citas.js
// OBJETIVO: Auditoría de Citas (Gráficas por Hora/Alertas, Modal e Historial)
// =====================================================================

// #region 1. ESTADO Y UTILIDADES
let auditoriaEventosActuales = [];
let auditoriaAlertasActuales = [];
let auditoriaFechaActual = '';
let filtroModalAuditoria = { soloAlertas: false, hora: null };
let chartAuditoriaHorasInst = null;
let chartAuditoriaAlertasInst = null;

function getFechaHoyISOAuditoria() {
    const hoy = new Date();
    const yyyy = hoy.getFullYear();
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const dd = String(hoy.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function getBadgeAlertaHTML(codigo) {
    const map = {
        RAFAGA: { texto: 'RÁFAGA', cls: 'badge-garantia' },
        DOBLE_TOQUE: { texto: 'DOBLE TOQUE', cls: 'badge-sincita' },
        ADELANTADO: { texto: 'ADELANTADO', cls: 'badge-garantia' },
        REPETITIVO: { texto: 'REPETITIVO', cls: 'badge-sincita' }
    };
    const info = map[codigo] || { texto: codigo || 'ALERTA', cls: 'badge-cita' };
    return `<span class="badge-tipo ${info.cls}">${window.escapeHTML(info.texto)}</span>`;
}

function getLabelTipoAccion(tipo) {
    if (tipo === 'EXITO_CITA') return `<span style="color:var(--color-ok); font-weight:700;">Cita Agendada</span>`;
    if (tipo === 'CONFIRMAR_PAUSA') return `<span style="color:var(--color-error); font-weight:700;">Perdido</span>`;
    return `<span style="color:var(--texto-principal); font-weight:600;">Seguimiento</span>`;
}

function actualizarBadgeAuditoria(cantidad) {
    const badge = document.getElementById('badgeAuditoriaAdmin');
    if (!badge) return;
    badge.innerText = cantidad;
    badge.classList.toggle('oculto', cantidad <= 0);
}

function extraerHoraEnteraEvento(ev) {
    const m = String(ev?.hora || '').match(/^(\d{1,2})/);
    if (m) {
        const h = parseInt(m[1], 10);
        if (!isNaN(h) && h >= 0 && h <= 23) return h;
    }
    if (ev?.ts) {
        const d = new Date(ev.ts);
        if (!isNaN(d.getTime())) return d.getHours();
    }
    return null;
}
// #endregion

// #region 2. CONSULTA DEL DÍA E HISTORIAL DEL MES (FIRESTORE CRM)
window.cargarAuditoriaCitas = function (fechaForzada = null, cargarHist = true) {
    if (!window.dbFirestoreCRM) return;

    const inputFecha = document.getElementById('auditoria-fecha');
    const fecha = fechaForzada || inputFecha?.value || getFechaHoyISOAuditoria();
    auditoriaFechaActual = fecha;
    if (inputFecha) inputFecha.value = fecha;

    const lblAct = document.getElementById('auditoria-ultima-act');
    if (lblAct) lblAct.innerText = 'Consultando...';

    window.dbFirestoreCRM.collection('auditoria_citas').doc(fecha).get()
        .then((docSnap) => {
            if (!docSnap.exists) {
                renderizarAuditoriaVacia(fecha);
            } else {
                renderizarAuditoriaDatos(docSnap.data(), fecha);
            }
        })
        .catch((err) => {
            console.error('Error consultando auditoria_citas:', err);
            if (lblAct) lblAct.innerText = 'Error al consultar';
            window.mostrarToast('No se pudo leer la auditoría de citas.');
        });

    if (cargarHist) window.cargarHistorialAuditoriaMes();
};

window.cargarHistorialAuditoriaMes = function () {
    if (!window.dbFirestoreCRM) return;
    const mes = document.getElementById('select-mes')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
    const anio = document.getElementById('select-anio')?.value || String(new Date().getFullYear());
    const inicio = `${anio}-${mes}-01`;
    const fin = `${anio}-${mes}-31`;

    const pill = document.getElementById('auditoria-historial-pill');
    if (pill) pill.innerText = `Periodo: ${mes}/${anio}`;

    window.dbFirestoreCRM.collection('auditoria_citas')
        .where('fecha', '>=', inicio)
        .where('fecha', '<=', fin)
        .get()
        .then((snap) => {
            const tbody = document.getElementById('tbody-auditoria-historial');
            if (!tbody) return;

            if (snap.empty) {
                tbody.innerHTML = `<tr><td colspan="7" style="padding:18px; color:var(--texto-secundario);">Sin registros guardados en ${mes}/${anio}.</td></tr>`;
                return;
            }

            const dias = [];
            snap.forEach(d => dias.push(d.data()));
            dias.sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));

            tbody.innerHTML = dias.map(d => {
                const meta = Array.isArray(d.meta_ids) ? d.meta_ids.length : 0;
                const cont = Array.isArray(d.contactados_meta_ids) ? d.contactados_meta_ids.length : 0;
                const pct = meta > 0 ? ((cont / meta) * 100).toFixed(0) : null;
                const colorPct = pct === null ? 'var(--texto-secundario)' : (Number(pct) >= 80 ? 'var(--color-ok)' : (Number(pct) >= 50 ? 'var(--color-alerta)' : 'var(--color-error)'));
                const alertas = window.parseNumero(d.total_alertas) || (Array.isArray(d.alertas) ? d.alertas.length : 0);

                return `
                    <tr style="cursor:pointer;" title="Clic para ver gráficas de este día" onclick="window.cargarAuditoriaCitas('${window.escapeHTML(d.fecha)}', false)">
                        <td><strong>${window.escapeHTML(d.fecha || '-')}</strong></td>
                        <td>${meta}</td>
                        <td style="font-weight:700;">${cont}</td>
                        <td style="color:${colorPct}; font-weight:700;">${pct !== null ? pct + '%' : 'N/A'}</td>
                        <td>${window.parseNumero(d.total_gestiones)}</td>
                        <td style="color:var(--color-ok); font-weight:700;">${window.parseNumero(d.citas_agendadas)}</td>
                        <td style="color:${alertas > 0 ? 'var(--color-error)' : 'var(--color-ok)'}; font-weight:700;">${alertas}</td>
                    </tr>
                `;
            }).join('');
        })
        .catch((err) => console.error('Error leyendo historial mensual auditoria:', err));
};
// #endregion

// #region 3. RENDERIZADO DE KPIS, GRÁFICAS POR HORA Y ALERTAS
function renderizarAuditoriaVacia(fecha) {
    auditoriaEventosActuales = [];
    auditoriaAlertasActuales = [];
    if (fecha === getFechaHoyISOAuditoria()) actualizarBadgeAuditoria(0);

    if (document.getElementById('auditoria-ultima-act')) document.getElementById('auditoria-ultima-act').innerText = `Sin actividad el ${fecha}`;
    if (document.getElementById('aud-cumplimiento')) document.getElementById('aud-cumplimiento').innerText = '0 / 0';
    if (document.getElementById('aud-cumplimiento-pct')) document.getElementById('aud-cumplimiento-pct').innerText = 'Sin meta registrada';
    if (document.getElementById('aud-tot-gestiones')) document.getElementById('aud-tot-gestiones').innerText = '0';
    if (document.getElementById('aud-horario-jornada')) document.getElementById('aud-horario-jornada').innerText = 'Inicio: --:-- · Fin: --:--';
    if (document.getElementById('aud-citas')) document.getElementById('aud-citas').innerText = '0';
    if (document.getElementById('aud-seg-perd')) document.getElementById('aud-seg-perd').innerText = 'Seg: 0 · Perd: 0 · Efect: 0%';
    if (document.getElementById('aud-alertas')) document.getElementById('aud-alertas').innerText = '0';
    if (document.getElementById('aud-ritmo-prom')) document.getElementById('aud-ritmo-prom').innerText = 'Ritmo prom: --';
    if (document.getElementById('auditoria-hueco-max')) document.getElementById('auditoria-hueco-max').innerText = 'Hueco máx: --';
    if (document.getElementById('btnVerBitacoraModal')) document.getElementById('btnVerBitacoraModal').innerText = 'Ver Bitácora (0)';

    const resEl = document.getElementById('auditoria-resumen-alertas');
    if (resEl) resEl.innerHTML = `<span class="status-pill" style="color:var(--color-ok);">✓ Sin banderas rojas</span>`;

    dibujarGraficaAuditoriaHoras([]);
    dibujarGraficaAuditoriaAlertas({ RAFAGA: 0, DOBLE_TOQUE: 0, ADELANTADO: 0, REPETITIVO: 0 }, 0);
}

function renderizarAuditoriaDatos(data, fecha) {
    const total = window.parseNumero(data.total_gestiones);
    const citas = window.parseNumero(data.citas_agendadas);
    const segs = window.parseNumero(data.seguimientos);
    const perdidos = window.parseNumero(data.perdidos);

    const metaTotal = Array.isArray(data.meta_ids) ? data.meta_ids.length : 0;
    const contactadosMeta = Array.isArray(data.contactados_meta_ids) ? data.contactados_meta_ids.length : 0;
    const pctMeta = metaTotal > 0 ? ((contactadosMeta / metaTotal) * 100).toFixed(1) : null;

    const alertasArr = Array.isArray(data.alertas) ? data.alertas : [];
    const eventosArr = Array.isArray(data.eventos) ? [...data.eventos].sort((a, b) => (b.ts || 0) - (a.ts || 0)) : [];
    const totalAlertas = window.parseNumero(data.total_alertas) || alertasArr.length;

    auditoriaEventosActuales = eventosArr;
    auditoriaAlertasActuales = alertasArr;
    if (fecha === getFechaHoyISOAuditoria()) actualizarBadgeAuditoria(totalAlertas);

    // Calcular inicio, fin, ritmo promedio y hueco máximo sin actividad
    let inicioStr = '--:--';
    let finStr = data.ultima_actividad ? String(data.ultima_actividad).slice(0, 5) : '--:--';
    let ritmoStr = '--';
    let huecoMaxStr = '--';
    let huecoMaxMin = 0;

    if (eventosArr.length > 0) {
        const ordenAsc = [...eventosArr].sort((a, b) => (a.ts || 0) - (b.ts || 0));
        inicioStr = String(ordenAsc[0].hora || '--:--').slice(0, 5);
        finStr = String(ordenAsc[ordenAsc.length - 1].hora || finStr).slice(0, 5);

        if (ordenAsc.length >= 2) {
            const diffMin = ((ordenAsc[ordenAsc.length - 1].ts - ordenAsc[0].ts) / 60000) / (ordenAsc.length - 1);
            ritmoStr = diffMin < 1 ? `${Math.round(diffMin * 60)} seg / cliente` : `${diffMin.toFixed(1)} min / cliente`;

            let maxGap = 0;
            let gapIni = '';
            let gapFin = '';
            for (let i = 1; i < ordenAsc.length; i++) {
                if (ordenAsc[i].ts && ordenAsc[i - 1].ts) {
                    const g = (ordenAsc[i].ts - ordenAsc[i - 1].ts) / 60000;
                    if (g > maxGap) {
                        maxGap = g;
                        gapIni = String(ordenAsc[i - 1].hora || '').slice(0, 5);
                        gapFin = String(ordenAsc[i].hora || '').slice(0, 5);
                    }
                }
            }
            huecoMaxMin = Math.round(maxGap);
            if (huecoMaxMin >= 60) {
                const hrs = Math.floor(huecoMaxMin / 60);
                const mins = huecoMaxMin % 60;
                huecoMaxStr = `${hrs}h ${mins}m (${gapIni}-${gapFin})`;
            } else if (huecoMaxMin > 0) {
                huecoMaxStr = `${huecoMaxMin} min (${gapIni}-${gapFin})`;
            }
        }
    }

    const tasaCita = total > 0 ? ((citas / total) * 100).toFixed(1) : '0';

    if (document.getElementById('auditoria-ultima-act')) document.getElementById('auditoria-ultima-act').innerText = `Últ. actividad: ${data.ultima_actividad || '--:--'}`;

    const elCump = document.getElementById('aud-cumplimiento');
    if (elCump) {
        elCump.innerText = `${contactadosMeta} / ${metaTotal}`;
        elCump.style.color = pctMeta === null ? 'var(--texto-principal)' : (Number(pctMeta) >= 80 ? 'var(--color-ok)' : (Number(pctMeta) >= 50 ? 'var(--color-alerta)' : 'var(--color-error)'));
    }
    if (document.getElementById('aud-cumplimiento-pct')) {
        document.getElementById('aud-cumplimiento-pct').innerText = pctMeta !== null ? `${pctMeta}% de la meta de hoy` : 'Sin meta programada hoy';
    }

    if (document.getElementById('aud-tot-gestiones')) document.getElementById('aud-tot-gestiones').innerText = total;
    if (document.getElementById('aud-horario-jornada')) document.getElementById('aud-horario-jornada').innerText = `Inicio: ${inicioStr} · Fin: ${finStr}`;
    if (document.getElementById('aud-citas')) document.getElementById('aud-citas').innerText = citas;
    if (document.getElementById('aud-seg-perd')) document.getElementById('aud-seg-perd').innerText = `Seg: ${segs} · Perd: ${perdidos} · Efect: ${tasaCita}%`;

    if (document.getElementById('aud-alertas')) {
        const elA = document.getElementById('aud-alertas');
        elA.innerText = totalAlertas;
        elA.style.color = totalAlertas > 0 ? 'var(--color-error)' : 'var(--color-ok)';
    }
    if (document.getElementById('aud-ritmo-prom')) document.getElementById('aud-ritmo-prom').innerText = `Ritmo prom: ${ritmoStr}`;

    const elHueco = document.getElementById('auditoria-hueco-max');
    if (elHueco) {
        elHueco.innerText = `Hueco máx: ${huecoMaxStr}`;
        elHueco.style.color = huecoMaxMin >= 60 ? 'var(--color-error)' : (huecoMaxMin >= 30 ? 'var(--color-alerta)' : 'var(--texto-secundario)');
    }
    if (document.getElementById('btnVerBitacoraModal')) {
        document.getElementById('btnVerBitacoraModal').innerText = `Ver Bitácora (${eventosArr.length})`;
    }

    // Conteo de alertas por tipo
    const conteoTipos = { RAFAGA: 0, DOBLE_TOQUE: 0, ADELANTADO: 0, REPETITIVO: 0 };
    alertasArr.forEach(a => { if (a.codigo && conteoTipos[a.codigo] !== undefined) conteoTipos[a.codigo]++; });

    const resEl = document.getElementById('auditoria-resumen-alertas');
    if (resEl) {
        if (totalAlertas === 0) {
            resEl.innerHTML = `<span class="status-pill" style="color:var(--color-ok);">✓ Sin banderas rojas</span>`;
        } else {
            const etiquetas = [
                { k: 'RAFAGA', lbl: 'Ráfaga' },
                { k: 'DOBLE_TOQUE', lbl: 'Doble Toque' },
                { k: 'ADELANTADO', lbl: 'Adelantado' },
                { k: 'REPETITIVO', lbl: 'Repetitivo' }
            ];
            resEl.innerHTML = etiquetas
                .filter(e => conteoTipos[e.k] > 0)
                .map(e => `<span class="status-pill" style="color:var(--color-error); border-color:rgba(184,50,39,0.3);">${e.lbl}: <strong>${conteoTipos[e.k]}</strong></span>`)
                .join('');
        }
    }

    dibujarGraficaAuditoriaHoras(eventosArr);
    dibujarGraficaAuditoriaAlertas(conteoTipos, totalAlertas);
}

function dibujarGraficaAuditoriaHoras(eventos) {
    const canvas = document.getElementById('chartAuditoriaHoras');
    if (!canvas || typeof Chart === 'undefined') return;

    let minHora = 8;
    let maxHora = 19;
    const porHora = {};

    eventos.forEach(ev => {
        const h = extraerHoraEnteraEvento(ev);
        if (h === null) return;
        if (h < minHora) minHora = h;
        if (h > maxHora) maxHora = h;
        if (!porHora[h]) porHora[h] = { citas: 0, seg: 0, perd: 0, alertas: 0 };

        if (ev.tipo === 'EXITO_CITA') porHora[h].citas++;
        else if (ev.tipo === 'CONFIRMAR_PAUSA') porHora[h].perd++;
        else porHora[h].seg++;

        if (Array.isArray(ev.alertas) && ev.alertas.length > 0) {
            porHora[h].alertas += ev.alertas.length;
        }
    });

    const horasRango = [];
    for (let h = minHora; h <= maxHora; h++) horasRango.push(h);

    const labels = horasRango.map(h => `${String(h).padStart(2, '0')}:00`);
    const dataCitas = horasRango.map(h => porHora[h]?.citas || 0);
    const dataSeg = horasRango.map(h => porHora[h]?.seg || 0);
    const dataPerd = horasRango.map(h => porHora[h]?.perd || 0);
    const dataAlertas = horasRango.map(h => porHora[h]?.alertas || 0);

    try {
        if (chartAuditoriaHorasInst) chartAuditoriaHorasInst.destroy();
        chartAuditoriaHorasInst = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Citas Agendadas',
                        data: dataCitas,
                        backgroundColor: '#256d47',
                        borderRadius: 4,
                        stack: 'gestiones'
                    },
                    {
                        label: 'Seguimientos',
                        data: dataSeg,
                        backgroundColor: '#181818',
                        borderRadius: 4,
                        stack: 'gestiones'
                    },
                    {
                        label: 'Clientes Perdidos',
                        data: dataPerd,
                        backgroundColor: '#b83227',
                        borderRadius: 4,
                        stack: 'gestiones'
                    },
                    {
                        type: 'line',
                        label: 'Banderas Rojas (Alertas)',
                        data: dataAlertas,
                        stack: 'alertas',
                        borderColor: '#d97706',
                        backgroundColor: '#d97706',
                        borderWidth: 2,
                        tension: 0.2,
                        pointRadius: dataAlertas.map(v => v > 0 ? 5 : 0),
                        pointHoverRadius: 7,
                        pointBackgroundColor: '#b83227',
                        pointBorderColor: '#ffffff',
                        pointBorderWidth: 1.5
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                onClick: (_evt, elements) => {
                    if (!elements || !elements.length) return;
                    const idx = elements[0].index;
                    const horaClic = horasRango[idx];
                    if (horaClic !== undefined) {
                        window.abrirModalAuditoria({ soloAlertas: false, hora: horaClic });
                    }
                },
                plugins: {
                    legend: {
                        position: 'top',
                        align: 'end',
                        labels: { boxWidth: 10, usePointStyle: true, pointStyle: 'circle', color: '#5c5950' }
                    },
                    tooltip: {
                        backgroundColor: '#181818',
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            title: (items) => items.length ? `Franja horaria ${items[0].label} a ${items[0].label.slice(0, 2)}:59` : '',
                            afterBody: () => ['(Clic en la barra para ver los movimientos de esta hora)']
                        }
                    }
                },
                scales: {
                    x: {
                        stacked: true,
                        grid: { display: false },
                        ticks: { color: '#5c5950', font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                    },
                    y: {
                        stacked: true,
                        beginAtZero: true,
                        suggestedMax: 4,
                        grid: { color: '#ece8dc' },
                        border: { display: false },
                        ticks: { stepSize: 1, precision: 0, color: '#5c5950' }
                    }
                }
            }
        });
    } catch (err) {
        console.error('Error renderizando gráfica Auditoría por Hora:', err);
    }
}

function dibujarGraficaAuditoriaAlertas(conteoTipos, totalAlertas) {
    const canvas = document.getElementById('chartAuditoriaAlertas');
    if (!canvas || typeof Chart === 'undefined') return;

    const labels = ['Ráfaga', 'Doble Toque', 'Adelantado', 'Repetitivo'];
    const valores = [
        conteoTipos.RAFAGA || 0,
        conteoTipos.DOBLE_TOQUE || 0,
        conteoTipos.ADELANTADO || 0,
        conteoTipos.REPETITIVO || 0
    ];

    try {
        if (chartAuditoriaAlertasInst) chartAuditoriaAlertasInst.destroy();
        chartAuditoriaAlertasInst = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Alertas',
                    data: valores,
                    backgroundColor: valores.map(v => v > 0 ? '#b83227' : '#ece8dc'),
                    borderRadius: 6,
                    barThickness: 18
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                onClick: () => {
                    if (totalAlertas > 0) window.abrirModalAuditoria({ soloAlertas: true, hora: null });
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: '#181818',
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => {
                                const explicaciones = [
                                    'Varios registros hechos en pocos segundos entre sí',
                                    'Mismo cliente gestionado repetidamente en poco tiempo',
                                    'Contacto registrado antes de la fecha programada',
                                    'Comentarios o acciones idénticas repetidas en serie'
                                ];
                                const n = ctx.parsed.x || 0;
                                return [
                                    ` ${n} alerta${n === 1 ? '' : 's'} detectada${n === 1 ? '' : 's'}`,
                                    ` ${explicaciones[ctx.dataIndex] || ''}`
                                ];
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        beginAtZero: true,
                        suggestedMax: Math.max(...valores, 3),
                        grid: { color: '#ece8dc' },
                        ticks: { stepSize: 1, precision: 0, color: '#5c5950' }
                    },
                    y: {
                        grid: { display: false },
                        ticks: { color: '#181818', font: { family: "'Inter', sans-serif", size: 11, weight: '600' } }
                    }
                }
            }
        });
    } catch (err) {
        console.error('Error renderizando gráfica Auditoría Alertas:', err);
    }
}
// #endregion

// #region 4. MODAL DE DETALLE (BAJO DEMANDA)
window.abrirModalAuditoria = function (opciones = {}) {
    filtroModalAuditoria = {
        soloAlertas: Boolean(opciones.soloAlertas),
        hora: opciones.hora !== undefined ? opciones.hora : null
    };
    renderizarTablaBitacoraModal();
    const modal = document.getElementById('auditoria-modal');
    if (modal) modal.style.display = 'flex';
};

function renderizarTablaBitacoraModal() {
    const tbEventos = document.getElementById('tbody-auditoria-eventos');
    const tituloEl = document.getElementById('auditoria-modal-titulo');
    const subEl = document.getElementById('auditoria-modal-sub');
    const btnTodos = document.getElementById('btnModalAudTodos');
    const btnAlertas = document.getElementById('btnModalAudAlertas');
    if (!tbEventos) return;

    let lista = auditoriaEventosActuales;
    if (filtroModalAuditoria.hora !== null) {
        lista = lista.filter(ev => extraerHoraEnteraEvento(ev) === filtroModalAuditoria.hora);
    }
    if (filtroModalAuditoria.soloAlertas) {
        lista = lista.filter(ev => Array.isArray(ev.alertas) && ev.alertas.length > 0);
    }

    if (tituloEl) {
        if (filtroModalAuditoria.hora !== null) {
            const hh = String(filtroModalAuditoria.hora).padStart(2, '0');
            tituloEl.innerText = `Bitácora · ${hh}:00 a ${hh}:59`;
        } else if (filtroModalAuditoria.soloAlertas) {
            tituloEl.innerText = 'Alertas y Banderas Rojas del Día';
        } else {
            tituloEl.innerText = 'Bitácora Completa del Día';
        }
    }
    if (subEl) {
        subEl.innerText = `Fecha: ${auditoriaFechaActual || '-'} · Mostrando ${lista.length} movimiento(s)`;
    }
    if (btnTodos) btnTodos.classList.toggle('pildora-activa', !filtroModalAuditoria.soloAlertas);
    if (btnAlertas) {
        btnAlertas.style.background = filtroModalAuditoria.soloAlertas ? 'var(--color-error)' : '';
        btnAlertas.style.color = filtroModalAuditoria.soloAlertas ? '#ffffff' : '';
        btnAlertas.style.borderColor = filtroModalAuditoria.soloAlertas ? 'var(--color-error)' : '';
    }

    if (lista.length === 0) {
        tbEventos.innerHTML = `<tr><td colspan="5" style="padding:18px; color:var(--texto-secundario);">${filtroModalAuditoria.soloAlertas ? 'No hay eventos con banderas rojas en este filtro.' : 'Sin movimientos registrados para este horario.'}</td></tr>`;
        return;
    }

    tbEventos.innerHTML = lista.map(ev => {
        const tieneAlerta = Array.isArray(ev.alertas) && ev.alertas.length > 0;
        const estiloFila = tieneAlerta ? 'background:#fff9eb;' : '';
        const badgesEv = tieneAlerta ? ev.alertas.map(getBadgeAlertaHTML).join(' ') : '';
        const badgeMeta = ev.en_meta_hoy ? ` <span class="badge-tipo" style="background:#e6f4ea; color:#256d47;">META</span>` : '';
        const detalleAlerta = ev.alertas_detalle
            ? `<div style="color:var(--color-error); font-size:0.74rem; font-weight:600; margin-top:3px;">${badgesEv} ${window.escapeHTML(ev.alertas_detalle)}</div>`
            : (tieneAlerta ? `<div style="margin-top:3px;">${badgesEv}</div>` : '');

        return `
            <tr style="${estiloFila}">
                <td><strong>${window.escapeHTML(String(ev.hora || '-').slice(0, 5))}</strong></td>
                <td><span class="badge-tipo badge-cita">${window.escapeHTML(ev.tab || 'activos')}</span>${badgeMeta}</td>
                <td style="text-align:left;"><strong>${window.escapeHTML(ev.cliente || '-')}</strong><br><span style="font-size:0.72rem; color:var(--texto-secundario);">${window.escapeHTML(ev.vin || '')}</span></td>
                <td>${getLabelTipoAccion(ev.tipo)}<br><span style="font-size:0.72rem; color:var(--texto-secundario);">Paso ${window.escapeHTML(ev.paso || '-')}</span></td>
                <td style="text-align:left; color:var(--texto-secundario);">
                    <div>${window.escapeHTML(ev.comentario || '-')}</div>
                    ${detalleAlerta}
                </td>
            </tr>
        `;
    }).join('');
}
// #endregion

// #region 5. INICIALIZACIÓN Y EVENTOS
document.addEventListener('DOMContentLoaded', () => {
    const hoyISO = getFechaHoyISOAuditoria();
    const inputFecha = document.getElementById('auditoria-fecha');
    if (inputFecha) {
        inputFecha.value = hoyISO;
        inputFecha.addEventListener('change', () => window.cargarAuditoriaCitas(null, false));
    }

    document.getElementById('btnAuditoriaHoy')?.addEventListener('click', () => {
        if (inputFecha) inputFecha.value = getFechaHoyISOAuditoria();
        window.cargarAuditoriaCitas(null, false);
    });

    document.getElementById('btnAuditoriaRefrescar')?.addEventListener('click', () => {
        window.cargarAuditoriaCitas(null, true);
    });

    document.getElementById('btnVerBitacoraModal')?.addEventListener('click', () => {
        window.abrirModalAuditoria({ soloAlertas: false, hora: null });
    });

    document.getElementById('btnFiltroSoloAlertas')?.addEventListener('click', () => {
        window.abrirModalAuditoria({ soloAlertas: true, hora: null });
    });

    document.getElementById('kpiAuditoriaAlertas')?.addEventListener('click', () => {
        window.abrirModalAuditoria({ soloAlertas: true, hora: null });
    });

    document.getElementById('btnModalAudTodos')?.addEventListener('click', () => {
        filtroModalAuditoria.soloAlertas = false;
        renderizarTablaBitacoraModal();
    });

    document.getElementById('btnModalAudAlertas')?.addEventListener('click', () => {
        filtroModalAuditoria.soloAlertas = true;
        renderizarTablaBitacoraModal();
    });

    document.getElementById('select-mes')?.addEventListener('change', () => {
        if (window.vistaAdminActual === 'auditoria') window.cargarHistorialAuditoriaMes();
    });
    document.getElementById('select-anio')?.addEventListener('change', () => {
        if (window.vistaAdminActual === 'auditoria') window.cargarHistorialAuditoriaMes();
    });

    // 1 lectura ligera al iniciar para encender el badge rojo si hoy hubo alertas
    setTimeout(() => window.cargarAuditoriaCitas(hoyISO, false), 900);
});
// #endregion
