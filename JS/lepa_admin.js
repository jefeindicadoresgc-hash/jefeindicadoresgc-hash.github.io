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
    let colaPendientes = [];
    let alertaActiva = null;
    const sonidoTocado = new Set();
    let domListo = false;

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
                    <button type="button" id="lepaAdminIrPrep" class="btn-pildora" style="justify-content:center;">Ver en Prepiking</button>
                    <button type="button" id="lepaAdminEnterado" class="btn-oscuro" style="justify-content:center;">✓ Enterado</button>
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

        document.getElementById("lepaAdminIrPrep")?.addEventListener("click", () => {
            if (alertaActiva?.fechaCita) {
                abrirPrepikingEnFecha(alertaActiva.fechaCita);
            } else if (typeof window.cambiarVistaAdmin === "function") {
                window.cambiarVistaAdmin("prepiking");
            }
            document.getElementById("lepaAdminFloat")?.classList.remove("abierto");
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
        txtEl.textContent = msg.texto || "";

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
            if (intento < 12) setTimeout(() => iniciarListenerLepaAdmin(intento + 1), 400);
            return;
        }
        listenerIniciado = true;
        montarDomLepaAdmin();

        const db = window.appPython.database();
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

            const modal = document.getElementById("lepaAdminModal");
            if (modal && modal.style.display === "flex") {
                renderizarBandejaAdmin();
            }
        }, (err) => {
            console.error("Error escuchando mensajes_lepa en main:", err);
        });
    }

    document.addEventListener("DOMContentLoaded", () => {
        document.getElementById("btnLepaAdminDock")?.addEventListener("click", () => {
            window.abrirBandejaLepaAdmin();
        });
        setTimeout(iniciarListenerLepaAdmin, 650);
    });
})();
