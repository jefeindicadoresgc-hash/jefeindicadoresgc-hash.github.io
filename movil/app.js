(() => {
    'use strict';

    // #region 1. CONFIGURACIÓN 4 BASES FIREBASE (IDÉNTICAS A ESCRITORIO)
    const CONFIG_ORDENES = {
        apiKey: "AIzaSyCNnyVRFkdclX8SFTbilAmC05cXy63Me64",
        authDomain: "tablero-servicio-hyundai.firebaseapp.com",
        databaseURL: "https://tablero-servicio-hyundai-default-rtdb.firebaseio.com",
        projectId: "tablero-servicio-hyundai",
        storageBucket: "tablero-servicio-hyundai.firebasestorage.app",
        messagingSenderId: "455631253850",
        appId: "1:455631253850:web:f9385b23ebb6c333a14363"
    };

    const CONFIG_PYTHON = {
        apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
        authDomain: "tablero-pruebas.firebaseapp.com",
        databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
        projectId: "tablero-pruebas",
        storageBucket: "tablero-pruebas.firebasestorage.app",
        messagingSenderId: "900913447132",
        appId: "1:900913447132:web:fd3b5cc73af4263d69b419"
    };

    const CONFIG_CRM = {
        apiKey: "AIzaSyC1DVA61DPFlbGSWr45GYqeAGg89-k5a4g",
        authDomain: "citas-hyundai-coatza.firebaseapp.com",
        projectId: "citas-hyundai-coatza",
        storageBucket: "citas-hyundai-coatza.firebasestorage.app",
        messagingSenderId: "333064695297",
        appId: "1:333064695297:web:da997c42555b2cb7bc1a00"
    };

    const CONFIG_REFACCIONES = {
        apiKey: "AIzaSyCcA4WzZolfHyfVE7YZso37iAZn5Ppt7hI",
        authDomain: "refacciones-hyundai.firebaseapp.com",
        projectId: "refacciones-hyundai",
        storageBucket: "refacciones-hyundai.firebasestorage.app",
        messagingSenderId: "866017744551",
        appId: "1:866017744551:web:32e03be4b8152f504aad82"
    };

    const VALID_PINS = ['0520', '2099'];
    const PIN_STORAGE_KEY = 'kpi_hyundai_movil_auth_v1';
    const MESES_MAYUS = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
    const LINEAS_COMPRA = [
        { id: 'mobis', dbKey: 'MOBIS', label: 'MOBIS' },
        { id: 'semi', dbKey: 'SEMI-SINTETICO', label: 'SEMI-SINT' },
        { id: 'sint', dbKey: 'SINTETICO', label: 'SINTÉTICO' },
        { id: 'wurth', dbKey: 'WURTH', label: 'WURTH' },
        { id: 'llantas', dbKey: 'LLANTAS', label: 'LLANTAS' },
        { id: 'acc', dbKey: 'ACCESORIOS', label: 'ACCESORIOS' }
    ];

    const LEPA_SVG = `<svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden="true">
        <circle cx="32" cy="34" r="24" fill="#e0f2fe"/>
        <ellipse cx="32" cy="40" rx="18" ry="15" fill="#9a5b2c" stroke="#1e293b" stroke-width="2.6"/>
        <ellipse cx="32" cy="41" rx="13" ry="11" fill="#fde68a" stroke="#1e293b" stroke-width="2"/>
        <path d="M24 35h16M23 42h18M32 30v22" stroke="#b45309" stroke-width="1.5" opacity=".7"/>
        <circle cx="32" cy="23" r="14" fill="#38bdf8" stroke="#1e293b" stroke-width="2.6"/>
        <path d="M19 19h11l2 3 2-3h11v6c0 3-2.5 5-6 5h-4c-2 0-3-1-3-2 0 1-1 2-3 2h-4c-3.5 0-6-2-6-5z" fill="#0f172a"/>
        <path d="M22 21h5M37 21h5" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" opacity=".75"/>
        <path d="M27 31c2.5 2 7.5 2 10 0" fill="none" stroke="#1e293b" stroke-width="2.2" stroke-linecap="round"/>
    </svg>`;

    const MESES_CORTOS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

    const SUBTABS_CONFIG = {
        inicio: { titulo: 'Postventa', tabs: [] },
        resumen: { titulo: 'Resumen del Día', tabs: [] },
        citas: {
            titulo: 'Citas',
            tabs: [
                { id: 'prepiking', el: 'sub-cit-prepiking', label: 'Prepiking' },
                { id: 'noshow', el: 'sub-cit-noshow', label: 'No Show' },
                { id: 'citas', el: 'sub-cit-citas', label: 'Indicadores' },
                { id: 'auditoria', el: 'sub-cit-auditoria', label: 'Auditoría' }
            ]
        },
        ordenes: { titulo: 'Órdenes', tabs: [] },
        taller: {
            titulo: 'Taller',
            tabs: [
                { id: 'vivo', el: 'sub-tal-vivo', label: 'En Vivo' },
                { id: 'destajo', el: 'sub-tal-destajo', label: 'Destajo' },
                { id: 'tiempos', el: 'sub-tal-tiempos', label: 'Tiempos' }
            ]
        },
        gestion: {
            titulo: 'Gestión',
            tabs: [
                { id: 'rentabilidad', el: 'sub-fin-rentabilidad', label: 'Rentabilidad' },
                { id: 'refacciones', el: 'sub-fin-refacciones', label: 'Refacciones' },
                { id: 'asesores', el: 'sub-fin-asesores', label: 'Asesores' },
                { id: 'vp', el: 'sub-fin-vp', label: 'Ventas Perdidas' },
                { id: 'psfu', el: 'sub-cal-psfu', label: 'PSFU' },
                { id: 'lepa', el: 'sub-cal-lepa', label: 'LEPA / Adic.' },
                { id: 'tareas', el: 'sub-cal-tareas', label: 'Tareas' },
                { id: 'gaeseon', el: 'sub-cal-gaeseon', label: 'Idea Gaeseon' }
            ]
        }
    };

    const fmtMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
    const fmtMoneyDec = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    // #endregion

    // #region 2. ESTADO GLOBAL Y UTILIDADES COMPARTIDAS (window.MKPI)
    const state = {
        mes: String(new Date().getMonth() + 1).padStart(2, '0'),
        anio: String(new Date().getFullYear()),
        vista: 'inicio',
        subVista: { citas: 'prepiking', taller: 'vivo', gestion: 'rentabilidad' },
        filtroCitasTipo: 'todos',
        filtroPrep: 'hoy',
        filtroPrepRef: 'all',
        filtroNoShow: 'all',
        filtroOrdenesDepto: '',
        filtroOrdenesSem: '',
        filtroVp: 'ALL',
        filtroTallerCorte: 'mes',
        filtroTallerTiempos: 'tecnico',
        filtroTallerTiemposRango: 'corte',
        filtroTallerModelo: 'ALL',
        filtroPsfuCorte: new Date().getDate() <= 16 ? 'Q1' : 'Q2',
        filtroAlertasTab: 'pendientes',
        snapshot: null,
        asesoresLive: null,
        costosMoMap: new Map(),
        facturasMtoSabanaMap: new Map(),
        refaccionesManual: null,
        refaccionesRespaldo: null,
        accesoriosRaw: null,
        almacenCache: null,
        almacenCargando: false,
        cotizacionesVinMap: new Map(),
        citasRaw: {},
        adicionalesTallerRaw: {},
        adicionalesVendidosRaw: {},
        historialRaw: {},
        psfuAgregadosRaw: {},
        ordenesFactRaw: {},
        kpiTallerRaw: {},
        mensajesLepa: [],
        conversaciones: {},
        ordenesExcel: [],
        ordenesFecha: '',
        notasOrdenes: {},
        auditoriaFecha: '',
        auditoriaDoc: null,
        auditoriaMes: [],
        charts: {},
        fbIniciado: false
    };

    const fb = { dbOrdenes: null, dbPython: null, fsPython: null, fsCRM: null, fsRef: null };
    let refRefManual = null, refRefResp = null, refAcc = null, refAdicMes = null;

    const $ = (id) => document.getElementById(id);
    function setTxt(id, txt) { const el = $(id); if (el) el.textContent = txt; }
    function parseNum(v) {
        if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
        if (v === null || v === undefined) return 0;
        const n = parseFloat(String(v).replace(/[^0-9.-]+/g, ''));
        return Number.isFinite(n) ? n : 0;
    }
    function esc(s) {
        return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function showToast(msg) {
        const t = $('mToast');
        if (!t) return;
        t.textContent = msg;
        t.classList.add('visible');
        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.classList.remove('visible'), 2500);
    }
    function hoyDate() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    function dateToInt(d) { return (!d || isNaN(d.getTime())) ? 0 : d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
    function formatDMY(d) { return (!d || isNaN(d.getTime())) ? '—' : `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; }
    function formatISO(d) { return (!d || isNaN(d.getTime())) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    function horaAhora() { return new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); }
    function esMesActual() { const h = new Date(); return state.mes === String(h.getMonth() + 1).padStart(2, '0') && state.anio === String(h.getFullYear()); }

    function parseFecha(raw, fallbackYear) {
        if (!raw && raw !== 0) return null;
        if (typeof raw === 'number') {
            if (raw > 100000000000) { const d = new Date(raw); return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
            const u = new Date(Math.round((raw - 25569) * 86400 * 1000));
            return isNaN(u.getTime()) ? null : new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
        }
        const s = String(raw).trim();
        if (!s) return null;
        if (/^\d{12,13}$/.test(s)) { const d = new Date(Number(s)); return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
        const mIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (mIso) return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
        const mDmy = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
        if (mDmy) {
            let y = mDmy[3] ? parseInt(mDmy[3], 10) : (fallbackYear || new Date().getFullYear());
            if (y < 100) y += 2000;
            return new Date(y, parseInt(mDmy[2], 10) - 1, parseInt(mDmy[1], 10));
        }
        return null;
    }

    function modeloCorto(veh) {
        const v = String(veh || '').trim();
        if (!v) return 'Unidad';
        const up = v.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const comp = up.replace(/[^A-Z0-9]/g, '');
        if (comp.includes('CRETAGRAND')) return 'CRETA GRAND';
        if (comp.includes('CRETA')) return 'CRETA';
        if (comp.includes('GRANDI10') || (up.includes('GRAND') && up.includes('10'))) return 'GRAND i10';
        for (const m of ['SANTA FE', 'HB20', 'TUCSON', 'ELANTRA', 'ACCENT', 'PALISADE', 'STARIA', 'IONIQ', 'KONA', 'SONATA', 'VENUE']) {
            if (up.includes(m)) return m;
        }
        return up.split(/\s+/).slice(0, 2).join(' ');
    }

    function normAsesor(raw) {
        const s = String(raw || '').replace(/\[.*?\]/g, '').trim();
        const u = s.toUpperCase();
        if (!u) return 'Sin asignar';
        if (u.includes('JARED')) return 'Luis Jared';
        if (u.includes('EUGENIA')) return 'Eugenia Narcia';
        return s.split(/\s+/).slice(0, 2).map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
    }

    function esSinCita(c) {
        if (!c) return false;
        if (c.es_sin_cita || c.sin_cita || c.origen === 'sin_cita') return true;
        const t = String(c.tipo_ingreso || c.TipoIngreso || c.tipo || '').toUpperCase();
        const f = String(c.Folio || c.folio || '').toUpperCase();
        return t.includes('SIN CITA') || f.startsWith('SC-') || f.startsWith('SINCITA');
    }

    function esNoShow(c) {
        if (!c) return false;
        if (c.no_show === true) return true;
        const e = String(c.estado || c.estatus || '').toUpperCase().trim();
        const a = String(c.asistio || '').toLowerCase().trim();
        return e === 'NO_SHOW' || e === 'NO SHOW' || a === 'no' || a === 'no show';
    }

    function esRecibidoCita(c) {
        if (!c || esNoShow(c)) return false;
        if (c.asistio === true || c.llego === true || Boolean(c.hora_llegada)) return true;
        const a = String(c.asistio || '').toLowerCase().trim();
        return a === 'sí' || a === 'si' || a.startsWith('sí ') || a.startsWith('si ') || a.startsWith('asist') || a.startsWith('lleg');
    }

    function esReagendada(c) {
        if (!c) return false;
        if (c.reagendada || c.reagendado || c.reprogramada) return true;
        const r = String(c.reagendo || '').toLowerCase().trim();
        if (r === 'sí' || r === 'si' || r === 'yes') return true;
        return `${c.estado_seguimiento || ''} ${c.estatus_citas || ''}`.toUpperCase().includes('REAGEND');
    }

    function clasificarServicioCita(c) {
        const cat = String(c?.categoria || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (cat.includes('mantenimiento')) return 'mantenimiento';
        if (cat.includes('diagnostico')) return 'diagnostico';
        if (cat.includes('reparacion')) return 'reparacion';
        const txt = `${c?.Servicio || c?.servicio || ''} ${c?.TipoIngreso || c?.tipo_ingreso || ''}`
            .toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (/DIAGN|REVISI|FALLA|RUIDO|TESTIGO|CHECK\s*ENGINE|VIBRA|SCANNER|ESCANER|NO\s+PRENDE|GARANT/.test(txt)) return 'diagnostico';
        if (/REPARA|BALATA|FRENO|AMORTIG|SUSPEN|CLUTCH|TRANSMIS|BATERIA|BANDA|HOJALAT|PINTURA|ALINEACION|BALANCEO|LLANTA|CLIMA/.test(txt)) return 'reparacion';
        return 'mantenimiento';
    }

    function construirSemanasMes(mesStr, anioStr) {
        const mesIdx = parseInt(mesStr, 10) - 1;
        const anio = parseInt(anioStr, 10);
        const totalDias = new Date(anio, mesIdx + 1, 0).getDate();
        const pad = n => String(n).padStart(2, '0');
        const arr = [];
        let ini = 1, num = 1;
        while (ini <= totalDias) {
            const d0 = new Date(anio, mesIdx, ini);
            const dw = d0.getDay();
            const fin = Math.min(totalDias, ini + (dw === 0 ? 0 : 7 - dw));
            arr.push({ num, diaIni: ini, diaFin: fin, label: `Sem ${num} (${pad(ini)}-${pad(fin)})`, cotizaciones: 0, monto: 0, stockOk: 0, stockNo: 0 });
            ini = fin + 1; num++;
        }
        return arr;
    }

    const VISTA_ORDEN = ['inicio', 'citas', 'ordenes', 'taller', 'gestion'];

    function openSheet({ title, sub, cells = [], blocks = [], action = null }) {
        setTxt('sheetTitle', title || 'Detalle');
        setTxt('sheetSub', sub || '');
        let html = '';
        if (cells.length) {
            html += `<div class="sheet-grid">${cells.map(c => `<div class="sheet-cell"><span>${esc(c.label)}</span><strong>${esc(c.value || '—')}</strong></div>`).join('')}</div>`;
        }
        blocks.forEach(b => {
            if (!b || !b.value) return;
            html += `<div class="sheet-block"><div class="sheet-block-lbl">${esc(b.label)}</div><div class="sheet-block-txt">${esc(b.value)}</div></div>`;
        });
        $('sheetBody').innerHTML = html;

        const foot = $('sheetFooter');
        if (foot) {
            if (action && action.label && typeof action.onClick === 'function') {
                foot.innerHTML = `<button type="button" class="btn-sheet-cta" id="btnSheetCta">${esc(action.label)}</button>`;
                foot.classList.remove('oculto');
                $('btnSheetCta')?.addEventListener('click', () => {
                    window.MKPI?.haptic?.(12);
                    action.onClick();
                });
            } else {
                foot.innerHTML = '';
                foot.classList.add('oculto');
            }
        }
        window.MKPI?.haptic?.(10);
        $('sheetBackdrop').classList.remove('oculto');
    }

    function closeSheet() { $('sheetBackdrop')?.classList.add('oculto'); }

    function asesorLetra(raw) {
        const nom = normAsesor(raw);
        const u = String(raw || nom || '').toUpperCase();
        if (u.includes('JARED')) return { letra: 'J', cls: 'j', nombre: 'Luis Jared' };
        if (u.includes('EUGENIA')) return { letra: 'E', cls: 'e', nombre: 'Eugenia Narcia' };
        const clean = nom && nom !== 'Sin asignar' ? nom.charAt(0).toUpperCase() : '—';
        return { letra: clean, cls: '', nombre: nom };
    }

    function obtenerPresupuestoCita(c) {
        if (!c) return { tiene: false, total: null, cot: null };
        const vin = String(c.VIN || c.vin || c.Serie || c.serie || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (vin && vin !== 'SV' && vin !== 'NA' && state.cotizacionesVinMap?.size) {
            const cot = state.cotizacionesVinMap.get(vin);
            if (cot) {
                const hoyIso = formatISO(hoyDate());
                const dCita = c._d || parseFecha(c.Fecha || c.fecha, parseInt(state.anio, 10));
                const citaIso = dCita ? formatISO(dCita) : '';
                if (!cot.fechaIso || cot.fechaIso === hoyIso || (citaIso && cot.fechaIso >= citaIso)) {
                    const tot = parseNum(cot.totales?.total ?? cot.total ?? 0) || null;
                    return { tiene: true, total: tot, cot };
                }
            }
        }
        const txt = `${c.Servicio || c.servicio || ''} ${c.tipo_servicio || ''} ${c.motivo || ''}`.toUpperCase();
        if (/PRESUPUESTO|COTIZACI/.test(txt) || c.tiene_presupuesto === true || c.presupuesto === true) {
            return { tiene: true, total: null, cot: null };
        }
        return { tiene: false, total: null, cot: null };
    }

    const marqueeControllers = new Map();
    function renderKpiMarquee(wrapId, trackId, stats) {
        const wrap = $(wrapId);
        const track = $(trackId);
        if (!wrap || !track) return;
        const s = stats || {};
        const items = [
            { lbl: 'Total', val: s.total ?? 0, cls: '' },
            { lbl: 'Asistieron', val: s.asistieron ?? 0, cls: 'ok' },
            { lbl: 'Pendientes', val: s.pendientes ?? 0, cls: 'info' },
            { lbl: 'No Show', val: s.noShow ?? 0, cls: 'err' },
            { lbl: 'Presupuesto', val: s.presupuesto ?? 0, cls: 'warn' },
            { lbl: 'Jared', val: s.jared ?? 0, cls: 'jared', dot: 'j', dotTxt: 'J' },
            { lbl: 'Eugenia', val: s.eugenia ?? 0, cls: 'eugenia', dot: 'e', dotTxt: 'E' }
        ];
        const buildSet = () => items.map(it => `
            <div class="km-pill ${it.cls}">
                <span class="km-pill-lbl">${it.dot ? `<span class="km-adv-dot ${it.dot}">${it.dotTxt}</span>` : ''}${esc(it.lbl)}</span>
                <strong>${it.val}</strong>
            </div>
        `).join('');
        const htmlSet = buildSet();
        track.innerHTML = htmlSet + htmlSet;

        // Iniciar movimiento continuo fluido (se pausa al tocar y reanuda automáticamente)
        if (!marqueeControllers.has(wrapId)) {
            const ctrl = { pausedUntil: 0, dragging: false, pos: 0, raf: 0 };
            const pause = () => { ctrl.dragging = true; ctrl.pausedUntil = Date.now() + 2500; };
            const resumeSoon = () => { ctrl.dragging = false; ctrl.pausedUntil = Date.now() + 2200; ctrl.pos = wrap.scrollLeft; };
            wrap.addEventListener('touchstart', pause, { passive: true });
            wrap.addEventListener('touchend', resumeSoon, { passive: true });
            wrap.addEventListener('pointerdown', pause, { passive: true });
            wrap.addEventListener('pointerup', resumeSoon, { passive: true });
            wrap.addEventListener('mouseenter', pause, { passive: true });
            wrap.addEventListener('mouseleave', resumeSoon, { passive: true });

            const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const tick = () => {
                if (!reduced && !ctrl.dragging && Date.now() >= ctrl.pausedUntil && wrap.offsetParent !== null) {
                    const half = track.scrollWidth / 2;
                    if (half > wrap.clientWidth * 0.5) {
                        ctrl.pos += 0.45;
                        if (ctrl.pos >= half) ctrl.pos -= half;
                        wrap.scrollLeft = ctrl.pos;
                    }
                } else if (ctrl.dragging) {
                    ctrl.pos = wrap.scrollLeft;
                }
                ctrl.raf = requestAnimationFrame(tick);
            };
            ctrl.raf = requestAnimationFrame(tick);
            marqueeControllers.set(wrapId, ctrl);
        }
    }

    function renderChart(key, canvasId, config) {
        if (typeof Chart === 'undefined') return;
        const cv = $(canvasId);
        if (!cv) return;
        Chart.defaults.color = '#6E6E73';
        Chart.defaults.borderColor = 'rgba(0, 0, 0, 0.06)';
        if (Chart.defaults.font) Chart.defaults.font.family = "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
        if (state.charts[key]) {
            try { state.charts[key].destroy(); } catch {}
        }
        state.charts[key] = new Chart(cv.getContext('2d'), config);
    }
    // #endregion

    // #region 3. NAVEGACIÓN 5 PESTAÑAS + REPISA + SELECTORES INTERNOS
    function actualizarNavPill(vista) {
        const pill = $('navActivePill');
        if (!pill) return;
        const navKey = vista === 'resumen' ? 'inicio' : vista;
        const idx = Math.max(0, VISTA_ORDEN.indexOf(navKey));
        pill.style.transform = `translateX(${idx * 100}%)`;
    }

    function actualizarEtiquetaPeriodo() {
        const idx = Math.max(0, parseInt(state.mes, 10) - 1);
        const mesC = MESES_CORTOS[idx] || state.mes;
        setTxt('periodChipLabel', `${mesC} ${state.anio}`);
    }

    function renderSubtabs(vista) {
        const cfg = SUBTABS_CONFIG[vista];
        if (!cfg || !cfg.tabs.length) return;
        const subActiva = state.subVista[vista] || cfg.tabs[0].id;
        state.subVista[vista] = subActiva;

        document.querySelectorAll(`[data-view-target="${vista}"][data-subtab]`).forEach(btn => {
            btn.classList.toggle('activa', btn.dataset.subtab === subActiva);
        });

        cfg.tabs.forEach(t => {
            const el = $(t.el);
            if (el) el.classList.toggle('activa', t.id === subActiva);
        });
    }

    function cambiarVista(vista, subForzada = null) {
        if (vista === 'finanzas' || vista === 'calidad') vista = 'gestion';
        if (vista === 'taller' && subForzada === 'ordenes') {
            vista = 'ordenes';
            subForzada = null;
        }
        if (vista === 'gestion' && subForzada === 'adicionales') {
            subForzada = 'lepa';
            state.filtroAlertasTab = 'adicionales';
        }
        if (!SUBTABS_CONFIG[vista]) return;
        const prevNav = state.vista === 'resumen' ? 'inicio' : state.vista;
        const nextNav = vista === 'resumen' ? 'inicio' : vista;
        const prevIdx = VISTA_ORDEN.indexOf(prevNav);
        const nextIdx = VISTA_ORDEN.indexOf(nextNav);
        const dirCls = prevIdx === nextIdx ? '' : (nextIdx > prevIdx ? 'dir-right' : 'dir-left');

        state.vista = vista;
        if (subForzada && SUBTABS_CONFIG[vista].tabs.some(t => t.id === subForzada)) {
            state.subVista[vista] = subForzada;
        }
        setTxt('headerTitle', SUBTABS_CONFIG[vista].titulo);
        const enRepisa = vista === 'inicio';
        $('btnBackShelf')?.classList.toggle('oculto', enRepisa);
        $('headerLogoMark')?.classList.toggle('oculto', !enRepisa);
        window.MKPI?.haptic?.(8);

        document.querySelectorAll('.m-view').forEach(sec => {
            const esAct = sec.id === `view-${vista}`;
            sec.classList.remove('dir-left', 'dir-right');
            sec.classList.toggle('activa', esAct);
            if (esAct && dirCls) sec.classList.add(dirCls);
        });
        document.querySelectorAll('.nav-item').forEach(btn => btn.classList.toggle('activa', btn.dataset.view === nextNav));
        actualizarNavPill(vista);

        renderSubtabs(vista);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        dispararRenderVistaActiva();
    }

    function dispararRenderVistaActiva() {
        const v = state.vista;
        const sub = state.subVista[v];
        if (v === 'inicio' || v === 'resumen') { renderInicio(); return; }
        if (v === 'citas') {
            if (sub === 'prepiking') window.MKPI.renderPrepiking?.();
            else if (sub === 'noshow') window.MKPI.renderNoShowMovil?.();
            else if (sub === 'citas') window.MKPI.renderCitas?.();
            else if (sub === 'auditoria') window.MKPI.cargarAuditoria?.();
            return;
        }
        if (v === 'ordenes') {
            window.MKPI.renderOrdenes?.();
            return;
        }
        if (v === 'taller') {
            window.MKPI.renderTaller?.();
            return;
        }
        if (v === 'gestion') {
            if (sub === 'rentabilidad') renderRentabilidad();
            else if (sub === 'refacciones') {
                renderRefacciones();
                cargarAlmacenLazy(false);
            }
            else if (sub === 'asesores') window.MKPI.renderAsesores?.();
            else if (sub === 'vp') window.MKPI.renderVentasPerdidas?.();
            else if (sub === 'psfu' || sub === 'lepa') window.MKPI.renderCalidad?.();
            else if (sub === 'tareas') window.HyundaiGerenciaMovilHubs?.refreshTasks?.();
            else if (sub === 'gaeseon') window.HyundaiGerenciaMovilHubs?.refreshGaeseon?.();
        }
    }
    // #endregion

    // #region 4. FIREBASE CONEXIÓN Y STREAMS
    function setSyncStatus(ok, txt) {
        $('liveDot')?.classList.toggle('offline', !ok);
        setTxt('headerSync', txt);
    }

    function iniciarFirebase() {
        if (state.fbIniciado || typeof firebase === 'undefined') return;
        state.fbIniciado = true;

        try {
            if (!firebase.apps.length) firebase.initializeApp(CONFIG_ORDENES);
            fb.dbOrdenes = firebase.database();

            const getApp = (cfg, name) => {
                try { return firebase.initializeApp(cfg, name); } catch { return firebase.app(name); }
            };
            const appPy = getApp(CONFIG_PYTHON, 'AppPythonMovil');
            fb.dbPython = appPy.database();
            fb.fsPython = appPy.firestore();

            const appCRM = getApp(CONFIG_CRM, 'AppCRMMovil');
            fb.fsCRM = appCRM.firestore();

            const appRef = getApp(CONFIG_REFACCIONES, 'AppRefMovil');
            fb.fsRef = appRef.firestore();

            suscribirGlobales();
            cargarDatosMes();
            if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                window.dispatchEvent(new CustomEvent('mkpi-firebase-ready'));
            }
        } catch (err) {
            console.error('Error Firebase móvil:', err);
            setSyncStatus(false, 'Error de conexión');
        }
    }

    function extraerCostosMo(docs) {
        const mapa = new Map();
        const facMto = new Map();
        const normFac = f => {
            const raw = String(f || '').trim().toUpperCase();
            return raw.replace(/\D/g, '').replace(/^0+/, '') || raw;
        };

        const acum = docs.costos_mo_facturas;
        if (acum && typeof acum === 'object') {
            Object.entries(acum).forEach(([k, v]) => {
                if (!v || typeof v !== 'object') return;
                const kf = normFac(v.factura || k);
                if (!kf) return;
                const mto = parseNum(v.costo_mto);
                const rep = parseNum(v.costo_rep);
                mapa.set(kf, { mto, rep, total: parseNum(v.costo_total_mo) || (mto + rep), desc: v.descripcion_mto || '' });
                if (v.tiene_mantenimiento || mto > 0) facMto.set(kf, true);
            });
        }

        Object.entries(docs).forEach(([id, filas]) => {
            if (!id.startsWith('snap_crudo_') || !Array.isArray(filas)) return;
            filas.forEach(r => {
                if (!r) return;
                const clas = String(r.CLASIFICACION || r.clasificacion || '').toUpperCase();
                const esMto = clas.includes('MANTENIMIENTO');
                const esRep = clas.includes('REPARACION') || clas.includes('REPARACIÓN') || (!esMto && (clas.startsWith('MO ') || clas.startsWith('MO DE ')));
                if (!esMto && !esRep) return;
                const kf = normFac(r['NO.FACTURA'] || r.NO_FACTURA || r.factura);
                if (!kf) return;
                if (esMto) facMto.set(kf, true);
                if (mapa.has(kf)) return;
                const cTot = parseNum(r['COSTO TOTAL'] ?? r.COSTO_TOTAL ?? 0) || (parseNum(r['COSTO UNI.'] ?? 0) * parseNum(r['CANT./HRS.'] ?? 0));
                const prev = mapa.get(kf) || { mto: 0, rep: 0, total: 0, desc: '' };
                if (esMto) { prev.mto += cTot; if (!prev.desc) prev.desc = String(r.DESCRIPCION || r.descripcion || ''); }
                else prev.rep += cTot;
                prev.total = prev.mto + prev.rep;
                mapa.set(kf, prev);
            });
        });

        state.costosMoMap = mapa;
        state.facturasMtoSabanaMap = facMto;
    }

    let ultimoExcelMetaTokenMovil = null;
    let movilPoller = null;
    let cotizacionesCargadasUnaVez = false;

    async function refrescarDatosOperativos(forzar = false) {
        if (!fb.dbPython || !fb.dbOrdenes || !fb.fsPython) return;
        const claveMesOrd = `${state.anio}_${state.mes}`;

        const fetchFsQueryOnce = (queryRef) => {
            if (!queryRef) return Promise.resolve({ empty: true, forEach: () => {} });
            if (typeof queryRef.get === 'function') return queryRef.get();
            if (typeof queryRef.onSnapshot === 'function') {
                return new Promise((resolve, reject) => {
                    let unsub = null;
                    let settled = false;
                    try {
                        unsub = queryRef.onSnapshot(
                            (snap) => {
                                if (settled) return;
                                settled = true;
                                if (typeof unsub === 'function') {
                                    try { unsub(); } catch (_) {}
                                }
                                resolve(snap || { empty: true, forEach: () => {} });
                            },
                            (err) => {
                                if (settled) return;
                                settled = true;
                                if (typeof unsub === 'function') {
                                    try { unsub(); } catch (_) {}
                                }
                                reject(err);
                            }
                        );
                        if (settled && typeof unsub === 'function') {
                            try { unsub(); } catch (_) {}
                        }
                    } catch (err) {
                        reject(err);
                    }
                });
            }
            return Promise.resolve({ empty: true, forEach: () => {} });
        };

        const tareas = [
            fb.dbPython.ref('citas_diarias').once('value').then(s => { state.citasRaw = s.val() || {}; }).catch(() => {}),
            fb.dbPython.ref('trabajos_adicionales_taller').once('value').then(s => { state.adicionalesTallerRaw = s.val() || {}; }).catch(() => {}),
            fb.dbPython.ref('historial_completado').once('value').then(s => { state.historialRaw = s.val() || {}; }).catch(() => {}),
            fb.dbPython.ref('psfu_agregados').once('value').then(s => { state.psfuAgregadosRaw = s.val() || {}; }).catch(() => {}),
            fb.dbPython.ref(`ordenes_facturadas_detalle/${claveMesOrd}`).once('value').then(s => {
                const v = s.val();
                if (v) state.ordenesFactRaw = { ...(state.ordenesFactRaw || {}), [claveMesOrd]: v };
            }).catch(() => {}),
            fb.dbPython.ref('kpi_taller').once('value').then(s => { state.kpiTallerRaw = s.val() || {}; }).catch(() => {}),
            fb.dbOrdenes.ref('notas').once('value').then(s => { state.notasOrdenes = s.val() || {}; }).catch(() => {}),
            fb.dbOrdenes.ref('excel_meta').once('value').catch(() => null).then(async (metaSnap) => {
                const meta = metaSnap && typeof metaSnap.val === 'function' ? metaSnap.val() : null;
                const token = meta ? `${meta.fecha_subida || meta.timestamp || meta.ts || meta.hash || JSON.stringify(meta)}` : null;
                if (forzar || !state.ordenesExcel.length || !token || token !== ultimoExcelMetaTokenMovil) {
                    const exSnap = await fb.dbOrdenes.ref('excel_compartido').once('value');
                    const val = exSnap.val();
                    if (val?.datos_json) {
                        try {
                            const arr = JSON.parse(val.datos_json);
                            if (Array.isArray(arr)) {
                                state.ordenesExcel = arr;
                                state.ordenesFecha = val.fecha_subida || 'Reciente';
                                ultimoExcelMetaTokenMovil = token || `${val.fecha_subida || val.ts || 'loaded'}`;
                            }
                        } catch {}
                    }
                }
            }).catch(() => {}),
            fetchFsQueryOnce(fb.fsPython.collection('comisiones_app')).then(snap => {
                const live = { caratula: {}, kpi_config: {}, kpi_data: {}, servicios: {}, historial: {} };
                const docs = {};
                snap.forEach(doc => {
                    const raw = doc.data() || {};
                    const d = raw.datos !== undefined ? raw.datos : raw;
                    docs[doc.id] = d;
                    if (doc.id === 'datos_caratula') live.caratula = d || {};
                    else if (doc.id === 'kpi_config') live.kpi_config = d || {};
                    else if (doc.id === 'kpi_data') live.kpi_data = d || {};
                    else if (doc.id === 'servicios_data') live.servicios = d || {};
                    else if (doc.id === 'historial_data') live.historial = d || {};
                });
                state.asesoresLive = live;
                extraerCostosMo(docs);
            }).catch(err => console.warn('comisiones_app:', err))
        ];

        if (fb.fsRef && (forzar || !cotizacionesCargadasUnaVez)) {
            cotizacionesCargadasUnaVez = true;
            tareas.push(
                fetchFsQueryOnce(fb.fsRef.collection('cotizaciones').orderBy('timestamp', 'desc').limit(300)).then(snap => {
                    const mapa = new Map();
                    snap.forEach(doc => {
                        const d = doc.data() || {};
                        const vin = String(d.vin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
                        if (!vin || vin === 'SV' || vin === 'NA') return;
                        const dt = parseFecha(d.fecha) || (d.timestamp?.toDate ? d.timestamp.toDate() : null);
                        const fechaIso = dt ? formatISO(dt) : '';
                        const prev = mapa.get(vin);
                        if (!prev || (fechaIso && fechaIso >= prev.fechaIso)) {
                            mapa.set(vin, { ...d, fechaIso });
                        }
                    });
                    state.cotizacionesVinMap = mapa;
                }).catch(err => console.warn('cotizaciones_ref:', err))
            );
        }

        await Promise.allSettled(tareas);
        setSyncStatus(true, `Actualizado · ${horaAhora()}`);
        renderInicio();
        dispararRenderVistaActiva();
    }

    function suscribirGlobales() {
        fb.dbPython.ref('mensajes_lepa').limitToLast(120).on('value', s => {
            const raw = s.val() || {};
            state.mensajesLepa = Object.entries(raw).map(([k, v]) => (v ? { ...v, id: v.id || k } : null)).filter(Boolean);
            renderInicio();
            if (state.vista === 'gestion' && state.subVista.gestion === 'lepa') window.MKPI.renderCalidad?.();
        });

        window.MKPI.iniciarComunicacionRealtime?.();

        if (window.HyundaiSync && typeof window.HyundaiSync.createPeriodicPoller === 'function') {
            movilPoller = window.HyundaiSync.createPeriodicPoller({
                intervalMs: 90000,
                immediate: true,
                onTick: ({ force }) => refrescarDatosOperativos(Boolean(force))
            }).start();
        } else {
            refrescarDatosOperativos(true);
            let timerId = null;
            const arm = () => {
                if (timerId) clearInterval(timerId);
                if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
                timerId = setInterval(() => {
                    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                        clearInterval(timerId);
                        timerId = null;
                        return;
                    }
                    refrescarDatosOperativos(false).catch(() => {});
                }, 90000);
                if (timerId && typeof timerId.unref === 'function') timerId.unref();
            };
            if (typeof document !== 'undefined') {
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'hidden') {
                        if (timerId) { clearInterval(timerId); timerId = null; }
                    } else {
                        arm();
                        refrescarDatosOperativos(false).catch(() => {});
                    }
                });
            }
            arm();
        }
    }

    function cargarDatosMes() {
        actualizarEtiquetaPeriodo();
        if (!fb.fsPython || !fb.dbPython) return;
        const claveFs = `${state.anio}_${state.mes}`;
        const claveRt = `${state.anio}-${state.mes}`;
        const mesNombre = MESES_MAYUS[parseInt(state.mes, 10) - 1] || 'ENERO';

        setTxt('headerSnapshotDate', 'Buscando…');

        fb.fsPython.collection('historico_mensual').doc(claveFs).get()
            .then(doc => {
                state.snapshot = doc.exists ? doc.data() : null;
                const f = state.snapshot?.fecha_registro ? String(state.snapshot.fecha_registro).split(',')[0] : 'Sin snapshot';
                setTxt('headerSnapshotDate', doc.exists ? `Snapshot: ${f}` : 'Sin snapshot');
                renderInicio();
                if (state.vista === 'gestion') dispararRenderVistaActiva();
            })
            .catch(() => setTxt('headerSnapshotDate', 'Sin conexión Firestore'));

        fb.dbPython.ref(`ordenes_facturadas_detalle/${claveFs}`).once('value').then(s => {
            const v = s.val();
            if (v) state.ordenesFactRaw = { ...(state.ordenesFactRaw || {}), [claveFs]: v };
            if (state.vista === 'taller') window.MKPI.renderTaller?.();
            if (state.vista === 'gestion' && (state.subVista.gestion === 'psfu' || state.subVista.gestion === 'lepa')) window.MKPI.renderCalidad?.();
        }).catch(() => {});

        fb.dbPython.ref(`refacciones_manual/${claveRt}`).once('value').then(s => {
            state.refaccionesManual = s.val() || null;
            aplicarManualAInputsMovil();
            renderInicio();
            if (state.vista === 'gestion' && state.subVista.gestion === 'rentabilidad') renderRentabilidad();
        }).catch(() => {});

        fb.dbPython.ref(`respaldos/${claveRt}`).once('value').then(s => {
            state.refaccionesRespaldo = s.val() || null;
            renderRefacciones();
        }).catch(() => {});

        fb.dbPython.ref(`accesorios/ventas_${state.anio}/${mesNombre}`).once('value').then(s => {
            state.accesoriosRaw = s.val() || null;
            renderAccesoriosMovil();
        }).catch(() => {});

        fb.dbPython.ref(`adicionales_vendidos/${claveRt}`).once('value').then(s => {
            state.adicionalesVendidosRaw = s.val() || {};
            if (state.vista === 'gestion' && state.subVista.gestion === 'lepa') window.MKPI.renderCalidad?.();
        }).catch(() => {});

        dispararRenderVistaActiva();
    }
    // #endregion

    // #region 5. RENTABILIDAD, RITMO 30 DÍAS Y REFACCIONES MANUAL + ALMACÉN
    function calcularRentabilidad() {
        const snap = state.snapshot || {};
        const items = Array.isArray(snap.rentabilidad?.items) ? snap.rentabilidad.items : [];
        const objGlobal = parseNum(snap.objetivoMensual) || 1000000;
        const objFila = snap.objetivosFilaMemoria || {};
        const ordMem = snap.ordenesMemoria || {};
        const anioPasMem = snap.anioPasadoMemoria || {};
        const retCfg = snap.retencionConfig || { diasLV: 22, diasSab: 4, tecnicos: 5, objMant: 300, objOrd: 250 };

        let ventaSinIva = 0, utilServ = 0;
        const divisiones = items.map(it => {
            const vSin = parseNum(it.ventaBruta) / 1.16;
            const cos = parseNum(it.costo);
            const util = it.utilidad !== undefined ? parseNum(it.utilidad) : (vSin - cos);
            const obj = parseNum(objFila[it.nombre]);
            const ord = Math.round(parseNum(ordMem[it.nombre]));
            const ap = parseNum(anioPasMem[it.nombre]);
            ventaSinIva += vSin;
            utilServ += util;
            return { nombre: it.nombre || 'División', ventaSinIva: vSin, costo: cos, utilidad: util, objetivo: obj, ordenes: ord, anioPasado: ap, alcance: obj > 0 ? (vSin / obj) * 100 : 0 };
        });
        divisiones.forEach(d => { d.partPct = ventaSinIva > 0 ? (d.ventaSinIva / ventaSinIva) * 100 : 0; });

        // Refacciones manual
        const refMan = state.refaccionesManual || {};
        const refResp = state.refaccionesRespaldo || {};
        const vM = parseNum(refMan.ventas?.mostrador?.venta), cM = parseNum(refMan.ventas?.mostrador?.costo), oM = parseNum(refMan.ventas?.mostrador?.obj);
        const vT = parseNum(refMan.ventas?.taller?.venta), cT = parseNum(refMan.ventas?.taller?.costo), oT = parseNum(refMan.ventas?.taller?.obj);
        const utMost = vM - cM, utTall = vT - cT, utRefTot = utMost + utTall;
        const objRefTot = oM + oT, venRefTot = vM + vT, alcRef = objRefTot > 0 ? (venRefTot / objRefTot) * 100 : 0;

        let compObj = 0, compReal = 0;
        LINEAS_COMPRA.forEach(l => {
            compObj += parseNum(refMan.compras?.[l.dbKey]?.obj);
            compReal += parseNum(refMan.compras?.[l.dbKey]?.real);
        });

        const obsArr = Array.isArray(refResp.obsoletos) ? refResp.obsoletos : Object.values(refResp.obsoletos || {});
        let g3Sku = 0, g3Imp = 0, g4Sku = 0, g4Imp = 0;
        obsArr.forEach(o => {
            const cl = String(o?.clasificacion || '').toUpperCase();
            if (cl.includes('G3')) { g3Sku++; g3Imp += parseNum(o.importe); }
            else if (cl.includes('G4')) { g4Sku++; g4Imp += parseNum(o.importe); }
        });

        // Días hábiles y ritmo 30 días
        const diasHabTot = Math.max(1, parseNum(retCfg.diasLV) + parseNum(retCfg.diasSab) * 0.5);
        const hoy = new Date();
        const mesNum = parseInt(state.mes, 10), anioNum = parseInt(state.anio, 10);
        const totalDiasMes = new Date(anioNum, mesNum, 0).getDate();
        const diaActual = esMesActual() ? hoy.getDate() : totalDiasMes;
        const idealPct = Math.min(100, (diaActual / totalDiasMes) * 100);
        const diasTrans = Math.max(1, Math.round(diasHabTot * (diaActual / totalDiasMes)));
        const diasRest = Math.max(1, Math.round(diasHabTot - diasTrans));

        const utilGlobal = utilServ + utMost;
        const alcanceGlobal = objGlobal > 0 ? (ventaSinIva / objGlobal) * 100 : 0;
        const alcanceUtil = objGlobal > 0 ? (utilGlobal / objGlobal) * 100 : 0;
        const faltante = Math.max(0, objGlobal - ventaSinIva);
        const ritmoActual = ventaSinIva / diasTrans;
        const metaDiaria = objGlobal / diasHabTot;
        const cuotaRestante = faltante / diasRest;
        const proyeccionPct = idealPct > 0 ? (alcanceGlobal / idealPct) * 100 : alcanceGlobal;
        const margenPct = ventaSinIva > 0 ? (utilGlobal / ventaSinIva) * 100 : 0;
        const utilEsperada = objGlobal * 0.5 * (idealPct / 100);

        return {
            fechaRegistro: snap.fecha_registro || 'Sin mes guardado',
            objGlobal, ventaSinIva, utilServ, utMost, utilGlobal, utilEsperada,
            alcanceGlobal, alcanceUtil, faltante, ritmoActual, metaDiaria, cuotaRestante, idealPct, proyeccionPct, margenPct,
            curvaDiaria: snap.curvaDiariaRentabilidad || {},
            retCfg,
            divisiones,
            ref: { vM, cM, oM, utMost, vT, cT, oT, utTall, utRefTot, objRefTot, venRefTot, alcRef, compObj, compReal, g3Sku, g3Imp, g4Sku, g4Imp }
        };
    }

    function animarDinero(id, destino) {
        const el = $(id);
        if (!el) return;
        const target = Math.round(Number(destino) || 0);
        const prev = Number(el.dataset.valNum || 0);
        if (prev === target) { el.textContent = fmtMoney.format(target); return; }
        el.dataset.valNum = String(target);
        if (el._raf) cancelAnimationFrame(el._raf);
        const dur = 420;
        const t0 = performance.now();
        const step = (now) => {
            const p = Math.min(1, (now - t0) / dur);
            const ease = 1 - Math.pow(1 - p, 3);
            el.textContent = fmtMoney.format(Math.round(prev + (target - prev) * ease));
            if (p < 1) el._raf = requestAnimationFrame(step);
            else { el.textContent = fmtMoney.format(target); el._raf = null; }
        };
        el._raf = requestAnimationFrame(step);
    }

    function renderInicio() {
        const r = calcularRentabilidad();
        const c = window.MKPI.calcularCitas ? window.MKPI.calcularCitas('todos') : { sleepMant: [], sleepDr: [], noShowTotal: 0 };
        const vivo = window.MKPI.calcularTallerVivo ? window.MKPI.calcularTallerVivo() : { enBahia: 0, adicActivos: 0, enEspera: 0, finHoy: 0, ordGlobal: { tot: 0, dinero: 0, err: 0 } };
        const p = window.MKPI.calcularPsfu ? window.MKPI.calcularPsfu() : { totalOmisiones: 0 };
        const lepa = obtenerLepaAdmin();
        const aseAlc = window.MKPI.obtenerAlcanceAsesores ? window.MKPI.obtenerAlcanceAsesores() : 0;
        const aseServ = window.MKPI.obtenerTotalServiciosAsesores ? window.MKPI.obtenerTotalServiciosAsesores() : 0;

        // Citas hoy y próximo día hábil para las tarjetas de repisa
        const hoy = hoyDate();
        const hoyInt = dateToInt(hoy);
        const anioNum = parseInt(state.anio, 10);
        const futuras = [];
        let citasHoyCnt = 0;
        const allCitas = Object.values(state.citasRaw || {}).filter(x => x && x.Fecha);
        allCitas.forEach(x => {
            const d = parseFecha(x.Fecha, anioNum);
            const fInt = dateToInt(d);
            if (fInt === hoyInt) citasHoyCnt++;
            else if (fInt > hoyInt) futuras.push(fInt);
        });
        const proxInt = futuras.length ? Math.min(...futuras) : 0;
        const citasProxCnt = proxInt ? allCitas.filter(x => dateToInt(parseFecha(x.Fecha, anioNum)) === proxInt).length : 0;

        const enBahiaTot = (vivo.enBahia || 0) + (vivo.adicActivos || 0);
        const ordTot = vivo.ordGlobal?.tot || 0;
        const ordDinero = vivo.ordGlobal?.dinero || 0;
        const ordCrit = vivo.ordGlobal?.err || 0;

        // 1. Actualizar las 8 tarjetas de las Repisas 3D
        setTxt('shelfTodayPillTxt', `${citasHoyCnt} citas hoy`);

        setTxt('shelfResumenBadge', `${r.alcanceUtil.toFixed(0)}%`);
        setTxt('shelfResumenVal', fmtMoney.format(r.utilGlobal));
        setTxt('shelfResumenSub', `${citasHoyCnt} citas · ${enBahiaTot} bahía`);

        setTxt('shelfCitasBadge', c.noShowTotal > 0 ? `${c.noShowTotal} NS` : 'Al día');
        setTxt('shelfCitasVal', `${citasHoyCnt} hoy`);
        setTxt('shelfCitasSub', `${citasProxCnt} próx · ${c.noShowPct ? c.noShowPct.toFixed(0) : 0}% NS`);

        setTxt('shelfOrdenesBadge', `${ordCrit} ≥30d`);
        setTxt('shelfOrdenesVal', `${ordTot} órd.`);
        setTxt('shelfOrdenesSub', `${fmtMoney.format(ordDinero)}`);

        setTxt('shelfTallerBadge', `${vivo.finHoy || 0} fin`);
        setTxt('shelfTallerVal', `${enBahiaTot} bahía`);
        setTxt('shelfTallerSub', `${vivo.enEspera || 0} esp · ${vivo.pausados || 0} paus.`);

        setTxt('shelfRentBadge', `${r.alcanceGlobal.toFixed(0)}%`);
        setTxt('shelfRentVal', fmtMoney.format(r.utilGlobal));
        setTxt('shelfRentSub', `Obj: ${fmtMoney.format(r.objGlobal)}`);

        setTxt('shelfRefBadge', `${r.ref.alcRef.toFixed(0)}%`);
        setTxt('shelfRefVal', fmtMoney.format(r.ref.venRefTot));
        setTxt('shelfRefSub', `Util: ${fmtMoney.format(r.ref.utRefTot)}`);

        setTxt('shelfAseBadge', `${aseAlc.toFixed(0)}%`);
        setTxt('shelfAseVal', `${aseServ} serv.`);
        setTxt('shelfAseSub', `Meta asesores`);

        const calAlertas = lepa.pendientes.length + (p.totalOmisiones || 0);
        setTxt('shelfCalBadge', calAlertas > 0 ? `${calAlertas} alert.` : 'OK');
        setTxt('shelfCalVal', lepa.pendientes.length > 0 ? `${lepa.pendientes.length} LEPA` : 'Al día');
        setTxt('shelfCalSub', `VP · PSFU${p.totalOmisiones > 0 ? ` (${p.totalOmisiones} om.)` : ''}`);

        // 2. Actualizar vista Resumen del Día (view-resumen)
        animarDinero('homeUtilidadGlobal', r.utilGlobal);
        setTxt('homeObjetivoTxt', `Obj: ${fmtMoney.format(r.objGlobal)}`);
        setTxt('resCitasHoyNum', String(citasHoyCnt));
        setTxt('resBahiaNum', String(enBahiaTot));
        setTxt('resOrdCritNum', String(ordCrit));

        const badge = $('homeAlcanceBadge');
        if (badge) {
            badge.textContent = `${r.alcanceUtil.toFixed(1)}%`;
            badge.className = 'hero-badge ' + (r.alcanceUtil >= r.idealPct ? '' : (r.alcanceUtil >= r.idealPct * 0.8 ? 'warn' : 'err'));
        }
        if ($('homeProgressBar')) $('homeProgressBar').style.width = `${Math.min(100, Math.max(0, r.alcanceUtil))}%`;

        // LEPA banner + badges de navegación
        const banner = $('homeLepaBanner');
        if (banner) {
            banner.classList.toggle('oculto', lepa.pendientes.length === 0);
            if (lepa.pendientes.length > 0) {
                setTxt('homeLepaTitle', `${lepa.pendientes.length} alerta(s) LEPA sin confirmar`);
                setTxt('homeLepaSub', lepa.pendientes[0].texto || 'Toca para revisar y marcar Enterado');
            }
        }
        const tareasRev = Number(window.MKPI_TAREAS_REVISAR || 0);
        const sumaBadge = lepa.pendientes.length + tareasRev;
        const totalAlertasNav = sumaBadge + (p.totalOmisiones > 0 ? 1 : 0);
        const navB = $('navAlertBadge');
        if (navB) {
            navB.textContent = sumaBadge > 0 ? (sumaBadge > 9 ? '9+' : String(sumaBadge)) : '!';
            navB.classList.toggle('oculto', totalAlertasNav === 0);
        }
        const modB = $('modLepaBadge');
        if (modB) {
            modB.textContent = lepa.pendientes.length > 9 ? '9+' : String(lepa.pendientes.length);
            modB.classList.toggle('oculto', lepa.pendientes.length === 0);
        }

        // Rep. / Diag. en Taller compacto (solo en Resumen del Día, fuera de Citas)
        const sleepDr = c.sleepDr || [];
        setTxt('homeSleepDrCount', String(sleepDr.length));
        window.MKPI.renderSleepingList?.('homeSleepDrList', sleepDr.slice(0, 12));

        // Citas del Día en Resumen del Día (minimizado por defecto)
        window.MKPI.renderCitasHoyInicio?.();
        window.MKPI.actualizarBadgesComunicacion?.();
    }

    function renderRentabilidad() {
        const r = calcularRentabilidad();
        setTxt('rentFechaSub', `Guardado: ${r.fechaRegistro}`);
        setTxt('rentVentaSinIva', fmtMoney.format(r.ventaSinIva));
        setTxt('rentUtilServ', fmtMoney.format(r.utilServ));
        setTxt('rentUtilMost', fmtMoney.format(r.utMost));
        setTxt('rentRitmoVal', `${fmtMoney.format(r.ritmoActual)}/d`);
        setTxt('rentMetaDiariaSub', `Meta diaria: ${fmtMoney.format(r.metaDiaria)}`);
        setTxt('rentFaltanteVal', fmtMoney.format(r.faltante));
        setTxt('rentUtilEspSub', `Util. Esp: ${fmtMoney.format(r.utilEsperada)}`);

        const pill = $('rentAlcancePill');
        if (pill) {
            pill.textContent = `${r.alcanceGlobal.toFixed(1)}%`;
            pill.className = 'status-pill ' + (r.alcanceGlobal >= r.idealPct ? 'ok' : (r.alcanceGlobal >= 70 ? 'warn' : 'err'));
        }

        const divCont = $('rentDivisionList');
        if (divCont) {
            divCont.innerHTML = r.divisiones.length ? r.divisiones.map(d => `
                <div class="div-row">
                    <div class="div-row-top">
                        <span>${esc(d.nombre)} <small style="color:var(--ink-muted); font-weight:600;">(${d.partPct.toFixed(0)}%)</small></span>
                        <span class="${d.alcance >= 100 ? 'txt-ok' : (d.alcance >= 75 ? 'txt-warn' : 'txt-err')}">${fmtMoney.format(d.ventaSinIva)}</span>
                    </div>
                    <div class="div-row-meta">
                        <span>Obj: ${fmtMoney.format(d.objetivo)} (${d.alcance.toFixed(0)}%)</span>
                        <span>Util: ${fmtMoney.format(d.utilidad)}${d.ordenes ? ` · ${d.ordenes} órd` : ''}</span>
                    </div>
                    ${d.anioPasado > 0 ? `<div style="font-size:0.7rem; color:var(--ink-muted); margin-bottom:6px;">Año pasado: ${fmtMoney.format(d.anioPasado)}</div>` : ''}
                    <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.max(0, d.alcance))}%"></div></div>
                </div>
            `).join('') : `<div class="empty-state">Sin snapshot guardado en escritorio para ${state.mes}/${state.anio}.</div>`;
        }

        if (state.vista === 'gestion' && state.subVista.gestion === 'rentabilidad') {
            renderChart('rentDiv', 'chartRentabilidad', {
                type: 'bar',
                data: {
                    labels: r.divisiones.map(d => d.nombre.slice(0, 12)),
                    datasets: [
                        { label: 'Venta S/IVA', data: r.divisiones.map(d => Math.round(d.ventaSinIva)), backgroundColor: '#002C5F', borderRadius: 6 },
                        { label: 'Objetivo', data: r.divisiones.map(d => Math.round(d.objetivo)), backgroundColor: 'rgba(0,0,0,0.12)', borderRadius: 6 }
                    ]
                },
                options: {
                    indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
                    plugins: { legend: { position: 'bottom', labels: { color: '#3A3A3C', boxWidth: 10, font: { size: 10 } } } },
                    scales: {
                        x: { grid: { color: 'rgba(0,0,0,0.06)' }, ticks: { color: '#6E6E73', font: { size: 9 }, callback: v => `$${Math.round(v / 1000)}k` } },
                        y: { ticks: { color: '#1D1D1F', font: { size: 10, weight: '600' } }, grid: { display: false } }
                    }
                }
            });

            // Curva diaria del mes
            const diasKeys = Object.keys(r.curvaDiaria || {}).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
            const totalDiasMes = new Date(parseInt(state.anio, 10), parseInt(state.mes, 10), 0).getDate();
            const cLabels = diasKeys.length ? diasKeys.map(d => `D${d}`) : ['Inicio', 'Hoy'];
            const cReal = diasKeys.length ? diasKeys.map(d => parseNum(r.curvaDiaria[d]?.totalVenta)) : [0, Math.round(r.ventaSinIva)];
            const cIdeal = diasKeys.length ? diasKeys.map(d => Math.round(r.objGlobal * (parseInt(d, 10) / totalDiasMes))) : [0, Math.round(r.objGlobal * (r.idealPct / 100))];

            renderChart('rentCurva', 'chartRentCurva', {
                type: 'line',
                data: {
                    labels: cLabels,
                    datasets: [
                        { label: 'Real', data: cReal, borderColor: '#002C5F', backgroundColor: 'rgba(0,44,95,0.10)', fill: true, tension: 0.32, borderWidth: 2.4 },
                        { label: 'Ideal', data: cIdeal, borderColor: '#8E8E93', borderDash: [5, 4], tension: 0, borderWidth: 1.8, pointRadius: 0 }
                    ]
                },
                options: {
                    responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
                    plugins: { legend: { position: 'bottom', labels: { color: '#3A3A3C', boxWidth: 10, font: { size: 10 } } } },
                    scales: {
                        y: { grid: { color: 'rgba(0,0,0,0.06)' }, ticks: { color: '#6E6E73', font: { size: 9 }, callback: v => `$${Math.round(v / 1000)}k` } },
                        x: { ticks: { color: '#6E6E73', font: { size: 9 } }, grid: { display: false } }
                    }
                }
            });
        }
    }

    // --- REFACCIONES MANUAL EN CELULAR ---
    function montarGridComprasMovil() {
        const cont = $('mRefComprasGrid');
        if (!cont || cont.dataset.montado) return;
        cont.dataset.montado = '1';
        cont.innerHTML = `<div class="me-row me-head"><span>Línea</span><span>Objetivo</span><span>Compras</span></div>` +
            LINEAS_COMPRA.map(l => `
                <div class="me-row">
                    <strong>${esc(l.label)}</strong>
                    <input type="number" step="0.01" class="m-num-inp" id="m-obj-${l.id}" data-mref="compras.${l.dbKey}.obj" value="0">
                    <input type="number" step="0.01" class="m-num-inp" id="m-comp-${l.id}" data-mref="compras.${l.dbKey}.real" value="0">
                </div>
            `).join('');

        document.querySelectorAll('[data-mref]').forEach(inp => {
            inp.addEventListener('input', recalcularRefaccionesInputsMovil);
        });
    }

    function aplicarManualAInputsMovil() {
        montarGridComprasMovil();
        const d = state.refaccionesManual || {};
        const setV = (id, v) => {
            const el = $(id);
            if (el && document.activeElement !== el) el.value = parseNum(v);
        };
        setV('m-obj-mostrador', d.ventas?.mostrador?.obj);
        setV('m-ven-mostrador', d.ventas?.mostrador?.venta);
        setV('m-cos-mostrador', d.ventas?.mostrador?.costo);
        setV('m-obj-taller', d.ventas?.taller?.obj);
        setV('m-ven-taller', d.ventas?.taller?.venta);
        setV('m-cos-taller', d.ventas?.taller?.costo);
        LINEAS_COMPRA.forEach(l => {
            setV(`m-obj-${l.id}`, d.compras?.[l.dbKey]?.obj);
            setV(`m-comp-${l.id}`, d.compras?.[l.dbKey]?.real);
        });
        setTxt('mRefManualSub', d.actualizado_en ? `Última captura tuya: ${d.actualizado_en}` : 'Sin captura manual aún en este mes');
        recalcularRefaccionesInputsMovil();
    }

    function recalcularRefaccionesInputsMovil() {
        const g = id => parseNum($(id)?.value);
        const oM = g('m-obj-mostrador'), vM = g('m-ven-mostrador'), cM = g('m-cos-mostrador');
        const oT = g('m-obj-taller'), vT = g('m-ven-taller'), cT = g('m-cos-taller');
        const utM = vM - cM, utT = vT - cT, utTot = utM + utT;
        const objTot = oM + oT, venTot = vM + vT, alc = objTot > 0 ? (venTot / objTot) * 100 : 0;

        let compObj = 0, compReal = 0;
        LINEAS_COMPRA.forEach(l => { compObj += g(`m-obj-${l.id}`); compReal += g(`m-comp-${l.id}`); });
        const compAlc = compObj > 0 ? (compReal / compObj) * 100 : 0;

        setTxt('m-ut-most', fmtMoney.format(utM));
        setTxt('m-ut-tall', fmtMoney.format(utT));
        setTxt('refVenTotMob', fmtMoney.format(venTot));
        setTxt('refUtTotMob', `Util: ${fmtMoney.format(utTot)} · Obj: ${fmtMoney.format(objTot)}`);
        setTxt('refComprasTot', fmtMoney.format(compReal));
        setTxt('refComprasObj', `Obj: ${fmtMoney.format(compObj)} (${compAlc.toFixed(0)}%)`);
        const pill = $('refLiveAlcPill');
        if (pill) { pill.textContent = `${alc.toFixed(0)}%`; pill.className = 'status-pill ' + (alc >= 100 ? 'ok' : (alc >= 75 ? 'warn' : 'err')); }
    }

    function guardarRefaccionesManualMovil() {
        if (!fb.dbPython) return;
        const g = id => parseNum($(id)?.value);
        const compras = {};
        LINEAS_COMPRA.forEach(l => { compras[l.dbKey] = { obj: g(`m-obj-${l.id}`), real: g(`m-comp-${l.id}`) }; });
        const ventas = {
            mostrador: { obj: g('m-obj-mostrador'), venta: g('m-ven-mostrador'), costo: g('m-cos-mostrador') },
            taller: { obj: g('m-obj-taller'), venta: g('m-ven-taller'), costo: g('m-cos-taller') }
        };
        const ahoraStr = new Date().toLocaleString('es-MX');
        const payload = { compras, ventas, actualizado_en: ahoraStr, actualizado_por: 'Erick (Móvil)', ts: Date.now() };
        fb.dbPython.ref(`refacciones_manual/${state.anio}-${state.mes}`).set(payload)
            .then(() => showToast('Refacciones guardadas (control manual)'))
            .catch(() => showToast('Error al guardar en Firebase'));
    }

    function renderRefacciones() {
        aplicarManualAInputsMovil();
        const r = calcularRentabilidad();
        setTxt('mG3Monto', fmtMoney.format(r.ref.g3Imp));
        setTxt('mG3Sku', `${r.ref.g3Sku} SKUs`);
        setTxt('mG4Monto', fmtMoney.format(r.ref.g4Imp));
        setTxt('mG4Sku', `${r.ref.g4Sku} SKUs`);
        renderAccesoriosMovil();
        if (state.almacenCache) renderAlmacenMovil();
    }

    function renderAccesoriosMovil() {
        const cont = $('mAccesoriosList');
        if (!cont) return;
        const data = state.accesoriosRaw;
        if (!data) { cont.innerHTML = `<div class="empty-state">Sin ventas de accesorios registradas en este mes.</div>`; return; }
        const regs = Array.isArray(data) ? data : Object.values(data);
        const agg = {};
        regs.forEach(tx => {
            if (!tx) return;
            const nom = String(tx.nombreAsesor || tx.ASESOR || tx.asesor || tx.VENDEDOR || tx.vendedor || 'Sin asignar').trim();
            const ven = parseNum(tx.venta_J ?? tx.venta ?? 0);
            const cos = parseNum(tx.costo_M ?? tx['COSTO ACUM.'] ?? tx.costo ?? 0);
            const ut = parseNum(tx.utilidad_N ?? tx.utilidad ?? (ven - cos));
            if (!agg[nom]) agg[nom] = { nom, fac: 0, ven: 0, ut: 0 };
            agg[nom].fac++; agg[nom].ven += ven; agg[nom].ut += ut;
        });
        const rows = Object.values(agg).filter(x => x.ven > 0 || x.ut !== 0).sort((a, b) => b.ut - a.ut);
        cont.innerHTML = rows.length ? rows.map(a => `
            <div class="div-row">
                <div class="div-row-top"><span>${esc(a.nom)}</span><span class="txt-ok">${fmtMoney.format(a.ut)}</span></div>
                <div class="div-row-meta" style="margin-bottom:0;"><span>Venta: ${fmtMoney.format(a.ven)}</span><span>${a.fac} facturas</span></div>
            </div>
        `).join('') : `<div class="empty-state">Sin ventas de accesorios en este mes.</div>`;
    }

    // --- ALMACÉN Y COTIZACIONES (refacciones-hyundai Firestore, carga lazy) ---
    async function cargarAlmacenLazy(forzar = false) {
        if (!fb.fsRef || state.almacenCargando) return;
        if (state.almacenCache && !forzar) { renderAlmacenMovil(); return; }
        state.almacenCargando = true;
        setTxt('mAlmSyncSub', 'Descargando almacén y cotizaciones…');
        try {
            const [ubiSnap, metaSnap, sobSnap, obsSnap, cotSnap] = await Promise.all([
                fb.fsRef.collection('configuracion').doc('ubicaciones_almacen').get(),
                fb.fsRef.collection('configuracion').doc('inventario_meta').get(),
                fb.fsRef.collection('configuracion').doc('almacen').get(),
                fb.fsRef.collection('configuracion').doc('obsoletos').get(),
                fb.fsRef.collection('cotizaciones').get()
            ]);
            const rawUbi = ubiSnap.exists ? (ubiSnap.data().datos || {}) : {};
            const ubicaciones = {};
            const cleanP = s => String(s || '').replace(/[^A-Z0-9]/ig, '').toUpperCase();
            for (const k in rawUbi) { const ck = cleanP(k); if (ck) ubicaciones[ck] = rawUbi[k]; }

            let inventario = [];
            if (metaSnap.exists) {
                const n = metaSnap.data().partes || 0;
                const snaps = await Promise.all(Array.from({ length: n }, (_, i) => fb.fsRef.collection('configuracion').doc(`inventario_parte_${i}`).get()));
                snaps.forEach(s => { if (s.exists && Array.isArray(s.data().lista)) inventario = inventario.concat(s.data().lista); });
            }
            const sobrantes = sobSnap.exists ? (sobSnap.data().lista || []) : [];
            const obsoletos = obsSnap.exists ? (obsSnap.data().lista || []) : [];
            const cotizaciones = [];
            cotSnap.forEach(d => cotizaciones.push(d.data() || {}));

            state.almacenCache = { ubicaciones, inventario, sobrantes, obsoletos, cotizaciones, hora: horaAhora() };
            renderAlmacenMovil();
        } catch (err) {
            console.error('Error Almacén móvil:', err);
            setTxt('mAlmSyncSub', 'Error al sincronizar Almacén');
        } finally {
            state.almacenCargando = false;
        }
    }

    function renderAlmacenMovil() {
        const d = state.almacenCache;
        if (!d) return;
        const cleanP = s => String(s || '').replace(/[^A-Z0-9]/ig, '').toUpperCase();
        const mesIdx = parseInt(state.mes, 10) - 1, anioNum = parseInt(state.anio, 10);

        let conUbi = 0, sinUbi = 0, sinUbiStock = 0, skusStock = 0, valCosto = 0, valLista = 0;
        const invMap = new Map();
        const valsABC = [];
        d.inventario.forEach(p => {
            const np = String(p.serie || p.numeroParte || '').trim();
            const ck = cleanP(np);
            const disp = parseNum(p.disponible ?? p.existencia);
            const cUni = parseNum(p.costo);
            const lUni = parseNum(p.precio ?? p.lista);
            invMap.set(ck, { disp, desc: p.descripcion || '' });
            const tieneUbi = Boolean(d.ubicaciones[ck]?.ubicacionStr);
            if (tieneUbi) conUbi++; else { sinUbi++; if (disp > 0) sinUbiStock++; }
            if (disp > 0) { skusStock++; valCosto += disp * cUni; valLista += disp * lUni; valsABC.push(disp * cUni); }
        });
        valsABC.sort((a, b) => b - a);
        let ac = 0, cA = 0, cB = 0, cC = 0;
        valsABC.forEach(v => { if (valCosto <= 0) return; const p = (ac / valCosto) * 100; ac += v; if (p < 80) cA++; else if (p < 95) cB++; else cC++; });
        const cobPct = skusStock > 0 ? ((skusStock - sinUbiStock) / skusStock) * 100 : 0;

        const semanasMes = construirSemanasMes(state.mes, state.anio);
        const hoyInt = dateToInt(hoyDate());
        let cotHoy = 0, cotMes = 0, montoMes = 0, okPart = 0, noPart = 0;
        const topMap = {}, lostMap = {};

        d.cotizaciones.forEach(c => {
            const dt = parseFecha(c.fecha);
            if (!dt) return;
            const mto = parseNum(c.totales?.total);
            if (dateToInt(dt) === hoyInt) cotHoy++;
            if (dt.getMonth() !== mesIdx || dt.getFullYear() !== anioNum) return;

            cotMes++; montoMes += mto;
            const dia = dt.getDate();
            const sem = semanasMes.find(s => dia >= s.diaIni && dia <= s.diaFin);
            if (sem) { sem.cotizaciones++; sem.monto += mto; }

            (c.refacciones || []).forEach(r => {
                const np = String(r.numeroParte || 'SIN-PARTE').toUpperCase();
                const ck = cleanP(np);
                const cant = parseInt(r.cantidad, 10) || 1;
                const imp = parseNum(r.importe) || (parseNum(r.precioUnitario) * cant);
                const desc = r.descripcion || invMap.get(ck)?.desc || '';
                if (!topMap[np]) topMap[np] = { np, desc, pz: 0, st: invMap.get(ck)?.disp ?? 0 };
                topMap[np].pz += cant;
                const dn = parseInt(r.disponibilidad, 10);
                if (!isNaN(dn) && dn > 0) { okPart++; if (sem) sem.stockOk++; }
                else {
                    noPart++; if (sem) sem.stockNo++;
                    if (!lostMap[np]) lostMap[np] = { np, desc, sol: 0, imp: 0 };
                    lostMap[np].sol++; lostMap[np].imp += imp;
                }
            });
        });

        const fillRate = (okPart + noPart) > 0 ? (okPart / (okPart + noPart)) * 100 : 0;
        const ticket = cotMes > 0 ? montoMes / cotMes : 0;

        setTxt('mAlmSyncSub', `● Sincronizado (${d.hora}) · ${MESES_MAYUS[mesIdx]} ${anioNum}`);
        setTxt('mAlmCobPill', `${cobPct.toFixed(0)}%`);
        if ($('mAlmCobBar')) $('mAlmCobBar').style.width = `${Math.min(100, cobPct)}%`;
        setTxt('mAlmUbiRes', `${conUbi} / ${sinUbi}`);
        setTxt('mAlmSinStockSub', `Sin ubi c/stock: ${sinUbiStock}`);
        setTxt('mAlmValCosto', fmtMoney.format(valCosto));
        setTxt('mAlmValLista', `Lista: ${fmtMoney.format(valLista)}`);
        setTxt('mAlmCotMes', `${cotMes} · ${fillRate.toFixed(0)}%`);
        setTxt('mAlmCotSub', `Hoy: ${cotHoy} · Ticket: ${fmtMoney.format(ticket)}`);
        setTxt('mAlmSkus', `${d.inventario.length} SKUs`);
        setTxt('mAlmAbc', `A:${cA} · B:${cB} · C:${cC} · Sob:${d.sobrantes.length}`);

        setTxt('mRefSemTitulo', `Cotizaciones ${MESES_MAYUS[mesIdx]} ${anioNum}`);
        setTxt('mRefSemSub', `${cotMes} cotizaciones · ${fmtMoney.format(montoMes)}`);

        if (state.vista === 'gestion' && state.subVista.gestion === 'refacciones') {
            renderChart('mobRefSem', 'chartMobRefSemanal', {
                type: 'bar',
                data: {
                    labels: semanasMes.map(s => `S${s.num} (${s.diaIni}-${s.diaFin})`),
                    datasets: [
                        { type: 'bar', label: 'Cotizaciones', data: semanasMes.map(s => s.cotizaciones), backgroundColor: '#002C5F', borderRadius: 6, yAxisID: 'y' },
                        { type: 'line', label: 'Monto ($)', data: semanasMes.map(s => Math.round(s.monto)), borderColor: '#15803D', tension: 0.3, borderWidth: 2.2, yAxisID: 'y1' }
                    ]
                },
                options: {
                    responsive: true, maintainAspectRatio: false, animation: { duration: 240 },
                    plugins: { legend: { position: 'bottom', labels: { color: '#3A3A3C', boxWidth: 10, font: { size: 10 } } } },
                    scales: {
                        y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.06)' }, ticks: { color: '#6E6E73', stepSize: 1, font: { size: 9 } } },
                        y1: { position: 'right', beginAtZero: true, grid: { display: false }, ticks: { color: '#6E6E73', font: { size: 9 }, callback: v => `$${Math.round(v / 1000)}k` } },
                        x: { ticks: { color: '#6E6E73', font: { size: 9 } }, grid: { display: false } }
                    }
                }
            });
        }

        const semCont = $('mRefSemanalList');
        if (semCont) {
            semCont.innerHTML = semanasMes.map(s => {
                const fr = (s.stockOk + s.stockNo) > 0 ? `${((s.stockOk / (s.stockOk + s.stockNo)) * 100).toFixed(0)}%` : '—';
                return `<div class="div-row">
                    <div class="div-row-top"><span>${esc(s.label)}</span><span>${s.cotizaciones} cot. · ${fmtMoney.format(s.monto)}</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span>Ticket: ${fmtMoney.format(s.cotizaciones ? s.monto / s.cotizaciones : 0)}</span><span>Fill Rate: ${fr}</span></div>
                </div>`;
            }).join('');
        }

        const topArr = Object.values(topMap).sort((a, b) => b.pz - a.pz).slice(0, 6);
        const topEl = $('mAlmTopList');
        if (topEl) {
            topEl.innerHTML = topArr.length ? topArr.map(i => `
                <div class="div-row">
                    <div class="div-row-top"><span>${esc(i.np)}</span><span>${i.pz} pz · Stock: <strong class="${i.st > 0 ? 'txt-ok' : 'txt-err'}">${i.st}</strong></span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span>${esc(i.desc || '—')}</span></div>
                </div>
            `).join('') : `<div class="empty-state">Sin cotizaciones en este mes.</div>`;
        }

        const lostArr = Object.values(lostMap).sort((a, b) => b.imp - a.imp).slice(0, 6);
        const lostEl = $('mAlmLostList');
        if (lostEl) {
            lostEl.innerHTML = lostArr.length ? lostArr.map(i => `
                <div class="div-row">
                    <div class="div-row-top"><span>${esc(i.np)}</span><span class="txt-err">${i.sol} sol. · ${fmtMoney.format(i.imp)}</span></div>
                    <div class="div-row-meta" style="margin-bottom:0;"><span>${esc(i.desc || '—')}</span></div>
                </div>
            `).join('') : `<div class="empty-state">¡Sin demanda insatisfecha en este mes!</div>`;
        }
    }

    function usuarioParticipaOAsignadoFallback(conv, msg, userId = 'admin:main') {
        if (!userId || !conv) return false;
        const meta = conv.meta || {};
        const participantes = Array.isArray(meta.participantes) ? meta.participantes : [];
        const destinatarios = Array.isArray(msg?.destinatarios) ? msg.destinatarios : [];
        const responsableActual = String(meta.responsableActualId || '').trim();
        return participantes.includes(userId)
            || destinatarios.includes(userId)
            || (responsableActual !== '' && responsableActual === userId);
    }

    function obtenerLepaAdmin() {
        const limite = Date.now() - 72 * 3600 * 1000;
        const convMap = window.MKPI?.conversacionesCache || state.conversaciones || {};
        const participaFn = window.MKPI?.usuarioParticipaOAsignado || usuarioParticipaOAsignadoFallback;
        const mios = (state.mensajesLepa || []).filter(m => {
            if (!m || m.para !== 'admin:main') return false;
            const esGrupo = Boolean(m.esGrupoUnidad || m.unidadKey);
            if (!esGrupo) return true; // Alertas operativas no grupales (rechazo/confirmación prepiking)
            const conv = m.unidadKey ? convMap[m.unidadKey] : null;
            if (!conv) return false;
            return participaFn(conv, m, 'admin:main');
        }).sort((a, b) => ((a.estado === 'pendiente' ? 0 : 1) - (b.estado === 'pendiente' ? 0 : 1)) || ((b.ts || 0) - (a.ts || 0)));
        const pendientes = mios.filter(m => m.estado === 'pendiente' && (m.ts || Date.now()) >= limite);
        return { mios, pendientes };
    }
    // #endregion

    // #region 6. EXPONER CORE COMPARTIDO PARA MÓDULOS
    window.MKPI = {
        state, fb, $, setTxt, parseNum, esc, showToast,
        fmtMoney, fmtMoneyDec, hoyDate, dateToInt, formatDMY, formatISO, horaAhora, esMesActual,
        parseFecha, modeloCorto, normAsesor, asesorLetra, obtenerPresupuestoCita, renderKpiMarquee,
        esSinCita, esNoShow, esRecibidoCita, esReagendada,
        clasificarServicioCita, construirSemanasMes, openSheet, closeSheet, renderChart,
        calcularRentabilidad, obtenerLepaAdmin, renderInicio, cambiarVista
    };
    window.__TEST_HOOKS__ = window.__TEST_HOOKS__ || {};
    window.__TEST_HOOKS__.movilApp = {
        obtenerLepaAdmin,
        state
    };
    // #endregion

    // #region 7. PIN GATE, EFECTOS APP NATIVA Y ARRANQUE
    let pinBuf = '';
    const updDots = () => document.querySelectorAll('#pinDots span').forEach((s, i) => s.classList.toggle('filled', i < pinBuf.length));
    function unlockApp(inmediato = false) {
        localStorage.setItem(PIN_STORAGE_KEY, '1');
        const gate = $('pinGate');
        const shell = $('appShell');
        if (inmediato) {
            gate?.classList.add('oculto');
            shell?.classList.remove('oculto');
            actualizarNavPill(state.vista);
            iniciarFirebase();
            return;
        }
        window.MKPI?.haptic?.([12, 24, 14]);
        gate?.classList.add('unlocking');
        setTimeout(() => {
            gate?.classList.add('oculto');
            gate?.classList.remove('unlocking');
            shell?.classList.remove('oculto');
            shell?.classList.add('entering');
            actualizarNavPill(state.vista);
            iniciarFirebase();
            setTimeout(() => shell?.classList.remove('entering'), 420);
        }, 240);
    }
    function handleDigit(d) {
        if (pinBuf.length >= 4) return;
        window.MKPI?.haptic?.(8);
        pinBuf += String(d); setTxt('pinError', ''); updDots();
        if (pinBuf.length === 4) {
            if (VALID_PINS.includes(pinBuf)) unlockApp(false);
            else {
                window.MKPI?.haptic?.([30, 40, 30]);
                const el = $('pinDots'); el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake');
                setTxt('pinError', 'PIN incorrecto');
                setTimeout(() => { pinBuf = ''; updDots(); }, 300);
            }
        }
    }

    function ejecutarActualizacionManual() {
        const b = $('btnRefresh');
        b?.classList.add('spin');
        window.MKPI?.haptic?.(10);
        refrescarDatosOperativos(true);
        cargarDatosMes();
        window.HyundaiGerenciaMovilHubs?.refreshAll?.();
        if (state.vista === 'gestion' && state.subVista.gestion === 'refacciones') cargarAlmacenLazy(true);
        if (state.vista === 'citas' && state.subVista.citas === 'auditoria') window.MKPI.cargarAuditoria?.(null);
        setTimeout(() => b?.classList.remove('spin'), 650);
        showToast('Datos actualizados');
    }

    function openPeriodSheet() {
        window.MKPI?.haptic?.(8);
        $('periodSheetBackdrop')?.classList.remove('oculto');
    }
    function closePeriodSheet() {
        $('periodSheetBackdrop')?.classList.add('oculto');
    }

    function iniciarEfectosAppNativa() {
        // 1. Touch Ripple suave en botones y tarjetas
        document.addEventListener('pointerdown', (e) => {
            const target = e.target.closest('.shelf-card, .kpi-tile:not(.static), .prep-card-btn, .mod-btn, .vs-btn, .seg-btn, .btn-dark-sm, .btn-primary-full, .btn-unit-chat, .btn-sheet-cta, .m-fab-chat, .hero-card, .team-cta-card');
            if (!target) return;
            const rect = target.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height) * 0.7;
            const rip = document.createElement('span');
            rip.className = 'm-ripple';
            rip.style.width = rip.style.height = `${size}px`;
            rip.style.left = `${e.clientX - rect.left - size / 2}px`;
            rip.style.top = `${e.clientY - rect.top - size / 2}px`;
            target.appendChild(rip);
            setTimeout(() => rip.remove(), 500);
        }, { passive: true });

        // 2. Pull-to-Refresh nativo en la parte superior
        const ptr = $('ptrIndicator');
        const ptrTxt = $('ptrText');
        let ptrStartY = 0, ptrPulling = false, ptrDist = 0;
        document.addEventListener('touchstart', (e) => {
            if (window.scrollY > 4) return;
            if (e.target.closest('.sheet-backdrop:not(.oculto)')) return;
            ptrStartY = e.touches[0].clientY;
            ptrPulling = true;
            ptrDist = 0;
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (!ptrPulling || !ptr) return;
            const dy = e.touches[0].clientY - ptrStartY;
            if (dy <= 0 || window.scrollY > 4) { ptrPulling = false; return; }
            ptrDist = Math.min(72, dy * 0.45);
            ptr.classList.add('pulling');
            ptr.style.height = `${ptrDist}px`;
            ptr.style.opacity = String(Math.min(1, ptrDist / 48));
            const listo = ptrDist >= 54;
            ptr.classList.toggle('ready', listo);
            if (ptrTxt) ptrTxt.textContent = listo ? 'Suelta para actualizar' : 'Desliza para actualizar';
        }, { passive: true });

        document.addEventListener('touchend', () => {
            if (!ptrPulling || !ptr) return;
            ptrPulling = false;
            ptr.classList.remove('pulling', 'ready');
            if (ptrDist >= 54) {
                ptr.classList.add('refreshing');
                if (ptrTxt) ptrTxt.textContent = 'Actualizando…';
                ejecutarActualizacionManual();
                setTimeout(() => {
                    ptr.classList.remove('refreshing');
                    ptr.style.height = '0';
                    ptr.style.opacity = '0';
                }, 650);
            } else {
                ptr.style.height = '0';
                ptr.style.opacity = '0';
            }
            ptrDist = 0;
        }, { passive: true });

        // 3. Arrastrar hacia abajo para cerrar cualquier Bottom Sheet
        [
            { backdropId: 'sheetBackdrop', onClose: closeSheet },
            { backdropId: 'periodSheetBackdrop', onClose: closePeriodSheet },
            { backdropId: 'hubChatBackdrop', onClose: () => window.MKPI.cerrarHubComunicacion?.() },
            { backdropId: 'chatSheetBackdrop', onClose: () => window.MKPI.cerrarChatUnidad?.() }
        ].forEach(({ backdropId, onClose }) => {
            const bd = $(backdropId);
            const panel = bd?.querySelector('.sheet-panel');
            if (!bd || !panel) return;
            let startY = 0, curDy = 0, dragging = false;

            panel.addEventListener('touchstart', (e) => {
                const enHandle = Boolean(e.target.closest('.sheet-handle, .sheet-head'));
                if (!enHandle && panel.scrollTop > 2) return;
                startY = e.touches[0].clientY;
                curDy = 0;
                dragging = true;
                panel.style.transition = 'none';
            }, { passive: true });

            panel.addEventListener('touchmove', (e) => {
                if (!dragging) return;
                const dy = e.touches[0].clientY - startY;
                if (dy < 0) { curDy = 0; panel.style.transform = ''; return; }
                curDy = dy;
                panel.style.transform = `translateY(${dy}px)`;
            }, { passive: true });

            panel.addEventListener('touchend', () => {
                if (!dragging) return;
                dragging = false;
                panel.style.transition = '';
                panel.style.transform = '';
                if (curDy > 95) {
                    window.MKPI?.haptic?.(8);
                    onClose();
                }
                curDy = 0;
            }, { passive: true });
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        if ($('homeLepaIcon')) $('homeLepaIcon').innerHTML = LEPA_SVG;
        if ($('lepaViewAvatar')) $('lepaViewAvatar').innerHTML = LEPA_SVG;
        montarGridComprasMovil();
        iniciarEfectosAppNativa();

        if ($('selMes')) $('selMes').value = state.mes;
        if ($('selAnio')) $('selAnio').value = state.anio;
        actualizarEtiquetaPeriodo();

        $('selMes')?.addEventListener('change', () => { state.mes = $('selMes').value; cargarDatosMes(); if (state.almacenCache) renderAlmacenMovil(); closePeriodSheet(); });
        $('selAnio')?.addEventListener('change', () => { state.anio = $('selAnio').value; cargarDatosMes(); if (state.almacenCache) renderAlmacenMovil(); closePeriodSheet(); });

        $('btnOpenPeriodSheet')?.addEventListener('click', openPeriodSheet);
        $('btnClosePeriodSheet')?.addEventListener('click', closePeriodSheet);
        $('periodSheetBackdrop')?.addEventListener('click', e => { if (e.target === $('periodSheetBackdrop')) closePeriodSheet(); });

        document.querySelectorAll('.pin-key[data-digit]').forEach(b => b.addEventListener('click', () => handleDigit(b.dataset.digit)));
        $('btnPinClear')?.addEventListener('click', () => { pinBuf = ''; setTxt('pinError', ''); updDots(); });
        $('btnPinBack')?.addEventListener('click', () => { pinBuf = pinBuf.slice(0, -1); updDots(); });
        window.addEventListener('keydown', e => {
            if ($('pinGate')?.classList.contains('oculto')) return;
            if (/^\d$/.test(e.key)) handleDigit(e.key);
            else if (e.key === 'Backspace') { pinBuf = pinBuf.slice(0, -1); updDots(); }
        });

        $('btnBackShelf')?.addEventListener('click', () => cambiarVista('inicio'));
        document.querySelectorAll('.nav-item[data-view]').forEach(b => b.addEventListener('click', () => cambiarVista(b.dataset.view)));
        document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => cambiarVista(b.dataset.nav, b.dataset.sub)));
        document.querySelectorAll('[data-view-target][data-subtab]').forEach(b => {
            b.addEventListener('click', () => cambiarVista(b.dataset.viewTarget, b.dataset.subtab));
        });

        $('btnHomeAvisoEquipo')?.addEventListener('click', () => window.MKPI.abrirHubComunicacion?.('activos'));
        $('btnTallerAbrirAvisos')?.addEventListener('click', () => window.MKPI.abrirHubComunicacion?.('activos'));

        $('btnMobGuardarRef')?.addEventListener('click', guardarRefaccionesManualMovil);
        $('btnMobImportarResp')?.addEventListener('click', () => {
            if (!state.refaccionesRespaldo) { showToast('Sin respaldo en este mes'); return; }
            state.refaccionesManual = { compras: state.refaccionesRespaldo.compras || {}, ventas: state.refaccionesRespaldo.ventas || {} };
            aplicarManualAInputsMovil();
            guardarRefaccionesManualMovil();
        });
        $('btnMobSyncAlmacen')?.addEventListener('click', () => cargarAlmacenLazy(true));

        $('btnRefresh')?.addEventListener('click', ejecutarActualizacionManual);
        $('btnMobActualizarAhora')?.addEventListener('click', ejecutarActualizacionManual);
        $('btnLock')?.addEventListener('click', () => {
            closePeriodSheet();
            localStorage.removeItem(PIN_STORAGE_KEY); pinBuf = ''; updDots();
            $('appShell').classList.add('oculto'); $('pinGate').classList.remove('oculto');
        });
        $('btnCloseSheet')?.addEventListener('click', closeSheet);
        $('sheetBackdrop')?.addEventListener('click', e => { if (e.target === $('sheetBackdrop')) closeSheet(); });

        if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }
        if (localStorage.getItem(PIN_STORAGE_KEY) === '1') unlockApp(true);
    });
    // #endregion
})();
