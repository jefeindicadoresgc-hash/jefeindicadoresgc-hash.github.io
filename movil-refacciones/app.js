import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    collection,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
    getDatabase,
    ref,
    get,
    set,
    update,
    push
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

import {
    escapeHtml,
    normalizeText,
    todayISO,
    todayDMY,
    parseDMYInt,
    dmyToISO,
    createPeriodicPoller,
    fetchSharedExcelIfChanged
} from "../JS/shared/firebase_sync.js";
import {
    validarUsuarioOrdenesApp,
    extraerCamposOrden
} from "../JS/shared/ordenes_movil_core.js";
import { mountTeamTasksPanel, filterTasksForView } from "../JS/shared/team_tasks.js";
import { mountIdeaGaeseonPanel } from "../JS/shared/idea_gaeseon.js";

// =========================================================================
// FIREBASE APPS (MISMAS BASES DE DATOS QUE WEB REFACCIONES Y ÓRDENES)
// =========================================================================
const refaccionesConfig = {
    apiKey: "AIzaSyCcA4WzZolfHyfVE7YZso37iAZn5Ppt7hI",
    authDomain: "refacciones-hyundai.firebaseapp.com",
    projectId: "refacciones-hyundai",
    storageBucket: "refacciones-hyundai.firebasestorage.app",
    messagingSenderId: "866017744551",
    appId: "1:866017744551:web:32e03be4b8152f504aad82"
};
const corporativoConfig = {
    apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
    authDomain: "tablero-pruebas.firebaseapp.com",
    databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
    projectId: "tablero-pruebas",
    storageBucket: "tablero-pruebas.firebasestorage.app",
    messagingSenderId: "900913447132",
    appId: "1:900913447132:web:fd3b5cc73af4263d69b419"
};
const ordenesConfig = {
    apiKey: "AIzaSyCNnyVRFkdclX8SFTbilAmC05cXy63Me64",
    authDomain: "tablero-servicio-hyundai.firebaseapp.com",
    databaseURL: "https://tablero-servicio-hyundai-default-rtdb.firebaseio.com",
    projectId: "tablero-servicio-hyundai",
    storageBucket: "tablero-servicio-hyundai.firebasestorage.app",
    messagingSenderId: "455631253850",
    appId: "1:455631253850:web:f9385b23ebb6c333a14363"
};

const appRefacciones = getApps().find((a) => a.name === "MovilRefaccionesFS")
    || initializeApp(refaccionesConfig, "MovilRefaccionesFS");
const appCorporativo = getApps().find((a) => a.name === "MovilRefaccionesCorp")
    || initializeApp(corporativoConfig, "MovilRefaccionesCorp");
const appOrdenes = getApps().find((a) => a.name === "MovilRefaccionesOrd")
    || initializeApp(ordenesConfig, "MovilRefaccionesOrd");

const dbRefacciones = getFirestore(appRefacciones);
const dbCorporativo = getDatabase(appCorporativo);
const dbOrdenes = getDatabase(appOrdenes);
const rtdbApi = { ref, get, set, update, push };

// =========================================================================
// CONSTANTES Y CONFIGURACIÓN DE ALMACÉN
// =========================================================================
const SESSION_KEY = "movil_refacciones_session_v1";

const MAPA_ANIO_VIN = {
    A: 2010, B: 2011, C: 2012, D: 2013, E: 2014, F: 2015, G: 2016, H: 2017,
    J: 2018, K: 2019, L: 2020, M: 2021, N: 2022, P: 2023, R: 2024, S: 2025,
    T: 2026, V: 2027, W: 2028, X: 2029, Y: 2030,
    1: 2001, 2: 2002, 3: 2003, 4: 2004, 5: 2005, 6: 2006, 7: 2007, 8: 2008, 9: 2009
};

const REGLAS_PREFIJO_VIN = [
    { prefix: "9BH", modelo: "HB20" },
    { prefix: "MALC", modelo: "CRETA" },
    { prefix: "MALA", modelo: "I10" },
    { prefix: "MALB", modelo: "I10" },
    { prefix: "KMHD", modelo: "ELANTRA" },
    { prefix: "5NPD", modelo: "ELANTRA" },
    { prefix: "KMHJ", modelo: "TUCSON" },
    { prefix: "5NMJ", modelo: "TUCSON" },
    { prefix: "KMHS", modelo: "SANTA FE" },
    { prefix: "KM8R", modelo: "PALISADE" },
    { prefix: "KMHC", modelo: "ACCENT" },
    { prefix: "3KPC", modelo: "ACCENT" },
    { prefix: "KMHL", modelo: "SONATA" },
    { prefix: "KMHK", modelo: "KONA" },
    { prefix: "KMHR", modelo: "VENUE" },
    { prefix: "KMHY", modelo: "IONIQ" },
    { prefix: "KMJF", modelo: "STARIA" }
];

const ZONAS_ALMACEN = [
    {
        titulo: "Almacén Principal",
        anaqueles: [
            { key: "ACEITES1", label: "ACEITES 1" },
            { key: "ACEITES2", label: "ACEITES 2" },
            { key: "ADUANA", label: "ADUANA" },
            { key: "E1", label: "ANAQUEL E1" },
            { key: "E2", label: "ANAQUEL E2" },
            { key: "C1", label: "ANAQUEL C1" },
            { key: "C2", label: "ANAQUEL C2" },
            { key: "B1", label: "ANAQUEL B1" },
            { key: "B2", label: "ANAQUEL B2" },
            { key: "A1", label: "ANAQUEL A1" },
            { key: "A2", label: "ANAQUEL A2" },
            { key: "BATERIAS", label: "BATERÍAS" }
        ]
    },
    {
        titulo: "Bodega",
        anaqueles: [
            { key: "F", label: "ANAQUEL F" },
            { key: "G", label: "ANAQUEL G" },
            { key: "I", label: "ANAQUEL I" },
            { key: "H", label: "ANAQUEL H" },
            { key: "RACK", label: "RACK LLANTAS" }
        ]
    },
    {
        titulo: "Planta Alta",
        anaqueles: [
            { key: "METAL", label: "METÁLICAS" },
            { key: "FACIAS", label: "FACIAS" }
        ]
    }
];

const CONFIG_ZONAS = {
    C1:       { niveles: 7, secciones: 7 },
    C2:       { niveles: 7, secciones: 7 },
    ACEITES1: { niveles: 4, secciones: 6 },
    ACEITES2: { niveles: 4, secciones: 6 },
    ADUANA:   { niveles: 4, secciones: 6 },
    BATERIAS: { niveles: 3, secciones: 6 },
    METAL:    { niveles: 4, secciones: 7 },
    FACIAS:   { niveles: 4, secciones: 7 },
    RACK:     { niveles: 3, secciones: 7 }
};

const LINEAS_COMPRAS = ["MOBIS", "SEMI-SINTETICO", "SINTETICO", "WURTH", "LLANTAS", "ACCESORIOS"];

// =========================================================================
// ESTADO DE LA APP
// =========================================================================
const MAIN_TABS = ["cotizador", "layout", "prepiking", "tareas"];
let perfilActual = null;
let vistaActual = "cotizador";
let deferredInstallPrompt = null;
const expandedPrepFolios = new Set();
const expandedOrdIds = new Set();

function parseNivelSeccion(extraRaw) {
    const txt = String(extraRaw || "").trim();
    const mLvl = txt.match(/NIVEL\s*(\d+)/i) || txt.match(/\bN(\d+)\b/i);
    const nivel = mLvl ? Math.min(7, Math.max(1, parseInt(mLvl[1], 10))) : 0;
    const mSec = txt.match(/(S\d+(?:\s*-\s*S?\d+)?)/i);
    const seccion = mSec ? mSec[1].replace(/\s+/g, "").toUpperCase() : "";
    const mSecNum = seccion.match(/S(\d+)/i);
    const seccionNum = mSecNum ? parseInt(mSecNum[1], 10) : 99;
    const badgeCls = nivel >= 1 && nivel <= 7 ? `lvl-${nivel}` : "";
    const label = nivel
        ? `Nivel ${nivel}${seccion ? ` · ${seccion}` : ""}`
        : (txt || "Sin nivel");
    return { nivel, seccion, seccionNum, badgeCls, label };
}

// Inventario & Catálogo (decoupled from daily lock)
let inventarioList = [];
let inventarioMap = new Map();
let ubicacionesAlmacen = {};
let consumosDiaMap = new Map();
let catalogoMeta = { modelos: {} };
let catalogoPorModelo = new Map(); // mKey -> Map(cleanSerie -> item)
let cotizadorItems = [];
let cotFolioActual = "";

// Layout
let highlightedAnaquelKey = "";

// Prepiking & Órdenes
let citasCache = {};
let ideasKaizenCache = {};
let tareasCache = [];
let prepDia = "manana";
let prepEstado = "todos";

let excelData = [];
let excelToken = null;
let notasOrdenes = {};
let ordTab = "pedido";
let ordSearch = "";
let ordHist = { activo: false, fromISO: "", toISO: "" };

// Planta (solo consulta)
let plantaRows = [];

// Poller y sub-módulos
let poller = null;
let tareasCtrl = null;
let gaeseonCtrl = null;
let toastTimer = null;

// =========================================================================
// UTILIDADES
// =========================================================================
function cleanPartNumber(val) {
    return String(val || "").replace(/[^A-Z0-9]/ig, "").toUpperCase();
}

function parseDatosJson(raw) {
    if (!raw) return [];
    let data = raw;
    if (typeof data === "string") {
        try {
            data = JSON.parse(data);
        } catch {
            return [];
        }
    }
    if (Array.isArray(data)) return data.filter(Boolean);
    if (data && typeof data === "object") return Object.values(data).filter(Boolean);
    return [];
}

