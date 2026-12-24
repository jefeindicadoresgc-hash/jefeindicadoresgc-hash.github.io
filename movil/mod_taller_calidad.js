(() => {
    'use strict';

    const getM = () => window.MKPI;
    const idsAtendiendo = new Set();

    // #region 1. TALLER: EN VIVO, ÓRDENES AL DÍA, DESTAJO (VIE-JUE) Y ANÁLISIS DE TIEMPOS
    function calcularTallerVivo() {
        const M = getM();
        const hoyInt = M.dateToInt(M.hoyDate());
        const anioNum = parseInt(M.state.anio, 10);
        let enBahia = 0, enEspera = 0, finHoy = 0, adicActivos = 0, pausados = 0;
        const activos = [];

        Object.entries(M.state.citasRaw || {}).forEach(([k, c]) => {
            if (!c || c.oculto === true || M.esNoShow(c)) return;
            const fObj = M.parseFecha(c.Fecha || c.fecha_cita || c.fecha, anioNum);
            const fInt = M.dateToInt(fObj);
            if (fInt > hoyInt) return;

            const cliente = c.Cliente || c.cliente || 'Cliente';
            const veh = c.Vehiculo || c.vehiculo || '';
            const placas = c.Placas || c.placas || '—';
            const asesor = M.normAsesor(c.Asesor || c.asesor);
            const servicio = c.Servicio || c.servicio || 'Servicio';
            const estT = String(c.estado_taller || c.estatus_taller || '').toUpperCase();
            const tieneInicio = Boolean(c.hora_confirmacion || c.hora_asignacion || c.tecnico);
            const tieneFin = Boolean(c.hora_termino || estT.includes('TERMIN') || estT.includes('LISTO'));

            if (tieneFin) { if (fInt === hoyInt) finHoy++; }
            else if (estT === 'PAUSADO') {
                enBahia++; pausados++;
                activos.push({ tipo: 'pausado', titulo: cliente, vehiculo: M.modeloCorto(veh), placas, tecnico: `${c.tecnico || 'Técnico'} · ⏸ ${c.pausa_motivo || 'Pausado'}`, asesor, servicio: c.ultimo_comentario_tecnico ? `🎙️ ${c.ultimo_comentario_tecnico}` : servicio, hora: c.pausa_hora || c.Hora || '—', raw: c });
            } else if (tieneInicio || estT === 'CONFIRMADO' || estT.includes('PROCESO')) {
                enBahia++;
                activos.push({ tipo: 'bahia', titulo: cliente, vehiculo: M.modeloCorto(veh), placas, tecnico: c.tecnico || 'En bahía', asesor, servicio: c.ultimo_comentario_tecnico ? `🎙️ ${c.ultimo_comentario_tecnico}` : servicio, hora: c.hora_confirmacion || c.hora_asignacion || c.Hora || '—', raw: c });
            } else if (fInt === hoyInt && M.esRecibidoCita(c)) {
                enEspera++;
                activos.push({ tipo: 'espera', titulo: cliente, vehiculo: M.modeloCorto(veh), placas, tecnico: 'En espera', asesor, servicio, hora: c.hora_llegada || c.Hora || '—', raw: c });
            }
        });

        Object.entries(M.state.adicionalesTallerRaw || {}).forEach(([k, a]) => {
            if (!a || a.oculto === true) return;
            const est = String(a.estado_taller || a.estado || '').toUpperCase();
            if (est === 'TERMINADO' || est === 'FINALIZADO' || a.hora_termino) return;
            adicActivos++;
            activos.unshift({ tipo: 'adicional', titulo: `⚡ ${a.Cliente || a.cliente || 'Adicional'}`, vehiculo: M.modeloCorto(a.Vehiculo || a.vehiculo), placas: a.Placas || a.placas || '—', tecnico: a.tecnico || 'Pendiente técnico', asesor: M.normAsesor(a.Asesor || a.asesor), servicio: a.descripcion || a.Servicio || 'Trabajo adicional', hora: a.hora_creacion || '—', raw: a });
        });

        const secciones = {
            N: { titulo: 'NORMALES', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            A: { titulo: 'SINIESTROS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            G: { titulo: 'GARANTÍAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            S: { titulo: 'SEMINUEVOS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            V: { titulo: 'VENTAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            I: { titulo: 'INTERNAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 }
        };
        const ordGlobal = { tot: 0, dinero: 0, ok: 0, warn: 0, err: 0, bo: 0 };

        (M.state.ordenesExcel || []).forEach(f => {
            if (!f) return;
            const ord = String(f['Orden'] || '').trim().toUpperCase();
            const sec = secciones[ord.charAt(0)];
            if (ord.length <= 1 || !sec) return;
            const nota = M.state.notasOrdenes[ord] || {};
            const estF = String(nota.comentario || '').trim().toUpperCase();
            const dias = M.parseNum(f['Dias']);
            const imp = M.parseNum(f['Importe  S/iva '] ?? f['Importe S/iva'] ?? 0);
            sec.ord++; sec.tot += imp; ordGlobal.tot++; ordGlobal.dinero += imp;
            if (estF === 'BO') { sec.bo++; ordGlobal.bo++; }
            else if (dias >= 30) { sec.err++; ordGlobal.err++; }
            else if (dias >= 15) { sec.warn++; ordGlobal.warn++; }
            else { sec.ok++; ordGlobal.ok++; }
        });

        return { enBahia, enEspera, finHoy, adicActivos, pausados, activos, secciones, ordGlobal };
    }

    function obtenerRangoCorteTaller(modo) {
        const M = getM();
        const mesNum = parseInt(M.state.mes, 10) - 1, anioNum = parseInt(M.state.anio, 10);
        if (modo === 'mes') {
            return {
                ini: new Date(anioNum, mesNum, 1),
                fin: new Date(anioNum, mesNum + 1, 0, 23, 59, 59, 999),
                label: `Mes completo (${M.state.mes}/${M.state.anio})`
            };
        }
        const h = M.hoyDate();
        const dow = h.getDay(); // 0=Dom..5=Vie,6=Sab
        const diffVie = (dow >= 5) ? (dow - 5) : (dow + 2);
        const vieAct = new Date(h.getFullYear(), h.getMonth(), h.getDate() - diffVie);
        const offset = modo === 'anterior' ? -7 : 0;
        const ini = new Date(vieAct.getFullYear(), vieAct.getMonth(), vieAct.getDate() + offset);
        const fin = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 6, 23, 59, 59, 999);
        return { ini, fin, label: `Corte Vie ${M.formatDMY(ini).slice(0, 5)} – Jue ${M.formatDMY(fin).slice(0, 5)}` };
    }

    function calcularDestajoYTiempos() {
        const M = getM();
        const rango = obtenerRangoCorteTaller(M.state.filtroTallerCorte);
        const normFac = f => String(f || '').trim().toUpperCase().replace(/\D/g, '').replace(/^0+/, '') || String(f || '').trim().toUpperCase();
        const normPl = p => { const s = String(p || '').replace(/[^A-Z0-9]/gi, '').toUpperCase(); return s.length >= 5 && s !== 'SINPLACAS' ? s : ''; };

        // Índice de Órdenes Facturadas por VIN y Placa
        const ordPorVin = new Map(), ordPorPl = new Map();
        Object.values(M.state.ordenesFactRaw || {}).forEach(mesObj => {
            Object.values(mesObj?.ordenes || {}).forEach(o => {
                if (!o) return;
                const d = M.parseFecha(o.fecha);
                const it = { ...o, _d: d };
                const v = String(o.vin || '').trim().toUpperCase();
                if (v.length >= 8) { if (!ordPorVin.has(v)) ordPorVin.set(v, []); ordPorVin.get(v).push(it); }
                const pl = normPl(o.placas);
                if (pl) { if (!ordPorPl.has(pl)) ordPorPl.set(pl, []); ordPorPl.get(pl).push(it); }
            });
        });

        const matchOrden = (vin, pl, dFin) => {
            const cands = (vin && ordPorVin.get(vin)) || (pl && ordPorPl.get(pl)) || [];
            if (!cands.length) return null;
            if (!dFin) return cands[cands.length - 1];
            let best = null, bestDiff = Infinity;
            cands.forEach(o => {
                if (!o._d) return;
                const diff = (o._d.getTime() - dFin.getTime()) / 86400000;
                if (diff >= -3 && diff <= 45 && Math.abs(diff) < bestDiff) { bestDiff = Math.abs(diff); best = o; }
            });
            return best;
        };

        const lista = [];
        const tecMap = {};
        let mant = 0, rep = 0, diag = 0, destajoTot = 0, factMantCnt = 0;

        Object.entries(M.state.kpiTallerRaw || {}).forEach(([k, t]) => {
            if (!t || typeof t !== 'object') return;
            const dFin = M.parseFecha(t.ts_termino || t.fecha_termino || t.Fecha || t.fecha);
            if (!dFin || dFin < rango.ini || dFin > rango.fin) return;

            const tecRaw = String(t.tecnico || 'Sin asignar').trim();
            const tec = tecRaw.charAt(0).toUpperCase() + tecRaw.slice(1).toLowerCase();
            const cat = M.clasificarServicioCita(t);
            const esMant = cat === 'mantenimiento';
            if (esMant) mant++; else if (cat === 'diagnostico') diag++; else rep++;

            // Duración neta (priorizar tiempo_trabajado_ms si existe, si no ts_termino - ts_confirmacion)
            let mins = Math.round(Number(t.tiempo_trabajado_ms || 0) / 60000);
            if (mins <= 0) {
                const t0 = Number(t.ts_confirmacion || t.ts_asignacion || 0), t1 = Number(t.ts_termino || 0);
                if (t0 > 0 && t1 > t0) { const m = Math.round((t1 - t0) / 60000); if (m >= 1 && m <= 600) mins = m; }
            }

            const vin = String(t.VIN || t.vin || '').trim().toUpperCase();
            const pl = normPl(t.Placas || t.placas);
            const ord = matchOrden(vin, pl, dFin);
            let costoMo = 0, factMant = false;
            if (ord && esMant) {
                factMant = true; factMantCnt++;
                const sab = M.state.costosMoMap.get(normFac(ord.factura));
                if (sab) { costoMo = sab.total || 0; destajoTot += costoMo; }
            }

            // Servicio km para matriz tiempos
            const combo = `${t.Servicio || t.servicio || ''} ${t.categoria || ''}`.toUpperCase();
            const mKm = combo.match(/\b(\d{2,3})[,\.\s]*000\b/);
            const servKm = mKm ? (parseInt(mKm[1], 10) >= 100 ? 'Mant. 100k+' : `Mant. ${mKm[1]}k`) : (esMant ? 'Mant. Otro' : (cat === 'diagnostico' ? 'Diagnóstico' : 'Reparación'));

            if (!tecMap[tec]) tecMap[tec] = { tec, tot: 0, mant: 0, rep: 0, diag: 0, destajo: 0, factMant: 0, minsAll: [], minsMant: [], minsRep: [], minsDiag: [] };
            tecMap[tec].tot++;
            if (esMant) tecMap[tec].mant++; else if (cat === 'diagnostico') tecMap[tec].diag++; else tecMap[tec].rep++;
            if (factMant) { tecMap[tec].factMant++; tecMap[tec].destajo += costoMo; }
            if (mins > 0) {
                tecMap[tec].minsAll.push(mins);
                if (esMant) tecMap[tec].minsMant.push(mins);
                else if (cat === 'diagnostico') tecMap[tec].minsDiag.push(mins);
                else tecMap[tec].minsRep.push(mins);
            }

            lista.push({
                folio: t.Folio || k.split('_')[0],
                fecha: M.formatDMY(dFin),
                ts: dFin.getTime(),
                tec, cat, esMant, servKm,
                modelo: M.modeloCorto(t.Vehiculo || t.vehiculo),
                placas: t.Placas || t.placas || 'S/P',
                cliente: t.Cliente || t.cliente || 'Cliente',
                servicio: t.Servicio || t.servicio || '—',
                mins, factMant, costoMo,
                orden: ord?.orden || '',
                comentario: t.ultimo_comentario_tecnico || '',
                bitacora: Array.isArray(t.bitacora_taller) ? t.bitacora_taller : []
            });
        });

        lista.sort((a, b) => b.ts - a.ts);
        return { rango, lista, tecnicos: Object.values(tecMap).sort((a, b) => b.tot - a.tot), mant, rep, diag, destajoTot, factMantCnt };
    }

    function fmtMin(m) {
        if (!m || m <= 0) return '—';
        const r = Math.round(m);
        return r < 60 ? `${r}m` : `${Math.floor(r / 60)}h ${r % 60}m`;
    }

    function renderTaller() {
        const M = getM();
        const vivo = calcularTallerVivo();

        // 4A. En Vivo
        M.setTxt('tallerEnBahia', String(vivo.enBahia + vivo.adicActivos));
        M.setTxt('tallerAdicSub', `Adic: ${vivo.adicActivos} · Pausados: ${vivo.pausados}`);
        M.setTxt('tallerEspera', String(vivo.enEspera));
        M.setTxt('tallerFinHoySub', `Finalizados hoy: ${vivo.finHoy}`);
        M.setTxt('tallerActivosCount', String(vivo.activos.length));

        const actEl = M.$('tallerActivosList');
        if (actEl) {
            actEl.innerHTML = vivo.activos.length ? vivo.activos.slice(0, 25).map((it, idx) => {
                const sev = it.tipo === 'adicional' ? 'err' : (it.tipo === 'pausado' ? 'warn' : (it.tipo === 'bahia' ? 'info' : 'warn'));
                const tag = it.tipo === 'adicional' ? '⚡ ADIC' : (it.tipo === 'pausado' ? '⏸ PAUSADO' : (it.tipo === 'bahia' ? 'EN BAHÍA' : 'ESPERA'));
                const uKey = M.construirUnidadKey ? M.construirUnidadKey(it.raw || it) : '';
                const stChat = M.obtenerConteoConversacion ? M.obtenerConteoConversacion(uKey) : { total: 0, noLeidos: 0 };
                const chatLbl = M.badgeHtmlParaUnidad ? M.badgeHtmlParaUnidad(it.raw || it) : '📡 Aviso Equipo';
                return `<div class="unit-card unit-card-wrap ${sev}">
                    <button type="button" class="unit-card-main" data-tv-idx="${idx}">
                        <div class="unit-top"><span class="unit-title">${M.esc(it.titulo)}</span><span class="unit-tag ${sev}">${tag}</span></div>
                        <div class="unit-sub">${M.esc(it.vehiculo)} · ${M.esc(it.placas)} · ${M.esc(it.tecnico)}</div>
                        <div class="unit-desc">${M.esc(it.servicio)}</div>
                    </button>
                    <div class="unit-footer-actions">
                        <button type="button" class="btn-unit-chat ${stChat.noLeidos > 0 ? 'has-unread' : ''}" data-tv-chat="${idx}">${M.esc(chatLbl)}</button>
                        <button type="button" class="btn-unit-det" data-tv-idx="${idx}">Ver detalle ›</button>
                    </div>
                </div>`;
            }).join('') : `<div class="empty-state">Sin unidades activas en bahía en este momento.</div>`;

            actEl.querySelectorAll('[data-tv-chat]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const it = vivo.activos[parseInt(btn.dataset.tvChat, 10)];
                    if (it) M.abrirChatUnidad?.(it.raw || it);
                });
            });

            actEl.querySelectorAll('[data-tv-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const it = vivo.activos[parseInt(btn.dataset.tvIdx, 10)];
                    if (!it) return;
                    const bit = Array.isArray(it.raw?.bitacora_taller) ? it.raw.bitacora_taller : [];
                    const bitTxt = bit.length ? bit.slice().reverse().map(b => `${b.tipo === 'pausa' ? '⏸' : '▶'} [${b.hora || ''}] ${b.motivo ? b.motivo + ': ' : ''}${b.comentario || ''}`).join('\n') : '';
                    M.openSheet({
                        title: it.titulo,
                        sub: `${it.vehiculo} · ${it.placas}`,
                        cells: [{ label: 'Técnico', value: it.tecnico }, { label: 'Asesor', value: it.asesor }, { label: 'Hora', value: it.hora }, { label: 'Estatus', value: it.tipo.toUpperCase() }],
                        blocks: [{ label: 'Servicio / Trabajo', value: it.servicio }, { label: '🎙️ Bitácora Técnica', value: bitTxt }],
                        action: {
                            label: '📡 Enviar Aviso Simultáneo (Jefe · Técnico · Asesor)',
                            onClick: () => M.abrirChatUnidad?.(it.raw || it)
                        }
                    });
                });
            });
        }

        // 4B. Órdenes al Día
        M.setTxt('ordenesSyncSub', M.state.ordenesFecha ? `Carga: ${M.state.ordenesFecha} · ${vivo.ordGlobal.tot} órdenes` : 'Sin datos');
        M.setTxt('ordenesTotalDinero', M.fmtMoney.format(vivo.ordGlobal.dinero));
        M.setTxt('ordOk', String(vivo.ordGlobal.ok));
        M.setTxt('ordWarn', String(vivo.ordGlobal.warn));
        M.setTxt('ordErr', String(vivo.ordGlobal.err));
        M.setTxt('ordBo', String(vivo.ordGlobal.bo));
        const depEl = M.$('ordenesDeptoList');
        if (depEl) {
            const filas = ['N', 'A', 'G', 'S', 'V', 'I'].map(k => vivo.secciones[k]).filter(s => s.ord > 0);
            depEl.innerHTML = filas.length ? filas.map(s => `
                <div class="div-row">
                    <div class="div-row-top"><span>${M.esc(s.titulo)} (${s.ord})</span><span>${M.fmtMoney.format(s.tot)}</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span class="txt-ok">&lt;15d: ${s.ok}</span><span class="txt-warn">15-29: ${s.warn}</span><span class="txt-err">≥30: ${s.err}</span><span class="txt-info">BO: ${s.bo}</span></div>
                </div>
            `).join('') : `<div class="empty-state">Sin órdenes abiertas.</div>`;
        }

        // 4C. Productividad y Destajo
        const d = calcularDestajoYTiempos();
        M.setTxt('mTalTotTrab', String(d.lista.length));
        M.setTxt('mTalMixSub', `M:${d.mant} · R:${d.rep} · D:${d.diag}`);
        M.setTxt('mTalDestajoTot', M.fmtMoney.format(d.destajoTot));
        M.setTxt('mTalDestajoSub', `${d.factMantCnt} mant. facturados`);
        M.setTxt('mTalCorteSub', d.rango.label);

        const tecEl = M.$('tecnicosList');
        if (tecEl) {
            const maxT = d.tecnicos[0]?.tot || 1;
            const prom = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
            tecEl.innerHTML = d.tecnicos.length ? d.tecnicos.map(t => `
                <div class="div-row">
                    <div class="div-row-top"><span>${M.esc(t.tec)} (${t.tot})</span><span class="txt-ok">${M.fmtMoney.format(t.destajo)}</span></div>
                    <div class="div-row-meta"><span>M:${t.mant} · R:${t.rep} · D:${t.diag} · Fact:${t.factMant}</span><span>⏱ ${fmtMin(prom(t.minsAll))}</span></div>
                    <div class="progress-track"><div class="progress-fill" style="width:${Math.round((t.tot / maxT) * 100)}%"></div></div>
                </div>
            `).join('') : `<div class="empty-state">Sin trabajos en este corte.</div>`;
        }

        const q = (M.$('mTalBuscar')?.value || '').trim().toLowerCase();
        const detFilt = d.lista.filter(it => !q || `${it.placas} ${it.folio} ${it.tec} ${it.cliente} ${it.modelo} ${it.comentario}`.toLowerCase().includes(q));
        const detEl = M.$('mTalDetalleList');
        if (detEl) {
            detEl.innerHTML = detFilt.length ? detFilt.slice(0, 35).map((it, idx) => `
                <button type="button" class="unit-card ${it.factMant ? 'ok' : 'info'}" data-td-idx="${idx}">
                    <div class="unit-top"><span class="unit-title">${M.esc(it.modelo)} · ${M.esc(it.placas)}</span><span class="unit-tag ${it.factMant ? 'ok' : 'info'}">${it.costoMo > 0 ? M.fmtMoney.format(it.costoMo) : fmtMin(it.mins)}</span></div>
                    <div class="unit-sub">${M.esc(it.fecha)} · ${M.esc(it.tec)} · ${M.esc(it.servKm)}</div>
                    <div class="unit-desc">${M.esc(it.comentario ? `🎙️ ${it.comentario}` : it.servicio)}</div>
                </button>
            `).join('') : `<div class="empty-state">Sin trabajos que coincidan.</div>`;

            detEl.querySelectorAll('[data-td-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const it = detFilt[parseInt(btn.dataset.tdIdx, 10)];
                    if (!it) return;
                    const bitTxt = it.bitacora.length ? it.bitacora.map(b => `${b.tipo === 'pausa' ? '⏸' : '✓'} [${b.fecha || ''} ${b.hora || ''}] ${b.motivo ? b.motivo + ': ' : ''}${b.comentario || ''}`).join('\n') : it.comentario;
                    M.openSheet({
                        title: `${it.modelo} · ${it.placas}`,
                        sub: `${it.cliente} · ${it.fecha} · Folio ${it.folio}`,
                        cells: [
                            { label: 'Técnico', value: it.tec },
                            { label: 'Categoría', value: it.servKm },
                            { label: 'Duración Neta', value: fmtMin(it.mins) },
                            { label: 'Destajo MO', value: it.costoMo > 0 ? M.fmtMoneyDec.format(it.costoMo) : (it.factMant ? 'Fact. sin sábana' : 'Pendiente') }
                        ],
                        blocks: [{ label: 'Servicio', value: it.servicio }, { label: '🎙️ Reporte Técnico', value: bitTxt }]
                    });
                });
            });
        }

        // 4D. Análisis de Tiempos
        const modoT = M.state.filtroTallerTiempos;
        const conT = d.lista.filter(x => x.mins > 0);
        const tEl = M.$('mTalTiemposList');
        const prom = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
        if (tEl) {
            if (!conT.length) {
                tEl.innerHTML = `<div class="empty-state">Sin tiempos medidos en este corte.</div>`;
            } else if (modoT === 'tecnico') {
                M.setTxt('mTalTiemposTitulo', 'Tiempos Promedio por Técnico');
                tEl.innerHTML = d.tecnicos.filter(t => t.minsAll.length).map(t => `
                    <div class="div-row">
                        <div class="div-row-top"><span>${M.esc(t.tec)} (${t.minsAll.length} med.)</span><span>Global: ${fmtMin(prom(t.minsAll))}</span></div>
                        <div class="div-row-meta" style="margin-bottom:0;"><span>Mant: ${fmtMin(prom(t.minsMant))} · Rep: ${fmtMin(prom(t.minsRep))} · Diag: ${fmtMin(prom(t.minsDiag))}</span><span>${fmtMin(Math.min(...t.minsAll))}/${fmtMin(Math.max(...t.minsAll))}</span></div>
                    </div>
                `).join('');
            } else {
                const keyFn = modoT === 'servicio' ? x => x.servKm : x => x.modelo;
                M.setTxt('mTalTiemposTitulo', modoT === 'servicio' ? 'Tiempos por Servicio (10k–100k+)' : 'Tiempos por Modelo Hyundai');
                const grp = {};
                conT.forEach(x => { const k = keyFn(x); if (!grp[k]) grp[k] = []; grp[k].push(x.mins); });
                tEl.innerHTML = Object.entries(grp).sort((a, b) => b[1].length - a[1].length).map(([k, arr]) => `
                    <div class="div-row">
                        <div class="div-row-top"><span>${M.esc(k)} (${arr.length})</span><span>Prom: ${fmtMin(prom(arr))}</span></div>
                        <div class="div-row-meta" style="margin-bottom:0;"><span>Mín: ${fmtMin(Math.min(...arr))}</span><span>Máx: ${fmtMin(Math.max(...arr))}</span></div>
                    </div>
                `).join('');
            }
        }
    }
    // #endregion

    // #region 2. PSFU (CORTES QUINCENALES, TOLERANCIA 2D, NPS Y OMISIONES ASESORES)
    function diasHabilesSinDomingo(fechaBase) {
        if (!fechaBase || isNaN(fechaBase.getTime())) return 0;
        const ini = new Date(fechaBase.getFullYear(), fechaBase.getMonth(), fechaBase.getDate());
        const h = new Date();
        const fin = new Date(h.getFullYear(), h.getMonth(), h.getDate());
        if (fin <= ini) return 0;
        let cnt = 0;
        const cur = new Date(ini); cur.setDate(cur.getDate() + 1);
        while (cur <= fin) { if (cur.getDay() !== 0) cnt++; cur.setDate(cur.getDate() + 1); }
        return cnt;
    }

    function calcularPsfu() {
        const M = getM();
        const mesNum = parseInt(M.state.mes, 10), anioNum = parseInt(M.state.anio, 10);
        const corte = M.state.filtroPsfuCorte;
        const enCorte = d => {
            if (!d || d.getFullYear() !== anioNum || (d.getMonth() + 1) !== mesNum) return false;
            const dia = d.getDate();
            if (corte === 'Q1') return dia >= 1 && dia <= 15;
            if (corte === 'Q2') return dia >= 16 && dia <= 31;
            return true;
        };

        const registros = [];
        const vistos = new Set();

        const procesar = (src, origen) => {
            Object.entries(src || {}).forEach(([k, r]) => {
                if (!r || typeof r !== 'object') return;
                const d = M.parseFecha(r.timestampEntrega || r.Fecha || r.FechaCierre);
                if (!enCorte(d)) return;
                const fol = String(r.Folio || r.Orden || k).trim().toUpperCase();
                if (vistos.has(fol)) return;
                vistos.add(fol);

                const contStr = String(r.Contactado || '').trim().toLowerCase();
                const contSi = contStr === 'si' || contStr === 'sí';
                const contNo = contStr === 'no';
                const gest = contSi || contNo;
                const diasHab = diasHabilesSinDomingo(d);
                const rezagado = !gest && diasHab > 2;
                const molesto = String(r.calif || '').toLowerCase().includes('molesto');
                const npsNum = (r.NPS !== '' && r.NPS !== null && r.NPS !== undefined && !isNaN(Number(r.NPS))) ? Number(r.NPS) : null;
                const malo = String(r.Calificacion_Lavado || '').toLowerCase() === 'malo' || String(r.Atencion_Entrega || '').toLowerCase() === 'mala';

                const omisiones = [];
                if (origen === 'psfu_agregados') omisiones.push('No entregó en Prepiking (rescatado en PSFU)');
                else {
                    if (!String(r.calif || '').trim()) omisiones.push('Omitió calificación');
                    if (molesto && !String(r.observaciones || r.Observaciones || r.comentario || '').trim()) omisiones.push('Cliente molesto sin observación');
                    if (!String(r.VIN || r.Serie || '').trim()) omisiones.push('Sin VIN');
                }

                registros.push({
                    folio: fol, fecha: M.formatDMY(d), ts: d.getTime(),
                    asesor: M.normAsesor(r.Asesor || r.asesor),
                    cliente: r.Cliente || r.cliente || 'Cliente',
                    vehiculo: M.modeloCorto(r.Vehiculo || r.vehiculo),
                    gest, contSi, diasHab, rezagado, molesto, malo, npsNum, omisiones,
                    comentarios: r.Comentarios || r.comentarios || r.observaciones || ''
                });
            });
        };

        procesar(M.state.historialRaw, 'historial');
        procesar(M.state.psfuAgregadosRaw, 'psfu_agregados');

        registros.sort((a, b) => b.ts - a.ts);

        const total = registros.length;
        const contactados = registros.filter(r => r.gest).length;
        const rezagados = registros.filter(r => r.rezagado).length;
        const enTol = registros.filter(r => !r.gest && !r.rezagado).length;
        const npsArr = registros.map(r => r.npsNum).filter(v => v !== null);
        const npsProm = npsArr.length ? (npsArr.reduce((a, b) => a + b, 0) / npsArr.length).toFixed(1) : '—';
        const molestos = registros.filter(r => r.molesto).length;
        const malos = registros.filter(r => r.malo).length;
        const conOmisiones = registros.filter(r => r.omisiones.length > 0);
        const noEntregoCnt = conOmisiones.filter(r => r.omisiones.some(o => o.includes('No entregó'))).length;

        const porAs = {};
        registros.forEach(r => {
            if (!porAs[r.asesor]) porAs[r.asesor] = { nom: r.asesor, tot: 0, cont: 0, rez: 0, omis: 0, nps: [] };
            porAs[r.asesor].tot++;
            if (r.gest) porAs[r.asesor].cont++;
            if (r.rezagado) porAs[r.asesor].rez++;
            if (r.omisiones.length) porAs[r.asesor].omis++;
            if (r.npsNum !== null) porAs[r.asesor].nps.push(r.npsNum);
        });

        return {
            registros, total, contactados, rezagados, enTol,
            pctAvance: total > 0 ? (contactados / total) * 100 : 0,
            pctPunt: total > 0 ? ((total - rezagados) / total) * 100 : 100,
            npsProm, molestos, malos, conOmisiones, totalOmisiones: conOmisiones.length,
            noEntregoCnt, datosOmitCnt: conOmisiones.length - noEntregoCnt,
            asesores: Object.values(porAs).sort((a, b) => b.tot - a.tot)
        };
    }

    function renderCalidad() {
        const M = getM();

        // 5A. PSFU
        const p = calcularPsfu();
        M.setTxt('mPsfuAvance', `${p.contactados} / ${p.total}`);
        M.setTxt('mPsfuAvancePct', `${p.pctAvance.toFixed(0)}% contactados`);
        M.setTxt('mPsfuPunt', `${p.pctPunt.toFixed(0)}%`);
        M.setTxt('mPsfuPuntSub', `Tol:${p.enTol} · Rezag:${p.rezagados}`);
        M.setTxt('mPsfuNps', String(p.npsProm));
        M.setTxt('mPsfuCalSub', `Molestos:${p.molestos} · Malo:${p.malos}`);
        M.setTxt('mPsfuOmis', String(p.totalOmisiones));
        M.setTxt('mPsfuOmisSub', `No entregó:${p.noEntregoCnt} · Datos:${p.datosOmitCnt}`);

        const asEl = M.$('mPsfuAsesoresList');
        if (asEl) {
            asEl.innerHTML = p.asesores.length ? p.asesores.map(a => {
                const pct = a.tot ? Math.round((a.cont / a.tot) * 100) : 0;
                const nps = a.nps.length ? (a.nps.reduce((x, y) => x + y, 0) / a.nps.length).toFixed(1) : '—';
                return `<div class="div-row">
                    <div class="div-row-top"><span>${M.esc(a.nom)}</span><span>${pct}% (${a.cont}/${a.tot}) · NPS ${nps}</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span class="${a.rez > 0 ? 'txt-err' : 'txt-ok'}">Rezag: ${a.rez}</span><span class="${a.omis > 0 ? 'txt-err' : 'txt-ok'}">Omisiones: ${a.omis}</span></div>
                </div>`;
            }).join('') : `<div class="empty-state">Sin servicios en este corte PSFU.</div>`;
        }

        M.setTxt('mPsfuOmisCnt', String(p.conOmisiones.length));
        const omEl = M.$('mPsfuOmisList');
        if (omEl) {
            omEl.innerHTML = p.conOmisiones.length ? p.conOmisiones.slice(0, 20).map(r => `
                <div class="unit-card err" style="cursor:default;">
                    <div class="unit-top"><span class="unit-title">${M.esc(r.cliente)}</span><span class="unit-tag err">${M.esc(r.asesor)}</span></div>
                    <div class="unit-sub">${M.esc(r.fecha)} · ${M.esc(r.vehiculo)} · Folio ${M.esc(r.folio)}</div>
                    <div class="unit-desc">${M.esc(r.omisiones.join(' · '))}</div>
                </div>
            `).join('') : `<div class="empty-state">✓ Sin omisiones de asesores en este corte.</div>`;
        }

        M.setTxt('mPsfuDetCnt', String(p.registros.length));
        const detEl = M.$('mPsfuDetList');
        if (detEl) {
            detEl.innerHTML = p.registros.length ? p.registros.slice(0, 25).map((r, idx) => {
                const sev = r.molesto || r.rezagado ? 'err' : (r.gest ? 'ok' : 'warn');
                const tag = r.gest ? (r.npsNum !== null ? `NPS ${r.npsNum}` : 'CONTACTADO') : (r.rezagado ? `REZAG ${r.diasHab}d` : `PEND ${r.diasHab}d`);
                return `<button type="button" class="unit-card ${sev}" data-psfu-idx="${idx}">
                    <div class="unit-top"><span class="unit-title">${M.esc(r.cliente)}</span><span class="unit-tag ${sev}">${M.esc(tag)}</span></div>
                    <div class="unit-sub">${M.esc(r.fecha)} · ${M.esc(r.vehiculo)} · ${M.esc(r.asesor)}</div>
                    ${r.comentarios ? `<div class="unit-desc">${M.esc(r.comentarios)}</div>` : ''}
                </button>`;
            }).join('') : `<div class="empty-state">Sin registros PSFU en este corte.</div>`;

            detEl.querySelectorAll('[data-psfu-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const r = p.registros[parseInt(btn.dataset.psfuIdx, 10)];
                    if (!r) return;
                    M.openSheet({
                        title: r.cliente,
                        sub: `${r.vehiculo} · Folio ${r.folio} · ${r.fecha}`,
                        cells: [
                            { label: 'Asesor', value: r.asesor },
                            { label: 'Estado PSFU', value: r.gest ? 'Contactado' : (r.rezagado ? `Rezagado (${r.diasHab}d)` : `En tolerancia (${r.diasHab}d)`) },
                            { label: 'NPS', value: r.npsNum !== null ? String(r.npsNum) : '—' },
                            { label: 'Omisiones', value: r.omisiones.length ? String(r.omisiones.length) : 'Ninguna' }
                        ],
                        blocks: [
                            { label: 'Omisiones Detectadas', value: r.omisiones.join('\n') },
                            { label: 'Comentarios PSFU', value: r.comentarios || 'Sin comentarios registrados.' }
                        ]
                    });
                });
            });
        }

        // 5B. Alertas LEPA
        const lepa = M.obtenerLepaAdmin();
        M.setTxt('cntPend', String(lepa.pendientes.length));
        M.setTxt('lepaViewSub', lepa.pendientes.length > 0 ? `${lepa.pendientes.length} alerta(s) esperando Enterado` : `Todo al corriente · ${lepa.mios.length} en historial`);

        const lCont = M.$('alertasLista');
        if (lCont) {
            const src = M.state.filtroAlertasTab === 'pendientes' ? lepa.pendientes : lepa.mios.slice(0, 35);
            lCont.innerHTML = src.length ? src.map((m, idx) => {
                const pend = m.estado === 'pendiente';
                const esConf = m.tipoAlerta === 'confirmacion_prepiking';
                const esGrupo = Boolean(m.esGrupoUnidad || m.unidadKey);
                const sev = pend ? (esConf ? 'ok' : (esGrupo ? 'info' : 'err')) : 'info';
                const tag = pend ? (esConf ? 'CONSEGUIDA' : (esGrupo ? '💬 EQUIPO' : 'PENDIENTE')) : `✓ ${m.atendidoHora || 'Enterado'}`;
                return `<div class="unit-card ${sev}" style="cursor:default;">
                    <div class="unit-top"><span class="unit-title">${M.esc(m.deNombre || 'Refacciones')} · Folio ${M.esc(m.folio || '—')}</span><span class="unit-tag ${sev}">${M.esc(tag)}</span></div>
                    <div class="unit-sub">${M.esc([m.cliente, M.modeloCorto(m.vehiculo), m.placas, m.hora].filter(Boolean).join(' · '))}</div>
                    <div class="unit-desc" style="-webkit-line-clamp:4;">${M.esc(m.texto || '')}</div>
                    <div class="unit-actions">
                        ${esGrupo ? `<button type="button" class="btn-soft-sm" data-chat-lepa-idx="${idx}">💬 Abrir Chat</button>` : ''}
                        ${pend ? `<button type="button" class="btn-dark-sm" data-ent-id="${M.esc(m.id)}">✓ Marcar Enterado</button>` : ''}
                    </div>
                </div>`;
            }).join('') : `<div class="empty-state">${M.state.filtroAlertasTab === 'pendientes' ? '¡Todo al corriente! Sin alertas pendientes.' : 'Sin historial LEPA.'}</div>`;

            lCont.querySelectorAll('[data-chat-lepa-idx]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const m = src[parseInt(btn.dataset.chatLepaIdx, 10)];
                    if (m) M.abrirChatUnidad?.({ unidadKey: m.unidadKey, folio: m.folio, cliente: m.cliente, vehiculo: m.vehiculo, placas: m.placas });
                });
            });
            lCont.querySelectorAll('[data-ent-id]').forEach(btn => {
                btn.addEventListener('click', () => marcarEnterado(btn.dataset.entId, btn));
            });
        }

        // 5C. Adicionales Vendidos
        const adicList = Object.values(M.state.adicionalesVendidosRaw || {}).filter(Boolean).sort((a, b) => (b.ts || 0) - (a.ts || 0));
        const totAdic = adicList.reduce((acc, a) => acc + M.parseNum(a.monto || a.total || a.precio), 0);
        M.setTxt('mAdicTotal', M.fmtMoneyDec.format(totAdic));
        M.setTxt('mAdicSub', `${adicList.length} adicionales registrados en ${M.state.mes}/${M.state.anio}`);
        const adEl = M.$('mAdicLista');
        if (adEl) {
            adEl.innerHTML = adicList.length ? adicList.slice(0, 40).map(a => `
                <div class="unit-card ok" style="cursor:default;">
                    <div class="unit-top"><span class="unit-title">⚡ ${M.esc(a.cliente || a.Cliente || 'Cliente')}</span><span class="unit-tag ok">${M.fmtMoney.format(M.parseNum(a.monto || a.total || a.precio))}</span></div>
                    <div class="unit-sub">${M.esc(M.modeloCorto(a.vehiculo || a.Vehiculo))} · ${M.esc(M.normAsesor(a.asesor || a.Asesor))} · ${M.esc(a.fecha || '')}</div>
                    <div class="unit-desc">${M.esc(a.descripcion || a.servicio || a.pieza || 'Adicional vendido')}</div>
                </div>
            `).join('') : `<div class="empty-state">Sin adicionales vendidos en ${M.state.mes}/${M.state.anio}.</div>`;
        }
    }

    function marcarEnterado(id, btn) {
        const M = getM();
        if (!id || !M.fb.dbPython || idsAtendiendo.has(id)) return;
        idsAtendiendo.add(id);
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }
        const msgObj = (M.state.mensajesLepa || []).find(m => m.id === id);
        const now = Date.now();
        const hora = M.horaAhora();
        const updates = {
            [`mensajes_lepa/${id}/estado`]: 'atendido',
            [`mensajes_lepa/${id}/atendidoTs`]: now,
            [`mensajes_lepa/${id}/atendidoHora`]: hora,
            [`mensajes_lepa/${id}/respuestaTexto`]: 'Enterado (Administrador Móvil)'
        };
        if (msgObj?.unidadKey && msgObj?.conversacionMsgId) {
            updates[`conversaciones_unidad/${msgObj.unidadKey}/mensajes/${msgObj.conversacionMsgId}/leidoPor/admin:main`] = {
                nombre: 'Erick · KPI', hora, ts: now
            };
        }
        M.fb.dbPython.ref().update(updates)
            .then(() => { M.haptic?.(12); M.showToast('Alerta marcada como Enterado'); })
            .catch(() => { M.showToast('Error al actualizar'); if (btn) { btn.disabled = false; btn.textContent = '✓ Marcar Enterado'; } })
            .finally(() => idsAtendiendo.delete(id));
    }
    // #endregion

    // #region 3. REGISTRO INMEDIATO Y EVENTOS
    if (window.MKPI) {
        window.MKPI.calcularTallerVivo = calcularTallerVivo;
        window.MKPI.renderTaller = renderTaller;
        window.MKPI.calcularPsfu = calcularPsfu;
        window.MKPI.renderCalidad = renderCalidad;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const M = getM();
        if (!M) return;

        document.querySelectorAll('#tallerCorteFiltro .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#tallerCorteFiltro .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroTallerCorte = ch.dataset.corte; renderTaller();
        }));

        document.querySelectorAll('#tallerTiemposModo .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#tallerTiemposModo .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroTallerTiempos = ch.dataset.tm; renderTaller();
        }));
        M.$('mTalBuscar')?.addEventListener('input', renderTaller);

        // Activar botón inicial de corte PSFU según quincena actual
        document.querySelectorAll('#psfuCorteFiltro .seg-btn').forEach(x => x.classList.toggle('activa', x.dataset.pcorte === M.state.filtroPsfuCorte));
        document.querySelectorAll('#psfuCorteFiltro .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#psfuCorteFiltro .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroPsfuCorte = ch.dataset.pcorte; renderCalidad(); M.renderInicio();
        }));

        const syncLepaTab = (tab) => {
            M.state.filtroAlertasTab = tab;
            document.querySelectorAll('#alertasFiltro .seg-btn').forEach(x => x.classList.toggle('activa', x.dataset.tab === tab));
            const esAdic = tab === 'adicionales';
            M.$('lepaAlertasWrap')?.classList.toggle('oculto', esAdic);
            M.$('lepaAdicionalesWrap')?.classList.toggle('oculto', !esAdic);
        };
        document.querySelectorAll('#alertasFiltro .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            syncLepaTab(ch.dataset.tab);
            renderCalidad();
        }));
    });
    // #endregion
})();
