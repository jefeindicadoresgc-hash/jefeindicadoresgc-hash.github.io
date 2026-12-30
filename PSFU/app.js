import { initializeApp } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import { getDatabase, ref, get, update, set } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";
import { getFirestore, collection, getDocs } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-firestore.js";
import { createPeriodicPoller, safeRtdbGet } from "../JS/shared/firebase_sync.js";
import { mountTeamTasksPanel } from "../JS/shared/team_tasks.js";
import { mountIdeaGaeseonPanel } from "../JS/shared/idea_gaeseon.js";

// #region 1. CONFIGURACIÓN FIREBASE Y ESTADO GLOBAL
const firebaseConfig = {
    apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
    authDomain: "tablero-pruebas.firebaseapp.com",
    databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
    projectId: "tablero-pruebas"
};

const app = initializeApp(firebaseConfig);
const database = getDatabase(app);
const dbFirestore = getFirestore(app);

// Ventana oficial de carga y tabla general: hoy menos 45 días
const VENTANA_DIAS = 45;

let rawHistorialData = {};
let rawPsfuAgregados = {};
let allFirebaseData = []; // Fusión filtrada a últimos 45 días

// Datos en vivo desde Main (ordenes.xls) y Sábana de Asesores (Firestore)
let ordenesFacturadasPorMes = {}; // { YYYY_MM: { ultima_act, ordenes: { ... } } }
let facturasMantenimientoMap = new Map(); // claveFacturaNorm -> { factura, asesor, descripcion, categoria_km }
let sabanaServiciosTotal = 0;
let sabanaFuenteTxt = "Sincronizando Sábana...";

// Caché en memoria del último Excel DMS subido ("reporte para los datos.xls")
let excelDMSCachePorOrden = {};
let excelDMSCachePorVin = {};

let vistaActual = "objetivo"; // 'objetivo' | 'cortes' | 'tabla' | 'ocultos'
let modoObjetivoMes = false;
let filtroPsfuKPI = "all"; // 'all' | 'pendientes' | 'contactados' | 'alertas' | 'sin_excel'
let corteQuincena = "Q1"; // 'Q1' (1-15) | 'Q2' (16-31) | 'MES'
let filtroCorteKPI = "servicios"; // 'servicios' | 'listos' | 'faltan_psfu' | 'sin_facturar' | 'no_mto'
let isAdmin = false;
let primeraCargaLista = false;

// Estado del cajón lateral (Drawer)
let drawerRowId = null;
let drawerChipsState = {
    Contactado: "",
    Calificacion_Lavado: "",
    Atencion_Entrega: "",
    NPS: ""
};

// Listas filtradas actuales (para navegación "Guardar y Siguiente" y exportación)
let listaObjetivoVisible = [];
let listaTablaVisible = [];
let listaOcultosVisible = [];
let resultadoCorteActual = null;

const mxnFormat = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2
});
// #endregion

// #region 2. UTILIDADES DE FECHA, TEXTO, FACTURAS, WHATSAPP Y TOAST
function escapeHTML(texto) {
    return String(texto ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function getHoyISO() {
    const h = new Date();
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}

function getAyerISO() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function getCorte45DiasDate() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - VENTANA_DIAS);
    return d;
}

function dateToISO(dateObj) {
    if (!dateObj || isNaN(dateObj.getTime())) return "";
    return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
}

function dateToDMY(dateObj) {
    if (!dateObj || isNaN(dateObj.getTime())) return "";
    return `${String(dateObj.getDate()).padStart(2, "0")}/${String(dateObj.getMonth() + 1).padStart(2, "0")}/${dateObj.getFullYear()}`;
}

function isoToDMY(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso || "";
    return `${m[3]}/${m[2]}/${m[1]}`;
}

function parseDateString(dateStr) {
    if (dateStr === null || dateStr === undefined || dateStr === "") return null;
    if (typeof dateStr === "number") {
        if (dateStr > 100000000000) return new Date(dateStr);
        const utc = new Date(Math.round((dateStr - 25569) * 86400 * 1000));
        return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    }
    const str = String(dateStr).trim();
    if (!str) return null;
    if (/^\d{12,13}$/.test(str)) return new Date(Number(str));
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        const [y, m, d] = str.slice(0, 10).split("-").map(Number);
        return new Date(y, m - 1, d);
    }
    const parts = str.split("/");
    if (parts.length === 3) {
        const d = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        let y = parseInt(parts[2], 10);
        if (y < 100) y += 2000;
        if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m - 1, d);
    }
    const fallback = new Date(str);
    return isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * Obtiene la fecha de entrega en Prepiking para el Objetivo Diario:
 * Prioridad 1: timestampEntrega
 * Prioridad 2: Fecha (cita)
 * Prioridad 3: FechaCierre (factura)
 */
function obtenerEntregaInfo(row) {
    let dateObj = null;
    let horaStr = "";
    let origen = "sin_fecha";

    if (row.timestampEntrega) {
        const tsNum = Number(row.timestampEntrega);
        if (!isNaN(tsNum) && tsNum > 0) {
            const d = new Date(tsNum);
            if (!isNaN(d.getTime())) {
                dateObj = d;
                horaStr = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
                origen = "entrega";
            }
        }
    }

    if (!dateObj && row.Fecha) {
        const d = parseDateString(row.Fecha);
        if (d) {
            dateObj = d;
            horaStr = row.Hora ? String(row.Hora).slice(0, 5) : "";
            origen = "cita";
        }
    }

    if (!dateObj && row.FechaCierre) {
        const d = parseDateString(row.FechaCierre);
        if (d) {
            dateObj = d;
            origen = "cierre";
        }
    }

    if (!dateObj) {
        return { iso: "", dmy: "Sin fecha", corta: "—", hora: "", ts: 0, dateObj: null, origen };
    }

    const iso = dateToISO(dateObj);
    const dmy = dateToDMY(dateObj);
    const corta = `${String(dateObj.getDate()).padStart(2, "0")}/${String(dateObj.getMonth() + 1).padStart(2, "0")}`;
    return { iso, dmy, corta, hora: horaStr, ts: dateObj.getTime(), dateObj, origen };
}

function estaEnVentana45Dias(row) {
    const limite = getCorte45DiasDate();
    const entrega = obtenerEntregaInfo(row);
    const cierre = parseDateString(row.FechaCierre);
    const refDate = cierre || entrega.dateObj;
    if (!refDate) return true; // No ocultar registros recién creados sin fecha
    return refDate >= limite;
}

function normalizarClaveFactura(fac) {
    const raw = String(fac || "").trim().toUpperCase();
    if (!raw) return "";
    const soloDigitos = raw.replace(/\D/g, "").replace(/^0+/, "");
    return soloDigitos || raw;
}

function normalizarOrden(ord) {
    return String(ord || "").trim().toUpperCase();
}

function normalizarVin(vin) {
    return String(vin || "").trim().toUpperCase();
}

function splitName(fullName) {
    if (!fullName) return { first: "", last: "" };
    const parts = String(fullName).trim().split(/\s+/);
    if (parts.length === 1) return { first: parts[0], last: "" };
    const first = parts.shift();
    const last = parts.join(" ");
    return { first, last };
}

function esPrimeraOcasion(motivo) {
    if (!motivo) return "N";
    const numeros = String(motivo).replace(/,/g, "").match(/\d+/g);
    if (numeros && numeros.includes("10000")) return "Y";
    return "N";
}

function formatAsesor(asesorStr) {
    if (!asesorStr) return "";
    const match = String(asesorStr).match(/(0[12]\s*ASE)[-\s]+([A-ZÁÉÍÓÚÑ]+)/i);
    if (match) return `${match[1].replace("-", "").trim()} ${match[2]}`.toUpperCase();
    return String(asesorStr).split(" ")[0].toUpperCase();
}

function formatAsesorLegible(asesorStr) {
    const raw = String(asesorStr || "").trim();
    if (!raw) return "Sin asesor";
    const up = raw.toUpperCase();
    if (up.includes("JARED")) return up.includes("GARANT") ? "Garantía · Luis Jared" : "Luis Jared";
    if (up.includes("EUGENIA")) return up.includes("GARANT") ? "Garantía · Eugenia" : "Eugenia Narcia";
    return formatAsesor(raw);
}

function normalizarAsesorFiltro(asesorStr) {
    const up = String(asesorStr || "").toUpperCase();
    if (up.includes("JARED")) return "JARED";
    if (up.includes("EUGENIA")) return "EUGENIA";
    return up.trim() || "OTRO";
}

function esContactadoSi(row) {
    const v = String(row.Contactado || "").trim().toLowerCase();
    return v === "si" || v === "sí";
}

function esContactadoNo(row) {
    return String(row.Contactado || "").trim().toLowerCase() === "no";
}

function esGestionado(row) {
    return esContactadoSi(row) || esContactadoNo(row);
}

function esCalifMolesto(row) {
    return String(row.calif || "").toLowerCase().includes("molesto");
}

function esCalifDudoso(row) {
    return String(row.calif || "").toLowerCase().includes("dudoso");
}

function esNpsBajo(row) {
    if (row.NPS === "" || row.NPS === null || row.NPS === undefined) return false;
    const n = Number(row.NPS);
    return !isNaN(n) && n <= 6;
}

function esServicioMalo(row) {
    return String(row.Calificacion_Lavado || "").toLowerCase() === "malo" ||
           String(row.Atencion_Entrega || "").toLowerCase() === "mala";
}

function esAlertaCalidad(row) {
    return esCalifMolesto(row) || esNpsBajo(row) || esServicioMalo(row);
}

function faltaExcelDMS(row) {
    return !String(row.TelefonoExcel || "").trim() && !String(row.OrdenReparacion || "").trim();
}

function limpiarTelefono(tel) {
    return String(tel || "").replace(/\D/g, "");
}

function capitalizarNombre(nombre) {
    const limpio = String(nombre || "").trim();
    if (!limpio) return "";
    return limpio
        .toLowerCase()
        .split(/\s+/)
        .map(p => p ? p.charAt(0).toUpperCase() + p.slice(1) : "")
        .join(" ");
}

/**
 * Speech personalizado de WhatsApp:
 * - Opción C automática (Contención) si el asesor marcó Molesto o Dudoso
 * - Opción A (Cálido y profesional) para seguimiento estándar
 */
function construirSpeechWhatsApp(row) {
    const nombreBase = row?.NombreExcel || row?.Cliente || "";
    const primerNombre = capitalizarNombre(splitName(nombreBase).first) || "estimado cliente";
    const vehiculo = String(row?.Vehiculo || "vehículo Hyundai").trim();
    const asesor = formatAsesorLegible(row?.Asesor).replace(/^Garantía\s*·\s*/i, "");
    const esContencion = esCalifMolesto(row) || esCalifDudoso(row);

    if (esContencion) {
        return {
            tipo: "contencion",
            etiqueta: "Speech de Contención (Molesto / Dudoso)",
            texto: `Hola ${primerNombre}, le saluda el área de Atención a Clientes de Hyundai Coatzacoalcos. Damos seguimiento a la reciente visita de su ${vehiculo} con ${asesor} porque nos importa asegurarnos de que todo haya quedado a su entera satisfacción. ¿Podría compartirnos cómo se encuentra su unidad y si hay algún pendiente en el que podamos apoyarle de inmediato? Quedamos atentos.`
        };
    }

    return {
        tipo: "estandar",
        etiqueta: "Speech Estándar Personalizado",
        texto: `Hola ${primerNombre}, le saludamos de Hyundai Coatzacoalcos 👋. Esperamos que esté disfrutando su ${vehiculo} tras su reciente visita de servicio con su asesor ${asesor}. Para nosotros es muy importante conocer su opinión: en una escala del 0 al 10, ¿qué tan satisfecho(a) quedó con la atención recibida y el lavado de su unidad? ¡Agradecemos mucho su respuesta y quedamos a sus órdenes! 🚗✨`
    };
}

function construirUrlWhatsApp(row) {
    const digitos = limpiarTelefono(row?.TelefonoExcel);
    if (digitos.length < 7) return "";
    const num = digitos.length === 10 ? `52${digitos}` : digitos;
    const speech = construirSpeechWhatsApp(row);
    return `https://wa.me/${num}?text=${encodeURIComponent(speech.texto)}`;
}

function rutaNodoRegistro(row) {
    return row?._nodoOrigen === "psfu_agregados" ? "psfu_agregados" : "historial_completado";
}

let toastTimer = null;
function mostrarToast(mensaje) {
    const el = document.getElementById("toastAviso");
    if (!el) return;
    el.innerText = mensaje;
    el.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = "none"; }, 3600);
}

let confirmCallback = null;
function abrirConfirmacion(titulo, mensaje, textoBtn, onAccept) {
    document.getElementById("confirmTitulo").innerText = titulo;
    document.getElementById("confirmMensaje").innerText = mensaje;
    document.getElementById("btnConfirmAceptar").innerText = textoBtn || "Confirmar";
    confirmCallback = onAccept;
    document.getElementById("modalConfirmar").classList.add("abierto");
}

function cerrarConfirmacion() {
    document.getElementById("modalConfirmar").classList.remove("abierto");
    confirmCallback = null;
}
// #endregion

// #region 3. FUSIÓN DE DATOS (45 DÍAS), SÁBANA Y ÓRDENES FACTURADAS
const rtdbApiPsfu = { ref, get, update, set };
let psfuPoller = null;
let psfuTasksCtrl = null;
let psfuGaeseonCtrl = null;

function reconstruirBaseActiva45Dias(incluirHistorico = false) {
    const combinados = [];
    Object.keys(rawHistorialData || {}).forEach(key => {
        const reg = { ...rawHistorialData[key], id: key, _nodoOrigen: "historial_completado" };
        if (incluirHistorico || estaEnVentana45Dias(reg)) combinados.push(reg);
    });
    Object.keys(rawPsfuAgregados || {}).forEach(key => {
        const reg = { ...rawPsfuAgregados[key], id: key, _nodoOrigen: "psfu_agregados" };
        if (incluirHistorico || estaEnVentana45Dias(reg)) combinados.push(reg);
    });
    allFirebaseData = combinados;
}

function extraerMantenimientoDesdeSnapCrudo(listaFilas, nombreAsesor) {
    const out = [];
    if (!Array.isArray(listaFilas)) return out;
    listaFilas.forEach(r => {
        if (!r) return;
        const clasif = String(r.CLASIFICACION || r.clasificacion || "").toUpperCase();
        if (!clasif.includes("MANTENIMIENTO")) return;
        const fac = String(r["NO.FACTURA"] || r.NO_FACTURA || r.factura || "").trim().toUpperCase();
        if (!fac) return;
        const desc = String(r.DESCRIPCION || r.descripcion || "").trim();
        const m = desc.match(/(\d{2,3})[,\.\s]*000/);
        let cat = "";
        if (m) {
            const num = parseInt(m[1], 10);
            cat = num >= 100 ? "100 o más" : String(num);
        }
        out.push({ factura: fac, asesor: nombreAsesor, descripcion: desc, categoria_km: cat });
    });
    return out;
}

