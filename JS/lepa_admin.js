// ============================================================================
// ARCHIVO: /JS/lepa_admin.js
// OBJETIVO: Alertas flotantes ligeras y Bandeja de LEPA para el Panel Administrador (main)
// Escucha en vivo `mensajes_lepa` (para: "admin:main") en `window.appPython` (tablero-pruebas).
// Recibe rechazos y confirmaciones de Prepiking desde Refacciones con sonido y botón "Enterado".
// ============================================================================

(function () {
    const SVG_TORTUGA_LEPA = `
        <svg viewBox="12 10 98 78" width="46" height="40" aria-hidden="true">
            <path d="M24 85 C24 52, 40 36, 60 36 C80 36, 96 52, 96 85 Z" fill="#b5693d" stroke="#1e242b" stroke-width="2.4"/>
            <ellipse cx="60" cy="51" rx="30.5" ry="26" fill="#78c8e8" stroke="#1e242b" stroke-width="2.6"/>
            <path d="M35 61 C42 73, 78 73, 85 61 C77 76, 43 76, 35 61 Z" fill="#4fa3c7" opacity="0.5"/>
            <ellipse cx="48" cy="33" rx="10" ry="4" fill="#ffffff" opacity="0.45" transform="rotate(-12 48 33)"/>
            <ellipse cx="36" cy="58.5" rx="4.8" ry="2.6" fill="#ff8ba0" opacity="0.5"/>
            <ellipse cx="84" cy="58.5" rx="4.8" ry="2.6" fill="#ff8ba0" opacity="0.5"/>
            <path d="M27 42 L57 45 L53 56 Q41 59 30 53 Z" fill="#1a1820" stroke="#100e14" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M93 42 L63 45 L67 56 Q79 59 90 53 Z" fill="#1a1820" stroke="#100e14" stroke-width="2.2" stroke-linejoin="round"/>
            <path d="M56 46 Q60 44 64 46" stroke="#100e14" stroke-width="2.6" fill="none"/>
            <path d="M34 45.5 L45 47" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" opacity="0.72"/>
            <path d="M74 47 L85 45.5" stroke="#ffffff" stroke-width="2.1" stroke-linecap="round" opacity="0.72"/>
            <path d="M51 61 Q60 67.5 69 60.5" stroke="#1e242b" stroke-width="2.4" stroke-linecap="round" fill="none"/>
            <circle cx="96" cy="20" r="10" fill="#b83227" stroke="#ffffff" stroke-width="2"/>
            <text x="96" y="24.5" text-anchor="middle" font-size="13.5" font-weight="900" fill="#ffffff">!</text>
        </svg>
    `;

    let mensajesCache = [];
    let conversacionesCache = {};
    let colaPendientes = [];
    let alertaActiva = null;
    const sonidoTocado = new Set();
    let domListo = false;

    const PARTICIPANTES_ADMIN = {
        "admin:main":       { id: "admin:main",       nombre: "Erick · Gerencia KPI",  corto: "Erick",       rol: "admin" },
        "taller:jefe":      { id: "taller:jefe",      nombre: "Jefe de Taller",        corto: "Jefe Taller", rol: "jefe" },
        "taller:daniel":    { id: "taller:daniel",    nombre: "Daniel · Técnico",      corto: "Daniel",      rol: "tecnico" },
        "taller:jorge":     { id: "taller:jorge",     nombre: "Jorge · Técnico",       corto: "Jorge",       rol: "tecnico" },
        "taller:luis":      { id: "taller:luis",      nombre: "Luis · Técnico",        corto: "Luis",        rol: "tecnico" },
        "asesor:jared":     { id: "asesor:jared",     nombre: "Luis Jared · Asesor",   corto: "Luis Jared",  rol: "asesor" },
        "asesor:eugenia":   { id: "asesor:eugenia",   nombre: "Eugenia · Asesora",     corto: "Eugenia",     rol: "asesor" },
        "refacciones:area": { id: "refacciones:area", nombre: "Refacciones",           corto: "Refacciones", rol: "refacciones" },
        "citas:control":    { id: "citas:control",    nombre: "Control de Citas",      corto: "Citas",       rol: "citas" }
    };

    const CHIPS_ADMIN_TALLER = [
        "¿Cómo vamos con el diagnóstico/reparación? Favor de confirmar avance.",
        "¿Falta alguna refacción o autorización del cliente?",
        "Cliente pregunta hora estimada de entrega, dar prioridad.",
        "Favor de actualizar el reporte en bitácora de taller.",
        "Revisemos esta unidad juntos en bahía."
    ];

    const chatAdminState = {
        unidadActiva: null,
        unidadKeyActiva: "",
        participantesSel: new Set(),
        reconocimientoVoz: null
    };

    function sanitizarUnidadKey(raw) {
        return String(raw || "")
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, "_")
            .replace(/_+/g, "_")
            .replace(/^_|_$/g, "")
            .slice(0, 64);
    }

    function construirUnidadKeyAdmin(u) {
        if (!u) return "";
        if (u.unidadKey) return sanitizarUnidadKey(u.unidadKey);
        const fol = String(u.folio || u.Folio || "").trim();
        if (fol && fol !== "-" && fol !== "—") return `U_${sanitizarUnidadKey(fol)}`;
        const pl = String(u.placas || u.Placas || "").trim();
        if (pl && pl !== "S/P" && pl !== "—") return `P_${sanitizarUnidadKey(pl)}`;
        return `C_${sanitizarUnidadKey(u.cliente || u.Cliente || Date.now())}`;
    }

    function detectarTecnicoIdAdmin(raw) {
        const low = String(raw || "").trim().toLowerCase();
        if (!low) return "";
        if (low.includes("daniel")) return "taller:daniel";
        if (low.includes("jorge")) return "taller:jorge";
        if (low.includes("luis")) return "taller:luis";
        return "";
    }

    function detectarAsesorIdAdmin(raw) {
        const up = String(raw || "").toUpperCase();
        if (up.includes("EUGENIA")) return "asesor:eugenia";
        if (up.includes("JARED")) return "asesor:jared";
        return "";
    }

    function nombreCortoAdmin(id) {
        return PARTICIPANTES_ADMIN[id]?.corto || id;
    }

    function nombreCompletoAdmin(id) {
        return PARTICIPANTES_ADMIN[id]?.nombre || id;
    }

    window.obtenerStatsChatUnidadAdmin = function (u) {
        const uKey = construirUnidadKeyAdmin(u);
        const conv = conversacionesCache[uKey];
        if (!conv || !conv.mensajes) return { total: 0, noLeidos: 0, ultimoTs: 0, unidadKey: uKey };
        const msgs = Object.values(conv.mensajes).filter(Boolean);
        const noLeidos = msgs.filter(m => m.de !== "admin:main" && !(m.leidoPor && m.leidoPor["admin:main"])).length;
        const ultimoTs = conv.meta?.ultimoTs || (msgs.length ? Math.max(...msgs.map(m => m.ts || 0)) : 0);
        return { total: msgs.length, noLeidos, ultimoTs, unidadKey: uKey };
    };

    function esc(s) {
        return window.escapeHTML ? window.escapeHTML(s) : String(s ?? "");
    }

    function horaAhora() {
        return new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    }

    function reproducirChimeLepa() {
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
                gain.gain.exponentialRampToValueAtTime(0.13, t0 + 0.03);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.30);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.32);
            });
        } catch (_) { /* autoplay bloqueado */ }
    }

    function montarDomLepaAdmin() {
        if (domListo) return;
        domListo = true;

        document.body.insertAdjacentHTML("beforeend", `
            <!-- Tarjeta Flotante de Alerta LEPA (No bloqueante) -->
            <div id="lepaAdminFloat" class="lepa-admin-float" role="alert" aria-live="polite">
                <div class="lepa-admin-float-head">
                    <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                        <span class="lepa-admin-avatar">${SVG_TORTUGA_LEPA}</span>
                        <div style="min-width:0;">
                            <span id="lepaAdminTag" class="lepa-admin-tag">⚠️ ALERTA LEPA · PREPIKING</span>
                            <div id="lepaAdminTitulo" class="lepa-admin-titulo">Refacciones rechazó una cita</div>
                            <div id="lepaAdminMeta" class="lepa-admin-meta">—</div>
                        </div>
                    </div>
                    <button type="button" id="lepaAdminMin" class="lepa-admin-close" title="Minimizar a la bandeja">✕</button>
                </div>
                <div id="lepaAdminVeh" class="lepa-admin-veh"></div>
                <div id="lepaAdminTexto" class="lepa-admin-texto"></div>
                <div class="lepa-admin-actions">
                    <button type="button" id="lepaAdminAbrirChat" class="btn-pildora oculto" style="justify-content:center;">💬 Abrir Chat</button>
                    <button type="button" id="lepaAdminIrPrep" class="btn-pildora" style="justify-content:center;">Ver en Prepiking</button>
                    <button type="button" id="lepaAdminEnterado" class="btn-oscuro" style="justify-content:center;">✓ Enterado</button>
                </div>
            </div>

            <!-- Modal Chat en Vivo con Técnico y Jefe de Taller (Copia) -->
            <div id="lepaChatUnidadModal" class="fondo-modal" onclick="if(event.target === this) window.cerrarChatUnidadAdmin()">
                <div class="caja-modal lepa-chat-modal">
                    <div class="lepa-chat-head">
                        <div style="min-width:0;">
                            <div class="lepa-chat-eyebrow">💬 MENSAJE EN VIVO · TALLER</div>
                            <h3 id="lepaChatTitulo" style="margin:2px 0 0; font-size:1.12rem;">Unidad</h3>
                            <div id="lepaChatSub" style="font-size:0.75rem; color:var(--texto-secundario); margin-top:2px;">—</div>
                        </div>
                        <button type="button" class="btn-pildora" id="btnCerrarLepaChat" onclick="window.cerrarChatUnidadAdmin()">✕</button>
                    </div>

                    <div class="lepa-chat-dest-box">
                        <div class="lepa-chat-dest-top">
                            <span class="lepa-chat-dest-lbl">Destinatarios (clic para agregar o quitar)</span>
                            <span id="lepaChatDestResumen" class="lepa-chat-dest-resumen">—</span>
                        </div>
                        <div id="lepaChatDestChips" class="lepa-chat-dest-chips"></div>
                    </div>

                    <div id="lepaChatHilo" class="lepa-chat-hilo"></div>

                    <div id="lepaChatFxToolbarAdmin" style="margin:6px 0;"></div>

                    <div class="lepa-chat-quick" id="lepaChatQuickChips"></div>

                    <form id="formLepaChatUnidad" class="lepa-chat-form" autocomplete="off">
                        <div class="lepa-chat-input-row">
                            <textarea id="lepaChatInput" class="admin-input lepa-chat-textarea" rows="2" placeholder="Escribe tu pregunta al mecánico (el Jefe de Taller recibe copia al instante)..."></textarea>
                            <div class="lepa-chat-side-btns">
                                <button type="button" id="btnVozLepaChat" class="btn-pildora lepa-chat-voz-btn" title="Dictar por voz (es-MX)">
                                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>
                                    <span>Dictar</span>
                                </button>
                                <button type="submit" id="btnEnviarLepaChat" class="btn-oscuro lepa-chat-send-btn">Enviar</button>
                            </div>
                        </div>
                        <div class="lepa-chat-foot">
                            <label class="lepa-chat-chk">
                                <input type="checkbox" id="lepaChatAlertaUrg" checked>
                                <span>Disparar alerta en pantalla de Taller (Técnico + Jefe)</span>
                            </label>
                            <span id="lepaChatVozEstado" style="font-size:0.71rem; color:var(--texto-secundario);"></span>
                        </div>
                    </form>
                </div>
            </div>

            <!-- Modal Bandeja de Alertas LEPA -->
            <div id="lepaAdminModal" class="fondo-modal" onclick="if(event.target === this) this.style.display='none'">
                <div class="caja-modal" style="max-width:680px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
                        <div style="display:flex; align-items:center; gap:10px;">
                            <span>${SVG_TORTUGA_LEPA}</span>
                            <div>
                                <h3 style="margin:0; font-size:1.2rem;">Alertas LEPA · Prepiking y Refacciones</h3>
                                <div id="lepaAdminModalSub" style="font-size:0.75rem; color:var(--texto-secundario);">Avisos en tiempo real de citas rechazadas o actualizadas</div>
                            </div>
                        </div>
                        <button type="button" class="btn-pildora" onclick="document.getElementById('lepaAdminModal').style.display='none'">✕</button>
                    </div>
                    <div id="lepaAdminBandejaLista" class="lepa-admin-bandeja"></div>
                </div>
            </div>
        `);

        document.getElementById("lepaAdminMin")?.addEventListener("click", () => {
            document.getElementById("lepaAdminFloat")?.classList.remove("abierto");
        });

        document.getElementById("lepaAdminEnterado")?.addEventListener("click", () => {
            if (alertaActiva) marcarAlertaAtendida(alertaActiva.id);
        });

        document.getElementById("lepaAdminAbrirChat")?.addEventListener("click", () => {
            if (alertaActiva?.unidadKey) {
                const meta = conversacionesCache[alertaActiva.unidadKey]?.meta || {};
                window.abrirChatUnidadAdmin({
                    unidadKey: alertaActiva.unidadKey,
                    folio: alertaActiva.folio || meta.folio || "",
                    cliente: alertaActiva.cliente || meta.cliente || "",
                    vehiculoCorto: alertaActiva.vehiculo || meta.vehiculo || "Unidad",
                    vehiculoFull: alertaActiva.vehiculo || meta.vehiculoCompleto || "",
                    placas: alertaActiva.placas || meta.placas || "S/P",
                    asesor: alertaActiva.asesor || meta.asesorNombre || "",
                    tecnico: meta.tecnicoNombre || ""
                });
                document.getElementById("lepaAdminFloat")?.classList.remove("abierto");
            }
        });

        document.getElementById("lepaAdminIrPrep")?.addEventListener("click", () => {
            if (alertaActiva?.fechaCita) {
                abrirPrepikingEnFecha(alertaActiva.fechaCita);
            } else if (typeof window.cambiarVistaAdmin === "function") {
                window.cambiarVistaAdmin("prepiking");
            }
            document.getElementById("lepaAdminFloat")?.classList.remove("abierto");
        });

        const quickWrap = document.getElementById("lepaChatQuickChips");
        if (quickWrap) {
            quickWrap.innerHTML = CHIPS_ADMIN_TALLER.map(t =>
                `<button type="button" class="lepa-chat-qchip" data-chat-q="${esc(t)}">${esc(t)}</button>`
            ).join("");
            quickWrap.addEventListener("click", (e) => {
                const b = e.target.closest("[data-chat-q]");
                if (!b) return;
                const inp = document.getElementById("lepaChatInput");
                if (inp) {
                    inp.value = inp.value.trim() ? `${inp.value.trim()} ${b.dataset.chatQ}` : b.dataset.chatQ;
                    inp.focus();
                }
            });
        }

        document.getElementById("formLepaChatUnidad")?.addEventListener("submit", enviarMensajeChatAdmin);
        document.getElementById("btnVozLepaChat")?.addEventListener("click", toggleVozChatAdmin);
        document.getElementById("lepaChatInput")?.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                enviarMensajeChatAdmin(e);
            }
        });
        window.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
                const cm = document.getElementById("lepaChatUnidadModal");
                if (cm && cm.style.display === "flex") window.cerrarChatUnidadAdmin();
            }
        });

        document.getElementById("lepaAdminBandejaLista")?.addEventListener("click", (e) => {
            const btnOk = e.target.closest("[data-lepa-ok]");
            if (btnOk) {
                marcarAlertaAtendida(btnOk.dataset.lepaOk);
                return;
            }
            const btnIr = e.target.closest("[data-lepa-fecha]");
            if (btnIr) {
                document.getElementById("lepaAdminModal").style.display = "none";
                abrirPrepikingEnFecha(btnIr.dataset.lepaFecha);
            }
        });
    }

    function abrirPrepikingEnFecha(fechaDMY) {
        const p = String(fechaDMY || "").split("/");
        if (p.length === 3) {
            const iso = `${p[2].trim()}-${p[1].trim().padStart(2, "0")}-${p[0].trim().padStart(2, "0")}`;
            const input = document.getElementById("prepiking-fecha");
            if (input) input.value = iso;
            window.modoPrepikingMes = false;
        }
        if (typeof window.cambiarVistaAdmin === "function") {
            window.cambiarVistaAdmin("prepiking");
        }
    }

    function actualizarBadgeDock() {
        const badge = document.getElementById("badgeLepaAdmin");
        if (!badge) return;
        const n = colaPendientes.length;
        badge.innerText = String(n);
        badge.classList.toggle("oculto", n === 0);
    }

    function mostrarSiguienteAlerta(forzar = false) {
        const card = document.getElementById("lepaAdminFloat");
        if (!card) return;

        if (colaPendientes.length === 0) {
            alertaActiva = null;
            card.classList.remove("abierto");
            return;
        }

        const msg = colaPendientes[0];
        const esNueva = !sonidoTocado.has(msg.id);
        alertaActiva = msg;

        if (!esNueva && !forzar && !card.classList.contains("abierto")) return;

        const esRechazo = msg.tipoAlerta === "rechazo_prepiking";
        const esConfirm = msg.tipoAlerta === "confirmacion_prepiking";
        const esGrupo = Boolean(msg.esGrupoUnidad || msg.tipoAlerta === "aviso_unidad_simultaneo");

        card.classList.toggle("tipo-ok", esConfirm);
        const tag = document.getElementById("lepaAdminTag");
        if (tag) {
            tag.style.background = esConfirm ? "#256d47" : (esGrupo ? "#002c5f" : "#b83227");
            tag.textContent = esGrupo
                ? (colaPendientes.length > 1 ? `📡 EQUIPO UNIDAD (1 DE ${colaPendientes.length})` : "📡 CONVERSACIÓN SIMULTÁNEA · UNIDAD")
                : (esConfirm
                    ? (colaPendientes.length > 1 ? `✅ REFACCIÓN CONSEGUIDA (1 DE ${colaPendientes.length})` : "✅ REFACCIÓN CONSEGUIDA")
                    : (colaPendientes.length > 1 ? `⚠️ RECHAZO PREPIKING (1 DE ${colaPendientes.length})` : "⚠️ RECHAZO PREPIKING · REPROGRAMAR"));
        }

        document.getElementById("lepaAdminTitulo").textContent = esGrupo
            ? `${msg.deNombre || "Equipo"} · Folio ${msg.folio || "—"}`
            : (esRechazo
                ? `Refacciones rechazó el Folio ${msg.folio || "—"}`
                : (msg.deNombre || "Aviso LEPA"));

        const metaPartes = [
            msg.fechaCita ? `Cita: ${msg.fechaCita}${msg.horaCita ? ` ${msg.horaCita}` : ""}` : "",
            msg.asesor ? msg.asesor : "",
            msg.hora ? `Enviado ${msg.hora}` : ""
        ].filter(Boolean);
        document.getElementById("lepaAdminMeta").textContent = metaPartes.join(" · ");

        const infoVeh = [
            msg.cliente ? `<strong>${esc(msg.cliente)}</strong>` : "",
            msg.vehiculo ? esc(msg.vehiculo) : "",
            msg.placas ? `Placas: <strong>${esc(msg.placas)}</strong>` : "",
            msg.vin ? `VIN: <code>${esc(msg.vin)}</code>` : ""
        ].filter(Boolean).join(" · ");
        const vehEl = document.getElementById("lepaAdminVeh");
        vehEl.innerHTML = infoVeh || "Sin datos de vehículo";
        vehEl.classList.toggle("oculto", !infoVeh);

        const txtEl = document.getElementById("lepaAdminTexto");
        txtEl.style.background = esConfirm ? "#e4f2e8" : (esGrupo ? "#eef4fc" : "#fff2f1");
        txtEl.style.borderColor = esConfirm ? "#b7dfc4" : (esGrupo ? "#bfd4f2" : "#f3c4be");
        const fxCardHtml = window.LepaMessengerFX?.renderMessageFxHtml(msg);
        if (fxCardHtml) txtEl.innerHTML = fxCardHtml;
        else txtEl.textContent = msg.texto || "";

        const btnChat = document.getElementById("lepaAdminAbrirChat");
        const btnPrep = document.getElementById("lepaAdminIrPrep");
        if (btnChat) btnChat.classList.toggle("oculto", !msg.unidadKey);
        if (btnPrep) btnPrep.classList.toggle("oculto", Boolean(msg.unidadKey && esGrupo));

        card.classList.add("abierto");

        if (esNueva) {
            sonidoTocado.add(msg.id);
            const fxKey = msg.conversacionMsgId || msg.id;
            if (msg.tipoFx && window.__lepaAdminInitDone && !sonidoTocado.has(`fx:${fxKey}`)) {
                sonidoTocado.add(`fx:${fxKey}`);
                window.LepaMessengerFX?.triggerIncomingFx(msg);
            } else {
                reproducirChimeLepa();
            }
        }
    }

    function renderizarBandejaAdmin() {
        const listaEl = document.getElementById("lepaAdminBandejaLista");
        const subEl = document.getElementById("lepaAdminModalSub");
        if (!listaEl) return;

        const mios = mensajesCache
            .filter(m => m && m.para === "admin:main")
            .sort((a, b) => {
                const pa = a.estado === "pendiente" ? 0 : 1;
                const pb = b.estado === "pendiente" ? 0 : 1;
                if (pa !== pb) return pa - pb;
                return (b.ts || 0) - (a.ts || 0);
            })
            .slice(0, 40);

        if (subEl) {
            subEl.textContent = colaPendientes.length > 0
                ? `${colaPendientes.length} alerta(s) pendiente(s) de confirmar · ${mios.length} en historial reciente`
                : `Todo al corriente · ${mios.length} alerta(s) en historial reciente`;
        }

        if (mios.length === 0) {
            listaEl.innerHTML = `<div style="padding:24px; text-align:center; color:var(--texto-secundario); font-size:0.84rem;">Sin alertas LEPA recibidas todavía.</div>`;
            return;
        }

        listaEl.innerHTML = mios.map(m => {
            const pend = m.estado === "pendiente";
            const esConf = m.tipoAlerta === "confirmacion_prepiking";
            const borde = pend ? (esConf ? "#256d47" : "#b83227") : "#cfc7b2";
            const badgeEst = pend
                ? `<span class="badge-tipo" style="background:${esConf ? "#e4f2e8" : "#fbeae8"}; color:${esConf ? "#256d47" : "#b83227"};">Pendiente</span>`
                : `<span class="badge-tipo" style="background:#ece8dc; color:#5c5950;">✓ Enterado ${esc(m.atendidoHora || "")}</span>`;
            const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);

            return `
                <div class="lepa-admin-item" style="border-left-color:${borde};">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                        <div style="font-size:0.8rem; font-weight:700;">
                            ${esc(m.deNombre || "Refacciones")} · Folio ${esc(m.folio || "—")}
                            ${m.fechaCita ? `<span style="color:var(--texto-secundario); font-weight:600;">(${esc(m.fechaCita)} ${esc(m.horaCita || "")})</span>` : ""}
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <span style="font-size:0.72rem; color:var(--texto-secundario);">${esc(m.hora || "")}</span>
                            ${badgeEst}
                        </div>
                    </div>
                    <div style="font-size:0.76rem; color:var(--texto-secundario); margin-bottom:5px;">
                        ${esc([m.cliente, m.vehiculo, m.placas, m.vin].filter(Boolean).join(" · "))}
                    </div>
                    <div style="font-size:0.84rem; font-weight:600; color:var(--texto-principal); margin-bottom:8px;">${fxHtml || esc(m.texto || "")}</div>
                    <div style="display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap;">
                        ${m.fechaCita ? `<button type="button" class="btn-pildora" style="padding:4px 10px; font-size:0.74rem;" data-lepa-fecha="${esc(m.fechaCita)}">Ver en Prepiking</button>` : ""}
                        ${pend ? `<button type="button" class="btn-oscuro" style="height:28px; padding:0 12px; font-size:0.74rem;" data-lepa-ok="${esc(m.id)}">✓ Enterado</button>` : ""}
                    </div>
                </div>
            `;
        }).join("");
    }

    const idsAtendiendo = new Set();

    function marcarAlertaAtendida(id) {
        if (!id || !window.appPython || idsAtendiendo.has(id)) return;
        idsAtendiendo.add(id);
        const btnFloat = document.getElementById("lepaAdminEnterado");
        if (btnFloat && alertaActiva?.id === id) btnFloat.disabled = true;

        const msgObj = mensajesCache.find(m => m.id === id);
        const now = Date.now();
        const hora = horaAhora();
        const updates = {
            [`mensajes_lepa/${id}/estado`]: "atendido",
            [`mensajes_lepa/${id}/atendidoTs`]: now,
            [`mensajes_lepa/${id}/atendidoHora`]: hora,
            [`mensajes_lepa/${id}/respuestaTexto`]: "Enterado (Administrador)"
        };
        if (msgObj?.unidadKey && msgObj?.conversacionMsgId) {
            updates[`conversaciones_unidad/${msgObj.unidadKey}/mensajes/${msgObj.conversacionMsgId}/leidoPor/admin:main`] = {
                nombre: "Erick · KPI (Escritorio)",
                hora,
                ts: now
            };
        }

        window.appPython.database().ref().update(updates).catch(err => {
            console.error("Error marcando alerta LEPA atendida:", err);
        }).finally(() => {
            idsAtendiendo.delete(id);
            if (btnFloat) btnFloat.disabled = false;
        });
    }

    function detenerVozChatAdmin() {
        if (chatAdminState.reconocimientoVoz) {
            try { chatAdminState.reconocimientoVoz.stop(); } catch (_) { /* noop */ }
            chatAdminState.reconocimientoVoz = null;
        }
        const btn = document.getElementById("btnVozLepaChat");
        if (btn) {
            btn.classList.remove("grabando");
            const sp = btn.querySelector("span");
            if (sp) sp.textContent = "Dictar";
        }
    }

    function toggleVozChatAdmin() {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        const estEl = document.getElementById("lepaChatVozEstado");
        if (!SpeechRec) {
            if (estEl) estEl.textContent = "Dictado no disponible en este navegador.";
            return;
        }
        if (chatAdminState.reconocimientoVoz) {
            detenerVozChatAdmin();
            if (estEl) estEl.textContent = "";
            return;
        }
        const inp = document.getElementById("lepaChatInput");
        const btn = document.getElementById("btnVozLepaChat");
        const rec = new SpeechRec();
        rec.lang = "es-MX";
        rec.continuous = false;
        rec.interimResults = true;
        const base = (inp?.value || "").trim();
        chatAdminState.reconocimientoVoz = rec;
        if (btn) {
            btn.classList.add("grabando");
            const sp = btn.querySelector("span");
            if (sp) sp.textContent = "Parar";
        }
        if (estEl) estEl.textContent = "Escuchando… habla ahora";

        rec.onresult = (ev) => {
            let t = "";
            for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
            if (inp) inp.value = base ? `${base} ${t.trim()}` : t.trim();
        };
        rec.onerror = () => {
            if (estEl) estEl.textContent = "No se pudo capturar voz.";
            detenerVozChatAdmin();
        };
        rec.onend = () => {
            detenerVozChatAdmin();
            if (estEl && estEl.textContent.includes("Escuchando")) estEl.textContent = "";
        };
        try { rec.start(); } catch (_) { detenerVozChatAdmin(); }
    }

    function renderDestinatariosChatAdmin() {
        const cont = document.getElementById("lepaChatDestChips");
        const resEl = document.getElementById("lepaChatDestResumen");
        const u = chatAdminState.unidadActiva;
        if (!cont || !u) return;

        const orden = [];
        if (u.tecnicoId) orden.push(u.tecnicoId);
        orden.push("taller:jefe");
        ["taller:daniel", "taller:jorge", "taller:luis"].forEach(id => {
            if (!orden.includes(id)) orden.push(id);
        });
        if (u.asesorId && !orden.includes(u.asesorId)) orden.push(u.asesorId);
        ["asesor:jared", "asesor:eugenia", "refacciones:area", "citas:control"].forEach(id => {
            if (!orden.includes(id)) orden.push(id);
        });

        cont.innerHTML = orden.map(id => {
            const info = PARTICIPANTES_ADMIN[id];
            const activo = chatAdminState.participantesSel.has(id);
            let etiqueta = "";
            if (id === "taller:jefe") etiqueta = "Copia";
            else if (id === u.tecnicoId) etiqueta = "Mecánico";
            else if (id === u.asesorId) etiqueta = "Asesor";
            return `<button type="button" class="lepa-dest-chip ${activo ? "activo" : ""} rol-${info.rol}" data-admin-dest="${id}">
                <span class="lepa-dest-mark">${activo ? "✓" : "+"}</span>
                <span>${esc(info.corto)}</span>
                ${etiqueta ? `<small>${etiqueta}</small>` : ""}
            </button>`;
        }).join("");

        cont.querySelectorAll("[data-admin-dest]").forEach(btn => {
            btn.addEventListener("click", () => {
                const id = btn.dataset.adminDest;
                if (chatAdminState.participantesSel.has(id)) chatAdminState.participantesSel.delete(id);
                else chatAdminState.participantesSel.add(id);
                renderDestinatariosChatAdmin();
            });
        });

        if (resEl) {
            const lista = Array.from(chatAdminState.participantesSel).map(nombreCortoAdmin);
            resEl.textContent = lista.length
                ? `Para: ${lista.join(" + ")}`
                : "Selecciona al menos 1 destinatario";
            resEl.style.color = lista.length ? "var(--color-ok)" : "var(--color-error)";
        }
    }

    function renderHiloChatAdmin() {
        const cont = document.getElementById("lepaChatHilo");
        if (!cont) return;
        const conv = conversacionesCache[chatAdminState.unidadKeyActiva];
        const msgs = conv?.mensajes
            ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0))
            : [];

        if (!msgs.length) {
            const u = chatAdminState.unidadActiva;
            const avisoTec = u?.tecnicoId
                ? `Se enviará directamente a <strong>${esc(nombreCortoAdmin(u.tecnicoId))}</strong> con copia al <strong>Jefe de Taller</strong>.`
                : `Esta unidad aún no tiene técnico asignado; se enviará al <strong>Jefe de Taller</strong> (puedes seleccionar también a un técnico arriba).`;
            cont.innerHTML = `<div class="lepa-chat-vacio">
                <div style="font-weight:700; margin-bottom:4px;">Sin mensajes todavía para esta unidad</div>
                <div>${avisoTec} Sus respuestas aparecerán aquí en vivo.</div>
            </div>`;
            return;
        }

        const basePart = Array.isArray(conv?.meta?.participantes) ? conv.meta.participantes : [];
        cont.innerHTML = msgs.map(m => {
            const propio = m.de === "admin:main";
            const leidoPor = m.leidoPor || {};
            const targets = (Array.isArray(m.destinatarios) && m.destinatarios.length ? m.destinatarios : basePart)
                .filter(id => id && id !== m.de);
            const receipts = targets.length
                ? `<div class="lepa-chat-receipts">${targets.map(pid => {
                    const v = leidoPor[pid];
                    return `<span class="lepa-rcpt ${v ? "visto" : ""}">${v ? "✓ Visto" : "Pend."} · ${esc(nombreCortoAdmin(pid))}${v?.hora ? ` ${esc(v.hora)}` : ""}</span>`;
                }).join("")}</div>`
                : "";
            const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);
            const cuerpo = fxHtml || esc(m.texto || "");
            return `<div class="lepa-bubble-row ${propio ? "propio" : "externo"}">
                <div class="lepa-bubble">
                    <div class="lepa-bubble-head">
                        <strong>${esc(m.deNombre || nombreCompletoAdmin(m.de))}</strong>
                        <span>${m.esAlerta ? "🔔 " : ""}${esc(m.hora || "")}</span>
                    </div>
                    <div class="lepa-bubble-txt">${cuerpo}</div>
                    ${receipts}
                </div>
            </div>`;
        }).join("");

        requestAnimationFrame(() => { cont.scrollTop = cont.scrollHeight; });
    }

    function marcarLeidoChatAdmin(uKey) {
        if (!uKey || !window.appPython) return;
        const conv = conversacionesCache[uKey];
        if (!conv || !conv.mensajes) return;
        const updates = {};
        const now = Date.now();
        const hora = horaAhora();
        Object.entries(conv.mensajes).forEach(([mId, msg]) => {
            if (msg && (!msg.leidoPor || !msg.leidoPor["admin:main"])) {
                updates[`conversaciones_unidad/${uKey}/mensajes/${mId}/leidoPor/admin:main`] = {
                    nombre: "Erick · KPI (Escritorio)",
                    hora,
                    ts: now
                };
            }
        });
        mensajesCache.forEach(lm => {
            if (lm && lm.para === "admin:main" && lm.estado === "pendiente" && lm.unidadKey === uKey) {
                updates[`mensajes_lepa/${lm.id}/estado`] = "atendido";
                updates[`mensajes_lepa/${lm.id}/atendidoTs`] = now;
                updates[`mensajes_lepa/${lm.id}/atendidoHora`] = hora;
                updates[`mensajes_lepa/${lm.id}/respuestaTexto`] = "Visto en Chat Taller (Escritorio)";
            }
        });
        if (Object.keys(updates).length) {
            window.appPython.database().ref().update(updates).catch(() => {});
        }
    }

    window.abrirChatUnidadAdmin = function (u) {
        if (!u) return;
        montarDomLepaAdmin();
        const uKey = construirUnidadKeyAdmin(u);
        const tecnicoId = detectarTecnicoIdAdmin(u.tecnico || u.tecnicoNombre || "");
        const asesorId = detectarAsesorIdAdmin(u.asesor || u.asesorNombre || "");

        const normalizada = {
            unidadKey: uKey,
            folio: String(u.folio || u.Folio || "").trim(),
            cliente: String(u.cliente || u.Cliente || "Cliente").trim(),
            vehiculo: String(u.vehiculoCorto || u.vehiculo || "Unidad").trim(),
            vehiculoCompleto: String(u.vehiculoFull || u.vehiculoCorto || u.vehiculo || "Unidad").trim(),
            placas: String(u.placas || u.Placas || "S/P").trim(),
            asesorNombre: String(u.asesor || u.asesorNombre || "Sin asesor").trim(),
            asesorId,
            tecnicoNombre: String(u.tecnico || u.tecnicoNombre || "Sin asignar").trim(),
            tecnicoId,
            servicio: String(u.servicio || "").trim()
        };

        chatAdminState.unidadActiva = normalizada;
        chatAdminState.unidadKeyActiva = uKey;

        // Preseleccionar SIEMPRE Técnico asignado + Jefe de Taller (como copia)
        const sel = new Set(["taller:jefe"]);
        if (tecnicoId) sel.add(tecnicoId);
        chatAdminState.participantesSel = sel;

        const titEl = document.getElementById("lepaChatTitulo");
        const subEl = document.getElementById("lepaChatSub");
        if (titEl) titEl.textContent = `${normalizada.vehiculo} · ${normalizada.placas}`;
        if (subEl) {
            subEl.textContent = [
                normalizada.cliente,
                normalizada.folio ? `Folio #${normalizada.folio}` : "",
                `Técnico: ${normalizada.tecnicoNombre}`,
                normalizada.asesorNombre ? `Asesor: ${normalizada.asesorNombre}` : ""
            ].filter(Boolean).join(" · ");
        }

        const inp = document.getElementById("lepaChatInput");
        if (inp) inp.value = "";
        const estEl = document.getElementById("lepaChatVozEstado");
        if (estEl) estEl.textContent = "";

        renderDestinatariosChatAdmin();
        renderHiloChatAdmin();

        const fxHost = document.getElementById("lepaChatFxToolbarAdmin");
        if (fxHost && window.LepaMessengerFX) {
            window.LepaMessengerFX.mountFxToolbar(fxHost, {
                theme: "light",
                onSendNudge: async () => {
                    const ok = await enviarPayloadChatAdmin({ texto: "⚡ Zumbido", tipoFx: "zumbido", fxId: "zumbido" });
                    if (ok) {
                        window.LepaMessengerFX.playNudge({
                            deNombre: "Tú",
                            vibrar: false,
                            sonido: true,
                            targetEl: document.querySelector("#lepaChatUnidadModal .caja-modal")
                        });
                    }
                    return ok;
                },
                onSendWink: async ({ fxId, tipoFx, texto }) => {
                    const ok = await enviarPayloadChatAdmin({ texto, tipoFx, fxId });
                    if (ok && tipoFx === "guino") {
                        window.LepaMessengerFX.playWink(fxId, { deNombre: "Erick · Gerencia KPI", sonido: true });
                    }
                }
            });
        }

        const modal = document.getElementById("lepaChatUnidadModal");
        if (modal) modal.style.display = "flex";
        marcarLeidoChatAdmin(uKey);
        setTimeout(() => inp?.focus(), 60);
    };

    window.cerrarChatUnidadAdmin = function () {
        detenerVozChatAdmin();
        const modal = document.getElementById("lepaChatUnidadModal");
        if (modal) modal.style.display = "none";
    };

    async function enviarPayloadChatAdmin({ texto, tipoFx = "", fxId = "" }) {
        if (!window.appPython || !chatAdminState.unidadActiva) return false;
        const destinatarios = Array.from(chatAdminState.participantesSel);
        if (!destinatarios.length) {
            window.mostrarToast?.("Selecciona al menos un destinatario.");
            return false;
        }
        const textoLimpio = String(texto || "").trim();
        if (!textoLimpio) return false;

        const btn = document.getElementById("btnEnviarLepaChat");
        if (btn) btn.disabled = true;

        const u = chatAdminState.unidadActiva;
        const uKey = chatAdminState.unidadKeyActiva;
        const ahora = Date.now();
        const hora = horaAhora();
        const esAlerta = Boolean(document.getElementById("lepaChatAlertaUrg")?.checked ?? true) || tipoFx === "zumbido";
        const participantesTodos = Array.from(new Set(["admin:main", ...destinatarios]));
        const participantesNombres = destinatarios.map(nombreCortoAdmin).join(", ");

        try {
            const db = window.appPython.database();
            const msgId = db.ref(`conversaciones_unidad/${uKey}/mensajes`).push().key;

            const updates = {};
            updates[`conversaciones_unidad/${uKey}/meta`] = {
                unidadKey: uKey,
                folio: u.folio,
                cliente: u.cliente,
                vehiculo: u.vehiculo,
                vehiculoCompleto: u.vehiculoCompleto,
                placas: u.placas,
                asesorId: u.asesorId,
                asesorNombre: u.asesorNombre,
                tecnicoId: u.tecnicoId,
                tecnicoNombre: u.tecnicoNombre,
                servicio: u.servicio,
                participantes: participantesTodos,
                ultimoTexto: textoLimpio,
                ultimoDe: "admin:main",
                ultimoDeNombre: "Erick · Gerencia KPI",
                ultimoTs: ahora,
                ultimaHora: hora
            };

            const msgObj = {
                id: msgId,
                de: "admin:main",
                deNombre: "Erick · Gerencia KPI",
                rol: "admin",
                texto: textoLimpio,
                ts: ahora,
                hora,
                esAlerta,
                destinatarios,
                leidoPor: {
                    "admin:main": { nombre: "Erick · KPI (Escritorio)", hora, ts: ahora }
                }
            };
            if (tipoFx) msgObj.tipoFx = tipoFx;
            if (fxId) msgObj.fxId = fxId;
            updates[`conversaciones_unidad/${uKey}/mensajes/${msgId}`] = msgObj;

            destinatarios.forEach(destId => {
                const lepaKey = db.ref("mensajes_lepa").push().key;
                const lepaPayload = {
                    id: lepaKey,
                    de: "admin:main",
                    deNombre: "Erick · Gerencia KPI",
                    para: destId,
                    paraNombre: nombreCompletoAdmin(destId),
                    folio: u.folio,
                    vehiculo: u.vehiculoCompleto || u.vehiculo,
                    placas: u.placas,
                    cliente: u.cliente,
                    texto: textoLimpio,
                    esRespuestaDe: "",
                    unidadKey: uKey,
                    conversacionMsgId: msgId,
                    esGrupoUnidad: true,
                    alertaUrgente: esAlerta,
                    tipoAlerta: tipoFx === "zumbido" ? "zumbido_messenger" : "aviso_unidad_simultaneo",
                    participantes: participantesTodos,
                    participantesNombres,
                    estado: "pendiente",
                    ts: ahora,
                    hora,
                    atendidoTs: null,
                    respuestaTexto: ""
                };
                if (tipoFx) lepaPayload.tipoFx = tipoFx;
                if (fxId) lepaPayload.fxId = fxId;
                updates[`mensajes_lepa/${lepaKey}`] = lepaPayload;
            });

            await db.ref().update(updates);
            const pref = tipoFx === "zumbido" ? "⚡ Zumbido enviado" : (tipoFx === "guino" ? "🎬 Guiño enviado" : (tipoFx === "sticker" ? "✨ Sticker enviado" : "Mensaje enviado"));
            window.mostrarToast?.(`${pref} a: ${participantesNombres}`);
            return true;
        } catch (err) {
            console.error("Error enviando mensaje desde KPI escritorio:", err);
            window.mostrarToast?.("Error al enviar mensaje. Verifica tu conexión.");
            return false;
        } finally {
            if (btn) btn.disabled = false;
        }
    }

    async function enviarMensajeChatAdmin(e) {
        if (e) e.preventDefault();
        detenerVozChatAdmin();
        const inp = document.getElementById("lepaChatInput");
        const texto = (inp?.value || "").trim();
        if (!texto) {
            window.mostrarToast?.("Escribe o dicta tu pregunta antes de enviar.");
            inp?.focus();
            return;
        }
        const ok = await enviarPayloadChatAdmin({ texto });
        if (ok && inp) inp.value = "";
    }

    window.abrirBandejaLepaAdmin = function () {
        montarDomLepaAdmin();
        renderizarBandejaAdmin();
        const modal = document.getElementById("lepaAdminModal");
        if (modal) modal.style.display = "flex";
    };

    let listenerIniciado = false;
    function iniciarListenerLepaAdmin(intento = 0) {
        if (listenerIniciado) return;
        if (!window.appPython) {
            if (intento < 12) setTimeout(() => iniciarListenerLepaAdmin(intento + 1), 350);
            return;
        }
        listenerIniciado = true;
        montarDomLepaAdmin();

        const db = window.appPython.database();

        // Presencia en vivo de Gerencia KPI (escritorio)
        const presRef = db.ref("presencia_usuarios/admin:main");
        const publicarPresAdmin = () => {
            presRef.update({
                online: true,
                nombre: "Erick · Gerencia KPI",
                ts: Date.now(),
                hora: horaAhora(),
                origen: "kpi_escritorio"
            }).catch(() => {});
        };
        try { presRef.onDisconnect().update({ online: false }); } catch (_) { /* noop */ }
        publicarPresAdmin();
        setInterval(() => {
            if (document.visibilityState !== "hidden") publicarPresAdmin();
        }, 60000);

        db.ref("mensajes_lepa").limitToLast(60).on("value", (snap) => {
            const raw = snap.val() || {};
            mensajesCache = Object.entries(raw)
                .map(([k, v]) => (v ? { ...v, id: v.id || k } : null))
                .filter(Boolean);

            const limite = Date.now() - 72 * 3600 * 1000;
            colaPendientes = mensajesCache
                .filter(m => m.para === "admin:main" && m.estado === "pendiente" && (m.ts || Date.now()) >= limite)
                .sort((a, b) => (a.ts || 0) - (b.ts || 0));

            actualizarBadgeDock();
            mostrarSiguienteAlerta(false);
            window.__lepaAdminInitDone = true;

            const modal = document.getElementById("lepaAdminModal");
            if (modal && modal.style.display === "flex") {
                renderizarBandejaAdmin();
            }
        }, (err) => {
            console.error("Error escuchando mensajes_lepa en main:", err);
        });

        db.ref("conversaciones_unidad").limitToLast(50).on("value", (snap) => {
            const prev = conversacionesCache || {};
            const next = snap.val() || {};
            conversacionesCache = next;

            if (window.__lepaAdminConvInit) {
                Object.entries(next).forEach(([uKey, conv]) => {
                    const prevMsgs = prev[uKey]?.mensajes || {};
                    Object.entries(conv?.mensajes || {}).forEach(([mId, msg]) => {
                        if (!msg || prevMsgs[mId] || msg.de === "admin:main") return;
                        if (msg.tipoFx && !sonidoTocado.has(`fx:${mId}`)) {
                            sonidoTocado.add(`fx:${mId}`);
                            window.LepaMessengerFX?.triggerIncomingFx(msg);
                        }
                    });
                });
            } else {
                window.__lepaAdminConvInit = true;
            }

            const chatModal = document.getElementById("lepaChatUnidadModal");
            if (chatModal && chatModal.style.display === "flex" && chatAdminState.unidadKeyActiva) {
                renderHiloChatAdmin();
                marcarLeidoChatAdmin(chatAdminState.unidadKeyActiva);
            }
            if ((window.vistaAdminActual === "dashboard" || window.vistaAdminActual === "citas") &&
                typeof window.renderizarTablasSleepingOver === "function") {
                window.renderizarTablasSleepingOver();
            }
        }, (err) => {
            console.error("Error escuchando conversaciones_unidad en main:", err);
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("btnLepaAdminDock")?.addEventListener("click", () => {
            window.abrirBandejaLepaAdmin();
        });
        iniciarListenerLepaAdmin();
    });
})();
