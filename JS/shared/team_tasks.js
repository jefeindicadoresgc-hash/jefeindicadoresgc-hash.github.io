// Shared Team Tasks & Commitments module (R6): Supervisor, Líder, Ayudantes, non-double-counting Gerencia summary & R2 polling UI
import {
    escapeHtml,
    normalizeText,
    todayISO,
    dmyToISO,
    parseDMYInt,
    createPeriodicPoller,
    createRtdbClient
} from "./firebase_sync.js";

export const TEAM_TASKS_NODE = "equipo_tareas";

export const PARTICIPANTES_EQUIPO = [
    { id: "admin:main",       nombre: "Gerencia (Supervisor)",     area: "Gerencia",       esSupervisor: true },
    { id: "taller:jefe",      nombre: "Encargado de Taller",       area: "Taller",         esSupervisor: false },
    { id: "taller:daniel",    nombre: "Daniel · Técnico",          area: "Taller",         esSupervisor: false },
    { id: "taller:jorge",     nombre: "Jorge · Técnico",           area: "Taller",         esSupervisor: false },
    { id: "taller:luis",      nombre: "Luis · Técnico",            area: "Taller",         esSupervisor: false },
    { id: "asesor:jared",     nombre: "Luis Jared · Asesor",       area: "Asesores",       esSupervisor: false },
    { id: "asesor:eugenia",   nombre: "Eugenia Narcia · Asesora",  area: "Asesores",       esSupervisor: false },
    { id: "refacciones:area", nombre: "Almacén / Refacciones",     area: "Refacciones",    esSupervisor: false },
    { id: "citas:control",    nombre: "Control de Citas",          area: "Citas",          esSupervisor: false },
    { id: "garantias:area",   nombre: "Garantías",                 area: "Garantías",      esSupervisor: false },
    { id: "siniestros:area",  nombre: "Siniestros / HyP",          area: "Siniestros",     esSupervisor: false },
    { id: "admin:ordenes",    nombre: "Administrador de Órdenes",  area: "Administración", esSupervisor: false },
    { id: "psfu:area",        nombre: "Seguimiento PSFU",          area: "PSFU",           esSupervisor: false },
    { id: "crm:area",         nombre: "CRM Retención",             area: "CRM",            esSupervisor: false }
];

export const TASK_PRIORITIES = ["Normal", "Urgente"];

export const TASK_STATUS_LABELS = {
    pendiente: "Pendiente",
    en_proceso: "En proceso",
    lista_para_revisar: "Por revisar",
    aprobada: "Aprobada",
    devuelta: "Devuelta"
};

export function estimateDataUrlBytes(dataUrl) {
    const s = String(dataUrl || "");
    const commaIdx = s.indexOf(",");
    if (commaIdx < 0) return s.length;
    const b64 = s.slice(commaIdx + 1);
    return Math.ceil((b64.length * 3) / 4);
}

export async function compressImageFileToDataUrl(file, {
    maxDim = 900,
    quality = 0.68,
    maxBytes = 120 * 1024
} = {}) {
    if (!file) throw new Error("No se seleccionó ninguna imagen.");

    const readFileAsDataUrl = (f) => new Promise((resolve, reject) => {
        if (typeof f === "string" && f.startsWith("data:image/")) {
            resolve(f);
            return;
        }
        if (typeof FileReader === "undefined") {
            reject(new Error("El navegador no soporta lectura de archivos."));
            return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
        reader.readAsDataURL(f);
    });

    const rawDataUrl = await readFileAsDataUrl(file);
    if (!rawDataUrl || !rawDataUrl.startsWith("data:image/")) {
        throw new Error("El archivo seleccionado no es una imagen válida.");
    }

    if (typeof document === "undefined" || typeof Image === "undefined") {
        return rawDataUrl;
    }

    try {
        const img = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = () => reject(new Error("No se pudo decodificar la imagen."));
            image.src = rawDataUrl;
        });

        const origW = img.naturalWidth || img.width || 0;
        const origH = img.naturalHeight || img.height || 0;
        if (!origW || !origH) return rawDataUrl;

        const canvas = document.createElement("canvas");
        const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
        if (!ctx) return rawDataUrl;

        let scale = Math.min(1, maxDim / Math.max(origW, origH));
        let curQ = Math.min(0.92, Math.max(0.35, Number(quality) || 0.68));
        let outUrl = rawDataUrl;

        for (let attempt = 0; attempt < 5; attempt++) {
            const w = Math.max(1, Math.round(origW * scale));
            const h = Math.max(1, Math.round(origH * scale));
            canvas.width = w;
            canvas.height = h;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            outUrl = canvas.toDataURL("image/jpeg", curQ);
            if (estimateDataUrlBytes(outUrl) <= maxBytes) break;
            if (curQ > 0.44) {
                curQ = Math.max(0.38, Number((curQ - 0.1).toFixed(2)));
            } else {
                scale *= 0.8;
            }
        }
        return outUrl;
    } catch {
        return rawDataUrl;
    }
}

export function getParticipanteNombre(id) {
    const found = PARTICIPANTES_EQUIPO.find((p) => p.id === id);
    return found ? found.nombre : String(id || "");
}

export function isSupervisorRole(roleOrUser) {
    if (!roleOrUser) return false;
    if (typeof roleOrUser === "object") {
        if (roleOrUser.isSupervisor === true || roleOrUser.esSupervisor === true) return true;
        const id = String(roleOrUser.rolId || roleOrUser.canalId || roleOrUser.id || "").trim().toLowerCase();
        const clave = String(roleOrUser.clave || "").trim();
        return id === "admin:main" || id === "gerencia" || id === "supervisor" || clave === "2099" || clave === "0520";
    }
    const val = String(roleOrUser).trim().toLowerCase();
    return val === "admin:main" || val === "gerencia" || val === "supervisor" || val === "2099" || val === "0520";
}

export function normalizeFechaISO(val) {
    const s = String(val ?? "").trim();
    if (!s) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    return dmyToISO(s);
}

export function getAyudantesProgress(task) {
    const rawList = Array.isArray(task?.ayudantes) ? task.ayudantes.filter(Boolean) : [];
    const seen = new Set();
    const list = [];
    for (const a of rawList) {
        const id = String(a?.id || "").trim();
        if (id) {
            if (seen.has(id)) continue;
            seen.add(id);
        }
        list.push(a);
    }
    const total = list.length;
    const listos = list.filter((a) => a.listo === true).length;
    return {
        listos,
        total,
        todosListos: total === 0 || listos === total
    };
}

export function canLeaderMarkComplete(task, { confirmOverride = false, notaLiderCierre = "" } = {}) {
    const prog = getAyudantesProgress(task);
    if (prog.todosListos) {
        return { allowed: true, requiresOverride: false, overrideSinAyudantes: false, reason: "" };
    }
    if (!confirmOverride) {
        return {
            allowed: false,
            requiresOverride: true,
            overrideSinAyudantes: false,
            reason: `Faltan ${prog.total - prog.listos} de ${prog.total} ayudantes por marcar su parte lista. Confirma si deseas enviar a revisión de todas formas.`
        };
    }
    if (!String(notaLiderCierre || "").trim()) {
        return {
            allowed: false,
            requiresOverride: true,
            overrideSinAyudantes: false,
            reason: "Escribe una nota de cierre explicando el motivo al enviar sin todos los ayudantes listos."
        };
    }
    return { allowed: true, requiresOverride: true, overrideSinAyudantes: true, reason: "" };
}

export function clasificarSemaforoTarea(task, todayIsoStr = todayISO()) {
    if (!task || typeof task !== "object") return "proxima";
    if (task.estado === "aprobada") return "aprobada";
    if (task.estado === "lista_para_revisar") return "por_revisar";
    const fc = normalizeFechaISO(task.fechaCompromiso);
    if (fc && fc < todayIsoStr) return "vencida";
    if (fc && fc === todayIsoStr) return "para_hoy";
    return "proxima";
}

