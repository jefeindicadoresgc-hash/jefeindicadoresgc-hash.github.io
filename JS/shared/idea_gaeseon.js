// Shared "Idea Gaeseon" Continuous Improvement module (R7): validation, role visibility, summary, task conversion & R2 polling UI
import {
    escapeHtml,
    normalizeText,
    todayISO,
    parseDMYInt,
    createPeriodicPoller,
    createRtdbClient
} from "./firebase_sync.js";

export const IDEAS_GAESEON_NODE = "ideas_gaeseon";
export const GAESEON_IDENTITY_KEY = "gaeseon_author_identity_v1";

export const IDEA_STATUSES = [
    "Nueva / En revisión",
    "Aprobada para implementar",
    "En implementación",
    "Implementada (validada)",
    "Descartada / Pospuesta"
];

export const IDEA_AREAS = [
    "Taller",
    "Refacciones",
    "Asesores",
    "Citas",
    "Garantías",
    "Siniestros",
    "Administración",
    "Limpieza / Instalaciones",
    "PSFU",
    "CRM",
    "Otro"
];

export const IDEA_BENEFITS = [
    "Ahorro de tiempo",
    "Ahorro de dinero",
    "Orden",
    "Calidad"
];

const SHARED_ACCESS_STATIONS = new Set([
    "refacciones:area",
    "citas:control",
    "psfu:area",
    "crm:area",
    "garantias:area",
    "siniestros:area",
    "admin:ordenes"
]);

const AREA_TO_DEFAULT_LIDER = {
    "TALLER": "taller:jefe",
    "REFACCIONES": "refacciones:area",
    "ASESORES": "asesor:jared",
    "CITAS": "citas:control",
    "GARANTIAS": "garantias:area",
    "SINIESTROS": "siniestros:area",
    "ADMINISTRACION": "admin:ordenes",
    "PSFU": "psfu:area",
    "CRM": "crm:area"
};

export function validateIdeaPayload(payload) {
    const p = payload && typeof payload === "object" ? payload : {};
    const errors = [];

    const autorNombre = String(p.autorNombre || "").trim();
    const autorArea = String(p.autorArea || "").trim();
    const areaAplica = String(p.areaAplica || "").trim() || autorArea;
    const problema = String(p.problema || "").trim();
    const propuesta = String(p.propuesta || "").trim();
    const beneficioEsperado = String(p.beneficioEsperado || "").trim() || IDEA_BENEFITS[0];

    if (!autorNombre) errors.push("El nombre de quien propone es obligatorio (no se permiten ideas anónimas).");
    if (!autorArea) errors.push("El área de quien propone es obligatoria.");
    if (!areaAplica) errors.push("Selecciona el área de la agencia donde aplica la mejora.");
    if (!problema) errors.push("Describe el problema o falla actual observado.");
    if (!propuesta) errors.push("Describe la propuesta de mejora.");
    if (!IDEA_BENEFITS.includes(beneficioEsperado)) errors.push("Selecciona un beneficio esperado válido.");

    return {
        valid: errors.length === 0,
        errors,
        cleaned: {
            autorNombre,
            autorArea,
            areaAplica,
            problema,
            propuesta,
            beneficioEsperado
        }
    };
}

export function buildIdeaPayload(input, { rolId = "", nowMs = Date.now() } = {}) {
    const check = validateIdeaPayload(input);
    if (!check.valid) {
        throw new Error(check.errors[0]);
    }
    return {
        autorNombre: check.cleaned.autorNombre,
        autorArea: check.cleaned.autorArea,
        autorRolId: String(rolId || input?.autorRolId || "").trim(),
        areaAplica: check.cleaned.areaAplica,
        problema: check.cleaned.problema,
        propuesta: check.cleaned.propuesta,
        beneficioEsperado: check.cleaned.beneficioEsperado,
        estado: IDEA_STATUSES[0],
        fechaRevision: "",
        comentariosRevision: "",
        revisadoPor: "",
        tareaConvertidaId: null,
        creadoTs: nowMs,
        actualizadoTs: nowMs
    };
}

