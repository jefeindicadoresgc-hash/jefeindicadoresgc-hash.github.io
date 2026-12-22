// #region 1. IMPORTACIONES, LIBRERÍA PDF Y CONEXIÓN FIREBASE (REFACCIONES)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import {
    getFirestore,
    collection,
    query,
    where,
    orderBy,
    limit,
    getDocs,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/10.4.0/firebase-firestore.js";

const firebaseConfigRefacciones = {
    apiKey: "AIzaSyCcA4WzZolfHyfVE7YZso37iAZn5Ppt7hI",
    authDomain: "refacciones-hyundai.firebaseapp.com",
    projectId: "refacciones-hyundai",
    storageBucket: "refacciones-hyundai.firebasestorage.app",
    messagingSenderId: "866017744551",
    appId: "1:866017744551:web:32e03be4b8152f504aad82"
};

const appRefacciones = initializeApp(firebaseConfigRefacciones, "AppRefacciones");
const dbFirestore = getFirestore(appRefacciones);

const formatoMoneda = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

function escaparHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function normalizarVin(vin) {
    const limpio = String(vin || "").trim().toUpperCase();
    if (!limpio || limpio === "S/V" || limpio === "N/A" || limpio === "-") return "";
    return limpio;
}

function obtenerTimestampCotizacion(docData) {
    const ts = docData?.timestamp;
    if (!ts) return 0;
    if (typeof ts === "number") return ts;
    if (typeof ts.toMillis === "function") return ts.toMillis();
    if (typeof ts.seconds === "number") return ts.seconds * 1000;
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
}

function obtenerFechaLocalClave(fecha = new Date()) {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, "0");
    const d = String(fecha.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function normalizarFechaStrAClave(fechaStr) {
    const raw = String(fechaStr || "").trim();
    if (!raw) return "";
    // Soporta YYYY-MM-DD (con o sin hora)
    const matchIso = raw.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (matchIso) {
        return `${matchIso[1]}-${matchIso[2].padStart(2, "0")}-${matchIso[3].padStart(2, "0")}`;
    }
    // Soporta DD/MM/YYYY (con o sin hora/coma)
    const matchDmy = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (matchDmy) {
        return `${matchDmy[3]}-${matchDmy[2].padStart(2, "0")}-${matchDmy[1].padStart(2, "0")}`;
    }
    return "";
}

function extraerFechaClaveCotizacion(docData) {
    if (!docData) return "";
    const ts = obtenerTimestampCotizacion(docData);
    if (ts > 0) return obtenerFechaLocalClave(new Date(ts));
    return normalizarFechaStrAClave(docData.fecha);
}

let promesaHtml2Pdf = null;
function cargarHtml2Pdf() {
    if (window.html2pdf) return Promise.resolve(window.html2pdf);
    if (promesaHtml2Pdf) return promesaHtml2Pdf;

    promesaHtml2Pdf = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
        script.onload = () => resolve(window.html2pdf);
        script.onerror = () => {
            promesaHtml2Pdf = null;
            reject(new Error("No se pudo cargar el generador de PDF."));
        };
        document.head.appendChild(script);
    });
    return promesaHtml2Pdf;
}
// #endregion

// #region 2. ESTILOS E INTERFAZ DEL MODAL DE PRESUPUESTO (FORMATO A4)

