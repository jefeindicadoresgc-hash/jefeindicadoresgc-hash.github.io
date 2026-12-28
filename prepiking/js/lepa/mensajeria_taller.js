// ============================================================================
// MENSAJERÍA OFICIAL DE LEPA — MULTI-ÁREA
// (CITAS/CRM ↔ ASESORES ↔ REFACCIONES ↔ GARANTÍAS ↔ SINIESTROS ↔ ADMIN ↔ TALLER)
// Nodo compartido RTDB `mensajes_lepa` con limitToLast(60) para mínimo consumo Firebase.
// Soporta aviso flotante no bloqueante con sonido + dictado por voz (es-MX).
// ============================================================================
import { ref, onValue, push, set, update, query, orderByChild, limitToLast, onDisconnect } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";
import { generarSvgTortugaMini, normalizarPaletaTortuga } from "./lepa-avatar.js";

const DESTINATARIOS = [
    { id: "citas:control",    nombre: "Control de Citas · CRM",         grupo: "citas" },
    { id: "refacciones:area", nombre: "Refacciones",                    grupo: "refacciones" },
    { id: "garantias:area",   nombre: "Yulisa · Garantías",             grupo: "garantias" },
    { id: "siniestros:area",  nombre: "Williams · Siniestros / HyP",    grupo: "siniestros" },
    { id: "asesor:jared",     nombre: "Luis Jared · Asesor",            grupo: "asesor" },
    { id: "asesor:eugenia",   nombre: "Eugenia Narcia · Asesora",       grupo: "asesor" },
    { id: "admin:ordenes",    nombre: "Miguel · Admin Órdenes (YCA0)",  grupo: "admin" },
    { id: "admin:main",       nombre: "Administrador KPI (Main)",       grupo: "admin" },
    { id: "taller:jefe",      nombre: "Jefe de Taller · Asesor Técnico", grupo: "taller" },
    { id: "taller:daniel",    nombre: "Daniel · Técnico",               grupo: "taller" },
    { id: "taller:jorge",     nombre: "Jorge · Técnico",                grupo: "taller" },
    { id: "taller:luis",      nombre: "Luis · Técnico",                 grupo: "taller" }
];

const CHIPS_POR_ROL = {
    citas: {
        enviar: [
            "¿Tienen disponible kit/refacción para esta unidad?",
            "Cliente solicita cotización especial",
            "¿Aplica garantía o campaña para este VIN?",
            "¿Ya se puede citar esta unidad de Garantía/Siniestro?",
            "Cliente confirmó asistencia / adelanta llegada",
            "Favor de apoyar con estatus para avisar al cliente"
        ],
        responder: [
            "Enterado, ya le aviso al cliente",
            "Cita agendada / reagendada",
            "Le marco al cliente ahora mismo",
            "Recibido, gracias"
        ]
    },
    refacciones: {
        enviar: [
            "Pieza disponible en almacén",
            "Pieza llegó completa, lista para citar cliente",
            "Pedido llegó INCOMPLETO, confirmo faltante",
            "Pieza en backorder, confirmo fecha estimada",
            "Cotización lista y cargada en tablero",
            "Necesito VIN completo para verificar existencia"
        ],
        responder: [
            "Sí hay existencia en almacén",
            "Ya quedó confirmada la llegada de pieza",
            "En backorder, reviso fecha y confirmo",
            "Ya quedó cargada la cotización",
            "Recibido, lo reviso enseguida"
        ]
    },
    garantias: {
        enviar: [
            "Pieza en pedido, favor de confirmar fecha de llegada",
            "Pieza llegó, favor de citar al cliente para instalación",
            "Aplica garantía, favor de citar a revisión",
            "Garantía autorizada por planta",
            "Se requiere diagnóstico y evidencia fotográfica",
            "Favor de validar estatus de backorder en Refacciones"
        ],
        responder: [
            "Enterado, ya valido la póliza",
            "Sí procede en garantía",
            "Requiere revisión física en taller primero",
            "Ya quedó actualizado en Control de Órdenes",
            "Recibido, gracias"
        ]
    },
    siniestros: {
        enviar: [
            "Pieza de siniestro en pedido, ¿fecha estimada de llegada?",
            "¿Qué piezas faltan del pedido incompleto?",
            "Refacciones completas, favor de apoyar para citar al cliente",
            "Valuación autorizada por aseguradora, procedemos a pedido",
            "Cliente pregunta estatus de su unidad de siniestro",
            "Favor de confirmar si ya llegaron todas las refacciones"
        ],
        responder: [
            "Enterado, ya lo coordino con aseguradora/cliente",
            "Recibido, actualizo el estatus en Órdenes",
            "Ya le marco al cliente para programar ingreso",
            "Enterado del faltante, doy seguimiento",
            "Recibido, gracias"
        ]
    },
    admin: {
        enviar: [
            "Favor de actualizar comentario en esta orden",
            "¿Cuál es el estatus real de refacciones en esta orden?",
            "Favor de confirmar cita con el cliente",
            "Orden con días críticos, prioridad de seguimiento",
            "Favor de revisar si procede cancelación o sustitución"
        ],
        responder: [
            "Enterado, lo reviso en tablero",
            "Gracias por el seguimiento",
            "Autorizado, adelante",
            "Recibido"
        ]
    },
    asesor: {
        enviar: [
            "Cliente autorizó adicional",
            "Cliente NO autorizó adicional",
            "¿Tienen existencia de refacción para esta unidad?",
            "¿Apoyo para confirmar si aplica garantía?",
            "Cliente pregunta hora de entrega",
            "Unidad con prioridad (cliente esperando)"
        ],
        responder: [
            "Enterado, ya le cotizo al cliente",
            "Autorizado, adelante con el trabajo",
            "Le marco al cliente ahora mismo",
            "Voy a bahía en un momento",
            "Recibido, gracias"
        ]
    }
};

let dbRef = null;
let miId = "";
let miNombre = "";
let miRol = "asesor"; // citas | asesor | refacciones | garantias | siniestros | admin
let modoFlotante = true; // true = aviso flotante no bloqueante con sonido; false = bloqueante solo para Taller->Asesor
let mensajesCache = [];
let conversacionesCache = {};
let colaPendientes = [];
let mensajeActivo = null;
let sonidoTocado = new Set();
let contextoEnvio = null;
let unidadKeyModalActiva = "";
let domMontado = false;
let reconocimientoActivo = null;
let badgeCallback = null;
let unsubscribeMensajes = null;
let unsubscribeConversaciones = null;

const RESPONSABLES_UNIDAD_AREA = [
    { id: "asesor:jared",     nombre: "Luis Jared · Asesor",         rol: "asesor" },
    { id: "asesor:eugenia",   nombre: "Eugenia Narcia · Asesora",    rol: "asesor" },
    { id: "taller:jefe",      nombre: "Jefe de Taller",              rol: "jefe" },
    { id: "taller:daniel",    nombre: "Daniel · Técnico",            rol: "tecnico" },
    { id: "taller:jorge",     nombre: "Jorge · Técnico",             rol: "tecnico" },
    { id: "taller:luis",      nombre: "Luis · Técnico",              rol: "tecnico" },
    { id: "refacciones:area", nombre: "Refacciones",                 rol: "refacciones" },
    { id: "citas:control",    nombre: "Control de Citas · Entrega",  rol: "citas" }
];

const ESTADOS_UNIDAD_AREA = [
    "En Recepción",
    "En Espera de Bahía",
    "En Diagnóstico",
    "Trabajando en Bahía",
    "Pausado",
    "Esperando Refacción",
    "Esperando Autorización",
    "Listo para Entrega",
    "Entregado"
];

export function puedeEditarEstadoUnidad(rol, canalId = miId) {
    if (!canalId || canalId === "admin:main") return false;
    return rol === "asesor" || rol === "tecnico";
}

export function puedeComentarHilo(rol, canalId = miId) {
    if (!canalId || canalId === "admin:main") return false;
    return Boolean(rol);
}

export function esSoloLectura(rol, canalId = miId) {
    return canalId === "admin:main";
}

export function usuarioParticipaOAsignado(conv, msg, userId) {
    if (!userId || !conv) return false;
    const meta = conv.meta || {};
    const participantes = Array.isArray(meta.participantes) ? meta.participantes : [];
    const destinatarios = Array.isArray(msg?.destinatarios) ? msg.destinatarios : [];
    const responsableActual = String(meta.responsableActualId || "").trim();
    return participantes.includes(userId)
        || destinatarios.includes(userId)
        || (responsableActual !== "" && responsableActual === userId);
}

function inferirRolPorCanal(id) {
    const s = String(id || "").trim().toLowerCase();
    if (s === "taller:jefe") return "jefe";
    if (s.startsWith("taller:")) return "tecnico";
    if (s.startsWith("asesor:")) return "asesor";
    if (s.startsWith("refacciones:")) return "refacciones";
    if (s.startsWith("citas:")) return "citas";
    return "otro";
}

