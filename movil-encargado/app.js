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
    isoToDMY,
    normalizeText,
    createPeriodicPoller,
    createRtdbClient
} from "../JS/shared/firebase_sync.js";
import {
    esCitaVisibleParaTaller,
    clasificarTrabajoEncargado,
    evaluarAtrasoMantenimiento,
    evaluarCargaMecanicoSemaforo,
    canAlertCitasFromPause,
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

const app = initializeApp(firebaseConfig, "movil-encargado");
const db = getDatabase(app);
const rtdbApi = { ref, get, set, push, update };
const rtdb = createRtdbClient(db, rtdbApi);

const SESSION_KEY = "encargado_hyundai_movil_session_v1";
const PINS_VALIDOS = new Set(["0520", "2099"]);

const TECNICOS = [
    { id: "daniel", nombre: "Daniel", bahia: "Bahía 1" },
    { id: "jorge", nombre: "Jorge", bahia: "Bahía 2" },
    { id: "luis", nombre: "Luis", bahia: "Bahía 3" }
];

const DEFAULT_ADICIONALES = ["Kit de Afinación", "Balatas Delanteras", "Balatas Traseras"];

const state = {
    authed: false,
    isSuperAdmin: false,
    pinBuffer: "",
    activeView: "taller",
    trayFilter: "todos",
    groupBy: "mecanico", // mecanico | bahia
    pausaFilter: "abiertas",
    histOpen: false,
    histQuery: { fromISO: "", toISO: "", text: "" },
    citas: {},
    adicionalesTaller: {},
    kpiTaller: {},
    pausas: {},
    catalogoAdicionales: [...DEFAULT_ADICIONALES],
    assignKey: null,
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

function techLabel(id) {
    const clean = String(id || "").trim().toLowerCase();
    const found = TECNICOS.find((t) => t.id === clean);
    return found ? found.nombre : (clean ? clean.toUpperCase() : "Sin asignar");
}

function nextDayDMY(refDate = new Date()) {
    const d = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate() + 1);
    return formatDMY(d);
}

function getReceptionNotes(cita) {
    const notes = [];
    if (cita.Observaciones) notes.push(cita.Observaciones);
    if (cita.observaciones) notes.push(cita.observaciones);
    if (cita.comentarios) notes.push(cita.comentarios);
    if (cita.notas_recepcion) notes.push(cita.notas_recepcion);
    if (cita.lineas_extra) notes.push(`Taller: ${cita.lineas_extra}`);
    if (cita.adicional_notas) notes.push(`Adicional: ${cita.adicional_notas}`);
    return Array.from(new Set(notes.map((n) => String(n || "").trim()).filter(Boolean)));
}

function getMergedEntries() {
    const list = [];
    for (const [key, item] of Object.entries(state.citas || {})) {
        if (item && typeof item === "object") {
            list.push({ key, nodo: "citas_diarias", cita: item });
        }
    }
    for (const [key, item] of Object.entries(state.adicionalesTaller || {})) {
        if (item && typeof item === "object") {
            list.push({ key, nodo: "trabajos_adicionales_taller", cita: { ...item, es_adicional: true } });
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

async function fetchOperationalData() {
    const syncDot = document.getElementById("syncDot");
    if (syncDot) syncDot.classList.add("syncing");
    try {
        const [citas, adic, pausas, catAdi] = await Promise.all([
            rtdb.getVal("citas_diarias", {}),
            rtdb.getVal("trabajos_adicionales_taller", {}),
            rtdb.getVal("pausas_taller_reprogramacion", {}),
            rtdb.getVal("config_taller/adicionales", null)
        ]);
        state.citas = citas || {};
        state.adicionalesTaller = adic || {};
        state.pausas = pausas || {};
        if (Array.isArray(catAdi) && catAdi.length > 0) {
            state.catalogoAdicionales = catAdi;
        }
        if (state.histOpen && (state.histQuery.fromISO || state.histQuery.toISO || state.histQuery.text)) {
            state.kpiTaller = await rtdb.getVal("kpi_taller", {});
        }
        renderAll();
    } finally {
        if (syncDot) syncDot.classList.remove("syncing");
    }
}

function renderCardJob(entry, cls, badgeHtml, extraFooterHtml = "") {
    const { key, cita } = entry;
    const notes = getReceptionNotes(cita);
    const delayInfo = evaluarAtrasoMantenimiento(cita, Date.now());
    const netMins = Math.round((Number(cita.tiempo_trabajado_ms || 0) + (
        cita.estado_taller === "confirmado" && Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || 0) > 0
            ? Math.max(0, Date.now() - Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || 0))
            : 0
    )) / 60000);

    return `
        <article class="card ${delayInfo.atrasado ? "card-atraso" : cls}" data-job-key="${escapeHtml(key)}">
            <div class="card-top">
                <div>
                    <div class="card-title">${escapeHtml(cita.Vehiculo || cita.vehiculo || "Unidad")}</div>
                    <div class="card-sub">Folio ${escapeHtml(cita.Folio || key)} · ${escapeHtml(cita.Fecha || todayDMY())} ${escapeHtml(cita.Hora || "")}</div>
                </div>
                <span class="placa-pill">${escapeHtml(cita.Placas || "S/P")}</span>
            </div>
            <div class="badges-row">
                ${badgeHtml}
                ${cita.es_adicional ? `<span class="badge badge-amarillo">⚡ Adicional</span>` : ""}
                ${cita.nuevo_horario_taller ? `<span class="badge badge-azul">🕒 Reprog: ${escapeHtml(cita.nuevo_horario_taller)}</span>` : ""}
                ${delayInfo.atrasado ? `<span class="badge badge-rojo">⚠ Atraso Mantenimiento (${delayInfo.minutosTranscurridos} min activos)</span>` : ""}
            </div>
            <div class="meta-box">
                <div><strong>Cliente:</strong> ${escapeHtml(cita.Cliente || "-")}</div>
                <div><strong>Asesor:</strong> ${escapeHtml(cita.Asesor || "-")}</div>
                <div><strong>Servicio:</strong> ${escapeHtml(cita.Servicio || "Sin descripción")}</div>
                ${cita.categoria ? `<div><strong>Categoría:</strong> ${escapeHtml(cita.categoria)} · <strong>Tiempo neto:</strong> ${netMins} min</div>` : ""}
                ${cita.pausa_motivo ? `<div><strong>Pausa:</strong> ${escapeHtml(cita.pausa_motivo)}</div>` : ""}
            </div>
            ${notes.length ? `<div class="notes-box"><strong>Notas / Recepción:</strong> ${escapeHtml(notes.join(" · "))}</div>` : ""}
            ${extraFooterHtml}
        </article>
    `;
}

function renderTallerView() {
    const now = new Date();
    const entries = getMergedEntries().filter((e) => esCitaVisibleParaTaller(e.cita, now, "jefe"));

    const preprog = [];
    const listos = [];
    const enBahia = [];
    let atrasosCount = 0;

    for (const entry of entries) {
        const bucket = clasificarTrabajoEncargado(entry.cita, now);
        if (bucket === "preprogramado") preprog.push(entry);
        else if (bucket === "listo_para_trabajar") listos.push(entry);
        else if (bucket === "en_bahia") {
            enBahia.push(entry);
            if (evaluarAtrasoMantenimiento(entry.cita, Date.now()).atrasado) atrasosCount++;
        }
    }

    document.getElementById("kpiPreprog").textContent = preprog.length;
    document.getElementById("kpiListos").textContent = listos.length;
    document.getElementById("kpiBahia").textContent = enBahia.length;
    document.getElementById("kpiAtrasos").textContent = atrasosCount;

    const container = document.getElementById("tallerContent");
    const tray = state.trayFilter;
    document.getElementById("groupToggleWrap").classList.toggle("oculto", tray !== "todos" && tray !== "en_bahia");

    const sections = [];

    if (tray === "todos" || tray === "preprogramado") {
        const html = preprog.length
            ? preprog.map((e) => renderCardJob(
                e,
                "card-preprog",
                `<span class="badge badge-gris">Preprogramado · Por confirmar llegada</span>`
            )).join("")
            : `<div class="empty-state">No hay citas preprogramadas pendientes de llegada hoy.</div>`;
        sections.push(`
            <div>
                <h2 style="font-size:0.9rem; margin:0 0 8px;">Preprogramados (por confirmar llegada) (${preprog.length})</h2>
                <div style="display:flex; flex-direction:column; gap:8px;">${html}</div>
            </div>
        `);
    }

    if (tray === "todos" || tray === "listo_para_trabajar") {
        const html = listos.length
            ? listos.map((e) => renderCardJob(
                e,
                "card-listo",
                `<span class="badge badge-verde">Listo para trabajar</span>${e.cita.estado_taller === "rechazado" ? `<span class="badge badge-rojo">Devuelto por técnico</span>` : ""}`,
                `<div class="actions-row"><button type="button" class="btn-act btn-act-primary" data-action="open-assign" data-key="${escapeHtml(e.key)}">Asignar a Bahía / Mecánico</button></div>`
            )).join("")
            : `<div class="empty-state">Sin unidades listas esperando asignación.</div>`;
        sections.push(`
            <div>
                <h2 style="font-size:0.9rem; margin:0 0 8px;">Listos para trabajar (${listos.length})</h2>
                <div style="display:flex; flex-direction:column; gap:8px;">${html}</div>
            </div>
        `);
    }

    if (tray === "todos" || tray === "en_bahia") {
        const groupCards = TECNICOS.map((tec) => {
            const items = enBahia.filter((e) => String(e.cita.tecnico || "").trim().toLowerCase() === tec.id);
            const sem = evaluarCargaMecanicoSemaforo(items.map((i) => i.cita), Date.now());
            const semClass = sem.nivel === "rojo" ? "badge-rojo" : (sem.nivel === "amarillo" ? "badge-amarillo" : "badge-verde");
            const groupLabel = state.groupBy === "bahia"
                ? `${tec.bahia} · ${tec.nombre}`
                : `${tec.nombre} (${tec.bahia})`;

            const jobsHtml = items.length
                ? items.map((e) => {
                    const st = e.cita.estado_taller === "pausado"
                        ? `<span class="badge badge-amarillo">⏸ Pausado</span>`
                        : (e.cita.estado_taller === "confirmado"
                            ? `<span class="badge badge-azul">🔧 En curso</span>`
                            : `<span class="badge badge-gris">Por iniciar</span>`);
                    return renderCardJob(
                        e,
                        "card-bahia",
                        st,
                        `<div class="actions-row">
                            <button type="button" class="btn-act" data-action="open-assign" data-key="${escapeHtml(e.key)}">Reasignar</button>
                        </div>`
                    );
                }).join("")
                : `<div style="font-size:0.78rem; color:var(--ink-muted);">Sin trabajos asignados actualmente.</div>`;

            return `
                <section class="group-card" data-group-tech="${escapeHtml(tec.id)}">
                    <div class="group-head">
                        <strong>${escapeHtml(groupLabel)} (${items.length})</strong>
                        <span class="badge ${semClass}">${escapeHtml(sem.label)}</span>
                    </div>
                    <div style="display:flex; flex-direction:column; gap:8px;">${jobsHtml}</div>
                </section>
            `;
        }).join("");

        sections.push(`
            <div>
                <h2 style="font-size:0.9rem; margin:0 0 8px;">En Bahía · ${state.groupBy === "bahia" ? "Por Bahía" : "Por Mecánico"} (${enBahia.length})</h2>
                <div style="display:flex; flex-direction:column; gap:10px;">${groupCards}</div>
            </div>
        `);
    }

    container.innerHTML = sections.join("");
}

function renderPausasView() {
    const rawList = Object.entries(state.pausas || {})
        .filter(([, p]) => p && typeof p === "object")
        .map(([id, p]) => ({ ...p, id: p.id || id }))
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));

    const openCount = rawList.filter((p) => p.estado !== "cerrado").length;
    const badgeEl = document.getElementById("navPausasBadge");
    if (badgeEl) {
        badgeEl.textContent = openCount;
        badgeEl.classList.toggle("oculto", openCount === 0);
    }

    const filtered = rawList.filter((p) => {
        if (state.pausaFilter === "abiertas") return p.estado !== "cerrado";
        if (state.pausaFilter === "citas") return p.estado === "solicitado_a_citas" || p.estado === "confirmado_citas" || p.requiereMasTiempoDiagnostico === true;
        return true;
    });

    const listEl = document.getElementById("pausasList");
    if (!filtered.length) {
        listEl.innerHTML = `<div class="empty-state">No hay pausas registradas en este filtro.</div>`;
        return;
    }

    const defaultNext = nextDayDMY();
    listEl.innerHTML = filtered.map((p) => {
        const allowCitas = canAlertCitasFromPause(p);
        const estBadge = p.estado === "confirmado_citas"
            ? `<span class="badge badge-verde">✓ Confirmado por Citas</span>`
            : (p.estado === "solicitado_a_citas"
                ? `<span class="badge badge-azul">⏳ Solicitado a Citas</span>`
                : (p.estado === "reprogramado_hoy"
                    ? `<span class="badge badge-verde">🕒 Reprogramado hoy ${escapeHtml(p.nuevoHorarioHoy || "")}</span>`
                    : (p.estado === "cerrado"
                        ? `<span class="badge badge-gris">Cerrado</span>`
                        : `<span class="badge badge-amarillo">⏸ Pausado en Taller</span>`)));

        return `
            <article class="card" data-pausa-id="${escapeHtml(p.id)}">
                <div class="card-top">
                    <div>
                        <div class="card-title">${escapeHtml(p.vehiculo || "Unidad")}</div>
                        <div class="card-sub">Folio ${escapeHtml(p.folio || p.trabajoKey)} · Téc: ${escapeHtml(p.tecnicoNombre || techLabel(p.tecnicoId))}</div>
                    </div>
                    <span class="placa-pill">${escapeHtml(p.placas || "S/P")}</span>
                </div>
                <div class="badges-row">
                    ${estBadge}
                    <span class="badge ${allowCitas ? "badge-rojo" : "badge-gris"}">${escapeHtml(p.motivo || "Pausa")}</span>
                </div>
                <div class="meta-box">
                    <div><strong>Asesor:</strong> ${escapeHtml(p.asesorNombre || p.asesorId || "-")}</div>
                    ${p.comentarioTecnico ? `<div><strong>Reporte técnico:</strong> ${escapeHtml(p.comentarioTecnico)}</div>` : ""}
                    ${p.fechaSolicitada ? `<div><strong>Día solicitado a Citas:</strong> ${escapeHtml(p.fechaSolicitada)}</div>` : ""}
                    ${p.fechaConfirmadaCitas ? `<div><strong>Confirmación de Citas:</strong> ${escapeHtml(p.fechaConfirmadaCitas)} ${escapeHtml(p.horaConfirmadaCitas || "")} ${p.comentarioCitas ? `— ${escapeHtml(p.comentarioCitas)}` : ""}</div>` : ""}
                </div>
                ${p.estado !== "cerrado" ? `
                    <div style="display:flex; flex-direction:column; gap:8px; padding-top:4px; border-top:1px solid var(--border);">
                        <div class="grid-2">
                            <input type="time" class="m-input" data-pausa-hora="${escapeHtml(p.id)}" value="${escapeHtml(p.nuevoHorarioHoy || "")}" aria-label="Nuevo horario hoy">
                            <button type="button" class="btn-act btn-act-ok" data-paction="reprogramar-hoy" data-pid="${escapeHtml(p.id)}">Reprogramar hoy</button>
                        </div>
                        <div class="grid-2">
                            <input type="text" class="m-input" data-pausa-fecha="${escapeHtml(p.id)}" value="${escapeHtml(p.fechaSolicitada || defaultNext)}" placeholder="DD/MM/YYYY" ${allowCitas ? "" : "disabled"}>
                            <button type="button" class="btn-act btn-act-warn" data-paction="alertar-citas" data-pid="${escapeHtml(p.id)}" ${allowCitas ? "" : "disabled"}>Alertar a Citas</button>
                        </div>
                        ${allowCitas ? "" : `<div style="font-size:0.7rem; color:var(--ink-muted);">"Alertar a Citas" solo se habilita cuando requiere más tiempo de diagnóstico.</div>`}
                        <button type="button" class="btn-act" data-paction="cerrar-pausa" data-pid="${escapeHtml(p.id)}">Cerrar seguimiento</button>
                    </div>
                ` : ""}
            </article>
        `;
    }).join("");
}

