// Hyundai Coatza · App Móvil Siniestros / HyP (A)
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import {
    getDatabase,
    ref,
    get,
    update
} from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";
import {
    escapeHtml,
    normalizeText,
    todayDMY,
    parseDMYInt,
    isTodayOrFutureDMY,
    createPeriodicPoller,
    createRtdbClient,
    fetchSharedExcelIfChanged
} from "../JS/shared/firebase_sync.js";
import {
    STATUS_FILTER_CHIPS,
    validarUsuarioOrdenesApp,
    extraerCamposOrden,
    matchOrdenWithCita,
    filterOrdenesMovil,
    buildOrdenNoteUpdatePayload
} from "../JS/shared/ordenes_movil_core.js";
import { mountTeamTasksPanel } from "../JS/shared/team_tasks.js";
import { mountIdeaGaeseonPanel } from "../JS/shared/idea_gaeseon.js";

const APP_TYPE = "siniestros";
const SESSION_KEY = "hyundai_movil_siniestros_session_v1";
const EXCEL_CACHE_KEY = "hyundai_movil_siniestros_excel_v1";

const CONFIG_ORDENES = {
    apiKey: "AIzaSyCNnyVRFkdclX8SFTbilAmC05cXy63Me64",
    authDomain: "tablero-servicio-hyundai.firebaseapp.com",
    databaseURL: "https://tablero-servicio-hyundai-default-rtdb.firebaseio.com",
    projectId: "tablero-servicio-hyundai",
    storageBucket: "tablero-servicio-hyundai.firebasestorage.app",
    messagingSenderId: "455631253850",
    appId: "1:455631253850:web:f9385b23ebb6c333a14363"
};

const CONFIG_PYTHON = {
    apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
    authDomain: "tablero-pruebas.firebaseapp.com",
    databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
    projectId: "tablero-pruebas",
    storageBucket: "tablero-pruebas.firebasestorage.app",
    messagingSenderId: "900913447132",
    appId: "1:900913447132:web:fd3b5cc73af4263d69b419"
};

const appOrdenes = getApps().find((a) => a.name === "AppOrdenesSiniestrosMovil")
    || initializeApp(CONFIG_ORDENES, "AppOrdenesSiniestrosMovil");
const dbOrdenes = getDatabase(appOrdenes);

const appPython = getApps().find((a) => a.name === "AppPythonSiniestrosMovil")
    || initializeApp(CONFIG_PYTHON, "AppPythonSiniestrosMovil");
const dbPython = getDatabase(appPython);

const rtdbApi = { ref, get, update };
const ordenesClient = createRtdbClient(dbOrdenes, rtdbApi);
const pythonClient = createRtdbClient(dbPython, rtdbApi);

const state = {
    perfil: null,
    vista: "ordenes",
    statusChip: "todas",
    searchText: "",
    histActive: false,
    histFromISO: "",
    histToISO: "",
    histQuery: "",
    excelToken: null,
    excelFecha: "",
    excelRows: [],
    notas: {},
    citasHoy: [],
    kpiHistorialCache: null,
    detalleOrdenId: "",
    poller: null,
    tasksPanel: null,
    gaeseonPanel: null,
    deferredInstallPrompt: null
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
    const el = $("appToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("visible");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("visible"), 2600);
}

function parseDatosJson(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === "string") {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) return parsed;
            if (parsed && typeof parsed === "object") return Object.values(parsed);
        } catch {
            return [];
        }
        return [];
    }
    if (typeof raw === "object") return Object.values(raw);
    return [];
}

function hydrateExcelCache() {
    try {
        const raw = localStorage.getItem(EXCEL_CACHE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.rows) {
            state.excelToken = parsed.token || null;
            state.excelFecha = parsed.fecha || "";
            state.excelRows = parseDatosJson(parsed.rows);
        }
    } catch { /* noop */ }
}

function saveExcelCache(token, fecha, rows) {
    try {
        localStorage.setItem(EXCEL_CACHE_KEY, JSON.stringify({
            token,
            fecha,
            rows: Array.isArray(rows) ? rows : []
        }));
    } catch { /* quota exceeded */ }
}

