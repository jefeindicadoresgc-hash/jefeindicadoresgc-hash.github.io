// Pure parser & schedule engine for Business PRO RepCitasDet.rpt (.xls / .xlsx / 2D row arrays)
import { normalizeText, parseDMYInt } from "./firebase_sync.js";

export const OFFLINE_PREPIKING_KEY = "hyundai_citas_prepiking_offline_v1";

export const BASE_TECHNICIANS = [
    "JOSE DANIEL MAYO CORZO",
    "LUIS ANGEL ZETINA FIERRO",
    "JORGE AQUINO"
];

export const BASE_ADVISORS = [
    "LUIS JARED ANGEL VAZQUEZ",
    "EUGENIA NARCIA RAMOS"
];

export const POR_ASIGNAR_LABEL = "Por asignar";

export function minToHHMM(totalMin) {
    const m = Math.max(0, Math.round(Number(totalMin) || 0));
    const h = Math.floor(m / 60);
    const min = m % 60;
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function parseExcelDateCell(val) {
    if (val === null || val === undefined || val === "") return "";
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
        const d = String(val.getDate()).padStart(2, "0");
        const m = String(val.getMonth() + 1).padStart(2, "0");
        const y = val.getFullYear();
        return `${d}/${m}/${y}`;
    }
    if (typeof val === "number") {
        // Reject small summary counts like 52.0 in footer rows
        if (!Number.isFinite(val) || val < 20000 || val > 90000) return "";
        const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
        if (Number.isNaN(utc.getTime())) return "";
        const d = String(utc.getUTCDate()).padStart(2, "0");
        const m = String(utc.getUTCMonth() + 1).padStart(2, "0");
        const y = utc.getUTCFullYear();
        return `${d}/${m}/${y}`;
    }
    const str = String(val).trim();
    const mDmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (mDmy) {
        const day = parseInt(mDmy[1], 10);
        const mon = parseInt(mDmy[2], 10);
        let yr = parseInt(mDmy[3], 10);
        if (yr < 100) yr += 2000;
        const dt = new Date(yr, mon - 1, day);
        if (dt.getFullYear() === yr && dt.getMonth() === mon - 1 && dt.getDate() === day) {
            return `${String(day).padStart(2, "0")}/${String(mon).padStart(2, "0")}/${yr}`;
        }
        return "";
    }
    const mIso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (mIso) {
        const yr = parseInt(mIso[1], 10);
        const mon = parseInt(mIso[2], 10);
        const day = parseInt(mIso[3], 10);
        const dt = new Date(yr, mon - 1, day);
        if (dt.getFullYear() === yr && dt.getMonth() === mon - 1 && dt.getDate() === day) {
            return `${String(day).padStart(2, "0")}/${String(mon).padStart(2, "0")}/${yr}`;
        }
    }
    return "";
}

export function parseExcelTimeMinutes(val) {
    if (val === null || val === undefined || val === "") return null;
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
        return val.getHours() * 60 + val.getMinutes();
    }
    if (typeof val === "number") {
        if (!Number.isFinite(val) || val <= 0) return null;
        const frac = val >= 1 ? (val % 1) : val;
        if (frac <= 0) return null;
        return Math.round(frac * 1440);
    }
    const str = String(val).trim();
    if (!str || str === "0" || str === "0.0") return null;
    const m = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return h * 60 + min;
}