function toTasksArray(tasks) {
    if (Array.isArray(tasks)) return tasks.filter(Boolean);
    if (tasks && typeof tasks === "object") {
        return Object.entries(tasks)
            .filter(([, v]) => v && typeof v === "object")
            .map(([id, v]) => ({ ...v, id: v.id || id }));
    }
    return [];
}

export function buildGerenciaTasksSummary(tasks, todayIsoStr = todayISO()) {
    const list = toTasksArray(tasks);
    const totales = {
        total: 0,
        vencidas: 0,
        paraHoy: 0,
        proximas: 0,
        porRevisar: 0,
        aprobadas: 0
    };

    const personaMap = new Map();
    const ensurePersona = (id, nombre) => {
        if (!personaMap.has(id)) {
            const pInfo = PARTICIPANTES_EQUIPO.find((p) => p.id === id);
            personaMap.set(id, {
                id,
                nombre: nombre || pInfo?.nombre || id,
                area: pInfo?.area || "",
                total: 0,
                vencidas: 0,
                paraHoy: 0,
                proximas: 0,
                porRevisar: 0,
                aprobadas: 0,
                comoAyudante: 0,
                tareas: []
            });
        }
        return personaMap.get(id);
    };

    for (const task of list) {
        const sem = clasificarSemaforoTarea(task, todayIsoStr);
        const liderId = String(task.liderId || "").trim();
        const liderCard = liderId ? ensurePersona(liderId, task.liderNombre) : null;

        if (sem === "aprobada") {
            totales.aprobadas++;
            if (liderCard) {
                liderCard.aprobadas++;
                liderCard.tareas.push({ ...task, semaforo: sem, esAyudante: false, rolEnTarea: "Líder" });
            }
        } else {
            totales.total++;
            if (sem === "vencida") totales.vencidas++;
            else if (sem === "para_hoy") totales.paraHoy++;
            else if (sem === "por_revisar") totales.porRevisar++;
            else totales.proximas++;

            if (liderCard) {
                liderCard.total++;
                if (sem === "vencida") liderCard.vencidas++;
                else if (sem === "para_hoy") liderCard.paraHoy++;
                else if (sem === "por_revisar") liderCard.porRevisar++;
                else liderCard.proximas++;
                liderCard.tareas.push({ ...task, semaforo: sem, esAyudante: false, rolEnTarea: "Líder" });
            }
        }

        // Ayudante cards show shared tasks tagged esAyudante: true without incrementing totals or Ayudante's primary totals
        const ayudantes = Array.isArray(task.ayudantes) ? task.ayudantes : [];
        const seenAyIds = new Set();
        for (const ay of ayudantes) {
            const ayId = String(ay?.id || "").trim();
            if (!ay || !ayId || ayId === liderId || seenAyIds.has(ayId)) continue;
            seenAyIds.add(ayId);
            const ayCard = ensurePersona(ayId, ay.nombre);
            if (sem !== "aprobada") {
                ayCard.comoAyudante++;
            }
            ayCard.tareas.push({
                ...task,
                semaforo: sem,
                esAyudante: true,
                rolEnTarea: "Ayudante",
                miEstadoAyudante: ay
            });
        }
    }

    const porPersona = Array.from(personaMap.values()).sort((a, b) =>
        (b.vencidas - a.vencidas)
        || (b.paraHoy - a.paraHoy)
        || (b.porRevisar - a.porRevisar)
        || (b.total - a.total)
        || a.nombre.localeCompare(b.nombre)
    );

    return { totales, porPersona };
}

export function buildNewTaskPayload({
    titulo = "",
    objetivo = "",
    prioridad = "Normal",
    fechaCompromiso = "",
    liderId = "",
    liderNombre = "",
    liderNota = "",
    ayudantes = [],
    origenIdeaId = null,
    creadoPorId = "admin:main",
    creadoPorNombre = "Gerencia",
    actorRole = "admin:main",
    nowMs = Date.now()
} = {}) {
    if (!isSupervisorRole(actorRole)) {
        throw new Error("Solo Gerencia (Supervisor) puede crear o asignar tareas de equipo.");
    }
    const cleanTitle = String(titulo || "").trim();
    const cleanLider = String(liderId || "").trim();
    const cleanFecha = normalizeFechaISO(fechaCompromiso);

    if (!cleanTitle) throw new Error("El título de la tarea es obligatorio.");
    if (!cleanLider) throw new Error("Debes seleccionar un Líder responsable.");
    if (!cleanFecha) throw new Error("La fecha compromiso es obligatoria.");

    const seenAyudantes = new Set();
    const cleanAyudantes = [];
    for (const a of (Array.isArray(ayudantes) ? ayudantes : [])) {
        const aId = String(a?.id || "").trim();
        if (!aId || aId === cleanLider || seenAyudantes.has(aId)) continue;
        seenAyudantes.add(aId);
        cleanAyudantes.push({
            id: aId,
            nombre: String(a.nombre || getParticipanteNombre(aId)).trim(),
            parteAsignada: String(a.parteAsignada || "").trim(),
            listo: false,
            notaAvance: "",
            tsListo: null
        });
    }

    return {
        titulo: cleanTitle,
        objetivo: String(objetivo || "").trim(),
        prioridad: prioridad === "Urgente" ? "Urgente" : "Normal",
        fechaCompromiso: cleanFecha,
        creadoPorId: String(creadoPorId || "admin:main").trim(),
        creadoPorNombre: String(creadoPorNombre || "Gerencia").trim(),
        liderId: cleanLider,
        liderNombre: String(liderNombre || getParticipanteNombre(cleanLider)).trim(),
        liderNota: String(liderNota || "").trim(),
        ayudantes: cleanAyudantes,
        estado: "pendiente",
        notaLiderCierre: "",
        observacionSupervisor: "",
        origenIdeaId: origenIdeaId || null,
        creadoTs: nowMs,
        actualizadoTs: nowMs,
        cerradoTs: null
    };
}

export function applyAyudanteProgress(task, ayudanteId, { listo = true, notaAvance = "", nowMs = Date.now() } = {}) {
    const list = Array.isArray(task?.ayudantes) ? task.ayudantes : [];
    return list.map((a) => {
        if (!a || a.id !== ayudanteId) return a;
        return {
            ...a,
            listo: Boolean(listo),
            notaAvance: String(notaAvance ?? a.notaAvance ?? "").trim(),
            tsListo: listo ? nowMs : null
        };
    });
}

export function filterTasksForView(tasks, {
    rolId = "",
    isSupervisor = false,
    includeClosed = false,
    fromISO = "",
    toISO = "",
    text = ""
} = {}) {
    const list = toTasksArray(tasks);
    const q = normalizeText(text);
    const fromInt = fromISO ? parseDMYInt(fromISO) : 0;
    const toInt = toISO ? parseDMYInt(toISO) : 0;
    const hasSearch = Boolean(q || fromInt || toInt);

    return list.filter((t) => {
        if (!isSupervisor && rolId) {
            const creadorId = String(t.creadoPorId || "").trim();
            const creadorNom = normalizeText(t.creadoPorNombre || t.asignadoPor || "");
            if (creadorId && !isSupervisorRole(creadorId)) return false;
            if (!creadorId && creadorNom && !creadorNom.includes("GERENCIA") && !creadorNom.includes("SUPERVISOR") && !creadorNom.includes("ADMIN")) {
                return false;
            }
            const isLider = t.liderId === rolId;
            const isAyudante = Array.isArray(t.ayudantes) && t.ayudantes.some((a) => a && a.id === rolId);
            if (!isLider && !isAyudante) return false;
        }

        if (!includeClosed && !hasSearch && t.estado === "aprobada") {
            return false;
        }

        if (fromInt || toInt) {
            const taskInt = parseDMYInt(t.fechaCompromiso || t.cerradoTs || t.creadoTs);
            if (!taskInt) return false;
            if (fromInt && taskInt < fromInt) return false;
            if (toInt && taskInt > toInt) return false;
        }

        if (q) {
            const hay = normalizeText([
                t.titulo,
                t.objetivo,
                t.liderNombre,
                ...(Array.isArray(t.ayudantes) ? t.ayudantes.map((a) => `${a.nombre} ${a.parteAsignada || ""}`) : []),
                t.notaLiderCierre,
                t.observacionSupervisor
            ].join(" "));
            if (!hay.includes(q)) return false;
        }

        return true;
    }).sort((a, b) => {
        const pA = a.prioridad === "Urgente" ? 0 : 1;
        const pB = b.prioridad === "Urgente" ? 0 : 1;
        if (pA !== pB) return pA - pB;
        const fA = normalizeFechaISO(a.fechaCompromiso) || "9999-12-31";
        const fB = normalizeFechaISO(b.fechaCompromiso) || "9999-12-31";
        if (fA !== fB) return fA.localeCompare(fB);
        return (b.creadoTs || 0) - (a.creadoTs || 0);
    });
}

