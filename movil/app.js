(() => {
    'use strict';

    // #region 1. CONFIGURACIÓN FIREBASE (MISMAS BASES QUE MAIN)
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

    const VALID_PINS = ['0520', '2099'];
    const PIN_STORAGE_KEY = 'kpi_hyundai_movil_auth_v1';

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

    const VIEW_TITLES = {
        inicio: 'Pulso Ejecutivo',
        rentabilidad: 'Rentabilidad y Refacciones',
        citas: 'Citas y No Show',
        taller: 'Taller y Órdenes al Día',
        alertas: 'Alertas LEPA'
    };

    const fmtMoney = new Intl.NumberFormat('es-MX', {
        style: 'currency', currency: 'MXN', maximumFractionDigits: 0
    });
    const fmtMoneyDec = new Intl.NumberFormat('es-MX', {
        style: 'currency', currency: 'MXN', minimumFractionDigits: 2, maximumFractionDigits: 2
    });
    // #endregion

    // #region 2. ESTADO GLOBAL
    const state = {
        mes: String(new Date().getMonth() + 1).padStart(2, '0'),
        anio: String(new Date().getFullYear()),
        vista: 'inicio',
        filtroCitasTipo: 'todos',
        filtroAlertasTab: 'pendientes',
        snapshot: null,
        asesoresLive: null,
        refacciones: null,
        citasRaw: {},
        adicionalesTallerRaw: {},
        adicionalesVendidosRaw: {},
        historialRaw: {},
        kpiTallerRaw: {},
        mensajesLepa: [],
        ordenesExcel: [],
        ordenesFecha: '',
        notasOrdenes: {},
        chartRent: null,
        chartCitas: null,
        fbIniciado: false
    };

    let dbOrdenes = null;
    let dbPython = null;
    let fsPython = null;
    let refRefacciones = null;
    let refAdicionalesMes = null;
    const idsAtendiendo = new Set();
    // #endregion

    // #region 3. UTILIDADES
    const $ = (id) => document.getElementById(id);

    function parseNum(v) {
        if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
        if (v === null || v === undefined) return 0;
        const n = parseFloat(String(v).replace(/[^0-9.-]+/g, ''));
        return Number.isFinite(n) ? n : 0;
    }

    function esc(s) {
        return String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function setTxt(id, txt) {
        const el = $(id);
        if (el) el.textContent = txt;
    }

    function showToast(msg) {
        const t = $('mToast');
        if (!t) return;
        t.textContent = msg;
        t.classList.add('visible');
        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.classList.remove('visible'), 2600);
    }

    function hoyDate() {
        const d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    function dateToInt(d) {
        if (!d || isNaN(d.getTime())) return 0;
        return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    }

    function parseFechaCita(raw, fallbackYear) {
        if (!raw && raw !== 0) return null;
        if (typeof raw === 'number' && raw > 100000000000) {
            const d = new Date(raw);
            return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
        }
        const s = String(raw).trim();
        if (!s) return null;
        const mIso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
        if (mIso) return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
        const mDmy = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
        if (mDmy) {
            const dd = parseInt(mDmy[1], 10);
            const mm = parseInt(mDmy[2], 10);
            let yy = mDmy[3] ? parseInt(mDmy[3], 10) : (fallbackYear || new Date().getFullYear());
            if (yy < 100) yy += 2000;
            return new Date(yy, mm - 1, dd);
        }
        return null;
    }

    function formatDMY(d) {
        if (!d || isNaN(d.getTime())) return '—';
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }

    function horaAhora() {
        return new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    }

    function esMesActual() {
        const h = new Date();
        return state.mes === String(h.getMonth() + 1).padStart(2, '0') && state.anio === String(h.getFullYear());
    }

    function esSinCita(c) {
        if (!c) return false;
        if (c.es_sin_cita || c.sin_cita || c.origen === 'sin_cita') return true;
        const tipo = String(c.tipo_ingreso || c.TipoIngreso || c.tipo || c.tipo_cita || '').toUpperCase();
        const folio = String(c.Folio || c.folio || c.id || '').toUpperCase();
        return tipo.includes('SIN CITA') || folio.startsWith('SC-') || folio.startsWith('SINCITA');
    }

    function esNoShow(c) {
        if (!c) return false;
        if (c.no_show === true) return true;
        const est = String(c.estado || c.estatus || '').toUpperCase().trim();
        const asis = String(c.asistio || '').toLowerCase().trim();
        return est === 'NO_SHOW' || est === 'NO SHOW' || asis === 'no' || asis === 'no show';
    }

    function esRecibidoCita(c) {
        if (!c || esNoShow(c)) return false;
        if (c.asistio === true || c.llego === true || Boolean(c.hora_llegada)) return true;
        const asis = String(c.asistio || '').toLowerCase().trim();
        return asis === 'sí' || asis === 'si' || asis.startsWith('sí ') || asis.startsWith('si ') || asis.startsWith('asist') || asis.startsWith('lleg');
    }

    function esReagendada(c) {
        if (!c) return false;
        if (c.reagendada === true || c.reagendado === true || c.reprogramada === true) return true;
        const reag = String(c.reagendo || '').toLowerCase().trim();
        if (reag === 'sí' || reag === 'si' || reag === 'yes') return true;
        const txt = `${c.estado_seguimiento || ''} ${c.estatus_citas || ''} ${c.resultado_citas || ''}`.toUpperCase();
        return txt.includes('REAGEND') || txt.includes('REPROGR');
    }

    function clasificarServicioCita(c) {
        const catRaw = String(c.categoria || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (catRaw.includes('mantenimiento')) return 'mantenimiento';
        if (catRaw.includes('diagnostico')) return 'diagnostico';
        if (catRaw.includes('reparacion')) return 'reparacion';

        const txt = `${c.Servicio || c.servicio || ''} ${c.TipoIngreso || c.tipo_ingreso || ''} ${c.motivo || ''}`
            .toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (/DIAGN|REVISI|FALLA|RUIDO|TESTIGO|CHECK\s*ENGINE|VIBRA|SCANNER|ESCANER|NO\s+PRENDE|NO\s+ENCIENDE|GARANT/.test(txt)) {
            return 'diagnostico';
        }
        if (/REPARA|BALATA|FRENO|AMORTIG|SUSPEN|CLUTCH|EMBRAG|TRANSMIS|BATERIA|BANDA|HOJALAT|PINTURA|SUSTITUC|CORRECC|PARABRISAS|ALINEACION|BALANCEO|LLANTA|CLIMA|AIRE\s+ACOND/.test(txt)) {
            return 'reparacion';
        }
        return 'mantenimiento';
    }

    function modeloCorto(veh) {
        const v = String(veh || '').trim();
        if (!v) return 'Unidad';
        const up = v.toUpperCase();
        const modelos = ['CRETA GRAND', 'SANTA FE', 'GRAND I10', 'CRETA', 'HB20', 'TUCSON', 'ELANTRA', 'ACCENT', 'PALISADE', 'STARIA', 'IONIQ', 'KONA', 'SONATA', 'VENUE'];
        for (const m of modelos) {
            if (up.includes(m)) return m;
        }
        return v.split(/\s+/).slice(0, 2).join(' ');
    }

    function setSyncStatus(ok, text) {
        const dot = $('liveDot');
        if (dot) dot.classList.toggle('offline', !ok);
        setTxt('headerSync', text);
    }
    // #endregion

    // #region 4. PIN GATE & NAVEGACIÓN
    let pinBuffer = '';

    function updatePinDots() {
        const dots = document.querySelectorAll('#pinDots span');
        dots.forEach((sp, i) => sp.classList.toggle('filled', i < pinBuffer.length));
    }

    function unlockApp() {
        localStorage.setItem(PIN_STORAGE_KEY, '1');
        $('pinGate').classList.add('oculto');
        $('appShell').classList.remove('oculto');
        iniciarFirebase();
    }

    function lockApp() {
        localStorage.removeItem(PIN_STORAGE_KEY);
        pinBuffer = '';
        updatePinDots();
        setTxt('pinError', '');
        $('appShell').classList.add('oculto');
        $('pinGate').classList.remove('oculto');
    }

    function handlePinDigit(d) {
        if (pinBuffer.length >= 4) return;
        pinBuffer += String(d);
        setTxt('pinError', '');
        updatePinDots();
        if (pinBuffer.length === 4) {
            if (VALID_PINS.includes(pinBuffer)) {
                unlockApp();
            } else {
                const dotsEl = $('pinDots');
                dotsEl?.classList.remove('shake');
                void dotsEl?.offsetWidth;
                dotsEl?.classList.add('shake');
                setTxt('pinError', 'PIN incorrecto. Intenta de nuevo.');
                setTimeout(() => {
                    pinBuffer = '';
                    updatePinDots();
                }, 320);
            }
        }
    }

    function cambiarVista(vista) {
        if (!VIEW_TITLES[vista]) return;
        state.vista = vista;
        setTxt('headerTitle', VIEW_TITLES[vista]);

        document.querySelectorAll('.m-view').forEach(sec => {
            sec.classList.toggle('activa', sec.id === `view-${vista}`);
        });
        document.querySelectorAll('.nav-item').forEach(btn => {
            btn.classList.toggle('activa', btn.dataset.view === vista);
        });
        window.scrollTo({ top: 0, behavior: 'instant' });

        // Re-dibujar gráficas si entramos a su vista para tamaño exacto
        if (vista === 'rentabilidad') renderRentabilidad();
        if (vista === 'citas') renderCitas();
    }

    function openSheet({ title, sub, cells = [], blocks = [] }) {
        setTxt('sheetTitle', title || 'Detalle');
        setTxt('sheetSub', sub || '');
        const body = $('sheetBody');
        let html = '';
        if (cells.length) {
            html += `<div class="sheet-grid">${cells.map(c => `
                <div class="sheet-cell">
                    <span>${esc(c.label)}</span>
                    <strong>${esc(c.value || '—')}</strong>
                </div>
            `).join('')}</div>`;
        }
        blocks.forEach(b => {
            if (!b.value) return;
            html += `<div class="sheet-block">
                <div class="sheet-block-lbl">${esc(b.label)}</div>
                <div class="sheet-block-txt">${esc(b.value)}</div>
            </div>`;
        });
        body.innerHTML = html;
        $('sheetBackdrop').classList.remove('oculto');
    }

    function closeSheet() {
        $('sheetBackdrop')?.classList.add('oculto');
    }
    // #endregion

    // #region 5. CONEXIÓN FIREBASE EN VIVO
    function iniciarFirebase() {
        if (state.fbIniciado) return;
        if (typeof firebase === 'undefined') {
            setSyncStatus(false, 'Sin conexión a Firebase');
            return;
        }
        state.fbIniciado = true;

        try {
            if (!firebase.apps.length) firebase.initializeApp(CONFIG_ORDENES);
            dbOrdenes = firebase.database();

            let appPy;
            try { appPy = firebase.initializeApp(CONFIG_PYTHON, 'AppPythonMovil'); }
            catch { appPy = firebase.app('AppPythonMovil'); }

            dbPython = appPy.database();
            fsPython = appPy.firestore();

            suscribirStreamsGlobales();
            cargarDatosMes();
        } catch (err) {
            console.error('Error iniciando Firebase móvil:', err);
            setSyncStatus(false, 'Error de conexión');
        }
    }

    function suscribirStreamsGlobales() {
        // 1. Citas diarias (en vivo)
        dbPython.ref('citas_diarias').on('value', (snap) => {
            state.citasRaw = snap.val() || {};
            setSyncStatus(true, `En vivo · ${horaAhora()}`);
            renderTodoOperativo();
        });

        // 2. Trabajos adicionales en taller
        dbPython.ref('trabajos_adicionales_taller').on('value', (snap) => {
            state.adicionalesTallerRaw = snap.val() || {};
            renderTaller();
            renderInicio();
        });

        // 3. Historial completado (Ventas Perdidas + Entregados)
        dbPython.ref('historial_completado').on('value', (snap) => {
            state.historialRaw = snap.val() || {};
            renderCitas();
            renderAlertas();
            renderInicio();
        });

        // 4. KPI Taller (técnicos)
        dbPython.ref('kpi_taller').on('value', (snap) => {
            state.kpiTallerRaw = snap.val() || {};
            renderTaller();
            renderCitas();
            renderInicio();
        });

        // 5. Mensajes LEPA (Admin)
        dbPython.ref('mensajes_lepa').limitToLast(60).on('value', (snap) => {
            const raw = snap.val() || {};
            state.mensajesLepa = Object.entries(raw)
                .map(([k, v]) => (v ? { ...v, id: v.id || k } : null))
                .filter(Boolean);
            renderAlertas();
            renderInicio();
        });

        // 6. Órdenes al Día (excel_compartido + notas)
        dbOrdenes.ref('notas').on('value', (snap) => {
            state.notasOrdenes = snap.val() || {};
            renderTaller();
            renderInicio();
        });

        dbOrdenes.ref('excel_compartido').on('value', (snap) => {
            const val = snap.val();
            if (val && val.datos_json) {
                try {
                    const arr = JSON.parse(val.datos_json);
                    if (Array.isArray(arr)) {
                        state.ordenesExcel = arr;
                        state.ordenesFecha = val.fecha_subida || 'Reciente';
                    }
                } catch {}
            }
            renderTaller();
            renderInicio();
        });

        // 7. Asesores en vivo (Firestore comisiones_app)
        fsPython.collection('comisiones_app').onSnapshot((snap) => {
            const live = { caratula: {}, kpi_data: {}, servicios: {}, historial: {} };
            snap.forEach((doc) => {
                const d = doc.data() || {};
                if (doc.id === 'datos_caratula') live.caratula = d;
                else if (doc.id === 'kpi_data') live.kpi_data = d;
                else if (doc.id === 'servicios_data') live.servicios = d;
                else if (doc.id === 'historial_data') live.historial = d;
            });
            state.asesoresLive = live;
            renderRentabilidad();
        }, (err) => console.warn('Firestore comisiones_app:', err));
    }

    function cargarDatosMes() {
        if (!fsPython || !dbPython) return;
        const claveFs = `${state.anio}_${state.mes}`;
        const claveRt = `${state.anio}-${state.mes}`;

        setTxt('headerSnapshotDate', 'Buscando…');

        // Snapshot mensual de Rentabilidad
        fsPython.collection('historico_mensual').doc(claveFs).get()
            .then((doc) => {
                if (doc.exists) {
                    state.snapshot = doc.data();
                    const f = String(state.snapshot.fecha_registro || '').split(',')[0] || 'Guardado';
                    setTxt('headerSnapshotDate', `Act: ${f}`);
                } else {
                    state.snapshot = null;
                    setTxt('headerSnapshotDate', 'Sin snapshot');
                }
                renderInicio();
                renderRentabilidad();
            })
            .catch((err) => {
                console.error('Error cargando snapshot:', err);
                setTxt('headerSnapshotDate', 'Error snapshot');
            });

        // Refacciones en vivo del mes
        if (refRefacciones) refRefacciones.off();
        refRefacciones = dbPython.ref(`respaldos/${claveRt}`);
        refRefacciones.on('value', (snap) => {
            state.refacciones = snap.val() || null;
            renderInicio();
            renderRentabilidad();
        });

        // Adicionales vendidos del mes
        if (refAdicionalesMes) refAdicionalesMes.off();
        refAdicionalesMes = dbPython.ref(`adicionales_vendidos/${claveRt}`);
        refAdicionalesMes.on('value', (snap) => {
            state.adicionalesVendidosRaw = snap.val() || {};
            renderAlertas();
        });

        renderTodoOperativo();
    }

    function renderTodoOperativo() {
        renderInicio();
        renderCitas();
        renderTaller();
        renderAlertas();
    }
    // #endregion

    // #region 6. CÁLCULOS COMPARTIDOS
    function calcularMetricasRentabilidad() {
        const snap = state.snapshot || {};
        const items = Array.isArray(snap.rentabilidad?.items) ? snap.rentabilidad.items : [];
        const objGlobal = parseNum(snap.objetivoMensual) || 1000000;
        const objFila = snap.objetivosFilaMemoria || {};
        const ordMem = snap.ordenesMemoria || {};

        let ventaSinIva = 0;
        let costoTot = 0;
        let utilServ = 0;

        const divisiones = items.map(it => {
            const vBruta = parseNum(it.ventaBruta);
            const vSin = vBruta / 1.16;
            const cos = parseNum(it.costo);
            const util = it.utilidad !== undefined ? parseNum(it.utilidad) : (vSin - cos);
            const obj = parseNum(objFila[it.nombre]);
            const ord = Math.round(parseNum(ordMem[it.nombre]));
            ventaSinIva += vSin;
            costoTot += cos;
            utilServ += util;
            return {
                nombre: it.nombre || 'División',
                ventaSinIva: vSin,
                costo: cos,
                utilidad: util,
                objetivo: obj,
                ordenes: ord,
                alcance: obj > 0 ? (vSin / obj) * 100 : 0
            };
        });

        // Refacciones en vivo
        const ref = state.refacciones || {};
        const ventas = ref.ventas || {};
        const venMost = parseNum(ventas.mostrador?.venta);
        const cosMost = parseNum(ventas.mostrador?.costo);
        const objMost = parseNum(ventas.mostrador?.obj);
        const venTall = parseNum(ventas.taller?.venta);
        const cosTall = parseNum(ventas.taller?.costo);
        const objTall = parseNum(ventas.taller?.obj);

        const utMost = venMost - cosMost;
        const utTall = venTall - cosTall;
        const utRefTot = utMost + utTall;
        const objRefTot = objMost + objTall;
        const venRefTot = venMost + venTall;
        const alcRef = objRefTot > 0 ? (venRefTot / objRefTot) * 100 : 0;

        const compras = ref.compras || {};
        let compObj = 0, compReal = 0;
        Object.values(compras).forEach(c => {
            compObj += parseNum(c?.obj);
            compReal += parseNum(c?.real);
        });

        const obsArr = Array.isArray(ref.obsoletos) ? ref.obsoletos : Object.values(ref.obsoletos || {});
        let g3Sku = 0, g4Sku = 0, obsMonto = 0;
        obsArr.forEach(o => {
            const cl = String(o?.clasificacion || '').toUpperCase();
            if (cl.includes('G3')) { g3Sku++; obsMonto += parseNum(o.importe); }
            else if (cl.includes('G4')) { g4Sku++; obsMonto += parseNum(o.importe); }
        });

        const utilGlobal = utilServ + utMost;
        const alcanceGlobal = objGlobal > 0 ? (ventaSinIva / objGlobal) * 100 : 0;
        const margenPct = ventaSinIva > 0 ? (utilGlobal / ventaSinIva) * 100 : 0;

        return {
            tieneSnapshot: Boolean(state.snapshot && items.length > 0),
            fechaRegistro: snap.fecha_registro || 'Sin mes guardado',
            objGlobal,
            ventaSinIva,
            utilServ,
            utMost,
            utilGlobal,
            alcanceGlobal,
            margenPct,
            faltante: Math.max(0, objGlobal - ventaSinIva),
            divisiones,
            ref: {
                venMost, cosMost, objMost, utMost,
                venTall, cosTall, objTall, utTall,
                utRefTot, objRefTot, venRefTot, alcRef,
                compObj, compReal, g3Sku, g4Sku, obsMonto
            }
        };
    }

    function calcularMetricasCitas(filtroTipo = 'todos') {
        const hoy = hoyDate();
        const hoyInt = dateToInt(hoy);
        const mesNum = parseInt(state.mes, 10);
        const anioNum = parseInt(state.anio, 10);

        // Mapa de categoría real desde kpi_taller por Folio (idéntico a asesores_citas.js)
        const mapaCatTaller = new Map();
        Object.entries(state.kpiTallerRaw || {}).forEach(([llave, tr]) => {
            if (!tr) return;
            const folio = String(tr.Folio || String(llave).split('_')[0] || '').trim().toUpperCase();
            if (!folio) return;
            const cat = String(tr.categoria || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
            let tipo = '';
            if (cat.includes('mantenimiento')) tipo = 'mantenimiento';
            else if (cat.includes('diagnostico')) tipo = 'diagnostico';
            else if (cat.includes('reparacion')) tipo = 'reparacion';
            if (tipo && (!mapaCatTaller.has(folio) || (mapaCatTaller.get(folio) === 'mantenimiento' && tipo !== 'mantenimiento'))) {
                mapaCatTaller.set(folio, tipo);
            }
        });

        let totalCitas = 0;
        let recibidas = 0;
        let mantRec = 0;
        let diagCount = 0;
        let repCount = 0;
        let sinCitaCount = 0;
        let noShowTotal = 0;
        let noShowReag = 0;
        let noShowPerd = 0;

        const porDia = {};
        const weekdayStats = { 1: { tot: 0, ns: 0 }, 2: { tot: 0, ns: 0 }, 3: { tot: 0, ns: 0 }, 4: { tot: 0, ns: 0 }, 5: { tot: 0, ns: 0 }, 6: { tot: 0, ns: 0 } };
        const motivosMap = {};
        const sleeping = [];

        Object.entries(state.citasRaw || {}).forEach(([k, c]) => {
            if (!c || typeof c !== 'object') return;
            const fObj = parseFechaCita(c.Fecha || c.fecha_cita || c.fecha, anioNum);
            if (!fObj) return;
            if ((fObj.getMonth() + 1) !== mesNum || fObj.getFullYear() !== anioNum) return;

            const fInt = dateToInt(fObj);
            if (fInt <= 0 || fInt > hoyInt) return; // Corte estricto hasta HOY

            const folioUp = String(c.Folio || c.folio || '').trim().toUpperCase();
            const cat = (folioUp && mapaCatTaller.has(folioUp)) ? mapaCatTaller.get(folioUp) : clasificarServicioCita(c);

            if (filtroTipo === 'mantenimiento' && cat !== 'mantenimiento') return;
            if (filtroTipo === 'diagrep' && cat === 'mantenimiento') return;

            const ns = esNoShow(c);
            const rec = esRecibidoCita(c);

            // Sleeping Over ACTIVOS: !oculto && !noShow && fecha < hoy
            if (!c.oculto && !ns && fInt < hoyInt) {
                const dias = Math.max(1, Math.round((hoy.getTime() - fObj.getTime()) / 86400000));
                sleeping.push({
                    ...c,
                    cliente: c.Cliente || c.cliente || 'Sin cliente',
                    vehiculo: c.Vehiculo || c.vehiculo || '',
                    placas: c.Placas || c.placas || 'S/P',
                    asesor: c.Asesor || c.asesor || 'Sin asignar',
                    servicio: c.Servicio || c.servicio || c.motivo || 'Sin descripción',
                    folio: c.Folio || c.folio || k,
                    vin: c.VIN || c.vin || c.Serie || c.serie || '',
                    _key: k,
                    _dias: dias,
                    _fechaFmt: formatDMY(fObj),
                    _cat: cat
                });
            }

            if (rec) {
                if (cat === 'mantenimiento') mantRec++;
                else if (cat === 'diagnostico') diagCount++;
                else repCount++;
            }

            if (esSinCita(c)) {
                sinCitaCount++;
                return;
            }

            totalCitas++;
            const dayKey = `${fObj.getFullYear()}-${String(fObj.getMonth() + 1).padStart(2, '0')}-${String(fObj.getDate()).padStart(2, '0')}`;
            if (!porDia[dayKey]) {
                porDia[dayKey] = { total: 0, ns: 0, label: `${String(fObj.getDate()).padStart(2, '0')}/${String(fObj.getMonth() + 1).padStart(2, '0')}` };
            }
            porDia[dayKey].total++;

            const wd = fObj.getDay();
            if (weekdayStats[wd]) weekdayStats[wd].tot++;

            if (ns) {
                noShowTotal++;
                porDia[dayKey].ns++;
                if (weekdayStats[wd]) weekdayStats[wd].ns++;
                const reag = esReagendada(c);
                if (reag) noShowReag++;
                else noShowPerd++;

                const mot = String(c.motivo || c.motivo_noshow || c.comentarios_citas || 'No Especificado').trim() || 'No Especificado';
                const motKey = mot.length > 42 ? mot.slice(0, 42) + '…' : mot;
                if (!motivosMap[motKey]) motivosMap[motKey] = { total: 0, reag: 0, perd: 0 };
                motivosMap[motKey].total++;
                if (reag) motivosMap[motKey].reag++;
                else motivosMap[motKey].perd++;
            } else if (rec) {
                recibidas++;
            }
        });
        sleeping.sort((a, b) => b._dias - a._dias);

        return {
            totalCitas,
            recibidas,
            pctRec: totalCitas > 0 ? (recibidas / totalCitas) * 100 : 0,
            mantRec,
            diagCount,
            repCount,
            sinCitaCount,
            noShowTotal,
            noShowPct: totalCitas > 0 ? (noShowTotal / totalCitas) * 100 : 0,
            noShowReag,
            noShowPerd,
            porDia,
            weekdayStats,
            motivos: Object.entries(motivosMap).sort((a, b) => b[1].total - a[1].total),
            sleeping
        };
    }

    function calcularMetricasTaller() {
        const hoyInt = dateToInt(hoyDate());
        const anioNum = parseInt(state.anio, 10);
        const mesNum = parseInt(state.mes, 10);

        let enBahia = 0, enEspera = 0, finHoy = 0, adicActivos = 0;
        const activos = [];

        Object.entries(state.citasRaw || {}).forEach(([k, c]) => {
            if (!c || c.oculto === true || esNoShow(c)) return;
            const fObj = parseFechaCita(c.Fecha || c.fecha_cita || c.fecha, anioNum);
            const fInt = dateToInt(fObj);
            if (fInt > hoyInt) return;

            const cliente = c.Cliente || c.cliente || 'Cliente';
            const veh = c.Vehiculo || c.vehiculo || '';
            const placas = c.Placas || c.placas || '—';
            const asesor = c.Asesor || c.asesor || '—';
            const servicio = c.Servicio || c.servicio || c.motivo || 'Servicio';
            const horaCita = c.Hora || c.hora_cita || '—';

            const estT = String(c.estatus_taller || c.estado_taller || '').toUpperCase();
            const tieneInicio = Boolean(c.hora_confirmacion || c.hora_asignacion || c.tecnico);
            const tieneFin = Boolean(c.hora_termino || estT.includes('TERMIN') || estT.includes('LISTO'));

            if (tieneFin) {
                if (fInt === hoyInt) finHoy++;
            } else if (tieneInicio || estT.includes('PROCESO') || estT.includes('TRABAJ')) {
                enBahia++;
                activos.push({
                    tipo: 'bahia',
                    titulo: cliente,
                    vehiculo: modeloCorto(veh),
                    placas,
                    tecnico: c.tecnico || 'En bahía',
                    asesor,
                    servicio,
                    hora: c.hora_confirmacion || c.hora_asignacion || horaCita,
                    raw: c
                });
            } else if (fInt === hoyInt && esRecibidoCita(c)) {
                enEspera++;
                activos.push({
                    tipo: 'espera',
                    titulo: cliente,
                    vehiculo: modeloCorto(veh),
                    placas,
                    tecnico: 'En espera',
                    asesor,
                    servicio,
                    hora: c.hora_llegada || horaCita,
                    raw: c
                });
            }
        });

        Object.entries(state.adicionalesTallerRaw || {}).forEach(([k, a]) => {
            if (!a || a.oculto === true) return;
            const est = String(a.estado || a.estatus || '').toUpperCase();
            if (est === 'TERMINADO' || est === 'FINALIZADO' || a.hora_termino) return;
            adicActivos++;
            activos.unshift({
                tipo: 'adicional',
                titulo: `⚡ ${a.Cliente || a.cliente || 'Adicional'}`,
                vehiculo: modeloCorto(a.Vehiculo || a.vehiculo),
                placas: a.Placas || a.placas || '—',
                tecnico: a.tecnico || 'Pendiente técnico',
                asesor: a.Asesor || a.asesor || '—',
                servicio: a.descripcion || a.Servicio || a.servicio || 'Trabajo adicional',
                hora: a.hora_creacion || a.hora || '—',
                raw: a
            });
        });

        // Órdenes al Día (excel_compartido)
        const secciones = {
            'N': { titulo: 'NORMALES', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            'A': { titulo: 'SINIESTROS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            'G': { titulo: 'GARANTÍAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            'S': { titulo: 'SEMINUEVOS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            'V': { titulo: 'VENTAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 },
            'I': { titulo: 'INTERNAS', ord: 0, tot: 0, ok: 0, warn: 0, err: 0, bo: 0 }
        };
        const ordGlobal = { tot: 0, dinero: 0, ok: 0, warn: 0, err: 0, bo: 0 };

        (state.ordenesExcel || []).forEach(fila => {
            if (!fila) return;
            const orden = String(fila['Orden'] || '').trim().toUpperCase();
            if (orden.length <= 1) return;
            const sec = secciones[orden.charAt(0)];
            if (!sec) return;

            const nota = state.notasOrdenes[orden] || {};
            const estF = String(nota.comentario || '').trim().toUpperCase();
            const dias = parseNum(fila['Dias']);
            const imp = parseNum(fila['Importe  S/iva '] ?? fila['Importe S/iva'] ?? 0);

            sec.ord++; sec.tot += imp;
            ordGlobal.tot++; ordGlobal.dinero += imp;

            if (estF === 'BO') { sec.bo++; ordGlobal.bo++; }
            else if (dias >= 30) { sec.err++; ordGlobal.err++; }
            else if (dias >= 15) { sec.warn++; ordGlobal.warn++; }
            else { sec.ok++; ordGlobal.ok++; }
        });

        // Productividad técnicos (kpi_taller del mes)
        const tecMap = {};
        let tecTotTrab = 0;
        Object.values(state.kpiTallerRaw || {}).forEach(t => {
            if (!t || typeof t !== 'object') return;
            const fObj = parseFechaCita(t.fecha || t.fecha_termino || t.ts_termino, anioNum);
            if (fObj && ((fObj.getMonth() + 1) !== mesNum || fObj.getFullYear() !== anioNum)) return;

            const nombre = String(t.tecnico || t.mecanico || 'Sin asignar').trim();
            if (!tecMap[nombre]) tecMap[nombre] = { nombre, total: 0, mant: 0, rep: 0, diag: 0, minsSum: 0, minsCnt: 0 };
            tecMap[nombre].total++;
            tecTotTrab++;

            const cat = clasificarServicioCita(t);
            if (cat === 'mantenimiento') tecMap[nombre].mant++;
            else if (cat === 'diagnostico') tecMap[nombre].diag++;
            else tecMap[nombre].rep++;

            const tsIni = Number(t.ts_confirmacion || t.ts_asignacion || 0);
            const tsFin = Number(t.ts_termino || 0);
            if (tsIni > 0 && tsFin > tsIni) {
                const m = Math.round((tsFin - tsIni) / 60000);
                if (m >= 1 && m <= 600) { tecMap[nombre].minsSum += m; tecMap[nombre].minsCnt++; }
            }
        });

        const tecnicos = Object.values(tecMap).sort((a, b) => b.total - a.total);
        return { enBahia, enEspera, finHoy, adicActivos, activos, secciones, ordGlobal, tecnicos, tecTotTrab };
    }

    function obtenerLepaAdmin() {
        const limite = Date.now() - 72 * 3600 * 1000;
        const mios = (state.mensajesLepa || [])
            .filter(m => m && m.para === 'admin:main')
            .sort((a, b) => {
                const pa = a.estado === 'pendiente' ? 0 : 1;
                const pb = b.estado === 'pendiente' ? 0 : 1;
                if (pa !== pb) return pa - pb;
                return (b.ts || 0) - (a.ts || 0);
            });
        const pendientes = mios.filter(m => m.estado === 'pendiente' && (m.ts || Date.now()) >= limite);
        return { mios, pendientes };
    }
    // #endregion

    // #region 7. RENDERIZADO DE VISTAS
    function renderInicio() {
        const r = calcularMetricasRentabilidad();
        const c = calcularMetricasCitas('todos');
        const t = calcularMetricasTaller();
        const lepa = obtenerLepaAdmin();

        // Hero Rentabilidad
        setTxt('homeVentaTotal', fmtMoney.format(r.ventaSinIva));
        setTxt('homeObjetivoTxt', `Objetivo: ${fmtMoney.format(r.objGlobal)}`);
        setTxt('homeFaltanteTxt', r.faltante > 0 ? `Faltante: ${fmtMoney.format(r.faltante)}` : '¡Objetivo cumplido!');
        setTxt('homeUtilidadGlobal', fmtMoney.format(r.utilGlobal));
        setTxt('homeMargenPct', `${r.margenPct.toFixed(1)}%`);

        const badge = $('homeAlcanceBadge');
        if (badge) {
            badge.textContent = `${r.alcanceGlobal.toFixed(1)}%`;
            badge.className = 'hero-badge ' + (r.alcanceGlobal >= 95 ? '' : (r.alcanceGlobal >= 70 ? 'warn' : 'err'));
        }
        const bar = $('homeProgressBar');
        if (bar) bar.style.width = `${Math.min(100, Math.max(0, r.alcanceGlobal))}%`;

        // 4 Tiles semáforo
        setTxt('homeCitasTotal', String(c.totalCitas));
        setTxt('homeCitasSub', `Recibidas: ${c.recibidas} (${c.pctRec.toFixed(0)}%)`);
        const dotC = $('dotCitas');
        if (dotC) dotC.className = 'kpi-dot ' + (c.pctRec >= 85 ? 'ok' : (c.pctRec >= 70 ? 'warn' : 'err'));

        setTxt('homeNoShowPct', `${c.noShowPct.toFixed(1)}%`);
        setTxt('homeNoShowSub', `${c.noShowTotal} citas · Reag: ${c.noShowReag}`);
        const dotN = $('dotNoShow');
        if (dotN) dotN.className = 'kpi-dot ' + (c.noShowPct <= 8 ? 'ok' : (c.noShowPct <= 15 ? 'warn' : 'err'));

        setTxt('homeRefAlc', `${r.ref.alcRef.toFixed(0)}%`);
        setTxt('homeRefSub', `Util: ${fmtMoney.format(r.ref.utRefTot)}`);
        const dotR = $('dotRef');
        if (dotR) dotR.className = 'kpi-dot ' + (r.ref.alcRef >= 95 ? 'ok' : (r.ref.alcRef >= 70 ? 'warn' : 'err'));

        setTxt('homeTallerBahia', String(t.enBahia + t.adicActivos));
        setTxt('homeTallerSub', `Sleeping: ${c.sleeping.length} · Órd: ${t.ordGlobal.tot}`);
        const dotT = $('dotTaller');
        if (dotT) dotT.className = 'kpi-dot ' + (c.sleeping.length <= 3 ? 'info' : 'warn');

        // Banner LEPA si hay pendientes
        const banner = $('homeLepaBanner');
        if (banner) {
            if (lepa.pendientes.length > 0) {
                banner.classList.remove('oculto');
                setTxt('homeLepaTitle', `${lepa.pendientes.length} alerta(s) LEPA sin confirmar`);
                setTxt('homeLepaSub', lepa.pendientes[0].texto || 'Toca para revisar y marcar Enterado');
            } else {
                banner.classList.add('oculto');
            }
        }

        // Badge nav bottom
        const navB = $('navAlertBadge');
        if (navB) {
            navB.textContent = lepa.pendientes.length > 9 ? '9+' : String(lepa.pendientes.length);
            navB.classList.toggle('oculto', lepa.pendientes.length === 0);
        }

        // Sleeping Over en Inicio
        setTxt('homeSleepingCount', String(c.sleeping.length));
        renderSleepingList('homeSleepingList', c.sleeping);
    }

    function renderSleepingList(containerId, list) {
        const cont = $(containerId);
        if (!cont) return;
        if (!list.length) {
            cont.innerHTML = `<div class="empty-state">Sin unidades rezagadas en taller (Sleeping Over en 0).</div>`;
            return;
        }
        cont.innerHTML = list.map((u, idx) => {
            const sev = u._dias >= 5 ? 'err' : (u._dias >= 2 ? 'warn' : 'info');
            return `<button type="button" class="unit-card ${sev}" data-sleep-idx="${idx}" data-sleep-src="${containerId}">
                <div class="unit-top">
                    <span class="unit-title">${esc(u.cliente || 'Sin cliente')}</span>
                    <span class="unit-tag ${sev}">${u._dias} ${u._dias === 1 ? 'día' : 'días'}</span>
                </div>
                <div class="unit-sub">${esc(modeloCorto(u.vehiculo))} · ${esc(u.placas || 'Sin placas')} · ${esc(u.asesor || 'Sin asesor')}</div>
                <div class="unit-desc">${esc(u.servicio || u.motivo || 'Sin descripción de servicio')}</div>
            </button>`;
        }).join('');

        cont.querySelectorAll('[data-sleep-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const u = list[parseInt(btn.dataset.sleepIdx, 10)];
                if (!u) return;
                openSheet({
                    title: u.cliente || 'Unidad en Taller',
                    sub: `Ingreso: ${u._fechaFmt} · ${u._dias} ${u._dias === 1 ? 'día' : 'días'} en taller`,
                    cells: [
                        { label: 'Vehículo', value: u.vehiculo || '—' },
                        { label: 'Placas', value: u.placas || '—' },
                        { label: 'Asesor', value: u.asesor || '—' },
                        { label: 'Folio / VIN', value: u.vin || u.folio || '—' }
                    ],
                    blocks: [
                        { label: 'A qué llegó (Servicio)', value: u.servicio || u.motivo || 'Sin especificar' },
                        { label: 'Comentarios / Seguimiento', value: u.comentarios || u.observaciones || u.comentario_sleeping || '' }
                    ]
                });
            });
        });
    }

    function renderRentabilidad() {
        const r = calcularMetricasRentabilidad();

        setTxt('rentFechaSub', `Guardado: ${r.fechaRegistro}`);
        setTxt('rentVentaSinIva', fmtMoney.format(r.ventaSinIva));
        setTxt('rentUtilServ', fmtMoney.format(r.utilServ));
        setTxt('rentUtilMost', fmtMoney.format(r.utMost));

        const alcPill = $('rentAlcancePill');
        if (alcPill) {
            alcPill.textContent = `${r.alcanceGlobal.toFixed(1)}%`;
            alcPill.className = 'status-pill ' + (r.alcanceGlobal >= 95 ? 'ok' : (r.alcanceGlobal >= 70 ? 'warn' : 'err'));
        }

        // Lista divisiones
        const divCont = $('rentDivisionList');
        if (divCont) {
            if (!r.divisiones.length) {
                divCont.innerHTML = `<div class="empty-state">No hay snapshot guardado en Main para ${state.mes}/${state.anio}. Usa "Guardar Mes" en escritorio.</div>`;
            } else {
                divCont.innerHTML = r.divisiones.map(d => {
                    const cls = d.alcance >= 100 ? 'txt-ok' : (d.alcance >= 75 ? 'txt-warn' : 'txt-err');
                    return `<div class="div-row">
                        <div class="div-row-top">
                            <span>${esc(d.nombre)}</span>
                            <span class="${cls}">${fmtMoney.format(d.ventaSinIva)}</span>
                        </div>
                        <div class="div-row-meta">
                            <span>Obj: ${fmtMoney.format(d.objetivo)} (${d.alcance.toFixed(0)}%)</span>
                            <span>Util: ${fmtMoney.format(d.utilidad)}${d.ordenes ? ` · ${d.ordenes} órd.` : ''}</span>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill" style="width:${Math.min(100, Math.max(0, d.alcance))}%"></div>
                        </div>
                    </div>`;
                }).join('');
            }
        }

        // Gráfica Rentabilidad (solo cuando la vista está visible)
        if (state.vista === 'rentabilidad' && typeof Chart !== 'undefined') {
            const canvas = $('chartRentabilidad');
            if (canvas) {
                if (state.chartRent) state.chartRent.destroy();
                state.chartRent = new Chart(canvas.getContext('2d'), {
                    type: 'bar',
                    data: {
                        labels: r.divisiones.map(d => d.nombre.slice(0, 12)),
                        datasets: [
                            { label: 'Venta S/IVA', data: r.divisiones.map(d => Math.round(d.ventaSinIva)), backgroundColor: '#181818', borderRadius: 6 },
                            { label: 'Objetivo', data: r.divisiones.map(d => Math.round(d.objetivo)), backgroundColor: '#d8d1be', borderRadius: 6 }
                        ]
                    },
                    options: {
                        indexAxis: 'y',
                        responsive: true,
                        maintainAspectRatio: false,
                        animation: { duration: 220 },
                        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } },
                        scales: {
                            x: { ticks: { font: { size: 10 }, callback: v => `$${Math.round(v / 1000)}k` }, grid: { color: '#eee9db' } },
                            y: { ticks: { font: { size: 10, weight: '700' } }, grid: { display: false } }
                        }
                    }
                });
            }
        }

        // Refacciones en Vivo
        const refPill = $('refLiveAlcPill');
        if (refPill) {
            refPill.textContent = `${r.ref.alcRef.toFixed(0)}%`;
            refPill.className = 'status-pill ' + (r.ref.alcRef >= 100 ? 'ok' : (r.ref.alcRef >= 75 ? 'warn' : 'err'));
        }
        setTxt('refVenMost', fmtMoney.format(r.ref.venMost));
        setTxt('refObjMost', `Obj: ${fmtMoney.format(r.ref.objMost)} · Util: ${fmtMoney.format(r.ref.utMost)}`);
        setTxt('refVenTall', fmtMoney.format(r.ref.venTall));
        setTxt('refObjTall', `Obj: ${fmtMoney.format(r.ref.objTall)} · Util: ${fmtMoney.format(r.ref.utTall)}`);
        const compPct = r.ref.compObj > 0 ? (r.ref.compReal / r.ref.compObj) * 100 : 0;
        setTxt('refComprasTot', fmtMoney.format(r.ref.compReal));
        setTxt('refComprasObj', `Obj: ${fmtMoney.format(r.ref.compObj)} (${compPct.toFixed(0)}%)`);
        setTxt('refObsMonto', fmtMoney.format(r.ref.obsMonto));
        setTxt('refObsSku', `G3: ${r.ref.g3Sku} · G4: ${r.ref.g4Sku} SKUs`);

        // Asesores
        const fuenteAs = esMesActual() && state.asesoresLive ? state.asesoresLive : (state.snapshot?.asesores || {});
        const kpiData = fuenteAs.kpi_data || {};
        const caratula = fuenteAs.caratula || {};
        const nombres = Object.keys(kpiData);
        const asList = $('asesoresList');
        if (asList) {
            if (!nombres.length) {
                asList.innerHTML = `<div class="empty-state">Sin datos de asesores para este periodo.</div>`;
            } else {
                const rows = nombres.map(n => {
                    const obj = parseNum(caratula[n]?.objetivo);
                    const ven = parseNum(caratula[n]?.venta);
                    const alc = obj > 0 ? (ven / obj) * 100 : 0;
                    return { nombre: n, obj, ven, alc };
                }).sort((a, b) => b.alc - a.alc);

                asList.innerHTML = rows.map(a => `
                    <div class="div-row">
                        <div class="div-row-top">
                            <span>${esc(a.nombre)}</span>
                            <span class="${a.alc >= 100 ? 'txt-ok' : 'txt-err'}">${a.alc.toFixed(1)}%</span>
                        </div>
                        <div class="div-row-meta">
                            <span>Venta: ${fmtMoney.format(a.ven)}</span>
                            <span>Obj: ${fmtMoney.format(a.obj)}</span>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill" style="width:${Math.min(100, Math.max(0, a.alc))}%"></div>
                        </div>
                    </div>
                `).join('');
            }
        }
    }

    function renderCitas() {
        const c = calcularMetricasCitas(state.filtroCitasTipo);

        setTxt('citasTotVal', String(c.totalCitas));
        setTxt('citasRecSub', `Recibidas: ${c.recibidas} (${c.pctRec.toFixed(0)}%)`);
        setTxt('citasNsVal', `${c.noShowPct.toFixed(1)}%`);
        setTxt('citasNsSub', `${c.noShowTotal} · Reag: ${c.noShowReag} · Perd: ${c.noShowPerd}`);
        setTxt('citasMantVal', String(c.mantRec));
        setTxt('citasSinCitaSub', `Sin cita: ${c.sinCitaCount}`);
        setTxt('citasDiagRepVal', String(c.diagCount + c.repCount));
        setTxt('citasDiagRepSub', `Diag: ${c.diagCount} · Rep: ${c.repCount}`);

        // Weekday No Show %
        const wdNombres = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb' };
        const wdGrid = $('citasWeekdayGrid');
        if (wdGrid) {
            wdGrid.innerHTML = [1, 2, 3, 4, 5, 6].map(d => {
                const st = c.weekdayStats[d];
                const pct = st.tot > 0 ? (st.ns / st.tot) * 100 : 0;
                const cls = pct >= 15 ? 'txt-err' : (pct >= 8 ? 'txt-warn' : 'txt-ok');
                return `<div class="wd-pill">
                    <span>${wdNombres[d]}</span>
                    <strong class="${cls}">${pct.toFixed(0)}%</strong>
                </div>`;
            }).join('');
        }

        // Motivos No Show
        setTxt('citasMotivosSub', `Reagendadas: ${c.noShowReag} · Perdidas: ${c.noShowPerd}`);
        const motCont = $('citasMotivosList');
        if (motCont) {
            if (!c.motivos.length) {
                motCont.innerHTML = `<div class="empty-state">Sin registros de No Show en este filtro.</div>`;
            } else {
                motCont.innerHTML = c.motivos.slice(0, 8).map(([mot, info]) => `
                    <div class="div-row">
                        <div class="div-row-top">
                            <span>${esc(mot)}</span>
                            <span class="txt-err">${info.total}</span>
                        </div>
                        <div class="div-row-meta" style="margin-bottom:0;">
                            <span class="txt-ok">Reagendadas: ${info.reag}</span>
                            <span class="txt-err">Perdidas: ${info.perd}</span>
                        </div>
                    </div>
                `).join('');
            }
        }

        // Sleeping Over
        setTxt('citasSleepingCount', String(c.sleeping.length));
        renderSleepingList('citasSleepingList', c.sleeping);

        // Gráfica tendencia diaria (solo si estamos viendo Citas)
        if (state.vista === 'citas' && typeof Chart !== 'undefined') {
            const canvas = $('chartCitasDiarias');
            if (canvas) {
                const keys = Object.keys(c.porDia).sort().slice(-14);
                const labels = keys.map(k => c.porDia[k].label);
                const totData = keys.map(k => c.porDia[k].total);
                const nsPctData = keys.map(k => c.porDia[k].total > 0 ? Math.round((c.porDia[k].ns / c.porDia[k].total) * 100) : 0);

                if (state.chartCitas) state.chartCitas.destroy();
                state.chartCitas = new Chart(canvas.getContext('2d'), {
                    type: 'bar',
                    data: {
                        labels,
                        datasets: [
                            { type: 'bar', label: 'Citas', data: totData, backgroundColor: '#181818', borderRadius: 5, yAxisID: 'y' },
                            { type: 'line', label: '% No Show', data: nsPctData, borderColor: '#b83227', backgroundColor: '#b83227', tension: 0.3, pointRadius: 3, yAxisID: 'y1' }
                        ]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        animation: { duration: 220 },
                        plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, font: { size: 11 } } } },
                        scales: {
                            x: { ticks: { font: { size: 9 } }, grid: { display: false } },
                            y: { beginAtZero: true, ticks: { font: { size: 10 }, stepSize: 5 }, grid: { color: '#eee9db' } },
                            y1: { position: 'right', beginAtZero: true, max: 50, ticks: { font: { size: 9 }, callback: v => `${v}%` }, grid: { display: false } }
                        }
                    }
                });
            }
        }
    }

    function renderTaller() {
        const t = calcularMetricasTaller();

        setTxt('tallerEnBahia', String(t.enBahia + t.adicActivos));
        setTxt('tallerAdicSub', `Adicionales activos: ${t.adicActivos}`);
        setTxt('tallerEspera', String(t.enEspera));
        setTxt('tallerFinHoySub', `Finalizados hoy: ${t.finHoy}`);
        setTxt('tallerActivosCount', String(t.activos.length));

        const actCont = $('tallerActivosList');
        if (actCont) {
            if (!t.activos.length) {
                actCont.innerHTML = `<div class="empty-state">Sin unidades activas en bahía en este momento.</div>`;
            } else {
                actCont.innerHTML = t.activos.slice(0, 20).map((item, idx) => {
                    const sev = item.tipo === 'adicional' ? 'err' : (item.tipo === 'bahia' ? 'info' : 'warn');
                    const tag = item.tipo === 'adicional' ? 'ADICIONAL' : (item.tipo === 'bahia' ? 'EN BAHÍA' : 'ESPERA');
                    return `<button type="button" class="unit-card ${sev}" data-taller-idx="${idx}">
                        <div class="unit-top">
                            <span class="unit-title">${esc(item.titulo)}</span>
                            <span class="unit-tag ${sev}">${tag}</span>
                        </div>
                        <div class="unit-sub">${esc(item.vehiculo)} · ${esc(item.placas)} · ${esc(item.tecnico)}</div>
                        <div class="unit-desc">${esc(item.servicio)}</div>
                    </button>`;
                }).join('');

                actCont.querySelectorAll('[data-taller-idx]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const it = t.activos[parseInt(btn.dataset.tallerIdx, 10)];
                        if (!it) return;
                        openSheet({
                            title: it.titulo,
                            sub: `${it.vehiculo} · Placas ${it.placas}`,
                            cells: [
                                { label: 'Técnico', value: it.tecnico },
                                { label: 'Asesor', value: it.asesor },
                                { label: 'Hora', value: it.hora },
                                { label: 'Estatus', value: it.tipo.toUpperCase() }
                            ],
                            blocks: [{ label: 'Trabajo / Servicio', value: it.servicio }]
                        });
                    });
                });
            }
        }

        // Órdenes al Día
        setTxt('ordenesSyncSub', state.ordenesFecha ? `Carga: ${state.ordenesFecha} · ${t.ordGlobal.tot} órdenes` : 'Sin datos cargados');
        setTxt('ordenesTotalDinero', fmtMoney.format(t.ordGlobal.dinero));
        setTxt('ordOk', String(t.ordGlobal.ok));
        setTxt('ordWarn', String(t.ordGlobal.warn));
        setTxt('ordErr', String(t.ordGlobal.err));
        setTxt('ordBo', String(t.ordGlobal.bo));

        const depCont = $('ordenesDeptoList');
        if (depCont) {
            const filas = ['N', 'A', 'G', 'S', 'V', 'I'].map(k => t.secciones[k]).filter(s => s.ord > 0);
            depCont.innerHTML = filas.length ? filas.map(s => `
                <div class="div-row">
                    <div class="div-row-top">
                        <span>${esc(s.titulo)} (${s.ord})</span>
                        <span>${fmtMoney.format(s.tot)}</span>
                    </div>
                    <div class="div-row-meta" style="margin-bottom:0;">
                        <span class="txt-ok">&lt;15d: ${s.ok}</span>
                        <span class="txt-warn">15-29: ${s.warn}</span>
                        <span class="txt-err">≥30: ${s.err}</span>
                        <span class="txt-info">BO: ${s.bo}</span>
                    </div>
                </div>
            `).join('') : `<div class="empty-state">Sin órdenes abiertas registradas.</div>`;
        }

        // Productividad Técnicos
        setTxt('tecTotalPill', `${t.tecTotTrab} trab.`);
        const tecCont = $('tecnicosList');
        if (tecCont) {
            if (!t.tecnicos.length) {
                tecCont.innerHTML = `<div class="empty-state">Sin trabajos finalizados registrados este mes.</div>`;
            } else {
                const maxT = t.tecnicos[0].total || 1;
                tecCont.innerHTML = t.tecnicos.map(tec => {
                    const promMin = tec.minsCnt > 0 ? Math.round(tec.minsSum / tec.minsCnt) : 0;
                    const promStr = promMin > 0 ? (promMin >= 60 ? `${Math.floor(promMin / 60)}h ${promMin % 60}m` : `${promMin}m`) : '—';
                    return `<div class="div-row">
                        <div class="div-row-top">
                            <span>${esc(tec.nombre)}</span>
                            <span>${tec.total} trab. · ⏱ ${promStr}</span>
                        </div>
                        <div class="div-row-meta">
                            <span>Mant: ${tec.mant} · Rep: ${tec.rep} · Diag: ${tec.diag}</span>
                        </div>
                        <div class="progress-track">
                            <div class="progress-fill" style="width:${Math.round((tec.total / maxT) * 100)}%"></div>
                        </div>
                    </div>`;
                }).join('');
            }
        }
    }

    function renderAlertas() {
        const lepa = obtenerLepaAdmin();
        const mesNum = parseInt(state.mes, 10);
        const anioNum = parseInt(state.anio, 10);

        // Ventas Perdidas del mes desde historial_completado
        const vpList = [];
        Object.entries(state.historialRaw || {}).forEach(([k, c]) => {
            if (!c || !Array.isArray(c.venta_perdida_array) || !c.venta_perdida_array.length) return;
            const fObj = parseFechaCita(c.Fecha || c.fecha_cita || c.fecha_entrega || c.fecha, anioNum);
            if (fObj && ((fObj.getMonth() + 1) !== mesNum || fObj.getFullYear() !== anioNum)) return;
            c.venta_perdida_array.forEach(vp => {
                vpList.push({
                    cliente: c.Cliente || c.cliente || 'Cliente',
                    vehiculo: modeloCorto(c.Vehiculo || c.vehiculo),
                    asesor: c.Asesor || c.asesor || '—',
                    fecha: fObj ? formatDMY(fObj) : '—',
                    motivo: typeof vp === 'string' ? vp : (vp.descripcion || vp.motivo || vp.pieza || vp.servicio || 'Venta perdida'),
                    monto: typeof vp === 'object' ? parseNum(vp.monto || vp.precio || vp.importe) : 0
                });
            });
        });

        // Adicionales vendidos del mes
        const adicList = Object.values(state.adicionalesVendidosRaw || {}).filter(Boolean)
            .sort((a, b) => (b.ts || 0) - (a.ts || 0));

        setTxt('cntPend', String(lepa.pendientes.length));
        setTxt('cntVp', String(vpList.length));
        setTxt('cntAdic', String(adicList.length));
        setTxt('lepaViewSub', lepa.pendientes.length > 0
            ? `${lepa.pendientes.length} alerta(s) esperando tu Enterado`
            : `Todo al corriente · ${lepa.mios.length} en historial reciente`);

        const cont = $('alertasLista');
        if (!cont) return;

        const tab = state.filtroAlertasTab;
        if (tab === 'pendientes' || tab === 'historial') {
            const src = tab === 'pendientes' ? lepa.pendientes : lepa.mios.slice(0, 35);
            if (!src.length) {
                cont.innerHTML = `<div class="empty-state">${tab === 'pendientes' ? '¡Todo al corriente! Sin alertas LEPA pendientes.' : 'Sin alertas LEPA registradas.'}</div>`;
                return;
            }
            cont.innerHTML = src.map(m => {
                const pend = m.estado === 'pendiente';
                const esConf = m.tipoAlerta === 'confirmacion_prepiking';
                const sev = pend ? (esConf ? 'ok' : 'err') : 'info';
                const tag = pend ? (esConf ? 'CONSEGUIDA' : 'PENDIENTE') : `✓ ${m.atendidoHora || 'Enterado'}`;
                return `<div class="unit-card ${sev}" style="cursor:default;">
                    <div class="unit-top">
                        <span class="unit-title">${esc(m.deNombre || 'Refacciones')} · Folio ${esc(m.folio || '—')}</span>
                        <span class="unit-tag ${sev}">${esc(tag)}</span>
                    </div>
                    <div class="unit-sub">${esc([m.cliente, modeloCorto(m.vehiculo), m.placas, m.hora].filter(Boolean).join(' · '))}</div>
                    <div class="unit-desc" style="-webkit-line-clamp:4;">${esc(m.texto || '')}</div>
                    ${pend ? `<div class="unit-actions"><button type="button" class="btn-dark-sm" data-enterado-id="${esc(m.id)}">✓ Marcar Enterado</button></div>` : ''}
                </div>`;
            }).join('');

            cont.querySelectorAll('[data-enterado-id]').forEach(btn => {
                btn.addEventListener('click', () => marcarEnterado(btn.dataset.enteradoId, btn));
            });
            return;
        }

        if (tab === 'vp') {
            if (!vpList.length) {
                cont.innerHTML = `<div class="empty-state">Sin ventas perdidas registradas en ${state.mes}/${state.anio}.</div>`;
                return;
            }
            cont.innerHTML = vpList.slice(0, 35).map(v => `
                <div class="unit-card warn" style="cursor:default;">
                    <div class="unit-top">
                        <span class="unit-title">${esc(v.cliente)}</span>
                        <span class="unit-tag warn">${v.monto > 0 ? fmtMoney.format(v.monto) : esc(v.fecha)}</span>
                    </div>
                    <div class="unit-sub">${esc(v.vehiculo)} · Asesor: ${esc(v.asesor)} · ${esc(v.fecha)}</div>
                    <div class="unit-desc" style="-webkit-line-clamp:3;">${esc(v.motivo)}</div>
                </div>
            `).join('');
            return;
        }

        if (tab === 'adicionales') {
            if (!adicList.length) {
                cont.innerHTML = `<div class="empty-state">Sin adicionales vendidos registrados en ${state.mes}/${state.anio}.</div>`;
                return;
            }
            const totMonto = adicList.reduce((acc, a) => acc + parseNum(a.monto || a.total || a.precio), 0);
            cont.innerHTML = `<div class="m-card" style="padding:10px 12px; margin-bottom:2px;">
                <div class="div-row-top">
                    <span>Total Adicionales (${adicList.length})</span>
                    <span class="txt-ok">${fmtMoneyDec.format(totMonto)}</span>
                </div>
            </div>` + adicList.slice(0, 35).map(a => `
                <div class="unit-card ok" style="cursor:default;">
                    <div class="unit-top">
                        <span class="unit-title">⚡ ${esc(a.cliente || 'Cliente')}</span>
                        <span class="unit-tag ok">${fmtMoney.format(parseNum(a.monto || a.total || a.precio))}</span>
                    </div>
                    <div class="unit-sub">${esc(modeloCorto(a.vehiculo))} · ${esc(a.asesor || 'Asesor')} · ${esc(a.fecha || '')}</div>
                    <div class="unit-desc">${esc(a.descripcion || a.servicio || a.pieza || 'Adicional vendido')}</div>
                </div>
            `).join('');
        }
    }

    function marcarEnterado(id, btn) {
        if (!id || !dbPython || idsAtendiendo.has(id)) return;
        idsAtendiendo.add(id);
        if (btn) { btn.disabled = true; btn.textContent = 'Guardando…'; }

        dbPython.ref(`mensajes_lepa/${id}`).update({
            estado: 'atendido',
            atendidoTs: Date.now(),
            atendidoHora: horaAhora(),
            respuestaTexto: 'Enterado (Administrador Móvil)'
        }).then(() => {
            showToast('Alerta marcada como Enterado');
        }).catch((err) => {
            console.error('Error marcando Enterado:', err);
            showToast('No se pudo actualizar la alerta');
            if (btn) { btn.disabled = false; btn.textContent = '✓ Marcar Enterado'; }
        }).finally(() => {
            idsAtendiendo.delete(id);
        });
    }
    // #endregion

    // #region 8. INICIALIZACIÓN Y EVENTOS
    document.addEventListener('DOMContentLoaded', () => {
        // Iconos LEPA
        if ($('homeLepaIcon')) $('homeLepaIcon').innerHTML = LEPA_SVG;
        if ($('lepaViewAvatar')) $('lepaViewAvatar').innerHTML = LEPA_SVG;

        // Periodo inicial (mes y año actuales)
        const selMes = $('selMes');
        const selAnio = $('selAnio');
        if (selMes) selMes.value = state.mes;
        if (selAnio) selAnio.value = state.anio;

        selMes?.addEventListener('change', () => {
            state.mes = selMes.value;
            cargarDatosMes();
        });
        selAnio?.addEventListener('change', () => {
            state.anio = selAnio.value;
            cargarDatosMes();
        });

        // Teclado PIN
        document.querySelectorAll('.pin-key[data-digit]').forEach(btn => {
            btn.addEventListener('click', () => handlePinDigit(btn.dataset.digit));
        });
        $('btnPinClear')?.addEventListener('click', () => {
            pinBuffer = '';
            setTxt('pinError', '');
            updatePinDots();
        });
        $('btnPinBack')?.addEventListener('click', () => {
            pinBuffer = pinBuffer.slice(0, -1);
            updatePinDots();
        });
        window.addEventListener('keydown', (e) => {
            if ($('pinGate')?.classList.contains('oculto')) return;
            if (/^\d$/.test(e.key)) handlePinDigit(e.key);
            else if (e.key === 'Backspace') { pinBuffer = pinBuffer.slice(0, -1); updatePinDots(); }
        });

        // Navegación inferior y botones goto
        document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
            btn.addEventListener('click', () => cambiarVista(btn.dataset.view));
        });
        document.querySelectorAll('[data-goto]').forEach(btn => {
            btn.addEventListener('click', () => cambiarVista(btn.dataset.goto));
        });

        // Filtros Citas
        document.querySelectorAll('#citasFiltroTipo .chip').forEach(ch => {
            ch.addEventListener('click', () => {
                document.querySelectorAll('#citasFiltroTipo .chip').forEach(x => x.classList.remove('activa'));
                ch.classList.add('activa');
                state.filtroCitasTipo = ch.dataset.tipo;
                renderCitas();
            });
        });

        // Filtros Alertas
        document.querySelectorAll('#alertasFiltro .chip').forEach(ch => {
            ch.addEventListener('click', () => {
                document.querySelectorAll('#alertasFiltro .chip').forEach(x => x.classList.remove('activa'));
                ch.classList.add('activa');
                state.filtroAlertasTab = ch.dataset.tab;
                renderAlertas();
            });
        });

        // Acciones Header
        $('btnRefresh')?.addEventListener('click', () => {
            const btn = $('btnRefresh');
            btn.classList.add('spin');
            cargarDatosMes();
            setTimeout(() => btn.classList.remove('spin'), 650);
            showToast('Datos actualizados');
        });
        $('btnLock')?.addEventListener('click', lockApp);

        // Bottom sheet
        $('btnCloseSheet')?.addEventListener('click', closeSheet);
        $('sheetBackdrop')?.addEventListener('click', (e) => {
            if (e.target === $('sheetBackdrop')) closeSheet();
        });

        // Service Worker PWA
        if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }

        // Autologin si ya fue validado en este dispositivo
        if (localStorage.getItem(PIN_STORAGE_KEY) === '1') {
            unlockApp();
        }
    });
    // #endregion
})();