async function resolveUsuarioOrdenes(claveRaw) {
    const limpia = String(claveRaw || "").trim();
    if (!limpia) return null;
    const usuarios = await ordenesClient.getVal("usuarios", {}) || {};
    let usuarioObj = null;

    if (usuarios[limpia]) {
        usuarioObj = { claveReal: limpia, ...usuarios[limpia] };
    } else {
        const up = limpia.toUpperCase();
        for (const [k, v] of Object.entries(usuarios)) {
            if (v && String(k).trim().toUpperCase() === up) {
                usuarioObj = { claveReal: k, ...v };
                break;
            }
        }
    }

    if (!usuarioObj) {
        const up = limpia.toUpperCase();
        if (up === "2099") {
            usuarioObj = { claveReal: "2099", nombre: "Super Administrador", rol: "Super Admin", esSuperAdmin: true };
        } else if (up === "0520") {
            usuarioObj = { claveReal: "0520", nombre: "Gerencia", rol: "Administrador", esAdmin: true };
        }
    }
    return usuarioObj;
}

async function registrarAcceso(claveReal) {
    if (!claveReal || claveReal === "2099" || claveReal === "0520") return;
    try {
        const nowStr = new Date().toLocaleString("es-MX", {
            day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
        });
        await ordenesClient.updatePaths({
            [`usuarios/${claveReal}/ultimo_acceso`]: nowStr,
            [`usuarios/${claveReal}/timestamp_acceso`]: Date.now()
        });
    } catch { /* noop */ }
}

function getSemaforoInfo(o) {
    if (normalizeText(o.comentario) === "BO") return { cls: "bo", label: "BO" };
    if (o.dias >= 30) return { cls: "rojo", label: `${o.dias}d` };
    if (o.dias >= 15) return { cls: "amarillo", label: `${o.dias}d` };
    return { cls: "verde", label: `${o.dias}d` };
}

function getStatusBadgeClass(est) {
    if (est === "En Pedido") return "pedido";
    if (est === "Llegó Incompleto") return "incompleto";
    if (est === "Pieza Llegó") return "llego";
    if (est === "Citada") return "citada";
    if (est === "Entregada" || est === "Unidad Llegó") return "entregada";
    return "";
}

function filterCitasDefaultHoyAbiertas(rawCitas) {
    const hoy = todayDMY();
    const list = rawCitas && typeof rawCitas === "object" ? Object.values(rawCitas) : [];
    return list.filter((c) => {
        if (!c || typeof c !== "object") return false;
        const est = String(c.estado_taller || "").toLowerCase();
        if (c.Fecha === hoy || isTodayOrFutureDMY(c.Fecha)) return true;
        return est !== "terminado" && est !== "archivado";
    });
}

function getOrdenesExtraidas() {
    const out = [];
    for (const row of state.excelRows) {
        const ord = String(row?.Orden || row?.orden || "").trim().toUpperCase();
        if (!ord || ord.charAt(0) !== "A") continue;
        const nota = state.notas?.[ord] || {};
        const citaMatch = matchOrdenWithCita(row, state.citasHoy);
        out.push(extraerCamposOrden(row, nota, citaMatch));
    }
    return out;
}

function matchesHistoricalRange(o) {
    if (!state.histActive) return true;
    const fromInt = state.histFromISO ? parseDMYInt(state.histFromISO) : 0;
    const toInt = state.histToISO ? parseDMYInt(state.histToISO) : 0;
    if (state.histQuery) {
        const hay = normalizeText([
            o.orden, o.cliente, o.vehiculo, o.placas, o.vin,
            o.folioGarantiaOrAseguradora, o.asesor, o.tecnico, o.observaciones, o.comentario
        ].join(" "));
        if (!hay.includes(normalizeText(state.histQuery))) return false;
    }
    if (!fromInt && !toInt) return true;
    const dProm = parseDMYInt(o.fechaPromesa);
    const dMod = parseDMYInt(o.fechaMod);
    const recInt = dProm || dMod;
    if (!recInt) return false;
    if (fromInt && recInt < fromInt) return false;
    if (toInt && recInt > toInt) return false;
    return true;
}

