// Conexión Firebase dedicada a Control de Órdenes (tablero-servicio-hyundai)
import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import {
    getDatabase,
    ref,
    onValue,
    onChildAdded,
    onChildChanged,
    onChildRemoved,
    query,
    limitToLast,
    get,
    set,
    update,
    push,
    remove,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";

const firebaseConfigOrdenes = {
    apiKey: "AIzaSyCNnyVRFkdclX8SFTbilAmC05cXy63Me64",
    authDomain: "tablero-servicio-hyundai.firebaseapp.com",
    databaseURL: "https://tablero-servicio-hyundai-default-rtdb.firebaseio.com",
    projectId: "tablero-servicio-hyundai",
    storageBucket: "tablero-servicio-hyundai.firebasestorage.app",
    messagingSenderId: "455631253850",
    appId: "1:455631253850:web:f9385b23ebb6c333a14363"
};

const APP_ORDENES_NAME = "AppOrdenesHyundai";
const appOrdenes = getApps().find(a => a.name === APP_ORDENES_NAME)
    || initializeApp(firebaseConfigOrdenes, APP_ORDENES_NAME);

export const dbOrdenes = getDatabase(appOrdenes);

export {
    ref,
    onValue,
    onChildAdded,
    onChildChanged,
    onChildRemoved,
    query,
    limitToLast,
    get,
    set,
    update,
    push,
    remove,
    serverTimestamp
};

function fechaAccesoStr() {
    return new Date().toLocaleString("es-MX", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

export async function buscarUsuarioOrdenes(claveRaw) {
    const limpia = String(claveRaw || "").trim();
    if (!limpia) return null;

    const snap = await get(ref(dbOrdenes, "usuarios"));
    const usuarios = snap.val() || {};

    if (usuarios[limpia]) {
        return { claveReal: limpia, ...usuarios[limpia] };
    }

    const buscadaUpper = limpia.toUpperCase();
    for (const [k, v] of Object.entries(usuarios)) {
        if (String(k).trim().toUpperCase() === buscadaUpper && v) {
            return { claveReal: k, ...v };
        }
    }
    return null;
}

export async function registrarAccesoOrdenes(claveRaw) {
    const limpia = String(claveRaw || "").trim();
    if (!limpia) return false;

    try {
        const encontrado = await buscarUsuarioOrdenes(limpia);
        if (!encontrado) return false;
        await update(ref(dbOrdenes, `usuarios/${encontrado.claveReal}`), {
            ultimo_acceso: fechaAccesoStr(),
            timestamp_acceso: Date.now()
        });
        return true;
    } catch (err) {
        console.warn("No se pudo actualizar último acceso en Órdenes:", err);
        return false;
    }
}