async function cargarSabanaFirestore() {
    try {
        const snapshot = await getDocs(collection(dbFirestore, "comisiones_app"));
        const nuevoMapa = new Map();
        let detalleDoc = null;
        let serviciosDataDoc = null;
        const snapsCrudos = [];

        snapshot.forEach(docSnap => {
            const d = docSnap.data()?.datos;
            if (docSnap.id === "servicios_facturas_detalle" && d && typeof d === "object") {
                detalleDoc = d;
            } else if (docSnap.id === "servicios_data" && d && typeof d === "object") {
                serviciosDataDoc = d;
            } else if (docSnap.id.startsWith("snap_crudo_") && Array.isArray(d)) {
                const ase = docSnap.id.replace("snap_crudo_", "");
                snapsCrudos.push({ asesor: ase, filas: d });
            }
        });

        snapsCrudos.forEach(({ asesor, filas }) => {
            extraerMantenimientoDesdeSnapCrudo(filas, asesor).forEach(item => {
                const k = normalizarClaveFactura(item.factura);
                if (k && !nuevoMapa.has(k)) nuevoMapa.set(k, item);
            });
        });

        if (detalleDoc) {
            Object.entries(detalleDoc).forEach(([asesor, lista]) => {
                if (!Array.isArray(lista)) return;
                lista.forEach(item => {
                    const k = normalizarClaveFactura(item.factura);
                    if (k) nuevoMapa.set(k, { ...item, asesor: item.asesor || asesor });
                });
            });
        }

        let totServ = 0;
        if (serviciosDataDoc) {
            Object.values(serviciosDataDoc).forEach(objAsesor => {
                if (objAsesor && typeof objAsesor === "object") {
                    Object.values(objAsesor).forEach(v => { totServ += Number(v) || 0; });
                }
            });
        }

        facturasMantenimientoMap = nuevoMapa;
        sabanaServiciosTotal = totServ || nuevoMapa.size;
        sabanaFuenteTxt = nuevoMapa.size > 0
            ? `Sábana conectada (${nuevoMapa.size} facturas de servicio)`
            : "Sábana sin facturas de mantenimiento aún";
    } catch (err) {
        console.error("Error leyendo Firestore comisiones_app:", err);
        sabanaFuenteTxt = "Error conectando Sábana";
    }
}

function escucharSabanaFirestore() {
    cargarSabanaFirestore().then(() => renderizarVistaActiva());
}

function escucharOrdenesFacturadasMain() {
    // Cargado en polling R2 por psfuPoller
}

function obtenerTodasOrdenesFacturadasArray() {
    const arr = [];
    Object.values(ordenesFacturadasPorMes || {}).forEach(mesObj => {
        if (mesObj && mesObj.ordenes && typeof mesObj.ordenes === "object") {
            Object.values(mesObj.ordenes).forEach(o => { if (o && o.orden) arr.push(o); });
        }
    });
    return arr;
}

function esOrdenMantenimientoPorSabana(ordenObj) {
    const kFac = normalizarClaveFactura(ordenObj?.factura);
    if (kFac && facturasMantenimientoMap.has(kFac)) {
        return { esMto: true, info: facturasMantenimientoMap.get(kFac), fuente: "sabana" };
    }
    return { esMto: false, info: null, fuente: "ninguna" };
}

function esServicioMantenimientoTexto(servicioStr) {
    const s = String(servicioStr || "").toUpperCase();
    if (!s) return false;
    return /(\d{2,3})[,\.\s]*000/.test(s) || s.includes("MANTENIMIENTO") || s.includes("SERVICIO");
}

function perteneceAQuincena(fechaDate, anioNum, mesNum, quincena) {
    if (!fechaDate || isNaN(fechaDate.getTime())) return false;
    if (fechaDate.getFullYear() !== anioNum || (fechaDate.getMonth() + 1) !== mesNum) return false;
    const dia = fechaDate.getDate();
    if (quincena === "Q1") return dia >= 1 && dia <= 15;
    if (quincena === "Q2") return dia >= 16 && dia <= 31;
    return true;
}

/**
 * Motor central de Conciliación Quincenal (1-15 envío día 16 / 16-31 envío día 1):
 * Cruza ordenes.xls (Main) + Sábana de Asesores (Firestore) + PSFU (historial_completado + psfu_agregados)
 */
function calcularConciliacionCorte(anioStr, mesStr, quincena) {
    const anioNum = parseInt(anioStr, 10);
    const mesNum = parseInt(mesStr, 10);
    const claveMes = `${anioStr}_${mesStr}`;
    const mesData = ordenesFacturadasPorMes[claveMes];
    const ordenesMes = mesData?.ordenes ? Object.values(mesData.ordenes) : [];
    const tieneSabana = facturasMantenimientoMap.size > 0;

    // Filtrar órdenes facturadas de Main que caen en la quincena elegida (solo Normales 'N' para servicios)
    const ordenesQuincena = ordenesMes.filter(o => {
        const d = parseDateString(o.fecha);
        return perteneceAQuincena(d, anioNum, mesNum, quincena);
    });

    const activosPsfu = allFirebaseData.filter(r => !r.descartado);

    // Índices rápidos de PSFU por Orden y por VIN
    const psfuPorOrden = new Map();
    const psfuPorVin = new Map();
    activosPsfu.forEach(r => {
        const ord = normalizarOrden(r.OrdenReparacion);
        if (ord) psfuPorOrden.set(ord, r);
        const vin = normalizarVin(r.VIN);
        if (vin) {
            if (!psfuPorVin.has(vin)) psfuPorVin.set(vin, []);
            psfuPorVin.get(vin).push(r);
        }
    });

    const buscarMatchPsfu = (ordObj) => {
        const ordKey = normalizarOrden(ordObj.orden);
        if (ordKey && psfuPorOrden.has(ordKey)) return psfuPorOrden.get(ordKey);
        const vinKey = normalizarVin(ordObj.vin);
        if (vinKey && psfuPorVin.has(vinKey)) {
            const candidatos = psfuPorVin.get(vinKey);
            const fOrd = parseDateString(ordObj.fecha);
            // Preferir el candidato más cercano a la fecha de factura (<= 15 días de diferencia)
            const ordenado = [...candidatos].sort((a, b) => {
                const dA = Math.abs((obtenerEntregaInfo(a).ts || 0) - (fOrd ? fOrd.getTime() : 0));
                const dB = Math.abs((obtenerEntregaInfo(b).ts || 0) - (fOrd ? fOrd.getTime() : 0));
                return dA - dB;
            });
            const mejor = ordenado[0];
            if (mejor) {
                const difDias = fOrd ? Math.abs((obtenerEntregaInfo(mejor).ts - fOrd.getTime()) / 86400000) : 0;
                if (difDias <= 20 || candidatos.length === 1) return mejor;
            }
        }
        return null;
    };

    const itemsServicios = [];
    const itemsNoMto = [];
    const psfuEmparejadosIds = new Set();

    ordenesQuincena.forEach(ordObj => {
        const psfuRow = buscarMatchPsfu(ordObj);
        if (psfuRow) psfuEmparejadosIds.add(psfuRow.id);

        const sabanaMatch = esOrdenMantenimientoPorSabana(ordObj);
        // Es servicio si: Sábana confirma MANTENIMIENTO, o si aún no hay Sábana y es orden 'N' con servicio de mantenimiento en PSFU
        const esMto = sabanaMatch.esMto ||
            (!tieneSabana && ordObj.tipo === "N" && (psfuRow ? esServicioMantenimientoTexto(psfuRow.Servicio) : true));

        const dmsExtra = excelDMSCachePorOrden[normalizarOrden(ordObj.orden)] ||
                         excelDMSCachePorVin[normalizarVin(ordObj.vin)] || null;

        const item = {
            estadoConcil: psfuRow ? "listo_psfu" : "falta_psfu",
            esMto,
            ordenObj: ordObj,
            sabanaInfo: sabanaMatch.info,
            psfuRow,
            dmsExtra,
            fechaMostrar: ordObj.fecha || (psfuRow ? obtenerEntregaInfo(psfuRow).dmy : ""),
            tsOrden: parseDateString(ordObj.fecha)?.getTime() || 0
        };

        if (esMto) itemsServicios.push(item);
        else itemsNoMto.push(item);
    });

    // Buscar registros entregados en PSFU dentro de la quincena que aún NO aparecen en ordenes.xls (ni en facturados)
    const itemsSinFacturar = [];
    activosPsfu.forEach(r => {
        if (psfuEmparejadosIds.has(r.id)) return;
        const fRef = parseDateString(r.FechaCierre) || obtenerEntregaInfo(r).dateObj;
        if (!perteneceAQuincena(fRef, anioNum, mesNum, quincena)) return;

        // Verificar si su orden aparece en cualquier mes de ordenes_facturadas_detalle
        const ordNorm = normalizarOrden(r.OrdenReparacion);
        const todasOrd = obtenerTodasOrdenesFacturadasArray();
        const yaEnOtroMes = ordNorm && todasOrd.some(o => normalizarOrden(o.orden) === ordNorm);
        if (yaEnOtroMes) return;

        itemsSinFacturar.push({
            estadoConcil: "sin_facturar",
            esMto: esServicioMantenimientoTexto(r.Servicio),
            ordenObj: null,
            sabanaInfo: null,
            psfuRow: r,
            dmsExtra: null,
            fechaMostrar: r.FechaCierre || obtenerEntregaInfo(r).dmy,
            tsOrden: obtenerEntregaInfo(r).ts
        });
    });

    const serviciosEnPsfu = itemsServicios.filter(i => i.psfuRow);
    const serviciosContactados = serviciosEnPsfu.filter(i => esGestionado(i.psfuRow));
    const serviciosPendientesPsfu = serviciosEnPsfu.filter(i => !esGestionado(i.psfuRow));
    const serviciosFaltanPsfu = itemsServicios.filter(i => !i.psfuRow);

    return {
        claveMes,
        tieneOrdenesMain: ordenesMes.length > 0,
        ultimaActOrdenes: mesData?.ultima_act || "",
        tieneSabana,
        itemsServicios,
        serviciosEnPsfu,
        serviciosContactados,
        serviciosPendientesPsfu,
        serviciosFaltanPsfu,
        itemsSinFacturar,
        itemsNoMto
    };
}
// #endregion

// #region 4. AUTOCOMPLETADO (DATALISTS) Y POBLADO DE FILTRO ASESORES
function updateDatalists() {
    const pfsuSet = new Set();
    const mejoraSet = new Set();
    const com1Set = new Set();
    const com2Set = new Set();

    allFirebaseData.forEach(row => {
        if (row.Comentario_PFSU) pfsuSet.add(row.Comentario_PFSU);
        if (row.Area_Mejora) mejoraSet.add(row.Area_Mejora);
        if (row.Comentarios_Atencion) com1Set.add(row.Comentarios_Atencion);
        if (row.Comentarios_NPS) com2Set.add(row.Comentarios_NPS);
    });

    const buildOptions = (setObj) =>
        Array.from(setObj)
            .sort((a, b) => a.localeCompare(b, "es"))
            .map(val => `<option value="${escapeHTML(val)}">`)
            .join("");

    const elPfsu = document.getElementById("list-pfsu");
    const elMejora = document.getElementById("list-mejora");
    const elCom1 = document.getElementById("list-comentarios1");
    const elCom2 = document.getElementById("list-comentarios2");

    if (elPfsu) elPfsu.innerHTML = buildOptions(pfsuSet);
    if (elMejora) elMejora.innerHTML = buildOptions(mejoraSet);
    if (elCom1) elCom1.innerHTML = buildOptions(com1Set);
    if (elCom2) elCom2.innerHTML = buildOptions(com2Set);
}

function actualizarSelectAsesores() {
    const sel = document.getElementById("psfu-filtro-asesor");
    if (!sel) return;
    const prev = sel.value || "ALL";
    const asesoresMap = new Map([
        ["JARED", "Luis Jared"],
        ["EUGENIA", "Eugenia Narcia"]
    ]);

    allFirebaseData.forEach(row => {
        if (row.descartado) return;
        const k = normalizarAsesorFiltro(row.Asesor);
        if (k && k !== "OTRO" && !asesoresMap.has(k)) {
            asesoresMap.set(k, formatAsesorLegible(row.Asesor));
        }
    });

    let html = `<option value="ALL">Todos los asesores</option>`;
    asesoresMap.forEach((label, key) => {
        html += `<option value="${escapeHTML(key)}" ${prev === key ? "selected" : ""}>${escapeHTML(label)}</option>`;
    });
    sel.innerHTML = html;
}
// #endregion

// #region 5. VISTA 1: OBJETIVO DIARIO (ESTILO MAIN DE PREPIKING)
function obtenerUltimoDiaConEntregas() {
    let maxIso = "";
    allFirebaseData.forEach(row => {
        if (row.descartado) return;
        const info = obtenerEntregaInfo(row);
        if (info.iso && info.iso > maxIso) maxIso = info.iso;
    });
    return maxIso;
}

function actualizarEstilosFiltrosObjetivo() {
    document.querySelectorAll("#vista-objetivo .admin-kpi-box[data-psfu-filter]").forEach(card => {
        const tipo = card.dataset.psfuFilter;
        const activo = tipo === filtroPsfuKPI;
        card.classList.toggle("kpi-activo", activo && tipo !== "alertas");
        card.classList.toggle("kpi-activo-error", activo && tipo === "alertas");
    });

    const inputFecha = document.getElementById("psfu-fecha");
    const fechaSel = inputFecha?.value || "";
    const hoyISO = getHoyISO();
    const ayerISO = getAyerISO();

    document.getElementById("btnPsfuHoy")?.classList.toggle("pildora-activa", !modoObjetivoMes && fechaSel === hoyISO);
    document.getElementById("btnPsfuAyer")?.classList.toggle("pildora-activa", !modoObjetivoMes && fechaSel === ayerISO);
    document.getElementById("btnPsfuMes")?.classList.toggle("pildora-activa", modoObjetivoMes);
}

function seleccionarFiltroKPI(nuevoFiltro) {
    if (nuevoFiltro === "all" || filtroPsfuKPI === nuevoFiltro) {
        filtroPsfuKPI = "all";
    } else {
        filtroPsfuKPI = nuevoFiltro;
    }
    actualizarEstilosFiltrosObjetivo();
    renderizarObjetivoDiario();
}

function renderCalifBadge(calif) {
    const val = String(calif || "").trim();
    if (!val) return `<span class="badge-tipo badge-neu">Sin calif.</span>`;
    const low = val.toLowerCase();
    if (low.includes("molesto")) return `<span class="badge-tipo badge-err">Molesto</span>`;
    if (low.includes("dudoso")) return `<span class="badge-tipo badge-warn">Dudoso</span>`;
    if (low.includes("contento")) return `<span class="badge-tipo badge-info">Contento</span>`;
    if (low.includes("excelente")) return `<span class="badge-tipo badge-ok">Excelente</span>`;
    return `<span class="badge-tipo badge-neu">${escapeHTML(val)}</span>`;
}

function renderEstadoPsfuCell(row) {
    if (!row) return `<span class="badge-tipo badge-err">Falta en PSFU</span>`;
    const badges = [];
    if (esContactadoSi(row)) {
        badges.push(`<span class="badge-tipo badge-ok">✓ Contactado</span>`);
    } else if (esContactadoNo(row)) {
        badges.push(`<span class="badge-tipo badge-err">✕ No contestó</span>`);
    } else {
        badges.push(`<span class="badge-tipo badge-warn">Pendiente</span>`);
    }

    const extras = [];
    if (row.Calificacion_Lavado) {
        const cls = row.Calificacion_Lavado === "Malo" ? "color:var(--color-error);font-weight:700;" : "";
        extras.push(`<span style="${cls}">Lav: ${escapeHTML(row.Calificacion_Lavado)}</span>`);
    }
    if (row.Atencion_Entrega) {
        const cls = row.Atencion_Entrega === "Mala" ? "color:var(--color-error);font-weight:700;" : "";
        extras.push(`<span style="${cls}">At: ${escapeHTML(row.Atencion_Entrega)}</span>`);
    }
    const sub = extras.length > 0 ? `<div class="celda-sub">${extras.join(" · ")}</div>` : "";
    return `${badges.join(" ")}${sub}`;
}

function renderNpsPill(npsVal) {
    if (npsVal === "" || npsVal === null || npsVal === undefined) {
        return `<span class="nps-pill vacio">—</span>`;
    }
    const n = Number(npsVal);
    if (isNaN(n)) return `<span class="nps-pill vacio">—</span>`;
    const cls = n >= 9 ? "pro" : (n >= 7 ? "pas" : "det");
    return `<span class="nps-pill ${cls}">${n}</span>`;
}

