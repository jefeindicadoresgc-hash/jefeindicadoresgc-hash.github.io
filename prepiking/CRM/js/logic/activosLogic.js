// =====================================================================
// ARCHIVO: /js/logic/activosLogic.js
// OBJETIVO: Motores de procesamiento Excel para la Base Inteligente
// =====================================================================
import {
    parseExcelDate,
    formatDateDDMMYYYY,
    formatLogTimestamp,
    esClienteRezagado,
    getFinalStepIndex
} from '../utils/pipelineRules.js?v=4.0';

const readFileAsArrayBuffer = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(new Uint8Array(e.target.result));
    reader.onerror = (e) => reject(e);
    reader.readAsArrayBuffer(file);
});

function leerCampoExcelFlexible(row, nombresPosibles) {
    if (!row || typeof row !== 'object') return '';
    for (const nombre of nombresPosibles) {
        if (row[nombre] !== undefined && row[nombre] !== null && String(row[nombre]).trim() !== '') {
            return row[nombre];
        }
    }
    const keys = Object.keys(row);
    const targets = nombresPosibles.map(n => n.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim());
    for (const k of keys) {
        const normK = String(k).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
        if (targets.includes(normK) && row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
            return row[k];
        }
    }
    return '';
}

function normalizarFolioFactura(raw) {
    return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

//#region SECCIÓN 1: PROCESAMIENTO DE LA BASE INICIAL (Opción 1)
export async function processMainBaseActivos(file, targetTab, mesTrabajo) {
    return new Promise(async (resolve, reject) => {
        try {
            const data = await readFileAsArrayBuffer(file);
            const workbook = XLSX.read(data, { type: 'array' });
            const sheetName = workbook.SheetNames[0];
            const rawData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" });

            let discardedRecords = [];

            // Calculamos el mes objetivo exacto (6 meses antes de mesTrabajo)
            const [yearStr, monthStr] = mesTrabajo.split('-');
            const targetDate = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
            targetDate.setMonth(targetDate.getMonth() - 6);

            const targetYear = targetDate.getFullYear();
            const targetMonth = targetDate.getMonth();
            const endOfTargetMonth = new Date(targetYear, targetMonth + 1, 0, 23, 59, 59);

            const baseObjetivoPorVin = new Map();
            const retornosPosterioresPorVin = new Map();

            // PASADA 1: Separar Mes Objetivo (hace 6 meses) vs Retornos Posteriores
            rawData.forEach((row, index) => {
                const orden = String(leerCampoExcelFlexible(row, ['NO. ORDEN', 'ORDEN', 'Orden']) || '').trim();
                const factura = normalizarFolioFactura(leerCampoExcelFlexible(row, ['FACTURA', 'Factura', 'NO. FACTURA', 'NO.FACTURA', 'NO FACTURA']));
                const cliente = String(leerCampoExcelFlexible(row, ['CLIENTE', 'Cliente']) || '').trim();
                const vin = String(leerCampoExcelFlexible(row, ['No. SERIE', 'NO. SERIE', 'SERIE', 'VIN', 'NIV']) || '').trim().toUpperCase();
                const fechaRaw = leerCampoExcelFlexible(row, ['FECHA', 'FECHA FACTURA', 'Fecha']);

                if (!orden || orden.toLowerCase().includes('totales') || !cliente) {
                    discardedRecords.push(`Fila ${index + 2}: Ignorada (Orden/Cliente vacío o Totales)`);
                    return;
                }

                const dateObj = parseExcelDate(fechaRaw);
                if (!dateObj) {
                    discardedRecords.push(`Fila ${index + 2}: Ignorada (Fecha inválida: "${fechaRaw}")`);
                    return;
                }

                if (dateObj.getFullYear() === targetYear && dateObj.getMonth() === targetMonth) {
                    const key = vin || `SIN_VIN_${orden}`;
                    const prev = baseObjetivoPorVin.get(key);
                    if (!prev || dateObj >= prev.dateObj) {
                        baseObjetivoPorVin.set(key, { row, orden, factura, cliente, vin: vin || 'N/D', dateObj });
                    }
                } else if (dateObj > endOfTargetMonth && vin) {
                    const prevRet = retornosPosterioresPorVin.get(vin);
                    if (!prevRet || dateObj >= prevRet.dateObj) {
                        retornosPosterioresPorVin.set(vin, {
                            dateObj,
                            fechaStr: formatDateDDMMYYYY(dateObj),
                            orden,
                            factura,
                            asesor: String(leerCampoExcelFlexible(row, ['ASESOR', 'Asesor']) || 'N/A').trim()
                        });
                    }
                }
            });

            // PASADA 2: Armar registros finales con fecha +6 meses y corte individual de -45 días
            let newRecords = [];
            baseObjetivoPorVin.forEach(({ row, orden, factura, cliente, vin, dateObj }) => {
                const targetMonthLastDay = new Date(dateObj.getFullYear(), dateObj.getMonth() + 7, 0).getDate();
                const safeDay = Math.min(dateObj.getDate(), targetMonthLastDay);
                const proxDate = new Date(dateObj.getFullYear(), dateObj.getMonth() + 6, safeDay);
                const proxServicioStr = formatDateDDMMYYYY(proxDate);

                // Corte individual: 45 días antes de su próximo servicio
                const fechaCorte45 = new Date(proxDate.getFullYear(), proxDate.getMonth(), proxDate.getDate() - 45);

                const retorno = vin !== 'N/D' ? retornosPosterioresPorVin.get(vin) : null;
                const esProactivo = Boolean(retorno && retorno.dateObj < fechaCorte45);

                const newClient = {
                    orden: orden,
                    vin: vin,
                    cliente: cliente,
                    telefono: "Pendiente",
                    ultimo_servicio: "Por verificar",
                    fecha_ultima_factura: formatDateDDMMYYYY(dateObj),
                    proximo_servicio: proxServicioStr,
                    contactado: esProactivo ? "PROACTIVO" : "PENDIENTE",
                    agendo: "NO",
                    paso_actual: 0,
                    llamadas: [],
                    mes_anio: mesTrabajo,
                    tab_type: targetTab,
                    auto: String(row['AUTO'] || row['VEHICULO'] || 'N/D').trim(),
                    modelo_anio: String(row['MODELO'] || row['AÑO'] || 'N/D').trim()
                };
                if (factura) newClient.factura_ultima = factura;

                if (esProactivo) {
                    newClient.fecha_proactivo = retorno.fechaStr;
                    newClient.orden_proactivo = retorno.orden;
                    if (retorno.factura) newClient.factura_proactivo = retorno.factura;
                    newClient.servicio_proactivo = "Proactivo";
                    newClient.asesor_proactivo = retorno.asesor;
                }

                newRecords.push(newClient);
            });

            resolve({ newRecords, discardedRecords });
        } catch (error) { reject(error); }
    });
}
//#endregion

//#region SECCIÓN 2: DIRECTORIO TELEFÓNICO E IMPORTES (Opción 2)
export async function enrichClientDataActivos(file, currentDatabase) {
    return new Promise(async (resolve, reject) => {
        try {
            const data = await readFileAsArrayBuffer(file);
            const workbook = XLSX.read(data, { type: 'array' });
            const rawData = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { raw: false, defval: "" });
            
            const mapaDetalles = {};
            rawData.forEach(row => {
                const orden = String(row['Orden'] || row['NO. ORDEN'] || '').trim();
                if(!orden) return;
                
                const cel = String(row['Celular'] || '').trim();
                const tel = String(row['Telefono'] || '').trim();
                let mejorTelefono = cel || tel;
                
                const rawImporte = String(row['Importe  S/iva '] || row['Importe S/iva'] || row['Importe'] || '').trim();
                const cleanImporte = rawImporte.replace(/[^0-9.-]/g, '');
                const auto = String(row['Auto'] || '').trim();
                const vin = String(row['Serie'] || row['VIN'] || '').trim();
                
                mapaDetalles[orden] = { telefono: mejorTelefono, auto: auto, vin: vin, importe: cleanImporte };
            });
            
            let recordsToUpdate = [];
            currentDatabase.forEach(client => {
                const detalles = mapaDetalles[client.orden];
                if (detalles) {
                    let updated = false;
                    if (detalles.telefono && (client.telefono === 'Pendiente' || client.telefono === '')) { client.telefono = detalles.telefono; updated = true; }
                    if (detalles.auto && client.auto === 'N/D') { client.auto = detalles.auto; updated = true; }
                    if (detalles.vin && client.vin === 'N/D') { client.vin = detalles.vin; updated = true; }
                    if (detalles.importe) { client.importe = detalles.importe; updated = true; }
                    
                    if (updated) recordsToUpdate.push(client);
                }
            });
            resolve(recordsToUpdate);
        } catch (error) { reject(error); }
    });
}
//#endregion