// #region 2.1 ESTILOS CSS DEL MODAL Y HOJA A4
const estilosModal = `
    <style>
        .modal-presupuesto-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.78); z-index: 10000; align-items: center; justify-content: center; }
        .modal-presupuesto-wrapper { background: #e0e0e0; padding: 20px; border-radius: 8px; position: relative; max-height: 95vh; overflow-y: auto; box-shadow: 0 10px 40px rgba(0,0,0,0.5); }

        .pres-controles { display: flex; justify-content: flex-end; gap: 10px; margin-bottom: 15px; }
        .btn-accion-pres { border: none; padding: 10px 20px; font-weight: bold; cursor: pointer; border-radius: 5px; font-family: 'Poppins', sans-serif; font-size: 0.9rem; transition: 0.2s; }
        .btn-cerrar { background: #ff4757; color: white; }
        .btn-cerrar:hover { background: #ff6b81; }
        .btn-descargar { background: #002b5e; color: white; }
        .btn-descargar:hover { background: #004aad; }

        .hoja-impresion { background: #fff; width: 210mm; min-height: 250mm; padding: 20mm; font-family: Arial, Helvetica, sans-serif; color: #333; box-sizing: border-box; position: relative; }

        .hoja-header { display: flex; justify-content: space-between; margin-bottom: 30px; }
        .h-izq h1 { color: #002b5e; margin: 0; font-size: 28pt; font-weight: normal; }
        .h-izq p { color: #666; margin: 5px 0 0 0; font-size: 11pt; text-transform: uppercase; }
        .h-der { text-align: left; margin-top: 10px; }
        .h-der p { margin: 5px 0; font-size: 11pt; color: #333; }

        .hoja-vehiculo { display: flex; justify-content: space-between; margin-bottom: 30px; }
        .v-izq p, .v-der p { margin: 5px 0; font-size: 12pt; }

        .hoja-tabla { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
        .hoja-tabla th { background-color: #002b5e; color: #fff; text-align: left; padding: 8px 10px; font-size: 10pt; font-weight: bold; }
        .hoja-tabla td { padding: 8px 10px; border-bottom: 1px solid #f0f0f0; font-size: 10pt; color: #444; }
        .hoja-tabla tr:nth-child(even) { background-color: #fafafa; }
        .text-right { text-align: right !important; }
        .text-center { text-align: center !important; }

        .hoja-totales { width: 250px; margin-left: auto; font-size: 12pt; margin-bottom: 40px; }
        .hoja-totales div { display: flex; justify-content: space-between; padding: 5px 0; }
        .total-final { color: #002b5e; font-size: 14pt; margin-top: 10px; padding-top: 10px; border-top: 1px solid #ddd; }

        .hoja-terminos { font-size: 8pt; color: #555; line-height: 1.4; border-top: 1px solid #002b5e; padding-top: 10px; margin-top: auto; }
        .hoja-terminos p { margin: 2px 0; }
    </style>
`;
document.head.insertAdjacentHTML("beforeend", estilosModal);
// #endregion

// #region 2.2 ESTRUCTURA HTML DEL MODAL
const modalHTML = `
    <div id="modalVistaPresupuesto" class="modal-presupuesto-overlay">
        <div class="modal-presupuesto-wrapper">
            <div class="pres-controles">
                <button class="btn-accion-pres btn-descargar" onclick="window.descargarPDF()">📥 Descargar PDF</button>
                <button class="btn-accion-pres btn-cerrar" onclick="document.getElementById('modalVistaPresupuesto').style.display='none'">✖ Cerrar</button>
            </div>

            <div id="documentoImprimir" class="hoja-impresion">
                <div class="hoja-header">
                    <div class="h-izq">
                        <h1>HYUNDAI COATZACOALCOS</h1>
                        <p>CRUFER 2000 S. DE R.L. DE C.V.</p>
                    </div>
                    <div class="h-der">
                        <p>Folio: <span id="p-folio"></span></p>
                        <p>Fecha: <span id="p-fecha"></span></p>
                    </div>
                </div>

                <div class="hoja-vehiculo">
                    <div class="v-izq">
                        <p>VIN: <span id="p-vin"></span></p>
                        <p>Modelo: <span id="p-modelo" style="text-transform:uppercase;"></span></p>
                    </div>
                    <div class="v-der">
                        <p>Tipo: <span id="p-tipo"></span></p>
                    </div>
                </div>

                <table class="hoja-tabla">
                    <thead>
                        <tr>
                            <th class="text-center">Cant.</th>
                            <th>No. Parte</th>
                            <th>Descripción</th>
                            <th class="text-center">Disp.</th>
                            <th class="text-right">P. Unitario</th>
                            <th class="text-right">Importe</th>
                        </tr>
                    </thead>
                    <tbody id="p-tbody"></tbody>
                </table>

                <div class="hoja-totales">
                    <div><span>Subtotal:</span> <span id="p-sub" class="text-right"></span></div>
                    <div><span>IVA (16%):</span> <span id="p-iva" class="text-right"></span></div>
                    <div class="total-final"><span>Total:</span> <span id="p-total" class="text-right"></span></div>
                </div>

                <div class="hoja-terminos">
                    <p style="font-weight:bold; color:#002b5e;">TÉRMINOS Y CONDICIONES IMPORTANTES:</p>
                    <p>1. No se aceptan cambios ni devoluciones una vez entregadas las refacciones.</p>
                    <p>2. Las piezas eléctricas no tienen garantía.</p>
                    <p>3. Precios expresados en Moneda Nacional (MXN) con I.V.A. incluido.</p>
                    <p>4. Precios y existencias sujetos a cambio sin previo aviso. Vigencia de 5 días hábiles.</p>
                    <p>5. La disponibilidad mostrada es de carácter informativo y está sujeta a venta previa.</p>
                    <p>6. Tiempos de entrega en Backorder sujetos a logística del fabricante.</p>
                    <p>7. Para todos los pedidos se requiere un anticipo del 100% del valor de la pieza.</p>
                    <p>8. Una vez pagada la refacción o el anticipo, no se aceptan cancelaciones del pedido.</p>
                </div>
            </div>
        </div>
    </div>
`;
document.body.insertAdjacentHTML("beforeend", modalHTML);
// #endregion