export function resolverEstadoUnidad(meta = {}, cita = null) {
    const m = meta || {};
    const tecCita = cita?.tecnico ? `taller:${String(cita.tecnico).trim().toLowerCase()}` : "";
    const aseRaw = String(cita?.Asesor || cita?.asesor || "").toUpperCase();
    const aseCita = aseRaw.includes("EUGENIA") ? "asesor:eugenia" : (aseRaw.includes("JARED") ? "asesor:jared" : "");

    const responsableId = String(m.responsableActualId || m.tecnicoId || tecCita || m.asesorId || aseCita || "").trim();
    const matchResp = RESPONSABLES_UNIDAD_AREA.find(r => r.id === responsableId);
    const responsableNombre = String(
        m.responsableActualNombre
        || m.tecnicoNombre
        || (tecCita ? nombreCorto(tecCita) : "")
        || m.asesorNombre
        || (aseCita ? nombreCorto(aseCita) : "")
        || matchResp?.nombre
        || (responsableId ? nombreDestino(responsableId) : "")
        || "Sin responsable asignado"
    ).trim();
    const responsableRol = String(m.responsableActualRol || matchResp?.rol || inferirRolPorCanal(responsableId)).trim();
    const estadoActual = String(
        m.estadoActual
        || ((m.tecnicoId || tecCita) ? "Asignado a Taller" : "En seguimiento")
    ).trim();
    const ultimoReporte = String(m.ultimoReporte || m.ultimoTexto || "Sin reporte registrado").trim();
    const actualizadoPorNombre = String(m.actualizadoPorNombre || m.ultimoDeNombre || "").trim();
    const actualizadoHora = String(m.actualizadoHora || m.ultimaHora || "").trim();

    return {
        responsableId,
        responsableNombre,
        responsableRol,
        estadoActual,
        ultimoReporte,
        actualizadoPorNombre,
        actualizadoHora
    };
}

function esc(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function horaAhora() {
    return new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function nombreDestino(id) {
    return DESTINATARIOS.find(d => d.id === id)?.nombre || id;
}

function nombreCorto(id) {
    if (id === "admin:main") return "Erick · KPI";
    return nombreDestino(id).split("·")[0].trim();
}

export function sanitizarUnidadKey(cita) {
    const fol = String(cita?.Folio || cita?.folio || cita?.orden || "").trim();
    const base = fol ? `U_${fol}` : `P_${String(cita?.Placas || cita?.placas || cita?.vin || Date.now()).trim()}`;
    return base.toUpperCase().replace(/[^A-Z0-9_-]/g, "_").replace(/_+/g, "_").slice(0, 64);
}

function paletaUsuarioActual() {
    try {
        return normalizarPaletaTortuga(localStorage.getItem("lepa_paleta_tortuga_v1") || "guao");
    } catch {
        return "guao";
    }
}

function avatarLepaMsg(alerta = false) {
    return generarSvgTortugaMini(alerta ? "atenta" : "saludar", paletaUsuarioActual());
}

function reproducirChime() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        [659.25, 880].forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.value = freq;
            const t0 = ctx.currentTime + i * 0.14;
            gain.gain.setValueAtTime(0.001, t0);
            gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.34);
        });
    } catch { /* autoplay bloqueado */ }
}

function detenerDictado() {
    if (reconocimientoActivo) {
        try { reconocimientoActivo.stop(); } catch { /* noop */ }
        reconocimientoActivo = null;
    }
    document.querySelectorAll(".lp-btn-voz").forEach(b => {
        b.classList.remove("escuchando");
        const lbl = b.querySelector(".voz-lbl");
        if (lbl) lbl.textContent = "Dictar por voz";
    });
}

function toggleVoz(textarea, btn, estadoEl) {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
        if (estadoEl) estadoEl.textContent = "Usa Chrome o Edge para dictado por voz, o escribe tu mensaje.";
        return;
    }
    if (reconocimientoActivo) {
        detenerDictado();
        return;
    }
    const rec = new SpeechRec();
    rec.lang = "es-MX";
    rec.continuous = false;
    rec.interimResults = true;
    const base = textarea.value.trim();
    reconocimientoActivo = rec;
    btn.classList.add("escuchando");
    const lbl = btn.querySelector(".voz-lbl");
    if (lbl) lbl.textContent = "Escuchando...";
    if (estadoEl) estadoEl.textContent = "Habla claro cerca del micrófono...";

    rec.onresult = (e) => {
        let trans = "";
        for (let i = 0; i < e.results.length; i++) trans += e.results[i][0].transcript;
        textarea.value = base ? `${base} ${trans.trim()}` : trans.trim();
    };
    rec.onerror = () => detenerDictado();
    rec.onend = () => {
        detenerDictado();
        if (estadoEl) estadoEl.textContent = "Texto listo para enviar.";
    };
    try { rec.start(); } catch { detenerDictado(); }
}

function inyectarEstilosBase() {
    if (document.getElementById("lp-msg-unified-css")) return;
    const st = document.createElement("style");
    st.id = "lp-msg-unified-css";
    st.textContent = `
        .lp-msg-overlay { display:none; position:fixed; inset:0; align-items:center; justify-content:center; padding:16px; z-index:12000; background:rgba(35,31,28,0.52); backdrop-filter:blur(4px); }
        .lp-msg-overlay.abierto { display:flex; }
        .lp-msg-card { width:100%; max-width:540px; max-height:90vh; overflow-y:auto; background:#f8f6f1; color:#231f1c; border:1px solid rgba(84,74,63,0.22); border-radius:18px; padding:20px; box-shadow:0 22px 52px rgba(24,24,24,0.24); font-family:inherit; }
        .lp-msg-head { display:flex; justify-content:space-between; align-items:center; gap:12px; padding-bottom:10px; margin-bottom:12px; border-bottom:1px solid rgba(84,74,63,0.16); }
        .lp-label { display:block; font-size:11px; font-weight:700; letter-spacing:0.4px; text-transform:uppercase; color:#6e655c; margin:8px 0 5px 0; }
        .lp-select, .lp-textarea { width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(84,74,63,0.22); background:#ffffff; color:#231f1c; font-family:inherit; font-size:13px; outline:none; }
        .lp-select:focus, .lp-textarea:focus { border-color:#231f1c; }
        .lp-voz-row { display:flex; justify-content:space-between; align-items:center; gap:8px; margin:10px 0 6px 0; }
        .lp-btn-voz { border:1px solid #bae6fd; background:#e0f2fe; color:#0369a1; border-radius:999px; padding:5px 12px; font-size:12px; font-weight:700; cursor:pointer; }
        .lp-btn-voz.escuchando { background:#722227; border-color:#722227; color:#ffffff; }
        .lp-chips { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:8px; }
        .lp-chip { border:1px solid rgba(84,74,63,0.2); background:#ffffff; color:#231f1c; border-radius:999px; padding:4px 10px; font-size:11.5px; font-weight:600; cursor:pointer; }
        .lp-chip:hover { background:#231f1c; color:#f7f5f0; }
        .lp-voz-est { min-height:16px; margin-top:4px; font-size:11.5px; font-weight:600; color:#6e655c; }
        .lp-btn-dark { background:#231f1c; color:#f7f5f0; border:1px solid #231f1c; border-radius:999px; padding:8px 16px; font-size:12px; font-weight:700; cursor:pointer; }
        .lp-btn-light { background:#ffffff; color:#231f1c; border:1px solid rgba(84,74,63,0.25); border-radius:999px; padding:8px 15px; font-size:12px; font-weight:600; cursor:pointer; }
        .lp-bandeja-lista { display:flex; flex-direction:column; gap:8px; max-height:360px; overflow-y:auto; }
        .lp-bandeja-it { padding:10px 12px; border-radius:12px; background:#ffffff; border:1px solid rgba(84,74,63,0.16); border-left:4px solid #231f1c; }
        .lp-bandeja-it.propio { border-left-color:#547a53; }
        .lp-bandeja-it.recibido { border-left-color:#0369a1; }

        /* Aviso Flotante NO bloqueante con sonido */
        .lp-float-card {
            display:none;
            position:fixed;
            right:18px;
            bottom:44px;
            width:min(390px, calc(100vw - 28px));
            max-height:80vh;
            overflow-y:auto;
            background:#fcfbf8;
            color:#231f1c;
            border:2px solid #231f1c;
            border-top:5px solid #c98a1c;
            border-radius:18px;
            padding:15px 16px;
            box-shadow:0 20px 48px rgba(24,24,24,0.28);
            z-index:22000;
            flex-direction:column;
            gap:10px;
            animation: lpFloatIn 0.28s cubic-bezier(0.22, 1.2, 0.36, 1);
        }
        .lp-float-card.abierto { display:flex; }
        .lp-float-tag { display:inline-block; font-size:10px; font-weight:800; letter-spacing:0.5px; padding:2px 8px; border-radius:999px; background:#c98a1c; color:#ffffff; }
        .lp-float-veh { padding:7px 10px; border-radius:10px; background:#f2efe8; font-size:12px; border:1px solid rgba(84,74,63,0.14); }
        .lp-float-texto { padding:11px 12px; border-radius:12px; background:#fff9eb; border:1px solid #e6c675; font-size:13.5px; font-weight:700; line-height:1.42; }
        .lp-float-actions { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .lp-float-min { background:none; border:none; font-size:15px; cursor:pointer; color:#6e655c; padding:2px 6px; }
        .lp-equipo-bar { display:flex; flex-wrap:wrap; gap:5px; padding:7px 9px; border-radius:10px; background:#eef4fc; border:1px solid #c7daf5; font-size:11px; font-weight:700; color:#002c5f; }
        .lp-equipo-pill { padding:2px 7px; border-radius:999px; background:#fff; border:1px solid #c7daf5; }
        .lp-hilo-box { max-height:135px; overflow-y:auto; display:flex; flex-direction:column; gap:5px; padding:7px; border-radius:10px; background:#f2efe8; border:1px solid rgba(84,74,63,0.14); }
        .lp-hilo-row { padding:6px 9px; border-radius:9px; background:#fff; border-left:3px solid #231f1c; font-size:12px; line-height:1.35; }
        .lp-hilo-row.propio { border-left-color:#256d47; background:#f3faf5; }
        .lp-hilo-head { display:flex; justify-content:space-between; font-size:10.5px; color:#6e655c; margin-bottom:2px; }
        .lp-sit-banner { padding:9px 11px; border-radius:11px; background:#eef4fc; border:1px solid #c7daf5; font-size:12px; }
        .lp-sit-grid { display:grid; grid-template-columns:1fr 1fr; gap:7px 10px; }
        .lp-sit-full { grid-column:1 / -1; }
        .lp-sit-lbl { display:block; font-size:10px; font-weight:700; text-transform:uppercase; color:#465a73; margin-bottom:1px; }
        .lp-sit-rol { display:inline-block; margin-left:4px; padding:1px 6px; border-radius:999px; background:#fff; border:1px solid #c7daf5; font-size:10px; font-weight:700; text-transform:uppercase; color:#002c5f; }
        .lp-unidad-panel { display:flex; flex-direction:column; gap:8px; margin-bottom:12px; }
        .lp-estado-ctrl { padding:10px 11px; border-radius:11px; background:#f2efe8; border:1px solid rgba(84,74,63,0.18); }
        .lp-estado-grid { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
        .lp-readonly-pill { padding:7px 10px; border-radius:10px; background:#f2efe8; border:1px solid rgba(84,74,63,0.2); font-size:11.5px; font-weight:700; color:#6e655c; text-align:center; }
        .oculto { display:none !important; }
        @keyframes lpFloatIn { 0% { opacity:0; transform:translateY(18px) scale(0.96); } 100% { opacity:1; transform:translateY(0) scale(1); } }
    `;
    document.head.appendChild(st);
}

