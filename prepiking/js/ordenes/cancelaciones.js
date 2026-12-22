// Motor de Órdenes Por Cancelar + Generador Excel oficial (SOLICITUD Y COMPROBACION FIRMA ELECTRONICA)
import { cargarExcelJs } from "../core/loaders.js";
import { normalizarTexto, normalizarVin, mostrarToast } from "../core/utils-ordenes.js";

export const MOTIVOS_CANCELACION = {
    NO_PROCEDIO: "NO PROCEDIO DIAGNOSTICO",
    SUSTITUYO_GARANTIA: "SE SUSTITUYO CON PIEZA DE GARANTIAS"
};

export function esSeguimientoCancelar(comentario) {
    const norm = normalizarTexto(comentario);
    if (!norm) return false;
    return norm.includes("CANCELAR");
}

export function extraerAsesorCompletoFila(fila) {
    const raw = String(fila?.["Asesor"] ?? fila?.["ASESOR"] ?? "No Asignado").trim();
    return raw.replace(/^\d+\s*ASE-\s*/i, "").trim() || "No Asignado";
}

export function parsearFechaExcelFlexible(val) {
    if (val === null || val === undefined || val === "") return null;

    if (val instanceof Date && !isNaN(val.getTime())) {
        return new Date(val.getFullYear(), val.getMonth(), val.getDate());
    }

    // Número serial de Excel (en UTC para evitar desfase horario UTC-6)
    if (typeof val === "number" || (!isNaN(val) && String(val).trim() !== "" && !String(val).includes("/") && !String(val).includes("-"))) {
        const serial = Number(val);
        if (serial > 20000 && serial < 90000) {
            const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
            if (!isNaN(utc.getTime())) {
                return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
            }
        }
    }

    const str = String(val).trim();
    if (!str) return null;

    // YYYY-MM-DD
    const mIso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mIso) {
        const y = parseInt(mIso[1], 10);
        const m = parseInt(mIso[2], 10);
        const d = parseInt(mIso[3], 10);
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(y, m - 1, d);
    }

    // DD/MM/YYYY o DD-MM-YYYY (o MM/DD/YY si segundo > 12)
    const mDmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
    if (mDmy) {
        const p0 = parseInt(mDmy[1], 10);
        const p1 = parseInt(mDmy[2], 10);
        let y = parseInt(mDmy[3], 10);
        if (y < 100) y += 2000;
        let d = p0;
        let m = p1;
        if (p1 > 12 && p0 <= 12) {
            m = p0;
            d = p1;
        }
        if (m >= 1 && m <= 12 && d >= 1 && d <= 31) return new Date(y, m - 1, d);
    }

    return null;
}