// #endregion

// #region 3. CACHÉ EN VIVO DE COTIZACIONES POR VIN (SOLO DEL DÍA / VISITA ACTUAL)
const mapaCotizacionesPorVin = new Map();
const suscriptoresCotizaciones = new Set();
let cacheCotizacionesRecientes = [];
let snapshotInicialCargado = false;

function guardarCotizacionEnMapa(docData) {
    const vinNorm = normalizarVin(docData?.vin);
    if (!vinNorm) return false;
    const prev = mapaCotizacionesPorVin.get(vinNorm);
    const tsNuevo = obtenerTimestampCotizacion(docData);
    const tsPrev = prev ? obtenerTimestampCotizacion(prev) : -1;
    if (!prev || tsNuevo >= tsPrev) {
        mapaCotizacionesPorVin.set(vinNorm, docData);
        return true;
    }
    return false;
}

function notificarSuscriptoresCotizaciones() {
    suscriptoresCotizaciones.forEach(fn => {
        try { fn(); } catch (err) { console.error("Error notificando cotizaciones:", err); }
    });
}

// Escucha en tiempo real las últimas 300 cotizaciones para encender el ícono al instante
const qRecientes = query(collection(dbFirestore, "cotizaciones"), orderBy("timestamp", "desc"), limit(300));
onSnapshot(qRecientes, (snap) => {
    mapaCotizacionesPorVin.clear();
    const lista = [];
    snap.docs.forEach(d => {
        const data = d.data();
        lista.push(data);
        guardarCotizacionEnMapa(data);
    });
    cacheCotizacionesRecientes = lista;
    snapshotInicialCargado = true;
    notificarSuscriptoresCotizaciones();
}, (error) => {
    console.error("Error en escucha de cotizaciones:", error);
});

/**
 * Verifica si un VIN tiene cotización vigente del día (evita jalar presupuestos de hace semanas/meses).
 * - Por defecto (Prepiking / Compañero): exige que la cotización sea de HOY o exactamente de la fecha de la cita.
 * - En modo visita (Sleeping Over): acepta cotizaciones creadas desde la fecha de ingreso hasta HOY (nunca anteriores).
 * - En modo histórico (Ventas Perdidas): acepta cotizaciones hechas el día de la cita o dentro de los 5 días posteriores.
 */
