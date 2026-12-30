// Shared Control de Órdenes mobile core (R1): strict role-locked validation, field extraction, status filters & scoped note updates
import { normalizeText } from "./firebase_sync.js";

export const ESTADOS_PIEZA_ORDEN = [
    "",
    "En Pedido",
    "Llegó Incompleto",
    "Pieza Llegó",
    "Citada",
    "Unidad Llegó",
    "No Show",
    "Entregada"
];

export const STATUS_FILTER_CHIPS = [
    { id: "todas", label: "Todas" },
    { id: "sin_estatus", label: "Sin estatus" },
    { id: "en_pedido", label: "En Pedido" },
    { id: "incompleto", label: "Llegó Incompleto" },
    { id: "llego", label: "Pieza Llegó" },
    { id: "citada", label: "Citada" },
    { id: "entregada", label: "Entregada" },
    { id: "sin_comentario", label: "Sin comentario" },
    { id: "por_cancelar", label: "Por Cancelar" }
];

function extraerCampoPorRegex(row, regex) {
    if (!row || typeof row !== "object") return "";
    for (const k of Object.keys(row)) {
        if (regex.test(normalizeText(k))) {
            const v = String(row[k] ?? "").trim();
            if (v) return v;
        }
    }
    return "";
}

function obtenerImporteSinIva(row) {
    if (!row || typeof row !== "object") return 0;
    const raw = row["Importe  S/iva "]
        ?? row["Importe S/iva "]
        ?? row["Importe S/iva"]
        ?? row["Importe"]
        ?? "0";
    const num = parseFloat(String(raw).replace(/[^0-9.-]+/g, ""));
    return Number.isFinite(num) ? num : 0;
}

