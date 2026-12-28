// ============================================================================
// MENSAJERÍA OFICIAL DE LEPA — PROGRESO DE TRABAJO (TÉCNICOS Y ASESOR TÉCNICO)
// Comunicación bidireccional en tiempo real con Prepiking (Asesores de Servicio)
// Incluye: Ventana central bloqueante, sonido suave, dictado por voz (es-MX),
// respuestas rápidas, historial del día y guía de fase de prueba.
// ============================================================================
import { ref, onValue, push, set, update, onDisconnect } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";

const DESTINATARIOS = [
    { id: "admin:main",     nombre: "Erick · Gerencia KPI", grupo: "Gerencia" },
    { id: "asesor:jared",   nombre: "Luis Jared · Asesor de Servicio", grupo: "Asesores de Servicio" },
    { id: "asesor:eugenia", nombre: "Eugenia Narcia · Asesora de Servicio", grupo: "Asesores de Servicio" },
    { id: "taller:jefe",    nombre: "Jefe de Taller · Asesor Técnico", grupo: "Taller" },
    { id: "taller:daniel",  nombre: "Daniel · Técnico", grupo: "Taller" },
    { id: "taller:jorge",   nombre: "Jorge · Técnico", grupo: "Taller" },
    { id: "taller:luis",    nombre: "Luis · Técnico", grupo: "Taller" }
];

const CHIPS_ENVIAR_TEC = [
    "Requiere cotización adicional",
    "Falta refacción para continuar",
    "Necesito autorización del cliente",
    "Unidad lista para entrega",
    "Favor de pasar a bahía"
];

const CHIPS_RESPUESTA = [
    "Enterado, ya lo reviso",
    "Voy para allá en un momento",
    "Ya le aviso al cliente",
    "Autorizado, adelante",
    "Gracias, recibido"
];

let dbRef = null;
let miId = "";
let miNombre = "";
let esJefe = false;
let onToastCb = null;
let unsubMensajes = null;
let unsubConversaciones = null;
let timerPresenciaTaller = null;

const RESPONSABLES_UNIDAD = [
    { id: "taller:daniel",    nombre: "Daniel · Técnico",            rol: "tecnico" },
    { id: "taller:jorge",     nombre: "Jorge · Técnico",             rol: "tecnico" },
    { id: "taller:luis",      nombre: "Luis · Técnico",              rol: "tecnico" },
    { id: "taller:jefe",      nombre: "Jefe de Taller",              rol: "jefe" },
    { id: "asesor:jared",     nombre: "Luis Jared · Asesor",         rol: "asesor" },
    { id: "asesor:eugenia",   nombre: "Eugenia Narcia · Asesora",    rol: "asesor" },
    { id: "refacciones:area", nombre: "Refacciones",                 rol: "refacciones" },
    { id: "citas:control",    nombre: "Control de Citas · Entrega",  rol: "citas" }
];