function renderHistResults() {
    const out = document.getElementById("histResultsList");
    if (!out || !state.histOpen) return;
    const fromInt = state.histQuery.fromISO ? parseDMYInt(state.histQuery.fromISO) : 0;
    const toInt = state.histQuery.toISO ? parseDMYInt(state.histQuery.toISO) : 0;
    const q = normalizeText(state.histQuery.text);

    if (!fromInt && !toInt && !q) {
        out.innerHTML = `<div style="font-size:0.78rem; color:var(--ink-muted);">Elige una fecha o escribe un folio/placa para consultar historial pasado.</div>`;
        return;
    }

    const now = new Date();
    const combined = [
        ...getMergedEntries().map((e) => e.cita),
        ...Object.values(state.kpiTaller || {}).filter((v) => v && typeof v === "object")
    ].filter((c) => esCitaVisibleParaTaller(c, now, "jefe"));

    const matches = combined.filter((c) => {
        const recInt = parseDMYInt(c.Fecha || c.fecha || c.ts_termino || c.ts_asignacion);
        if ((fromInt || toInt) && !recInt) return false;
        if (fromInt && recInt < fromInt) return false;
        if (toInt && recInt > toInt) return false;
        if (q) {
            const hay = normalizeText([c.Folio, c.Placas, c.Cliente, c.Vehiculo, c.tecnico, c.Servicio].join(" "));
            if (!hay.includes(q)) return false;
        }
        return true;
    }).slice(0, 30);

    out.innerHTML = matches.length
        ? matches.map((c) => `
            <div class="meta-box">
                <strong>${escapeHtml(c.Vehiculo || "Unidad")} · ${escapeHtml(c.Placas || "S/P")}</strong>
                <span>Folio ${escapeHtml(c.Folio || "-")} · ${escapeHtml(c.Fecha || "-")} · Téc: ${escapeHtml(techLabel(c.tecnico))} · Estado: ${escapeHtml(c.estado_taller || "Registrado")}</span>
            </div>
        `).join("")
        : `<div style="font-size:0.78rem; color:var(--ink-muted);">Sin resultados en ese rango de fechas.</div>`;
}