function renderChips() {
    const wrap = $("statusChipsWrap");
    if (!wrap) return;
    const chips = STATUS_FILTER_CHIPS.filter((c) => c.id !== "por_cancelar");
    wrap.innerHTML = chips.map((c) => `
        <button type="button" class="filter-chip ${state.statusChip === c.id ? "activo" : ""}" data-chip="${escapeHtml(c.id)}">
            ${escapeHtml(c.label)}
        </button>
    `).join("");
}

function renderOrdenes() {
    const todasA = getOrdenesExtraidas().filter((o) => !o.esPorCancelar);
    $("kpiTotalOrdenes").textContent = String(todasA.length);
    $("kpiEnPedido").textContent = String(todasA.filter((o) => o.estatusPieza === "En Pedido").length);
    $("kpiIncompleto").textContent = String(todasA.filter((o) => o.estatusPieza === "Llegó Incompleto").length);
    $("kpiCriticas").textContent = String(todasA.filter((o) => o.dias >= 30).length);
    $("excelFechaTxt").textContent = `Excel: ${state.excelFecha || "—"}`;

    let visibles = filterOrdenesMovil(todasA, {
        appType: APP_TYPE,
        statusChip: state.statusChip,
        searchText: state.searchText
    });

    if (state.histActive) {
        visibles = visibles.filter(matchesHistoricalRange);
    }

    const listEl = $("ordenesLista");
    if (!listEl) return;

    let html = visibles.map((o) => {
        const sem = getSemaforoInfo(o);
        const stCls = getStatusBadgeClass(o.estatusPieza);
        return `
            <button type="button" class="orden-card sem-${sem.cls}" data-orden="${escapeHtml(o.orden)}">
                <div class="oc-top">
                    <div class="oc-id-wrap">
                        <span class="oc-num">${escapeHtml(o.orden)}</span>
                        <span class="oc-sec-pill">Siniestro (A)</span>
                    </div>
                    <span class="oc-dias-pill ${sem.cls}">${escapeHtml(sem.label)}</span>
                </div>
                <div class="oc-cliente">${escapeHtml(o.cliente || "Sin nombre")}</div>
                <div class="oc-vehiculo">${escapeHtml(o.vehiculo)}${o.vin ? ` · VIN ${escapeHtml(o.vin)}` : ""}</div>
                <div class="oc-highlight">Aseguradora: ${escapeHtml(o.folioGarantiaOrAseguradora || "Por asignar")}</div>
                <div class="oc-status-row">
                    <span class="st-pill ${stCls}">${escapeHtml(o.estatusPieza || "Sin estatus")}</span>
                    ${o.comentario ? `<span class="oc-seg-txt">Seguimiento: ${escapeHtml(o.comentario)}</span>` : ""}
                </div>
                <div class="oc-meta-grid">
                    <span><strong>Asesor:</strong> ${escapeHtml(o.asesor || "—")}</span>
                    <span><strong>Técnico:</strong> ${escapeHtml(o.tecnico || "—")}</span>
                    <span><strong>Promesa:</strong> ${escapeHtml(o.fechaPromesa || "—")}</span>
                    <span><strong>Actualizó:</strong> ${escapeHtml(o.fechaMod || "—")}</span>
                </div>
                ${o.observaciones ? `<div class="oc-obs"><strong>Nota:</strong> ${escapeHtml(o.observaciones)}</div>` : ""}
            </button>
        `;
    }).join("");

    if (state.histActive && Array.isArray(state.kpiHistorialCache)) {
        const fromInt = state.histFromISO ? parseDMYInt(state.histFromISO) : 0;
        const toInt = state.histToISO ? parseDMYInt(state.histToISO) : 0;
        const qNorm = normalizeText(state.histQuery);
        const histMatches = state.kpiHistorialCache.filter((h) => {
            if (!h || typeof h !== "object") return false;
            const hay = normalizeText(`${h.Folio || ""} ${h.Cliente || ""} ${h.Vehiculo || ""} ${h.Placas || ""} ${h.categoria || ""} ${h.tecnico || ""}`);
            const esSin = hay.includes("SINIESTR") || hay.includes("HYP") || String(h.Folio || "").toUpperCase().startsWith("A");
            if (!esSin) return false;
            if (qNorm && !hay.includes(qNorm)) return false;
            if (fromInt || toInt) {
                const fInt = parseDMYInt(h.Fecha);
                if (!fInt) return false;
                if (fromInt && fInt < fromInt) return false;
                if (toInt && fInt > toInt) return false;
            }
            return true;
        }).slice(0, 40);

        if (histMatches.length) {
            html += `<div class="hist-section-title">Historial de Taller · Siniestros (${histMatches.length})</div>`;
            html += histMatches.map((h) => `
                <div class="orden-card">
                    <div class="oc-top">
                        <span class="oc-num">Folio ${escapeHtml(h.Folio || "—")}</span>
                        <span class="oc-dias-pill verde">${escapeHtml(h.Fecha || "—")}</span>
                    </div>
                    <div class="oc-cliente">${escapeHtml(h.Cliente || "Sin cliente")}</div>
                    <div class="oc-vehiculo">${escapeHtml(h.Vehiculo || "")} ${h.Placas ? `· ${escapeHtml(h.Placas)}` : ""}</div>
                    <div class="oc-meta-grid">
                        <span><strong>Asesor:</strong> ${escapeHtml(h.Asesor || "—")}</span>
                        <span><strong>Técnico:</strong> ${escapeHtml(h.tecnico || "—")}</span>
                    </div>
                </div>
            `).join("");
        }
    }

    if (!html) {
        html = `<div class="empty-state">No hay órdenes de Siniestros con el filtro seleccionado.</div>`;
    }
    listEl.innerHTML = html;
}