export function formatearFechaDmy(dateObj) {
    if (!dateObj || isNaN(dateObj.getTime())) return "";
    const dd = String(dateObj.getDate()).padStart(2, "0");
    const mm = String(dateObj.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${dateObj.getFullYear()}`;
}

export function extraerFechaAperturaFila(fila, diasFallback = 0) {
    if (fila && typeof fila === "object") {
        // Priorizar columnas explícitas de apertura/fecha evitando promesa/entrega/modificación
        const llaves = Object.keys(fila);
        let mejorClave = "";
        for (const k of llaves) {
            const norm = normalizarTexto(k);
            if (/(PROMESA|ENTREGA|CITA|FACTURA|MOD)/.test(norm)) continue;
            if (/\b(APERTURA|F\.?\s*APERTURA|FECHA\s*APERTURA|FECHA\s*ALTA|FECHA\s*INGRESO|INGRESO)\b/.test(norm)) {
                mejorClave = k;
                break;
            }
        }
        if (!mejorClave) {
            for (const k of llaves) {
                const norm = normalizarTexto(k);
                if (/(PROMESA|ENTREGA|CITA|FACTURA|MOD)/.test(norm)) continue;
                if (/\bFECHA\b/.test(norm)) {
                    mejorClave = k;
                    break;
                }
            }
        }
        if (mejorClave) {
            const dt = parsearFechaExcelFlexible(fila[mejorClave]);
            if (dt) return { dateObj: dt, textoDmy: formatearFechaDmy(dt), origen: "excel" };
        }
    }

    // Respaldo inteligente con la columna Dias (Hoy - Dias) si el Excel no trae columna Fecha
    const dNum = Math.max(0, Math.round(Number(diasFallback) || 0));
    const hoy = new Date();
    const calc = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dNum);
    return { dateObj: calc, textoDmy: formatearFechaDmy(calc), origen: "dias" };
}

function extraerNumeroOrden(ordenStr) {
    const m = String(ordenStr || "").match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
}

// Índice por VIN normalizado sobre el Excel de órdenes abiertas cargado en prepiking
export function construirIndiceVinOrdenesAbiertas(rawExcelData, extraerVinFn) {
    const mapa = new Map();
    if (!Array.isArray(rawExcelData)) return mapa;

    for (let i = 0; i < rawExcelData.length; i++) {
        const fila = rawExcelData[i];
        if (!fila) continue;
        const orden = String(fila["Orden"] || "").trim().toUpperCase();
        if (orden.length <= 1) continue;

        const vinRaw = typeof extraerVinFn === "function" ? extraerVinFn(fila) : "";
        const vinNorm = normalizarVin(vinRaw);
        if (!vinNorm) continue;

        const dias = parseFloat(fila["Dias"]) || 0;
        const apertura = extraerFechaAperturaFila(fila, dias);
        const entry = {
            orden,
            vin: vinRaw.trim().toUpperCase(),
            vinNorm,
            dias,
            fechaObj: apertura.dateObj,
            fechaDmy: apertura.textoDmy,
            ts: apertura.dateObj ? apertura.dateObj.getTime() : 0,
            numOrden: extraerNumeroOrden(orden)
        };

        if (!mapa.has(vinNorm)) mapa.set(vinNorm, []);
        mapa.get(vinNorm).push(entry);
    }

    return mapa;
}

// Determina automáticamente Motivo 1 vs Motivo 2, Orden Sustituye y Fecha de Apertura de Nueva Orden
export function evaluarOrdenCancelacion(item, indiceVin) {
    const vinNorm = normalizarVin(item.vin);
    const fechaItemTs = item.fecha_apertura_obj ? item.fecha_apertura_obj.getTime() : 0;
    const diasItem = Number(item.dias) || 0;
    const numOrdenItem = extraerNumeroOrden(item.orden);

    let sustituta = null;
    if (vinNorm && indiceVin instanceof Map) {
        const candidatas = (indiceVin.get(vinNorm) || []).filter((otra) => {
            if (otra.orden === item.orden) return false;
            // Más reciente por fecha de apertura (o misma fecha pero menos días / folio de orden mayor)
            if (otra.ts && fechaItemTs) {
                if (otra.ts > fechaItemTs) return true;
                if (otra.ts === fechaItemTs && (otra.dias < diasItem || otra.numOrden > numOrdenItem)) return true;
                return false;
            }
            return otra.dias < diasItem || otra.numOrden > numOrdenItem;
        });

        if (candidatas.length > 0) {
            candidatas.sort((a, b) => (b.ts - a.ts) || (a.dias - b.dias) || (b.numOrden - a.numOrden));
            sustituta = candidatas[0];
        }
    }

    if (sustituta) {
        return {
            motivo: MOTIVOS_CANCELACION.SUSTITUYO_GARANTIA,
            ordenSustituye: sustituta.orden,
            fechaNuevaOrdenObj: sustituta.fechaObj,
            fechaNuevaOrdenDmy: sustituta.fechaDmy
        };
    }

    return {
        motivo: MOTIVOS_CANCELACION.NO_PROCEDIO,
        ordenSustituye: "",
        fechaNuevaOrdenObj: null,
        fechaNuevaOrdenDmy: ""
    };
}

// Generador Excel (.xlsx) fiel al formato oficial SOLICITUD DE FIRMA PARA CANCELACION (CRUFER 2000 / HYUNDAI COATZACOALCOS)
export async function construirWorkbookCancelacion(ExcelJS, registros, fechaGeneracion = new Date()) {
    const wb = new ExcelJS.Workbook();
    wb.creator = "Hyundai Coatzacoalcos · Control de Órdenes";
    wb.created = fechaGeneracion;

    const ws = wb.addWorksheet("CANCELACION ORDEN SERVICIO", {
        views: [{ showGridLines: true }],
        pageSetup: {
            orientation: "landscape",
            paperSize: 1, // Letter
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 }
        }
    });

    // Anchos de columnas fieles a SOLICITUD DE FIRMA PARA CANCELACION 23276.xlsx
    ws.columns = [
        { width: 3.6 },  // A
        { width: 8.5 },  // B: No.
        { width: 15.5 }, // C: FIRMA
        { width: 16.8 }, // D: FECHA EN QUE SE OCUPA LA FIRMA
        { width: 16.0 }, // E: ORDEN DE SERVICIO
        { width: 15.0 }, // F: FECHA DE APERTURA DE LA ORDEN
        { width: 23.0 }, // G: VIN DE LA UNIDAD
        { width: 27.0 }, // H: NOMBRE DEL ASESOR
        { width: 44.0 }, // I: COMENTARIOS
        { width: 15.0 }, // J: ORDEN SUSTITUYE
        { width: 16.0 }  // K: FECHA DE APERTURA DE NUEVA ORDEN
    ];

    const thin = { style: "thin", color: { argb: "FF000000" } };
    const med = { style: "medium", color: { argb: "FF000000" } };
    const fechaHoyLimpia = new Date(fechaGeneracion.getFullYear(), fechaGeneracion.getMonth(), fechaGeneracion.getDate());

    // Fila 1 espaciador
    ws.getRow(1).height = 14;

    // Fila 2: Título principal B2:K2
    ws.mergeCells("B2:K2");
    ws.getRow(2).height = 33;
    const cellTitle = ws.getCell("B2");
    cellTitle.value = "SOLICITUD Y COMPROBACION FIRMA ELECTRONICA";
    cellTitle.font = { name: "Arial Black", size: 19, bold: true, color: { argb: "FF000000" } };
    cellTitle.alignment = { horizontal: "center", vertical: "middle" };
    for (let c = 2; c <= 11; c++) {
        ws.getCell(2, c).border = {
            top: med,
            bottom: med,
            left: c === 2 ? med : undefined,
            right: c === 11 ? med : undefined
        };
    }

    // Filas 3-5: Encabezado corporativo
    ws.getRow(3).height = 22;
    ws.getRow(4).height = 18;
    ws.getRow(5).height = 18;

    ws.mergeCells("B3:C5");
    ws.mergeCells("E3:I3");
    ws.mergeCells("E4:I4");
    ws.mergeCells("E5:I5");
    ws.mergeCells("J3:K3");
    ws.mergeCells("J4:K5");

    ws.getCell("D3").value = "EMPRESA:";
    ws.getCell("D3").font = { name: "Arial", size: 11, bold: true };
    ws.getCell("D3").alignment = { horizontal: "left", vertical: "middle" };

    ws.getCell("E3").value = "CRUFER 2000 S. de R.L de C. V.";
    ws.getCell("E3").font = { name: "Arial", size: 15, bold: true, color: { argb: "FFFF0000" } };
    ws.getCell("E3").alignment = { horizontal: "left", vertical: "middle" };

    ws.getCell("J3").value = fechaHoyLimpia;
    ws.getCell("J3").numFmt = "dd/mm/yyyy";
    ws.getCell("J3").font = { name: "Calibri", size: 11, bold: true };
    ws.getCell("J3").alignment = { horizontal: "center", vertical: "middle" };

    ws.getCell("D4").value = "AGENCIA:";
    ws.getCell("D4").font = { name: "Arial", size: 11, bold: true };
    ws.getCell("D4").alignment = { horizontal: "left", vertical: "middle" };

    ws.getCell("E4").value = "HYUNDAI COATZACOALCOS";
    ws.getCell("E4").font = { name: "Arial", size: 12, bold: true };
    ws.getCell("E4").alignment = { horizontal: "left", vertical: "middle" };

    ws.getCell("D5").value = "CONCEPTO:";
    ws.getCell("D5").font = { name: "Arial", size: 11, bold: true };
    ws.getCell("D5").alignment = { horizontal: "left", vertical: "middle" };

    ws.getCell("E5").value = "CANCELACION DE ORDENES";
    ws.getCell("E5").font = { name: "Arial", size: 12, bold: true };
    ws.getCell("E5").alignment = { horizontal: "left", vertical: "middle" };

    // Bordes bloque encabezado B3:K5
    for (let r = 3; r <= 5; r++) {
        for (let c = 2; c <= 11; c++) {
            const cell = ws.getCell(r, c);
            const b = {};
            if (r === 3) b.top = med;
            else if (c >= 4 && c <= 9) b.top = thin;
            if (r === 5) b.bottom = thin;
            else if (c >= 4 && c <= 9) b.bottom = thin;
            if (r === 3 && (c === 10 || c === 11)) b.bottom = thin;

            if (c === 2) b.left = med;
            else if (c === 4 || c === 5 || c === 10) b.left = thin;

            if (c === 11) b.right = med;
            else if (c === 3 || c === 4 || c === 9) b.right = thin;

            cell.border = b;
        }
    }

    // Fila 6: Cabeceras de la tabla (B6:K6)
    const headers = [
        "No.",
        "FIRMA",
        "FECHA EN QUE SE OCUPA LA FIRMA",
        "ORDEN DE SERVICIO",
        "FECHA DE APERTURA DE LA ORDEN",
        "VIN DE LA UNIDAD",
        "NOMBRE DEL ASESOR",
        "COMENTARIOS",
        "ORDEN SUSTITUYE",
        "FECHA DE APERTURA DE NUEVA ORDEN"
    ];
    ws.getRow(6).height = 58;
    headers.forEach((txt, idx) => {
        const col = idx + 2;
        const cell = ws.getCell(6, col);
        cell.value = txt;
        cell.font = { name: "Arial", size: 8.5, bold: true, color: { argb: "FF000000" } };
        cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
        cell.border = {
            top: thin,
            bottom: thin,
            left: col === 2 ? med : thin,
            right: col === 11 ? med : thin
        };
    });

    // Filas 7..N: Órdenes a cancelar
    const startRow = 7;
    const totalFilas = Math.max(1, registros.length);
    registros.forEach((reg, idx) => {
        const r = startRow + idx;
        const esUltima = idx === registros.length - 1;
        ws.getRow(r).height = 28;

        const esSustitucion = reg.motivo === MOTIVOS_CANCELACION.SUSTITUYO_GARANTIA;
        const fechaAperturaVal = reg.fechaAperturaObj instanceof Date && !isNaN(reg.fechaAperturaObj.getTime())
            ? reg.fechaAperturaObj
            : (reg.fechaAperturaDmy || "");
        const fechaNuevaVal = esSustitucion
            ? (reg.fechaNuevaOrdenObj instanceof Date && !isNaN(reg.fechaNuevaOrdenObj.getTime())
                ? reg.fechaNuevaOrdenObj
                : (reg.fechaNuevaOrdenDmy || ""))
            : "";

        const valores = [
            idx + 1,
            "",
            fechaHoyLimpia,
            String(reg.orden || "").trim().toUpperCase(),
            fechaAperturaVal,
            String(reg.vin || "").trim().toUpperCase(),
            String(reg.asesorCompleto || "").trim().toUpperCase(),
            String(reg.motivo || MOTIVOS_CANCELACION.NO_PROCEDIO).trim().toUpperCase(),
            esSustitucion ? String(reg.ordenSustituye || "").trim().toUpperCase() : "",
            fechaNuevaVal
        ];

        valores.forEach((val, vIdx) => {
            const col = vIdx + 2;
            const cell = ws.getCell(r, col);
            cell.value = val;
            cell.font = { name: "Calibri", size: 10.5, bold: col === 5 };
            cell.alignment = {
                horizontal: col === 9 ? "left" : "center",
                vertical: "middle",
                wrapText: true
            };
            if ((col === 4 || col === 6 || col === 11) && val instanceof Date) {
                cell.numFmt = "dd/mm/yyyy";
            }
            cell.border = {
                top: thin,
                bottom: esUltima ? med : thin,
                left: col === 2 ? med : thin,
                right: col === 11 ? med : thin
            };
        });
    });

    // Bloque de firmas dinámico (3 filas debajo de la última fila de datos)
    const rowFirma1 = startRow + totalFilas + 2;
    const rowPuesto1 = rowFirma1 + 1;
    const rowRol1 = rowFirma1 + 2;

    ws.getRow(rowFirma1).height = 15;
    ws.getRow(rowPuesto1).height = 15;
    ws.getRow(rowRol1).height = 15;

    ws.mergeCells(`C${rowFirma1}:E${rowFirma1}`);
    ws.mergeCells(`C${rowPuesto1}:E${rowPuesto1}`);
    ws.mergeCells(`C${rowRol1}:E${rowRol1}`);

    ws.getCell(`C${rowFirma1}`).value = "MIGUEL ANGEL MERIDA TORRES";
    ws.getCell(`C${rowFirma1}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`C${rowFirma1}`).alignment = { horizontal: "center", vertical: "middle" };
    for (let c = 3; c <= 5; c++) ws.getCell(rowFirma1, c).border = { bottom: thin };

    ws.getCell(`C${rowPuesto1}`).value = "ADMINISTRADOR POSTVENTA";
    ws.getCell(`C${rowPuesto1}`).font = { name: "Arial", size: 9, bold: false };
    ws.getCell(`C${rowPuesto1}`).alignment = { horizontal: "center", vertical: "middle" };

    ws.getCell(`C${rowRol1}`).value = "ELABORA";
    ws.getCell(`C${rowRol1}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`C${rowRol1}`).alignment = { horizontal: "center", vertical: "middle" };

    ws.getCell(`I${rowFirma1}`).value = "ING. ERICK MORA MARTINEZ";
    ws.getCell(`I${rowFirma1}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`I${rowFirma1}`).alignment = { horizontal: "center", vertical: "middle" };
    ws.getCell(`I${rowFirma1}`).border = { bottom: thin };

    ws.getCell(`I${rowPuesto1}`).value = "GERENTE POSTVENTA";
    ws.getCell(`I${rowPuesto1}`).font = { name: "Arial", size: 9, bold: false };
    ws.getCell(`I${rowPuesto1}`).alignment = { horizontal: "center", vertical: "middle" };

    ws.getCell(`I${rowRol1}`).value = "AUTORIZA";
    ws.getCell(`I${rowRol1}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`I${rowRol1}`).alignment = { horizontal: "center", vertical: "middle" };

    // Segunda fila de firma: Auditoría Interna (5 filas abajo de rowRol1)
    const rowValida = rowRol1 + 4;
    const rowFirma2 = rowValida + 1;
    const rowPuesto2 = rowValida + 2;
    const rowRol2 = rowValida + 3;

    [rowValida, rowFirma2, rowPuesto2, rowRol2].forEach(rr => { ws.getRow(rr).height = 15; });
    ws.mergeCells(`C${rowValida}:E${rowValida}`);
    ws.mergeCells(`C${rowFirma2}:E${rowFirma2}`);
    ws.mergeCells(`C${rowPuesto2}:E${rowPuesto2}`);
    ws.mergeCells(`C${rowRol2}:E${rowRol2}`);

    ws.getCell(`C${rowValida}`).value = "Valida";
    ws.getCell(`C${rowValida}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`C${rowValida}`).alignment = { horizontal: "center", vertical: "middle" };

    ws.getCell(`C${rowFirma2}`).value = "FREDDY ALBERTO REYES GONZALEZ";
    ws.getCell(`C${rowFirma2}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`C${rowFirma2}`).alignment = { horizontal: "center", vertical: "middle" };
    for (let c = 3; c <= 5; c++) ws.getCell(rowFirma2, c).border = { bottom: thin };

    ws.getCell(`C${rowPuesto2}`).value = "JEFE DE AUDITORIA INTERNA";
    ws.getCell(`C${rowPuesto2}`).font = { name: "Arial", size: 9, bold: false };
    ws.getCell(`C${rowPuesto2}`).alignment = { horizontal: "center", vertical: "middle" };

    ws.getCell(`C${rowRol2}`).value = "FIRMA ELECTRONICA";
    ws.getCell(`C${rowRol2}`).font = { name: "Arial", size: 9, bold: true };
    ws.getCell(`C${rowRol2}`).alignment = { horizontal: "center", vertical: "middle" };

    return wb;
}

export async function descargarFormatoCancelacionExcel(registros) {
    if (!Array.isArray(registros) || registros.length === 0) {
        mostrarToast("Selecciona al menos una orden en 'Por Cancelar' para generar el formato.");
        return false;
    }

    mostrarToast("Generando formato oficial de cancelación (.xlsx)...");
    const ExcelJS = await cargarExcelJs();
    const hoy = new Date();
    const wb = await construirWorkbookCancelacion(ExcelJS, registros, hoy);

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);

    const fechaIso = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
    const nombreArchivo = registros.length === 1
        ? `SOLICITUD_DE_FIRMA_PARA_CANCELACION_${String(registros[0].orden || "ORDEN").replace(/[^A-Z0-9_-]/gi, "")}.xlsx`
        : `SOLICITUD_DE_FIRMA_PARA_CANCELACION_${fechaIso}_${registros.length}_ORDENES.xlsx`;

    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    mostrarToast(`Formato descargado (${registros.length} ${registros.length === 1 ? "orden" : "órdenes"})`);
    return true;
}