function injectTeamTasksStyles() {
    if (typeof document === "undefined" || document.getElementById("hyundai-team-tasks-css")) return;
    const style = document.createElement("style");
    style.id = "hyundai-team-tasks-css";
    style.textContent = `
        .tt-wrap { font-family: inherit; color: #1f2937; display: flex; flex-direction: column; gap: 12px; }
        .tt-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
        .tt-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .tt-h { margin: 0; font-size: 1.05rem; font-weight: 800; color: #0f172a; }
        .tt-sync-meta { font-size: 0.74rem; color: #64748b; }
        .tt-btn-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .tt-btn { border: 1px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 999px; padding: 6px 12px; font-size: 0.78rem; font-weight: 700; cursor: pointer; }
        .tt-btn-primary { background: #002c5f; border-color: #002c5f; color: #fff; }
        .tt-btn-ok { background: #166534; border-color: #166534; color: #fff; }
        .tt-btn-warn { background: #b45309; border-color: #b45309; color: #fff; }
        .tt-btn-danger { background: #b91c1c; border-color: #b91c1c; color: #fff; }
        .tt-kpi-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 8px; }
        .tt-kpi { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px; text-align: center; }
        .tt-kpi-num { font-size: 1.25rem; font-weight: 800; line-height: 1.1; }
        .tt-kpi-lbl { font-size: 0.7rem; font-weight: 700; color: #64748b; text-transform: uppercase; margin-top: 2px; }
        .tt-kpi.vencida { border-top: 3px solid #dc2626; }
        .tt-kpi.para_hoy { border-top: 3px solid #d97706; }
        .tt-kpi.proxima { border-top: 3px solid #16a34a; }
        .tt-kpi.por_revisar { border-top: 3px solid #2563eb; }
        .tt-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
        .tt-tab { border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; border-radius: 999px; padding: 5px 12px; font-size: 0.76rem; font-weight: 700; cursor: pointer; }
        .tt-tab.active { background: #0f172a; border-color: #0f172a; color: #fff; }
        .tt-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
        .tt-card.sem-vencida { border-left: 5px solid #dc2626; }
        .tt-card.sem-para_hoy { border-left: 5px solid #d97706; }
        .tt-card.sem-proxima { border-left: 5px solid #16a34a; }
        .tt-card.sem-por_revisar { border-left: 5px solid #2563eb; }
        .tt-card.sem-aprobada { border-left: 5px solid #64748b; opacity: 0.9; }
        .tt-badge { display: inline-block; font-size: 0.68rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; }
        .tt-badge.vencida { background: #fee2e2; color: #991b1b; }
        .tt-badge.para_hoy { background: #fef3c7; color: #92400e; }
        .tt-badge.proxima { background: #dcfce7; color: #166534; }
        .tt-badge.por_revisar { background: #dbeafe; color: #1e40af; }
        .tt-badge.en_proceso { background: #e0f2fe; color: #0369a1; }
        .tt-badge.devuelta { background: #ffedd5; color: #9a3412; }
        .tt-badge.aprobada { background: #e2e8f0; color: #334155; }
        .tt-badge.urgente { background: #991b1b; color: #fff; }
        .tt-badge.ayudante { background: #ede9fe; color: #5b21b6; }
        .tt-badge.foto { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
        .tt-btn-proc { background: #0369a1; border-color: #0369a1; color: #fff; }
        .tt-photo-box { display: flex; flex-direction: column; gap: 6px; padding: 8px; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; }
        .tt-photo-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .tt-photo-input { display: none; }
        .tt-photo-label { display: inline-flex; align-items: center; gap: 5px; border: 1px solid #002c5f; background: #eef4ff; color: #002c5f; border-radius: 999px; padding: 6px 12px; font-size: 0.78rem; font-weight: 700; cursor: pointer; }
        .tt-photo-thumb-btn { display: inline-flex; align-items: center; gap: 8px; border: 1px solid #cbd5e1; background: #fff; border-radius: 10px; padding: 4px 10px 4px 4px; cursor: pointer; font-size: 0.76rem; font-weight: 700; color: #0f172a; max-width: 100%; }
        .tt-photo-thumb { width: 52px; height: 52px; object-fit: cover; border-radius: 8px; border: 1px solid #e2e8f0; display: block; flex-shrink: 0; }
        .tt-lightbox { position: fixed; inset: 0; z-index: 9999; background: rgba(15, 23, 42, 0.85); display: flex; align-items: center; justify-content: center; padding: 16px; }
        .tt-lightbox-inner { background: #fff; border-radius: 16px; max-width: 94vw; max-height: 90vh; padding: 12px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 20px 50px rgba(0,0,0,0.4); }
        .tt-lightbox-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
        .tt-lightbox-img { max-width: 86vw; max-height: 74vh; object-fit: contain; border-radius: 10px; display: block; margin: 0 auto; }
        .tt-compact-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 15px; padding: 12px; display: flex; flex-direction: column; gap: 8px; box-shadow: 0 2px 6px rgba(15,23,42,0.04); }
        .tt-compact-card.sem-vencida { border-left: 4px solid #dc2626; }
        .tt-compact-card.sem-para_hoy { border-left: 4px solid #d97706; }
        .tt-compact-card.sem-proxima { border-left: 4px solid #16a34a; }
        .tt-compact-card.sem-por_revisar { border-left: 4px solid #2563eb; }
        .tt-compact-card.st-en_proceso { border-left: 4px solid #0369a1; }
        .tt-compact-card.st-devuelta { border-left: 4px solid #ea580c; }
        .tt-c-head { display: flex; flex-direction: column; gap: 5px; cursor: pointer; }
        .tt-c-row1 { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
        .tt-c-title { font-size: 0.92rem; font-weight: 800; color: #0f172a; line-height: 1.25; flex: 1; min-width: 0; word-break: break-word; }
        .tt-c-pills { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; flex-shrink: 0; }
        .tt-c-row2 { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .tt-c-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 0.78rem; color: #475569; min-width: 0; flex: 1; }
        .tt-c-toggle { border: none; background: transparent; color: #002c5f; font-family: inherit; font-size: 0.74rem; font-weight: 700; padding: 4px 6px; border-radius: 8px; display: inline-flex; align-items: center; gap: 3px; cursor: pointer; flex-shrink: 0; }
        .tt-c-toggle svg { transition: transform 0.18s ease; }
        .tt-compact-card.is-expanded .tt-c-toggle svg { transform: rotate(180deg); }
        .tt-c-obs-bar { font-size: 0.78rem; color: #9a3412; font-weight: 700; background: #ffedd5; padding: 7px 9px; border-radius: 9px; line-height: 1.32; }
        .tt-c-details { display: none; flex-direction: column; gap: 8px; padding: 10px; border-radius: 11px; background: #f8fafc; font-size: 0.79rem; color: #334155; line-height: 1.42; }
        .tt-compact-card.is-expanded .tt-c-details { display: flex; }
        .tt-c-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
        .tt-c-actions.single-col { grid-template-columns: 1fr; }
        .tt-c-actions .tt-btn { border-radius: 11px; padding: 9px 8px; min-height: 38px; text-align: center; }
        .tt-form-box, .tt-hist-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
        .tt-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; }
        .tt-input, .tt-select, .tt-textarea { width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; font-family: inherit; font-size: 0.84rem; background: #fff; }
        .tt-ay-list { display: flex; flex-direction: column; gap: 4px; background: #f8fafc; border-radius: 10px; padding: 8px; font-size: 0.78rem; }
        .tt-ay-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .tt-ay-pick { display: inline-flex; align-items: center; gap: 4px; font-size: 0.76rem; background: #fff; border: 1px solid #cbd5e1; border-radius: 999px; padding: 3px 9px; cursor: pointer; }
        .tt-person-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; }
        .tt-msg-fb { font-size: 0.78rem; font-weight: 700; min-height: 16px; }
        .tt-oculto { display: none !important; }
    `;
    document.head.appendChild(style);
}