function chipsDelRol() {
    return CHIPS_POR_ROL[miRol] || CHIPS_POR_ROL.asesor;
}

function montarDom() {
    if (domMontado) return;
    domMontado = true;
    inyectarEstilosBase();

    const chips = chipsDelRol();
    const root = document.createElement("div");
    root.id = "lepaMensajeriaAsesorRoot";
    root.innerHTML = `
        <!-- Modal Enviar Mensaje -->
        <div id="modalLepaAsesorEnviar" class="lp-msg-overlay">
            <div class="lp-msg-card">
                <div class="lp-msg-head">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span id="lpEnvAvatar">${avatarLepaMsg(false)}</span>
                        <div>
                            <h3 style="margin:0; font-size:1.08rem;">Mensaje Rápido · Lepa</h3>
                            <div id="lpAsesorEnvCtx" style="font-size:0.76rem; color:#6e655c;"></div>
                        </div>
                    </div>
                    <button type="button" id="lpCerrarEnv" style="background:none; border:none; font-size:1rem; cursor:pointer;">✕</button>
                </div>

                <div id="lpEnvUnidadPanel" class="lp-unidad-panel oculto">
                    <div id="lpEnvSituacion" class="lp-sit-banner"></div>
                    <div id="lpEnvEstadoControls" class="lp-estado-ctrl oculto"></div>
                    <div id="lpEnvHilo" class="lp-hilo-box oculto"></div>
                </div>

                <form id="lpFormEnviar" autocomplete="off">
                    <label class="lp-label" for="lpEnvDestino">Enviar a</label>
                    <select id="lpEnvDestino" class="lp-select"></select>

                    <label class="lp-label">Mensajes rápidos</label>
                    <div class="lp-chips" id="lpEnvChips">
                        ${chips.enviar.map(c => `<button type="button" class="lp-chip" data-lp-env="${esc(c)}">${esc(c)}</button>`).join("")}
                    </div>

                    <div class="lp-voz-row">
                        <label class="lp-label" for="lpEnvTexto" style="margin:0;">Mensaje *</label>
                        <button type="button" class="lp-btn-voz" id="lpBtnVozEnv">🎤 <span class="voz-lbl">Dictar por voz</span></button>
                    </div>
                    <textarea id="lpEnvTexto" class="lp-textarea" rows="3" placeholder="Escribe o dicta tu mensaje con el micrófono..."></textarea>
                    <div id="lpEnvEstado" class="lp-voz-est"></div>

                    <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:12px;">
                        <button type="button" class="lp-btn-light" id="lpCancelEnv">Cancelar</button>
                        <button type="submit" class="lp-btn-dark" id="lpSubmitEnv">Enviar Mensaje</button>
                    </div>
                </form>
            </div>
        </div>

        <!-- Aviso Flotante NO bloqueante con sonido (Citas, CRM, Refacciones, Garantías y respuestas) -->
        <div id="lpFloatAviso" class="lp-float-card" role="status" aria-live="polite">
            <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:10px;">
                <div style="display:flex; align-items:center; gap:9px;">
                    <span id="lpFloatAvatar">${avatarLepaMsg(true)}</span>
                    <div>
                        <span class="lp-float-tag" id="lpFloatCola">MENSAJE LEPA</span>
                        <div id="lpFloatTitulo" style="font-size:14px; font-weight:800; margin-top:2px;">Mensaje nuevo</div>
                        <div id="lpFloatMeta" style="font-size:11px; color:#6e655c;"></div>
                    </div>
                </div>
                <button type="button" class="lp-float-min" id="lpFloatMin" title="Ocultar por ahora (queda en Bandeja)">✕</button>
            </div>

            <div id="lpFloatVeh" class="lp-float-veh oculto"></div>
            <div id="lpFloatSituacion" class="lp-sit-banner oculto"></div>
            <div id="lpFloatEquipo" class="lp-equipo-bar oculto"></div>
            <div id="lpFloatHilo" class="lp-hilo-box oculto"></div>
            <div id="lpFloatTexto" class="lp-float-texto"></div>

            <div id="lpFloatRespWrap">
                <div class="lp-voz-row" style="margin-top:2px;">
                    <span class="lp-label" style="margin:0;">Responder (opcional)</span>
                    <button type="button" class="lp-btn-voz" id="lpBtnVozFloat">🎤 <span class="voz-lbl">Dictar por voz</span></button>
                </div>
                <div class="lp-chips" id="lpFloatChips">
                    ${chips.responder.map(c => `<button type="button" class="lp-chip" data-lp-resp="${esc(c)}">${esc(c)}</button>`).join("")}
                </div>
                <textarea id="lpFloatResp" class="lp-textarea" rows="2" placeholder="Escribe o dicta tu respuesta rápida..."></textarea>
                <div id="lpFloatEst" class="lp-voz-est"></div>
            </div>
            <div id="lpFloatReadonlyNote" class="lp-readonly-pill oculto">🔒 Solo lectura · Gerencia KPI</div>

            <div class="lp-float-actions">
                <button type="button" class="lp-btn-light" id="lpBtnFloatEnterado">✓ Enterado</button>
                <button type="button" class="lp-btn-dark" id="lpBtnFloatResponder">Responder</button>
            </div>
        </div>

        <!-- Ventana Central Bloqueante (conservada para avisos urgentes Taller -> Asesor y Conversación Simultánea) -->
        <div id="modalLepaAsesorBloqueo" class="lp-bloq-overlay" role="alertdialog" aria-modal="true">
            <div class="lp-bloq-card">
                <div class="lp-bloq-head">
                    <span id="lpBloqAvatar">${avatarLepaMsg(true)}</span>
                    <div style="flex:1;">
                        <span class="lp-bloq-tag" id="lpBloqCola">MENSAJE OFICIAL DE LEPA · TALLER</span>
                        <h2 id="lpBloqTitulo" style="margin:4px 0 0 0; font-size:1.25rem;">Mensaje del Taller</h2>
                        <div id="lpBloqMeta" style="font-size:0.76rem; color:#6e655c;"></div>
                    </div>
                </div>

                <div id="lpBloqVehiculo" class="lp-bloq-veh oculto"></div>
                <div id="lpBloqSituacion" class="lp-sit-banner oculto"></div>
                <div id="lpBloqEquipo" class="lp-equipo-bar oculto"></div>
                <div id="lpBloqHilo" class="lp-hilo-box oculto"></div>
                <div id="lpBloqTexto" class="lp-bloq-texto"></div>

                <div id="lpBloqRespWrap">
                    <div class="lp-voz-row">
                        <span class="lp-label" style="margin:0;">Responder (opcional)</span>
                        <button type="button" class="lp-btn-voz" id="lpBtnVozResp">🎤 <span class="voz-lbl">Dictar por voz</span></button>
                    </div>
                    <div class="lp-chips" id="lpBloqChips">
                        ${chips.responder.map(c => `<button type="button" class="lp-chip" data-lp-resp="${esc(c)}">${esc(c)}</button>`).join("")}
                    </div>
                    <textarea id="lpBloqResp" class="lp-textarea" rows="2" placeholder="Escribe o dicta una respuesta..."></textarea>
                    <div id="lpBloqEst" class="lp-voz-est"></div>
                </div>
                <div id="lpBloqReadonlyNote" class="lp-readonly-pill oculto">🔒 Solo lectura · Gerencia KPI</div>

                <div class="lp-bloq-actions">
                    <button type="button" class="lp-btn-light" id="lpBtnEnterado" style="height:42px; width:100%;">✓ Enterado / Atendido</button>
                    <button type="button" class="lp-btn-dark" id="lpBtnResponder" style="height:42px; width:100%;">Enviar Respuesta y Cerrar</button>
                </div>
            </div>
        </div>

        <!-- Bandeja / Historial de Mensajes -->
        <div id="modalLepaAsesorBandeja" class="lp-msg-overlay">
            <div class="lp-msg-card">
                <div class="lp-msg-head">
                    <div style="display:flex; align-items:center; gap:9px;">
                        <span id="lpBandAvatar">${avatarLepaMsg(false)}</span>
                        <div>
                            <h3 style="margin:0; font-size:1.1rem;">Bandeja de Mensajes · Lepa</h3>
                            <div style="font-size:0.75rem; color:#6e655c;">Citas · Refacciones · Garantías · Siniestros · Asesores · Taller</div>
                        </div>
                    </div>
                    <button type="button" id="lpCerrarBandeja" style="background:none; border:none; font-size:1rem; cursor:pointer;">✕</button>
                </div>
                <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
                    <button type="button" class="lp-btn-dark" id="lpNuevoDesdeBandeja">+ Nuevo Mensaje</button>
                    <button type="button" class="lp-btn-light" id="lpVerPendientesBtn" style="display:none;">Ver aviso pendiente</button>
                </div>
                <div id="lpBandejaLista" class="lp-bandeja-lista"></div>
            </div>
        </div>
    `;
    document.body.appendChild(root);

    const cerrarEnv = () => { detenerDictado(); unidadKeyModalActiva = ""; document.getElementById("modalLepaAsesorEnviar").classList.remove("abierto"); };
    document.getElementById("lpCerrarEnv").addEventListener("click", cerrarEnv);
    document.getElementById("lpCancelEnv").addEventListener("click", cerrarEnv);

    document.getElementById("lpEnvEstadoControls").addEventListener("click", async (e) => {
        const btn = e.target.closest("#lpBtnGuardarEstadoUnidad");
        if (!btn || !unidadKeyModalActiva) return;
        const respId = document.getElementById("lpEstadoResp")?.value || "";
        const estAct = document.getElementById("lpEstadoSelect")?.value || "";
        const repTxt = document.getElementById("lpEstadoReporte")?.value.trim() || "";
        const fb = document.getElementById("lpEstadoFb");

        btn.disabled = true;
        try {
            const ok = await actualizarEstadoUnidadArea({
                uKey: unidadKeyModalActiva,
                cita: contextoEnvio,
                responsableId: respId,
                estadoActual: estAct,
                ultimoReporte: repTxt
            });
            if (!ok) {
                if (fb) fb.textContent = "Solo Asesor o Técnico puede actualizar el estado de la unidad.";
                return;
            }
            if (fb) fb.textContent = "Situación actualizada.";
            renderSituacionModalEnviar(unidadKeyModalActiva, contextoEnvio);
        } catch (err) {
            console.error(err);
            if (fb) fb.textContent = "Error al guardar situación.";
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById("lpEnvChips").addEventListener("click", (e) => {
        const b = e.target.closest("[data-lp-env]");
        if (!b) return;
        const ta = document.getElementById("lpEnvTexto");
        ta.value = ta.value.trim() ? `${ta.value.trim()}. ${b.dataset.lpEnv}` : b.dataset.lpEnv;
    });
    document.getElementById("lpBtnVozEnv").addEventListener("click", (e) => {
        toggleVoz(document.getElementById("lpEnvTexto"), e.currentTarget, document.getElementById("lpEnvEstado"));
    });

    document.getElementById("lpFormEnviar").addEventListener("submit", async (e) => {
        e.preventDefault();
        detenerDictado();
        const para = document.getElementById("lpEnvDestino").value;
        const texto = document.getElementById("lpEnvTexto").value.trim();
        const est = document.getElementById("lpEnvEstado");
        if (!para || !texto) { est.textContent = "Selecciona destinatario y escribe o dicta tu mensaje."; return; }
        const btn = document.getElementById("lpSubmitEnv");
        btn.disabled = true;
        try {
            await enviarMensaje({ para, texto, cita: contextoEnvio });
            cerrarEnv();
        } catch (err) {
            console.error(err);
            est.textContent = "Error al enviar el mensaje.";
        } finally {
            btn.disabled = false;
        }
    });

    // Eventos aviso flotante
    document.getElementById("lpFloatChips").addEventListener("click", (e) => {
        const b = e.target.closest("[data-lp-resp]");
        if (b) document.getElementById("lpFloatResp").value = b.dataset.lpResp;
    });
    document.getElementById("lpBtnVozFloat").addEventListener("click", (e) => {
        toggleVoz(document.getElementById("lpFloatResp"), e.currentTarget, document.getElementById("lpFloatEst"));
    });
    document.getElementById("lpBtnFloatEnterado").addEventListener("click", () => atenderActivo(false, true));
    document.getElementById("lpBtnFloatResponder").addEventListener("click", () => atenderActivo(true, true));
    document.getElementById("lpFloatMin").addEventListener("click", () => {
        detenerDictado();
        document.getElementById("lpFloatAviso").classList.remove("abierto");
    });

    // Eventos ventana bloqueante (Taller -> Asesor)
    document.getElementById("lpBloqChips").addEventListener("click", (e) => {
        const b = e.target.closest("[data-lp-resp]");
        if (b) document.getElementById("lpBloqResp").value = b.dataset.lpResp;
    });
    document.getElementById("lpBtnVozResp").addEventListener("click", (e) => {
        toggleVoz(document.getElementById("lpBloqResp"), e.currentTarget, document.getElementById("lpBloqEst"));
    });
    document.getElementById("lpBtnEnterado").addEventListener("click", () => atenderActivo(false, false));
    document.getElementById("lpBtnResponder").addEventListener("click", () => atenderActivo(true, false));

    // Bandeja
    const cerrarBand = () => document.getElementById("modalLepaAsesorBandeja").classList.remove("abierto");
    document.getElementById("lpCerrarBandeja").addEventListener("click", cerrarBand);
    document.getElementById("lpNuevoDesdeBandeja").addEventListener("click", () => { cerrarBand(); abrirModalMensajeAsesor(null); });
    document.getElementById("lpVerPendientesBtn").addEventListener("click", () => {
        cerrarBand();
        mostrarSiguientePendiente(true);
    });
}

function construirEquipoUnidadArea(cita) {
    const set = new Set(["taller:jefe"]);
    const tec = String(cita?.tecnico || "").trim().toLowerCase();
    if (tec && DESTINATARIOS.some(d => d.id === `taller:${tec}`)) set.add(`taller:${tec}`);
    const ase = String(cita?.Asesor || cita?.asesor || "").toUpperCase();
    if (ase.includes("JARED")) set.add("asesor:jared");
    else if (ase.includes("EUGENIA")) set.add("asesor:eugenia");
    if (miId && miId !== "admin:main") set.add(miId);
    return Array.from(set);
}

function buildHtmlSituacionArea(sit) {
    const actTxt = [sit.actualizadoPorNombre, sit.actualizadoHora].filter(Boolean).join(" · ");
    return `
        <div class="lp-sit-grid">
            <div>
                <span class="lp-sit-lbl">En manos de</span>
                <strong>${esc(sit.responsableNombre)}</strong>
                ${sit.responsableRol ? `<span class="lp-sit-rol">${esc(sit.responsableRol)}</span>` : ""}
            </div>
            <div>
                <span class="lp-sit-lbl">Estado actual</span>
                <strong>${esc(sit.estadoActual)}</strong>
            </div>
            <div class="lp-sit-full">
                <span class="lp-sit-lbl">Último reporte${actTxt ? ` (${esc(actTxt)})` : ""}</span>
                <div>${esc(sit.ultimoReporte)}</div>
            </div>
        </div>
    `;
}

export async function actualizarEstadoUnidadArea({ uKey = "", cita = null, responsableId = "", responsableNombre = "", responsableRol = "", estadoActual = "", ultimoReporte = "" } = {}) {
    if (!dbRef || !miId) return false;
    if (!puedeEditarEstadoUnidad(miRol, miId)) return false;

    const key = uKey || sanitizarUnidadKey(cita);
    if (!key) return false;

    const prevMeta = conversacionesCache[key]?.meta || {};
    const ahora = Date.now();
    const hora = horaAhora();
    const matchResp = RESPONSABLES_UNIDAD_AREA.find(r => r.id === responsableId);
    const finalRespId = String(responsableId || prevMeta.responsableActualId || miId).trim();
    const finalRespNombre = String(responsableNombre || matchResp?.nombre || nombreDestino(finalRespId) || miNombre).trim();
    const finalRespRol = String(responsableRol || matchResp?.rol || inferirRolPorCanal(finalRespId)).trim();
    const finalEstado = String(estadoActual || prevMeta.estadoActual || "En seguimiento").trim();
    const finalReporte = String(ultimoReporte || prevMeta.ultimoReporte || "Situación actualizada").trim();

    const updates = {
        [`conversaciones_unidad/${key}/meta/unidadKey`]: key,
        [`conversaciones_unidad/${key}/meta/responsableActualId`]: finalRespId,
        [`conversaciones_unidad/${key}/meta/responsableActualNombre`]: finalRespNombre,
        [`conversaciones_unidad/${key}/meta/responsableActualRol`]: finalRespRol,
        [`conversaciones_unidad/${key}/meta/estadoActual`]: finalEstado,
        [`conversaciones_unidad/${key}/meta/ultimoReporte`]: finalReporte,
        [`conversaciones_unidad/${key}/meta/actualizadoPorId`]: miId,
        [`conversaciones_unidad/${key}/meta/actualizadoPorNombre`]: miNombre,
        [`conversaciones_unidad/${key}/meta/actualizadoTs`]: ahora,
        [`conversaciones_unidad/${key}/meta/actualizadoHora`]: hora
    };

    const folio = String(cita?.Folio || cita?.folio || cita?.orden || prevMeta.folio || "").trim();
    const cliente = String(cita?.Cliente || cita?.cliente || prevMeta.cliente || "").trim();
    const vehiculo = String(cita?.Vehiculo || cita?.vehiculo || cita?.auto || prevMeta.vehiculo || "").trim();
    const placas = String(cita?.Placas || cita?.placas || cita?.vin || prevMeta.placas || "").trim();
    if (folio) updates[`conversaciones_unidad/${key}/meta/folio`] = folio;
    if (cliente) updates[`conversaciones_unidad/${key}/meta/cliente`] = cliente;
    if (vehiculo) updates[`conversaciones_unidad/${key}/meta/vehiculo`] = vehiculo;
    if (placas) updates[`conversaciones_unidad/${key}/meta/placas`] = placas;

    const baseParts = Array.isArray(prevMeta.participantes) ? prevMeta.participantes : [];
    const equipo = construirEquipoUnidadArea(cita);
    const mergedParts = Array.from(new Set([...baseParts, ...equipo].filter(id => id && id !== "admin:main")));
    if (mergedParts.length) updates[`conversaciones_unidad/${key}/meta/participantes`] = mergedParts;

    conversacionesCache[key] = {
        ...(conversacionesCache[key] || {}),
        meta: {
            ...prevMeta,
            unidadKey: key,
            folio: folio || prevMeta.folio || "",
            cliente: cliente || prevMeta.cliente || "",
            vehiculo: vehiculo || prevMeta.vehiculo || "",
            placas: placas || prevMeta.placas || "",
            responsableActualId: finalRespId,
            responsableActualNombre: finalRespNombre,
            responsableActualRol: finalRespRol,
            estadoActual: finalEstado,
            ultimoReporte: finalReporte,
            actualizadoPorId: miId,
            actualizadoPorNombre: miNombre,
            actualizadoTs: ahora,
            actualizadoHora: hora,
            participantes: mergedParts
        }
    };

    await update(ref(dbRef), updates);
    return true;
}

export async function enviarMensajeGrupoUnidadArea({ participantes, texto, cita = null, unidadKeyForzada = "", esRespuestaDe = "" }) {
    if (!dbRef || !miId) return false;
    if (!puedeComentarHilo(miRol, miId)) return false;

    const uKey = unidadKeyForzada || sanitizarUnidadKey(cita);
    const ahora = Date.now();
    const hora = horaAhora();
    const prevMeta = conversacionesCache[uKey]?.meta || {};
    const prevParts = Array.isArray(prevMeta.participantes) ? prevMeta.participantes : [];
    const todos = Array.from(new Set([...prevParts, ...(participantes || []), miId].filter(id => id && id !== "admin:main")));
    const destinos = todos.filter(p => p !== miId);

    const msgRef = push(ref(dbRef, `conversaciones_unidad/${uKey}/mensajes`));
    const msgId = msgRef.key;

    const folio = String(cita?.Folio || cita?.folio || cita?.orden || prevMeta.folio || "").trim();
    const cliente = String(cita?.Cliente || cita?.cliente || prevMeta.cliente || "").trim();
    const vehiculo = String(cita?.Vehiculo || cita?.vehiculo || cita?.auto || prevMeta.vehiculo || "").trim();
    const placas = String(cita?.Placas || cita?.placas || cita?.vin || prevMeta.placas || "").trim();

    const updates = {};
    updates[`conversaciones_unidad/${uKey}/meta/unidadKey`] = uKey;
    if (folio) updates[`conversaciones_unidad/${uKey}/meta/folio`] = folio;
    if (cliente) updates[`conversaciones_unidad/${uKey}/meta/cliente`] = cliente;
    if (vehiculo) updates[`conversaciones_unidad/${uKey}/meta/vehiculo`] = vehiculo;
    if (placas) updates[`conversaciones_unidad/${uKey}/meta/placas`] = placas;
    updates[`conversaciones_unidad/${uKey}/meta/participantes`] = todos;
    updates[`conversaciones_unidad/${uKey}/meta/ultimoTexto`] = texto;
    updates[`conversaciones_unidad/${uKey}/meta/ultimoDe`] = miId;
    updates[`conversaciones_unidad/${uKey}/meta/ultimoDeNombre`] = miNombre;
    updates[`conversaciones_unidad/${uKey}/meta/ultimoTs`] = ahora;
    updates[`conversaciones_unidad/${uKey}/meta/ultimaHora`] = hora;

    const msgObj = {
        id: msgId,
        de: miId,
        deNombre: miNombre,
        rol: miRol,
        texto,
        ts: ahora,
        hora,
        esAlerta: true,
        destinatarios: destinos,
        leidoPor: {
            [miId]: { nombre: miNombre, hora, ts: ahora }
        }
    };
    updates[`conversaciones_unidad/${uKey}/mensajes/${msgId}`] = msgObj;

    const nombresDest = destinos.map(nombreCorto).join(", ");
    destinos.forEach(destId => {
        const lRef = push(ref(dbRef, "mensajes_lepa"));
        const payload = {
            id: lRef.key,
            de: miId,
            deNombre: miNombre,
            para: destId,
            paraNombre: nombreDestino(destId),
            folio,
            vehiculo,
            placas,
            cliente,
            texto,
            esRespuestaDe,
            unidadKey: uKey,
            conversacionMsgId: msgId,
            esGrupoUnidad: true,
            alertaUrgente: true,
            tipoAlerta: "aviso_unidad_simultaneo",
            participantes: todos,
            participantesNombres: nombresDest,
            estado: "pendiente",
            ts: ahora,
            hora,
            atendidoTs: null,
            respuestaTexto: ""
        };
        updates[`mensajes_lepa/${lRef.key}`] = payload;
    });

    await update(ref(dbRef), updates);
    return msgId;
}

export async function enviarMensaje({ para, texto, cita = null, esRespuestaDe = "" }) {
    if (!dbRef || !miId) return false;
    if (!puedeComentarHilo(miRol, miId)) return false;
    if (para === "equipo:unidad") {
        const equipo = construirEquipoUnidadArea(cita);
        return enviarMensajeGrupoUnidadArea({ participantes: equipo, texto, cita, esRespuestaDe });
    }
    const newRef = push(ref(dbRef, "mensajes_lepa"));
    const payload = {
        id: newRef.key,
        de: miId,
        deNombre: miNombre,
        para,
        paraNombre: nombreDestino(para),
        folio: String(cita?.Folio || cita?.folio || cita?.orden || ""),
        vehiculo: String(cita?.Vehiculo || cita?.vehiculo || cita?.auto || ""),
        placas: String(cita?.Placas || cita?.placas || cita?.vin || ""),
        cliente: String(cita?.Cliente || cita?.cliente || ""),
        texto,
        esRespuestaDe,
        estado: "pendiente",
        ts: Date.now(),
        hora: horaAhora(),
        atendidoTs: null,
        respuestaTexto: ""
    };
    await set(newRef, payload);
    return newRef.key;
}

function renderSituacionModalEnviar(uKey, cita) {
    const sitEl = document.getElementById("lpEnvSituacion");
    const hiloEl = document.getElementById("lpEnvHilo");
    if (!sitEl || !hiloEl || !uKey) return;

    const conv = conversacionesCache[uKey] || null;
    const sit = resolverEstadoUnidad(conv?.meta, cita);
    sitEl.innerHTML = buildHtmlSituacionArea(sit);

    const msgs = conv?.mensajes
        ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-10)
        : [];
    if (msgs.length > 0) {
        hiloEl.classList.remove("oculto");
        hiloEl.innerHTML = msgs.map(m => {
            const propio = m.de === miId;
            return `<div class="lp-hilo-row ${propio ? "propio" : ""}">
                <div class="lp-hilo-head"><strong>${esc(m.deNombre || nombreCorto(m.de))}</strong><span>${esc(m.hora || "")}</span></div>
                <div>${esc(m.texto || "")}</div>
            </div>`;
        }).join("");
        hiloEl.scrollTop = hiloEl.scrollHeight;
    } else {
        hiloEl.classList.add("oculto");
    }
}

function renderControlesEstadoArea(uKey, cita) {
    const ctrlEl = document.getElementById("lpEnvEstadoControls");
    if (!ctrlEl) return;

    if (!puedeEditarEstadoUnidad(miRol, miId)) {
        ctrlEl.classList.add("oculto");
        ctrlEl.innerHTML = "";
        return;
    }

    const conv = conversacionesCache[uKey] || null;
    const sit = resolverEstadoUnidad(conv?.meta, cita);
    const respOpts = [...RESPONSABLES_UNIDAD_AREA];
    if (sit.responsableId && !respOpts.some(r => r.id === sit.responsableId)) {
        respOpts.unshift({ id: sit.responsableId, nombre: sit.responsableNombre, rol: sit.responsableRol });
    }
    const estOpts = [...ESTADOS_UNIDAD_AREA];
    if (sit.estadoActual && !estOpts.includes(sit.estadoActual)) {
        estOpts.unshift(sit.estadoActual);
    }

    ctrlEl.classList.remove("oculto");
    ctrlEl.innerHTML = `
        <div class="lp-estado-grid">
            <div>
                <label class="lp-label" for="lpEstadoResp" style="margin-top:0;">En manos de</label>
                <select id="lpEstadoResp" class="lp-select">
                    ${respOpts.map(r => `<option value="${esc(r.id)}" ${r.id === sit.responsableId ? "selected" : ""}>${esc(r.nombre)}</option>`).join("")}
                </select>
            </div>
            <div>
                <label class="lp-label" for="lpEstadoSelect" style="margin-top:0;">Estado actual</label>
                <select id="lpEstadoSelect" class="lp-select">
                    ${estOpts.map(e => `<option value="${esc(e)}" ${e === sit.estadoActual ? "selected" : ""}>${esc(e)}</option>`).join("")}
                </select>
            </div>
        </div>
        <label class="lp-label" for="lpEstadoReporte">Último reporte</label>
        <div style="display:flex; gap:8px; align-items:center;">
            <input type="text" id="lpEstadoReporte" class="lp-select" value="${esc(sit.ultimoReporte === "Sin reporte registrado" ? "" : sit.ultimoReporte)}" placeholder="Ej. Unidad en recepción, autorizada...">
            <button type="button" class="lp-btn-dark" id="lpBtnGuardarEstadoUnidad">Actualizar</button>
        </div>
        <div id="lpEstadoFb" class="lp-voz-est"></div>
    `;
}

function aplicarModoLecturaArea() {
    if (!domMontado) return;
    const soloLectura = esSoloLectura(miRol, miId);
    const hideOrShow = (id, hide) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle("oculto", hide);
        el.style.display = hide ? "none" : "";
        if ("disabled" in el) el.disabled = hide;
    };

    hideOrShow("lpNuevoDesdeBandeja", soloLectura);
    hideOrShow("lpFloatRespWrap", soloLectura);
    hideOrShow("lpFloatResp", soloLectura);
    hideOrShow("lpFloatChips", soloLectura);
    hideOrShow("lpBtnVozFloat", soloLectura);
    hideOrShow("lpBtnFloatResponder", soloLectura);
    hideOrShow("lpFloatReadonlyNote", !soloLectura);

    hideOrShow("lpBloqRespWrap", soloLectura);
    hideOrShow("lpBloqResp", soloLectura);
    hideOrShow("lpBloqChips", soloLectura);
    hideOrShow("lpBtnVozResp", soloLectura);
    hideOrShow("lpBtnResponder", soloLectura);
    hideOrShow("lpBloqReadonlyNote", !soloLectura);
}

function renderHiloArea(msg, eqId, hiloId, sitId = "") {
    const eqEl = document.getElementById(eqId);
    const hiloEl = document.getElementById(hiloId);
    const sitEl = sitId ? document.getElementById(sitId) : null;
    if (!eqEl || !hiloEl) return;

    const esGrupo = Boolean(msg?.esGrupoUnidad || msg?.unidadKey);
    if (!esGrupo) {
        if (sitEl) sitEl.classList.add("oculto");
        eqEl.classList.add("oculto");
        hiloEl.classList.add("oculto");
        return;
    }

    const conv = msg.unidadKey ? conversacionesCache[msg.unidadKey] : null;
    if (sitEl) {
        const sit = resolverEstadoUnidad(conv?.meta, msg);
        sitEl.innerHTML = buildHtmlSituacionArea(sit);
        sitEl.classList.remove("oculto");
    }

    const parts = Array.isArray(conv?.meta?.participantes) && conv.meta.participantes.length
        ? conv.meta.participantes
        : (Array.isArray(msg.participantes) ? msg.participantes : []);

    if (parts.length) {
        eqEl.classList.remove("oculto");
        eqEl.innerHTML = `<span>📡 Equipo en conversación:</span>` +
            parts.map(p => `<span class="lp-equipo-pill">${esc(nombreCorto(p))}</span>`).join("");
    } else {
        eqEl.classList.add("oculto");
    }

    const msgs = conv?.mensajes
        ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-6)
        : [];
    if (msgs.length > 1) {
        hiloEl.classList.remove("oculto");
        hiloEl.innerHTML = msgs.map(m => {
            const propio = m.de === miId;
            return `<div class="lp-hilo-row ${propio ? "propio" : ""}">
                <div class="lp-hilo-head"><strong>${esc(m.deNombre || nombreCorto(m.de))}</strong><span>${esc(m.hora || "")}</span></div>
                <div>${esc(m.texto || "")}</div>
            </div>`;
        }).join("");
        hiloEl.scrollTop = hiloEl.scrollHeight;
    } else {
        hiloEl.classList.add("oculto");
    }
}