window.tieneCotizacionVin = function (vin, fechaCita = "", modo = "dia") {
    const vinNorm = normalizarVin(vin);
    if (!vinNorm) return false;
    const cot = mapaCotizacionesPorVin.get(vinNorm);
    if (!cot) return false;

    const claveCot = extraerFechaClaveCotizacion(cot);
    if (!claveCot) return false;

    const claveHoy = obtenerFechaLocalClave();
    const claveCita = normalizarFechaStrAClave(fechaCita);

    if (modo === "sleeping") {
        if (claveCot === claveHoy) return true;
        return Boolean(claveCita && claveCot >= claveCita && claveCot <= claveHoy);
    }

    if (modo === "historial") {
        if (!claveCita) return claveCot === claveHoy;
        if (claveCot === claveCita) return true;
        const msCita = Date.parse(claveCita + "T00:00:00");
        const msCot = Date.parse(claveCot + "T00:00:00");
        return msCot >= msCita && (msCot - msCita) <= 5 * 86400000;
    }

    // Modo estricto "dia" (Prepiking / Compañero): solo presupuestos del día de hoy o del día de la cita
    return claveCot === claveHoy || (Boolean(claveCita) && claveCot === claveCita);
};

window.obtenerCotizacionPorVin = function (vin, fechaCita = "", modo = "dia") {
    if (!window.tieneCotizacionVin(vin, fechaCita, modo)) return null;
    const vinNorm = normalizarVin(vin);
    return vinNorm ? (mapaCotizacionesPorVin.get(vinNorm) || null) : null;
};

function claveVistasCotizacionesHoy() {
    return `lepa_cotizaciones_vistas_${obtenerFechaLocalClave()}`;
}

function registrarCotizacionVista(vinNorm) {
    if (!vinNorm) return;
    try {
        const k = claveVistasCotizacionesHoy();
        const prev = JSON.parse(localStorage.getItem(k) || "[]");
        if (!prev.includes(vinNorm)) {
            prev.push(vinNorm);
            localStorage.setItem(k, JSON.stringify(prev));
        }
    } catch { /* sin storage */ }
    window.dispatchEvent(new CustomEvent("lepa:cotizacion-vista", { detail: { vin: vinNorm } }));
}

window.fueCotizacionVistaHoy = function (vin) {
    const vinNorm = normalizarVin(vin);
    if (!vinNorm) return false;
    try {
        const arr = JSON.parse(localStorage.getItem(claveVistasCotizacionesHoy()) || "[]");
        return arr.includes(vinNorm);
    } catch {
        return false;
    }
};

window.obtenerMinutosEsperaCotizacion = function (vin, fechaCita = "", modo = "dia") {
    const cot = window.obtenerCotizacionPorVin(vin, fechaCita, modo);
    if (!cot) return 0;
    const ts = obtenerTimestampCotizacion(cot);
    if (!ts) return 0;
    return Math.max(0, Math.floor((Date.now() - ts) / 60000));
};

window.suscribirCotizacionesRefacciones = function (callback) {
    if (typeof callback !== "function") return () => {};
    suscriptoresCotizaciones.add(callback);
    if (snapshotInicialCargado) {
        try { callback(); } catch { /* noop */ }
    }
    return () => suscriptoresCotizaciones.delete(callback);
};

// Ya no se consultan cotizaciones viejas fuera del rango reciente para evitar falsos positivos de meses pasados
window.verificarVinsFaltantes = async function () { /* cubierto por el snapshot en vivo del día */ };

window.obtenerCotizacionesRefacciones = async function () {
    if (snapshotInicialCargado && cacheCotizacionesRecientes.length > 0) {
        return cacheCotizacionesRecientes;
    }
    try {
        const snap = await getDocs(qRecientes);
        cacheCotizacionesRecientes = snap.docs.map(d => {
            const data = d.data();
            guardarCotizacionEnMapa(data);
            return data;
        });
        snapshotInicialCargado = true;
        return cacheCotizacionesRecientes;
    } catch (error) {
        console.error("Error leyendo cotizaciones para gráficas:", error);
        return [];
    }
};
// #endregion

// #region 4. CONSULTA DE PRESUPUESTO POR VIN Y DESCARGA DE PDF