//#region SECCIÓN 3: AUDITORÍA DE CALIDAD / KMs / CORTESÍAS (Opción 3)
export async function crossReferenceServicesActivos(files, currentDatabase) {
    return new Promise(async (resolve, reject) => {
        try {
            const mapaOrdenes = {};
            
            for (let i = 0; i < files.length; i++) {
                const data = await readFileAsArrayBuffer(files[i]);
                const workbook = XLSX.read(data, { type: 'array' });
                const rawAsesores = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]], { range: 3, defval: "" }); 

                rawAsesores.forEach(row => {
                    const orden = String(leerCampoExcelFlexible(row, ['ORDEN', 'NO. ORDEN', 'Orden']) || '').trim();
                    const factura = normalizarFolioFactura(leerCampoExcelFlexible(row, ['NO.FACTURA', 'NO. FACTURA', 'FACTURA', 'Factura']));
                    const clasificacion = String(leerCampoExcelFlexible(row, ['CLASIFICACION', 'CLASIFICACIÓN']) || '').trim().toUpperCase();
                    const descripcion = String(leerCampoExcelFlexible(row, ['DESCRIPCION', 'DESCRIPCIÓN']) || '').trim();
                    
                    if (orden && clasificacion) {
                        if (!mapaOrdenes[orden]) mapaOrdenes[orden] = { lineas: [], factura: '' };
                        if (factura && !mapaOrdenes[orden].factura) mapaOrdenes[orden].factura = factura;
                        mapaOrdenes[orden].lineas.push({ clasificacion, descripcion, factura });
                    }
                });
            }

            const extraerMejorServicio = (lineas) => {
                const lineasMant = lineas.filter(l => l.clasificacion === 'MO DE MANTENIMIENTO');
                if (lineasMant.length > 0) {
                    let maxKms = -1;
                    let mejor = "Mantenimiento";
                    lineasMant.forEach(linea => {
                        const match = linea.descripcion.match(/([\d,]+)\s*KMS/i);
                        if (match) {
                            const kmsNumber = parseInt(match[1].replace(/,/g, ''), 10);
                            if (kmsNumber > maxKms) { maxKms = kmsNumber; mejor = linea.descripcion; }
                        } else if (maxKms === -1 && linea.descripcion) {
                            mejor = linea.descripcion;
                        }
                    });
                    return { esMant: true, servicio: mejor };
                }
                const resumenOtros = lineas
                    .map(l => l.descripcion || l.clasificacion)
                    .filter(Boolean)
                    .slice(0, 2)
                    .join(' · ');
                return { esMant: false, servicio: resumenOtros || 'Servicio en Taller' };
            };

            let pendingPurge = []; 
            let verified = []; 
            let unaffected = [];
            
            currentDatabase.forEach(client => {
                const dataTaller = mapaOrdenes[client.orden];
                const dataProact = client.orden_proactivo ? mapaOrdenes[client.orden_proactivo] : null;
                let updatedProact = false;

                if (dataProact && dataProact.lineas.length > 0) {
                    const infoP = extraerMejorServicio(dataProact.lineas);
                    client.servicio_realizado = infoP.servicio;
                    if (dataProact.factura) client.factura_proactivo = dataProact.factura;
                    if (client.contactado === 'PROACTIVO' && infoP.esMant) {
                        client.contactado = 'PROACTIVO_CONFIRMADO';
                    }
                    if (client.servicio_proactivo === 'Facturó Adelantado') {
                        client.servicio_proactivo = 'Proactivo';
                    }
                    updatedProact = true;
                }
                
                if (!dataTaller) { 
                    if (updatedProact) verified.push(client);
                    else unaffected.push(client); 
                } else {
                    const infoBase = extraerMejorServicio(dataTaller.lineas);
                    if (infoBase.esMant) {
                        client.ultimo_servicio = infoBase.servicio;
                        if (client.servicio_proactivo === 'Facturó Adelantado') {
                            client.servicio_proactivo = 'Proactivo';
                        }
                        verified.push(client);
                    } else {
                        client.motivos_eliminacion = dataTaller.lineas.map(l => `${l.clasificacion}: ${l.descripcion}`).join(' | ');
                        pendingPurge.push(client);
                    }
                }
            });
            resolve({ verified, pendingPurge, unaffected });
        } catch (error) { reject(error); }
    });
}
//#endregion

