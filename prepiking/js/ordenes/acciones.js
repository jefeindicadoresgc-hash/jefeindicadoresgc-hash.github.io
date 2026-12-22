// Escrituras en Firebase para notas, estatus de refacciones, citas y avisos
import { dbOrdenes, ref, update, push, remove, serverTimestamp } from "../core/firebase-ordenes.js";
import { ESTATUS_PIEZA, formatearIsoADmy, fechaModStr, mostrarToast } from "../core/utils-ordenes.js";
import { esSeguimientoCancelar } from "./cancelaciones.js";

export function guardarNotaOrden({ orden, campo, valor, secKey, cfg, onRechazo, comentarioPrevio = "" }) {
    const ordenLimpia = String(orden || "").trim().toUpperCase();
    const letra = secKey || ordenLimpia.charAt(0);

    if (campo === "comentario" && !cfg.esAdmin) {
        mostrarToast("Solo el Administrador puede editar Seguimiento.");
        onRechazo?.(letra);
        return;
    }
    const puedeEditarObs = !cfg.esRefacciones && !cfg.modoCitas && (cfg.esAdmin || (cfg.rol !== "Visor" && cfg.seccionesEditables.includes(letra)));
    if (campo === "observaciones" && !puedeEditarObs) {
        mostrarToast("Sin permisos de edición en esta sección.");
        onRechazo?.(letra);
        return;
    }

    const updates = {};
    updates[`notas/${ordenLimpia}/${campo}`] = valor;
    updates[`notas/${ordenLimpia}/fecha`] = fechaModStr();
    if (campo === "observaciones") updates[`notas/${ordenLimpia}/modificado_por`] = cfg.nombre;

    let movidaACancelar = false;
    if (campo === "comentario") {
        const esAhoraCancelar = esSeguimientoCancelar(valor);
        const eraAntesCancelar = esSeguimientoCancelar(comentarioPrevio);
        if (esAhoraCancelar && !eraAntesCancelar) {
            updates[`notas/${ordenLimpia}/comentario_previo_cancelar`] = String(comentarioPrevio || "");
            updates[`notas/${ordenLimpia}/fecha_marcado_cancelar`] = fechaModStr();
            movidaACancelar = true;
        } else if (!esAhoraCancelar && eraAntesCancelar) {
            updates[`notas/${ordenLimpia}/comentario_previo_cancelar`] = null;
            updates[`notas/${ordenLimpia}/fecha_marcado_cancelar`] = null;
        }
    }

    update(ref(dbOrdenes), updates)
        .then(() => mostrarToast(
            movidaACancelar
                ? `Orden ${ordenLimpia} enviada a la pestaña "Por Cancelar"`
                : "Guardado correctamente"
        ))
        .catch(err => alert("Error al guardar nota: " + err.message));
}

export function regresarOrdenDesdeCancelacion({ orden, comentarioPrevio = "", cfg }) {
    const ordenLimpia = String(orden || "").trim().toUpperCase();
    if (!cfg.esAdmin) {
        mostrarToast("Solo el Administrador puede regresar órdenes desde Por Cancelar.");
        return Promise.resolve(false);
    }

    const restaurado = esSeguimientoCancelar(comentarioPrevio) ? "" : String(comentarioPrevio || "");
    const updates = {};
    updates[`notas/${ordenLimpia}/comentario`] = restaurado;
    updates[`notas/${ordenLimpia}/comentario_previo_cancelar`] = null;
    updates[`notas/${ordenLimpia}/fecha_marcado_cancelar`] = null;
    updates[`notas/${ordenLimpia}/fecha`] = fechaModStr();

    return update(ref(dbOrdenes), updates)
        .then(() => {
            mostrarToast(
                restaurado
                    ? `Orden ${ordenLimpia} regresada a Órdenes Activas (Seguimiento: "${restaurado}")`
                    : `Orden ${ordenLimpia} regresada a Órdenes Activas`
            );
            return true;
        })
        .catch(err => {
            alert("Error al regresar la orden: " + err.message);
            return false;
        });
}

export function actualizarEstatusPieza({ orden, nuevoEstatus, permitido, cfg }) {
    const ordenLimpia = String(orden || "").trim().toUpperCase();
    if (!cfg.esAdmin && !permitido) {
        mostrarToast("Sin permisos para cambiar el estatus en esta sección.");
        return;
    }

    const ahoraStr = fechaModStr();
    const updates = {};
    updates[`notas/${ordenLimpia}/estatus_pieza`] = nuevoEstatus;
    updates[`notas/${ordenLimpia}/fecha`] = ahoraStr;
    updates[`notas/${ordenLimpia}/modificado_por`] = cfg.nombre;

    if (nuevoEstatus === ESTATUS_PIEZA.EN_PEDIDO) {
        updates[`notas/${ordenLimpia}/fecha_pedido`] = ahoraStr;
        updates[`notas/${ordenLimpia}/pedido_por`] = cfg.nombre;
        updates[`notas/${ordenLimpia}/detalle_incompleto`] = null;
        updates[`ordenes_citadas_activas/${ordenLimpia}`] = null;
    } else if (nuevoEstatus === ESTATUS_PIEZA.PIEZA_INCOMPLETA) {
        updates[`notas/${ordenLimpia}/fecha_incompleto`] = ahoraStr;
        updates[`notas/${ordenLimpia}/incompleto_por`] = cfg.nombre;
    } else if (nuevoEstatus === ESTATUS_PIEZA.PIEZA_LLEGO) {
        updates[`notas/${ordenLimpia}/fecha_llegada_pieza`] = ahoraStr;
        updates[`notas/${ordenLimpia}/confirmado_por`] = cfg.nombre;
        updates[`notas/${ordenLimpia}/detalle_incompleto`] = null;
    } else if (nuevoEstatus === "" || nuevoEstatus === ESTATUS_PIEZA.UNIDAD_LLEGO) {
        updates[`notas/${ordenLimpia}/detalle_incompleto`] = null;
        updates[`ordenes_citadas_activas/${ordenLimpia}`] = null;
    }

    update(ref(dbOrdenes), updates)
        .then(() => mostrarToast(
            nuevoEstatus === ESTATUS_PIEZA.EN_PEDIDO
                ? `Orden ${ordenLimpia} marcada EN PEDIDO (enviada a Refacciones)`
                : `Estatus actualizado: ${nuevoEstatus || "Sin estatus"}`
        ))
        .catch(err => alert("Error al actualizar estatus: " + err.message));
}