function renderAll() {
    if (!state.authed) return;
    document.getElementById("headerFechaHoy").textContent = `Hoy · ${todayDMY()}`;
    renderTallerView();
    renderPausasView();
    renderHistResults();
}

function openAssignModal(key) {
    const entry = getTrabajoByKey(key);
    if (!entry) return;
    state.assignKey = key;
    const { cita } = entry;
    document.getElementById("assignVehInfo").textContent = `${cita.Vehiculo || "Unidad"} · ${cita.Placas || "S/P"} · Folio ${cita.Folio || key}`;
    document.getElementById("assignTech").value = cita.tecnico || "";
    document.getElementById("assignCat").value = cita.categoria || (cita.es_adicional ? "Reparacion" : "");
    document.getElementById("assignNotes").value = cita.lineas_extra || cita.adicional_notas || "";

    const prevSet = new Set(Array.isArray(cita.adicionales?.lista) ? cita.adicionales.lista : []);
    document.getElementById("assignAdicChips").innerHTML = state.catalogoAdicionales.map((a) => `
        <label class="chip-check ${prevSet.has(a) ? "activo" : ""}">
            <input type="checkbox" value="${escapeHtml(a)}" ${prevSet.has(a) ? "checked" : ""}>
            <span>${escapeHtml(a)}</span>
        </label>
    `).join("");

    document.getElementById("assignSheetBackdrop").classList.remove("oculto");
}

