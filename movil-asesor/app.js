(() => {
    'use strict';

    // #region 1. CONFIGURACIÓN FIREBASE, PERFILES Y CATÁLOGO DE DESTINATARIOS
    const CONFIG_PYTHON = {
        apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
        authDomain: "tablero-pruebas.firebaseapp.com",
        databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
        projectId: "tablero-pruebas",
        storageBucket: "tablero-pruebas.firebasestorage.app",
        messagingSenderId: "900913447132",
        appId: "1:900913447132:web:fd3b5cc73af4263d69b419"
    };

    const CONFIG_ORDENES = {
        apiKey: "AIzaSyCNnyVRFkdclX8SFTbilAmC05cXy63Me64",
        authDomain: "tablero-servicio-hyundai.firebaseapp.com",
        databaseURL: "https://tablero-servicio-hyundai-default-rtdb.firebaseio.com",
        projectId: "tablero-servicio-hyundai",
        storageBucket: "tablero-servicio-hyundai.firebasestorage.app",
        messagingSenderId: "455631253850",
        appId: "1:455631253850:web:f9385b23ebb6c333a14363"
    };

    const CACHE_ORDENES_KEY = 'asesor_ordenes_excel_v1';
    const SECCIONES_ASESOR = new Set(['N', 'S', 'V', 'A']);
    const TITULOS_SECCION = {
        N: 'Normal',
        G: 'Garantía',
        A: 'Siniestro',
        S: 'Servicio',
        V: 'Ventas',
        I: 'Interna'
    };
    const CHIPS_COMENTARIO_ORDEN = [
        'En proceso en taller',
        'Esperando autorización del cliente',
        'En espera de refacción',
        'Listo para entrega / facturar',
        'Cliente enterado del avance',
        'Pendiente de diagnóstico'
    ];

    const PERFILES = {
        jared: {
            key: 'jared',
            lepaId: 'asesor:jared',
            nombreCorto: 'Luis Jared',
            iniciales: 'LJ',
            nombreLepa: 'Luis Jared · Asesor',
            matchToken: 'JARED',
            pin: '1010'
        },
        eugenia: {
            key: 'eugenia',
            lepaId: 'asesor:eugenia',
            nombreCorto: 'Eugenia Narcia',
            iniciales: 'EN',
            nombreLepa: 'Eugenia Narcia · Asesora',
            matchToken: 'EUGENIA',
            pin: '2020'
        }
    };

    const SESSION_KEY = 'asesor_hyundai_movil_session_v1';
    const INSTALL_DISMISS_KEY = 'asesor_install_banner_oculto_v1';

    // Solo nombres limpios (sin descripciones largas) para Alertas de Trabajo
    const DESTINATARIOS = [
        { id: 'taller:jefe',      corto: 'Jefe de Taller',   nombre: 'Jefe de Taller' },
        { id: 'taller:daniel',    corto: 'Daniel',           nombre: 'Daniel · Técnico' },
        { id: 'taller:jorge',     corto: 'Jorge',            nombre: 'Jorge · Técnico' },
        { id: 'taller:luis',      corto: 'Luis',             nombre: 'Luis · Técnico' },
        { id: 'refacciones:area', corto: 'Refacciones',      nombre: 'Refacciones' },
        { id: 'citas:control',    corto: 'Control de Citas', nombre: 'Control de Citas' },
        { id: 'garantias:area',   corto: 'Garantías',        nombre: 'Yulisa · Garantías' },
        { id: 'siniestros:area',  corto: 'Siniestros',       nombre: 'Williams · Siniestros' },
        { id: 'admin:main',       corto: 'Gerencia',         nombre: 'Erick · Gerencia' }
    ];

    const CHIPS_ALERTA = [
        '¿Cómo vamos con esta unidad? Cliente pregunta hora de entrega.',
        '¿Tienen existencia de refacción para esta unidad?',
        'Cliente autorizó adicional, adelante.',
        'Cliente NO autorizó adicional.',
        '¿Aplica garantía o campaña para este VIN?',
        'Unidad con prioridad (cliente esperando).'
    ];

    const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const FESTIVOS_FIJOS = new Set(['25/12', '01/01', '01/05', '16/09']);
    const KM_CATS = ['10', '20', '30', '40', '50', '60', '70', '80', '90', '100 o más'];
    const KM_RAPIDOS = [10, 20, 30, 40, 50, 60, 80, 100];

    const fmtMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
    // #endregion

    // #region 2. ESTADO GLOBAL Y UTILIDADES
    const state = {
        perfil: null,
        perfilPinSel: 'jared',
        pinIngresado: '',
        vista: 'avance',          // 'avance' | 'citas' | 'ordenes' | 'precios'
        citasPeriodo: 'hoy',      // 'hoy' | 'proximo'
        citaDetalleKey: '',
        ordenesRaw: [],
        ordenesFechaSubida: '',
        ordenesNotas: {},
        ordenesFiltro: 'todas',   // 'todas' | 'sin_com' | 'normales' | 'otros'
        ordenDetalleId: '',
        ordenObsInicial: '',
        asesoresLive: null,
        citasRaw: {},
        mensajesLepa: [],
        conversaciones: {},
        presencia: {},
        chatContext: null,
        chatDestSel: new Set(),
        vozRec: null,
        vozOrdenRec: null,
        cargaInicialChatLista: false,
        vistosIds: new Set(),
        fxDisparadosIds: new Set(),
        fxToolbarCtrl: null,
        fbIniciado: false,
        deferredInstallPrompt: null,
        precioModeloSel: '',
        precioKmSel: 10,
        precioServTab: 'reemplaza',
        presenciaTimer: null
    };

    let rtdb = null;
    let fsDb = null;
    let rtdbOrdenes = null;

    const $ = (id) => document.getElementById(id);
    const setTxt = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const parseNum = (v) => {
        if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
        if (v === null || v === undefined) return 0;
        const n = parseFloat(String(v).replace(/[^0-9.-]+/g, ''));
        return Number.isFinite(n) ? n : 0;
    };

    function haptic(ms = 10) {
        try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) { /* noop */ }
    }

    function chimeSuave() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            [659.25, 880].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                const t0 = ctx.currentTime + i * 0.13;
                gain.gain.setValueAtTime(0.001, t0);
                gain.gain.exponentialRampToValueAtTime(0.11, t0 + 0.025);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.30);
            });
        } catch (_) { /* noop */ }
    }

    function showToast(msg) {
        const t = $('aToast');
        if (!t) return;
        t.textContent = msg;
        t.classList.add('visible');
        clearTimeout(t._timer);
        t._timer = setTimeout(() => t.classList.remove('visible'), 2500);
    }

    function horaAhora() {
        return new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    function hoyDate() {
        const d = new Date();
        return new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    function dateToInt(d) {
        return (!d || isNaN(d.getTime())) ? 0 : d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    }

    function obtenerProximoDiaHabil() {
        const d = hoyDate();
        d.setDate(d.getDate() + 1);
        for (let i = 0; i < 7; i++) {
            const dm = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
            if (d.getDay() !== 0 && !FESTIVOS_FIJOS.has(dm)) break;
            d.setDate(d.getDate() + 1);
        }
        return d;
    }

    function parseFecha(raw, fallbackYear) {
        if (!raw && raw !== 0) return null;
        if (typeof raw === 'number') {
            if (raw > 100000000000) {
                const d = new Date(raw);
                return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
            }
            const u = new Date(Math.round((raw - 25569) * 86400 * 1000));
            return isNaN(u.getTime()) ? null : new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
        }
        const s = String(raw).trim();
        if (!s) return null;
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

    function horaAMinutos(h) {
        const m = String(h || '').match(/(\d{1,2}):(\d{2})/);
        if (!m) return 9999;
        return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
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

    function esDeMiAsesor(rawAsesor) {
        if (!state.perfil) return false;
        return String(rawAsesor || '').toUpperCase().includes(state.perfil.matchToken);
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
        if (c.asistio === true || c.llego === true || Boolean(c.hora_llegada) || Boolean(c.timeAsis)) return true;
        const a = String(c.asistio || '').toLowerCase().trim();
        return a === 'sí' || a === 'si' || a.startsWith('sí ') || a.startsWith('si ') || a.startsWith('asist') || a.startsWith('lleg');
    }

    function obtenerEstadoRef(c) {
        const e = String(c?.estado_refacciones || c?.estatus_refacciones || c?.refacciones_estado || '').toUpperCase().trim();
        if (e.includes('RECHAZ') || e.includes('SIN STOCK') || e.includes('FALT')) return 'rechazada';
        if (e.includes('LIST') || e.includes('OK') || e.includes('COMPLET') || e.includes('CONFIRM') || e.includes('SURTID')) return 'ok';
        return 'pendiente';
    }

    function sanitizarKey(raw) {
        return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 64);
    }

    function construirUnidadKey(u) {
        if (!u) return '';
        if (u.unidadKey) return sanitizarKey(u.unidadKey);
        const fol = String(u.Folio || u.folio || '').trim();
        if (fol && fol !== '-' && fol !== '—') return `U_${sanitizarKey(fol)}`;
        const pl = String(u.Placas || u.placas || '').trim();
        if (pl && pl !== 'S/P' && pl !== '—') return `P_${sanitizarKey(pl)}`;
        return `C_${sanitizarKey(u.Cliente || u.cliente || Date.now())}`;
    }

    function detectarTecnicoId(raw) {
        const low = String(raw || '').trim().toLowerCase();
        if (!low) return '';
        if (low.includes('daniel')) return 'taller:daniel';
        if (low.includes('jorge')) return 'taller:jorge';
        if (low.includes('luis')) return 'taller:luis';
        return '';
    }

    function nombreCortoPorId(id) {
        if (id === 'asesor:jared') return 'Luis Jared';
        if (id === 'asesor:eugenia') return 'Eugenia';
        return DESTINATARIOS.find(d => d.id === id)?.corto || id;
    }

    function nombreCompletoPorId(id) {
        if (id === 'asesor:jared') return 'Luis Jared · Asesor';
        if (id === 'asesor:eugenia') return 'Eugenia Narcia · Asesora';
        return DESTINATARIOS.find(d => d.id === id)?.nombre || id;
    }

    function obtenerPresencia(id) {
        const p = state.presencia?.[id];
        if (!p) return { online: false, texto: 'Inactivo' };
        const reciente = p.online === true && (Date.now() - (p.ts || 0)) < 150000;
        if (reciente) return { online: true, texto: 'Activo ahora' };
        return { online: false, texto: p.hora ? `Inactivo · ${p.hora}` : 'Inactivo' };
    }

    function calcularRitmoIdealMesActual() {
        const hoy = new Date();
        const mesIdx = hoy.getMonth();
        const anioNum = hoy.getFullYear();
        const totalDiasMes = new Date(anioNum, mesIdx + 1, 0).getDate();
        let habilesTot = 0, habilesTrans = 0;
        for (let d = 1; d <= totalDiasMes; d++) {
            if (new Date(anioNum, mesIdx, d).getDay() !== 0) {
                habilesTot++;
                if (d <= hoy.getDate()) habilesTrans++;
            }
        }
        return habilesTot > 0 ? (habilesTrans / habilesTot) * 100 : 0;
    }
    // #endregion

    // #region 3. AVATAR SVG Y ANIMACIONES DE LEPA
    function svgTortugaLepa(alerta = false) {
        const boca = alerta
            ? `<ellipse cx="60" cy="64" rx="4.5" ry="3.8" fill="#1e242b"/>`
            : `<path d="M51 61 Q60 67.5 69 60.5" stroke="#1e242b" stroke-width="2.5" stroke-linecap="round" fill="none"/>`;
        const brilloLente = alerta ? '#ff9ea8' : '#ffffff';
        const marcoLente = alerta ? '#b82525' : '#100e14';
        return `<svg viewBox="14 14 92 74" width="100%" height="100%" aria-hidden="true">
            <path d="M24 85 C24 52, 40 36, 60 36 C80 36, 96 52, 96 85 Z" fill="#b5693d" stroke="#1e242b" stroke-width="2.5"/>
            <ellipse cx="60" cy="51" rx="30" ry="25.5" fill="#78c8e8" stroke="#1e242b" stroke-width="2.6"/>
            <path d="M35 61 C42 73, 78 73, 85 61 C77 76, 43 76, 35 61 Z" fill="#4fa3c7" opacity="0.5"/>
            <ellipse cx="48" cy="33" rx="9.5" ry="3.8" fill="#ffffff" opacity="0.45" transform="rotate(-12 48 33)"/>
            <ellipse cx="36" cy="58.5" rx="4.6" ry="2.5" fill="#ff8ba0" opacity="0.55"/>
            <ellipse cx="84" cy="58.5" rx="4.6" ry="2.5" fill="#ff8ba0" opacity="0.55"/>
            <path d="M27 42 L57 45 L53 56 Q41 59 30 53 Z" fill="#1a1820" stroke="${marcoLente}" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M93 42 L63 45 L67 56 Q79 59 90 53 Z" fill="#1a1820" stroke="${marcoLente}" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M56 46 Q60 44 64 46" stroke="${marcoLente}" stroke-width="2.6" fill="none"/>
            <path d="M34 45.5 L45 47" stroke="${brilloLente}" stroke-width="2.1" stroke-linecap="round" opacity="0.78"/>
            <path d="M74 47 L85 45.5" stroke="${brilloLente}" stroke-width="2.1" stroke-linecap="round" opacity="0.78"/>
            ${boca}
        </svg>`;
    }

    function iniciarAnimacionesLepa() {
        const fabSvg = $('lepaFabSvg');
        const sheetAv = $('lepaSheetAvatar');
        if (fabSvg) fabSvg.innerHTML = svgTortugaLepa(false);
        if (sheetAv) sheetAv.innerHTML = svgTortugaLepa(false);
    }
    // #endregion

    // #region 4. AUTENTICACIÓN PERFIL + PIN Y GUÍA DE INSTALACIÓN
    function actualizarDotsPin() {
        document.querySelectorAll('#pinDots span').forEach((sp, i) => {
            sp.classList.toggle('filled', i < state.pinIngresado.length);
        });
    }

    function seleccionarPerfilPin(key) {
        if (!PERFILES[key]) return;
        state.perfilPinSel = key;
        state.pinIngresado = '';
        actualizarDotsPin();
        setTxt('pinError', '');
        document.querySelectorAll('#perfilPicker .perfil-btn').forEach(b => {
            b.classList.toggle('activo', b.dataset.perfil === key);
        });
    }

    function validarPin() {
        const p = PERFILES[state.perfilPinSel];
        if (!p) return;
        if (state.pinIngresado === p.pin) {
            localStorage.setItem(SESSION_KEY, p.key);
            iniciarSesionAsesor(p);
        } else {
            haptic([30, 40, 30]);
            setTxt('pinError', `PIN incorrecto para ${p.nombreCorto}`);
            const dots = $('pinDots');
            dots?.classList.remove('shake');
            void dots?.offsetWidth;
            dots?.classList.add('shake');
            state.pinIngresado = '';
            setTimeout(actualizarDotsPin, 260);
        }
    }

    function esAppInstalada() {
        return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
    }

    function actualizarBannerInstalacion() {
        const banner = $('installBanner');
        if (!banner) return;
        const ocultoPorUsuario = sessionStorage.getItem(INSTALL_DISMISS_KEY) === '1';
        banner.classList.toggle('oculto', esAppInstalada() || ocultoPorUsuario);
    }

    function abrirGuiaInstalacion() {
        haptic(8);
        $('perfilSheetBackdrop')?.classList.add('oculto');
        const esIos = /iPad|iPhone|iPod/i.test(navigator.userAgent);
        cambiarTabInstallOs(esIos ? 'ios' : 'android');
        $('btnNativeInstall')?.classList.toggle('oculto', !state.deferredInstallPrompt);
        $('installSheetBackdrop')?.classList.remove('oculto');
    }

    function cambiarTabInstallOs(os) {
        document.querySelectorAll('#installOsTabs .seg-btn').forEach(b => {
            b.classList.toggle('activa', b.dataset.os === os);
        });
        $('installPanelAndroid')?.classList.toggle('oculto', os !== 'android');
        $('installPanelIos')?.classList.toggle('oculto', os !== 'ios');
    }

    function iniciarSesionAsesor(perfil) {
        state.perfil = perfil;
        $('pinGate')?.classList.add('oculto');
        $('appShell')?.classList.remove('oculto');
        setTxt('headerAsesorNombre', perfil.nombreCorto);
        setTxt('headerPerfilChip', perfil.iniciales);
        setTxt('perfilSheetNombre', perfil.nombreCorto);
        const hoyStr = new Date().toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
        setTxt('perfilSheetFechaHoy', `Información al día · ${hoyStr}`);
        actualizarBannerInstalacion();
        iniciarFirebase();
        activarPresenciaAsesor();
        inicializarCatalogoPrecios();
        renderTodo();
        iniciarAnimacionesLepa();
    }

    function cerrarSesionAsesor() {
        if (rtdb && state.perfil) {
            rtdb.ref(`presencia_usuarios/${state.perfil.lepaId}`).update({ online: false, ts: Date.now(), hora: horaAhora() }).catch(() => {});
        }
        if (state.presenciaTimer) { clearInterval(state.presenciaTimer); state.presenciaTimer = null; }
        localStorage.removeItem(SESSION_KEY);
        $('perfilSheetBackdrop')?.classList.add('oculto');
        state.perfil = null;
        state.pinIngresado = '';
        actualizarDotsPin();
        $('appShell')?.classList.add('oculto');
        $('pinGate')?.classList.remove('oculto');
    }
    // #endregion

    // #region 5. FIREBASE EN VIVO Y PRESENCIA
    function activarPresenciaAsesor() {
        if (!rtdb || !state.perfil) return;
        if (state.presenciaTimer) clearInterval(state.presenciaTimer);
        const presRef = rtdb.ref(`presencia_usuarios/${state.perfil.lepaId}`);
        const publicar = () => {
            if (!state.perfil) return;
            presRef.update({
                online: true,
                nombre: state.perfil.nombreLepa,
                ts: Date.now(),
                hora: horaAhora(),
                origen: 'movil_asesor'
            }).catch(() => {});
        };
        try { presRef.onDisconnect().update({ online: false }); } catch (_) { /* noop */ }
        publicar();
        state.presenciaTimer = setInterval(() => {
            if (document.visibilityState !== 'hidden') publicar();
        }, 60000);
    }

    function iniciarFirebase() {
        if (state.fbIniciado || typeof firebase === 'undefined') return;
        state.fbIniciado = true;

        const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG_PYTHON);
        rtdb = app.database();
        fsDb = app.firestore();

        // 1. Mi avance al día (solo ventas/objetivo, KPIs refacciones y servicios; SIN comisiones $)
        fsDb.collection('comisiones_app').onSnapshot((snap) => {
            const docs = {};
            snap.forEach(d => { docs[d.id] = d.data()?.datos; });
            state.asesoresLive = {
                caratula: docs.datos_caratula || {},
                kpi_config: docs.kpi_config || {},
                kpi_data: docs.kpi_data || {},
                servicios: docs.servicios_data || {},
                historial: docs.historial_auditorias || {}
            };
            renderAvance();
        }, (err) => console.error('Error comisiones_app:', err));

        // 2. Citas diarias en vivo
        rtdb.ref('citas_diarias').on('value', (snap) => {
            state.citasRaw = snap.val() || {};
            renderAvance();
            renderCitas();
            if (state.citaDetalleKey && !$('detailSheetBackdrop')?.classList.contains('oculto')) {
                const cAct = state.citasRaw[state.citaDetalleKey];
                if (cAct) abrirDetalleCita({ key: state.citaDetalleKey, ...cAct }, true);
            }
        }, (err) => console.error('Error citas_diarias:', err));

        // 3. Presencia en vivo (Activo / Inactivo) de todo el ecosistema
        rtdb.ref('presencia_usuarios').on('value', (snap) => {
            state.presencia = snap.val() || {};
            if (!$('lepaSheetBackdrop')?.classList.contains('oculto')) renderPanelLepa();
            if (!$('chatSheetBackdrop')?.classList.contains('oculto')) renderDestChipsChat();
        }, (err) => console.error('Error presencia_usuarios:', err));

        // 4. Mensajes LEPA (silencioso hasta que llegue un mensaje o efecto real)
        rtdb.ref('mensajes_lepa').limitToLast(60).on('value', (snap) => {
            const raw = snap.val() || {};
            const lista = Object.entries(raw).map(([k, v]) => (v ? { ...v, id: v.id || k } : null)).filter(Boolean);
            const prevIds = new Set(state.mensajesLepa.map(m => m.id));
            state.mensajesLepa = lista;

            if (state.perfil && state.cargaInicialChatLista) {
                lista.forEach(m => {
                    if (m.para === state.perfil.lepaId && m.estado === 'pendiente' && !prevIds.has(m.id) && !state.vistosIds.has(m.id)) {
                        state.vistosIds.add(m.id);
                        const fxKey = m.conversacionMsgId || m.id;
                        if (m.tipoFx && !state.fxDisparadosIds.has(fxKey)) {
                            state.fxDisparadosIds.add(fxKey);
                            window.LepaMessengerFX?.triggerIncomingFx(m);
                        }
                        if (m.tipoFx !== 'zumbido') {
                            mostrarPushBanner({
                                titulo: `Mensaje de ${m.deNombre || 'Equipo'}`,
                                sub: [m.vehiculo, m.placas, m.cliente].filter(Boolean).join(' · ') || 'LEPA Mensajes',
                                texto: m.texto || '',
                                unidadKey: m.unidadKey || '',
                                omitirSonido: Boolean(m.tipoFx)
                            });
                        }
                        window.LepaMessengerFX?.notifySystem(`LEPA · ${m.deNombre || 'Equipo'}`, m.texto || 'Nuevo mensaje');
                    }
                });
            }
            actualizarEstadoLepa();
            if (!$('lepaSheetBackdrop')?.classList.contains('oculto')) renderPanelLepa();
        }, (err) => console.error('Error mensajes_lepa:', err));

        // 5. Hilos de conversaciones
        rtdb.ref('conversaciones_unidad').limitToLast(50).on('value', (snap) => {
            const prev = state.conversaciones || {};
            const next = snap.val() || {};
            state.conversaciones = next;

            if (state.perfil && state.cargaInicialChatLista) {
                Object.entries(next).forEach(([uKey, conv]) => {
                    const meta = conv?.meta || {};
                    const participa = Array.isArray(meta.participantes) && meta.participantes.includes(state.perfil.lepaId);
                    if (!participa || !conv?.mensajes) return;
                    const prevMsgs = prev[uKey]?.mensajes || {};
                    Object.entries(conv.mensajes).forEach(([mId, msg]) => {
                        if (!msg || prevMsgs[mId] || state.vistosIds.has(mId)) return;
                        state.vistosIds.add(mId);
                        if (msg.de && msg.de !== state.perfil.lepaId) {
                            if (msg.tipoFx && !state.fxDisparadosIds.has(mId)) {
                                state.fxDisparadosIds.add(mId);
                                window.LepaMessengerFX?.triggerIncomingFx(msg);
                            }
                            const abiertoEste = state.chatContext?.unidadKey === uKey && !$('chatSheetBackdrop')?.classList.contains('oculto');
                            if (abiertoEste) {
                                marcarLeidoHilo(uKey);
                            } else if (msg.tipoFx !== 'zumbido') {
                                mostrarPushBanner({
                                    titulo: `${msg.deNombre || 'Equipo'} escribió`,
                                    sub: [meta.vehiculo, meta.placas, meta.cliente].filter(Boolean).join(' · ') || 'LEPA Mensajes',
                                    texto: msg.texto || '',
                                    unidadKey: uKey,
                                    omitirSonido: Boolean(msg.tipoFx)
                                });
                            }
                            window.LepaMessengerFX?.notifySystem(`LEPA · ${msg.deNombre || 'Equipo'}`, msg.texto || 'Nuevo mensaje');
                        }
                    });
                });
            } else {
                Object.values(next).forEach(conv => {
                    Object.keys(conv?.mensajes || {}).forEach(mId => {
                        state.vistosIds.add(mId);
                        state.fxDisparadosIds.add(mId);
                    });
                });
                state.cargaInicialChatLista = true;
            }

            actualizarEstadoLepa();
            if (!$('chatSheetBackdrop')?.classList.contains('oculto') && state.chatContext?.unidadKey) {
                renderHiloChatActivo();
            }
            if (!$('lepaSheetBackdrop')?.classList.contains('oculto')) {
                renderPanelLepa();
            }
        }, (err) => console.error('Error conversaciones_unidad:', err));

        // 6. Control de Órdenes en vivo (tablero-servicio-hyundai: mismo RTDB que escritorio)
        try {
            const appOrd = firebase.apps.find(a => a.name === 'AppOrdenesMovil')
                || firebase.initializeApp(CONFIG_ORDENES, 'AppOrdenesMovil');
            rtdbOrdenes = appOrd.database();

            // Pintado instantáneo desde caché local si existe
            try {
                const rawCache = localStorage.getItem(CACHE_ORDENES_KEY);
                if (rawCache) {
                    const parsed = JSON.parse(rawCache);
                    if (Array.isArray(parsed?.datos)) {
                        state.ordenesRaw = parsed.datos;
                        state.ordenesFechaSubida = parsed.fecha || '';
                        renderOrdenes();
                    }
                }
            } catch (_) { /* sin caché */ }

            rtdbOrdenes.ref('excel_compartido').on('value', (snap) => {
                const val = snap.val();
                if (val && val.datos_json) {
                    try {
                        const arr = JSON.parse(val.datos_json);
                        state.ordenesRaw = Array.isArray(arr) ? arr : [];
                        state.ordenesFechaSubida = val.fecha_subida || 'Actualizado';
                        try {
                            localStorage.setItem(CACHE_ORDENES_KEY, JSON.stringify({
                                fecha: state.ordenesFechaSubida,
                                datos: state.ordenesRaw
                            }));
                        } catch (_) { /* cuota llena */ }
                    } catch (e) {
                        console.error('Error parseando excel_compartido:', e);
                    }
                }
                renderOrdenes();
            }, (err) => console.error('Error excel_compartido:', err));

            rtdbOrdenes.ref('notas').on('value', (snap) => {
                state.ordenesNotas = snap.val() || {};
                renderOrdenes();
                if (state.ordenDetalleId && !$('detailSheetBackdrop')?.classList.contains('oculto')) {
                    const ta = $('ordObsTextarea');
                    if (!ta || document.activeElement !== ta) {
                        const ordObj = obtenerOrdenPorId(state.ordenDetalleId);
                        if (ordObj) abrirDetalleOrden(ordObj, true);
                    }
                }
            }, (err) => console.error('Error notas ordenes:', err));
        } catch (err) {
            console.error('Error iniciando Firebase Órdenes:', err);
        }
    }
    // #endregion

    // #region 6. VISTA 1: MI AVANCE AL DÍA (SIN COMISIONES $)
    function buscarClaveAsesor(obj) {
        if (!obj || !state.perfil) return null;
        const tok = state.perfil.matchToken;
        return Object.keys(obj).find(k => String(k).toUpperCase().includes(tok)) || null;
    }

    function renderAvance() {
        if (!state.perfil) return;
        const src = state.asesoresLive || {};
        const caratula = src.caratula || {};
        const kpiConfig = src.kpi_config || {};
        const kpiData = src.kpi_data || {};
        const servicios = src.servicios || {};
        const historial = src.historial || {};

        const keyCar = buscarClaveAsesor(caratula);
        const miCar = keyCar ? caratula[keyCar] : {};
        const objetivo = parseNum(miCar?.objetivo);
        const venta = parseNum(miCar?.venta);
        const faltante = Math.max(0, objetivo - venta);
        const alcance = objetivo > 0 ? (venta / objetivo) * 100 : 0;
        const idealPct = calcularRitmoIdealMesActual();

        setTxt('avVentaReal', fmtMoney.format(venta));
        setTxt('avObjetivoTxt', `Objetivo: ${fmtMoney.format(objetivo)}`);
        setTxt('avFaltanteTxt', faltante > 0 ? `Falta: ${fmtMoney.format(faltante)}` : (objetivo > 0 ? 'Meta cumplida' : 'Sin objetivo'));

        const badge = $('avAlcanceBadge');
        if (badge) {
            badge.textContent = `${alcance.toFixed(1)}%`;
            badge.className = 'hero-badge ' + (alcance >= idealPct ? '' : (alcance >= idealPct * 0.8 ? 'warn' : 'err'));
        }
        if ($('avProgressBar')) $('avProgressBar').style.width = `${Math.min(100, Math.max(0, alcance))}%`;
        if ($('avIdealMarker')) $('avIdealMarker').style.left = `${Math.min(100, Math.max(0, idealPct))}%`;
        setTxt('avRitmoIdealTxt', `Ritmo ideal hoy: ${idealPct.toFixed(0)}%`);

        const keyHist = buscarClaveAsesor(historial);
        const ultFecha = keyHist && historial[keyHist]?.fecha ? historial[keyHist].fecha : '';
        setTxt('avFechaSyncTxt', ultFecha ? `Act: ${ultFecha}` : 'En vivo al día');

        // Mis Citas de Hoy
        const hoyInt = dateToInt(hoyDate());
        const anioNum = new Date().getFullYear();
        const misHoy = Object.values(state.citasRaw || {}).filter(c => {
            if (!c || !c.Fecha) return false;
            const d = parseFecha(c.Fecha, anioNum);
            return dateToInt(d) === hoyInt && esDeMiAsesor(c.Asesor || c.asesor);
        });
        const recHoy = misHoy.filter(esRecibidoCita).length;
        const pendHoy = misHoy.filter(c => !esRecibidoCita(c) && !esNoShow(c)).length;
        setTxt('avCitasHoyNum', String(misHoy.length));
        setTxt('avCitasHoySub', `${recHoy} rec.`);

        // Mis KPIs de Refacciones
        const keyKpi = buscarClaveAsesor(kpiData);
        const misKpis = keyKpi ? (kpiData[keyKpi] || {}) : {};
        const conceptos = Object.entries(kpiConfig);
        const kpiCont = $('avKpiRefList');
        let sumUds = 0;

        if (kpiCont) {
            if (!conceptos.length) {
                kpiCont.innerHTML = `<div class="empty-state">Sin KPIs de refacciones configurados.</div>`;
            } else {
                const numAsesores = Math.max(1, Object.keys(kpiData).length || 2);
                kpiCont.innerHTML = conceptos.map(([conc, metaRaw]) => {
                    const val = Math.round(parseNum(misKpis[conc]));
                    sumUds += val;
                    const metaEq = Math.round(parseNum(metaRaw));
                    const metaInd = metaEq > 0 ? Math.ceil(metaEq / numAsesores) : 0;
                    const pct = metaInd > 0 ? (val / metaInd) * 100 : (val > 0 ? 100 : 0);
                    const cls = pct >= 100 ? 'txt-ok' : (pct >= 65 ? 'txt-warn' : 'txt-err');
                    return `<div class="div-row">
                        <div class="div-row-top">
                            <span>${esc(conc)}</span>
                            <span class="${cls}">${val} uds${metaInd > 0 ? ` / ${metaInd}` : ''}</span>
                        </div>
                        <div class="div-row-meta">
                            <span>${metaInd > 0 ? `Avance ${pct.toFixed(0)}%` : 'Acumulado del mes'}</span>
                            <span>${metaEq > 0 ? `Meta agencia: ${metaEq}` : ''}</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.max(0, pct))}%"></div></div>
                    </div>`;
                }).join('');
            }
        }
        setTxt('avKpiTotalPill', `${sumUds} uds`);

        // Mis Servicios por Kilometraje
        const keyServ = buscarClaveAsesor(servicios);
        const misServ = keyServ ? (servicios[keyServ] || {}) : {};
        let totalServ = 0;
        const kmGrid = $('avServKmGrid');
        if (kmGrid) {
            kmGrid.innerHTML = KM_CATS.map(cat => {
                const n = Math.round(parseNum(misServ[cat]));
                totalServ += n;
                const lbl = cat === '100 o más' ? '100k+' : `${cat}k`;
                return `<div class="km-cell ${n > 0 ? 'activo' : ''}"><span>${lbl}</span><strong>${n}</strong></div>`;
            }).join('');
        }
        setTxt('avServiciosTotNum', String(totalServ));
        setTxt('avServMesPill', `${totalServ} serv.`);
    }
    // #endregion

    // #region 7. VISTA 2: CITAS (SOLO HOY Y PRÓXIMO DÍA LABORAL + CONFIRMAR LLEGADA + PLACAS)
    function renderCitas() {
        if (!state.perfil) return;
        const hoy = hoyDate();
        const hoyInt = dateToInt(hoy);
        const prox = obtenerProximoDiaHabil();
        const proxInt = dateToInt(prox);
        const anioNum = hoy.getFullYear();

        setTxt('lblCitasProx', `${DIAS_SEM[prox.getDay()]} ${String(prox.getDate()).padStart(2, '0')}/${String(prox.getMonth() + 1).padStart(2, '0')}`);

        const misCitas = Object.entries(state.citasRaw || {}).map(([k, c]) => {
            if (!c || !c.Fecha) return null;
            if (!esDeMiAsesor(c.Asesor || c.asesor)) return null;
            const d = parseFecha(c.Fecha, anioNum);
            if (!d) return null;
            return {
                key: k,
                ...c,
                _fInt: dateToInt(d),
                _ref: obtenerEstadoRef(c),
                _rec: esRecibidoCita(c),
                _ns: esNoShow(c)
            };
        }).filter(Boolean);

        const arrHoy = misCitas.filter(c => c._fInt === hoyInt);
        const arrProx = misCitas.filter(c => c._fInt === proxInt);

        setTxt('cntCitasHoy', String(arrHoy.length));
        setTxt('cntCitasProx', String(arrProx.length));

        let lista = state.citasPeriodo === 'hoy' ? arrHoy : arrProx;
        const q = ($('citasBuscar')?.value || '').trim().toLowerCase();
        if (q) {
            lista = lista.filter(c => `${c.Cliente || ''} ${c.Vehiculo || ''} ${c.Placas || ''} ${c.Folio || ''} ${c.Servicio || ''}`.toLowerCase().includes(q));
        }
        lista = [...lista].sort((a, b) => horaAMinutos(a.Hora) - horaAMinutos(b.Hora));

        const cont = $('citasLista');
        if (!cont) return;
        if (!lista.length) {
            cont.innerHTML = `<div class="empty-state">No tienes citas programadas para ${state.citasPeriodo === 'hoy' ? 'hoy' : 'el próximo día laboral'}.</div>`;
            return;
        }

        cont.innerHTML = lista.map((c, idx) => {
            const sev = c._ns ? 'sev-err' : (c._rec ? 'sev-ok' : (c._ref === 'rechazada' ? 'sev-err' : ''));
            const estAsist = c._ns
                ? `<span class="mini-tag err">NO SHOW</span>`
                : (c._rec
                    ? `<span class="mini-tag ok">✓ Llegó${c.timeAsis ? ` ${esc(c.timeAsis)}` : ''}</span>`
                    : `<span class="mini-tag info">${esc(c.Hora || 'Por llegar')}</span>`);
            const estRef = c._ref === 'ok'
                ? `<span class="mini-tag ok">Ref. OK</span>`
                : (c._ref === 'rechazada' ? `<span class="mini-tag err">Ref. Rechazada</span>` : `<span class="mini-tag warn">Ref. Pend.</span>`);
            const placaTag = `<span class="mini-tag">${esc(c.Placas || 'Sin placas')}</span>`;

            return `<div class="cita-row ${sev}" data-cita-idx="${idx}">
                <div class="cita-main">
                    <div class="cita-top">
                        <span class="cita-cli">${esc(c.Cliente || 'Cliente')}</span>
                    </div>
                    <div class="cita-sub">${esc(modeloCorto(c.Vehiculo))} · ${esc(c.Servicio || 'Servicio')}</div>
                    <div class="cita-badges">${estAsist}${placaTag}${estRef}</div>
                </div>
                <span class="cita-arrow">›</span>
            </div>`;
        }).join('');

        cont.querySelectorAll('[data-cita-idx]').forEach(row => {
            row.addEventListener('click', () => {
                const c = lista[parseInt(row.dataset.citaIdx, 10)];
                if (c) abrirDetalleCita(c, false);
            });
        });
    }

    function abrirDetalleCita(c, silencioso = false) {
        if (!silencioso) haptic(8);
        detenerVozOrden();
        state.ordenDetalleId = '';
        state.citaDetalleKey = c.key;

        const recibido = esRecibidoCita(c);
        const refEstado = obtenerEstadoRef(c);
        const refTxt = refEstado === 'ok' ? 'Confirmadas / Listas' : (refEstado === 'rechazada' ? 'Rechazadas / Faltante' : 'Pendiente');
        const tallerTxt = c.tecnico
            ? `${c.tecnico}${c.estado_taller ? ` (${c.estado_taller})` : ''}`
            : (recibido ? 'Recibido · En espera de técnico' : 'Por llegar');

        setTxt('detailTitle', c.Cliente || 'Cliente');
        setTxt('detailSub', `${c.Fecha || ''} ${c.Hora || ''} · Folio #${c.Folio || c.key}`);

        const bloqueLlegada = recibido
            ? `<div class="llegada-ok-bar">
                <span>✓ Llegada confirmada${c.timeAsis ? ` (${esc(c.timeAsis)})` : ''}</span>
                <button type="button" class="btn-deshacer-sm" id="btnDeshacerLlegada">Deshacer</button>
              </div>`
            : `<button type="button" class="btn-confirm-llegada" id="btnConfirmarLlegada">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                <span>Confirmar llegada del cliente</span>
              </button>`;

        const body = $('detailBody');
        if (body) {
            body.innerHTML = `
                <div class="llegada-box">
                    <div>
                        <label class="field-lbl" for="detailPlacasInput">Placas del vehículo (editable)</label>
                        <div class="placa-edit-row">
                            <input type="text" id="detailPlacasInput" class="placa-input" maxlength="16" value="${esc(c.Placas && c.Placas !== 'S/P' ? c.Placas : '')}" placeholder="Ej. YXX-123-A">
                            <button type="button" class="btn-primary" id="btnGuardarPlacas" style="height:42px; padding:0 15px;">Guardar</button>
                        </div>
                    </div>
                    ${bloqueLlegada}
                </div>

                <div class="detail-grid">
                    <div class="detail-cell"><span>Vehículo</span><strong>${esc(c.Vehiculo || '—')}</strong></div>
                    <div class="detail-cell"><span>VIN / Serie</span><strong>${esc(c.VIN || c.Serie || '—')}</strong></div>
                    <div class="detail-cell"><span>Refacciones</span><strong>${esc(refTxt)}</strong></div>
                    <div class="detail-cell"><span>Taller</span><strong>${esc(tallerTxt)}</strong></div>
                </div>
                <div class="detail-block">
                    <span>Servicio Solicitado</span>
                    <p>${esc(c.Servicio || 'Sin descripción registrada.')}</p>
                </div>
                ${(c.comentario_refacciones || c.comentarios || c.observaciones) ? `
                <div class="detail-block">
                    <span>Comentarios</span>
                    <p>${esc(c.comentario_refacciones || c.comentarios || c.observaciones)}</p>
                </div>` : ''}
            `;

            const inpPl = $('detailPlacasInput');
            inpPl?.addEventListener('input', () => { inpPl.value = inpPl.value.toUpperCase(); });

            $('btnGuardarPlacas')?.addEventListener('click', () => {
                if (!rtdb || !c.key) return;
                const nuevaPlaca = (inpPl?.value || '').trim().toUpperCase() || 'S/P';
                rtdb.ref(`citas_diarias/${c.key}`).update({ Placas: nuevaPlaca })
                    .then(() => { haptic(10); showToast(`Placas actualizadas: ${nuevaPlaca}`); })
                    .catch(() => showToast('Error al guardar placas'));
            });

            $('btnConfirmarLlegada')?.addEventListener('click', () => {
                if (!rtdb || !c.key) return;
                const nuevaPlaca = (inpPl?.value || '').trim().toUpperCase();
                const hora = horaAhora();
                const payload = {
                    asistio: 'Sí',
                    timeAsis: hora,
                    fechaHoraNoShow: ''
                };
                if (nuevaPlaca) payload.Placas = nuevaPlaca;
                rtdb.ref(`citas_diarias/${c.key}`).update(payload)
                    .then(() => {
                        haptic([12, 30, 12]);
                        showToast(`Llegada confirmada (${hora})`);
                    })
                    .catch(() => showToast('Error al confirmar llegada'));
            });

            $('btnDeshacerLlegada')?.addEventListener('click', () => {
                if (!rtdb || !c.key) return;
                if (!confirm(`¿Regresar a ${c.Cliente || 'este cliente'} a estatus "Por llegar"?`)) return;
                rtdb.ref(`citas_diarias/${c.key}`).update({ asistio: '', timeAsis: '', fechaHoraNoShow: '' })
                    .then(() => { haptic(8); showToast('Llegada revertida a Por llegar'); })
                    .catch(() => showToast('Error al deshacer llegada'));
            });
        }

        $('detailSheetBackdrop')?.classList.remove('oculto');
    }
    // #endregion

    // #region 7B. VISTA 3: ÓRDENES Y COMENTARIOS DEL ASESOR (SOLO N, A, S, V — SIN GARANTÍAS)
    function fechaModOrdenStr() {
        const d = new Date();
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yy = String(d.getFullYear()).slice(-2);
        const hh = String(d.getHours()).padStart(2, '0');
        const mi = String(d.getMinutes()).padStart(2, '0');
        return `${dd}/${mm}/${yy} ${hh}:${mi}`;
    }

    function extraerImporteOrden(fila) {
        if (!fila || typeof fila !== 'object') return 0;
        for (const k of Object.keys(fila)) {
            if (/importe|total/i.test(k)) {
                const n = parseNum(fila[k]);
                if (n) return n;
            }
        }
        return 0;
    }

    function extraerCampoFlexible(fila, regex) {
        if (!fila || typeof fila !== 'object') return '';
        for (const k of Object.keys(fila)) {
            if (regex.test(k)) {
                const v = String(fila[k] ?? '').trim();
                if (v) return v;
            }
        }
        return '';
    }

    function construirMisOrdenes() {
        if (!state.perfil || !Array.isArray(state.ordenesRaw)) return [];
        const notasMap = state.ordenesNotas || {};
        const lista = [];

        state.ordenesRaw.forEach((fila) => {
            if (!fila || typeof fila !== 'object') return;
            const orden = String(fila['Orden'] || '').trim().toUpperCase();
            if (orden.length <= 1) return;
            const letra = orden.charAt(0);
            // Solo las mismas órdenes que ven los asesores en la página: N, A, S, V (SIN Garantías G ni Internas I)
            if (!SECCIONES_ASESOR.has(letra)) return;
            if (!esDeMiAsesor(fila['Asesor'])) return;

            const n = notasMap[orden] || {};
            const seg = String(n.comentario || '').trim();
            const obs = String(n.observaciones || '').trim();
            const dias = Math.round(parseNum(fila['Dias']));
            const semaforo = seg.toUpperCase() === 'BO'
                ? 'bo'
                : (dias >= 30 ? 'rojo' : (dias >= 15 ? 'amarillo' : 'verde'));

            const auto = String(fila['Auto'] || fila['Vehiculo'] || '').trim();
            const modelo = String(fila['Modelo'] || '').trim();
            const vehiculo = [auto, modelo].filter(Boolean).join(' ').trim() || 'Vehículo';

            lista.push({
                orden,
                letra,
                seccionNombre: TITULOS_SECCION[letra] || letra,
                nombre: String(fila['Nombre'] || 'Sin Nombre').trim(),
                vehiculo,
                vin: extraerCampoFlexible(fila, /^(serie|vin)$/i).toUpperCase(),
                placas: extraerCampoFlexible(fila, /^placas?$/i).toUpperCase(),
                ingreso: String(fila['Ingreso'] || '').trim(),
                dias,
                importe: extraerImporteOrden(fila),
                semaforo,
                seguimiento: seg,
                observaciones: obs,
                modificadoPor: String(n.modificado_por || '').trim(),
                fechaMod: String(n.fecha || '').trim(),
                estatusPieza: String(n.estatus_pieza || '').trim(),
                fechaCita: String(n.fecha_cita || '').trim(),
                detalleIncompleto: String(n.detalle_incompleto || '').trim()
            });
        });

        return lista.sort((a, b) => (b.dias - a.dias) || a.orden.localeCompare(b.orden));
    }

    function obtenerOrdenPorId(ordenId) {
        if (!ordenId) return null;
        return construirMisOrdenes().find(o => o.orden === ordenId) || null;
    }

    function renderOrdenes() {
        if (!state.perfil) return;
        const todas = construirMisOrdenes(); // Ya filtradas a N, A, S, V (sin Garantías)
        const sinCom = todas.filter(o => !o.observaciones);
        const sinComUrgentes = sinCom.filter(o => o.dias >= 3);
        const normales = todas.filter(o => o.letra === 'N');
        const otros = todas.filter(o => o.letra !== 'N'); // A, S, V

        // Badge en la barra inferior si hay órdenes >= 3 días sin comentario
        const badge = $('navOrdenesBadge');
        if (badge) {
            badge.textContent = sinComUrgentes.length > 99 ? '99+' : String(sinComUrgentes.length);
            badge.classList.toggle('oculto', sinComUrgentes.length === 0);
        }

        // Tarjeta rápida en Mi Avance
        setTxt('avOrdenesNum', String(todas.length));
        setTxt('avOrdenesSub', sinCom.length > 0 ? `${sinCom.length} sin nota` : 'Al día');

        // Meta bar limpia
        const criticas = todas.filter(o => o.semaforo === 'rojo').length;
        const enBo = todas.filter(o => o.semaforo === 'bo').length;
        setTxt('ordSyncFecha', state.ordenesFechaSubida ? `Base ${state.ordenesFechaSubida}` : 'En vivo');
        const chipCrit = $('ordChipCriticas');
        if (chipCrit) {
            chipCrit.textContent = `${criticas} ≥30d`;
            chipCrit.classList.toggle('oculto', criticas === 0);
        }
        const chipBo = $('ordChipBo');
        if (chipBo) {
            chipBo.textContent = `${enBo} BO`;
            chipBo.classList.toggle('oculto', enBo === 0);
        }

        // Contadores en los 4 botones rectos (Todas, Sin nota, Normales, Aseg / Sem)
        setTxt('cntOrdTodas', String(todas.length));
        setTxt('cntOrdSinCom', String(sinCom.length));
        setTxt('cntOrdNorm', String(normales.length));
        setTxt('cntOrdOtros', String(otros.length));

        let lista = todas;
        if (state.ordenesFiltro === 'sin_com') lista = sinCom;
        else if (state.ordenesFiltro === 'normales') lista = normales;
        else if (state.ordenesFiltro === 'otros') lista = otros;

        const q = ($('ordenesBuscar')?.value || '').trim().toLowerCase();
        if (q) {
            lista = lista.filter(o =>
                `${o.orden} ${o.nombre} ${o.vehiculo} ${o.vin} ${o.placas} ${o.observaciones} ${o.seguimiento} ${o.estatusPieza}`
                    .toLowerCase()
                    .includes(q)
            );
        }

        const cont = $('ordenesLista');
        if (!cont) return;

        if (!state.ordenesRaw.length) {
            cont.innerHTML = `<div class="empty-state">Aún no hay archivo de órdenes cargado en la nube.</div>`;
            return;
        }
        if (!lista.length) {
            const msgVacio = state.ordenesFiltro === 'sin_com'
                ? '¡Listo! Todas tus órdenes tienen nota.'
                : 'No hay órdenes que coincidan con este filtro.';
            cont.innerHTML = `<div class="empty-state">${msgVacio}</div>`;
            return;
        }

        cont.innerHTML = lista.map((o, idx) => {
            const diasCls = o.semaforo === 'bo'
                ? 'bo'
                : (o.semaforo === 'rojo' ? 'err' : (o.semaforo === 'amarillo' ? 'warn' : 'ok'));

            const tagSeccion = `<span class="mini-tag info">${esc(o.orden)} · ${esc(o.seccionNombre)}</span>`;
            const tagDias = `<span class="mini-tag ${diasCls}" style="flex-shrink:0;">${o.semaforo === 'bo' ? `BO · ${o.dias}d` : `${o.dias}d`}</span>`;
            const tagEstatus = o.estatusPieza
                ? `<span class="mini-tag ${o.estatusPieza === 'Pieza Llegó' ? 'ok' : (o.estatusPieza === 'En Pedido' ? 'warn' : 'info')}">${esc(o.estatusPieza)}</span>`
                : '';
            const tagSeg = o.seguimiento && o.seguimiento.toUpperCase() !== 'BO'
                ? `<span class="mini-tag">${esc(o.seguimiento)}</span>`
                : '';

            const previewHtml = o.observaciones
                ? `<div class="ord-comment-preview">${esc(o.observaciones)}</div>`
                : `<div class="ord-comment-preview vacio">+ Agregar comentario</div>`;

            return `<div class="cita-row" data-ord-idx="${idx}">
                <div class="cita-main">
                    <div class="cita-top">
                        <span class="cita-cli">${esc(o.nombre)}</span>
                        ${tagDias}
                    </div>
                    <div class="cita-sub">${esc(modeloCorto(o.vehiculo))}${o.importe > 0 ? ` · ${fmtMoney.format(o.importe)}` : ''}${o.vin ? ` · …${esc(o.vin.slice(-6))}` : ''}</div>
                    <div class="cita-badges">${tagSeccion}${tagEstatus}${tagSeg}</div>
                    ${previewHtml}
                </div>
                <span class="cita-arrow">›</span>
            </div>`;
        }).join('');

        cont.querySelectorAll('[data-ord-idx]').forEach(row => {
            row.addEventListener('click', () => {
                const o = lista[parseInt(row.dataset.ordIdx, 10)];
                if (o) abrirDetalleOrden(o, false);
            });
        });
    }

    function detenerVozOrden() {
        if (state.vozOrdenRec) {
            try { state.vozOrdenRec.stop(); } catch (_) { /* noop */ }
            state.vozOrdenRec = null;
        }
        $('btnOrdMic')?.classList.remove('recording');
    }

    function toggleVozOrden() {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) return showToast('Dictado no disponible en este navegador');
        if (state.vozOrdenRec) return detenerVozOrden();

        const ta = $('ordObsTextarea');
        const rec = new SpeechRec();
        rec.lang = 'es-MX';
        rec.continuous = false;
        rec.interimResults = true;
        const base = (ta?.value || '').trim();
        state.vozOrdenRec = rec;
        $('btnOrdMic')?.classList.add('recording');
        haptic(12);
        showToast('Escuchando comentario…');

        rec.onresult = (ev) => {
            let t = '';
            for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
            if (ta) ta.value = base ? `${base} ${t.trim()}` : t.trim();
        };
        rec.onerror = () => detenerVozOrden();
        rec.onend = () => detenerVozOrden();
        try { rec.start(); } catch (_) { detenerVozOrden(); }
    }

    async function guardarComentarioOrden(o, nuevoTexto, { silencioso = false } = {}) {
        if (!rtdbOrdenes || !state.perfil || !o) return;
        const texto = String(nuevoTexto || '').trim();
        const ahoraStr = fechaModOrdenStr();

        // Actualización optimista instantánea (reflejo inmediato en lista y detalle)
        state.ordenObsInicial = texto;
        state.ordenesNotas[o.orden] = {
            ...(state.ordenesNotas[o.orden] || {}),
            observaciones: texto,
            fecha: ahoraStr,
            modificado_por: state.perfil.nombreCorto
        };
        renderOrdenes();
        setTxt('ordEditorMeta', `Actualizado: ${ahoraStr} · ${state.perfil.nombreCorto}`);

        const btn = $('btnGuardarOrdObs');
        if (btn && !silencioso) btn.disabled = true;

        try {
            const updates = {};
            updates[`notas/${o.orden}/observaciones`] = texto;
            updates[`notas/${o.orden}/fecha`] = ahoraStr;
            updates[`notas/${o.orden}/modificado_por`] = state.perfil.nombreCorto;
            await rtdbOrdenes.ref().update(updates);
            if (!silencioso) {
                haptic([10, 25, 10]);
                showToast(`Comentario guardado en ${o.orden}`);
            }
        } catch (err) {
            console.error('Error guardando comentario de orden:', err);
            showToast('Error al guardar comentario');
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function actualizarEstatusPedidoOrden(o, marcarEnPedido) {
        if (!rtdbOrdenes || !state.perfil || !o) return;
        const nuevoEstatus = marcarEnPedido ? 'En Pedido' : '';
        const ahoraStr = fechaModOrdenStr();

        // Reflejo optimista instantáneo
        state.ordenesNotas[o.orden] = {
            ...(state.ordenesNotas[o.orden] || {}),
            estatus_pieza: nuevoEstatus,
            fecha: ahoraStr,
            modificado_por: state.perfil.nombreCorto
        };
        renderOrdenes();

        const updates = {};
        updates[`notas/${o.orden}/estatus_pieza`] = nuevoEstatus;
        updates[`notas/${o.orden}/fecha`] = ahoraStr;
        updates[`notas/${o.orden}/modificado_por`] = state.perfil.nombreCorto;

        if (marcarEnPedido) {
            updates[`notas/${o.orden}/fecha_pedido`] = ahoraStr;
            updates[`notas/${o.orden}/pedido_por`] = state.perfil.nombreCorto;
            updates[`notas/${o.orden}/detalle_incompleto`] = null;
            updates[`ordenes_citadas_activas/${o.orden}`] = null;
        } else {
            updates[`notas/${o.orden}/detalle_incompleto`] = null;
            updates[`ordenes_citadas_activas/${o.orden}`] = null;
        }

        try {
            await rtdbOrdenes.ref().update(updates);
            haptic(10);
            showToast(marcarEnPedido
                ? `${o.orden} marcada EN PEDIDO (enviada a Refacciones)`
                : `Estatus En Pedido retirado de ${o.orden}`);
            const actualizado = obtenerOrdenPorId(o.orden);
            if (actualizado && state.ordenDetalleId === o.orden) {
                abrirDetalleOrden(actualizado, true);
            }
        } catch (err) {
            console.error('Error actualizando estatus En Pedido:', err);
            showToast('Error al actualizar estatus');
        }
    }

    function abrirDetalleOrden(o, silencioso = false) {
        if (!silencioso) haptic(8);
        detenerVozOrden();
        state.citaDetalleKey = '';
        state.ordenDetalleId = o.orden;
        state.ordenObsInicial = o.observaciones || '';

        setTxt('detailTitle', `${o.orden} · ${o.nombre}`);
        setTxt('detailSub', `${o.seccionNombre} · ${o.dias} días${o.importe > 0 ? ` · ${fmtMoney.format(o.importe)} s/IVA` : ''}`);

        const metaMod = o.fechaMod
            ? `Actualizado: ${esc(o.fechaMod)}${o.modificadoPor ? ` · ${esc(o.modificadoPor)}` : ''}`
            : 'Sin modificaciones aún';

        const chipsHtml = CHIPS_COMENTARIO_ORDEN.map((txt, i) =>
            `<button type="button" class="quick-chip" data-ord-chip="${i}">${esc(txt)}</button>`
        ).join('');

        // Solo estatus "En Pedido" editable por el asesor; si Refacciones/Citas ya puso otro, mostrarlo solo lectura
        const esEnPedido = o.estatusPieza === 'En Pedido';
        const estatusExterno = Boolean(o.estatusPieza && !esEnPedido);
        const bloqueEstatus = `
            <div class="ord-editor-box">
                <span class="field-lbl" style="margin:0;">Estatus de refacción</span>
                ${estatusExterno
                    ? `<div class="ord-estatus-readonly">Estatus actual: <strong>${esc(o.estatusPieza)}</strong>${o.fechaCita ? ` · Cita ${esc(o.fechaCita)}` : ''}</div>`
                    : `<button type="button" id="btnToggleEnPedido" class="btn-pedido-toggle ${esEnPedido ? 'activo' : ''}">
                        <span>${esEnPedido ? '✓ En Pedido (toca para quitar)' : 'Marcar En Pedido'}</span>
                      </button>`}
            </div>
        `;

        const body = $('detailBody');
        if (body) {
            body.innerHTML = `
                <div class="ord-editor-box">
                    <div class="ord-editor-head">
                        <label class="field-lbl" for="ordObsTextarea" style="margin:0;">Mi Comentario</label>
                        <button type="button" id="btnOrdMic" class="chat-mic-btn" style="width:40px; height:40px;" title="Dictar por voz" aria-label="Dictar comentario por voz">
                            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
                        </button>
                    </div>
                    <textarea id="ordObsTextarea" class="ord-textarea" placeholder="Escribe o dicta el avance de esta orden…">${esc(o.observaciones)}</textarea>
                    <div class="quick-chips" id="ordQuickChips">${chipsHtml}</div>
                    <button type="button" class="btn-primary" id="btnGuardarOrdObs" style="width:100%; height:48px;">
                        Guardar comentario
                    </button>
                    <div class="ord-editor-meta" id="ordEditorMeta">${metaMod}</div>
                </div>

                ${bloqueEstatus}

                <div class="detail-grid">
                    <div class="detail-cell"><span>Vehículo</span><strong>${esc(o.vehiculo)}</strong></div>
                    <div class="detail-cell"><span>VIN / Serie</span><strong>${esc(o.vin || '—')}</strong></div>
                    <div class="detail-cell"><span>Seguimiento (Admin)</span><strong>${esc(o.seguimiento || 'Sin seguimiento')}</strong></div>
                    <div class="detail-cell"><span>Estatus Pieza</span><strong>${esc(o.estatusPieza || 'Sin estatus')}${o.fechaCita ? ` · Cita ${esc(o.fechaCita)}` : ''}</strong></div>
                    ${o.ingreso ? `<div class="detail-cell"><span>Ingreso</span><strong>${esc(o.ingreso)}</strong></div>` : ''}
                    ${o.placas ? `<div class="detail-cell"><span>Placas</span><strong>${esc(o.placas)}</strong></div>` : ''}
                </div>

                ${o.detalleIncompleto ? `
                <div class="detail-block">
                    <span>Faltante reportado</span>
                    <p>${esc(o.detalleIncompleto)}</p>
                </div>` : ''}
            `;

            const ta = $('ordObsTextarea');
            $('btnOrdMic')?.addEventListener('click', toggleVozOrden);
            $('ordQuickChips')?.querySelectorAll('[data-ord-chip]').forEach(btnChip => {
                btnChip.addEventListener('click', () => {
                    haptic(6);
                    const txt = CHIPS_COMENTARIO_ORDEN[parseInt(btnChip.dataset.ordChip, 10)] || '';
                    if (!ta || !txt) return;
                    const actual = ta.value.trim();
                    ta.value = actual ? `${actual} · ${txt}` : txt;
                    ta.focus();
                });
            });

            // Auto-guardado al salir del campo si hubo cambios
            ta?.addEventListener('blur', () => {
                const val = (ta.value || '').trim();
                if (val !== state.ordenObsInicial) {
                    guardarComentarioOrden(o, val, { silencioso: true });
                }
            });

            $('btnGuardarOrdObs')?.addEventListener('click', () => {
                detenerVozOrden();
                guardarComentarioOrden(o, ta?.value || '', { silencioso: false });
            });

            $('btnToggleEnPedido')?.addEventListener('click', () => {
                actualizarEstatusPedidoOrden(o, !esEnPedido);
            });
        }

        $('detailSheetBackdrop')?.classList.remove('oculto');
    }
    // #endregion

    // #region 8. VISTA 4: PRECIOS (2x2) Y QUÉ SE HACE EN EL SERVICIO (OFICIAL HYUNDAI)
    function actualizarOpcionesKm(modelo) {
        const cat = window.CATALOGO_SERVICIOS_HYUNDAI;
        const selKm = $('selPrecioKm');
        const strip = $('preciosKmStrip');
        if (!cat || !selKm) return;

        const kms = typeof cat.obtenerKmOpciones === 'function' ? cat.obtenerKmOpciones(modelo) : cat.KM_OPCIONES;
        if (!kms.includes(state.precioKmSel)) {
            state.precioKmSel = kms[0] || 10;
        }

        selKm.innerHTML = kms.map(km =>
            `<option value="${km}">${(km * 1000).toLocaleString('es-MX')} km</option>`
        ).join('');
        selKm.value = String(state.precioKmSel);

        if (strip) {
            const rapidos = kms.length <= 13
                ? kms.slice(0, 8)
                : KM_RAPIDOS.filter(k => kms.includes(k));
            strip.innerHTML = rapidos.map(km =>
                `<button type="button" class="km-pill ${km === state.precioKmSel ? 'activa' : ''}" data-km-quick="${km}">${km}k</button>`
            ).join('');
        }
    }

    function inicializarCatalogoPrecios() {
        const cat = window.CATALOGO_SERVICIOS_HYUNDAI;
        if (!cat) return;
        const selMod = $('selPrecioModelo');
        const selKm = $('selPrecioKm');
        if (!selMod || !selKm || selMod.dataset.ready) return;
        selMod.dataset.ready = '1';

        poblarSelectModelos('');
        actualizarOpcionesKm(state.precioModeloSel);

        const strip = $('preciosKmStrip');
        strip?.addEventListener('click', (e) => {
            const b = e.target.closest('[data-km-quick]');
            if (!b) return;
            haptic(6);
            state.precioKmSel = parseInt(b.dataset.kmQuick, 10);
            if ($('selPrecioKm')) $('selPrecioKm').value = String(state.precioKmSel);
            renderPreciosServicio();
        });

        selMod.addEventListener('change', () => {
            state.precioModeloSel = selMod.value;
            actualizarOpcionesKm(state.precioModeloSel);
            renderPreciosServicio();
        });
        selKm.addEventListener('change', () => {
            state.precioKmSel = parseInt(selKm.value, 10) || 10;
            renderPreciosServicio();
        });
        $('preciosFiltroModelo')?.addEventListener('input', (e) => {
            poblarSelectModelos(e.target.value || '');
            actualizarOpcionesKm(state.precioModeloSel);
            renderPreciosServicio();
        });

        $('preciosServTabs')?.addEventListener('click', (e) => {
            const b = e.target.closest('[data-servtab]');
            if (!b) return;
            haptic(6);
            state.precioServTab = b.dataset.servtab === 'inspecciona' ? 'inspecciona' : 'reemplaza';
            document.querySelectorAll('#preciosServTabs .seg-btn').forEach(x => {
                x.classList.toggle('activa', x.dataset.servtab === state.precioServTab);
            });
            renderPreciosServicio();
        });

        renderPreciosServicio();
    }

    function poblarSelectModelos(filtro) {
        const cat = window.CATALOGO_SERVICIOS_HYUNDAI;
        const selMod = $('selPrecioModelo');
        if (!cat || !selMod) return;
        const q = String(filtro || '').trim().toLowerCase();
        const filtrados = q ? cat.MODELOS.filter(m => m.toLowerCase().includes(q)) : cat.MODELOS;
        const lista = filtrados.length ? filtrados : cat.MODELOS;

        selMod.innerHTML = lista.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
        if (lista.includes(state.precioModeloSel)) {
            selMod.value = state.precioModeloSel;
        } else {
            state.precioModeloSel = lista[0] || '';
            selMod.value = state.precioModeloSel;
        }
    }

    function renderPreciosServicio() {
        const cat = window.CATALOGO_SERVICIOS_HYUNDAI;
        if (!cat || !state.precioModeloSel) return;
        const cot = cat.obtenerCotizacion(state.precioModeloSel, state.precioKmSel);
        if (!cot) return;

        const kmTxt = `${(cot.kmMiles * 1000).toLocaleString('es-MX')} km`;
        const reemplaza = Array.isArray(cot.reemplaza) ? cot.reemplaza : [];
        const inspecciona = Array.isArray(cot.inspecciona) ? cot.inspecciona : [];

        setTxt('preciosKmPill', kmTxt);
        setTxt('preciosIncluyeTitulo', `Servicio de ${kmTxt}`);
        setTxt('preciosIncluyeCount', `${reemplaza.length + inspecciona.length} puntos`);
        setTxt('tabServReemplaza', `Se reemplaza (${reemplaza.length})`);
        setTxt('tabServInspecciona', `Se inspecciona (${inspecciona.length})`);

        document.querySelectorAll('#preciosKmStrip .km-pill').forEach(b => {
            b.classList.toggle('activa', parseInt(b.dataset.kmQuick, 10) === cot.kmMiles);
        });

        // 4 paquetes en cuadrícula 2x2 uniforme: solo Nombre + Precio (Paquete Oro destacado en azul Hyundai)
        const pkgWrap = $('preciosPaquetesWrap');
        if (pkgWrap) {
            pkgWrap.innerHTML = `
                <div class="pkg-grid-2x2">
                    ${cot.paquetes.map(p => {
                        const esOro = p.key === 'oro';
                        const tienePrecio = typeof p.precio === 'number' && p.precio > 0;
                        const precioTxt = tienePrecio ? fmtMoney.format(p.precio) : 'Consultar';
                        return `<div class="pkg-card-2x2 ${esOro ? 'pkg-card-oro' : ''}">
                            <div class="pkg-card-head">
                                <span class="pkg-card-name">${esc(p.nombre)}</span>
                                ${esOro ? '<span class="pkg-oro-badge">Top</span>' : ''}
                            </div>
                            <strong class="pkg-card-price ${tienePrecio ? '' : 'consultar'}">${precioTxt}</strong>
                        </div>`;
                    }).join('')}
                </div>
            `;
        }

        const esInsp = state.precioServTab === 'inspecciona';
        const items = esInsp ? inspecciona : reemplaza;
        const listEl = $('preciosIncluyeList');
        if (listEl) {
            if (!items.length) {
                listEl.innerHTML = `<li style="justify-content:center; color:var(--ink-muted);">Sin conceptos registrados en esta sección.</li>`;
            } else {
                listEl.innerHTML = items.map(item => `
                    <li>
                        <span class="incluye-check ${esInsp ? 'insp' : ''}">${esInsp ? '○' : '✓'}</span>
                        <span>${esc(item)}</span>
                    </li>
                `).join('');
            }
        }
    }
    // #endregion

    // #region 9. LEPA: ALERTAS DE TRABAJO (SOLO NOMBRES + ACTIVO/INACTIVO + ✓ VISTO)
    function obtenerConteoHilo(unidadKey) {
        if (!state.perfil) return { total: 0, noLeidos: 0, ultimoTs: 0 };
        const conv = state.conversaciones[unidadKey];
        if (!conv || !conv.mensajes) return { total: 0, noLeidos: 0, ultimoTs: 0 };
        const msgs = Object.values(conv.mensajes).filter(Boolean);
        const miId = state.perfil.lepaId;
        const noLeidos = msgs.filter(m => m.de !== miId && !(m.leidoPor && m.leidoPor[miId])).length;
        const ultimoTs = conv.meta?.ultimoTs || (msgs.length ? Math.max(...msgs.map(m => m.ts || 0)) : 0);
        return { total: msgs.length, noLeidos, ultimoTs };
    }

    function obtenerMisAlertasLepa() {
        if (!state.perfil) return [];
        const miId = state.perfil.lepaId;
        const limite = Date.now() - 72 * 3600 * 1000;
        return state.mensajesLepa
            .filter(m => m && m.para === miId && (m.ts || Date.now()) >= limite)
            .sort((a, b) => {
                const pa = a.estado === 'pendiente' ? 0 : 1;
                const pb = b.estado === 'pendiente' ? 0 : 1;
                if (pa !== pb) return pa - pb;
                return (b.ts || 0) - (a.ts || 0);
            });
    }

    function actualizarEstadoLepa() {
        if (!state.perfil) return;
        const miId = state.perfil.lepaId;
        const pendLepa = obtenerMisAlertasLepa().filter(m => m.estado === 'pendiente');
        const noLeidosHilos = Object.entries(state.conversaciones || {}).reduce((acc, [uKey, conv]) => {
            const part = conv?.meta?.participantes || [];
            if (!part.includes(miId)) return acc;
            return acc + obtenerConteoHilo(uKey).noLeidos;
        }, 0);

        const total = Math.max(pendLepa.length, noLeidosHilos);
        const fabBtn = $('btnLepaFab');
        const fabSvg = $('lepaFabSvg');
        const badge = $('lepaFabBadge');

        if (badge) {
            badge.textContent = total > 9 ? '9+' : String(total);
            badge.classList.toggle('oculto', total === 0);
        }
        if (fabBtn) fabBtn.classList.toggle('alerta', total > 0);
        if (fabSvg) fabSvg.innerHTML = svgTortugaLepa(total > 0);

        const banner = $('avBannerPend');
        if (banner) {
            banner.classList.toggle('oculto', pendLepa.length === 0);
            if (pendLepa.length > 0) {
                setTxt('avBannerTit', `${pendLepa.length} mensaje(s) sin leer`);
                setTxt('avBannerSub', `${pendLepa[0].deNombre || 'Equipo'}: ${pendLepa[0].texto || ''}`);
            }
        }
    }

    function mostrarPushBanner({ titulo, sub, texto, unidadKey, omitirSonido = false }) {
        const b = $('aPushBanner');
        if (!b) return;
        setTxt('aPushTitle', titulo);
        setTxt('aPushSub', sub);
        setTxt('aPushText', texto);
        b.dataset.unidadKey = unidadKey || '';
        b.classList.add('visible');
        if (!omitirSonido) chimeSuave();
        haptic([16, 35, 16]);
        clearTimeout(b._t);
        b._t = setTimeout(() => b.classList.remove('visible'), 5200);
    }

    function abrirPanelLepa() {
        haptic(10);
        window.LepaMessengerFX?.requestNotifyPermission();
        renderPanelLepa();
        $('lepaSheetBackdrop')?.classList.remove('oculto');
    }

    function renderPanelLepa() {
        if (!state.perfil) return;
        const miId = state.perfil.lepaId;

        // 1. Mensajes recibidos pendientes
        const pendWrap = $('lepaPendientesWrap');
        const pend = obtenerMisAlertasLepa().filter(m => m.estado === 'pendiente').slice(0, 10);
        if (pendWrap) {
            pendWrap.innerHTML = pend.length
                ? `<div class="section-lbl" style="color:var(--err);">Mensajes recibidos (${pend.length})</div>` + pend.map(m => {
                    const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);
                    return `
                    <div class="lepa-inbox-item">
                        <div class="lepa-inbox-head">
                            <span>${esc(m.deNombre || 'Equipo')}</span>
                            <span class="status-pill err">${esc(m.hora || '')}</span>
                        </div>
                        <div class="lepa-inbox-sub">${esc([m.vehiculo, m.placas, m.cliente].filter(Boolean).join(' · '))}</div>
                        <div class="lepa-inbox-txt">${fxHtml || esc(m.texto || '')}</div>
                        <div class="lepa-inbox-actions">
                            <button type="button" class="btn-secondary" data-resp-msg="${esc(m.id)}">Responder</button>
                            <button type="button" class="btn-primary" data-ok-msg="${esc(m.id)}">✓ Visto</button>
                        </div>
                    </div>`;
                }).join('')
                : '';

            pendWrap.querySelectorAll('[data-ok-msg]').forEach(btn => {
                btn.addEventListener('click', () => marcarAlertaLepaEnterado(btn.dataset.okMsg));
            });
            pendWrap.querySelectorAll('[data-resp-msg]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const m = pend.find(x => x.id === btn.dataset.respMsg);
                    if (!m) return;
                    $('lepaSheetBackdrop')?.classList.add('oculto');
                    const uKey = m.unidadKey || `DIR_${state.perfil.key.toUpperCase()}_${sanitizarKey(m.de || 'EQUIPO')}`;
                    abrirChatContexto({
                        unidadKey: uKey,
                        titulo: m.vehiculo ? `${modeloCorto(m.vehiculo)} · ${m.placas || 'S/P'}` : nombreCortoPorId(m.de),
                        sub: [m.cliente, m.folio ? `Folio #${m.folio}` : ''].filter(Boolean).join(' · ') || 'LEPA Mensajes',
                        folio: m.folio || '',
                        cliente: m.cliente || '',
                        vehiculo: m.vehiculo || '',
                        placas: m.placas || '',
                        destDefault: m.de && m.de !== miId ? [m.de] : ['taller:jefe']
                    });
                });
            });
        }

        // 2. Cuadrícula de nombres (SIN descripciones) + estado Activo / Inactivo en vivo
        const grid = $('lepaPersonasGrid');
        if (grid) {
            grid.innerHTML = DESTINATARIOS.map(d => {
                const pr = obtenerPresencia(d.id);
                return `<button type="button" class="person-chip-card ${pr.online ? 'online' : ''}" data-area-id="${d.id}">
                    <div class="person-top">
                        <span class="person-name">${esc(d.corto)}</span>
                        <span class="pres-dot ${pr.online ? 'on' : ''}" title="${esc(pr.texto)}"></span>
                    </div>
                    <span class="pres-txt ${pr.online ? 'on' : ''}">${esc(pr.texto)}</span>
                </button>`;
            }).join('');

            grid.querySelectorAll('[data-area-id]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const areaId = btn.dataset.areaId;
                    const info = DESTINATARIOS.find(x => x.id === areaId);
                    if (!info) return;
                    $('lepaSheetBackdrop')?.classList.add('oculto');
                    const uKey = `DIR_${state.perfil.key.toUpperCase()}_${sanitizarKey(areaId)}`;
                    abrirChatContexto({
                        unidadKey: uKey,
                        titulo: info.corto,
                        sub: obtenerPresencia(areaId).texto,
                        folio: '',
                        cliente: '',
                        vehiculo: info.corto,
                        placas: '',
                        destDefault: areaId.startsWith('taller:') && areaId !== 'taller:jefe' ? [areaId, 'taller:jefe'] : [areaId]
                    });
                });
            });
        }

        // 3. Conversaciones recientes con indicador claro de ✓ Visto o Pendiente
        const hilos = Object.entries(state.conversaciones || {})
            .map(([uKey, conv]) => {
                const msgs = conv?.mensajes ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0)) : [];
                const ultimo = msgs[msgs.length - 1] || null;
                return { uKey, meta: conv?.meta || {}, st: obtenerConteoHilo(uKey), ultimo };
            })
            .filter(h => h.st.total > 0 && Array.isArray(h.meta.participantes) && h.meta.participantes.includes(miId))
            .sort((a, b) => (b.st.noLeidos - a.st.noLeidos) || (b.st.ultimoTs - a.st.ultimoTs));

        const hCont = $('lepaHilosLista');
        if (!hCont) return;
        if (!hilos.length) {
            hCont.innerHTML = `<div class="empty-state">Toca cualquier nombre arriba para mandar un mensaje, zumbido o guiño.</div>`;
            return;
        }

        hCont.innerHTML = hilos.slice(0, 25).map((h, idx) => {
            const m = h.meta;
            const otros = (m.participantes || []).filter(p => p !== miId);
            const otrosNom = otros.map(nombreCortoPorId).join(', ');
            let vistoTag = '';
            if (h.ultimo && h.ultimo.de === miId) {
                const lp = h.ultimo.leidoPor || {};
                const vistos = otros.filter(id => Boolean(lp[id]));
                vistoTag = vistos.length === otros.length && otros.length > 0
                    ? `<span class="mini-tag ok">✓ Visto${lp[vistos[0]]?.hora ? ` ${esc(lp[vistos[0]].hora)}` : ''}</span>`
                    : (vistos.length > 0
                        ? `<span class="mini-tag info">✓ ${vistos.length}/${otros.length} visto</span>`
                        : `<span class="mini-tag warn">⏳ Sin ver</span>`);
            } else if (h.st.noLeidos > 0) {
                vistoTag = `<span class="mini-tag err">${h.st.noLeidos} nuevo</span>`;
            }

            const algunoActivo = otros.some(id => obtenerPresencia(id).online);
            const presTag = algunoActivo ? `<span class="mini-tag ok">● Activo</span>` : `<span class="mini-tag">○ Inactivo</span>`;

            return `<div class="cita-row ${h.st.noLeidos > 0 ? 'sev-err' : ''}" data-hilo-idx="${idx}">
                <div class="cita-main">
                    <div class="cita-top">
                        <span class="cita-cli">${esc(m.vehiculo || otrosNom || 'Chat')}${m.placas ? ` · ${esc(m.placas)}` : ''}</span>
                        <span style="font-size:0.68rem; color:var(--ink-muted);">${esc(m.ultimaHora || '')}</span>
                    </div>
                    <div class="cita-sub" style="color:var(--ink); font-weight:500;">${esc(m.ultimoTexto || '')}</div>
                    <div class="cita-badges">${vistoTag}${presTag}${otrosNom ? `<span class="mini-tag">${esc(otrosNom)}</span>` : ''}</div>
                </div>
            </div>`;
        }).join('');

        hCont.querySelectorAll('[data-hilo-idx]').forEach(row => {
            row.addEventListener('click', () => {
                const h = hilos[parseInt(row.dataset.hiloIdx, 10)];
                if (!h) return;
                $('lepaSheetBackdrop')?.classList.add('oculto');
                const m = h.meta;
                const otros = (m.participantes || []).filter(p => p !== miId);
                abrirChatContexto({
                    unidadKey: h.uKey,
                    titulo: `${m.vehiculo || 'Chat'}${m.placas ? ` · ${m.placas}` : ''}`,
                    sub: [m.cliente, otros.map(nombreCortoPorId).join(', ')].filter(Boolean).join(' · '),
                    folio: m.folio || '',
                    cliente: m.cliente || '',
                    vehiculo: m.vehiculo || '',
                    placas: m.placas || '',
                    destDefault: otros.length ? otros : ['taller:jefe']
                });
            });
        });
    }

    function marcarAlertaLepaEnterado(id) {
        if (!id || !rtdb || !state.perfil) return;
        const m = state.mensajesLepa.find(x => x.id === id);
        const now = Date.now();
        const hora = horaAhora();
        const updates = {
            [`mensajes_lepa/${id}/estado`]: 'atendido',
            [`mensajes_lepa/${id}/atendidoTs`]: now,
            [`mensajes_lepa/${id}/atendidoHora`]: hora,
            [`mensajes_lepa/${id}/respuestaTexto`]: `Visto (${state.perfil.nombreCorto})`
        };
        if (m?.unidadKey && m?.conversacionMsgId) {
            updates[`conversaciones_unidad/${m.unidadKey}/mensajes/${m.conversacionMsgId}/leidoPor/${state.perfil.lepaId}`] = {
                nombre: state.perfil.nombreLepa,
                hora,
                ts: now
            };
        }
        rtdb.ref().update(updates).then(() => showToast('Marcado como visto')).catch(() => showToast('Error al confirmar'));
    }

    function abrirChatContexto(ctx) {
        haptic(10);
        window.LepaMessengerFX?.requestNotifyPermission();
        state.chatContext = ctx;
        const prevPart = state.conversaciones[ctx.unidadKey]?.meta?.participantes;
        const sel = new Set(ctx.destDefault || ['taller:jefe']);
        if (Array.isArray(prevPart) && state.perfil) {
            prevPart.forEach(p => { if (p && p !== state.perfil.lepaId) sel.add(p); });
        }
        state.chatDestSel = sel;

        setTxt('chatTitle', ctx.titulo || 'Mensaje LEPA');
        setTxt('chatSub', ctx.sub || '');

        renderDestChipsChat();
        renderQuickChipsChat();
        renderHiloChatActivo();

        const fxHost = $('chatFxToolbar');
        if (fxHost && window.LepaMessengerFX) {
            state.fxToolbarCtrl = window.LepaMessengerFX.mountFxToolbar(fxHost, {
                theme: 'light',
                onSendNudge: async () => {
                    const ok = await enviarPayloadChat({
                        texto: '⚡ Zumbido',
                        tipoFx: 'zumbido',
                        fxId: 'zumbido'
                    });
                    if (ok) {
                        window.LepaMessengerFX.playNudge({
                            deNombre: 'Tú',
                            texto: '',
                            vibrar: true,
                            sonido: true,
                            targetEl: document.querySelector('#chatSheetBackdrop .sheet-panel')
                        });
                    }
                    return ok;
                },
                onSendWink: async ({ fxId, tipoFx, texto }) => {
                    const ok = await enviarPayloadChat({ texto, tipoFx, fxId });
                    if (ok && tipoFx === 'guino') {
                        window.LepaMessengerFX.playWink(fxId, { deNombre: state.perfil?.nombreCorto || 'Tú', sonido: true });
                    }
                }
            });
        }

        const inp = $('chatInput');
        if (inp) inp.value = '';
        $('chatSheetBackdrop')?.classList.remove('oculto');
        marcarLeidoHilo(ctx.unidadKey);
    }

    function cerrarChat() {
        detenerVoz();
        state.fxToolbarCtrl?.closePicker?.();
        $('chatSheetBackdrop')?.classList.add('oculto');
    }

    function renderDestChipsChat() {
        const cont = $('chatDestChips');
        if (!cont) return;
        cont.innerHTML = DESTINATARIOS.map(d => {
            const act = state.chatDestSel.has(d.id);
            const pr = obtenerPresencia(d.id);
            return `<button type="button" class="dest-chip ${act ? 'activo' : ''}" data-dest="${d.id}">
                <span class="chip-dot ${pr.online ? 'on' : ''}"></span>
                <span>${esc(d.corto)}</span>
            </button>`;
        }).join('');

        cont.querySelectorAll('[data-dest]').forEach(btn => {
            btn.addEventListener('click', () => {
                haptic(6);
                const id = btn.dataset.dest;
                if (state.chatDestSel.has(id)) state.chatDestSel.delete(id);
                else state.chatDestSel.add(id);
                renderDestChipsChat();
            });
        });

        const n = state.chatDestSel.size;
        setTxt('chatDestLabel', n > 0
            ? `Para (${n}): ${Array.from(state.chatDestSel).map(nombreCortoPorId).join(', ')}`
            : 'Selecciona al menos 1 destinatario');
    }

    function renderQuickChipsChat() {
        const cont = $('chatQuickChips');
        if (!cont || cont.dataset.ready) return;
        cont.dataset.ready = '1';
        cont.innerHTML = CHIPS_ALERTA.map(t => `<button type="button" class="quick-chip" data-q="${esc(t)}">${esc(t)}</button>`).join('');
        cont.addEventListener('click', (e) => {
            const b = e.target.closest('[data-q]');
            if (!b) return;
            haptic(6);
            const inp = $('chatInput');
            if (inp) {
                inp.value = inp.value.trim() ? `${inp.value.trim()} ${b.dataset.q}` : b.dataset.q;
                inp.focus();
            }
        });
    }

    function renderHiloChatActivo() {
        const cont = $('chatThread');
        if (!cont || !state.chatContext || !state.perfil) return;
        const conv = state.conversaciones[state.chatContext.unidadKey];
        const msgs = conv?.mensajes
            ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0))
            : [];

        if (!msgs.length) {
            cont.innerHTML = `<div class="empty-state" style="border:none; background:transparent;">Envía un mensaje, un zumbido ⚡ o un guiño 🎬 al equipo.</div>`;
            return;
        }

        const miId = state.perfil.lepaId;
        const basePart = Array.isArray(conv?.meta?.participantes) ? conv.meta.participantes : [];
        cont.innerHTML = msgs.map(m => {
            const propio = m.de === miId;
            const leidoPor = m.leidoPor || {};
            const targets = (Array.isArray(m.destinatarios) && m.destinatarios.length ? m.destinatarios : basePart)
                .filter(id => id && id !== m.de);
            const rcpts = targets.length ? `<div class="chat-rcpts">${targets.map(pid => {
                const v = leidoPor[pid];
                const pr = obtenerPresencia(pid);
                const estTxt = v
                    ? `✓ Visto${v.hora ? ` ${esc(v.hora)}` : ''}`
                    : (pr.online ? 'Pend. (Activo)' : 'Pend. (Inactivo)');
                return `<span class="rcpt-pill ${v ? 'visto' : ''}">${esc(nombreCortoPorId(pid))}: ${estTxt}</span>`;
            }).join('')}</div>` : '';

            const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);
            const cuerpoHtml = fxHtml
                ? `<div class="chat-b-txt">${fxHtml}</div>`
                : `<div class="chat-b-txt">${esc(m.texto || '')}</div>`;

            return `<div class="chat-bubble-row ${propio ? 'propio' : 'externo'}">
                <div class="chat-bubble">
                    <div class="chat-b-head">
                        <strong>${esc(m.deNombre || nombreCompletoPorId(m.de))}</strong>
                        <span>${esc(m.hora || '')}</span>
                    </div>
                    ${cuerpoHtml}
                    ${rcpts}
                </div>
            </div>`;
        }).join('');

        requestAnimationFrame(() => { cont.scrollTop = cont.scrollHeight; });
    }

    function marcarLeidoHilo(uKey) {
        if (!uKey || !rtdb || !state.perfil) return;
        const miId = state.perfil.lepaId;
        const conv = state.conversaciones[uKey];
        const now = Date.now();
        const hora = horaAhora();
        const updates = {};

        if (conv?.mensajes) {
            Object.entries(conv.mensajes).forEach(([mId, msg]) => {
                if (msg && (!msg.leidoPor || !msg.leidoPor[miId])) {
                    updates[`conversaciones_unidad/${uKey}/mensajes/${mId}/leidoPor/${miId}`] = {
                        nombre: state.perfil.nombreLepa,
                        hora,
                        ts: now
                    };
                }
            });
        }
        state.mensajesLepa.forEach(lm => {
            if (lm && lm.para === miId && lm.estado === 'pendiente' && lm.unidadKey === uKey) {
                updates[`mensajes_lepa/${lm.id}/estado`] = 'atendido';
                updates[`mensajes_lepa/${lm.id}/atendidoTs`] = now;
                updates[`mensajes_lepa/${lm.id}/atendidoHora`] = hora;
                updates[`mensajes_lepa/${lm.id}/respuestaTexto`] = `Visto en LEPA (${state.perfil.nombreCorto})`;
            }
        });
        if (Object.keys(updates).length) rtdb.ref().update(updates).catch(() => {});
    }

    async function enviarPayloadChat({ texto, tipoFx = '', fxId = '' }) {
        if (!rtdb || !state.perfil || !state.chatContext) return false;
        const destinatarios = Array.from(state.chatDestSel);
        if (!destinatarios.length) {
            showToast('Selecciona al menos un destinatario');
            return false;
        }
        const textoLimpio = String(texto || '').trim();
        if (!textoLimpio) return false;

        const btn = $('btnChatSend');
        if (btn) btn.disabled = true;

        const ctx = state.chatContext;
        const uKey = ctx.unidadKey;
        const ahora = Date.now();
        const hora = horaAhora();
        const miId = state.perfil.lepaId;
        const participantesTodos = Array.from(new Set([miId, ...destinatarios]));
        const participantesNombres = destinatarios.map(nombreCortoPorId).join(', ');

        try {
            const msgId = rtdb.ref(`conversaciones_unidad/${uKey}/mensajes`).push().key;
            const updates = {};

            updates[`conversaciones_unidad/${uKey}/meta`] = {
                unidadKey: uKey,
                folio: ctx.folio || '',
                cliente: ctx.cliente || '',
                vehiculo: ctx.vehiculo || ctx.titulo || 'Chat',
                vehiculoCompleto: ctx.vehiculoCompleto || ctx.vehiculo || '',
                placas: ctx.placas || '',
                asesorId: miId,
                asesorNombre: state.perfil.nombreCorto,
                participantes: participantesTodos,
                ultimoTexto: textoLimpio,
                ultimoDe: miId,
                ultimoDeNombre: state.perfil.nombreLepa,
                ultimoTs: ahora,
                ultimaHora: hora
            };

            const msgObj = {
                id: msgId,
                de: miId,
                deNombre: state.perfil.nombreLepa,
                rol: 'asesor',
                texto: textoLimpio,
                ts: ahora,
                hora,
                esAlerta: tipoFx === 'zumbido',
                destinatarios,
                leidoPor: {
                    [miId]: { nombre: state.perfil.nombreLepa, hora, ts: ahora }
                }
            };
            if (tipoFx) msgObj.tipoFx = tipoFx;
            if (fxId) msgObj.fxId = fxId;
            updates[`conversaciones_unidad/${uKey}/mensajes/${msgId}`] = msgObj;

            destinatarios.forEach(destId => {
                const lepaKey = rtdb.ref('mensajes_lepa').push().key;
                const lepaPayload = {
                    id: lepaKey,
                    de: miId,
                    deNombre: state.perfil.nombreLepa,
                    para: destId,
                    paraNombre: nombreCompletoPorId(destId),
                    folio: ctx.folio || '',
                    vehiculo: ctx.vehiculoCompleto || ctx.vehiculo || '',
                    placas: ctx.placas || '',
                    cliente: ctx.cliente || '',
                    texto: textoLimpio,
                    esRespuestaDe: '',
                    unidadKey: uKey,
                    conversacionMsgId: msgId,
                    esGrupoUnidad: true,
                    alertaUrgente: tipoFx === 'zumbido',
                    tipoAlerta: tipoFx === 'zumbido' ? 'zumbido_messenger' : 'mensaje_lepa',
                    participantes: participantesTodos,
                    participantesNombres,
                    estado: 'pendiente',
                    ts: ahora,
                    hora,
                    atendidoTs: null,
                    respuestaTexto: ''
                };
                if (tipoFx) lepaPayload.tipoFx = tipoFx;
                if (fxId) lepaPayload.fxId = fxId;
                updates[`mensajes_lepa/${lepaKey}`] = lepaPayload;
            });

            await rtdb.ref().update(updates);
            haptic([10, 25, 10]);
            const prefijo = tipoFx === 'zumbido' ? '⚡ Zumbido enviado' : (tipoFx === 'guino' ? '🎬 Guiño enviado' : (tipoFx === 'sticker' ? '✨ Sticker enviado' : 'Mensaje enviado'));
            showToast(`${prefijo} a: ${participantesNombres}`);
            return true;
        } catch (err) {
            console.error('Error enviando mensaje:', err);
            showToast('Error al enviar mensaje');
            return false;
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function enviarMensajeChat(e) {
        if (e) e.preventDefault();
        detenerVoz();
        const inp = $('chatInput');
        const texto = (inp?.value || '').trim();
        if (!texto) { showToast('Escribe o dicta tu mensaje'); inp?.focus(); return; }
        const ok = await enviarPayloadChat({ texto });
        if (ok && inp) inp.value = '';
    }

    function detenerVoz() {
        if (state.vozRec) {
            try { state.vozRec.stop(); } catch (_) { /* noop */ }
            state.vozRec = null;
        }
        $('btnChatMic')?.classList.remove('recording');
    }

    function toggleVoz() {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) return showToast('Dictado no disponible en este navegador');
        if (state.vozRec) return detenerVoz();

        const inp = $('chatInput');
        const rec = new SpeechRec();
        rec.lang = 'es-MX';
        rec.continuous = false;
        rec.interimResults = true;
        const base = (inp?.value || '').trim();
        state.vozRec = rec;
        $('btnChatMic')?.classList.add('recording');
        haptic(12);
        showToast('Escuchando… habla ahora');

        rec.onresult = (ev) => {
            let t = '';
            for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
            if (inp) inp.value = base ? `${base} ${t.trim()}` : t.trim();
        };
        rec.onerror = () => detenerVoz();
        rec.onend = () => detenerVoz();
        try { rec.start(); } catch (_) { detenerVoz(); }
    }
    // #endregion

    // #region 10. NAVEGACIÓN Y ARRANQUE
    const TITULOS_VISTA = { avance: 'Mi Avance', citas: 'Citas', ordenes: 'Órdenes', precios: 'Precios' };

    function cambiarVista(v) {
        if (!TITULOS_VISTA[v]) return;
        haptic(8);
        state.vista = v;
        setTxt('headerTitle', TITULOS_VISTA[v]);
        document.querySelectorAll('.a-view').forEach(s => s.classList.toggle('activa', s.id === `view-${v}`));
        document.querySelectorAll('.a-nav .nav-item').forEach(b => b.classList.toggle('activa', b.dataset.nav === v));
        if (v === 'avance') renderAvance();
        else if (v === 'citas') renderCitas();
        else if (v === 'ordenes') renderOrdenes();
        else if (v === 'precios') inicializarCatalogoPrecios();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function renderTodo() {
        renderAvance();
        renderCitas();
        renderOrdenes();
        actualizarEstadoLepa();
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        state.deferredInstallPrompt = e;
        $('btnNativeInstall')?.classList.remove('oculto');
    });

    document.addEventListener('DOMContentLoaded', () => {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }

        const params = new URLSearchParams(window.location.search);
        const uParam = (params.get('u') || '').toLowerCase().trim();
        if (PERFILES[uParam]) seleccionarPerfilPin(uParam);

        // Selector perfil + PIN
        document.querySelectorAll('#perfilPicker .perfil-btn').forEach(btn => {
            btn.addEventListener('click', () => { haptic(8); seleccionarPerfilPin(btn.dataset.perfil); });
        });
        document.querySelectorAll('.pin-key[data-digit]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (state.pinIngresado.length >= 4) return;
                haptic(8);
                setTxt('pinError', '');
                state.pinIngresado += btn.dataset.digit;
                actualizarDotsPin();
                if (state.pinIngresado.length === 4) setTimeout(validarPin, 110);
            });
        });
        $('btnPinClear')?.addEventListener('click', () => { state.pinIngresado = ''; setTxt('pinError', ''); actualizarDotsPin(); });
        $('btnPinBack')?.addEventListener('click', () => { state.pinIngresado = state.pinIngresado.slice(0, -1); actualizarDotsPin(); });

        // Guía de instalación Android / iOS
        $('btnInstallPin')?.addEventListener('click', abrirGuiaInstalacion);
        $('btnInstallBannerOpen')?.addEventListener('click', abrirGuiaInstalacion);
        $('btnOpenInstallMenu')?.addEventListener('click', abrirGuiaInstalacion);
        $('btnInstallBannerClose')?.addEventListener('click', () => {
            sessionStorage.setItem(INSTALL_DISMISS_KEY, '1');
            $('installBanner')?.classList.add('oculto');
        });
        $('btnCloseInstallSheet')?.addEventListener('click', () => $('installSheetBackdrop')?.classList.add('oculto'));
        $('installSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('installSheetBackdrop')) $('installSheetBackdrop').classList.add('oculto'); });
        document.querySelectorAll('#installOsTabs .seg-btn').forEach(b => {
            b.addEventListener('click', () => { haptic(6); cambiarTabInstallOs(b.dataset.os); });
        });
        $('btnNativeInstall')?.addEventListener('click', async () => {
            if (!state.deferredInstallPrompt) return;
            state.deferredInstallPrompt.prompt();
            await state.deferredInstallPrompt.userChoice.catch(() => {});
            state.deferredInstallPrompt = null;
            $('btnNativeInstall')?.classList.add('oculto');
            $('installSheetBackdrop')?.classList.add('oculto');
        });

        // Navegación principal (4 pestañas)
        document.querySelectorAll('.a-nav .nav-item').forEach(b => {
            b.addEventListener('click', () => cambiarVista(b.dataset.nav));
        });
        $('cardGoCitasHoy')?.addEventListener('click', () => {
            state.citasPeriodo = 'hoy';
            document.querySelectorAll('#citasPeriodoGrid .prep-card-btn').forEach(x => x.classList.toggle('activa', x.dataset.periodo === 'hoy'));
            cambiarVista('citas');
        });
        $('cardGoOrdenes')?.addEventListener('click', () => cambiarVista('ordenes'));
        $('cardGoPrecios')?.addEventListener('click', () => cambiarVista('precios'));
        $('avBannerPend')?.addEventListener('click', abrirPanelLepa);

        // Citas: solo Hoy y Próximo día laboral + buscador
        document.querySelectorAll('#citasPeriodoGrid .prep-card-btn').forEach(b => {
            b.addEventListener('click', () => {
                haptic(8);
                state.citasPeriodo = b.dataset.periodo;
                document.querySelectorAll('#citasPeriodoGrid .prep-card-btn').forEach(x => x.classList.toggle('activa', x === b));
                renderCitas();
            });
        });
        $('citasBuscar')?.addEventListener('input', (e) => {
            $('btnCitasBuscarClear')?.classList.toggle('oculto', !e.target.value);
            renderCitas();
        });
        $('btnCitasBuscarClear')?.addEventListener('click', () => {
            const inp = $('citasBuscar');
            if (inp) { inp.value = ''; inp.focus(); }
            $('btnCitasBuscarClear')?.classList.add('oculto');
            renderCitas();
        });

        // Órdenes: 4 botones rectos (Todas, Sin nota, Normales, Aseg / Sem) + buscador
        document.querySelectorAll('#ordenesFilterStrip .ord-seg-btn').forEach(b => {
            b.addEventListener('click', () => {
                haptic(8);
                state.ordenesFiltro = b.dataset.ordf || 'todas';
                document.querySelectorAll('#ordenesFilterStrip .ord-seg-btn').forEach(x => x.classList.toggle('activa', x === b));
                renderOrdenes();
            });
        });
        $('ordenesBuscar')?.addEventListener('input', (e) => {
            $('btnOrdenesBuscarClear')?.classList.toggle('oculto', !e.target.value);
            renderOrdenes();
        });
        $('btnOrdenesBuscarClear')?.addEventListener('click', () => {
            const inp = $('ordenesBuscar');
            if (inp) { inp.value = ''; inp.focus(); }
            $('btnOrdenesBuscarClear')?.classList.add('oculto');
            renderOrdenes();
        });

        // LEPA flotante y Sheets
        $('btnLepaFab')?.addEventListener('click', abrirPanelLepa);
        $('btnCloseLepaSheet')?.addEventListener('click', () => $('lepaSheetBackdrop')?.classList.add('oculto'));
        $('lepaSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('lepaSheetBackdrop')) $('lepaSheetBackdrop').classList.add('oculto'); });

        const cerrarDetalle = () => {
            detenerVozOrden();
            if (state.ordenDetalleId) {
                const ta = $('ordObsTextarea');
                const val = (ta?.value || '').trim();
                if (ta && val !== state.ordenObsInicial) {
                    const ordObj = obtenerOrdenPorId(state.ordenDetalleId);
                    if (ordObj) guardarComentarioOrden(ordObj, val, { silencioso: true });
                }
            }
            state.citaDetalleKey = '';
            state.ordenDetalleId = '';
            $('detailSheetBackdrop')?.classList.add('oculto');
        };
        $('btnCloseDetail')?.addEventListener('click', cerrarDetalle);
        $('detailSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('detailSheetBackdrop')) cerrarDetalle(); });

        $('btnCloseChat')?.addEventListener('click', cerrarChat);
        $('chatSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('chatSheetBackdrop')) cerrarChat(); });
        $('chatForm')?.addEventListener('submit', enviarMensajeChat);
        $('btnChatMic')?.addEventListener('click', toggleVoz);

        $('btnOpenPerfilSheet')?.addEventListener('click', () => $('perfilSheetBackdrop')?.classList.remove('oculto'));
        $('btnClosePerfilSheet')?.addEventListener('click', () => $('perfilSheetBackdrop')?.classList.add('oculto'));
        $('perfilSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('perfilSheetBackdrop')) $('perfilSheetBackdrop').classList.add('oculto'); });
        $('btnCambiarAsesor')?.addEventListener('click', cerrarSesionAsesor);

        $('aPushBanner')?.addEventListener('click', (e) => {
            const uKey = e.currentTarget.dataset.unidadKey;
            e.currentTarget.classList.remove('visible');
            if (uKey && state.conversaciones[uKey]?.meta && state.perfil) {
                const m = state.conversaciones[uKey].meta;
                const otros = (m.participantes || []).filter(p => p !== state.perfil.lepaId);
                abrirChatContexto({
                    unidadKey: uKey,
                    titulo: `${m.vehiculo || 'Alerta'}${m.placas ? ` · ${m.placas}` : ''}`,
                    sub: [m.cliente, otros.map(nombreCortoPorId).join(', ')].filter(Boolean).join(' · '),
                    folio: m.folio || '',
                    cliente: m.cliente || '',
                    vehiculo: m.vehiculo || '',
                    placas: m.placas || '',
                    destDefault: otros.length ? otros : ['taller:jefe']
                });
            } else {
                abrirPanelLepa();
            }
        });

        const saved = localStorage.getItem(SESSION_KEY);
        if (saved && PERFILES[saved] && (!uParam || uParam === saved)) {
            iniciarSesionAsesor(PERFILES[saved]);
        }
    });
    // #endregion
})();