function mostrarSiguientePendiente(forzarMostrar = false) {
    const ovBloq = document.getElementById("modalLepaAsesorBloqueo");
    const cardFloat = document.getElementById("lpFloatAviso");
    if (!ovBloq || !cardFloat) return;
    aplicarModoLecturaArea();

    if (colaPendientes.length === 0) {
        mensajeActivo = null;
        detenerDictado();
        ovBloq.classList.remove("abierto");
        cardFloat.classList.remove("abierto");
        return;
    }

    const msg = colaPendientes[0];
    const esNuevo = !sonidoTocado.has(msg.id);
    mensajeActivo = msg;
    const esGrupo = Boolean(msg.esGrupoUnidad || msg.unidadKey);

    const usarBloqueante = !modoFlotante && (String(msg.de || "").startsWith("taller:") || (esGrupo && msg.alertaUrgente !== false));

    const infoVeh = [
        msg.vehiculo ? `<strong>${esc(msg.vehiculo)}</strong>` : "",
        msg.placas ? `<strong>${esc(msg.placas)}</strong>` : "",
        msg.folio ? `Folio/Orden ${esc(msg.folio)}` : "",
        msg.cliente ? esc(msg.cliente) : ""
    ].filter(Boolean).join(" · ");

    if (usarBloqueante) {
        cardFloat.classList.remove("abierto");
        document.getElementById("lpBloqAvatar").innerHTML = avatarLepaMsg(true);
        document.getElementById("lpBloqCola").textContent = esGrupo
            ? (colaPendientes.length > 1
                ? `📡 AVISO SIMULTÁNEO DE UNIDAD (${colaPendientes.length} PENDIENTES) · EQUIPO`
                : "📡 AVISO SIMULTÁNEO DE UNIDAD · JEFE / TÉCNICO / ASESOR")
            : (colaPendientes.length > 1
                ? `MENSAJE OFICIAL DE LEPA (${colaPendientes.length} PENDIENTES) · TALLER`
                : "MENSAJE OFICIAL DE LEPA · TALLER");
        document.getElementById("lpBloqTitulo").textContent = msg.esRespuestaDe
            ? `Respuesta de ${msg.deNombre || msg.de}`
            : `Aviso de ${msg.deNombre || msg.de}`;
        document.getElementById("lpBloqMeta").textContent = esGrupo
            ? `Enviado a las ${msg.hora || "-"} · Tu respuesta la verán todos en la unidad`
            : `Enviado a las ${msg.hora || "-"}`;

        const veh = document.getElementById("lpBloqVehiculo");
        veh.classList.toggle("oculto", !infoVeh);
        if (infoVeh) veh.innerHTML = infoVeh;

        renderHiloArea(msg, "lpBloqEquipo", "lpBloqHilo", "lpBloqSituacion");

        const blqTxt = document.getElementById("lpBloqTexto");
        blqTxt.textContent = msg.texto || "";
        document.getElementById("lpBloqResp").value = "";
        document.getElementById("lpBloqEst").textContent = "";
        const btnR = document.getElementById("lpBtnResponder");
        if (btnR) btnR.textContent = esGrupo ? "Responder a Todo el Equipo" : "Enviar Respuesta y Cerrar";
        ovBloq.classList.add("abierto");
    } else {
        ovBloq.classList.remove("abierto");
        if (!esNuevo && !forzarMostrar && !cardFloat.classList.contains("abierto")) return;
        const esRechazoPre = msg.tipoAlerta === "rechazo_prepiking";
        const esConfirmPre = msg.tipoAlerta === "confirmacion_prepiking";
        cardFloat.style.borderTopColor = esRechazoPre ? "#b83227" : (esConfirmPre ? "#256d47" : (esGrupo ? "#002c5f" : "#c98a1c"));
        document.getElementById("lpFloatAvatar").innerHTML = avatarLepaMsg(!esConfirmPre);
        const tagEl = document.getElementById("lpFloatCola");
        tagEl.style.background = esRechazoPre ? "#b83227" : (esConfirmPre ? "#256d47" : (esGrupo ? "#002c5f" : "#c98a1c"));
        tagEl.textContent = esGrupo
            ? (colaPendientes.length > 1 ? `📡 EQUIPO UNIDAD (1 DE ${colaPendientes.length})` : "📡 AVISO SIMULTÁNEO DE UNIDAD")
            : (esRechazoPre
                ? (colaPendientes.length > 1 ? `⚠️ RECHAZO PREPIKING · REPROGRAMAR (1 DE ${colaPendientes.length})` : "⚠️ RECHAZO PREPIKING · REPROGRAMAR")
                : (esConfirmPre
                    ? (colaPendientes.length > 1 ? `✅ REFACCIÓN CONSEGUIDA (1 DE ${colaPendientes.length})` : "✅ REFACCIÓN CONSEGUIDA · PREPIKING")
                    : (colaPendientes.length > 1 ? `MENSAJE LEPA (1 DE ${colaPendientes.length})` : "MENSAJE LEPA")));
        document.getElementById("lpFloatTitulo").textContent = msg.esRespuestaDe
            ? `Respuesta de ${msg.deNombre || msg.de}`
            : `De: ${msg.deNombre || msg.de}`;
        document.getElementById("lpFloatMeta").textContent = msg.fechaCita
            ? `Cita: ${msg.fechaCita}${msg.horaCita ? ` ${msg.horaCita}` : ""} · Recibido ${msg.hora || "-"}`
            : `Recibido a las ${msg.hora || "-"}`;

        const veh = document.getElementById("lpFloatVeh");
        veh.classList.toggle("oculto", !infoVeh);
        if (infoVeh) veh.innerHTML = infoVeh;

        renderHiloArea(msg, "lpFloatEquipo", "lpFloatHilo", "lpFloatSituacion");

        const txtBox = document.getElementById("lpFloatTexto");
        txtBox.style.background = esRechazoPre ? "#fff2f1" : (esConfirmPre ? "#e4f2e8" : (esGrupo ? "#eef4fc" : "#fff9eb"));
        txtBox.style.borderColor = esRechazoPre ? "#f3c4be" : (esConfirmPre ? "#b7dfc4" : (esGrupo ? "#bfd4f2" : "#e6c675"));
        txtBox.textContent = msg.texto || "";
        document.getElementById("lpFloatResp").value = "";
        document.getElementById("lpFloatEst").textContent = "";
        const btnRF = document.getElementById("lpBtnFloatResponder");
        if (btnRF) btnRF.textContent = esGrupo ? "Responder al Equipo" : "Responder";
        cardFloat.classList.add("abierto");
    }

    if (esNuevo) {
        sonidoTocado.add(msg.id);
        reproducirChime();
    }
}