function openDetalleOrden(ordenId) {
    const o = getOrdenesExtraidas().find((x) => x.orden === ordenId);
    if (!o) return;
    state.detalleOrdenId = o.orden;
    $("detailTitle").textContent = `Orden ${o.orden}`;
    $("detailSub").textContent = `${o.cliente || "Cliente"} · Siniestros / HyP (A)`;

    const enPedido = o.estatusPieza === "En Pedido";
    const body = $("detailBody");
    body.innerHTML = `
        <div class="detail-grid">
            <div class="detail-kv"><small>Vehículo</small><span>${escapeHtml(o.vehiculo)}</span></div>
            <div class="detail-kv"><small>VIN</small><span>${escapeHtml(o.vin || "—")}</span></div>
            <div class="detail-kv"><small>Asesor</small><span>${escapeHtml(o.asesor || "—")}</span></div>
            <div class="detail-kv"><small>Técnico</small><span>${escapeHtml(o.tecnico || "—")}</span></div>
            <div class="detail-kv"><small>Fecha promesa</small><span>${escapeHtml(o.fechaPromesa || "—")}</span></div>
            <div class="detail-kv"><small>Antigüedad</small><span>${o.dias} día(s)</span></div>
            <div class="detail-kv"><small>Estatus pieza</small><span>${escapeHtml(o.estatusPieza || "Sin estatus")}</span></div>
            <div class="detail-kv"><small>Última mod.</small><span>${escapeHtml(o.fechaMod || "—")}</span></div>
        </div>

        <div>
            <span class="field-lbl">Seguimiento (Administrador) <span class="readonly-tag">Solo lectura</span></span>
            <div class="readonly-box">${escapeHtml(o.comentario || "Sin seguimiento del Administrador")}</div>
        </div>

        <div>
            <label class="field-lbl" for="detAseguradoraInput">Aseguradora</label>
            <input type="text" id="detAseguradoraInput" class="a-input" value="${escapeHtml(o.folioGarantiaOrAseguradora)}" placeholder="Nombre de la aseguradora...">
        </div>

        <div>
            <label class="field-lbl" for="detObsInput">Observaciones de Siniestros</label>
            <textarea id="detObsInput" class="a-textarea" placeholder="Escribe observaciones o avances de valuación/reparación...">${escapeHtml(o.observaciones)}</textarea>
        </div>

        <div class="detail-actions">
            <button type="button" id="btnToggleEnPedido" class="${enPedido ? "btn-secondary" : "btn-warn"}">
                ${enPedido ? "Quitar estatus 'En Pedido'" : "Marcar refacción 'En Pedido'"}
            </button>
            <button type="button" id="btnGuardarOrden" class="btn-primary">Guardar observaciones</button>
        </div>
    `;

    $("detailSheetBackdrop").classList.remove("oculto");

    $("btnGuardarOrden")?.addEventListener("click", () => guardarCambiosOrden(o, o.estatusPieza === "En Pedido" ? "En Pedido" : ""));
    $("btnToggleEnPedido")?.addEventListener("click", () => {
        const nuevoEst = enPedido ? "" : "En Pedido";
        guardarCambiosOrden(o, nuevoEst);
    });
}