function formatMoney(amount) {
    const n = Number(amount);
    if (!Number.isFinite(n)) return "$0.00";
    const sign = n < 0 ? "-" : "";
    return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function normalizarModeloCarpeta(modeloRaw) {
    const txt = normalizeText(modeloRaw);
    if (!txt) return "GENERAL";
    if (/\bHB[\s-]?20/.test(txt)) return "HB20";
    if (/\bCRETA\b/.test(txt)) return "CRETA";
    if (/\b(?:GRAND[\s-]?)?I[\s-]?10\b/.test(txt)) return "I10";
    if (/\bELANTRA\b/.test(txt)) return "ELANTRA";
    if (/\bTUCSON\b/.test(txt)) return "TUCSON";
    if (/\bSANTA[\s-]?FE\b/.test(txt)) return "SANTAFE";
    if (/\bPALISADE\b/.test(txt)) return "PALISADE";
    if (/\bACCENT\b/.test(txt)) return "ACCENT";
    if (/\bSONATA\b/.test(txt)) return "SONATA";
    if (/\bVENUE\b/.test(txt)) return "VENUE";
    if (/\bKONA\b/.test(txt)) return "KONA";
    if (/\bIONIQ\b/.test(txt)) return "IONIQ";
    if (/\bSTARIA\b/.test(txt)) return "STARIA";
    const first = txt.split(/[^A-Z0-9]+/).find((t) => t.length >= 2 && !/^(19|20)\d{2}$/.test(t) && t !== "HYUNDAI");
    return first ? first.slice(0, 20) : "GENERAL";
}

function showToast(msg) {
    const el = document.getElementById("rToast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function horaAhora() {
    return new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
}

function fechaHoraStr() {
    return new Date().toLocaleString("es-MX", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function openSheet(title, sub, htmlContent) {
    document.getElementById("sheetTitle").textContent = title;
    document.getElementById("sheetSub").textContent = sub || "";
    const body = document.getElementById("sheetBody");
    body.innerHTML = htmlContent;
    document.getElementById("sheetBackdrop").classList.remove("oculto");
}

function closeSheet() {
    document.getElementById("sheetBackdrop")?.classList.add("oculto");
}

function getConfigZona(anaquelKey) {
    return CONFIG_ZONAS[anaquelKey] || { niveles: 5, secciones: 7 };
}

function getAnaquelLabel(key) {
    for (const z of ZONAS_ALMACEN) {
        const found = z.anaqueles.find((a) => a.key === key);
        if (found) return found.label;
    }
    return key;
}

function getSlotsNivel(anaquelKey, nivel) {
    const { secciones } = getConfigZona(anaquelKey);
    if (anaquelKey === "G" && nivel === 4) {
        const slots = [{ id: "S7", label: "S7", extra: "NIVEL 4 - S7", multi: false }];
        slots.push({ id: "S1-S6", label: "S1-S6", extra: "NIVEL 4 - S1-S6", multi: true });
        return slots;
    }
    const slots = [];
    for (let s = secciones; s >= 1; s--) {
        slots.push({ id: `S${s}`, label: `S${s}`, extra: `NIVEL ${nivel} - S${s}`, multi: false });
    }
    return slots;
}

function getPiezasEnSlot(anaquelKey, nivel, slot) {
    const res = [];
    for (const [cleanParte, info] of Object.entries(ubicacionesAlmacen)) {
        if (!info || info.anaquelKey !== anaquelKey) continue;
        if (info.extra === slot.extra) {
            res.push(cleanParte);
        } else if (slot.multi && /^NIVEL\s+4\s*-\s*S[1-6]$/i.test(String(info.extra || ""))) {
            res.push(cleanParte);
        }
    }
    return res;
}

// =========================================================================
// AUTENTICACIÓN (tablero-servicio-hyundai/usuarios)
// =========================================================================
async function autenticarClave(claveRaw) {
    const limpia = String(claveRaw || "").trim();
    if (!limpia) return { valid: false, reason: "Ingresa tu clave de acceso." };

    if (limpia === "2099") {
        return validarUsuarioOrdenesApp({
            claveReal: "2099",
            nombre: "Super Admin Refacciones",
            rol: "Refacciones",
            esSuperAdmin: true
        }, "refacciones");
    }

    const snap = await get(ref(dbOrdenes, "usuarios"));
    const usuarios = snap.val() || {};
    let encontrado = null;
    if (usuarios[limpia]) {
        encontrado = { claveReal: limpia, ...usuarios[limpia] };
    } else {
        const up = limpia.toUpperCase();
        for (const [k, v] of Object.entries(usuarios)) {
            if (String(k).trim().toUpperCase() === up && v) {
                encontrado = { claveReal: k, ...v };
                break;
            }
        }
    }

    const check = validarUsuarioOrdenesApp(encontrado, "refacciones");
    if (check.valid && encontrado?.claveReal && !check.perfil.isSuperAdmin) {
        update(ref(dbOrdenes, `usuarios/${encontrado.claveReal}`), {
            ultimo_acceso: new Date().toLocaleString("es-MX"),
            timestamp_acceso: Date.now()
        }).catch(() => {});
    }
    return check;
}

function abrirMenuSheet() {
    const userEl = document.getElementById("menuUserLabel");
    if (userEl) userEl.textContent = "Refacciones";
    document.getElementById("menuBackdrop")?.classList.remove("oculto");
    const chk = document.getElementById("checkbox");
    if (chk) chk.checked = true;
}

function cerrarMenuSheet() {
    document.getElementById("menuBackdrop")?.classList.add("oculto");
    const chk = document.getElementById("checkbox");
    if (chk) chk.checked = false;
}

function esModoStandalone() {
    return Boolean(
        (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches)
        || window.navigator?.standalone === true
    );
}

function actualizarVisibilidadBotonesInstalacion(ocultar = false) {
    const hide = ocultar || esModoStandalone();
    ["btnInstallApp", "btnInstallAppMenu"].forEach((id) => {
        document.getElementById(id)?.classList.toggle("oculto", hide);
    });
}

async function dispararInstalacionApp() {
    cerrarMenuSheet();
    if (deferredInstallPrompt) {
        try {
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            if (choice?.outcome === "accepted") {
                actualizarVisibilidadBotonesInstalacion(true);
            }
        } catch { /* noop */ }
        deferredInstallPrompt = null;
    } else {
        abrirGuiaInstalacionIOS();
    }
}

function abrirGuiaInstalacionIOS() {
    openSheet(
        "Instalar Refacciones",
        "Agrega la app a tu pantalla de inicio",
        `
            <div class="ios-install-steps">
                <div class="ios-step">
                    <span class="ios-step-num">1</span>
                    <div>Toca el botón <strong>Compartir</strong> en la barra inferior de Safari (o el menú <strong>⋮</strong> en Chrome).</div>
                </div>
                <div class="ios-step">
                    <span class="ios-step-num">2</span>
                    <div>Selecciona <strong>"Agregar a pantalla de inicio"</strong> o <strong>"Instalar aplicación"</strong>.</div>
                </div>
                <div class="ios-step">
                    <span class="ios-step-num">3</span>
                    <div>Toca <strong>Agregar</strong> para abrir Refacciones en pantalla completa como app nativa.</div>
                </div>
            </div>
        `
    );
}

function entrarApp(perfil) {
    perfilActual = perfil;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(perfil)); } catch { /* noop */ }
    const userEl = document.getElementById("menuUserLabel");
    if (userEl) userEl.textContent = "Refacciones";
    document.getElementById("authGate").classList.add("oculto");
    document.getElementById("appShell").classList.remove("oculto");
    iniciarAppOperativa();
}

function cerrarSesion() {
    cerrarMenuSheet();
    try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ }
    perfilActual = null;
    if (poller) { poller.stop(); poller = null; }
    if (tareasCtrl) { tareasCtrl.destroy(); tareasCtrl = null; }
    if (gaeseonCtrl) { gaeseonCtrl.destroy(); gaeseonCtrl = null; }
    tareasCache = [];
    document.getElementById("appShell").classList.add("oculto");
    document.getElementById("authGate").classList.remove("oculto");
    const inp = document.getElementById("authKeyInput");
    if (inp) { inp.value = ""; inp.focus(); }
    const errEl = document.getElementById("authError");
    if (errEl) errEl.textContent = "";
}

// =========================================================================
// CARGA DE DATOS R2 (SIN BLOQUEO DIARIO, SIN SOBRECARGA)
// =========================================================================
async function cargarCatalogoBaseFirestore() {
    try {
        const [ubiSnap, metaSnap, catMetaSnap] = await Promise.all([
            getDoc(doc(dbRefacciones, "configuracion", "ubicaciones_almacen")),
            getDoc(doc(dbRefacciones, "configuracion", "inventario_meta")),
            getDoc(doc(dbRefacciones, "configuracion", "catalogo_cotizadas_meta"))
        ]);

        if (ubiSnap.exists()) {
            const rawUbi = ubiSnap.data()?.datos || {};
            const norm = {};
            for (const [k, v] of Object.entries(rawUbi)) {
                const clean = cleanPartNumber(k);
                if (clean && v) norm[clean] = v;
            }
            ubicacionesAlmacen = norm;
        }

        if (catMetaSnap.exists()) {
            catalogoMeta = catMetaSnap.data() || { modelos: {} };
        }

        if (metaSnap.exists()) {
            const numPartes = Number(metaSnap.data()?.partes) || 0;
            const proms = [];
            for (let i = 0; i < numPartes; i++) {
                proms.push(getDoc(doc(dbRefacciones, "configuracion", `inventario_parte_${i}`)));
            }
            const snaps = await Promise.all(proms);
            const lista = [];
            const mapa = new Map();
            snaps.forEach((s) => {
                if (s.exists() && Array.isArray(s.data()?.lista)) {
                    s.data().lista.forEach((p) => {
                        const clean = cleanPartNumber(p.serie);
                        const item = {
                            ...p,
                            cleanSerie: clean,
                            searchKey: `${p.serie || ""} ${p.descripcion || ""}`.toUpperCase()
                        };
                        lista.push(item);
                        if (clean && !mapa.has(clean)) mapa.set(clean, item);
                    });
                }
            });
            inventarioList = lista;
            inventarioMap = mapa;
        }

        const pill = document.getElementById("cotInvPill");
        if (pill) {
            pill.textContent = `${inventarioList.length.toLocaleString("es-MX")} pzs`;
            pill.className = "status-pill ok";
        }
        renderLayoutMobileMap();
    } catch (err) {
        console.warn("Error cargando catálogo Firestore:", err);
        const pill = document.getElementById("cotInvPill");
        if (pill) {
            pill.textContent = "Catálogo offline";
            pill.className = "status-pill warn";
        }
    }
}

async function asegurarModeloCatalogo(modeloRaw) {
    const mKey = normalizarModeloCarpeta(modeloRaw);
    if (catalogoPorModelo.has(mKey)) return catalogoPorModelo.get(mKey);
    if (!catalogoMeta?.modelos?.[mKey]) return null;
    try {
        const snap = await getDoc(doc(dbRefacciones, "configuracion", `catalogo_modelo_${mKey}`));
        const datos = snap.exists() ? (snap.data()?.datos || {}) : {};
        const subMap = new Map();
        for (const [k, rawVal] of Object.entries(datos)) {
            const clean = cleanPartNumber(k);
            if (!clean) continue;
            let parsed = null;
            if (typeof rawVal === "string") {
                try {
                    const arr = JSON.parse(rawVal);
                    parsed = {
                        cleanSerie: clean,
                        serie: String(arr[0] || clean).toUpperCase(),
                        descripcion: String(arr[1] || "").toUpperCase(),
                        precio: Number(arr[2]) || 0,
                        fecha: String(arr[3] || ""),
                        modeloLabel: mKey,
                        _fromCloudCatalog: true
                    };
                } catch { /* noop */ }
            } else if (rawVal && typeof rawVal === "object") {
                parsed = {
                    cleanSerie: clean,
                    serie: String(rawVal.serie || clean).toUpperCase(),
                    descripcion: String(rawVal.descripcion || "").toUpperCase(),
                    precio: Number(rawVal.precio) || 0,
                    fecha: String(rawVal.fecha || ""),
                    modeloLabel: mKey,
                    _fromCloudCatalog: true
                };
            }
            if (parsed) {
                parsed.searchKey = `${parsed.serie} ${parsed.descripcion}`.toUpperCase();
                subMap.set(clean, parsed);
            }
        }
        catalogoPorModelo.set(mKey, subMap);
        return subMap;
    } catch {
        return null;
    }
}

async function sincronizarDatosOperativos() {
    const hoyKey = todayISO();
    const [citasSnap, consumosSnap, notasSnap, ideasSnap, excelRes] = await Promise.all([
        get(ref(dbCorporativo, "citas_diarias")).catch(() => null),
        get(ref(dbCorporativo, `consumos_inventario_dia/${hoyKey}`)).catch(() => null),
        get(ref(dbOrdenes, "notas")).catch(() => null),
        get(ref(dbCorporativo, "ideas_gaeseon")).catch(() => null),
        fetchSharedExcelIfChanged(dbOrdenes, {
            metaPath: "excel_meta",
            dataPath: "excel_compartido",
            lastToken: excelToken,
            rtdbApi
        }).catch(() => ({ changed: false }))
    ]);

    if (citasSnap && citasSnap.exists()) {
        citasCache = citasSnap.val() || {};
    } else if (citasSnap) {
        citasCache = {};
    }

    if (ideasSnap && ideasSnap.exists()) {
        ideasKaizenCache = ideasSnap.val() || {};
    } else if (ideasSnap) {
        ideasKaizenCache = {};
    }

    if (consumosSnap && consumosSnap.exists()) {
        const raw = consumosSnap.val() || {};
        const mapa = new Map();
        Object.values(raw).forEach((item) => {
            if (!item || item.anulado) return;
            const clean = cleanPartNumber(item.cleanSerie || item.numeroParte);
            const cant = Math.max(0, Number(item.cantidad) || 0);
            if (!clean || cant <= 0) return;
            mapa.set(clean, (mapa.get(clean) || 0) + cant);
        });
        consumosDiaMap = mapa;
    } else if (consumosSnap) {
        consumosDiaMap = new Map();
    }

    if (notasSnap && notasSnap.exists()) {
        notasOrdenes = notasSnap.val() || {};
    } else if (notasSnap) {
        notasOrdenes = {};
    }

    if (excelRes?.changed && excelRes.data?.datos_json !== undefined) {
        excelToken = excelRes.token;
        excelData = parseDatosJson(excelRes.data.datos_json);
    }

    renderPrepiking();
    renderOrdenes();
    actualizarBadgesNav();
    if (vistaActual === "planta") {
        await cargarPlantaConsulta();
    }
}

// =========================================================================
// 1. COTIZADOR MÓVIL (SIN CANDADO NI BÚSQUEDA DE COTIZACIONES PASADAS POR VIN)
// =========================================================================
function generarFolioCotizador() {
    const d = new Date();
    const yy = String(d.getFullYear()).slice(-2);
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const rnd = Math.floor(1000 + Math.random() * 9000);
    cotFolioActual = `COT-${yy}${mm}${dd}-${rnd}`;
    const el = document.getElementById("cotFolioLbl");
    if (el) el.textContent = `Folio: ${cotFolioActual} · ${todayDMY(d)}`;
}

function getDisponibleReal(cleanSerie, baseDisp) {
    const consumido = consumosDiaMap.get(cleanSerie) || 0;
    return Math.max(0, (Number(baseDisp) || 0) - consumido);
}

function buscarPiezasRapido(queryRaw) {
    const terms = normalizeText(queryRaw).split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    const cleanTerms = terms.map((t) => cleanPartNumber(t));

    const results = [];
    const seen = new Set();

    const evalList = (iterable, fromCloud = false) => {
        if (!iterable) return;
        for (const p of iterable) {
            const clean = p.cleanSerie || cleanPartNumber(p.serie);
            if (clean && seen.has(clean)) continue;
            const hay = normalizeText(`${p.serie || ""} ${p.descripcion || ""}`);
            const ok = terms.every((t, i) => hay.includes(t) || (cleanTerms[i] && clean && clean.includes(cleanTerms[i])));
            if (ok) {
                if (clean) seen.add(clean);
                results.push({ ...p, cleanSerie: clean, _fromCloudCatalog: fromCloud });
                if (results.length >= 15) break;
            }
        }
    };

    evalList(inventarioList, false);
    const mKey = normalizarModeloCarpeta(document.getElementById("cotModelo")?.value || "");
    if (results.length < 15 && catalogoPorModelo.has(mKey)) {
        evalList(catalogoPorModelo.get(mKey).values(), true);
    }
    return results;
}

function agregarPartidaCotizador(pieza = null) {
    const clean = pieza ? (pieza.cleanSerie || cleanPartNumber(pieza.serie)) : "";
    if (clean) {
        const existing = cotizadorItems.find((it) => cleanPartNumber(it.numeroParte) === clean);
        if (existing) {
            existing.cantidad += 1;
            renderCotizadorItems();
            showToast(`${existing.numeroParte}: cantidad ${existing.cantidad}`);
            return;
        }
    }

    const ubi = clean && ubicacionesAlmacen[clean]?.ubicacionStr ? ubicacionesAlmacen[clean].ubicacionStr : "N/A";
    const dispReal = pieza && !pieza._fromCloudCatalog ? getDisponibleReal(clean, pieza.disponible) : 0;
    const dispVal = dispReal > 0 ? String(dispReal) : (pieza ? "PDC" : "PDC");

    cotizadorItems.push({
        cantidad: 1,
        numeroParte: pieza ? String(pieza.serie || "").toUpperCase() : "",
        descripcion: pieza ? String(pieza.descripcion || "").toUpperCase() : "",
        ubicacion: ubi,
        disponibilidad: dispVal,
        precioUnitario: pieza ? (Number(pieza.precio) || 0) : 0
    });
    renderCotizadorItems();
}

function renderCotizadorItems() {
    const listEl = document.getElementById("cotItemsList");
    const countEl = document.getElementById("cotPartidasCount");
    if (!listEl) return;

    if (cotizadorItems.length === 0) {
        listEl.innerHTML = `<div class="empty-state">Agrega refacciones con el buscador o con "+ Manual".</div>`;
        if (countEl) countEl.textContent = "0 piezas";
        actualizarTotalesCotizador();
        return;
    }

    if (countEl) countEl.textContent = `${cotizadorItems.length} ${cotizadorItems.length === 1 ? "partida" : "partidas"}`;

    listEl.innerHTML = cotizadorItems.map((it, idx) => {
        const imp = (Number(it.cantidad) || 0) * (Number(it.precioUnitario) || 0);
        const dispNum = parseInt(it.disponibilidad, 10);
        const dispClass = !Number.isNaN(dispNum) && dispNum > 0 ? "ok" : "warn";
        return `
            <div class="cot-item-card" data-cot-idx="${idx}">
                <div class="cot-item-row-part">
                    <div class="cot-item-part-wrap">
                        <label class="field-lbl">No. de Parte</label>
                        <input type="text" class="r-input" value="${escapeHtml(it.numeroParte)}" placeholder="NO. PARTE" style="text-transform:uppercase; font-weight:700;" data-cot-field="numeroParte" data-idx="${idx}">
                    </div>
                    <button type="button" class="cot-item-del-btn" data-cot-del="${idx}">Quitar</button>
                </div>

                <div>
                    <label class="field-lbl">Descripción</label>
                    <input type="text" class="r-input" value="${escapeHtml(it.descripcion)}" placeholder="DESCRIPCIÓN DE LA REFACCIÓN" style="text-transform:uppercase;" data-cot-field="descripcion" data-idx="${idx}">
                </div>

                <div class="cot-item-qty-price">
                    <div>
                        <label class="field-lbl">Cantidad</label>
                        <input type="number" class="r-input" min="1" inputmode="numeric" value="${escapeHtml(it.cantidad)}" data-cot-field="cantidad" data-idx="${idx}" aria-label="Cantidad">
                    </div>
                    <div>
                        <label class="field-lbl">Precio Unitario</label>
                        <input type="number" class="r-input" min="0" step="0.01" inputmode="decimal" value="${escapeHtml(it.precioUnitario)}" placeholder="0.00" style="text-align:right;" data-cot-field="precioUnitario" data-idx="${idx}">
                    </div>
                </div>

                <div class="cot-item-footer">
                    <div class="cot-item-meta-row">
                        <span class="cot-item-ubi">📍 ${escapeHtml(it.ubicacion || "Sin ubicación")}</span>
                        <span class="status-pill ${dispClass}">Disp: ${escapeHtml(it.disponibilidad)}</span>
                    </div>
                    <div class="cot-item-disp-imp">
                        <select class="r-select cot-disp-select" data-cot-field="disponibilidad" data-idx="${idx}" aria-label="Disponibilidad">
                            ${!Number.isNaN(dispNum) && dispNum > 0 ? `<option value="${escapeHtml(it.disponibilidad)}" selected>${escapeHtml(it.disponibilidad)} pz</option>` : ""}
                            <option value="PDC" ${it.disponibilidad === "PDC" ? "selected" : ""}>PDC</option>
                            <option value="BO" ${it.disponibilidad === "BO" ? "selected" : ""}>BO</option>
                            <option value="0" ${it.disponibilidad === "0" ? "selected" : ""}>0</option>
                        </select>
                        <div class="cot-item-importe">Importe: ${formatMoney(imp)}</div>
                    </div>
                </div>
            </div>
        `;
    }).join("");

    actualizarTotalesCotizador();
}

function actualizarTotalesCotizador() {
    let subtotal = 0;
    cotizadorItems.forEach((it) => {
        subtotal += Math.max(0, Number(it.cantidad) || 0) * Math.max(0, Number(it.precioUnitario) || 0);
    });
    const iva = subtotal * 0.16;
    const total = subtotal + iva;
    document.getElementById("cotSubtotal").textContent = formatMoney(subtotal);
    document.getElementById("cotIva").textContent = formatMoney(iva);
    document.getElementById("cotTotal").textContent = formatMoney(total);
    return { subtotal, iva, total };
}

async function guardarCotizacionNube() {
    const validas = cotizadorItems.filter((it) => String(it.numeroParte || "").trim() || String(it.descripcion || "").trim());
    if (validas.length === 0) {
        showToast("Agrega al menos una refacción.");
        return;
    }

    const vin = String(document.getElementById("cotVin")?.value || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
    const modelo = String(document.getElementById("cotModelo")?.value || "").trim().toUpperCase();
    const anio = String(document.getElementById("cotAnio")?.value || "").trim();
    const tipo = document.getElementById("cotTipo")?.value || "MOSTRADOR";
    const { subtotal, iva, total } = actualizarTotalesCotizador();

    const refacciones = validas.map((it) => {
        const cant = Math.max(1, Number(it.cantidad) || 1);
        const pUnit = Math.max(0, Number(it.precioUnitario) || 0);
        return {
            cantidad: cant,
            numeroParte: String(it.numeroParte || "").trim().toUpperCase(),
            descripcion: String(it.descripcion || "").trim().toUpperCase(),
            disponibilidad: String(it.disponibilidad || "PDC"),
            precioUnitario: pUnit,
            importe: cant * pUnit
        };
    });

    try {
        await addDoc(collection(dbRefacciones, "cotizaciones"), {
            folio: cotFolioActual,
            fecha: todayDMY(),
            vin,
            modelo,
            anio,
            tipoCotizacion: tipo,
            refacciones,
            totales: { subtotal, iva, total },
            origen: "movil-refacciones",
            timestamp: serverTimestamp()
        });
        showToast(`Cotización ${cotFolioActual} guardada ✓`);
        limpiarCotizador();
    } catch (err) {
        console.error("Error guardando cotización móvil:", err);
        showToast("No se pudo guardar la cotización.");
    }
}

function enviarCotizacionWhatsApp() {
    const tel = String(document.getElementById("cotWa")?.value || "").replace(/\D/g, "");
    if (tel.length !== 10) {
        showToast("Ingresa un WhatsApp válido de 10 dígitos.");
        return;
    }
    const validas = cotizadorItems.filter((it) => String(it.numeroParte || "").trim() || String(it.descripcion || "").trim());
    if (validas.length === 0) {
        showToast("Agrega al menos una refacción.");
        return;
    }
    const modelo = String(document.getElementById("cotModelo")?.value || "").trim() || "tu vehículo";
    const { subtotal, total } = actualizarTotalesCotizador();
    const lista = validas.map((it) => `\n- ${it.cantidad}x ${it.numeroParte} ${it.descripcion} (${formatMoney(it.precioUnitario)})`).join("");
    const msg = `Hola, somos *Hyundai Coatzacoalcos*.\n\nResumen de cotización *(${cotFolioActual})* para ${modelo}:\n${lista}\n\nSubtotal: ${formatMoney(subtotal)}\nTotal: ${formatMoney(total)}`;
    window.open(`https://wa.me/52${tel}?text=${encodeURIComponent(msg)}`, "_blank", "noopener,noreferrer");
}

function limpiarCotizador() {
    document.getElementById("cotVin").value = "";
    document.getElementById("cotModelo").value = "";
    document.getElementById("cotAnio").value = "";
    document.getElementById("cotWa").value = "";
    document.getElementById("cotQuickSearch").value = "";
    document.getElementById("cotQuickResults").classList.add("oculto");
    cotizadorItems = [];
    generarFolioCotizador();
    renderCotizadorItems();
}

// =========================================================================
// 2. LAYOUT DEL ALMACÉN MÓVIL (BUSCAR + ILUMINAR + COLOCAR/ACTUALIZAR UBICACIÓN)
// =========================================================================
function renderLayoutMobileMap() {
    const container = document.getElementById("layoutMobileMap");
    if (!container) return;

    const counts = {};
    for (const info of Object.values(ubicacionesAlmacen)) {
        if (info?.anaquelKey) {
            counts[info.anaquelKey] = (counts[info.anaquelKey] || 0) + 1;
        }
    }

    container.innerHTML = ZONAS_ALMACEN.map((zona) => `
        <div>
            <div class="map-zone-title">${escapeHtml(zona.titulo)}</div>
            <div class="shelf-grid">
                ${zona.anaqueles.map((a) => `
                    <button type="button" class="shelf-btn ${highlightedAnaquelKey === a.key ? "highlight" : ""}" data-shelf-key="${escapeHtml(a.key)}">
                        <strong>${escapeHtml(a.label)}</strong>
                        <small>${counts[a.key] || 0} pzs</small>
                    </button>
                `).join("")}
            </div>
        </div>
    `).join("");
}

function buscarPiezaEnLayout() {
    const qRaw = String(document.getElementById("layoutSearchInput")?.value || "").trim().toUpperCase();
    const box = document.getElementById("layoutSearchResult");
    if (!qRaw || !box) return;

    const cleanQ = cleanPartNumber(qRaw);
    let foundClean = cleanQ && ubicacionesAlmacen[cleanQ] ? cleanQ : "";
    let foundInv = cleanQ ? inventarioMap.get(cleanQ) : null;

    if (!foundClean) {
        for (const p of inventarioList) {
            const hay = normalizeText(`${p.serie} ${p.descripcion}`);
            if (hay.includes(normalizeText(qRaw))) {
                foundInv = p;
                if (ubicacionesAlmacen[p.cleanSerie]) {
                    foundClean = p.cleanSerie;
                    break;
                }
            }
        }
    }

    const serieMostrar = foundInv?.serie || qRaw;
    const cleanTarget = foundClean || foundInv?.cleanSerie || cleanQ;
    const info = cleanTarget ? ubicacionesAlmacen[cleanTarget] : null;

    if (info) {
        highlightedAnaquelKey = info.anaquelKey || "";
        renderLayoutMobileMap();
        const anaquelLbl = getAnaquelLabel(info.anaquelKey);
        const lvl = parseNivelSeccion(info.extra || info.ubicacionStr);
        box.className = "layout-result-box";
        box.classList.remove("oculto");
        box.innerHTML = `
            <div class="layout-res-head">
                <div class="layout-res-code">${escapeHtml(serieMostrar)}</div>
                ${foundInv?.descripcion ? `<div class="layout-res-desc">${escapeHtml(foundInv.descripcion)}</div>` : ""}
            </div>
            <div class="layout-res-loc">
                <span class="anaquel-pill">${escapeHtml(anaquelLbl)}</span>
                <span class="lvl-badge ${lvl.badgeCls}">${escapeHtml(lvl.label)}</span>
            </div>
            <button type="button" class="btn-primary btn-sm" id="btnLayoutEditFound" data-parte="${escapeHtml(serieMostrar)}">Actualizar ubicación</button>
        `;
    } else {
        highlightedAnaquelKey = "";
        renderLayoutMobileMap();
        box.className = "layout-result-box not-found";
        box.classList.remove("oculto");
        box.innerHTML = `
            <div><strong>${escapeHtml(serieMostrar)}</strong> aún no tiene ubicación asignada.</div>
            <button type="button" class="btn-primary btn-sm" id="btnLayoutEditFound" data-parte="${escapeHtml(serieMostrar)}">Asignar ubicación ahora</button>
        `;
    }
}

function abrirSheetAsignarUbicacion(parteInicial = "", anaquelPre = "") {
    let partNumber = String(parteInicial || "").trim().toUpperCase();
    const cleanInit = cleanPartNumber(partNumber);
    const infoPrev = cleanInit ? ubicacionesAlmacen[cleanInit] : null;
    let selectedAnaquel = anaquelPre || infoPrev?.anaquelKey || "A1";
    let selectedExtra = infoPrev?.extra || "";

    const renderSheetContent = () => {
        const { niveles } = getConfigZona(selectedAnaquel);
        const cleanCurrent = cleanPartNumber(partNumber);
        let gridHtml = `<div class="micro-grid-mobile">`;
        for (let n = niveles; n >= 1; n--) {
            const slots = getSlotsNivel(selectedAnaquel, n);
            gridHtml += `<div class="micro-lvl-row"><span class="micro-lvl-lbl">N${n}</span>`;
            slots.forEach((slot) => {
                const ocupantes = getPiezasEnSlot(selectedAnaquel, n, slot);
                const esActual = cleanCurrent && ocupantes.includes(cleanCurrent);
                const otros = ocupantes.filter((p) => p !== cleanCurrent);
                const cls = [
                    "micro-cell",
                    slot.multi ? "multi" : (esActual ? "current" : (otros.length > 0 ? "occupied" : "")),
                    selectedExtra === slot.extra ? "selected" : ""
                ].filter(Boolean).join(" ");
                gridHtml += `<button type="button" class="${cls}" data-pick-extra="${escapeHtml(slot.extra)}" data-multi="${slot.multi ? "1" : "0"}" data-ocupante="${escapeHtml(otros[0] || "")}">${escapeHtml(slot.label)}</button>`;
            });
            gridHtml += `</div>`;
        }
        gridHtml += `</div>`;

        openSheet(
            "Colocar / Actualizar Ubicación",
            "Almacén Hyundai Coatzacoalcos",
            `
                <div>
                    <label class="field-lbl">1. Número de Parte</label>
                    <input type="text" id="sheetUbiParte" class="r-input" value="${escapeHtml(partNumber)}" placeholder="EJ. 26300-35505" style="text-transform:uppercase; font-weight:700;">
                </div>
                <div>
                    <label class="field-lbl">2. Anaquel o Zona</label>
                    <select id="sheetUbiAnaquel" class="r-select">
                        ${ZONAS_ALMACEN.flatMap((z) => z.anaqueles).map((a) => `
                            <option value="${escapeHtml(a.key)}" ${a.key === selectedAnaquel ? "selected" : ""}>${escapeHtml(a.label)}</option>
                        `).join("")}
                    </select>
                </div>
                <div>
                    <label class="field-lbl">3. Nivel y Sección (${escapeHtml(selectedExtra || "Toca una celda")})</label>
                    ${gridHtml}
                </div>
                <button type="button" class="btn-primary" id="btnSheetGuardarUbi" style="width:100%;">Guardar Ubicación en Almacén</button>
            `
        );

        const body = document.getElementById("sheetBody");
        body.querySelector("#sheetUbiParte")?.addEventListener("input", (e) => {
            partNumber = e.target.value.toUpperCase();
        });
        body.querySelector("#sheetUbiAnaquel")?.addEventListener("change", (e) => {
            selectedAnaquel = e.target.value;
            selectedExtra = "";
            renderSheetContent();
        });
        body.querySelectorAll("[data-pick-extra]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const isMulti = btn.dataset.multi === "1";
                const ocupante = btn.dataset.ocupante || "";
                if (!isMulti && ocupante) {
                    showToast(`Ocupado por ${ocupante}`);
                    return;
                }
                selectedExtra = btn.dataset.pickExtra;
                renderSheetContent();
            });
        });
        body.querySelector("#btnSheetGuardarUbi")?.addEventListener("click", async () => {
            const cleanP = cleanPartNumber(partNumber);
            if (!cleanP) {
                showToast("Ingresa un número de parte válido.");
                return;
            }
            if (!selectedExtra) {
                showToast("Selecciona un nivel y sección.");
                return;
            }
            const label = getAnaquelLabel(selectedAnaquel);
            const ubicacionStr = `${label} - ${selectedExtra}`;
            const fecha = todayDMY();
            const entry = { anaquelKey: selectedAnaquel, ubicacionStr, extra: selectedExtra, fecha };
            try {
                await setDoc(
                    doc(dbRefacciones, "configuracion", "ubicaciones_almacen"),
                    { datos: { [cleanP]: entry } },
                    { merge: true }
                );
                ubicacionesAlmacen[cleanP] = entry;
                highlightedAnaquelKey = selectedAnaquel;
                renderLayoutMobileMap();
                closeSheet();
                showToast(`Ubicación guardada: ${ubicacionStr}`);
            } catch (err) {
                console.error("Error guardando ubicación móvil:", err);
                showToast("Error al guardar ubicación.");
            }
        });
    };

    renderSheetContent();
}