async function atenderActivo(conRespuesta, desdeFlotante) {
    if (!mensajeActivo || !dbRef) return;
    if (conRespuesta && !puedeComentarHilo(miRol, miId)) return false;
    detenerDictado();
    const msg = mensajeActivo;
    const taId = desdeFlotante ? "lpFloatResp" : "lpBloqResp";
    const estId = desdeFlotante ? "lpFloatEst" : "lpBloqEst";
    const b1 = document.getElementById(desdeFlotante ? "lpBtnFloatEnterado" : "lpBtnEnterado");
    const b2 = document.getElementById(desdeFlotante ? "lpBtnFloatResponder" : "lpBtnResponder");

    const resp = document.getElementById(taId).value.trim();
    if (conRespuesta && !resp) {
        document.getElementById(estId).textContent = "Escribe o dicta tu respuesta (o presiona Enterado).";
        return;
    }

    b1.disabled = true; if (b2) b2.disabled = true;
    try {
        const ahora = Date.now();
        const hora = horaAhora();
        const updatesAtender = {
            [`mensajes_lepa/${msg.id}/estado`]: "atendido",
            [`mensajes_lepa/${msg.id}/atendidoTs`]: ahora,
            [`mensajes_lepa/${msg.id}/atendidoHora`]: hora,
            [`mensajes_lepa/${msg.id}/respuestaTexto`]: conRespuesta ? resp : "Enterado / Atendido"
        };
        if (msg.unidadKey && msg.conversacionMsgId) {
            updatesAtender[`conversaciones_unidad/${msg.unidadKey}/mensajes/${msg.conversacionMsgId}/leidoPor/${miId}`] = {
                nombre: miNombre,
                hora,
                ts: ahora
            };
        }
        await update(ref(dbRef), updatesAtender);

        if (conRespuesta && resp) {
            const esGrupo = Boolean(msg.esGrupoUnidad || msg.unidadKey);
            if (esGrupo && msg.unidadKey) {
                const convParts = conversacionesCache[msg.unidadKey]?.meta?.participantes;
                const participantes = Array.isArray(convParts) && convParts.length
                    ? convParts
                    : (Array.isArray(msg.participantes) && msg.participantes.length
                        ? msg.participantes
                        : [msg.de, "taller:jefe"].filter(id => id && id !== "admin:main"));
                await enviarMensajeGrupoUnidadArea({
                    participantes,
                    texto: resp,
                    cita: { Folio: msg.folio, Vehiculo: msg.vehiculo, Placas: msg.placas, Cliente: msg.cliente },
                    unidadKeyForzada: msg.unidadKey,
                    esRespuestaDe: msg.id
                });
            } else if (msg.de && msg.de !== miId) {
                await enviarMensaje({
                    para: msg.de,
                    texto: resp,
                    cita: { Folio: msg.folio, Vehiculo: msg.vehiculo, Placas: msg.placas, Cliente: msg.cliente },
                    esRespuestaDe: msg.id
                });
            }
        }
        colaPendientes = colaPendientes.filter(m => m.id !== msg.id);
        mostrarSiguientePendiente(true);
    } catch (err) {
        console.error(err);
        document.getElementById(estId).textContent = "Error al guardar. Reintenta.";
    } finally {
        b1.disabled = false; if (b2 && !esSoloLectura(miRol, miId)) b2.disabled = false;
    }
}

