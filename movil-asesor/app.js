(() => {
    'use strict';

    // #region 1. CONFIGURACIÓN FIREBASE Y PERFILES DE ASESORES
    const CONFIG_PYTHON = {
        apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
        authDomain: "tablero-pruebas.firebaseapp.com",
        databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
        projectId: "tablero-pruebas",
        storageBucket: "tablero-pruebas.firebasestorage.app",
        messagingSenderId: "900913447132",
        appId: "1:900913447132:web:fd3b5cc73af4263d69b419"
    };

    // PIN personal por asesor (fácil de ajustar aquí si desean cambiarlo)
    const PERFILES = {
        jared: {
            key: 'jared',
            lepaId: 'asesor:jared',
            nombreCorto: 'Luis Jared',
            nombreLepa: 'Luis Jared · Asesor',
            matchToken: 'JARED',
            pin: '1010'
        },
        eugenia: {
            key: 'eugenia',
            lepaId: 'asesor:eugenia',
            nombreCorto: 'Eugenia Narcia',
            nombreLepa: 'Eugenia Narcia · Asesora',
            matchToken: 'EUGENIA',
            pin: '2020'
        }
    };

    const SESSION_KEY = 'asesor_hyundai_movil_session_v1';

    const DESTINATARIOS = [
        { id: 'taller:jefe',      corto: 'Jefe Taller', nombre: 'Jefe de Taller · Asesor Técnico', grupo: 'Taller',      desc: 'Estatus general, tiempos y prioridades' },
        { id: 'taller:daniel',    corto: 'Daniel',      nombre: 'Daniel · Técnico',                grupo: 'Taller',      desc: 'Consulta directa en bahía' },
        { id: 'taller:jorge',     corto: 'Jorge',       nombre: 'Jorge · Técnico',                 grupo: 'Taller',      desc: 'Consulta directa en bahía' },
        { id: 'taller:luis',      corto: 'Luis',        nombre: 'Luis · Técnico',                  grupo: 'Taller',      desc: 'Consulta directa en bahía' },
        { id: 'refacciones:area', corto: 'Refacciones', nombre: 'Refacciones',                     grupo: 'Almacén',     desc: 'Existencia, precios, backorder y Prepiking' },
        { id: 'citas:control',    corto: 'Citas',       nombre: 'Control de Citas · CRM',          grupo: 'Citas',       desc: 'Reagendar, confirmar cliente o historial' },
        { id: 'garantias:area',   corto: 'Garantías',   nombre: 'Yulisa · Garantías',              grupo: 'Garantías',   desc: 'Pólizas, campañas y autorizaciones' },
        { id: 'siniestros:area',  corto: 'Siniestros',  nombre: 'Williams · Siniestros / HyP',     grupo: 'Siniestros',  desc: 'Valuaciones y entregas HyP' },
        { id: 'admin:main',       corto: 'Gerencia',    nombre: 'Erick · Gerencia KPI',            grupo: 'Gerencia',    desc: 'Escalaciones o autorizaciones gerenciales' }
    ];

    const CHIPS_ASESOR = [
        '¿Cómo vamos con esta unidad? Cliente pregunta hora de entrega.',
        '¿Tienen existencia de refacción para esta unidad?',
        'Cliente autorizó adicional, adelante.',
        'Cliente NO autorizó adicional.',
        '¿Aplica garantía o campaña para este VIN?',
        'Unidad con prioridad (cliente esperando).'
    ];

    const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const FESTIVOS_FIJOS = new Set(['25/12', '01/01']);
    const KM_CATS = ['10', '20', '30', '40', '50', '60', '70', '80', '90', '100 o más'];

    const fmtMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
    // #endregion

    // #region 2. ESTADO GLOBAL Y UTILIDADES
    const state = {
        perfil: null,
        perfilPinSel: 'jared',
        pinIngresado: '',
        mes: String(new Date().getMonth() + 1).padStart(2, '0'),
        anio: String(new Date().getFullYear()),
        vista: 'avance',
        citasScope: 'mias',       // 'mias' | 'todas'
        citasPeriodo: 'hoy',      // 'hoy' | 'proximo' | 'mes' | 'noshow'
        citasEstado: 'all',       // 'all' | 'ok_ref' | 'rech_ref' | 'asist' | 'pend'
        msgTab: 'bandeja',        // 'bandeja' | 'preguntar'
        asesoresLive: null,
        snapshotMes: null,
        citasRaw: {},
        mensajesLepa: [],
        conversaciones: {},
        chatContext: null,
        chatDestSel: new Set(),
        vozRec: null,
        cargaInicialChatLista: false,
        vistosIds: new Set(),
        fbIniciado: false
    };

    let rtdb = null;
    let fsDb = null;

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

    function esMesActual() {
        const h = new Date();
        return state.mes === String(h.getMonth() + 1).padStart(2, '0') && state.anio === String(h.getFullYear());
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

    function normAsesor(raw) {
        const u = String(raw || '').toUpperCase();
        if (u.includes('JARED')) return 'Luis Jared';
        if (u.includes('EUGENIA')) return 'Eugenia Narcia';
        return String(raw || '').trim() || 'Sin asignar';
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
        if (c.asistio === true || c.llego === true || Boolean(c.hora_llegada)) return true;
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

    function calcularRitmoIdealMes() {
        const mesIdx = parseInt(state.mes, 10) - 1;
        const anioNum = parseInt(state.anio, 10);
        const totalDiasMes = new Date(anioNum, mesIdx + 1, 0).getDate();
        let habilesTot = 0, habilesTrans = 0;
        const hoy = new Date();
        const esFuturo = anioNum > hoy.getFullYear() || (anioNum === hoy.getFullYear() && mesIdx > hoy.getMonth());
        const esPasado = anioNum < hoy.getFullYear() || (anioNum === hoy.getFullYear() && mesIdx < hoy.getMonth());

        for (let d = 1; d <= totalDiasMes; d++) {
            if (new Date(anioNum, mesIdx, d).getDay() !== 0) {
                habilesTot++;
                if (esPasado || (!esFuturo && d <= hoy.getDate())) habilesTrans++;
            }
        }
        return habilesTot > 0 ? (habilesTrans / habilesTot) * 100 : 0;
    }
    // #endregion

    // #region 3. AUTENTICACIÓN PERFIL + PIN
    function actualizarDotsPin() {
        const dots = document.querySelectorAll('#pinDots span');
        dots.forEach((sp, i) => sp.classList.toggle('filled', i < state.pinIngresado.length));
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

    function iniciarSesionAsesor(perfil) {
        state.perfil = perfil;
        $('pinGate')?.classList.add('oculto');
        $('appShell')?.classList.remove('oculto');
        setTxt('headerAsesorNombre', perfil.nombreCorto);
        setTxt('perfilSheetNombre', perfil.nombreCorto);
        actualizarEtiquetaPeriodo();
        iniciarFirebase();
        renderTodo();
    }

    function cerrarSesionAsesor() {
        localStorage.removeItem(SESSION_KEY);
        $('perfilSheetBackdrop')?.classList.add('oculto');
        state.perfil = null;
        state.pinIngresado = '';
        actualizarDotsPin();
        $('appShell')?.classList.add('oculto');
        $('pinGate')?.classList.remove('oculto');
    }
    // #endregion

    // #region 4. FIREBASE EN VIVO (SOLO TABLERO-PRUEBAS)
    function iniciarFirebase() {
        if (state.fbIniciado || typeof firebase === 'undefined') return;
        state.fbIniciado = true;

        const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG_PYTHON);
        rtdb = app.database();
        fsDb = app.firestore();

        // 1. Avance del mes actual (comisiones_app: solo leemos ventas/objetivo, KPIs y servicios; NUNCA mostramos comisiones $)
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
            if (esMesActual()) renderAvance();
        }, (err) => console.error('Error comisiones_app:', err));

        // 2. Citas diarias (Prepiking en vivo)
        rtdb.ref('citas_diarias').on('value', (snap) => {
            state.citasRaw = snap.val() || {};
            renderAvance();
            renderCitas();
        }, (err) => console.error('Error citas_diarias:', err));

        // 3. Mensajes LEPA (últimos 60)
        rtdb.ref('mensajes_lepa').limitToLast(60).on('value', (snap) => {
            const raw = snap.val() || {};
            const lista = Object.entries(raw).map(([k, v]) => (v ? { ...v, id: v.id || k } : null)).filter(Boolean);
            const prevIds = new Set(state.mensajesLepa.map(m => m.id));
            state.mensajesLepa = lista;

            if (state.perfil && state.cargaInicialChatLista) {
                lista.forEach(m => {
                    if (m.para === state.perfil.lepaId && m.estado === 'pendiente' && !prevIds.has(m.id) && !state.vistosIds.has(m.id)) {
                        state.vistosIds.add(m.id);
                        mostrarPushBanner({
                            titulo: `${m.deNombre || 'Equipo'} te escribió`,
                            sub: [m.vehiculo, m.placas, m.cliente].filter(Boolean).join(' · ') || 'Mensaje LEPA',
                            texto: m.texto || '',
                            unidadKey: m.unidadKey || ''
                        });
                    }
                });
            }
            actualizarBadgesMensajes();
            renderMensajes();
        }, (err) => console.error('Error mensajes_lepa:', err));

        // 4. Conversaciones por unidad (últimas 50)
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
                            const abiertoEste = state.chatContext?.unidadKey === uKey && !$('chatSheetBackdrop')?.classList.contains('oculto');
                            if (abiertoEste) {
                                marcarLeidoHilo(uKey);
                            } else {
                                mostrarPushBanner({
                                    titulo: `${msg.deNombre || 'Equipo'} respondió`,
                                    sub: [meta.vehiculo, meta.placas, meta.cliente].filter(Boolean).join(' · ') || 'Conversación',
                                    texto: msg.texto || '',
                                    unidadKey: uKey
                                });
                            }
                        }
                    });
                });
            } else {
                Object.values(next).forEach(conv => {
                    Object.keys(conv?.mensajes || {}).forEach(mId => state.vistosIds.add(mId));
                });
                state.cargaInicialChatLista = true;
            }

            actualizarBadgesMensajes();
            if (!$('chatSheetBackdrop')?.classList.contains('oculto') && state.chatContext?.unidadKey) {
                renderHiloChatActivo();
            }
            if (state.vista === 'citas') renderCitas();
            if (state.vista === 'mensajes') renderMensajes();
        }, (err) => console.error('Error conversaciones_unidad:', err));

        cargarSnapshotSiHistorico();
    }

    function cargarSnapshotSiHistorico() {
        if (!fsDb) return;
        if (esMesActual()) {
            state.snapshotMes = null;
            renderAvance();
            return;
        }
        const clave = `${state.anio}_${state.mes}`;
        fsDb.collection('historico_mensual').doc(clave).get().then(doc => {
            state.snapshotMes = doc.exists ? (doc.data()?.asesores || null) : null;
            renderAvance();
        }).catch(() => {
            state.snapshotMes = null;
            renderAvance();
        });
    }
    // #endregion

    // #region 5. VISTA 1: MI AVANCE (SOLO DEL ASESOR ACTIVO, SIN COMISIONES $)
    function buscarClaveAsesor(obj) {
        if (!obj || !state.perfil) return null;
        const tok = state.perfil.matchToken;
        return Object.keys(obj).find(k => String(k).toUpperCase().includes(tok)) || null;
    }

    function renderAvance() {
        if (!state.perfil) return;
        const src = esMesActual() ? (state.asesoresLive || {}) : (state.snapshotMes || {});
        const caratula = src.caratula || {};
        const kpiConfig = src.kpi_config || {};
        const kpiData = src.kpi_data || {};
        const servicios = src.servicios || {};
        const historial = src.historial || {};

        // 1. Mi Venta vs Objetivo (NUNCA mostramos comisión $)
        const keyCar = buscarClaveAsesor(caratula);
        const miCar = keyCar ? caratula[keyCar] : {};
        const objetivo = parseNum(miCar?.objetivo);
        const venta = parseNum(miCar?.venta);
        const faltante = Math.max(0, objetivo - venta);
        const alcance = objetivo > 0 ? (venta / objetivo) * 100 : 0;
        const idealPct = calcularRitmoIdealMes();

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
        setTxt('avFechaSyncTxt', ultFecha ? `Act: ${ultFecha}` : (esMesActual() ? 'En vivo' : `Mes ${state.mes}/${state.anio}`));

        // 2. Mis Citas de Hoy (resumen)
        const hoyInt = dateToInt(hoyDate());
        const anioNum = parseInt(state.anio, 10);
        const misHoy = Object.values(state.citasRaw || {}).filter(c => {
            if (!c || !c.Fecha) return false;
            const d = parseFecha(c.Fecha, anioNum);
            return dateToInt(d) === hoyInt && esDeMiAsesor(c.Asesor || c.asesor);
        });
        const recHoy = misHoy.filter(esRecibidoCita).length;
        const nsHoy = misHoy.filter(esNoShow).length;
        const pendHoy = Math.max(0, misHoy.length - recHoy - nsHoy);
        setTxt('avCitasHoyNum', String(misHoy.length));
        setTxt('avCitasHoySub', `Rec: ${recHoy} · Pend: ${pendHoy}${nsHoy ? ` · NS:${nsHoy}` : ''}`);

        // 3. Mis KPIs de Refacciones
        const keyKpi = buscarClaveAsesor(kpiData);
        const misKpis = keyKpi ? (kpiData[keyKpi] || {}) : {};
        const conceptos = Object.entries(kpiConfig);
        const kpiCont = $('avKpiRefList');
        let sumUds = 0;

        if (kpiCont) {
            if (!conceptos.length) {
                kpiCont.innerHTML = `<div class="empty-state">Sin KPIs de refacciones configurados en este periodo.</div>`;
            } else {
                // La meta de agencia se divide entre los 2 asesores como referencia individual clara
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
                            <span>${metaInd > 0 ? `Ref. individual (${pct.toFixed(0)}%)` : 'Sin meta asignada'}</span>
                            <span>${metaEq > 0 ? `Meta agencia: ${metaEq}` : ''}</span>
                        </div>
                        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Math.max(0, pct))}%"></div></div>
                    </div>`;
                }).join('');
            }
        }
        setTxt('avKpiTotalPill', `${sumUds} uds`);

        // 4. Mis Servicios por Kilometraje (10k a 100k+)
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

    // #region 6. VISTA 2: CITAS / PREPIKING
    function renderCitas() {
        if (!state.perfil) return;
        const hoy = hoyDate();
        const hoyInt = dateToInt(hoy);
        const prox = obtenerProximoDiaHabil();
        const proxInt = dateToInt(prox);
        const mesNum = parseInt(state.mes, 10);
        const anioNum = parseInt(state.anio, 10);

        setTxt('lblCitasProx', `${DIAS_SEM[prox.getDay()]} ${String(prox.getDate()).padStart(2, '0')}/${String(prox.getMonth() + 1).padStart(2, '0')}`);

        const base = Object.entries(state.citasRaw || {}).map(([k, c]) => {
            if (!c || !c.Fecha) return null;
            if (state.citasScope === 'mias' && !esDeMiAsesor(c.Asesor || c.asesor)) return null;
            const d = parseFecha(c.Fecha, anioNum);
            if (!d) return null;
            return {
                key: k,
                ...c,
                _d: d,
                _fInt: dateToInt(d),
                _ref: obtenerEstadoRef(c),
                _rec: esRecibidoCita(c),
                _ns: esNoShow(c)
            };
        }).filter(Boolean);

        const arrHoy = base.filter(c => c._fInt === hoyInt);
        const arrProx = base.filter(c => c._fInt === proxInt);
        const arrMes = base.filter(c => (c._d.getMonth() + 1) === mesNum && c._d.getFullYear() === anioNum);
        const arrNs = arrMes.filter(c => c._ns);

        setTxt('cntCitasHoy', String(arrHoy.length));
        setTxt('cntCitasProx', String(arrProx.length));
        setTxt('cntCitasMes', String(arrMes.length));
        setTxt('cntCitasNs', String(arrNs.length));

        let lista = state.citasPeriodo === 'hoy' ? arrHoy
            : (state.citasPeriodo === 'proximo' ? arrProx
            : (state.citasPeriodo === 'noshow' ? arrNs : arrMes));

        if (state.citasEstado === 'ok_ref') lista = lista.filter(c => c._ref === 'ok');
        else if (state.citasEstado === 'rech_ref') lista = lista.filter(c => c._ref === 'rechazada');
        else if (state.citasEstado === 'asist') lista = lista.filter(c => c._rec);
        else if (state.citasEstado === 'pend') lista = lista.filter(c => !c._rec && !c._ns);

        const q = ($('citasBuscar')?.value || '').trim().toLowerCase();
        if (q) {
            lista = lista.filter(c => `${c.Cliente || ''} ${c.Vehiculo || ''} ${c.Placas || ''} ${c.Folio || ''} ${c.Servicio || ''}`.toLowerCase().includes(q));
        }

        lista = [...lista].sort((a, b) => {
            if (state.citasPeriodo === 'mes' || state.citasPeriodo === 'noshow') {
                if (b._fInt !== a._fInt) return b._fInt - a._fInt;
            }
            return horaAMinutos(a.Hora) - horaAMinutos(b.Hora);
        });

        const cont = $('citasLista');
        if (!cont) return;
        if (!lista.length) {
            cont.innerHTML = `<div class="empty-state">No hay citas en este filtro.</div>`;
            return;
        }

        cont.innerHTML = lista.slice(0, 80).map((c, idx) => {
            const sev = c._ns ? 'sev-err' : (c._ref === 'rechazada' ? 'sev-err' : (c._rec ? 'sev-ok' : ''));
            const estAsist = c._ns
                ? `<span class="mini-tag err">NO SHOW</span>`
                : (c._rec ? `<span class="mini-tag ok">ASISTIÓ</span>` : `<span class="mini-tag info">${esc(c.Hora || 'PEND.')}</span>`);
            const estRef = c._ref === 'ok'
                ? `<span class="mini-tag ok">Ref. OK</span>`
                : (c._ref === 'rechazada' ? `<span class="mini-tag err">Ref. Rechazada</span>` : `<span class="mini-tag warn">Ref. Pend.</span>`);
            const tecTag = c.tecnico ? `<span class="mini-tag">${esc(String(c.tecnico).split('·')[0].trim())}</span>` : '';
            const fechaTag = (state.citasPeriodo === 'mes' || state.citasPeriodo === 'noshow')
                ? `<span class="mini-tag">${esc(c.Fecha)}</span>` : '';

            const uKey = construirUnidadKey(c);
            const st = obtenerConteoHilo(uKey);
            const chatDot = st.noLeidos > 0
                ? `<span class="mini-dot">${st.noLeidos > 9 ? '9+' : st.noLeidos}</span>` : '';

            return `<div class="cita-row ${sev}" data-cita-idx="${idx}">
                <div class="cita-main">
                    <div class="cita-top">
                        <span class="cita-cli">${esc(c.Cliente || 'Cliente')}</span>
                    </div>
                    <div class="cita-sub">${esc(modeloCorto(c.Vehiculo))} · ${esc(c.Placas || 'S/P')}${state.citasScope === 'todas' ? ` · ${esc(normAsesor(c.Asesor))}` : ''}</div>
                    <div class="cita-badges">${fechaTag}${estAsist}${estRef}${tecTag}</div>
                </div>
                <button type="button" class="cita-chat-btn ${st.noLeidos > 0 ? 'has-new' : ''}" data-cita-chat="${idx}" title="Preguntar por esta unidad" aria-label="Preguntar por esta unidad">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                    ${chatDot}
                </button>
            </div>`;
        }).join('');

        cont.querySelectorAll('[data-cita-chat]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const c = lista[parseInt(btn.dataset.citaChat, 10)];
                if (c) abrirChatUnidad(c);
            });
        });
        cont.querySelectorAll('[data-cita-idx]').forEach(row => {
            row.addEventListener('click', () => {
                const c = lista[parseInt(row.dataset.citaIdx, 10)];
                if (c) abrirDetalleCita(c);
            });
        });
    }

    function abrirDetalleCita(c) {
        haptic(8);
        setTxt('detailTitle', c.Cliente || 'Cita');
        setTxt('detailSub', `${c.Fecha || ''} ${c.Hora || ''} · Folio #${c.Folio || c.key}`);

        const refTxt = c._ref === 'ok' ? 'Confirmadas / Listas' : (c._ref === 'rechazada' ? 'Rechazadas / Faltante' : 'Pendiente de validar');
        const tallerTxt = c.tecnico
            ? `${c.tecnico}${c.estado_taller ? ` (${c.estado_taller})` : ''}`
            : (c._rec ? 'Recibido · Sin asignar a bahía' : 'Aún no ingresa');

        const body = $('detailBody');
        if (body) {
            body.innerHTML = `
                <div class="detail-grid">
                    <div class="detail-cell"><span>Vehículo</span><strong>${esc(c.Vehiculo || '—')}</strong></div>
                    <div class="detail-cell"><span>Placas / VIN</span><strong>${esc(c.Placas || 'S/P')}${c.VIN || c.Serie ? ` · ${esc(c.VIN || c.Serie)}` : ''}</strong></div>
                    <div class="detail-cell"><span>Asesor</span><strong>${esc(normAsesor(c.Asesor))}</strong></div>
                    <div class="detail-cell"><span>Refacciones</span><strong>${esc(refTxt)}</strong></div>
                    <div class="detail-cell" style="grid-column:span 2;"><span>Taller / Técnico</span><strong>${esc(tallerTxt)}</strong></div>
                </div>
                <div class="detail-block">
                    <span>Servicio Solicitado</span>
                    <p>${esc(c.Servicio || 'Sin descripción registrada.')}</p>
                </div>
                ${(c.motivo || c.comentarios || c.observaciones || c.comentario_refacciones) ? `
                <div class="detail-block">
                    <span>Observaciones / Motivo</span>
                    <p>${esc(c.comentario_refacciones || c.motivo || c.comentarios || c.observaciones)}</p>
                </div>` : ''}
                <button type="button" class="btn-primary" id="btnDetailPreguntar" style="width:100%; height:44px;">Preguntar por esta unidad</button>
            `;
            $('btnDetailPreguntar')?.addEventListener('click', () => {
                $('detailSheetBackdrop')?.classList.add('oculto');
                abrirChatUnidad(c);
            });
        }
        $('detailSheetBackdrop')?.classList.remove('oculto');
    }
    // #endregion

    // #region 7. VISTA 3: MENSAJERÍA Y CHAT EN VIVO (TODAS LAS ÁREAS)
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

    function actualizarBadgesMensajes() {
        if (!state.perfil) return;
        const miId = state.perfil.lepaId;
        const pendLepa = obtenerMisAlertasLepa().filter(m => m.estado === 'pendiente');
        const noLeidosHilos = Object.entries(state.conversaciones || {}).reduce((acc, [uKey, conv]) => {
            const part = conv?.meta?.participantes || [];
            if (!part.includes(miId)) return acc;
            return acc + obtenerConteoHilo(uKey).noLeidos;
        }, 0);

        const total = Math.max(pendLepa.length, noLeidosHilos);
        const txt = total > 9 ? '9+' : String(total);
        ['hdrMsgBadge', 'navMsgBadge'].forEach(id => {
            const el = $(id);
            if (!el) return;
            el.textContent = txt;
            el.classList.toggle('oculto', total === 0);
        });
        setTxt('avMsgPendNum', String(total));

        const banner = $('avBannerPend');
        if (banner) {
            banner.classList.toggle('oculto', pendLepa.length === 0);
            if (pendLepa.length > 0) {
                setTxt('avBannerTit', `${pendLepa.length} aviso(s) sin confirmar`);
                setTxt('avBannerSub', `${pendLepa[0].deNombre || 'Equipo'}: ${pendLepa[0].texto || ''}`);
            }
        }
    }

    function mostrarPushBanner({ titulo, sub, texto, unidadKey }) {
        const b = $('aPushBanner');
        if (!b) return;
        setTxt('aPushTitle', titulo);
        setTxt('aPushSub', sub);
        setTxt('aPushText', texto);
        b.dataset.unidadKey = unidadKey || '';
        b.classList.add('visible');
        chimeSuave();
        haptic([16, 35, 16]);
        clearTimeout(b._t);
        b._t = setTimeout(() => b.classList.remove('visible'), 5200);
    }

    function renderAreasDirectas() {
        const grid = $('areasDirectasGrid');
        if (!grid || grid.dataset.ready) return;
        grid.dataset.ready = '1';
        grid.innerHTML = DESTINATARIOS.map(d => `
            <button type="button" class="area-card" data-area-id="${d.id}">
                <span class="area-tag">${esc(d.grupo)}</span>
                <strong>${esc(d.corto)}</strong>
                <small>${esc(d.desc)}</small>
            </button>
        `).join('');

        grid.querySelectorAll('[data-area-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                const areaId = btn.dataset.areaId;
                const info = DESTINATARIOS.find(x => x.id === areaId);
                if (!info || !state.perfil) return;
                const uKey = `DIR_${state.perfil.key.toUpperCase()}_${sanitizarKey(areaId)}`;
                abrirChatContexto({
                    unidadKey: uKey,
                    titulo: `Consulta · ${info.corto}`,
                    sub: info.nombre,
                    folio: '',
                    cliente: 'Consulta directa',
                    vehiculo: info.corto,
                    placas: '',
                    destDefault: areaId.startsWith('taller:') && areaId !== 'taller:jefe' ? [areaId, 'taller:jefe'] : [areaId]
                });
            });
        });
    }

    function renderMensajes() {
        if (!state.perfil) return;
        renderAreasDirectas();

        // 1. Alertas LEPA pendientes para este asesor
        const alertasWrap = $('msgAlertasWrap');
        const alertas = obtenerMisAlertasLepa().filter(m => m.estado === 'pendiente').slice(0, 12);
        if (alertasWrap) {
            alertasWrap.innerHTML = alertas.length ? alertas.map(m => `
                <div class="lepa-inbox-item pendiente">
                    <div class="lepa-inbox-head">
                        <span>${esc(m.deNombre || 'Equipo')}</span>
                        <span class="status-pill err">${esc(m.hora || '')}</span>
                    </div>
                    <div class="lepa-inbox-sub">${esc([m.vehiculo, m.placas, m.cliente, m.folio ? `Folio #${m.folio}` : ''].filter(Boolean).join(' · '))}</div>
                    <div class="lepa-inbox-txt">${esc(m.texto || '')}</div>
                    <div class="lepa-inbox-actions">
                        <button type="button" class="btn-secondary" data-resp-msg="${esc(m.id)}">Responder</button>
                        <button type="button" class="btn-primary" data-ok-msg="${esc(m.id)}">✓ Enterado</button>
                    </div>
                </div>
            `).join('') : '';

            alertasWrap.querySelectorAll('[data-ok-msg]').forEach(btn => {
                btn.addEventListener('click', () => marcarAlertaLepaEnterado(btn.dataset.okMsg));
            });
            alertasWrap.querySelectorAll('[data-resp-msg]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const m = alertas.find(x => x.id === btn.dataset.respMsg);
                    if (!m) return;
                    const uKey = m.unidadKey || `DIR_${state.perfil.key.toUpperCase()}_${sanitizarKey(m.de || 'EQUIPO')}`;
                    abrirChatContexto({
                        unidadKey: uKey,
                        titulo: m.vehiculo ? `${modeloCorto(m.vehiculo)} · ${m.placas || 'S/P'}` : `Respuesta a ${m.deNombre || 'Equipo'}`,
                        sub: [m.cliente, m.folio ? `Folio #${m.folio}` : ''].filter(Boolean).join(' · ') || (m.deNombre || ''),
                        folio: m.folio || '',
                        cliente: m.cliente || '',
                        vehiculo: m.vehiculo || '',
                        placas: m.placas || '',
                        destDefault: m.de && m.de !== state.perfil.lepaId ? [m.de] : ['taller:jefe']
                    });
                });
            });
        }

        // 2. Hilos de conversaciones donde participa este asesor
        const miId = state.perfil.lepaId;
        const hilos = Object.entries(state.conversaciones || {})
            .map(([uKey, conv]) => ({ uKey, meta: conv?.meta || {}, st: obtenerConteoHilo(uKey) }))
            .filter(h => h.st.total > 0 && Array.isArray(h.meta.participantes) && h.meta.participantes.includes(miId))
            .sort((a, b) => (b.st.noLeidos - a.st.noLeidos) || (b.st.ultimoTs - a.st.ultimoTs));

        setTxt('msgHilosCount', String(hilos.length));
        const hCont = $('msgHilosLista');
        if (!hCont) return;
        if (!hilos.length) {
            hCont.innerHTML = `<div class="empty-state">Aún no tienes conversaciones. Toca el ícono de chat en cualquier cita o entra a "Preguntar a un Área".</div>`;
            return;
        }

        hCont.innerHTML = hilos.slice(0, 35).map((h, idx) => {
            const m = h.meta;
            const otros = (m.participantes || []).filter(p => p !== miId).map(nombreCortoPorId).join(' · ');
            return `<div class="cita-row ${h.st.noLeidos > 0 ? 'sev-err' : ''}" data-hilo-idx="${idx}">
                <div class="cita-main">
                    <div class="cita-top">
                        <span class="cita-cli">${esc(m.vehiculo || 'Conversación')}${m.placas ? ` · ${esc(m.placas)}` : ''}</span>
                        <span class="mini-tag ${h.st.noLeidos > 0 ? 'err' : ''}">${h.st.noLeidos > 0 ? `${h.st.noLeidos} nuevo` : esc(m.ultimaHora || '')}</span>
                    </div>
                    <div class="cita-sub">${esc(m.cliente || '')}${otros ? ` · ${esc(otros)}` : ''}</div>
                    <div class="cita-sub" style="color:var(--ink); font-weight:500;">${esc(m.ultimoDeNombre || '')}: ${esc(m.ultimoTexto || '')}</div>
                </div>
            </div>`;
        }).join('');

        hCont.querySelectorAll('[data-hilo-idx]').forEach(row => {
            row.addEventListener('click', () => {
                const h = hilos[parseInt(row.dataset.hiloIdx, 10)];
                if (!h) return;
                const m = h.meta;
                const otros = (m.participantes || []).filter(p => p !== miId);
                abrirChatContexto({
                    unidadKey: h.uKey,
                    titulo: `${m.vehiculo || 'Conversación'}${m.placas ? ` · ${m.placas}` : ''}`,
                    sub: [m.cliente, m.folio ? `Folio #${m.folio}` : ''].filter(Boolean).join(' · ') || 'Chat en vivo',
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
            [`mensajes_lepa/${id}/respuestaTexto`]: `Enterado (${state.perfil.nombreCorto})`
        };
        if (m?.unidadKey && m?.conversacionMsgId) {
            updates[`conversaciones_unidad/${m.unidadKey}/mensajes/${m.conversacionMsgId}/leidoPor/${state.perfil.lepaId}`] = {
                nombre: state.perfil.nombreLepa,
                hora,
                ts: now
            };
        }
        rtdb.ref().update(updates).then(() => showToast('Confirmado como Enterado')).catch(() => showToast('Error al confirmar'));
    }

    function abrirChatUnidad(c) {
        const uKey = construirUnidadKey(c);
        const tecId = detectarTecnicoId(c.tecnico);
        const defaultDest = ['taller:jefe'];
        if (tecId) defaultDest.unshift(tecId);
        if (obtenerEstadoRef(c) === 'rechazada' || obtenerEstadoRef(c) === 'pendiente') {
            if (!defaultDest.includes('refacciones:area')) defaultDest.push('refacciones:area');
        }
        abrirChatContexto({
            unidadKey: uKey,
            titulo: `${modeloCorto(c.Vehiculo)} · ${c.Placas || 'S/P'}`,
            sub: `${c.Cliente || 'Cliente'}${c.Folio ? ` · Folio #${c.Folio}` : ''}`,
            folio: String(c.Folio || '').trim(),
            cliente: String(c.Cliente || 'Cliente').trim(),
            vehiculo: modeloCorto(c.Vehiculo),
            vehiculoCompleto: String(c.Vehiculo || '').trim(),
            placas: String(c.Placas || 'S/P').trim(),
            destDefault: defaultDest
        });
    }

    function abrirChatContexto(ctx) {
        haptic(10);
        state.chatContext = ctx;
        const prevPart = state.conversaciones[ctx.unidadKey]?.meta?.participantes;
        const sel = new Set(ctx.destDefault || ['taller:jefe']);
        if (Array.isArray(prevPart) && state.perfil) {
            prevPart.forEach(p => { if (p && p !== state.perfil.lepaId) sel.add(p); });
        }
        state.chatDestSel = sel;

        setTxt('chatTitle', ctx.titulo || 'Preguntar');
        setTxt('chatSub', ctx.sub || '');

        renderDestChipsChat();
        renderQuickChipsChat();
        renderHiloChatActivo();

        const inp = $('chatInput');
        if (inp) inp.value = '';
        $('chatSheetBackdrop')?.classList.remove('oculto');
        marcarLeidoHilo(ctx.unidadKey);
    }

    function cerrarChat() {
        detenerVoz();
        $('chatSheetBackdrop')?.classList.add('oculto');
    }

    function renderDestChipsChat() {
        const cont = $('chatDestChips');
        if (!cont) return;
        cont.innerHTML = DESTINATARIOS.map(d => {
            const act = state.chatDestSel.has(d.id);
            return `<button type="button" class="dest-chip ${act ? 'activo' : ''}" data-dest="${d.id}">${act ? '✓' : '+'} ${esc(d.corto)}</button>`;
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
        cont.innerHTML = CHIPS_ASESOR.map(t => `<button type="button" class="quick-chip" data-q="${esc(t)}">${esc(t)}</button>`).join('');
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
            cont.innerHTML = `<div class="empty-state" style="border:none; background:transparent;">Escribe o dicta tu consulta. Llegará en vivo con alerta al destinatario seleccionado y su respuesta aparecerá aquí.</div>`;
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
                return `<span class="rcpt-pill ${v ? 'visto' : ''}">${v ? '✓ Visto' : 'Pend.'} · ${esc(nombreCortoPorId(pid))}</span>`;
            }).join('')}</div>` : '';

            return `<div class="chat-bubble-row ${propio ? 'propio' : 'externo'}">
                <div class="chat-bubble">
                    <div class="chat-b-head">
                        <strong>${esc(m.deNombre || nombreCompletoPorId(m.de))}</strong>
                        <span>${esc(m.hora || '')}</span>
                    </div>
                    <div class="chat-b-txt">${esc(m.texto || '')}</div>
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
                updates[`mensajes_lepa/${lm.id}/respuestaTexto`] = `Visto en App Asesor (${state.perfil.nombreCorto})`;
            }
        });
        if (Object.keys(updates).length) rtdb.ref().update(updates).catch(() => {});
    }

    async function enviarMensajeChat(e) {
        if (e) e.preventDefault();
        if (!rtdb || !state.perfil || !state.chatContext) return;
        detenerVoz();

        const inp = $('chatInput');
        const texto = (inp?.value || '').trim();
        const destinatarios = Array.from(state.chatDestSel);

        if (!destinatarios.length) {
            showToast('Selecciona al menos un destinatario');
            return;
        }
        if (!texto) {
            showToast('Escribe o dicta tu pregunta');
            inp?.focus();
            return;
        }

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
                vehiculo: ctx.vehiculo || ctx.titulo || 'Consulta',
                vehiculoCompleto: ctx.vehiculoCompleto || ctx.vehiculo || '',
                placas: ctx.placas || '',
                asesorId: miId,
                asesorNombre: state.perfil.nombreCorto,
                participantes: participantesTodos,
                ultimoTexto: texto,
                ultimoDe: miId,
                ultimoDeNombre: state.perfil.nombreLepa,
                ultimoTs: ahora,
                ultimaHora: hora
            };

            updates[`conversaciones_unidad/${uKey}/mensajes/${msgId}`] = {
                id: msgId,
                de: miId,
                deNombre: state.perfil.nombreLepa,
                rol: 'asesor',
                texto,
                ts: ahora,
                hora,
                esAlerta: true,
                destinatarios,
                leidoPor: {
                    [miId]: { nombre: state.perfil.nombreLepa, hora, ts: ahora }
                }
            };

            destinatarios.forEach(destId => {
                const lepaKey = rtdb.ref('mensajes_lepa').push().key;
                updates[`mensajes_lepa/${lepaKey}`] = {
                    id: lepaKey,
                    de: miId,
                    deNombre: state.perfil.nombreLepa,
                    para: destId,
                    paraNombre: nombreCompletoPorId(destId),
                    folio: ctx.folio || '',
                    vehiculo: ctx.vehiculoCompleto || ctx.vehiculo || '',
                    placas: ctx.placas || '',
                    cliente: ctx.cliente || '',
                    texto,
                    esRespuestaDe: '',
                    unidadKey: uKey,
                    conversacionMsgId: msgId,
                    esGrupoUnidad: true,
                    alertaUrgente: true,
                    tipoAlerta: 'aviso_unidad_simultaneo',
                    participantes: participantesTodos,
                    participantesNombres,
                    estado: 'pendiente',
                    ts: ahora,
                    hora,
                    atendidoTs: null,
                    respuestaTexto: ''
                };
            });

            await rtdb.ref().update(updates);
            if (inp) inp.value = '';
            haptic([10, 25, 10]);
            showToast(`Enviado a: ${participantesNombres}`);
        } catch (err) {
            console.error('Error enviando mensaje:', err);
            showToast('Error al enviar. Verifica tu conexión.');
        } finally {
            if (btn) btn.disabled = false;
        }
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

    // #region 8. NAVEGACIÓN Y ARRANQUE
    const TITULOS_VISTA = { avance: 'Mi Avance', citas: 'Citas', mensajes: 'Preguntar' };

    function cambiarVista(v) {
        if (!TITULOS_VISTA[v]) return;
        haptic(8);
        state.vista = v;
        setTxt('headerTitle', TITULOS_VISTA[v]);
        document.querySelectorAll('.a-view').forEach(s => s.classList.toggle('activa', s.id === `view-${v}`));
        document.querySelectorAll('.a-nav .nav-item').forEach(b => b.classList.toggle('activa', b.dataset.nav === v));
        if (v === 'avance') renderAvance();
        else if (v === 'citas') renderCitas();
        else if (v === 'mensajes') renderMensajes();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function actualizarEtiquetaPeriodo() {
        const mIdx = parseInt(state.mes, 10) - 1;
        setTxt('periodChipLabel', `${MESES_CORTOS[mIdx] || state.mes} ${state.anio}`);
        if ($('selMes')) $('selMes').value = state.mes;
        if ($('selAnio')) $('selAnio').value = state.anio;
    }

    function renderTodo() {
        renderAvance();
        renderCitas();
        renderMensajes();
        actualizarBadgesMensajes();
    }

    document.addEventListener('DOMContentLoaded', () => {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        }

        // Preseleccionar perfil si viene ?u=jared o ?u=eugenia
        const params = new URLSearchParams(window.location.search);
        const uParam = (params.get('u') || '').toLowerCase().trim();
        if (PERFILES[uParam]) seleccionarPerfilPin(uParam);

        // Eventos selector de perfil y PIN
        document.querySelectorAll('#perfilPicker .perfil-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                haptic(8);
                seleccionarPerfilPin(btn.dataset.perfil);
            });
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

        $('btnPinClear')?.addEventListener('click', () => {
            state.pinIngresado = '';
            setTxt('pinError', '');
            actualizarDotsPin();
        });
        $('btnPinBack')?.addEventListener('click', () => {
            state.pinIngresado = state.pinIngresado.slice(0, -1);
            actualizarDotsPin();
        });

        // Navegación
        document.querySelectorAll('.a-nav .nav-item').forEach(b => {
            b.addEventListener('click', () => cambiarVista(b.dataset.nav));
        });
        $('btnHeaderMsg')?.addEventListener('click', () => cambiarVista('mensajes'));
        $('cardGoCitasHoy')?.addEventListener('click', () => {
            state.citasScope = 'mias';
            state.citasPeriodo = 'hoy';
            document.querySelectorAll('#citasScopeSeg .seg-btn').forEach(x => x.classList.toggle('activa', x.dataset.scope === 'mias'));
            document.querySelectorAll('#citasPeriodoGrid .prep-card-btn').forEach(x => x.classList.toggle('activa', x.dataset.periodo === 'hoy'));
            cambiarVista('citas');
        });
        $('cardGoMensajes')?.addEventListener('click', () => cambiarVista('mensajes'));
        $('avBannerPend')?.addEventListener('click', () => cambiarVista('mensajes'));

        // Filtros Citas
        document.querySelectorAll('#citasScopeSeg .seg-btn').forEach(b => {
            b.addEventListener('click', () => {
                haptic(8);
                state.citasScope = b.dataset.scope;
                document.querySelectorAll('#citasScopeSeg .seg-btn').forEach(x => x.classList.toggle('activa', x === b));
                renderCitas();
            });
        });
        document.querySelectorAll('#citasPeriodoGrid .prep-card-btn').forEach(b => {
            b.addEventListener('click', () => {
                haptic(8);
                state.citasPeriodo = b.dataset.periodo;
                document.querySelectorAll('#citasPeriodoGrid .prep-card-btn').forEach(x => x.classList.toggle('activa', x === b));
                renderCitas();
            });
        });
        document.querySelectorAll('#citasEstadoPills .filter-pill').forEach(b => {
            b.addEventListener('click', () => {
                haptic(6);
                state.citasEstado = b.dataset.est;
                document.querySelectorAll('#citasEstadoPills .filter-pill').forEach(x => x.classList.toggle('activa', x === b));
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

        // Subtabs Mensajes
        document.querySelectorAll('#msgSubTabs .seg-btn').forEach(b => {
            b.addEventListener('click', () => {
                haptic(8);
                state.msgTab = b.dataset.msgtab;
                document.querySelectorAll('#msgSubTabs .seg-btn').forEach(x => x.classList.toggle('activa', x === b));
                $('panelMsgBandeja')?.classList.toggle('oculto', state.msgTab !== 'bandeja');
                $('panelMsgPreguntar')?.classList.toggle('oculto', state.msgTab !== 'preguntar');
            });
        });

        // Sheets & Chat
        $('btnCloseDetail')?.addEventListener('click', () => $('detailSheetBackdrop')?.classList.add('oculto'));
        $('detailSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('detailSheetBackdrop')) $('detailSheetBackdrop').classList.add('oculto'); });

        $('btnCloseChat')?.addEventListener('click', cerrarChat);
        $('chatSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('chatSheetBackdrop')) cerrarChat(); });
        $('chatForm')?.addEventListener('submit', enviarMensajeChat);
        $('btnChatMic')?.addEventListener('click', toggleVoz);

        $('btnOpenPerfilSheet')?.addEventListener('click', () => {
            actualizarEtiquetaPeriodo();
            $('perfilSheetBackdrop')?.classList.remove('oculto');
        });
        $('btnClosePerfilSheet')?.addEventListener('click', () => $('perfilSheetBackdrop')?.classList.add('oculto'));
        $('perfilSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === $('perfilSheetBackdrop')) $('perfilSheetBackdrop').classList.add('oculto'); });
        $('btnAplicarPeriodo')?.addEventListener('click', () => {
            state.mes = $('selMes')?.value || state.mes;
            state.anio = $('selAnio')?.value || state.anio;
            actualizarEtiquetaPeriodo();
            $('perfilSheetBackdrop')?.classList.add('oculto');
            cargarSnapshotSiHistorico();
            renderCitas();
        });
        $('btnCambiarAsesor')?.addEventListener('click', cerrarSesionAsesor);

        $('aPushBanner')?.addEventListener('click', (e) => {
            const uKey = e.currentTarget.dataset.unidadKey;
            e.currentTarget.classList.remove('visible');
            if (uKey && state.conversaciones[uKey]?.meta && state.perfil) {
                const m = state.conversaciones[uKey].meta;
                const otros = (m.participantes || []).filter(p => p !== state.perfil.lepaId);
                abrirChatContexto({
                    unidadKey: uKey,
                    titulo: `${m.vehiculo || 'Conversación'}${m.placas ? ` · ${m.placas}` : ''}`,
                    sub: [m.cliente, m.folio ? `Folio #${m.folio}` : ''].filter(Boolean).join(' · '),
                    folio: m.folio || '',
                    cliente: m.cliente || '',
                    vehiculo: m.vehiculo || '',
                    placas: m.placas || '',
                    destDefault: otros.length ? otros : ['taller:jefe']
                });
            } else {
                cambiarVista('mensajes');
            }
        });

        // Auto-login si ya había sesión guardada (salvo si se forzó otro ?u=)
        const saved = localStorage.getItem(SESSION_KEY);
        if (saved && PERFILES[saved] && (!uParam || uParam === saved)) {
            iniciarSesionAsesor(PERFILES[saved]);
        }
    });
    // #endregion
})();
