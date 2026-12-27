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
let cargaInicialTallerDone = false;
let contextoEnvio = null;

let domMontado = false;
let reconocimientoActivo = null;

function ensureLepaFxLoaded(cb) {
    if (window.LepaMessengerFX) { cb?.(window.LepaMessengerFX); return; }
    const existing = document.querySelector('script[data-lepa-fx-loader="1"]');
    if (existing) {
        if (cb) existing.addEventListener("load", () => cb(window.LepaMessengerFX), { once: true });
        return;
    }
    const sc = document.createElement("script");
    sc.dataset.lepaFxLoader = "1";
    sc.src = new URL("../JS/lepa_messenger_fx.js", import.meta.url).href;
    sc.async = true;
    if (cb) sc.addEventListener("load", () => cb(window.LepaMessengerFX), { once: true });
    document.head.appendChild(sc);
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

function sanitizarUnidadKey(cita) {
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
                    <div id="lepaEnvFxToolbarTaller" style="margin-top:8px;"></div>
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
        document.getElementById("modalLepaEnviar").classList.remove("abierto");
    };
    document.getElementById("btnCerrarLepaEnv").addEventListener("click", cerrarEnviar);
    document.getElementById("btnCancelLepaEnv").addEventListener("click", cerrarEnviar);
    document.getElementById("modalLepaEnviar").addEventListener("click", (e) => {
        if (e.target.id === "modalLepaEnviar") cerrarEnviar();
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
    const set = new Set(["admin:main", "taller:jefe"]);
    if (cita?.tecnico) {
        const tId = `taller:${String(cita.tecnico).trim().toLowerCase()}`;
        if (DESTINATARIOS.some(d => d.id === tId)) set.add(tId);
    }
    if (cita?.Asesor || cita?.asesor) {
        set.add(detectarAsesorId(cita.Asesor || cita.asesor));
    }
    if (miId) set.add(miId);
    return Array.from(set);
}

async function enviarMensajeGrupoUnidad({ participantes, texto, cita = null, unidadKeyForzada = "", esRespuestaDe = "", tipoFx = "", fxId = "" }) {
    if (!dbRef || !miId) throw new Error("Sin sesión activa");
    const uKey = unidadKeyForzada || sanitizarUnidadKey(cita);
    const ahora = Date.now();
    const hora = horaAhora();
    const todos = Array.from(new Set([...(participantes || []), miId].filter(Boolean)));
    const destinos = todos.filter(p => p !== miId);
    const rolActual = esJefe ? "jefe" : "tecnico";

    const msgRef = push(ref(dbRef, `conversaciones_unidad/${uKey}/mensajes`));
    const msgId = msgRef.key;
    const prevMeta = conversacionesCache[uKey]?.meta || {};

    const updates = {};
    updates[`conversaciones_unidad/${uKey}/meta`] = {
        ...prevMeta,
        unidadKey: uKey,
        folio: String(cita?.Folio || cita?.folio || prevMeta.folio || ""),
        cliente: String(cita?.Cliente || cita?.cliente || prevMeta.cliente || ""),
        vehiculo: String(cita?.Vehiculo || cita?.vehiculo || prevMeta.vehiculo || ""),
        placas: String(cita?.Placas || cita?.placas || prevMeta.placas || ""),
        participantes: todos,
        ultimoTexto: texto,
        ultimoDe: miId,
        ultimoDeNombre: miNombre,
        ultimoTs: ahora,
        ultimaHora: hora
    };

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
    if (tipoFx) msgObj.tipoFx = tipoFx;
    if (fxId) msgObj.fxId = fxId;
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
            folio: String(cita?.Folio || cita?.folio || prevMeta.folio || ""),
            vehiculo: String(cita?.Vehiculo || cita?.vehiculo || prevMeta.vehiculo || ""),
            placas: String(cita?.Placas || cita?.placas || prevMeta.placas || ""),
            cliente: String(cita?.Cliente || cita?.cliente || prevMeta.cliente || ""),
            texto,
            esRespuestaDe,
            unidadKey: uKey,
            conversacionMsgId: msgId,
            esGrupoUnidad: true,
            alertaUrgente: true,
            tipoAlerta: tipoFx === "zumbido" ? "zumbido_messenger" : "aviso_unidad_simultaneo",
            participantes: todos,
            participantesNombres: nombresDest,
            estado: "pendiente",
            ts: ahora,
            hora,
            atendidoTs: null,
            respuestaTexto: ""
        };
        if (tipoFx) payload.tipoFx = tipoFx;
        if (fxId) payload.fxId = fxId;
        updates[`mensajes_lepa/${lRef.key}`] = payload;
    });

    await update(ref(dbRef), updates);
    return msgId;
}

