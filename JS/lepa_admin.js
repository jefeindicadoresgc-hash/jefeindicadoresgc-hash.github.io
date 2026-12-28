// ============================================================================
// ARCHIVO: /JS/lepa_admin.js
// OBJETIVO: Alertas flotantes ligeras, Bandeja LEPA y Visor de Situación de Unidad
// para el Panel Administrador (Gerencia KPI · admin:main, estrictamente solo lectura).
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

    const USER_ID = "admin:main";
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

    const ROL_LABELS = {
        asesor: "Asesor",
        tecnico: "Técnico",
        jefe: "Jefe de Taller",
        refacciones: "Refacciones",
        citas: "Control de Citas",
        admin: "Gerencia KPI",
        otro: "Equipo"
    };

    const chatAdminState = {
        unidadActiva: null,
        unidadKeyActiva: ""
    };

    // #region REGLAS DE ROL, SITUACIÓN DE UNIDAD Y FILTRO DE NOTIFICACIONES
    function esSoloLectura(rol, canalId) {
        return canalId === "admin:main" || rol === "admin";
    }

    function puedeEditarEstadoUnidad(rol, canalId) {
        if (canalId === "admin:main") return false;
        return rol === "asesor" || rol === "tecnico";
    }

    function puedeComentarHilo(rol, canalId) {
        if (canalId === "admin:main" || rol === "admin") return false;
        return Boolean(rol);
    }

    function usuarioParticipaOAsignado(conv, msg, userId = USER_ID) {
        if (!userId || !conv) return false;
        const meta = conv.meta || {};
        const participantes = Array.isArray(meta.participantes) ? meta.participantes : [];
        const destinatarios = Array.isArray(msg?.destinatarios) ? msg.destinatarios : [];
        const responsableActual = String(meta.responsableActualId || "").trim();
        return participantes.includes(userId)
            || destinatarios.includes(userId)
            || (responsableActual !== "" && responsableActual === userId);
    }

    function debeNotificarConversacion(conv, msg, userId = USER_ID) {
        if (!msg || !userId) return false;
        if (msg.de === userId) return false;
        return usuarioParticipaOAsignado(conv, msg, userId);
    }

    function resolverEstadoUnidad(meta = {}, fallback = {}) {
        const m = meta || {};
        const f = fallback || {};
        const responsableId = String(
            m.responsableActualId || m.tecnicoId || f.tecnicoId || m.asesorId || f.asesorId || ""
        ).trim();
        const responsableNombre = String(
            m.responsableActualNombre
            || (responsableId && PARTICIPANTES_ADMIN[responsableId]?.nombre)
            || m.tecnicoNombre
            || f.tecnicoNombre
            || m.asesorNombre
            || f.asesorNombre
            || "Sin responsable asignado"
        ).trim();
        let responsableRol = String(m.responsableActualRol || "").trim();
        if (!responsableRol && responsableId) {
            responsableRol = PARTICIPANTES_ADMIN[responsableId]?.rol
                || (responsableId.startsWith("asesor:") ? "asesor"
                    : (responsableId === "taller:jefe" ? "jefe"
                        : (responsableId.startsWith("taller:") ? "tecnico" : "otro")));
        }
        const estadoActual = String(
            m.estadoActual || ((m.tecnicoId || f.tecnicoId) ? "Asignado a Taller" : "En seguimiento")
        ).trim();
        const ultimoReporte = String(
            m.ultimoReporte || m.ultimoTexto || "Sin reporte registrado"
        ).trim();
        return {
            responsableId,
            responsableNombre,
            responsableRol: responsableRol || "otro",
            estadoActual,
            ultimoReporte,
            actualizadoPorNombre: String(m.actualizadoPorNombre || m.ultimoDeNombre || "").trim(),
            actualizadoHora: String(m.actualizadoHora || m.ultimaHora || "").trim()
        };
    }

    function esMensajeLepaPermitidoAdmin(m) {
        if (!m || m.para !== USER_ID) return false;
        const esGrupo = Boolean(m.esGrupoUnidad || m.unidadKey);
        if (!esGrupo) return true; // Alertas operativas no grupales (rechazo/confirmación prepiking)
        const conv = m.unidadKey ? conversacionesCache[m.unidadKey] : null;
        if (!conv) return false;
        return usuarioParticipaOAsignado(conv, m, USER_ID);
    }
    // #endregion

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
        const noLeidos = msgs.filter(m =>
            m.de !== USER_ID
            && !(m.leidoPor && m.leidoPor[USER_ID])
            && usuarioParticipaOAsignado(conv, m, USER_ID)
        ).length;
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
                    <button type="button" id="lepaAdminAbrirChat" class="btn-pildora oculto" style="justify-content:center;">📋 Ver Estado e Hilo</button>
                    <button type="button" id="lepaAdminIrPrep" class="btn-pildora" style="justify-content:center;">Ver en Prepiking</button>
                    <button type="button" id="lepaAdminEnterado" class="btn-oscuro" style="justify-content:center;">✓ Enterado</button>
                </div>
            </div>

            <!-- Modal Visor de Situación Actual e Hilo de Unidad (Gerencia KPI · Solo Lectura) -->
            <div id="lepaChatUnidadModal" class="fondo-modal" onclick="if(event.target === this) window.cerrarChatUnidadAdmin()">
                <div class="caja-modal lepa-chat-modal">
                    <div class="lepa-chat-head">
                        <div style="min-width:0;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <div class="lepa-chat-eyebrow">📋 SITUACIÓN ACTUAL E HILO · UNIDAD</div>
                                <span id="lepaChatReadOnlyBadge" class="lepa-readonly-badge">Solo lectura · Gerencia KPI</span>
                            </div>
                            <h3 id="lepaChatTitulo" style="margin:4px 0 0; font-size:1.12rem;">Unidad</h3>
                            <div id="lepaChatSub" style="font-size:0.75rem; color:var(--texto-secundario); margin-top:2px;">—</div>
                        </div>
                        <button type="button" class="btn-pildora" id="btnCerrarLepaChat" onclick="window.cerrarChatUnidadAdmin()">✕</button>
                    </div>

                    <div id="lepaChatSituacionBanner" class="lepa-situacion-banner"></div>

                    <div id="lepaChatHilo" class="lepa-chat-hilo"></div>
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
        const esGrupo = Boolean(msg.esGrupoUnidad || msg.unidadKey);

        card.classList.toggle("tipo-ok", esConfirm);
        const tag = document.getElementById("lepaAdminTag");
        if (tag) {
            tag.style.background = esConfirm ? "#256d47" : (esGrupo ? "#002c5f" : "#b83227");
            tag.textContent = esGrupo
                ? (colaPendientes.length > 1 ? `📋 HILO DE UNIDAD (1 DE ${colaPendientes.length})` : "📋 ACTUALIZACIÓN DE UNIDAD")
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
        txtEl.textContent = msg.texto || "";

        const btnChat = document.getElementById("lepaAdminAbrirChat");
        const btnPrep = document.getElementById("lepaAdminIrPrep");
        if (btnChat) btnChat.classList.toggle("oculto", !msg.unidadKey);
        if (btnPrep) btnPrep.classList.toggle("oculto", Boolean(msg.unidadKey && esGrupo));

        card.classList.add("abierto");

        if (esNueva) {
            sonidoTocado.add(msg.id);
            reproducirChimeLepa();
        }
    }

    function renderizarBandejaAdmin() {
        const listaEl = document.getElementById("lepaAdminBandejaLista");
        const subEl = document.getElementById("lepaAdminModalSub");
        if (!listaEl) return;

        const mios = mensajesCache
            .filter(esMensajeLepaPermitidoAdmin)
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
                    <div style="font-size:0.84rem; font-weight:600; color:var(--texto-principal); margin-bottom:8px;">${esc(m.texto || "")}</div>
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

    function renderSituacionChatAdmin() {
        const cont = document.getElementById("lepaChatSituacionBanner");
        if (!cont) return;
        const conv = conversacionesCache[chatAdminState.unidadKeyActiva];
        const sit = resolverEstadoUnidad(conv?.meta, chatAdminState.unidadActiva);
        const rolLabel = ROL_LABELS[sit.responsableRol] || "Equipo";
        const actMeta = [sit.actualizadoPorNombre, sit.actualizadoHora].filter(Boolean).join(" · ");

        cont.innerHTML = `
            <div class="lepa-sit-grid">
                <div class="lepa-sit-cell">
                    <span class="lepa-sit-lbl">En manos de</span>
                    <div class="lepa-sit-val-row">
                        <strong>${esc(sit.responsableNombre)}</strong>
                        <span class="lepa-sit-rol-pill rol-${esc(sit.responsableRol)}">${esc(rolLabel)}</span>
                    </div>
                </div>
                <div class="lepa-sit-cell">
                    <span class="lepa-sit-lbl">Estado actual</span>
                    <strong>${esc(sit.estadoActual)}</strong>
                </div>
            </div>
            <div class="lepa-sit-reporte">
                <span class="lepa-sit-lbl">Último reporte</span>
                <div class="lepa-sit-rep-txt">${esc(sit.ultimoReporte)}</div>
                ${actMeta ? `<div class="lepa-sit-rep-meta">Actualizado por ${esc(actMeta)}</div>` : ""}
            </div>
        `;
    }

    function renderHiloChatAdmin() {
        const cont = document.getElementById("lepaChatHilo");
        if (!cont) return;
        const conv = conversacionesCache[chatAdminState.unidadKeyActiva];
        const msgs = conv?.mensajes
            ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0))
            : [];

        if (!msgs.length) {
            cont.innerHTML = `<div class="lepa-chat-vacio">
                <div style="font-weight:700; margin-bottom:4px;">Sin mensajes todavía para esta unidad</div>
                <div>Aquí verás en tiempo real la situación actual, quién tiene el carro y los reportes de Asesor, Técnico y Jefe de Taller.</div>
            </div>`;
            return;
        }

        const basePart = Array.isArray(conv?.meta?.participantes) ? conv.meta.participantes : [];
        cont.innerHTML = msgs.map(m => {
            const propio = m.de === USER_ID;
            const leidoPor = m.leidoPor || {};
            const targets = (Array.isArray(m.destinatarios) && m.destinatarios.length ? m.destinatarios : basePart)
                .filter(id => id && id !== m.de);
            const receipts = targets.length
                ? `<div class="lepa-chat-receipts">${targets.map(pid => {
                    const v = leidoPor[pid];
                    return `<span class="lepa-rcpt ${v ? "visto" : ""}">${v ? "✓ Visto" : "Pend."} · ${esc(nombreCortoAdmin(pid))}${v?.hora ? ` ${esc(v.hora)}` : ""}</span>`;
                }).join("")}</div>`
                : "";
            return `<div class="lepa-bubble-row ${propio ? "propio" : "externo"}">
                <div class="lepa-bubble">
                    <div class="lepa-bubble-head">
                        <strong>${esc(m.deNombre || nombreCompletoAdmin(m.de))}</strong>
                        <span>${m.esAlerta ? "🔔 " : ""}${esc(m.hora || "")}</span>
                    </div>
                    <div class="lepa-bubble-txt">${esc(m.texto || "")}</div>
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
            if (msg && (!msg.leidoPor || !msg.leidoPor[USER_ID])) {
                updates[`conversaciones_unidad/${uKey}/mensajes/${mId}/leidoPor/${USER_ID}`] = {
                    nombre: "Erick · KPI (Escritorio)",
                    hora,
                    ts: now
                };
            }
        });
        mensajesCache.forEach(lm => {
            if (lm && lm.para === USER_ID && lm.estado === "pendiente" && lm.unidadKey === uKey) {
                updates[`mensajes_lepa/${lm.id}/estado`] = "atendido";
                updates[`mensajes_lepa/${lm.id}/atendidoTs`] = now;
                updates[`mensajes_lepa/${lm.id}/atendidoHora`] = hora;
                updates[`mensajes_lepa/${lm.id}/respuestaTexto`] = "Visto en Visor de Unidad (Escritorio)";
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

        renderSituacionChatAdmin();
        renderHiloChatAdmin();

        const modal = document.getElementById("lepaChatUnidadModal");
        if (modal) modal.style.display = "flex";
        marcarLeidoChatAdmin(uKey);
    };

    window.cerrarChatUnidadAdmin = function () {
        const modal = document.getElementById("lepaChatUnidadModal");
        if (modal) modal.style.display = "none";
    };

    // Guardas estrictas de solo lectura para Gerencia KPI (admin:main)
    async function enviarPayloadChatAdmin() {
        window.mostrarToast?.("Modo solo lectura · Gerencia KPI no puede comentar ni modificar unidades.");
        return false;
    }

    async function enviarMensajeChatAdmin(e) {
        if (e) e.preventDefault();
        return enviarPayloadChatAdmin();
    }

    window.abrirBandejaLepaAdmin = function () {
        montarDomLepaAdmin();
        renderizarBandejaAdmin();
        const modal = document.getElementById("lepaAdminModal");
        if (modal) modal.style.display = "flex";
    };

    function recalcularColaPendientes() {
        const limite = Date.now() - 72 * 3600 * 1000;
        colaPendientes = mensajesCache
            .filter(m => esMensajeLepaPermitidoAdmin(m) && m.estado === "pendiente" && (m.ts || Date.now()) >= limite)
            .sort((a, b) => (a.ts || 0) - (b.ts || 0));

        actualizarBadgeDock();
        mostrarSiguienteAlerta(false);

        const modal = document.getElementById("lepaAdminModal");
        if (modal && modal.style.display === "flex") {
            renderizarBandejaAdmin();
        }
    }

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

            recalcularColaPendientes();
            window.__lepaAdminInitDone = true;
        }, (err) => {
            console.error("Error escuchando mensajes_lepa en main:", err);
        });

        db.ref("conversaciones_unidad").orderByChild("meta/ultimoTs").limitToLast(50).on("value", (snap) => {
            const prev = conversacionesCache || {};
            const next = snap.val() || {};
            conversacionesCache = next;

            if (window.__lepaAdminConvInit) {
                Object.entries(next).forEach(([uKey, conv]) => {
                    const prevMsgs = prev[uKey]?.mensajes || {};
                    Object.entries(conv?.mensajes || {}).forEach(([mId, msg]) => {
                        if (!msg || prevMsgs[mId]) return;
                        if (!debeNotificarConversacion(conv, msg, USER_ID)) return;

                        const notifKey = `conv:${mId}`;
                        if (!sonidoTocado.has(notifKey)) {
                            sonidoTocado.add(notifKey);
                            const chatModal = document.getElementById("lepaChatUnidadModal");
                            const abiertoEsta = Boolean(chatModal && chatModal.style.display === "flex" && chatAdminState.unidadKeyActiva === uKey);
                            if (!abiertoEsta) {
                                reproducirChimeLepa();
                                const meta = conv.meta || {};
                                const unidadTxt = [meta.vehiculo, meta.placas].filter(Boolean).join(" · ") || uKey;
                                window.mostrarToast?.(`${msg.deNombre || "Equipo"} (${unidadTxt}): ${msg.texto || ""}`);
                            }
                        }
                    });
                });
            } else {
                window.__lepaAdminConvInit = true;
            }

            recalcularColaPendientes();

            const chatModal = document.getElementById("lepaChatUnidadModal");
            if (chatModal && chatModal.style.display === "flex" && chatAdminState.unidadKeyActiva) {
                renderSituacionChatAdmin();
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

    window.__TEST_HOOKS__ = window.__TEST_HOOKS__ || {};
    window.__TEST_HOOKS__.lepaAdmin = {
        esSoloLectura,
        puedeEditarEstadoUnidad,
        puedeComentarHilo,
        usuarioParticipaOAsignado,
        debeNotificarConversacion,
        resolverEstadoUnidad,
        esMensajeLepaPermitidoAdmin,
        enviarPayloadChatAdmin,
        enviarMensajeChatAdmin,
        construirUnidadKeyAdmin,
        iniciarListenerLepaAdmin,
        obtenerColaPendientes: () => colaPendientes.slice(),
        obtenerConversacionesCache: () => conversacionesCache
    };

    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("btnLepaAdminDock")?.addEventListener("click", () => {
            window.abrirBandejaLepaAdmin();
        });
        iniciarListenerLepaAdmin();
    });
})();