function renderizarObjetivoDiario() {
    const tbody = document.getElementById("tbody-objetivo-diario");
    if (!tbody) return;

    const fechaSel = document.getElementById("psfu-fecha")?.value || getHoyISO();
    const mesSel = fechaSel.slice(0, 7);
    const asesorFiltro = document.getElementById("psfu-filtro-asesor")?.value || "ALL";
    const buscar = (document.getElementById("psfu-buscar")?.value || "").trim().toLowerCase();

    const activos = allFirebaseData.filter(r => !r.descartado);

    const listaBase = activos.filter(row => {
        const entrega = obtenerEntregaInfo(row);
        if (modoObjetivoMes) {
            if (!entrega.iso || !entrega.iso.startsWith(mesSel)) return false;
        } else {
            if (entrega.iso !== fechaSel) return false;
        }

        if (asesorFiltro !== "ALL" && normalizarAsesorFiltro(row.Asesor) !== asesorFiltro) {
            return false;
        }

        if (buscar) {
            const texto = [
                row.Cliente, row.NombreExcel, row.VIN, row.OrdenReparacion,
                row.TelefonoExcel, row.Vehiculo, row.Asesor, row.Servicio,
                row.Folio, row.Placas, row.Comentario_PFSU
            ].join(" ").toLowerCase();
            if (!texto.includes(buscar)) return false;
        }
        return true;
    });

    const total = listaBase.length;
    let cPendientes = 0, cContSi = 0, cContNo = 0;
    let cAlertas = 0, cMolesto = 0, cNpsBajo = 0, cServMalo = 0, cSinExcel = 0;
    let sumaNps = 0, cuentaNps = 0;

    listaBase.forEach(row => {
        if (esContactadoSi(row)) cContSi++;
        else if (esContactadoNo(row)) cContNo++;
        else cPendientes++;

        if (esCalifMolesto(row)) cMolesto++;
        if (esNpsBajo(row)) cNpsBajo++;
        if (esServicioMalo(row)) cServMalo++;
        if (esAlertaCalidad(row)) cAlertas++;
        if (faltaExcelDMS(row)) cSinExcel++;

        if (row.NPS !== "" && row.NPS !== null && row.NPS !== undefined && !isNaN(Number(row.NPS))) {
            sumaNps += Number(row.NPS);
            cuentaNps++;
        }
    });

    const cGestionados = cContSi + cContNo;
    const pctAvance = total > 0 ? Math.round((cGestionados / total) * 100) : 0;
    const promNps = cuentaNps > 0 ? (sumaNps / cuentaNps).toFixed(1) : "—";

    document.getElementById("kpi-avance").innerText = `${cGestionados} / ${total}`;
    const elPct = document.getElementById("kpi-avance-pct");
    elPct.innerText = `${pctAvance}%`;
    elPct.className = `kpi-pct-pill ${pctAvance >= 80 ? "pct-ok" : (pctAvance >= 40 ? "pct-warn" : "")}`;
    document.getElementById("kpi-progress-fill").style.width = `${pctAvance}%`;

    document.getElementById("kpi-pendientes").innerText = cPendientes;
    document.getElementById("kpi-pendientes-sub").innerText = cPendientes === 0 && total > 0
        ? "✓ Meta completada"
        : "Clic para gestionar";

    document.getElementById("kpi-contactados").innerText = cGestionados;
    document.getElementById("kpi-cont-si").innerText = cContSi;
    document.getElementById("kpi-cont-no").innerText = cContNo;

    const elNpsProm = document.getElementById("kpi-nps-prom");
    elNpsProm.innerText = promNps;
    elNpsProm.style.color = cuentaNps === 0
        ? "var(--texto-principal)"
        : (Number(promNps) >= 9 ? "var(--color-ok)" : (Number(promNps) >= 7 ? "var(--color-alerta)" : "var(--color-error)"));

    document.getElementById("kpi-alert-molesto").innerText = cMolesto;
    document.getElementById("kpi-alert-nps").innerText = cNpsBajo;
    document.getElementById("kpi-alert-serv").innerText = cServMalo;
    document.getElementById("kpi-sin-excel").innerText = cSinExcel;

    const badgePend = document.getElementById("badgePendientesDock");
    if (badgePend) {
        badgePend.innerText = cPendientes;
        badgePend.classList.toggle("oculto", cPendientes === 0);
    }
    const totalOcultos = allFirebaseData.filter(r => r.descartado === true).length;
    const badgeOc = document.getElementById("badgeOcultosDock");
    if (badgeOc) {
        badgeOc.innerText = totalOcultos;
        badgeOc.classList.toggle("oculto", totalOcultos === 0);
    }

    // Badge de faltantes en el corte quincenal activo
    const mesC = document.getElementById("corteMes")?.value || String(new Date().getMonth() + 1).padStart(2, "0");
    const anioC = document.getElementById("corteAnio")?.value || String(new Date().getFullYear());
    const concilQuick = calcularConciliacionCorte(anioC, mesC, corteQuincena);
    const nFaltan = concilQuick.serviciosFaltanPsfu.length;
    const badgeFalt = document.getElementById("badgeFaltantesDock");
    if (badgeFalt) {
        badgeFalt.innerText = nFaltan;
        badgeFalt.classList.toggle("oculto", nFaltan === 0);
    }

    const resumenEl = document.getElementById("psfu-analisis-resumen");
    const periodoTxt = modoObjetivoMes ? `Mes ${mesSel}` : `Entregas del ${isoToDMY(fechaSel)}`;
    if (resumenEl) {
        if (total === 0) {
            const ult = obtenerUltimoDiaConEntregas();
            resumenEl.innerHTML = `<span class="status-pill">${periodoTxt}</span>
                <span>Sin entregas registradas en esta fecha.${ult ? ` Último día con entregas: <strong>${isoToDMY(ult)}</strong>.` : ""}</span>
                ${nFaltan > 0 ? `<span class="badge-tipo badge-err">🚨 ${nFaltan} servicio(s) facturado(s) faltan en PSFU</span>` : ""}`;
        } else if (cPendientes === 0 && cAlertas === 0 && cSinExcel === 0 && nFaltan === 0) {
            resumenEl.innerHTML = `<span class="status-pill" style="color:var(--color-ok);">✓ ${periodoTxt} · 100% completado</span>
                <span>Todos los clientes de este periodo fueron contactados sin alertas críticas.</span>`;
        } else {
            const partes = [`<span class="status-pill">${periodoTxt}</span>`];
            if (cPendientes > 0) partes.push(`<span class="badge-tipo badge-warn">${cPendientes} pendiente${cPendientes > 1 ? "s" : ""}</span>`);
            if (cAlertas > 0) partes.push(`<span class="badge-tipo badge-err">${cAlertas} alerta${cAlertas > 1 ? "s" : ""}</span>`);
            if (cSinExcel > 0) partes.push(`<span class="badge-tipo badge-info">${cSinExcel} sin Excel DMS</span>`);
            if (nFaltan > 0) partes.push(`<span class="badge-tipo badge-err">🚨 ${nFaltan} servicio(s) facturado(s) faltan en PSFU</span>`);
            resumenEl.innerHTML = partes.join(" ");
        }
    }

    const btnEmpezar = document.getElementById("btnComenzarPendientes");
    if (btnEmpezar) {
        btnEmpezar.disabled = cPendientes === 0;
        btnEmpezar.innerText = cPendientes > 0 ? `▶ Empezar Pendientes (${cPendientes})` : "✓ Sin pendientes";
    }

    actualizarEstilosFiltrosObjetivo();

    const filtrados = listaBase.filter(row => {
        if (filtroPsfuKPI === "pendientes") return !esGestionado(row);
        if (filtroPsfuKPI === "contactados") return esGestionado(row);
        if (filtroPsfuKPI === "alertas") return esAlertaCalidad(row);
        if (filtroPsfuKPI === "sin_excel") return faltaExcelDMS(row);
        return true;
    });

    filtrados.sort((a, b) => {
        const gA = esGestionado(a) ? 1 : 0;
        const gB = esGestionado(b) ? 1 : 0;
        if (gA !== gB) return gA - gB;
        const mA = esCalifMolesto(a) ? 0 : 1;
        const mB = esCalifMolesto(b) ? 0 : 1;
        if (mA !== mB) return mA - mB;
        return obtenerEntregaInfo(b).ts - obtenerEntregaInfo(a).ts;
    });

    listaObjetivoVisible = filtrados;

    if (filtrados.length === 0) {
        const ult = obtenerUltimoDiaConEntregas();
        const botonSalto = (!modoObjetivoMes && ult && ult !== fechaSel && filtroPsfuKPI === "all" && !buscar)
            ? `<div style="margin-top:10px;"><button type="button" class="btn-oscuro" id="btnSaltoUltimoDiaInline">Ir al último día con entregas (${isoToDMY(ult)})</button></div>`
            : "";
        tbody.innerHTML = `<tr><td colspan="9" style="padding:32px 16px; color:var(--texto-secundario);">
            <div>No hay registros para mostrar en este filtro.</div>${botonSalto}
        </td></tr>`;

        document.getElementById("btnSaltoUltimoDiaInline")?.addEventListener("click", () => {
            modoObjetivoMes = false;
            document.getElementById("psfu-fecha").value = ult;
            renderizarObjetivoDiario();
        });
        return;
    }

    tbody.innerHTML = filtrados.map(row => {
        const entrega = obtenerEntregaInfo(row);
        const nombreMostrar = row.NombreExcel || row.Cliente || "Sin nombre";
        const tel = String(row.TelefonoExcel || "").trim();
        const waUrl = construirUrlWhatsApp(row);
        const sinExcel = faltaExcelDMS(row);
        const gestionado = esGestionado(row);

        let trClass = "";
        if (esCalifMolesto(row) || esNpsBajo(row)) trClass = "fila-alerta-molesto";
        else if (gestionado) trClass = "fila-completada";
        else if (sinExcel) trClass = "fila-sin-excel";

        const badgeOrigen = row._nodoOrigen === "psfu_agregados"
            ? `<span class="badge-tipo badge-info" style="font-size:0.63rem; padding:1px 6px; margin-left:4px;">Facturación</span>`
            : "";

        const telHtml = tel
            ? `<div class="tel-inline-wrap">
                <span style="font-size:0.75rem; font-weight:600; color:var(--texto-secundario);">${escapeHTML(tel)}</span>
                <button type="button" class="mini-btn-icon btn-copiar-tel" data-tel="${escapeHTML(tel)}" title="Copiar teléfono">📋</button>
                ${waUrl ? `<a class="mini-btn-icon wa" href="${waUrl}" target="_blank" rel="noopener" title="Enviar WhatsApp con speech personalizado">WA</a>` : ""}
              </div>`
            : `<div class="celda-sub" style="color:var(--color-alerta); font-weight:600;">Sin teléfono DMS</div>`;

        const ordenTxt = row.OrdenReparacion
            ? `<strong>${escapeHTML(row.OrdenReparacion)}</strong>`
            : `<span style="color:var(--color-alerta); font-weight:600;">Sin orden</span>`;

        const vinCorto = row.VIN ? String(row.VIN).slice(-8) : "Sin VIN";

        return `
            <tr class="${trClass}" data-open-drawer="${escapeHTML(row.id)}">
                <td>
                    <strong>${escapeHTML(entrega.corta)}</strong>
                    ${entrega.hora ? `<div class="celda-sub">${escapeHTML(entrega.hora)}</div>` : ""}
                </td>
                <td style="text-align:left; font-weight:600;">${escapeHTML(formatAsesorLegible(row.Asesor))}</td>
                <td>
                    ${ordenTxt}
                    <div class="celda-sub" title="${escapeHTML(row.VIN || "")}">${escapeHTML(vinCorto)}</div>
                </td>
                <td style="text-align:left;">
                    <strong>${escapeHTML(nombreMostrar)}</strong>${badgeOrigen}
                    ${telHtml}
                </td>
                <td style="text-align:left;">
                    <strong>${escapeHTML(row.Vehiculo || "—")}</strong> ${row.AnioModelo ? `<span style="color:var(--texto-secundario);">${escapeHTML(row.AnioModelo)}</span>` : ""}
                    <div class="celda-sub">${escapeHTML(row.Servicio || "Sin servicio")}</div>
                </td>
                <td>${renderCalifBadge(row.calif)}</td>
                <td>${renderEstadoPsfuCell(row)}</td>
                <td>${renderNpsPill(row.NPS)}</td>
                <td>
                    <div class="acciones-celda">
                        <button type="button" class="btn-pildora btn-abrir-drawer" data-id="${escapeHTML(row.id)}" style="padding:5px 11px; font-size:0.74rem;">
                            ${gestionado ? "Editar" : "Encuestar"}
                        </button>
                        <button type="button" class="mini-btn-icon btn-ocultar-rapido" data-id="${escapeHTML(row.id)}" title="Ocultar registro">✕</button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");
}
// #endregion

// #region 6. VISTA 1B: CORTES QUINCENALES (1-15 ENVÍO 16 / 16-31 ENVÍO 1) Y CONCILIACIÓN
async function agregarServicioFacturadoAPSFU(item) {
    if (!item || !item.ordenObj) return false;
    const o = item.ordenObj;
    const dms = item.dmsExtra || excelDMSCachePorOrden[normalizarOrden(o.orden)] || excelDMSCachePorVin[normalizarVin(o.vin)] || null;
    const sab = item.sabanaInfo;
    const idNuevo = `PSFU_${normalizarOrden(o.orden)}_${Date.now()}`;
    const fechaObj = parseDateString(o.fecha);

    const servicioTexto = sab?.descripcion
        ? sab.descripcion
        : (sab?.categoria_km ? `SERVICIO ${sab.categoria_km},000 KM` : "SERVICIO DE MANTENIMIENTO");

    const nuevoRegistro = {
        Folio: o.orden,
        OrdenReparacion: o.orden,
        Factura: o.factura || "",
        VIN: o.vin || dms?.vin || "",
        Placas: o.placas || "",
        Cliente: o.cliente || dms?.nombre || "",
        NombreExcel: dms?.nombre || o.cliente || "",
        TelefonoExcel: dms?.tel || "",
        EmailExcel: dms?.email || "",
        Asesor: o.asesor || sab?.asesor || "",
        Vehiculo: o.vehiculo || "",
        AnioModelo: o.anio || dms?.anio || "",
        FechaCierre: o.fecha || dms?.fechaCierre || "",
        Fecha: o.fecha || "",
        MontoTotal: o.importe || dms?.monto || 0,
        Servicio: servicioTexto,
        calif: "",
        comentarios: "Agregado desde conciliación de facturación (Sábana + Órdenes Main)",
        timestampEntrega: fechaObj ? fechaObj.getTime() : Date.now(),
        Contactado: "",
        Comentario_PFSU: "",
        Calificacion_Lavado: "",
        Area_Mejora: "",
        Atencion_Entrega: "",
        Comentarios_Atencion: "",
        NPS: "",
        Comentarios_NPS: "",
        descartado: false,
        origen_facturacion: true
    };

    await set(ref(database, `psfu_agregados/${idNuevo}`), nuevoRegistro);
    return true;
}

function renderizarCortesQuincenales() {
    const tbody = document.getElementById("tbody-cortes");
    if (!tbody) return;

    const mes = document.getElementById("corteMes")?.value || String(new Date().getMonth() + 1).padStart(2, "0");
    const anio = document.getElementById("corteAnio")?.value || String(new Date().getFullYear());
    const buscar = (document.getElementById("corteBuscar")?.value || "").trim().toLowerCase();

    document.getElementById("btnCorteQ1")?.classList.toggle("pildora-activa", corteQuincena === "Q1");
    document.getElementById("btnCorteQ2")?.classList.toggle("pildora-activa", corteQuincena === "Q2");
    document.getElementById("btnCorteMesFull")?.classList.toggle("pildora-activa", corteQuincena === "MES");

    document.querySelectorAll("#vista-cortes .admin-kpi-box[data-corte-filter]").forEach(card => {
        const tipo = card.dataset.corteFilter;
        const activo = tipo === filtroCorteKPI;
        card.classList.toggle("kpi-activo", activo && tipo !== "faltan_psfu");
        card.classList.toggle("kpi-activo-error", activo && tipo === "faltan_psfu");
    });

    const res = calcularConciliacionCorte(anio, mes, corteQuincena);
    resultadoCorteActual = res;

    const totalMeta = res.itemsServicios.length;
    const cContactados = res.serviciosContactados.length;
    const cPendPsfu = res.serviciosPendientesPsfu.length;
    const cFaltan = res.serviciosFaltanPsfu.length;
    const cSinFact = res.itemsSinFacturar.length;
    const cNoMto = res.itemsNoMto.length;
    const pct = totalMeta > 0 ? Math.round((cContactados / totalMeta) * 100) : 0;

    document.getElementById("corte-kpi-meta").innerText = totalMeta;
    const elPct = document.getElementById("corte-kpi-pct");
    elPct.innerText = `${pct}%`;
    elPct.className = `kpi-pct-pill ${pct >= 80 ? "pct-ok" : (pct >= 40 ? "pct-warn" : "")}`;
    document.getElementById("corte-progress-fill").style.width = `${pct}%`;

    document.getElementById("corte-kpi-contactados").innerText = cContactados;
    document.getElementById("corte-kpi-pendientes").innerText = `${cPendPsfu} pendientes en PSFU`;
    document.getElementById("corte-kpi-faltantes").innerText = cFaltan;
    document.getElementById("corte-kpi-sinfact").innerText = cSinFact;
    document.getElementById("corte-kpi-nomto").innerText = cNoMto;

    const badgeFalt = document.getElementById("badgeFaltantesDock");
    if (badgeFalt) {
        badgeFalt.innerText = cFaltan;
        badgeFalt.classList.toggle("oculto", cFaltan === 0);
    }

    const etiquetaQ = corteQuincena === "Q1" ? "Corte 1 al 15 (Envío día 16)" : (corteQuincena === "Q2" ? "Corte 16 al 31 (Envío día 1)" : "Mes completo");
    const resumenEl = document.getElementById("corte-analisis-resumen");
    if (resumenEl) {
        const pillOrd = res.tieneOrdenesMain
            ? `<span class="status-pill" style="color:var(--color-ok);">✓ Órdenes Main (${res.ultimaActOrdenes || "cargado"})</span>`
            : `<span class="status-pill" style="color:var(--color-error);">⚠ Sube ordenes.xls en Main para ${mes}/${anio}</span>`;
        const pillSab = res.tieneSabana
            ? `<span class="status-pill" style="color:var(--color-ok);">✓ ${escapeHTML(sabanaFuenteTxt)}</span>`
            : `<span class="status-pill" style="color:var(--color-alerta);">⚠ ${escapeHTML(sabanaFuenteTxt)}</span>`;
        resumenEl.innerHTML = `<span class="status-pill">${etiquetaQ} · ${mes}/${anio}</span> ${pillOrd} ${pillSab}`;
    }

    const btnAddAll = document.getElementById("btnAgregarTodosFaltantes");
    if (btnAddAll) {
        btnAddAll.classList.toggle("oculto", cFaltan === 0);
        btnAddAll.innerText = `+ Agregar los ${cFaltan} faltantes a PSFU`;
    }

    let listaMostrar = [];
    if (filtroCorteKPI === "servicios") listaMostrar = res.itemsServicios;
    else if (filtroCorteKPI === "listos") listaMostrar = res.serviciosContactados;
    else if (filtroCorteKPI === "faltan_psfu") listaMostrar = res.serviciosFaltanPsfu;
    else if (filtroCorteKPI === "sin_facturar") listaMostrar = res.itemsSinFacturar;
    else if (filtroCorteKPI === "no_mto") listaMostrar = res.itemsNoMto;

    if (buscar) {
        listaMostrar = listaMostrar.filter(it => {
            const o = it.ordenObj || {};
            const r = it.psfuRow || {};
            const txt = [
                o.orden, o.factura, o.cliente, o.vin, o.asesor, o.vehiculo,
                r.OrdenReparacion, r.Cliente, r.NombreExcel, r.VIN, r.TelefonoExcel, r.Servicio,
                it.sabanaInfo?.descripcion
            ].join(" ").toLowerCase();
            return txt.includes(buscar);
        });
    }

    // Ordenar: primero los que faltan en PSFU, luego pendientes, luego contactados
    listaMostrar = [...listaMostrar].sort((a, b) => {
        const prio = (x) => !x.psfuRow ? 0 : (!esGestionado(x.psfuRow) ? 1 : 2);
        const dp = prio(a) - prio(b);
        if (dp !== 0) return dp;
        return b.tsOrden - a.tsOrden;
    });

    if (listaMostrar.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="padding:28px; color:var(--texto-secundario);">
            ${!res.tieneOrdenesMain && filtroCorteKPI !== "sin_facturar"
                ? `Aún no se ha subido <strong>ordenes.xls</strong> desde <strong>Main → Rentabilidad</strong> para ${mes}/${anio}.`
                : "Sin registros en esta categoría del corte."}
        </td></tr>`;
        return;
    }

    tbody.innerHTML = listaMostrar.map((it, idx) => {
        const o = it.ordenObj;
        const r = it.psfuRow;
        const dms = it.dmsExtra;

        const ordenTxt = o?.orden || r?.OrdenReparacion || r?.Folio || "Sin orden";
        const facTxt = o?.factura || r?.Factura || "";
        const asesorTxt = formatAsesorLegible(o?.asesor || r?.Asesor || it.sabanaInfo?.asesor);
        const nombreTxt = r?.NombreExcel || r?.Cliente || dms?.nombre || o?.cliente || "Sin nombre";
        const telTxt = r?.TelefonoExcel || dms?.tel || "";
        const vehTxt = o?.vehiculo || r?.Vehiculo || "—";
        const anioTxt = o?.anio || r?.AnioModelo || dms?.anio || "";
        const servTxt = it.sabanaInfo?.descripcion || r?.Servicio || (o?.tipo === "G" ? "Garantía" : "Sin detalle");

        let badgeConcil = "";
        let trCls = "";
        if (it.estadoConcil === "falta_psfu") {
            badgeConcil = `<span class="badge-tipo badge-err">🚨 Falta en PSFU</span>`;
            trCls = "fila-alerta-molesto";
        } else if (it.estadoConcil === "sin_facturar") {
            badgeConcil = `<span class="badge-tipo badge-warn">⏳ Sin facturar aún</span>`;
            trCls = "fila-sin-excel";
        } else {
            badgeConcil = it.esMto
                ? `<span class="badge-tipo badge-ok">✓ Facturado · Servicio</span>`
                : `<span class="badge-tipo badge-neu">Facturado · No Mto</span>`;
            if (r && esGestionado(r)) trCls = "fila-completada";
        }

        const waUrl = r ? construirUrlWhatsApp(r) : "";
        const telHtml = telTxt
            ? `<div class="tel-inline-wrap">
                <span style="font-size:0.74rem; color:var(--texto-secundario); font-weight:600;">${escapeHTML(telTxt)}</span>
                <button type="button" class="mini-btn-icon btn-copiar-tel" data-tel="${escapeHTML(telTxt)}" title="Copiar teléfono">📋</button>
                ${waUrl ? `<a class="mini-btn-icon wa" href="${waUrl}" target="_blank" rel="noopener">WA</a>` : ""}
               </div>`
            : `<div class="celda-sub" style="color:var(--color-alerta);">Sin tel. DMS</div>`;

        const accionHtml = r
            ? `<button type="button" class="btn-pildora btn-abrir-drawer" data-id="${escapeHTML(r.id)}" style="padding:5px 11px; font-size:0.74rem;">${esGestionado(r) ? "Editar" : "Encuestar"}</button>`
            : `<button type="button" class="btn-oscuro btn-agregar-faltante" data-orden="${escapeHTML(o?.orden || "")}" style="height:30px; padding:0 12px; font-size:0.73rem;">+ Agregar a PSFU</button>`;

        return `
            <tr class="${trCls}">
                <td><strong>${escapeHTML(it.fechaMostrar || "—")}</strong></td>
                <td>
                    <strong>${escapeHTML(ordenTxt)}</strong>
                    ${facTxt ? `<div class="celda-sub">${escapeHTML(facTxt)}</div>` : ""}
                </td>
                <td style="text-align:left; font-weight:600;">${escapeHTML(asesorTxt)}</td>
                <td style="text-align:left;">
                    <strong>${escapeHTML(nombreTxt)}</strong>
                    ${telHtml}
                </td>
                <td style="text-align:left;">
                    <strong>${escapeHTML(vehTxt)}</strong> ${anioTxt ? `<span style="color:var(--texto-secundario);">${escapeHTML(anioTxt)}</span>` : ""}
                    <div class="celda-sub">${escapeHTML(servTxt)}</div>
                </td>
                <td>${badgeConcil}</td>
                <td>${renderEstadoPsfuCell(r)}</td>
                <td>${renderNpsPill(r?.NPS)}</td>
                <td>${accionHtml}</td>
            </tr>
        `;
    }).join("");
}
// #endregion

// #region 7. CAJÓN LATERAL DESLIZABLE (DRAWER + SPEECH PERSONALIZADO + GUARDAR Y SIGUIENTE)
function syncDrawerChipsUI() {
    document.querySelectorAll(".chip-group[data-chip-field]").forEach(group => {
        const field = group.dataset.chipField;
        const valActual = drawerChipsState[field] || "";
        group.querySelectorAll(".chip-opt").forEach(btn => {
            btn.classList.toggle("activo", btn.dataset.val === valActual);
        });
    });

    const npsActual = String(drawerChipsState.NPS ?? "");
    document.querySelectorAll("#npsScale .nps-btn").forEach(btn => {
        btn.classList.toggle("activo", npsActual !== "" && btn.dataset.nps === npsActual);
    });
}

function abrirDrawer(id) {
    const row = allFirebaseData.find(r => r.id === id);
    if (!row) return;
    drawerRowId = id;

    const entrega = obtenerEntregaInfo(row);
    const nombreMostrar = row.NombreExcel || row.Cliente || "Sin nombre";
    const tel = String(row.TelefonoExcel || "").trim();
    const waUrl = construirUrlWhatsApp(row);
    const speech = construirSpeechWhatsApp(row);

    document.getElementById("drawerEyebrow").innerText = row.descartado
        ? "REGISTRO OCULTO · PSFU"
        : (row._nodoOrigen === "psfu_agregados"
            ? `AGREGADO DESDE FACTURACIÓN · ${entrega.dmy}`
            : `SEGUIMIENTO PSFU · ENTREGA ${entrega.dmy}`);
    document.getElementById("drawerCliente").innerText = nombreMostrar;
    document.getElementById("drawerSub").innerText = `${row.Vehiculo || "Vehículo N/D"} ${row.AnioModelo || ""} · ${formatAsesorLegible(row.Asesor)}`;

    document.getElementById("drawerTelefonoTxt").innerText = tel || "Sin teléfono (cargar Excel DMS)";
    const btnsContacto = document.getElementById("drawerContactoBtns");
    if (tel) {
        btnsContacto.innerHTML = `
            <button type="button" class="btn-pildora btn-copiar-tel" data-tel="${escapeHTML(tel)}" style="padding:5px 11px; font-size:0.75rem;">📋 Copiar</button>
            <a class="btn-pildora" href="tel:${escapeHTML(limpiarTelefono(tel))}" style="padding:5px 11px; font-size:0.75rem; text-decoration:none;">📞 Llamar</a>
            ${waUrl ? `<a class="btn-oscuro" href="${waUrl}" target="_blank" rel="noopener" style="height:31px; padding:0 12px; font-size:0.75rem; text-decoration:none; background:var(--color-ok);">💬 WhatsApp</a>` : ""}
        `;
    } else {
        btnsContacto.innerHTML = `<span class="badge-tipo badge-warn">Pendiente Excel DMS</span>`;
    }

    const montoTxt = row.MontoTotal !== undefined && row.MontoTotal !== "" && !isNaN(Number(row.MontoTotal))
        ? mxnFormat.format(Number(row.MontoTotal))
        : "—";

    document.getElementById("drawerMetaGrid").innerHTML = `
        <div class="drawer-meta-item"><span>Orden / Folio</span><strong>${escapeHTML(row.OrdenReparacion || row.Folio || "Sin orden")}</strong></div>
        <div class="drawer-meta-item"><span>VIN</span><strong>${escapeHTML(row.VIN || "—")}</strong></div>
        <div class="drawer-meta-item"><span>F. Cita / F. Factura</span><strong>${escapeHTML(row.Fecha || "—")} · ${escapeHTML(row.FechaCierre || "—")}</strong></div>
        <div class="drawer-meta-item"><span>Importe / 1ra Ocasión</span><strong>${escapeHTML(montoTxt)} · ${esPrimeraOcasion(row.Servicio)}</strong></div>
        <div class="drawer-meta-item"><span>Servicio / Motivo</span><strong>${escapeHTML(row.Servicio || "—")}</strong></div>
        <div class="drawer-meta-item"><span>Calificación Entrega</span><div>${renderCalifBadge(row.calif)}</div></div>
    `;

    document.getElementById("drawerObsTxt").innerText = row.comentarios || "Sin observaciones del asesor.";

    // Vista previa del Speech personalizado
    const speechBox = document.getElementById("drawerSpeechBox");
    const speechLbl = document.getElementById("drawerSpeechLabel");
    const speechTxt = document.getElementById("drawerSpeechPreview");
    if (speechBox && speechLbl && speechTxt) {
        speechBox.classList.toggle("contencion", speech.tipo === "contencion");
        speechLbl.innerText = speech.etiqueta;
        speechTxt.innerText = speech.texto;
    }

    drawerChipsState = {
        Contactado: row.Contactado || "",
        Calificacion_Lavado: row.Calificacion_Lavado || "",
        Atencion_Entrega: row.Atencion_Entrega || "",
        NPS: row.NPS !== undefined && row.NPS !== null ? String(row.NPS) : ""
    };
    syncDrawerChipsUI();

    document.getElementById("fComentarioPFSU").value = row.Comentario_PFSU || "";
    document.getElementById("fAreaMejora").value = row.Area_Mejora || "";
    document.getElementById("fComentariosAtencion").value = row.Comentarios_Atencion || "";
    document.getElementById("fComentariosNPS").value = row.Comentarios_NPS || "";

    const adminBox = document.getElementById("drawerAdminBox");
    adminBox.classList.toggle("oculto", !isAdmin);
    if (isAdmin) {
        document.getElementById("admOrden").value = row.OrdenReparacion || "";
        document.getElementById("admVIN").value = row.VIN || "";
        document.getElementById("admCliente").value = row.Cliente || "";
        document.getElementById("admNombreExcel").value = row.NombreExcel || "";
        document.getElementById("admTel").value = row.TelefonoExcel || "";
        document.getElementById("admEmail").value = row.EmailExcel || "";
        document.getElementById("admVehiculo").value = row.Vehiculo || "";
        document.getElementById("admAnio").value = row.AnioModelo || "";
        document.getElementById("admFechaCierre").value = row.FechaCierre || "";
        document.getElementById("admMonto").value = row.MontoTotal ?? "";
    }

    const btnDesc = document.getElementById("btnDrawerDescartar");
    btnDesc.innerText = row.descartado ? "↩ Restaurar registro" : "Ocultar registro";

    document.getElementById("psfuDrawer").classList.add("open");
    document.getElementById("drawerBackdrop").classList.add("open");
}

function cerrarDrawer() {
    drawerRowId = null;
    document.getElementById("psfuDrawer").classList.remove("open");
    document.getElementById("drawerBackdrop").classList.remove("open");
}

async function guardarDrawer(pasarAlSiguiente = false) {
    if (!drawerRowId) return;
    const id = drawerRowId;
    const row = allFirebaseData.find(r => r.id === id);
    if (!row) return;

    const nodo = rutaNodoRegistro(row);
    const btnG = document.getElementById("btnDrawerGuardar");
    const btnS = document.getElementById("btnDrawerGuardarSig");
    btnG.disabled = true;
    btnS.disabled = true;

    const updates = {};
    const nuevosValores = {
        Contactado: drawerChipsState.Contactado || "",
        Comentario_PFSU: document.getElementById("fComentarioPFSU").value.trim(),
        Calificacion_Lavado: drawerChipsState.Calificacion_Lavado || "",
        Area_Mejora: document.getElementById("fAreaMejora").value.trim(),
        Atencion_Entrega: drawerChipsState.Atencion_Entrega || "",
        Comentarios_Atencion: document.getElementById("fComentariosAtencion").value.trim(),
        NPS: drawerChipsState.NPS !== "" ? String(drawerChipsState.NPS) : "",
        Comentarios_NPS: document.getElementById("fComentariosNPS").value.trim()
    };

    if (isAdmin) {
        nuevosValores.OrdenReparacion = document.getElementById("admOrden").value.trim();
        nuevosValores.VIN = document.getElementById("admVIN").value.trim();
        nuevosValores.Cliente = document.getElementById("admCliente").value.trim();
        nuevosValores.NombreExcel = document.getElementById("admNombreExcel").value.trim();
        nuevosValores.TelefonoExcel = document.getElementById("admTel").value.trim();
        nuevosValores.EmailExcel = document.getElementById("admEmail").value.trim();
        nuevosValores.Vehiculo = document.getElementById("admVehiculo").value.trim();
        nuevosValores.AnioModelo = document.getElementById("admAnio").value.trim();
        nuevosValores.FechaCierre = document.getElementById("admFechaCierre").value.trim();
        const montoRaw = document.getElementById("admMonto").value.trim();
        nuevosValores.MontoTotal = montoRaw === "" ? "" : (isNaN(Number(montoRaw)) ? montoRaw : Number(montoRaw));
    }

    Object.entries(nuevosValores).forEach(([campo, valor]) => {
        updates[`${nodo}/${id}/${campo}`] = valor;
    });

    try {
        await update(ref(database), updates);
        Object.assign(row, nuevosValores);
        if (row._nodoOrigen === "psfu_agregados" && rawPsfuAgregados[id]) Object.assign(rawPsfuAgregados[id], nuevosValores);
        else if (rawHistorialData[id]) Object.assign(rawHistorialData[id], nuevosValores);
        updateDatalists();
        renderizarVistaActiva();

        if (pasarAlSiguiente) {
            let siguiente = null;
            if (vistaActual === "cortes" && resultadoCorteActual) {
                const itSig = resultadoCorteActual.serviciosEnPsfu.find(x => x.psfuRow && x.psfuRow.id !== id && !esGestionado(x.psfuRow));
                siguiente = itSig?.psfuRow || null;
            } else {
                siguiente = listaObjetivoVisible.find(r => r.id !== id && !esGestionado(r));
            }
            if (siguiente) {
                mostrarToast("Guardado. Abriendo siguiente pendiente...");
                abrirDrawer(siguiente.id);
            } else {
                cerrarDrawer();
                mostrarToast("¡Excelente! Completaste todos los pendientes de este periodo.");
            }
        } else {
            mostrarToast("Encuesta PSFU guardada en Firebase.");
        }
    } catch (error) {
        console.error("Error guardando PSFU:", error);
        mostrarToast("Error al guardar: " + error.message);
    } finally {
        btnG.disabled = false;
        btnS.disabled = false;
    }
}
// #endregion

// #region 8. VISTA 2: TABLA COMPLETA / JD POWER (ÚLTIMOS 45 DÍAS · 38 COLUMNAS)
function renderizarTablaCompleta() {
    const tableBody = document.getElementById("tableBody");
    if (!tableBody) return;

    const tipoFecha = document.getElementById("tablaTipoFecha")?.value || "cierre";
    const startStr = document.getElementById("startDate")?.value || "";
    const endStr = document.getElementById("endDate")?.value || "";
    const searchTerm = (document.getElementById("searchInput")?.value || "").trim().toLowerCase();

    const resetBtn = document.getElementById("resetBtn");
    if (resetBtn) resetBtn.classList.toggle("oculto", !startStr && !endStr);

    const hayConsultaHistorica = Boolean(searchTerm || (startStr && endStr));
    if (hayConsultaHistorica) reconstruirBaseActiva45Dias(true);
    else reconstruirBaseActiva45Dias(false);

    let datosMostrar = allFirebaseData.filter(row => !row.descartado);

    if (searchTerm) {
        datosMostrar = datosMostrar.filter(row => Object.values(row).join(" ").toLowerCase().includes(searchTerm));
    } else if (startStr && endStr) {
        const sd = parseDateString(startStr);
        const ed = parseDateString(endStr);
        if (ed) ed.setHours(23, 59, 59, 999);

        datosMostrar = datosMostrar.filter(row => {
            const rd = tipoFecha === "entrega"
                ? parseDateString(obtenerEntregaInfo(row).iso)
                : parseDateString(row.FechaCierre);
            if (!rd) return false;
            return rd >= sd && rd <= ed;
        });
    }

    datosMostrar.sort((a, b) => {
        if (tipoFecha === "entrega") return obtenerEntregaInfo(b).ts - obtenerEntregaInfo(a).ts;
        const da = parseDateString(a.FechaCierre);
        const db = parseDateString(b.FechaCierre);
        if (!da && !db) return obtenerEntregaInfo(b).ts - obtenerEntregaInfo(a).ts;
        if (!da) return 1;
        if (!db) return -1;
        return db - da;
    });

    listaTablaVisible = datosMostrar;

    const pill = document.getElementById("tablaContadorPill");
    if (pill) pill.innerText = `${datosMostrar.length} registro${datosMostrar.length === 1 ? "" : "s"} visibles`;

    if (datosMostrar.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="39" style="padding:28px; color:var(--texto-secundario);">Sin registros en los últimos ${VENTANA_DIAS} días para estos filtros.</td></tr>`;
        return;
    }

    const editAttr = isAdmin ? `contenteditable="true" class="editable-cell"` : "";

    let rowsHtml = "";
    datosMostrar.forEach(row => {
        const { first, last } = splitName(row.Cliente);
        const calLow = String(row.calif || "").toLowerCase();
        let rowClass = calLow.includes("molesto") ? "row-molesto" :
                       calLow.includes("dudoso") ? "row-dudoso" :
                       calLow.includes("contento") ? "row-contento" :
                       calLow.includes("excelente") ? "row-excelente" : "";

        const selContactado = `
            <select class="free-edit-select" data-id="${escapeHTML(row.id)}" data-field="Contactado">
                <option value=""></option>
                <option value="Si" ${row.Contactado === "Si" ? "selected" : ""}>Sí</option>
                <option value="No" ${row.Contactado === "No" ? "selected" : ""}>No</option>
            </select>`;

        const selLavado = `
            <select class="free-edit-select" data-id="${escapeHTML(row.id)}" data-field="Calificacion_Lavado">
                <option value=""></option>
                <option value="Bueno" ${row.Calificacion_Lavado === "Bueno" ? "selected" : ""}>Bueno</option>
                <option value="Malo" ${row.Calificacion_Lavado === "Malo" ? "selected" : ""}>Malo</option>
            </select>`;

        const selAtencion = `
            <select class="free-edit-select" data-id="${escapeHTML(row.id)}" data-field="Atencion_Entrega">
                <option value=""></option>
                <option value="Buena" ${row.Atencion_Entrega === "Buena" ? "selected" : ""}>Buena</option>
                <option value="Mala" ${row.Atencion_Entrega === "Mala" ? "selected" : ""}>Mala</option>
            </select>`;

        const asesorCorto = formatAsesor(row.Asesor);

        rowsHtml += `
            <tr class="${rowClass}" data-rowid="${escapeHTML(row.id)}">
                <td>
                    <div class="acciones-celda">
                        <button type="button" class="mini-btn-icon btn-abrir-drawer" data-id="${escapeHTML(row.id)}" title="Abrir ficha lateral">✎</button>
                        <button type="button" class="mini-btn-icon btn-ocultar-rapido" data-id="${escapeHTML(row.id)}" title="Ocultar registro">✕</button>
                    </div>
                </td>
                <td class="col-no-importante">B20ABVE002</td>
                <td class="col-no-importante">Hyundai Coatza</td>
                <td class="col-no-importante">VERACRUZ</td>
                <td ${editAttr} data-field="VIN">${escapeHTML(row.VIN || "")}</td>
                <td class="col-no-importante">C</td>
                <td class="col-no-importante">MANTENIMIENTO</td>
                <td ${editAttr} data-field="OrdenReparacion">${escapeHTML(row.OrdenReparacion || "")}</td>
                <td ${editAttr} data-field="Cliente">${escapeHTML(first)}</td>
                <td ${editAttr} data-field="Cliente">${escapeHTML(last)}</td>
                <td ${editAttr} data-field="NombreExcel">${escapeHTML(row.NombreExcel || "")}</td>
                <td ${editAttr} data-field="TelefonoExcel">${escapeHTML(row.TelefonoExcel || "")}</td>
                <td class="col-no-importante">${escapeHTML(row.TelefonoExcel || "")}</td>
                <td class="col-no-importante">${escapeHTML(row.TelefonoExcel || "")}</td>
                <td class="col-no-importante" ${editAttr} data-field="EmailExcel">${escapeHTML(row.EmailExcel || "")}</td>
                <td ${editAttr} data-field="Asesor" data-original-shown="${escapeHTML(asesorCorto)}">${escapeHTML(asesorCorto)}</td>
                <td class="col-no-importante"></td>
                <td ${editAttr} data-field="Vehiculo">${escapeHTML(row.Vehiculo || "")}</td>
                <td class="col-no-importante">HMM</td>
                <td class="col-no-importante">H</td>
                <td class="col-no-importante"></td>
                <td class="col-no-importante">B20AB</td>
                <td class="col-no-importante">VE002</td>
                <td>${esPrimeraOcasion(row.Servicio)}</td>
                <td ${editAttr} data-field="AnioModelo">${escapeHTML(row.AnioModelo || "")}</td>
                <td ${editAttr} data-field="FechaCierre">${escapeHTML(row.FechaCierre || "")}</td>
                <td ${editAttr} data-field="MontoTotal">${escapeHTML(row.MontoTotal ?? "")}</td>
                <td ${editAttr} data-field="Fecha">${escapeHTML(row.Fecha || "")}</td>
                <td ${editAttr} data-field="Servicio">${escapeHTML(row.Servicio || "")}</td>
                <td ${editAttr} data-field="calif">${escapeHTML(row.calif || "")}</td>
                <td ${editAttr} data-field="comentarios">${escapeHTML(row.comentarios || "")}</td>
                <td>${selContactado}</td>
                <td><input type="text" class="free-edit-input" list="list-pfsu" data-id="${escapeHTML(row.id)}" data-field="Comentario_PFSU" value="${escapeHTML(row.Comentario_PFSU || "")}"></td>
                <td>${selLavado}</td>
                <td><input type="text" class="free-edit-input" list="list-mejora" data-id="${escapeHTML(row.id)}" data-field="Area_Mejora" value="${escapeHTML(row.Area_Mejora || "")}"></td>
                <td>${selAtencion}</td>
                <td><input type="text" class="free-edit-input" list="list-comentarios1" data-id="${escapeHTML(row.id)}" data-field="Comentarios_Atencion" value="${escapeHTML(row.Comentarios_Atencion || "")}"></td>
                <td><input type="number" class="free-edit-input" data-id="${escapeHTML(row.id)}" data-field="NPS" value="${escapeHTML(row.NPS ?? "")}" min="0" max="10"></td>
                <td><input type="text" class="free-edit-input" list="list-comentarios2" data-id="${escapeHTML(row.id)}" data-field="Comentarios_NPS" value="${escapeHTML(row.Comentarios_NPS || "")}"></td>
            </tr>
        `;
    });

    tableBody.innerHTML = rowsHtml;
}
// #endregion

// #region 9. VISTA 3: REGISTROS OCULTOS / DESCARTADOS
function renderizarOcultos() {
    const tbody = document.getElementById("tbody-ocultos");
    if (!tbody) return;

    const buscar = (document.getElementById("ocultosBuscar")?.value || "").trim().toLowerCase();
    let ocultos = allFirebaseData.filter(r => r.descartado === true);

    if (buscar) {
        ocultos = ocultos.filter(row => Object.values(row).join(" ").toLowerCase().includes(buscar));
    }

    ocultos.sort((a, b) => obtenerEntregaInfo(b).ts - obtenerEntregaInfo(a).ts);
    listaOcultosVisible = ocultos;

    const pill = document.getElementById("ocultosContadorPill");
    if (pill) pill.innerText = `${ocultos.length} registro${ocultos.length === 1 ? "" : "s"} ocultos`;

    if (ocultos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="padding:28px; color:var(--texto-secundario);">No hay registros ocultos en los últimos ${VENTANA_DIAS} días.</td></tr>`;
        return;
    }

    tbody.innerHTML = ocultos.map(row => {
        const entrega = obtenerEntregaInfo(row);
        const nombreMostrar = row.NombreExcel || row.Cliente || "Sin nombre";
        return `
            <tr>
                <td><strong>${escapeHTML(entrega.dmy)}</strong></td>
                <td style="text-align:left;">${escapeHTML(formatAsesorLegible(row.Asesor))}</td>
                <td>
                    <strong>${escapeHTML(row.OrdenReparacion || "Sin orden")}</strong>
                    <div class="celda-sub">${escapeHTML(row.VIN || "")}</div>
                </td>
                <td style="text-align:left; font-weight:600;">${escapeHTML(nombreMostrar)}</td>
                <td style="text-align:left;">
                    <strong>${escapeHTML(row.Vehiculo || "—")}</strong>
                    <div class="celda-sub">${escapeHTML(row.Servicio || "")}</div>
                </td>
                <td>${renderCalifBadge(row.calif)}</td>
                <td>${renderEstadoPsfuCell(row)}</td>
                <td>
                    <button type="button" class="btn-pildora btn-restaurar-rapido" data-id="${escapeHTML(row.id)}" style="padding:5px 11px; font-size:0.74rem; color:var(--color-ok); border-color:rgba(37,109,71,0.35);">
                        ↩ Restaurar
                    </button>
                </td>
            </tr>
        `;
    }).join("");
}
// #endregion

// #region 10. NAVEGACIÓN, MODO ADMIN Y DESCARTAR/RESTAURAR
const TITULOS_VISTA = {
    objetivo: "PSFU · Objetivo Diario",
    cortes: "PSFU · Cortes Quincenales y Conciliación",
    tabla: "PSFU · Tabla General (45 Días) y JD Power",
    ocultos: "PSFU · Registros Ocultos",
    tareas: "PSFU · Mis Tareas",
    gaeseon: "PSFU · Idea Gaeseon"
};

function cambiarVista(vista) {
    if (!vista) return;
    vistaActual = vista;

    document.querySelectorAll(".action[data-view]").forEach(btn => {
        btn.classList.toggle("activa", btn.dataset.view === vista);
    });

    ["objetivo", "cortes", "tabla", "ocultos", "tareas", "gaeseon"].forEach(v => {
        document.getElementById(`vista-${v}`)?.classList.toggle("oculto", v !== vista);
    });

    const tituloEl = document.getElementById("tituloVista");
    if (tituloEl) tituloEl.innerText = TITULOS_VISTA[vista] || "PSFU";

    renderizarVistaActiva();
}

function renderizarVistaActiva() {
    renderizarObjetivoDiario();
    if (vistaActual === "cortes") renderizarCortesQuincenales();
    if (vistaActual === "tabla") renderizarTablaCompleta();
    if (vistaActual === "ocultos") renderizarOcultos();
}

function actualizarUIAdmin() {
    const btnTop = document.getElementById("btnTopAdmin");
    const btnDock = document.getElementById("btnDockAdmin");
    const tipDock = document.getElementById("dockAdminTooltip");

    if (btnTop) {
        btnTop.innerText = isAdmin ? "🔓 Admin Activo" : "🔒 Modo Admin";
        btnTop.classList.toggle("btn-admin-on", isAdmin);
    }
    if (btnDock) btnDock.classList.toggle("admin-unlocked", isAdmin);
    if (tipDock) tipDock.setAttribute("data-content", isAdmin ? "Desactivar Admin" : "Modo Admin (PIN)");

    if (drawerRowId) abrirDrawer(drawerRowId);
    if (vistaActual === "tabla") renderizarTablaCompleta();
}

function toggleModoAdmin() {
    if (isAdmin) {
        isAdmin = false;
        actualizarUIAdmin();
        mostrarToast("Modo Admin bloqueado.");
        return;
    }
    const inputPin = document.getElementById("inputAdminPin");
    const errEl = document.getElementById("adminPinError");
    inputPin.value = "";
    errEl.innerText = "";
    document.getElementById("modalAdminPin").classList.add("abierto");
    setTimeout(() => inputPin.focus(), 50);
}

function validarAdminPin() {
    const pin = document.getElementById("inputAdminPin").value.trim();
    if (pin === "2099") {
        isAdmin = true;
        document.getElementById("modalAdminPin").classList.remove("abierto");
        actualizarUIAdmin();
        mostrarToast("Modo Admin desbloqueado.");
    } else {
        document.getElementById("adminPinError").innerText = "PIN incorrecto.";
        document.getElementById("inputAdminPin").select();
    }
}

function confirmarCambioDescartado(id, ocultar) {
    const row = allFirebaseData.find(r => r.id === id);
    if (!row) return;
    const nodo = rutaNodoRegistro(row);
    const nombre = row.NombreExcel || row.Cliente || "este registro";
    abrirConfirmacion(
        ocultar ? "Ocultar registro" : "Restaurar registro",
        ocultar
            ? `¿Deseas ocultar a ${nombre}? Dejará de contar en el Objetivo Diario, Cortes y exportación JD Power (podrás restaurarlo después).`
            : `¿Deseas restaurar a ${nombre} a la lista activa de seguimiento PSFU?`,
        ocultar ? "Sí, ocultar" : "Sí, restaurar",
        async () => {
            try {
                const updates = {};
                updates[`${nodo}/${id}/descartado`] = ocultar;
                await update(ref(database), updates);
                row.descartado = ocultar;
                if (drawerRowId === id) cerrarDrawer();
                renderizarVistaActiva();
                if (vistaActual === "ocultos") renderizarOcultos();
                mostrarToast(ocultar ? "Registro ocultado." : "Registro restaurado.");
            } catch (err) {
                mostrarToast("Error al actualizar: " + err.message);
            }
        }
    );
}
// #endregion

// #region 11. CARGA DE EXCEL DMS CON VALIDACIÓN DE FACTURADOS + EXPORTACIÓN JD POWER (38 COLS)
function formatearFechaExcelDMS(val) {
    if (val === null || val === undefined || val === "") return "";
    if (typeof val === "number") {
        const d = parseDateString(val);
        return d ? dateToDMY(d) : String(val);
    }
    return String(val).trim();
}

function mostrarModalValidacionExcel(stats) {
    const resEl = document.getElementById("valExcelResumen");
    const listEl = document.getElementById("valExcelListas");
    const subEl = document.getElementById("valExcelSub");
    if (!resEl || !listEl) return;

    subEl.innerText = `Archivo: ${stats.nombreArchivo} · ${stats.filasExcel} órdenes leídas`;

    resEl.innerHTML = `
        <div class="val-excel-kpi">
            <span>Actualizados en PSFU</span>
            <strong style="color:var(--color-ok);">${stats.actualizados}</strong>
        </div>
        <div class="val-excel-kpi">
            <span>No aparecen facturados</span>
            <strong style="color:${stats.noFacturados.length > 0 ? "var(--color-alerta)" : "var(--color-ok)"};">${stats.noFacturados.length}</strong>
        </div>
        <div class="val-excel-kpi">
            <span>Servicios faltan en PSFU</span>
            <strong style="color:${stats.faltanPsfu.length > 0 ? "var(--color-error)" : "var(--color-ok)"};">${stats.faltanPsfu.length}</strong>
        </div>
    `;

    let htmlListas = "";

    if (stats.noFacturados.length > 0) {
        htmlListas += `<div class="val-lista-box">
            <h4 style="color:var(--color-alerta);">⏳ Entregados en PSFU que aún NO aparecen en Facturados (${stats.noFacturados.length})</h4>
            ${stats.noFacturados.slice(0, 25).map(r => `
                <div class="val-lista-item">
                    <div><strong>${escapeHTML(r.NombreExcel || r.Cliente || "Sin nombre")}</strong> · ${escapeHTML(r.Vehiculo || "")}</div>
                    <div style="color:var(--texto-secundario);">${escapeHTML(obtenerEntregaInfo(r).dmy)} · VIN: ${escapeHTML(r.VIN || "S/V")}</div>
                </div>
            `).join("")}
            ${stats.noFacturados.length > 25 ? `<div class="celda-sub" style="margin-top:6px;">...y ${stats.noFacturados.length - 25} más (revísalos en Cortes Quincenales).</div>` : ""}
        </div>`;
    } else {
        htmlListas += `<div class="val-lista-box" style="color:var(--color-ok); font-weight:600;">✓ Todos los clientes entregados en PSFU ya aparecen en la lista de facturados.</div>`;
    }

    if (stats.faltanPsfu.length > 0) {
        htmlListas += `<div class="val-lista-box" style="border-color:rgba(184,50,39,0.3); background:#fff7f7;">
            <h4 style="color:var(--color-error);">🚨 Servicios Facturados (Sábana + Main) que FALTAN en PSFU (${stats.faltanPsfu.length})</h4>
            ${stats.faltanPsfu.slice(0, 20).map(it => `
                <div class="val-lista-item">
                    <div><strong>${escapeHTML(it.ordenObj.orden)}</strong> · ${escapeHTML(it.ordenObj.cliente)}</div>
                    <div style="color:var(--texto-secundario);">${escapeHTML(it.ordenObj.fecha)} · ${escapeHTML(it.sabanaInfo?.descripcion || it.ordenObj.vehiculo)}</div>
                </div>
            `).join("")}
        </div>`;
    }

    listEl.innerHTML = htmlListas;
    document.getElementById("modalValidacionExcel").classList.add("abierto");
}

function procesarExcelDMS(file) {
    if (!file) return;
    mostrarToast("Procesando Excel DMS y validando facturados...");

    const reader = new FileReader();
    reader.onload = async (event) => {
        try {
            const data = new Uint8Array(event.target.result);
            const workbook = XLSX.read(data, { type: "array" });
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

            // Columnas de "reporte para los datos.xls":
            // [0] Orden, [1] Nombre, [2] Telefono, [3] Celular, [4] E-mail, [5] Status, [6] Serie (VIN),
            // [10] Modelo (Año), [11] Ingreso (FechaCierre), [13] Importe S/iva
            const excelRowsByVin = {};
            const excelRowsByOrden = {};
            let filasLeidas = 0;

            rows.forEach((row, index) => {
                if (index === 0) return;
                const ordenRaw = normalizarOrden(row[0]);
                const vinRaw = normalizarVin(row[6]);
                if (!vinRaw || vinRaw.length < 5) return;

                const telPrincipal = String(row[2] || "").trim();
                const celular = String(row[3] || "").trim();
                const item = {
                    orden: ordenRaw,
                    nombre: String(row[1] || "").trim(),
                    tel: telPrincipal || celular,
                    email: String(row[4] || "").trim(),
                    status: String(row[5] || "").trim().toUpperCase(),
                    vin: vinRaw,
                    anio: row[10] !== undefined && row[10] !== null ? String(row[10]).trim() : "",
                    fechaCierre: formatearFechaExcelDMS(row[11]),
                    monto: parseFloat(row[13]) || 0
                };

                filasLeidas++;
                if (ordenRaw) excelRowsByOrden[ordenRaw] = item;
                if (!excelRowsByVin[vinRaw]) excelRowsByVin[vinRaw] = [];
                excelRowsByVin[vinRaw].push(item);
            });

            const resolvedExcelData = {};
            for (const vin in excelRowsByVin) {
                let group = excelRowsByVin[vin];
                const nGroup = group.filter(r => r.orden.startsWith("N"));
                if (nGroup.length > 0) group = nGroup;
                group.sort((a, b) => b.monto - a.monto);
                resolvedExcelData[vin] = group[0];
            }

            // Guardar en caché local para enriquecer al vuelo cualquier servicio faltante agregado en Cortes
            excelDMSCachePorOrden = excelRowsByOrden;
            excelDMSCachePorVin = resolvedExcelData;

            const updates = {};
            const idsActualizados = new Set();

            // 1. Cruce exacto por OrdenReparacion (100% preciso)
            allFirebaseData.forEach(fbRow => {
                const ord = normalizarOrden(fbRow.OrdenReparacion);
                if (ord && excelRowsByOrden[ord]) {
                    const m = excelRowsByOrden[ord];
                    const nodo = rutaNodoRegistro(fbRow);
                    updates[`${nodo}/${fbRow.id}/OrdenReparacion`] = m.orden;
                    updates[`${nodo}/${fbRow.id}/NombreExcel`] = m.nombre;
                    updates[`${nodo}/${fbRow.id}/TelefonoExcel`] = m.tel;
                    updates[`${nodo}/${fbRow.id}/EmailExcel`] = m.email;
                    updates[`${nodo}/${fbRow.id}/AnioModelo`] = m.anio;
                    updates[`${nodo}/${fbRow.id}/FechaCierre`] = m.fechaCierre;
                    updates[`${nodo}/${fbRow.id}/MontoTotal`] = m.monto;
                    idsActualizados.add(fbRow.id);
                }
            });

            // 2. Cruce por VIN para los que aún no tenían OrdenReparacion (protegiendo visitas previas)
            const fbSinOrdenPorVin = {};
            allFirebaseData.forEach(fbRow => {
                if (idsActualizados.has(fbRow.id)) return;
                const vinNorm = normalizarVin(fbRow.VIN);
                if (!vinNorm) return;
                if (!fbSinOrdenPorVin[vinNorm]) fbSinOrdenPorVin[vinNorm] = [];
                fbSinOrdenPorVin[vinNorm].push(fbRow);
            });

            Object.entries(fbSinOrdenPorVin).forEach(([vinNorm, registrosVin]) => {
                const excelMatch = resolvedExcelData[vinNorm];
                if (!excelMatch) return;

                let objetivos = registrosVin;
                if (registrosVin.length > 1) {
                    const sinOrden = registrosVin.filter(r => !normalizarOrden(r.OrdenReparacion));
                    if (sinOrden.length > 0) {
                        objetivos = [sinOrden.sort((a, b) => obtenerEntregaInfo(b).ts - obtenerEntregaInfo(a).ts)[0]];
                    } else {
                        objetivos = [registrosVin.sort((a, b) => obtenerEntregaInfo(b).ts - obtenerEntregaInfo(a).ts)[0]];
                    }
                }

                objetivos.forEach(fbMatch => {
                    const nodo = rutaNodoRegistro(fbMatch);
                    updates[`${nodo}/${fbMatch.id}/OrdenReparacion`] = excelMatch.orden;
                    updates[`${nodo}/${fbMatch.id}/NombreExcel`] = excelMatch.nombre;
                    updates[`${nodo}/${fbMatch.id}/TelefonoExcel`] = excelMatch.tel;
                    updates[`${nodo}/${fbMatch.id}/EmailExcel`] = excelMatch.email;
                    updates[`${nodo}/${fbMatch.id}/AnioModelo`] = excelMatch.anio;
                    updates[`${nodo}/${fbMatch.id}/FechaCierre`] = excelMatch.fechaCierre;
                    updates[`${nodo}/${fbMatch.id}/MontoTotal`] = excelMatch.monto;
                    idsActualizados.add(fbMatch.id);
                });
            });

            if (Object.keys(updates).length > 0) {
                await update(ref(database), updates);
            }

            // Validación cruzada: ¿cuáles clientes entregados en PSFU (45 días) aún NO aparecen en facturados?
            const todasOrdenesMain = obtenerTodasOrdenesFacturadasArray();
            const setOrdMain = new Set(todasOrdenesMain.map(o => normalizarOrden(o.orden)));
            const setVinMain = new Set(todasOrdenesMain.map(o => normalizarVin(o.vin)).filter(Boolean));

            const noFacturados = allFirebaseData.filter(r => {
                if (r.descartado) return false;
                const ord = normalizarOrden(r.OrdenReparacion);
                const vin = normalizarVin(r.VIN);
                const enExcel = idsActualizados.has(r.id) || (ord && excelRowsByOrden[ord]) || (vin && resolvedExcelData[vin]);
                const enMain = (ord && setOrdMain.has(ord)) || (vin && setVinMain.has(vin));
                return !enExcel && !enMain;
            });

            const mesC = document.getElementById("corteMes")?.value || String(new Date().getMonth() + 1).padStart(2, "0");
            const anioC = document.getElementById("corteAnio")?.value || String(new Date().getFullYear());
            const concil = calcularConciliacionCorte(anioC, mesC, corteQuincena);

            renderizarVistaActiva();
            mostrarModalValidacionExcel({
                nombreArchivo: file.name,
                filasExcel: filasLeidas,
                actualizados: idsActualizados.size,
                noFacturados,
                faltanPsfu: concil.serviciosFaltanPsfu
            });
        } catch (error) {
            console.error("Error leyendo Excel:", error);
            mostrarToast("Error leyendo el Excel: " + error.message);
        }
    };
    reader.readAsArrayBuffer(file);
}

function generarArchivoJDPower(datosExportar, nombreArchivo = "Reporte_JDPower_CRM.xlsx") {
    if (!datosExportar || datosExportar.length === 0) {
        mostrarToast("No hay registros visibles para exportar.");
        return;
    }

    const arrayParaExcel = datosExportar.map(row => {
        const { first, last } = splitName(row.Cliente);
        return {
            "Codigo de Dealer": "B20ABVE002",
            "Nombre del Dealer": "Hyundai Coatza",
            "Ciudad o Estado": "VERACRUZ",
            "VIN": row.VIN || "",
            "Tipo de Orden (W, C ó I)": "C",
            "Tipo de Operación": "MANTENIMIENTO",
            "ORDEN": row.OrdenReparacion || "",
            "Nombre": first,
            "Apellido": last,
            "Nombre Completo (DMS)": row.NombreExcel || "",
            "Telefono": row.TelefonoExcel || "",
            "Teléfono de contacto 2": row.TelefonoExcel || "",
            "Teléfono de contacto 3": row.TelefonoExcel || "",
            "E-mail del cliente": row.EmailExcel || "",
            "Nombre de Asesor": formatAsesor(row.Asesor),
            "RFC del Asesor": "",
            "Modelo del Auto": row.Vehiculo || "",
            "Subsidiario (HMM)": "HMM",
            "Marca (H)": "H",
            "Fecha de envio": "",
            "Codigo de Region (B20AB)": "B20AB",
            "Codigo unico Dealer": "VE002",
            "Y o N": esPrimeraOcasion(row.Servicio),
            "Año": row.AnioModelo || "",
            "F.Factura": row.FechaCierre || "",
            "Total": row.MontoTotal || "",
            "Fecha de Cita": row.Fecha || "",
            "Motivo": row.Servicio || "",
            "Calificación": row.calif || "",
            "Observaciones": row.comentarios || "",
            "CONTACTADO": row.Contactado || "",
            "Comentario de PFSU": row.Comentario_PFSU || "",
            "Calificacion de lavado": row.Calificacion_Lavado || "",
            "Area de mejora": row.Area_Mejora || "",
            "Atencion y entrega": row.Atencion_Entrega || "",
            "Comentarios Atencion": row.Comentarios_Atencion || "",
            "NPS": row.NPS || "",
            "Comentarios NPS": row.Comentarios_NPS || ""
        };
    });

    const ws = XLSX.utils.json_to_sheet(arrayParaExcel);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "JDPower_Full");
    XLSX.writeFile(wb, nombreArchivo);
    mostrarToast(`⬇ Exportado ${nombreArchivo} (${datosExportar.length} registros).`);
}

