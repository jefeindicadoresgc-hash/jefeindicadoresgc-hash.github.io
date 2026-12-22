// #region 1. CONFIGURACIÓN, ESTADO INTERNO Y UTILIDADES BASE
import {
    PALETAS_TORTUGA,
    LISTA_PALETAS_TORTUGA,
    normalizarPaletaTortuga,
    generarSvgTortuga,
    generarSvgTortugaLlamador,
    obtenerChisteAleatorioLepa,
    obtenerConteoIgnorado,
    registrarIgnorado,
    limpiarIgnorado,
    calcularFasePorIgnorados,
    obtenerPrefijoFase,
    reproducirCancionSax,
    detenerSaxofonAudio,
    estaSonidoSaxActivo,
    toggleSonidoSax,
    ejecutarTravesuraComerLetras
} from "./lepa-avatar.js";
import {
    consultarLepaGemini
} from "./lepa-gemini.js";
import { abrirBandejaAsesor, abrirModalMensajeAsesor } from "./mensajeria_taller.js";

const FMT_MXN = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0
});

const FMT_MXN_DEC = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const CACHE_CLIMA_KEY = "lepa_cache_clima_v1";
const CACHE_NOTICIA_KEY = "lepa_cache_noticia_v1";
const LEIDOS_HOY_KEY = "lepa_leidos_hoy_v2";
const AVATAR_ESTILO_KEY = "lepa_paleta_tortuga_v1";
const PASEOS_ACTIVOS_KEY = "lepa_paseos_activos_v1";

const PALETAS_LEPA = PALETAS_TORTUGA;
const ESTILOS_AVATAR = LISTA_PALETAS_TORTUGA;

const PLANTILLAS_WA_BASE = [
    { id: "confirmar", titulo: "Confirmar cita", texto: "Hola, buen día. Le saludamos de Hyundai Coatzacoalcos para confirmar su cita de servicio programada para hoy. ¡Le esperamos!" },
    { id: "proceso", titulo: "Auto en proceso", texto: "Hola, buen día. Le informamos de Hyundai Coatzacoalcos que su unidad ya se encuentra en proceso de servicio. Cualquier novedad le mantenemos al tanto." },
    { id: "presupuesto", titulo: "Enviar cotización adicional", texto: "Hola, buen día. Durante la inspección de seguridad de su unidad detectamos trabajos recomendados para mantenerla en óptimas condiciones. Le comparto el presupuesto para su autorización y quedo atento a sus dudas." },
    { id: "retraso", titulo: "Aviso anticipado de retraso", texto: "Hola, buen día. Le escribo de Hyundai Coatzacoalcos para mantenerle informado sobre su unidad: estamos finalizando los últimos ajustes de calidad y su nueva hora estimada de entrega será a las [HORA]. Agradecemos mucho su comprensión." },
    { id: "listo", titulo: "Auto listo", texto: "Hola, buen día. Le informamos de Hyundai Coatzacoalcos que su unidad ya se encuentra lista para entrega. Quedamos a sus órdenes." },
    { id: "noshow", titulo: "Seguimiento No Show", texto: "Hola, buen día. Notamos que no pudo asistir a su cita de servicio en Hyundai Coatzacoalcos. ¿Le gustaría que la reagendemos para otro día?" }
];

let cfgAsesor = { id: "JARED", nombreCorto: "Asesor", companero: "EUGENIA", nombreCompaneroCorto: "Compañero" };
let cacheCitas = {};
let cacheHistorial = {};
let cacheObjetivo = null;
let cacheOrdenesLepa = null;
let resumenBase = null;
let climaCoatza = { temp: null, viento: 0, code: 0, texto: "Coatzacoalcos, Ver.", esCalor: false, esNorte: false, esLluvia: false };
let noticiaCoatza = null;

let alertaActualId = null;
let alertaClaveActual = null;
let accionGloboActual = null;
let faseEnojoActual = 0;
let timerCasual = null;
let timerChistes = null;
let intervaloAlertas = null;
let intervaloClima = null;
let lepaIniciada = false;
const enfriamientoAlertas = new Map();

let modoExpresionActual = "";
let estiloAvatarActual = normalizarPaletaTortuga(localStorage.getItem(AVATAR_ESTILO_KEY) || "olivo");

let contenidoPromesa = null;
let triviaCola = [];
let triviaActual = null;
let triviaInicializada = false;
let chatInicializado = false;
let hayAlertasActivas = false;

// Estado de vida en pantalla (caminar, asomarse, saludar, desaparecer)
const vidaLepa = {
    x: 64,
    y: 120,
    dir: 1, // 1 derecha, -1 izquierda
    estado: "escondido", // escondido | asomado | caminando | saludando | alerta | panel
    rafId: null,
    timerVida: null,
    timerOcultar: null,
    hoverPausa: false,
    paseosActivos: localStorage.getItem(PASEOS_ACTIVOS_KEY) === "1"
};

const ui = {};

function escaparHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function normalizarTexto(str) {
    return String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[¿?¡!.,;:()"]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function obtenerFechaLocalISO(fecha = new Date()) {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, "0");
    const d = String(fecha.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function obtenerFechaLocalDMY(fecha = new Date()) {
    const d = String(fecha.getDate()).padStart(2, "0");
    const m = String(fecha.getMonth() + 1).padStart(2, "0");
    const y = fecha.getFullYear();
    return `${d}/${m}/${y}`;
}

function fechaAEntero(fechaStr) {
    const p = String(fechaStr || "").split("/");
    if (p.length !== 3) return 0;
    return parseInt(`${p[2].trim()}${p[1].trim().padStart(2, "0")}${p[0].trim().padStart(2, "0")}`, 10) || 0;
}

function parsearMinutosHora(horaStr) {
    if (!horaStr || !horaStr.includes(":")) return -1;
    const [h, m] = horaStr.split(":").map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return -1;
    return h * 60 + m;
}

function obtenerLeidosHoy() {
    const hoy = obtenerFechaLocalISO();
    try {
        const raw = JSON.parse(localStorage.getItem(LEIDOS_HOY_KEY) || "null");
        if (raw && raw.fecha === hoy && Array.isArray(raw.ids)) return raw.ids;
    } catch { /* ignorar */ }
    return [];
}

function marcarLeidoHoy(id) {
    if (!id) return;
    const hoy = obtenerFechaLocalISO();
    const ids = obtenerLeidosHoy();
    if (!ids.includes(id)) {
        ids.push(id);
        try { localStorage.setItem(LEIDOS_HOY_KEY, JSON.stringify({ fecha: hoy, ids })); } catch { /* cuota */ }
    }
}

function estaEnSilencio() {
    const hasta = parseInt(localStorage.getItem("lepa_silencio_hasta") || "0", 10);
    return Date.now() < hasta;
}

function obtenerRangoTrivia(racha) {
    if (racha >= 10) return "Maestro Hyundai";
    if (racha >= 6) return "Asesor Pro";
    if (racha >= 3) return "Técnico";
    return "Aprendiz";
}

function obtenerIniciales(nombre) {
    const partes = String(nombre || "AS").trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) return "AS";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return (partes[0][0] + partes[1][0]).toUpperCase();
}

async function copiarAlPortapapeles(texto) {
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(texto);
            return true;
        } catch { /* intentar fallback */ }
    }
    try {
        const ta = document.createElement("textarea");
        ta.value = texto;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        return ok;
    } catch {
        return false;
    }
}

function obtenerContenidoLepa() {
    if (!contenidoPromesa) {
        contenidoPromesa = import("./lepa-contenido.js").catch((err) => {
            console.error("Error cargando lepa-contenido.js:", err);
            contenidoPromesa = null;
            return null;
        });
    }
    return contenidoPromesa;
}
// #endregion

// #region 2. CARICATURA TORTUGA DE TIERRA CON ANTEOJOS (SVG COMPARTIDO + FASES)

function generarSvgLepa(modo = "normal", tam = 96, paletaId = estiloAvatarActual, cuerpoCompleto = true) {
    return generarSvgTortuga(modo, tam, paletaId, cuerpoCompleto);
}

function generarSvgOrejasLlamador(paletaId = estiloAvatarActual) {
    return generarSvgTortugaLlamador(paletaId, faseEnojoActual);
}

function resolverModoExpresion(forzarModo = null) {
    if (forzarModo) return forzarModo;
    if (hayAlertasActivas) {
        if (faseEnojoActual >= 3) return "enojada";
        if (faseEnojoActual === 2) return "molesta";
        if (faseEnojoActual === 1) return "atenta";
        return "normal";
    }
    if (climaCoatza.esNorte) return "norte";
    if (climaCoatza.esCalor) return "calor";
    return "normal";
}

function actualizarAvataresLepa(forzarModo = null, forzarRepintado = false) {
    const modo = resolverModoExpresion(forzarModo);
    if (!forzarRepintado && modo === modoExpresionActual) return;
    modoExpresionActual = modo;

    if (ui.personajeSvg) ui.personajeSvg.innerHTML = generarSvgLepa(modo, 94, estiloAvatarActual, true);
    if (ui.headerAvatar) ui.headerAvatar.innerHTML = generarSvgLepa(modo, 50, estiloAvatarActual, false);
    if (ui.llamadorSvg) ui.llamadorSvg.innerHTML = generarSvgOrejasLlamador(estiloAvatarActual);
    if (ui.llamador) ui.llamador.classList.toggle("tiene-alerta", modo === "atenta" || modo === "molesta" || modo === "enojada");
}

function cambiarEstiloAvatar(nuevaPaleta) {
    if (!PALETAS_LEPA[nuevaPaleta]) return;
    estiloAvatarActual = nuevaPaleta;
    try { localStorage.setItem(AVATAR_ESTILO_KEY, nuevaPaleta); } catch { /* cuota */ }
    actualizarAvataresLepa(null, true);
    if (ui.avatarGrid) {
        ui.avatarGrid.querySelectorAll(".lepa-avatar-opcion").forEach(btn => {
            btn.classList.toggle("activo", btn.dataset.estilo === nuevaPaleta);
        });
    }
    if (ui.chatMensajes) {
        ui.chatMensajes.querySelectorAll(".lepa-msg-avatar-ia").forEach(el => {
            el.innerHTML = generarSvgLepa(el.dataset.modo || "hablando", 32, estiloAvatarActual, false);
        });
    }
}

// #region 2.2 MOTOR DE VIDA EN PANTALLA (CAMINAR, ASOMARSE, SALUDAR Y DESAPARECER)

function aplicarTransformActor() {
    if (!ui.actor) return;
    ui.actor.style.transform = `translate3d(${Math.round(vidaLepa.x)}px, ${Math.round(vidaLepa.y)}px, 0)`;
    if (ui.personaje) {
        ui.personaje.classList.toggle("mirando-izq", vidaLepa.dir < 0);
    }
    if (ui.globo && !ui.globo.classList.contains("oculto")) {
        ajustarPosicionGlobo();
    }
}

function ajustarPosicionGlobo() {
    if (!ui.globo) return;
    const vw = window.innerWidth || 1200;
    const centroLepa = vidaLepa.x + 47;
    const anchoGlobo = ui.globo.offsetWidth || 300;
    let offset = -(anchoGlobo / 2) + 47;
    const bordeIzq = vidaLepa.x + offset;
    const bordeDer = bordeIzq + anchoGlobo;

    if (bordeIzq < 64) offset += (64 - bordeIzq);
    if (bordeDer > vw - 14) offset -= (bordeDer - (vw - 14));
    ui.globo.style.left = `${Math.round(offset)}px`;
    const flechaX = Math.max(20, Math.min(anchoGlobo - 24, centroLepa - (vidaLepa.x + offset)));
    ui.globo.style.setProperty("--lepa-cola-x", `${Math.round(flechaX)}px`);
}

function fijarEstadoMascota(estado) {
    vidaLepa.estado = estado;
    if (!ui.personaje || !ui.actor) return;
    ui.personaje.classList.remove("caminando", "saludando", "asomado", "saltando", "escondido");
    if (estado !== "idle" && estado !== "panel") {
        ui.personaje.classList.add(estado);
    }
    if (ui.llamador) {
        const estaOculto = estado === "escondido";
        ui.llamador.classList.toggle("visible", estaOculto);
    }
}

function detenerAnimacionVida() {
    if (vidaLepa.rafId) {
        cancelAnimationFrame(vidaLepa.rafId);
        vidaLepa.rafId = null;
    }
    if (vidaLepa.timerOcultar) {
        clearTimeout(vidaLepa.timerOcultar);
        vidaLepa.timerOcultar = null;
    }
}

function esconderLepaSuave() {
    if (ui.panel && !ui.panel.classList.contains("oculto")) return;
    if (ui.globo && !ui.globo.classList.contains("oculto")) return;
    if (ui.menuBurbujas && ui.menuBurbujas.classList.contains("abierto")) return;
    detenerAnimacionVida();
    detenerSaxofonAudio();
    if (ui.actor) ui.actor.classList.add("transicion-suave");
    vidaLepa.y = 126;
    aplicarTransformActor();
    fijarEstadoMascota("escondido");
}

function traerLepaParaHablar(esUrgente = false, modoForzado = null) {
    detenerAnimacionVida();
    const vw = window.innerWidth || 1200;
    const estabaFuera = vidaLepa.estado === "escondido" || vidaLepa.x < 56 || vidaLepa.x > vw - 120;

    if (estabaFuera) {
        if (ui.actor) ui.actor.classList.remove("transicion-suave");
        vidaLepa.x = 64;
        vidaLepa.y = 122;
        vidaLepa.dir = 1;
        aplicarTransformActor();
        void ui.actor?.offsetWidth;
    }

    if (ui.actor) ui.actor.classList.add("transicion-suave");
    vidaLepa.y = 0;
    vidaLepa.dir = 1;
    aplicarTransformActor();
    const modoFinal = modoForzado || (esUrgente ? resolverModoExpresion() : "saludar");
    fijarEstadoMascota(modoFinal === "enojada" ? "idle" : (esUrgente ? "saltando" : "saludando"));
    actualizarAvataresLepa(modoFinal, true);
}

function ejecutarAsomarseYSaludar(conMiniSaludo = false) {
    if (document.hidden || (ui.panel && !ui.panel.classList.contains("oculto"))) return;
    if (ui.globo && !ui.globo.classList.contains("oculto")) return;

    detenerAnimacionVida();
    const vw = window.innerWidth || 1200;
    const xRandom = Math.max(40, Math.min(vw - 150, Math.round(60 + Math.random() * Math.max(120, vw - 240))));

    if (ui.actor) ui.actor.classList.remove("transicion-suave");
    vidaLepa.x = xRandom;
    vidaLepa.y = 122;
    vidaLepa.dir = xRandom > vw * 0.55 ? -1 : 1;
    aplicarTransformActor();
    void ui.actor?.offsetWidth;

    if (ui.actor) ui.actor.classList.add("transicion-suave");
    vidaLepa.y = 30; // Se asoma sobre el riel mostrando cabecita y manita
    aplicarTransformActor();
    fijarEstadoMascota("saludando");
    actualizarAvataresLepa("saludar", true);

    if (conMiniSaludo && !estaEnSilencio()) {
        const saluditos = [
            `¡Qué onda, ${escaparHtml(cfgAsesor.nombreCorto)}! 👋 Aquí ando al tiro.`,
            `¡Ey ${escaparHtml(cfgAsesor.nombreCorto)}! Solo pasé a saludar 😊`,
            `¿Todo bien por acá, ${escaparHtml(cfgAsesor.nombreCorto)}? Si ocupas algo, pícame 👋`
        ];
        mostrarBurbuja(saluditos[Math.floor(Math.random() * saluditos.length)], null, false, false);
    }

    vidaLepa.timerOcultar = setTimeout(() => {
        if (vidaLepa.hoverPausa || (ui.panel && !ui.panel.classList.contains("oculto"))) return;
        if (ui.globo && !alertaActualId) ui.globo.classList.add("oculto");
        actualizarAvataresLepa();
        esconderLepaSuave();
    }, conMiniSaludo ? 5200 : 3800);
}

