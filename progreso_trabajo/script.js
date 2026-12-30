// #region 1. IMPORTACIONES Y CONFIGURACIÓN FIREBASE
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import { getDatabase, ref, onValue, get, push, update, set } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";
import { getFirestore, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-firestore.js";
import { iniciarLepaTaller, actualizarLepaTaller, destruirLepaTaller } from "./lepa_taller.js";
import { iniciarModuloJuegos, detenerJuego, destruirModuloJuegos } from "./juegos_lepa.js";
import { iniciarMensajeriaLepa, detenerMensajeriaLepa, abrirModalMensajeLepa, abrirBandejaMensajesLepa, abrirGuiaFasePrueba, actualizarEstadoUnidadTaller } from "./mensajeria_lepa.js";
import {
    parseDMYInt,
    formatDMY,
    normalizeText,
    createPeriodicPoller,
    createRtdbClient
} from "../JS/shared/firebase_sync.js";
import {
    esCitaVisibleParaTaller,
    evaluarAtrasoMantenimiento,
    canAlertCitasFromPause,
    buildPausePayload,
    resolverAsesorIdDesdeCita
} from "../JS/shared/taller_rules.js";
import { mountTeamTasksPanel } from "../JS/shared/team_tasks.js";
import { mountIdeaGaeseonPanel } from "../JS/shared/idea_gaeseon.js";

const firebaseConfig = {
    apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
    authDomain: "tablero-pruebas.firebaseapp.com",
    databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
    projectId: "tablero-pruebas"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const dbFirestore = getFirestore(app);
const rtdbApi = { ref, get, push, update, set };
const rtdb = createRtdbClient(db, rtdbApi);
// #endregion

// #region 2. CONFIGURACIÓN CENTRALIZADA Y ESTADO
const SESSION_KEY = "hyundai_taller_sesion_v1";
const CACHE_KEY = "hyundai_cache_taller_v1";
const PIN_SUPER_ADMIN = "2099";

const FMT_MXN = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const USUARIOS = {
    jefe:   { nombre: "Jefe de Taller", pin: "0520", esJefe: true },
    daniel: { nombre: "Daniel",         pin: "1234", esJefe: false },
    jorge:  { nombre: "Jorge",          pin: "0000", esJefe: false },
    luis:   { nombre: "Luis",           pin: "5678", esJefe: false }
};

const TECNICOS = Object.entries(USUARIOS)
    .filter(([, u]) => !u.esJefe)
    .map(([id, u]) => ({ id, nombre: u.nombre }));

const CATEGORIAS = [
    { value: "Mantenimiento",               label: "Mantenimiento" },
    { value: "Diagnostico",                 label: "Diagnóstico" },
    { value: "Reparacion",                  label: "Reparación" },
    { value: "Mantenimiento y Diagnostico", label: "Mantenimiento y Diagnóstico" },
    { value: "Mantenimiento y Reparacion",  label: "Mantenimiento y Reparación" },
    { value: "Diagnostico y Reparacion",    label: "Diagnóstico y Reparación" }
];

const DEFAULT_ADICIONALES = ["Kit de Afinación", "Balatas Delanteras", "Balatas Traseras"];

const TITULOS_VISTA = {
    todo:      "Centro de Servicio · Taller",
    recepcion: "Recepción · Preprogramados y Listos",
    bahias:    "Bahías · Trabajando",
    kpi:       "KPI · Trabajos terminados",
    pausas:    "Pausas y Reprogramación",
    tareas:    "Mis Tareas · Equipo",
    gaeseon:   "Idea Gaeseon · Mejora Continua",
    destajo:   "Mi Pago Semanal",
    juegos:    "Juegos con Lepa"
};

const state = {
    userRole: null,
    isSuperAdmin: false,
    vistaActual: "todo",
    filtroEspera: "todos",
    filtroBahiaEstado: "todos",
    filtroBahiaTecnico: "",
    kpiSearch: "",
    kpiTechFilter: "",
    // Estado Destajo Semanal
    destajoSemanaId: "",
    destajoTechFilter: "",
    // Datos en vivo
    listaAdicionales: [...DEFAULT_ADICIONALES],
    datosCitas: {},
    datosAdicionalesTaller: {},
    datosKpiTaller: {},
    datosHistorialPrepiking: {},
    datosOrdenesFact: {},
    datosPausas: {},
    ultimaActOrdenes: "",
    costosMoMap: new Map(),
    sabanaTieneDatos: false,
    // Historial bajo demanda
    histOpen: false,
    histQuery: { fromISO: "", toISO: "", text: "" },
    // Contadores del tablero en vivo (para Lepa)
    liveCounts: { espera: 0, devueltos: 0, porAceptar: 0, trabajando: 0, terminados: 0 },
    // Control UI
    asignandoKey: null,
    unsubs: [],
    poller: null,
    tasksPanel: null,
    gaeseonPanel: null,
    relojTimer: null,
    toastTimer: null,
    lepaTimer: null
};
// #endregion

// #region 3. UTILIDADES (SEGURIDAD, FECHAS, CORTES VIERNES-JUEVES, TOAST Y CONFIRMACIÓN)
function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function puedeGestionar() {
    return state.userRole === "jefe" || state.isSuperAdmin;
}

function nombreTecnico(id) {
    if (!id) return "Sin asignar";
    const key = String(id).trim().toLowerCase();
    return USUARIOS[key]?.nombre || String(id).toUpperCase();
}

function horaActualTexto() {
    return new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function formatearDuracion(msInicio, msFin) {
    if (!msInicio || !msFin || msFin < msInicio) return "";
    const mins = Math.max(1, Math.round((msFin - msInicio) / 60000));
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

function extraerAdicionales(cita) {
    const tags = [];
    if (cita?.adicionales) {
        if (Array.isArray(cita.adicionales.lista) && cita.adicionales.lista.length > 0) {
            tags.push(...cita.adicionales.lista.filter(Boolean));
        }
        if (cita.adicionales.diagnostico_adicional && String(cita.adicionales.diagnostico_adicional).trim()) {
            tags.push(`Diag: ${String(cita.adicionales.diagnostico_adicional).trim()}`);
        }
    }
    return tags;
}

function normVin(v) {
    const limpio = String(v || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    return limpio.length >= 8 ? limpio : "";
}

function normPlaca(p) {
    const limpio = String(p || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (limpio.length < 5 || limpio === "SINPLACAS" || limpio === "PENDIENTE") return "";
    return limpio;
}

function normOrden(o) {
    return String(o || "").trim().toUpperCase();
}

function normFactura(f) {
    const raw = String(f || "").trim().toUpperCase();
    if (!raw || raw === "NAN") return "";
    const dig = raw.replace(/\D/g, "").replace(/^0+/, "");
    return dig || raw;
}

function esCategoriaMantenimiento(cat) {
    return String(cat || "").toLowerCase().includes("mantenimiento");
}

function parseNumeroSeguro(val) {
    if (typeof val === "number") return Number.isFinite(val) ? val : 0;
    if (val === null || val === undefined) return 0;
    const n = parseFloat(String(val).replace(/[^0-9.-]+/g, ""));
    return Number.isFinite(n) ? n : 0;
}

function parseFechaLocal(val) {
    if (!val && val !== 0) return null;
    if (val instanceof Date) {
        return Number.isNaN(val.getTime()) ? null : new Date(val.getFullYear(), val.getMonth(), val.getDate());
    }
    if (typeof val === "number") {
        if (val > 100000000000) {
            const d = new Date(val);
            return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
        }
        const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
        return Number.isNaN(utc.getTime()) ? null : new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    }
    const str = String(val).trim();
    if (!str) return null;
    if (/^\d{12,13}$/.test(str)) {
        const d = new Date(Number(str));
        return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        const [y, m, d] = str.slice(0, 10).split("-").map(Number);
        return new Date(y, m - 1, d);
    }
    const p = str.split("/");
    if (p.length === 3) {
        const d = parseInt(p[0], 10);
        const m = parseInt(p[1], 10);
        let y = parseInt(p[2], 10);
        if (y < 100) y += 2000;
        if (!Number.isNaN(d) && !Number.isNaN(m) && !Number.isNaN(y)) return new Date(y, m - 1, d);
    }
    const fb = new Date(str);
    return Number.isNaN(fb.getTime()) ? null : new Date(fb.getFullYear(), fb.getMonth(), fb.getDate());
}

function fechaAISO(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fechaADMY(d) {
    if (!d || Number.isNaN(d.getTime())) return "-";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function fechaCortaEs(d) {
    if (!d || Number.isNaN(d.getTime())) return "-";
    return `${String(d.getDate()).padStart(2, "0")} ${MESES_CORTOS[d.getMonth()]}`;
}

function sumarDias(d, dias) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias);
}

/**
 * Calcula el corte semanal de destajo (Viernes a Jueves)
 * con pago el sábado de la semana siguiente (+9 días desde el jueves de cierre).
 * Ejemplo: Vie 11 dic – Jue 17 dic -> Pago: Sáb 26 dic.
 */
function obtenerCorteSemanal(fechaRef = new Date()) {
    const base = new Date(fechaRef.getFullYear(), fechaRef.getMonth(), fechaRef.getDate());
    const diasDesdeViernes = (base.getDay() + 2) % 7;
    const inicio = sumarDias(base, -diasDesdeViernes);
    const fin = sumarDias(inicio, 6);
    const pago = sumarDias(fin, 9);

    const hoy = new Date();
    const hoyMid = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());

    let estado = "en_curso";
    let estadoTexto = "Corte en curso";
    if (hoyMid > fin && hoyMid < pago) {
        estado = "por_pagar";
        estadoTexto = "Cerrado · Próximo pago";
    } else if (hoyMid >= pago) {
        estado = "pagado";
        estadoTexto = "Cerrado / Pagado";
    }

    const id = fechaAISO(inicio);
    const etiquetaCorta = `Vie ${fechaCortaEs(inicio)} – Jue ${fechaCortaEs(fin)}`;
    const pagoTexto = `Sáb ${fechaCortaEs(pago)} ${pago.getFullYear()}`;

    return {
        id,
        inicio,
        fin,
        pago,
        inicioMs: inicio.getTime(),
        finMs: fin.getTime(),
        etiquetaCorta,
        pagoTexto,
        estado,
        estadoTexto
    };
}

function mostrarToast(mensaje, tipo = "") {
    const toast = document.getElementById("tallerToast");
    toast.textContent = mensaje;
    toast.className = `taller-toast visible${tipo ? " " + tipo : ""}`;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
        toast.classList.remove("visible");
    }, 3000);
}

let confirmResolver = null;
const ICONOS_CONFIRM = {
    danger: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="18" height="18"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    ok:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="18" height="18"><polyline points="20 6 9 17 4 12"/></svg>`,
    warn:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="18" height="18"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>`
};

function pedirConfirmacion({ titulo, mensaje, textoOk = "Confirmar", variante = "danger" }) {
    return new Promise((resolve) => {
        confirmResolver = resolve;
        const modal = document.getElementById("modalConfirm");
        const icon = document.getElementById("confirmIcon");
        const btnOk = document.getElementById("btnConfirmOk");

        document.getElementById("confirmTitulo").textContent = titulo;
        document.getElementById("confirmMensaje").textContent = mensaje;
        btnOk.textContent = textoOk;
        btnOk.className = `confirm-btn-ok ${variante}`;
        icon.className = `confirm-icon ${variante}`;
        icon.innerHTML = ICONOS_CONFIRM[variante] || ICONOS_CONFIRM.danger;

        modal.classList.add("abierto");
        btnOk.focus();
    });
}

function cerrarConfirmacion(resultado) {
    const modal = document.getElementById("modalConfirm");
    modal.classList.remove("abierto");
    if (confirmResolver) {
        const res = confirmResolver;
        confirmResolver = null;
        res(resultado);
    }
}
// #endregion

// #region 4. INICIALIZACIÓN DE SELECTORES Y CONTROLES ESTÁTICOS
function poblarSelectores() {
    const loginUser = document.getElementById("loginUser");
    loginUser.innerHTML = Object.entries(USUARIOS)
        .map(([id, u]) => `<option value="${id}">${u.esJefe ? u.nombre : `Técnico · ${u.nombre}`}</option>`)
        .join("");

    const asigCategoria = document.getElementById("asigCategoria");
    asigCategoria.innerHTML = `<option value="">Selecciona categoría...</option>` +
        CATEGORIAS.map(c => `<option value="${escapeHtml(c.value)}">${escapeHtml(c.label)}</option>`).join("");

    const opcionesTecnicos = TECNICOS
        .map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.nombre)}</option>`)
        .join("");

    document.getElementById("asigTecnico").innerHTML = `<option value="">Selecciona técnico...</option>${opcionesTecnicos}`;
    document.getElementById("filtroBahiasTecnico").innerHTML = `<option value="">Todos los técnicos</option>${opcionesTecnicos}`;
    document.getElementById("kpiTechFilter").innerHTML = `<option value="">Todos los técnicos</option>${opcionesTecnicos}`;
    document.getElementById("destajoTechFilter").innerHTML = `<option value="">Todos los técnicos</option>${opcionesTecnicos}`;
}

function actualizarReloj() {
    const now = new Date();
    const fecha = now.toLocaleDateString("es-MX", { weekday: "short", day: "2-digit", month: "short" });
    const hora = now.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    document.getElementById("relojEnVivo").textContent = `${fecha} · ${hora}`;
}
// #endregion

// #region 5. SESIÓN, LOGIN Y SUSCRIPCIONES FIREBASE (RTDB + FIRESTORE)
function iniciarSesion(user, isAdmin) {
    state.userRole = user;
    state.isSuperAdmin = Boolean(isAdmin);

    try {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({
            userRole: state.userRole,
            isSuperAdmin: state.isSuperAdmin
        }));
    } catch { /* sin storage disponible */ }

    document.getElementById("loginOverlay").classList.add("oculto");
    document.getElementById("appShell").classList.remove("oculto");

    const perfil = USUARIOS[user];
    let etiqueta = perfil?.esJefe ? "JEFE DE TALLER" : `TÉCNICO · ${(perfil?.nombre || user).toUpperCase()}`;
    if (state.isSuperAdmin) etiqueta += " · ADMIN";
    document.getElementById("displayUser").textContent = etiqueta;

    const gestion = puedeGestionar();
    document.getElementById("dockBtnRecepcion").classList.toggle("oculto", !gestion);
    document.getElementById("barBtnRecepcion").classList.toggle("oculto", !gestion);
    document.getElementById("kpiWrapEspera").classList.toggle("oculto", !gestion);
    document.getElementById("filtroBahiasTecnico").classList.toggle("oculto", !gestion);
    document.getElementById("kpiTechFilter").classList.toggle("oculto", !gestion);
    document.getElementById("destajoTechFilter").classList.toggle("oculto", !gestion);

    document.getElementById("destajoTitulo").textContent = gestion
        ? "Pago Semanal Estimado · Equipo"
        : `Mi Pago Semanal · ${perfil?.nombre || user}`;

    document.getElementById("btnAdminAdicionalesDock").classList.toggle("oculto", !state.isSuperAdmin);
    document.getElementById("btnAdminAdicionalesBar").classList.toggle("oculto", !state.isSuperAdmin);
    document.getElementById("adminSepBar").classList.toggle("oculto", !state.isSuperAdmin);

    // Iniciar corte semanal seleccionado en la semana actual
    state.destajoSemanaId = obtenerCorteSemanal(new Date()).id;

    actualizarReloj();
    clearInterval(state.relojTimer);
    state.relojTimer = setInterval(actualizarReloj, 15000);

    cambiarVista("todo");
    conectarFirebase();
    iniciarModuloJuegos({
        db,
        userId: state.userRole,
        userName: perfil?.nombre || user,
        onToast: mostrarToast
    });
    iniciarMensajeriaLepa({
        db,
        userRole: state.userRole,
        userName: perfil?.nombre || user,
        esJefeTaller: gestion,
        onToast: mostrarToast
    });

    const myRolId = gestion ? "taller:jefe" : `taller:${state.userRole}`;
    state.tasksPanel?.destroy();
    const tareasCont = document.getElementById("tallerTareasContainer");
    if (tareasCont) {
        state.tasksPanel = mountTeamTasksPanel(tareasCont, {
            db,
            rtdbApi,
            rolId: myRolId,
            isSupervisor: false,
            pollIntervalMs: 90000
        });
    }

    state.gaeseonPanel?.destroy();
    const gaeseonCont = document.getElementById("tallerGaeseonContainer");
    if (gaeseonCont) {
        state.gaeseonPanel = mountIdeaGaeseonPanel(gaeseonCont, {
            db,
            rtdbApi,
            rolId: myRolId,
            isGerencia: false,
            defaultArea: "Taller",
            defaultNombre: perfil?.nombre || user,
            pollIntervalMs: 90000
        });
    }

    // Diferir arranque de Lepa para no afectar primer pintado
    clearTimeout(state.lepaTimer);
    state.lepaTimer = setTimeout(() => {
        if (!state.userRole) return;
        iniciarLepaTaller({
            rol: state.userRole,
            nombre: perfil?.nombre || user,
            esJefe: gestion,
            onNavegar: (vista) => cambiarVista(vista),
            onAbrirMensajes: () => abrirBandejaMensajesLepa(),
            onAbrirGuia: () => abrirGuiaFasePrueba(true)
        });
        sincronizarLepa();
        mostrarAvisoNovedadesTaller(state.userRole);
    }, 900);
}

const AVISO_NOVEDADES_TALLER_ACTIVO = false;
const VERSION_AVISO_TALLER = "v2026_12_21";
function mostrarAvisoNovedadesTaller(rolUsuario, forzar = false) {
    if (!AVISO_NOVEDADES_TALLER_ACTIVO && !forzar) return;
    const key = `hyundai_aviso_novedades_${VERSION_AVISO_TALLER}_taller_${String(rolUsuario || "USR").toUpperCase()}`;
    if (!forzar) {
        try {
            if (localStorage.getItem(key) === "confirmado") return;
        } catch { /* sin storage */ }
    }
    document.getElementById("modalAvisoNovedadesTaller")?.remove();
    document.body.insertAdjacentHTML("beforeend", `
        <div id="modalAvisoNovedadesTaller" style="position:fixed; inset:0; background:rgba(15,23,42,0.52); z-index:10120; display:flex; align-items:center; justify-content:center; padding:18px;">
            <div style="width:100%; max-width:520px; background:#ffffff; border:1px solid #dfd9c8; border-radius:18px; padding:24px 26px; box-shadow:0 20px 46px rgba(0,0,0,0.22); font-family:inherit;">
                <div style="display:flex; align-items:center; gap:10px; margin-bottom:6px;">
                    <span style="display:inline-flex; align-items:center; justify-content:center; width:34px; height:34px; border-radius:10px; background:#ece8dc; font-size:1.1rem;">✨</span>
                    <div>
                        <h3 style="margin:0; font-size:1.12rem; color:#181818;">Novedades en Progreso de Trabajo</h3>
                        <div style="font-size:0.75rem; color:#5c5950; margin-top:2px;">Taller · Hyundai Coatzacoalcos</div>
                    </div>
                </div>
                <ul style="margin:14px 0 18px 0; padding-left:18px; font-size:0.86rem; line-height:1.45; color:#46423a;">
                    <li style="margin-bottom:10px;"><strong style="color:#181818;">Trabajos Adicionales en vivo (⚡ ADICIONAL):</strong> Cuando un asesor venda un adicional, aparecerá automáticamente en Recepción como un trabajo nuevo con los mismos datos del vehículo, listo para asignar a bahía y dar seguimiento hasta su término.</li>
                    <li style="margin-bottom:10px;"><strong style="color:#181818;">Inicio y fin sincronizados con el Asesor:</strong> Al aceptar (Confirmar) y finalizar (Terminar) cada trabajo, las horas de inicio y término se muestran automáticamente en la columna Estatus del tablero del asesor.</li>
                </ul>
                <div style="display:flex; justify-content:flex-end; border-top:1px solid #dfd9c8; padding-top:14px;">
                    <button type="button" id="btnConfirmarAvisoTaller" style="height:40px; padding:0 22px; border:none; border-radius:999px; background:#181818; color:#ffffff; font-weight:700; font-size:0.86rem; cursor:pointer;">
                        ✓ Entendido, continuar
                    </button>
                </div>
            </div>
        </div>
    `);
    document.getElementById("btnConfirmarAvisoTaller")?.addEventListener("click", () => {
        if (!forzar) {
            try { localStorage.setItem(key, "confirmado"); } catch { /* cuota */ }
        }
        document.getElementById("modalAvisoNovedadesTaller")?.remove();
    });
}
window.previsualizarAvisoNovedades = () => mostrarAvisoNovedadesTaller(state.userRole || "taller", true);

function cerrarSesion() {
    state.unsubs.forEach(fn => { try { fn(); } catch { /* noop */ } });
    state.unsubs = [];
    state.poller?.stop();
    state.poller = null;
    state.tasksPanel?.destroy();
    state.tasksPanel = null;
    state.gaeseonPanel?.destroy();
    state.gaeseonPanel = null;
    clearInterval(state.relojTimer);
    clearTimeout(state.lepaTimer);
    destruirLepaTaller();
    destruirModuloJuegos();
    detenerMensajeriaLepa();

    state.userRole = null;
    state.isSuperAdmin = false;
    state.datosCitas = {};
    state.datosAdicionalesTaller = {};
    state.datosKpiTaller = {};
    state.datosHistorialPrepiking = {};
    state.datosOrdenesFact = {};
    state.datosPausas = {};
    state.costosMoMap = new Map();
    state.sabanaTieneDatos = false;
    state.filtroEspera = "todos";
    state.filtroBahiaEstado = "todos";
    state.filtroBahiaTecnico = "";
    state.kpiSearch = "";
    state.kpiTechFilter = "";
    state.destajoTechFilter = "";
    state.asignandoKey = null;

    document.getElementById("kpiSearch").value = "";
    document.getElementById("filtroBahiasTecnico").value = "";
    document.getElementById("kpiTechFilter").value = "";
    document.getElementById("destajoTechFilter").value = "";
    document.querySelectorAll("[data-filter-espera]").forEach(b => b.classList.toggle("activo", b.dataset.filterEspera === "todos"));
    document.querySelectorAll("[data-filter-bahia]").forEach(b => b.classList.toggle("activo", b.dataset.filterBahia === "todos"));
    document.getElementById("configPanel").classList.add("oculto");
    document.querySelectorAll(".fondo-modal").forEach(m => m.classList.remove("abierto"));

    try { sessionStorage.removeItem(SESSION_KEY); } catch { /* noop */ }

    document.getElementById("appShell").classList.add("oculto");
    document.getElementById("loginOverlay").classList.remove("oculto");
    document.getElementById("loginPin").value = "";
    document.getElementById("loginEstado").textContent = "";
    document.getElementById("loginPin").focus();
}

function agregarCostosDeSnapCrudo(mapa, filas, asesor) {
    if (!Array.isArray(filas)) return;
    const temp = new Map();

    for (const r of filas) {
        if (!r || typeof r !== "object") continue;
        const clas = String(r.CLASIFICACION || r.clasificacion || "").trim().toUpperCase();
        const esMto = clas.includes("MANTENIMIENTO");
        const esRep = clas.includes("MO DE REPARACION") || clas.includes("MO DE REPARACIÓN") ||
            (!esMto && (clas.startsWith("MO DE ") || clas.startsWith("MO ") || clas.includes("MANO DE OBRA")));
        if (!esMto && !esRep) continue;

        const facRaw = String(r["NO.FACTURA"] || r.NO_FACTURA || r.factura || "").trim().toUpperCase();
        const kFac = normFactura(facRaw);
        if (!kFac) continue;

        let costoTot = parseNumeroSeguro(r["COSTO TOTAL"] ?? r.COSTO_TOTAL ?? 0);
        const cantHrs = parseNumeroSeguro(r["CANT./HRS."] ?? r.CANT_HRS ?? 0);
        if (costoTot === 0) {
            const costoUni = parseNumeroSeguro(r["COSTO UNI."] ?? r.COSTO_UNI ?? 0);
            if (costoUni > 0 && cantHrs > 0) costoTot = costoUni * cantHrs;
        }

        if (!temp.has(kFac)) {
            temp.set(kFac, {
                factura: facRaw,
                asesor,
                costo_mto: 0,
                costo_rep: 0,
                costo_total_mo: 0,
                horas_mo: 0,
                tiene_mantenimiento: false,
                descripcion_mto: ""
            });
        }
        const entry = temp.get(kFac);
        if (esMto) {
            entry.costo_mto += costoTot;
            entry.tiene_mantenimiento = true;
            const desc = String(r.DESCRIPCION || r.descripcion || "").trim();
            if (desc && !entry.descripcion_mto) entry.descripcion_mto = desc;
        } else {
            entry.costo_rep += costoTot;
        }
        entry.costo_total_mo = entry.costo_mto + entry.costo_rep;
        entry.horas_mo += cantHrs;
    }

    temp.forEach((val, key) => {
        if (!mapa.has(key)) {
            mapa.set(key, {
                ...val,
                costo_mto: Math.round(val.costo_mto * 100) / 100,
                costo_rep: Math.round(val.costo_rep * 100) / 100,
                costo_total_mo: Math.round(val.costo_total_mo * 100) / 100,
                horas_mo: Math.round(val.horas_mo * 100) / 100
            });
        }
    });
}

function obtenerTrabajoPorKey(key) {
    if (!key) return null;
    if (state.datosAdicionalesTaller && state.datosAdicionalesTaller[key]) {
        return { cita: state.datosAdicionalesTaller[key], nodo: "trabajos_adicionales_taller", esAdicional: true };
    }
    if (state.datosCitas && state.datosCitas[key]) {
        return { cita: state.datosCitas[key], nodo: "citas_diarias", esAdicional: Boolean(state.datosCitas[key].es_adicional) };
    }
    return null;
}

function leerComisionesOnce() {
    return new Promise((resolve) => {
        let unsub = null;
        let done = false;
        try {
            unsub = onSnapshot(collection(dbFirestore, "comisiones_app"), (snapshot) => {
                if (done) return;
                done = true;
                if (typeof unsub === "function") setTimeout(() => { try { unsub(); } catch { /* noop */ } }, 0);
                resolve(snapshot);
            }, () => resolve(null));
        } catch {
            resolve(null);
        }
    });
}

function aplicarSnapshotComisiones(snapshot) {
    if (!snapshot) return;
    const mapa = new Map();
    const snaps = [];
    let costosAcum = null;

    snapshot.forEach(docSnap => {
        const d = docSnap.data()?.datos;
        if (docSnap.id === "costos_mo_facturas" && d && typeof d === "object") {
            costosAcum = d;
        } else if (docSnap.id.startsWith("snap_crudo_") && Array.isArray(d)) {
            snaps.push({ asesor: docSnap.id.replace("snap_crudo_", ""), filas: d });
        }
    });

    if (costosAcum) {
        Object.entries(costosAcum).forEach(([k, val]) => {
            if (!val || typeof val !== "object") return;
            const kFac = normFactura(val.factura || k);
            if (!kFac) return;
            const mto = parseNumeroSeguro(val.costo_mto);
            const rep = parseNumeroSeguro(val.costo_rep);
            const tot = parseNumeroSeguro(val.costo_total_mo) || (mto + rep);
            mapa.set(kFac, {
                factura: String(val.factura || k).toUpperCase(),
                asesor: val.asesor || "",
                costo_mto: mto,
                costo_rep: rep,
                costo_total_mo: tot,
                horas_mo: parseNumeroSeguro(val.horas_mo),
                tiene_mantenimiento: Boolean(val.tiene_mantenimiento || mto > 0),
                descripcion_mto: val.descripcion_mto || ""
            });
        });
    }

    snaps.forEach(({ asesor, filas }) => agregarCostosDeSnapCrudo(mapa, filas, asesor));

    state.costosMoMap = mapa;
    state.sabanaTieneDatos = mapa.size > 0;
}

async function sincronizarDatosPesadosTaller({ incluirLive = false } = {}) {
    const reqs = [
        rtdb.getVal("pausas_taller_reprogramacion", {}),
        rtdb.getVal("kpi_taller", {}),
        rtdb.getVal("historial_completado", {}),
        rtdb.getVal("ordenes_facturadas_detalle", {})
    ];
    if (incluirLive) {
        reqs.push(rtdb.getVal("citas_diarias", {}), rtdb.getVal("trabajos_adicionales_taller", {}));
    }
    const [pausas, kpi, hist, ordFact, citasLive, adicLive] = await Promise.all(reqs);
    state.datosPausas = pausas || {};
    state.datosKpiTaller = kpi || {};
    state.datosHistorialPrepiking = hist || {};
    state.datosOrdenesFact = ordFact || {};
    if (incluirLive) {
        state.datosCitas = citasLive || {};
        state.datosAdicionalesTaller = adicLive || {};
    }

    let maxTs = 0;
    let ultStr = "";
    Object.values(state.datosOrdenesFact).forEach(mesObj => {
        if (mesObj && Number(mesObj.ts || 0) > maxTs) {
            maxTs = Number(mesObj.ts || 0);
            ultStr = mesObj.ultima_act || "";
        }
    });
    state.ultimaActOrdenes = ultStr;

    const comSnap = await leerComisionesOnce();
    aplicarSnapshotComisiones(comSnap);

    renderizarTaller();
    renderizarPausasTaller();
    renderizarDestajo();
    renderizarHistorialTaller();
}

function conectarFirebase() {
    state.unsubs.forEach(fn => { try { fn(); } catch { /* noop */ } });
    state.unsubs = [];
    state.poller?.stop();

    // Pintado instantáneo desde caché local
    try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
            state.datosCitas = JSON.parse(cached) || {};
            renderizarTaller();
        }
    } catch { /* sin caché previa */ }

    // 1. Indicador de conexión RTDB
    const unsubConn = onValue(ref(db, ".info/connected"), (snap) => {
        const conectado = Boolean(snap.val());
        const dot = document.getElementById("syncDot");
        dot.classList.toggle("offline", !conectado);
        dot.title = conectado ? "Conectado en tiempo real" : "Sin conexión a Firebase";
    });

    // 2. Catálogo dinámico de adicionales
    const unsubAdi = onValue(ref(db, "config_taller/adicionales"), (snap) => {
        const val = snap.val();
        state.listaAdicionales = Array.isArray(val) && val.length > 0 ? val : [...DEFAULT_ADICIONALES];
        renderizarListaAdicionalesAdmin();
        if (state.asignandoKey) sincronizarChipsModalAsignar();
    }, (err) => console.error("Error leyendo adicionales:", err));

    // 3. Citas diarias (tablero en vivo)
    const unsubCitas = onValue(ref(db, "citas_diarias"), (snap) => {
        state.datosCitas = snap.val() || {};
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(state.datosCitas)); } catch { /* cuota llena */ }
        renderizarTaller();
        renderizarDestajo();
    }, (err) => {
        console.error("Error leyendo citas_diarias:", err);
        mostrarToast("Error al sincronizar el tablero con Firebase.", "error");
    });

    // 3B. Trabajos adicionales registrados por los Asesores
    const unsubAdicTaller = onValue(ref(db, "trabajos_adicionales_taller"), (snap) => {
        state.datosAdicionalesTaller = snap.val() || {};
        renderizarTaller();
        renderizarDestajo();
    }, (err) => console.error("Error leyendo trabajos_adicionales_taller:", err));

    // 4. Datasets pesados / históricos / pausas bajo polling de 90s (R2)
    state.poller = createPeriodicPoller({
        intervalMs: 90000,
        onTick: ({ source }) => sincronizarDatosPesadosTaller({ incluirLive: source === "manual" }),
        onStateChange: (st) => {
            const el = document.getElementById("syncStatusTaller");
            if (el) el.textContent = st.lastUpdatedText;
        }
    });
    state.poller.start();

    state.unsubs.push(unsubConn, unsubAdi, unsubCitas, unsubAdicTaller);
}
// #endregion

// #region 6. NAVEGACIÓN DE VISTAS Y ZOOM
function cambiarVista(vista) {
    if (vista === "recepcion" && !puedeGestionar()) {
        vista = "todo";
    }
    state.vistaActual = vista;

    document.querySelectorAll("[data-view]").forEach(btn => {
        btn.classList.toggle("activa", btn.dataset.view === vista);
    });

    document.getElementById("tituloVista").textContent = TITULOS_VISTA[vista] || TITULOS_VISTA.todo;

    const gestion = puedeGestionar();
    const verTodo = vista === "todo";

    document.getElementById("zonaJefe").classList.toggle("oculto", !(gestion && (verTodo || vista === "recepcion")));
    document.getElementById("zonaBahias").classList.toggle("oculto", !(verTodo || vista === "bahias"));
    document.getElementById("zonaTerminados").classList.toggle("oculto", !(verTodo || vista === "kpi"));
    document.getElementById("zonaPausas")?.classList.toggle("oculto", vista !== "pausas");
    document.getElementById("zonaTareas")?.classList.toggle("oculto", vista !== "tareas");
    document.getElementById("zonaGaeseon")?.classList.toggle("oculto", vista !== "gaeseon");
    document.getElementById("zonaDestajo").classList.toggle("oculto", vista !== "destajo");
    document.getElementById("zonaJuegos").classList.toggle("oculto", vista !== "juegos");

    if (vista !== "juegos") {
        detenerJuego();
    }
    if (vista === "destajo") {
        renderizarDestajo();
    }
    if (vista === "pausas") {
        renderizarPausasTaller();
    }
}

function inicializarZoom() {
    let currentZoom = parseFloat(localStorage.getItem("tableFontSizeGlobal")) || 0.82;
    const applyZoom = () => {
        document.documentElement.style.setProperty("--table-font-size", currentZoom.toFixed(2) + "rem");
        document.getElementById("zoomLevel").textContent = Math.round((currentZoom / 0.82) * 100) + "%";
    };
    applyZoom();

    document.getElementById("btnZoomIn").addEventListener("click", () => {
        if (currentZoom < 1.25) {
            currentZoom += 0.06;
            localStorage.setItem("tableFontSizeGlobal", currentZoom.toFixed(2));
            applyZoom();
        }
    });

    document.getElementById("btnZoomOut").addEventListener("click", () => {
        if (currentZoom > 0.62) {
            currentZoom -= 0.06;
            localStorage.setItem("tableFontSizeGlobal", currentZoom.toFixed(2));
            applyZoom();
        }
    });

    document.getElementById("btnZoomReset").addEventListener("click", () => {
        currentZoom = 0.82;
        localStorage.setItem("tableFontSizeGlobal", "0.82");
        applyZoom();
    });
}
// #endregion

// #region 7. RENDERIZADO DEL TABLERO Y KPI DIARIO
function esCitaVisibleEnProgreso(cita) {
    if (!cita || typeof cita !== "object") return false;
    const fechaRaw = cita.Fecha || cita.fecha || "";
    if (String(fechaRaw).trim()) {
        return esCitaVisibleParaTaller(cita, new Date(), puedeGestionar() ? "jefe" : "tecnico");
    }
    return Boolean(cita.es_adicional === true || cita.asistio === "Sí" || cita.asistio === "Si");
}

function obtenerNotasRecepcion(cita) {
    const out = [];
    if (cita?.Observaciones) out.push(cita.Observaciones);
    if (cita?.observaciones) out.push(cita.observaciones);
    if (cita?.comentarios) out.push(cita.comentarios);
    if (cita?.notas_recepcion) out.push(cita.notas_recepcion);
    return Array.from(new Set(out.map(v => String(v || "").trim()).filter(Boolean)));
}

function renderizarTaller() {
    const entries = [
        ...Object.entries(state.datosCitas || {}),
        ...Object.entries(state.datosAdicionalesTaller || {})
    ];
    const gestion = puedeGestionar();
    const hoyInt = parseDMYInt(new Date());

    const preprogList = [];
    const esperaList = [];
    const bahiasList = [];
    const terminadosList = [];

    let countDevueltos = 0;
    let countAsignados = 0;
    let countTrabajando = 0;

    for (const [key, cita] of entries) {
        if (!cita || typeof cita !== "object") continue;
        if (cita.oculto || cita.estado_taller === "archivado" || cita.asistio === "No") continue;
        if (!esCitaVisibleEnProgreso(cita)) continue;

        const item = { key, cita };
        const estado = cita.estado_taller || "";
        const tech = String(cita.tecnico || "").trim().toLowerCase();
        const llego = cita.asistio === "Sí" || cita.asistio === "Si" || cita.es_adicional === true;

        if (!llego) {
            if (gestion && parseDMYInt(cita.Fecha || cita.fecha || "") === hoyInt) {
                preprogList.push(item);
            }
            continue;
        }

        if (estado === "terminado") {
            if (gestion || state.userRole === tech) {
                terminadosList.push(item);
            }
            continue;
        }

        if (!tech) {
            if (gestion) {
                esperaList.push(item);
                if (estado === "rechazado") countDevueltos++;
            }
            continue;
        }

        if (gestion || state.userRole === tech) {
            bahiasList.push(item);
            if (estado === "confirmado") countTrabajando++;
            else if (estado === "pausado") countTrabajando++;
            else countAsignados++;
        }
    }

    esperaList.sort((a, b) => {
        const aRech = a.cita.estado_taller === "rechazado" ? 0 : 1;
        const bRech = b.cita.estado_taller === "rechazado" ? 0 : 1;
        if (aRech !== bRech) return aRech - bRech;
        return String(a.cita.Hora || "").localeCompare(String(b.cita.Hora || ""));
    });

    preprogList.sort((a, b) => String(a.cita.Hora || "").localeCompare(String(b.cita.Hora || "")));

    bahiasList.sort((a, b) => {
        const peso = (e) => (e === "pausado" ? 2 : (e === "confirmado" ? 1 : 0));
        const pa = peso(a.cita.estado_taller);
        const pb = peso(b.cita.estado_taller);
        if (pa !== pb) return pa - pb;
        return (b.cita.ts_asignacion || 0) - (a.cita.ts_asignacion || 0);
    });

    terminadosList.sort((a, b) => (b.cita.ts_termino || 0) - (a.cita.ts_termino || 0));

    state.liveCounts = {
        espera: esperaList.length,
        devueltos: countDevueltos,
        porAceptar: countAsignados,
        trabajando: countTrabajando,
        terminados: terminadosList.length
    };

    document.getElementById("kpiEspera").textContent = esperaList.length;
    document.getElementById("kpiAsignados").textContent = countAsignados;
    document.getElementById("kpiTrabajando").textContent = countTrabajando;
    document.getElementById("kpiTerminados").textContent = terminadosList.length;

    const dockBadgeEspera = document.getElementById("dockBadgeEspera");
    dockBadgeEspera.textContent = esperaList.length;
    dockBadgeEspera.classList.toggle("oculto", esperaList.length === 0);

    const dockBadgeBahias = document.getElementById("dockBadgeBahias");
    dockBadgeBahias.textContent = bahiasList.length;
    dockBadgeBahias.classList.toggle("oculto", bahiasList.length === 0);

    if (gestion) {
        renderizarEspera(esperaList, preprogList);
    }
    renderizarBahias(bahiasList);
    renderizarTerminados(terminadosList);
    sincronizarLepa();
}

function renderizarEspera(listaListos, listaPreprog = []) {
    let filtrada = [];
    if (state.filtroEspera === "rechazado") {
        filtrada = listaListos.filter(({ cita }) => cita.estado_taller === "rechazado").map(x => ({ ...x, _preprog: false }));
    } else if (state.filtroEspera === "preprogramado") {
        filtrada = listaPreprog.map(x => ({ ...x, _preprog: true }));
    } else if (state.filtroEspera === "listos") {
        filtrada = listaListos.map(x => ({ ...x, _preprog: false }));
    } else {
        filtrada = [
            ...listaListos.map(x => ({ ...x, _preprog: false })),
            ...listaPreprog.map(x => ({ ...x, _preprog: true }))
        ];
    }

    document.getElementById("badgeEspera").textContent = filtrada.length;
    const grid = document.getElementById("grid-espera");

    if (filtrada.length === 0) {
        grid.innerHTML = `
            <div class="empty-state">
                <strong>Sin unidades en espera</strong>
                ${state.filtroEspera === "rechazado"
                    ? "No hay vehículos devueltos por técnicos en este momento."
                    : (state.filtroEspera === "preprogramado"
                        ? "No hay citas preprogramadas pendientes de confirmar llegada hoy."
                        : "Cuando los asesores marquen asistencia, las unidades aparecerán en Listos para trabajar.")}
            </div>
        `;
        return;
    }

    grid.innerHTML = filtrada.map(({ key, cita, _preprog }) => {
        const esRechazado = cita.estado_taller === "rechazado";
        const esAdic = Boolean(cita.es_adicional);
        const folio = escapeHtml(cita.Folio || key);
        const placas = escapeHtml(cita.Placas || "S/P");
        const vehiculo = escapeHtml(cita.Vehiculo || "Vehículo sin especificar");
        const cliente = escapeHtml(cita.Cliente || "Sin cliente");
        const asesor = escapeHtml(cita.Asesor || "Sin asesor");
        const fechaHora = escapeHtml(`${cita.Fecha || "-"} · ${cita.Hora || "-"}`);
        const servicio = escapeHtml(cita.Servicio || "Sin descripción");
        const notaAdic = esAdic && cita.adicional_notas ? escapeHtml(cita.adicional_notas) : "";
        const notasRecep = obtenerNotasRecepcion(cita);

        const cardCls = _preprog
            ? "estado-preprogramado"
            : (esRechazado ? "estado-rechazado" : "estado-espera");
        const pillCls = _preprog ? "espera" : (esRechazado ? "rechazado" : "terminado");
        const pillTxt = _preprog
            ? "Preprogramado · Por confirmar llegada"
            : (esRechazado ? "Devuelto por técnico" : "Listo para trabajar");

        return `
            <article class="car-card ${cardCls} ${esAdic ? "car-adicional-card" : ""}">
                <div class="car-top">
                    <div>
                        <div class="car-modelo">${vehiculo}</div>
                        <div class="car-sub">Folio ${folio} · ${fechaHora}</div>
                    </div>
                    <span class="placa-pill">${placas}</span>
                </div>

                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="status-pill ${pillCls}">
                        ${pillTxt}
                    </span>
                    ${esAdic ? `<span class="badge-adicional-taller">⚡ ADICIONAL</span>` : ""}
                </div>

                <div class="car-meta-grid">
                    <div>
                        <div class="meta-label">Cliente</div>
                        <div class="meta-val">${cliente}</div>
                    </div>
                    <div>
                        <div class="meta-label">Asesor</div>
                        <div class="meta-val">${asesor}</div>
                    </div>
                    <div class="meta-item-full">
                        <div class="meta-label">${esAdic ? "Trabajo adicional vendido" : "Servicio solicitado"}</div>
                        <div class="meta-val servicio">${servicio}</div>
                        ${notaAdic ? `<div class="meta-val" style="font-size:0.74rem; color:#92400e; margin-top:3px;">Nota asesor: ${notaAdic}</div>` : ""}
                        ${notasRecep.length ? `<div class="meta-val" style="font-size:0.74rem; color:#1e40af; margin-top:3px;">Recepción: ${escapeHtml(notasRecep.join(" · "))}</div>` : ""}
                    </div>
                </div>

                <div class="car-actions">
                    ${!_preprog ? `
                        <button type="button" class="btn-card primary" data-action="abrir-asignar" data-key="${escapeHtml(key)}">
                            Asignar a Bahía
                        </button>
                    ` : ""}
                    <button type="button" class="btn-card" data-action="mensaje" data-key="${escapeHtml(key)}">
                        💬 Mensaje
                    </button>
                </div>
            </article>
        `;
    }).join("");
}

function renderizarBahias(lista) {
    const filtrada = lista.filter(({ cita }) => {
        const estado = cita.estado_taller === "pausado"
            ? "pausado"
            : (cita.estado_taller === "confirmado" ? "confirmado" : "asignado");
        if (state.filtroBahiaEstado !== "todos" && estado !== state.filtroBahiaEstado) return false;
        if (state.filtroBahiaTecnico && String(cita.tecnico || "").trim().toLowerCase() !== state.filtroBahiaTecnico) return false;
        return true;
    });

    document.getElementById("badgeBahias").textContent = filtrada.length;
    const grid = document.getElementById("grid-bahias");

    if (filtrada.length === 0) {
        grid.innerHTML = `
            <div class="empty-state">
                <strong>No hay unidades en bahía</strong>
                ${lista.length > 0
                    ? "Ajusta los filtros de estado o técnico para ver otras unidades."
                    : "Las unidades asignadas aparecerán aquí automáticamente."}
            </div>
        `;
        return;
    }

    const gestion = puedeGestionar();

    grid.innerHTML = filtrada.map(({ key, cita }) => {
        const isPausado = cita.estado_taller === "pausado";
        const isConfirmado = cita.estado_taller === "confirmado";
        const esAdic = Boolean(cita.es_adicional);
        const techId = String(cita.tecnico || "").trim().toLowerCase();
        const esMiUnidad = state.userRole === techId;

        const folio = escapeHtml(cita.Folio || key);
        const placas = escapeHtml(cita.Placas || "S/P");
        const vehiculo = escapeHtml(cita.Vehiculo || "Vehículo sin especificar");
        const cliente = escapeHtml(cita.Cliente || "Sin cliente");
        const asesor = escapeHtml(cita.Asesor || "Sin asesor");
        const servicio = escapeHtml(cita.Servicio || "Sin descripción");
        const categoria = escapeHtml(cita.categoria || "Sin categoría");
        const notas = escapeHtml(cita.lineas_extra || "");
        const adicionales = extraerAdicionales(cita);
        const minsAcum = Math.round(Number(cita.tiempo_trabajado_ms || 0) / 60000);
        const acumTxt = minsAcum > 0 ? ` · Neto: ${minsAcum}m` : "";
        const tiempoRef = isPausado
            ? `Pausado ${escapeHtml(cita.pausa_hora || "")}${acumTxt}`
            : (isConfirmado
                ? `Inicio: ${escapeHtml(cita.hora_confirmacion || cita.hora_asignacion || "-")}${acumTxt}`
                : `Asig: ${escapeHtml(cita.hora_asignacion || "-")}`);

        let accionesHTML = "";
        if (esMiUnidad) {
            if (!isConfirmado && !isPausado) {
                accionesHTML += `
                    <button type="button" class="btn-card ok" data-action="confirmar" data-key="${escapeHtml(key)}">Aceptar</button>
                    <button type="button" class="btn-card danger" data-action="rechazar" data-key="${escapeHtml(key)}">Devolver</button>
                `;
            } else if (isPausado) {
                accionesHTML += `
                    <button type="button" class="btn-card primary" data-action="reanudar" data-key="${escapeHtml(key)}">▶ Reanudar</button>
                    <button type="button" class="btn-card ok" data-action="terminar" data-key="${escapeHtml(key)}">✓ Terminar</button>
                `;
            } else {
                accionesHTML += `
                    <button type="button" class="btn-card warn" data-action="pausar" data-key="${escapeHtml(key)}">⏸ Pausar</button>
                    <button type="button" class="btn-card ok" data-action="terminar" data-key="${escapeHtml(key)}">✓ Terminar</button>
                `;
            }
            accionesHTML += `
                <button type="button" class="btn-card" data-action="mensaje" data-key="${escapeHtml(key)}">💬 Mensaje al Asesor</button>
            `;
        }
        if (gestion) {
            if (isConfirmado) {
                accionesHTML += `<button type="button" class="btn-card warn" data-action="pausar" data-key="${escapeHtml(key)}">⏸ Pausar</button>`;
            } else if (isPausado) {
                accionesHTML += `<button type="button" class="btn-card primary" data-action="reanudar" data-key="${escapeHtml(key)}">▶ Reanudar</button>`;
            }
            accionesHTML += `
                <button type="button" class="btn-card" data-action="mensaje" data-key="${escapeHtml(key)}">💬 Mensaje</button>
                <button type="button" class="btn-card warn" data-action="desasignar" data-key="${escapeHtml(key)}">Desasignar</button>
            `;
        }

        const tagsHTML = adicionales.length > 0
            ? `<div class="adicional-tags">${adicionales.map(t => `<span class="adicional-tag">${escapeHtml(t)}</span>`).join("")}</div>`
            : `<span>Ninguno</span>`;

        const estadoCls = isPausado ? "pausado" : (isConfirmado ? "confirmado" : "asignado");
        const estadoLbl = isPausado
            ? `⏸ Pausado${cita.pausa_motivo ? ` (${escapeHtml(cita.pausa_motivo)})` : ""} · ${escapeHtml(nombreTecnico(techId))}`
            : `${isConfirmado ? "Trabajando" : "Por aceptar"} · ${escapeHtml(nombreTecnico(techId))}`;
        const ultCom = String(cita.ultimo_comentario_tecnico || "").trim();
        const atrasoMto = evaluarAtrasoMantenimiento(cita, Date.now());
        const notasRecep = obtenerNotasRecepcion(cita);

        return `
            <article class="car-card estado-${estadoCls} ${atrasoMto.atrasado ? "estado-atraso-mto" : ""} ${esAdic ? "car-adicional-card" : ""}">
                <div class="car-top">
                    <div>
                        <div class="car-modelo">${vehiculo}</div>
                        <div class="car-sub">Folio ${folio} · ${tiempoRef}</div>
                    </div>
                    <span class="placa-pill">${placas}</span>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="status-pill ${estadoCls}">
                        ${estadoLbl}
                    </span>
                    ${atrasoMto.atrasado ? `<span class="badge-atraso-mto">⚠ Atraso Mantenimiento (${atrasoMto.minutosTranscurridos}m activos)</span>` : ""}
                    ${cita.nuevo_horario_taller ? `<span class="status-pill asignado">🕒 Reprog: ${escapeHtml(cita.nuevo_horario_taller)}</span>` : ""}
                    ${esAdic ? `<span class="badge-adicional-taller">⚡ ADICIONAL</span>` : ""}
                </div>

                <div class="car-meta-grid">
                    <div>
                        <div class="meta-label">Cliente</div>
                        <div class="meta-val">${cliente}</div>
                    </div>
                    <div>
                        <div class="meta-label">Asesor</div>
                        <div class="meta-val">${asesor}</div>
                    </div>
                    <div class="meta-item-full">
                        <div class="meta-label">Servicio</div>
                        <div class="meta-val servicio">${servicio}</div>
                        ${notasRecep.length ? `<div class="meta-val" style="font-size:0.74rem; color:#1e40af; margin-top:3px;">Recepción: ${escapeHtml(notasRecep.join(" · "))}</div>` : ""}
                    </div>
                </div>

                <div class="car-trabajo-resumen">
                    <div class="car-trabajo-row">
                        <span class="car-trabajo-lbl">Categoría:</span>
                        <strong class="txt-ok">${categoria}</strong>
                    </div>
                    <div class="car-trabajo-row">
                        <span class="car-trabajo-lbl">Adicionales:</span>
                        ${tagsHTML}
                    </div>
                    ${notas ? `
                        <div class="car-trabajo-row">
                            <span class="car-trabajo-lbl">Notas:</span>
                            <span>${notas}</span>
                        </div>
                    ` : ""}
                </div>

                ${ultCom ? `
                    <div class="car-nota-voz-box">
                        <div class="cnv-head">🎙️ Último reporte técnico (${escapeHtml(cita.ultima_hora_comentario || "")})</div>
                        <div>${escapeHtml(ultCom)}</div>
                    </div>
                ` : ""}

                ${accionesHTML ? `<div class="car-actions">${accionesHTML}</div>` : ""}
            </article>
        `;
    }).join("");
}

function renderizarTerminados(lista) {
    const query = state.kpiSearch.trim().toLowerCase();
    const techFilter = state.kpiTechFilter;

    const filtrada = lista.filter(({ key, cita }) => {
        const tech = String(cita.tecnico || "").trim().toLowerCase();
        if (techFilter && tech !== techFilter) return false;
        if (!query) return true;

        const adicTxt = extraerAdicionales(cita).join(" ");
        const haystack = [
            cita.Folio || key,
            cita.Placas,
            cita.Vehiculo,
            cita.Cliente,
            cita.categoria,
            adicTxt,
            nombreTecnico(tech),
            tech
        ].join(" ").toLowerCase();

        return haystack.includes(query);
    });

    document.getElementById("badgeTerminados").textContent = filtrada.length;
    const tbody = document.getElementById("tbody-terminados");

    if (filtrada.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" style="text-align:center; color:var(--texto-secundario); padding:24px;">
                    ${lista.length > 0 ? "No hay coincidencias con la búsqueda actual." : "Aún no hay trabajos terminados registrados."}
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtrada.map(({ key, cita }) => {
        const folio = escapeHtml(cita.Folio || key);
        const placas = escapeHtml(cita.Placas || "S/P");
        const vehiculo = escapeHtml(cita.Vehiculo || "-");
        const cliente = escapeHtml(cita.Cliente || "");
        const categoria = escapeHtml(cita.categoria || "-");
        const adicionales = extraerAdicionales(cita);
        const adicTxt = adicionales.length > 0 ? escapeHtml(adicionales.join(" | ")) : "Ninguno";
        const tech = escapeHtml(nombreTecnico(cita.tecnico));
        const duracion = formatearDuracion(cita.ts_confirmacion || cita.ts_asignacion, cita.ts_termino);

        const acciones = state.isSuperAdmin
            ? `
                <div class="kpi-actions-cell">
                    <button type="button" class="btn-mini" data-action="revertir" data-key="${escapeHtml(key)}">Revertir</button>
                    <button type="button" class="btn-mini danger" data-action="archivar" data-key="${escapeHtml(key)}">Ocultar</button>
                </div>
            `
            : `<span class="status-pill terminado">Terminado</span>`;

        return `
            <tr>
                <td style="color:var(--texto-secundario); font-weight:600;">${folio}${cita.es_adicional ? ` <span class="badge-adicional-taller" style="font-size:0.62rem; padding:1px 6px;">⚡ ADIC</span>` : ""}</td>
                <td><span class="placa-pill">${placas}</span></td>
                <td>
                    <strong>${vehiculo}</strong>
                    <span class="kpi-sub-txt">${cliente}</span>
                </td>
                <td><strong class="txt-ok">${categoria}</strong></td>
                <td>${adicTxt}</td>
                <td><strong>${tech}</strong></td>
                <td>
                    <span class="kpi-sub-txt">Asig: ${escapeHtml(cita.hora_asignacion || "-")}</span>
                    <span class="kpi-sub-txt">Fin: ${escapeHtml(cita.hora_termino || "-")}</span>
                    ${duracion ? `<span class="kpi-duracion">${escapeHtml(duracion)}</span>` : ""}
                </td>
                <td>${acciones}</td>
            </tr>
        `;
    }).join("");
}

function renderizarPausasTaller() {
    const grid = document.getElementById("grid-pausas-taller");
    const badge = document.getElementById("badgePausasTaller");
    const dockBadge = document.getElementById("dockBadgePausas");
    if (!grid) return;

    const gestion = puedeGestionar();
    const list = Object.entries(state.datosPausas || {})
        .filter(([, p]) => p && typeof p === "object")
        .map(([id, p]) => ({ ...p, id: p.id || id }))
        .filter((p) => gestion || String(p.tecnicoId || "").toLowerCase() === String(state.userRole || "").toLowerCase())
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));

    const openCount = list.filter(p => p.estado !== "cerrado").length;
    if (badge) badge.textContent = openCount;
    if (dockBadge) {
        dockBadge.textContent = openCount;
        dockBadge.classList.toggle("oculto", openCount === 0);
    }

    if (list.length === 0) {
        grid.innerHTML = `<div class="empty-state"><strong>Sin pausas registradas</strong>Cuando un técnico reporte una pausa rápida aparecerá aquí para seguimiento.</div>`;
        return;
    }

    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    const defaultNextDMY = formatDMY(manana);

    grid.innerHTML = list.map((p) => {
        const allowCitas = canAlertCitasFromPause(p);
        const estLbl = p.estado === "confirmado_citas"
            ? `✓ Confirmado por Citas (${escapeHtml(p.fechaConfirmadaCitas || "")})`
            : (p.estado === "solicitado_a_citas"
                ? `⏳ Solicitado a Citas (${escapeHtml(p.fechaSolicitada || "")})`
                : (p.estado === "reprogramado_hoy"
                    ? `🕒 Reprogramado hoy ${escapeHtml(p.nuevoHorarioHoy || "")}`
                    : (p.estado === "cerrado" ? "Cerrado" : "⏸ Pausado en Taller")));

        return `
            <article class="car-card estado-pausado">
                <div class="car-top">
                    <div>
                        <div class="car-modelo">${escapeHtml(p.vehiculo || "Unidad")}</div>
                        <div class="car-sub">Folio ${escapeHtml(p.folio || p.trabajoKey)} · Téc: ${escapeHtml(p.tecnicoNombre || nombreTecnico(p.tecnicoId))}</div>
                    </div>
                    <span class="placa-pill">${escapeHtml(p.placas || "S/P")}</span>
                </div>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <span class="status-pill pausado">${estLbl}</span>
                    <span class="status-pill ${allowCitas ? "rechazado" : "espera"}">${escapeHtml(p.motivo || "Pausa")}</span>
                </div>
                <div class="car-meta-grid">
                    <div><div class="meta-label">Asesor</div><div class="meta-val">${escapeHtml(p.asesorNombre || p.asesorId || "-")}</div></div>
                    <div><div class="meta-label">Fecha</div><div class="meta-val">${escapeHtml(p.fechaCreacion || "-")}</div></div>
                    ${p.comentarioTecnico ? `<div class="meta-item-full"><div class="meta-label">Reporte técnico</div><div class="meta-val">${escapeHtml(p.comentarioTecnico)}</div></div>` : ""}
                    ${p.fechaConfirmadaCitas ? `<div class="meta-item-full"><div class="meta-label">Respuesta de Citas</div><div class="meta-val txt-ok">${escapeHtml(p.fechaConfirmadaCitas)} ${escapeHtml(p.horaConfirmadaCitas || "")} ${p.comentarioCitas ? `— ${escapeHtml(p.comentarioCitas)}` : ""}</div></div>` : ""}
                </div>
                ${gestion && p.estado !== "cerrado" ? `
                    <div class="pausa-reprog-controls">
                        <div class="pausa-reprog-row">
                            <input type="time" class="portal-campo" data-pausa-hora="${escapeHtml(p.id)}" value="${escapeHtml(p.nuevoHorarioHoy || "")}">
                            <button type="button" class="btn-card ok" data-pausa-act="reprogramar-hoy" data-pid="${escapeHtml(p.id)}">Reprogramar hoy</button>
                        </div>
                        <div class="pausa-reprog-row">
                            <input type="text" class="portal-campo" data-pausa-fecha="${escapeHtml(p.id)}" value="${escapeHtml(p.fechaSolicitada || defaultNextDMY)}" placeholder="DD/MM/YYYY" ${allowCitas ? "" : "disabled"}>
                            <button type="button" class="btn-card warn" data-pausa-act="alertar-citas" data-pid="${escapeHtml(p.id)}" ${allowCitas ? "" : "disabled"}>Alertar a Citas</button>
                        </div>
                        ${allowCitas ? "" : `<div style="font-size:0.72rem; color:var(--texto-secundario);">"Alertar a Citas" solo se habilita cuando requiere más tiempo de diagnóstico.</div>`}
                        <button type="button" class="btn-card" data-pausa-act="cerrar-pausa" data-pid="${escapeHtml(p.id)}">Cerrar seguimiento</button>
                    </div>
                ` : ""}
            </article>
        `;
    }).join("");
}

async function ejecutarAccionPausa(action, pid) {
    const p = state.datosPausas?.[pid];
    if (!p || !puedeGestionar()) return;
    const ahora = Date.now();
    const horaNow = horaActualTexto();
    const originNode = p.nodoOrigen === "trabajos_adicionales_taller" ? "trabajos_adicionales_taller" : "citas_diarias";
    const originKey = p.trabajoKey || p.folio;

    if (action === "reprogramar-hoy") {
        const nuevoHorario = (document.querySelector(`[data-pausa-hora="${pid}"]`)?.value || "").trim();
        if (!nuevoHorario) {
            mostrarToast("Indica el nuevo horario para hoy.", "error");
            return;
        }
        const multi = {
            [`pausas_taller_reprogramacion/${pid}/estado`]: "reprogramado_hoy",
            [`pausas_taller_reprogramacion/${pid}/nuevoHorarioHoy`]: nuevoHorario,
            [`pausas_taller_reprogramacion/${pid}/actualizadoTs`]: ahora
        };
        if (originKey) {
            multi[`${originNode}/${originKey}/nuevo_horario_taller`] = nuevoHorario;
            multi[`${originNode}/${originKey}/pausa_estado`] = "reprogramado_hoy";
        }
        await update(ref(db), multi);
        if (p.asesorId) {
            await rtdb.pushItem("mensajes_lepa", {
                de: "taller:jefe",
                deNombre: "Encargado de Taller",
                para: p.asesorId,
                paraNombre: p.asesorNombre || "Asesor",
                folio: p.folio || "",
                vehiculo: p.vehiculo || "",
                placas: p.placas || "",
                cliente: p.cliente || "",
                texto: `Reprogramado hoy a las ${nuevoHorario} (${p.motivo})`,
                tipoAlerta: "reprogramacion_taller",
                estado: "pendiente",
                ts: ahora,
                hora: horaNow
            });
        }
        mostrarToast(`Horario reprogramado hoy ${nuevoHorario}.`, "ok");
        await sincronizarDatosPesadosTaller({ incluirLive: true });
        return;
    }

    if (action === "alertar-citas") {
        if (!canAlertCitasFromPause(p)) {
            mostrarToast("Solo se puede alertar a Citas cuando requiere más tiempo de diagnóstico.", "error");
            return;
        }
        const manana = new Date();
        manana.setDate(manana.getDate() + 1);
        const fechaSol = (document.querySelector(`[data-pausa-fecha="${pid}"]`)?.value || "").trim() || formatDMY(manana);
        const multi = {
            [`pausas_taller_reprogramacion/${pid}/estado`]: "solicitado_a_citas",
            [`pausas_taller_reprogramacion/${pid}/fechaSolicitada`]: fechaSol,
            [`pausas_taller_reprogramacion/${pid}/actualizadoTs`]: ahora
        };
        if (originKey) {
            multi[`${originNode}/${originKey}/pausa_estado`] = "solicitado_a_citas";
        }
        await update(ref(db), multi);

        const avisoTxt = `Solicitud de espacio en Citas para ${fechaSol} por extensión de diagnóstico (${p.vehiculo || "Unidad"} · ${p.placas || p.folio})`;
        await rtdb.pushItem("mensajes_lepa", {
            de: "taller:jefe",
            deNombre: "Encargado de Taller",
            para: "citas:control",
            paraNombre: "Control de Citas",
            folio: p.folio || "",
            vehiculo: p.vehiculo || "",
            placas: p.placas || "",
            cliente: p.cliente || "",
            texto: avisoTxt,
            tipoAlerta: "solicitud_espacio_citas",
            pausaId: pid,
            estado: "pendiente",
            ts: ahora,
            hora: horaNow
        });
        if (p.asesorId) {
            await rtdb.pushItem("mensajes_lepa", {
                de: "taller:jefe",
                deNombre: "Encargado de Taller",
                para: p.asesorId,
                paraNombre: p.asesorNombre || "Asesor",
                folio: p.folio || "",
                vehiculo: p.vehiculo || "",
                placas: p.placas || "",
                cliente: p.cliente || "",
                texto: avisoTxt,
                tipoAlerta: "solicitud_espacio_citas",
                pausaId: pid,
                estado: "pendiente",
                ts: ahora,
                hora: horaNow
            });
        }
        mostrarToast(`Alerta enviada a Citas para ${fechaSol}.`, "ok");
        await sincronizarDatosPesadosTaller({ incluirLive: true });
        return;
    }

    if (action === "cerrar-pausa") {
        await update(ref(db), {
            [`pausas_taller_reprogramacion/${pid}/estado`]: "cerrado",
            [`pausas_taller_reprogramacion/${pid}/actualizadoTs`]: ahora
        });
        mostrarToast("Seguimiento de pausa cerrado.", "ok");
        await sincronizarDatosPesadosTaller();
    }
}

function renderizarHistorialTaller() {
    const out = document.getElementById("tallerHistResults");
    if (!out || !state.histOpen) return;
    const fromInt = state.histQuery.fromISO ? parseDMYInt(state.histQuery.fromISO) : 0;
    const toInt = state.histQuery.toISO ? parseDMYInt(state.histQuery.toISO) : 0;
    const q = normalizeText(state.histQuery.text);
    if (!fromInt && !toInt && !q) {
        out.innerHTML = `<div class="empty-state">Elige una fecha o escribe folio/placa para consultar historial pasado.</div>`;
        return;
    }

    const combined = [
        ...Object.values(state.datosCitas || {}),
        ...Object.values(state.datosAdicionalesTaller || {}),
        ...Object.values(state.datosKpiTaller || {})
    ].filter(c => c && typeof c === "object" && esCitaVisibleEnProgreso(c));

    const gestion = puedeGestionar();
    const matches = combined.filter(c => {
        if (!gestion && String(c.tecnico || "").trim().toLowerCase() !== state.userRole) return false;
        const recInt = parseDMYInt(c.Fecha || c.fecha || c.ts_termino || c.ts_asignacion);
        if ((fromInt || toInt) && !recInt) return false;
        if (fromInt && recInt < fromInt) return false;
        if (toInt && recInt > toInt) return false;
        if (q) {
            const hay = normalizeText([c.Folio, c.Placas, c.Cliente, c.Vehiculo, c.tecnico, c.Servicio].join(" "));
            if (!hay.includes(q)) return false;
        }
        return true;
    }).slice(0, 24);

    out.innerHTML = matches.length
        ? matches.map(c => `
            <article class="car-card">
                <div class="car-top">
                    <div>
                        <div class="car-modelo">${escapeHtml(c.Vehiculo || "Unidad")}</div>
                        <div class="car-sub">Folio ${escapeHtml(c.Folio || "-")} · ${escapeHtml(c.Fecha || "-")}</div>
                    </div>
                    <span class="placa-pill">${escapeHtml(c.Placas || "S/P")}</span>
                </div>
                <div class="car-meta-grid">
                    <div><div class="meta-label">Cliente</div><div class="meta-val">${escapeHtml(c.Cliente || "-")}</div></div>
                    <div><div class="meta-label">Técnico</div><div class="meta-val">${escapeHtml(nombreTecnico(c.tecnico))}</div></div>
                    <div class="meta-item-full"><div class="meta-label">Estado</div><div class="meta-val">${escapeHtml(c.estado_taller || "Registrado")}</div></div>
                </div>
            </article>
        `).join("")
        : `<div class="empty-state">Sin resultados en ese rango de fechas.</div>`;
}
// #endregion

// #region 7.5 MOTOR DE DESTAJO SEMANAL (CONCILIACIÓN KPI_TALLER + ÓRDENES FACTURADAS + SÁBANA MO)
function construirDatasetDestajo() {
    // 1. Índice auxiliar de historial_completado (Prepiking) por Folio para rescatar VIN / OrdenReparacion
    const histPorFolio = new Map();
    Object.values(state.datosHistorialPrepiking || {}).forEach(h => {
        if (!h || !h.Folio) return;
        histPorFolio.set(String(h.Folio).trim(), h);
    });

    // 2. Índice de Órdenes Facturadas (todos los meses cargados en main)
    const ordPorOrden = new Map();
    const ordPorVin = new Map();
    const ordPorPlaca = new Map();

    Object.values(state.datosOrdenesFact || {}).forEach(mesObj => {
        if (!mesObj || !mesObj.ordenes) return;
        Object.values(mesObj.ordenes).forEach(ord => {
            if (!ord || !ord.orden) return;
            const dFac = parseFechaLocal(ord.fecha);
            const item = { ...ord, _fechaDate: dFac };

            const kOrd = normOrden(ord.orden);
            if (kOrd) ordPorOrden.set(kOrd, item);

            const kVin = normVin(ord.vin);
            if (kVin) {
                if (!ordPorVin.has(kVin)) ordPorVin.set(kVin, []);
                ordPorVin.get(kVin).push(item);
            }

            const kPl = normPlaca(ord.placas);
            if (kPl) {
                if (!ordPorPlaca.has(kPl)) ordPorPlaca.set(kPl, []);
                ordPorPlaca.get(kPl).push(item);
            }
        });
    });

    const buscarMejorOrden = (candidatos, fechaFinDate) => {
        if (!Array.isArray(candidatos) || candidatos.length === 0) return null;
        if (!fechaFinDate) return candidatos[candidatos.length - 1];

        const finMs = fechaFinDate.getTime();
        let mejor = null;
        let mejorDiff = Infinity;

        for (const ord of candidatos) {
            if (!ord._fechaDate) continue;
            const diffDias = (ord._fechaDate.getTime() - finMs) / 86400000;
            // Permitir desde 3 días antes (si se pre-facturó o cerró con desfase) hasta 45 días después
            if (diffDias >= -3 && diffDias <= 45) {
                const absDiff = Math.abs(diffDias);
                if (absDiff < mejorDiff) {
                    mejorDiff = absDiff;
                    mejor = ord;
                }
            }
        }
        return mejor;
    };

    // 3. Recolectar y deduplicar trabajos terminados de kpi_taller (+ terminados del día en citas_diarias)
    const trabajosPorClave = new Map();

    const registrarTrabajo = (rawKey, t, tsFallback) => {
        if (!t || typeof t !== "object") return;
        const tech = String(t.tecnico || "").trim().toLowerCase();
        if (!tech) return;

        const folio = String(t.Folio || String(rawKey).split("_")[0] || "").trim();
        let ts = Number(t.ts_termino || 0);
        if (!ts) {
            const parts = String(rawKey).split("_");
            if (parts.length >= 2) ts = parseInt(parts[parts.length - 1], 10) || 0;
        }
        if (!ts) ts = tsFallback || 0;

        const fechaFinDate = (ts > 100000000000 ? parseFechaLocal(ts) : null) || parseFechaLocal(t.Fecha);
        const dedupKey = t.es_adicional
            ? `${t.adicional_id || rawKey}_${tech}`
            : (folio ? `${folio}_${tech}` : `${rawKey}_${tech}`);

        const existente = trabajosPorClave.get(dedupKey);
        if (existente && existente.ts >= ts) return;

        const citaLive = folio ? state.datosCitas[folio] : null;
        const hist = folio ? histPorFolio.get(folio) : null;

        const vin = normVin(t.VIN || hist?.VIN || citaLive?.VIN);
        const placas = String(t.Placas || hist?.Placas || citaLive?.Placas || "").trim().toUpperCase();
        const placaNorm = normPlaca(placas);
        const ordenRep = normOrden(t.OrdenReparacion || hist?.OrdenReparacion || "");

        trabajosPorClave.set(dedupKey, {
            folio: folio || rawKey,
            tech,
            categoria: t.categoria || "",
            esMant: esCategoriaMantenimiento(t.categoria),
            vehiculo: t.Vehiculo || hist?.Vehiculo || citaLive?.Vehiculo || "-",
            cliente: t.Cliente || hist?.Cliente || citaLive?.Cliente || "",
            asesor: t.Asesor || hist?.Asesor || citaLive?.Asesor || "-",
            servicio: t.Servicio || hist?.Servicio || citaLive?.Servicio || "",
            adicionales: extraerAdicionales(t),
            vin,
            placas: placas || "S/P",
            placaNorm,
            ordenRep,
            ts,
            fechaFinDate
        });
    };

    Object.entries(state.datosKpiTaller || {}).forEach(([k, t]) => registrarTrabajo(k, t, 0));

    // Incluir trabajos marcados como terminados en citas_diarias y trabajos_adicionales_taller por si alguno aún no estaba en kpi_taller
    Object.entries(state.datosCitas || {}).forEach(([k, c]) => {
        if (c && c.estado_taller === "terminado" && c.tecnico) {
            registrarTrabajo(k, c, Date.now());
        }
    });
    Object.entries(state.datosAdicionalesTaller || {}).forEach(([k, c]) => {
        if (c && c.estado_taller === "terminado" && c.tecnico) {
            registrarTrabajo(k, c, Date.now());
        }
    });

    // 4. Conciliar cada trabajo con Órdenes Facturadas y Costos MO de Sábana
    const conciliados = [];
    for (const trab of trabajosPorClave.values()) {
        let ordMatch = null;
        if (trab.ordenRep && ordPorOrden.has(trab.ordenRep)) {
            ordMatch = ordPorOrden.get(trab.ordenRep);
        }
        if (!ordMatch && trab.vin && ordPorVin.has(trab.vin)) {
            ordMatch = buscarMejorOrden(ordPorVin.get(trab.vin), trab.fechaFinDate);
        }
        if (!ordMatch && trab.placaNorm && ordPorPlaca.has(trab.placaNorm)) {
            ordMatch = buscarMejorOrden(ordPorPlaca.get(trab.placaNorm), trab.fechaFinDate);
        }

        const facturado = Boolean(ordMatch);
        const fechaFactDate = ordMatch?._fechaDate || null;
        const corteFact = fechaFactDate ? obtenerCorteSemanal(fechaFactDate) : null;
        const corteFin = trab.fechaFinDate ? obtenerCorteSemanal(trab.fechaFinDate) : null;

        let costoMto = 0;
        let costoRep = 0;
        let costoTotal = 0;
        let tieneCostoSabana = false;
        let descSabana = "";

        if (facturado && ordMatch.factura) {
            const kFac = normFactura(ordMatch.factura);
            const sab = kFac ? state.costosMoMap.get(kFac) : null;
            if (sab) {
                costoMto = sab.costo_mto || 0;
                costoRep = sab.costo_rep || 0;
                costoTotal = sab.costo_total_mo || (costoMto + costoRep);
                tieneCostoSabana = true;
                descSabana = sab.descripcion_mto || "";
            }
        }

        conciliados.push({
            ...trab,
            facturado,
            ordenFact: ordMatch?.orden || "",
            factura: ordMatch?.factura || "",
            fechaFactDate,
            corteFactId: corteFact?.id || "",
            corteFinId: corteFin?.id || "",
            costoMto,
            costoRep,
            costoTotal,
            tieneCostoSabana,
            descSabana
        });
    }

    return conciliados;
}

function obtenerCortesDisponibles(conciliados) {
    const mapa = new Map();
    const hoy = new Date();
    // Siempre garantizar la semana actual y las 7 anteriores
    for (let i = 0; i < 8; i++) {
        const c = obtenerCorteSemanal(sumarDias(hoy, -i * 7));
        mapa.set(c.id, c);
    }
    // Agregar cualquier corte más antiguo que tenga registros facturados
    conciliados.forEach(item => {
        if (item.fechaFactDate) {
            const c = obtenerCorteSemanal(item.fechaFactDate);
            if (!mapa.has(c.id)) mapa.set(c.id, c);
        }
    });

    return Array.from(mapa.values()).sort((a, b) => b.inicioMs - a.inicioMs);
}

function resumirCorte(conciliados, corteId, techFilter = "") {
    const items = conciliados.filter(it => {
        if (techFilter && it.tech !== techFilter) return false;
        return it.esMant && it.facturado && it.corteFactId === corteId;
    });

    let monto = 0;
    let montoMto = 0;
    let montoRep = 0;
    let sinSabana = 0;

    items.forEach(it => {
        if (it.tieneCostoSabana) {
            monto += it.costoTotal;
            montoMto += it.costoMto;
            montoRep += it.costoRep;
        } else {
            sinSabana++;
        }
    });

    return {
        facturados: items.length,
        monto,
        montoMto,
        montoRep,
        sinSabana,
        items
    };
}

function sincronizarLepa(conciliadosPre = null) {
    if (!state.userRole) return;
    const conciliados = conciliadosPre || construirDatasetDestajo();
    const gestion = puedeGestionar();
    const techFiltro = gestion ? "" : state.userRole;

    const corteHoy = obtenerCorteSemanal(new Date());
    const cortePrev = obtenerCorteSemanal(sumarDias(corteHoy.inicio, -7));

    const resActual = resumirCorte(conciliados, corteHoy.id, techFiltro);
    const resPrev = resumirCorte(conciliados, cortePrev.id, techFiltro);

    const pendientesFacturar = conciliados.filter(it =>
        it.esMant && !it.facturado && (!techFiltro || it.tech === techFiltro)
    ).length;

    const resumenTecnicos = gestion
        ? TECNICOS.map(t => {
            const r = resumirCorte(conciliados, corteHoy.id, t.id);
            return { id: t.id, nombre: t.nombre, facturados: r.facturados, monto: r.monto };
        }).sort((a, b) => b.monto - a.monto)
        : [];

    actualizarLepaTaller({
        ...state.liveCounts,
        pendientesFacturar,
        corteActual: {
            id: corteHoy.id,
            etiquetaCorta: corteHoy.etiquetaCorta,
            pagoTexto: corteHoy.pagoTexto,
            ...resActual
        },
        corteAnteriorPorPagar: cortePrev.estado === "por_pagar"
            ? {
                id: cortePrev.id,
                etiquetaCorta: cortePrev.etiquetaCorta,
                pagoTexto: cortePrev.pagoTexto,
                ...resPrev
            }
            : null,
        resumenTecnicos
    });
}

function renderizarDestajo() {
    if (!state.userRole) return;
    const conciliados = construirDatasetDestajo();
    sincronizarLepa(conciliados);

    // Si la vista Destajo no está abierta, evitamos pintar las tablas de más (ahorra CPU)
    if (state.vistaActual !== "destajo") return;

    const gestion = puedeGestionar();
    const techFiltro = gestion ? state.destajoTechFilter : state.userRole;

    // 1. Poblar selector de cortes semanales
    const cortes = obtenerCortesDisponibles(conciliados);
    if (!state.destajoSemanaId || !cortes.some(c => c.id === state.destajoSemanaId)) {
        state.destajoSemanaId = cortes[0]?.id || obtenerCorteSemanal(new Date()).id;
    }

    const selSemana = document.getElementById("destajoSemanaSelect");
    selSemana.innerHTML = cortes.map(c => {
        const tag = c.estado === "en_curso" ? "En curso" : (c.estado === "por_pagar" ? "Por pagar" : "Pagado");
        return `<option value="${c.id}" ${c.id === state.destajoSemanaId ? "selected" : ""}>${c.etiquetaCorta} · ${tag}</option>`;
    }).join("");

    const corteSel = cortes.find(c => c.id === state.destajoSemanaId) || obtenerCorteSemanal(new Date());

    // 2. Estado del corte y barra meta
    const badgeEstado = document.getElementById("destajoEstadoCorte");
    badgeEstado.textContent = corteSel.estadoTexto;
    badgeEstado.className = `status-pill ${corteSel.estado === "en_curso" ? "asignado" : (corteSel.estado === "por_pagar" ? "confirmado" : "terminado")}`;

    document.getElementById("destajoPagoInfo").innerHTML =
        `Corte: <strong>${escapeHtml(corteSel.etiquetaCorta)}</strong> · Fecha de pago: <strong class="txt-ok">${escapeHtml(corteSel.pagoTexto)}</strong>`;

    const infoOrd = state.ultimaActOrdenes ? `Órdenes Fact.: ${state.ultimaActOrdenes}` : "Órdenes Fact.: sin cargar";
    const infoSab = state.sabanaTieneDatos ? `Sábana MO: ${state.costosMoMap.size} facturas` : "Sábana MO: pendiente";
    document.getElementById("destajoSyncInfo").textContent = `${infoOrd} · ${infoSab}`;

    // 3. Filtrar ÚNICAMENTE Mantenimientos Facturados del corte seleccionado
    const delUsuario = conciliados.filter(it => !techFiltro || it.tech === techFiltro);
    const mantFacturados = delUsuario
        .filter(it => it.esMant && it.facturado && it.corteFactId === corteSel.id)
        .sort((a, b) => (b.fechaFactDate?.getTime() || 0) - (a.fechaFactDate?.getTime() || 0));

    // 4. KPIs del corte (prácticos y directos)
    let totMo = 0;
    let totMto = 0;
    let totRep = 0;
    let conSabana = 0;
    let sinSabana = 0;

    mantFacturados.forEach(it => {
        if (it.tieneCostoSabana) {
            conSabana++;
            totMo += it.costoTotal;
            totMto += it.costoMto;
            totRep += it.costoRep;
        } else {
            sinSabana++;
        }
    });

    document.getElementById("destajoMontoTotal").textContent = FMT_MXN.format(totMo);
    document.getElementById("destajoMontoSub").textContent = sinSabana > 0
        ? `Pago ${corteSel.pagoTexto} · ${sinSabana} pendiente(s) de Sábana`
        : `Fecha de pago: ${corteSel.pagoTexto}`;
    document.getElementById("destajoMantFact").textContent = mantFacturados.length;
    document.getElementById("destajoDesgloseMo").textContent = `MO Mant: ${FMT_MXN.format(totMto)} · MO Rep: ${FMT_MXN.format(totRep)}`;

    // Mostrar/ocultar columna Técnico (solo visible cuando Jefe/Admin ve "Todos")
    const mostrarColTec = gestion && !techFiltro;
    document.querySelectorAll(".col-destajo-tec").forEach(el => el.classList.toggle("oculto", !mostrarColTec));

    // Tarjetas móviles (celular / tablet)
    const mobileCont = document.getElementById("destajoMobileCards");
    if (mantFacturados.length === 0) {
        mobileCont.innerHTML = `
            <div class="empty-state">
                <strong>Sin mantenimientos facturados en este corte</strong>
                Selecciona otra semana arriba o espera la actualización de facturación.
            </div>
        `;
    } else {
        mobileCont.innerHTML = mantFacturados.map(it => `
            <article class="destajo-m-card">
                <div class="destajo-m-top">
                    <div>
                        <div class="car-modelo">${escapeHtml(it.vehiculo)}</div>
                        <div class="car-sub">${escapeHtml(fechaADMY(it.fechaFactDate))} · ${escapeHtml(it.placas)}</div>
                    </div>
                    <div class="destajo-m-monto">
                        ${it.tieneCostoSabana ? FMT_MXN.format(it.costoTotal) : `<span class="status-pill confirmado">Sin Sábana</span>`}
                    </div>
                </div>
                <div class="destajo-m-meta">
                    <span>Ord: <strong>${escapeHtml(it.ordenFact || "-")}</strong> · Fac: ${escapeHtml(it.factura || "-")}</span>
                    ${mostrarColTec ? `<span>Téc: <strong>${escapeHtml(nombreTecnico(it.tech))}</strong></span>` : ""}
                </div>
                <div class="destajo-m-meta">
                    <span>${escapeHtml(it.descSabana || it.servicio || it.categoria)}</span>
                    ${it.tieneCostoSabana && it.costoRep > 0 ? `<span>Mant: ${FMT_MXN.format(it.costoMto)} + Rep: ${FMT_MXN.format(it.costoRep)}</span>` : ""}
                </div>
            </article>
        `).join("");
    }

    // Tabla escritorio
    const tbodyFact = document.getElementById("tbody-destajo-facturados");
    const colSpanFact = mostrarColTec ? 9 : 8;
    if (mantFacturados.length === 0) {
        tbodyFact.innerHTML = `
            <tr>
                <td colspan="${colSpanFact}" style="text-align:center; color:var(--texto-secundario); padding:24px;">
                    Sin mantenimientos facturados en este corte semanal.
                </td>
            </tr>
        `;
    } else {
        const rowsHtml = mantFacturados.map(it => {
            const celdaCosto = it.tieneCostoSabana
                ? `<td class="num-col">${FMT_MXN.format(it.costoMto)}</td>
                   <td class="num-col">${FMT_MXN.format(it.costoRep)}</td>
                   <td class="num-col money-strong">${FMT_MXN.format(it.costoTotal)}</td>`
                : `<td class="num-col" colspan="3"><span class="status-pill confirmado">Facturado · Sábana pendiente</span></td>`;

            return `
                <tr>
                    <td><strong>${escapeHtml(fechaADMY(it.fechaFactDate))}</strong></td>
                    <td>
                        <strong>${escapeHtml(it.ordenFact || "-")}</strong>
                        <span class="kpi-sub-txt">Fac: ${escapeHtml(it.factura || "-")}</span>
                    </td>
                    <td><span class="placa-pill">${escapeHtml(it.placas)}</span></td>
                    <td>
                        <strong>${escapeHtml(it.vehiculo)}</strong>
                        <span class="kpi-sub-txt">${escapeHtml(it.cliente)}</span>
                    </td>
                    <td>
                        <strong class="txt-ok">${escapeHtml(it.categoria)}</strong>
                        <span class="kpi-sub-txt">${escapeHtml(it.descSabana || it.servicio || "-")}</span>
                    </td>
                    ${mostrarColTec ? `<td><strong>${escapeHtml(nombreTecnico(it.tech))}</strong></td>` : ""}
                    ${celdaCosto}
                </tr>
            `;
        }).join("");

        tbodyFact.innerHTML = rowsHtml + `
            <tr class="row-total-destajo">
                <td colspan="${mostrarColTec ? 6 : 5}">TOTAL ESTIMADO A PAGAR (${mantFacturados.length} unidades)</td>
                <td class="num-col">${FMT_MXN.format(totMto)}</td>
                <td class="num-col">${FMT_MXN.format(totRep)}</td>
                <td class="num-col money-strong">${FMT_MXN.format(totMo)}</td>
            </tr>
        `;
    }
}
// #endregion

// #region 8. MODAL DE ASIGNACIÓN Y GESTIÓN DE ADICIONALES
function abrirModalAsignar(key) {
    const info = obtenerTrabajoPorKey(key);
    const cita = info?.cita;
    if (!cita) {
        mostrarToast("Esta unidad ya no está disponible.", "error");
        return;
    }

    state.asignandoKey = key;

    document.getElementById("asigResumenVehiculo").textContent =
        `${cita.es_adicional ? "⚡ ADICIONAL · " : ""}${cita.Vehiculo || "Vehículo"} · Placas ${cita.Placas || "S/P"} · Folio ${cita.Folio || key}`;

    document.getElementById("asigDetalleBox").innerHTML = `
        <div>
            <div class="meta-label">Cliente</div>
            <div class="meta-val">${escapeHtml(cita.Cliente || "-")}</div>
        </div>
        <div>
            <div class="meta-label">Asesor</div>
            <div class="meta-val">${escapeHtml(cita.Asesor || "-")}</div>
        </div>
        <div>
            <div class="meta-label">Cita</div>
            <div class="meta-val">${escapeHtml(`${cita.Fecha || "-"} · ${cita.Hora || "-"}`)}</div>
        </div>
        <div class="meta-item-full">
            <div class="meta-label">${cita.es_adicional ? "Trabajo adicional vendido" : "Servicio solicitado"}</div>
            <div class="meta-val servicio">${escapeHtml(cita.Servicio || "Sin descripción")}</div>
        </div>
    `;

    document.getElementById("asigCategoria").value = cita.es_adicional ? (cita.categoria || "Reparacion") : "";
    document.getElementById("asigTecnico").value = "";
    document.getElementById("asigDiagAdi").value = "";
    document.getElementById("asigNotas").value = cita.es_adicional ? (cita.adicional_notas || "") : "";
    document.getElementById("asigError").textContent = "";

    sincronizarChipsModalAsignar([]);
    document.getElementById("modalAsignar").classList.add("abierto");
    document.getElementById("asigCategoria").focus();
}

function sincronizarChipsModalAsignar(preservar) {
    const cont = document.getElementById("asigAdicionalesGrid");
    const seleccionados = Array.isArray(preservar)
        ? new Set(preservar)
        : new Set(Array.from(cont.querySelectorAll("input:checked")).map(i => i.value));

    if (state.listaAdicionales.length === 0) {
        cont.innerHTML = `<span style="font-size:0.78rem; color:var(--texto-secundario);">Sin adicionales configurados.</span>`;
        return;
    }

    cont.innerHTML = state.listaAdicionales.map(item => {
        const checked = seleccionados.has(item);
        return `
            <label class="chip-check ${checked ? "activo" : ""}">
                <input type="checkbox" value="${escapeHtml(item)}" ${checked ? "checked" : ""}>
                <span>${escapeHtml(item)}</span>
            </label>
        `;
    }).join("");
}

function cerrarModalAsignar() {
    state.asignandoKey = null;
    document.getElementById("modalAsignar").classList.remove("abierto");
}

function renderizarListaAdicionalesAdmin() {
    const cont = document.getElementById("listaAdicionalesAdmin");
    if (!cont) return;

    if (state.listaAdicionales.length === 0) {
        cont.innerHTML = `<div class="empty-state">No hay adicionales registrados.</div>`;
        return;
    }

    cont.innerHTML = state.listaAdicionales.map((item, idx) => `
        <div class="adicional-admin-item">
            <span>${escapeHtml(item)}</span>
            <button type="button" class="btn-mini danger" data-del-adicional="${idx}">Quitar</button>
        </div>
    `).join("");
}

function abrirModalAdicionales() {
    if (!state.isSuperAdmin) return;
    document.getElementById("inputNuevoAdicional").value = "";
    document.getElementById("adicionalError").textContent = "";
    renderizarListaAdicionalesAdmin();
    document.getElementById("modalAdicionales").classList.add("abierto");
    document.getElementById("inputNuevoAdicional").focus();
}
// #endregion

// #region 9. ACCIONES DE ESCRITURA EN FIREBASE
async function guardarAsignacion(e) {
    e.preventDefault();
    const key = state.asignandoKey;
    if (!key) return;
    const info = obtenerTrabajoPorKey(key);
    if (!info) return;

    const categoria = document.getElementById("asigCategoria").value;
    const tecnico = document.getElementById("asigTecnico").value;
    const notas = document.getElementById("asigNotas").value.trim();
    const diagAdi = document.getElementById("asigDiagAdi").value.trim();
    const seleccionados = Array.from(document.querySelectorAll("#asigAdicionalesGrid input:checked"))
        .map(chk => chk.value);

    const errBox = document.getElementById("asigError");
    if (!categoria || !tecnico) {
        errBox.textContent = "Selecciona una categoría de trabajo y un técnico.";
        return;
    }
    errBox.textContent = "";

    const btn = document.getElementById("btnConfirmarAsignar");
    btn.disabled = true;
    btn.textContent = "Asignando...";

    try {
        const rutaBase = `${info.nodo}/${key}`;
        const multi = {
            [`${rutaBase}/tecnico`]: tecnico,
            [`${rutaBase}/categoria`]: categoria,
            [`${rutaBase}/lineas_extra`]: notas,
            [`${rutaBase}/estado_taller`]: "asignado",
            [`${rutaBase}/hora_asignacion`]: horaActualTexto(),
            [`${rutaBase}/ts_asignacion`]: Date.now(),
            [`${rutaBase}/adicionales`]: {
                lista: seleccionados,
                diagnostico_adicional: diagAdi
            }
        };
        if (info.cita.adicional_mes && info.cita.adicional_id) {
            multi[`adicionales_vendidos/${info.cita.adicional_mes}/${info.cita.adicional_id}/estado_taller`] = "asignado";
        }
        await update(ref(db), multi);
        cerrarModalAsignar();
        mostrarToast(`Unidad asignada a ${nombreTecnico(tecnico)}.`, "ok");
    } catch (err) {
        console.error("Error asignando unidad:", err);
        errBox.textContent = "No se pudo guardar la asignación. Revisa tu conexión.";
    } finally {
        btn.disabled = false;
        btn.textContent = "Asignar a Bahía";
    }
}

async function ejecutarAccionUnidad(action, key, triggerBtn) {
    const info = obtenerTrabajoPorKey(key);
    const cita = info?.cita;
    if (!cita) {
        mostrarToast("La unidad ya no está disponible.", "error");
        return;
    }

    const rutaBase = `${info.nodo}/${key}`;
    const rutaEstadoAdic = (cita.adicional_mes && cita.adicional_id)
        ? `adicionales_vendidos/${cita.adicional_mes}/${cita.adicional_id}/estado_taller`
        : "";
    const folio = cita.Folio || key;
    const descUnidad = `${cita.es_adicional ? "Adicional de " : ""}${cita.Vehiculo || "Unidad"} (${cita.Placas || folio})`;

    if (action === "abrir-asignar") {
        abrirModalAsignar(key);
        return;
    }

    if (action === "mensaje") {
        abrirModalMensajeLepa({ ...cita, Folio: folio });
        return;
    }

    if (action === "confirmar") {
        triggerBtn.disabled = true;
        const ahora = Date.now();
        try {
            const multi = {
                [`${rutaBase}/estado_taller`]: "confirmado",
                [`${rutaBase}/hora_confirmacion`]: cita.hora_confirmacion || horaActualTexto(),
                [`${rutaBase}/ts_confirmacion`]: cita.ts_confirmacion || ahora,
                [`${rutaBase}/ts_ultimo_inicio`]: ahora,
                [`${rutaBase}/tiempo_trabajado_ms`]: Number(cita.tiempo_trabajado_ms || 0)
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "confirmado";
            await update(ref(db), multi);
            if (state.userRole !== "jefe" && !state.isSuperAdmin) {
                const techId = String(cita.tecnico || state.userRole).trim().toLowerCase();
                await actualizarEstadoUnidadTaller({
                    cita: { ...cita, Folio: folio },
                    responsableId: `taller:${techId}`,
                    responsableNombre: `${nombreTecnico(techId)} · Técnico`,
                    responsableRol: "tecnico",
                    estadoActual: "Trabajando en Bahía",
                    ultimoReporte: "Unidad aceptada en bahía"
                }).catch(() => {});
            }
            mostrarToast("Trabajo aceptado. ¡Éxito en bahía!", "ok");
        } catch (err) {
            console.error(err);
            mostrarToast("No se pudo aceptar el trabajo.", "error");
            triggerBtn.disabled = false;
        }
        return;
    }

    if (action === "pausar") {
        abrirModalNotaTecnico(key, "pausa");
        return;
    }

    if (action === "reanudar") {
        triggerBtn.disabled = true;
        const ahora = Date.now();
        const horaStr = horaActualTexto();
        const prevBit = Array.isArray(cita.bitacora_taller) ? cita.bitacora_taller : [];
        const nuevaBit = [
            ...prevBit,
            {
                tipo: "reanudar",
                motivo: "",
                comentario: "Trabajo reanudado en bahía",
                tecnico: nombreTecnico(cita.tecnico || state.userRole),
                hora: horaStr,
                fecha: new Date().toLocaleDateString("es-MX"),
                ts: ahora,
                minutos_acumulados: Math.round(Number(cita.tiempo_trabajado_ms || 0) / 60000)
            }
        ];
        try {
            const multi = {
                [`${rutaBase}/estado_taller`]: "confirmado",
                [`${rutaBase}/ts_ultimo_inicio`]: ahora,
                [`${rutaBase}/pausa_motivo`]: null,
                [`${rutaBase}/pausa_hora`]: null,
                [`${rutaBase}/pausa_ts`]: null,
                [`${rutaBase}/bitacora_taller`]: nuevaBit
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "confirmado";
            await update(ref(db), multi);
            if (state.userRole !== "jefe" && !state.isSuperAdmin) {
                const techId = String(cita.tecnico || state.userRole).trim().toLowerCase();
                await actualizarEstadoUnidadTaller({
                    cita: { ...cita, Folio: folio },
                    responsableId: `taller:${techId}`,
                    responsableNombre: `${nombreTecnico(techId)} · Técnico`,
                    responsableRol: "tecnico",
                    estadoActual: "Trabajando en Bahía",
                    ultimoReporte: "Trabajo reanudado en bahía"
                }).catch(() => {});
            }
            mostrarToast("Trabajo reanudado. Reloj activo nuevamente.", "ok");
        } catch (err) {
            console.error(err);
            mostrarToast("No se pudo reanudar el trabajo.", "error");
            triggerBtn.disabled = false;
        }
        return;
    }

    if (action === "rechazar") {
        const ok = await pedirConfirmacion({
            titulo: "Devolver unidad a Recepción",
            mensaje: `¿Seguro que deseas devolver ${descUnidad}? Regresará a la lista de espera del Jefe de Taller.`,
            textoOk: "Sí, devolver",
            variante: "danger"
        });
        if (!ok) return;

        triggerBtn.disabled = true;
        try {
            const multi = {
                [`${rutaBase}/tecnico`]: "",
                [`${rutaBase}/categoria`]: cita.es_adicional ? "Reparacion" : "",
                [`${rutaBase}/lineas_extra`]: "",
                [`${rutaBase}/adicionales`]: null,
                [`${rutaBase}/hora_asignacion`]: null,
                [`${rutaBase}/hora_confirmacion`]: null,
                [`${rutaBase}/ts_asignacion`]: null,
                [`${rutaBase}/ts_confirmacion`]: null,
                [`${rutaBase}/estado_taller`]: "rechazado"
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "espera";
            await update(ref(db), multi);
            if (state.userRole !== "jefe" && !state.isSuperAdmin) {
                await actualizarEstadoUnidadTaller({
                    cita: { ...cita, Folio: folio },
                    responsableId: "taller:jefe",
                    responsableNombre: "Jefe de Taller",
                    responsableRol: "jefe",
                    estadoActual: "En Espera de Bahía",
                    ultimoReporte: "Devuelto por técnico a Recepción"
                }).catch(() => {});
            }
            mostrarToast("Unidad devuelta a Recepción.", "");
        } catch (err) {
            console.error(err);
            mostrarToast("No se pudo devolver la unidad.", "error");
            triggerBtn.disabled = false;
        }
        return;
    }

    if (action === "desasignar") {
        const ok = await pedirConfirmacion({
            titulo: "Desasignar vehículo",
            mensaje: `¿Deseas quitar ${descUnidad} al técnico ${nombreTecnico(cita.tecnico)} y devolverlo a Espera?`,
            textoOk: "Desasignar",
            variante: "warn"
        });
        if (!ok) return;

        triggerBtn.disabled = true;
        try {
            const multi = {
                [`${rutaBase}/tecnico`]: "",
                [`${rutaBase}/categoria`]: cita.es_adicional ? "Reparacion" : "",
                [`${rutaBase}/lineas_extra`]: "",
                [`${rutaBase}/adicionales`]: null,
                [`${rutaBase}/hora_asignacion`]: null,
                [`${rutaBase}/hora_confirmacion`]: null,
                [`${rutaBase}/ts_asignacion`]: null,
                [`${rutaBase}/ts_confirmacion`]: null,
                [`${rutaBase}/estado_taller`]: ""
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "espera";
            await update(ref(db), multi);
            mostrarToast("Unidad regresada a Espera.", "");
        } catch (err) {
            console.error(err);
            mostrarToast("No se pudo desasignar la unidad.", "error");
            triggerBtn.disabled = false;
        }
        return;
    }

    if (action === "terminar") {
        abrirModalNotaTecnico(key, "termino");
        return;
    }

    if (action === "revertir") {
        const ok = await pedirConfirmacion({
            titulo: "Revertir a Trabajando",
            mensaje: `¿Deseas regresar ${descUnidad} a la zona de Bahías en estado TRABAJANDO?`,
            textoOk: "Revertir",
            variante: "warn"
        });
        if (!ok) return;

        triggerBtn.disabled = true;
        try {
            const multi = {
                [`${rutaBase}/estado_taller`]: "confirmado",
                [`${rutaBase}/hora_termino`]: null,
                [`${rutaBase}/ts_termino`]: null
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "confirmado";
            await update(ref(db), multi);
            mostrarToast("Unidad devuelta a Bahías.", "");
        } catch (err) {
            console.error(err);
            mostrarToast("No se pudo revertir el registro.", "error");
            triggerBtn.disabled = false;
        }
        return;
    }

    if (action === "archivar") {
        const ok = await pedirConfirmacion({
            titulo: "Ocultar del tablero",
            mensaje: `¿Deseas ocultar permanentemente ${descUnidad} de este tablero de taller? (No afectará Prepiking ni el historial KPI).`,
            textoOk: "Ocultar registro",
            variante: "danger"
        });
        if (!ok) return;

        triggerBtn.disabled = true;
        try {
            await update(ref(db, rutaBase), {
                estado_taller: "archivado"
            });
            mostrarToast("Registro ocultado del tablero.", "");
        } catch (err) {
            console.error(err);
            mostrarToast("No se pudo ocultar el registro.", "error");
            triggerBtn.disabled = false;
        }
    }
}
// #endregion

// #region 10. EVENTOS DE INTERFAZ Y ARRANQUE
function registrarEventos() {
    // Login
    document.getElementById("loginForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const user = document.getElementById("loginUser").value;
        const pin = document.getElementById("loginPin").value.trim();
        const estado = document.getElementById("loginEstado");
        const perfil = USUARIOS[user];

        if (!perfil) {
            estado.className = "portal-aviso error";
            estado.textContent = "Usuario no válido.";
            return;
        }

        if (pin === perfil.pin || pin === PIN_SUPER_ADMIN) {
            estado.textContent = "";
            iniciarSesion(user, pin === PIN_SUPER_ADMIN);
        } else {
            estado.className = "portal-aviso error";
            estado.textContent = "PIN incorrecto. Verifica e intenta de nuevo.";
            document.getElementById("loginPin").value = "";
            document.getElementById("loginPin").focus();
        }
    });

    // Salir
    document.getElementById("btnSalirDock").addEventListener("click", cerrarSesion);
    document.getElementById("btnSalirBar").addEventListener("click", cerrarSesion);

    // Mensajería Oficial de Lepa
    document.getElementById("btnMensajesDock").addEventListener("click", abrirBandejaMensajesLepa);
    document.getElementById("btnMensajesBar").addEventListener("click", abrirBandejaMensajesLepa);

    // Cambio de vistas (Dock + Cápsula superior)
    document.querySelectorAll("[data-view]").forEach(btn => {
        btn.addEventListener("click", () => cambiarVista(btn.dataset.view));
    });

    // Retraer dock
    const dockMenu = document.getElementById("dockMenu");
    const areaTrabajo = document.getElementById("areaTrabajo");
    document.getElementById("btnToggleDock").addEventListener("click", () => {
        const escondido = dockMenu.classList.toggle("escondido");
        areaTrabajo.classList.toggle("dock-oculto", escondido);
    });

    // Panel de zoom
    const configPanel = document.getElementById("configPanel");
    const toggleConfig = () => configPanel.classList.toggle("oculto");
    document.getElementById("btnConfigTabla").addEventListener("click", toggleConfig);
    document.getElementById("btnConfigTablaBar").addEventListener("click", toggleConfig);
    document.getElementById("configCerrar").addEventListener("click", () => configPanel.classList.add("oculto"));

    // Filtros Recepción
    document.getElementById("filtroEsperaPills").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-filter-espera]");
        if (!btn) return;
        state.filtroEspera = btn.dataset.filterEspera;
        document.querySelectorAll("[data-filter-espera]").forEach(b => b.classList.toggle("activo", b === btn));
        renderizarTaller();
    });

    // Filtros Bahías
    document.getElementById("filtroBahiasEstado").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-filter-bahia]");
        if (!btn) return;
        state.filtroBahiaEstado = btn.dataset.filterBahia;
        document.querySelectorAll("[data-filter-bahia]").forEach(b => b.classList.toggle("activo", b === btn));
        renderizarTaller();
    });

    document.getElementById("filtroBahiasTecnico").addEventListener("change", (e) => {
        state.filtroBahiaTecnico = e.target.value;
        renderizarTaller();
    });

    // Buscador y filtro KPI (con debounce ligero)
    let searchTimer = null;
    document.getElementById("kpiSearch").addEventListener("input", (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            state.kpiSearch = e.target.value;
            renderizarTaller();
        }, 120);
    });

    document.getElementById("kpiTechFilter").addEventListener("change", (e) => {
        state.kpiTechFilter = e.target.value;
        renderizarTaller();
    });

    // Controles Destajo Semanal
    document.getElementById("destajoSemanaSelect").addEventListener("change", (e) => {
        state.destajoSemanaId = e.target.value;
        renderizarDestajo();
    });

    document.getElementById("destajoTechFilter").addEventListener("change", (e) => {
        state.destajoTechFilter = e.target.value;
        renderizarDestajo();
    });

    // Delegación única para botones de tarjetas y tabla KPI
    document.getElementById("areaTrabajo").addEventListener("click", (e) => {
        const pausaBtn = e.target.closest("[data-pausa-act][data-pid]");
        if (pausaBtn && !pausaBtn.disabled) {
            ejecutarAccionPausa(pausaBtn.dataset.pausaAct, pausaBtn.dataset.pid);
            return;
        }
        const btn = e.target.closest("[data-action][data-key]");
        if (!btn || btn.disabled) return;
        ejecutarAccionUnidad(btn.dataset.action, btn.dataset.key, btn);
    });

    // R2: Actualizar ahora + Buscador de fechas anteriores
    document.getElementById("btnActualizarAhoraTaller")?.addEventListener("click", () => {
        state.poller?.refreshNow({ force: true });
        state.tasksPanel?.refresh();
        state.gaeseonPanel?.refresh();
    });
    document.getElementById("btnToggleHistTaller")?.addEventListener("click", () => {
        state.histOpen = !state.histOpen;
        document.getElementById("tallerHistPanel")?.classList.toggle("oculto", !state.histOpen);
        renderizarHistorialTaller();
    });
    document.getElementById("btnTallerHistApply")?.addEventListener("click", async () => {
        state.histQuery = {
            fromISO: document.getElementById("tallerHistFrom")?.value || "",
            toISO: document.getElementById("tallerHistTo")?.value || "",
            text: document.getElementById("tallerHistQuery")?.value || ""
        };
        await sincronizarDatosPesadosTaller();
        renderizarHistorialTaller();
    });
    document.getElementById("btnTallerHistClear")?.addEventListener("click", () => {
        state.histOpen = false;
        state.histQuery = { fromISO: "", toISO: "", text: "" };
        if (document.getElementById("tallerHistFrom")) document.getElementById("tallerHistFrom").value = "";
        if (document.getElementById("tallerHistTo")) document.getElementById("tallerHistTo").value = "";
        if (document.getElementById("tallerHistQuery")) document.getElementById("tallerHistQuery").value = "";
        document.getElementById("tallerHistPanel")?.classList.add("oculto");
    });

    // Modal Asignar
    document.getElementById("formAsignar").addEventListener("submit", guardarAsignacion);
    document.getElementById("btnCerrarAsignar").addEventListener("click", cerrarModalAsignar);
    document.getElementById("btnCancelarAsignar").addEventListener("click", cerrarModalAsignar);
    document.getElementById("asigAdicionalesGrid").addEventListener("change", (e) => {
        const chk = e.target.closest("input[type='checkbox']");
        if (!chk) return;
        chk.closest(".chip-check")?.classList.toggle("activo", chk.checked);
    });

    // Modal Admin Adicionales
    document.getElementById("btnAdminAdicionalesDock").addEventListener("click", abrirModalAdicionales);
    document.getElementById("btnAdminAdicionalesBar").addEventListener("click", abrirModalAdicionales);
    const cerrarAdicionales = () => document.getElementById("modalAdicionales").classList.remove("abierto");
    document.getElementById("btnCerrarAdicionales").addEventListener("click", cerrarAdicionales);
    document.getElementById("btnListoAdicionales").addEventListener("click", cerrarAdicionales);

    document.getElementById("formNuevoAdicional").addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = document.getElementById("inputNuevoAdicional");
        const err = document.getElementById("adicionalError");
        const nombre = input.value.trim();

        if (!nombre) {
            err.className = "portal-aviso error";
            err.textContent = "Escribe el nombre del trabajo adicional.";
            return;
        }
        const existe = state.listaAdicionales.some(item => item.toLowerCase() === nombre.toLowerCase());
        if (existe) {
            err.className = "portal-aviso error";
            err.textContent = "Ese adicional ya existe en el catálogo.";
            return;
        }

        const btn = document.getElementById("btnGuardarAdicional");
        btn.disabled = true;
        const nuevaLista = [...state.listaAdicionales, nombre];
        try {
            await set(ref(db, "config_taller/adicionales"), nuevaLista);
            input.value = "";
            err.className = "portal-aviso ok";
            err.textContent = "Adicional agregado.";
        } catch (ex) {
            console.error(ex);
            err.className = "portal-aviso error";
            err.textContent = "No se pudo guardar en Firebase.";
        } finally {
            btn.disabled = false;
            input.focus();
        }
    });

    document.getElementById("listaAdicionalesAdmin").addEventListener("click", async (e) => {
        const btn = e.target.closest("[data-del-adicional]");
        if (!btn) return;
        const idx = parseInt(btn.dataset.delAdicional, 10);
        if (Number.isNaN(idx) || idx < 0 || idx >= state.listaAdicionales.length) return;

        btn.disabled = true;
        const nuevaLista = state.listaAdicionales.filter((_, i) => i !== idx);
        try {
            await set(ref(db, "config_taller/adicionales"), nuevaLista);
            mostrarToast("Adicional eliminado.", "");
        } catch (ex) {
            console.error(ex);
            mostrarToast("No se pudo eliminar el adicional.", "error");
            btn.disabled = false;
        }
    });

    // Modal Confirmación
    document.getElementById("btnConfirmOk").addEventListener("click", () => cerrarConfirmacion(true));
    document.getElementById("btnConfirmCancel").addEventListener("click", () => cerrarConfirmacion(false));

    // Modal Nota Técnico (Pausar / Terminar con Dictado por Voz)
    document.getElementById("formNotaTecnico")?.addEventListener("submit", guardarNotaTecnico);
    document.getElementById("btnCerrarNotaTec")?.addEventListener("click", cerrarModalNotaTecnico);
    document.getElementById("btnCancelarNotaTec")?.addEventListener("click", cerrarModalNotaTecnico);
    document.getElementById("btnVozNotaTec")?.addEventListener("click", alternarDictadoVozTaller);
    document.getElementById("notaTecMotivosChips")?.addEventListener("click", (e) => {
        const chip = e.target.closest(".chip-motivo-pausa");
        if (!chip) return;
        document.querySelectorAll("#notaTecMotivosChips .chip-motivo-pausa").forEach(c => c.classList.remove("activo"));
        chip.classList.add("activo");
        notaTecState.motivo = chip.dataset.motivo || "";
        document.getElementById("notaTecError").textContent = "";
    });

    // Cerrar modales al hacer clic fuera o con Escape
    document.querySelectorAll(".fondo-modal").forEach(overlay => {
        overlay.addEventListener("click", (e) => {
            if (e.target !== overlay) return;
            if (overlay.id === "modalConfirm") cerrarConfirmacion(false);
            else if (overlay.id === "modalAsignar") cerrarModalAsignar();
            else if (overlay.id === "modalNotaTecnico") cerrarModalNotaTecnico();
            else overlay.classList.remove("abierto");
        });
    });

    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        if (document.getElementById("modalConfirm").classList.contains("abierto")) cerrarConfirmacion(false);
        else if (document.getElementById("modalNotaTecnico")?.classList.contains("abierto")) cerrarModalNotaTecnico();
        else if (document.getElementById("modalAsignar").classList.contains("abierto")) cerrarModalAsignar();
        else if (document.getElementById("modalAdicionales").classList.contains("abierto")) {
            document.getElementById("modalAdicionales").classList.remove("abierto");
        }
        configPanel.classList.add("oculto");
    });
}

// #region 9.5 CONTROLISTA DE TIEMPOS: PAUSA, TÉRMINO Y DICTADO POR VOZ
const notaTecState = {
    key: null,
    modo: "termino", // "pausa" | "termino"
    obligatorio: false,
    motivo: "",
    recognition: null,
    escuchando: false
};

function requiereComentarioVoz(cita) {
    if (!cita) return false;
    const cat = String(cita.categoria || "").trim();
    if (cat && !esCategoriaMantenimiento(cat)) return true;
    const serv = String(cita.Servicio || cita.servicio || "").toUpperCase();
    return /DIAGN|REPARA|FALLA|RUIDO|CHECK|GARANT/.test(serv) && !esCategoriaMantenimiento(cat);
}

function detenerDictadoVozTaller() {
    if (notaTecState.recognition) {
        try { notaTecState.recognition.stop(); } catch { /* noop */ }
        notaTecState.recognition = null;
    }
    notaTecState.escuchando = false;
    const btn = document.getElementById("btnVozNotaTec");
    if (btn) {
        btn.classList.remove("escuchando");
        btn.textContent = "🎙️ Dictar por voz";
    }
}

function alternarDictadoVozTaller() {
    if (notaTecState.escuchando) {
        detenerDictadoVozTaller();
        return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const estEl = document.getElementById("notaTecVozEstado");
    if (!SR) {
        if (estEl) estEl.textContent = "Tu navegador no soporta dictado por voz. Escribe el comentario en el cuadro.";
        mostrarToast("Usa Chrome o Edge para dictado por voz, o escribe el comentario.", "error");
        return;
    }

    const rec = new SR();
    rec.lang = "es-MX";
    rec.continuous = true;
    rec.interimResults = true;

    const textarea = document.getElementById("notaTecTexto");
    const baseText = (textarea?.value || "").trim();
    let textoConfirmado = baseText ? baseText + " " : "";

    rec.onstart = () => {
        notaTecState.escuchando = true;
        const btn = document.getElementById("btnVozNotaTec");
        if (btn) {
            btn.classList.add("escuchando");
            btn.textContent = "⏹ Detener dictado";
        }
        if (estEl) estEl.textContent = "🔴 Escuchando… habla claro cerca del micrófono.";
    };

    rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const tr = event.results[i][0].transcript;
            if (event.results[i].isFinal) textoConfirmado += tr.trim() + " ";
            else interim += tr;
        }
        if (textarea) textarea.value = (textoConfirmado + interim).trim();
    };

    rec.onerror = (ev) => {
        if (estEl) estEl.textContent = `Error de micrófono (${ev.error || "permiso"}). Puedes escribir directamente.`;
        detenerDictadoVozTaller();
    };

    rec.onend = () => {
        if (notaTecState.escuchando) {
            detenerDictadoVozTaller();
            if (estEl) estEl.textContent = "Dictado finalizado. Revisa el texto o vuelve a tocar el micrófono.";
        }
    };

    notaTecState.recognition = rec;
    try { rec.start(); } catch { detenerDictadoVozTaller(); }
}

function abrirModalNotaTecnico(key, modo) {
    const info = obtenerTrabajoPorKey(key);
    const cita = info?.cita;
    if (!cita) {
        mostrarToast("La unidad ya no está disponible.", "error");
        return;
    }

    detenerDictadoVozTaller();
    notaTecState.key = key;
    notaTecState.modo = modo;
    notaTecState.motivo = "";
    notaTecState.obligatorio = requiereComentarioVoz(cita);

    const esPausa = modo === "pausa";
    const folio = cita.Folio || key;
    const cat = cita.categoria || "Sin categoría";

    document.getElementById("notaTecTitulo").textContent = esPausa
        ? "⏸ Pausar Trabajo — Control de Tiempos"
        : "✓ Finalizar Trabajo — Reporte Técnico";
    document.getElementById("notaTecResumen").textContent =
        `${cita.Vehiculo || "Unidad"} · Placas ${cita.Placas || "S/P"} · Folio ${folio} · ${cat}`;

    const banner = document.getElementById("notaTecObligBanner");
    if (banner) {
        banner.className = `nota-oblig-banner ${notaTecState.obligatorio ? "" : "opcional"}`;
        banner.textContent = notaTecState.obligatorio
            ? "🎙️ Obligatorio (Reparación / Diagnóstico): dicta por voz o escribe qué encontraste o qué falta (mínimo 10 caracteres)."
            : "✓ Opcional (Mantenimiento): puedes dictar una observación si lo deseas o guardar directo.";
    }

    const motWrap = document.getElementById("notaTecMotivoWrap");
    if (motWrap) motWrap.classList.toggle("oculto", !esPausa);
    document.querySelectorAll("#notaTecMotivosChips .chip-motivo-pausa").forEach(c => c.classList.remove("activo"));

    const txt = document.getElementById("notaTecTexto");
    if (txt) txt.value = "";
    document.getElementById("notaTecError").textContent = "";
    const estEl = document.getElementById("notaTecVozEstado");
    if (estEl) estEl.textContent = "Toca el micrófono para dictar lo que diagnosticaste o reparaste (también puedes escribir o corregir).";

    const btnSubmit = document.getElementById("btnConfirmarNotaTec");
    if (btnSubmit) btnSubmit.textContent = esPausa ? "⏸ Confirmar Pausa" : "✓ Marcar Terminado";

    document.getElementById("modalNotaTecnico").classList.add("abierto");
}

function cerrarModalNotaTecnico() {
    detenerDictadoVozTaller();
    notaTecState.key = null;
    document.getElementById("modalNotaTecnico")?.classList.remove("abierto");
}

async function guardarNotaTecnico(e) {
    e.preventDefault();
    detenerDictadoVozTaller();

    const key = notaTecState.key;
    const modo = notaTecState.modo;
    const info = obtenerTrabajoPorKey(key);
    const cita = info?.cita;
    if (!cita) {
        cerrarModalNotaTecnico();
        return;
    }

    const esPausa = modo === "pausa";
    const errEl = document.getElementById("notaTecError");
    const comentario = (document.getElementById("notaTecTexto")?.value || "").trim();

    if (esPausa && !notaTecState.motivo) {
        errEl.textContent = "Selecciona un motivo de pausa para el control de tiempos.";
        return;
    }
    if (notaTecState.obligatorio && comentario.length < 10) {
        errEl.textContent = "En Reparación/Diagnóstico el comentario técnico es obligatorio (mínimo 10 caracteres). Usa el micrófono 🎙️ o escríbelo.";
        return;
    }
    errEl.textContent = "";

    const btn = document.getElementById("btnConfirmarNotaTec");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    const ahora = Date.now();
    const horaStr = horaActualTexto();
    const fechaStr = new Date().toLocaleDateString("es-MX");
    const rutaBase = `${info.nodo}/${key}`;
    const rutaEstadoAdic = (cita.adicional_mes && cita.adicional_id)
        ? `adicionales_vendidos/${cita.adicional_mes}/${cita.adicional_id}/estado_taller`
        : "";
    const folio = cita.Folio || key;
    const techNombre = nombreTecnico(cita.tecnico || state.userRole);

    // Calcular tiempo neto trabajado acumulado (excluyendo pausas)
    let tiempoAcumMs = Number(cita.tiempo_trabajado_ms || 0);
    if (cita.estado_taller === "confirmado") {
        const refIni = Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || cita.ts_asignacion || 0);
        if (refIni > 0 && ahora > refIni) {
            const tramo = ahora - refIni;
            if (tramo > 0 && tramo < 12 * 3600 * 1000) tiempoAcumMs += tramo;
        }
    }
    const minsAcum = Math.round(tiempoAcumMs / 60000);

    const prevBit = Array.isArray(cita.bitacora_taller) ? cita.bitacora_taller : [];
    const nuevaEntrada = {
        tipo: esPausa ? "pausa" : "termino",
        motivo: esPausa ? notaTecState.motivo : "Finalizado",
        comentario: comentario || (esPausa ? `Pausado: ${notaTecState.motivo}` : "Trabajo finalizado"),
        tecnico: techNombre,
        hora: horaStr,
        fecha: fechaStr,
        ts: ahora,
        minutos_acumulados: minsAcum
    };
    const nuevaBit = [...prevBit, nuevaEntrada];

    try {
        if (esPausa) {
            const asesorId = resolverAsesorIdDesdeCita(cita);
            const pausaPayload = buildPausePayload({
                folio,
                trabajoKey: key,
                nodoOrigen: info.nodo,
                cliente: cita.Cliente || "",
                vehiculo: cita.Vehiculo || "",
                placas: cita.Placas || "",
                asesorId,
                asesorNombre: cita.Asesor || "",
                tecnicoId: cita.tecnico || state.userRole,
                tecnicoNombre: techNombre,
                motivo: notaTecState.motivo,
                comentarioTecnico: nuevaEntrada.comentario,
                creadoPor: techNombre,
                nowMs: ahora
            });
            const pausaId = await rtdb.pushItem("pausas_taller_reprogramacion", pausaPayload);

            const multi = {
                [`${rutaBase}/estado_taller`]: "pausado",
                [`${rutaBase}/pausa_motivo`]: notaTecState.motivo,
                [`${rutaBase}/pausa_hora`]: horaStr,
                [`${rutaBase}/pausa_ts`]: ahora,
                [`${rutaBase}/tiempo_trabajado_ms`]: tiempoAcumMs,
                [`${rutaBase}/pausa_reprogramacion_id`]: pausaId,
                [`${rutaBase}/pausa_estado`]: "pausado_en_taller",
                [`${rutaBase}/ultimo_comentario_tecnico`]: nuevaEntrada.comentario,
                [`${rutaBase}/ultimo_evento_tecnico`]: "pausa",
                [`${rutaBase}/ultima_hora_comentario`]: `${fechaStr} ${horaStr}`,
                [`${rutaBase}/tecnico_ultimo_comentario`]: techNombre,
                [`${rutaBase}/bitacora_taller`]: nuevaBit
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "pausado";
            await update(ref(db), multi);

            const avisoPausaTxt = `Pausa rápida (${notaTecState.motivo}) en ${cita.Vehiculo || "Unidad"} (${cita.Placas || folio})${comentario ? `: ${comentario}` : ""}`;
            if (asesorId) {
                await rtdb.pushItem("mensajes_lepa", {
                    de: state.userRole === "jefe" ? "taller:jefe" : `taller:${state.userRole}`,
                    deNombre: techNombre,
                    para: asesorId,
                    paraNombre: cita.Asesor || "Asesor",
                    folio,
                    vehiculo: cita.Vehiculo || "",
                    placas: cita.Placas || "",
                    cliente: cita.Cliente || "",
                    texto: avisoPausaTxt,
                    tipoAlerta: "pausa_taller",
                    pausaId,
                    estado: "pendiente",
                    ts: ahora,
                    hora: horaStr
                }).catch(() => {});
            }
            if (state.userRole !== "jefe" && !state.isSuperAdmin) {
                await rtdb.pushItem("mensajes_lepa", {
                    de: `taller:${state.userRole}`,
                    deNombre: `${techNombre} · Técnico`,
                    para: "taller:jefe",
                    paraNombre: "Encargado de Taller",
                    folio,
                    vehiculo: cita.Vehiculo || "",
                    placas: cita.Placas || "",
                    cliente: cita.Cliente || "",
                    texto: avisoPausaTxt,
                    tipoAlerta: "pausa_taller",
                    pausaId,
                    estado: "pendiente",
                    ts: ahora,
                    hora: horaStr
                }).catch(() => {});
            }

            if (state.userRole !== "jefe" && !state.isSuperAdmin) {
                const techId = String(cita.tecnico || state.userRole).trim().toLowerCase();
                const motivo = notaTecState.motivo || "";
                const estadoPause = /refacci/i.test(motivo)
                    ? "Esperando Refacción"
                    : (`Pausado${motivo ? `: ${motivo}` : ""}`);
                await actualizarEstadoUnidadTaller({
                    cita: { ...cita, Folio: folio },
                    responsableId: `taller:${techId}`,
                    responsableNombre: `${nombreTecnico(techId)} · Técnico`,
                    responsableRol: "tecnico",
                    estadoActual: estadoPause,
                    ultimoReporte: comentario || (`Pausado: ${motivo}`)
                }).catch(() => {});
            }
            await sincronizarDatosPesadosTaller();
            cerrarModalNotaTecnico();
            mostrarToast(`Trabajo pausado (${notaTecState.motivo}). Reloj detenido en ${minsAcum} min.`, "ok");
        } else {
            const registroKpi = {
                ...cita,
                estado_taller: "terminado",
                hora_termino: horaStr,
                ts_termino: ahora,
                tiempo_trabajado_ms: tiempoAcumMs,
                ultimo_comentario_tecnico: comentario || cita.ultimo_comentario_tecnico || "",
                ultimo_evento_tecnico: "termino",
                ultima_hora_comentario: `${fechaStr} ${horaStr}`,
                tecnico_ultimo_comentario: techNombre,
                bitacora_taller: nuevaBit
            };
            const kpiKey = cita.es_adicional ? `${folio}_ADIC_${ahora}` : `${folio}_${ahora}`;
            const multi = {
                [`${rutaBase}/estado_taller`]: "terminado",
                [`${rutaBase}/hora_termino`]: horaStr,
                [`${rutaBase}/ts_termino`]: ahora,
                [`${rutaBase}/pausa_motivo`]: null,
                [`${rutaBase}/tiempo_trabajado_ms`]: tiempoAcumMs,
                [`${rutaBase}/ultimo_comentario_tecnico`]: registroKpi.ultimo_comentario_tecnico,
                [`${rutaBase}/ultimo_evento_tecnico`]: "termino",
                [`${rutaBase}/ultima_hora_comentario`]: `${fechaStr} ${horaStr}`,
                [`${rutaBase}/tecnico_ultimo_comentario`]: techNombre,
                [`${rutaBase}/bitacora_taller`]: nuevaBit,
                [`kpi_taller/${kpiKey}`]: registroKpi
            };
            if (rutaEstadoAdic) multi[rutaEstadoAdic] = "terminado";
            await update(ref(db), multi);
            if (state.userRole !== "jefe" && !state.isSuperAdmin) {
                const asesorRaw = String(cita.Asesor || cita.asesor || "").toUpperCase();
                let asesorId = "";
                let asesorNombre = "";
                if (asesorRaw.includes("JARED")) {
                    asesorId = "asesor:jared";
                    asesorNombre = "Luis Jared · Asesor";
                } else if (asesorRaw.includes("EUGENIA")) {
                    asesorId = "asesor:eugenia";
                    asesorNombre = "Eugenia Narcia · Asesora";
                }
                await actualizarEstadoUnidadTaller({
                    cita: { ...cita, Folio: folio },
                    responsableId: asesorId || "citas:control",
                    responsableNombre: asesorId ? asesorNombre : "Control de Citas",
                    responsableRol: asesorId ? "asesor" : "citas",
                    estadoActual: "Listo para Entrega",
                    ultimoReporte: comentario || "Trabajo finalizado en bahía"
                }).catch(() => {});
            }
            cerrarModalNotaTecnico();
            mostrarToast("Trabajo finalizado y registrado con reporte técnico.", "ok");
        }
    } catch (err) {
        console.error("Error guardando pausa/término técnico:", err);
        errEl.textContent = "No se pudo guardar en Firebase. Revisa tu conexión.";
    } finally {
        btn.disabled = false;
        btn.textContent = esPausa ? "⏸ Confirmar Pausa" : "✓ Marcar Terminado";
    }
}
// #endregion

function arrancar() {
    poblarSelectores();
    inicializarZoom();
    registrarEventos();

    // Restaurar sesión previa si existe
    try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (raw) {
            const sesion = JSON.parse(raw);
            if (sesion?.userRole && USUARIOS[sesion.userRole]) {
                iniciarSesion(sesion.userRole, Boolean(sesion.isSuperAdmin));
                return;
            }
        }
    } catch { /* sin sesión previa */ }

    document.getElementById("loginPin").focus();
}

arrancar();
// #endregion