async function handleSaveAssign(e) {
    e.preventDefault();
    const entry = getTrabajoByKey(state.assignKey);
    if (!entry) return;
    const tecnico = document.getElementById("assignTech").value;
    const categoria = document.getElementById("assignCat").value;
    const notas = document.getElementById("assignNotes").value.trim();
    if (!tecnico || !categoria) {
        showToast("Selecciona técnico y categoría.", "err");
        return;
    }
    const adicList = Array.from(document.querySelectorAll("#assignAdicChips input:checked")).map((i) => i.value);
    const ahora = Date.now();
    const hora = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    const base = `${entry.nodo}/${entry.key}`;
    const updates = {
        [`${base}/tecnico`]: tecnico,
        [`${base}/categoria`]: categoria,
        [`${base}/lineas_extra`]: notas,
        [`${base}/estado_taller`]: "asignado",
        [`${base}/hora_asignacion`]: hora,
        [`${base}/ts_asignacion`]: ahora,
        [`${base}/adicionales`]: {
            lista: adicList,
            diagnostico_adicional: entry.cita.adicionales?.diagnostico_adicional || ""
        }
    };
    if (entry.cita.adicional_mes && entry.cita.adicional_id) {
        updates[`adicionales_vendidos/${entry.cita.adicional_mes}/${entry.cita.adicional_id}/estado_taller`] = "asignado";
    }
    await rtdb.updatePaths(updates);
    document.getElementById("assignSheetBackdrop").classList.add("oculto");
    state.assignKey = null;
    showToast(`Asignado a ${techLabel(tecnico)}`, "ok");
    await state.poller?.refreshNow({ force: true });
}