async function guardarCambiosOrden(o, estatusPieza) {
    const btnSave = $("btnGuardarOrden");
    const btnPed = $("btnToggleEnPedido");
    if (btnSave) btnSave.disabled = true;
    if (btnPed) btnPed.disabled = true;

    try {
        const obsVal = $("detObsInput")?.value ?? o.observaciones;
        const asegVal = $("detAseguradoraInput")?.value ?? o.folioGarantiaOrAseguradora;
        const updates = buildOrdenNoteUpdatePayload({
            orden: o.orden,
            appType: APP_TYPE,
            observaciones: obsVal,
            estatus_pieza: (estatusPieza === "En Pedido" || o.estatusPieza === "En Pedido") ? estatusPieza : undefined,
            aseguradora: asegVal,
            actorNombre: state.perfil?.nombre || "Siniestros"
        });
        if (estatusPieza === "En Pedido") {
            const ahora = updates[`notas/${o.orden}/fecha`];
            updates[`notas/${o.orden}/fecha_pedido`] = ahora;
            updates[`notas/${o.orden}/pedido_por`] = state.perfil?.nombre || "Siniestros";
            updates[`ordenes_citadas_activas/${o.orden}`] = null;
        }
        await ordenesClient.updatePaths(updates);

        if (!state.notas[o.orden]) state.notas[o.orden] = {};
        state.notas[o.orden].observaciones = String(obsVal || "").trim();
        state.notas[o.orden].aseguradora = String(asegVal || "").trim();
        if (updates[`notas/${o.orden}/estatus_pieza`] !== undefined) {
            state.notas[o.orden].estatus_pieza = updates[`notas/${o.orden}/estatus_pieza`];
        }
        state.notas[o.orden].fecha = updates[`notas/${o.orden}/fecha`];
        state.notas[o.orden].modificado_por = updates[`notas/${o.orden}/modificado_por`];

        $("detailSheetBackdrop").classList.add("oculto");
        renderOrdenes();
        showToast(estatusPieza === "En Pedido" ? `Orden ${o.orden} marcada En Pedido` : `Orden ${o.orden} actualizada`);
    } catch (err) {
        showToast(err?.message || "Error al guardar cambios");
    } finally {
        if (btnSave) btnSave.disabled = false;
        if (btnPed) btnPed.disabled = false;
    }
}

async function syncOrdenesData() {
    const btnRefresh = $("btnActualizarAhora");
    if (btnRefresh) btnRefresh.disabled = true;

    try {
        const [excelRes, notasVal, citasVal] = await Promise.all([
            fetchSharedExcelIfChanged(dbOrdenes, {
                metaPath: "excel_meta",
                dataPath: "excel_compartido",
                lastToken: state.excelToken,
                rtdbApi
            }),
            ordenesClient.getVal("notas", {}),
            pythonClient.getVal("citas_diarias", {})
        ]);

        if (excelRes.changed && excelRes.data) {
            state.excelToken = excelRes.token;
            state.excelFecha = excelRes.data.fecha_subida || excelRes.meta?.fecha_subida || "";
            state.excelRows = parseDatosJson(excelRes.data.datos_json);
            saveExcelCache(state.excelToken, state.excelFecha, state.excelRows);
        } else if (excelRes.meta?.fecha_subida) {
            state.excelFecha = excelRes.meta.fecha_subida;
        }

        state.notas = notasVal || {};
        state.citasHoy = filterCitasDefaultHoyAbiertas(citasVal);
        renderOrdenes();
    } catch (err) {
        console.warn("Error sincronizando Siniestros:", err);
        showToast("Error de conexión al actualizar");
    } finally {
        if (btnRefresh) btnRefresh.disabled = false;
    }
}