function abrirSheetDetalleAnaquel(anaquelKey) {
    const label = getAnaquelLabel(anaquelKey);
    const piezas = Object.entries(ubicacionesAlmacen)
        .filter(([, info]) => info && info.anaquelKey === anaquelKey)
        .map(([clean, info]) => {
            const parsed = parseNivelSeccion(info.extra || info.ubicacionStr);
            return {
                clean,
                ...info,
                ...parsed,
                inv: inventarioMap.get(clean) || null
            };
        });

    const nivelesPresentes = Array.from(new Set(piezas.map((p) => p.nivel).filter((n) => n >= 1 && n <= 7)))
        .sort((a, b) => b - a);
    let filtroNivel = "ALL";

    const renderRackSheet = () => {
        const filtradas = filtroNivel === "ALL"
            ? piezas
            : piezas.filter((p) => p.nivel === Number(filtroNivel));

        const gruposMap = new Map();
        filtradas.forEach((p) => {
            const gKey = p.nivel || 0;
            if (!gruposMap.has(gKey)) gruposMap.set(gKey, []);
            gruposMap.get(gKey).push(p);
        });

        const nivelesOrden = Array.from(gruposMap.keys()).sort((a, b) => {
            if (a === 0) return 1;
            if (b === 0) return -1;
            return b - a;
        });

        const chipsHtml = nivelesPresentes.length > 0
            ? `<div class="lvl-filter-strip" id="rackLevelChips">
                <button type="button" class="lvl-chip ${filtroNivel === "ALL" ? "activa" : ""}" data-lvl-filter="ALL">Todos (${piezas.length})</button>
                ${nivelesPresentes.map((n) => {
                    const cnt = piezas.filter((p) => p.nivel === n).length;
                    return `<button type="button" class="lvl-chip lvl-${n} ${String(filtroNivel) === String(n) ? "activa" : ""}" data-lvl-filter="${n}">N${n} (${cnt})</button>`;
                }).join("")}
            </div>`
            : "";

        const gruposHtml = nivelesOrden.length
            ? nivelesOrden.map((n) => {
                const items = gruposMap.get(n).slice().sort((a, b) =>
                    a.seccionNum - b.seccionNum
                    || String(a.seccion).localeCompare(String(b.seccion))
                    || String(a.inv?.serie || a.clean).localeCompare(String(b.inv?.serie || b.clean))
                );
                const tituloGrupo = n > 0
                    ? `Nivel ${n} · ${items.length} ${items.length === 1 ? "pieza" : "piezas"}`
                    : `Sin nivel · ${items.length} ${items.length === 1 ? "pieza" : "piezas"}`;
                const dotCls = n > 0 ? `lvl-${n}` : "";
                return `
                    <div class="lvl-group" data-lvl-group="${n}">
                        <div class="lvl-group-head">
                            <span class="lvl-group-title"><span class="lvl-dot ${dotCls}"></span>${escapeHtml(tituloGrupo)}</span>
                        </div>
                        ${items.map((p) => `
                            <div class="rack-item-card ${p.badgeCls}">
                                <div class="rack-item-main">
                                    <div class="rack-item-top">
                                        <span class="rack-item-code">${escapeHtml(p.inv?.serie || p.clean)}</span>
                                        <span class="lvl-badge ${p.badgeCls}">${escapeHtml(p.label)}</span>
                                    </div>
                                    <div class="rack-item-desc">${escapeHtml(p.inv?.descripcion || "Sin descripción")}</div>
                                </div>
                                <button type="button" class="btn-secondary btn-sm" data-reubicar="${escapeHtml(p.inv?.serie || p.clean)}">Mover</button>
                            </div>
                        `).join("")}
                    </div>
                `;
            }).join("")
            : `<div class="empty-state">No hay piezas asignadas en este nivel.</div>`;

        openSheet(
            label,
            `${piezas.length} ${piezas.length === 1 ? "pieza ubicada" : "piezas ubicadas"} aquí`,
            `
                <button type="button" class="btn-primary" id="btnSheetColocarAqui">+ Colocar pieza en ${escapeHtml(label)}</button>
                ${chipsHtml}
                <div class="stack-list">${gruposHtml}</div>
            `
        );

        const body = document.getElementById("sheetBody");
        body.querySelector("#btnSheetColocarAqui")?.addEventListener("click", () => {
            abrirSheetAsignarUbicacion("", anaquelKey);
        });
        body.querySelectorAll("[data-lvl-filter]").forEach((btn) => {
            btn.addEventListener("click", () => {
                filtroNivel = btn.dataset.lvlFilter;
                renderRackSheet();
            });
        });
        body.querySelectorAll("[data-reubicar]").forEach((btn) => {
            btn.addEventListener("click", () => {
                abrirSheetAsignarUbicacion(btn.dataset.reubicar, anaquelKey);
            });
        });
    };

    renderRackSheet();
}

