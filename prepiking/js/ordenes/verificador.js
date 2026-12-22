// Verificador automático ultra-ligero (~1-2 KB): cruza `ordenes_citadas_activas` contra `citas_diarias`
import { dbOrdenes, ref, onValue, update, set } from "../core/firebase-ordenes.js";
import {
    ESTATUS_PIEZA,
    normalizarTexto,
    normalizarPlaca,
    normalizarVin,
    obtenerFechaLocalISO,
    formatearIsoADmy,
    dmyAIso,
    fechaModStr
} from "../core/utils-ordenes.js";

let citadasActivasCache = {};
let listenerCitadasIniciado = false;
let ultimoDatosCitasRef = null;
let dbPrepikingRef = null;
let verificandoEnCurso = false;

function nombresCoinciden(nomOrden, nomCita) {
    const a = normalizarTexto(nomOrden);
    const b = normalizarTexto(nomCita);
    if (!a || !b) return false;
    if (a === b || a.includes(b) || b.includes(a)) return true;
    const palabrasA = a.split(" ").filter(w => w.length >= 3);
    const palabrasB = new Set(b.split(" ").filter(w => w.length >= 3));
    if (palabrasA.length === 0 || palabrasB.size === 0) return false;
    return palabrasA.filter(w => palabrasB.has(w)).length >= 2;
}

async function ejecutarVerificacionCitadas() {
    if (verificandoEnCurso || !ultimoDatosCitasRef) return;
    const entradas = Object.entries(citadasActivasCache || {}).filter(([, v]) => v && v.orden && v.fecha_cita);
    if (entradas.length === 0) return;

    verificandoEnCurso = true;
    try {
        const citasArr = Object.values(ultimoDatosCitasRef).filter(c => c && c.Fecha);
        const hoyISO = obtenerFechaLocalISO();

        for (const [ordenKey, ord] of entradas) {
            const vinOrd = normalizarVin(ord.vin);
            const placasOrd = normalizarPlaca(ord.placas);
            const fechaCitaIso = String(ord.fecha_cita || "");

            let citaMatch = null;
            for (const c of citasArr) {
                const cIso = dmyAIso(c.Fecha);
                if (fechaCitaIso && cIso && cIso < fechaCitaIso) continue;

                const vinC = normalizarVin(c.VIN);
                const placasC = normalizarPlaca(c.Placas);

                const matchVin = Boolean(vinOrd && vinC && vinOrd === vinC);
                const matchPlacas = Boolean(placasOrd && placasC && placasOrd === placasC);
                const matchNombre = !vinOrd && !placasOrd && nombresCoinciden(ord.cliente, c.Cliente);

                if (matchVin || matchPlacas || matchNombre) {
                    if (!citaMatch || (c.asistio && !citaMatch.asistio)) {
                        citaMatch = c;
                    }
                    if (c.asistio === "Sí") break;
                }
            }

            if (citaMatch && citaMatch.asistio === "Sí") {
                const fechaLlegada = `${citaMatch.Fecha}${citaMatch.timeAsis ? " " + citaMatch.timeAsis : ""}`;
                const updates = {};
                updates[`notas/${ordenKey}/estatus_pieza`] = ESTATUS_PIEZA.UNIDAD_LLEGO;
                updates[`notas/${ordenKey}/llegada_verificada_fecha`] = fechaLlegada;
                updates[`notas/${ordenKey}/llegada_verificada_folio`] = String(citaMatch.Folio || "");
                updates[`notas/${ordenKey}/modificado_por`] = "Sistema (Auto)";
                updates[`notas/${ordenKey}/fecha`] = fechaModStr();
                updates[`ordenes_citadas_activas/${ordenKey}`] = null;
                updates[`alertas_admin_ordenes/${ordenKey}`] = null;

                await update(ref(dbOrdenes), updates);
                if (dbPrepikingRef) {
                    set(ref(dbPrepikingRef, `alertas_ordenes_noshow/${ordenKey}`), null).catch(() => {});
                }
                continue;
            }

            const esNoShowConfirmado = Boolean(citaMatch && citaMatch.asistio === "No");
            const fechaVencidaSinLlegar = Boolean(fechaCitaIso && hoyISO > fechaCitaIso);

            if (esNoShowConfirmado || fechaVencidaSinLlegar) {
                const motivo = esNoShowConfirmado
                    ? "Marcado como No Show en Prepiking"
                    : `No se registró llegada en su cita del ${formatearIsoADmy(fechaCitaIso)}`;

                const alertaPayload = {
                    orden: ordenKey,
                    cliente: ord.cliente || "Sin nombre",
                    placas: ord.placas || "S/P",
                    vin: ord.vin || "S/V",
                    asesor: ord.asesor || "Sin asesor",
                    fecha_cita: fechaCitaIso,
                    fecha_cita_dmy: formatearIsoADmy(fechaCitaIso),
                    motivo,
                    ts: Date.now(),
                    fechaStr: fechaModStr(),
                    leida_miguel: false,
                    leida_erick: false
                };

                const updates = {};
                updates[`notas/${ordenKey}/estatus_pieza`] = ESTATUS_PIEZA.NO_SHOW;
                updates[`notas/${ordenKey}/modificado_por`] = "Sistema (Auto)";
                updates[`notas/${ordenKey}/fecha`] = fechaModStr();
                updates[`ordenes_citadas_activas/${ordenKey}`] = null;
                updates[`alertas_admin_ordenes/${ordenKey}`] = alertaPayload;

                await update(ref(dbOrdenes), updates);
                if (dbPrepikingRef) {
                    set(ref(dbPrepikingRef, `alertas_ordenes_noshow/${ordenKey}`), alertaPayload).catch(() => {});
                }
            }
        }
    } catch (err) {
        console.warn("Error verificando llegadas de órdenes citadas:", err);
    } finally {
        verificandoEnCurso = false;
    }
}

export function sincronizarVerificadorLlegadas(datosCitasDiarias, dbPrepiking = null) {
    ultimoDatosCitasRef = datosCitasDiarias || {};
    if (dbPrepiking) dbPrepikingRef = dbPrepiking;

    if (!listenerCitadasIniciado) {
        listenerCitadasIniciado = true;
        onValue(ref(dbOrdenes, "ordenes_citadas_activas"), (snap) => {
            citadasActivasCache = snap.val() || {};
            ejecutarVerificacionCitadas();
        });
    } else {
        ejecutarVerificacionCitadas();
    }
}