export function validarUsuarioOrdenesApp(usuarioObj, appType) {
    const tipo = String(appType || "").trim().toLowerCase();
    if (!usuarioObj || typeof usuarioObj !== "object") {
        return { valid: false, reason: "Clave de acceso no reconocida.", perfil: null };
    }

    const claveReal = String(usuarioObj.claveReal || usuarioObj.clave || "").trim();
    const claveUp = claveReal.toUpperCase();
    const nombre = String(usuarioObj.nombre || claveReal || "Usuario").trim();
    const rol = String(usuarioObj.rol || "").trim();
    const rolNorm = normalizeText(rol);
    const nombreNorm = normalizeText(nombre);
    const secs = Array.isArray(usuarioObj.secciones)
        ? usuarioObj.secciones.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
        : [];
    const esAdmin = Boolean(usuarioObj.esAdmin || rolNorm === "ADMINISTRADOR");
    const isSuperAdmin = claveUp === "2099" || Boolean(usuarioObj.esSuperAdmin);

    if (isSuperAdmin) {
        return {
            valid: true,
            reason: "",
            perfil: {
                clave: claveReal || "2099",
                nombre: nombre || "Super Administrador",
                rol: rol || "Super Admin",
                secciones: ["A", "S", "N", "V", "G", "I"],
                canalId: tipo === "administrador" ? "admin:main" : `${tipo}:area`,
                isSuperAdmin: true
            }
        };
    }

    if (tipo === "administrador") {
        if (claveUp === "0520" || esAdmin) {
            return {
                valid: true,
                reason: "",
                perfil: {
                    clave: claveReal || "0520",
                    nombre: nombre || "Administrador",
                    rol: rol || "Administrador",
                    secciones: ["A", "S", "N", "V", "G", "I"],
                    canalId: claveUp === "0520" ? "admin:main" : "admin:ordenes",
                    isSuperAdmin: claveUp === "0520"
                }
            };
        }
        return {
            valid: false,
            reason: `Acceso restringido: esta clave (${rol || nombre}) no corresponde a Administrador.`,
            perfil: null
        };
    }

    const esRolNoPermitidoGarSin = rolNorm.includes("ASESOR")
        || rolNorm.includes("VISOR")
        || rolNorm.includes("CITAS");

    if (tipo === "garantias") {
        const esRef = rolNorm.includes("REFACCION") || claveUp === "YCD0";
        const esSin = rolNorm.includes("SINIESTR") || rolNorm.includes("HYP") || nombreNorm.includes("SINIESTR");
        const esGar = !esAdmin && !esRef && !esSin && !esRolNoPermitidoGarSin && (
            rolNorm.includes("GARANT") || nombreNorm.includes("GARANT") || secs.includes("G")
        );
        if (esGar) {
            return {
                valid: true,
                reason: "",
                perfil: {
                    clave: claveReal,
                    nombre,
                    rol: rol || "Garantías",
                    secciones: ["G"],
                    canalId: "garantias:area",
                    isSuperAdmin: false
                }
            };
        }
        return {
            valid: false,
            reason: `Acceso restringido: esta clave (${rol || nombre}) no corresponde a Garantías.`,
            perfil: null
        };
    }

    if (tipo === "siniestros") {
        const esRef = rolNorm.includes("REFACCION") || claveUp === "YCD0";
        const esGar = rolNorm.includes("GARANT") || nombreNorm.includes("GARANT");
        const esSin = !esAdmin && !esRef && !esGar && !esRolNoPermitidoGarSin && (
            rolNorm.includes("SINIESTR")
            || rolNorm.includes("HYP")
            || nombreNorm.includes("SINIESTR")
            || (secs.includes("A") && !secs.includes("G"))
        );
        if (esSin) {
            return {
                valid: true,
                reason: "",
                perfil: {
                    clave: claveReal,
                    nombre,
                    rol: rol || "Siniestros / HyP",
                    secciones: ["A"],
                    canalId: "siniestros:area",
                    isSuperAdmin: false
                }
            };
        }
        return {
            valid: false,
            reason: `Acceso restringido: esta clave (${rol || nombre}) no corresponde a Siniestros / HyP.`,
            perfil: null
        };
    }

    if (tipo === "refacciones") {
        const esRef = rolNorm.includes("REFACCION") || claveUp === "YCD0";
        if (esRef) {
            return {
                valid: true,
                reason: "",
                perfil: {
                    clave: claveReal,
                    nombre,
                    rol: rol || "Refacciones",
                    secciones: ["A", "S", "N", "V", "G", "I"],
                    canalId: "refacciones:area",
                    isSuperAdmin: false
                }
            };
        }
        return {
            valid: false,
            reason: `Acceso restringido: esta clave (${rol || nombre}) no corresponde a Refacciones.`,
            perfil: null
        };
    }

    return { valid: false, reason: "Tipo de aplicación no válido.", perfil: null };
}