function setVista(vista) {
    state.vista = vista;
    document.querySelectorAll(".a-view").forEach((el) => el.classList.remove("activa"));
    const target = $(`view-${vista}`);
    if (target) target.classList.add("activa");

    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.classList.toggle("activa", btn.dataset.nav === vista);
    });

    const titles = {
        ordenes: "Siniestros · Órdenes",
        tareas: "Mis Tareas",
        gaeseon: "Idea Gaeseon"
    };
    $("headerTitle").textContent = titles[vista] || "Siniestros";
}

function startAppShell(perfil) {
    state.perfil = perfil;
    $("authGate").classList.add("oculto");
    $("appShell").classList.remove("oculto");
    $("headerUserSub").textContent = `${perfil.nombre} · ${perfil.rol}`;
    $("perfilSheetNombre").textContent = perfil.nombre;
    $("perfilSheetRol").textContent = `${perfil.rol} · Siniestros (A)`;

    hydrateExcelCache();
    renderChips();
    renderOrdenes();

    if (state.poller) state.poller.stop();
    state.poller = createPeriodicPoller({
        intervalMs: 90000,
        onTick: syncOrdenesData,
        onStateChange: (st) => {
            const el = $("syncStatusTxt");
            if (el) el.textContent = st.lastUpdatedText;
        }
    });
    state.poller.start();

    if (state.tasksPanel) state.tasksPanel.destroy();
    state.tasksPanel = mountTeamTasksPanel($("teamTasksMount"), {
        db: dbPython,
        rtdbApi,
        rolId: "siniestros:area",
        isSupervisor: false,
        onTasksLoaded: (tasks) => {
            const pendientes = tasks.filter((t) =>
                t.estado !== "aprobada"
                && (t.liderId === "siniestros:area" || (Array.isArray(t.ayudantes) && t.ayudantes.some((a) => a.id === "siniestros:area")))
            ).length;
            const badge = $("navTareasBadge");
            if (badge) {
                badge.textContent = String(pendientes);
                badge.classList.toggle("oculto", pendientes === 0);
            }
        }
    });

    if (state.gaeseonPanel) state.gaeseonPanel.destroy();
    state.gaeseonPanel = mountIdeaGaeseonPanel($("ideaGaeseonMount"), {
        db: dbPython,
        rtdbApi,
        rolId: "siniestros:area",
        isGerencia: false,
        defaultArea: "Siniestros",
        defaultNombre: perfil.nombre || ""
    });
}