const SEMAFORO_LABEL = {
    vencida: "Vencida",
    para_hoy: "Para hoy",
    proxima: "Próxima",
    por_revisar: "Por revisar",
    aprobada: "Aprobada"
};

export function mountTeamTasksPanel(container, config = {}) {
    if (!container) return null;
    injectTeamTasksStyles();

    const rolId = String(config.rolId || "").trim();
    const isSupervisor = config.isSupervisor !== undefined
        ? Boolean(config.isSupervisor)
        : isSupervisorRole(rolId);
    const hideRefreshBtn = Boolean(config.hideRefreshBtn);
    const hideHistory = Boolean(config.hideHistory);
    const compactMobile = Boolean(config.compactMobile);
    const allowPhotoEvidence = Boolean(config.allowPhotoEvidence) || rolId === "refacciones:area";
    const rtdbClient = config.db ? createRtdbClient(config.db, config.rtdbApi || null) : null;

    let tasks = [];
    let viewTab = isSupervisor ? "por_persona" : "mis_tareas"; // por_persona | todas | historial | mis_tareas
    let showCreateForm = false;
    let showHistSearch = false;
    let histQuery = { fromISO: "", toISO: "", text: "" };
    let feedbackMsg = "";
    let overrideTaskId = "";
    let lightboxTaskId = "";
    const expandedIds = new Set();
    const pendingPhotos = new Map();

    const renderAyudantesCheckboxes = () => PARTICIPANTES_EQUIPO
        .filter((p) => !p.esSupervisor)
        .map((p) => `
            <label class="tt-ay-pick">
                <input type="checkbox" name="ttAyudantePick" value="${escapeHtml(p.id)}" data-nombre="${escapeHtml(p.nombre)}">
                <span>${escapeHtml(p.nombre)}</span>
            </label>
        `).join("");

    const getTaskPhotoUrl = (task) => pendingPhotos.get(task.id)?.dataUrl || String(task.evidenciaFoto || "");

    const renderPhotoUploaderHtml = (task) => {
        const photoUrl = getTaskPhotoUrl(task);
        const inputId = `ttPhotoInput_${String(task.id || "").replace(/[^a-zA-Z0-9_-]/g, "")}`;
        return `
            <div class="tt-photo-box">
                <div class="tt-photo-row">
                    <input type="file" accept="image/*" capture="environment" class="tt-photo-input" id="${escapeHtml(inputId)}" data-photo-input="${escapeHtml(task.id)}">
                    <label for="${escapeHtml(inputId)}" class="tt-photo-label">${photoUrl ? "📷 Cambiar foto" : "📷 Subir foto"}</label>
                    <span style="font-size:0.72rem; color:#64748b;">Evidencia desde cámara o galería</span>
                </div>
                ${photoUrl ? `
                    <div>
                        <button type="button" class="tt-photo-thumb-btn" data-photo-view="${escapeHtml(task.id)}">
                            <img src="${escapeHtml(photoUrl)}" alt="Evidencia de tarea" class="tt-photo-thumb">
                            <span>Ver evidencia adjunta</span>
                        </button>
                    </div>
                ` : ""}
            </div>
        `;
    };

    const renderPhotoPreviewOnlyHtml = (task) => {
        const photoUrl = getTaskPhotoUrl(task);
        if (!photoUrl) return "";
        return `
            <div class="tt-photo-row">
                <button type="button" class="tt-photo-thumb-btn" data-photo-view="${escapeHtml(task.id)}">
                    <img src="${escapeHtml(photoUrl)}" alt="Evidencia fotográfica" class="tt-photo-thumb">
                    <span>📷 Evidencia fotográfica · Toca para ampliar</span>
                </button>
            </div>
        `;
    };

    const renderCompactTaskCard = (task, { isAyudanteTag = false } = {}) => {
        const sem = clasificarSemaforoTarea(task, todayISO());
        const prog = getAyudantesProgress(task);
        const isLider = task.liderId === rolId;
        const miAyudante = Array.isArray(task.ayudantes)
            ? task.ayudantes.find((a) => a && a.id === rolId)
            : null;
        const canAyudanteMark = Boolean(miAyudante && task.estado !== "aprobada" && task.estado !== "lista_para_revisar");
        const canLiderStart = Boolean((isLider || (!isSupervisor && task.liderId === rolId)) && (task.estado === "pendiente" || task.estado === "devuelta"));
        const canLiderClose = Boolean((isLider || (!isSupervisor && task.liderId === rolId)) && (task.estado === "pendiente" || task.estado === "en_proceso" || task.estado === "devuelta"));
        const expanded = expandedIds.has(task.id);
        const photoUrl = getTaskPhotoUrl(task);

        let statusBadgeCls = sem;
        let statusBadgeTxt = SEMAFORO_LABEL[sem] || sem;
        if (task.estado === "lista_para_revisar") {
            statusBadgeCls = "por_revisar";
            statusBadgeTxt = TASK_STATUS_LABELS.lista_para_revisar;
        } else if (task.estado === "devuelta") {
            statusBadgeCls = "devuelta";
            statusBadgeTxt = TASK_STATUS_LABELS.devuelta;
        } else if (task.estado === "en_proceso") {
            statusBadgeCls = "en_proceso";
            statusBadgeTxt = TASK_STATUS_LABELS.en_proceso;
        } else if (sem === "proxima") {
            statusBadgeCls = "proxima";
            statusBadgeTxt = TASK_STATUS_LABELS.pendiente;
        }

        const extraStateCls = task.estado === "en_proceso"
            ? "st-en_proceso"
            : (task.estado === "devuelta" ? "st-devuelta" : "");

        const ayudantesHtml = Array.isArray(task.ayudantes) && task.ayudantes.length
            ? `<div class="tt-ay-list">
                <strong>Ayudantes (${prog.listos}/${prog.total} listos):</strong>
                ${task.ayudantes.map((a) => `
                    <div>
                        ${a.listo ? "✅" : "⏳"} <strong>${escapeHtml(a.nombre)}</strong>
                        ${a.parteAsignada ? `· ${escapeHtml(a.parteAsignada)}` : ""}
                        ${a.notaAvance ? `<span style="color:#475569;"> — "${escapeHtml(a.notaAvance)}"</span>` : ""}
                    </div>
                `).join("")}
            </div>`
            : "";

        return `
            <article class="tt-compact-card sem-${escapeHtml(sem)} ${extraStateCls} ${expanded ? "is-expanded" : ""}" data-task-id="${escapeHtml(task.id)}">
                <div class="tt-c-head" data-tt-toggle="${escapeHtml(task.id)}">
                    <div class="tt-c-row1">
                        <div class="tt-c-title">${escapeHtml(task.titulo)}</div>
                        <div class="tt-c-pills">
                            ${isAyudanteTag ? `<span class="tt-badge ayudante">Ayudante</span>` : ""}
                            ${task.prioridad === "Urgente" ? `<span class="tt-badge urgente">Urgente</span>` : ""}
                            <span class="tt-badge ${escapeHtml(statusBadgeCls)}">${escapeHtml(statusBadgeTxt)}</span>
                        </div>
                    </div>
                    <div class="tt-c-row2">
                        <div class="tt-c-meta">
                            <span>📅 ${escapeHtml(task.fechaCompromiso || "Sin fecha")}</span>
                            ${task.estado === "en_proceso" && (sem === "vencida" || sem === "para_hoy") ? `<span class="tt-badge ${escapeHtml(sem)}">${escapeHtml(SEMAFORO_LABEL[sem])}</span>` : ""}
                            ${photoUrl ? `<span class="tt-badge foto">📷 Foto</span>` : ""}
                        </div>
                        <button type="button" class="tt-c-toggle" data-tt-toggle="${escapeHtml(task.id)}" aria-expanded="${expanded ? "true" : "false"}">
                            <span>${expanded ? "Ocultar" : "Detalle"}</span>
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                        </button>
                    </div>
                </div>

                ${task.estado === "devuelta" && task.observacionSupervisor ? `
                    <div class="tt-c-obs-bar">🔎 Gerencia: ${escapeHtml(task.observacionSupervisor)}</div>
                ` : ""}

                <div class="tt-c-details">
                    ${task.objetivo ? `<div><strong>Objetivo:</strong> ${escapeHtml(task.objetivo)}</div>` : ""}
                    ${task.liderNota ? `<div><strong>📌 Parte del Líder:</strong> ${escapeHtml(task.liderNota)}</div>` : ""}
                    ${ayudantesHtml}
                    ${task.observacionSupervisor && task.estado !== "devuelta" ? `<div class="tt-c-obs-bar">🔎 Gerencia: ${escapeHtml(task.observacionSupervisor)}</div>` : ""}
                    ${task.notaLiderCierre && !canLiderClose ? `<div style="color:#1e40af;"><strong>📝 Nota de cierre:</strong> ${escapeHtml(task.notaLiderCierre)}</div>` : ""}

                    ${allowPhotoEvidence && canLiderClose ? renderPhotoUploaderHtml(task) : renderPhotoPreviewOnlyHtml(task)}

                    ${canAyudanteMark ? `
                        <div style="display:flex; flex-direction:column; gap:6px;">
                            <input type="text" class="tt-input" data-ay-nota="${escapeHtml(task.id)}" value="${escapeHtml(miAyudante.notaAvance || "")}" placeholder="Nota breve de avance...">
                            <button type="button" class="tt-btn ${miAyudante.listo ? "" : "tt-btn-ok"}" data-action="ayudante-listo" data-id="${escapeHtml(task.id)}">
                                ${miAyudante.listo ? "✓ Parte marcada lista" : "✓ Mi parte lista"}
                            </button>
                        </div>
                    ` : ""}

                    ${canLiderClose ? `
                        <div style="display:flex; flex-direction:column; gap:6px;">
                            <input type="text" class="tt-input" data-lider-nota="${escapeHtml(task.id)}" value="${escapeHtml(task.notaLiderCierre || "")}" placeholder="Nota de cierre${prog.todosListos ? " (opcional)" : " (obligatoria si faltan ayudantes)"}">
                            <div class="tt-c-actions ${canLiderStart ? "" : "single-col"}">
                                ${canLiderStart ? `<button type="button" class="tt-btn tt-btn-proc" data-action="lider-en-proceso" data-id="${escapeHtml(task.id)}">En proceso</button>` : ""}
                                <button type="button" class="tt-btn tt-btn-primary" data-action="lider-terminar" data-id="${escapeHtml(task.id)}">Terminada / Lista para revisar</button>
                            </div>
                            ${overrideTaskId === task.id && !prog.todosListos ? `
                                <div style="font-size:0.76rem; color:#b45309; background:#fef3c7; padding:8px; border-radius:8px;">
                                    Faltan ${prog.total - prog.listos} ayudante(s) por marcar su parte lista. Captura una nota de cierre y presiona:
                                    <button type="button" class="tt-btn tt-btn-warn" data-action="lider-confirmar-override" data-id="${escapeHtml(task.id)}" style="margin-top:6px;">Confirmar envío a revisión</button>
                                </div>
                            ` : ""}
                        </div>
                    ` : ""}
                </div>
            </article>
        `;
    };

    const renderTaskCard = (task, { isAyudanteTag = false } = {}) => {
        if (compactMobile && !isSupervisor) {
            return renderCompactTaskCard(task, { isAyudanteTag });
        }
        const sem = clasificarSemaforoTarea(task, todayISO());
        const prog = getAyudantesProgress(task);
        const isLider = task.liderId === rolId;
        const miAyudante = Array.isArray(task.ayudantes)
            ? task.ayudantes.find((a) => a && a.id === rolId)
            : null;
        const canAyudanteMark = Boolean(miAyudante && task.estado !== "aprobada" && task.estado !== "lista_para_revisar");
        const canLiderStart = Boolean((isLider || (!isSupervisor && task.liderId === rolId)) && (task.estado === "pendiente" || task.estado === "devuelta"));
        const canLiderClose = Boolean((isLider || (!isSupervisor && task.liderId === rolId)) && (task.estado === "pendiente" || task.estado === "en_proceso" || task.estado === "devuelta"));
        const canSupervisorReview = Boolean(isSupervisor && task.estado === "lista_para_revisar");
        const photoUrl = getTaskPhotoUrl(task);

        const ayudantesHtml = Array.isArray(task.ayudantes) && task.ayudantes.length
            ? `<div class="tt-ay-list">
                <strong>Ayudantes (${prog.listos}/${prog.total} listos):</strong>
                ${task.ayudantes.map((a) => `
                    <div>
                        ${a.listo ? "✅" : "⏳"} <strong>${escapeHtml(a.nombre)}</strong>
                        ${a.parteAsignada ? `· ${escapeHtml(a.parteAsignada)}` : ""}
                        ${a.notaAvance ? `<span style="color:#475569;"> — "${escapeHtml(a.notaAvance)}"</span>` : ""}
                    </div>
                `).join("")}
            </div>`
            : "";

        return `
            <div class="tt-card sem-${escapeHtml(sem)}" data-task-id="${escapeHtml(task.id)}">
                <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; flex-wrap:wrap;">
                    <div>
                        <strong style="font-size:0.94rem;">${escapeHtml(task.titulo)}</strong>
                        <div style="font-size:0.75rem; color:#475569; margin-top:2px;">
                            Líder: <strong>${escapeHtml(task.liderNombre || getParticipanteNombre(task.liderId))}</strong>
                            · Compromiso: <strong>${escapeHtml(task.fechaCompromiso || "-")}</strong>
                        </div>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:4px;">
                        ${isAyudanteTag ? `<span class="tt-badge ayudante">Ayudante</span>` : ""}
                        ${task.prioridad === "Urgente" ? `<span class="tt-badge urgente">Urgente</span>` : ""}
                        ${task.estado === "en_proceso" ? `<span class="tt-badge en_proceso">${escapeHtml(TASK_STATUS_LABELS.en_proceso)}</span>` : ""}
                        ${task.estado === "devuelta" ? `<span class="tt-badge devuelta">${escapeHtml(TASK_STATUS_LABELS.devuelta)}</span>` : ""}
                        ${photoUrl ? `<span class="tt-badge foto">📷 Foto</span>` : ""}
                        <span class="tt-badge ${escapeHtml(sem)}">${escapeHtml(SEMAFORO_LABEL[sem] || sem)}</span>
                    </div>
                </div>
                ${task.objetivo ? `<div style="font-size:0.82rem; color:#334155;">${escapeHtml(task.objetivo)}</div>` : ""}
                ${task.liderNota ? `<div style="font-size:0.76rem; color:#0f172a;">📌 Parte Líder: ${escapeHtml(task.liderNota)}</div>` : ""}
                ${ayudantesHtml}
                ${task.notaLiderCierre ? `<div style="font-size:0.76rem; color:#1e40af;">📝 Cierre Líder: ${escapeHtml(task.notaLiderCierre)}</div>` : ""}
                ${task.observacionSupervisor ? `<div style="font-size:0.76rem; color:#b45309;">🔎 Gerencia: ${escapeHtml(task.observacionSupervisor)}</div>` : ""}
                ${allowPhotoEvidence && canLiderClose ? renderPhotoUploaderHtml(task) : renderPhotoPreviewOnlyHtml(task)}

                ${canAyudanteMark ? `
                    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; padding-top:4px;">
                        <input type="text" class="tt-input" style="flex:1; min-width:160px;" data-ay-nota="${escapeHtml(task.id)}" value="${escapeHtml(miAyudante.notaAvance || "")}" placeholder="Nota breve de avance...">
                        <button type="button" class="tt-btn ${miAyudante.listo ? "" : "tt-btn-ok"}" data-action="ayudante-listo" data-id="${escapeHtml(task.id)}">
                            ${miAyudante.listo ? "✓ Parte marcada lista" : "✓ Mi parte lista"}
                        </button>
                    </div>
                ` : ""}

                ${canLiderClose ? `
                    <div style="display:flex; flex-direction:column; gap:6px; padding-top:4px;">
                        <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
                            <input type="text" class="tt-input" style="flex:1; min-width:160px;" data-lider-nota="${escapeHtml(task.id)}" value="${escapeHtml(task.notaLiderCierre || "")}" placeholder="Nota de cierre del Líder${prog.todosListos ? " (opcional)" : " (obligatoria si faltan ayudantes)"}">
                            ${canLiderStart ? `<button type="button" class="tt-btn tt-btn-proc" data-action="lider-en-proceso" data-id="${escapeHtml(task.id)}">En proceso</button>` : ""}
                            <button type="button" class="tt-btn tt-btn-primary" data-action="lider-terminar" data-id="${escapeHtml(task.id)}">Terminada / Lista para revisar</button>
                        </div>
                        ${overrideTaskId === task.id && !prog.todosListos ? `
                            <div style="font-size:0.76rem; color:#b45309; background:#fef3c7; padding:8px; border-radius:8px;">
                                Faltan ${prog.total - prog.listos} ayudante(s) por marcar su parte lista. Captura una nota de cierre y presiona:
                                <button type="button" class="tt-btn tt-btn-warn" data-action="lider-confirmar-override" data-id="${escapeHtml(task.id)}" style="margin-left:6px;">Confirmar envío a revisión</button>
                            </div>
                        ` : ""}
                    </div>
                ` : ""}

                ${canSupervisorReview ? `
                    <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center; padding-top:4px;">
                        <input type="text" class="tt-input" style="flex:1; min-width:160px;" data-sup-obs="${escapeHtml(task.id)}" placeholder="Observación de revisión (obligatoria si se regresa)...">
                        <button type="button" class="tt-btn tt-btn-ok" data-action="sup-aprobar" data-id="${escapeHtml(task.id)}">✓ Aprobar y cerrar</button>
                        <button type="button" class="tt-btn tt-btn-warn" data-action="sup-regresar" data-id="${escapeHtml(task.id)}">↩ Regresar</button>
                    </div>
                ` : ""}
            </div>
        `;
    };

    const render = () => {
        const hoy = todayISO();
        const summary = buildGerenciaTasksSummary(tasks, hoy);
        const visibleTasks = filterTasksForView(tasks, {
            rolId,
            isSupervisor,
            includeClosed: !hideHistory && (viewTab === "historial" || showHistSearch),
            fromISO: !hideHistory && showHistSearch ? histQuery.fromISO : "",
            toISO: !hideHistory && showHistSearch ? histQuery.toISO : "",
            text: !hideHistory && showHistSearch ? histQuery.text : ""
        });

        let bodyHtml = "";
        if (isSupervisor && viewTab === "por_persona" && !showHistSearch) {
            bodyHtml = summary.porPersona.length
                ? summary.porPersona.map((p) => `
                    <div class="tt-card" style="background:#f8fafc;">
                        <div class="tt-person-head">
                            <div>
                                <strong>${escapeHtml(p.nombre)}</strong>
                                <span style="font-size:0.74rem; color:#64748b;"> · ${escapeHtml(p.area)}</span>
                            </div>
                            <div style="display:flex; flex-wrap:wrap; gap:4px;">
                                <span class="tt-badge vencida">Vencidas: ${p.vencidas}</span>
                                <span class="tt-badge para_hoy">Hoy: ${p.paraHoy}</span>
                                <span class="tt-badge proxima">Próx: ${p.proximas}</span>
                                <span class="tt-badge por_revisar">Revisar: ${p.porRevisar}</span>
                                ${p.comoAyudante ? `<span class="tt-badge ayudante">Ayudante en ${p.comoAyudante}</span>` : ""}
                            </div>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:8px;">
                            ${p.tareas.filter((t) => t.estado !== "aprobada").map((t) => renderTaskCard(t, { isAyudanteTag: t.esAyudante })).join("") || `<div style="font-size:0.78rem; color:#64748b;">Sin tareas abiertas.</div>`}
                        </div>
                    </div>
                `).join("")
                : `<div class="tt-card">No hay tareas registradas todavía.</div>`;
        } else {
            bodyHtml = visibleTasks.length
                ? visibleTasks.map((t) => renderTaskCard(t, {
                    isAyudanteTag: !isSupervisor && t.liderId !== rolId
                })).join("")
                : `<div class="tt-card" style="color:#64748b; font-size:0.84rem;">${hideHistory ? "No tienes tareas pendientes de Gerencia." : "No hay tareas para mostrar en este filtro."}</div>`;
        }

        const lbTask = lightboxTaskId ? tasks.find((t) => t.id === lightboxTaskId) : null;
        const lbPhoto = lbTask ? getTaskPhotoUrl(lbTask) : "";
        const lightboxHtml = lbTask && lbPhoto
            ? `
                <div class="tt-lightbox" data-tt-action="close-lightbox-backdrop" role="dialog" aria-modal="true" aria-label="Evidencia fotográfica">
                    <div class="tt-lightbox-inner">
                        <div class="tt-lightbox-head">
                            <strong style="font-size:0.88rem; color:#0f172a;">${escapeHtml(lbTask.titulo)}</strong>
                            <button type="button" class="tt-btn" data-tt-action="close-lightbox" aria-label="Cerrar imagen">✕ Cerrar</button>
                        </div>
                        <img src="${escapeHtml(lbPhoto)}" alt="Evidencia fotográfica ampliada" class="tt-lightbox-img">
                    </div>
                </div>
            `
            : "";

        container.innerHTML = `
            <div class="tt-wrap">
                <div class="tt-toolbar">
                    <div class="tt-title-row">
                        <h3 class="tt-h">${isSupervisor ? "Tareas y Compromisos del Equipo" : "Mis Tareas"}</h3>
                        <span class="tt-sync-meta" id="ttSyncMeta">${escapeHtml(poller.getLastUpdatedText())}</span>
                    </div>
                    <div class="tt-btn-row">
                        ${hideRefreshBtn ? "" : `<button type="button" class="tt-btn" data-tt-action="refresh">Actualizar ahora</button>`}
                        ${hideHistory ? "" : `<button type="button" class="tt-btn" data-tt-action="toggle-hist">Buscador de fechas anteriores</button>`}
                        ${isSupervisor ? `<button type="button" class="tt-btn tt-btn-primary" data-tt-action="toggle-create">+ Nueva Tarea</button>` : ""}
                    </div>
                </div>

                ${isSupervisor ? `
                    <div class="tt-kpi-strip">
                        <div class="tt-kpi"><div class="tt-kpi-num">${summary.totales.total}</div><div class="tt-kpi-lbl">Abiertas</div></div>
                        <div class="tt-kpi vencida"><div class="tt-kpi-num">${summary.totales.vencidas}</div><div class="tt-kpi-lbl">Vencidas</div></div>
                        <div class="tt-kpi para_hoy"><div class="tt-kpi-num">${summary.totales.paraHoy}</div><div class="tt-kpi-lbl">Para hoy</div></div>
                        <div class="tt-kpi proxima"><div class="tt-kpi-num">${summary.totales.proximas}</div><div class="tt-kpi-lbl">Próximas</div></div>
                        <div class="tt-kpi por_revisar"><div class="tt-kpi-num">${summary.totales.porRevisar}</div><div class="tt-kpi-lbl">Por revisar</div></div>
                    </div>
                    <div class="tt-tabs">
                        <button type="button" class="tt-tab ${viewTab === "por_persona" ? "active" : ""}" data-tt-tab="por_persona">Por persona</button>
                        <button type="button" class="tt-tab ${viewTab === "todas" ? "active" : ""}" data-tt-tab="todas">Todas abiertas</button>
                        ${hideHistory ? "" : `<button type="button" class="tt-tab ${viewTab === "historial" ? "active" : ""}" data-tt-tab="historial">Aprobadas / Cerradas</button>`}
                    </div>
                ` : ""}

                ${showCreateForm && isSupervisor ? `
                    <form class="tt-form-box" id="ttCreateForm">
                        <strong>Asignar Nueva Tarea de Equipo (Solo Gerencia)</strong>
                        <input type="text" class="tt-input" name="titulo" required placeholder="Título de la tarea o compromiso *">
                        <textarea class="tt-textarea" name="objetivo" rows="2" placeholder="Objetivo general / indicaciones..."></textarea>
                        <div class="tt-grid-2">
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Líder responsable *</label>
                                <select class="tt-select" name="liderId" required>
                                    <option value="">Seleccionar líder...</option>
                                    ${PARTICIPANTES_EQUIPO.filter((p) => !p.esSupervisor).map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)}</option>`).join("")}
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Fecha compromiso *</label>
                                <input type="date" class="tt-input" name="fechaCompromiso" value="${escapeHtml(hoy)}" required>
                            </div>
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Prioridad</label>
                                <select class="tt-select" name="prioridad">
                                    <option value="Normal">Normal</option>
                                    <option value="Urgente">Urgente</option>
                                </select>
                            </div>
                            <div>
                                <label style="font-size:0.74rem; font-weight:700;">Parte del Líder (opcional)</label>
                                <input type="text" class="tt-input" name="liderNota" placeholder="Actividad específica del líder...">
                            </div>
                        </div>
                        <div>
                            <label style="font-size:0.74rem; font-weight:700; display:block; margin-bottom:4px;">Ayudantes (opcional)</label>
                            <div class="tt-ay-chips">${renderAyudantesCheckboxes()}</div>
                        </div>
                        <input type="hidden" name="origenIdeaId" value="">
                        <div style="display:flex; justify-content:flex-end; gap:8px;">
                            <button type="button" class="tt-btn" data-tt-action="cancel-create">Cancelar</button>
                            <button type="submit" class="tt-btn tt-btn-primary">Guardar y Asignar</button>
                        </div>
                    </form>
                ` : ""}

                ${!hideHistory && showHistSearch ? `
                    <div class="tt-hist-box">
                        <strong style="font-size:0.82rem;">Buscador de fechas anteriores (Tareas cerradas / historial)</strong>
                        <div class="tt-grid-2">
                            <input type="date" class="tt-input" id="ttHistFrom" value="${escapeHtml(histQuery.fromISO)}">
                            <input type="date" class="tt-input" id="ttHistTo" value="${escapeHtml(histQuery.toISO)}">
                            <input type="text" class="tt-input" id="ttHistText" value="${escapeHtml(histQuery.text)}" placeholder="Buscar título, líder...">
                        </div>
                        <div style="display:flex; justify-content:flex-end; gap:6px;">
                            <button type="button" class="tt-btn" data-tt-action="hist-clear">Limpiar</button>
                            <button type="button" class="tt-btn tt-btn-primary" data-tt-action="hist-apply">Buscar historial</button>
                        </div>
                    </div>
                ` : ""}

                <div class="tt-msg-fb">${escapeHtml(feedbackMsg)}</div>
                <div style="display:flex; flex-direction:column; gap:10px;">${bodyHtml}</div>
                ${lightboxHtml}
            </div>
        `;
    };

    const loadTasks = async () => {
        if (!rtdbClient) return tasks;
        const raw = await rtdbClient.getVal(TEAM_TASKS_NODE, {});
        tasks = toTasksArray(raw);
        if (typeof config.onTasksLoaded === "function") {
            try { config.onTasksLoaded(tasks, buildGerenciaTasksSummary(tasks, todayISO())); } catch { /* noop */ }
        }
        render();
        return tasks;
    };

    const poller = createPeriodicPoller({
        intervalMs: config.pollIntervalMs || 90000,
        onTick: loadTasks,
        onStateChange: (st) => {
            const el = container.querySelector("#ttSyncMeta");
            if (el) el.textContent = st.lastUpdatedText;
        }
    });

    const handleChange = async (e) => {
        const input = e.target.closest("[data-photo-input]");
        if (!input || !allowPhotoEvidence || !rtdbClient) return;
        const id = input.dataset.photoInput;
        const task = tasks.find((t) => t.id === id);
        const file = input.files?.[0];
        if (!task || !file) return;
        if (task.liderId !== rolId && !isSupervisor) {
            feedbackMsg = "Solo el Líder responsable puede subir evidencia fotográfica.";
            render();
            return;
        }
        try {
            feedbackMsg = "Procesando foto...";
            render();
            const dataUrl = await compressImageFileToDataUrl(file, {
                maxDim: 900,
                quality: 0.68,
                maxBytes: 120 * 1024
            });
            const ahora = Date.now();
            pendingPhotos.set(id, { dataUrl, ts: ahora });
            await rtdbClient.updatePaths({
                [`${TEAM_TASKS_NODE}/${id}/evidenciaFoto`]: dataUrl,
                [`${TEAM_TASKS_NODE}/${id}/evidenciaFotoTs`]: ahora,
                [`${TEAM_TASKS_NODE}/${id}/actualizadoTs`]: ahora
            });
            task.evidenciaFoto = dataUrl;
            task.evidenciaFotoTs = ahora;
            feedbackMsg = "Foto de evidencia guardada.";
            await poller.refreshNow({ force: true });
        } catch (err) {
            feedbackMsg = err?.message || "No se pudo procesar la foto.";
            render();
        }
    };

    const handleClick = async (e) => {
        const photoViewBtn = e.target.closest("[data-photo-view]");
        if (photoViewBtn) {
            lightboxTaskId = photoViewBtn.dataset.photoView || "";
            render();
            return;
        }
        if (e.target.dataset?.ttAction === "close-lightbox-backdrop" || e.target.closest('[data-tt-action="close-lightbox"]')) {
            lightboxTaskId = "";
            render();
            return;
        }
        const toggleEl = e.target.closest("[data-tt-toggle]");
        if (toggleEl) {
            const tid = toggleEl.dataset.ttToggle;
            if (tid) {
                if (expandedIds.has(tid)) expandedIds.delete(tid);
                else expandedIds.add(tid);
                render();
            }
            return;
        }
        const tabBtn = e.target.closest("[data-tt-tab]");
        if (tabBtn) {
            viewTab = tabBtn.dataset.ttTab;
            render();
            return;
        }
        const ttAction = e.target.closest("[data-tt-action]")?.dataset?.ttAction;
        if (ttAction === "refresh") {
            feedbackMsg = "";
            await poller.refreshNow();
            return;
        }
        if (ttAction === "toggle-create" && isSupervisor) {
            showCreateForm = !showCreateForm;
            render();
            return;
        }
        if (ttAction === "cancel-create") {
            showCreateForm = false;
            render();
            return;
        }
        if (ttAction === "toggle-hist" && !hideHistory) {
            showHistSearch = !showHistSearch;
            render();
            return;
        }
        if (ttAction === "hist-apply") {
            histQuery = {
                fromISO: container.querySelector("#ttHistFrom")?.value || "",
                toISO: container.querySelector("#ttHistTo")?.value || "",
                text: container.querySelector("#ttHistText")?.value || ""
            };
            render();
            return;
        }
        if (ttAction === "hist-clear") {
            histQuery = { fromISO: "", toISO: "", text: "" };
            render();
            return;
        }

        const btn = e.target.closest("[data-action]");
        if (!btn) return;
        const action = btn.dataset.action;
        const id = btn.dataset.id;
        const task = tasks.find((t) => t.id === id);
        if (!task || !rtdbClient) return;

        try {
            feedbackMsg = "";
            if (action === "ayudante-listo") {
                const esAyudanteEnTarea = Array.isArray(task.ayudantes) && task.ayudantes.some((a) => a && a.id === rolId);
                if (!esAyudanteEnTarea) {
                    feedbackMsg = "Solo un ayudante asignado puede marcar su parte lista.";
                    render();
                    return;
                }
                const nota = container.querySelector(`[data-ay-nota="${id}"]`)?.value || "";
                const updatedAys = applyAyudanteProgress(task, rolId, { listo: true, notaAvance: nota });
                await rtdbClient.updatePaths({
                    [`${TEAM_TASKS_NODE}/${id}/ayudantes`]: updatedAys,
                    [`${TEAM_TASKS_NODE}/${id}/actualizadoTs`]: Date.now()
                });
                feedbackMsg = "Tu parte fue marcada como lista.";
                await poller.refreshNow({ force: true });
            } else if (action === "lider-en-proceso") {
                if (task.liderId !== rolId && !isSupervisor) {
                    feedbackMsg = "Solo el Líder asignado puede marcar esta tarea En proceso.";
                    render();
                    return;
                }
                await rtdbClient.updatePaths({
                    [`${TEAM_TASKS_NODE}/${id}/estado`]: "en_proceso",
                    [`${TEAM_TASKS_NODE}/${id}/actualizadoTs`]: Date.now()
                });
                feedbackMsg = "Tarea marcada En proceso.";
                await poller.refreshNow({ force: true });
            } else if (action === "lider-terminar" || action === "lider-confirmar-override") {
                if (task.liderId !== rolId && !isSupervisor) {
                    feedbackMsg = "Solo el Líder asignado (o Gerencia) puede marcar esta tarea como lista para revisar.";
                    render();
                    return;
                }
                const notaCierre = container.querySelector(`[data-lider-nota="${id}"]`)?.value || "";
                const check = canLeaderMarkComplete(task, {
                    confirmOverride: action === "lider-confirmar-override",
                    notaLiderCierre: notaCierre
                });
                if (!check.allowed) {
                    overrideTaskId = id;
                    feedbackMsg = check.reason;
                    render();
                    return;
                }
                overrideTaskId = "";
                const ahora = Date.now();
                const updates = {
                    [`${TEAM_TASKS_NODE}/${id}/estado`]: "lista_para_revisar",
                    [`${TEAM_TASKS_NODE}/${id}/notaLiderCierre`]: notaCierre.trim(),
                    [`${TEAM_TASKS_NODE}/${id}/overrideSinAyudantes`]: Boolean(check.overrideSinAyudantes),
                    [`${TEAM_TASKS_NODE}/${id}/actualizadoTs`]: ahora
                };
                const pendingPhoto = pendingPhotos.get(id);
                if (pendingPhoto?.dataUrl) {
                    updates[`${TEAM_TASKS_NODE}/${id}/evidenciaFoto`] = pendingPhoto.dataUrl;
                    updates[`${TEAM_TASKS_NODE}/${id}/evidenciaFotoTs`] = pendingPhoto.ts || ahora;
                }
                await rtdbClient.updatePaths(updates);
                pendingPhotos.delete(id);
                feedbackMsg = "Tarea enviada a revisión de Gerencia.";
                await poller.refreshNow({ force: true });
            } else if (action === "sup-aprobar" && isSupervisor) {
                await rtdbClient.updatePaths({
                    [`${TEAM_TASKS_NODE}/${id}`]: null
                });
                pendingPhotos.delete(id);
                expandedIds.delete(id);
                if (lightboxTaskId === id) lightboxTaskId = "";
                feedbackMsg = "Tarea aprobada y eliminada.";
                await poller.refreshNow({ force: true });
            } else if (action === "sup-regresar" && isSupervisor) {
                const obs = (container.querySelector(`[data-sup-obs="${id}"]`)?.value || "").trim();
                if (!obs) {
                    feedbackMsg = "Escribe una observación para regresar la tarea.";
                    render();
                    return;
                }
                await rtdbClient.updatePaths({
                    [`${TEAM_TASKS_NODE}/${id}/estado`]: "devuelta",
                    [`${TEAM_TASKS_NODE}/${id}/observacionSupervisor`]: obs,
                    [`${TEAM_TASKS_NODE}/${id}/actualizadoTs`]: Date.now()
                });
                feedbackMsg = "Tarea regresada con observaciones.";
                await poller.refreshNow({ force: true });
            }
        } catch (err) {
            feedbackMsg = err?.message || "No se pudo actualizar la tarea.";
            render();
        }
    };

    const handleSubmit = async (e) => {
        if (!e.target.matches("#ttCreateForm")) return;
        e.preventDefault();
        if (!isSupervisor || !rtdbClient) return;
        const form = e.target;
        const ayudantes = Array.from(form.querySelectorAll('input[name="ttAyudantePick"]:checked')).map((el) => ({
            id: el.value,
            nombre: el.dataset.nombre || getParticipanteNombre(el.value)
        }));
        try {
            const payload = buildNewTaskPayload({
                titulo: form.querySelector('[name="titulo"]')?.value || "",
                objetivo: form.querySelector('[name="objetivo"]')?.value || "",
                liderId: form.querySelector('[name="liderId"]')?.value || "",
                fechaCompromiso: form.querySelector('[name="fechaCompromiso"]')?.value || "",
                prioridad: form.querySelector('[name="prioridad"]')?.value || "Normal",
                liderNota: form.querySelector('[name="liderNota"]')?.value || "",
                origenIdeaId: form.querySelector('[name="origenIdeaId"]')?.value || null,
                ayudantes,
                actorRole: rolId || "admin:main"
            });
            const newId = await rtdbClient.pushItem(TEAM_TASKS_NODE, payload);
            if (payload.origenIdeaId && typeof config.onIdeaConverted === "function") {
                try { await config.onIdeaConverted(payload.origenIdeaId, newId); } catch { /* noop */ }
            }
            showCreateForm = false;
            feedbackMsg = "Tarea asignada correctamente.";
            await poller.refreshNow({ force: true });
        } catch (err) {
            feedbackMsg = err?.message || "No se pudo crear la tarea.";
            render();
        }
    };

    container.addEventListener("click", handleClick);
    container.addEventListener("change", handleChange);
    container.addEventListener("submit", handleSubmit);

    const openCreateForm = (prefill = {}) => {
        if (!isSupervisor) return false;
        showCreateForm = true;
        render();
        const form = container.querySelector("#ttCreateForm");
        if (form && prefill) {
            if (prefill.titulo && form.querySelector('[name="titulo"]')) form.querySelector('[name="titulo"]').value = prefill.titulo;
            if (prefill.objetivo && form.querySelector('[name="objetivo"]')) form.querySelector('[name="objetivo"]').value = prefill.objetivo;
            if (prefill.liderId && form.querySelector('[name="liderId"]')) form.querySelector('[name="liderId"]').value = prefill.liderId;
            if (prefill.fechaCompromiso && form.querySelector('[name="fechaCompromiso"]')) form.querySelector('[name="fechaCompromiso"]').value = prefill.fechaCompromiso;
            if (prefill.origenIdeaId && form.querySelector('[name="origenIdeaId"]')) form.querySelector('[name="origenIdeaId"]').value = prefill.origenIdeaId;
        }
        return true;
    };

    if (config.prefillTask && isSupervisor) {
        openCreateForm(config.prefillTask);
    } else {
        render();
    }
    poller.start();

    return {
        refresh: () => poller.refreshNow({ force: true }),
        openCreateForm,
        getTasks: () => tasks,
        getSummary: () => buildGerenciaTasksSummary(tasks, todayISO()),
        destroy: () => {
            poller.stop();
            container.removeEventListener("click", handleClick);
            container.removeEventListener("change", handleChange);
            container.removeEventListener("submit", handleSubmit);
        }
    };
}