function renderBandeja() {
    const cont = document.getElementById("lpBandejaLista");
    const btnPend = document.getElementById("lpVerPendientesBtn");
    if (!cont) return;
    aplicarModoLecturaArea();

    if (btnPend) {
        btnPend.style.display = colaPendientes.length > 0 ? "inline-block" : "none";
        btnPend.textContent = `🔔 Ver pendiente (${colaPendientes.length})`;
    }

    const mios = mensajesCache
        .filter(m => {
            if (m.de !== miId && m.para !== miId) return false;
            if (miId === "admin:main" && (m.esGrupoUnidad || m.unidadKey)) {
                const conv = m.unidadKey ? conversacionesCache[m.unidadKey] : null;
                return Boolean(conv && usuarioParticipaOAsignado(conv, m, "admin:main"));
            }
            return true;
        })
        .sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .slice(0, 40);

    if (mios.length === 0) {
        cont.innerHTML = `<div style="padding:18px; text-align:center; color:#6e655c; font-size:0.82rem;">Sin mensajes recientes todavía.</div>`;
        return;
    }

    cont.innerHTML = mios.map(m => {
        const propio = m.de === miId;
        const est = m.estado === "atendido"
            ? `✓ Atendido ${m.atendidoHora || ""}${m.respuestaTexto ? ` · "${m.respuestaTexto}"` : ""}`
            : "⏳ Pendiente de atender";
        const tagGrupo = m.esGrupoUnidad ? ` <span style="background:#e8f0fe; color:#002c5f; padding:1px 6px; border-radius:999px; font-size:0.66rem; font-weight:800;">📡 Equipo</span>` : "";
        return `
            <div class="lp-bandeja-it ${propio ? "propio" : "recibido"}">
                <div style="display:flex; justify-content:space-between; font-size:0.78rem;">
                    <span>${propio ? `Para: <strong>${esc(m.paraNombre || m.para)}</strong>` : `De: <strong>${esc(m.deNombre || m.de)}</strong>`}${tagGrupo}</span>
                    <span style="color:#6e655c;">${esc(m.hora || "")}</span>
                </div>
                ${(m.vehiculo || m.placas || m.cliente) ? `<div style="font-size:0.74rem; color:#6e655c;">${esc([m.cliente, m.vehiculo, m.placas].filter(Boolean).join(" · "))}</div>` : ""}
                <div style="font-size:0.84rem; font-weight:600; margin-top:4px;">${esc(m.texto || "")}</div>
                <div style="font-size:0.72rem; margin-top:4px; color:${m.estado === "atendido" ? "#365235" : "#9a6309"}; font-weight:700;">${esc(est)}</div>
            </div>
        `;
    }).join("");
}