async function handlePauseAction(action, pid) {
    const p = state.pausas?.[pid];
    if (!p) return;
    const ahora = Date.now();
    const horaNow = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
    const originNode = p.nodoOrigen === "trabajos_adicionales_taller" ? "trabajos_adicionales_taller" : "citas_diarias";
    const originKey = p.trabajoKey || p.folio;

    if (action === "reprogramar-hoy") {
        const nuevoHorario = (document.querySelector(`[data-pausa-hora="${pid}"]`)?.value || "").trim();
        if (!nuevoHorario) {
            showToast("Indica el nuevo horario para hoy.", "err");
            return;
        }
        const updates = {
            [`pausas_taller_reprogramacion/${pid}/estado`]: "reprogramado_hoy",
            [`pausas_taller_reprogramacion/${pid}/nuevoHorarioHoy`]: nuevoHorario,
            [`pausas_taller_reprogramacion/${pid}/actualizadoTs`]: ahora
        };
        if (originKey) {
            updates[`${originNode}/${originKey}/nuevo_horario_taller`] = nuevoHorario;
            updates[`${originNode}/${originKey}/pausa_estado`] = "reprogramado_hoy";
        }
        await rtdb.updatePaths(updates);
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
        showToast(`Horario reprogramado hoy ${nuevoHorario}`, "ok");
        await state.poller?.refreshNow({ force: true });
        return;
    }

    if (action === "alertar-citas") {
        if (!canAlertCitasFromPause(p)) {
            showToast("Solo se puede alertar a Citas cuando requiere más tiempo de diagnóstico.", "err");
            return;
        }
        const fechaSol = (document.querySelector(`[data-pausa-fecha="${pid}"]`)?.value || "").trim() || nextDayDMY();
        const updates = {
            [`pausas_taller_reprogramacion/${pid}/estado`]: "solicitado_a_citas",
            [`pausas_taller_reprogramacion/${pid}/fechaSolicitada`]: fechaSol,
            [`pausas_taller_reprogramacion/${pid}/actualizadoTs`]: ahora
        };
        if (originKey) {
            updates[`${originNode}/${originKey}/pausa_estado`] = "solicitado_a_citas";
        }
        await rtdb.updatePaths(updates);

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
        showToast(`Alerta enviada a Citas para ${fechaSol}`, "ok");
        await state.poller?.refreshNow({ force: true });
        return;
    }

    if (action === "cerrar-pausa") {
        await rtdb.updatePaths({
            [`pausas_taller_reprogramacion/${pid}/estado`]: "cerrado",
            [`pausas_taller_reprogramacion/${pid}/actualizadoTs`]: ahora
        });
        showToast("Seguimiento cerrado.", "ok");
        await state.poller?.refreshNow({ force: true });
    }
}