// #region 4.1 PINTADO Y BÚSQUEDA POR VIN EN FIRESTORE
function mostrarModalPresupuesto(data) {
    document.getElementById("p-folio").innerText = data.folio || "N/A";
    document.getElementById("p-fecha").innerText = data.fecha || "N/A";
    document.getElementById("p-vin").innerText = data.vin || "N/A";
    document.getElementById("p-modelo").innerText = data.modelo || "N/A";
    document.getElementById("p-tipo").innerText = data.tipoCotizacion || "MOSTRADOR";

    let tbodyHTML = "";
    if (Array.isArray(data.refacciones) && data.refacciones.length > 0) {
        tbodyHTML = data.refacciones.map(item => `
            <tr>
                <td class="text-center">${escaparHtml(item.cantidad || "-")}</td>
                <td>${escaparHtml(item.numeroParte || "-")}</td>
                <td>${escaparHtml(item.descripcion || "-")}</td>
                <td class="text-center">${escaparHtml(item.disponibilidad || "-")}</td>
                <td class="text-right">${formatoMoneda.format(item.precioUnitario || 0)}</td>
                <td class="text-right">${formatoMoneda.format(item.importe || 0)}</td>
            </tr>
        `).join("");
    } else {
        tbodyHTML = `<tr><td colspan="6" class="text-center">No hay refacciones detalladas</td></tr>`;
    }
    document.getElementById("p-tbody").innerHTML = tbodyHTML;

    document.getElementById("p-sub").innerText = formatoMoneda.format(data.totales?.subtotal || 0);
    document.getElementById("p-iva").innerText = formatoMoneda.format(data.totales?.iva || 0);
    document.getElementById("p-total").innerText = formatoMoneda.format(data.totales?.total || 0);

    document.getElementById("modalVistaPresupuesto").style.display = "flex";
}

window.abrirPresupuesto = async function (vin, btnElement) {
    const vinNorm = normalizarVin(vin);
    if (!vinNorm) {
        alert("⚠️ No hay un VIN válido registrado en esta fila.");
        return;
    }

    const enCache = mapaCotizacionesPorVin.get(vinNorm);
    if (enCache) {
        registrarCotizacionVista(vinNorm);
        mostrarModalPresupuesto(enCache);
        return;
    }

    const htmlOriginal = btnElement ? btnElement.innerHTML : "";
    if (btnElement) {
        btnElement.innerHTML = "⏳";
        btnElement.disabled = true;
    }

    try {
        const q = query(
            collection(dbFirestore, "cotizaciones"),
            where("vin", "==", vinNorm),
            orderBy("timestamp", "desc"),
            limit(1)
        );
        const querySnapshot = await getDocs(q);

        if (querySnapshot.empty) {
            alert("No se encontraron presupuestos digitales para el VIN: " + vinNorm);
            return;
        }

        const data = querySnapshot.docs[0].data();
        guardarCotizacionEnMapa(data);
        registrarCotizacionVista(vinNorm);
        mostrarModalPresupuesto(data);
    } catch (error) {
        console.error("Error en Firestore:", error);
        alert("⚠️ Hubo un error al conectar. Revisa tu internet.");
    } finally {
        if (btnElement) {
            btnElement.innerHTML = htmlOriginal;
            btnElement.disabled = false;
        }
    }
};
// #endregion

// #region 4.2 GENERACIÓN Y DESCARGA DE PDF
window.descargarPDF = async function () {
    const elemento = document.getElementById("documentoImprimir");
    const folioText = document.getElementById("p-folio").innerText;
    const btnDesc = document.querySelector(".btn-descargar");
    const textoOrig = btnDesc ? btnDesc.innerText : "";

    try {
        if (btnDesc) {
            btnDesc.innerText = "⏳ Preparando PDF...";
            btnDesc.disabled = true;
        }
        const html2pdfLib = await cargarHtml2Pdf();
        elemento.style.border = "none";

        const opciones = {
            margin: [0, 0, 0, 0],
            filename: `${folioText}.pdf`,
            image: { type: "jpeg", quality: 1 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: "#ffffff" },
            jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }
        };

        await html2pdfLib().set(opciones).from(elemento).save();
    } catch (err) {
        console.error("Error generando PDF:", err);
        alert("⚠️ No se pudo generar el PDF. Revisa tu conexión.");
    } finally {
        if (btnDesc) {
            btnDesc.innerText = textoOrig;
            btnDesc.disabled = false;
        }
    }
};
// #endregion

// #endregion