export function abrirModalMensajeAsesor(cita = null, destinoSugerido = "") {
    if (!puedeComentarHilo(miRol, miId)) return false;
    montarDom();
    contextoEnvio = cita;
    unidadKeyModalActiva = cita ? sanitizarUnidadKey(cita) : "";
    const av = document.getElementById("lpEnvAvatar");
    if (av) av.innerHTML = avatarLepaMsg(false);

    const sel = document.getElementById("lpEnvDestino");
    const opts = DESTINATARIOS.filter(d => d.id !== miId);
    const optEquipo = cita
        ? `<option value="equipo:unidad">📡 Todo el equipo de esta unidad (Jefe · Técnico · Asesor)</option>`
        : "";
    sel.innerHTML = optEquipo + opts.map(d => `<option value="${d.id}">${esc(d.nombre)}</option>`).join("");

    if (destinoSugerido && opts.some(o => o.id === destinoSugerido)) {
        sel.value = destinoSugerido;
    } else if (cita) {
        const tec = String(cita.tecnico || "").trim().toLowerCase();
        const ase = String(cita.Asesor || cita.asesor || "").toUpperCase();
        const letra = String(cita.letra || cita.orden || "").trim().toUpperCase().charAt(0);
        const estPieza = String(cita.estatus_pieza || "").trim().toLowerCase();

        if (miRol === "citas") {
            if (letra === "G" || ase.includes("GARANT")) sel.value = "garantias:area";
            else if (letra === "A") sel.value = "siniestros:area";
            else if (ase.includes("JARED")) sel.value = "asesor:jared";
            else if (ase.includes("EUGENIA")) sel.value = "asesor:eugenia";
            else sel.value = "refacciones:area";
        } else if (miRol === "refacciones") {
            if (letra === "A") sel.value = "siniestros:area";
            else if (letra === "G") sel.value = "garantias:area";
            else sel.value = "citas:control";
        } else if (miRol === "garantias" || miRol === "siniestros") {
            if (estPieza.includes("llegó") && !estPieza.includes("incompleto")) sel.value = "citas:control";
            else if (estPieza.includes("citada") || estPieza.includes("no show")) sel.value = "citas:control";
            else sel.value = "refacciones:area";
        } else if (miRol === "admin") {
            if (letra === "A") sel.value = "siniestros:area";
            else if (letra === "G") sel.value = "garantias:area";
            else if (estPieza.includes("pedido") || estPieza.includes("incompleto")) sel.value = "refacciones:area";
            else if (ase.includes("JARED")) sel.value = "asesor:jared";
            else if (ase.includes("EUGENIA")) sel.value = "asesor:eugenia";
            else sel.value = "citas:control";
        } else if (tec && opts.some(o => o.id === `taller:${tec}`)) {
            sel.value = `taller:${tec}`;
        } else {
            sel.value = opts[0]?.id || "";
        }
    } else {
        const defaultPorRol = {
            citas: "refacciones:area",
            refacciones: "citas:control",
            garantias: "refacciones:area",
            siniestros: "refacciones:area",
            admin: "citas:control",
            asesor: "taller:jefe"
        };
        const def = defaultPorRol[miRol];
        sel.value = opts.some(o => o.id === def) ? def : (opts[0]?.id || "");
    }

    const unidadPanel = document.getElementById("lpEnvUnidadPanel");
    if (cita) {
        if (unidadPanel) unidadPanel.classList.remove("oculto");
        renderSituacionModalEnviar(unidadKeyModalActiva, cita);
        renderControlesEstadoArea(unidadKeyModalActiva, cita);
    } else {
        if (unidadPanel) unidadPanel.classList.add("oculto");
        const ctrlEl = document.getElementById("lpEnvEstadoControls");
        if (ctrlEl) { ctrlEl.classList.add("oculto"); ctrlEl.innerHTML = ""; }
    }

    const ctxEl = document.getElementById("lpAsesorEnvCtx");
    if (cita) {
        const partes = [cita.Cliente || cita.cliente, cita.Vehiculo || cita.auto, cita.Placas || cita.vin, cita.Folio || cita.orden].filter(Boolean);
        ctxEl.textContent = partes.join(" · ");
    } else {
        ctxEl.textContent = "Aviso flotante con sonido · Dictado por voz disponible.";
    }

    document.getElementById("lpEnvTexto").value = "";
    document.getElementById("lpEnvEstado").textContent = "";
    document.getElementById("modalLepaAsesorEnviar").classList.add("abierto");
    return true;
}