export function confirmarLlegadaPiezaRefacciones(orden, nombreUsuario) {
    const ordenLimpia = String(orden || "").trim().toUpperCase();
    const esSiniestro = ordenLimpia.charAt(0) === "A";
    const ahoraStr = fechaModStr();
    const updates = {};
    updates[`notas/${ordenLimpia}/estatus_pieza`] = ESTATUS_PIEZA.PIEZA_LLEGO;
    updates[`notas/${ordenLimpia}/fecha_llegada_pieza`] = ahoraStr;
    updates[`notas/${ordenLimpia}/confirmado_por`] = nombreUsuario;
    updates[`notas/${ordenLimpia}/detalle_incompleto`] = null;
    updates[`notas/${ordenLimpia}/modificado_por`] = nombreUsuario;
    updates[`notas/${ordenLimpia}/fecha`] = ahoraStr;

    return update(ref(dbOrdenes), updates)
        .then(() => mostrarToast(
            esSiniestro
                ? `Llegada completa confirmada en Siniestro ${ordenLimpia}`
                : `Pieza confirmada en orden ${ordenLimpia} → enviada a Citas`
        ))
        .catch(err => alert("Error al confirmar llegada: " + err.message));
}

export function confirmarLlegadaIncompletaRefacciones(orden, nombreUsuario, detalleActual = "") {
    const ordenLimpia = String(orden || "").trim().toUpperCase();
    if (ordenLimpia.charAt(0) !== "A") {
        mostrarToast("La opción 'Llegó Incompleto' aplica solo para Siniestros (A).");
        return Promise.resolve(false);
    }

    const respuesta = window.prompt(
        `Siniestro ${ordenLimpia} — Pedido llegó INCOMPLETO.\nAnota qué pieza(s) faltan (opcional):`,
        detalleActual || ""
    );
    if (respuesta === null) return Promise.resolve(false);

    const detalleLimpio = String(respuesta || "").trim();
    const ahoraStr = fechaModStr();
    const updates = {};
    updates[`notas/${ordenLimpia}/estatus_pieza`] = ESTATUS_PIEZA.PIEZA_INCOMPLETA;
    updates[`notas/${ordenLimpia}/detalle_incompleto`] = detalleLimpio;
    updates[`notas/${ordenLimpia}/fecha_incompleto`] = ahoraStr;
    updates[`notas/${ordenLimpia}/incompleto_por`] = nombreUsuario;
    updates[`notas/${ordenLimpia}/modificado_por`] = nombreUsuario;
    updates[`notas/${ordenLimpia}/fecha`] = ahoraStr;

    return update(ref(dbOrdenes), updates)
        .then(() => {
            mostrarToast(`Siniestro ${ordenLimpia} marcado como Llegó Incompleto`);
            return true;
        })
        .catch(err => {
            alert("Error al registrar llegada incompleta: " + err.message);
            return false;
        });
}

export function programarCitaOrden({ orden, fechaIso, item, nombreUsuario }) {
    const ordenLimpia = String(orden || "").trim().toUpperCase();
    if (!fechaIso) {
        alert("Selecciona la fecha en que está citada la unidad.");
        return;
    }

    const fechaDmy = formatearIsoADmy(fechaIso);
    const ahoraStr = fechaModStr();
    const updates = {};
    updates[`notas/${ordenLimpia}/estatus_pieza`] = ESTATUS_PIEZA.CITADA;
    updates[`notas/${ordenLimpia}/fecha_cita`] = fechaIso;
    updates[`notas/${ordenLimpia}/citada_por`] = nombreUsuario;
    updates[`notas/${ordenLimpia}/modificado_por`] = nombreUsuario;
    updates[`notas/${ordenLimpia}/fecha`] = ahoraStr;

    updates[`ordenes_citadas_activas/${ordenLimpia}`] = {
        orden: ordenLimpia,
        fecha_cita: fechaIso,
        placas: item?.placas || "",
        vin: item?.vin || "",
        cliente: item?.nombre || "",
        asesor: item?.asesor || "",
        citada_por: nombreUsuario,
        citada_ts: Date.now()
    };

    return update(ref(dbOrdenes), updates)
        .then(() => mostrarToast(`Orden ${ordenLimpia} citada para ${fechaDmy}`))
        .catch(err => alert("Error al programar cita: " + err.message));
}

export function publicarAvisoGeneral(texto, autor) {
    const fechaActual = new Date().toLocaleString("es-MX", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
    });
    return push(ref(dbOrdenes, "comentarios_generales"), {
        autor,
        texto,
        fecha: fechaActual,
        timestamp: serverTimestamp()
    });
}

export function eliminarAvisoGeneral(key) {
    return remove(ref(dbOrdenes, `comentarios_generales/${key}`))
        .then(() => mostrarToast("Aviso eliminado"));
}