function switchView(view) {
    state.activeView = view;
    document.querySelectorAll(".m-view").forEach((v) => v.classList.remove("activa"));
    document.getElementById(`view-${view}`)?.classList.add("activa");
    document.querySelectorAll("[data-nav]").forEach((b) => b.classList.toggle("activa", b.dataset.nav === view));
}

function startSession(isSuperAdmin = false) {
    state.authed = true;
    state.isSuperAdmin = Boolean(isSuperAdmin);
    try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ rolId: "taller:jefe", isSuperAdmin: state.isSuperAdmin }));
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

    if (!state.tasksPanel) {
        state.tasksPanel = mountTeamTasksPanel(document.getElementById("tareasContainer"), {
            db,
            rtdbApi,
            rolId: "taller:jefe",
            isSupervisor: false,
            pollIntervalMs: 90000
        });
    }
    if (!state.gaeseonPanel) {
        state.gaeseonPanel = mountIdeaGaeseonPanel(document.getElementById("gaeseonContainer"), {
            db,
            rtdbApi,
            rolId: "taller:jefe",
            isGerencia: false,
            defaultArea: "Taller",
            defaultNombre: "Encargado de Taller",
            pollIntervalMs: 90000
        });
    }
    renderAll();
}

function logout() {
    state.authed = false;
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
    const dots = document.querySelectorAll("#pinDots span");
    dots.forEach((d, idx) => d.classList.toggle("filled", idx < state.pinBuffer.length));
}

