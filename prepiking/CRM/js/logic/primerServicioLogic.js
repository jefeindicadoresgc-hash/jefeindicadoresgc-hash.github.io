// =====================================================================
// ARCHIVO: /js/logic/primerServicioLogic.js
// OBJETIVO: Procesar Libro de Ventas con cálculo exacto de +6 meses
// =====================================================================
import { ref, get } from "https://www.gstatic.com/firebasejs/10.13.0/firebase-database.js";
import { secondaryDb } from '../config/firebaseSecondary.js?v=4.0';
import { parseExcelDate, formatDateDDMMYYYY } from '../utils/pipelineRules.js?v=4.0';

//#region SECCIÓN 1: UTILIDADES DE LECTURA Y FECHAS SEGURAS
const readFileAsArrayBuffer = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(new Uint8Array(e.target.result));
    reader.onerror = (e) => reject(e);
    reader.readAsArrayBuffer(file);
});

function sumarSeisMesesSeguro(dateObj) {
    if (!dateObj || isNaN(dateObj.getTime())) return "Sin Fecha";
    const totalMeses = dateObj.getFullYear() * 12 + dateObj.getMonth() + 6;
    const yDest = Math.floor(totalMeses / 12);
    const mDest = totalMeses - yDest * 12;
    const lastDay = new Date(yDest, mDest + 1, 0).getDate();
    const safeDay = Math.min(dateObj.getDate(), lastDay);
    const prox = new Date(yDest, mDest, safeDay);
    return formatDateDDMMYYYY(prox);
}

/**
 * Detecta si las fechas en texto del Libro de Ventas vienen en formato EE.UU. (MM/DD/YYYY)
 * o latino (DD/MM/YYYY), apoyándose tanto en días > 12 como en el mes esperado de venta (mesTrabajo - 6m).
 */
function detectarFormatoUSFecha(rawData, mesTrabajo) {
    let votosUS = 0;
    let votosDMY = 0;

    let mesEsperadoVenta = null;
    if (mesTrabajo && String(mesTrabajo).includes('-')) {
        const [yStr, mStr] = String(mesTrabajo).split('-');
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10);
        if (!isNaN(y) && !isNaN(m)) {
            const tot = y * 12 + (m - 1) - 6;
            mesEsperadoVenta = (tot % 12 + 12) % 12 + 1; // 1..12
        }
    }

    (rawData || []).forEach((row) => {
        const raw = row['FECHA ENTREGA'] ?? row['FECHA FACTURA'] ?? row['FECHA VENTA'] ?? '';
        if (typeof raw !== 'string' || !raw.includes('/')) return;
        const p = raw.trim().split(' ')[0].split('/');
        if (p.length !== 3) return;
        const p0 = parseInt(p[0], 10);
        const p1 = parseInt(p[1], 10);
        if (isNaN(p0) || isNaN(p1)) return;

        if (p1 > 12 && p0 <= 12) votosUS += 10;
        else if (p0 > 12 && p1 <= 12) votosDMY += 10;
        else if (mesEsperadoVenta !== null && p0 !== p1) {
            if (p0 === mesEsperadoVenta && p1 !== mesEsperadoVenta) votosUS += 1;
            else if (p1 === mesEsperadoVenta && p0 !== mesEsperadoVenta) votosDMY += 1;
        }
    });

    return votosUS > votosDMY;
}

function parseFechaVentaSegura(raw, preferirUS = false) {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw === 'string' && raw.includes('/')) {
        const p = raw.trim().split(' ')[0].split('/');
        if (p.length === 3) {
            const p0 = parseInt(p[0], 10);
            const p1 = parseInt(p[1], 10);
            const y = p[2].length === 2 ? parseInt('20' + p[2], 10) : parseInt(p[2], 10);
            if (!isNaN(p0) && !isNaN(p1) && !isNaN(y)) {
                let d = p0;
                let m = p1;
                if (p1 > 12 && p0 <= 12) {
                    m = p0;
                    d = p1;
                } else if (preferirUS && p0 <= 12 && p1 <= 31) {
                    m = p0;
                    d = p1;
                }
                if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                    const dt = new Date(y, m - 1, d);
                    if (dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d) return dt;
                }
            }
        }
    }
    return parseExcelDate(raw);
}
//#endregion

