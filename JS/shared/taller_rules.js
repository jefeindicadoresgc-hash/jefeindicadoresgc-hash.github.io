// Shared Taller rules: day visibility, Encargado trays, Mechanic queue, 1.5h maintenance delay & Pause/Reprogram flow
import { parseDMYInt, normalizeText, todayDMY } from "./firebase_sync.js";

export const MAINTENANCE_DELAY_LIMIT_MS = 5400000; // 1.5 hours (90 minutes)

export const PAUSE_REASON_DIAGNOSTIC = "Requiere más tiempo diagnóstico";

export const PAUSE_REASONS = [
    "Esperando refacciones",
    "Esperando autorización",
    "Hallazgo adicional",
    PAUSE_REASON_DIAGNOSTIC
];

function normalizeTechId(val) {
    const s = String(val ?? "").trim().toLowerCase();
    return s.startsWith("taller:") ? s.slice(7) : s;
}

function horaAMinutos(hora) {
    const m = String(hora ?? "").match(/(\d{1,2}):(\d{2})/);
    if (!m) return 9999;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function esCitaVisibleParaTaller(cita, hoyDate = new Date(), role = "tecnico") {
    if (!cita || typeof cita !== "object") return false;
    const roleNorm = String(role || "tecnico").trim().toLowerCase();
    if (roleNorm === "citas" || roleNorm === "citas:control" || roleNorm === "gerencia" || roleNorm === "admin" || roleNorm === "admin:main") {
        return true;
    }

    const todayInt = parseDMYInt(hoyDate);
    const fechaRaw = cita.Fecha || cita.fecha || "";
    const fechaInt = parseDMYInt(fechaRaw);
    if (fechaInt > 0) {
        return fechaInt <= todayInt;
    }
    return Boolean(cita.es_adicional === true);
}

export function clasificarTrabajoEncargado(cita, hoyDate = new Date()) {
    if (!cita || typeof cita !== "object" || cita.oculto) return null;
    if (!esCitaVisibleParaTaller(cita, hoyDate, "jefe")) return null;
    if (cita.estado_taller === "archivado") return null;
    if (cita.asistio === "No") return null;

    if (cita.estado_taller === "terminado") return "terminado";

    const llego = cita.asistio === "Sí" || cita.asistio === "Si" || cita.es_adicional === true;
    if (!llego) {
        const todayInt = parseDMYInt(hoyDate);
        const fechaInt = parseDMYInt(cita.Fecha || cita.fecha || "");
        if (fechaInt === todayInt) return "preprogramado";
        return null;
    }

    const tec = normalizeTechId(cita.tecnico);
    if (!tec) return "listo_para_trabajar";
    return "en_bahia";
}

export function clasificarColaMecanico(trabajos, techId, hoyDate = new Date(), { maxCola = 3 } = {}) {
    const targetTech = normalizeTechId(techId);
    const colaCap = Math.min(3, Math.max(2, Number(maxCola) || 3));

    if (!targetTech || !trabajos) {
        return { actual: null, enCola: [], otrosPendientes: [], totalPendientes: 0 };
    }

    const entries = Array.isArray(trabajos)
        ? trabajos.map((item, idx) => ({
            ...(item || {}),
            key: item?.key || item?.id || String(idx)
        }))
        : Object.entries(trabajos).map(([key, item]) => ({
            ...(item || {}),
            key: item?.key || key
        }));

    const activos = entries.filter((t) => {
        if (!t || t.oculto) return false;
        if (!esCitaVisibleParaTaller(t, hoyDate, "tecnico")) return false;
        if (t.asistio === "No") return false;
        if (t.asistio !== "Sí" && t.asistio !== "Si" && t.es_adicional !== true) return false;
        if (normalizeTechId(t.tecnico) !== targetTech) return false;
        if (t.estado_taller === "terminado" || t.estado_taller === "archivado") return false;
        return true;
    });

    const rankEstado = (est) => {
        if (est === "confirmado") return 0;
        if (est === "pausado") return 1;
        return 2; // asignado / pendiente
    };

    activos.sort((a, b) => {
        const ra = rankEstado(a.estado_taller);
        const rb = rankEstado(b.estado_taller);
        if (ra !== rb) return ra - rb;
        const ta = Number(a.ts_confirmacion || a.ts_asignacion || 0);
        const tb = Number(b.ts_confirmacion || b.ts_asignacion || 0);
        if (ta !== tb) return ta - tb;
        return horaAMinutos(a.Hora || a.hora) - horaAMinutos(b.Hora || b.hora);
    });

    const actual = activos.length > 0 ? activos[0] : null;
    const resto = activos.slice(1);
    const enCola = resto.slice(0, colaCap);
    const otrosPendientes = resto.slice(colaCap);

    return {
        actual,
        enCola,
        otrosPendientes,
        totalPendientes: activos.length
    };
}

export function esCategoriaMantenimiento(categoria) {
    return normalizeText(categoria).includes("MANTENIMIENTO");
}

export function evaluarAtrasoMantenimiento(cita, nowMs = Date.now()) {
    if (!cita || typeof cita !== "object") {
        return { atrasado: false, minutosTranscurridos: 0 };
    }
    if (!esCategoriaMantenimiento(cita.categoria)) {
        return { atrasado: false, minutosTranscurridos: 0 };
    }
    if (cita.estado_taller !== "confirmado") {
        return { atrasado: false, minutosTranscurridos: 0 };
    }

    const baseMs = Math.max(0, Number(cita.tiempo_trabajado_ms || 0) || 0);
    const refIni = Number(cita.ts_ultimo_inicio || cita.ts_confirmacion || 0) || 0;
    const sliceMs = (refIni > 0 && nowMs > refIni) ? (nowMs - refIni) : 0;
    const totalMs = baseMs + sliceMs;
    const minutosTranscurridos = Math.round(totalMs / 60000);

    return {
        atrasado: totalMs > MAINTENANCE_DELAY_LIMIT_MS,
        minutosTranscurridos
    };
}

export function canAlertCitasFromPause(pauseRecord) {
    return Boolean(pauseRecord && pauseRecord.requiereMasTiempoDiagnostico === true);
}

export function resolverAsesorIdDesdeCita(cita) {
    const ase = normalizeText(cita?.Asesor || cita?.asesor || cita?.asesorNombre || "");
    if (ase.includes("JARED")) return "asesor:jared";
    if (ase.includes("EUGENIA")) return "asesor:eugenia";
    return String(cita?.asesorId || "").trim();
}

export function buildPausePayload({
    id = "",
    folio = "",
    trabajoKey = "",
    nodoOrigen = "citas_diarias",
    cliente = "",
    vehiculo = "",
    placas = "",
    asesorId = "",
    asesorNombre = "",
    tecnicoId = "",
    tecnicoNombre = "",
    motivo = "",
    requiereMasTiempoDiagnostico = null,
    comentarioTecnico = "",
    fechaSolicitada = "",
    creadoPor = "",
    nowMs = Date.now()
} = {}) {
    const motivoLimpio = String(motivo || "").trim() || PAUSE_REASONS[0];
    const reqDiag = requiereMasTiempoDiagnostico === true
        || (requiereMasTiempoDiagnostico !== false
            && normalizeText(motivoLimpio).includes("MAS TIEMPO")
            && normalizeText(motivoLimpio).includes("DIAGNOSTICO"));

    return {
        id: String(id || "").trim(),
        folio: String(folio || "").trim(),
        trabajoKey: String(trabajoKey || "").trim(),
        nodoOrigen: nodoOrigen === "trabajos_adicionales_taller" ? "trabajos_adicionales_taller" : "citas_diarias",
        cliente: String(cliente || "").trim(),
        vehiculo: String(vehiculo || "").trim(),
        placas: String(placas || "").trim(),
        asesorId: String(asesorId || "").trim(),
        asesorNombre: String(asesorNombre || "").trim(),
        tecnicoId: normalizeTechId(tecnicoId),
        tecnicoNombre: String(tecnicoNombre || "").trim(),
        motivo: motivoLimpio,
        requiereMasTiempoDiagnostico: Boolean(reqDiag),
        comentarioTecnico: String(comentarioTecnico || "").trim(),
        estado: "pausado_en_taller",
        nuevoHorarioHoy: "",
        fechaSolicitada: String(fechaSolicitada || "").trim(),
        fechaConfirmadaCitas: "",
        horaConfirmadaCitas: "",
        comentarioCitas: "",
        creadoPor: String(creadoPor || tecnicoNombre || tecnicoId || "").trim(),
        fechaCreacion: todayDMY(new Date(nowMs)),
        ts: nowMs,
        actualizadoTs: nowMs
    };
}

export function evaluarCargaMecanicoSemaforo(trabajosTech, nowMs = Date.now()) {
    const list = Array.isArray(trabajosTech) ? trabajosTech : [];
    const activos = list.filter(t => t && t.estado_taller !== "terminado" && t.estado_taller !== "archivado");
    const hayAtraso = activos.some(t => evaluarAtrasoMantenimiento(t, nowMs).atrasado);
    if (hayAtraso || activos.length >= 4) return { nivel: "rojo", label: hayAtraso ? "Atraso Mto >1.5h" : "Carga alta" };
    if (activos.length >= 2) return { nivel: "amarillo", label: "Carga media" };
    return { nivel: "verde", label: "Disponible / Ligera" };
}