function exportarJDPower() {
    if (vistaActual === "cortes") {
        exportarCorteQuincenalSoloServicios();
        return;
    }
    let datosExportar = [];
    if (vistaActual === "objetivo") datosExportar = listaObjetivoVisible;
    else if (vistaActual === "tabla") datosExportar = listaTablaVisible;
    else datosExportar = listaOcultosVisible;
    generarArchivoJDPower(datosExportar, "Reporte_JDPower_CRM.xlsx");
}

function exportarCorteQuincenalSoloServicios() {
    if (!resultadoCorteActual) return mostrarToast("Aún no hay datos de corte.");
    const registros = resultadoCorteActual.serviciosEnPsfu.map(it => it.psfuRow).filter(Boolean);
    if (registros.length === 0) {
        mostrarToast("No hay servicios de mantenimiento registrados en PSFU para este corte.");
        return;
    }
    const mes = document.getElementById("corteMes")?.value || "";
    const anio = document.getElementById("corteAnio")?.value || "";
    const sufijo = corteQuincena === "Q1" ? "1al15" : (corteQuincena === "Q2" ? "16al31" : "MesCompleto");
    if (resultadoCorteActual.serviciosFaltanPsfu.length > 0) {
        mostrarToast(`Aviso: faltan ${resultadoCorteActual.serviciosFaltanPsfu.length} servicio(s) facturado(s) por agregar a PSFU.`);
    }
    generarArchivoJDPower(registros, `Reporte_JDPower_Servicios_${anio}_${mes}_${sufijo}.xlsx`);
}
// #endregion