//#region SECCIÓN 4: CITAS EFECTIVAS POR VIN (2 ASESORES + CORTE INDIVIDUAL -45 DÍAS + MULTIBASE/MULTIMES)
export async function markEffectiveAppointments(fileFacturas, filesAsesores, currentDatabase, mesTrabajo) {
    return new Promise(async (resolve, reject) => {
        try {
            const asesorFiles = Array.isArray(filesAsesores)
                ? filesAsesores.filter(Boolean)
                : (filesAsesores ? [filesAsesores] : []);

            const dataFacturas = await readFileAsArrayBuffer(fileFacturas);
            const wbFacturas = XLSX.read(dataFacturas, { type: 'array' });
            const rawFacturas = XLSX.utils.sheet_to_json(wbFacturas.Sheets[wbFacturas.SheetNames[0]], { defval: "" });

            const mapFacturaData = {};
            rawFacturas.forEach(row => {
                const factura = normalizarFolioFactura(leerCampoExcelFlexible(row, ['Factura', 'FACTURA', 'NO.FACTURA', 'NO. FACTURA', 'NO FACTURA']));
                const orden = String(leerCampoExcelFlexible(row, ['NO. ORDEN', 'ORDEN', 'Orden']) || '').trim();
                const vin = String(leerCampoExcelFlexible(row, ['No. SERIE', 'NO. SERIE', 'SERIE', 'VIN', 'NIV']) || '').trim().toUpperCase();
                const fechaFac = leerCampoExcelFlexible(row, ['FECHA', 'FECHA FACTURA', 'Fecha']);
                if (factura && vin) {
                    const info = { vin, fechaFac, factura, orden };
                    mapFacturaData[factura] = info;
                    const sinCeros = factura.replace(/^0+/, '');
                    if (sinCeros && !mapFacturaData[sinCeros]) mapFacturaData[sinCeros] = info;
                }
            });

            const mapVinToServicio = {};
            for (let i = 0; i < asesorFiles.length; i++) {
                const dataAsesores = await readFileAsArrayBuffer(asesorFiles[i]);
                const wbAsesores = XLSX.read(dataAsesores, { type: 'array' });
                const rawAsesores = XLSX.utils.sheet_to_json(wbAsesores.Sheets[wbAsesores.SheetNames[0]], { range: 3, defval: "" });

                rawAsesores.forEach(row => {
                    const factura = normalizarFolioFactura(leerCampoExcelFlexible(row, ['NO.FACTURA', 'NO. FACTURA', 'FACTURA', 'Factura']));
                    const ordenRow = String(leerCampoExcelFlexible(row, ['ORDEN', 'NO. ORDEN', 'Orden']) || '').trim();
                    const clasificacion = String(leerCampoExcelFlexible(row, ['CLASIFICACION', 'CLASIFICACIÓN']) || '').trim().toUpperCase();
                    const descripcion = String(leerCampoExcelFlexible(row, ['DESCRIPCION', 'DESCRIPCIÓN']) || '').trim();

                    if (factura && clasificacion.includes('MO DE MANTENIMIENTO')) {
                        const facData = mapFacturaData[factura] || mapFacturaData[factura.replace(/^0+/, '')];
                        if (facData && facData.vin) {
                            const fechaActualObj = parseExcelDate(facData.fechaFac);
                            if (!mapVinToServicio[facData.vin]) {
                                mapVinToServicio[facData.vin] = {
                                    descripciones: [],
                                    fecha_factura: facData.fechaFac,
                                    fechaObj: fechaActualObj,
                                    factura: facData.factura || factura,
                                    orden: facData.orden || ordenRow || ''
                                };
                            } else if (fechaActualObj && (!mapVinToServicio[facData.vin].fechaObj || fechaActualObj > mapVinToServicio[facData.vin].fechaObj)) {
                                mapVinToServicio[facData.vin].fecha_factura = facData.fechaFac;
                                mapVinToServicio[facData.vin].fechaObj = fechaActualObj;
                                mapVinToServicio[facData.vin].factura = facData.factura || factura;
                                mapVinToServicio[facData.vin].orden = facData.orden || ordenRow || mapVinToServicio[facData.vin].orden;
                            }
                            if (descripcion) {
                                mapVinToServicio[facData.vin].descripciones.push(descripcion);
                            }
                        }
                    }
                });
            }

            let verifiedRecords = [];
            currentDatabase.forEach(client => {
                // Solo omite clientes ya cerrados/confirmados definitivamente.
                // Los Citados Pendientes (agendo === 'SI'), Pendientes, Rezagados, Inactivos y PROACTIVO
                // SÍ se evalúan cuando llega su factura real de MO DE MANTENIMIENTO.
                if (
                    client.contactado === 'CITA_EFECTIVA' ||
                    (client.contactado === 'PROACTIVO_CONFIRMADO' && client.factura_efectiva && client.servicio_realizado)
                ) {
                    return;
                }

                const dbVin = String(client.vin || '').trim().toUpperCase();
                if (!dbVin || dbVin === 'N/D') return;
                const dataServicio = mapVinToServicio[dbVin];
                
                if (dataServicio && dataServicio.descripciones.length > 0) {
                    let maxKms = -1; let mejorServicio = "Mantenimiento Confirmado"; 
                    
                    dataServicio.descripciones.forEach(desc => {
                        const match = desc.match(/([\d,]+)\s*KMS/i);
                        if (match) {
                            const kmsNumber = parseInt(match[1].replace(/,/g, ''), 10); 
                            if (kmsNumber > maxKms) { maxKms = kmsNumber; mejorServicio = desc; }
                        } else { if(maxKms === -1) mejorServicio = desc; }
                    });
                    
                    const fechaFactura = dataServicio.fechaObj || parseExcelDate(dataServicio.fecha_factura);
                    const fechaProxServicio = parseExcelDate(client.proximo_servicio);

                    const esRezagado = esClienteRezagado(client);
                    const esInactivo = client.tab_type === 'inactivos';
                    const yaEstabaCitado = client.agendo === 'SI';

                    // Corte individual: 45 días antes de su propio proximo_servicio (solo si NO estaba ya citado por CRM)
                    let estatusFinal = 'CITA_EFECTIVA';
                    if (!yaEstabaCitado && !esRezagado && !esInactivo && fechaFactura && fechaProxServicio) {
                        const fechaCorte45 = new Date(
                            fechaProxServicio.getFullYear(),
                            fechaProxServicio.getMonth(),
                            fechaProxServicio.getDate() - 45
                        );
                        if (fechaFactura < fechaCorte45) {
                            // Ya trae factura + MO DE MANTENIMIENTO confirmado por sábana → PROACTIVO_CONFIRMADO
                            estatusFinal = 'PROACTIVO_CONFIRMADO';
                        }
                    }

                    let fechaPrint = fechaFactura ? formatDateDDMMYYYY(fechaFactura) : String(dataServicio.fecha_factura || '').trim();
                    const seccion = esInactivo
                        ? 'inactivos'
                        : (esRezagado ? 'rezagados' : (client.tab_type === 'primer' ? 'primer' : 'activos'));

                    const facTxt = dataServicio.factura ? ` · Fac. ${dataServicio.factura}` : '';
                    const fechaLog = formatLogTimestamp(new Date());
                    const logMsg = `${fechaLog} | ${estatusFinal} CONFIRMADA POR TALLER (${fechaPrint}${facTxt}): ${mejorServicio}.`;

                    verifiedRecords.push({
                        firebaseId: client.firebaseId,
                        mes_anio: client.mes_anio || '',
                        eraCitadoPendiente: yaEstabaCitado,
                        seccion,
                        servicio_realizado: mejorServicio,
                        fecha_factura_efectiva: fechaPrint,
                        factura_efectiva: dataServicio.factura || '',
                        orden_efectiva: dataServicio.orden || '',
                        contactado: estatusFinal,
                        agendo: estatusFinal === 'CITA_EFECTIVA' || estatusFinal === 'PROACTIVO_CONFIRMADO' ? 'SI' : (client.agendo || 'NO'),
                        paso_actual: getFinalStepIndex(client),
                        motivo_pausa: '',
                        logMsg,
                        esProactivoActualizado: estatusFinal === 'PROACTIVO' || estatusFinal === 'PROACTIVO_CONFIRMADO',
                        limpiarProactivo: estatusFinal === 'CITA_EFECTIVA' && Boolean(client.servicio_proactivo || client.orden_proactivo || client.factura_proactivo)
                    });
                }
            });
            
            resolve(verifiedRecords);
        } catch (error) { reject(error); }
    });
}
//#endregion