export function extraerCamposOrden(row, nota = {}, citaMatch = null) {
    const r = row && typeof row === "object" ? row : {};
    const n = nota && typeof nota === "object" ? nota : {};

    const orden = String(r.Orden || r.orden || "").trim();
    const letra = orden.toUpperCase().charAt(0);
    const cliente = extraerCampoPorRegex(r, /^(NOMBRE|CLIENTE)$/);
    const auto = extraerCampoPorRegex(r, /^(AUTO|VEHICULO|MODELO|UNIDAD)$/);
    const anio = extraerCampoPorRegex(r, /^(ANO|AÑO|MODELO\s*ANO)$/);
    const placas = extraerCampoPorRegex(r, /\bPLACAS?\b/);
    const vin = extraerCampoPorRegex(r, /\b(VIN|NIV|SERIE|NO\.?\s*SERIE|CHASIS)\b/);
    const vehiculo = [auto, (anio && !auto.includes(anio) ? anio : ""), placas].filter(Boolean).join(" · ") || "Unidad";

    const folioGarantia = extraerCampoPorRegex(r, /FOLIO\s*GARANTIA|FOLIO\s*GAR|NO\.?\s*GARANTIA|\bFOLIO\b/);
    const aseguradoraRow = extraerCampoPorRegex(r, /ASEGURADORA|COMPANIA|SEGURO/);
    const folioGarantiaOrAseguradora = (
        letra === "G"
            ? (folioGarantia || String(n.folio_garantia || "").trim() || aseguradoraRow)
            : (aseguradoraRow || String(n.aseguradora || "").trim() || folioGarantia)
    ) || "";

    const estatusPieza = String(n.estatus_pieza || "").trim();
    const comentario = String(n.comentario || "").trim();
    const observaciones = String(n.observaciones || "").trim();
    const estadoActual = [estatusPieza, comentario].filter(Boolean).join(" · ") || "Sin estatus";

    const asesor = String(r.Asesor || r.asesor || citaMatch?.Asesor || "").trim();
    const tecnico = extraerCampoPorRegex(r, /\bTECNIC[OA]?\b/) || String(citaMatch?.tecnico || "").trim();
    const fechaPromesa = extraerCampoPorRegex(r, /FECHA\s*PROMESA|PROMESA|F\.?\s*PROMESA|FECHA\s*ENTREGA/)
        || String(n.fecha_cita || citaMatch?.Fecha || "").trim();

    const diasRaw = r.Dias ?? r["Días"] ?? r.dias ?? 0;
    const dias = Math.max(0, Math.round(parseFloat(String(diasRaw).replace(/[^0-9.-]+/g, "")) || 0));
    const importe = obtenerImporteSinIva(r);
    const esPorCancelar = normalizeText(comentario).includes("CANCELAR");

    return {
        orden,
        letra,
        cliente,
        auto,
        placas,
        vin,
        vehiculo,
        folioGarantiaOrAseguradora,
        estatusPieza,
        comentario,
        observaciones,
        estadoActual,
        asesor,
        tecnico,
        fechaPromesa,
        dias,
        importe,
        esPorCancelar,
        fechaMod: String(n.fecha || "").trim(),
        modificadoPor: String(n.modificado_por || "").trim()
    };
}

export function matchOrdenWithCita(row, citasMap = {}) {
    if (!row || !citasMap || typeof citasMap !== "object") return null;
    const vinOrd = normalizeText(extraerCampoPorRegex(row, /\b(VIN|NIV|SERIE|NO\.?\s*SERIE|CHASIS)\b/)).replace(/[^A-Z0-9]/g, "");
    const placaOrd = normalizeText(extraerCampoPorRegex(row, /\bPLACAS?\b/)).replace(/[^A-Z0-9]/g, "");
    const list = Array.isArray(citasMap) ? citasMap : Object.values(citasMap);
    for (const c of list) {
        if (!c || typeof c !== "object") continue;
        const cVin = normalizeText(c.VIN || c.vin || "").replace(/[^A-Z0-9]/g, "");
        const cPlaca = normalizeText(c.Placas || c.placas || "").replace(/[^A-Z0-9]/g, "");
        if (vinOrd && vinOrd.length >= 6 && cVin && cVin === vinOrd) return c;
        if (placaOrd && placaOrd.length >= 4 && cPlaca && cPlaca === placaOrd) return c;
    }
    return null;
}