// #region 12. CALENDARIO EDITORIAL PERSONALIZADO (IDÉNTICO A MAIN)
function inicializarCalendariosCustom() {
    const MESES_LARGO = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
    const MESES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const DIAS_SEMANA = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"];

    let popoverEl = null;
    let inputActivo = null;
    let triggerActivo = null;
    let vistaAnio = new Date().getFullYear();
    let vistaMes = new Date().getMonth();

    function formatearISO(anio, mesIdx, dia) {
        return `${anio}-${String(mesIdx + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    }

    function parsearISO(iso) {
        const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        return { anio: parseInt(m[1], 10), mes: parseInt(m[2], 10) - 1, dia: parseInt(m[3], 10) };
    }

    function formatearTextoBoton(iso) {
        const p = parsearISO(iso);
        if (!p) return "Seleccionar fecha";
        return `${String(p.dia).padStart(2, "0")} ${MESES_CORTO[p.mes]} ${p.anio}`;
    }

    function obtenerMapaActividadPSFU(anio, mesIdx) {
        const mapa = {};
        if (!inputActivo || inputActivo.id !== "psfu-fecha") return mapa;
        const prefijo = `${anio}-${String(mesIdx + 1).padStart(2, "0")}-`;

        allFirebaseData.forEach(row => {
            if (row.descartado) return;
            const info = obtenerEntregaInfo(row);
            if (!info.iso || !info.iso.startsWith(prefijo)) return;
            const d = parseInt(info.iso.slice(8, 10), 10);
            if (isNaN(d)) return;
            if (!mapa[d]) mapa[d] = { total: 0, pendientes: 0, alertas: 0 };
            mapa[d].total++;
            if (!esGestionado(row)) mapa[d].pendientes++;
            if (esAlertaCalidad(row)) mapa[d].alertas++;
        });
        return mapa;
    }

    function asegurarPopover() {
        if (popoverEl) return popoverEl;
        popoverEl = document.createElement("div");
        popoverEl.id = "customCalendarPopover";
        popoverEl.className = "custom-calendar-popover";
        popoverEl.setAttribute("role", "dialog");
        popoverEl.setAttribute("aria-label", "Selector de fecha");
        document.body.appendChild(popoverEl);

        popoverEl.addEventListener("click", (e) => e.stopPropagation());
        document.addEventListener("click", (e) => {
            if (!popoverEl.classList.contains("abierto")) return;
            if (popoverEl.contains(e.target)) return;
            if (triggerActivo && triggerActivo.contains(e.target)) return;
            cerrarCalendario();
        });
        window.addEventListener("resize", () => { if (popoverEl.classList.contains("abierto")) posicionarPopover(); });
        window.addEventListener("scroll", () => { if (popoverEl.classList.contains("abierto")) posicionarPopover(); }, true);
        window.addEventListener("keydown", (e) => { if (e.key === "Escape" && popoverEl.classList.contains("abierto")) cerrarCalendario(); });
        return popoverEl;
    }

    function cerrarCalendario() {
        if (popoverEl) popoverEl.classList.remove("abierto");
        if (triggerActivo) triggerActivo.classList.remove("abierto");
        inputActivo = null;
        triggerActivo = null;
    }

    function posicionarPopover() {
        if (!popoverEl || !triggerActivo) return;
        const rect = triggerActivo.getBoundingClientRect();
        const popW = 296;
        const popH = popoverEl.offsetHeight || 315;
        let left = rect.left;
        if (left + popW > window.innerWidth - 12) left = Math.max(12, window.innerWidth - popW - 12);
        let top = rect.bottom + 8;
        if (top + popH > window.innerHeight - 12 && rect.top - popH - 8 > 12) top = rect.top - popH - 8;
        popoverEl.style.left = `${left}px`;
        popoverEl.style.top = `${top}px`;
    }

    function seleccionarFecha(iso) {
        if (!inputActivo) return;
        const target = inputActivo;
        target.value = iso;
        target.dispatchEvent(new Event("change", { bubbles: true }));
        cerrarCalendario();
    }

    function renderizarCalendario() {
        const pop = asegurarPopover();
        const hoyISO = getHoyISO();
        const selISO = inputActivo ? inputActivo.value : "";
        const actividad = obtenerMapaActividadPSFU(vistaAnio, vistaMes);

        const primerDiaSem = new Date(vistaAnio, vistaMes, 1).getDay();
        const diasEnMes = new Date(vistaAnio, vistaMes + 1, 0).getDate();
        const diasMesAnt = new Date(vistaAnio, vistaMes, 0).getDate();

        const anioMin = Math.min(2024, vistaAnio - 2);
        const anioMax = Math.max(2028, vistaAnio + 2);
        let opcionesAnio = "";
        for (let a = anioMin; a <= anioMax; a++) {
            opcionesAnio += `<option value="${a}" ${a === vistaAnio ? "selected" : ""}>${a}</option>`;
        }
        const opcionesMes = MESES_LARGO.map((m, idx) =>
            `<option value="${idx}" ${idx === vistaMes ? "selected" : ""}>${m}</option>`
        ).join("");

        let diasHTML = "";
        for (let i = primerDiaSem - 1; i >= 0; i--) {
            const d = diasMesAnt - i;
            const fAnt = new Date(vistaAnio, vistaMes - 1, d);
            const iso = formatearISO(fAnt.getFullYear(), fAnt.getMonth(), fAnt.getDate());
            diasHTML += `<button type="button" class="cal-day fuera-mes" data-iso="${iso}">${d}</button>`;
        }

        for (let d = 1; d <= diasEnMes; d++) {
            const iso = formatearISO(vistaAnio, vistaMes, d);
            const clases = ["cal-day"];
            if (iso === hoyISO) clases.push("es-hoy");
            if (iso === selISO) clases.push("seleccionado");

            const act = actividad[d];
            let dots = "";
            if (act && act.total > 0) {
                dots = `<span class="cal-day-dots">
                    ${act.pendientes === 0 ? '<span class="cal-dot"></span>' : '<span class="cal-dot pendiente"></span>'}
                    ${act.alertas > 0 ? '<span class="cal-dot alerta"></span>' : ""}
                </span>`;
            }

            diasHTML += `<button type="button" class="${clases.join(" ")}" data-iso="${iso}">
                <span>${d}</span>
                ${dots}
            </button>`;
        }

        const totalCeldas = primerDiaSem + diasEnMes;
        const restantes = (7 - (totalCeldas % 7)) % 7;
        for (let d = 1; d <= restantes; d++) {
            const fSig = new Date(vistaAnio, vistaMes + 1, d);
            const iso = formatearISO(fSig.getFullYear(), fSig.getMonth(), fSig.getDate());
            diasHTML += `<button type="button" class="cal-day fuera-mes" data-iso="${iso}">${d}</button>`;
        }

        pop.innerHTML = `
            <div class="cal-head">
                <div class="cal-title-group">
                    <select class="cal-select" id="calSelMes" aria-label="Mes">${opcionesMes}</select>
                    <select class="cal-select" id="calSelAnio" aria-label="Año">${opcionesAnio}</select>
                </div>
                <div class="cal-nav-group">
                    <button type="button" class="cal-nav-btn" id="calPrevMes" title="Mes anterior">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="15 18 9 12 15 6"/></svg>
                    </button>
                    <button type="button" class="cal-nav-btn" id="calNextMes" title="Mes siguiente">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
                    </button>
                </div>
            </div>
            <div class="cal-weekdays">${DIAS_SEMANA.map(d => `<span>${d}</span>`).join("")}</div>
            <div class="cal-days">${diasHTML}</div>
            <div class="cal-footer">
                <button type="button" class="cal-foot-btn" id="calBtnCerrar">Cerrar</button>
                <button type="button" class="cal-foot-btn primario" id="calBtnHoy">Ir a Hoy</button>
            </div>
        `;

        pop.querySelector("#calSelMes")?.addEventListener("change", (e) => { vistaMes = parseInt(e.target.value, 10); renderizarCalendario(); });
        pop.querySelector("#calSelAnio")?.addEventListener("change", (e) => { vistaAnio = parseInt(e.target.value, 10); renderizarCalendario(); });
        pop.querySelector("#calPrevMes")?.addEventListener("click", () => { vistaMes--; if (vistaMes < 0) { vistaMes = 11; vistaAnio--; } renderizarCalendario(); });
        pop.querySelector("#calNextMes")?.addEventListener("click", () => { vistaMes++; if (vistaMes > 11) { vistaMes = 0; vistaAnio++; } renderizarCalendario(); });
        pop.querySelector("#calBtnCerrar")?.addEventListener("click", cerrarCalendario);
        pop.querySelector("#calBtnHoy")?.addEventListener("click", () => seleccionarFecha(hoyISO));
        pop.querySelectorAll(".cal-day[data-iso]").forEach(btn => {
            btn.addEventListener("click", () => seleccionarFecha(btn.dataset.iso));
        });
    }

    function abrirCalendario(input, trigger) {
        const pop = asegurarPopover();
        if (inputActivo === input && pop.classList.contains("abierto")) {
            cerrarCalendario();
            return;
        }
        if (triggerActivo) triggerActivo.classList.remove("abierto");
        inputActivo = input;
        triggerActivo = trigger;
        triggerActivo.classList.add("abierto");

        const parsed = parsearISO(input.value);
        const refDate = parsed || { anio: new Date().getFullYear(), mes: new Date().getMonth() };
        vistaAnio = refDate.anio;
        vistaMes = refDate.mes;

        renderizarCalendario();
        pop.classList.add("abierto");
        posicionarPopover();
    }

    const inputs = document.querySelectorAll('input[type="date"].admin-input');
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");

    inputs.forEach(input => {
        if (input.dataset.customDateReady === "1") return;
        input.dataset.customDateReady = "1";

        const wrap = document.createElement("span");
        wrap.className = "custom-date-wrap";
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
        input.classList.add("custom-date-input-nativo");
        input.setAttribute("tabindex", "-1");

        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "custom-date-trigger";
        trigger.innerHTML = `<span class="custom-date-label">${formatearTextoBoton(input.value)}</span>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
        wrap.appendChild(trigger);

        const labelEl = trigger.querySelector(".custom-date-label");
        const actualizarLabel = () => { if (labelEl) labelEl.textContent = formatearTextoBoton(input.value); };

        if (desc && desc.get && desc.set) {
            Object.defineProperty(input, "value", {
                configurable: true,
                get() { return desc.get.call(this); },
                set(val) { desc.set.call(this, val); actualizarLabel(); }
            });
        }

        input.addEventListener("change", actualizarLabel);
        trigger.addEventListener("click", (e) => { e.stopPropagation(); abrirCalendario(input, trigger); });

        if (input.id) {
            const lbl = document.querySelector(`label[for="${input.id}"]`);
            if (lbl) lbl.addEventListener("click", (e) => { e.preventDefault(); abrirCalendario(input, trigger); });
        }
    });
}
// #endregion