export function getGaeseonAuthorIdentity(storage = null) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return null;
    try {
        const raw = store.getItem(GAESEON_IDENTITY_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !String(parsed.nombre || "").trim()) return null;
        return {
            nombre: String(parsed.nombre).trim(),
            area: String(parsed.area || "").trim()
        };
    } catch {
        return null;
    }
}

export function saveGaeseonAuthorIdentity(identity, storage = null) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store || !identity) return false;
    const nombre = String(identity.nombre || "").trim();
    const area = String(identity.area || "").trim();
    if (!nombre) return false;
    try {
        store.setItem(GAESEON_IDENTITY_KEY, JSON.stringify({ nombre, area }));
        return true;
    } catch {
        return false;
    }
}

function toIdeasArray(ideas) {
    if (Array.isArray(ideas)) return ideas.filter(Boolean);
    if (ideas && typeof ideas === "object") {
        return Object.entries(ideas)
            .filter(([, v]) => v && typeof v === "object")
            .map(([id, v]) => ({ ...v, id: v.id || id }));
    }
    return [];
}

export function isIdeaClosedStatus(estado) {
    return estado === "Implementada (validada)" || estado === "Descartada / Pospuesta";
}

export function filterIdeasForRole(ideas, {
    isGerencia = false,
    rolId = "",
    authorIdentity = null,
    includeClosed = true,
    fromISO = "",
    toISO = "",
    text = ""
} = {}) {
    const list = toIdeasArray(ideas);
    const q = normalizeText(text);
    const fromInt = fromISO ? parseDMYInt(fromISO) : 0;
    const toInt = toISO ? parseDMYInt(toISO) : 0;
    const hasSearch = Boolean(q || fromInt || toInt);
    const idNombre = normalizeText(authorIdentity?.nombre || "");
    const idArea = normalizeText(authorIdentity?.area || "");
    const isSharedStation = SHARED_ACCESS_STATIONS.has(rolId);

    return list.filter((idea) => {
        if (!isGerencia) {
            if (isSharedStation) {
                if (!idNombre) return false;
                if (normalizeText(idea.autorNombre) !== idNombre) return false;
                if (idArea && normalizeText(idea.autorArea) !== idArea) return false;
            } else if (idNombre && normalizeText(idea.autorNombre) === idNombre) {
                if (idArea && normalizeText(idea.autorArea) !== idArea) return false;
            } else if (!rolId || idea.autorRolId !== rolId) {
                return false;
            }
        }

        if (!includeClosed && !hasSearch && isIdeaClosedStatus(idea.estado)) {
            return false;
        }

        if (fromInt || toInt) {
            const ideaInt = parseDMYInt(idea.fechaRevision || idea.creadoTs);
            if (!ideaInt) return false;
            if (fromInt && ideaInt < fromInt) return false;
            if (toInt && ideaInt > toInt) return false;
        }

        if (q) {
            const hay = normalizeText([
                idea.autorNombre,
                idea.autorArea,
                idea.areaAplica,
                idea.problema,
                idea.propuesta,
                idea.beneficioEsperado,
                idea.estado,
                idea.comentariosRevision
            ].join(" "));
            if (!hay.includes(q)) return false;
        }

        return true;
    }).sort((a, b) => (b.creadoTs || 0) - (a.creadoTs || 0));
}

