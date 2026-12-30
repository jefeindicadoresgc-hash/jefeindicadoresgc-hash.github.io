import { initializeApp } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import {
    getDatabase,
    ref,
    get,
    set,
    push,
    update
} from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";
import {
    escapeHtml,
    todayDMY,
    formatDMY,
    parseDMYInt,
    normalizeText,
    createPeriodicPoller,
    createRtdbClient
} from "../JS/shared/firebase_sync.js";
import {
    PAUSE_REASONS,
    PAUSE_REASON_DIAGNOSTIC,
    esCitaVisibleParaTaller,
    clasificarColaMecanico,
    evaluarAtrasoMantenimiento,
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

const app = initializeApp(firebaseConfig, "movil-mecanico");
const db = getDatabase(app);
const rtdbApi = { ref, get, set, push, update };
const rtdb = createRtdbClient(db, rtdbApi);

const SESSION_KEY = "mecanico_hyundai_movil_session_v1";

const PERFILES = {
    daniel: { id: "daniel", nombre: "Daniel", pin: "1234", bahia: "Bahía 1" },
    jorge:  { id: "jorge",  nombre: "Jorge",  pin: "0000", bahia: "Bahía 2" },
    luis:   { id: "luis",   nombre: "Luis",   pin: "5678", bahia: "Bahía 3" }
};

const state = {
    techId: null,
    selectedPerfil: "daniel",
    isSuperAdmin: false,
    pinBuffer: "",
    activeView: "trabajo",
    histOpen: false,
    histQuery: { fromISO: "", toISO: "", text: "" },
    citas: {},
    adicionalesTaller: {},
    pausas: {},
    kpiTaller: {},
    pauseKey: null,
    pauseMotivo: PAUSE_REASONS[0],
    poller: null,
    tasksPanel: null,
    gaeseonPanel: null
};

let toastTimer = null;
function showToast(msg, type = "") {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.className = `toast visible${type ? " " + type : ""}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("visible"), 2800);
}

function getReceptionNotes(cita) {
    const notes = [];
    if (cita.Observaciones) notes.push(cita.Observaciones);
    if (cita.observaciones) notes.push(cita.observaciones);
    if (cita.comentarios) notes.push(cita.comentarios);
    if (cita.notas_recepcion) notes.push(cita.notas_recepcion);
    if (cita.lineas_extra) notes.push(`Indicaciones Taller: ${cita.lineas_extra}`);
    if (cita.adicional_notas) notes.push(`Adicional: ${cita.adicional_notas}`);
    if (Array.isArray(cita.adicionales?.lista) && cita.adicionales.lista.length) {
        notes.push(`Adicionales: ${cita.adicionales.lista.join(", ")}`);
    }
    return Array.from(new Set(notes.map((n) => String(n || "").trim()).filter(Boolean)));
}

function getMergedEntries() {
    const list = [];
    for (const [key, item] of Object.entries(state.citas || {})) {
        if (item && typeof item === "object") {
            list.push({ ...item, key, nodo: "citas_diarias" });
        }
    }
    for (const [key, item] of Object.entries(state.adicionalesTaller || {})) {
        if (item && typeof item === "object") {
            list.push({ ...item, es_adicional: true, key, nodo: "trabajos_adicionales_taller" });
        }
    }
    return list;
}

function getTrabajoByKey(key) {
    if (!key) return null;
    if (state.adicionalesTaller && state.adicionalesTaller[key]) {
        return { key, nodo: "trabajos_adicionales_taller", cita: { ...state.adicionalesTaller[key], es_adicional: true } };
    }
    if (state.citas && state.citas[key]) {
        return { key, nodo: "citas_diarias", cita: state.citas[key] };
    }
    return null;
}

function getNetMinutes(cita) {
    const baseMs = Math.max(0, Number(cita.tiempo_trabajado_ms || 0) || 0);
    const refIni = Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || 0) || 0;
    const extraMs = cita.estado_taller === "confirmado" && refIni > 0 && Date.now() > refIni
        ? (Date.now() - refIni)
        : 0;
    return Math.round((baseMs + extraMs) / 60000);
}

function getPauseFollowupForJob(job) {
    const pid = job.pausa_reprogramacion_id;
    if (pid && state.pausas?.[pid]) return state.pausas[pid];
    return Object.values(state.pausas || {}).find(
        (p) => p && (p.trabajoKey === job.key || (job.Folio && p.folio === job.Folio)) && p.estado !== "cerrado"
    ) || null;
}

async function fetchOperationalData() {
    const syncDot = document.getElementById("syncDot");
    if (syncDot) syncDot.classList.add("syncing");
    try {
        const [citas, adic, pausas] = await Promise.all([
            rtdb.getVal("citas_diarias", {}),
            rtdb.getVal("trabajos_adicionales_taller", {}),
            rtdb.getVal("pausas_taller_reprogramacion", {})
        ]);
        state.citas = citas || {};
        state.adicionalesTaller = adic || {};
        state.pausas = pausas || {};
        if (state.histOpen) {
            state.kpiTaller = await rtdb.getVal("kpi_taller", {});
        }
        renderAll();
    } finally {
        if (syncDot) syncDot.classList.remove("syncing");
    }
}

function renderActualJob(job) {
    const cont = document.getElementById("actualContainer");
    if (!job) {
        cont.innerHTML = `<div class="empty-state"><strong>Sin trabajo activo asignado hoy</strong>Cuando el Encargado te asigne una unidad, aparecerá aquí.</div>`;
        return;
    }

    const notes = getReceptionNotes(job);
    const pauseInfo = getPauseFollowupForJob(job);
    const isConf = job.estado_taller === "confirmado";
    const isPaus = job.estado_taller === "pausado";
    const netMins = getNetMinutes(job);
    const delayInfo = evaluarAtrasoMantenimiento(job, Date.now());

    const statusBadge = isConf
        ? `<span class="badge badge-verde">▶ En curso · ${netMins} min</span>`
        : (isPaus
            ? `<span class="badge badge-amarillo">⏸ Pausado · ${escapeHtml(job.pausa_motivo || "")}</span>`
            : `<span class="badge badge-hero">⏳ Por iniciar</span>`);

    cont.innerHTML = `
        <article class="hero-job" data-job-key="${escapeHtml(job.key)}">
            <div class="hero-kicker">
                <span>TRABAJO ACTUAL EN CURSO</span>
                ${statusBadge}
            </div>
            <div>
                <div class="hero-veh">${escapeHtml(job.Vehiculo || job.vehiculo || "Unidad")}</div>
                <div class="hero-sub">Placas ${escapeHtml(job.Placas || "S/P")} · Folio ${escapeHtml(job.Folio || job.key)} · ${escapeHtml(job.Fecha || todayDMY())} ${escapeHtml(job.Hora || "")}</div>
            </div>
            <div class="badges-row">
                ${job.categoria ? `<span class="badge badge-hero">${escapeHtml(job.categoria)}</span>` : ""}
                ${job.es_adicional ? `<span class="badge badge-amarillo">⚡ Adicional</span>` : ""}
                ${job.nuevo_horario_taller ? `<span class="badge badge-azul">🕒 Reprogramado: ${escapeHtml(job.nuevo_horario_taller)}</span>` : ""}
                ${delayInfo.atrasado ? `<span class="badge badge-rojo">⚠ Mantenimiento &gt;1.5h (${delayInfo.minutosTranscurridos}m)</span>` : ""}
            </div>
            <div class="hero-meta">
                <div><strong>Cliente:</strong> ${escapeHtml(job.Cliente || "-")}</div>
                <div><strong>Asesor:</strong> ${escapeHtml(job.Asesor || "-")}</div>
                <div><strong>Servicio:</strong> ${escapeHtml(job.Servicio || "Sin descripción")}</div>
                ${pauseInfo?.fechaConfirmadaCitas ? `<div><strong>Citas confirmó espacio:</strong> ${escapeHtml(pauseInfo.fechaConfirmadaCitas)} ${escapeHtml(pauseInfo.horaConfirmadaCitas || "")}</div>` : ""}
            </div>
            ${notes.length ? `<div class="hero-notes"><strong>Notas de recepción / cita:</strong> ${escapeHtml(notes.join(" · "))}</div>` : ""}
            <div class="hero-actions">
                ${!isConf && !isPaus ? `<button type="button" class="btn-hero btn-hero-start full" data-jaction="confirmar" data-key="${escapeHtml(job.key)}">▶ Iniciar / Confirmar Trabajo</button>` : ""}
                ${isPaus ? `<button type="button" class="btn-hero btn-hero-start" data-jaction="reanudar" data-key="${escapeHtml(job.key)}">▶ Reanudar</button>` : ""}
                ${isConf ? `<button type="button" class="btn-hero btn-hero-pause" data-jaction="pausar" data-key="${escapeHtml(job.key)}">⏸ Pausa rápida</button>` : ""}
                ${(isConf || isPaus) ? `<button type="button" class="btn-hero btn-hero-done" data-jaction="terminar" data-key="${escapeHtml(job.key)}">✓ Terminar</button>` : ""}
            </div>
        </article>
    `;
}

function renderQueueCard(job) {
    const notes = getReceptionNotes(job);
    const isPaus = job.estado_taller === "pausado";
    const statusBadge = isPaus
        ? `<span class="badge badge-amarillo">⏸ Pausado (${escapeHtml(job.pausa_motivo || "")})</span>`
        : `<span class="badge badge-azul">En cola · Asignado</span>`;

    return `
        <article class="card ${isPaus ? "pausado" : ""}" data-job-key="${escapeHtml(job.key)}">
            <div class="card-top">
                <div>
                    <div class="card-title">${escapeHtml(job.Vehiculo || job.vehiculo || "Unidad")}</div>
                    <div class="card-sub">Folio ${escapeHtml(job.Folio || job.key)} · ${escapeHtml(job.Fecha || todayDMY())} ${escapeHtml(job.Hora || "")}</div>
                </div>
                <span class="placa-pill">${escapeHtml(job.Placas || "S/P")}</span>
            </div>
            <div class="badges-row">
                ${statusBadge}
                ${job.categoria ? `<span class="badge badge-gris">${escapeHtml(job.categoria)}</span>` : ""}
                ${job.nuevo_horario_taller ? `<span class="badge badge-azul">🕒 ${escapeHtml(job.nuevo_horario_taller)}</span>` : ""}
            </div>
            <div class="meta-box">
                <div><strong>Cliente:</strong> ${escapeHtml(job.Cliente || "-")} · <strong>Asesor:</strong> ${escapeHtml(job.Asesor || "-")}</div>
                <div><strong>Servicio:</strong> ${escapeHtml(job.Servicio || "Sin descripción")}</div>
            </div>
            ${notes.length ? `<div class="notes-box"><strong>Notas de recepción:</strong> ${escapeHtml(notes.join(" · "))}</div>` : ""}
            <div class="actions-row">
                <button type="button" class="btn-act btn-act-ok" data-jaction="${isPaus ? "reanudar" : "confirmar"}" data-key="${escapeHtml(job.key)}">${isPaus ? "▶ Reanudar" : "▶ Iniciar"}</button>
                <button type="button" class="btn-act btn-act-warn" data-jaction="pausar" data-key="${escapeHtml(job.key)}">⏸ Pausa rápida</button>
            </div>
        </article>
    `;
}

function renderTrabajoAndPendientes() {
    if (!state.techId) return;
    const entries = getMergedEntries();
    const cola = clasificarColaMecanico(entries, state.techId, new Date(), { maxCola: 3 });

    renderActualJob(cola.actual);

    document.getElementById("colaCountPill").textContent = cola.enCola.length;
    const colaEl = document.getElementById("colaContainer");
    colaEl.innerHTML = cola.enCola.length
        ? cola.enCola.map(renderQueueCard).join("")
        : `<div class="empty-state">No hay más trabajos en cola inmediata.</div>`;

    const allPend = [...(cola.actual ? [cola.actual] : []), ...cola.enCola, ...cola.otrosPendientes];
    document.getElementById("otrosCountPill").textContent = cola.otrosPendientes.length;
    const badge = document.getElementById("navPendBadge");
    if (badge) {
        badge.textContent = allPend.length;
        badge.classList.toggle("oculto", allPend.length === 0);
    }

    const otrosEl = document.getElementById("otrosContainer");
    otrosEl.innerHTML = cola.otrosPendientes.length
        ? cola.otrosPendientes.map(renderQueueCard).join("")
        : `<div class="empty-state">Todos tus trabajos pendientes caben en tu vista principal (actual + siguientes en cola).</div>`;
}

function renderHistResults() {
    const out = document.getElementById("histResultsList");
    if (!out || !state.histOpen || !state.techId) return;

    const fromInt = state.histQuery.fromISO ? parseDMYInt(state.histQuery.fromISO) : 0;
    const toInt = state.histQuery.toISO ? parseDMYInt(state.histQuery.toISO) : 0;
    const q = normalizeText(state.histQuery.text);
    if (!fromInt && !toInt && !q) {
        out.innerHTML = `<div style="font-size:0.78rem; color:var(--ink-muted);">Elige fecha o escribe folio/placa para buscar historial anterior.</div>`;
        return;
    }

    const now = new Date();
    const all = [
        ...getMergedEntries(),
        ...Object.values(state.kpiTaller || {}).filter((v) => v && typeof v === "object")
    ].filter((c) => {
        if (String(c.tecnico || "").trim().toLowerCase() !== state.techId) return false;
        return esCitaVisibleParaTaller(c, now, "tecnico");
    });

    const matches = all.filter((c) => {
        const recInt = parseDMYInt(c.Fecha || c.fecha || c.ts_termino || c.ts_asignacion);
        if ((fromInt || toInt) && !recInt) return false;
        if (fromInt && recInt < fromInt) return false;
        if (toInt && recInt > toInt) return false;
        if (q) {
            const hay = normalizeText([c.Folio, c.Placas, c.Cliente, c.Vehiculo, c.Servicio].join(" "));
            if (!hay.includes(q)) return false;
        }
        return true;
    }).slice(0, 25);

    out.innerHTML = matches.length
        ? matches.map((c) => `
            <div class="meta-box">
                <strong>${escapeHtml(c.Vehiculo || "Unidad")} · ${escapeHtml(c.Placas || "S/P")}</strong>
                <span>Folio ${escapeHtml(c.Folio || "-")} · ${escapeHtml(c.Fecha || "-")} · ${escapeHtml(c.estado_taller || "Finalizado")}</span>
            </div>
        `).join("")
        : `<div style="font-size:0.78rem; color:var(--ink-muted);">Sin resultados en ese rango de fechas.</div>`;
}

function renderAll() {
    if (!state.techId) return;
    const p = PERFILES[state.techId];
    document.getElementById("headerNombre").textContent = `${p?.nombre || state.techId} · ${p?.bahia || ""}`;
    document.getElementById("headerFechaHoy").textContent = `Hoy · ${todayDMY()}`;
    renderTrabajoAndPendientes();
    renderHistResults();
}

function sanitizarUnidadKey(cita, fallbackKey) {
    const fol = String(cita?.Folio || cita?.folio || "").trim();
    const base = fol ? `U_${fol}` : `P_${String(cita?.Placas || cita?.placas || fallbackKey || Date.now()).trim()}`;
    return base.toUpperCase().replace(/[^A-Z0-9_-]/g, "_").replace(/_+/g, "_").slice(0, 64);
}

async function syncUnitThreadState({ cita, key, estadoActual, ultimoReporte, respId = null, respNombre = null, respRol = null }) {
    if (state.isSuperAdmin) return;
    const uKey = sanitizarUnidadKey(cita, key);
    const ahora = Date.now();
    const hora = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    const tecNombre = PERFILES[state.techId]?.nombre || state.techId;
    const rId = respId || `taller:${state.techId}`;
    const rNom = respNombre || `${tecNombre} · Técnico`;
    const rRol = respRol || "tecnico";

    const updates = {
        [`conversaciones_unidad/${uKey}/meta/unidadKey`]: uKey,
        [`conversaciones_unidad/${uKey}/meta/responsableActualId`]: rId,
        [`conversaciones_unidad/${uKey}/meta/responsableActualNombre`]: rNom,
        [`conversaciones_unidad/${uKey}/meta/responsableActualRol`]: rRol,
        [`conversaciones_unidad/${uKey}/meta/estadoActual`]: estadoActual,
        [`conversaciones_unidad/${uKey}/meta/ultimoReporte`]: ultimoReporte,
        [`conversaciones_unidad/${uKey}/meta/actualizadoPorId`]: `taller:${state.techId}`,
        [`conversaciones_unidad/${uKey}/meta/actualizadoPorNombre`]: tecNombre,
        [`conversaciones_unidad/${uKey}/meta/actualizadoTs`]: ahora,
        [`conversaciones_unidad/${uKey}/meta/actualizadoHora`]: hora
    };
    if (cita.Folio) updates[`conversaciones_unidad/${uKey}/meta/folio`] = String(cita.Folio);
    if (cita.Cliente) updates[`conversaciones_unidad/${uKey}/meta/cliente`] = String(cita.Cliente);
    if (cita.Vehiculo) updates[`conversaciones_unidad/${uKey}/meta/vehiculo`] = String(cita.Vehiculo);
    if (cita.Placas) updates[`conversaciones_unidad/${uKey}/meta/placas`] = String(cita.Placas);
    await rtdb.updatePaths(updates).catch(() => {});
}

async function handleJobAction(action, key) {
    const entry = getTrabajoByKey(key);
    if (!entry) return;
    const { cita, nodo } = entry;
    const base = `${nodo}/${key}`;
    const ahora = Date.now();
    const horaStr = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    const adicPath = (cita.adicional_mes && cita.adicional_id)
        ? `adicionales_vendidos/${cita.adicional_mes}/${cita.adicional_id}/estado_taller`
        : "";

    if (action === "confirmar") {
        const updates = {
            [`${base}/estado_taller`]: "confirmado",
            [`${base}/hora_confirmacion`]: cita.hora_confirmacion || horaStr,
            [`${base}/ts_confirmacion`]: cita.ts_confirmacion || ahora,
            [`${base}/ts_ultimo_inicio`]: ahora,
            [`${base}/tiempo_trabajado_ms`]: Number(cita.tiempo_trabajado_ms || 0)
        };
        if (adicPath) updates[adicPath] = "confirmado";
        await rtdb.updatePaths(updates);
        await syncUnitThreadState({ cita, key, estadoActual: "Trabajando en Bahía", ultimoReporte: "Trabajo iniciado en bahía" });
        showToast("Trabajo iniciado.", "ok");
        await state.poller?.refreshNow({ force: true });
        return;
    }

    if (action === "reanudar") {
        const prevBit = Array.isArray(cita.bitacora_taller) ? cita.bitacora_taller : [];
        const updates = {
            [`${base}/estado_taller`]: "confirmado",
            [`${base}/ts_ultimo_inicio`]: ahora,
            [`${base}/pausa_motivo`]: null,
            [`${base}/pausa_hora`]: null,
            [`${base}/pausa_ts`]: null,
            [`${base}/bitacora_taller`]: [
                ...prevBit,
                {
                    tipo: "reanudar",
                    motivo: "",
                    comentario: "Trabajo reanudado desde app móvil",
                    tecnico: PERFILES[state.techId]?.nombre || state.techId,
                    hora: horaStr,
                    fecha: todayDMY(),
                    ts: ahora,
                    minutos_acumulados: Math.round(Number(cita.tiempo_trabajado_ms || 0) / 60000)
                }
            ]
        };
        if (adicPath) updates[adicPath] = "confirmado";
        await rtdb.updatePaths(updates);
        await syncUnitThreadState({ cita, key, estadoActual: "Trabajando en Bahía", ultimoReporte: "Trabajo reanudado en bahía" });
        showToast("Trabajo reanudado.", "ok");
        await state.poller?.refreshNow({ force: true });
        return;
    }

    if (action === "pausar") {
        openPauseModal(key);
        return;
    }

    if (action === "terminar") {
        let tiempoAcumMs = Number(cita.tiempo_trabajado_ms || 0);
        if (cita.estado_taller === "confirmado") {
            const refIni = Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || cita.ts_asignacion || 0);
            if (refIni > 0 && ahora > refIni && (ahora - refIni) < 12 * 3600 * 1000) {
                tiempoAcumMs += (ahora - refIni);
            }
        }
        const folio = cita.Folio || key;
        const techNombre = PERFILES[state.techId]?.nombre || state.techId;
        const registroKpi = {
            ...cita,
            estado_taller: "terminado",
            hora_termino: horaStr,
            ts_termino: ahora,
            tiempo_trabajado_ms: tiempoAcumMs,
            tecnico_ultimo_comentario: techNombre
        };
        const kpiKey = cita.es_adicional ? `${folio}_ADIC_${ahora}` : `${folio}_${ahora}`;
        const updates = {
            [`${base}/estado_taller`]: "terminado",
            [`${base}/hora_termino`]: horaStr,
            [`${base}/ts_termino`]: ahora,
            [`${base}/pausa_motivo`]: null,
            [`${base}/tiempo_trabajado_ms`]: tiempoAcumMs,
            [`kpi_taller/${kpiKey}`]: registroKpi
        };
        if (adicPath) updates[adicPath] = "terminado";
        await rtdb.updatePaths(updates);

        const asesorId = resolverAsesorIdDesdeCita(cita) || "citas:control";
        const asesorNom = asesorId === "asesor:jared"
            ? "Luis Jared · Asesor"
            : (asesorId === "asesor:eugenia" ? "Eugenia Narcia · Asesora" : "Control de Citas");
        await syncUnitThreadState({
            cita,
            key,
            estadoActual: "Listo para Entrega",
            ultimoReporte: "Trabajo terminado en bahía",
            respId: asesorId,
            respNombre: asesorNom,
            respRol: asesorId.startsWith("asesor:") ? "asesor" : "citas"
        });
        showToast("Trabajo marcado como terminado.", "ok");
        await state.poller?.refreshNow({ force: true });
    }
}

function openPauseModal(key) {
    const entry = getTrabajoByKey(key);
    if (!entry) return;
    state.pauseKey = key;
    state.pauseMotivo = PAUSE_REASONS[0];

    document.getElementById("pauseVehInfo").textContent = `${entry.cita.Vehiculo || "Unidad"} · ${entry.cita.Placas || "S/P"} · Folio ${entry.cita.Folio || key}`;
    document.getElementById("pauseComentario").value = "";

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    document.getElementById("pauseFechaSugerida").value = formatDMY(tomorrow);

    renderPauseMotivos();
    document.getElementById("pauseSheetBackdrop").classList.remove("oculto");
}

function renderPauseMotivos() {
    document.getElementById("pauseMotivos").innerHTML = PAUSE_REASONS.map((m) => `
        <button type="button" class="motivo-btn ${m === state.pauseMotivo ? "activo" : ""}" data-motivo="${escapeHtml(m)}">${escapeHtml(m)}</button>
    `).join("");
    document.getElementById("pauseFechaWrap").classList.toggle("oculto", state.pauseMotivo !== PAUSE_REASON_DIAGNOSTIC);
}

async function handleSavePause(e) {
    e.preventDefault();
    const entry = getTrabajoByKey(state.pauseKey);
    if (!entry) return;

    const { cita, nodo, key } = entry;
    const base = `${nodo}/${key}`;
    const ahora = Date.now();
    const horaStr = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    const comentario = document.getElementById("pauseComentario").value.trim();
    const fechaSol = state.pauseMotivo === PAUSE_REASON_DIAGNOSTIC
        ? (document.getElementById("pauseFechaSugerida").value.trim() || "")
        : "";

    let tiempoAcumMs = Number(cita.tiempo_trabajado_ms || 0);
    if (cita.estado_taller === "confirmado") {
        const refIni = Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || cita.ts_asignacion || 0);
        if (refIni > 0 && ahora > refIni && (ahora - refIni) < 12 * 3600 * 1000) {
            tiempoAcumMs += (ahora - refIni);
        }
    }

    const asesorId = resolverAsesorIdDesdeCita(cita);
    const techNombre = PERFILES[state.techId]?.nombre || state.techId;
    const pausaPayload = buildPausePayload({
        folio: cita.Folio || key,
        trabajoKey: key,
        nodoOrigen: nodo,
        cliente: cita.Cliente || "",
        vehiculo: cita.Vehiculo || "",
        placas: cita.Placas || "",
        asesorId,
        asesorNombre: cita.Asesor || "",
        tecnicoId: state.techId,
        tecnicoNombre: techNombre,
        motivo: state.pauseMotivo,
        comentarioTecnico: comentario,
        fechaSolicitada: fechaSol,
        creadoPor: techNombre,
        nowMs: ahora
    });

    const pausaId = await rtdb.pushItem("pausas_taller_reprogramacion", pausaPayload);

    const prevBit = Array.isArray(cita.bitacora_taller) ? cita.bitacora_taller : [];
    const updates = {
        [`${base}/estado_taller`]: "pausado",
        [`${base}/pausa_motivo`]: state.pauseMotivo,
        [`${base}/pausa_hora`]: horaStr,
        [`${base}/pausa_ts`]: ahora,
        [`${base}/tiempo_trabajado_ms`]: tiempoAcumMs,
        [`${base}/pausa_reprogramacion_id`]: pausaId,
        [`${base}/pausa_estado`]: "pausado_en_taller",
        [`${base}/ultimo_comentario_tecnico`]: comentario || `Pausado: ${state.pauseMotivo}`,
        [`${base}/bitacora_taller`]: [
            ...prevBit,
            {
                tipo: "pausa",
                motivo: state.pauseMotivo,
                comentario: comentario || `Pausado: ${state.pauseMotivo}`,
                tecnico: techNombre,
                hora: horaStr,
                fecha: todayDMY(),
                ts: ahora,
                minutos_acumulados: Math.round(tiempoAcumMs / 60000)
            }
        ]
    };
    if (cita.adicional_mes && cita.adicional_id) {
        updates[`adicionales_vendidos/${cita.adicional_mes}/${cita.adicional_id}/estado_taller`] = "pausado";
    }
    await rtdb.updatePaths(updates);

    const notifyTexto = `Pausa rápida (${state.pauseMotivo}) por ${techNombre} en ${cita.Vehiculo || "Unidad"} (${cita.Placas || cita.Folio || key})${comentario ? `: ${comentario}` : ""}`;
    if (asesorId) {
        await rtdb.pushItem("mensajes_lepa", {
            de: `taller:${state.techId}`,
            deNombre: `${techNombre} · Técnico`,
            para: asesorId,
            paraNombre: cita.Asesor || "Asesor",
            folio: cita.Folio || "",
            vehiculo: cita.Vehiculo || "",
            placas: cita.Placas || "",
            cliente: cita.Cliente || "",
            texto: notifyTexto,
            tipoAlerta: "pausa_taller",
            pausaId,
            estado: "pendiente",
            ts: ahora,
            hora: horaStr
        });
    }
    await rtdb.pushItem("mensajes_lepa", {
        de: `taller:${state.techId}`,
        deNombre: `${techNombre} · Técnico`,
        para: "taller:jefe",
        paraNombre: "Encargado de Taller",
        folio: cita.Folio || "",
        vehiculo: cita.Vehiculo || "",
        placas: cita.Placas || "",
        cliente: cita.Cliente || "",
        texto: notifyTexto,
        tipoAlerta: "pausa_taller",
        pausaId,
        estado: "pendiente",
        ts: ahora,
        hora: horaStr
    });

    await syncUnitThreadState({
        cita,
        key,
        estadoActual: `Pausado: ${state.pauseMotivo}`,
        ultimoReporte: comentario || `Pausado: ${state.pauseMotivo}`
    });

    document.getElementById("pauseSheetBackdrop").classList.add("oculto");
    state.pauseKey = null;
    showToast("Pausa reportada a Asesor y Encargado.", "ok");
    await state.poller?.refreshNow({ force: true });
}

function switchView(view) {
    state.activeView = view;
    document.querySelectorAll(".m-view").forEach((v) => v.classList.remove("activa"));
    document.getElementById(`view-${view}`)?.classList.add("activa");
    document.querySelectorAll("[data-nav]").forEach((b) => b.classList.toggle("activa", b.dataset.nav === view));
}

function startSession(techId, isSuperAdmin = false) {
    state.techId = techId;
    state.isSuperAdmin = Boolean(isSuperAdmin);
    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ techId, isSuperAdmin: state.isSuperAdmin }));
    } catch { /* noop */ }

    document.getElementById("pinGate").classList.add("oculto");
    document.getElementById("appShell").classList.remove("oculto");

    if (!state.poller) {
        state.poller = createPeriodicPoller({
            intervalMs: 90000,
            onTick: fetchOperationalData,
            onStateChange: (st) => {
                const el = document.getElementById("syncStatusTxt");
                if (el) el.textContent = st.lastUpdatedText;
            }
        });
    }
    state.poller.start();

    state.tasksPanel?.destroy();
    state.tasksPanel = mountTeamTasksPanel(document.getElementById("tareasContainer"), {
        db,
        rtdbApi,
        rolId: `taller:${techId}`,
        isSupervisor: false,
        pollIntervalMs: 90000
    });

    state.gaeseonPanel?.destroy();
    state.gaeseonPanel = mountIdeaGaeseonPanel(document.getElementById("gaeseonContainer"), {
        db,
        rtdbApi,
        rolId: `taller:${techId}`,
        isGerencia: false,
        defaultArea: "Taller",
        defaultNombre: PERFILES[techId]?.nombre || techId,
        pollIntervalMs: 90000
    });
    renderAll();
}

function logout() {
    state.techId = null;
    state.pinBuffer = "";
    state.poller?.stop();
    state.tasksPanel?.destroy();
    state.tasksPanel = null;
    state.gaeseonPanel?.destroy();
    state.gaeseonPanel = null;
    try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ }
    document.getElementById("appShell").classList.add("oculto");
    document.getElementById("pinGate").classList.remove("oculto");
    updatePinDots();
}

function updatePinDots() {
    document.querySelectorAll("#pinDots span").forEach((d, idx) => d.classList.toggle("filled", idx < state.pinBuffer.length));
}

function handlePinDigit(digit) {
    if (state.pinBuffer.length >= 4) return;
    state.pinBuffer += digit;
    updatePinDots();
    document.getElementById("pinError").textContent = "";
    if (state.pinBuffer.length === 4) {
        const perfil = PERFILES[state.selectedPerfil];
        if (perfil && (state.pinBuffer === perfil.pin || state.pinBuffer === "2099")) {
            const isSup = state.pinBuffer === "2099";
            state.pinBuffer = "";
            updatePinDots();
            startSession(perfil.id, isSup);
        } else {
            document.getElementById("pinError").textContent = "PIN incorrecto para este técnico.";
            const dotsEl = document.getElementById("pinDots");
            dotsEl.classList.add("shake");
            setTimeout(() => dotsEl.classList.remove("shake"), 360);
            state.pinBuffer = "";
            updatePinDots();
        }
    }
}

function bindEvents() {
    document.getElementById("perfilPicker")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-perfil]");
        if (!btn) return;
        state.selectedPerfil = btn.dataset.perfil;
        state.pinBuffer = "";
        updatePinDots();
        document.getElementById("pinError").textContent = "";
        document.querySelectorAll("[data-perfil]").forEach((b) => b.classList.toggle("activo", b === btn));
    });

    document.querySelectorAll("[data-digit]").forEach((btn) => {
        btn.addEventListener("click", () => handlePinDigit(btn.dataset.digit));
    });
    document.getElementById("btnPinClear")?.addEventListener("click", () => {
        state.pinBuffer = "";
        updatePinDots();
    });
    document.getElementById("btnPinBack")?.addEventListener("click", () => {
        state.pinBuffer = state.pinBuffer.slice(0, -1);
        updatePinDots();
    });

    document.getElementById("btnRefreshNow")?.addEventListener("click", () => {
        state.poller?.refreshNow({ force: true });
        state.tasksPanel?.refresh();
        state.gaeseonPanel?.refresh();
    });
    document.getElementById("btnLogout")?.addEventListener("click", logout);

    document.querySelectorAll("[data-nav]").forEach((btn) => {
        btn.addEventListener("click", () => switchView(btn.dataset.nav));
    });

    document.getElementById("btnToggleHist")?.addEventListener("click", () => {
        state.histOpen = !state.histOpen;
        document.getElementById("histSearchPanel").classList.toggle("oculto", !state.histOpen);
        renderHistResults();
    });
    document.getElementById("btnHistApply")?.addEventListener("click", async () => {
        state.histQuery = {
            fromISO: document.getElementById("histFrom").value || "",
            toISO: document.getElementById("histTo").value || "",
            text: document.getElementById("histQuery").value || ""
        };
        state.kpiTaller = await rtdb.getVal("kpi_taller", {});
        renderHistResults();
    });
    document.getElementById("btnHistClear")?.addEventListener("click", () => {
        state.histQuery = { fromISO: "", toISO: "", text: "" };
        document.getElementById("histFrom").value = "";
        document.getElementById("histTo").value = "";
        document.getElementById("histQuery").value = "";
        state.histOpen = false;
        document.getElementById("histSearchPanel").classList.add("oculto");
    });

    const delegateJobClicks = (e) => {
        const btn = e.target.closest("[data-jaction]");
        if (btn) handleJobAction(btn.dataset.jaction, btn.dataset.key);
    };
    document.getElementById("view-trabajo")?.addEventListener("click", delegateJobClicks);
    document.getElementById("view-pendientes")?.addEventListener("click", delegateJobClicks);

    document.getElementById("pauseMotivos")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-motivo]");
        if (!btn) return;
        state.pauseMotivo = btn.dataset.motivo;
        renderPauseMotivos();
    });
    document.getElementById("pauseForm")?.addEventListener("submit", handleSavePause);
    document.getElementById("btnClosePause")?.addEventListener("click", () => document.getElementById("pauseSheetBackdrop").classList.add("oculto"));
    document.getElementById("btnCancelPause")?.addEventListener("click", () => document.getElementById("pauseSheetBackdrop").classList.add("oculto"));
}

function init() {
    bindEvents();
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
    try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.techId && PERFILES[parsed.techId]) {
                startSession(parsed.techId, Boolean(parsed.isSuperAdmin));
            }
        }
    } catch { /* noop */ }
}

init();

if (typeof window !== "undefined") {
    window.__MECANICO_TEST_HOOKS__ = {
        getState: () => state,
        refreshNow: () => state.poller?.refreshNow({ force: true }),
        renderAll
    };
}
