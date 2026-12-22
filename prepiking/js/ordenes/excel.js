// Caché versionado del Excel, carga a Firebase y exportación bajo demanda
import { dbOrdenes, ref, get, update } from "../core/firebase-ordenes.js";
import { cargarXlsx, formatearIsoADmy, mostrarToast } from "../core/utils-ordenes.js";

const CACHE_EXCEL_KEY = "hyundai_ordenes_excel_cache_v2";
const CACHE_EXCEL_META_KEY = "hyundai_ordenes_excel_meta_v2";

export function guardarCacheExcelLocal(fechaSubida, datosJsonStr) {
    try {
        localStorage.setItem(CACHE_EXCEL_META_KEY, fechaSubida || "");
        localStorage.setItem(CACHE_EXCEL_KEY, datosJsonStr || "");
    } catch { /* cuota llena */ }
}

export function cargarCacheExcelLocal() {
    try {
        const fecha = localStorage.getItem(CACHE_EXCEL_META_KEY);
        const raw = localStorage.getItem(CACHE_EXCEL_KEY);
        if (fecha && raw) return { fecha, datos: JSON.parse(raw) };
    } catch { /* sin caché */ }
    return null;
}

export async function obtenerExcelDesdeNube() {
    const snap = await get(ref(dbOrdenes, "excel_compartido"));
    const datosEnNube = snap.val();
    if (datosEnNube && datosEnNube.datos_json) {
        const datos = JSON.parse(datosEnNube.datos_json);
        const fecha = datosEnNube.fecha_subida || "Actualizado";
        guardarCacheExcelLocal(fecha, datosEnNube.datos_json);
        return { datos, fecha };
    }
    return { datos: null, fecha: "" };
}

export async function subirExcelANube(archivo, onEstado) {
    onEstado?.("Cargando lector Excel...");
    const XLSX = await cargarXlsx();
    const buffer = await archivo.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: "array" });
    const json = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { defval: "" });

    const dateStr = new Date().toLocaleDateString("es-MX") + " " +
        new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });

    onEstado?.("Subiendo archivo...");
    const jsonStr = JSON.stringify(json);
    await update(ref(dbOrdenes), {
        excel_compartido: { fecha_subida: dateStr, datos_json: jsonStr },
        excel_meta: { fecha_subida: dateStr, total_filas: json.length, ts: Date.now() }
    });

    guardarCacheExcelLocal(dateStr, jsonStr);
    mostrarToast("Archivo de órdenes cargado en la nube");
    return { datos: json, fecha: dateStr };
}

export async function exportarOrdenesVisiblesAExcel(rawExcelData, obtenerFilasFiltradas) {
    if (!rawExcelData || rawExcelData.length === 0) {
        mostrarToast("No hay órdenes para exportar.");
        return;
    }
    const filas = obtenerFilasFiltradas();
    if (!filas || filas.length === 0) {
        mostrarToast("No hay órdenes visibles para exportar.");
        return;
    }

    mostrarToast("Preparando archivo Excel...");
    const XLSX = await cargarXlsx();
    const dataAExportar = filas.map(({ filaOriginal, notas }) => ({
        ...filaOriginal,
        "Estatus": notas.estatus_pieza || "",
        "Faltante Siniestros": notas.detalle_incompleto || "",
        "Fecha Cita": notas.fecha_cita ? formatearIsoADmy(notas.fecha_cita) : "",
        "Seguimiento": notas.comentario || "",
        "Comentarios": notas.observaciones || "",
        "Autor Comentario": notas.modificado_por || "",
        "Fecha Mod.": notas.fecha || ""
    }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dataAExportar), "Seguimiento");
    const fecha = new Date().toLocaleDateString("es-MX").replace(/\//g, "-");
    XLSX.writeFile(wb, `Ordenes_${fecha}.xlsx`);
}