export function abrirBandejaAsesor() {
    montarDom();
    aplicarModoLecturaArea();
    const av = document.getElementById("lpBandAvatar");
    if (av) av.innerHTML = avatarLepaMsg(false);
    renderBandeja();
    document.getElementById("modalLepaAsesorBandeja").classList.add("abierto");
}

export function abrirGuiaAsesor() { /* guía silenciosa para no interrumpir */ }

function recomputarColaPendientesArea() {
    const limite = Date.now() - 48 * 3600 * 1000;
    colaPendientes = mensajesCache
        .filter(m => {
            if (!m || m.para !== miId || m.estado !== "pendiente") return false;
            if ((m.ts || Date.now()) < limite) return false;
            if (miId === "admin:main" && (m.esGrupoUnidad || m.unidadKey)) {
                const conv = m.unidadKey ? conversacionesCache[m.unidadKey] : null;
                return Boolean(conv && usuarioParticipaOAsignado(conv, m, "admin:main"));
            }
            return true;
        })
        .sort((a, b) => (a.ts || 0) - (b.ts || 0));

    if (badgeCallback) badgeCallback(colaPendientes.length);
    mostrarSiguientePendiente(false);
}

// API unificada para Citas, CRM, Refacciones, Garantías y Asesores
export function iniciarMensajeriaArea({ db, canalId, nombreVisible, rol = "citas", flotante = true, onBadgeChange = null }) {
    dbRef = db;
    miId = canalId;
    miNombre = nombreVisible;
    miRol = rol;
    modoFlotante = Boolean(flotante);
    badgeCallback = typeof onBadgeChange === "function" ? onBadgeChange : null;

    // Si ya estaba montado con otro rol, refrescar chips
    if (domMontado) {
        const chips = chipsDelRol();
        const envC = document.getElementById("lpEnvChips");
        const fltC = document.getElementById("lpFloatChips");
        const blqC = document.getElementById("lpBloqChips");
        if (envC) envC.innerHTML = chips.enviar.map(c => `<button type="button" class="lp-chip" data-lp-env="${esc(c)}">${esc(c)}</button>`).join("");
        if (fltC) fltC.innerHTML = chips.responder.map(c => `<button type="button" class="lp-chip" data-lp-resp="${esc(c)}">${esc(c)}</button>`).join("");
        if (blqC) blqC.innerHTML = chips.responder.map(c => `<button type="button" class="lp-chip" data-lp-resp="${esc(c)}">${esc(c)}</button>`).join("");
    } else {
        montarDom();
    }
    aplicarModoLecturaArea();

    if (typeof unsubscribeMensajes === "function") {
        try { unsubscribeMensajes(); } catch { /* noop */ }
        unsubscribeMensajes = null;
    }
    if (typeof unsubscribeConversaciones === "function") {
        try { unsubscribeConversaciones(); } catch { /* noop */ }
        unsubscribeConversaciones = null;
    }

    // Presencia en vivo (Activo / Inactivo) en RTDB presencia_usuarios/<canalId>
    if (window.__timerPresenciaAreaLepa) clearInterval(window.__timerPresenciaAreaLepa);
    if (dbRef && miId) {
        const presRef = ref(dbRef, `presencia_usuarios/${miId}`);
        const publicarPres = () => {
            update(presRef, {
                online: true,
                nombre: miNombre || miId,
                ts: Date.now(),
                hora: horaAhora(),
                origen: miRol || "area"
            }).catch(() => {});
        };
        try { onDisconnect(presRef).update({ online: false }); } catch { /* noop */ }
        publicarPres();
        window.__timerPresenciaAreaLepa = setInterval(() => {
            if (document.visibilityState !== "hidden") publicarPres();
        }, 60000);
    }

    unsubscribeConversaciones = onValue(query(ref(dbRef, "conversaciones_unidad"), orderByChild("meta/ultimoTs"), limitToLast(40)), (snap) => {
        conversacionesCache = snap.val() || {};
        if (miId === "admin:main") {
            recomputarColaPendientesArea();
        }
        if (mensajeActivo && mensajeActivo.unidadKey) {
            renderHiloArea(mensajeActivo, "lpBloqEquipo", "lpBloqHilo", "lpBloqSituacion");
            renderHiloArea(mensajeActivo, "lpFloatEquipo", "lpFloatHilo", "lpFloatSituacion");
        }
        if (unidadKeyModalActiva && document.getElementById("modalLepaAsesorEnviar")?.classList.contains("abierto")) {
            renderSituacionModalEnviar(unidadKeyModalActiva, contextoEnvio);
        }
    }, (err) => console.error("Error escuchando conversaciones_unidad:", err));

    // Bajo consumo RTDB: últimos 120 mensajes para soportar avisos simultáneos de equipo
    const qMensajes = query(ref(dbRef, "mensajes_lepa"), limitToLast(120));
    unsubscribeMensajes = onValue(qMensajes, (snap) => {
        const raw = snap.val() || {};
        mensajesCache = Object.entries(raw)
            .map(([k, v]) => (v ? { ...v, id: v.id || k } : null))
            .filter(Boolean);

        recomputarColaPendientesArea();

        if (document.getElementById("modalLepaAsesorBandeja")?.classList.contains("abierto")) {
            renderBandeja();
        }
    }, (err) => console.error("Error escuchando mensajes_lepa:", err));
}

// Compatibilidad 100% con motor_asesor.js
export function iniciarMensajeriaAsesor({ db, asesorId, asesorNombre }) {
    iniciarMensajeriaArea({
        db,
        canalId: `asesor:${String(asesorId || "").toLowerCase()}`,
        nombreVisible: `${asesorNombre} (Asesor)`,
        rol: "asesor",
        flotante: false
    });
}