async function enviarMensajeOficial({ para, texto, cita = null, esRespuestaDe = "", tipoFx = "", fxId = "" }) {
    if (!dbRef || !miId) throw new Error("Sin sesión activa");
    if (para === "equipo:unidad") {
        const equipo = construirEquipoUnidad(cita);
        return enviarMensajeGrupoUnidad({ participantes: equipo, texto, cita, esRespuestaDe, tipoFx, fxId });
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
    if (tipoFx) payload.tipoFx = tipoFx;
    if (fxId) payload.fxId = fxId;
    await set(newRef, payload);
    return id;
}

function renderHiloEnBloqueo(msg) {
    const eqBox = document.getElementById("lepaBloqEquipo");
    const hiloBox = document.getElementById("lepaBloqHilo");
    if (!eqBox || !hiloBox) return;

    const esGrupo = Boolean(msg?.esGrupoUnidad || msg?.unidadKey);
    if (!esGrupo) {
        eqBox.classList.add("oculto");
        hiloBox.classList.add("oculto");
        return;
    }

    const conv = msg.unidadKey ? conversacionesCache[msg.unidadKey] : null;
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
            const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);
            return `<div class="lepa-hilo-item ${propio ? "propio" : ""}">
                <div class="lepa-hilo-meta"><strong>${esc(m.deNombre || nombreCortoPorId(m.de))}</strong><span>${esc(m.hora || "")}</span></div>
                <div>${fxHtml || esc(m.texto || "")}</div>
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
    const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(msg);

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
    if (fxHtml) bloqTxt.innerHTML = fxHtml;
    else bloqTxt.textContent = msg.texto || "";
    document.getElementById("lepaBloqRespInput").value = "";
    document.getElementById("lepaBloqVozEstado").textContent = "";

    const btnRes = document.getElementById("btnLepaResponder");
    if (btnRes) {
        btnRes.textContent = esGrupo ? "Responder a Todo el Equipo" : "Enviar Respuesta y Cerrar";
    }

    overlay.classList.add("abierto");

    if (!sonidoYaTocadoIds.has(msg.id)) {
        sonidoYaTocadoIds.add(msg.id);
        const fxKey = msg.conversacionMsgId || msg.id;
        if (msg.tipoFx && cargaInicialTallerDone && !sonidoYaTocadoIds.has(`fx:${fxKey}`)) {
            sonidoYaTocadoIds.add(`fx:${fxKey}`);
            ensureLepaFxLoaded((fx) => fx?.triggerIncomingFx(msg));
        } else {
            reproducirChimeLepa();
        }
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
                    : (Array.isArray(msg.participantes) && msg.participantes.length ? msg.participantes : [msg.de, "admin:main", "taller:jefe"]);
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
        const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);
        return `
            <div class="lepa-bandeja-item ${enviadoPorMi ? "propio" : "recibido"}">
                <div class="lepa-bandeja-top">
                    <span>${enviadoPorMi ? `Para: <strong>${esc(m.paraNombre || m.para)}</strong>` : `De: <strong>${esc(m.deNombre || m.de)}</strong>`}${tagGrupo}</span>
                    <span class="kpi-sub-txt">${esc(m.hora || "")}</span>
                </div>
                ${(m.vehiculo || m.placas) ? `<div class="kpi-sub-txt">${esc(m.vehiculo)} · ${esc(m.placas)} ${m.folio ? `· Fol ${esc(m.folio)}` : ""}</div>` : ""}
                <div class="lepa-bandeja-txt">${fxHtml || esc(m.texto)}</div>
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

    const sel = document.getElementById("lepaEnvDestino");
    const opciones = DESTINATARIOS.filter(d => d.id !== miId);
    const optEquipo = cita
        ? `<option value="equipo:unidad">📡 Todo el equipo de esta unidad (Gerencia · Jefe · Técnico · Asesor)</option>`
        : "";
    sel.innerHTML = optEquipo + opciones.map(d => `<option value="${d.id}">${esc(d.nombre)}</option>`).join("");

    // Pre-seleccionar destinatario inteligente según el vehículo
    if (cita) {
        if (esJefe && cita.tecnico) {
            const techDest = `taller:${String(cita.tecnico).trim().toLowerCase()}`;
            if (opciones.some(o => o.id === techDest)) sel.value = techDest;
        } else {
            sel.value = detectarAsesorId(cita.Asesor);
        }
        document.getElementById("lepaEnvContexto").textContent =
            `${cita.Vehiculo || "Unidad"} · ${cita.Placas || "S/P"} · Folio ${cita.Folio || "-"}`;
    } else {
        document.getElementById("lepaEnvContexto").textContent =
            "Mensajes, zumbidos ⚡ y guiños 🎬 en vivo con todo el equipo.";
    }

    const fxHost = document.getElementById("lepaEnvFxToolbarTaller");
    ensureLepaFxLoaded((fx) => {
        if (!fx || !fxHost) return;
        fx.mountFxToolbar(fxHost, {
            theme: "light",
            onSendNudge: async () => {
                const destino = document.getElementById("lepaEnvDestino").value;
                if (!destino) return false;
                await enviarMensajeOficial({ para: destino, texto: "⚡ Zumbido", cita: contextoEnvio, tipoFx: "zumbido", fxId: "zumbido" });
                fx.playNudge({ deNombre: "Tú", vibrar: true, sonido: true, targetEl: document.querySelector("#modalLepaEnviar .caja-modal") });
                document.getElementById("modalLepaEnviar").classList.remove("abierto");
                if (typeof onToastCb === "function") onToastCb(`⚡ Zumbido enviado a ${nombreDestinoPorId(destino)}`, "ok");
                return true;
            },
            onSendWink: async ({ fxId, tipoFx, texto }) => {
                const destino = document.getElementById("lepaEnvDestino").value;
                if (!destino) return;
                await enviarMensajeOficial({ para: destino, texto, cita: contextoEnvio, tipoFx, fxId });
                document.getElementById("modalLepaEnviar").classList.remove("abierto");
                if (tipoFx === "guino") fx.playWink(fxId, { deNombre: miNombre || "Tú", sonido: true });
                if (typeof onToastCb === "function") onToastCb(`🎬 Enviado a ${nombreDestinoPorId(destino)}`, "ok");
            }
        });
    });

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
            { num: "1", tit: "Mensajería Oficial y Avisos Simultáneos", txt: "En cualquier unidad toca 'Mensaje' para avisar al Asesor, al Técnico o a todo el equipo simultáneamente (incluyendo Gerencia KPI)." },
            { num: "2", tit: "Ventana bloqueante garantizada", txt: "Cuando te envíen un mensaje o aviso simultáneo de unidad, aparecerá una ventana grande al centro con sonido suave y el historial en vivo del vehículo." },
            { num: "3", tit: "Dictado por Voz + Zumbidos y Guiños", txt: "Usa el micrófono para dictar sin escribir y envía zumbidos ⚡ o guiños animados 🎬 estilo Messenger." }
        ]
        : [
            { num: "1", tit: "Avisa al Asesor o al Equipo sin salir de bahía", txt: "En el carro que estás trabajando toca 'Mensaje'. Cuando Gerencia, Jefe de Taller o Asesor manden un aviso simultáneo, te saldrá alerta en pantalla y tu respuesta la verán todos." },
            { num: "2", tit: "Dictado por Voz (manos libres)", txt: "Toca el botón 'Dictar por voz' 🎤 y habla claro: lo que digas se convierte en texto automáticamente para que no tengas que teclear con las manos sucias." },
            { num: "3", tit: "Respuestas rápidas, Zumbidos y Guiños", txt: "Cuando te escriban, responde con 1 toque o con voz, o envía zumbidos ⚡ y guiños animados 🎬." }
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
    cargaInicialTallerDone = false;
    ensureLepaFxLoaded();

    montarDomMensajeria();
    activarPresenciaTaller();

    unsubConversaciones = onValue(ref(dbRef, "conversaciones_unidad"), (snap) => {
        conversacionesCache = snap.val() || {};
        if (mensajeBloqueoActivo && mensajeBloqueoActivo.unidadKey) {
            renderHiloEnBloqueo(mensajeBloqueoActivo);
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
        cargaInicialTallerDone = true;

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
    miId = "";
    document.getElementById("modalLepaBloqueo")?.classList.remove("abierto");
    document.getElementById("modalLepaEnviar")?.classList.remove("abierto");
    document.getElementById("modalLepaBandeja")?.classList.remove("abierto");
    document.getElementById("modalLepaGuia")?.classList.remove("abierto");
}
// #endregion