function ejecutarPaseoCaminando() {
    if (document.hidden || (ui.panel && !ui.panel.classList.contains("oculto"))) return;
    if (ui.globo && !ui.globo.classList.contains("oculto")) return;

    detenerAnimacionVida();
    const vw = window.innerWidth || 1200;
    const desdeIzq = Math.random() < 0.6;
    const inicioX = desdeIzq ? -105 : vw + 12;
    const finX = desdeIzq ? vw + 24 : -115;
    const pausaX = Math.round(vw * (0.25 + Math.random() * 0.45));
    const hacePausa = Math.random() < 0.65;
    let yaPauso = false;

    if (ui.actor) ui.actor.classList.remove("transicion-suave");
    vidaLepa.x = inicioX;
    vidaLepa.y = 0;
    vidaLepa.dir = desdeIzq ? 1 : -1;
    aplicarTransformActor();
    fijarEstadoMascota("caminando");
    actualizarAvataresLepa("normal", true);

    const velocidadPxSeg = 58;
    let ultimoTs = performance.now();

    const paso = (ahoraTs) => {
        if (document.hidden || (ui.panel && !ui.panel.classList.contains("oculto"))) {
            detenerAnimacionVida();
            return;
        }
        const dt = Math.min(0.05, (ahoraTs - ultimoTs) / 1000);
        ultimoTs = ahoraTs;

        if (vidaLepa.hoverPausa) {
            vidaLepa.rafId = requestAnimationFrame(paso);
            return;
        }

        vidaLepa.x += vidaLepa.dir * velocidadPxSeg * dt;
        aplicarTransformActor();

        // Pausa simpática en medio del paseo para saludar
        if (hacePausa && !yaPauso && ((desdeIzq && vidaLepa.x >= pausaX) || (!desdeIzq && vidaLepa.x <= pausaX))) {
            yaPauso = true;
            vidaLepa.rafId = null;
            fijarEstadoMascota("saludando");
            actualizarAvataresLepa("saludar", true);
            vidaLepa.timerOcultar = setTimeout(() => {
                if (ui.panel && !ui.panel.classList.contains("oculto")) return;
                if (ui.globo && !ui.globo.classList.contains("oculto")) return;
                fijarEstadoMascota("caminando");
                actualizarAvataresLepa("normal", true);
                ultimoTs = performance.now();
                vidaLepa.rafId = requestAnimationFrame(paso);
            }, 2600);
            return;
        }

        const termino = desdeIzq ? vidaLepa.x >= finX : vidaLepa.x <= finX;
        if (termino) {
            detenerAnimacionVida();
            vidaLepa.y = 126;
            aplicarTransformActor();
            fijarEstadoMascota("escondido");
            return;
        }

        vidaLepa.rafId = requestAnimationFrame(paso);
    };

    vidaLepa.rafId = requestAnimationFrame(paso);
}

function programarSiguienteAparicionVida() {
    if (vidaLepa.timerVida) clearTimeout(vidaLepa.timerVida);
    const segs = 32 + Math.random() * 38; // Entre 32 y 70 segundos
    vidaLepa.timerVida = setTimeout(() => {
        if (vidaLepa.paseosActivos && !document.hidden && ui.panel?.classList.contains("oculto") && ui.globo?.classList.contains("oculto")) {
            if (Math.random() < 0.55) {
                ejecutarPaseoCaminando();
            } else {
                ejecutarAsomarseYSaludar(Math.random() < 0.35);
            }
        }
        programarSiguienteAparicionVida();
    }, segs * 1000);
}
// #endregion
// #endregion

// #region 3. CLIMA Y NOTICIAS DE COATZACOALCOS (CON CACHÉ TTL)

function leerCacheTTL(key, ttlMs) {
    try {
        const raw = JSON.parse(localStorage.getItem(key) || "null");
        if (raw && raw.ts && (Date.now() - raw.ts) < ttlMs) return raw.data;
    } catch { /* ignorar */ }
    return null;
}

function guardarCacheTTL(key, data) {
    try { localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data })); } catch { /* cuota */ }
}

async function consultarClimaCoatza(forzarRed = false) {
    if (!forzarRed) {
        const cached = leerCacheTTL(CACHE_CLIMA_KEY, 40 * 60 * 1000);
        if (cached) {
            climaCoatza = cached;
            actualizarAvataresLepa();
            if (ui.subClima) ui.subClima.innerText = climaCoatza.texto;
            return;
        }
    }
    try {
        const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=18.1345&longitude=-94.4590&current_weather=true");
        if (!res.ok) return;
        const data = await res.json();
        if (data?.current_weather) {
            const temp = Math.round(data.current_weather.temperature);
            const viento = Math.round(data.current_weather.windspeed || 0);
            const code = Number(data.current_weather.weathercode || 0);
            const esNorte = viento >= 35;
            const esLluvia = code >= 51;
            const esCalor = temp >= 31;

            let texto = `Coatzacoalcos ${temp}°C · Viento ${viento} km/h. Excelente clima para entregas a tiempo.`;
            if (esNorte) {
                texto = `¡Norte en Coatza! ${temp}°C · Viento ${viento} km/h. Precaución al abrir puertas en recepción.`;
            } else if (esLluvia) {
                texto = `Lluvia en Coatza (${temp}°C): buen momento para ofrecer limpiaparabrisas y revisión de llantas.`;
            } else if (esCalor) {
                texto = `Calor en Coatza (${temp}°C): ofrece agua fría al cliente y revisa su filtro de A/C.`;
            }

            climaCoatza = { temp, viento, code, texto, esCalor, esNorte, esLluvia };
            guardarCacheTTL(CACHE_CLIMA_KEY, climaCoatza);
            actualizarAvataresLepa();
            if (ui.subClima) ui.subClima.innerText = climaCoatza.texto;
        }
    } catch {
        // mantener valor actual
    }
}