// =========================================================================
// 3. PREPIKING DE CITAS (UN TOQUE: LISTAS / FALTANTE)
// =========================================================================
function obtenerAnioVehiculo(cita) {
    const directo = String(cita?.Anio || cita?.anio || cita?.Modelo || cita?.modelo_anio || "").trim();
    if (/^(19|20)\d{2}$/.test(directo)) return directo;
    const mVeh = String(cita?.Vehiculo || "").match(/\b((?:19|20)\d{2})\b/);
    if (mVeh) return mVeh[1];
    const vin = String(cita?.VIN || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (vin.length >= 10) {
        const anio = MAPA_ANIO_VIN[vin.charAt(9)];
        if (anio) return String(anio);
    }
    return "";
}

function getEstadoPrepiking(cita) {
    const rp = cita?.refacciones_prepiking;
    if (!rp || typeof rp !== "object") return "pendiente";
    if (rp.estatus === "rechazada" || rp.estado_entrega === "faltante") return "rechazada";
    if (rp.estatus === "confirmada" || rp.estado_entrega === "lista_apartada") return "confirmada";
    return "pendiente";
}

function renderPrepiking() {
    const listEl = document.getElementById("prepList");
    if (!listEl) return;

    const hoyInt = parseDMYInt(todayDMY());
    const todas = Object.values(citasCache || {}).filter((c) => c && c.Fecha && !c.oculto && c.asistio !== "No");

    const futuras = todas.filter((c) => parseDMYInt(c.Fecha) > hoyInt);
    const deHoy = todas.filter((c) => parseDMYInt(c.Fecha) === hoyInt);

    const btnMan = document.querySelector('[data-prep-dia="manana"]');
    const btnHoy = document.querySelector('[data-prep-dia="hoy"]');
    if (btnMan) {
        btnMan.textContent = `Próximo día (${futuras.length})`;
        btnMan.classList.toggle("activa", prepDia === "manana");
    }
    if (btnHoy) {
        btnHoy.textContent = `Hoy (${deHoy.length})`;
        btnHoy.classList.toggle("activa", prepDia === "hoy");
    }

    const base = prepDia === "manana" ? futuras : deHoy;

    const filtradas = base
        .filter((c) => prepEstado === "todos" || getEstadoPrepiking(c) === prepEstado)
        .sort((a, b) => parseDMYInt(a.Fecha) - parseDMYInt(b.Fecha) || String(a.Hora || "").localeCompare(String(b.Hora || "")));

    if (filtradas.length === 0) {
        listEl.innerHTML = `<div class="empty-state">No hay citas en este filtro.</div>`;
        return;
    }

    listEl.innerHTML = filtradas.map((c) => {
        const est = getEstadoPrepiking(c);
        const rp = c.refacciones_prepiking || {};
        const cardCls = est === "confirmada" ? "st-ok" : (est === "rechazada" ? "st-err" : "");
        const pillCls = est === "confirmada" ? "ok" : (est === "rechazada" ? "err" : "warn");
        const pillTxt = est === "confirmada"
            ? "Listas"
            : (est === "rechazada" ? "Faltante" : "Pendiente");
        const folioStr = String(c.Folio || "");
        const expanded = expandedPrepFolios.has(folioStr);
        const esLista = est === "confirmada";
        const vehCompleto = String(c.Vehiculo || "").trim() || "Vehículo sin especificar";
        const anioVeh = obtenerAnioVehiculo(c);
        const vinClean = String(c.VIN || "").trim().toUpperCase();
        const tieneVin = Boolean(vinClean && vinClean !== "S/V" && vinClean !== "N/D");

        return `
            <article class="op-card prep-card ${cardCls} ${expanded ? "is-expanded" : ""}" data-prep-folio="${escapeHtml(folioStr)}">
                <div class="prep-card-head" data-prep-toggle="${escapeHtml(folioStr)}">
                    <div class="prep-row-1">
                        <div>
                            <span class="prep-folio">Folio ${escapeHtml(folioStr)}</span>
                            ${c.Hora ? `<span class="prep-hora">· ${escapeHtml(c.Hora)}</span>` : ""}
                        </div>
                        <span class="status-pill ${pillCls}">${escapeHtml(pillTxt)}</span>
                    </div>
                    <div class="prep-veh-row">
                        <span class="prep-veh-name">${escapeHtml(vehCompleto)}</span>
                        ${anioVeh ? `<span class="prep-anio-pill">${escapeHtml(anioVeh)}</span>` : ""}
                    </div>
                    <div class="prep-serv-line">${escapeHtml(c.Servicio || "Servicio sin especificar")}</div>
                    <div class="prep-row-2">
                        <div class="prep-client-veh"><strong>${escapeHtml(c.Cliente || "Sin nombre")}</strong></div>
                        <button type="button" class="prep-toggle-btn" data-prep-toggle="${escapeHtml(folioStr)}" aria-expanded="${expanded ? "true" : "false"}">
                            <span>${expanded ? "Ocultar" : "Detalle"}</span>
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                        </button>
                    </div>
                </div>
                ${rp.faltante ? `<div class="prep-faltante-bar">Faltante: ${escapeHtml(rp.faltante)}</div>` : ""}
                <div class="prep-details">
                    <div><strong>Modelo / Año:</strong> ${escapeHtml(vehCompleto)}${anioVeh ? ` (${escapeHtml(anioVeh)})` : ""}</div>
                    <div><strong>Fecha:</strong> ${escapeHtml(c.Fecha || "—")} · <strong>Asesor:</strong> ${escapeHtml(c.Asesor || "—")}</div>
                    <div><strong>Placas:</strong> ${escapeHtml(c.Placas || "S/P")}</div>
                    <div class="prep-vin-row">
                        <strong>VIN:</strong>
                        ${tieneVin
                            ? `<button type="button" class="prep-vin-btn" data-copy-vin="${escapeHtml(vinClean)}" title="Toca para copiar VIN">${escapeHtml(vinClean)} · Copiar</button>`
                            : `<span>S/V</span>`}
                    </div>
                </div>
                <div class="op-tap-actions ${esLista ? "single-col" : ""}">
                    <button type="button" class="tap-btn tap-ok ${esLista ? "is-current" : ""}" data-prep-act="lista" data-folio="${escapeHtml(folioStr)}">Listas</button>
                    ${esLista ? "" : `<button type="button" class="tap-btn tap-err ${est === "rechazada" ? "is-current" : ""}" data-prep-act="faltante" data-folio="${escapeHtml(folioStr)}">Faltante</button>`}
                </div>
            </article>
        `;
    }).join("");
}

async function actualizarEstadoPrepiking(folio, accion) {
    const cita = citasCache[folio];
    if (!cita) return;

    const fechaStr = fechaHoraStr();

    if (accion === "lista") {
        const payload = {
            estatus: "confirmada",
            estado_entrega: "lista_apartada",
            faltante: "",
            ts: Date.now(),
            fechaStr
        };
        await update(ref(dbCorporativo, `citas_diarias/${folio}`), { refacciones_prepiking: payload });
        cita.refacciones_prepiking = payload;
        renderPrepiking();
        actualizarBadgesNav();
        showToast(`Folio ${folio}: Listas / Apartadas ✓`);
        return;
    }

    if (accion === "faltante") {
        openSheet(
            `Faltantes · Folio ${folio}`,
            `${cita.Cliente || ""} · ${cita.Vehiculo || ""}`,
            `
                <label class="field-lbl">¿Qué refacción(es) faltan o están por pedir?</label>
                <textarea id="sheetFaltanteTxt" class="r-textarea" rows="3" placeholder="Ej. Falta filtro de aire / balatas...">${escapeHtml(cita.refacciones_prepiking?.faltante || "")}</textarea>
                <button type="button" class="btn-danger-outline" id="btnConfirmarFaltante" style="width:100%;">Registrar Faltante y Alertar a Citas</button>
            `
        );
        document.getElementById("btnConfirmarFaltante")?.addEventListener("click", async () => {
            const faltante = String(document.getElementById("sheetFaltanteTxt")?.value || "").trim();
            if (!faltante) {
                showToast("Describe brevemente qué refacción falta.");
                return;
            }
            const payload = {
                estatus: "rechazada",
                estado_entrega: "faltante",
                faltante,
                ts: Date.now(),
                fechaStr
            };
            await update(ref(dbCorporativo, `citas_diarias/${folio}`), { refacciones_prepiking: payload });
            const msg = `REPROGRAMAR CITA (${cita.Fecha} ${cita.Hora || ""}) · Falta refacción: ${faltante}`;
            const baseLepa = {
                de: "refacciones:area",
                deNombre: "Refacciones (Móvil)",
                tipoAlerta: "rechazo_prepiking",
                folio: String(cita.Folio || ""),
                fechaCita: String(cita.Fecha || ""),
                horaCita: String(cita.Hora || ""),
                asesor: String(cita.Asesor || ""),
                vehiculo: String(cita.Vehiculo || ""),
                placas: String(cita.Placas || ""),
                vin: String(cita.VIN || ""),
                cliente: String(cita.Cliente || ""),
                servicio: String(cita.Servicio || ""),
                texto: msg,
                esRespuestaDe: "",
                estado: "pendiente",
                ts: Date.now(),
                hora: horaAhora(),
                atendidoTs: null,
                respuestaTexto: ""
            };
            await Promise.all([
                (() => {
                    const r = push(ref(dbCorporativo, "mensajes_lepa"));
                    return set(r, { ...baseLepa, id: r.key, para: "citas:control", paraNombre: "Control de Citas · CRM" });
                })(),
                (() => {
                    const r = push(ref(dbCorporativo, "mensajes_lepa"));
                    return set(r, { ...baseLepa, id: r.key, para: "admin:main", paraNombre: "Gerencia (Main)" });
                })()
            ]);
            cita.refacciones_prepiking = payload;
            closeSheet();
            renderPrepiking();
            actualizarBadgesNav();
            showToast(`Faltante registrado y enviado a Citas.`);
        });
        return;
    }
}

// =========================================================================
// 4. CONTROL DE ÓRDENES (FILTROS + UN TOQUE SECTION 4.4)
// =========================================================================
function esSeguimientoBO(comentario) {
    const n = normalizeText(comentario);
    return n === "BO" || n === "B.O." || n === "B.O" || n === "BACK ORDER" || n === "BACKORDER";
}

function getOrdenesExtraidas() {
    const rows = Array.isArray(excelData) ? excelData : parseDatosJson(excelData);
    if (!rows.length) return [];
    const out = [];
    rows.forEach((row) => {
        const orden = String(row?.Orden || row?.orden || "").trim().toUpperCase();
        if (!orden || orden.length <= 1) return;
        const nota = notasOrdenes[orden] || {};
        const ext = extraerCamposOrden(row, nota);
        ext.cargaGarantia = String(nota.carga_garantia || "").trim();
        ext.entregadaA = String(nota.entregada_a || "").trim();
        ext.detalleIncompleto = String(nota.detalle_incompleto || "").trim();
        ext.fechaCitaNota = String(nota.fecha_cita || "").trim();
        out.push(ext);
    });
    return out;
}

function esOrdenPedidoRegular(o) {
    return o.estatusPieza === "En Pedido" && !esSeguimientoBO(o.comentario);
}

function renderOrdenes() {
    const listEl = document.getElementById("ordList");
    if (!listEl) return;

    const todas = getOrdenesExtraidas().filter((o) => !o.esPorCancelar);

    const counts = {
        pedido: todas.filter(esOrdenPedidoRegular).length,
        incompletos: todas.filter((o) => o.letra === "A" && o.estatusPieza === "Llegó Incompleto").length,
        bo: todas.filter((o) => esSeguimientoBO(o.comentario)).length,
        garantias: todas.filter((o) => o.letra === "G" && o.cargaGarantia === "Pendiente de Cargar").length,
        entregadas: todas.filter((o) => o.estatusPieza === "Entregada").length,
        todas: todas.length
    };

    document.querySelectorAll("[data-ord-tab]").forEach((btn) => {
        const t = btn.dataset.ordTab;
        const labels = {
            pedido: `En Pedido (${counts.pedido})`,
            incompletos: `Incompletos A (${counts.incompletos})`,
            bo: `Back Order (${counts.bo})`,
            garantias: `Garantías (${counts.garantias})`,
            entregadas: `Entregadas (${counts.entregadas})`,
            todas: `Todas (${counts.todas})`
        };
        if (labels[t]) btn.textContent = labels[t];
        btn.classList.toggle("activa", t === ordTab);
    });

    const q = normalizeText(ordSearch);
    const fromInt = ordHist.activo && ordHist.fromISO ? parseDMYInt(ordHist.fromISO) : 0;
    const toInt = ordHist.activo && ordHist.toISO ? parseDMYInt(ordHist.toISO) : 0;

    const filtradas = todas
        .filter((o) => {
            if (ordTab === "pedido" && !esOrdenPedidoRegular(o)) return false;
            if (ordTab === "incompletos" && !(o.letra === "A" && o.estatusPieza === "Llegó Incompleto")) return false;
            if (ordTab === "bo" && !esSeguimientoBO(o.comentario)) return false;
            if (ordTab === "garantias" && !(o.letra === "G" && o.cargaGarantia === "Pendiente de Cargar")) return false;
            if (ordTab === "entregadas" && o.estatusPieza !== "Entregada") return false;

            if (fromInt || toInt) {
                const oInt = parseDMYInt(o.fechaPromesa || o.fechaCitaNota || o.fechaMod);
                if (!oInt) return false;
                if (fromInt && oInt < fromInt) return false;
                if (toInt && oInt > toInt) return false;
            }

            if (q) {
                const hay = normalizeText(`${o.orden} ${o.cliente} ${o.vehiculo} ${o.vin} ${o.asesor} ${o.comentario} ${o.observaciones}`);
                if (!hay.includes(q)) return false;
            }
            return true;
        })
        .sort((a, b) => (b.dias || 0) - (a.dias || 0));

    if (filtradas.length === 0) {
        listEl.innerHTML = `<div class="empty-state">No hay órdenes en esta sección o filtro.</div>`;
        return;
    }

    listEl.innerHTML = filtradas.slice(0, 120).map((o) => {
        const st = o.estatusPieza || "Sin estatus";
        const esBo = esSeguimientoBO(o.comentario);
        const cardCls = st === "Pieza Llegó" ? "st-ok" : (st === "Llegó Incompleto" || st === "En Pedido" || esBo ? "st-err" : (st === "Entregada" ? "st-info" : ""));
        const pillCls = st === "Pieza Llegó" ? "ok" : (st === "Entregada" ? "info" : (st === "Llegó Incompleto" || st === "En Pedido" || esBo ? "err" : "warn"));
        const pillTxt = esBo && st === "En Pedido" ? "Back Order" : st;
        const ordId = String(o.orden || "");
        const expanded = expandedOrdIds.has(ordId);

        return `
            <article class="op-card prep-card ord-card ${cardCls} ${expanded ? "is-expanded" : ""}" data-orden="${escapeHtml(ordId)}">
                <div class="prep-card-head" data-ord-toggle="${escapeHtml(ordId)}">
                    <div class="prep-row-1">
                        <div>
                            <span class="prep-folio">${escapeHtml(ordId)}</span>
                            <span class="prep-hora">· ${o.dias}d</span>
                        </div>
                        <span class="status-pill ${pillCls}">${escapeHtml(pillTxt)}</span>
                    </div>
                    <div class="prep-row-2">
                        <div class="prep-client-veh"><strong>${escapeHtml(o.cliente || "Sin nombre")}</strong>${o.vehiculo ? ` · ${escapeHtml(o.vehiculo)}` : ""}</div>
                        <button type="button" class="prep-toggle-btn" data-ord-toggle="${escapeHtml(ordId)}" aria-expanded="${expanded ? "true" : "false"}">
                            <span>${expanded ? "Ocultar" : "Detalle"}</span>
                            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                        </button>
                    </div>
                </div>
                ${o.detalleIncompleto ? `<div class="prep-faltante-bar">Faltante: ${escapeHtml(o.detalleIncompleto)}</div>` : ""}
                <div class="prep-details">
                    <div><strong>Asesor:</strong> ${escapeHtml(o.asesor || "—")}${o.fechaPromesa ? ` · <strong>Promesa:</strong> ${escapeHtml(o.fechaPromesa)}` : ""}</div>
                    <div><strong>Seguimiento:</strong> ${escapeHtml(o.comentario || "Sin seguimiento")}</div>
                    ${o.detalleIncompleto ? `<div><strong>Faltante:</strong> ${escapeHtml(o.detalleIncompleto)}</div>` : ""}
                    ${o.entregadaA ? `<div><strong>Entregada a:</strong> ${escapeHtml(o.entregadaA)}</div>` : ""}
                    <div><strong>VIN:</strong> ${escapeHtml(o.vin || "S/V")}</div>
                </div>
                <div class="op-tap-actions">
                    <button type="button" class="tap-btn tap-ok ${st === "Pieza Llegó" ? "is-current" : ""}" data-ord-act="lista" data-orden="${escapeHtml(ordId)}">Listas</button>
                    <button type="button" class="tap-btn tap-err ${st === "En Pedido" || st === "Llegó Incompleto" ? "is-current" : ""}" data-ord-act="faltante" data-orden="${escapeHtml(ordId)}">Faltante</button>
                    <button type="button" class="tap-btn tap-info ${st === "Entregada" ? "is-current" : ""}" data-ord-act="entregada" data-orden="${escapeHtml(ordId)}">Entregada</button>
                </div>
            </article>
        `;
    }).join("");
}

async function actualizarEstadoOrden(orden, accion) {
    const ord = String(orden || "").trim().toUpperCase();
    if (!ord) return;
    const letra = ord.charAt(0);
    const ahoraStr = fechaHoraStr();
    const actor = perfilActual?.nombre || "Refacciones";

    if (accion === "lista") {
        const updates = {
            [`notas/${ord}/estatus_pieza`]: "Pieza Llegó",
            [`notas/${ord}/fecha_llegada_pieza`]: ahoraStr,
            [`notas/${ord}/confirmado_por`]: actor,
            [`notas/${ord}/detalle_incompleto`]: null,
            [`notas/${ord}/fecha`]: ahoraStr,
            [`notas/${ord}/modificado_por`]: actor
        };
        if (letra === "G") {
            updates[`notas/${ord}/carga_garantia`] = "Pendiente de Cargar";
            updates[`notas/${ord}/fecha_pendiente_carga`] = ahoraStr;
        }
        await update(ref(dbOrdenes), updates);
        notasOrdenes[ord] = {
            ...(notasOrdenes[ord] || {}),
            estatus_pieza: "Pieza Llegó",
            fecha_llegada_pieza: ahoraStr,
            confirmado_por: actor,
            detalle_incompleto: "",
            fecha: ahoraStr,
            modificado_por: actor,
            ...(letra === "G" ? { carga_garantia: "Pendiente de Cargar" } : {})
        };
        renderOrdenes();
        actualizarBadgesNav();
        showToast(`${ord}: Listas / Apartadas ✓`);
        return;
    }

    if (accion === "faltante") {
        if (letra === "A") {
            openSheet(
                `Faltante Siniestro · ${ord}`,
                "Marcar como Llegó Incompleto",
                `
                    <label class="field-lbl">Pieza(s) faltantes</label>
                    <input type="text" id="sheetOrdFaltante" class="r-input" value="${escapeHtml(notasOrdenes[ord]?.detalle_incompleto || "")}" placeholder="Ej. Falta fascia delantera...">
                    <button type="button" class="btn-danger-outline" id="btnOrdConfirmarFalt" style="width:100%;">Guardar Llegó Incompleto</button>
                `
            );
            document.getElementById("btnOrdConfirmarFalt")?.addEventListener("click", async () => {
                const detalle = String(document.getElementById("sheetOrdFaltante")?.value || "").trim();
                const updates = {
                    [`notas/${ord}/estatus_pieza`]: "Llegó Incompleto",
                    [`notas/${ord}/detalle_incompleto`]: detalle,
                    [`notas/${ord}/fecha_incompleto`]: ahoraStr,
                    [`notas/${ord}/incompleto_por`]: actor,
                    [`notas/${ord}/fecha`]: ahoraStr,
                    [`notas/${ord}/modificado_por`]: actor
                };
                await update(ref(dbOrdenes), updates);
                notasOrdenes[ord] = { ...(notasOrdenes[ord] || {}), estatus_pieza: "Llegó Incompleto", detalle_incompleto: detalle, fecha: ahoraStr };
                closeSheet();
                renderOrdenes();
                actualizarBadgesNav();
                showToast(`${ord}: Llegó Incompleto`);
            });
        } else {
            const updates = {
                [`notas/${ord}/estatus_pieza`]: "En Pedido",
                [`notas/${ord}/fecha_pedido`]: ahoraStr,
                [`notas/${ord}/fecha`]: ahoraStr,
                [`notas/${ord}/modificado_por`]: actor
            };
            await update(ref(dbOrdenes), updates);
            notasOrdenes[ord] = { ...(notasOrdenes[ord] || {}), estatus_pieza: "En Pedido", fecha: ahoraStr };
            renderOrdenes();
            actualizarBadgesNav();
            showToast(`${ord}: En Pedido`);
        }
        return;
    }

    if (accion === "entregada") {
        openSheet(
            `Entregar Orden · ${ord}`,
            "Entrega a orden o mecánico",
            `
                <label class="field-lbl">Entregada a (Orden o Mecánico)</label>
                <input type="text" id="sheetOrdEntregaDest" class="r-input" value="${escapeHtml(notasOrdenes[ord]?.entregada_a || "")}" placeholder="Ej. Mecánico Jorge / Orden ${escapeHtml(ord)}">
                <button type="button" class="btn-primary" id="btnOrdConfirmarEnt" style="width:100%;">Confirmar Entrega</button>
            `
        );
        document.getElementById("btnOrdConfirmarEnt")?.addEventListener("click", async () => {
            const destino = String(document.getElementById("sheetOrdEntregaDest")?.value || "").trim() || `Orden ${ord}`;
            const updates = {
                [`notas/${ord}/estatus_pieza`]: "Entregada",
                [`notas/${ord}/entregada_a`]: destino,
                [`notas/${ord}/fecha_entrega_refacciones`]: ahoraStr,
                [`notas/${ord}/fecha`]: ahoraStr,
                [`notas/${ord}/modificado_por`]: actor
            };
            await update(ref(dbOrdenes), updates);
            notasOrdenes[ord] = { ...(notasOrdenes[ord] || {}), estatus_pieza: "Entregada", entregada_a: destino, fecha: ahoraStr };
            closeSheet();
            renderOrdenes();
            actualizarBadgesNav();
            showToast(`${ord}: Entregada a ${destino} ✓`);
        });
    }
}

function actualizarBadgesNav() {
    const hoyInt = parseDMYInt(todayDMY());
    const prepPend = Object.values(citasCache || {}).filter((c) =>
        c && c.Fecha && !c.oculto && c.asistio !== "No"
        && parseDMYInt(c.Fecha) >= hoyInt
        && getEstadoPrepiking(c) === "pendiente"
    ).length;

    const bPrep = document.getElementById("navBadgePrepiking");
    if (bPrep) {
        bPrep.textContent = prepPend > 99 ? "99+" : String(prepPend);
        bPrep.classList.toggle("oculto", prepPend <= 0);
    }

    const todasOrd = getOrdenesExtraidas().filter((o) => !o.esPorCancelar);
    const ordPend = todasOrd.filter((o) =>
        esOrdenPedidoRegular(o)
        || esSeguimientoBO(o.comentario)
        || (o.letra === "A" && o.estatusPieza === "Llegó Incompleto")
        || (o.letra === "G" && o.cargaGarantia === "Pendiente de Cargar")
    ).length;

    const setBadge = (id, count) => {
        const el = document.getElementById(id);
        if (!el) return;
        const n = Math.max(0, Number(count) || 0);
        el.textContent = n > 99 ? "99+" : String(n);
        el.classList.toggle("oculto", n <= 0);
    };

    const kaizenPend = Object.values(ideasKaizenCache || {}).filter((idea) => {
        if (!idea || typeof idea !== "object") return false;
        const est = String(idea.estado || "");
        if (est === "Implementada (validada)" || est === "Descartada / Pospuesta") return false;
        const esDeRefacciones = idea.autorRolId === "refacciones:area"
            || normalizeText(idea.autorArea || "").includes("REFACCION")
            || normalizeText(idea.areaAplica || "").includes("REFACCION");
        return esDeRefacciones;
    }).length;

    const vacPend = 0;
    const audPend = 0;
    const totalMenu = ordPend + kaizenPend + vacPend + audPend;

    const tareasPend = filterTasksForView(tareasCache, {
        rolId: "refacciones:area",
        isSupervisor: false,
        includeClosed: false
    }).filter((t) => t.estado === "pendiente" || t.estado === "en_proceso" || t.estado === "devuelta").length;

    setBadge("navBadgeTareas", tareasPend);
    setBadge("navBadgeOrdenes", ordPend);
    setBadge("navBadgeKaizen", kaizenPend);
    setBadge("navBadgeVacaciones", vacPend);
    setBadge("navBadgeAuditoria", audPend);
    setBadge("menuBtnBadgeTotal", totalMenu);
}

// =========================================================================
// 5. VENTAS Y COMPRAS (PLANTA) — SOLO CONSULTA (SIN TARJETAS NI EDICIÓN)
// =========================================================================
async function cargarPlantaConsulta() {
    const monthEl = document.getElementById("plantaMonthInput");
    if (monthEl && !monthEl.value) {
        const d = new Date();
        monthEl.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    const month = monthEl?.value || "";
    if (!/^\d{4}-\d{2}$/.test(month)) return;

    try {
        const snap = await get(ref(dbCorporativo, `respaldos/${month}`));
        const data = snap.exists() ? (snap.val() || {}) : {};
        const rows = [];

        if (data.ventas) {
            ["mostrador", "taller"].forEach((k) => {
                const v = data.ventas[k] || {};
                const obj = Number(v.obj) || 0;
                const ven = Number(v.venta) || 0;
                const cos = Number(v.costo) || 0;
                const alc = obj > 0 ? Math.round((ven / obj) * 100) : 0;
                rows.push({
                    cat: "VENTAS",
                    catLbl: "Ventas",
                    concepto: k === "mostrador" ? "Mostrador" : "Taller",
                    obj: formatMoney(obj),
                    real: formatMoney(ven),
                    res: `${formatMoney(ven - cos)} (${alc}%)`
                });
            });
        }
        if (data.compras) {
            LINEAS_COMPRAS.forEach((linea) => {
                const c = data.compras[linea];
                if (!c) return;
                const obj = Number(c.obj) || 0;
                const real = Number(c.real) || 0;
                const alc = obj > 0 ? Math.round((real / obj) * 100) : 0;
                rows.push({
                    cat: "COMPRAS",
                    catLbl: "Compras",
                    concepto: linea,
                    obj: formatMoney(obj),
                    real: formatMoney(real),
                    res: `${alc}%`
                });
            });
        }
        plantaRows = rows;
        renderPlantaTabla();
    } catch (err) {
        console.warn("Error cargando Ventas y Compras móvil:", err);
    }
}

function renderPlantaTabla() {
    const tbody = document.getElementById("plantaTbody");
    if (!tbody) return;
    const tipo = document.getElementById("plantaTipoSelect")?.value || "TODOS";
    const q = normalizeText(document.getElementById("plantaSearchInput")?.value || "");

    const filtradas = plantaRows.filter((r) => {
        if (tipo !== "TODOS" && r.cat !== tipo) return false;
        if (q && !normalizeText(`${r.catLbl} ${r.concepto}`).includes(q)) return false;
        return true;
    });

    if (filtradas.length === 0) {
        tbody.innerHTML = `<div class="empty-state">Sin registros para el periodo o filtro.</div>`;
        return;
    }

    tbody.innerHTML = filtradas.map((r) => {
        const isVentas = r.cat === "VENTAS";
        const pillCls = isVentas ? "ok" : "info";
        return `
            <article class="planta-card ${isVentas ? "is-ventas" : "is-compras"}">
                <div class="planta-card-top">
                    <div class="planta-card-title-wrap">
                        <span class="planta-card-concepto">${escapeHtml(r.concepto)}</span>
                        <span class="status-pill ${pillCls}">${escapeHtml(r.catLbl)}</span>
                    </div>
                    <span class="planta-card-res">${escapeHtml(r.res)}</span>
                </div>
                <div class="planta-card-grid">
                    <div class="planta-metric">
                        <span>Objetivo</span>
                        <strong>${escapeHtml(r.obj)}</strong>
                    </div>
                    <div class="planta-metric">
                        <span>Real</span>
                        <strong>${escapeHtml(r.real)}</strong>
                    </div>
                </div>
            </article>
        `;
    }).join("");
}

// =========================================================================
// NAVEGACIÓN, SWIPE HORIZONTAL Y CICLO DE VIDA
// =========================================================================
const VIEW_TITLES = {
    cotizador: "Cotizar",
    layout: "Almacén",
    prepiking: "Prepiking",
    tareas: "Tareas",
    ordenes: "Órdenes",
    kaizen: "Idea Gaeseon",
    planta: "Ventas y Compras",
    vacaciones: "Vacaciones y permisos",
    auditoria: "Auditoría"
};

function asegurarPanelTareas() {
    if (!tareasCtrl) {
        const root = document.getElementById("movilTareasRoot");
        if (root) {
            tareasCtrl = mountTeamTasksPanel(root, {
                db: dbCorporativo,
                rtdbApi,
                rolId: "refacciones:area",
                isSupervisor: false,
                hideRefreshBtn: true,
                hideHistory: true,
                allowPhotoEvidence: true,
                compactMobile: true,
                onTasksLoaded: (list) => {
                    tareasCache = Array.isArray(list) ? list : [];
                    actualizarBadgesNav();
                }
            });
        }
    }
}

function asegurarPanelKaizen() {
    if (!gaeseonCtrl) {
        const root = document.getElementById("movilGaeseonRoot");
        if (root) {
            gaeseonCtrl = mountIdeaGaeseonPanel(root, {
                db: dbCorporativo,
                rtdbApi,
                rolId: "refacciones:area",
                isGerencia: false,
                defaultArea: "Refacciones",
                submitOnly: true
            });
        }
    }
}

function cambiarVista(vista, slideDir = "") {
    if (!vista) return;
    const prevIdx = MAIN_TABS.indexOf(vistaActual);
    const nextIdx = MAIN_TABS.indexOf(vista);
    let animDir = slideDir;
    if (!animDir && prevIdx !== -1 && nextIdx !== -1 && prevIdx !== nextIdx) {
        animDir = nextIdx > prevIdx ? "right" : "left";
    }

    vistaActual = vista;
    cerrarMenuSheet();

    document.querySelectorAll(".r-view").forEach((el) => {
        el.classList.remove("activa", "slide-from-right", "slide-from-left");
    });

    const targetEl = document.getElementById(`view-${vista}`);
    if (targetEl) {
        targetEl.classList.add("activa");
        if (animDir === "right") targetEl.classList.add("slide-from-right");
        else if (animDir === "left") targetEl.classList.add("slide-from-left");
    }

    document.querySelectorAll(".r-nav .nav-item").forEach((btn) => {
        btn.classList.toggle("activa", btn.dataset.nav === vista);
    });
    document.querySelectorAll("[data-menu-nav]").forEach((btn) => {
        btn.classList.toggle("activa", btn.dataset.menuNav === vista);
    });

    const titleEl = document.getElementById("headerViewTitle");
    if (titleEl) titleEl.textContent = VIEW_TITLES[vista] || "Refacciones";

    if (vista === "tareas") {
        asegurarPanelTareas();
    } else if (vista === "kaizen") {
        asegurarPanelKaizen();
    } else if (vista === "planta") {
        cargarPlantaConsulta();
    }
}

function registrarSwipeTabs() {
    const mainEl = document.getElementById("rMainSwipe");
    if (!mainEl) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;

    mainEl.addEventListener("touchstart", (e) => {
        if (!e.touches || e.touches.length !== 1) return;
        if (!MAIN_TABS.includes(vistaActual)) return;
        const menuOpen = !document.getElementById("menuBackdrop")?.classList.contains("oculto");
        const sheetOpen = !document.getElementById("sheetBackdrop")?.classList.contains("oculto");
        if (menuOpen || sheetOpen) return;

        const target = e.target;
        if (target && target.closest && target.closest(".chip-strip, .lvl-filter-strip, .table-scroll, .micro-grid-mobile, input, textarea, select")) {
            tracking = false;
            return;
        }

        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
    }, { passive: true });

    mainEl.addEventListener("touchend", (e) => {
        if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;

        if (Math.abs(dx) < 58 || Math.abs(dx) <= Math.abs(dy) * 1.45) return;

        const curIdx = MAIN_TABS.indexOf(vistaActual);
        if (curIdx === -1) return;
        if (dx < 0 && curIdx < MAIN_TABS.length - 1) {
            cambiarVista(MAIN_TABS[curIdx + 1], "right");
        } else if (dx > 0 && curIdx > 0) {
            cambiarVista(MAIN_TABS[curIdx - 1], "left");
        }
    }, { passive: true });

    mainEl.addEventListener("touchcancel", () => { tracking = false; }, { passive: true });
}

function iniciarAppOperativa() {
    generarFolioCotizador();
    renderCotizadorItems();
    renderLayoutMobileMap();
    asegurarPanelTareas();

    cargarCatalogoBaseFirestore();

    if (poller) poller.stop();
    poller = createPeriodicPoller({
        intervalMs: 90000,
        onTick: sincronizarDatosOperativos,
        onStateChange: (st) => {
            const el = document.getElementById("headerSyncMeta");
            if (el) el.textContent = `Actualizado · ${st.lastUpdatedText}`;
        }
    });
    poller.start();
}

// =========================================================================
// EVENTOS DOM
// =========================================================================
function registrarEventosDOM() {
    // Auth submit
    document.getElementById("authForm")?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const errEl = document.getElementById("authError");
        const btn = document.getElementById("btnAuthSubmit");
        const keyVal = document.getElementById("authKeyInput")?.value || "";
        errEl.textContent = "";
        btn.disabled = true;
        try {
            const res = await autenticarClave(keyVal);
            if (!res.valid) {
                errEl.textContent = res.reason || "Clave no autorizada para Refacciones.";
                return;
            }
            entrarApp(res.perfil);
        } catch (err) {
            errEl.textContent = "Error de conexión al validar clave.";
        } finally {
            btn.disabled = false;
        }
    });

    // Instalación PWA (Android automático + guía iOS, sincronizada en Login y Menú)
    actualizarVisibilidadBotonesInstalacion();
    window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        actualizarVisibilidadBotonesInstalacion(false);
    });
    window.addEventListener("appinstalled", () => {
        deferredInstallPrompt = null;
        actualizarVisibilidadBotonesInstalacion(true);
        showToast("App instalada ✓");
    });
    document.getElementById("btnInstallApp")?.addEventListener("click", dispararInstalacionApp);
    document.getElementById("btnInstallAppMenu")?.addEventListener("click", dispararInstalacionApp);

    document.getElementById("btnLogout")?.addEventListener("click", cerrarSesion);
    document.getElementById("checkbox")?.addEventListener("change", (e) => {
        if (e.target.checked) abrirMenuSheet();
        else cerrarMenuSheet();
    });
    document.getElementById("btnCloseMenuSheet")?.addEventListener("click", cerrarMenuSheet);
    document.getElementById("menuBackdrop")?.addEventListener("click", (e) => {
        if (e.target.id === "menuBackdrop") cerrarMenuSheet();
    });
    document.querySelectorAll("[data-menu-nav]").forEach((btn) => {
        btn.addEventListener("click", () => cambiarVista(btn.dataset.menuNav));
    });

    document.getElementById("btnCloseSheet")?.addEventListener("click", closeSheet);
    document.getElementById("sheetBackdrop")?.addEventListener("click", (e) => {
        if (e.target.id === "sheetBackdrop") closeSheet();
    });

    document.getElementById("btnRefreshNow")?.addEventListener("click", async () => {
        const btn = document.getElementById("btnRefreshNow");
        if (btn) {
            btn.disabled = true;
            btn.classList.add("is-syncing");
        }
        try {
            await Promise.all([
                cargarCatalogoBaseFirestore(),
                poller ? poller.refreshNow({ force: true }) : sincronizarDatosOperativos()
            ]);
            if (tareasCtrl) await tareasCtrl.refresh();
            if (gaeseonCtrl && vistaActual === "kaizen") await gaeseonCtrl.refresh();
            if (vistaActual === "planta") await cargarPlantaConsulta();
            showToast("Datos actualizados ✓");
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.classList.remove("is-syncing");
            }
        }
    });

    // Navegación inferior (4 pestañas) + Swipe horizontal
    document.querySelectorAll(".r-nav .nav-item").forEach((btn) => {
        btn.addEventListener("click", () => cambiarVista(btn.dataset.nav));
    });
    registrarSwipeTabs();

    // Cotizador eventos
    document.getElementById("cotVin")?.addEventListener("input", (e) => {
        const vin = e.target.value.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 17);
        e.target.value = vin;
        if (vin.length >= 10) {
            const anio = MAPA_ANIO_VIN[vin.charAt(9)];
            const anioEl = document.getElementById("cotAnio");
            if (anio && anioEl && !anioEl.value) anioEl.value = String(anio);
        }
        const modEl = document.getElementById("cotModelo");
        if (vin.length >= 4 && modEl && !modEl.value.trim()) {
            const match = REGLAS_PREFIJO_VIN.find((r) => vin.startsWith(r.prefix));
            if (match) {
                modEl.value = match.modelo;
                asegurarModeloCatalogo(match.modelo);
            }
        }
    });

    document.getElementById("cotModelo")?.addEventListener("change", (e) => {
        asegurarModeloCatalogo(e.target.value);
    });
    document.getElementById("cotModelo")?.addEventListener("input", (e) => {
        const mKey = normalizarModeloCarpeta(e.target.value);
        if (mKey && catalogoMeta?.modelos?.[mKey]) {
            asegurarModeloCatalogo(e.target.value);
        }
    });

    document.getElementById("cotQuickSearch")?.addEventListener("input", (e) => {
        const q = e.target.value || "";
        const box = document.getElementById("cotQuickResults");
        if (q.trim().length < 2) {
            box.classList.add("oculto");
            box.innerHTML = "";
            return;
        }
        const hits = buscarPiezasRapido(q);
        if (!hits.length) {
            box.classList.add("oculto");
            box.innerHTML = "";
            return;
        }
        box.classList.remove("oculto");
        box.innerHTML = hits.map((p, idx) => {
            const dispReal = p._fromCloudCatalog ? 0 : getDisponibleReal(p.cleanSerie, p.disponible);
            const ubi = ubicacionesAlmacen[p.cleanSerie]?.ubicacionStr || "Sin ubic.";
            return `
                <button type="button" class="qr-item" data-qr-idx="${idx}">
                    <div class="qr-left">
                        <div class="qr-code">${escapeHtml(p.serie)}</div>
                        <div class="qr-desc">${escapeHtml(p.descripcion || "")} · 📍 ${escapeHtml(ubi)}</div>
                    </div>
                    <div class="qr-right">
                        <div>${formatMoney(p.precio)}</div>
                        <div style="color:${dispReal > 0 ? "var(--ok)" : "var(--warn)"};">${dispReal > 0 ? `${dispReal} pz` : "PDC/BO"}</div>
                    </div>
                </button>
            `;
        }).join("");
        box.querySelectorAll("[data-qr-idx]").forEach((btn) => {
            btn.addEventListener("click", () => {
                const picked = hits[Number(btn.dataset.qrIdx)];
                if (picked) agregarPartidaCotizador(picked);
                document.getElementById("cotQuickSearch").value = "";
                box.classList.add("oculto");
            });
        });
    });

    document.getElementById("btnCotAddManual")?.addEventListener("click", () => agregarPartidaCotizador(null));
    document.getElementById("btnCotClear")?.addEventListener("click", limpiarCotizador);
    document.getElementById("btnCotGuardar")?.addEventListener("click", guardarCotizacionNube);
    document.getElementById("btnCotWhatsApp")?.addEventListener("click", enviarCotizacionWhatsApp);

    document.getElementById("cotItemsList")?.addEventListener("input", (e) => {
        const idx = Number(e.target.dataset.idx);
        const field = e.target.dataset.cotField;
        if (Number.isNaN(idx) || !field || !cotizadorItems[idx]) return;
        let val = e.target.value;
        if (field === "cantidad" || field === "precioUnitario") val = Number(val) || 0;
        else if (field === "numeroParte" || field === "descripcion") val = String(val).toUpperCase();
        cotizadorItems[idx][field] = val;
        if (field === "numeroParte") {
            const clean = cleanPartNumber(val);
            const inv = clean ? inventarioMap.get(clean) : null;
            if (inv) {
                cotizadorItems[idx].descripcion = String(inv.descripcion || "").toUpperCase();
                cotizadorItems[idx].precioUnitario = Number(inv.precio) || 0;
                cotizadorItems[idx].ubicacion = ubicacionesAlmacen[clean]?.ubicacionStr || "N/A";
                const dr = getDisponibleReal(clean, inv.disponible);
                cotizadorItems[idx].disponibilidad = dr > 0 ? String(dr) : "PDC";
                renderCotizadorItems();
                return;
            }
        }
        actualizarTotalesCotizador();
    });

    document.getElementById("cotItemsList")?.addEventListener("change", (e) => {
        const idx = Number(e.target.dataset.idx);
        const field = e.target.dataset.cotField;
        if (!Number.isNaN(idx) && field && cotizadorItems[idx]) {
            cotizadorItems[idx][field] = e.target.value;
        }
    });

    document.getElementById("cotItemsList")?.addEventListener("click", (e) => {
        const del = e.target.closest("[data-cot-del]");
        if (del) {
            cotizadorItems.splice(Number(del.dataset.cotDel), 1);
            renderCotizadorItems();
        }
    });

    // Layout eventos
    document.getElementById("btnLayoutBuscar")?.addEventListener("click", buscarPiezaEnLayout);
    document.getElementById("layoutSearchInput")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); buscarPiezaEnLayout(); }
    });
    document.getElementById("layoutSearchResult")?.addEventListener("click", (e) => {
        const btn = e.target.closest("#btnLayoutEditFound");
        if (btn) abrirSheetAsignarUbicacion(btn.dataset.parte || "");
    });
    document.getElementById("btnLayoutAsignarDirecto")?.addEventListener("click", () => {
        abrirSheetAsignarUbicacion(document.getElementById("layoutSearchInput")?.value || "");
    });
    document.getElementById("layoutMobileMap")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-shelf-key]");
        if (btn) abrirSheetDetalleAnaquel(btn.dataset.shelfKey);
    });

    // Prepiking eventos
    document.getElementById("prepDiaBtns")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-prep-dia]");
        if (!btn) return;
        prepDia = btn.dataset.prepDia;
        renderPrepiking();
    });
    document.getElementById("prepList")?.addEventListener("click", (e) => {
        const copyBtn = e.target.closest("[data-copy-vin]");
        if (copyBtn) {
            e.stopPropagation();
            const vin = String(copyBtn.dataset.copyVin || "").trim();
            if (!vin) return;
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(vin).then(() => showToast(`VIN copiado: ${vin}`)).catch(() => showToast(`VIN: ${vin}`));
            } else {
                showToast(`VIN: ${vin}`);
            }
            return;
        }
        const actBtn = e.target.closest("[data-prep-act]");
        if (actBtn) {
            actualizarEstadoPrepiking(actBtn.dataset.folio, actBtn.dataset.prepAct);
            return;
        }
        const toggleEl = e.target.closest("[data-prep-toggle]");
        if (toggleEl) {
            const folio = toggleEl.dataset.prepToggle;
            const card = toggleEl.closest(".prep-card");
            if (!folio || !card) return;
            const nowExpanded = !card.classList.contains("is-expanded");
            card.classList.toggle("is-expanded", nowExpanded);
            if (nowExpanded) expandedPrepFolios.add(folio);
            else expandedPrepFolios.delete(folio);
            const btnTxt = card.querySelector(".prep-toggle-btn span");
            const btnEl = card.querySelector(".prep-toggle-btn");
            if (btnTxt) btnTxt.textContent = nowExpanded ? "Ocultar" : "Detalle";
            if (btnEl) btnEl.setAttribute("aria-expanded", nowExpanded ? "true" : "false");
        }
    });

    // Control de Órdenes eventos
    document.getElementById("ordTabChips")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ord-tab]");
        if (!btn) return;
        ordTab = btn.dataset.ordTab;
        renderOrdenes();
    });
    document.getElementById("ordSearchInput")?.addEventListener("input", (e) => {
        ordSearch = e.target.value || "";
        renderOrdenes();
    });
    document.getElementById("btnOrdToggleHist")?.addEventListener("click", () => {
        document.getElementById("ordHistBox")?.classList.toggle("oculto");
    });
    document.getElementById("btnOrdHistApply")?.addEventListener("click", () => {
        ordHist = {
            activo: true,
            fromISO: document.getElementById("ordHistFrom")?.value || "",
            toISO: document.getElementById("ordHistTo")?.value || ""
        };
        renderOrdenes();
    });
    document.getElementById("btnOrdHistClear")?.addEventListener("click", () => {
        ordHist = { activo: false, fromISO: "", toISO: "" };
        document.getElementById("ordHistFrom").value = "";
        document.getElementById("ordHistTo").value = "";
        renderOrdenes();
    });
    document.getElementById("ordList")?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ord-act]");
        if (btn) {
            actualizarEstadoOrden(btn.dataset.orden, btn.dataset.ordAct);
            return;
        }
        const toggleEl = e.target.closest("[data-ord-toggle]");
        if (toggleEl) {
            const ordId = toggleEl.dataset.ordToggle;
            const card = toggleEl.closest(".ord-card");
            if (!ordId || !card) return;
            const nowExpanded = !card.classList.contains("is-expanded");
            card.classList.toggle("is-expanded", nowExpanded);
            if (nowExpanded) expandedOrdIds.add(ordId);
            else expandedOrdIds.delete(ordId);
            const btnTxt = card.querySelector(".prep-toggle-btn span");
            const btnEl = card.querySelector(".prep-toggle-btn");
            if (btnTxt) btnTxt.textContent = nowExpanded ? "Ocultar" : "Detalle";
            if (btnEl) btnEl.setAttribute("aria-expanded", nowExpanded ? "true" : "false");
        }
    });

    // Ventas y Compras (Planta) — solo consulta
    document.getElementById("plantaMonthInput")?.addEventListener("change", cargarPlantaConsulta);
    document.getElementById("plantaTipoSelect")?.addEventListener("change", renderPlantaTabla);
    document.getElementById("plantaSearchInput")?.addEventListener("input", renderPlantaTabla);
}

// =========================================================================
// ARRANQUE
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
    registrarEventosDOM();

    try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (raw) {
            const saved = JSON.parse(raw);
            if (saved && saved.canalId === "refacciones:area" && saved.clave) {
                if (typeof navigator !== "undefined" && navigator.onLine === false) {
                    entrarApp(saved);
                    return;
                }
                try {
                    const check = await autenticarClave(saved.clave);
                    if (check.valid && check.perfil) {
                        entrarApp(check.perfil);
                    } else {
                        try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ }
                        const errEl = document.getElementById("authError");
                        if (errEl) errEl.textContent = check.reason || "Sesión expirada o clave revocada.";
                    }
                } catch {
                    if (typeof navigator !== "undefined" && navigator.onLine === false) {
                        entrarApp(saved);
                    }
                }
            } else if (saved) {
                try { localStorage.removeItem(SESSION_KEY); } catch { /* noop */ }
            }
        }
    } catch { /* noop */ }
});
