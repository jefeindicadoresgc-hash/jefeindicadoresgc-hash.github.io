// Constantes y utilidades de formato para Control de Órdenes
export { cargarXlsx, asegurarEstilosOrdenes } from "./loaders.js";

export const METADATOS_SECCIONES = {
    A: { titulo: "Siniestros (A)" },
    S: { titulo: "Seminuevos (S)" },
    N: { titulo: "Normales (N)" },
    V: { titulo: "Ventas / Previas (V)" },
    G: { titulo: "Garantías (G)" },
    I: { titulo: "Internas (I)" }
};

export const TODAS_LAS_SECCIONES = ["A", "S", "N", "V", "G", "I"];

export const ESTATUS_PIEZA = {
    VACIO: "",
    EN_PEDIDO: "En Pedido",
    PIEZA_INCOMPLETA: "Llegó Incompleto",
    PIEZA_LLEGO: "Pieza Llegó",
    CITADA: "Citada",
    UNIDAD_LLEGO: "Unidad Llegó",
    NO_SHOW: "No Show"
};

export const moneyFormat = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2
});

export function escaparHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function normalizarTexto(str) {
    return String(str || "")
        .toUpperCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

export function normalizarPlaca(str) {
    const p = normalizarTexto(str).replace(/[^A-Z0-9]/g, "");
    if (!p || p === "SP" || p === "NA" || p === "SN" || p.length < 4) return "";
    return p;
}

export function normalizarVin(str) {
    const v = normalizarTexto(str).replace(/[^A-Z0-9]/g, "");
    if (!v || v === "SV" || v === "NA" || v.length < 6) return "";
    return v;
}

export function obtenerFechaLocalISO(d = new Date()) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

export function formatearIsoADmy(iso) {
    const p = String(iso || "").split("-");
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(iso || "");
}

export function dmyAIso(dmy) {
    const p = String(dmy || "").trim().split("/");
    if (p.length !== 3) return "";
    const anio = p[2].length === 2 ? `20${p[2]}` : p[2];
    return `${anio}-${p[1].padStart(2, "0")}-${p[0].padStart(2, "0")}`;
}

export function fechaCortaHoy() {
    return new Date().toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit" });
}

export function fechaModStr() {
    return new Date().toLocaleString("es-MX", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// Convierte "13/12, 14:35" o "13/12/2026 14:35" en número comparable para ordenar por Fecha Mod.
export function parseFechaModOrden(str) {
    const raw = String(str || "").trim();
    if (!raw) return 0;
    const m = raw.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:[,\s]+(\d{1,2}):(\d{2}))?/);
    if (!m) return 0;
    const dia = parseInt(m[1], 10) || 0;
    const mes = parseInt(m[2], 10) || 0;
    let anio = m[3] ? parseInt(m[3], 10) : new Date().getFullYear();
    if (anio < 100) anio += 2000;
    const hora = parseInt(m[4] || "0", 10);
    const min = parseInt(m[5] || "0", 10);
    return new Date(anio, mes - 1, dia, hora, min).getTime() || 0;
}

export function getPastelColor(texto) {
    if (!texto || texto.trim() === "") return "";
    let hash = 0;
    const limpio = texto.toLowerCase().trim();
    for (let i = 0; i < limpio.length; i++) {
        hash = limpio.charCodeAt(i) + ((hash << 5) - hash);
    }
    return `hsl(${Math.abs(hash) % 360}, 45%, 96%)`;
}

export function obtenerImporteFila(fila) {
    const raw = fila["Importe  S/iva "]
        ?? fila["Importe S/iva "]
        ?? fila["Importe S/iva"]
        ?? fila["Importe"]
        ?? "0";
    return parseFloat(String(raw).replace(/[^0-9.-]+/g, "")) || 0;
}

function extraerCampoPorClaves(fila, regexClave) {
    if (!fila || typeof fila !== "object") return "";
    for (const k of Object.keys(fila)) {
        if (regexClave.test(normalizarTexto(k))) {
            const val = String(fila[k] ?? "").trim();
            if (val) return val;
        }
    }
    return "";
}

export function extraerPlacasFila(fila) {
    return extraerCampoPorClaves(fila, /\bPLACAS?\b/);
}

export function extraerVinFila(fila) {
    return extraerCampoPorClaves(fila, /\b(VIN|NIV|SERIE|NO\.?\s*SERIE|CHASIS)\b/);
}

export function claseBadgeEstatus(est) {
    if (est === ESTATUS_PIEZA.EN_PEDIDO) return "pedido";
    if (est === ESTATUS_PIEZA.PIEZA_INCOMPLETA) return "incompleto";
    if (est === ESTATUS_PIEZA.PIEZA_LLEGO) return "llego";
    if (est === ESTATUS_PIEZA.CITADA) return "citada";
    if (est === ESTATUS_PIEZA.UNIDAD_LLEGO) return "unidad-llego";
    if (est === ESTATUS_PIEZA.NO_SHOW) return "noshow";
    return "neutro";
}

export function mostrarToast(mensaje) {
    let toast = document.getElementById("ord-toast-global");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "ord-toast-global";
        toast.className = "ord-toast";
        document.body.appendChild(toast);
    }
    toast.textContent = mensaje;
    toast.classList.add("visible");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove("visible"), 2600);
}

export function copiarTablaHtml(idTabla, mensajeOk) {
    const tabla = document.getElementById(idTabla);
    if (!tabla) return;
    const range = document.createRange();
    range.selectNode(tabla);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand("copy");
    sel.removeAllRanges();
    mostrarToast(mensajeOk || "Copiado al portapapeles");
}