async function consultarNoticiaCoatza() {
    const cached = leerCacheTTL(CACHE_NOTICIA_KEY, 2 * 60 * 60 * 1000);
    if (cached) {
        noticiaCoatza = cached;
        return;
    }
    try {
        const rss = encodeURIComponent("https://news.google.com/rss/search?q=Coatzacoalcos&hl=es-419&gl=MX&ceid=MX:es-419");
        const res = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${rss}`);
        if (!res.ok) return;
        const data = await res.json();
        if (data && Array.isArray(data.items) && data.items.length > 0) {
            const item = data.items[0];
            const linkSeguro = typeof item.link === "string" && /^https?:\/\//i.test(item.link) ? item.link : "";
            if (item.title && linkSeguro) {
                noticiaCoatza = { titulo: String(item.title), link: linkSeguro };
                guardarCacheTTL(CACHE_NOTICIA_KEY, noticiaCoatza);
            }
        }
    } catch {
        noticiaCoatza = null;
    }
}
// #endregion

// #region 4. MOTOR OPERATIVO MEMOIZADO (UNA SOLA PASADA O(N))

function tieneCotizacionActiva(vin, fechaCita = "", modo = "dia") {
    return typeof window.tieneCotizacionVin === "function" && window.tieneCotizacionVin(vin, fechaCita, modo);
}

function recalcularResumenBase() {
    const citasValores = Object.values(cacheCitas);
    const hoyStr = obtenerFechaLocalDMY();
    const hoyInt = fechaAEntero(hoyStr);
    // Corte diario estricto a las 00:00: el día operativo siempre es hoy real
    const maxDateInt = hoyInt;
    const maxDateStr = hoyStr;

    const esControlCitas = !cfgAsesor.id;
    const idAsesor = String(cfgAsesor.id || "").toUpperCase();
    const idComp = String(cfgAsesor.companero || "").toUpperCase();
    const partesMax = maxDateStr.split("/");
    const mesActual = partesMax.length === 3 ? `${partesMax[1].padStart(2, "0")}/${partesMax[2]}` : "";
    const esHoyReal = true;
    const ahoraMs = Date.now();

    const misHoy = [];
    const misHoyPendientes = [];
    const citasConCotizacionHoy = [];
    const sinConfirmarRefHoy = [];
    const compHoy = [];
    const sleepingSinBitacora = [];
    const noShowIncompletos = [];
    const indiceFolios = new Map();
    let rechazadasProxDia = 0;

    let misMesTotal = 0;
    let noShowMes = 0;
    let asisHoy = 0;
    let compAsis = 0;

    for (let i = 0; i < citasValores.length; i++) {
        const c = citasValores[i];
        if (!c || !c.Fecha) continue;

        if (c.Folio) indiceFolios.set(String(c.Folio).trim(), c);

        const aseUpper = String(c.Asesor || "").toUpperCase();
        const esMia = esControlCitas || aseUpper.includes(idAsesor);
        const fechaInt = fechaAEntero(c.Fecha);
        const esFechaMax = fechaInt === maxDateInt;

        if (fechaInt > hoyInt) {
            if (esControlCitas && !c.oculto && c.refacciones_prepiking?.estatus === "rechazada") {
                rechazadasProxDia++;
            }
            continue; // Nunca mezclar citas futuras (mañana/lunes) en hoy ni en Sleeping Over
        }

        const p = String(c.Fecha).split("/");
        const esMismoMes = p.length === 3 && `${p[1].padStart(2, "0")}/${p[2]}` === mesActual;

        if (esMia && esFechaMax) {
            misHoy.push(c);
            if (c.asistio === "Sí") asisHoy++;
            if (!c.oculto && !c.asistio) {
                misHoyPendientes.push({ cita: c, minsCita: parsearMinutosHora(c.Hora) });
            }
            if (!c.oculto && c.asistio !== "No" && tieneCotizacionActiva(c.VIN, c.Fecha, "dia")) {
                citasConCotizacionHoy.push(c);
            }
            if (!esControlCitas && !c.oculto && c.asistio !== "No") {
                const esSinCita = String(c.tipo_ingreso || "").toUpperCase().includes("SIN CITA");
                const estRef = c.refacciones_prepiking?.estatus;
                if (!esSinCita && estRef !== "confirmada") {
                    sinConfirmarRefHoy.push(c);
                }
            }
        }

        if (esMia && esMismoMes) {
            misMesTotal++;
            if (c.asistio === "No") {
                noShowMes++;
                if (esControlCitas && !c.oculto && (!c.motivo || !c.reagendo || (c.reagendo === "Sí" && !c.fechaReagendo))) {
                    noShowIncompletos.push(c);
                }
            }
        }

        if (!esControlCitas && idComp && aseUpper.includes(idComp) && esFechaMax) {
            compHoy.push(c);
            if (c.asistio === "Sí") compAsis++;
        }

        if (!esControlCitas && !c.oculto && c.asistio !== "No" && fechaInt < maxDateInt && esMia) {
            if (!c.ultimo_seguimiento_ts || (ahoraMs - c.ultimo_seguimiento_ts) > 86400000) {
                sleepingSinBitacora.push(c);
            }
        }
    }

    let vpMes = 0;
    if (!esControlCitas) {
        const histVals = Object.values(cacheHistorial);
        for (let i = 0; i < histVals.length; i++) {
            const h = histVals[i];
            if (!h || !h.Fecha || !Array.isArray(h.venta_perdida_array) || h.venta_perdida_array.length === 0) continue;
            if (!String(h.Asesor || "").toUpperCase().includes(idAsesor)) continue;
            const ph = String(h.Fecha).split("/");
            if (ph.length === 3 && `${ph[1].padStart(2, "0")}/${ph[2]}` === mesActual) vpMes++;
        }
    }

    const pctNoShowMes = misMesTotal > 0 ? ((noShowMes / misMesTotal) * 100).toFixed(1) : "0.0";

    resumenBase = {
        esControlCitas,
        maxDateStr,
        mesActual,
        esHoyReal,
        misHoy,
        misHoyPendientes,
        citasConCotizacionHoy,
        sinConfirmarRefHoy,
        asisHoy,
        compHoy,
        compAsis,
        sleepingSinBitacora,
        noShowIncompletos,
        noShowMes,
        misMesTotal,
        pctNoShowMes,
        vpMes,
        rechazadasProxDia,
        indiceFolios
    };
    return resumenBase;
}

function obtenerRetrasadasAhora() {
    if (!resumenBase || !resumenBase.esHoyReal) return [];
    const ahora = new Date();
    const minsAhora = ahora.getHours() * 60 + ahora.getMinutes();
    const retrasadas = [];
    for (let i = 0; i < resumenBase.misHoyPendientes.length; i++) {
        const item = resumenBase.misHoyPendientes[i];
        if (item.minsCita >= 0 && (minsAhora - item.minsCita) >= 20) {
            retrasadas.push({ cita: item.cita, minutos: minsAhora - item.minsCita });
        }
    }
    return retrasadas;
}
// #endregion

// #region 5. CEREBRO CONVERSACIONAL DE LEPA IA (ORIENTA Y APORTA EN VIVO)

function calcularDiasRestantesMes() {
    const hoy = new Date();
    const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
    let habiles = 0;
    for (let d = hoy.getDate(); d <= ultimoDia; d++) {
        const diaSem = new Date(hoy.getFullYear(), hoy.getMonth(), d).getDay();
        if (diaSem !== 0) habiles++; // Lunes a sábado
    }
    return Math.max(1, habiles);
}

function buscarCitaEnTablero(textoNorm, textoOriginal) {
    if (!resumenBase) return null;

    // 1. Buscar por número de folio (5 o más dígitos)
    const matchFolio = textoOriginal.match(/\b(\d{4,8})\b/);
    if (matchFolio) {
        const folio = matchFolio[1];
        if (resumenBase.indiceFolios.has(folio)) {
            return resumenBase.indiceFolios.get(folio);
        }
    }

    // 2. Buscar por placas o nombre de cliente en citas de hoy / recientes
    if (textoNorm.length >= 4) {
        const palabras = textoNorm.split(" ").filter(w => w.length >= 4 && !["folio", "cliente", "auto", "carro", "placas", "buscar", "busca", "quien", "tiene", "como", "esta"].includes(w));
        if (palabras.length > 0) {
            for (const c of resumenBase.misHoy) {
                const hay = normalizarTexto(`${c.Cliente || ""} ${c.Placas || ""} ${c.VIN || ""}`);
                if (palabras.some(p => hay.includes(p))) return c;
            }
        }
    }
    return null;
}

function formatearFichaCita(cita) {
    const tieneCot = tieneCotizacionActiva(cita.VIN, cita.Fecha, "dia");
    const cot = tieneCot && typeof window.obtenerCotizacionPorVin === "function"
        ? window.obtenerCotizacionPorVin(cita.VIN, cita.Fecha, "dia")
        : null;
    const totalCot = cot?.totales?.total ? ` (${FMT_MXN_DEC.format(cot.totales.total)})` : "";
    const sol = cita.solicitud_asesor;
    const solTxt = sol && !sol.revisada
        ? `<br>• Solicitud pendiente 📌: <strong style="color:var(--color-error);">${escaparHtml(sol.texto)}</strong>`
        : "";

    return {
        modo: "hablando",
        html: `
            <strong>Aquí está lo del Folio ${escaparHtml(cita.Folio)}</strong><br>
            • Cliente: <strong>${escaparHtml(cita.Cliente || "Sin nombre")}</strong><br>
            • Auto: ${escaparHtml(cita.Vehiculo || "—")} · Placas: <strong>${escaparHtml(cita.Placas || "S/P")}</strong><br>
            • Cita: ${escaparHtml(cita.Fecha)} a las <strong>${escaparHtml(cita.Hora || "—")}</strong><br>
            • Servicio: ${escaparHtml(cita.Servicio || "—")}<br>
            • Asistencia: <strong>${escaparHtml(cita.asistio || "Pendiente")}</strong> · Calif: ${escaparHtml(cita.calif || "Sin calificar")}<br>
            • Presupuesto del día: ${tieneCot ? `<strong style="color:var(--color-ok);">Sí, ya está listo${escaparHtml(totalCot)}</strong>` : "Todavía sin cotización hoy"}${solTxt}
        `
    };
}

function buscarOrdenEnTablero(textoNorm, textoOriginal) {
    if (!cacheOrdenesLepa || !Array.isArray(cacheOrdenesLepa.ordenes)) return null;
    const lista = cacheOrdenesLepa.ordenes;

    // 1. Buscar por código de orden completo o numérico (ej. G24100, A1234, 24100)
    const matchOrd = String(textoOriginal || "").toUpperCase().match(/\b([ASNVGI]\d{3,8}|\d{4,8})\b/);
    if (matchOrd) {
        const needle = matchOrd[1];
        const exact = lista.find(o => o.orden === needle || o.orden.endsWith(needle));
        if (exact) return exact;
    }

    // 2. Buscar por placas, VIN o cliente
    if (textoNorm.length >= 4) {
        const stop = new Set(["orden", "ordenes", "cliente", "auto", "carro", "placas", "buscar", "busca", "quien", "tiene", "como", "esta", "estatus", "garantia", "garantias", "siniestro", "siniestros", "refacciones", "citas", "mensaje"]);
        const palabras = textoNorm.split(" ").filter(w => w.length >= 4 && !stop.has(w));
        if (palabras.length > 0) {
            for (const o of lista) {
                const hay = normalizarTexto(`${o.orden} ${o.nombre || ""} ${o.placas || ""} ${o.vin || ""} ${o.asesor || ""}`);
                if (palabras.some(p => hay.includes(p))) return o;
            }
        }
    }
    return null;
}

function formatearFichaOrden(o) {
    const est = o.estatus_pieza || "Sin estatus";
    const faltante = o.detalle_incompleto
        ? `<br>• Faltante: <strong style="color:var(--color-error);">${escaparHtml(o.detalle_incompleto)}</strong>`
        : "";
    const citaTxt = o.fecha_cita
        ? `<br>• Fecha cita: <strong>${escaparHtml(o.fecha_cita)}</strong>`
        : "";
    const ordSafe = escaparHtml(o.orden);
    return {
        modo: o.semaforo === "rojo" || o.estatus_pieza === "Llegó Incompleto" ? "alerta" : "hablando",
        html: `
            <strong>Orden ${ordSafe}</strong> (${o.semaforo === "bo" ? "BO" : `${o.dias} días`} · ${FMT_MXN_DEC.format(o.importe || 0)})<br>
            • Cliente: <strong>${escaparHtml(o.nombre || "Sin nombre")}</strong><br>
            • Asesor: ${escaparHtml(o.asesor || "—")}${o.placas ? ` · Placas: <strong>${escaparHtml(o.placas)}</strong>` : ""}${o.vin ? `<br>• VIN: <code>${escaparHtml(o.vin)}</code>` : ""}<br>
            • Estatus pieza: <strong>${escaparHtml(est)}</strong>${faltante}${citaTxt}<br>
            • Seguimiento: ${escaparHtml(o.comentario || "—")}<br>
            • Comentario: ${escaparHtml(o.observaciones || "Sin comentario")}
            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:7px;">
                <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-ord="${ordSafe}" data-dest="refacciones:area">💬 A Refacciones</button>
                <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-ord="${ordSafe}" data-dest="citas:control">💬 A Citas</button>
            </div>
        `
    };
}

function responderPreguntaOrdenes(q, textoOriginal) {
    if (!cfgAsesor.modoOrdenes) return null;
    const data = cacheOrdenesLepa;
    const nombre = escaparHtml(cfgAsesor.nombreCorto);
    const esSiniestros = cfgAsesor.rolOrdenes === "siniestros";
    const areaNombre = esSiniestros ? "Siniestros / HyP" : "Garantías";

    // Enviar mensaje rápido a Citas o Refacciones desde el chat
    if (/\b(mandar mensaje|enviar mensaje|escribir a|avisar a|hablar con|mensaje a)\b/.test(q) && /\b(citas|refacciones|asesor|jared|eugenia|miguel|taller|garantias|siniestros)\b/.test(q)) {
        const dest = q.includes("refaccion") ? "refacciones:area"
            : (q.includes("cita") ? "citas:control"
            : (q.includes("jared") ? "asesor:jared"
            : (q.includes("eugenia") ? "asesor:eugenia"
            : (q.includes("miguel") ? "admin:ordenes"
            : (q.includes("garant") ? "garantias:area"
            : (q.includes("siniestr") ? "siniestros:area" : "taller:jefe"))))));
        const labelDest = dest === "refacciones:area" ? "Refacciones"
            : (dest === "citas:control" ? "Control de Citas" : "el área seleccionada");
        return {
            modo: "exito",
            html: `
                ¡Listo, ${nombre}! Dale clic para mandar un mensaje directo con aviso flotante y voz 🎤 a <strong>${labelDest}</strong>:
                <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:7px;">
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-dest="${dest}">📩 Abrir mensaje a ${labelDest}</button>
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-bandeja-btn">📥 Ver bandeja</button>
                </div>
            `
        };
    }

    if (!data) {
        if (/\b(como voy|resumen|pendiente|critica|pedido|incompleto|sin comentar|comision|meta|orden)\b/.test(q)) {
            return { modo: "normal", html: `Dame un segundito, ${nombre}, todavía estoy cargando tus órdenes de <strong>${areaNombre}</strong>.` };
        }
        return null;
    }

    const lista = data.ordenes || [];
    const st = data.stats || { total: lista.length, ok: 0, warn: 0, alert: 0, bo: 0, dinero: 0, dineroAlert: 0, dineroBO: 0 };
    const sinCom = data.sinCom3d || [];
    const enPedido = lista.filter(o => o.estatus_pieza === "En Pedido");
    const incompletas = lista.filter(o => o.estatus_pieza === "Llegó Incompleto");
    const piezaLlego = lista.filter(o => o.estatus_pieza === "Pieza Llegó");
    const citadas = lista.filter(o => o.estatus_pieza === "Citada");

    // 1. Búsqueda directa de orden / VIN / placas / cliente
    if (/\b(orden|buscar|busca|placas|vin|estatus de)\b/.test(q) || /\b[asnvgi]\d{3,8}\b/i.test(textoOriginal) || /^\d{4,8}$/.test(q)) {
        const ord = buscarOrdenEnTablero(q, textoOriginal);
        if (ord) return formatearFichaOrden(ord);
        if (/^[asnvgi]?\d{4,8}$/i.test(q)) {
            return { modo: "pensando", html: `No encontré la orden <strong>${escaparHtml(textoOriginal.trim().toUpperCase())}</strong> en tu tablero visible de ${areaNombre}.` };
        }
    }

    // 2. Comisión / rendimiento Siniestros (Williams)
    if (/\b(comision|comisiones|meta|objetivo|rendimiento|utilidad|aseguradora|aseguradoras|cuanto llevo|cuanto me falta)\b/.test(q)) {
        const reg = data.comisionSiniestros;
        if (!esSiniestros || !reg) {
            return esSiniestros
                ? { modo: "pensando", html: `Aún no llega la facturación de Aseguradoras desde Main para este mes, ${nombre}.` }
                : null;
        }
        const venta = Number(reg.ventaSinIva) || 0;
        const util = Number(reg.utilidad) || 0;
        const pct = Number(reg.comisionPct) || 5;
        const comEst = reg.comisionEstimada !== undefined ? Math.max(0, Number(reg.comisionEstimada) || 0) : Math.max(0, util * (pct / 100));
        const obj = Number(reg.objetivo) || 0;
        const alcance = obj > 0 ? (venta / obj) * 100 : 0;
        const falt = obj > 0 ? Math.max(0, obj - venta) : 0;
        return {
            modo: obj > 0 && alcance >= 100 ? "exito" : "hablando",
            html: `
                <strong>Tu Rendimiento · Siniestros (${escaparHtml(reg.mesNombre || reg.claveMes || "Mes actual")})</strong><br>
                • Venta S/IVA: <strong>${FMT_MXN_DEC.format(venta)}</strong>${obj > 0 ? ` (${alcance.toFixed(1)}% de ${FMT_MXN.format(obj)})` : ""}<br>
                • Utilidad generada: <strong>${FMT_MXN_DEC.format(util)}</strong><br>
                • Comisión estimada (${pct}%): <strong style="color:var(--color-ok);">${FMT_MXN_DEC.format(comEst)}</strong>
                ${obj > 0 ? `<br>• ${falt > 0 ? `Faltante a meta: <strong style="color:var(--color-error);">${FMT_MXN.format(falt)}</strong>` : "🎉 ¡Meta alcanzada!"}` : ""}
            `
        };
    }

    // 3. Sin comentario >= 3 días
    if (/\b(sin comentar|sin comentario|comentario|atrasad|3 dias)\b/.test(q)) {
        if (sinCom.length === 0) {
            return { modo: "exito", html: `¡Al cien, ${nombre}! No tienes ninguna orden con ≥ 3 días sin comentario.` };
        }
        const top = [...sinCom].sort((a, b) => b.dias - a.dias).slice(0, 6);
        const items = top.map(o => `• <strong>${escaparHtml(o.orden)}</strong> (${o.dias}d) — ${escaparHtml(o.nombre)}`).join("<br>");
        return {
            modo: "alerta",
            html: `
                <strong>Tienes ${sinCom.length} orden(es) ≥ 3 días sin comentario:</strong><br>
                ${items}${sinCom.length > 6 ? `<br>…y ${sinCom.length - 6} más.` : ""}
                <div style="margin-top:7px;">
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-filtrar-sincom-btn">🔎 Filtrar sin comentar</button>
                </div>
            `
        };
    }

    // 4. Refacciones / En Pedido / Incompleto / Pieza Llegó
    if (/\b(refaccion|refacciones|pedido|en pedido|incomplet|faltante|pieza llego|piezas|citar|citas)\b/.test(q)) {
        const lineas = [];
        if (incompletas.length > 0) {
            const ejInc = incompletas.slice(0, 3).map(o => `${escaparHtml(o.orden)}${o.detalle_incompleto ? ` (${escaparHtml(o.detalle_incompleto)})` : ""}`).join(", ");
            lineas.push(`• <strong style="color:var(--color-error);">Llegó Incompleto (${incompletas.length}):</strong> ${ejInc}`);
        }
        lineas.push(`• <strong>En Pedido:</strong> ${enPedido.length} orden(es) esperando confirmación de Refacciones.`);
        lineas.push(`• <strong style="color:#0369a1;">Pieza Llegó:</strong> ${piezaLlego.length} orden(es) listas para coordinar cita.`);
        lineas.push(`• <strong>Citadas:</strong> ${citadas.length} orden(es).`);
        return {
            modo: incompletas.length > 0 ? "alerta" : "hablando",
            html: `
                <strong>Estatus de Refacciones y Citas · ${areaNombre}</strong><br>
                ${lineas.join("<br>")}
                <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:7px;">
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-dest="refacciones:area">💬 Escribir a Refacciones</button>
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-dest="citas:control">💬 Escribir a Citas</button>
                </div>
            `
        };
    }

    // 5. Críticas >= 30 días o Back Order
    if (/\b(critica|criticas|30 dias|rojo|rojas|back order|backorder|bo|antigu)\b/.test(q)) {
        const esBo = /\b(back order|backorder|bo)\b/.test(q);
        const filtradas = (esBo ? lista.filter(o => o.semaforo === "bo") : lista.filter(o => o.semaforo === "rojo"))
            .sort((a, b) => b.dias - a.dias);
        if (filtradas.length === 0) {
            return { modo: "exito", html: `¡Excelente, ${nombre}! No tienes órdenes en ${esBo ? "Back Order (BO)" : "crítico (≥ 30 días)"} ahorita.` };
        }
        const items = filtradas.slice(0, 6).map(o =>
            `• <strong>${escaparHtml(o.orden)}</strong> (${o.semaforo === "bo" ? "BO" : `${o.dias}d`} · ${FMT_MXN.format(o.importe)}) — ${escaparHtml(o.nombre)}`
        ).join("<br>");
        return {
            modo: "alerta",
            html: `
                <strong>${esBo ? `Órdenes en Back Order (${filtradas.length})` : `Órdenes críticas ≥ 30 días (${filtradas.length})`}:</strong><br>
                ${items}${filtradas.length > 6 ? `<br>…y ${filtradas.length - 6} más.` : ""}
            `
        };
    }

    // 6. Resumen general / cómo voy hoy
    if (/\b(como voy|resumen|prioridad|prioridades|pendiente|pendientes|que hago|que me falta|hoy|tablero)\b/.test(q)) {
        const pasos = [];
        if (incompletas.length > 0) pasos.push(`• Dar seguimiento con Refacciones a <strong>${incompletas.length} pedido(s) incompleto(s)</strong>.`);
        if (sinCom.length > 0) pasos.push(`• Actualizar comentario en <strong>${sinCom.length} orden(es) ≥ 3 días</strong>.`);
        if (piezaLlego.length > 0) pasos.push(`• Coordinar con Citas <strong>${piezaLlego.length} orden(es) con Pieza Llegó</strong>.`);
        if (st.alert > 0) pasos.push(`• Revisar <strong>${st.alert} orden(es) críticas (≥ 30 días)</strong>.`);
        if (pasos.length === 0) pasos.push("¡Tablero muy limpio! Todo con seguimiento al corriente.");

        return {
            modo: (incompletas.length > 0 || sinCom.length > 0 || st.alert > 0) ? "alerta" : "exito",
            html: `
                <strong>Pulso en vivo · ${areaNombre}</strong><br>
                • Órdenes activas: <strong>${st.total}</strong> (${FMT_MXN.format(st.dinero)} S/IVA)<br>
                • Semáforo: <strong style="color:var(--color-ok);">${st.ok}</strong> verde · <strong style="color:#9a6309;">${st.warn}</strong> amarillo · <strong style="color:var(--color-error);">${st.alert}</strong> ≥30d · <strong style="color:#6d28d9;">${st.bo}</strong> BO<br>
                • Refacciones: <strong>${enPedido.length}</strong> En Pedido · <strong>${piezaLlego.length}</strong> Pieza Llegó${incompletas.length > 0 ? ` · <strong style="color:var(--color-error);">${incompletas.length} Incompletas</strong>` : ""}<br>
                <strong>Prioridades ahora:</strong><br>${pasos.join("<br>")}
                <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:7px;">
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-dest="refacciones:area">💬 Mensaje a Refacciones</button>
                    <button type="button" class="lepa-btn-accion-globo lepa-chat-msg-btn" data-dest="citas:control">💬 Mensaje a Citas</button>
                </div>
            `
        };
    }

    // 7. Saludo / Ayuda en modo Órdenes
    if (/\b(hola|buenos dias|buenas tardes|hey|que tal|gracias|ayuda|que puedes hacer)\b/.test(q)) {
        return {
            modo: "exito",
            html: `
                ¡Hola, <strong>${nombre}</strong>! Soy <strong>Lepa</strong>, tu asistente en <strong>${areaNombre}</strong>.<br>
                Puedo ayudarte al instante con:<br>
                • <strong>Tu tablero en vivo:</strong> "cómo voy hoy", "sin comentario", "críticas", "en pedido" o escribe un número de orden/VIN.<br>
                ${esSiniestros ? "• <strong>Tu comisión:</strong> \"mi comisión\" o \"avance de objetivo\".<br>" : ""}
                • <strong>Mensajes rápidos:</strong> escribe "mensaje a citas" o "mensaje a refacciones" (o usa el botón 💬 en cada orden).<br>
                • <strong>Cálculos y consultas:</strong> "iva de 4500", dudas técnicas Hyundai o un chiste 🐢👓
            `
        };
    }

    // 8. Intentar buscar nombre de cliente / placas directo
    const ordDirecta = buscarOrdenEnTablero(q, textoOriginal);
    if (ordDirecta) return formatearFichaOrden(ordDirecta);

    return null;
}

function evaluarCalculoIVA(textoNorm) {
    const pideSinIva = /\b(sin iva|quitar iva|desglosar|desglose|neto)\b/.test(textoNorm);
    const pideConIva = /\b(iva|mas iva|con iva|impuesto|calcular|calcula)\b/.test(textoNorm);
    if (!pideSinIva && !pideConIva) return null;

    const matchNum = textoNorm.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
    if (!matchNum) return null;
    const monto = parseFloat(matchNum[1]);
    if (Number.isNaN(monto) || monto <= 0) return null;

    if (pideSinIva) {
        const sub = monto / 1.16;
        const iva = monto - sub;
        return {
            modo: "hablando",
            html: `
                <strong>Desglose de IVA (16%)</strong><br>
                • Total ingresado: <strong>${FMT_MXN_DEC.format(monto)}</strong><br>
                • Subtotal sin IVA: <strong>${FMT_MXN_DEC.format(sub)}</strong><br>
                • IVA (16%): ${FMT_MXN_DEC.format(iva)}
            `
        };
    }

    const iva = monto * 0.16;
    const total = monto + iva;
    return {
        modo: "hablando",
        html: `
            <strong>Cálculo rápido (+16% IVA)</strong><br>
            • Subtotal: ${FMT_MXN_DEC.format(monto)}<br>
            • IVA (16%): ${FMT_MXN_DEC.format(iva)}<br>
            • <strong>Total con IVA: ${FMT_MXN_DEC.format(total)}</strong>
        `
    };
}

async function responderPreguntaIA(textoOriginal) {
    const q = normalizarTexto(textoOriginal);
    const contenido = await obtenerContenidoLepa();
    const res = resumenBase;
    const retrasadas = obtenerRetrasadasAhora();
    const nombre = escaparHtml(cfgAsesor.nombreCorto);

    // 1. Cálculo de IVA / Desglose en lenguaje natural
    const calcIva = evaluarCalculoIVA(q);
    if (calcIva) return calcIva;

    // 1.5 Modo Control de Órdenes (Garantías / Siniestros)
    if (cfgAsesor.modoOrdenes) {
        const respOrd = responderPreguntaOrdenes(q, textoOriginal);
        if (respOrd) return respOrd;
    }

    // 2. Búsqueda explícita de folio o cliente
    if (/\b(folio|buscar|busca|placas|estatus de|como va el cliente)\b/.test(q) || /^\d{4,8}$/.test(q)) {
        const cita = buscarCitaEnTablero(q, textoOriginal);
        if (cita) return formatearFichaCita(cita);
        if (/^\d{4,8}$/.test(q)) {
            return {
                modo: "pensando",
                html: `No encontré el folio <strong>${escaparHtml(q)}</strong> en las citas cargadas actualmente. Verifica el número o revisa si ya fue entregado.`
            };
        }
    }

    // 3. Cotizaciones / Presupuestos de Refacciones disponibles hoy
    if (/\b(cotizacion|cotizaciones|presupuesto|presupuestos|refacciones|llave|quien tiene)\b/.test(q)) {
        if (!res) return { modo: "normal", html: "Dame unos segunditos, todavía estoy cargando tus citas del tablero." };
        const lista = res.citasConCotizacionHoy;
        if (lista.length === 0) {
            return {
                modo: "normal",
                html: `Ahorita todavía no veo cotizaciones del día cargadas en Refacciones, ${nombre}. Apenas suban una nueva, te prendo el ícono 🔧 en la fila y te paso el pitazo.`
            };
        }
        const items = lista.slice(0, 6).map(c => {
            const cot = typeof window.obtenerCotizacionPorVin === "function" ? window.obtenerCotizacionPorVin(c.VIN, c.Fecha, "dia") : null;
            const totalTxt = cot?.totales?.total ? ` · <strong>${FMT_MXN.format(cot.totales.total)}</strong>` : "";
            return `• Folio <strong>${escaparHtml(c.Folio)}</strong> (${escaparHtml(c.Cliente || c.Vehiculo)})${totalTxt}`;
        }).join("<br>");
        return {
            modo: "exito",
            html: `
                <strong>¡Oye, ya tienes ${lista.length} cotización(es) del día listas 🔧!</strong><br>
                ${items}<br>
                <span class="lepa-ia-nota">Tip de compa: échales un ojo antes de recibir al cliente para llegar bien filoso a presentar el presupuesto.</span>
            `
        };
    }

    // 4. Retrasos / quién va tarde
    if (/\b(tarde|retraso|retrasad|sin llegar|falta de llegar|faltan|pendientes de llegar)\b/.test(q)) {
        if (!res) return { modo: "normal", html: "Todavía no veo citas cargadas en tu tablero." };
        if (retrasadas.length === 0) {
            const pend = res.misHoyPendientes.length;
            return {
                modo: "exito",
                html: pend > 0
                    ? `¡Todo tranquilo por acá, ${nombre}! Nadie va retrasado ahorita; solo te faltan <strong>${pend}</strong> cita(s) que llegan más al rato.`
                    : `¡Qué joya, ${nombre}! No traes ni un solo retraso hoy, todo en orden.`
            };
        }
        const items = retrasadas.slice(0, 5).map(r =>
            `• Folio <strong>${escaparHtml(r.cita.Folio)}</strong> · ${escaparHtml(r.cita.Cliente || "Cliente")} (${escaparHtml(r.cita.Hora)}, ya lleva +${r.minutos} min)`
        ).join("<br>");
        return {
            modo: "alerta",
            html: `
                <strong>¡Ojo, ${nombre}! Estos ya se pasaron más de 20 min sin llegar:</strong><br>
                ${items}<br>
                <span class="lepa-ia-nota">Mándales un WhatsApp rapidito para ver si vienen en camino y rescatarlos antes de que sean No Show.</span>
            `,
            waTexto: PLANTILLAS_WA_BASE[0].texto
        };
    }

    // 5. Sleeping Over / bitácora
    if (/\b(sleeping|bitacora|rezagad|quedaron|ayer|dias anteriores)\b/.test(q)) {
        if (!res) return { modo: "normal", html: "Aún no tengo datos del tablero cargados." };
        if (res.esControlCitas) {
            return { modo: "hablando", html: "En Control de Citas puedes ver todas las unidades de días anteriores en la pestaña <strong>Sleeping Over</strong> para coordinar seguimiento con los asesores." };
        }
        const sl = res.sleepingSinBitacora;
        if (sl.length === 0) {
            return { modo: "exito", html: `¡Muy bien, ${nombre}! Todos tus autos en <strong>Sleeping Over</strong> tienen seguimiento al día.` };
        }
        const items = sl.slice(0, 5).map(c => `• Folio <strong>${escaparHtml(c.Folio)}</strong> · ${escaparHtml(c.Cliente || c.Vehiculo)} (${escaparHtml(c.Fecha)})`).join("<br>");
        return {
            modo: "alerta",
            html: `
                <strong>Tienes ${sl.length} unidad(es) en Sleeping Over sin bitácora hoy:</strong><br>
                ${items}<br>
                <span class="lepa-ia-nota">Consejo: actualiza la bitácora antes de las 5:00 PM y avisa al cliente el estatus real para proteger tu calificación.</span>
            `
        };
    }

    // 6. Meta, Objetivos, Comisiones, Wurth, Paquete Oro
    if (/\b(meta|objetivo|comision|comisiones|alcance|cuanto me falta|cuanto llevo|wurth|paquete oro|kits|eficiencia|dinero ganado)\b/.test(q)) {
        if (res?.esControlCitas) {
            return {
                modo: "hablando",
                html: `En <strong>Control de Citas</strong> tu meta principal es mantener el <strong>No Show ≤ 5%</strong>. Actualmente el mes va en <strong>${res.pctNoShowMes}%</strong> (${res.noShowMes} de ${res.misMesTotal} citas).`
            };
        }
        if (!cacheObjetivo) {
            return { modo: "pensando", html: "Todavía no llegan los datos de <strong>Objetivos/Comisiones</strong> del mes. Entra al apartado <em>Objetivo</em> o espera unos segundos a que sincronice." };
        }
        const diasHab = calcularDiasRestantesMes();
        const ventaDiaria = cacheObjetivo.faltante > 0 ? Math.ceil(cacheObjetivo.faltante / diasHab) : 0;
        const consejos = [];
        if (cacheObjetivo.pctPaqueteOro < 50) consejos.push("ofrece <strong>aceite sintético 5W30</strong> en los mantenimientos de hoy para subir Paquete Oro");
        if (cacheObjetivo.pctWurth < 60) consejos.push("suma <strong>kits Wurth</strong> en servicios preventivos (cada kit suma directo a tu bono)");
        if (res?.citasConCotizacionHoy?.length > 0) consejos.push(`tienes <strong>${res.citasConCotizacionHoy.length} auto(s) hoy con presupuesto listo 🔧</strong> — enfócate en autorizarlos`);

        return {
            modo: cacheObjetivo.faltante === 0 ? "exito" : "hablando",
            html: `
                <strong>Diagnóstico de tu Meta · ${nombre}</strong><br>
                • Alcance actual: <strong>${cacheObjetivo.alcance.toFixed(1)}%</strong> (${FMT_MXN.format(cacheObjetivo.venta)} / ${FMT_MXN.format(cacheObjetivo.objetivo)})<br>
                • Faltante: <strong style="color:${cacheObjetivo.faltante === 0 ? "var(--color-ok)" : "var(--color-error)"};">${FMT_MXN.format(cacheObjetivo.faltante)}</strong>${ventaDiaria > 0 ? ` (~${FMT_MXN.format(ventaDiaria)}/día en ${diasHab} días hábiles)` : " ¡Meta superada!"}<br>
                • Comisión estimada: <strong style="color:var(--color-ok);">${FMT_MXN.format(cacheObjetivo.comisionTotal)}</strong> (Sábana ${FMT_MXN.format(cacheObjetivo.comisionSabana)} + Wurth ${FMT_MXN.format(cacheObjetivo.bonoWurth)})<br>
                • Eficiencia Wurth: <strong>${cacheObjetivo.pctWurth.toFixed(0)}%</strong> (${cacheObjetivo.totalKits} kits) · Paquete Oro: <strong>${cacheObjetivo.pctPaqueteOro.toFixed(0)}%</strong>
                ${consejos.length > 0 ? `<br><span class="lepa-ia-nota">Plan de acción: ${consejos.join("; ")}.</span>` : ""}
            `
        };
    }

    // 7. No Show
    if (/\b(no show|noshow|inasistencia|no asistio|cancelacion|amarilla|amarillas)\b/.test(q)) {
        if (!res) return { modo: "normal", html: "Aún no hay datos de citas cargados." };
        const pct = parseFloat(res.pctNoShowMes);
        const alerta = pct > 5;
        let extra = "";
        if (res.esControlCitas && res.noShowIncompletos.length > 0) {
            extra = `<br>• Tienes <strong>${res.noShowIncompletos.length} fila(s) amarilla(s)</strong> sin motivo o fecha de reagendo.`;
        }
        return {
            modo: alerta ? "alerta" : "exito",
            html: `
                <strong>Análisis de No Show (${res.mesActual})</strong><br>
                • Acumulado: <strong>${res.noShowMes} citas (${res.pctNoShowMes}%)</strong> · Meta ≤ 5%${extra}<br>
                <span class="lepa-ia-nota">Tip: confirmar 24 h antes por WhatsApp y contactar a los 15 min de retraso reduce hasta 40% los No Show.</span>
            `,
            waTexto: PLANTILLAS_WA_BASE[5].texto
        };
    }

    // 8. Resumen operativo / Cómo voy hoy / Prioridades / Qué hago
    if (/\b(como voy|resumen|prioridad|prioridades|pendiente|pendientes|que hago|que me falta|agenda|hoy|tablero)\b/.test(q)) {
        if (!res) return { modo: "normal", html: "Aún estoy esperando la sincronización de citas con Firebase." };
        const pasos = [];
        if (retrasadas.length > 0) pasos.push(`1. Atender <strong>${retrasadas.length} retraso(s) +20m</strong> (Folio ${escaparHtml(retrasadas[0].cita.Folio)}).`);
        if (res.esControlCitas && res.noShowIncompletos.length > 0) pasos.push(`• Completar <strong>${res.noShowIncompletos.length} fila(s) amarilla(s)</strong> en No Show.`);
        if (!res.esControlCitas && res.citasConCotizacionHoy.length > 0) pasos.push(`• Revisar <strong>${res.citasConCotizacionHoy.length} cotización(es) lista(s) 🔧</strong> de hoy para cierre adicional.`);
        if (!res.esControlCitas && res.sleepingSinBitacora.length > 0) pasos.push(`• Actualizar bitácora de <strong>${res.sleepingSinBitacora.length} Sleeping Over</strong>.`);
        if (pasos.length === 0) pasos.push("¡Todo bajo control! Aprovecha para documentar Ventas Perdidas y dar seguimiento a clientes en espera.");

        return {
            modo: retrasadas.length > 0 ? "alerta" : "hablando",
            html: `
                <strong>Tu pulso en vivo (${escaparHtml(res.maxDateStr)})</strong><br>
                • Recibidas hoy: <strong>${res.asisHoy} de ${res.misHoy.length}</strong> · Por confirmar: <strong>${res.misHoyPendientes.length}</strong><br>
                • No Show mes: <strong>${res.noShowMes} (${res.pctNoShowMes}%)</strong>${!res.esControlCitas ? ` · ${escaparHtml(cfgAsesor.nombreCompaneroCorto)}: <strong>${res.compAsis}/${res.compHoy.length}</strong>` : ""}<br>
                <strong>Prioridades sugeridas ahora:</strong><br>
                ${pasos.join("<br>")}
            `
        };
    }

    // 9. Redacción de mensajes WhatsApp
    if (/\b(whatsapp|mensaje|redact|escribirle|avisar|texto para)\b/.test(q)) {
        const plantillas = contenido?.PLANTILLAS_WA || PLANTILLAS_WA_BASE;
        let elegida = plantillas[0];
        if (/\b(retras|demor|tard|hora promesa)\b/.test(q)) elegida = plantillas.find(p => p.id === "retraso") || plantillas[0];
        else if (/\b(presupuest|cotizac|adicional|autoriz)\b/.test(q)) elegida = plantillas.find(p => p.id === "presupuesto") || plantillas[0];
        else if (/\b(listo|entreg|recog|termin)\b/.test(q)) elegida = plantillas.find(p => p.id === "listo") || plantillas[0];
        else if (/\b(no show|noshow|reagend|falto)\b/.test(q)) elegida = plantillas.find(p => p.id === "noshow") || plantillas[0];
        else if (/\b(proceso|rampa|taller)\b/.test(q)) elegida = plantillas.find(p => p.id === "proceso") || plantillas[0];

        return {
            modo: "hablando",
            html: `<strong>Mensaje sugerido (${escaparHtml(elegida.titulo)}):</strong><br><em>“${escaparHtml(elegida.texto)}”</em>`,
            waTexto: elegida.texto
        };
    }

    // 10. Guías de mantenimiento por kilometraje (10k, 20k, 40 mil, etc.)
    const matchKm = q.match(/\b(10|20|30|40|50|60|70|80|90|100)\s*(?:k|mil|000|,000)?\b/);
    if (matchKm && /\b(servicio|mant|mantenimiento|km|kilomet|incluye|toca|que lleva|guia)\b/.test(q)) {
        const kmNum = parseInt(matchKm[1], 10);
        const guias = contenido?.GUIAS_MANTENIMIENTO_HYUNDAI || {};
        const guia = guias[kmNum] || guias[kmNum >= 80 ? 80 : 40];
        if (guia) {
            return {
                modo: "hablando",
                html: `
                    <strong>${escaparHtml(guia.titulo)}</strong><br>
                    • <strong>Base:</strong> ${escaparHtml(guia.incluye)}<br>
                    • <strong>Adicionales recomendados:</strong> ${escaparHtml(guia.adicionales)}
                `
            };
        }
    }

    // 11. Coaching de objeciones y atención a clientes difíciles
    if (contenido?.GUIAS_OBJECIONES) {
        const objMatch = contenido.GUIAS_OBJECIONES.find(g => g.claves.some(c => q.includes(c)));
        if (objMatch && /\b(cliente|objecion|dice|quiere|rechaz|molest|enojad|caro|precio|pensar|prisa|afuera|taller|convenc|vender|ofrecer|retraso|backorder|queja|como le digo|ayuda con)\b/.test(q)) {
            return {
                modo: "hablando",
                html: `<strong>${escaparHtml(objMatch.titulo)}</strong><br>${objMatch.guion.map(l => escaparHtml(l)).join("<br>")}`
            };
        }
    }

    // 12. Diagnóstico / explicación sencilla de síntomas mecánicos
    if (contenido?.GUIAS_DIAGNOSTICO_SINTOMAS) {
        const diagMatch = contenido.GUIAS_DIAGNOSTICO_SINTOMAS.find(g => g.claves.some(c => q.includes(c)));
        if (diagMatch) {
            return {
                modo: "hablando",
                html: `
                    <strong>Orientación técnica: ${escaparHtml(diagMatch.sintoma)}</strong><br>
                    • <strong>Cómo explicarlo:</strong> ${escaparHtml(diagMatch.explicacion)}<br>
                    • <strong>Qué ofrecer:</strong> ${escaparHtml(diagMatch.recomendacion)}
                `
            };
        }
    }

    // 13. Fichas de modelos Hyundai y garantía
    if (contenido?.FICHAS_MODELOS_HYUNDAI) {
        const modMatch = contenido.FICHAS_MODELOS_HYUNDAI.find(m => m.claves.some(c => q.includes(c)));
        if (modMatch) {
            return {
                modo: "hablando",
                html: `<strong>${escaparHtml(modMatch.nombre)}</strong><br>${escaparHtml(modMatch.info)}`
            };
        }
    }

    if (/\b(garantia|garantias)\b/.test(q)) {
        return {
            modo: "hablando",
            html: `<strong>Garantía Hyundai México:</strong> 5 años o 100,000 km de defensa a defensa (lo que ocurra primero). Recuerda verificar siempre historial de mantenimientos y campañas vigentes.`
        };
    }

    // 14. Clima y noticias
    if (/\b(clima|calor|lluvia|norte|viento|temperatura|tiempo)\b/.test(q)) {
        return {
            modo: climaCoatza.esNorte ? "norte" : (climaCoatza.esCalor ? "calor" : "normal"),
            html: `<strong>Clima en Coatzacoalcos:</strong><br>${escaparHtml(climaCoatza.texto)}`
        };
    }

    if (/\b(noticia|noticias|coatza hoy)\b/.test(q)) {
        return noticiaCoatza
            ? {
                modo: "hablando",
                html: `<strong>Noticia local de hoy:</strong><br><a href="${escaparHtml(noticiaCoatza.link)}" target="_blank" rel="noopener" class="lepa-link-noticia">📰 ${escaparHtml(noticiaCoatza.titulo)}</a>`
            }
            : { modo: "normal", html: "Por ahora no pude cargar noticias locales, pero en cuanto haya conexión lo reviso." };
    }

    // 15. Chiste, dato Hyundai o tip aleatorio
    if (/\b(chiste|risa|broma)\b/.test(q)) {
        return { modo: "chiste", html: `<strong>¡Ahí te va uno! 🐢👓</strong><br>${escaparHtml(obtenerChisteAleatorioLepa())}` };
    }

    if (/\b(dato|curioso|hyundai)\b/.test(q) && contenido?.DATOS_CURIOSOS_HYUNDAI) {
        const dato = contenido.DATOS_CURIOSOS_HYUNDAI[Math.floor(Math.random() * contenido.DATOS_CURIOSOS_HYUNDAI.length)];
        return { modo: "hablando", html: escaparHtml(dato) };
    }

    if (/\b(tip|consejo|frase|motivacion|motiva)\b/.test(q) && contenido) {
        const pool = [...contenido.TIPS_MECANICA, ...contenido.FRASES_AMIGABLES, ...contenido.DATOS_CURIOSOS_HYUNDAI];
        const tip = pool[Math.floor(Math.random() * pool.length)];
        return { modo: "hablando", html: escaparHtml(tip.replaceAll("{nombre}", cfgAsesor.nombreCorto)) };
    }

    // 16. Intentar buscar si escribió directamente el nombre de un cliente o placa de hoy
    const citaDirecta = buscarCitaEnTablero(q, textoOriginal);
    if (citaDirecta) return formatearFichaCita(citaDirecta);

    // 17. Saludo / Ayuda general
    if (/\b(hola|buenos dias|buenas tardes|hey|que tal|gracias|ayuda|que puedes hacer)\b/.test(q)) {
        return {
            modo: "exito",
            html: `
                ¡Hola, <strong>${nombre}</strong>! Soy <strong>Lepa</strong>, tu asistente inteligente en Hyundai Coatza.<br>
                Puedo orientarte al instante con:<br>
                • <strong>Tu tablero en vivo:</strong> "cómo voy hoy", "quién va tarde", "quién tiene cotización", o escribe un número de folio.<br>
                • <strong>Metas y comisiones:</strong> "cómo voy en meta", "cuánto me falta".<br>
                • <strong>Ventas y clientes:</strong> "el cliente dice que está caro", "cliente molesto", "guía servicio 40k", "vibra al frenar".<br>
                • <strong>Cálculos y mensajes:</strong> "iva de 2850", "mensaje de retraso".
            `
        };
    }

    // 18. Consulta inteligente en vivo con Gemini + Google Search (si no está en el tablero local)
    const rolPersona = cfgAsesor.modoOrdenes
        ? (cfgAsesor.rolOrdenes === "siniestros" ? "Siniestros / Hojalatería y Pintura Hyundai" : "Garantías Hyundai")
        : (resumenBase?.esControlCitas ? "Control de Citas" : "Asesor de Servicio Hyundai");
    const respGemini = await consultarLepaGemini({
        pregunta: textoOriginal,
        rol: rolPersona,
        nombre: cfgAsesor.nombreCorto
    });
    if (respGemini) {
        return { modo: respGemini.modo || "hablando", html: respGemini.html };
    }

    return {
        modo: "pensando",
        html: `No encontré ese dato en tu tablero. Puedes preguntarme por un <strong>folio</strong>, <strong>meta</strong>, <strong>objeciones</strong>, <strong>IVA</strong> o un <strong>chiste</strong> 🐢👓`
    };
}
// #endregion

// #region 6. INTERFAZ DOM, CHAT IA, TRIVIA Y EVENTOS (DELEGADOS)

function obtenerChipsSugeridos() {
    if (cfgAsesor.modoOrdenes) {
        const esSin = cfgAsesor.rolOrdenes === "siniestros";
        const chipsOrd = ["¿Cómo voy hoy?"];
        if (esSin) chipsOrd.push("Mi comisión Siniestros");
        const inc = (cacheOrdenesLepa?.ordenes || []).filter(o => o.estatus_pieza === "Llegó Incompleto").length;
        const llego = (cacheOrdenesLepa?.ordenes || []).filter(o => o.estatus_pieza === "Pieza Llegó").length;
        if (inc > 0) chipsOrd.push("Llegó Incompleto");
        else if (llego > 0) chipsOrd.push("Pieza Llegó");
        else chipsOrd.push("En Pedido / Refacciones");
        if ((cacheOrdenesLepa?.sinCom3d || []).length > 0) chipsOrd.push("Sin comentario ≥3 días");
        else chipsOrd.push("Críticas ≥30 días");
        chipsOrd.push("Mensaje a Refacciones");
        chipsOrd.push("Mensaje a Citas");
        return chipsOrd.slice(0, 5);
    }

    const chips = [];
    const retrasadas = obtenerRetrasadasAhora();
    if (retrasadas.length > 0) chips.push("¿Quién va tarde?");
    if (resumenBase && !resumenBase.esControlCitas && resumenBase.citasConCotizacionHoy.length > 0) {
        chips.push("¿Quién tiene cotización?");
    }
    chips.push("¿Cómo voy hoy?");
    if (resumenBase?.esControlCitas) {
        chips.push("No Show del mes");
        chips.push("Cliente dice está caro");
        chips.push("Mensaje confirmar cita");
        chips.push("😂 Cuéntame un chiste");
    } else {
        chips.push("¿Cómo voy en meta?");
        chips.push("Sleeping Over");
        chips.push("Guía servicio 40k");
        chips.push("😂 Cuéntame un chiste");
    }
    return chips.slice(0, 5);
}

function renderizarChipsChat() {
    if (!ui.chatChips) return;
    ui.chatChips.innerHTML = obtenerChipsSugeridos()
        .map(txt => `<button type="button" class="lepa-chip" data-q="${escaparHtml(txt)}">${escaparHtml(txt)}</button>`)
        .join("");
}

function agregarMensajeChat(rol, htmlContenido, opciones = {}) {
    if (!ui.chatMensajes) return null;
    const fila = document.createElement("div");
    fila.className = `lepa-msg lepa-msg-${rol}`;

    if (rol === "ia") {
        const modo = opciones.modo || "hablando";
        const btnCopiar = opciones.waTexto
            ? `<button type="button" class="lepa-msg-copiar" data-copy="${escaparHtml(opciones.waTexto)}">📋 Copiar WhatsApp</button>`
            : "";
        fila.innerHTML = `
            <span class="lepa-msg-avatar lepa-msg-avatar-ia" data-modo="${modo}">${generarSvgLepa(modo, 32, estiloAvatarActual, false)}</span>
            <div class="lepa-msg-globo">
                <div class="lepa-msg-cuerpo">${htmlContenido}</div>
                ${btnCopiar}
            </div>
        `;
    } else {
        fila.innerHTML = `
            <div class="lepa-msg-globo">${escaparHtml(htmlContenido)}</div>
            <span class="lepa-msg-avatar lepa-msg-avatar-user">${escaparHtml(obtenerIniciales(cfgAsesor.nombreCorto))}</span>
        `;
    }

    ui.chatMensajes.appendChild(fila);
    ui.chatMensajes.scrollTop = ui.chatMensajes.scrollHeight;
    return fila;
}

function iniciarSaludoChat() {
    if (chatInicializado || !ui.chatMensajes) return;
    chatInicializado = true;
    ui.chatMensajes.innerHTML = "";
    const saludo = cfgAsesor.modoOrdenes
        ? `¡Qué onda, <strong>${escaparHtml(cfgAsesor.nombreCorto)}</strong>! Aquí anda <strong>Lepa</strong> contigo en <strong>${cfgAsesor.rolOrdenes === "siniestros" ? "Siniestros / HyP" : "Garantías"}</strong>. Pregúntame cómo vas hoy, busca cualquier orden o VIN, revisa pedidos con Refacciones, manda avisos a Citas o saca cuentas con IVA.`
        : `¡Qué onda, <strong>${escaparHtml(cfgAsesor.nombreCorto)}</strong>! Aquí anda <strong>Lepa</strong> contigo. Pregúntame lo que necesites: cómo vas hoy, metas, cotizaciones del día, cómo responderle a un cliente o hasta sacar cuentas con IVA.`;
    agregarMensajeChat("ia", saludo, { modo: "exito" });
    renderizarChipsChat();
}

async function enviarPreguntaChat(texto) {
    const limpio = String(texto || "").trim();
    if (!limpio || !ui.chatMensajes) return;

    agregarMensajeChat("user", limpio);
    if (ui.chatInput) ui.chatInput.value = "";

    actualizarAvataresLepa("pensando");
    if (ui.estadoIa) ui.estadoIa.innerText = "Analizando tu consulta...";
    const pensandoEl = agregarMensajeChat("ia", `<span class="lepa-typing">Pensando<span>.</span><span>.</span><span>.</span></span>`, { modo: "pensando" });

    const [respuesta] = await Promise.all([
        responderPreguntaIA(limpio),
        new Promise(r => setTimeout(r, 260))
    ]);

    if (pensandoEl) pensandoEl.remove();
    agregarMensajeChat("ia", respuesta.html, { modo: respuesta.modo, waTexto: respuesta.waTexto });

    actualizarAvataresLepa(respuesta.modo === "exito" ? "exito" : null);
    actualizarSubtituloEstado();
    renderizarChipsChat();
}

function actualizarSubtituloEstado() {
    if (!ui.estadoIa) return;
    if (cfgAsesor.modoOrdenes) {
        if (!cacheOrdenesLepa) {
            ui.estadoIa.innerText = "Sincronizando órdenes...";
            return;
        }
        const total = cacheOrdenesLepa.stats?.total ?? (cacheOrdenesLepa.ordenes?.length || 0);
        const sinCom = cacheOrdenesLepa.sinCom3d?.length || 0;
        ui.estadoIa.innerText = sinCom > 0
            ? `${total} órdenes · ${sinCom} sin comentar (≥3d)`
            : `${total} órdenes activas · En vivo`;
        return;
    }
    if (!resumenBase) {
        ui.estadoIa.innerText = "Sincronizando tablero...";
        return;
    }
    const retrasadas = obtenerRetrasadasAhora().length;
    const cotHoy = resumenBase.citasConCotizacionHoy.length;
    if (retrasadas > 0) {
        ui.estadoIa.innerText = `${retrasadas} retraso(s) por atender · En vivo`;
    } else if (!resumenBase.esControlCitas && cotHoy > 0) {
        ui.estadoIa.innerText = `${cotHoy} cotización(es) lista(s) hoy · En vivo`;
    } else {
        ui.estadoIa.innerText = "En línea · Listo para orientarte";
    }
}

function abrirOCerrarBurbujasLepa(forzarAbrir = null) {
    if (!ui.menuBurbujas) return;
    const abrir = forzarAbrir === null ? !ui.menuBurbujas.classList.contains("abierto") : forzarAbrir;

    if (abrir) {
        if (ui.panel && !ui.panel.classList.contains("oculto")) {
            ui.panel.classList.add("oculto");
        }
        if (ui.globo) ui.globo.classList.add("oculto");
        traerLepaParaHablar(false, "saludar");
        fijarEstadoMascota("panel");
        ui.menuBurbujas.classList.add("abierto");
    } else {
        ui.menuBurbujas.classList.remove("abierto");
        actualizarAvataresLepa();
        if (ui.panel && ui.panel.classList.contains("oculto") && ui.globo && ui.globo.classList.contains("oculto")) {
            vidaLepa.timerOcultar = setTimeout(() => esconderLepaSuave(), 900);
        }
    }
}

function abrirOCerrarPanelLepa(forzarAbrir = null) {
    if (!ui.panel) return;
    const abrir = forzarAbrir === null ? ui.panel.classList.contains("oculto") : forzarAbrir;
    if (ui.menuBurbujas) ui.menuBurbujas.classList.remove("abierto");
    ui.panel.classList.toggle("oculto", !abrir);

    if (abrir) {
        traerLepaParaHablar(false);
        fijarEstadoMascota("panel");
        if (ui.globo) ui.globo.classList.add("oculto");
        iniciarSaludoChat();
        renderizarChipsChat();
        actualizarSubtituloEstado();
        setTimeout(() => ui.chatInput?.focus(), 60);
    } else {
        actualizarAvataresLepa();
        vidaLepa.timerOcultar = setTimeout(() => esconderLepaSuave(), 1200);
    }
}

function construirInterfazLepa() {
    if (document.getElementById("lepaEscenario")) return;

    document.body.insertAdjacentHTML("beforeend", `
        <!-- Escenario vivo sobre el riel inferior -->
        <div class="lepa-escenario" id="lepaEscenario">
            <div class="lepa-actor" id="lepaActor">
                <div class="lepa-globo-comic oculto" id="lepaBurbuja">
                    <div class="lepa-globo-texto" id="lepaBurbujaTexto"></div>
                    <div class="lepa-globo-acciones">
                        <button type="button" class="lepa-btn-accion-globo oculto" id="lepaBtnAccionGlobo"></button>
                        <button type="button" class="lepa-btn-chat-mini" id="lepaBtnAbrirChatGlobo" title="Platicar con Lepa">💬</button>
                        <button type="button" class="lepa-btn-leido" id="lepaBtnLeido">✓ Va</button>
                    </div>
                </div>

                <!-- Burbujas difuminadas radiales alrededor de Lepa -->
                <div class="lepa-burbujas-menu" id="lepaMenuBurbujas" aria-label="Menú rápido de Lepa">
                    <button type="button" class="lepa-burbuja-item" id="lepaBurbujaChat" style="--bx:-24px; --by:-112px;" title="Abrir Chat IA de Lepa">
                        <span class="lepa-burbuja-icono">💬</span>
                        <span class="lepa-burbuja-lbl">Chat IA</span>
                    </button>
                    <button type="button" class="lepa-burbuja-item" id="lepaBurbujaMensajes" style="--bx:48px; --by:-122px;" title="Mensajes vía Lepa">
                        <span class="lepa-burbuja-icono">📩</span>
                        <span class="lepa-burbuja-lbl">Mensajes</span>
                    </button>
                    <button type="button" class="lepa-burbuja-item reservada" style="--bx:106px; --by:-82px;" title="Espacio reservado" disabled>
                        <span class="lepa-burbuja-icono">＋</span>
                        <span class="lepa-burbuja-lbl">Próximo</span>
                    </button>
                    <button type="button" class="lepa-burbuja-item reservada" style="--bx:120px; --by:-14px;" title="Espacio reservado" disabled>
                        <span class="lepa-burbuja-icono">＋</span>
                        <span class="lepa-burbuja-lbl">Próximo</span>
                    </button>
                </div>

                <button type="button" class="lepa-personaje escondido" id="lepaPersonaje" title="Clic para ver opciones de Lepa">
                    <span id="lepaPersonajeSvg">${generarSvgLepa("normal", 94, estiloAvatarActual, true)}</span>
                    <span class="lepa-badge oculto" id="lepaBadge">0</span>
                </button>
            </div>
        </div>

        <!-- Caparazón en la esquina: al darle clic sale Lepa -->
        <button type="button" class="lepa-llamador visible" id="lepaLlamador" title="Clic en el caparazón para que salga Lepa">
            <span id="lepaLlamadorSvg">${generarSvgOrejasLlamador(estiloAvatarActual)}</span>
            <span class="lepa-badge oculto" id="lepaBadgeLlamador">0</span>
        </button>

        <div class="lepa-panel-interactivo oculto" id="lepaPanelInteractivo" role="dialog" aria-label="Chat IA de Lepa">
            <div class="lepa-panel-head">
                <div class="lepa-head-identidad">
                    <span class="lepa-head-avatar" id="lepaHeaderAvatar">${generarSvgLepa("normal", 50, estiloAvatarActual, false)}</span>
                    <div>
                        <div class="lepa-head-titulo">
                            <strong>Lepa</strong>
                            <span class="lepa-ia-pill">IA</span>
                        </div>
                        <div class="lepa-head-estado" id="lepaEstadoIa">En línea · Lista para orientarte</div>
                    </div>
                </div>
                <button type="button" id="lepaCerrarPanel" class="lepa-btn-cerrar" title="Cerrar">✕</button>
            </div>

            <!-- Chat IA directo -->
            <div class="lepa-tab-body" id="ltab-ia">
                <div class="lepa-chat-mensajes" id="lepaChatMensajes"></div>
                <div class="lepa-chat-chips" id="lepaChatChips"></div>
                <form class="lepa-chat-form" id="lepaChatForm" autocomplete="off">
                    <input type="text" id="lepaChatInput" class="lepa-chat-input" placeholder="Pregúntale a Lepa (ej. cómo voy, iva de 2500...)">
                    <button type="submit" class="lepa-chat-send" title="Enviar">➤</button>
                </form>
            </div>
        </div>
    `);

    // Cachear referencias DOM
    ui.actor = document.getElementById("lepaActor");
    ui.personaje = document.getElementById("lepaPersonaje");
    ui.personajeSvg = document.getElementById("lepaPersonajeSvg");
    ui.menuBurbujas = document.getElementById("lepaMenuBurbujas");
    ui.llamador = document.getElementById("lepaLlamador");
    ui.llamadorSvg = document.getElementById("lepaLlamadorSvg");
    ui.badge = document.getElementById("lepaBadge");
    ui.badgeLlamador = document.getElementById("lepaBadgeLlamador");
    ui.globo = document.getElementById("lepaBurbuja");
    ui.burbuja = ui.globo;
    ui.burbujaTexto = document.getElementById("lepaBurbujaTexto");
    ui.btnAccionGlobo = document.getElementById("lepaBtnAccionGlobo");
    ui.btnLeido = document.getElementById("lepaBtnLeido");
    ui.headerAvatar = document.getElementById("lepaHeaderAvatar");
    ui.panel = document.getElementById("lepaPanelInteractivo");
    ui.estadoIa = document.getElementById("lepaEstadoIa");
    ui.chatMensajes = document.getElementById("lepaChatMensajes");
    ui.chatChips = document.getElementById("lepaChatChips");
    ui.chatForm = document.getElementById("lepaChatForm");
    ui.chatInput = document.getElementById("lepaChatInput");

    // Posición inicial escondido dentro de su caparazón
    vidaLepa.x = 64;
    vidaLepa.y = 126;
    aplicarTransformActor();

    // Clic en el caparazón o en Lepa -> despliega las burbujas difuminadas alrededor
    ui.llamador.addEventListener("click", (e) => {
        e.stopPropagation();
        abrirOCerrarBurbujasLepa(true);
    });
    ui.personaje.addEventListener("click", (e) => {
        e.stopPropagation();
        if (ui.panel && !ui.panel.classList.contains("oculto")) {
            abrirOCerrarPanelLepa(false);
        } else {
            abrirOCerrarBurbujasLepa();
        }
    });

    // Burbuja 1: Chat IA
    document.getElementById("lepaBurbujaChat")?.addEventListener("click", (e) => {
        e.stopPropagation();
        abrirOCerrarPanelLepa(true);
    });

    // Burbuja 2: Mensajes vía Lepa
    document.getElementById("lepaBurbujaMensajes")?.addEventListener("click", (e) => {
        e.stopPropagation();
        abrirOCerrarBurbujasLepa(false);
        abrirBandejaAsesor();
    });

    // Cerrar burbujas si hacen clic fuera de Lepa
    document.addEventListener("click", (e) => {
        if (!ui.menuBurbujas?.classList.contains("abierto")) return;
        if (e.target.closest("#lepaActor") || e.target.closest("#lepaLlamador")) return;
        abrirOCerrarBurbujasLepa(false);
    });

    document.getElementById("lepaBtnAbrirChatGlobo").addEventListener("click", () => abrirOCerrarPanelLepa(true));
    document.getElementById("lepaCerrarPanel").addEventListener("click", () => abrirOCerrarPanelLepa(false));

    // Reacción al pasar el mouse: frena la caminata y te saluda
    ui.personaje.addEventListener("mouseenter", () => {
        vidaLepa.hoverPausa = true;
        if (vidaLepa.estado === "caminando") {
            ui.personaje.classList.remove("caminando");
            ui.personaje.classList.add("saludando");
            actualizarAvataresLepa("saludar", true);
        }
    });
    ui.personaje.addEventListener("mouseleave", () => {
        vidaLepa.hoverPausa = false;
        if (vidaLepa.estado === "caminando") {
            ui.personaje.classList.remove("saludando");
            ui.personaje.classList.add("caminando");
            actualizarAvataresLepa("normal", true);
        }
    });

    // Chat IA submit + chips + botón copiar en respuestas
    ui.chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        enviarPreguntaChat(ui.chatInput.value);
    });

    ui.chatChips.addEventListener("click", (e) => {
        const chip = e.target.closest(".lepa-chip");
        if (chip) enviarPreguntaChat(chip.dataset.q);
    });

    ui.chatMensajes.addEventListener("click", async (e) => {
        const btnMsg = e.target.closest(".lepa-chat-msg-btn");
        if (btnMsg) {
            const ordCode = btnMsg.dataset.ord || "";
            const dest = btnMsg.dataset.dest || "";
            const ordObj = ordCode && cacheOrdenesLepa?.ordenes
                ? cacheOrdenesLepa.ordenes.find(o => o.orden === ordCode)
                : null;
            const ctx = ordObj
                ? {
                    orden: ordObj.orden,
                    letra: ordObj.letra,
                    Cliente: ordObj.nombre,
                    Placas: ordObj.placas,
                    vin: ordObj.vin,
                    asesor: ordObj.asesor,
                    estatus_pieza: ordObj.estatus_pieza
                }
                : null;
            abrirModalMensajeAsesor(ctx, dest);
            return;
        }
        const btnBand = e.target.closest(".lepa-chat-bandeja-btn");
        if (btnBand) {
            abrirBandejaAsesor();
            return;
        }
        const btnSinCom = e.target.closest(".lepa-chat-filtrar-sincom-btn");
        if (btnSinCom) {
            cacheOrdenesLepa?.onFiltrarSinCom?.();
            abrirOCerrarPanelLepa(false);
            return;
        }
        const btn = e.target.closest(".lepa-msg-copiar");
        if (!btn) return;
        const ok = await copiarAlPortapapeles(btn.dataset.copy || "");
        const orig = btn.innerText;
        btn.innerText = ok ? "✓ Copiado" : "No se pudo copiar";
        setTimeout(() => { btn.innerText = orig; }, 1600);
    });

    ui.btnAccionGlobo?.addEventListener("click", () => {
        const fn = accionGloboActual;
        accionGloboActual = null;
        alertaActualId = null;
        alertaClaveActual = null;
        ui.btnAccionGlobo.classList.add("oculto");
        ui.globo.classList.add("oculto");
        esconderLepaSuave();
        if (typeof fn === "function") fn();
    });

    // Globo de cómic: si ignoran un pendiente real, sube el contador de fase progresiva
    ui.btnLeido.addEventListener("click", () => {
        if (alertaActualId === "aviso_objetivos_v1" && cfgAsesor.id) {
            localStorage.setItem(`lepa_aviso_objetivos_v1_${cfgAsesor.id}`, "confirmado");
        } else if (alertaClaveActual) {
            const veces = registrarIgnorado(alertaClaveActual);
            enfriamientoAlertas.set(alertaClaveActual, Date.now() + 10 * 60 * 1000);
            faseEnojoActual = calcularFasePorIgnorados(veces).fase;
        } else {
            marcarLeidoHoy(alertaActualId);
        }
        alertaActualId = null;
        alertaClaveActual = null;
        accionGloboActual = null;
        if (ui.btnAccionGlobo) ui.btnAccionGlobo.classList.add("oculto");
        ui.btnLeido.innerText = "✓ Va";
        ui.globo.classList.add("oculto");
        evaluarAlertasOperativas(false);
        setTimeout(() => esconderLepaSuave(), 900);
    });
}
// #endregion

// #region 7. GLOBO DE CÓMIC, TRIVIAS SIN REPETICIÓN Y PANEL PULSO

function mostrarBurbuja(htmlTexto, idUnico = null, esUrgente = false, traerAlFrente = true, modoForzado = null, claveEscalado = null, accionExtra = null) {
    if (estaEnSilencio() && !accionExtra?.forzarMostrar) return;
    alertaActualId = idUnico;
    alertaClaveActual = claveEscalado;
    accionGloboActual = typeof accionExtra?.onClick === "function" ? accionExtra.onClick : null;
    if (!ui.globo || !ui.burbujaTexto) return;
    if (ui.menuBurbujas) ui.menuBurbujas.classList.remove("abierto");

    if (ui.btnAccionGlobo) {
        if (accionGloboActual && accionExtra?.label) {
            ui.btnAccionGlobo.textContent = accionExtra.label;
            ui.btnAccionGlobo.classList.remove("oculto");
        } else {
            ui.btnAccionGlobo.classList.add("oculto");
            ui.btnAccionGlobo.textContent = "";
        }
    }

    if (traerAlFrente) traerLepaParaHablar(esUrgente, modoForzado);

    ui.burbujaTexto.innerHTML = htmlTexto;
    ui.globo.classList.toggle("urgente", esUrgente && (faseEnojoActual >= 2 || modoForzado === "enojada"));
    ui.globo.classList.remove("oculto");
    requestAnimationFrame(() => ajustarPosicionGlobo());

    // Si es un mensaje casual/chiste (sin claveEscalado ni urgente ni botón interactivo), Lepa se despide sola a los 12s
    if (!esUrgente && !idUnico && !claveEscalado && !accionGloboActual && traerAlFrente) {
        if (vidaLepa.timerOcultar) clearTimeout(vidaLepa.timerOcultar);
        vidaLepa.timerOcultar = setTimeout(() => {
            if (vidaLepa.hoverPausa || (ui.panel && !ui.panel.classList.contains("oculto"))) return;
            ui.globo.classList.add("oculto");
            actualizarAvataresLepa();
            esconderLepaSuave();
        }, 12000);
    }
}

function mostrarChisteEspontaneo(forzar = false) {
    if (!forzar && (document.hidden || estaEnSilencio() || hayAlertasActivas)) return;
    if (!forzar && ui.panel && !ui.panel.classList.contains("oculto")) return;
    if (!forzar && ui.globo && !ui.globo.classList.contains("oculto")) return;
    const chiste = obtenerChisteAleatorioLepa();
    mostrarBurbuja(
        `<strong>🐢 Chiste rápido de Lepa:</strong><br>${escaparHtml(chiste)}`,
        null,
        false,
        true,
        "chiste",
        null
    );
}

function ejecutarActividadIdlePrepiking(tipo = null, forzar = false) {
    if (!forzar && (document.hidden || estaEnSilencio() || hayAlertasActivas)) return;
    if (!forzar && ui.panel && !ui.panel.classList.contains("oculto")) return;
    if (!forzar && ui.globo && !ui.globo.classList.contains("oculto")) return;

    const pool = ["sax", "rubik", "dormida", "maldad", "chiste", "caminar"];
    const elegida = tipo || pool[Math.floor(Math.random() * pool.length)];

    if (elegida === "caminar") {
        ejecutarPaseoCaminando();
        return;
    }
    if (elegida === "sax") {
        const cancion = reproducirCancionSax();
        mostrarBurbuja(
            `<strong>🎷 ¡Solo de Saxofón!</strong><br>Tocando: <em>${escaparHtml(cancion.nombre)}</em> 🎶😎`,
            null, false, true, "sax", null
        );
        return;
    }
    if (elegida === "rubik") {
        mostrarBurbuja(
            `<strong>🧊 Jugando Cubo Rubik...</strong><br>A ver si lo armo antes de que llegue la siguiente cita 😎`,
            null, false, true, "rubik", null
        );
        return;
    }
    if (elegida === "dormida") {
        mostrarBurbuja(
            `<strong>😴 Zzz...</strong><br><em>(No estoy dormida, estoy meditando tras los lentes…)</em>`,
            null, false, true, "dormida", null
        );
        return;
    }
    if (elegida === "maldad") {
        const res = ejecutarTravesuraComerLetras();
        const msg = res
            ? `<strong>😈 ¡Ñam! Me comí “${escaparHtml(res.comidas)}” del título…</strong><br>Ahorita te las devuelvo, solo quería probarlas 😂`
            : `<strong>😈 Modo travesura:</strong><br>¡Pasé a checar que todo esté al tiro!`;
        mostrarBurbuja(msg, null, false, true, "maldad", null);
        return;
    }
    mostrarChisteEspontaneo(true);
}

function programarSiguienteChiste() {
    if (timerChistes) clearTimeout(timerChistes);
    const mins = 8 + Math.random() * 8;
    timerChistes = setTimeout(() => {
        ejecutarActividadIdlePrepiking(null, false);
        programarSiguienteChiste();
    }, mins * 60 * 1000);
}

async function cargarTriviaAleatoria() {
    const contenido = await obtenerContenidoLepa();
    const lista = contenido?.TRIVIAS_LEPA;
    if (!Array.isArray(lista) || lista.length === 0) return;

    if (triviaCola.length === 0) {
        triviaCola = lista.map((_, i) => i);
        for (let i = triviaCola.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [triviaCola[i], triviaCola[j]] = [triviaCola[j], triviaCola[i]];
        }
    }

    triviaActual = lista[triviaCola.pop()];
    const racha = parseInt(localStorage.getItem("lepa_racha_trivia") || "0", 10);

    ui.triviaCat.innerText = triviaActual.cat;
    ui.racha.innerText = `${obtenerRangoTrivia(racha)} · Racha ${racha}`;
    ui.triviaPregunta.innerText = triviaActual.pregunta;
    ui.triviaFeedback.innerText = "";
    ui.triviaOpciones.innerHTML = triviaActual.opciones
        .map((op, idx) => `<button type="button" class="lepa-op-btn" data-idx="${idx}">${escaparHtml(op)}</button>`)
        .join("");
}

function obtenerCotizacionesSinVerAtrasadas() {
    if (!resumenBase || resumenBase.esControlCitas) return [];
    const lista = [];
    for (let i = 0; i < resumenBase.citasConCotizacionHoy.length; i++) {
        const c = resumenBase.citasConCotizacionHoy[i];
        const vista = typeof window.fueCotizacionVistaHoy === "function" && window.fueCotizacionVistaHoy(c.VIN);
        if (vista) continue;
        const mins = typeof window.obtenerMinutosEsperaCotizacion === "function"
            ? window.obtenerMinutosEsperaCotizacion(c.VIN, c.Fecha, "dia")
            : 0;
        if (mins >= 20) {
            lista.push({ cita: c, minutos: mins });
        }
    }
    return lista.sort((a, b) => b.minutos - a.minutos);
}

function obtenerOrdenesSinCom3dGuardadas() {
    if (!cfgAsesor.id) return { total: 0, top: [] };
    try {
        const raw = localStorage.getItem(`lepa_ordenes_sin_com_${String(cfgAsesor.id).toUpperCase()}`);
        if (!raw) return { total: 0, top: [] };
        const parsed = JSON.parse(raw);
        // Vigente por 18 horas
        if (parsed && parsed.ts && (Date.now() - parsed.ts) < 18 * 3600000) {
            return { total: parsed.total || 0, top: Array.isArray(parsed.top) ? parsed.top : [] };
        }
    } catch { /* sin datos */ }
    return { total: 0, top: [] };
}

function obtenerMinutosSinRecibirNinguno() {
    if (!resumenBase || !resumenBase.esHoyReal || resumenBase.esControlCitas) return null;
    if (resumenBase.misHoy.length === 0 || resumenBase.asisHoy > 0) return null;
    const validas = resumenBase.misHoyPendientes.filter(x => x.minsCita >= 0);
    if (validas.length === 0) return null;
    validas.sort((a, b) => a.minsCita - b.minsCita);
    const ahora = new Date();
    const minsAhora = ahora.getHours() * 60 + ahora.getMinutes();
    const diff = minsAhora - validas[0].minsCita;
    if (diff < 25) return null;
    return { minutos: diff, horaPrimera: validas[0].cita.Hora || "", totalHoy: resumenBase.misHoy.length };
}

function evaluarAlertasOrdenes(mostrarBurbujaSiHay = true) {
    const data = cacheOrdenesLepa;
    if (!data) return;

    const lista = data.ordenes || [];
    const sinCom = data.sinCom3d || [];
    const incompletas = lista.filter(o => o.estatus_pieza === "Llegó Incompleto");
    const piezaLlego = lista.filter(o => o.estatus_pieza === "Pieza Llegó");

    const totalAlertas =
        (incompletas.length > 0 ? 1 : 0) +
        (piezaLlego.length > 0 ? 1 : 0) +
        (sinCom.length > 0 ? 1 : 0);

    hayAlertasActivas = totalAlertas > 0;
    if (ui.badge) {
        ui.badge.innerText = String(totalAlertas);
        ui.badge.classList.toggle("oculto", totalAlertas === 0);
    }
    if (ui.badgeLlamador) {
        ui.badgeLlamador.innerText = String(totalAlertas);
        ui.badgeLlamador.classList.toggle("oculto", totalAlertas === 0);
    }
    actualizarAvataresLepa();
    actualizarSubtituloEstado();

    if (!mostrarBurbujaSiHay) return;

    const ahora = Date.now();
    const candidatos = [];

    if (incompletas.length > 0) {
        const pri = incompletas[0];
        const faltaTxt = pri.detalle_incompleto ? ` (Falta: <em>${escaparHtml(pri.detalle_incompleto)}</em>)` : "";
        candidatos.push({
            clave: "ord_incompleto",
            cuerpo: `Refacciones marcó <strong>${incompletas.length}</strong> pedido(s) como <strong>Llegó Incompleto</strong> (ej. <strong>${escaparHtml(pri.orden)}</strong>${faltaTxt}). ¿Le escribimos a Refacciones?`,
            accionExtra: {
                label: "💬 A Refacciones",
                onClick: () => abrirModalMensajeAsesor({
                    orden: pri.orden, letra: pri.letra, Cliente: pri.nombre,
                    Placas: pri.placas, vin: pri.vin, asesor: pri.asesor, estatus_pieza: pri.estatus_pieza
                }, "refacciones:area")
            }
        });
    } else {
        limpiarIgnorado("ord_incompleto");
    }

    if (piezaLlego.length > 0) {
        const pri = piezaLlego[0];
        candidatos.push({
            clave: "ord_pieza_llego",
            cuerpo: `ya hay <strong>${piezaLlego.length}</strong> orden(es) con <strong>Pieza Llegó</strong> (ej. <strong>${escaparHtml(pri.orden)}</strong> · ${escaparHtml(pri.nombre)}). ¿Avisamos a Control de Citas para programarla?`,
            accionExtra: {
                label: "💬 Avisar a Citas",
                onClick: () => abrirModalMensajeAsesor({
                    orden: pri.orden, letra: pri.letra, Cliente: pri.nombre,
                    Placas: pri.placas, vin: pri.vin, asesor: pri.asesor, estatus_pieza: pri.estatus_pieza
                }, "citas:control")
            }
        });
    } else {
        limpiarIgnorado("ord_pieza_llego");
    }

    if (sinCom.length > 0) {
        const top = [...sinCom].sort((a, b) => b.dias - a.dias)[0];
        candidatos.push({
            clave: "ord_sin_com_3d",
            cuerpo: `tienes <strong>${sinCom.length}</strong> orden(es) con ≥ 3 días sin comentario (ej. <strong>${escaparHtml(top.orden)}</strong> con ${top.dias} días). Actualízalas para mantener el seguimiento al día.`,
            accionExtra: typeof data.onFiltrarSinCom === "function"
                ? { label: "🔎 Ver sin comentar", onClick: () => data.onFiltrarSinCom() }
                : null
        });
    } else {
        limpiarIgnorado("ord_sin_com_3d");
    }

    const elegido = candidatos.find(c => (enfriamientoAlertas.get(c.clave) || 0) <= ahora);
    if (elegido) {
        const veces = obtenerConteoIgnorado(elegido.clave);
        const { fase, modo } = calcularFasePorIgnorados(veces);
        faseEnojoActual = fase;
        const prefijo = obtenerPrefijoFase(fase, escaparHtml(cfgAsesor.nombreCorto));
        const textoBtn = fase >= 3 ? "Ya voy, ya voy 😅" : (fase === 2 ? "Ahorita lo veo" : "✓ Va");
        if (ui.btnLeido) ui.btnLeido.innerText = textoBtn;
        mostrarBurbuja(`${prefijo}${elegido.cuerpo}`, elegido.clave, fase >= 2, true, modo, elegido.clave, elegido.accionExtra || null);
        return;
    }

    if (candidatos.length === 0) faseEnojoActual = 0;
    if (ui.globo && !ui.globo.classList.contains("oculto") && alertaClaveActual) {
        ui.globo.classList.add("oculto");
        esconderLepaSuave();
    }
}

async function evaluarAlertasOperativas(mostrarBurbujaSiHay = true) {
    if (document.hidden && mostrarBurbujaSiHay) return;

    if (cfgAsesor.modoOrdenes) {
        evaluarAlertasOrdenes(mostrarBurbujaSiHay);
        return;
    }

    const res = resumenBase;
    if (!res) return;

    const leidos = obtenerLeidosHoy();
    const retrasadas = obtenerRetrasadasAhora();
    const pendientesRetraso = retrasadas.filter(r => !leidos.includes(`retraso_${r.cita.Folio}`));
    const sinRecibir = obtenerMinutosSinRecibirNinguno();
    const cotsSinVer = obtenerCotizacionesSinVerAtrasadas();
    const ordenesSinCom = obtenerOrdenesSinCom3dGuardadas();

    const sinConfRef = !res.esControlCitas && res.esHoyReal ? (res.sinConfirmarRefHoy || []) : [];

    const totalAlertas =
        pendientesRetraso.length +
        cotsSinVer.length +
        (sinConfRef.length > 0 ? 1 : 0) +
        (ordenesSinCom.total > 0 ? 1 : 0) +
        (res.esControlCitas ? res.noShowIncompletos.length : res.sleepingSinBitacora.length);

    hayAlertasActivas = totalAlertas > 0;
    if (ui.badge) {
        ui.badge.innerText = String(totalAlertas);
        ui.badge.classList.toggle("oculto", totalAlertas === 0);
    }
    if (ui.badgeLlamador) {
        ui.badgeLlamador.innerText = String(totalAlertas);
        ui.badgeLlamador.classList.toggle("oculto", totalAlertas === 0);
    }
    actualizarAvataresLepa();
    actualizarSubtituloEstado();

    if (!mostrarBurbujaSiHay) return;

    // Enfoque amigable con fases progresivas: si ignoran varias veces un pendiente, cambia su cara y hasta avienta los lentes
    const ahora = Date.now();
    const candidatos = [];

    if (sinRecibir) {
        candidatos.push({
            clave: "prep_sin_recibir",
            cuerpo: `ya pasaron <strong>${sinRecibir.minutos} min</strong> desde tu primera cita (${escaparHtml(sinRecibir.horaPrimera)}) y aún no marcas recepción (0 de ${sinRecibir.totalHoy}). ¿Te ayudo a revisarlas?`
        });
    } else {
        limpiarIgnorado("prep_sin_recibir");
    }

    if (retrasadas.length > 0) {
        const primera = retrasadas[0];
        candidatos.push({
            clave: `prep_retraso_${primera.cita.Folio}`,
            cuerpo: `el Folio <strong>${escaparHtml(primera.cita.Folio)} (${escaparHtml(primera.cita.Hora)})</strong> lleva <strong>${primera.minutos} min</strong> sin marcar llegada. Dale un ojo para confirmar o marcar No Show.`
        });
    }

    if (!res.esControlCitas && cotsSinVer.length > 0) {
        const masVieja = cotsSinVer[0];
        candidatos.push({
            clave: `prep_cot_${masVieja.cita.Folio}`,
            cuerpo: `tienes <strong>${cotsSinVer.length}</strong> presupuesto(s) de Refacciones listo(s) (Folio <strong>${escaparHtml(masVieja.cita.Folio)}</strong> · ${masVieja.minutos} min). ¡Ábrelo para presentar al cliente!`
        });
    }

    if (!res.esControlCitas && sinConfRef.length > 0) {
        const foliosLst = sinConfRef.slice(0, 3).map(c => `<strong>${escaparHtml(c.Folio)}</strong>`).join(", ");
        const rechCnt = sinConfRef.filter(c => c.refacciones_prepiking?.estatus === "rechazada").length;
        candidatos.push({
            clave: "prep_ref_sin_confirmar",
            cuerpo: `Refacciones no confirmó disponibilidad para <strong>${sinConfRef.length}</strong> cita(s) de hoy (${foliosLst}${sinConfRef.length > 3 ? "…" : ""})${rechCnt > 0 ? ` — <strong>${rechCnt} rechazada(s) por falta de pieza</strong>` : ""}. No bloquea tu atención, solo valida existencia en almacén.`
        });
    } else {
        limpiarIgnorado("prep_ref_sin_confirmar");
    }

    if (!res.esControlCitas && ordenesSinCom.total > 0) {
        const ej = ordenesSinCom.top[0];
        const detalleEj = ej ? ` (ej. <strong>${escaparHtml(ej.orden)}</strong> con ${ej.dias} días)` : "";
        candidatos.push({
            clave: "prep_ord_sin_com",
            cuerpo: `hay <strong>${ordenesSinCom.total}</strong> orden(es) con ≥ 3 días sin comentario${detalleEj}. Pásate un segundito a <strong>Órdenes</strong> para actualizarlas.`
        });
    } else {
        limpiarIgnorado("prep_ord_sin_com");
    }

    if (!res.esControlCitas && res.sleepingSinBitacora.length > 0) {
        const primeraSleep = res.sleepingSinBitacora[0];
        const vinCorto = primeraSleep?.VIN && String(primeraSleep.VIN).trim().toUpperCase() !== "S/V"
            ? ` · Serie <code>${escaparHtml(String(primeraSleep.VIN).trim().slice(-8))}</code>`
            : "";
        candidatos.push({
            clave: "prep_sleeping",
            cuerpo: `tienes <strong>${res.sleepingSinBitacora.length}</strong> unidad(es) en Sleeping Over sin comentario hoy (ej. <strong>${escaparHtml(primeraSleep.Cliente || primeraSleep.Folio)}</strong>${vinCorto}). ¿Quieres poner un comentario y que lo enlace directo con su Orden?`,
            accionExtra: {
                label: "💬 Sí, comentar",
                onClick: () => {
                    if (typeof window.abrirLepaSleepingOrden === "function") {
                        window.abrirLepaSleepingOrden(primeraSleep.Folio);
                    }
                }
            }
        });
    } else {
        limpiarIgnorado("prep_sleeping");
    }

    if (res.esControlCitas && res.noShowIncompletos.length > 0) {
        candidatos.push({
            clave: "prep_noshow",
            cuerpo: `quedan <strong>${res.noShowIncompletos.length}</strong> fila(s) amarilla(s) en No Show sin motivo o reagendo. Cuando puedas las cerramos juntos.`
        });
    } else {
        limpiarIgnorado("prep_noshow");
    }

    const elegido = candidatos.find(c => (enfriamientoAlertas.get(c.clave) || 0) <= ahora);
    if (elegido) {
        const veces = obtenerConteoIgnorado(elegido.clave);
        const { fase, modo } = calcularFasePorIgnorados(veces);
        faseEnojoActual = fase;
        const prefijo = obtenerPrefijoFase(fase, escaparHtml(cfgAsesor.nombreCorto));
        const textoBtn = fase >= 3 ? "Ya voy, ya voy 😅" : (fase === 2 ? "Ahorita lo veo" : "✓ Va");
        if (ui.btnLeido) ui.btnLeido.innerText = textoBtn;
        mostrarBurbuja(`${prefijo}${elegido.cuerpo}`, elegido.clave, fase >= 2, true, modo, elegido.clave, elegido.accionExtra || null);
        return;
    }

    if (candidatos.length === 0) {
        faseEnojoActual = 0;
    }

    // Si todo está al corriente, ocultar burbuja y esconder a Lepa para no estorbar
    if (ui.globo && !ui.globo.classList.contains("oculto") && alertaClaveActual) {
        ui.globo.classList.add("oculto");
        esconderLepaSuave();
    }
}

function renderizarPanelLepa() {
    const res = resumenBase;
    if (ui.subClima) ui.subClima.innerText = climaCoatza.texto;
    if (!res || !ui.alertasBox || !ui.pulsoBox) return;

    const retrasadas = obtenerRetrasadasAhora();
    const cotsSinVer = obtenerCotizacionesSinVerAtrasadas();
    const ordenesSinCom = obtenerOrdenesSinCom3dGuardadas();
    const lineasAlerta = [];
    if (retrasadas.length > 0) {
        lineasAlerta.push(...retrasadas.map(r => `• Retraso +${r.minutos}m: Folio <strong>${escaparHtml(r.cita.Folio)}</strong> (${escaparHtml(r.cita.Hora)})`));
    }
    if (cotsSinVer.length > 0) {
        lineasAlerta.push(`• Cotizaciones sin abrir (≥20m): <strong>${cotsSinVer.length}</strong> (Folio <strong>${escaparHtml(cotsSinVer[0].cita.Folio)}</strong> · ${cotsSinVer[0].minutos} min).`);
    }
    if (!res.esControlCitas && res.esHoyReal && res.sinConfirmarRefHoy?.length > 0) {
        const foliosLst = res.sinConfirmarRefHoy.slice(0, 4).map(c => `<strong>${escaparHtml(c.Folio)}</strong>`).join(", ");
        lineasAlerta.push(`• Sin confirmar Refacciones hoy: <strong>${res.sinConfirmarRefHoy.length}</strong> (${foliosLst}${res.sinConfirmarRefHoy.length > 4 ? "…" : ""}).`);
    }
    if (ordenesSinCom.total > 0) {
        lineasAlerta.push(`• Órdenes ≥ 3 días sin comentario: <strong>${ordenesSinCom.total}</strong>.`);
    }
    if (res.sleepingSinBitacora.length > 0) {
        const pri = res.sleepingSinBitacora[0];
        lineasAlerta.push(`• Sleeping Over: <strong>${res.sleepingSinBitacora.length}</strong> auto(s) sin comentario hoy.<div style="margin-top:4px;"><button type="button" class="lepa-btn-accion-globo" data-lepa-sleep-folio="${escaparHtml(pri.Folio)}">💬 Comentar y enlazar a Orden</button></div>`);
    }
    if (res.noShowIncompletos.length > 0) {
        lineasAlerta.push(`• No Show: <strong>${res.noShowIncompletos.length}</strong> fila(s) amarilla(s) por completar.`);
    }

    ui.alertasBox.innerHTML = lineasAlerta.length > 0
        ? `<strong class="lepa-label-mini lepa-txt-err">Atención</strong><div class="lepa-lista-txt">${lineasAlerta.join("<br>")}</div>`
        : `<div class="lepa-txt-ok">✓ Todo al corriente en tu tablero.</div>`;

    if (res.esControlCitas) {
        ui.pulsoBox.innerHTML = `
            <strong class="lepa-label-mini">Pulso Agencia (${escaparHtml(res.mesActual)})</strong>
            <div class="lepa-lista-txt">
                • Citas recibidas hoy: <strong>${res.asisHoy} de ${res.misHoy.length}</strong><br>
                • No Show mes: <strong>${res.noShowMes} (${res.pctNoShowMes}%)</strong> · Meta ≤ 5%
                ${res.rechazadasProxDia > 0 ? `<br>• <strong style="color:var(--color-error);">Próx. día rechazadas por Refacciones: ${res.rechazadasProxDia}</strong>` : ""}
            </div>
        `;
    } else {
        const bloqueObj = cacheObjetivo ? `
            <div class="lepa-subbloque">
                <strong class="lepa-label-mini">Tu Objetivo y Comisiones</strong>
                <div class="lepa-lista-txt">
                    • Avance: <strong>${cacheObjetivo.alcance.toFixed(1)}%</strong> (${FMT_MXN.format(cacheObjetivo.venta)})<br>
                    • Faltante: <strong style="color:${cacheObjetivo.faltante === 0 ? "var(--color-ok)" : "var(--color-error)"};">${FMT_MXN.format(cacheObjetivo.faltante)}</strong><br>
                    • Comisión est.: <strong style="color:var(--color-ok);">${FMT_MXN.format(cacheObjetivo.comisionTotal)}</strong><br>
                    • Eficiencia Wurth: <strong>${cacheObjetivo.pctWurth.toFixed(0)}%</strong> · Kits: <strong>${cacheObjetivo.totalKits}</strong>
                </div>
            </div>
        ` : "";

        ui.pulsoBox.innerHTML = `
            <strong class="lepa-label-mini">Pulso (${escaparHtml(res.mesActual)})</strong>
            <div class="lepa-lista-txt">
                • Recibidas hoy: <strong>${res.asisHoy} de ${res.misHoy.length}</strong> · Con cotización 🔧: <strong>${res.citasConCotizacionHoy.length}</strong><br>
                • No Show del mes: <strong>${res.noShowMes} (${res.pctNoShowMes}%)</strong><br>
                • ${escaparHtml(cfgAsesor.nombreCompaneroCorto)} hoy: <strong>${res.compAsis} de ${res.compHoy.length}</strong> asistencias<br>
                • Ventas perdidas mes: <strong>${res.vpMes}</strong>${res.vpMes === 0 ? " <em>(documenta rechazos)</em>" : ""}
            </div>
            ${bloqueObj}
        `;
    }

    if (ui.noticiaBox && noticiaCoatza) {
        ui.noticiaBox.classList.remove("oculto");
        ui.noticiaBox.innerHTML = `
            <strong class="lepa-label-mini">Coatzacoalcos hoy</strong>
            <div class="lepa-lista-txt">
                <a href="${escaparHtml(noticiaCoatza.link)}" target="_blank" rel="noopener" class="lepa-link-noticia">📰 ${escaparHtml(noticiaCoatza.titulo)}</a>
            </div>
        `;
    }
}
// #endregion

// #region 8. MENSAJES PROACTIVOS CASUALES Y API EXPORTADA

async function mostrarMensajeCasual(forzar = false) {
    if (!forzar && (document.hidden || estaEnSilencio() || (ui.burbuja && !ui.burbuja.classList.contains("oculto")))) return;

    const contenido = await obtenerContenidoLepa();
    const pool = contenido
        ? [...contenido.FRASES_AMIGABLES, ...contenido.TIPS_MECANICA, ...contenido.DATOS_CURIOSOS_HYUNDAI]
        : ["Recuerda revisar tus cotizaciones listas y confirmar horas promesa."];

    if (climaCoatza.temp !== null) pool.push(climaCoatza.texto);

    if (cacheObjetivo) {
        if (cacheObjetivo.faltante === 0) {
            pool.push(`¡Felicidades, {nombre}! Ya superaste tu meta del mes (${cacheObjetivo.alcance.toFixed(1)}%). ¡A seguir sumando comisiones!`);
        } else {
            const dias = calcularDiasRestantesMes();
            const diario = Math.ceil(cacheObjetivo.faltante / dias);
            pool.push(`¡Ánimo, {nombre}! Vas al ${cacheObjetivo.alcance.toFixed(1)}% de tu meta; te faltan ${FMT_MXN.format(cacheObjetivo.faltante)} (~${FMT_MXN.format(diario)}/día).`);
        }
        pool.push(`Llevas ${FMT_MXN.format(cacheObjetivo.comisionTotal)} acumulados en comisiones (Sábana + Wurth) y ${cacheObjetivo.totalKits} kits vendidos.`);
        pool.push(`Tu eficiencia Wurth va en ${cacheObjetivo.pctWurth.toFixed(0)}% y Paquete Oro en ${cacheObjetivo.pctPaqueteOro.toFixed(0)}%. ¡Pregúntame en el Chat IA cómo subirlo!`);
    }

    const elegido = pool[Math.floor(Math.random() * pool.length)].replaceAll("{nombre}", cfgAsesor.nombreCorto);
    mostrarBurbuja(escaparHtml(elegido), null, false);
}

function programarSiguienteMensajeCasual() {
    if (timerCasual) clearTimeout(timerCasual);
    const minutosAleatorios = 10 + Math.random() * 15;
    timerCasual = setTimeout(() => {
        mostrarMensajeCasual(false);
        programarSiguienteMensajeCasual();
    }, minutosAleatorios * 60 * 1000);
}

export function iniciarLepa(configAsesor) {
    if (configAsesor) cfgAsesor = configAsesor;
    if (lepaIniciada) return;
    lepaIniciada = true;

    construirInterfazLepa();

    intervaloAlertas = setInterval(() => {
        if (!document.hidden) evaluarAlertasOperativas(true);
    }, 120 * 1000);
    programarSiguienteChiste();
    if (vidaLepa.paseosActivos) {
        programarSiguienteMensajeCasual();
        programarSiguienteAparicionVida();
    }

    // Sin saludo inicial automático: Lepa solo interviene ante pendientes operativos reales
    window.addEventListener("lepa:cotizacion-vista", () => {
        evaluarAlertasOperativas(true);
        if (ui.panel && !ui.panel.classList.contains("oculto")) renderizarPanelLepa();
    });

    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) evaluarAlertasOperativas(true);
    });
}

export function actualizarDatosLepa(citas, historial) {
    if (citas) cacheCitas = citas;
    if (historial !== undefined && historial !== null) cacheHistorial = historial;
    recalcularResumenBase();
    evaluarAlertasOperativas(true);
    if (ui.panel && !ui.panel.classList.contains("oculto")) {
        renderizarPanelLepa();
        renderizarChipsChat();
    }
}

export function actualizarDatosOrdenesLepa(payload) {
    if (!payload) return;
    cacheOrdenesLepa = payload;
    if (payload.nombre) cfgAsesor.nombreCorto = payload.nombre;
    if (payload.rolOrdenes) cfgAsesor.rolOrdenes = payload.rolOrdenes;
    cfgAsesor.modoOrdenes = true;
    evaluarAlertasOperativas(true);
    if (ui.panel && !ui.panel.classList.contains("oculto")) {
        actualizarSubtituloEstado();
        renderizarChipsChat();
    }
}

export function actualizarObjetivosLepa(resumenObjetivo) {
    cacheObjetivo = resumenObjetivo;
    if (ui.panel && !ui.panel.classList.contains("oculto")) {
        renderizarPanelLepa();
    }
}

export function notificarCotizacionesLepa() {
    if (!cacheCitas || Object.keys(cacheCitas).length === 0) return;
    recalcularResumenBase();
    evaluarAlertasOperativas(true);
    if (ui.panel && !ui.panel.classList.contains("oculto")) {
        renderizarPanelLepa();
        renderizarChipsChat();
    }
}

/**
 * Intercepción de Lepa al entregar: si la orden trae una solicitud/nota pendiente,
 * Lepa aparece con su avatar grande, pregunta si ya la revisó y se la muestra antes de entregar.
 */
export function mostrarAlertaSolicitudLepa({ folio, cliente, vehiculo, items = [], onContinuar, onCancelar }) {
    const prev = document.getElementById("modalLepaSolicitudEntrega");
    if (prev) prev.remove();

    const listaHTML = items.map(it => {
        const tipoTag = it.tipo ? `<span class="lepa-sol-tag">${escaparHtml(it.tipo)}</span>` : "";
        const autorTxt = it.autor ? `<small class="lepa-sol-meta">Anotado por ${escaparHtml(it.autor)}${it.fechaStr ? ` · ${escaparHtml(it.fechaStr)}` : ""}</small>` : "";
        return `
            <div class="lepa-sol-item">
                <div class="lepa-sol-item-top">${tipoTag}<strong>${escaparHtml(it.texto)}</strong></div>
                ${autorTxt}
            </div>
        `;
    }).join("");

    document.body.insertAdjacentHTML("beforeend", `
        <div id="modalLepaSolicitudEntrega" class="fondo-modal" style="display:flex; z-index:10050;">
            <div class="lepa-alerta-entrega-card">
                <div class="lepa-alerta-entrega-head">
                    <span class="lepa-alerta-avatar-grande lepa-personaje saltando">${generarSvgLepa("alerta", 96, estiloAvatarActual, true)}</span>
                    <div>
                        <div class="lepa-head-titulo">
                            <strong>¡Aguanta tantito, ${escaparHtml(cfgAsesor.nombreCorto)}!</strong>
                            <span class="lepa-ia-pill">LEPA</span>
                        </div>
                        <p class="lepa-alerta-sub">
                            Antes de entregar el folio <strong>${escaparHtml(folio)}</strong>
                            (${escaparHtml(cliente || "Cliente")}${vehiculo ? ` · ${escaparHtml(vehiculo)}` : ""}),
                            ¿ya revisaste ${items.length > 1 ? "estas solicitudes pendientes" : "esta solicitud que quedó anotada"}?
                        </p>
                    </div>
                </div>

                <div class="lepa-sol-lista">${listaHTML}</div>

                <div class="lepa-alerta-acciones">
                    <button type="button" id="lepaSolEsperar" class="btn-pildora">Espera, déjame revisarla</button>
                    <button type="button" id="lepaSolContinuar" class="btn-oscuro">✓ Sí, ya la revisé — Entregar</button>
                </div>
            </div>
        </div>
    `);

    const modal = document.getElementById("modalLepaSolicitudEntrega");
    document.getElementById("lepaSolEsperar").addEventListener("click", () => {
        modal.remove();
        if (typeof onCancelar === "function") onCancelar();
    });
    document.getElementById("lepaSolContinuar").addEventListener("click", () => {
        modal.remove();
        if (typeof onContinuar === "function") onContinuar();
    });
}

/**
 * Pregunta proactiva de Lepa cuando el asesor entra a Sleeping Over:
 * ofrece comentar la unidad y enlazar el comentario por Serie (VIN) directo a su Orden.
 */
export function preguntarSleepingConLepa(cita, totalPendientes = 1) {
    if (!cita || !ui.globo) return;
    const vinLimpio = String(cita.VIN || "").trim().toUpperCase();
    const serieTxt = vinLimpio && vinLimpio !== "S/V"
        ? ` (Serie <code>${escaparHtml(vinLimpio.slice(-8))}</code>)`
        : "";
    const extraCant = totalPendientes > 1 ? ` y ${totalPendientes - 1} unidad(es) más` : "";
    if (ui.btnLeido) ui.btnLeido.innerText = "Ahora no";
    mostrarBurbuja(
        `<strong>🐢 Hola ${escaparHtml(cfgAsesor.nombreCorto)}:</strong> veo a <strong>${escaparHtml(cita.Cliente || cita.Folio)}</strong>${serieTxt}${extraCant} en Sleeping Over. ¿Quieres poner un comentario y que yo lo pase directo a su Orden en Estatus de Órdenes?`,
        null,
        false,
        true,
        "hablando",
        null,
        {
            label: "💬 Sí, poner comentario",
            forzarMostrar: true,
            onClick: () => {
                if (typeof window.abrirLepaSleepingOrden === "function") {
                    window.abrirLepaSleepingOrden(cita.Folio);
                }
            }
        }
    );
}
// #endregion