// #region 13. EVENTOS DEL DOM E INICIALIZACIÓN EN TIEMPO REAL
function enlazarEventos() {
    const dockMenu = document.getElementById("dockMenu");
    const areaTrabajo = document.getElementById("areaTrabajo");
    document.getElementById("btnToggleDock")?.addEventListener("click", () => {
        const escondido = dockMenu.classList.toggle("escondido");
        areaTrabajo.classList.toggle("dock-oculto", escondido);
    });

    document.querySelectorAll(".action[data-view]").forEach(btn => {
        btn.addEventListener("click", () => cambiarVista(btn.dataset.view));
    });

    const abrirSelectorExcel = () => document.getElementById("excelUpload")?.click();
    document.getElementById("btnTopExcel")?.addEventListener("click", abrirSelectorExcel);
    document.getElementById("btnDockCargarExcel")?.addEventListener("click", abrirSelectorExcel);

    document.getElementById("excelUpload")?.addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (file) procesarExcelDMS(file);
        e.target.value = "";
    });

    document.getElementById("exportExcelBtn")?.addEventListener("click", exportarJDPower);
    document.getElementById("btnDockExportar")?.addEventListener("click", exportarJDPower);
    document.getElementById("btnExportarDesdeTabla")?.addEventListener("click", exportarJDPower);
    document.getElementById("btnExportarCorte")?.addEventListener("click", exportarCorteQuincenalSoloServicios);

    document.getElementById("btnTopAdmin")?.addEventListener("click", toggleModoAdmin);
    document.getElementById("btnDockAdmin")?.addEventListener("click", toggleModoAdmin);

    // Modal PIN Admin
    document.getElementById("btnConfirmarPin")?.addEventListener("click", validarAdminPin);
    document.getElementById("btnCancelarPin")?.addEventListener("click", () => document.getElementById("modalAdminPin").classList.remove("abierto"));
    document.getElementById("btnCerrarModalPin")?.addEventListener("click", () => document.getElementById("modalAdminPin").classList.remove("abierto"));
    document.getElementById("inputAdminPin")?.addEventListener("keydown", (e) => { if (e.key === "Enter") validarAdminPin(); });
    document.getElementById("modalAdminPin")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.classList.remove("abierto"); });

    // Modal Confirmación
    document.getElementById("btnConfirmCancelar")?.addEventListener("click", cerrarConfirmacion);
    document.getElementById("btnConfirmAceptar")?.addEventListener("click", () => {
        const cb = confirmCallback;
        cerrarConfirmacion();
        if (typeof cb === "function") cb();
    });
    document.getElementById("modalConfirmar")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) cerrarConfirmacion(); });

    // Modal Validación Excel
    const cerrarValExcel = () => document.getElementById("modalValidacionExcel")?.classList.remove("abierto");
    document.getElementById("btnCerrarModalValExcel")?.addEventListener("click", cerrarValExcel);
    document.getElementById("btnValExcelCerrarFoot")?.addEventListener("click", cerrarValExcel);
    document.getElementById("btnValExcelIrCortes")?.addEventListener("click", () => {
        cerrarValExcel();
        cambiarVista("cortes");
    });
    document.getElementById("modalValidacionExcel")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) cerrarValExcel(); });

    // Controles Objetivo Diario
    const inputFecha = document.getElementById("psfu-fecha");
    inputFecha?.addEventListener("change", () => { modoObjetivoMes = false; renderizarObjetivoDiario(); });
    document.getElementById("btnPsfuHoy")?.addEventListener("click", () => { modoObjetivoMes = false; if (inputFecha) inputFecha.value = getHoyISO(); renderizarObjetivoDiario(); });
    document.getElementById("btnPsfuAyer")?.addEventListener("click", () => { modoObjetivoMes = false; if (inputFecha) inputFecha.value = getAyerISO(); renderizarObjetivoDiario(); });
    document.getElementById("btnPsfuUltimoDia")?.addEventListener("click", () => {
        const ult = obtenerUltimoDiaConEntregas();
        if (!ult) return mostrarToast("Aún no hay entregas con fecha registrada.");
        modoObjetivoMes = false;
        if (inputFecha) inputFecha.value = ult;
        renderizarObjetivoDiario();
    });
    document.getElementById("btnPsfuMes")?.addEventListener("click", () => { modoObjetivoMes = !modoObjetivoMes; renderizarObjetivoDiario(); });
    document.getElementById("psfu-filtro-asesor")?.addEventListener("change", renderizarObjetivoDiario);
    document.getElementById("psfu-buscar")?.addEventListener("input", renderizarObjetivoDiario);

    document.querySelectorAll("#vista-objetivo .admin-kpi-box[data-psfu-filter]").forEach(card => {
        card.addEventListener("click", () => seleccionarFiltroKPI(card.dataset.psfuFilter));
    });

    document.getElementById("btnComenzarPendientes")?.addEventListener("click", () => {
        const primero = listaObjetivoVisible.find(r => !esGestionado(r));
        if (primero) abrirDrawer(primero.id);
        else mostrarToast("No hay pendientes en la vista actual.");
    });

    // Controles Cortes Quincenales
    document.getElementById("corteMes")?.addEventListener("change", renderizarCortesQuincenales);
    document.getElementById("corteAnio")?.addEventListener("change", renderizarCortesQuincenales);
    document.getElementById("btnCorteQ1")?.addEventListener("click", () => { corteQuincena = "Q1"; renderizarCortesQuincenales(); });
    document.getElementById("btnCorteQ2")?.addEventListener("click", () => { corteQuincena = "Q2"; renderizarCortesQuincenales(); });
    document.getElementById("btnCorteMesFull")?.addEventListener("click", () => { corteQuincena = "MES"; renderizarCortesQuincenales(); });
    document.getElementById("corteBuscar")?.addEventListener("input", renderizarCortesQuincenales);

    document.querySelectorAll("#vista-cortes .admin-kpi-box[data-corte-filter]").forEach(card => {
        card.addEventListener("click", () => {
            filtroCorteKPI = card.dataset.corteFilter || "servicios";
            renderizarCortesQuincenales();
        });
    });

    document.getElementById("btnAgregarTodosFaltantes")?.addEventListener("click", async () => {
        if (!resultadoCorteActual || resultadoCorteActual.serviciosFaltanPsfu.length === 0) return;
        const faltantes = [...resultadoCorteActual.serviciosFaltanPsfu];
        abrirConfirmacion(
            "Agregar servicios facturados a PSFU",
            `Se agregarán ${faltantes.length} servicio(s) facturado(s) a tu lista de seguimiento PSFU (en un nodo separado para no alterar los reportes de Prepiking). ¿Deseas continuar?`,
            `Sí, agregar (${faltantes.length})`,
            async () => {
                try {
                    for (const it of faltantes) {
                        await agregarServicioFacturadoAPSFU(it);
                    }
                    mostrarToast(`✓ Se agregaron ${faltantes.length} servicio(s) a PSFU.`);
                } catch (err) {
                    mostrarToast("Error agregando servicios: " + err.message);
                }
            }
        );
    });

    document.getElementById("tbody-cortes")?.addEventListener("click", async (e) => {
        const btnCopiar = e.target.closest(".btn-copiar-tel");
        if (btnCopiar) {
            navigator.clipboard?.writeText(btnCopiar.dataset.tel || "").then(() => mostrarToast(`Teléfono copiado: ${btnCopiar.dataset.tel}`));
            return;
        }
        const btnAbrir = e.target.closest(".btn-abrir-drawer");
        if (btnAbrir) return abrirDrawer(btnAbrir.dataset.id);

        const btnAdd = e.target.closest(".btn-agregar-faltante");
        if (btnAdd && resultadoCorteActual) {
            const ord = normalizarOrden(btnAdd.dataset.orden);
            const item = resultadoCorteActual.serviciosFaltanPsfu.find(x => normalizarOrden(x.ordenObj?.orden) === ord);
            if (!item) return;
            btnAdd.disabled = true;
            btnAdd.innerText = "Agregando...";
            try {
                await agregarServicioFacturadoAPSFU(item);
                mostrarToast(`✓ Orden ${ord} agregada a PSFU.`);
            } catch (err) {
                mostrarToast("Error al agregar: " + err.message);
                btnAdd.disabled = false;
                btnAdd.innerText = "+ Agregar a PSFU";
            }
        }
    });

    // Delegación Objetivo Diario
    document.getElementById("tbody-objetivo-diario")?.addEventListener("click", (e) => {
        const btnCopiar = e.target.closest(".btn-copiar-tel");
        if (btnCopiar) {
            e.stopPropagation();
            navigator.clipboard?.writeText(btnCopiar.dataset.tel || "").then(() => mostrarToast(`Teléfono copiado: ${btnCopiar.dataset.tel}`));
            return;
        }
        if (e.target.closest("a.mini-btn-icon")) { e.stopPropagation(); return; }
        const btnOcultar = e.target.closest(".btn-ocultar-rapido");
        if (btnOcultar) { e.stopPropagation(); confirmarCambioDescartado(btnOcultar.dataset.id, true); return; }
        const btnAbrir = e.target.closest(".btn-abrir-drawer");
        if (btnAbrir) { e.stopPropagation(); abrirDrawer(btnAbrir.dataset.id); return; }
        const tr = e.target.closest("tr[data-open-drawer]");
        if (tr) abrirDrawer(tr.dataset.openDrawer);
    });

    // Drawer interacciones
    document.getElementById("drawerContactoBtns")?.addEventListener("click", (e) => {
        const btnCopiar = e.target.closest(".btn-copiar-tel");
        if (btnCopiar) navigator.clipboard?.writeText(btnCopiar.dataset.tel || "").then(() => mostrarToast(`Teléfono copiado: ${btnCopiar.dataset.tel}`));
    });

    document.getElementById("btnCopiarSpeech")?.addEventListener("click", () => {
        const txt = document.getElementById("drawerSpeechPreview")?.innerText || "";
        if (!txt) return;
        navigator.clipboard?.writeText(txt).then(() => mostrarToast("Speech de WhatsApp copiado al portapapeles."));
    });

    document.getElementById("btnCerrarDrawer")?.addEventListener("click", cerrarDrawer);
    document.getElementById("drawerBackdrop")?.addEventListener("click", cerrarDrawer);

    document.querySelectorAll(".chip-group[data-chip-field]").forEach(group => {
        group.addEventListener("click", (e) => {
            const btn = e.target.closest(".chip-opt");
            if (!btn) return;
            drawerChipsState[group.dataset.chipField] = btn.dataset.val;
            syncDrawerChipsUI();
        });
    });

    document.getElementById("npsScale")?.addEventListener("click", (e) => {
        const btn = e.target.closest(".nps-btn");
        if (!btn) return;
        drawerChipsState.NPS = btn.dataset.nps;
        syncDrawerChipsUI();
    });

    document.getElementById("btnLimpiarNPS")?.addEventListener("click", () => {
        drawerChipsState.NPS = "";
        syncDrawerChipsUI();
    });

    document.getElementById("psfuForm")?.addEventListener("submit", (e) => { e.preventDefault(); guardarDrawer(false); });
    document.getElementById("btnDrawerGuardarSig")?.addEventListener("click", () => guardarDrawer(true));
    document.getElementById("btnDrawerDescartar")?.addEventListener("click", () => {
        if (!drawerRowId) return;
        const row = allFirebaseData.find(r => r.id === drawerRowId);
        if (row) confirmarCambioDescartado(row.id, !row.descartado);
    });

    // Tabla Completa
    document.getElementById("tablaTipoFecha")?.addEventListener("change", renderizarTablaCompleta);
    document.getElementById("startDate")?.addEventListener("change", renderizarTablaCompleta);
    document.getElementById("endDate")?.addEventListener("change", renderizarTablaCompleta);
    document.getElementById("searchInput")?.addEventListener("input", renderizarTablaCompleta);
    document.getElementById("resetBtn")?.addEventListener("click", () => {
        document.getElementById("startDate").value = "";
        document.getElementById("endDate").value = "";
        renderizarTablaCompleta();
    });

    document.getElementById("toggleColsBtn")?.addEventListener("click", (e) => {
        const table = document.getElementById("dataSheetTable");
        table.classList.toggle("hide-cols");
        const isHidden = table.classList.contains("hide-cols");
        localStorage.setItem("hideNonImportant", isHidden);
        e.target.textContent = isHidden ? "Mostrar No Importantes" : "Ocultar No Importantes";
    });

    document.getElementById("tableBody")?.addEventListener("change", async (e) => {
        if (e.target.classList.contains("free-edit-select") || e.target.classList.contains("free-edit-input")) {
            const id = e.target.dataset.id;
            const field = e.target.dataset.field;
            const value = e.target.value.trim();
            const row = allFirebaseData.find(r => r.id === id);
            if (!row) return;
            try {
                const updates = {};
                updates[`${rutaNodoRegistro(row)}/${id}/${field}`] = value;
                await update(ref(database), updates);
                row[field] = value;
                updateDatalists();
                mostrarToast("Campo CRM actualizado.");
            } catch (error) {
                mostrarToast("Error al guardar campo CRM: " + error.message);
            }
        }
    });

    document.getElementById("tableBody")?.addEventListener("focusout", async (e) => {
        if (isAdmin && e.target.tagName === "TD" && e.target.isContentEditable) {
            const tr = e.target.closest("tr");
            const id = tr?.dataset.rowid;
            const field = e.target.dataset.field;
            let newValue = e.target.innerText.trim();
            const row = allFirebaseData.find(r => r.id === id);

            if (!id || !field || !row) return;
            if (field === "Asesor" && newValue === (e.target.dataset.originalShown || "")) return;
            if (field === "Cliente") {
                const firstTd = tr.children[8].innerText.trim();
                const lastTd = tr.children[9].innerText.trim();
                newValue = `${firstTd} ${lastTd}`.trim();
            }

            try {
                const updates = {};
                updates[`${rutaNodoRegistro(row)}/${id}/${field}`] = newValue;
                await update(ref(database), updates);
                row[field] = newValue;
                mostrarToast("Dato actualizado en Firebase.");
            } catch (error) {
                mostrarToast("Error al guardar: " + error.message);
            }
        }
    });

    document.getElementById("tableBody")?.addEventListener("click", (e) => {
        const btnAbrir = e.target.closest(".btn-abrir-drawer");
        if (btnAbrir) return abrirDrawer(btnAbrir.dataset.id);
        const btnOc = e.target.closest(".btn-ocultar-rapido");
        if (btnOc) return confirmarCambioDescartado(btnOc.dataset.id, true);
    });

    // Ocultos
    document.getElementById("ocultosBuscar")?.addEventListener("input", renderizarOcultos);
    document.getElementById("tbody-ocultos")?.addEventListener("click", (e) => {
        const btnRest = e.target.closest(".btn-restaurar-rapido");
        if (btnRest) confirmarCambioDescartado(btnRest.dataset.id, false);
    });

    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            cerrarDrawer();
            cerrarConfirmacion();
            cerrarValExcel();
            document.getElementById("modalAdminPin")?.classList.remove("abierto");
        }
    });
}