const ESTADOS_UNIDAD_TALLER = [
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
    return rol === "asesor" || rol === "tecnico" || rol === "jefe" || Boolean(rol);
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
    const aseCita = (cita?.Asesor || cita?.asesor) ? detectarAsesorId(cita.Asesor || cita.asesor) : "";

    const responsableId = String(m.responsableActualId || m.tecnicoId || tecCita || m.asesorId || aseCita || "").trim();
    const matchResp = RESPONSABLES_UNIDAD.find(r => r.id === responsableId);
    const responsableNombre = String(
        m.responsableActualNombre
        || m.tecnicoNombre
        || (tecCita ? nombreCortoPorId(tecCita) : "")
        || m.asesorNombre
        || (aseCita ? nombreCortoPorId(aseCita) : "")
        || matchResp?.nombre
        || (responsableId ? nombreDestinoPorId(responsableId) : "")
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

function activarPresenciaTaller() {
    detenerPresenciaTaller();
    if (!dbRef || !miId) return;
    const presRef = ref(dbRef, `presencia_usuarios/${miId}`);
    const publicar = (online = true) => {
        if (!dbRef || !miId) return;
        update(presRef, { online, nombre: miNombre || miId, ts: Date.now(), hora: horaAhora(), origen: "taller" }).catch(() => {});
    };
    try { onDisconnect(presRef).update({ online: false }); } catch { /* noop */ }
    publicar(true);
    timerPresenciaTaller = setInterval(() => {
        if (document.visibilityState !== "hidden") publicar(true);
    }, 60000);
}

function detenerPresenciaTaller() {
    if (timerPresenciaTaller) {
        clearInterval(timerPresenciaTaller);
        timerPresenciaTaller = null;
    }
    if (dbRef && miId) {
        update(ref(dbRef, `presencia_usuarios/${miId}`), { online: false, ts: Date.now(), hora: horaAhora() }).catch(() => {});
    }
}

let mensajesCache = [];
let conversacionesCache = {};
let colaBloqueo = [];
let mensajeBloqueoActivo = null;
let sonidoYaTocadoIds = new Set();
let contextoEnvio = null;
let unidadKeyModalActiva = "";

let domMontado = false;
let reconocimientoActivo = null;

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

function detectarAsesorId(asesorTexto) {
    const up = String(asesorTexto || "").toUpperCase();
    if (up.includes("JARED")) return "asesor:jared";
    if (up.includes("EUGENIA")) return "asesor:eugenia";
    return "asesor:jared";
}

function nombreDestinoPorId(id) {
    return DESTINATARIOS.find(d => d.id === id)?.nombre || id;
}

function nombreCortoPorId(id) {
    const n = nombreDestinoPorId(id);
    return n.split("·")[0].trim();
}

export function sanitizarUnidadKey(cita) {
    const fol = String(cita?.Folio || cita?.folio || "").trim();
    const base = fol ? `U_${fol}` : `P_${String(cita?.Placas || cita?.placas || Date.now()).trim()}`;
    return base.toUpperCase().replace(/[^A-Z0-9_-]/g, "_").replace(/_+/g, "_").slice(0, 64);
}

// #region 1. SONIDO SUAVE (WEB AUDIO API) Y LEPA SVG
function reproducirChimeLepa() {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const notas = [659.25, 880]; // Mi5 -> La5 suave
        notas.forEach((freq, i) => {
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
    } catch { /* navegador bloqueó audio automático sin gesto previo */ }
}

function svgLepaMensajero(alerta = true) {
    const ink = "#1e242b";
    const badge = alerta
        ? `<circle cx="96" cy="20" r="10.5" fill="#b83227" stroke="#fff" stroke-width="2"/><text x="96" y="24.8" text-anchor="middle" font-size="14" font-weight="900" fill="#fff">!</text>`
        : `<circle cx="96" cy="20" r="10.5" fill="#256d47" stroke="#fff" stroke-width="2"/><text x="96" y="24.8" text-anchor="middle" font-size="13" font-weight="900" fill="#fff">✓</text>`;
    return `
        <svg viewBox="12 10 98 78" width="66" height="52" aria-hidden="true">
            <path d="M24 85 C24 52, 40 36, 60 36 C80 36, 96 52, 96 85 Z" fill="#b5693d" stroke="${ink}" stroke-width="2.4"/>
            <ellipse cx="60" cy="51" rx="30.5" ry="26" fill="#78c8e8" stroke="${ink}" stroke-width="2.6"/>
            <path d="M35 61 C42 73, 78 73, 85 61 C77 76, 43 76, 35 61 Z" fill="#4fa3c7" opacity="0.5"/>
            <ellipse cx="48" cy="33" rx="10" ry="4" fill="#ffffff" opacity="0.45" transform="rotate(-12 48 33)"/>
            <ellipse cx="36" cy="58.5" rx="4.8" ry="2.6" fill="#ff8ba0" opacity="0.5"/>
            <ellipse cx="84" cy="58.5" rx="4.8" ry="2.6" fill="#ff8ba0" opacity="0.5"/>
            <path d="M27 42 L57 45 L53 56 Q41 59 30 53 Z" fill="#1a1820" stroke="#100e14" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M93 42 L63 45 L67 56 Q79 59 90 53 Z" fill="#1a1820" stroke="#100e14" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M56 46 Q60 44 64 46" stroke="#100e14" stroke-width="2.6" fill="none"/>
            <path d="M34 45.5 L45 47" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" opacity="0.72"/>
            <path d="M74 47 L85 45.5" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" opacity="0.72"/>
            <path d="M51 61 Q60 67.5 69 60.5" stroke="${ink}" stroke-width="2.4" stroke-linecap="round" fill="none"/>
            ${badge}
        </svg>
    `;
}
// #endregion

// #region 2. DICTADO DE VOZ A TEXTO (WEB SPEECH API es-MX)
function soportaVoz() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function detenerDictado() {
    if (reconocimientoActivo) {
        try { reconocimientoActivo.stop(); } catch { /* noop */ }
        reconocimientoActivo = null;
    }
    document.querySelectorAll(".btn-voz-lepa").forEach(b => {
        b.classList.remove("escuchando");
        b.querySelector(".voz-lbl").textContent = "Dictar por voz";
    });
}

function toggleDictadoEnInput(textareaEl, btnEl, estadoEl) {
    if (!soportaVoz()) {
        if (estadoEl) estadoEl.textContent = "Tu navegador no soporta dictado de voz. Usa Chrome o Edge, o escribe el mensaje.";
        return;
    }

    if (reconocimientoActivo) {
        detenerDictado();
        if (estadoEl) estadoEl.textContent = "Dictado detenido.";
        return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.lang = "es-MX";
    rec.continuous = false;
    rec.interimResults = true;

    const baseTexto = textareaEl.value.trim();
    reconocimientoActivo = rec;
    btnEl.classList.add("escuchando");
    btnEl.querySelector(".voz-lbl").textContent = "Escuchando... (toca para parar)";
    if (estadoEl) estadoEl.textContent = "Habla claro cerca del micrófono...";

    rec.onresult = (event) => {
        let trans = "";
        for (let i = 0; i < event.results.length; i++) {
            trans += event.results[i][0].transcript;
        }
        textareaEl.value = baseTexto ? `${baseTexto} ${trans.trim()}` : trans.trim();
    };

    rec.onerror = (event) => {
        const msg = event.error === "not-allowed"
            ? "Permiso de micrófono bloqueado. Habilítalo en el navegador."
            : (event.error === "no-speech" ? "No se detectó voz. Intenta de nuevo." : `Error de voz (${event.error}).`);
        if (estadoEl) estadoEl.textContent = msg;
        detenerDictado();
    };

    rec.onend = () => {
        detenerDictado();
        if (estadoEl && estadoEl.textContent.includes("Habla claro")) {
            estadoEl.textContent = "Texto transcrito. Puedes editarlo o enviarlo.";
        }
    };

    try {
        rec.start();
    } catch {
        detenerDictado();
    }
}
// #endregion

// #region 3. DOM DE MODALES (ENVIAR, BLOQUEANTE ENTRANTE, HISTORIAL Y GUÍA DE PRUEBA)
function montarDomMensajeria() {
    if (domMontado) return;
    domMontado = true;

    const wrap = document.createElement("div");
    wrap.id = "lepaMensajeriaRoot";
    wrap.innerHTML = `
        <!-- 1. Modal Redactar Mensaje Oficial (con Dictado por Voz) -->
        <div id="modalLepaEnviar" class="fondo-modal" role="dialog" aria-modal="true" aria-labelledby="lepaEnvTitulo">
            <div class="caja-modal lepa-msg-modal">
                <div class="modal-head">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span>${svgLepaMensajero(false)}</span>
                        <div>
                            <h3 id="lepaEnvTitulo">Mensaje Oficial de Lepa</h3>
                            <p id="lepaEnvContexto" class="modal-sub">Envía un aviso inmediato con alerta en pantalla.</p>
                        </div>
                    </div>
                    <button type="button" class="btn-cerrar-x" id="btnCerrarLepaEnv" aria-label="Cerrar">✕</button>
                </div>

                <div id="lepaUnidadPanel" class="lepa-unidad-panel oculto">
                    <div id="lepaUnidadSituacion" class="lepa-unidad-situacion"></div>
                    <div id="lepaUnidadControles" class="lepa-unidad-controles"></div>
                    <div id="lepaUnidadHilo" class="lepa-bloq-hilo oculto"></div>
                </div>

                <form id="formLepaEnviar" autocomplete="off">
                    <label class="portal-etiqueta" for="lepaEnvDestino">Para</label>
                    <select id="lepaEnvDestino" class="portal-campo"></select>

                    <label class="portal-etiqueta">Mensajes rápidos</label>
                    <div class="lepa-chips-rapidos" id="lepaEnvChips">
                        ${CHIPS_ENVIAR_TEC.map(t => `<button type="button" class="lepa-chip-msg" data-chip-env="${esc(t)}">${esc(t)}</button>`).join("")}
                    </div>

                    <div class="lepa-voz-head">
                        <label class="portal-etiqueta" for="lepaEnvTexto" style="margin:0;">Mensaje *</label>
                        <button type="button" class="btn-voz-lepa" id="btnVozEnviar">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="16" height="16"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
                            <span class="voz-lbl">Dictar por voz</span>
                        </button>
                    </div>
                    <textarea id="lepaEnvTexto" class="lepa-textarea" rows="3" placeholder="Dicta con el botón de voz o escribe aquí tu mensaje..."></textarea>
                    <div id="lepaEnvVozEstado" class="lepa-voz-estado"></div>

                    <div class="modal-actions">
                        <button type="button" class="btn-pildora" id="btnCancelLepaEnv">Cancelar</button>
                        <button type="submit" class="btn-oscuro" id="btnSubmitLepaEnv">Enviar Aviso Oficial</button>
                    </div>
                </form>
            </div>
        </div>

        <!-- 2. VENTANA CENTRAL BLOQUEANTE (OBLIGA A ATENDER O RESPONDER) -->
        <div id="modalLepaBloqueo" class="lepa-bloqueo-overlay" role="alertdialog" aria-modal="true" aria-labelledby="lepaBloqTitulo">
            <div class="lepa-bloqueo-card">
                <div class="lepa-bloqueo-banner">
                    <span id="lepaBloqAvatar">${svgLepaMensajero(true)}</span>
                    <div style="flex:1; min-width:0;">
                        <div class="lepa-bloqueo-tag" id="lepaBloqCola">MENSAJE OFICIAL DE LEPA · REQUIERE ATENCIÓN</div>
                        <h2 id="lepaBloqTitulo">Nuevo mensaje recibido</h2>
                        <div class="lepa-bloqueo-meta" id="lepaBloqMeta"></div>
                    </div>
                </div>

                <div class="lepa-bloqueo-vehiculo oculto" id="lepaBloqVehiculo"></div>
                <div class="lepa-unidad-situacion oculto" id="lepaBloqSituacion"></div>
                <div class="lepa-bloq-equipo oculto" id="lepaBloqEquipo"></div>
                <div class="lepa-bloq-hilo oculto" id="lepaBloqHilo"></div>

                <div class="lepa-bloqueo-texto" id="lepaBloqTexto"></div>

                <div class="lepa-bloqueo-resp-wrap">
                    <div class="lepa-voz-head" style="margin-bottom:6px;">
                        <span class="portal-etiqueta" style="margin:0;">Responder (opcional)</span>
                        <button type="button" class="btn-voz-lepa" id="btnVozResponder">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="16" height="16"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
                            <span class="voz-lbl">Dictar por voz</span>
                        </button>
                    </div>

                    <div class="lepa-chips-rapidos" id="lepaBloqChips">
                        ${CHIPS_RESPUESTA.map(t => `<button type="button" class="lepa-chip-msg" data-chip-resp="${esc(t)}">${esc(t)}</button>`).join("")}
                    </div>

                    <textarea id="lepaBloqRespInput" class="lepa-textarea" rows="2" placeholder="Escribe o dicta una respuesta para devolver aviso al remitente..."></textarea>
                    <div id="lepaBloqVozEstado" class="lepa-voz-estado"></div>
                </div>

                <div class="lepa-bloqueo-actions">
                    <button type="button" class="btn-pildora lepa-btn-enterado" id="btnLepaEnterado">✓ Enterado / Atendido</button>
                    <button type="button" class="btn-oscuro lepa-btn-responder" id="btnLepaResponder">Enviar Respuesta y Cerrar</button>
                </div>
            </div>
        </div>

        <!-- 3. Modal Historial / Bandeja de Mensajes del Día -->
        <div id="modalLepaBandeja" class="fondo-modal" role="dialog" aria-modal="true">
            <div class="caja-modal lepa-msg-modal">
                <div class="modal-head">
                    <div>
                        <h3>Mensajería Oficial de Lepa</h3>
                        <p class="modal-sub">Historial reciente de avisos y respuestas con Asesores y Taller.</p>
                    </div>
                    <button type="button" class="btn-cerrar-x" id="btnCerrarBandeja" aria-label="Cerrar">✕</button>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
                    <button type="button" class="btn-oscuro" id="btnNuevoDesdeBandeja">+ Nuevo Mensaje</button>
                    <button type="button" class="btn-pildora" id="btnAbrirGuiaDesdeBandeja">¿Cómo funciona?</button>
                </div>
                <div id="lepaBandejaLista" class="lepa-bandeja-lista"></div>
            </div>
        </div>

        <!-- 4. Guía de Fase de Prueba explicada por Lepa -->
        <div id="modalLepaGuia" class="fondo-modal" role="dialog" aria-modal="true">
            <div class="caja-modal lepa-msg-modal">
                <div class="modal-head">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span>${svgLepaMensajero(false)}</span>
                        <div>
                            <h3>¡Hola! Soy Lepa · Fase de Prueba</h3>
                            <p class="modal-sub">Te explico en 30 segundos qué puedes hacer con mi mensajería oficial.</p>
                        </div>
                    </div>
                    <button type="button" class="btn-cerrar-x" id="btnCerrarGuia" aria-label="Cerrar">✕</button>
                </div>
                <div id="lepaGuiaContenido" class="lepa-guia-pasos"></div>
                <div class="modal-actions">
                    <button type="button" class="btn-oscuro" id="btnEntendidoGuia" style="width:100%;">¡Entendido, vamos a probarlo!</button>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(wrap);

    // Eventos Modal Enviar
    const cerrarEnviar = () => {
        detenerDictado();
        unidadKeyModalActiva = "";
        document.getElementById("modalLepaEnviar").classList.remove("abierto");
    };
    document.getElementById("btnCerrarLepaEnv").addEventListener("click", cerrarEnviar);
    document.getElementById("btnCancelLepaEnv").addEventListener("click", cerrarEnviar);
    document.getElementById("modalLepaEnviar").addEventListener("click", (e) => {
        if (e.target.id === "modalLepaEnviar") cerrarEnviar();
    });

    document.getElementById("lepaUnidadControles").addEventListener("click", async (e) => {
        const btn = e.target.closest("#btnGuardarEstadoUnidad");
        if (!btn || !unidadKeyModalActiva) return;
        const respSel = document.getElementById("lepaEstadoResponsable");
        const estSel = document.getElementById("lepaEstadoSelect");
        const repInp = document.getElementById("lepaEstadoReporte");
        const fb = document.getElementById("lepaEstadoFeedback");
        const responsableId = respSel ? respSel.value : "";
        const estadoActual = estSel ? estSel.value : "";
        const ultimoReporte = repInp ? repInp.value.trim() : "";

        btn.disabled = true;
        try {
            const ok = await actualizarEstadoUnidadTaller({
                uKey: unidadKeyModalActiva,
                cita: contextoEnvio,
                responsableId,
                estadoActual,
                ultimoReporte
            });
            if (!ok) {
                if (fb) fb.textContent = "Solo el Técnico o Asesor puede actualizar la situación.";
                return;
            }
            if (fb) fb.textContent = "Situación actualizada.";
            renderSituacionEnModalEnviar(unidadKeyModalActiva, contextoEnvio);
            if (typeof onToastCb === "function") onToastCb("Situación de la unidad actualizada.", "ok");
        } catch (err) {
            console.error(err);
            if (fb) fb.textContent = "Error al guardar situación.";
        } finally {
            btn.disabled = false;
        }
    });

    document.getElementById("lepaEnvChips").addEventListener("click", (e) => {
        const chip = e.target.closest("[data-chip-env]");
        if (!chip) return;
        const ta = document.getElementById("lepaEnvTexto");
        ta.value = ta.value.trim() ? `${ta.value.trim()}. ${chip.dataset.chipEnv}` : chip.dataset.chipEnv;
        ta.focus();
    });

    document.getElementById("btnVozEnviar").addEventListener("click", (e) => {
        toggleDictadoEnInput(
            document.getElementById("lepaEnvTexto"),
            e.currentTarget,
            document.getElementById("lepaEnvVozEstado")
        );
    });

    document.getElementById("formLepaEnviar").addEventListener("submit", async (e) => {
        e.preventDefault();
        detenerDictado();
        const destino = document.getElementById("lepaEnvDestino").value;
        const texto = document.getElementById("lepaEnvTexto").value.trim();
        const est = document.getElementById("lepaEnvVozEstado");

        if (!destino || !texto) {
            est.textContent = "Selecciona el destinatario y escribe o dicta un mensaje.";
            return;
        }

        const btn = document.getElementById("btnSubmitLepaEnv");
        btn.disabled = true;
        btn.textContent = "Enviando...";
        try {
            await enviarMensajeOficial({
                para: destino,
                texto,
                cita: contextoEnvio
            });
            cerrarEnviar();
            if (typeof onToastCb === "function") {
                onToastCb(`Aviso oficial enviado a ${nombreDestinoPorId(destino)}.`, "ok");
            }
        } catch (err) {
            console.error(err);
            est.textContent = "Error al enviar. Revisa tu conexión.";
        } finally {
            btn.disabled = false;
            btn.textContent = "Enviar Aviso Oficial";
        }
    });

    // Eventos Ventana Bloqueante (NO se cierra con backdrop ni Escape)
    document.getElementById("lepaBloqChips").addEventListener("click", (e) => {
        const chip = e.target.closest("[data-chip-resp]");
        if (!chip) return;
        document.getElementById("lepaBloqRespInput").value = chip.dataset.chipResp;
    });

    document.getElementById("btnVozResponder").addEventListener("click", (e) => {
        toggleDictadoEnInput(
            document.getElementById("lepaBloqRespInput"),
            e.currentTarget,
            document.getElementById("lepaBloqVozEstado")
        );
    });

    document.getElementById("btnLepaEnterado").addEventListener("click", () => atenderMensajeActivo(false));
    document.getElementById("btnLepaResponder").addEventListener("click", () => atenderMensajeActivo(true));

    // Eventos Bandeja
    const cerrarBandeja = () => document.getElementById("modalLepaBandeja").classList.remove("abierto");
    document.getElementById("btnCerrarBandeja").addEventListener("click", cerrarBandeja);
    document.getElementById("modalLepaBandeja").addEventListener("click", (e) => {
        if (e.target.id === "modalLepaBandeja") cerrarBandeja();
    });
    document.getElementById("btnNuevoDesdeBandeja").addEventListener("click", () => {
        cerrarBandeja();
        abrirModalMensajeLepa(null);
    });
    document.getElementById("btnAbrirGuiaDesdeBandeja").addEventListener("click", () => {
        cerrarBandeja();
        abrirGuiaFasePrueba(true);
    });

    // Eventos Guía Fase de Prueba
    const cerrarGuia = () => {
        document.getElementById("modalLepaGuia").classList.remove("abierto");
        try { localStorage.setItem(`lepa_guia_taller_v1_${miId}`, "1"); } catch { /* noop */ }
    };
    document.getElementById("btnCerrarGuia").addEventListener("click", cerrarGuia);
    document.getElementById("btnEntendidoGuia").addEventListener("click", cerrarGuia);
}
// #endregion

// #region 4. ENVÍO, RECEPCIÓN BLOQUEANTE Y BANDEJA
function construirEquipoUnidad(cita) {
    const set = new Set(["taller:jefe"]);
    if (cita?.tecnico) {
        const tId = `taller:${String(cita.tecnico).trim().toLowerCase()}`;
        if (DESTINATARIOS.some(d => d.id === tId)) set.add(tId);
    }
    if (cita?.Asesor || cita?.asesor) {
        set.add(detectarAsesorId(cita.Asesor || cita.asesor));
    }
    if (miId && miId !== "admin:main") set.add(miId);
    return Array.from(set);
}

function buildHtmlSituacionUnidad(sit) {
    const actTxt = [sit.actualizadoPorNombre, sit.actualizadoHora].filter(Boolean).join(" · ");
    return `
        <div class="lepa-unidad-sit-grid">
            <div>
                <span class="lepa-unidad-lbl">En manos de</span>
                <strong class="lepa-unidad-val">${esc(sit.responsableNombre)}</strong>
                ${sit.responsableRol ? `<span class="lepa-unidad-rol">${esc(sit.responsableRol)}</span>` : ""}
            </div>
            <div>
                <span class="lepa-unidad-lbl">Estado actual</span>
                <strong class="lepa-unidad-val">${esc(sit.estadoActual)}</strong>
            </div>
            <div class="lepa-unidad-sit-full">
                <span class="lepa-unidad-lbl">Último reporte${actTxt ? ` (${esc(actTxt)})` : ""}</span>
                <div class="lepa-unidad-reporte">${esc(sit.ultimoReporte)}</div>
            </div>
        </div>
    `;
}

export async function actualizarEstadoUnidadTaller({ uKey = "", cita = null, responsableId = "", responsableNombre = "", responsableRol = "", estadoActual = "", ultimoReporte = "" } = {}) {
    if (!dbRef || !miId) return false;
    const rolActual = esJefe ? "jefe" : "tecnico";
    if (esJefe || !puedeEditarEstadoUnidad(rolActual, miId)) return false;

    const key = uKey || sanitizarUnidadKey(cita);
    if (!key) return false;

    const prevMeta = conversacionesCache[key]?.meta || {};
    const ahora = Date.now();
    const hora = horaAhora();
    const matchResp = RESPONSABLES_UNIDAD.find(r => r.id === responsableId);
    const finalRespId = String(responsableId || prevMeta.responsableActualId || miId).trim();
    const finalRespNombre = String(responsableNombre || matchResp?.nombre || nombreDestinoPorId(finalRespId) || miNombre).trim();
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

    const folio = String(cita?.Folio || cita?.folio || prevMeta.folio || "").trim();
    const cliente = String(cita?.Cliente || cita?.cliente || prevMeta.cliente || "").trim();
    const vehiculo = String(cita?.Vehiculo || cita?.vehiculo || prevMeta.vehiculo || "").trim();
    const placas = String(cita?.Placas || cita?.placas || prevMeta.placas || "").trim();
    const asesorTxt = cita?.Asesor || cita?.asesor || "";
    const asesorId = String(prevMeta.asesorId || (asesorTxt ? detectarAsesorId(asesorTxt) : "")).trim();
    const asesorNombre = String(prevMeta.asesorNombre || asesorTxt || "").trim();
    const tecRaw = cita?.tecnico ? `taller:${String(cita.tecnico).trim().toLowerCase()}` : "";
    const tecnicoId = String(tecRaw || prevMeta.tecnicoId || "").trim();
    const tecnicoNombre = String((tecRaw ? nombreCortoPorId(tecRaw) : "") || prevMeta.tecnicoNombre || "").trim();

    if (folio) updates[`conversaciones_unidad/${key}/meta/folio`] = folio;
    if (cliente) updates[`conversaciones_unidad/${key}/meta/cliente`] = cliente;
    if (vehiculo) updates[`conversaciones_unidad/${key}/meta/vehiculo`] = vehiculo;
    if (placas) updates[`conversaciones_unidad/${key}/meta/placas`] = placas;
    if (asesorId) updates[`conversaciones_unidad/${key}/meta/asesorId`] = asesorId;
    if (asesorNombre) updates[`conversaciones_unidad/${key}/meta/asesorNombre`] = asesorNombre;
    if (tecnicoId) updates[`conversaciones_unidad/${key}/meta/tecnicoId`] = tecnicoId;
    if (tecnicoNombre) updates[`conversaciones_unidad/${key}/meta/tecnicoNombre`] = tecnicoNombre;

    const baseParts = Array.isArray(prevMeta.participantes) ? prevMeta.participantes : [];
    const equipo = construirEquipoUnidad(cita);
    const mergedParts = Array.from(new Set([...baseParts, ...equipo].filter(id => id && id !== "admin:main")));
    if (mergedParts.length) updates[`conversaciones_unidad/${key}/meta/participantes`] = mergedParts;

    // Actualizar caché local optimista antes de escribir para evitar lecturas obsoletas inmediatas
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

export async function enviarMensajeGrupoUnidad({ participantes, texto, cita = null, unidadKeyForzada = "", esRespuestaDe = "" }) {
    if (!dbRef || !miId) throw new Error("Sin sesión activa");
    const rolActual = esJefe ? "jefe" : "tecnico";
    if (!puedeComentarHilo(rolActual, miId)) return false;

    const uKey = unidadKeyForzada || sanitizarUnidadKey(cita);
    const ahora = Date.now();
    const hora = horaAhora();
    const prevMeta = conversacionesCache[uKey]?.meta || {};
    const prevParts = Array.isArray(prevMeta.participantes) ? prevMeta.participantes : [];
    const todos = Array.from(new Set([...prevParts, ...(participantes || []), miId].filter(id => id && id !== "admin:main")));
    const destinos = todos.filter(p => p !== miId);

    const msgRef = push(ref(dbRef, `conversaciones_unidad/${uKey}/mensajes`));
    const msgId = msgRef.key;

    const updates = {};
    updates[`conversaciones_unidad/${uKey}/meta/unidadKey`] = uKey;
    const folio = String(cita?.Folio || cita?.folio || prevMeta.folio || "").trim();
    const cliente = String(cita?.Cliente || cita?.cliente || prevMeta.cliente || "").trim();
    const vehiculo = String(cita?.Vehiculo || cita?.vehiculo || prevMeta.vehiculo || "").trim();
    const placas = String(cita?.Placas || cita?.placas || prevMeta.placas || "").trim();
    if (folio) updates[`conversaciones_unidad/${uKey}/meta/folio`] = folio;
    if (cliente) updates[`conversaciones_unidad/${uKey}/meta/cliente`] = cliente;
    if (vehiculo) updates[`conversaciones_unidad/${uKey}/meta/vehiculo`] = vehiculo;
    if (placas) updates[`conversaciones_unidad/${uKey}/meta/placas`] = placas;
    if (cita?.Asesor || cita?.asesor) {
        updates[`conversaciones_unidad/${uKey}/meta/asesorId`] = detectarAsesorId(cita.Asesor || cita.asesor);
        updates[`conversaciones_unidad/${uKey}/meta/asesorNombre`] = String(cita.Asesor || cita.asesor).trim();
    }
    if (cita?.tecnico) {
        const tId = `taller:${String(cita.tecnico).trim().toLowerCase()}`;
        updates[`conversaciones_unidad/${uKey}/meta/tecnicoId`] = tId;
        updates[`conversaciones_unidad/${uKey}/meta/tecnicoNombre`] = nombreCortoPorId(tId);
    }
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
        rol: rolActual,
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

    const nombresDest = destinos.map(nombreCortoPorId).join(", ");
    destinos.forEach(destId => {
        const lRef = push(ref(dbRef, "mensajes_lepa"));
        const payload = {
            id: lRef.key,
            de: miId,
            deNombre: miNombre,
            para: destId,
            paraNombre: nombreDestinoPorId(destId),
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

export async function enviarMensajeOficial({ para, texto, cita = null, esRespuestaDe = "" }) {
    if (!dbRef || !miId) throw new Error("Sin sesión activa");
    const rolActual = esJefe ? "jefe" : "tecnico";
    if (!puedeComentarHilo(rolActual, miId)) return false;
    if (para === "equipo:unidad") {
        const equipo = construirEquipoUnidad(cita);
        return enviarMensajeGrupoUnidad({ participantes: equipo, texto, cita, esRespuestaDe });
    }
    const newRef = push(ref(dbRef, "mensajes_lepa"));
    const id = newRef.key;
    const payload = {
        id,
        de: miId,
        deNombre: miNombre,
        para,
        paraNombre: nombreDestinoPorId(para),
        folio: String(cita?.Folio || cita?.folio || ""),
        vehiculo: String(cita?.Vehiculo || cita?.vehiculo || ""),
        placas: String(cita?.Placas || cita?.placas || ""),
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
    return id;
}

function renderSituacionEnModalEnviar(uKey, cita) {
    const sitEl = document.getElementById("lepaUnidadSituacion");
    const hiloEl = document.getElementById("lepaUnidadHilo");
    if (!sitEl || !hiloEl || !uKey) return;

    const conv = conversacionesCache[uKey] || null;
    const sit = resolverEstadoUnidad(conv?.meta, cita);
    sitEl.innerHTML = buildHtmlSituacionUnidad(sit);

    const msgs = conv?.mensajes
        ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-12)
        : [];
    if (msgs.length > 0) {
        hiloEl.classList.remove("oculto");
        hiloEl.innerHTML = msgs.map(m => {
            const propio = m.de === miId;
            return `<div class="lepa-hilo-item ${propio ? "propio" : ""}">
                <div class="lepa-hilo-meta"><strong>${esc(m.deNombre || nombreCortoPorId(m.de))}</strong><span>${esc(m.hora || "")}</span></div>
                <div>${esc(m.texto || "")}</div>
            </div>`;
        }).join("");
        hiloEl.scrollTop = hiloEl.scrollHeight;
    } else {
        hiloEl.classList.remove("oculto");
        hiloEl.innerHTML = `<div class="kpi-sub-txt" style="text-align:center; padding:6px;">Sin mensajes previos en esta unidad.</div>`;
    }
}

function renderControlesUnidadEnModalEnviar(uKey, cita) {
    const ctrlEl = document.getElementById("lepaUnidadControles");
    if (!ctrlEl) return;

    const rolActual = esJefe ? "jefe" : "tecnico";
    if (!puedeEditarEstadoUnidad(rolActual, miId)) {
        ctrlEl.innerHTML = `<div class="lepa-unidad-visor-tag">👁️ Modo visor (Jefe de Taller): puedes consultar en manos de quién está el carro y comentar en el hilo, sin reasignar la unidad.</div>`;
        return;
    }

    const conv = conversacionesCache[uKey] || null;
    const sit = resolverEstadoUnidad(conv?.meta, cita);
    const respOpts = [...RESPONSABLES_UNIDAD];
    if (sit.responsableId && !respOpts.some(r => r.id === sit.responsableId)) {
        respOpts.unshift({ id: sit.responsableId, nombre: sit.responsableNombre, rol: sit.responsableRol });
    }
    const estOpts = [...ESTADOS_UNIDAD_TALLER];
    if (sit.estadoActual && !estOpts.includes(sit.estadoActual)) {
        estOpts.unshift(sit.estadoActual);
    }

    ctrlEl.innerHTML = `
        <div class="lepa-unidad-ctrl-grid">
            <div>
                <label class="portal-etiqueta" for="lepaEstadoResponsable" style="margin-top:0;">En manos de quién está</label>
                <select id="lepaEstadoResponsable" class="portal-campo">
                    ${respOpts.map(r => `<option value="${esc(r.id)}" ${r.id === sit.responsableId ? "selected" : ""}>${esc(r.nombre)}</option>`).join("")}
                </select>
            </div>
            <div>
                <label class="portal-etiqueta" for="lepaEstadoSelect" style="margin-top:0;">Estado actual</label>
                <select id="lepaEstadoSelect" class="portal-campo">
                    ${estOpts.map(e => `<option value="${esc(e)}" ${e === sit.estadoActual ? "selected" : ""}>${esc(e)}</option>`).join("")}
                </select>
            </div>
        </div>
        <label class="portal-etiqueta" for="lepaEstadoReporte">Reporte / situación actual</label>
        <div class="lepa-unidad-reporte-row">
            <input type="text" id="lepaEstadoReporte" class="portal-campo" value="${esc(sit.ultimoReporte === "Sin reporte registrado" ? "" : sit.ultimoReporte)}" placeholder="Ej. Revisando frenos, esperando autorización...">
            <button type="button" class="btn-oscuro" id="btnGuardarEstadoUnidad">Actualizar</button>
        </div>
        <div id="lepaEstadoFeedback" class="lepa-voz-estado"></div>
    `;
}

function renderHiloEnBloqueo(msg) {
    const sitBox = document.getElementById("lepaBloqSituacion");
    const eqBox = document.getElementById("lepaBloqEquipo");
    const hiloBox = document.getElementById("lepaBloqHilo");
    if (!eqBox || !hiloBox) return;

    const esGrupo = Boolean(msg?.esGrupoUnidad || msg?.unidadKey);
    if (!esGrupo) {
        if (sitBox) sitBox.classList.add("oculto");
        eqBox.classList.add("oculto");
        hiloBox.classList.add("oculto");
        return;
    }

    const conv = msg.unidadKey ? conversacionesCache[msg.unidadKey] : null;
    if (sitBox) {
        const sit = resolverEstadoUnidad(conv?.meta, msg);
        sitBox.innerHTML = buildHtmlSituacionUnidad(sit);
        sitBox.classList.remove("oculto");
    }

    const parts = Array.isArray(conv?.meta?.participantes) && conv.meta.participantes.length
        ? conv.meta.participantes
        : (Array.isArray(msg.participantes) ? msg.participantes : []);

    if (parts.length) {
        eqBox.classList.remove("oculto");
        eqBox.innerHTML = `<span>📡 Conversación simultánea:</span>` +
            parts.map(p => `<span class="lepa-bloq-eq-pill">${esc(nombreCortoPorId(p))}</span>`).join("");
    } else {
        eqBox.classList.add("oculto");
    }

    const msgs = conv?.mensajes
        ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0)).slice(-6)
        : [];
    if (msgs.length > 1) {
        hiloBox.classList.remove("oculto");
        hiloBox.innerHTML = msgs.map(m => {
            const propio = m.de === miId;
            return `<div class="lepa-hilo-item ${propio ? "propio" : ""}">
                <div class="lepa-hilo-meta"><strong>${esc(m.deNombre || nombreCortoPorId(m.de))}</strong><span>${esc(m.hora || "")}</span></div>
                <div>${esc(m.texto || "")}</div>
            </div>`;
        }).join("");
        hiloBox.scrollTop = hiloBox.scrollHeight;
    } else {
        hiloBox.classList.add("oculto");
    }
}

function mostrarSiguienteBloqueo() {
    const overlay = document.getElementById("modalLepaBloqueo");
    if (!overlay) return;

    if (colaBloqueo.length === 0) {
        mensajeBloqueoActivo = null;
        detenerDictado();
        overlay.classList.remove("abierto");
        return;
    }

    const msg = colaBloqueo[0];
    mensajeBloqueoActivo = msg;
    const esGrupo = Boolean(msg.esGrupoUnidad || msg.unidadKey);

    document.getElementById("lepaBloqCola").textContent = esGrupo
        ? (colaBloqueo.length > 1
            ? `🚨 AVISO SIMULTÁNEO DE UNIDAD (${colaBloqueo.length} PENDIENTES) · EQUIPO`
            : "🚨 AVISO SIMULTÁNEO DE UNIDAD · JEFE / TÉCNICO / ASESOR")
        : (colaBloqueo.length > 1
            ? `MENSAJE OFICIAL DE LEPA (${colaBloqueo.length} PENDIENTES) · REQUIERE ATENCIÓN`
            : "MENSAJE OFICIAL DE LEPA · REQUIERE ATENCIÓN");

    document.getElementById("lepaBloqTitulo").textContent = msg.esRespuestaDe
        ? `Respuesta de ${msg.deNombre || msg.de}`
        : `Mensaje de ${msg.deNombre || msg.de}`;

    document.getElementById("lepaBloqMeta").textContent = esGrupo
        ? `Enviado a las ${msg.hora || "-"} · Tu respuesta la verán todos en la unidad`
        : `Enviado a las ${msg.hora || "-"}`;

    const vehBox = document.getElementById("lepaBloqVehiculo");
    if (msg.vehiculo || msg.placas || msg.folio) {
        vehBox.classList.remove("oculto");
        vehBox.innerHTML = `
            <strong>${esc(msg.vehiculo || "Unidad")}</strong>
            ${msg.placas ? `<span class="placa-pill">${esc(msg.placas)}</span>` : ""}
            ${msg.folio ? `<span>Folio ${esc(msg.folio)}</span>` : ""}
            ${msg.cliente ? `<span>· ${esc(msg.cliente)}</span>` : ""}
        `;
    } else {
        vehBox.classList.add("oculto");
    }

    renderHiloEnBloqueo(msg);

    const bloqTxt = document.getElementById("lepaBloqTexto");
    bloqTxt.textContent = msg.texto || "";
    document.getElementById("lepaBloqRespInput").value = "";
    document.getElementById("lepaBloqVozEstado").textContent = "";

    const btnRes = document.getElementById("btnLepaResponder");
    if (btnRes) {
        btnRes.textContent = esGrupo ? "Responder a Todo el Equipo" : "Enviar Respuesta y Cerrar";
    }

    overlay.classList.add("abierto");

    if (!sonidoYaTocadoIds.has(msg.id)) {
        sonidoYaTocadoIds.add(msg.id);
        reproducirChimeLepa();
    }
}

async function atenderMensajeActivo(conRespuesta) {
    if (!mensajeBloqueoActivo || !dbRef) return;
    detenerDictado();

    const msg = mensajeBloqueoActivo;
    const respTexto = document.getElementById("lepaBloqRespInput").value.trim();

    if (conRespuesta && !respTexto) {
        document.getElementById("lepaBloqVozEstado").textContent = "Escribe o dicta tu respuesta (o presiona Enterado).";
        return;
    }

    const btnEnt = document.getElementById("btnLepaEnterado");
    const btnRes = document.getElementById("btnLepaResponder");
    btnEnt.disabled = true;
    btnRes.disabled = true;

    try {
        const ahora = Date.now();
        const hora = horaAhora();
        const updatesAtender = {
            [`mensajes_lepa/${msg.id}/estado`]: "atendido",
            [`mensajes_lepa/${msg.id}/atendidoTs`]: ahora,
            [`mensajes_lepa/${msg.id}/atendidoHora`]: hora,
            [`mensajes_lepa/${msg.id}/respuestaTexto`]: conRespuesta ? respTexto : "Enterado / Atendido"
        };

        if (msg.unidadKey && msg.conversacionMsgId) {
            updatesAtender[`conversaciones_unidad/${msg.unidadKey}/mensajes/${msg.conversacionMsgId}/leidoPor/${miId}`] = {
                nombre: miNombre,
                hora,
                ts: ahora
            };
        }
        await update(ref(dbRef), updatesAtender);

        if (conRespuesta && respTexto) {
            const esGrupo = Boolean(msg.esGrupoUnidad || msg.unidadKey);
            if (esGrupo && msg.unidadKey) {
                const convParts = conversacionesCache[msg.unidadKey]?.meta?.participantes;
                const participantes = Array.isArray(convParts) && convParts.length
                    ? convParts
                    : (Array.isArray(msg.participantes) && msg.participantes.length
                        ? msg.participantes
                        : [msg.de, "taller:jefe"].filter(id => id && id !== "admin:main"));
                await enviarMensajeGrupoUnidad({
                    participantes,
                    texto: respTexto,
                    cita: { Folio: msg.folio, Vehiculo: msg.vehiculo, Placas: msg.placas, Cliente: msg.cliente },
                    unidadKeyForzada: msg.unidadKey,
                    esRespuestaDe: msg.id
                });
            } else if (msg.de && msg.de !== miId) {
                await enviarMensajeOficial({
                    para: msg.de,
                    texto: respTexto,
                    cita: {
                        Folio: msg.folio,
                        Vehiculo: msg.vehiculo,
                        Placas: msg.placas,
                        Cliente: msg.cliente
                    },
                    esRespuestaDe: msg.id
                });
            }
        }

        colaBloqueo = colaBloqueo.filter(m => m.id !== msg.id);
        mostrarSiguienteBloqueo();
        if (typeof onToastCb === "function") {
            onToastCb(conRespuesta ? "Respuesta oficial enviada al equipo." : "Mensaje marcado como atendido.", "ok");
        }
    } catch (err) {
        console.error("Error atendiendo mensaje:", err);
        document.getElementById("lepaBloqVozEstado").textContent = "Error de conexión al confirmar. Reintenta.";
    } finally {
        btnEnt.disabled = false;
        btnRes.disabled = false;
    }
}

function renderizarBandeja() {
    const cont = document.getElementById("lepaBandejaLista");
    if (!cont) return;

    const mios = mensajesCache
        .filter(m => m.de === miId || m.para === miId)
        .sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .slice(0, 35);

    if (mios.length === 0) {
        cont.innerHTML = `<div class="empty-state">Sin mensajes oficiales registrados hoy.</div>`;
        return;
    }

    cont.innerHTML = mios.map(m => {
        const enviadoPorMi = m.de === miId;
        const estCls = m.estado === "atendido" ? "terminado" : "confirmado";
        const estTxt = m.estado === "atendido"
            ? `Atendido ${m.atendidoHora || ""}${m.respuestaTexto ? ` · "${m.respuestaTexto}"` : ""}`
            : "Pendiente de leer";
        const tagGrupo = m.esGrupoUnidad ? `<span class="status-pill" style="margin-left:4px; background:#e8f0fe; color:#1d4ed8;">📡 Equipo</span>` : "";
        return `
            <div class="lepa-bandeja-item ${enviadoPorMi ? "propio" : "recibido"}">
                <div class="lepa-bandeja-top">
                    <span>${enviadoPorMi ? `Para: <strong>${esc(m.paraNombre || m.para)}</strong>` : `De: <strong>${esc(m.deNombre || m.de)}</strong>`}${tagGrupo}</span>
                    <span class="kpi-sub-txt">${esc(m.hora || "")}</span>
                </div>
                ${(m.vehiculo || m.placas) ? `<div class="kpi-sub-txt">${esc(m.vehiculo)} · ${esc(m.placas)} ${m.folio ? `· Fol ${esc(m.folio)}` : ""}</div>` : ""}
                <div class="lepa-bandeja-txt">${esc(m.texto || "")}</div>
                <div style="margin-top:4px;"><span class="status-pill ${estCls}">${esc(estTxt)}</span></div>
            </div>
        `;
    }).join("");
}
// #endregion

// #region 5. API PÚBLICA
export function abrirModalMensajeLepa(cita = null) {
    if (!domMontado) montarDomMensajeria();
    contextoEnvio = cita;
    unidadKeyModalActiva = cita ? sanitizarUnidadKey(cita) : "";

    const sel = document.getElementById("lepaEnvDestino");
    const opciones = DESTINATARIOS.filter(d => d.id !== miId);
    const optEquipo = cita
        ? `<option value="equipo:unidad">📡 Hilo de esta unidad (Jefe · Técnico · Asesor)</option>`
        : "";
    sel.innerHTML = optEquipo + opciones.map(d => `<option value="${d.id}">${esc(d.nombre)}</option>`).join("");

    const unidadPanel = document.getElementById("lepaUnidadPanel");
    if (cita) {
        if (unidadPanel) unidadPanel.classList.remove("oculto");
        renderSituacionEnModalEnviar(unidadKeyModalActiva, cita);
        renderControlesUnidadEnModalEnviar(unidadKeyModalActiva, cita);
        sel.value = "equipo:unidad";
        document.getElementById("lepaEnvContexto").textContent =
            `${cita.Vehiculo || "Unidad"} · ${cita.Placas || "S/P"} · Folio ${cita.Folio || "-"}`;
    } else {
        if (unidadPanel) unidadPanel.classList.add("oculto");
        const ctrlEl = document.getElementById("lepaUnidadControles");
        if (ctrlEl) ctrlEl.innerHTML = "";
        document.getElementById("lepaEnvContexto").textContent =
            "Envía un aviso oficial en tiempo real al equipo.";
    }

    document.getElementById("lepaEnvTexto").value = "";
    document.getElementById("lepaEnvVozEstado").textContent = soportaVoz()
        ? "Tip: Toca 'Dictar por voz' si tienes las manos ocupadas."
        : "";
    document.getElementById("modalLepaEnviar").classList.add("abierto");
}

export function abrirBandejaMensajesLepa() {
    if (!domMontado) montarDomMensajeria();
    renderizarBandeja();
    document.getElementById("modalLepaBandeja").classList.add("abierto");
}

export function abrirGuiaFasePrueba(forzar = false) {
    if (!domMontado || !miId) return;
    if (!forzar) {
        try {
            if (localStorage.getItem(`lepa_guia_taller_v1_${miId}`) === "1") return;
        } catch { /* noop */ }
    }

    const pasos = esJefe
        ? [
            { num: "1", tit: "Situación por Unidad e Hilo del Equipo", txt: "En cualquier unidad toca 'Mensaje' para ver en manos de quién está el carro, su último reporte y comentar con Técnico y Asesor." },
            { num: "2", tit: "Ventana bloqueante garantizada", txt: "Cuando te envíen un mensaje o aviso simultáneo de unidad, aparecerá una ventana grande al centro con sonido suave, situación actual e historial del vehículo." },
            { num: "3", tit: "Dictado por Voz y Respuestas Rápidas", txt: "Usa el micrófono para dictar sin escribir y mantén sincronizado al equipo en tiempo real." }
        ]
        : [
            { num: "1", tit: "Actualiza en manos de quién está el carro", txt: "En la unidad que trabajas toca 'Mensaje' para ver o actualizar quién tiene el carro, su estado actual y último reporte, además de comentar con el equipo." },
            { num: "2", tit: "Dictado por Voz (manos libres)", txt: "Toca el botón 'Dictar por voz' 🎤 y habla claro: lo que digas se convierte en texto automáticamente para que no tengas que teclear con las manos sucias." },
            { num: "3", tit: "Respuestas rápidas al instante", txt: "Cuando te escriban, responde con 1 toque o con voz para que Asesor y Jefe de Taller vean el avance al momento." }
        ];

    document.getElementById("lepaGuiaContenido").innerHTML = pasos.map(p => `
        <div class="lepa-guia-item">
            <span class="lepa-guia-num">${p.num}</span>
            <div>
                <strong>${esc(p.tit)}</strong>
                <p>${esc(p.txt)}</p>
            </div>
        </div>
    `).join("");

    document.getElementById("modalLepaGuia").classList.add("abierto");
}

export function iniciarMensajeriaLepa({ db, userRole, userName, esJefeTaller, onToast }) {
    detenerMensajeriaLepa();
    dbRef = db;
    miId = `taller:${String(userRole || "").toLowerCase()}`;
    miNombre = esJefeTaller ? `${userName} (Asesor Técnico)` : `${userName} (Técnico)`;
    esJefe = Boolean(esJefeTaller);
    onToastCb = onToast;

    montarDomMensajeria();
    activarPresenciaTaller();

    unsubConversaciones = onValue(ref(dbRef, "conversaciones_unidad"), (snap) => {
        conversacionesCache = snap.val() || {};
        if (mensajeBloqueoActivo && mensajeBloqueoActivo.unidadKey) {
            renderHiloEnBloqueo(mensajeBloqueoActivo);
        }
        if (unidadKeyModalActiva && document.getElementById("modalLepaEnviar")?.classList.contains("abierto")) {
            renderSituacionEnModalEnviar(unidadKeyModalActiva, contextoEnvio);
        }
    }, (err) => console.error("Error escuchando conversaciones_unidad:", err));

    unsubMensajes = onValue(ref(dbRef, "mensajes_lepa"), (snap) => {
        const raw = snap.val() || {};
        mensajesCache = Object.entries(raw)
            .map(([k, v]) => (v ? { ...v, id: v.id || k } : null))
            .filter(Boolean);

        // Filtrar mensajes pendientes dirigidos a mí (últimas 48 horas para no revivir basura vieja)
        const limite = Date.now() - 48 * 3600 * 1000;
        colaBloqueo = mensajesCache
            .filter(m => m.para === miId && m.estado === "pendiente" && (m.ts || Date.now()) >= limite)
            .sort((a, b) => (a.ts || 0) - (b.ts || 0));

        mostrarSiguienteBloqueo();

        if (document.getElementById("modalLepaBandeja")?.classList.contains("abierto")) {
            renderizarBandeja();
        }
    }, (err) => console.error("Error escuchando mensajes_lepa:", err));

    // Mostrar guía de fase de prueba 1 vez por usuario
    setTimeout(() => {
        if (miId && colaBloqueo.length === 0) abrirGuiaFasePrueba(false);
    }, 1500);
}

export function detenerMensajeriaLepa() {
    detenerDictado();
    detenerPresenciaTaller();
    if (unsubMensajes) {
        try { unsubMensajes(); } catch { /* noop */ }
        unsubMensajes = null;
    }
    if (unsubConversaciones) {
        try { unsubConversaciones(); } catch { /* noop */ }
        unsubConversaciones = null;
    }
    mensajesCache = [];
    conversacionesCache = {};
    colaBloqueo = [];
    mensajeBloqueoActivo = null;
    unidadKeyModalActiva = "";
    miId = "";
    document.getElementById("modalLepaBloqueo")?.classList.remove("abierto");
    document.getElementById("modalLepaEnviar")?.classList.remove("abierto");
    document.getElementById("modalLepaBandeja")?.classList.remove("abierto");
    document.getElementById("modalLepaGuia")?.classList.remove("abierto");
}
// #endregion