export function buildGaeseonSummary(ideas) {
    const list = toIdeasArray(ideas);
    let implementadas = 0;
    let aprobadas = 0;
    let enImplementacion = 0;
    let nuevas = 0;
    let descartadas = 0;

    const areaMap = new Map();
    const personaMap = new Map();

    for (const idea of list) {
        const est = idea.estado || IDEA_STATUSES[0];
        const esImpl = est === "Implementada (validada)";
        if (esImpl) implementadas++;
        else if (est === "Aprobada para implementar") aprobadas++;
        else if (est === "En implementación") enImplementacion++;
        else if (est === "Descartada / Pospuesta") descartadas++;
        else nuevas++;

        const areaKey = String(idea.areaAplica || idea.autorArea || "Otro").trim();
        if (!areaMap.has(areaKey)) areaMap.set(areaKey, { area: areaKey, total: 0, implementadas: 0 });
        const aEntry = areaMap.get(areaKey);
        aEntry.total++;
        if (esImpl) aEntry.implementadas++;

        const personaKey = `${normalizeText(idea.autorNombre)}|${normalizeText(idea.autorArea)}`;
        if (!personaMap.has(personaKey)) {
            personaMap.set(personaKey, {
                nombre: String(idea.autorNombre || "Sin nombre").trim(),
                area: String(idea.autorArea || "").trim(),
                total: 0,
                implementadas: 0
            });
        }
        const pEntry = personaMap.get(personaKey);
        pEntry.total++;
        if (esImpl) pEntry.implementadas++;
    }

    return {
        total: list.length,
        implementadas,
        aprobadas,
        enImplementacion,
        nuevas,
        descartadas,
        porArea: Array.from(areaMap.values()).sort((a, b) => b.total - a.total || a.area.localeCompare(b.area)),
        porPersona: Array.from(personaMap.values()).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre))
    };
}

export function buildTaskPrefillFromIdea(idea, { liderId = "", fechaCompromiso = todayISO() } = {}) {
    if (!idea || typeof idea !== "object") {
        throw new Error("Idea inválida para convertir en tarea.");
    }
    const normArea = normalizeText(idea.areaAplica || idea.autorArea);
    const suggestedLider = liderId || AREA_TO_DEFAULT_LIDER[normArea] || "";
    const shortProp = String(idea.propuesta || "").trim().slice(0, 80);

    return {
        titulo: `Idea Gaeseon (${idea.areaAplica || idea.autorArea || "Mejora"}): ${shortProp}`,
        objetivo: [
            `Propuesta por: ${idea.autorNombre} (${idea.autorArea})`,
            `Problema observado: ${idea.problema}`,
            `Propuesta de mejora: ${idea.propuesta}`,
            `Beneficio esperado: ${idea.beneficioEsperado}`
        ].join("\n"),
        prioridad: "Normal",
        fechaCompromiso,
        liderId: suggestedLider,
        origenIdeaId: idea.id || null
    };
}

function injectGaeseonStyles() {
    if (typeof document === "undefined" || document.getElementById("hyundai-gaeseon-css")) return;
    const style = document.createElement("style");
    style.id = "hyundai-gaeseon-css";
    style.textContent = `
        .ig-wrap { font-family: inherit; color: #1f2937; display: flex; flex-direction: column; gap: 12px; }
        .ig-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
        .ig-h { margin: 0; font-size: 1.05rem; font-weight: 800; color: #0f172a; }
        .ig-sync { font-size: 0.74rem; color: #64748b; }
        .ig-btn-row { display: flex; flex-wrap: wrap; gap: 6px; }
        .ig-btn { border: 1px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 999px; padding: 6px 12px; font-size: 0.78rem; font-weight: 700; cursor: pointer; }
        .ig-btn-primary { background: #002c5f; border-color: #002c5f; color: #fff; }
        .ig-btn-ok { background: #166534; border-color: #166534; color: #fff; }
        .ig-kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 8px; }
        .ig-kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; text-align: center; }
        .ig-kpi-num { font-size: 1.25rem; font-weight: 800; }
        .ig-kpi-lbl { font-size: 0.7rem; font-weight: 700; color: #64748b; text-transform: uppercase; }
        .ig-form, .ig-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
        .ig-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 8px; }
        .ig-input, .ig-select, .ig-textarea { width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; font-family: inherit; font-size: 0.84rem; background: #fff; }
        .ig-card { background: #fff; border: 1px solid #e2e8f0; border-left: 5px solid #002c5f; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
        .ig-card.est-impl { border-left-color: #16a34a; }
        .ig-card.est-aprob { border-left-color: #2563eb; }
        .ig-card.est-proc { border-left-color: #d97706; }
        .ig-card.est-desc { border-left-color: #64748b; opacity: 0.88; }
        .ig-badge { display: inline-block; font-size: 0.68rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: #e2e8f0; color: #1e293b; }
        .ig-badge.impl { background: #dcfce7; color: #166534; }
        .ig-badge.aprob { background: #dbeafe; color: #1e40af; }
        .ig-badge.proc { background: #fef3c7; color: #92400e; }
        .ig-badge.desc { background: #f1f5f9; color: #475569; }
        .ig-fb { font-size: 0.78rem; font-weight: 700; min-height: 16px; color: #0f172a; }
    `;
    document.head.appendChild(style);
}