//#region SECCIÓN 5: CONFIRMA PREPIKING (Opción 6 - Solo MO DE MANTENIMIENTO + Auto-Reprogramación *)
export async function confirmPrepikingAppointments(file, allDatabase) {
    return new Promise(async (resolve, reject) => {
        try {
            const data = await readFileAsArrayBuffer(file);
            const workbook = XLSX.read(data, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            // Lectura por posición de columna (A=0, B=1 ... F=5 ... H=7 ... L=11)
            const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });

            const mapVinToCita = new Map();
            let currentCita = null;

            rows.forEach((row) => {
                if (!Array.isArray(row)) return;

                const vin = String(row[7] || '').trim().toUpperCase();      // Columna H
                const fechaRaw = String(row[1] || '').trim();               // Columna B
                const estatus = String(row[11] || '').trim().toUpperCase(); // Columna L
                const colF = String(row[5] || '').trim().toUpperCase();     // Columna F

                // 1. Si la fila trae un VIN de 17 caracteres, inicia un nuevo bloque de cita
                if (vin.length === 17) {
                    if (estatus.includes('CANCEL')) {
                        currentCita = null;
                        return;
                    }
                    const fechaObj = parseExcelDate(fechaRaw);
                    if (!fechaObj) {
                        currentCita = null;
                        return;
                    }
                    const yyyy = fechaObj.getFullYear();
                    const mm = String(fechaObj.getMonth() + 1).padStart(2, '0');
                    const dd = String(fechaObj.getDate()).padStart(2, '0');
                    currentCita = {
                        vin,
                        fechaObj,
                        fechaISO: `${yyyy}-${mm}-${dd}`,
                        fechaPrint: `${dd}/${mm}/${yyyy}`
                    };

                    // Por si viniera MO DE MANTENIMIENTO en la misma fila
                    if (colF.includes('MO DE MANTENIMIENTO')) {
                        const prev = mapVinToCita.get(vin);
                        if (!prev || currentCita.fechaObj >= prev.fechaObj) {
                            mapVinToCita.set(vin, { ...currentCita });
                        }
                    }
                    return;
                }

                // 2. Filas de detalle debajo de la cita: validar Columna F = MO DE MANTENIMIENTO
                if (currentCita && colF.includes('MO DE MANTENIMIENTO')) {
                    const prev = mapVinToCita.get(currentCita.vin);
                    if (!prev || currentCita.fechaObj >= prev.fechaObj) {
                        mapVinToCita.set(currentCita.vin, { ...currentCita });
                    }
                }
            });

            const now = new Date();
            const fechaLog = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

            const updates = [];

            allDatabase.forEach((client) => {
                // Busca en Activos, Primer Servicio, Rezagados e Inactivos
                if (client.tab_type !== 'activos' && client.tab_type !== 'primer' && client.tab_type !== 'inactivos' && client.tab_type !== 'rezagados') return;

                // Descarta clientes ya cerrados
                if (
                    client.contactado === 'CITA_EFECTIVA' ||
                    client.contactado === 'PROACTIVO' ||
                    client.contactado === 'PROACTIVO_CONFIRMADO' ||
                    client.contactado === 'PERDIDO'
                ) {
                    return;
                }

                const dbVin = String(client.vin || '').trim().toUpperCase();
                const citaInfo = mapVinToCita.get(dbVin);
                if (!citaInfo || !client.firebaseId) return;

                const finalStep = getFinalStepIndex(client);

                // CASO A: Cliente aún NO estaba citado -> Confirmar nueva cita
                if (client.agendo !== 'SI') {
                    const logMsg = `${fechaLog} | CITA CONFIRMADA POR PREPIKING (${citaInfo.fechaPrint}).`;
                    const nuevasLlamadas = [...(client.llamadas || []), logMsg];

                    updates.push({
                        client,
                        firebaseId: client.firebaseId,
                        esReprogramacion: false,
                        logMsg,
                        data: {
                            agendo: 'SI',
                            contactado: 'PENDIENTE',
                            paso_previo_cita: Math.min(client.paso_actual || 0, Math.max(0, finalStep - 1)),
                            paso_actual: finalStep,
                            fecha_cita: citaInfo.fechaISO,
                            llamadas: nuevasLlamadas
                        }
                    });
                }
                // CASO B: Cliente YA estaba citado pero trae una fecha distinta -> Reprogramación automática (*)
                else if (client.fecha_cita && client.fecha_cita !== citaInfo.fechaISO) {
                    const reprogCount = (client.reprogramaciones || 0) + 1;
                    const logMsg = `${fechaLog} | CITA REPROGRAMADA POR PREPIKING (${citaInfo.fechaPrint}) [${'*'.repeat(reprogCount)}].`;
                    const nuevasLlamadas = [...(client.llamadas || []), logMsg];

                    updates.push({
                        client,
                        firebaseId: client.firebaseId,
                        esReprogramacion: true,
                        logMsg,
                        data: {
                            fecha_cita: citaInfo.fechaISO,
                            reprogramaciones: reprogCount,
                            llamadas: nuevasLlamadas
                        }
                    });
                }
            });

            resolve({ updates, totalVinsExcel: mapVinToCita.size });
        } catch (error) {
            reject(error);
        }
    });
}
//#endregion