//#region SECCIÓN 2: PROCESADOR PRINCIPAL DEL LIBRO DE VENTAS
export async function processPrimerServicioBase(file, targetTab, mesTrabajo) {
    return new Promise(async (resolve, reject) => {
        try {
            // 1. Obtener diccionario de vendedores desde RTDB secundaria
            let mapVendedores = {};
            try {
                const snapshot = await get(ref(secondaryDb, 'accesorios/vendedores'));
                if (snapshot.exists()) mapVendedores = snapshot.val();
            } catch (e) {
                console.error("❌ Bloqueo de Firebase RTDB:", e);
            }

            // 2. Leer Excel preservando los números de fecha reales (raw: true por defecto)
            const data = await readFileAsArrayBuffer(file);
            const workbook = XLSX.read(data, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const rawData = XLSX.utils.sheet_to_json(sheet, { range: 3, defval: "" });
            const preferirUS = detectarFormatoUSFecha(rawData, mesTrabajo);

            let newRecords = [];
            let discardedRecords = [];

            rawData.forEach((row, index) => {
                const cliente = String(row['NOMBRE DEL CLIENTE'] || '').trim();
                const vin = String(row['NUMERO DE SERIE'] || row['VIN'] || '').trim().toUpperCase();
                const fechaEntregaRaw = row['FECHA ENTREGA'] || row['FECHA FACTURA'] || row['FECHA VENTA'] || '';

                if (!cliente || !vin || cliente.toLowerCase().includes('totales') || cliente === "undefined" || vin === "undefined") {
                    if (cliente || vin) discardedRecords.push(`Fila ${index + 5}: Ignorada (Datos incompletos)`);
                    return;
                }

                const fechaVentaObj = parseFechaVentaSegura(fechaEntregaRaw, preferirUS);
                const fechaVentaStr = fechaVentaObj ? formatDateDDMMYYYY(fechaVentaObj) : "Sin Fecha";
                const proximoServicioStr = sumarSeisMesesSeguro(fechaVentaObj);

                const rawVendedor = String(row['NOMBRE DEL VENDEDOR'] || '').trim();
                let finalVendedor = rawVendedor;
                const matchRegex = rawVendedor.match(/\d+/);
                if (matchRegex) {
                    const idNum = matchRegex[0];
                    finalVendedor = (mapVendedores && mapVendedores[idNum]) ? mapVendedores[idNum] : "VENDEDOR DESCONOCIDO";
                } else if (!rawVendedor) {
                    finalVendedor = "SIN VENDEDOR";
                }

                let mejorTelefono = String(row['CELULAR'] || '').trim();
                if (!mejorTelefono || mejorTelefono === "undefined") mejorTelefono = String(row['TELÉFONO'] || '').trim();
                if (!mejorTelefono || mejorTelefono === "undefined") mejorTelefono = "Pendiente";

                newRecords.push({
                    orden: "PRIMER SERVICIO",
                    vin: vin,
                    cliente: cliente,
                    telefono: mejorTelefono,
                    ultimo_servicio: "Venta Nueva",
                    fecha_venta: fechaVentaStr,
                    proximo_servicio: proximoServicioStr,
                    contactado: "PENDIENTE",
                    agendo: "NO",
                    paso_actual: 0,
                    llamadas: [],
                    mes_anio: mesTrabajo,
                    tab_type: targetTab,
                    auto: String(row['CARLINE'] || 'N/D').trim(),
                    modelo_anio: String(row['MODELO'] || 'N/D').trim(),
                    vendedor: finalVendedor
                });
            });

            resolve({ newRecords, discardedRecords });
        } catch (error) { reject(error); }
    });
}
//#endregion