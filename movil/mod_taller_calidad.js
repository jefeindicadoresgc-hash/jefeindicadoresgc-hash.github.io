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
                activos.push({ tipo: 'pausado', titulo: cliente, vehiculo: M.modeloCorto(veh), placas, tecnico: `${c.tecnico || 'Técnico'} · Pausado: ${c.pausa_motivo || 'Sin motivo'}`, asesor, servicio: c.ultimo_comentario_tecnico || servicio, hora: c.pausa_hora || c.Hora || '—', raw: c });
            } else if (tieneInicio || estT === 'CONFIRMADO' || estT.includes('PROCESO')) {
                enBahia++;
                activos.push({ tipo: 'bahia', titulo: cliente, vehiculo: M.modeloCorto(veh), placas, tecnico: c.tecnico || 'En bahía', asesor, servicio: c.ultimo_comentario_tecnico || servicio, hora: c.hora_confirmacion || c.hora_asignacion || c.Hora || '—', raw: c });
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
            activos.unshift({ tipo: 'adicional', titulo: `Adicional · ${a.Cliente || a.cliente || 'Cliente'}`, vehiculo: M.modeloCorto(a.Vehiculo || a.vehiculo), placas: a.Placas || a.placas || '—', tecnico: a.tecnico || 'Pendiente técnico', asesor: M.normAsesor(a.Asesor || a.asesor), servicio: a.descripcion || a.Servicio || 'Trabajo adicional', hora: a.hora_creacion || '—', raw: a });
        });

        const secciones = {
            N: { key: 'N', titulo: 'NORMALES', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            A: { key: 'A', titulo: 'SINIESTROS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            G: { key: 'G', titulo: 'GARANTÍAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            S: { key: 'S', titulo: 'SEMINUEVOS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            V: { key: 'V', titulo: 'VENTAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            I: { key: 'I', titulo: 'INTERNAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 }
        };
        const ordGlobal = { tot: 0, dinero: 0, ok: 0, warn: 0, err: 0, bo: 0 };
        const ordenesLista = [];

        const extraerCampoOrd = (fila, rx) => {
            for (const k of Object.keys(fila || {})) {
                if (rx.test(String(k).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))) {
                    const v = String(fila[k] ?? '').trim();
                    if (v) return v;
                }
            }
            return '';
        };

        (M.state.ordenesExcel || []).forEach(f => {
            if (!f) return;
            const ord = String(f['Orden'] || '').trim().toUpperCase();
            const sec = secciones[ord.charAt(0)];
            if (ord.length <= 1 || !sec) return;
            const nota = M.state.notasOrdenes[ord] || {};
            const estF = String(nota.comentario || '').trim().toUpperCase();
            const dias = Math.round(M.parseNum(f['Dias']));
            const imp = M.parseNum(f['Importe  S/iva '] ?? f['Importe S/iva '] ?? f['Importe S/iva'] ?? f['Importe'] ?? 0);
            let sem = 'ok';
            sec.ord++; sec.tot += imp; ordGlobal.tot++; ordGlobal.dinero += imp;
            if (estF === 'BO') { sec.bo++; ordGlobal.bo++; sem = 'bo'; }
            else if (dias >= 30) { sec.err++; ordGlobal.err++; sem = 'err'; }
            else if (dias >= 15) { sec.warn++; ordGlobal.warn++; sem = 'warn'; }
            else { sec.ok++; ordGlobal.ok++; sem = 'ok'; }

            const auto = String(f['Auto'] || f['Vehiculo'] || '').trim();
            const modelo = String(f['Modelo'] || '').trim();
            ordenesLista.push({
                orden: ord,
                depto: sec.key,
                deptoTitulo: sec.titulo,
                cliente: String(f['Nombre'] || 'Sin Nombre').trim(),
                vehiculo: [auto, modelo].filter(Boolean).join(' ') || 'Vehículo',
                asesor: M.normAsesor(f['Asesor']),
                placas: extraerCampoOrd(f, /\bPLACAS?\b/).toUpperCase(),
                vin: extraerCampoOrd(f, /\b(VIN|NIV|SERIE|NO\.?\s*SERIE|CHASIS)\b/).toUpperCase(),
                dias,
                importe: imp,
                sem,
                seguimiento: String(nota.comentario || '').trim(),
                observaciones: String(nota.observaciones || '').trim(),
                estatusPieza: String(nota.estatus_pieza || '').trim(),
                fechaMod: String(nota.fecha || '').trim(),
                modificadoPor: String(nota.modificado_por || '').trim()
            });
        });

        ordenesLista.sort((a, b) => (b.dias - a.dias) || a.orden.localeCompare(b.orden));
        return { enBahia, enEspera, finHoy, adicActivos, pausados, activos, secciones, ordGlobal, ordenesLista };
    }

    function obtenerRangoCorteTaller(modo) {
        const M = getM();
        if (modo === 'historico') {
            return {
                ini: new Date(2000, 0, 1),
                fin: new Date(2100, 11, 31, 23, 59, 59, 999),
                label: 'Histórico acumulado'
            };
        }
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
        return { ini, fin, label: `Vie ${M.formatDMY(ini).slice(0, 5)} – Jue ${M.formatDMY(fin).slice(0, 5)}` };
    }

    function calcularDestajoYTiempos(modoForzado = null) {
        const M = getM();
        const modo = modoForzado || M.state.filtroTallerCorte;
        const rango = obtenerRangoCorteTaller(modo);
        const normFac = f => String(f || '').trim().toUpperCase().replace(/\D/g, '').replace(/^0+/, '') || String(f || '').trim().toUpperCase();
        const normPl = p => { const s = String(p || '').replace(/[^A-Z0-9]/gi, '').toUpperCase(); return s.length >= 5 && s !== 'SINPLACAS' ? s : ''; };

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

            const combo = `${t.Servicio || t.servicio || ''} ${t.categoria || ''}`.toUpperCase();
            const mKm = combo.match(/\b(\d{2,3})[,\.\s]*000\b/) || combo.match(/\b(\d{2,3})\s*K\b/);
            const kmNum = mKm ? parseInt(mKm[1], 10) : 0;
            const servKm = kmNum >= 10
                ? (kmNum >= 100 ? '100k+' : `${kmNum}k`)
                : (esMant ? 'Mant. Otro' : (cat === 'diagnostico' ? 'Diagnóstico' : 'Reparación'));
            const kmOrden = kmNum >= 10 ? Math.min(100, kmNum) : (esMant ? 110 : (cat === 'diagnostico' ? 200 : 210));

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
                tec, cat, esMant, servKm, kmOrden,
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

    function renderOrdenes() {
        const M = getM();
        const vivo = calcularTallerVivo();

        M.setTxt('ordenesSyncSub', M.state.ordenesFecha ? `Carga: ${M.state.ordenesFecha} · ${vivo.ordGlobal.tot} órdenes` : 'Sin datos');
        M.setTxt('ordenesTotalDinero', M.fmtMoney.format(vivo.ordGlobal.dinero));
        M.setTxt('ordOk', String(vivo.ordGlobal.ok));
        M.setTxt('ordWarn', String(vivo.ordGlobal.warn));
        M.setTxt('ordErr', String(vivo.ordGlobal.err));
        M.setTxt('ordBo', String(vivo.ordGlobal.bo));

        const fDepto = M.state.filtroOrdenesDepto || '';
        const fSem = M.state.filtroOrdenesSem || '';
        const q = (M.$('ordMobBuscar')?.value || '').trim().toLowerCase();
        M.$('ordMobBuscarClear')?.classList.toggle('oculto', !q);

        document.querySelectorAll('[data-ordsem]').forEach(btn => {
            btn.classList.toggle('activa', btn.dataset.ordsem === fSem);
        });
        M.$('btnOrdLimpiarFiltro')?.classList.toggle('oculto', !fDepto && !fSem && !q);

        const depEl = M.$('ordenesDeptoList');
        if (depEl) {
            const filas = ['N', 'A', 'G', 'S', 'V', 'I'].map(k => vivo.secciones[k]).filter(s => s.ord > 0);
            depEl.innerHTML = filas.length ? filas.map(s => `
                <button type="button" class="div-row depto-row-btn ${fDepto === s.key ? 'activa' : ''}" data-ord-depto="${s.key}">
                    <div class="div-row-top"><span>${M.esc(s.titulo)} (${s.ord})</span><span>${M.fmtMoney.format(s.tot)}</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span class="txt-ok">&lt;15d: ${s.ok}</span><span class="txt-warn">15-29: ${s.warn}</span><span class="txt-err">≥30d: ${s.err}</span><span class="txt-info">BO: ${s.bo}</span></div>
                </button>
            `).join('') : `<div class="empty-state">Sin órdenes abiertas.</div>`;

            depEl.querySelectorAll('[data-ord-depto]').forEach(btn => {
                btn.addEventListener('click', () => {
                    M.haptic?.(8);
                    const k = btn.dataset.ordDepto;
                    M.state.filtroOrdenesDepto = (M.state.filtroOrdenesDepto === k) ? '' : k;
                    renderOrdenes();
                });
            });
        }

        const detWrap = M.$('ordenesDetalleWrap');
        const detEl = M.$('ordenesDetalleList');
        const hayFiltro = Boolean(fDepto || fSem || q);
        if (detWrap) detWrap.classList.toggle('oculto', !hayFiltro);
        if (!hayFiltro || !detEl) return;

        const filt = vivo.ordenesLista.filter(o => {
            if (fDepto && o.depto !== fDepto) return false;
            if (fSem && o.sem !== fSem) return false;
            if (q) {
                const hay = `${o.orden} ${o.cliente} ${o.vehiculo} ${o.placas} ${o.vin} ${o.asesor} ${o.observaciones} ${o.seguimiento} ${o.estatusPieza}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        const titParts = [];
        if (fDepto && vivo.secciones[fDepto]) titParts.push(vivo.secciones[fDepto].titulo);
        if (fSem) titParts.push(fSem === 'ok' ? '<15d' : (fSem === 'warn' ? '15-29d' : (fSem === 'err' ? '≥30d' : 'BO')));
        if (q) titParts.push(`"${q}"`);
        M.setTxt('ordenesDetalleTitulo', titParts.length ? `Órdenes · ${titParts.join(' · ')}` : 'Órdenes');
        M.setTxt('ordenesDetalleCount', String(filt.length));

        if (!filt.length) {
            detEl.innerHTML = `<div class="empty-state">Sin órdenes que coincidan con este filtro.</div>`;
            return;
        }

        detEl.innerHTML = filt.slice(0, 80).map((o, idx) => {
            const sev = o.sem === 'bo' ? 'info' : o.sem;
            const tag = o.sem === 'bo' ? `BO · ${o.dias}d` : `${o.dias}d`;
            return `<button type="button" class="unit-card ${sev}" data-ord-idx="${idx}">
                <div class="unit-top">
                    <span class="unit-title">${M.esc(o.orden)} · ${M.esc(o.cliente)}</span>
                    <span class="unit-tag ${sev}">${tag}</span>
                </div>
                <div class="unit-sub">${M.esc(o.vehiculo)}${o.placas ? ` · ${M.esc(o.placas)}` : ''} · ${M.esc(o.asesor)}${o.importe > 0 ? ` · ${M.fmtMoney.format(o.importe)}` : ''}</div>
                <div class="unit-desc">${M.esc(o.observaciones || (o.estatusPieza ? `Pieza: ${o.estatusPieza}` : (o.seguimiento || 'Sin comentario del asesor')))}</div>
            </button>`;
        }).join('');

        detEl.querySelectorAll('[data-ord-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const o = filt[parseInt(btn.dataset.ordIdx, 10)];
                if (!o) return;
                M.openSheet({
                    title: `${o.orden} · ${o.cliente}`,
                    sub: `${o.deptoTitulo} · ${o.dias} días${o.importe > 0 ? ` · ${M.fmtMoney.format(o.importe)} s/IVA` : ''}`,
                    cells: [
                        { label: 'Asesor', value: o.asesor },
                        { label: 'Vehículo', value: o.vehiculo },
                        { label: 'Placas / VIN', value: `${o.placas || '—'}${o.vin ? ` · …${o.vin.slice(-6)}` : ''}` },
                        { label: 'Estatus Pieza', value: o.estatusPieza || 'Sin estatus' }
                    ],
                    blocks: [
                        { label: 'Seguimiento (Admin)', value: o.seguimiento || 'Sin seguimiento' },
                        { label: 'Comentario Asesor', value: o.observaciones || 'Sin comentario registrado' },
                        { label: 'Última Modificación', value: o.fechaMod ? `${o.fechaMod}${o.modificadoPor ? ` · ${o.modificadoPor}` : ''}` : '' }
                    ]
                });
            });
        });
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
                const tag = it.tipo === 'adicional' ? 'ADICIONAL' : (it.tipo === 'pausado' ? 'PAUSADO' : (it.tipo === 'bahia' ? 'EN BAHÍA' : 'ESPERA'));
                const uKey = M.construirUnidadKey ? M.construirUnidadKey(it.raw || it) : '';
                const stChat = M.obtenerConteoConversacion ? M.obtenerConteoConversacion(uKey) : { total: 0, noLeidos: 0 };
                const chatLbl = M.badgeHtmlParaUnidad ? M.badgeHtmlParaUnidad(it.raw || it) : 'Ver Estado e Hilo';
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
                    const bitTxt = bit.length ? bit.slice().reverse().map(b => `${b.tipo === 'pausa' ? '[Pausa]' : '[Inicio]'} [${b.hora || ''}] ${b.motivo ? b.motivo + ': ' : ''}${b.comentario || ''}`).join('\n') : '';
                    M.openSheet({
                        title: it.titulo,
                        sub: `${it.vehiculo} · ${it.placas}`,
                        cells: [{ label: 'Técnico', value: it.tecnico }, { label: 'Asesor', value: it.asesor }, { label: 'Hora', value: it.hora }, { label: 'Estatus', value: it.tipo.toUpperCase() }],
                        blocks: [{ label: 'Servicio / Trabajo', value: it.servicio }, { label: 'Bitácora Técnica', value: bitTxt }],
                        action: {
                            label: 'Ver Estado e Hilo de Unidad',
                            onClick: () => M.abrirChatUnidad?.(it.raw || it)
                        }
                    });
                });
            });
        }

        // 4B. Productividad y Destajo (Comparativo Semana Actual vs Semana Pasada + Corte + Buscador)
        const dAct = calcularDestajoYTiempos('actual');
        const dAnt = calcularDestajoYTiempos('anterior');
        M.setTxt('mTalDestajoCompSub', `Act: ${dAct.rango.label.replace(/^Corte actual:\s*/i, '')} vs Ant: ${dAnt.rango.label.replace(/^Corte anterior:\s*/i, '')}`);

        const compEl = M.$('mTalDestajoCompTable');
        if (compEl) {
            const tecsMap = new Map();
            const addTec = (t, key) => {
                if (!tecsMap.has(t.tec)) tecsMap.set(t.tec, { tec: t.tec, actDest: 0, actMant: 0, actTot: 0, antDest: 0, antMant: 0, antTot: 0 });
                const r = tecsMap.get(t.tec);
                if (key === 'act') { r.actDest = t.destajo; r.actMant = t.factMant; r.actTot = t.tot; }
                else { r.antDest = t.destajo; r.antMant = t.factMant; r.antTot = t.tot; }
            };
            dAct.tecnicos.forEach(t => addTec(t, 'act'));
            dAnt.tecnicos.forEach(t => addTec(t, 'ant'));
            const rows = Array.from(tecsMap.values()).sort((a, b) => (b.actDest + b.antDest) - (a.actDest + a.antDest) || (b.actTot + b.antTot) - (a.actTot + a.antTot));
            if (rows.length) {
                const totActD = rows.reduce((s, r) => s + r.actDest, 0);
                const totAntD = rows.reduce((s, r) => s + r.antDest, 0);
                const totActM = rows.reduce((s, r) => s + r.actMant, 0);
                const totAntM = rows.reduce((s, r) => s + r.antMant, 0);
                compEl.innerHTML = `<div class="m-data-table-wrap"><table class="m-data-table">
                    <thead><tr><th>Técnico</th><th class="num">Sem. Actual</th><th class="num">Sem. Pasada</th></tr></thead>
                    <tbody>${rows.map(r => `<tr>
                        <td><strong>${M.esc(r.tec)}</strong></td>
                        <td class="num"><strong class="txt-ok">${M.fmtMoney.format(r.actDest)}</strong><br><span class="td-sub">${r.actMant} fact · ${r.actTot} trab</span></td>
                        <td class="num"><strong>${M.fmtMoney.format(r.antDest)}</strong><br><span class="td-sub">${r.antMant} fact · ${r.antTot} trab</span></td>
                    </tr>`).join('')}</tbody>
                    <tfoot><tr>
                        <td>Total</td>
                        <td class="num txt-ok">${M.fmtMoney.format(totActD)}<br><span class="td-sub">${totActM} fact</span></td>
                        <td class="num">${M.fmtMoney.format(totAntD)}<br><span class="td-sub">${totAntM} fact</span></td>
                    </tr></tfoot>
                </table></div>`;
            } else {
                compEl.innerHTML = `<div class="empty-state">Sin destajo registrado en las últimas dos semanas.</div>`;
            }
        }

        const d = calcularDestajoYTiempos(M.state.filtroTallerCorte);
        M.setTxt('mTalTotTrab', String(d.lista.length));
        M.setTxt('mTalMixSub', `M:${d.mant} · R:${d.rep} · D:${d.diag}`);
        M.setTxt('mTalDestajoTot', M.fmtMoney.format(d.destajoTot));
        M.setTxt('mTalDestajoSub', `${d.factMantCnt} mant. facturados`);
        M.setTxt('mTalCorteSub', d.rango.label);

        const prom = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
        const tecEl = M.$('tecnicosList');
        if (tecEl) {
            const maxT = d.tecnicos[0]?.tot || 1;
            tecEl.innerHTML = d.tecnicos.length ? d.tecnicos.map(t => `
                <div class="div-row">
                    <div class="div-row-top"><span>${M.esc(t.tec)} (${t.tot})</span><span class="txt-ok">${M.fmtMoney.format(t.destajo)}</span></div>
                    <div class="div-row-meta"><span>M:${t.mant} · R:${t.rep} · D:${t.diag} · Fact:${t.factMant}</span><span>Prom: ${fmtMin(prom(t.minsAll))}</span></div>
                    <div class="progress-track"><div class="progress-fill" style="width:${Math.round((t.tot / maxT) * 100)}%"></div></div>
                </div>
            `).join('') : `<div class="empty-state">Sin trabajos en este corte.</div>`;
        }

        // Buscador de fechas anteriores y unidad en historial (sin listar historial por defecto)
        const q = (M.$('mTalBuscar')?.value || '').trim().toLowerCase();
        const histFrom = M.$('mTalHistFrom')?.value || '';
        const histTo = M.$('mTalHistTo')?.value || '';
        const hayBusqHist = Boolean(q || histFrom || histTo);
        M.$('mTalBuscarClear')?.classList.toggle('oculto', !q);
        const detEl = M.$('mTalDetalleList');
        if (detEl) {
            if (!hayBusqHist) {
                detEl.innerHTML = `<div class="empty-state">Usa el Buscador de fechas anteriores o escribe una placa, folio, cliente o técnico para consultar el historial.</div>`;
            } else {
                const dHist = calcularDestajoYTiempos('historico');
                const fromTs = histFrom ? new Date(histFrom + 'T00:00:00').getTime() : 0;
                const toTs = histTo ? new Date(histTo + 'T23:59:59').getTime() : 0;
                const detFilt = dHist.lista.filter(it => {
                    if (fromTs && it.ts < fromTs) return false;
                    if (toTs && it.ts > toTs) return false;
                    if (q) {
                        const hay = `${it.placas} ${it.folio} ${it.tec} ${it.cliente} ${it.modelo} ${it.servicio} ${it.comentario}`.toLowerCase();
                        if (!hay.includes(q)) return false;
                    }
                    return true;
                });
                detEl.innerHTML = detFilt.length ? detFilt.slice(0, 40).map((it, idx) => `
                    <button type="button" class="unit-card ${it.factMant ? 'ok' : 'info'}" data-td-idx="${idx}">
                        <div class="unit-top"><span class="unit-title">${M.esc(it.modelo)} · ${M.esc(it.placas)}</span><span class="unit-tag ${it.factMant ? 'ok' : 'info'}">${it.costoMo > 0 ? M.fmtMoney.format(it.costoMo) : fmtMin(it.mins)}</span></div>
                        <div class="unit-sub">${M.esc(it.fecha)} · ${M.esc(it.tec)} · ${M.esc(it.servKm)}</div>
                        <div class="unit-desc">${M.esc(it.comentario || it.servicio)}</div>
                    </button>
                `).join('') : `<div class="empty-state">Sin resultados en el historial para "${M.esc(q)}".</div>`;

                detEl.querySelectorAll('[data-td-idx]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const it = detFilt[parseInt(btn.dataset.tdIdx, 10)];
                        if (!it) return;
                        const bitTxt = it.bitacora.length ? it.bitacora.map(b => `${b.tipo === 'pausa' ? '[Pausa]' : '[OK]'} [${b.fecha || ''} ${b.hora || ''}] ${b.motivo ? b.motivo + ': ' : ''}${b.comentario || ''}`).join('\n') : it.comentario;
                        M.openSheet({
                            title: `${it.modelo} · ${it.placas}`,
                            sub: `${it.cliente} · ${it.fecha} · Folio ${it.folio}`,
                            cells: [
                                { label: 'Técnico', value: it.tec },
                                { label: 'Categoría', value: it.servKm },
                                { label: 'Duración Neta', value: fmtMin(it.mins) },
                                { label: 'Destajo MO', value: it.costoMo > 0 ? M.fmtMoneyDec.format(it.costoMo) : (it.factMant ? 'Fact. sin sábana' : 'Pendiente') }
                            ],
                            blocks: [{ label: 'Servicio', value: it.servicio }, { label: 'Reporte Técnico', value: bitTxt }]
                        });
                    });
                });
            }
        }

        // 4C. Análisis de Tiempos (Por Técnico con Mant/Diag/Rep + Global Mant + Modelo × Servicio)
        const rangoT = M.state.filtroTallerTiemposRango || 'corte';
        const dTiempos = rangoT === 'historico' ? calcularDestajoYTiempos('historico') : d;
        const modoT = M.state.filtroTallerTiempos || 'tecnico';
        const conT = dTiempos.lista.filter(x => x.mins > 0);
        const modWrap = M.$('mTalModeloFilterWrap');
        if (modWrap) modWrap.classList.toggle('oculto', modoT !== 'modelo');

        const tEl = M.$('mTalTiemposList');
        if (tEl) {
            if (!conT.length) {
                M.setTxt('mTalTiemposSub', dTiempos.rango.label);
                tEl.innerHTML = `<div class="empty-state">Sin tiempos medidos en ${M.esc(dTiempos.rango.label)}.</div>`;
            } else if (modoT === 'tecnico') {
                M.setTxt('mTalTiemposTitulo', 'Tiempos Promedio por Técnico');
                M.setTxt('mTalTiemposSub', `${dTiempos.rango.label} · Mant. · Diag. · Rep.`);
                const tecsConT = dTiempos.tecnicos.filter(t => t.minsAll.length);
                tEl.innerHTML = tecsConT.map(t => `
                    <div class="tech-time-card">
                        <div class="tech-time-head">
                            <strong>${M.esc(t.tec)}</strong>
                            <span>${t.minsAll.length} med. · Global ${fmtMin(prom(t.minsAll))}</span>
                        </div>
                        <div class="tech-time-grid">
                            <div class="tech-time-cell">
                                <span>Mantenimiento</span>
                                <strong class="txt-ok">${fmtMin(prom(t.minsMant))}</strong>
                                <small>${t.minsMant.length ? `${t.minsMant.length} srv · ${fmtMin(Math.min(...t.minsMant))}–${fmtMin(Math.max(...t.minsMant))}` : 'Sin datos'}</small>
                            </div>
                            <div class="tech-time-cell">
                                <span>Diagnóstico</span>
                                <strong class="txt-warn">${fmtMin(prom(t.minsDiag))}</strong>
                                <small>${t.minsDiag.length ? `${t.minsDiag.length} srv · ${fmtMin(Math.min(...t.minsDiag))}–${fmtMin(Math.max(...t.minsDiag))}` : 'Sin datos'}</small>
                            </div>
                            <div class="tech-time-cell">
                                <span>Reparación</span>
                                <strong class="txt-info">${fmtMin(prom(t.minsRep))}</strong>
                                <small>${t.minsRep.length ? `${t.minsRep.length} srv · ${fmtMin(Math.min(...t.minsRep))}–${fmtMin(Math.max(...t.minsRep))}` : 'Sin datos'}</small>
                            </div>
                        </div>
                    </div>
                `).join('');
            } else if (modoT === 'global') {
                M.setTxt('mTalTiemposTitulo', 'Tabla Global de Tiempos · Mantenimientos');
                M.setTxt('mTalTiemposSub', `${dTiempos.rango.label} · 10k a 100k+`);
                const soloMant = conT.filter(x => x.esMant);
                if (!soloMant.length) {
                    tEl.innerHTML = `<div class="empty-state">Sin mantenimientos con tiempo registrado en este rango.</div>`;
                } else {
                    const grp = new Map();
                    soloMant.forEach(x => {
                        if (!grp.has(x.servKm)) grp.set(x.servKm, { serv: x.servKm, ord: x.kmOrden, mins: [] });
                        grp.get(x.servKm).mins.push(x.mins);
                    });
                    const filas = Array.from(grp.values()).sort((a, b) => a.ord - b.ord);
                    const allM = soloMant.map(x => x.mins);
                    tEl.innerHTML = `<div class="m-data-table-wrap"><table class="m-data-table">
                        <thead><tr><th>Servicio</th><th class="num">#</th><th class="num">Prom.</th><th class="num">Mín–Máx</th></tr></thead>
                        <tbody>${filas.map(f => `<tr>
                            <td><strong>${M.esc(f.serv)}</strong></td>
                            <td class="num">${f.mins.length}</td>
                            <td class="num"><strong class="txt-ok">${fmtMin(prom(f.mins))}</strong></td>
                            <td class="num td-sub">${fmtMin(Math.min(...f.mins))}–${fmtMin(Math.max(...f.mins))}</td>
                        </tr>`).join('')}</tbody>
                        <tfoot><tr>
                            <td>Global Mant.</td>
                            <td class="num">${allM.length}</td>
                            <td class="num txt-ok">${fmtMin(prom(allM))}</td>
                            <td class="num td-sub">${fmtMin(Math.min(...allM))}–${fmtMin(Math.max(...allM))}</td>
                        </tr></tfoot>
                    </table></div>`;
                }
            } else {
                M.setTxt('mTalTiemposTitulo', 'Tiempos por Modelo y Servicio');
                M.setTxt('mTalTiemposSub', `${dTiempos.rango.label} · Mantenimientos, Diag. y Rep.`);
                const modelos = Array.from(new Set(conT.map(x => x.modelo))).sort((a, b) => a.localeCompare(b, 'es'));
                const selEl = M.$('mTalModeloSel');
                if (selEl) {
                    const cur = M.state.filtroTallerModelo || 'ALL';
                    const opts = [`<option value="ALL">Todos los modelos (${modelos.length})</option>`]
                        .concat(modelos.map(m => `<option value="${M.esc(m)}"${m === cur ? ' selected' : ''}>${M.esc(m)}</option>`));
                    selEl.innerHTML = opts.join('');
                    if (cur !== 'ALL' && !modelos.includes(cur)) {
                        M.state.filtroTallerModelo = 'ALL';
                        selEl.value = 'ALL';
                    }
                }
                const modSel = M.state.filtroTallerModelo || 'ALL';
                const filt = modSel === 'ALL' ? conT : conT.filter(x => x.modelo === modSel);
                const grp = new Map();
                filt.forEach(x => {
                    const k = `${x.modelo}|||${x.servKm}`;
                    if (!grp.has(k)) grp.set(k, { modelo: x.modelo, serv: x.servKm, ord: x.kmOrden, mins: [] });
                    grp.get(k).mins.push(x.mins);
                });
                const filas = Array.from(grp.values()).sort((a, b) => a.modelo.localeCompare(b.modelo, 'es') || a.ord - b.ord);
                if (!filas.length) {
                    tEl.innerHTML = `<div class="empty-state">Sin registros para este modelo.</div>`;
                } else {
                    const allM = filt.map(x => x.mins);
                    tEl.innerHTML = `<div class="m-data-table-wrap"><table class="m-data-table">
                        <thead><tr><th>${modSel === 'ALL' ? 'Modelo / Servicio' : 'Servicio'}</th><th class="num">#</th><th class="num">Prom.</th><th class="num">Mín–Máx</th></tr></thead>
                        <tbody>${filas.map(f => `<tr>
                            <td>${modSel === 'ALL' ? `<strong>${M.esc(f.modelo)}</strong><br><span class="td-sub">${M.esc(f.serv)}</span>` : `<strong>${M.esc(f.serv)}</strong>`}</td>
                            <td class="num">${f.mins.length}</td>
                            <td class="num"><strong class="txt-ok">${fmtMin(prom(f.mins))}</strong></td>
                            <td class="num td-sub">${fmtMin(Math.min(...f.mins))}–${fmtMin(Math.max(...f.mins))}</td>
                        </tr>`).join('')}</tbody>
                        <tfoot><tr>
                            <td>${modSel === 'ALL' ? 'Total' : M.esc(modSel)}</td>
                            <td class="num">${allM.length}</td>
                            <td class="num txt-ok">${fmtMin(prom(allM))}</td>
                            <td class="num td-sub">${fmtMin(Math.min(...allM))}–${fmtMin(Math.max(...allM))}</td>
                        </tr></tfoot>
                    </table></div>`;
                }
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
            `).join('') : `<div class="empty-state">Sin omisiones de asesores en este corte.</div>`;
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
                const tag = pend ? (esConf ? 'CONSEGUIDA' : (esGrupo ? 'EQUIPO' : 'PENDIENTE')) : `Enterado ${m.atendidoHora || ''}`.trim();
                return `<div class="unit-card ${sev}" style="cursor:default;">
                    <div class="unit-top"><span class="unit-title">${M.esc(m.deNombre || 'Refacciones')} · Folio ${M.esc(m.folio || '—')}</span><span class="unit-tag ${sev}">${M.esc(tag)}</span></div>
                    <div class="unit-sub">${M.esc([m.cliente, M.modeloCorto(m.vehiculo), m.placas, m.hora].filter(Boolean).join(' · '))}</div>
                    <div class="unit-desc" style="-webkit-line-clamp:4;">${M.esc(m.texto || '')}</div>
                    <div class="unit-actions">
                        ${esGrupo ? `<button type="button" class="btn-soft-sm" data-chat-lepa-idx="${idx}">Ver Estado e Hilo</button>` : ''}
                        ${pend ? `<button type="button" class="btn-dark-sm" data-ent-id="${M.esc(m.id)}">Marcar Enterado</button>` : ''}
                    </div>
                </div>`;
            }).join('') : `<div class="empty-state">${M.state.filtroAlertasTab === 'pendientes' ? 'Todo al corriente. Sin alertas pendientes.' : 'Sin historial LEPA.'}</div>`;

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
                    <div class="unit-top"><span class="unit-title">${M.esc(a.cliente || a.Cliente || 'Cliente')}</span><span class="unit-tag ok">${M.fmtMoney.format(M.parseNum(a.monto || a.total || a.precio))}</span></div>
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
            .catch(() => { M.showToast('Error al actualizar'); if (btn) { btn.disabled = false; btn.textContent = 'Marcar Enterado'; } })
            .finally(() => idsAtendiendo.delete(id));
    }
    // #endregion

    // #region 3. REGISTRO INMEDIATO Y EVENTOS
    if (window.MKPI) {
        window.MKPI.calcularTallerVivo = calcularTallerVivo;
        window.MKPI.renderOrdenes = renderOrdenes;
        window.MKPI.renderTaller = renderTaller;
        window.MKPI.calcularPsfu = calcularPsfu;
        window.MKPI.renderCalidad = renderCalidad;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const M = getM();
        if (!M) return;

        // Órdenes independiente: semáforo, buscador y limpiar filtros
        document.querySelectorAll('[data-ordsem]').forEach(btn => btn.addEventListener('click', () => {
            M.haptic?.(8);
            const s = btn.dataset.ordsem;
            M.state.filtroOrdenesSem = (M.state.filtroOrdenesSem === s) ? '' : s;
            renderOrdenes();
        }));
        M.$('ordMobBuscar')?.addEventListener('input', renderOrdenes);
        M.$('ordMobBuscarClear')?.addEventListener('click', () => {
            const inp = M.$('ordMobBuscar');
            if (inp) { inp.value = ''; inp.focus(); }
            renderOrdenes();
        });
        M.$('btnOrdLimpiarFiltro')?.addEventListener('click', () => {
            M.haptic?.(8);
            M.state.filtroOrdenesDepto = '';
            M.state.filtroOrdenesSem = '';
            const inp = M.$('ordMobBuscar');
            if (inp) inp.value = '';
            renderOrdenes();
        });

        // Taller: cortes, buscador global y tiempos (rango + modo + modelo)
        document.querySelectorAll('#tallerCorteFiltro .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#tallerCorteFiltro .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroTallerCorte = ch.dataset.corte; renderTaller();
        }));

        document.querySelectorAll('#tallerTiemposRango .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#tallerTiemposRango .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroTallerTiemposRango = ch.dataset.tr; renderTaller();
        }));

        document.querySelectorAll('#tallerTiemposModo .seg-btn').forEach(ch => ch.addEventListener('click', () => {
            M.haptic?.(8);
            document.querySelectorAll('#tallerTiemposModo .seg-btn').forEach(x => x.classList.remove('activa'));
            ch.classList.add('activa'); M.state.filtroTallerTiempos = ch.dataset.tm; renderTaller();
        }));

        M.$('mTalModeloSel')?.addEventListener('change', (e) => {
            M.state.filtroTallerModelo = e.target.value || 'ALL';
            renderTaller();
        });

        M.$('mTalBuscar')?.addEventListener('input', renderTaller);
        M.$('btnMobTalHistBuscar')?.addEventListener('click', renderTaller);
        M.$('btnMobTalHistLimpiar')?.addEventListener('click', () => {
            if (M.$('mTalHistFrom')) M.$('mTalHistFrom').value = '';
            if (M.$('mTalHistTo')) M.$('mTalHistTo').value = '';
            if (M.$('mTalBuscar')) M.$('mTalBuscar').value = '';
            renderTaller();
        });
        M.$('mTalBuscarClear')?.addEventListener('click', () => {
            const inp = M.$('mTalBuscar');
            if (inp) { inp.value = ''; inp.focus(); }
            renderTaller();
        });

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