function bindEvents() {
    $("authForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const claveRaw = $("authClaveInput")?.value?.trim() || "";
        const errEl = $("authError");
        const submitBtn = $("authSubmitBtn");
        if (!claveRaw) return;

        errEl.textContent = "";
        submitBtn.disabled = true;
        submitBtn.textContent = "Validando...";

        try {
            const usuarioObj = await resolveUsuarioOrdenes(claveRaw);
            const res = validarUsuarioOrdenesApp(usuarioObj, APP_TYPE);
            if (!res.valid) {
                errEl.textContent = res.reason;
                return;
            }
            await registrarAcceso(usuarioObj.claveReal);
            localStorage.setItem(SESSION_KEY, JSON.stringify({ clave: usuarioObj.claveReal }));
            startAppShell(res.perfil);
        } catch (err) {
            errEl.textContent = "Error de conexión al validar la clave.";
            console.error(err);
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Entrar a Siniestros";
        }
    });

    $("btnActualizarAhora")?.addEventListener("click", () => {
        state.poller?.refreshNow({ force: true });
        if (state.vista === "tareas") state.tasksPanel?.refresh();
        if (state.vista === "gaeseon") state.gaeseonPanel?.refresh();
    });

    $("ordenesBuscar")?.addEventListener("input", (e) => {
        state.searchText = e.target.value || "";
        $("btnBuscarClear").classList.toggle("oculto", !state.searchText);
        renderOrdenes();
    });

    $("btnBuscarClear")?.addEventListener("click", () => {
        $("ordenesBuscar").value = "";
        state.searchText = "";
        $("btnBuscarClear").classList.add("oculto");
        renderOrdenes();
    });

    $("statusChipsWrap")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-chip]");
        if (!btn) return;
        state.statusChip = btn.dataset.chip;
        renderChips();
        renderOrdenes();
    });

    $("ordenesLista")?.addEventListener("click", (e) => {
        const card = e.target.closest("[data-orden]");
        if (!card) return;
        openDetalleOrden(card.dataset.orden);
    });

    $("btnToggleHistSearch")?.addEventListener("click", () => {
        const panel = $("histSearchPanel");
        const isHidden = panel.classList.toggle("oculto");
        $("btnToggleHistSearch").classList.toggle("activo", !isHidden);
    });

    $("btnHistApply")?.addEventListener("click", async () => {
        state.histFromISO = $("histFromInput")?.value || "";
        state.histToISO = $("histToInput")?.value || "";
        state.histQuery = $("histQueryInput")?.value || "";
        state.histActive = Boolean(state.histFromISO || state.histToISO || state.histQuery);
        if (state.histActive && !state.kpiHistorialCache) {
            const rawKpi = await pythonClient.getVal("kpi_taller", {});
            state.kpiHistorialCache = rawKpi && typeof rawKpi === "object" ? Object.values(rawKpi) : [];
        }
        renderOrdenes();
    });

    $("btnHistClear")?.addEventListener("click", () => {
        $("histFromInput").value = "";
        $("histToInput").value = "";
        $("histQueryInput").value = "";
        state.histFromISO = "";
        state.histToISO = "";
        state.histQuery = "";
        state.histActive = false;
        renderOrdenes();
    });

    document.querySelectorAll(".nav-item").forEach((btn) => {
        btn.addEventListener("click", () => setVista(btn.dataset.nav));
    });

    $("btnCloseDetail")?.addEventListener("click", () => $("detailSheetBackdrop").classList.add("oculto"));
    $("detailSheetBackdrop")?.addEventListener("click", (e) => {
        if (e.target.id === "detailSheetBackdrop") $("detailSheetBackdrop").classList.add("oculto");
    });

    $("btnOpenPerfilSheet")?.addEventListener("click", () => $("perfilSheetBackdrop").classList.remove("oculto"));
    $("btnClosePerfilSheet")?.addEventListener("click", () => $("perfilSheetBackdrop").classList.add("oculto"));
    $("perfilSheetBackdrop")?.addEventListener("click", (e) => {
        if (e.target.id === "perfilSheetBackdrop") $("perfilSheetBackdrop").classList.add("oculto");
    });

    $("btnCerrarSesion")?.addEventListener("click", () => {
        localStorage.removeItem(SESSION_KEY);
        state.poller?.stop();
        state.tasksPanel?.destroy();
        state.gaeseonPanel?.destroy();
        location.reload();
    });

    $("btnOpenInstallPin")?.addEventListener("click", () => $("installSheetBackdrop").classList.remove("oculto"));
    $("btnOpenInstallMenu")?.addEventListener("click", () => {
        $("perfilSheetBackdrop").classList.add("oculto");
        $("installSheetBackdrop").classList.remove("oculto");
    });
    $("btnCloseInstallSheet")?.addEventListener("click", () => $("installSheetBackdrop").classList.add("oculto"));
    $("installSheetBackdrop")?.addEventListener("click", (e) => {
        if (e.target.id === "installSheetBackdrop") $("installSheetBackdrop").classList.add("oculto");
    });

    window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        state.deferredInstallPrompt = e;
        $("btnNativeInstall")?.classList.remove("oculto");
    });
    $("btnNativeInstall")?.addEventListener("click", async () => {
        if (!state.deferredInstallPrompt) return;
        state.deferredInstallPrompt.prompt();
        await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        $("btnNativeInstall")?.classList.add("oculto");
    });
}

async function init() {
    bindEvents();
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
    }

    try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (raw) {
            const saved = JSON.parse(raw);
            if (saved?.clave) {
                const usuarioObj = await resolveUsuarioOrdenes(saved.clave);
                const res = validarUsuarioOrdenesApp(usuarioObj, APP_TYPE);
                if (res.valid) {
                    startAppShell(res.perfil);
                    return;
                }
                localStorage.removeItem(SESSION_KEY);
            }
        }
    } catch { /* ignore */ }
}

init();