export function filterOrdenesMovil(ordenesExtraidas, {
    appType = "administrador",
    statusChip = "todas",
    searchText = "",
    sectionFilter = "TODAS"
} = {}) {
    const tipo = String(appType || "administrador").toLowerCase();
    const q = normalizeText(searchText);
    const sec = String(sectionFilter || "TODAS").toUpperCase();

    return (Array.isArray(ordenesExtraidas) ? ordenesExtraidas : []).filter((o) => {
        if (!o || !o.orden) return false;

        if (tipo === "garantias" && o.letra !== "G") return false;
        if (tipo === "siniestros" && o.letra !== "A") return false;
        if (tipo !== "administrador" && o.esPorCancelar) return false;
        if (sec !== "TODAS" && o.letra !== sec) return false;

        if (statusChip === "por_cancelar") {
            if (!o.esPorCancelar) return false;
        } else if (tipo === "administrador" && statusChip !== "todas" && o.esPorCancelar) {
            return false;
        }

        if (statusChip === "sin_estatus" && o.estatusPieza !== "") return false;
        if (statusChip === "en_pedido" && o.estatusPieza !== "En Pedido") return false;
        if (statusChip === "incompleto" && o.estatusPieza !== "Llegó Incompleto") return false;
        if (statusChip === "llego" && o.estatusPieza !== "Pieza Llegó") return false;
        if (statusChip === "citada" && o.estatusPieza !== "Citada") return false;
        if (statusChip === "entregada" && o.estatusPieza !== "Entregada") return false;
        if (statusChip === "sin_comentario" && (o.comentario !== "" || o.observaciones !== "")) return false;

        if (q) {
            const hay = normalizeText([
                o.orden,
                o.cliente,
                o.vehiculo,
                o.placas,
                o.vin,
                o.folioGarantiaOrAseguradora,
                o.estadoActual,
                o.asesor,
                o.tecnico,
                o.observaciones
            ].join(" "));
            if (!hay.includes(q)) return false;
        }
        return true;
    }).sort((a, b) => (b.dias || 0) - (a.dias || 0));
}

export function buildOrdenNoteUpdatePayload({
    orden,
    appType,
    observaciones,
    comentario,
    estatus_pieza,
    folio_garantia,
    aseguradora,
    actorNombre = "",
    fechaStr = ""
} = {}) {
    const ord = String(orden || "").trim();
    if (!ord) throw new Error("Número de orden requerido.");

    const tipo = String(appType || "").trim().toLowerCase();
    const letra = ord.toUpperCase().charAt(0);

    if (tipo === "garantias" && letra !== "G") {
        throw new Error("Garantías solo puede editar órdenes de Garantía (G).");
    }
    if (tipo === "siniestros" && letra !== "A") {
        throw new Error("Siniestros solo puede editar órdenes de Siniestro (A).");
    }

    const ahoraStr = fechaStr || new Date().toLocaleString("es-MX", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });

    const updates = {
        [`notas/${ord}/fecha`]: ahoraStr,
        [`notas/${ord}/modificado_por`]: String(actorNombre || tipo).trim(),
        [`notas/${ord}/ts_mod`]: Date.now()
    };

    if (observaciones !== undefined) {
        updates[`notas/${ord}/observaciones`] = String(observaciones ?? "").trim();
    }

    if (tipo === "administrador") {
        if (comentario !== undefined) {
            updates[`notas/${ord}/comentario`] = String(comentario ?? "").trim();
        }
        if (estatus_pieza !== undefined) {
            updates[`notas/${ord}/estatus_pieza`] = String(estatus_pieza ?? "").trim();
        }
    } else if (tipo === "garantias" || tipo === "siniestros") {
        // Garantías & Siniestros only toggle En Pedido / clear En Pedido; comentario is read-only
        if (estatus_pieza !== undefined) {
            const est = String(estatus_pieza ?? "").trim();
            if (est !== "" && est !== "En Pedido") {
                throw new Error("Este puesto solo puede cambiar estatus a 'En Pedido' o limpiarlo.");
            }
            updates[`notas/${ord}/estatus_pieza`] = est;
        }
        if (tipo === "garantias" && folio_garantia !== undefined) {
            updates[`notas/${ord}/folio_garantia`] = String(folio_garantia ?? "").trim();
        }
        if (tipo === "siniestros" && aseguradora !== undefined) {
            updates[`notas/${ord}/aseguradora`] = String(aseguradora ?? "").trim();
        }
    } else {
        throw new Error("Rol no autorizado para actualizar notas de orden.");
    }

    return updates;
}