function handlePinDigit(digit) {
    if (state.pinBuffer.length >= 4) return;
    state.pinBuffer += digit;
    updatePinDots();
    document.getElementById("pinError").textContent = "";
    if (state.pinBuffer.length === 4) {
        if (PINS_VALIDOS.has(state.pinBuffer)) {
            const isSup = state.pinBuffer === "2099";
            state.pinBuffer = "";
            updatePinDots();
            startSession(isSup);
        } else {
            document.getElementById("pinError").textContent = "PIN incorrecto. Intenta nuevamente.";
            const dotsEl = document.getElementById("pinDots");
            dotsEl.classList.add("shake");
            setTimeout(() => dotsEl.classList.remove("shake"), 360);
            state.pinBuffer = "";
            updatePinDots();
        }
    }
}

function bindEvents() {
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

    document.getElementById("tallerTrayTabs")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-tray]");
        if (!btn) return;
        state.trayFilter = btn.dataset.tray;
        document.querySelectorAll("[data-tray]").forEach((b) => b.classList.toggle("activa", b === btn));
        renderTallerView();
    });

    document.querySelectorAll("[data-groupby]").forEach((btn) => {
        btn.addEventListener("click", () => {
            state.groupBy = btn.dataset.groupby;
            document.querySelectorAll("[data-groupby]").forEach((b) => b.classList.toggle("activa", b === btn));
            renderTallerView();
        });
    });

    document.getElementById("pausasFilterTabs")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-pfilter]");
        if (!btn) return;
        state.pausaFilter = btn.dataset.pfilter;
        document.querySelectorAll("[data-pfilter]").forEach((b) => b.classList.toggle("activa", b === btn));
        renderPausasView();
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

    document.getElementById("tallerContent")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action='open-assign']");
        if (btn) openAssignModal(btn.dataset.key);
    });

    document.getElementById("pausasList")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-paction]");
        if (btn && !btn.disabled) {
            handlePauseAction(btn.dataset.paction, btn.dataset.pid);
        }
    });

    document.getElementById("assignForm")?.addEventListener("submit", handleSaveAssign);
    document.getElementById("btnCloseAssign")?.addEventListener("click", () => document.getElementById("assignSheetBackdrop").classList.add("oculto"));
    document.getElementById("btnCancelAssign")?.addEventListener("click", () => document.getElementById("assignSheetBackdrop").classList.add("oculto"));
    document.getElementById("assignAdicChips")?.addEventListener("change", (e) => {
        const chk = e.target.closest("input[type='checkbox']");
        if (chk) chk.closest(".chip-check")?.classList.toggle("activo", chk.checked);
    });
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
            if (parsed?.rolId === "taller:jefe") {
                startSession(Boolean(parsed.isSuperAdmin));
            }
        }
    } catch { /* noop */ }
}

init();

if (typeof window !== "undefined") {
    window.__ENCARGADO_TEST_HOOKS__ = {
        getState: () => state,
        refreshNow: () => state.poller?.refreshNow({ force: true }),
        renderAll
    };
}