function statusClass(estado) {
    if (estado === "Implementada (validada)") return "impl";
    if (estado === "Aprobada para implementar") return "aprob";
    if (estado === "En implementación") return "proc";
    if (estado === "Descartada / Pospuesta") return "desc";
    return "";
}

export function mountIdeaGaeseonPanel(container, config = {}) {
    if (!container) return null;
    injectGaeseonStyles();

    const rolId = String(config.rolId || "").trim();
    const isGerencia = Boolean(config.isGerencia);
    const submitOnly = Boolean(config.submitOnly);
    const defaultArea = String(config.defaultArea || "").trim();
    const defaultNombre = String(config.defaultNombre || "").trim();
    const rtdbClient = config.db ? createRtdbClient(config.db, config.rtdbApi || null) : null;

    let ideas = [];
    let showForm = submitOnly;
    let showHistSearch = false;
    let showSummaryDetails = false;
    let histQuery = { fromISO: "", toISO: "", text: "" };
    let feedbackMsg = "";

    const render = () => {
        const storedIdentity = getGaeseonAuthorIdentity();
        const preName = storedIdentity?.nombre || defaultNombre;
        const preArea = storedIdentity?.area || defaultArea;

        const visibleIdeas = submitOnly ? [] : filterIdeasForRole(ideas, {
            isGerencia,
            rolId,
            authorIdentity: storedIdentity,
            includeClosed: !isGerencia || showHistSearch,
            fromISO: showHistSearch ? histQuery.fromISO : "",
            toISO: showHistSearch ? histQuery.toISO : "",
            text: showHistSearch ? histQuery.text : ""
        });
        const summary = (!submitOnly && isGerencia) ? buildGaeseonSummary(ideas) : null;

        container.innerHTML = `
            <div class="ig-wrap">
                <div class="ig-toolbar">
                    <div>
                        <h3 class="ig-h">Idea Gaeseon · Mejora Continua</h3>
                        ${submitOnly ? "" : `<div class="ig-sync" id="igSyncMeta">${escapeHtml(poller.getLastUpdatedText())}</div>`}
                    </div>
                    ${submitOnly ? "" : `
                        <div class="ig-btn-row">
                            <button type="button" class="ig-btn" data-ig-action="refresh">Actualizar ahora</button>
                            <button type="button" class="ig-btn" data-ig-action="toggle-hist">Buscador de fechas anteriores</button>
                            <button type="button" class="ig-btn ig-btn-primary" data-ig-action="toggle-form">+ Proponer Idea</button>
                        </div>
                    `}
                </div>

                ${isGerencia && summary ? `
                    <div class="ig-kpi-strip">
                        <div class="ig-kpi"><div class="ig-kpi-num">${summary.total}</div><div class="ig-kpi-lbl">Total ideas</div></div>
                        <div class="ig-kpi"><div class="ig-kpi-num">${summary.nuevas}</div><div class="ig-kpi-lbl">En revisión</div></div>
                        <div class="ig-kpi"><div class="ig-kpi-num">${summary.aprobadas + summary.enImplementacion}</div><div class="ig-kpi-lbl">Aprob. / En curso</div></div>
                        <div class="ig-kpi"><div class="ig-kpi-num">${summary.implementadas}</div><div class="ig-kpi-lbl">Implementadas</div></div>
                    </div>
                    <div style="display:flex; justify-content:flex-end;">
                        <button type="button" class="ig-btn" data-ig-action="toggle-summary">${showSummaryDetails ? "Ocultar resumen por área/persona" : "Ver resumen por área y persona"}</button>
                    </div>
                    ${showSummaryDetails ? `
                        <div class="ig-box">
                            <strong style="font-size:0.82rem;">Resumen por Área</strong>
                            <div style="font-size:0.78rem; display:flex; flex-wrap:wrap; gap:6px;">
                                ${summary.porArea.map((a) => `<span class="ig-badge">${escapeHtml(a.area)}: ${a.total} (${a.implementadas} impl.)</span>`).join("") || "Sin datos"}
                            </div>
                            <strong style="font-size:0.82rem; margin-top:4px;">Resumen por Persona</strong>
                            <div style="font-size:0.78rem; display:flex; flex-wrap:wrap; gap:6px;">
                                ${summary.porPersona.map((p) => `<span class="ig-badge">${escapeHtml(p.nombre)} (${escapeHtml(p.area)}): ${p.total} (${p.implementadas} impl.)</span>`).join("") || "Sin datos"}
                            </div>
                        </div>
                    ` : ""}
                ` : ""}

                ${showForm ? `
                    <form class="ig-form" id="igCreateForm">
                        <strong>Registrar Nueva Idea Gaeseon (sin envíos anónimos)</strong>
                        <div class="ig-grid-2">
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Tu nombre *</label>
                                <input type="text" class="ig-input" name="autorNombre" value="${escapeHtml(preName)}" required placeholder="Nombre completo *">
                            </div>
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Tu área *</label>
                                <select class="ig-select" name="autorArea" required>
                                    <option value="">Selecciona tu área...</option>
                                    ${IDEA_AREAS.map((a) => `<option value="${escapeHtml(a)}" ${a === preArea ? "selected" : ""}>${escapeHtml(a)}</option>`).join("")}
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Área donde aplica *</label>
                                <select class="ig-select" name="areaAplica" required>
                                    ${IDEA_AREAS.map((a) => `<option value="${escapeHtml(a)}" ${a === preArea ? "selected" : ""}>${escapeHtml(a)}</option>`).join("")}
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Beneficio esperado *</label>
                                <select class="ig-select" name="beneficioEsperado" required>
                                    ${IDEA_BENEFITS.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`).join("")}
                                </select>
                            </div>
                        </div>
                        <textarea class="ig-textarea" name="problema" rows="2" required placeholder="¿Qué problema o falla actual se observa? *"></textarea>
                        <textarea class="ig-textarea" name="propuesta" rows="2" required placeholder="¿Cuál es tu propuesta de mejora? *"></textarea>
                        <div style="display:flex; justify-content:flex-end; gap:8px;">
                            ${submitOnly ? "" : `<button type="button" class="ig-btn" data-ig-action="cancel-form">Cancelar</button>`}
                            <button type="submit" class="ig-btn ig-btn-primary">Enviar Idea</button>
                        </div>
                    </form>
                ` : ""}

                ${!submitOnly && showHistSearch ? `
                    <div class="ig-box">
                        <strong style="font-size:0.82rem;">Buscador de fechas anteriores (Ideas implementadas / historial)</strong>
                        <div class="ig-grid-2">
                            <input type="date" class="ig-input" id="igHistFrom" value="${escapeHtml(histQuery.fromISO)}">
                            <input type="date" class="ig-input" id="igHistTo" value="${escapeHtml(histQuery.toISO)}">
                            <input type="text" class="ig-input" id="igHistText" value="${escapeHtml(histQuery.text)}" placeholder="Buscar autor, área o propuesta...">
                        </div>
                        <div style="display:flex; justify-content:flex-end; gap:6px;">
                            <button type="button" class="ig-btn" data-ig-action="hist-clear">Limpiar</button>
                            <button type="button" class="ig-btn ig-btn-primary" data-ig-action="hist-apply">Buscar historial</button>
                        </div>
                    </div>
                ` : ""}

                <div class="ig-fb">${escapeHtml(feedbackMsg)}</div>

                ${submitOnly ? "" : `<div style="display:flex; flex-direction:column; gap:10px;">
                    ${visibleIdeas.map((idea) => {
                        const cls = statusClass(idea.estado);
                        return `
                            <div class="ig-card ${cls ? `est-${cls}` : ""}" data-idea-id="${escapeHtml(idea.id)}">
                                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
                                    <div>
                                        <strong>${escapeHtml(idea.autorNombre)}</strong>
                                        <span style="font-size:0.75rem; color:#64748b;">(${escapeHtml(idea.autorArea)}) → Aplica en <strong>${escapeHtml(idea.areaAplica)}</strong></span>
                                    </div>
                                    <div style="display:flex; gap:4px; flex-wrap:wrap;">
                                        <span class="ig-badge">${escapeHtml(idea.beneficioEsperado)}</span>
                                        <span class="ig-badge ${cls}">${escapeHtml(idea.estado || IDEA_STATUSES[0])}</span>
                                    </div>
                                </div>
                                <div style="font-size:0.82rem;"><strong>Problema:</strong> ${escapeHtml(idea.problema)}</div>
                                <div style="font-size:0.82rem;"><strong>Propuesta:</strong> ${escapeHtml(idea.propuesta)}</div>
                                ${(idea.fechaRevision || idea.comentariosRevision) ? `
                                    <div style="font-size:0.76rem; color:#1e40af; background:#eff6ff; padding:6px 8px; border-radius:8px;">
                                        <strong>Revisión${idea.fechaRevision ? ` (${escapeHtml(idea.fechaRevision)})` : ""}:</strong>
                                        ${escapeHtml(idea.comentariosRevision || "Sin comentarios")}
                                    </div>
                                ` : ""}
                                ${isGerencia ? `
                                    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; padding-top:4px; border-top:1px solid #e2e8f0;">
                                        <select class="ig-select" style="flex:1; min-width:170px;" data-ig-estado="${escapeHtml(idea.id)}">
                                            ${IDEA_STATUSES.map((s) => `<option value="${escapeHtml(s)}" ${s === idea.estado ? "selected" : ""}>${escapeHtml(s)}</option>`).join("")}
                                        </select>
                                        <input type="text" class="ig-input" style="flex:2; min-width:170px;" data-ig-com="${escapeHtml(idea.id)}" value="${escapeHtml(idea.comentariosRevision || "")}" placeholder="Comentarios de seguimiento...">
                                        <button type="button" class="ig-btn ig-btn-ok" data-ig-save="${escapeHtml(idea.id)}">Guardar revisión</button>
                                        ${idea.estado === "Aprobada para implementar" ? `
                                            <button type="button" class="ig-btn ig-btn-primary" data-ig-convert="${escapeHtml(idea.id)}">
                                                ${idea.tareaConvertidaId ? "✓ Convertida (Crear otra)" : "Convertir en Tarea de Equipo"}
                                            </button>
                                        ` : ""}
                                    </div>
                                ` : ""}
                            </div>
                        `;
                    }).join("") || `<div class="ig-card" style="color:#64748b; font-size:0.84rem;">${isGerencia ? "No hay ideas registradas en este filtro." : "Aún no has enviado ideas desde este perfil/estación. ¡Comparte la primera con + Proponer Idea!"}</div>`}
                </div>`}
            </div>
        `;
    };

    const loadIdeas = async () => {
        if (!rtdbClient) return ideas;
        const raw = await rtdbClient.getVal(IDEAS_GAESEON_NODE, {});
        ideas = toIdeasArray(raw);
        if (typeof config.onIdeasLoaded === "function") {
            try { config.onIdeasLoaded(ideas, buildGaeseonSummary(ideas)); } catch { /* noop */ }
        }
        render();
        return ideas;
    };

    const poller = createPeriodicPoller({
        intervalMs: config.pollIntervalMs || 90000,
        onTick: loadIdeas,
        onStateChange: (st) => {
            const el = container.querySelector("#igSyncMeta");
            if (el) el.textContent = st.lastUpdatedText;
        }
    });

    const handleClick = async (e) => {
        const act = e.target.closest("[data-ig-action]")?.dataset?.igAction;
        if (act === "refresh") {
            feedbackMsg = "";
            await poller.refreshNow();
            return;
        }
        if (act === "toggle-form") {
            showForm = !showForm;
            render();
            return;
        }
        if (act === "cancel-form") {
            showForm = false;
            render();
            return;
        }
        if (act === "toggle-hist") {
            showHistSearch = !showHistSearch;
            render();
            return;
        }
        if (act === "toggle-summary") {
            showSummaryDetails = !showSummaryDetails;
            render();
            return;
        }
        if (act === "hist-apply") {
            histQuery = {
                fromISO: container.querySelector("#igHistFrom")?.value || "",
                toISO: container.querySelector("#igHistTo")?.value || "",
                text: container.querySelector("#igHistText")?.value || ""
            };
            render();
            return;
        }
        if (act === "hist-clear") {
            histQuery = { fromISO: "", toISO: "", text: "" };
            render();
            return;
        }

        const saveId = e.target.closest("[data-ig-save]")?.dataset?.igSave;
        if (saveId && isGerencia && rtdbClient) {
            const estado = container.querySelector(`[data-ig-estado="${saveId}"]`)?.value || IDEA_STATUSES[0];
            const com = container.querySelector(`[data-ig-com="${saveId}"]`)?.value || "";
            await rtdbClient.updatePaths({
                [`${IDEAS_GAESEON_NODE}/${saveId}/estado`]: estado,
                [`${IDEAS_GAESEON_NODE}/${saveId}/comentariosRevision`]: com.trim(),
                [`${IDEAS_GAESEON_NODE}/${saveId}/fechaRevision`]: todayISO(),
                [`${IDEAS_GAESEON_NODE}/${saveId}/revisadoPor`]: "Gerencia",
                [`${IDEAS_GAESEON_NODE}/${saveId}/actualizadoTs`]: Date.now()
            });
            feedbackMsg = "Revisión guardada.";
            await poller.refreshNow({ force: true });
            return;
        }

        const convertId = e.target.closest("[data-ig-convert]")?.dataset?.igConvert;
        if (convertId && isGerencia) {
            const idea = ideas.find((i) => i.id === convertId);
            if (!idea) return;
            const prefill = buildTaskPrefillFromIdea(idea);
            if (typeof config.onConvertToTask === "function") {
                config.onConvertToTask(prefill, idea);
            }
        }
    };

    const handleSubmit = async (e) => {
        if (!e.target.matches("#igCreateForm")) return;
        e.preventDefault();
        if (!rtdbClient) return;
        const form = e.target;
        try {
            const input = {
                autorNombre: form.querySelector('[name="autorNombre"]')?.value || "",
                autorArea: form.querySelector('[name="autorArea"]')?.value || "",
                areaAplica: form.querySelector('[name="areaAplica"]')?.value || "",
                beneficioEsperado: form.querySelector('[name="beneficioEsperado"]')?.value || "",
                problema: form.querySelector('[name="problema"]')?.value || "",
                propuesta: form.querySelector('[name="propuesta"]')?.value || ""
            };
            const payload = buildIdeaPayload(input, { rolId });
            saveGaeseonAuthorIdentity({ nombre: payload.autorNombre, area: payload.autorArea });
            await rtdbClient.pushItem(IDEAS_GAESEON_NODE, payload);
            if (submitOnly) {
                showForm = true;
                feedbackMsg = "¡Idea enviada correctamente!";
                render();
            } else {
                showForm = false;
                feedbackMsg = "Idea Gaeseon enviada correctamente.";
                await poller.refreshNow({ force: true });
            }
        } catch (err) {
            feedbackMsg = err?.message || "No se pudo enviar la idea.";
            render();
        }
    };

    container.addEventListener("click", handleClick);
    container.addEventListener("submit", handleSubmit);
    render();
    if (!submitOnly) poller.start();

    return {
        refresh: () => (submitOnly ? Promise.resolve(ideas) : poller.refreshNow({ force: true })),
        getIdeas: () => ideas,
        getSummary: () => buildGaeseonSummary(ideas),
        markConverted: async (ideaId, taskId) => {
            if (!rtdbClient || !ideaId) return false;
            await rtdbClient.updatePaths({
                [`${IDEAS_GAESEON_NODE}/${ideaId}/tareaConvertidaId`]: taskId || "convertida",
                [`${IDEAS_GAESEON_NODE}/${ideaId}/actualizadoTs`]: Date.now()
            });
            await poller.refreshNow({ force: true });
            return true;
        },
        destroy: () => {
            poller.stop();
            container.removeEventListener("click", handleClick);
            container.removeEventListener("submit", handleSubmit);
        }
    };
}
