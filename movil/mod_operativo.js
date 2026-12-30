(() => {
    'use strict';

    const getM = () => window.MKPI;

    // #region 1. ASESORES Y COMISIONES (COMPLETO)
    function obtenerFuenteAsesores() {
        const M = getM();
        return M.esMesActual() && M.state.asesoresLive ? M.state.asesoresLive : (M.state.snapshot?.asesores || {});
    }

    function obtenerAlcanceAsesores() {
        const M = getM();
        const src = obtenerFuenteAsesores();
        const car = src.caratula || {};
        const kpi = src.kpi_data || {};
        let obj = 0, ven = 0;
        Object.keys(kpi).forEach(a => { obj += M.parseNum(car[a]?.objetivo); ven += M.parseNum(car[a]?.venta); });
        return obj > 0 ? (ven / obj) * 100 : 0;
    }

    function obtenerTotalServiciosAsesores() {
        const M = getM();
        const src = obtenerFuenteAsesores();
        const serv = src.servicios || {};
        let tot = 0;
        Object.values(serv).forEach(obj => {
            if (!obj || typeof obj !== 'object') return;
            Object.values(obj).forEach(v => { tot += Math.round(M.parseNum(v)); });
        });
        return tot;
    }

    function renderAsesores() {
        const M = getM();
        const src = obtenerFuenteAsesores();
        const kpiData = src.kpi_data || {};
        const caratula = src.caratula || {};
        const kpiConfig = src.kpi_config || {};
        const servicios = src.servicios || {};
        const lista = Object.keys(kpiData);

        // 1. Ventas vs Objetivo
        const vCont = M.$('asesoresList');
        if (vCont) {
            if (!lista.length) {
                vCont.innerHTML = `<div class="empty-state">Sin datos de asesores para ${M.state.mes}/${M.state.anio}.</div>`;
            } else {
                let tObj = 0, tVen = 0;
                const rows = lista.map(n => {
                    const obj = M.parseNum(caratula[n]?.objetivo);
                    const ven = M.parseNum(caratula[n]?.venta);
                    tObj += obj; tVen += ven;
                    return { n, obj, ven, alc: obj > 0 ? (ven / obj) * 100 : 0, falt: Math.max(0, obj - ven) };
                }).sort((a, b) => b.alc - a.alc);
                const gAlc = tObj > 0 ? (tVen / tObj) * 100 : 0;
                M.setTxt('asesoresSub', `Global: ${M.fmtMoney.format(tVen)} / ${M.fmtMoney.format(tObj)} (${gAlc.toFixed(1)}%)`);
                vCont.innerHTML = rows.map(a => `
                    <div class="div-row">
                        <div class="div-row-top"><span>${M.esc(a.n)}</span><span class="${a.alc >= 100 ? 'txt-ok' : 'txt-err'}">${a.alc.toFixed(1)}%</span></div>
                        <div class="div-row-meta"><span>Venta: ${M.fmtMoney.format(a.ven)}</span><span>Obj: ${M.fmtMoney.format(a.obj)}${a.falt > 0 ? ` · Falta: ${M.fmtMoney.format(a.falt)}` : ''}</span></div>
                        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.max(0, a.alc))}%"></div></div>
                    </div>
                `).join('');
            }
        }

        // 2. Comisiones (Wurth + Sábana)
        const cCont = M.$('asesoresComisionesList');
        if (cCont) {
            if (!lista.length) {
                cCont.innerHTML = `<div class="empty-state">Sin comisiones calculadas.</div>`;
            } else {
                let totCom = 0;
                const html = lista.map(a => {
                    let wurth = 0;
                    Object.entries(kpiData[a] || {}).forEach(([c, cant]) => {
                        const up = String(c).toUpperCase();
                        const q = M.parseNum(cant);
                        if (up.includes('ESTETICA EXTERIOR')) wurth += q * 25;
                        else if (up.includes('KIT')) wurth += q * 50;
                    });
                    const sab = M.parseNum(caratula[a]?.comision);
                    const tot = wurth + sab;
                    totCom += tot;
                    return `<div class="div-row">
                        <div class="div-row-top"><span>${M.esc(a)}</span><span class="txt-ok">${M.fmtMoneyDec.format(tot)}</span></div>
                        <div class="div-row-meta" style="margin-bottom:0;"><span>Wurth: ${M.fmtMoney.format(wurth)}</span><span>Sábana: ${M.fmtMoney.format(sab)}</span></div>
                    </div>`;
                }).join('');
                cCont.innerHTML = html + `<div class="div-row" style="background:var(--surface);"><div class="div-row-top"><span>TOTAL COMISIONES</span><span class="txt-ok">${M.fmtMoneyDec.format(totCom)}</span></div></div>`;
            }
        }

        // 3. KPIs Refacciones por concepto
        const kCont = M.$('asesoresKpiRefList');
        if (kCont) {
            const conceptos = Object.entries(kpiConfig);
            if (!conceptos.length) {
                kCont.innerHTML = `<div class="empty-state">Sin KPIs de refacciones configurados.</div>`;
            } else {
                kCont.innerHTML = conceptos.map(([con, metaRaw]) => {
                    const meta = M.parseNum(metaRaw);
                    let tot = 0;
                    const det = lista.map(a => { const v = M.parseNum(kpiData[a]?.[con]); tot += v; return `${a.split(' ')[0]}: ${v}`; }).join(' · ');
                    const dif = tot - meta;
                    const alc = meta > 0 ? (tot / meta) * 100 : 0;
                    return `<div class="div-row">
                        <div class="div-row-top"><span>${M.esc(con)}</span><span class="${dif >= 0 ? 'txt-ok' : 'txt-err'}">${tot} / ${meta} (${dif >= 0 ? '+' : ''}${dif})</span></div>
                        <div class="div-row-meta"><span>${M.esc(det)}</span><span>${meta > 0 ? alc.toFixed(0) + '%' : '—'}</span></div>
                        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.max(0, alc))}%"></div></div>
                    </div>`;
                }).join('');
            }
        }

        // 4. Servicios por Kilometraje (Gráfica) + Recepción por Asesor
        const cats = ['10', '20', '30', '40', '50', '60', '70', '80', '90', '100 o más'];
        const totalsCat = cats.map(cat => lista.reduce((acc, a) => acc + Math.round(M.parseNum(servicios[a]?.[cat])), 0));
        const sumServ = totalsCat.reduce((a, b) => a + b, 0);
        M.setTxt('asesoresServSub', `Total facturados: ${sumServ} servicios`);

        if (M.state.vista === 'gestion' && M.state.subVista.gestion === 'asesores') {
            M.renderChart('aseServ', 'chartMobAseServicios', {
                type: 'bar',
                data: {
                    labels: cats.map(c => c === '100 o más' ? '100k+' : `${c}k`),
                    datasets: [{ label: 'Servicios', data: totalsCat, backgroundColor: '#002C5F', borderRadius: 6 }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
                    plugins: { legend: { display: false } },
                    scales: {
                        y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.06)' }, ticks: { color: '#6E6E73', stepSize: 2, font: { size: 9 } } },
                        x: { ticks: { color: '#6E6E73', font: { size: 9 } }, grid: { display: false } }
                    }
                }
            });
        }

        // Recepción por Asesor (desde citas_diarias del mes)
        const recCont = M.$('asesoresRecepcionList');
        if (recCont) {
            const mesNum = parseInt(M.state.mes, 10), anioNum = parseInt(M.state.anio, 10);
            const hoyInt = M.dateToInt(M.hoyDate());
            const porAs = {};
            Object.values(M.state.citasRaw || {}).forEach(c => {
                if (!c || !c.Fecha) return;
                const d = M.parseFecha(c.Fecha, anioNum);
                if (!d || (d.getMonth() + 1) !== mesNum || d.getFullYear() !== anioNum) return;
                const fInt = M.dateToInt(d);
                if (fInt > hoyInt) return;
                const nom = M.normAsesor(c.Asesor || c.asesor);
                if (!porAs[nom]) porAs[nom] = { nom, mant: 0, diag: 0, rep: 0, sleep: 0, tot: 0 };
                if (M.esRecibidoCita(c)) {
                    const cat = M.clasificarServicioCita(c);
                    if (cat === 'mantenimiento') porAs[nom].mant++;
                    else if (cat === 'diagnostico') porAs[nom].diag++;
                    else porAs[nom].rep++;
                    porAs[nom].tot++;
                }
                if (!c.oculto && !M.esNoShow(c) && fInt < hoyInt) porAs[nom].sleep++;
            });
            const arr = Object.values(porAs).filter(x => x.tot > 0 || x.sleep > 0).sort((a, b) => b.tot - a.tot);
            recCont.innerHTML = arr.length ? `<div class="section-mini-title">Recepción y Sleeping Over por Asesor</div>` + arr.map(a => `
                <div class="div-row">
                    <div class="div-row-top"><span>${M.esc(a.nom)}</span><span>${a.tot} recibidos</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span>Mant:${a.mant} · Diag:${a.diag} · Rep:${a.rep}</span><span class="${a.sleep > 0 ? 'txt-err' : 'txt-ok'}">Sleeping: ${a.sleep}</span></div>
                </div>
            `).join('') : '';
        }
    }
    // #endregion

    // #region 2. VENTAS PERDIDAS (COMPLETO CON BITÁCORA)
    function renderVentasPerdidas() {
        const M = getM();
        const mesNum = parseInt(M.state.mes, 10), anioNum = parseInt(M.state.anio, 10);
        const hoyMs = Date.now();
        const registros = [];
        let totRecibidosMes = 0;

        Object.entries(M.state.historialRaw || {}).forEach(([k, h]) => {
            if (!h || typeof h !== 'object') return;
            const d = M.parseFecha(h.Fecha || h.fecha || h.timestampEntrega, anioNum);
            if (!d || (d.getMonth() + 1) !== mesNum || d.getFullYear() !== anioNum) return;
            totRecibidosMes++;

            const arr = Array.isArray(h.venta_perdida_array) ? h.venta_perdida_array : [];
            if (!arr.length) return;

            const seg = h.seguimiento_vp || {};
            const estatus = String(seg.estatus || (Array.isArray(seg.notas) && seg.notas.length ? 'EN_SEGUIMIENTO' : 'SIN_CONTACTO')).toUpperCase();
            const notas = Array.isArray(seg.notas) ? seg.notas : [];
            const dias = Math.max(0, Math.floor((hoyMs - d.getTime()) / 86400000));
            const tieneSinStock = arr.some(p => {
                const txt = typeof p === 'string' ? p : `${p.motivo || ''} ${p.disponibilidad || ''} ${p.estatus || ''}`;
                return /SIN\s*STOCK|SIN\s*EXIST|NO\s*HAY|BACK\s*ORDER|PDC/i.test(txt);
            });

            registros.push({
                key: k,
                folio: h.Folio || k,
                fecha: M.formatDMY(d),
                fechaTs: d.getTime(),
                dias,
                asesor: M.normAsesor(h.Asesor || h.asesor),
                cliente: h.Cliente || h.cliente || 'Cliente',
                vehiculo: M.modeloCorto(h.Vehiculo || h.vehiculo),
                placas: h.Placas || h.placas || 'S/P',
                estatus,
                tieneSinStock,
                piezas: arr,
                notas
            });
        });

        registros.sort((a, b) => b.fechaTs - a.fechaTs);

        let totPiezas = 0, sinStockPz = 0, recup = 0, enSeg = 0, sinCont = 0, rezag3d = 0;
        const porAs = {}, motivosMap = {}, modelosMap = {};

        registros.forEach(r => {
            if (r.estatus === 'RECUPERADA') recup++;
            else if (r.estatus === 'SIN_CONTACTO') { sinCont++; if (r.dias >= 3) rezag3d++; }
            else enSeg++;

            if (!porAs[r.asesor]) porAs[r.asesor] = { nom: r.asesor, vp: 0, sinCont: 0, recup: 0, sinStock: 0 };
            porAs[r.asesor].vp++;
            if (r.estatus === 'SIN_CONTACTO') porAs[r.asesor].sinCont++;
            if (r.estatus === 'RECUPERADA') porAs[r.asesor].recup++;
            if (r.tieneSinStock) porAs[r.asesor].sinStock++;

            modelosMap[r.vehiculo] = (modelosMap[r.vehiculo] || 0) + 1;

            r.piezas.forEach(p => {
                totPiezas++;
                const mot = typeof p === 'string' ? p : (p.motivo || p.razon || 'Sin motivo');
                const mKey = String(mot).trim() || 'Sin motivo';
                motivosMap[mKey] = (motivosMap[mKey] || 0) + 1;
                if (/SIN\s*STOCK|SIN\s*EXIST|NO\s*HAY|BACK\s*ORDER|PDC/i.test(mKey)) sinStockPz++;
            });
        });

        const totOrd = registros.length;
        const pctInc = totRecibidosMes > 0 ? (totOrd / totRecibidosMes) * 100 : 0;
        const pctRecup = totOrd > 0 ? (recup / totOrd) * 100 : 0;
        const pctStock = totPiezas > 0 ? (sinStockPz / totPiezas) * 100 : 0;

        M.setTxt('mVpOrdenes', String(totOrd));
        M.setTxt('mVpIncSub', `${pctInc.toFixed(1)}% incid. · ${totPiezas} pz`);
        M.setTxt('mVpRecup', `${pctRecup.toFixed(0)}%`);
        M.setTxt('mVpRecupSub', `${recup} recup. · ${enSeg} seg.`);
        M.setTxt('mVpSinCont', String(sinCont));
        M.setTxt('mVpRezagSub', `${rezag3d} rezagadas (+3d)`);
        M.setTxt('mVpSinStock', `${pctStock.toFixed(0)}%`);
        M.setTxt('mVpSinStockSub', `${sinStockPz} de ${totPiezas} piezas`);

        const asEl = M.$('mVpAsesoresList');
        if (asEl) {
            const arr = Object.values(porAs).sort((a, b) => b.vp - a.vp);
            asEl.innerHTML = arr.length ? arr.map(a => `
                <div class="div-row">
                    <div class="div-row-top"><span>${M.esc(a.nom)}</span><span>${a.vp} VP</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span class="txt-err">Sin cont: ${a.sinCont}</span><span class="txt-ok">Recup: ${a.recup}</span><span>Sin stock: ${a.sinStock}</span></div>
                </div>
            `).join('') : `<div class="empty-state">Sin ventas perdidas en ${M.state.mes}/${M.state.anio}.</div>`;
        }

        const motEl = M.$('mVpMotivosList');
        if (motEl) {
            const arr = Object.entries(motivosMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
            motEl.innerHTML = arr.length ? arr.map(([m, c]) => `<div class="div-row"><div class="div-row-top"><span>${M.esc(m.slice(0, 38))}</span><span class="txt-err">${c}</span></div></div>`).join('') : `<div class="empty-state">Sin motivos registrados.</div>`;
        }

        const modEl = M.$('mVpModelosList');
        if (modEl) {
            const arr = Object.entries(modelosMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
            modEl.innerHTML = arr.length ? arr.map(([m, c]) => `<div class="div-row"><div class="div-row-top"><span>${M.esc(m)}</span><span>${c} órd.</span></div></div>`).join('') : '';
        }

        // Lista filtrada
        const f = M.state.filtroVp;
        const filt = registros.filter(r => {
            if (f === 'SIN_CONTACTO') return r.estatus === 'SIN_CONTACTO';
            if (f === 'SIN_STOCK') return r.tieneSinStock;
            if (f === 'RECUPERADA') return r.estatus === 'RECUPERADA';
            return true;
        });

        M.setTxt('mVpDetalleCnt', String(filt.length));
        const detEl = M.$('mVpDetalleList');
        if (detEl) {
            if (!filt.length) {
                detEl.innerHTML = `<div class="empty-state">Sin órdenes en este filtro.</div>`;
            } else {
                detEl.innerHTML = filt.slice(0, 35).map((r, idx) => {
                    const sev = r.estatus === 'RECUPERADA' ? 'ok' : (r.estatus === 'SIN_CONTACTO' ? 'err' : 'warn');
                    const pTxt = r.piezas.map(p => typeof p === 'string' ? p : `${p.pieza || p.descripcion || 'Pieza'} (${p.motivo || 'Rechazo'})`).join(' · ');
                    return `<button type="button" class="unit-card ${sev}" data-vp-idx="${idx}">
                        <div class="unit-top"><span class="unit-title">${M.esc(r.cliente)}</span><span class="unit-tag ${sev}">${M.esc(r.estatus.replace('_', ' '))}</span></div>
                        <div class="unit-sub">${M.esc(r.vehiculo)} · ${M.esc(r.placas)} · ${M.esc(r.asesor)} · ${M.esc(r.fecha)}</div>
                        <div class="unit-desc">${M.esc(pTxt)}</div>
                    </button>`;
                }).join('');

                detEl.querySelectorAll('[data-vp-idx]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const r = filt[parseInt(btn.dataset.vpIdx, 10)];
                        if (!r) return;
                        const pList = r.piezas.map(p => typeof p === 'string' ? `• ${p}` : `• ${p.pieza || p.descripcion || 'Concepto'} — ${p.motivo || 'Sin motivo'}${p.monto ? ` (${M.fmtMoney.format(M.parseNum(p.monto))})` : ''}`).join('\n');
                        const bitTxt = r.notas.length ? r.notas.map(n => `• [${n.fecha || ''} ${n.hora || ''}] ${n.texto || n.nota || ''}`).join('\n') : 'Sin notas de seguimiento registradas.';
                        M.openSheet({
                            title: r.cliente,
                            sub: `${r.vehiculo} · ${r.placas} · Folio ${r.folio}`,
                            cells: [
                                { label: 'Asesor', value: r.asesor },
                                { label: 'Fecha', value: `${r.fecha} (${r.dias}d)` },
                                { label: 'Estatus', value: r.estatus.replace('_', ' ') },
                                { label: 'Piezas VP', value: String(r.piezas.length) }
                            ],
                            blocks: [
                                { label: 'Piezas y Motivos Rechazados', value: pList },
                                { label: 'Bitácora de Seguimiento', value: bitTxt }
                            ]
                        });
                    });
                });
            }
        }
    }
    // #endregion

    // #region 3. CITAS, RETENCIÓN Y SLEEPING OVER SEPARADO
    function calcularCitas(filtroTipo = 'todos') {
        const M = getM();
        const hoy = M.hoyDate();
        const hoyInt = M.dateToInt(hoy);
        const mesNum = parseInt(M.state.mes, 10), anioNum = parseInt(M.state.anio, 10);

        const mapaCat = new Map();
        Object.entries(M.state.kpiTallerRaw || {}).forEach(([ll, tr]) => {
            if (!tr) return;
            const fol = String(tr.Folio || String(ll).split('_')[0] || '').trim().toUpperCase();
            if (!fol) return;
            const cat = String(tr.categoria || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            const t = cat.includes('mantenimiento') ? 'mantenimiento' : (cat.includes('diagnostico') ? 'diagnostico' : (cat.includes('reparacion') ? 'reparacion' : ''));
            if (t && (!mapaCat.has(fol) || (mapaCat.get(fol) === 'mantenimiento' && t !== 'mantenimiento'))) mapaCat.set(fol, t);
        });

        let totalCitas = 0, recibidas = 0, mantRec = 0, diagCount = 0, repCount = 0, sinCitaCount = 0;
        let noShowTotal = 0, noShowReag = 0, noShowPerd = 0;
        const porDia = {};
        const weekdayStats = { 1: { tot: 0, ns: 0 }, 2: { tot: 0, ns: 0 }, 3: { tot: 0, ns: 0 }, 4: { tot: 0, ns: 0 }, 5: { tot: 0, ns: 0 }, 6: { tot: 0, ns: 0 } };
        const motivosMap = {};
        const sleepMant = [], sleepDr = [];

        Object.entries(M.state.citasRaw || {}).forEach(([k, c]) => {
            if (!c || typeof c !== 'object') return;
            const fObj = M.parseFecha(c.Fecha || c.fecha_cita || c.fecha, anioNum);
            if (!fObj || (fObj.getMonth() + 1) !== mesNum || fObj.getFullYear() !== anioNum) return;
            const fInt = M.dateToInt(fObj);
            if (fInt <= 0 || fInt > hoyInt) return;

            const folUp = String(c.Folio || c.folio || '').trim().toUpperCase();
            const cat = (folUp && mapaCat.has(folUp)) ? mapaCat.get(folUp) : M.clasificarServicioCita(c);
            if (filtroTipo === 'mantenimiento' && cat !== 'mantenimiento') return;
            if (filtroTipo === 'diagrep' && cat === 'mantenimiento') return;

            const ns = M.esNoShow(c);
            const rec = M.esRecibidoCita(c);

            if (!c.oculto && !ns && fInt < hoyInt) {
                const dias = Math.max(1, Math.round((hoy.getTime() - fObj.getTime()) / 86400000));
                const u = {
                    ...c,
                    cliente: c.Cliente || c.cliente || 'Sin cliente',
                    vehiculo: c.Vehiculo || c.vehiculo || '',
                    placas: c.Placas || c.placas || 'S/P',
                    asesor: M.normAsesor(c.Asesor || c.asesor),
                    servicio: c.Servicio || c.servicio || c.motivo || 'Sin descripción',
                    folio: c.Folio || c.folio || k,
                    _dias: dias,
                    _fechaFmt: M.formatDMY(fObj),
                    _cat: cat
                };
                if (cat === 'mantenimiento') sleepMant.push(u);
                else sleepDr.push(u);
            }

            if (rec) {
                if (cat === 'mantenimiento') mantRec++;
                else if (cat === 'diagnostico') diagCount++;
                else repCount++;
            }

            if (M.esSinCita(c)) { sinCitaCount++; return; }

            totalCitas++;
            const dk = M.formatISO(fObj);
            if (!porDia[dk]) porDia[dk] = { total: 0, ns: 0, label: `${String(fObj.getDate()).padStart(2, '0')}/${String(fObj.getMonth() + 1).padStart(2, '0')}` };
            porDia[dk].total++;
            const wd = fObj.getDay();
            if (weekdayStats[wd]) weekdayStats[wd].tot++;

            if (ns) {
                noShowTotal++; porDia[dk].ns++;
                if (weekdayStats[wd]) weekdayStats[wd].ns++;
                const reag = M.esReagendada(c);
                if (reag) noShowReag++; else noShowPerd++;
                const mot = String(c.motivo || c.motivo_noshow || 'No Especificado').trim() || 'No Especificado';
                const mk = mot.length > 42 ? mot.slice(0, 42) + '…' : mot;
                if (!motivosMap[mk]) motivosMap[mk] = { total: 0, reag: 0, perd: 0 };
                motivosMap[mk].total++;
                if (reag) motivosMap[mk].reag++; else motivosMap[mk].perd++;
            } else if (rec) {
                recibidas++;
            }
        });

        sleepMant.sort((a, b) => b._dias - a._dias);
        sleepDr.sort((a, b) => b._dias - a._dias);

        return {
            totalCitas, recibidas, pctRec: totalCitas > 0 ? (recibidas / totalCitas) * 100 : 0,
            mantRec, diagCount, repCount, sinCitaCount,
            noShowTotal, noShowPct: totalCitas > 0 ? (noShowTotal / totalCitas) * 100 : 0,
            noShowReag, noShowPerd, porDia, weekdayStats,
            motivos: Object.entries(motivosMap).sort((a, b) => b[1].total - a[1].total),
            sleepMant, sleepDr
        };
    }

    const SVG_CHAT_ICO = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;

    function calcularStatsCarrusel(lista) {
        const M = getM();
        let total = lista.length, asistieron = 0, noShow = 0, presupuesto = 0, jared = 0, eugenia = 0;
        lista.forEach(c => {
            if (M.esRecibidoCita(c)) asistieron++;
            else if (M.esNoShow(c)) noShow++;
            if (M.obtenerPresupuestoCita?.(c)?.tiene) presupuesto++;
            const adv = M.asesorLetra ? M.asesorLetra(c.Asesor || c.asesor) : { letra: '' };
            if (adv.letra === 'J') jared++;
            else if (adv.letra === 'E') eugenia++;
        });
        const pendientes = Math.max(0, total - asistieron - noShow);
        return { total, asistieron, pendientes, noShow, presupuesto, jared, eugenia };
    }

    function renderCompactRowHtml(opts) {
        const M = getM();
        const adv = M.asesorLetra ? M.asesorLetra(opts.asesor) : { letra: '—', cls: '' };
        const stChat = opts.stChat || { total: 0, noLeidos: 0 };
        const chatBadge = stChat.noLeidos > 0
            ? `<span class="cur-chat-dot">${stChat.noLeidos > 9 ? '9+' : stChat.noLeidos}</span>`
            : (stChat.total > 0 ? `<span class="cur-chat-dot muted">${stChat.total > 9 ? '9+' : stChat.total}</span>` : '');
        const presBadge = opts.tienePres ? `<span class="cur-pres" title="Con presupuesto">Pres.</span>` : '';
        return `<div class="compact-unit-row ${opts.sev}">
            <button type="button" class="cur-main" data-${opts.prefix}-idx="${opts.idx}">
                <span class="cur-name">${M.esc(opts.cliente || 'Cliente')}</span>
                <span class="cur-adv ${adv.cls}" title="${M.esc(adv.nombre || 'Asesor')}">${M.esc(adv.letra)}</span>
                ${presBadge}
                <span class="cur-tag ${opts.sev}">${M.esc(opts.tag)}</span>
            </button>
            <button type="button" class="cur-chat-btn ${stChat.noLeidos > 0 ? 'has-unread' : ''}" data-${opts.prefix}-chat="${opts.idx}" aria-label="Ver Estado e Hilo">
                ${SVG_CHAT_ICO}${chatBadge}
            </button>
        </div>`;
    }

    function renderSleepingList(containerId, list) {
        const M = getM();
        const cont = M.$(containerId);
        if (!cont) return;
        if (!list.length) {
            cont.innerHTML = `<div class="empty-state">Sin unidades de reparación o diagnóstico en taller.</div>`;
            return;
        }
        cont.innerHTML = list.map((u, idx) => {
            const sev = u._dias >= 5 ? 'err' : (u._dias >= 2 ? 'warn' : 'info');
            const uKey = M.construirUnidadKey ? M.construirUnidadKey(u) : '';
            const stChat = M.obtenerConteoConversacion ? M.obtenerConteoConversacion(uKey) : { total: 0, noLeidos: 0 };
            const pres = M.obtenerPresupuestoCita ? M.obtenerPresupuestoCita(u) : { tiene: false };
            return renderCompactRowHtml({
                prefix: 'sl',
                idx,
                sev,
                cliente: u.cliente,
                asesor: u.asesor,
                tag: `${u._dias}d`,
                tienePres: pres.tiene,
                stChat
            });
        }).join('');

        cont.querySelectorAll('[data-sl-chat]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const u = list[parseInt(btn.dataset.slChat, 10)];
                if (u) M.abrirChatUnidad?.(u);
            });
        });

        cont.querySelectorAll('[data-sl-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const u = list[parseInt(btn.dataset.slIdx, 10)];
                if (!u) return;
                const techNom = u.tecnico ? String(u.tecnico).charAt(0).toUpperCase() + String(u.tecnico).slice(1).toLowerCase() : 'Sin asignar';
                const minsNeto = Math.round(Number(u.tiempo_trabajado_ms || 0) / 60000);
                const bit = Array.isArray(u.bitacora_taller) ? u.bitacora_taller : [];
                const bitTxt = bit.length ? bit.slice().reverse().map(b => `${b.tipo === 'pausa' ? '[Pausa]' : (b.tipo === 'termino' ? '[Fin]' : '[Inicio]')} [${b.fecha || ''} ${b.hora || ''}] ${b.motivo ? b.motivo + ': ' : ''}${b.comentario || ''}`).join('\n') : (u.ultimo_comentario_tecnico || '');
                M.openSheet({
                    title: u.cliente,
                    sub: `Ingresó ${u._fechaFmt} · ${u._dias} ${u._dias === 1 ? 'día' : 'días'} en taller`,
                    cells: [
                        { label: 'Vehículo', value: u.vehiculo || '—' },
                        { label: 'Placas', value: u.placas || '—' },
                        { label: 'Técnico / Estado', value: `${techNom}${u.estado_taller === 'pausado' ? ` (Pausado: ${u.pausa_motivo || 'Sin motivo'})` : ''}` },
                        { label: 'Asesor / Neto', value: `${u.asesor}${minsNeto > 0 ? ` · ${minsNeto}m` : ''}` }
                    ],
                    blocks: [
                        { label: 'A qué llegó (Servicio)', value: u.servicio },
                        { label: 'Reporte y Bitácora Técnica', value: bitTxt },
                        { label: 'Comentarios Asesor / Seguimiento', value: u.comentarios || u.observaciones || u.comentario || '' }
                    ],
                    action: {
                        label: 'Ver Estado e Hilo de Unidad',
                        onClick: () => M.abrirChatUnidad?.(u)
                    }
                });
            });
        });
    }

    function renderCitas() {
        const M = getM();
        const cAll = calcularCitas('todos');
        const cMant = calcularCitas('mantenimiento');
        const cDr = calcularCitas('diagrep');
        M.setTxt('cntCitTodos', String(cAll.totalCitas));
        M.setTxt('cntCitMant', String(cMant.totalCitas));
        M.setTxt('cntCitDr', String(cDr.totalCitas));

        const c = M.state.filtroCitasTipo === 'mantenimiento' ? cMant : (M.state.filtroCitasTipo === 'diagrep' ? cDr : cAll);
        const r = M.calcularRentabilidad();
        const mantFact = obtenerTotalServiciosAsesores();
        const metaMant = Math.round(M.parseNum(r.retCfg.objMant));
        const recMant = cAll.mantRec;
        const pctMant = metaMant > 0 ? (recMant / metaMant) * 100 : 0;
        const faltMant = Math.max(0, metaMant - recMant);
        const idealPct = r.idealPct || 0;

        // Barra estilo asesores: Citas de Mantenimiento Recibidas vs Meta
        M.setTxt('citasMantRecMeta', `${recMant} / ${metaMant}`);
        M.setTxt('citasMantFaltTxt', faltMant > 0 ? `Faltan: ${faltMant}` : (metaMant > 0 ? 'Meta cumplida' : 'Sin meta'));
        M.setTxt('citasMantFactTxt', `Facturados: ${mantFact}`);
        M.setTxt('citasMantSinCitaTxt', `Sin cita: ${cAll.sinCitaCount}`);
        M.setTxt('citasMantIdealTxt', `Ideal: ${idealPct.toFixed(0)}%`);
        const mantBadge = M.$('citasMantMetaPct');
        if (mantBadge) {
            mantBadge.textContent = `${pctMant.toFixed(1)}%`;
            mantBadge.className = 'hero-badge ' + (pctMant >= idealPct ? '' : (pctMant >= idealPct * 0.8 ? 'warn' : 'err'));
        }
        if (M.$('citasMantMetaBar')) M.$('citasMantMetaBar').style.width = `${Math.min(100, Math.max(0, pctMant))}%`;
        if (M.$('citasMantIdealMarker')) M.$('citasMantIdealMarker').style.left = `${Math.min(98, Math.max(2, idealPct))}%`;

        const diasHab = Math.max(1, M.parseNum(r.retCfg.diasLV) + M.parseNum(r.retCfg.diasSab) * 0.5);
        const objDiario = Math.round(metaMant / diasHab);
        const hrsDisp = Math.round(M.parseNum(r.retCfg.tecnicos) * diasHab * 8);
        const ordNorm = Math.round(M.parseNum(M.state.snapshot?.ordenesMemoria?.['Normal']));

        M.setTxt('citasTotVal', String(c.totalCitas));
        M.setTxt('citasRecSub', `Recibidas: ${c.recibidas} (${c.pctRec.toFixed(0)}%)`);
        M.setTxt('citasNsVal', `${c.noShowPct.toFixed(1)}%`);
        M.setTxt('citasNsSub', `${c.noShowTotal} · Reag: ${c.noShowReag} · Perd: ${c.noShowPerd}`);
        M.setTxt('citasDrRecVal', `${c.diagCount} / ${c.repCount}`);
        M.setTxt('citasDiagRepBadge', `Diag: ${c.diagCount} · Rep: ${c.repCount}`);
        M.setTxt('citasCapVal', `${ordNorm} órd.`);
        M.setTxt('citasCapSub', `Obj/día: ${objDiario} · ${hrsDisp} hrs`);

        const wdNom = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb' };
        const wdGrid = M.$('citasWeekdayGrid');
        if (wdGrid) {
            wdGrid.innerHTML = [1, 2, 3, 4, 5, 6].map(d => {
                const st = c.weekdayStats[d];
                const pct = st.tot > 0 ? (st.ns / st.tot) * 100 : 0;
                const cls = pct >= 15 ? 'txt-err' : (pct >= 8 ? 'txt-warn' : 'txt-ok');
                return `<div class="wd-pill"><span>${wdNom[d]}</span><strong class="${cls}">${pct.toFixed(0)}%</strong></div>`;
            }).join('');
        }

        // Motivos de No Show siempre visible en tabla de datos
        M.setTxt('citasMotivosSub', `Total: ${c.noShowTotal} · Reag: ${c.noShowReag} · Perd: ${c.noShowPerd}`);
        const motCont = M.$('citasMotivosList');
        if (motCont) {
            if (!c.motivos.length) {
                motCont.innerHTML = `<div class="empty-state">Sin No Shows registrados en este filtro.</div>`;
            } else {
                const totNs = Math.max(1, c.noShowTotal);
                motCont.innerHTML = `
                    <div class="m-table-wrap">
                        <table class="m-data-table">
                            <thead>
                                <tr>
                                    <th>Motivo</th>
                                    <th class="num">Cant.</th>
                                    <th class="num">%</th>
                                    <th class="num">Reag.</th>
                                    <th class="num">Perd.</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${c.motivos.slice(0, 10).map(([m, info]) => {
                                    const pct = (info.total / totNs) * 100;
                                    return `<tr>
                                        <td class="main-col">${M.esc(m)}</td>
                                        <td class="num"><strong>${info.total}</strong></td>
                                        <td class="num">${pct.toFixed(0)}%</td>
                                        <td class="num txt-ok">${info.reag}</td>
                                        <td class="num txt-err">${info.perd}</td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td>Total</td>
                                    <td class="num">${c.noShowTotal}</td>
                                    <td class="num">100%</td>
                                    <td class="num txt-ok">${c.noShowReag}</td>
                                    <td class="num txt-err">${c.noShowPerd}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>`;
            }
        }
    }
    // #endregion

    // #region 4. PREPIKING EN VIVO (SOLO HOY Y PRÓXIMO DÍA LABORAL) Y NO SHOW MÓVIL
    function horaAMinutos(hStr) {
        const m = String(hStr || '').match(/(\d{1,2}):(\d{2})/);
        if (!m) return 9999;
        return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    }

    function obtenerEstadoRefPrepiking(c) {
        const raw = String(c?.refacciones_prepiking?.estatus || c?.estado_refacciones || c?.estatus_refacciones || '').toLowerCase().trim();
        if (raw.includes('rechaz')) return 'rechazada';
        if (raw.includes('confirm') || raw === 'ok') return 'ok';
        return 'pendiente';
    }

    function renderPrepiking() {
        const M = getM();
        const hoy = M.hoyDate();
        const hoyInt = M.dateToInt(hoy);
        const anioNum = parseInt(M.state.anio, 10);
        const inpBuscar = M.$('prepMobBuscar');
        const q = (inpBuscar?.value || '').trim().toLowerCase();
        M.$('prepMobBuscarClear')?.classList.toggle('oculto', !q);

        const modo = M.state.filtroPrep === 'manana' ? 'manana' : 'hoy';
        M.state.filtroPrep = modo;
        const modoRef = M.state.filtroPrepRef || 'all';

        // Buscar próxima fecha hábil con citas futuras
        const futuras = [];
        const all = Object.entries(M.state.citasRaw || {}).map(([k, c]) => {
            if (!c || !c.Fecha) return null;
            const d = M.parseFecha(c.Fecha, anioNum);
            const fInt = M.dateToInt(d);
            if (fInt > hoyInt) futuras.push(fInt);
            return { key: k, ...c, _d: d, _fInt: fInt, _refEstado: obtenerEstadoRefPrepiking(c) };
        }).filter(Boolean);

        const festivosDm = new Set(['01/01', '01/05', '16/09', '25/12']);
        const proxCal = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
        while (proxCal.getDay() === 0 || festivosDm.has(`${String(proxCal.getDate()).padStart(2, '0')}/${String(proxCal.getMonth() + 1).padStart(2, '0')}`)) {
            proxCal.setDate(proxCal.getDate() + 1);
        }
        const proxInt = futuras.length ? Math.min(...futuras) : M.dateToInt(proxCal);
        const proxDateObj = (() => {
            const y = Math.floor(proxInt / 10000);
            const m = Math.floor((proxInt % 10000) / 100) - 1;
            const d = proxInt % 100;
            return new Date(y, m, d);
        })();
        const diasCortos = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
        M.setTxt('lblPrepMan', `${diasCortos[proxDateObj.getDay()]} ${String(proxDateObj.getDate()).padStart(2, '0')}/${String(proxDateObj.getMonth() + 1).padStart(2, '0')}`);

        // Solo Hoy y Próximo día laboral
        const cHoy = all.filter(c => c._fInt === hoyInt);
        const cMan = all.filter(c => c._fInt === proxInt);
        M.setTxt('cntPrepHoy', String(cHoy.length));
        M.setTxt('cntPrepMan', String(cMan.length));

        const baseModo = (M.state.filtroPrepHistFecha)
            ? all.filter(c => {
                const iso = M.formatISO(c._d);
                return iso === M.state.filtroPrepHistFecha;
            })
            : (modo === 'manana' ? cMan : cHoy);

        // Contadores en vivo de Refacciones para el día activo
        M.setTxt('cntRefOk', String(baseModo.filter(c => c._refEstado === 'ok').length));
        M.setTxt('cntRefRech', String(baseModo.filter(c => c._refEstado === 'rechazada').length));
        M.setTxt('cntRefPend', String(baseModo.filter(c => c._refEstado === 'pendiente').length));

        const filt = baseModo.filter(c => {
            if (modoRef !== 'all' && c._refEstado !== modoRef) return false;
            if (q) {
                const hay = `${c.Cliente || ''} ${c.Placas || ''} ${c.Folio || ''} ${c.Asesor || ''} ${c.Vehiculo || ''} ${c.Servicio || ''} ${c.tecnico || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        }).sort((a, b) => horaAMinutos(a.Hora) - horaAMinutos(b.Hora));

        M.renderKpiMarquee?.('prepCitasMarquee', 'prepCitasMarqueeTrack', calcularStatsCarrusel(filt));

        const cont = M.$('mPrepLista');
        if (!cont) return;
        if (!filt.length) {
            cont.innerHTML = `<div class="empty-state">Sin citas para ${modo === 'hoy' ? 'hoy' : 'el próximo día laboral'} con este filtro.</div>`;
            return;
        }
        cont.innerHTML = filt.slice(0, 60).map((c, idx) => {
            const isNs = M.esNoShow(c), isRec = M.esRecibidoCita(c);
            const sev = isNs ? 'err' : (c._refEstado === 'rechazada' ? 'err' : (isRec ? 'ok' : 'info'));
            const tag = isNs ? 'NO SHOW' : (isRec ? 'ASISTIÓ' : (c.Hora || 'PEND.'));
            const uKey = M.construirUnidadKey ? M.construirUnidadKey(c) : '';
            const stChat = M.obtenerConteoConversacion ? M.obtenerConteoConversacion(uKey) : { total: 0, noLeidos: 0 };
            const pres = M.obtenerPresupuestoCita ? M.obtenerPresupuestoCita(c) : { tiene: false };
            return renderCompactRowHtml({
                prefix: 'prep',
                idx,
                sev,
                cliente: c.Cliente || 'Cliente',
                asesor: c.Asesor,
                tag,
                tienePres: pres.tiene,
                stChat
            });
        }).join('');

        cont.querySelectorAll('[data-prep-chat]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const c = filt[parseInt(btn.dataset.prepChat, 10)];
                if (c) M.abrirChatUnidad?.(c);
            });
        });

        cont.querySelectorAll('[data-prep-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = filt[parseInt(btn.dataset.prepIdx, 10)];
                if (c) abrirDetalleCitaPrepiking(c);
            });
        });
    }

    function renderNoShowMovil() {
        const M = getM();
        const mesNum = parseInt(M.state.mes, 10), anioNum = parseInt(M.state.anio, 10);
        const hoyInt = M.dateToInt(M.hoyDate());
        const inpBuscar = M.$('nsMobBuscar');
        const q = (inpBuscar?.value || '').trim().toLowerCase();
        M.$('nsMobBuscarClear')?.classList.toggle('oculto', !q);

        const cStats = calcularCitas('todos');
        const nsAll = Object.entries(M.state.citasRaw || {}).map(([k, c]) => {
            if (!c || !c.Fecha || !M.esNoShow(c)) return null;
            const d = M.parseFecha(c.Fecha || c.fecha_cita || c.fecha, anioNum);
            if (!d || (d.getMonth() + 1) !== mesNum || d.getFullYear() !== anioNum) return null;
            const fInt = M.dateToInt(d);
            if (fInt > hoyInt) return null;
            const reag = M.esReagendada(c);
            const motivo = String(c.motivoNoShow || c.motivo_no_show || c.motivo || 'Sin motivo registrado').trim();
            const fechaReag = String(c.fechaReagendo || c.fecha_reagendo || c.fecha_reprogramacion || '').trim();
            return {
                key: k,
                ...c,
                _d: d,
                _fInt: fInt,
                _fechaFmt: M.formatDMY(d),
                _reag: reag,
                _motivo: motivo,
                _fechaReag: fechaReag,
                _asesor: M.normAsesor(c.Asesor || c.asesor),
                _modelo: M.modeloCorto(c.Vehiculo || c.vehiculo)
            };
        }).filter(Boolean).sort((a, b) => (b._fInt - a._fInt) || (horaAMinutos(b.Hora) - horaAMinutos(a.Hora)));

        const reagCnt = nsAll.filter(x => x._reag).length;
        const perdCnt = nsAll.length - reagCnt;

        M.setTxt('nsMobTotal', String(nsAll.length));
        M.setTxt('nsMobPct', `${cStats.noShowPct.toFixed(1)}%`);
        M.setTxt('nsMobSplit', `${reagCnt} / ${perdCnt}`);

        const filtro = M.state.filtroNoShow || 'all';
        const filt = nsAll.filter(x => {
            if (filtro === 'reagendados' && !x._reag) return false;
            if (filtro === 'perdidos' && x._reag) return false;
            if (q) {
                const hay = `${x.Cliente || ''} ${x.Placas || ''} ${x.Folio || ''} ${x._asesor} ${x._modelo} ${x._motivo}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        const cont = M.$('mNsLista');
        if (!cont) return;
        if (!filt.length) {
            cont.innerHTML = `<div class="empty-state">Sin registros de No Show en este filtro.</div>`;
            return;
        }

        cont.innerHTML = filt.slice(0, 80).map((c, idx) => {
            const sev = c._reag ? 'ok' : 'err';
            const tag = c._reag ? 'REAGENDÓ' : 'PERDIDO';
            const asInfo = M.asesorLetra ? M.asesorLetra(c.Asesor || c.asesor) : { letra: '', cls: '' };
            return `<button type="button" class="unit-card ${sev}" data-ns-idx="${idx}">
                <div class="unit-top">
                    <span class="unit-title">${asInfo.letra ? `<span class="adv-dot ${asInfo.cls}" style="margin-right:6px;">${M.esc(asInfo.letra)}</span>` : ''}${M.esc(c.Cliente || 'Cliente')}</span>
                    <span class="unit-tag ${sev}">${tag}</span>
                </div>
                <div class="unit-sub">${M.esc(c._fechaFmt)}${c.Hora ? ` · ${M.esc(c.Hora)}` : ''} · ${M.esc(c._modelo)} · ${M.esc(c.Placas || 'S/P')}</div>
                <div class="ns-card-reason">Motivo: ${M.esc(c._motivo)}</div>
                <div class="ns-card-reag">
                    <span class="${c._reag ? 'txt-ok' : 'txt-err'}">${c._reag ? `✓ Reagendado${c._fechaReag ? `: ${M.esc(c._fechaReag)}` : ''}` : 'Sin reagendar'}</span>
                    <span style="color:var(--ink-muted); font-weight:600;">${M.esc(c._asesor)}</span>
                </div>
            </button>`;
        }).join('');

        cont.querySelectorAll('[data-ns-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = filt[parseInt(btn.dataset.nsIdx, 10)];
                if (!c) return;
                M.openSheet({
                    title: c.Cliente || 'No Show',
                    sub: `Cita ${c._fechaFmt} ${c.Hora || ''} · Folio ${c.Folio || c.key}`,
                    cells: [
                        { label: 'Asesor', value: c._asesor },
                        { label: 'Vehículo / Placas', value: `${c.Vehiculo || c._modelo} · ${c.Placas || 'S/P'}` },
                        { label: '¿Reagendó?', value: c._reag ? 'Sí' : 'No (Perdido)' },
                        { label: 'Fecha Reagendo', value: c._fechaReag || '—' }
                    ],
                    blocks: [
                        { label: 'Motivo NO SHOW', value: c._motivo },
                        { label: 'Servicio Solicitado', value: c.Servicio || '—' },
                        { label: 'Registro / Comentarios', value: [c.fechaHoraNoShow, c.comentarios || c.observaciones].filter(Boolean).join(' · ') }
                    ]
                });
            });
        });
    }

    function abrirDetalleCitaPrepiking(c) {
        const M = getM();
        const refObj = c.refacciones_prepiking || {};
        const refEst = c._refEstado || obtenerEstadoRefPrepiking(c);
        const refLabel = refEst === 'ok' ? 'Confirmada' : (refEst === 'rechazada' ? 'Rechazada' : 'Pendiente');
        const refDet = [refObj.motivo, refObj.comentario].filter(Boolean).join(' · ');
        const pres = M.obtenerPresupuestoCita ? M.obtenerPresupuestoCita(c) : { tiene: false, total: null };
        const presTxt = pres.tiene ? (pres.total ? `Sí (${M.fmtMoney.format(pres.total)})` : 'Sí') : 'No';
        M.openSheet({
            title: c.Cliente || 'Cita del Día',
            sub: `${c.Fecha || ''} ${c.Hora || ''} · Folio ${c.Folio || c.key}`,
            cells: [
                { label: 'Vehículo', value: c.Vehiculo || '—' },
                { label: 'Placas / VIN', value: `${c.Placas || 'S/P'} ${c.VIN || c.Serie ? '· ' + (c.VIN || c.Serie) : ''}` },
                { label: 'Asesor', value: M.normAsesor(c.Asesor) },
                { label: 'Refacciones / Presup.', value: `${refLabel} · Presup: ${presTxt}` }
            ],
            blocks: [
                { label: 'Servicio', value: c.Servicio || '—' },
                { label: 'Detalle Refacciones', value: refDet },
                { label: 'Motivo / Comentarios', value: c.motivo || c.comentarios || c.observaciones || '' }
            ],
            action: {
                label: 'Ver Estado e Hilo de Unidad',
                onClick: () => M.abrirChatUnidad?.(c)
            }
        });
    }

    function renderCitasHoyInicio() {
        const M = getM();
        const cont = M.$('homeCitasHoyList');
        if (!cont) return;

        const hoy = M.hoyDate();
        const hoyInt = M.dateToInt(hoy);
        const anioNum = parseInt(M.state.anio, 10);

        const cHoy = Object.entries(M.state.citasRaw || {}).map(([k, c]) => {
            if (!c || !c.Fecha) return null;
            const d = M.parseFecha(c.Fecha, anioNum);
            const fInt = M.dateToInt(d);
            if (fInt !== hoyInt) return null;
            return { key: k, ...c, _d: d, _fInt: fInt, _refEstado: obtenerEstadoRefPrepiking(c) };
        }).filter(Boolean).sort((a, b) => horaAMinutos(a.Hora) - horaAMinutos(b.Hora));

        M.setTxt('homeCitasHoyCount', String(cHoy.length));
        const statsHoy = calcularStatsCarrusel(cHoy);
        M.renderKpiMarquee?.('homeCitasMarquee', 'homeCitasMarqueeTrack', statsHoy);

        const nAsist = cHoy.filter(c => M.esRecibidoCita(c)).length;
        const nNs = cHoy.filter(c => M.esNoShow(c)).length;
        const nPend = Math.max(0, cHoy.length - nAsist - nNs);
        const miniTxt = cHoy.length
            ? `Rec: ${nAsist} · Pend: ${nPend}${nNs > 0 ? ` · NS: ${nNs}` : ''} · Toca para ver`
            : 'Sin citas programadas hoy';
        M.setTxt('homeCitasHoyMiniSub', miniTxt);

        if (!cHoy.length) {
            cont.innerHTML = `<div class="empty-state">Sin citas programadas para hoy.</div>`;
            return;
        }

        cont.innerHTML = cHoy.map((c, idx) => {
            const isNs = M.esNoShow(c), isRec = M.esRecibidoCita(c);
            const sev = isNs ? 'err' : (c._refEstado === 'rechazada' ? 'err' : (isRec ? 'ok' : 'info'));
            const tag = isNs ? 'NO SHOW' : (isRec ? 'ASISTIÓ' : (c.Hora || 'PEND.'));
            const uKey = M.construirUnidadKey ? M.construirUnidadKey(c) : '';
            const stChat = M.obtenerConteoConversacion ? M.obtenerConteoConversacion(uKey) : { total: 0, noLeidos: 0 };
            const pres = M.obtenerPresupuestoCita ? M.obtenerPresupuestoCita(c) : { tiene: false };
            return renderCompactRowHtml({
                prefix: 'hc',
                idx,
                sev,
                cliente: c.Cliente || 'Cliente',
                asesor: c.Asesor,
                tag,
                tienePres: pres.tiene,
                stChat
            });
        }).join('');

        cont.querySelectorAll('[data-hc-chat]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const c = cHoy[parseInt(btn.dataset.hcChat, 10)];
                if (c) M.abrirChatUnidad?.(c);
            });
        });

        cont.querySelectorAll('[data-hc-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const c = cHoy[parseInt(btn.dataset.hcIdx, 10)];
                if (c) abrirDetalleCitaPrepiking(c);
            });
        });
    }
    // #endregion

    // #region 5. AUDITORÍA CITAS (SOLO RESUMEN DEL DÍA · FIRESTORE CRM)
    function cargarAuditoria(forzarFecha = null) {
        const M = getM();
        if (!M.fb.fsCRM) return;
        const fecha = typeof forzarFecha === 'string' && forzarFecha ? forzarFecha : (M.$('mAudFecha')?.value || M.formatISO(M.hoyDate()));
        M.state.auditoriaFecha = fecha;
        if (M.$('mAudFecha')) M.$('mAudFecha').value = fecha;

        M.fb.fsCRM.collection('auditoria_citas').doc(fecha).get().then(snap => {
            M.state.auditoriaDoc = snap.exists ? snap.data() : null;
            renderAuditoriaDia();
        }).catch(() => {});
    }

    function renderAuditoriaDia() {
        const M = getM();
        const d = M.state.auditoriaDoc;
        if (!d) {
            M.setTxt('mAudMeta', '0 / 0'); M.setTxt('mAudMetaPct', 'Sin actividad');
            M.setTxt('mAudGest', '0'); M.setTxt('mAudJornada', '--:-- a --:--');
            M.setTxt('mAudCitas', '0'); M.setTxt('mAudSegPerd', 'Seg:0 · Perd:0');
            M.setTxt('mAudAlertas', '0'); M.setTxt('mAudHueco', 'Hueco máx: --');
            if (M.$('mAudAlertasList')) M.$('mAudAlertasList').innerHTML = `<div class="empty-state">Sin actividad registrada el ${M.esc(M.state.auditoriaFecha)}.</div>`;
            return;
        }
        const meta = Array.isArray(d.meta_ids) ? d.meta_ids.length : 0;
        const cont = Array.isArray(d.contactados_meta_ids) ? d.contactados_meta_ids.length : 0;
        const pct = meta > 0 ? `${Math.round((cont / meta) * 100)}% cumplimiento` : 'Sin meta';
        const alertas = Array.isArray(d.alertas) ? d.alertas : [];
        const eventos = Array.isArray(d.eventos) ? d.eventos : [];
        const firstH = eventos[0]?.hora || '--:--';
        const lastH = eventos[eventos.length - 1]?.hora || '--:--';

        // Hueco máximo en minutos
        let huecoMax = 0;
        for (let i = 1; i < eventos.length; i++) {
            const diff = Math.round(((eventos[i].ts || 0) - (eventos[i - 1].ts || 0)) / 60000);
            if (diff > huecoMax && diff < 600) huecoMax = diff;
        }

        M.setTxt('mAudMeta', `${cont} / ${meta}`);
        M.setTxt('mAudMetaPct', pct);
        M.setTxt('mAudGest', String(M.parseNum(d.total_gestiones) || eventos.length));
        M.setTxt('mAudJornada', `${firstH} a ${lastH}`);
        M.setTxt('mAudCitas', String(M.parseNum(d.citas_agendadas)));
        M.setTxt('mAudSegPerd', `Seg:${M.parseNum(d.seguimientos)} · Perd:${M.parseNum(d.perdidos)}`);
        M.setTxt('mAudAlertas', String(alertas.length));
        M.setTxt('mAudHueco', huecoMax > 0 ? `Hueco máx: ${huecoMax} min` : 'Hueco máx: --');

        const alCont = M.$('mAudAlertasList');
        if (alCont) {
            alCont.innerHTML = alertas.length ? alertas.slice(0, 20).map(a => `
                <div class="div-row" style="border-left:3px solid var(--err);">
                    <div class="div-row-top"><span class="txt-err">${M.esc(a.tipo || a.codigo || 'ALERTA')}</span><span>${M.esc(a.hora || '')}</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span>${M.esc(a.detalle || a.mensaje || a.cliente || 'Bandera roja detectada')}</span></div>
                </div>
            `).join('') : `<div class="empty-state">Sin banderas rojas este día.</div>`;
        }
    }

    // #region 6. REGISTRO INMEDIATO EN MKPI Y EVENTOS
    if (window.MKPI) {
        window.MKPI.obtenerAlcanceAsesores = obtenerAlcanceAsesores;
        window.MKPI.obtenerTotalServiciosAsesores = obtenerTotalServiciosAsesores;
        window.MKPI.renderAsesores = renderAsesores;
        window.MKPI.renderVentasPerdidas = renderVentasPerdidas;
        window.MKPI.calcularCitas = calcularCitas;
        window.MKPI.renderSleepingList = renderSleepingList;
        window.MKPI.renderCitas = renderCitas;
        window.MKPI.renderPrepiking = renderPrepiking;
        window.MKPI.renderNoShowMovil = renderNoShowMovil;
        window.MKPI.renderCitasHoyInicio = renderCitasHoyInicio;
        window.MKPI.cargarAuditoria = cargarAuditoria;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const M = getM();
        if (!M) return;

        document.querySelectorAll('#citasFiltroTipo .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#citasFiltroTipo .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroCitasTipo = ch.dataset.tipo; renderCitas();
        }));

        document.querySelectorAll('#prepMobFiltro .prep-card-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            M.state.filtroPrepHistFecha = '';
            if (M.$('prepMobHistFecha')) M.$('prepMobHistFecha').value = '';
            document.querySelectorAll('#prepMobFiltro .prep-card-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroPrep = ch.dataset.prepf; renderPrepiking();
        }));

        document.querySelectorAll('#prepRefFiltro .ref-pill').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#prepRefFiltro .ref-pill').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroPrepRef = ch.dataset.reff; renderPrepiking();
        }));

        M.$('prepMobBuscar')?.addEventListener('input', renderPrepiking);
        M.$('btnPrepMobHistBuscar')?.addEventListener('click', () => {
            M.state.filtroPrepHistFecha = M.$('prepMobHistFecha')?.value || '';
            renderPrepiking();
        });
        M.$('btnPrepMobHistLimpiar')?.addEventListener('click', () => {
            M.state.filtroPrepHistFecha = '';
            if (M.$('prepMobHistFecha')) M.$('prepMobHistFecha').value = '';
            renderPrepiking();
        });
        M.$('prepMobBuscarClear')?.addEventListener('click', () => {
            const inp = M.$('prepMobBuscar');
            if (inp) { inp.value = ''; inp.focus(); }
            renderPrepiking();
        });

        document.querySelectorAll('#nsMobFiltro .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#nsMobFiltro .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroNoShow = ch.dataset.nsf || 'all'; renderNoShowMovil();
        }));
        M.$('nsMobBuscar')?.addEventListener('input', renderNoShowMovil);
        M.$('nsMobBuscarClear')?.addEventListener('click', () => {
            const inp = M.$('nsMobBuscar');
            if (inp) { inp.value = ''; inp.focus(); }
            renderNoShowMovil();
        });

        document.querySelectorAll('#vpMobFiltro .ref-pill').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#vpMobFiltro .ref-pill').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroVp = ch.dataset.vpf; renderVentasPerdidas();
        }));

        M.$('mAudFecha')?.addEventListener('change', () => cargarAuditoria(M.$('mAudFecha').value));
        M.$('btnMobAudHoy')?.addEventListener('click', () => cargarAuditoria(M.formatISO(M.hoyDate())));
        M.$('btnMobAudReload')?.addEventListener('click', () => cargarAuditoria());

        const colWrap = M.$('homeCitasCollapse');
        const colBtn = M.$('btnToggleCitasHoy');
        const toggleCitasHoy = () => {
            if (!colWrap || !colBtn) return;
            M.haptic?.(8);
            const minimizado = colWrap.classList.toggle('minimizado');
            colBtn.setAttribute('aria-expanded', String(!minimizado));
        };
        colBtn?.addEventListener('click', (e) => {
            if (e.target.closest('#btnIrPrepikingDesdeCitas')) return;
            toggleCitasHoy();
        });
        colBtn?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleCitasHoy();
            }
        });
        M.$('btnIrPrepikingDesdeCitas')?.addEventListener('click', (e) => e.stopPropagation());
    });
    // #endregion
})();