function refrescarTrasCambioRTDB() {
    reconstruirBaseActiva45Dias();

    const syncDot = document.getElementById("syncDot");
    const syncTexto = document.getElementById("syncTexto");
    if (syncDot) { syncDot.classList.remove("error"); syncDot.classList.add("online"); }
    if (syncTexto) {
        const hora = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
        const activos = allFirebaseData.filter(r => !r.descartado).length;
        syncTexto.innerText = `EN VIVO · ÚLTIMOS ${VENTANA_DIAS} DÍAS · ${activos} REGISTROS · ACT. ${hora}`;
    }

    actualizarSelectAsesores();
    updateDatalists();

    if (!primeraCargaLista) {
        primeraCargaLista = true;
        if (localStorage.getItem("hideNonImportant") === "true") {
            document.getElementById("dataSheetTable")?.classList.add("hide-cols");
            const btnCols = document.getElementById("toggleColsBtn");
            if (btnCols) btnCols.textContent = "Mostrar No Importantes";
        }
        document.getElementById("loader")?.classList.add("oculto");
        document.getElementById(`vista-${vistaActual}`)?.classList.remove("oculto");
    }

    renderizarVistaActiva();
}

function iniciarEscuchaFirebase() {
    psfuPoller = createPeriodicPoller({
        intervalMs: 90000,
        onTick: async () => {
            const [histVal, agrVal, facVal] = await Promise.all([
                safeRtdbGet(database, "historial_completado", {}, rtdbApiPsfu),
                safeRtdbGet(database, "psfu_agregados", {}, rtdbApiPsfu),
                safeRtdbGet(database, "ordenes_facturadas_detalle", {}, rtdbApiPsfu)
            ]);
            rawHistorialData = histVal || {};
            rawPsfuAgregados = agrVal || {};
            ordenesFacturadasPorMes = facVal || {};
            await cargarSabanaFirestore();
            refrescarTrasCambioRTDB();
        },
        onStateChange: (st) => {
            const syncTexto = document.getElementById("syncTexto");
            if (syncTexto && st.lastUpdatedAt) {
                const activos = allFirebaseData.filter(r => !r.descartado).length;
                syncTexto.innerText = `ÚLTIMOS ${VENTANA_DIAS} DÍAS · ${activos} REGISTROS · ${st.lastUpdatedText}`;
            }
        }
    });

    document.getElementById("btnPsfuActualizarAhora")?.addEventListener("click", () => {
        psfuPoller?.refreshNow();
        psfuTasksCtrl?.refresh?.();
        psfuGaeseonCtrl?.refresh?.();
    });

    const tMount = document.getElementById("psfuTasksMount");
    if (tMount) {
        psfuTasksCtrl = mountTeamTasksPanel(tMount, {
            db: database,
            rtdbApi: rtdbApiPsfu,
            rolId: "psfu:area",
            isSupervisor: false
        });
    }
    const gMount = document.getElementById("psfuGaeseonMount");
    if (gMount) {
        psfuGaeseonCtrl = mountIdeaGaeseonPanel(gMount, {
            db: database,
            rtdbApi: rtdbApiPsfu,
            rolId: "psfu:area",
            isGerencia: false,
            defaultArea: "PSFU",
            defaultNombre: "Seguimiento PSFU"
        });
    }

    psfuPoller.start();
}

function inicializarApp() {
    const hoy = new Date();
    const inputFecha = document.getElementById("psfu-fecha");
    if (inputFecha) inputFecha.value = getHoyISO();

    // Inicializar selector de corte quincenal automáticamente según el día del mes
    const selMes = document.getElementById("corteMes");
    const selAnio = document.getElementById("corteAnio");
    if (selMes) selMes.value = String(hoy.getMonth() + 1).padStart(2, "0");
    if (selAnio) selAnio.value = String(hoy.getFullYear());
    corteQuincena = hoy.getDate() <= 16 ? "Q1" : "Q2";

    inicializarCalendariosCustom();
    enlazarEventos();
    iniciarEscuchaFirebase();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", inicializarApp);
} else {
    inicializarApp();
}
// #endregion