function cleanFolio(raw) {
    if (typeof raw === "number" && Number.isFinite(raw)) {
        return String(Math.trunc(raw));
    }
    return String(raw ?? "")
        .trim()
        .replace(/\.0+$/, "")
        .replace(/[.#$\[\]/]/g, "");
}

export function canonicalizeTechnician(raw) {
    const clean = String(raw ?? "").trim();
    if (!clean) return POR_ASIGNAR_LABEL;
    const stripped = clean.replace(/^\d+\s*TEC\s*[-–]?\s*/i, "").trim();
    const norm = normalizeText(stripped || clean);
    if (!norm || norm === "POR ASIGNAR" || norm === "SIN ASIGNAR") return POR_ASIGNAR_LABEL;
    if (norm.includes("DANIEL") || norm.includes("MAYO CORZO")) return "JOSE DANIEL MAYO CORZO";
    if (norm.includes("LUIS") && (norm.includes("ZETINA") || norm.includes("ANGEL"))) return "LUIS ANGEL ZETINA FIERRO";
    if (norm === "LUIS") return "LUIS ANGEL ZETINA FIERRO";
    if (norm.includes("JORGE") || norm.includes("AQUINO")) return "JORGE AQUINO";
    return (stripped || clean).replace(/\s+/g, " ").trim().toUpperCase();
}

export function canonicalizeAdvisor(raw) {
    const clean = String(raw ?? "").trim();
    if (!clean) return POR_ASIGNAR_LABEL;
    const stripped = clean.replace(/^\d+\s*ASE\s*[-–]?\s*/i, "").trim();
    const norm = normalizeText(stripped || clean);
    if (!norm || norm === "POR ASIGNAR" || norm === "SIN ASIGNAR") return POR_ASIGNAR_LABEL;
    if (norm.includes("JARED")) return "LUIS JARED ANGEL VAZQUEZ";
    if (norm.includes("EUGENIA") || norm.includes("NARCIA")) return "EUGENIA NARCIA RAMOS";
    return (stripped || clean).replace(/\s+/g, " ").trim().toUpperCase();
}

function isFooterOrBannerRow(col0Str) {
    const u = normalizeText(col0Str);
    if (!u) return false;
    return u.startsWith("N DE CITAS")
        || u.startsWith("N° DE CITAS")
        || u.startsWith("NO DE CITAS")
        || u === "TOTAL"
        || u === "INGRESADA"
        || u === "CANCELADA"
        || u.startsWith("FECH INICIO")
        || u.startsWith("CRUFER")
        || u.startsWith("BUSINESS PRO");
}

export function parseRepCitasDetRows(rows, meta = {}) {
    if (!Array.isArray(rows)) {
        return {
            appointments: [],
            dates: [],
            technicians: [...BASE_TECHNICIANS, POR_ASIGNAR_LABEL],
            advisors: [...BASE_ADVISORS],
            dateRange: { del: "", al: "" },
            cancelledCount: 0,
            meta
        };
    }

    let rangeDel = "";
    let rangeAl = "";
    if (Array.isArray(rows[0])) {
        for (const cell of rows[0]) {
            const s = String(cell ?? "").trim();
            const mDel = s.match(/^Del\s+(\d{1,2}\/\d{1,2}\/\d{2,4})$/i);
            const mAl = s.match(/^AL\s+(\d{1,2}\/\d{1,2}\/\d{2,4})$/i);
            if (mDel) rangeDel = parseExcelDateCell(mDel[1]) || mDel[1];
            if (mAl) rangeAl = parseExcelDateCell(mAl[1]) || mAl[1];
        }
    }

    const appointments = [];
    let current = null;
    let cancelledCount = 0;

    for (let r = 0; r < rows.length; r++) {
        const row = Array.isArray(rows[r]) ? rows[r] : [];
        if (row.length === 0) continue;

        const col0Raw = row[0];
        const col0Str = String(col0Raw ?? "").trim();

        if (/^Observaciones\s*:/i.test(col0Str)) {
            if (current && !current.cancelled) {
                const obsText = col0Str.replace(/^Observaciones\s*:\s*/i, "").trim();
                current.observaciones = current.observaciones
                    ? `${current.observaciones} | ${obsText}`
                    : obsText;
            }
            continue;
        }

        if (isFooterOrBannerRow(col0Str)) {
            current = null;
            continue;
        }

        // Check Cita Header Row: non-empty col0 (not a date) + valid col1 date + valid col2 time
        const col0AsDate = parseExcelDateCell(col0Raw);
        const col1Date = parseExcelDateCell(row[1]);
        const col2Time = parseExcelTimeMinutes(row[2]);

        if (col0Str && !col0AsDate && col1Date && col2Time !== null) {
            const estatus = String(row[11] ?? "").trim();
            const isCancelled = /CANCEL/i.test(estatus);
            const advisorRaw = String(row[10] ?? "").trim();
            const advisor = canonicalizeAdvisor(advisorRaw);

            current = {
                folio: cleanFolio(col0Raw),
                fecha: col1Date,
                horaMin: col2Time,
                horaStr: minToHHMM(col2Time),
                advisorDurationMin: 20,
                modeloCorto: String(row[3] ?? "").trim(),
                vehiculo: String(row[4] ?? "").trim(),
                anio: String(row[5] ?? "").replace(/\.0+$/, "").trim(),
                placas: String(row[6] ?? "").trim(),
                vin: String(row[7] ?? "").trim(),
                cliente: String(row[8] ?? "").trim(),
                telefono: String(row[9] ?? "").replace(/\.0+$/, "").trim(),
                asesorRaw: advisorRaw,
                asesor: advisor,
                estatus,
                cancelled: isCancelled,
                observaciones: "",
                operations: []
            };

            if (isCancelled) {
                cancelledCount++;
            } else {
                appointments.push(current);
            }
            continue;
        }

        // Check Operation Row inside an active non-cancelled appointment
        if (current && !current.cancelled) {
            const opDate = col0AsDate || (!col0Str ? current.fecha : "");
            const opStartMin = parseExcelTimeMinutes(row[1]);
            const opEndRawMin = parseExcelTimeMinutes(row[2]);
            const uniRaw = typeof row[3] === "number"
                ? row[3]
                : parseFloat(String(row[3] ?? "").replace(",", "."));
            const uniTiempo = Number.isFinite(uniRaw) && uniRaw > 0 ? uniRaw : 0;

            if (opDate && opStartMin !== null) {
                let durationMin = 0;
                if (uniTiempo > 0) {
                    durationMin = Math.round(uniTiempo * 60);
                } else if (opEndRawMin !== null && opEndRawMin > opStartMin) {
                    durationMin = opEndRawMin - opStartMin;
                }
                const opEndMin = opStartMin + durationMin;
                const techRaw = String(row[6] ?? "").trim();
                const tecnico = canonicalizeTechnician(techRaw);

                current.operations.push({
                    fecha: opDate,
                    horaIniMin: opStartMin,
                    horaIniStr: minToHHMM(opStartMin),
                    horaFinMin: opEndMin,
                    horaFinStr: minToHHMM(opEndMin),
                    uniTiempo,
                    durationMin,
                    operacion: String(row[4] ?? "").trim(),
                    tipoMo: String(row[5] ?? "").trim(),
                    tecnicoRaw: techRaw,
                    tecnico
                });
            }
        }
    }

    const datesSet = new Set();
    const techSet = new Set(BASE_TECHNICIANS);
    const advSet = new Set(BASE_ADVISORS);
    let hasUnassignedAdv = false;

    for (const ap of appointments) {
        if (ap.fecha) datesSet.add(ap.fecha);
        if (ap.asesor === POR_ASIGNAR_LABEL) hasUnassignedAdv = true;
        else if (ap.asesor) advSet.add(ap.asesor);

        for (const op of ap.operations) {
            if (op.fecha) datesSet.add(op.fecha);
            if (op.tecnico && op.tecnico !== POR_ASIGNAR_LABEL) techSet.add(op.tecnico);
        }
    }

    const dates = Array.from(datesSet).sort((a, b) => parseDMYInt(a) - parseDMYInt(b));
    const technicians = [...Array.from(techSet), POR_ASIGNAR_LABEL];
    const advisors = hasUnassignedAdv ? [...Array.from(advSet), POR_ASIGNAR_LABEL] : Array.from(advSet);

    return {
        appointments,
        dates,
        technicians,
        advisors,
        dateRange: {
            del: rangeDel || dates[0] || "",
            al: rangeAl || dates[dates.length - 1] || ""
        },
        cancelledCount,
        meta
    };
}

export function parseRepCitasDetWorksheet(ws, XLSX, meta = {}) {
    if (!ws || !XLSX?.utils?.sheet_to_json) {
        throw new Error("Se requiere worksheet válido y librería XLSX");
    }
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
    return parseRepCitasDetRows(rows, meta);
}

export function parseRepCitasDetWorkbook(wb, XLSX, meta = {}) {
    if (!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0) {
        throw new Error("El archivo Excel no contiene hojas válidas");
    }
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    return parseRepCitasDetWorksheet(firstSheet, XLSX, meta);
}

function buildPersonSchedule(name, bookedSlots, {
    dayStartMin = 420,
    dayEndMin = 1080,
    lunchStartMin = 840,
    lunchEndMin = 900
} = {}) {
    const sortedBooked = [...bookedSlots].sort((a, b) => (a.startMin - b.startMin) || (a.endMin - b.endMin));

    const unavailable = [];
    if (lunchEndMin > lunchStartMin) {
        const lStart = Math.max(dayStartMin, lunchStartMin);
        const lEnd = Math.min(dayEndMin, lunchEndMin);
        if (lEnd > lStart) unavailable.push([lStart, lEnd]);
    }

    for (const slot of sortedBooked) {
        const s = Math.max(dayStartMin, slot.startMin);
        const e = Math.min(dayEndMin, slot.endMin);
        if (e > s) unavailable.push([s, e]);
    }

    unavailable.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
    const merged = [];
    for (const iv of unavailable) {
        if (!merged.length || iv[0] > merged[merged.length - 1][1]) {
            merged.push([iv[0], iv[1]]);
        } else {
            merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
        }
    }

    const freeSlots = [];
    let cursor = dayStartMin;
    for (const [uStart, uEnd] of merged) {
        if (uStart > cursor) {
            freeSlots.push({
                startMin: cursor,
                endMin: uStart,
                durationMin: uStart - cursor,
                startStr: minToHHMM(cursor),
                endStr: minToHHMM(uStart)
            });
        }
        cursor = Math.max(cursor, uEnd);
    }
    if (cursor < dayEndMin) {
        freeSlots.push({
            startMin: cursor,
            endMin: dayEndMin,
            durationMin: dayEndMin - cursor,
            startStr: minToHHMM(cursor),
            endStr: minToHHMM(dayEndMin)
        });
    }

    const totalBookedMin = sortedBooked.reduce((acc, s) => acc + (Number(s.durationMin) || 0), 0);
    const totalFreeMin = freeSlots.reduce((acc, f) => acc + f.durationMin, 0);

    return {
        name,
        bookedSlots: sortedBooked,
        freeSlots,
        totalBookedMin,
        totalFreeMin
    };
}

export function computeScheduleForDay(parsed, dateStr, {
    lunchStartMin = 840,
    lunchEndMin = 900,
    dayStartMin = 420,
    dayEndMin = 1080
} = {}) {
    const targetDate = parseExcelDateCell(dateStr) || String(dateStr || "").trim();
    const appointments = Array.isArray(parsed?.appointments) ? parsed.appointments : [];

    const techBase = Array.isArray(parsed?.technicians) && parsed.technicians.length
        ? parsed.technicians
        : [...BASE_TECHNICIANS, POR_ASIGNAR_LABEL];
    const advBase = Array.isArray(parsed?.advisors) && parsed.advisors.length
        ? parsed.advisors
        : [...BASE_ADVISORS];

    const techMap = new Map();
    for (const t of techBase) {
        if (t !== POR_ASIGNAR_LABEL) techMap.set(t, []);
    }
    const advMap = new Map();
    for (const a of advBase) {
        if (a !== POR_ASIGNAR_LABEL) advMap.set(a, []);
    }

    let unassignedTechSlots = [];
    let unassignedAdvSlots = [];
    let dayAppointmentsCount = 0;

    for (const ap of appointments) {
        if (!ap || ap.cancelled) continue;
        let touchedDay = false;

        if (ap.fecha === targetDate && ap.horaMin !== null && ap.horaMin !== undefined) {
            touchedDay = true;
            const advName = ap.asesor || POR_ASIGNAR_LABEL;
            const advSlot = {
                folio: ap.folio,
                cliente: ap.cliente,
                vehiculo: ap.vehiculo || ap.modeloCorto,
                modeloCorto: ap.modeloCorto,
                placas: ap.placas,
                vin: ap.vin,
                tecnico: ap.operations?.[0]?.tecnico || POR_ASIGNAR_LABEL,
                observaciones: ap.observaciones || "",
                startMin: ap.horaMin,
                endMin: ap.horaMin + 20,
                durationMin: 20,
                startStr: minToHHMM(ap.horaMin),
                endStr: minToHHMM(ap.horaMin + 20)
            };
            if (advName === POR_ASIGNAR_LABEL) {
                unassignedAdvSlots.push(advSlot);
            } else {
                if (!advMap.has(advName)) advMap.set(advName, []);
                advMap.get(advName).push(advSlot);
            }
        }

        const ops = Array.isArray(ap.operations) ? ap.operations : [];
        for (const op of ops) {
            if (op.fecha !== targetDate) continue;
            if (op.horaIniMin === null || op.horaIniMin === undefined || op.durationMin <= 0) continue;
            touchedDay = true;
            const techName = op.tecnico || POR_ASIGNAR_LABEL;
            const techSlot = {
                folio: ap.folio,
                cliente: ap.cliente,
                vehiculo: ap.vehiculo || ap.modeloCorto,
                modeloCorto: ap.modeloCorto,
                placas: ap.placas,
                vin: ap.vin,
                asesor: ap.asesor,
                operacion: op.operacion,
                tipoMo: op.tipoMo,
                uniTiempo: op.uniTiempo,
                observaciones: ap.observaciones || "",
                startMin: op.horaIniMin,
                endMin: op.horaIniMin + op.durationMin,
                durationMin: op.durationMin,
                startStr: minToHHMM(op.horaIniMin),
                endStr: minToHHMM(op.horaIniMin + op.durationMin),
                overlapsLunch: lunchEndMin > lunchStartMin
                    && op.horaIniMin < lunchEndMin
                    && (op.horaIniMin + op.durationMin) > lunchStartMin
            };
            if (techName === POR_ASIGNAR_LABEL) {
                unassignedTechSlots.push(techSlot);
            } else {
                if (!techMap.has(techName)) techMap.set(techName, []);
                techMap.get(techName).push(techSlot);
            }
        }

        if (touchedDay) dayAppointmentsCount++;
    }

    const opts = { dayStartMin, dayEndMin, lunchStartMin, lunchEndMin };
    const mechanics = [];
    for (const [name, slots] of techMap.entries()) {
        mechanics.push(buildPersonSchedule(name, slots, opts));
    }
    // Always keep "Por asignar" as its own row for mechanics
    mechanics.push(buildPersonSchedule(POR_ASIGNAR_LABEL, unassignedTechSlots, opts));

    const advisors = [];
    for (const [name, slots] of advMap.entries()) {
        advisors.push(buildPersonSchedule(name, slots, opts));
    }
    if (unassignedAdvSlots.length > 0 || advBase.includes(POR_ASIGNAR_LABEL)) {
        advisors.push(buildPersonSchedule(POR_ASIGNAR_LABEL, unassignedAdvSlots, opts));
    }

    return {
        date: targetDate,
        dayStartMin,
        dayEndMin,
        lunchStartMin,
        lunchEndMin,
        appointmentsCount: dayAppointmentsCount,
        mechanics,
        advisors
    };
}

export function saveOfflinePrepikingData(payload, storage = null) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return false;
    try {
        store.setItem(OFFLINE_PREPIKING_KEY, JSON.stringify({
            ...payload,
            savedAt: payload?.savedAt || new Date().toISOString()
        }));
        return true;
    } catch {
        return false;
    }
}

export function loadOfflinePrepikingData(storage = null) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return null;
    try {
        const raw = store.getItem(OFFLINE_PREPIKING_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function clearOfflinePrepikingData(storage = null) {
    const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return false;
    try {
        store.removeItem(OFFLINE_PREPIKING_KEY);
        return true;
    } catch {
        return false;
    }
}
