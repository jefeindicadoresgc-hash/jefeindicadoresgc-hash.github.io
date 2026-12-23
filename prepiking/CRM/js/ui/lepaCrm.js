// =====================================================================
// ARCHIVO: /js/ui/lepaCrm.js
// OBJETIVO: Asistente Lepa Tortuga con Anteojos para CRM-CITAS
// RENDIMIENTO: 0 lecturas Firebase (100% RAM) · Chistes espontáneos · 4 fases de ánimo
// =====================================================================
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
} from '../lepa/lepa-avatar.js?v=4.0';
import {
    esClienteRezagado,
    esClienteCerradoOCitado,
    getContactStepsCount,
    getContactDateForStep,
    toISODate,
    escapeHtml
} from '../utils/pipelineRules.js?v=4.0';
import {
    consultarLepaGemini,
    obtenerEndpointGemini,
    guardarEndpointGemini
} from '../lepa/lepa-gemini.js?v=4.0';
import { adminMode } from '../auth/accessController.js?v=4.0';

const PALETA_KEY = "lepa_paleta_tortuga_v1";
const CHISTES_KEY = "lepa_crm_chistes_activos_v1";
const SILENCIO_KEY = "lepa_crm_silencio_hasta";

let dbRef = [];
let lepaMontada = false;
let paletaActual = normalizarPaletaTortuga(localStorage.getItem(PALETA_KEY) || "clasico");
let chistesActivos = localStorage.getItem(CHISTES_KEY) !== "0"; // Activos por defecto
let faseEnojoActual = 0;
let claveAlertaActual = null;
let accionGloboActual = null;
let timerOcultar = null;
let timerChiste = null;
let timerChequeo = null;
let paseoRafId = null;
let conteosPrevios = null;
const enfriamiento = new Map();

const ui = {};

const OBJECIONES_CRM = [
    {
        claves: ["caro", "precio", "dinero", "presupuesto", "costoso", "barato"],
        titulo: "Objeción: “Está muy caro / No tengo presupuesto”",
        texto: "Comprendo totalmente. Por eso tenemos 4 opciones desde el <strong>Paquete Básico</strong> hasta el <strong>Paquete Oro</strong> (puedes ver los 4 precios arriba en el cotizador). Además, realizarlo en agencia conserva tu garantía y evita reparaciones mucho más costosas después. ¿Te comparto el precio del Básico para que compares?"
    },
    {
        claves: ["tiempo", "ocupado", "trabajo", "puedo", "prisa", "agenda"],
        titulo: "Objeción: “No tengo tiempo ahorita”",
        texto: "Justo por eso te llamo con anticipación: podemos apartarte un horario temprano o incluso en <strong>sábado</strong> para que no interfiera con tu semana. ¿Te acomoda mejor entre semana a primera hora o sábado?"
    },
    {
        claves: ["otro taller", "externo", "mecanico", "afuera", "ya lo hice"],
        titulo: "Objeción: “Lo voy a llevar / llevé a otro taller”",
        texto: "Gracias por avisarme. Solo te comento que en Hyundai usamos refacciones originales, diagnóstico computarizado de fábrica y sellamos tu póliza para proteger motor y transmisión. Si gustas, para el próximo servicio te cotizamos sin compromiso antes de que decidas."
    },
    {
        claves: ["km", "kilometraje", "falta", "poco uso", "no lo uso"],
        titulo: "Objeción: “Apenas tiene pocos kilómetros”",
        texto: "Qué bueno que lo cuidas tanto. El fabricante indica el servicio cada <strong>10,000 km o 6 meses, lo que ocurra primero</strong>, porque el aceite pierde propiedades con el tiempo aunque el auto no recorra muchos kilómetros. Así mantienes vigente tu garantía sin problemas."
    },
    {
        claves: ["garantia", "poliza", "motor", "transmision"],
        titulo: "Garantía Hyundai México",
        texto: "<strong>5 años o 100,000 km</strong> de defensa a defensa (lo que ocurra primero). Mantener los servicios cada 6 meses o 10,000 km en tiempo respalda directamente motor y transmisión."
    }
];

const GUIAS_KM_CRM = {
    10: "10,000 km: Cambio de aceite y filtro, inspección multipunto, niveles, presión de llantas y revisión de garantía.",
    20: "20,000 km: Aceite y filtro, filtro de aire/cabina, rotación y balanceo, inspección de frenos y suspensión.",
    30: "30,000 km: Aceite y filtro, inspección completa de frenos, batería, bandas y fluidos.",
    40: "40,000 km (Mayor): Aceite, filtros (aire/cabina/combustible según modelo), bujías, líquido de frenos y alineación.",
    50: "50,000 km: Aceite y filtro, inspección de tren motriz, frenos, suspensión y niveles.",
    60: "60,000 km: Aceite, filtros, revisión profunda de bandas, frenos, refrigerante y transmisión.",
    80: "80,000 km (Mayor): Servicio mayor completo con bujías, filtros, fluidos, frenos y revisión de suspensión.",
    100: "100,000 km: Servicio integral de 100k km (aceite, filtros, refrigerante, revisión de transmisión y tren motriz)."
};

function estaSilenciada() {
    const hasta = parseInt(localStorage.getItem(SILENCIO_KEY) || "0", 10);
    return Date.now() < hasta;
}

function hayModalAbierto() {
    const ids = ["client-modal", "report-modal", "base-report-modal", "proactivo-modal"];
    return ids.some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains("hidden");
    });
}

function normalizar(str) {
    return String(str || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[¿?¡!.,;:()"]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function getDiaHabilAnterior(hoy) {
    const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
    if (ayer.getDay() === 0) ayer.setDate(ayer.getDate() - 1);
    ayer.setHours(0, 0, 0, 0);
    return ayer;
}

function analizarCarteraRAM() {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const hoyTime = hoy.getTime();
    const hoyISO = toISODate(hoy);
    const ayerTime = getDiaHabilAnterior(hoy).getTime();

    const rezagadosHoy = [];
    const objetivoHoy = [];
    const noContactadosAyer = [];
    const citasVencidas = [];
    const diaCeroHoy = [];

    for (let i = 0; i < dbRef.length; i++) {
        const c = dbRef[i];
        if (!c || c.tab_type === "papelera") continue;

        if (c.agendo === "SI" && c.contactado !== "CITA_EFECTIVA" && c.contactado !== "PROACTIVO" && c.contactado !== "PROACTIVO_CONFIRMADO" && c.contactado !== "PERDIDO") {
            if (c.fecha_cita && c.fecha_cita < hoyISO) citasVencidas.push(c);
            continue;
        }
        if (esClienteCerradoOCitado(c)) continue;

        const maxContactos = getContactStepsCount(c);
        const paso = c.paso_actual || 0;
        if (paso >= maxContactos) continue;

        const fechaPaso = getContactDateForStep(c, paso);
        if (!fechaPaso) continue;
        const t = fechaPaso.getTime();

        if (t === hoyTime) {
            objetivoHoy.push(c);
            if (esClienteRezagado(c)) rezagadosHoy.push(c);
            else if (c.tab_type !== "inactivos" && paso === 6) diaCeroHoy.push(c);
        } else if (t === ayerTime) {
            noContactadosAyer.push(c);
        }
    }

    return { rezagadosHoy, objetivoHoy, noContactadosAyer, citasVencidas, diaCeroHoy };
}

function actualizarVisualTortuga(modo = "normal") {
    if (ui.personajeSvg) ui.personajeSvg.innerHTML = generarSvgTortuga(modo, 90, paletaActual, true);
    if (ui.headerAvatar) ui.headerAvatar.innerHTML = generarSvgTortuga(modo, 46, paletaActual, false);
    if (ui.llamadorSvg) ui.llamadorSvg.innerHTML = generarSvgTortugaLlamador(paletaActual, faseEnojoActual);
    if (ui.llamador) {
        ui.llamador.classList.toggle("tiene-alerta", modo === "atenta" || modo === "molesta" || modo === "enojada");
    }
    if (ui.estadoTxt) {
        const textos = {
            normal: "Lista para ayudarte · 0 lecturas nube",
            saludar: "¡Qué onda! Aquí ando al tiro 😎",
            exito: "¡Meta cumplida! 🎷✨",
            sax: "¡Solo de saxofón en vivo! 🎷🎶",
            rubik: "Armando el Cubo Rubik... 🧊",
            dormida: "Zzz... echando pestañita 😴",
            maldad: "¡Ñam! Haciendo maldades 😈",
            chiste: "Modo bromista activado 😂",
            atenta: "Recordatorio pendiente · Fase 1",
            molesta: "Bajando los lentes · Fase 2",
            enojada: "¡Aventando lentes! · Fase 3"
        };
        ui.estadoTxt.textContent = textos[modo] || textos.normal;
    }
}

function detenerPaseoCrm() {
    if (paseoRafId) {
        cancelAnimationFrame(paseoRafId);
        paseoRafId = null;
    }
    if (ui.personaje) ui.personaje.classList.remove("caminando", "mirando-izq");
    if (ui.actor) {
        ui.actor.classList.add("transicion-suave");
        ui.actor.style.transform = "";
    }
}

function mostrarActor(mostrar) {
    if (!ui.actor || !ui.llamador) return;
    if (!mostrar) {
        detenerPaseoCrm();
        detenerSaxofonAudio();
    }
    ui.actor.classList.toggle("visible", mostrar);
    ui.llamador.classList.toggle("visible", !mostrar);
}

function ejecutarPaseoCrm() {
    if (!lepaMontada || !ui.actor || !ui.personaje) return;
    if (ui.panel && !ui.panel.classList.contains("oculto")) return;
    if (timerOcultar) clearTimeout(timerOcultar);
    detenerSaxofonAudio();
    ui.globo.classList.add("oculto");

    const vw = window.innerWidth || 1200;
    const desdeIzq = Math.random() < 0.6;
    let x = desdeIzq ? -95 : vw + 15;
    const finX = desdeIzq ? vw + 20 : -110;
    const dir = desdeIzq ? 1 : -1;

    ui.actor.classList.remove("transicion-suave");
    ui.actor.classList.add("visible");
    ui.llamador.classList.remove("visible");
    actualizarVisualTortuga("normal");
    ui.personaje.classList.add("caminando");
    ui.personaje.classList.toggle("mirando-izq", dir < 0);

    let lastTs = performance.now();
    const step = (now) => {
        if (document.hidden || (ui.panel && !ui.panel.classList.contains("oculto"))) {
            detenerPaseoCrm();
            mostrarActor(false);
            return;
        }
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        x += dir * 68 * dt;
        ui.actor.style.transform = `translate3d(${Math.round(x)}px, 0, 0)`;

        if ((desdeIzq && x >= finX) || (!desdeIzq && x <= finX)) {
            detenerPaseoCrm();
            mostrarActor(false);
            return;
        }
        paseoRafId = requestAnimationFrame(step);
    };
    paseoRafId = requestAnimationFrame(step);
}

function ejecutarActividadLepa(tipo = null, forzar = false) {
    if (!lepaMontada) return;
    if (!forzar && (!chistesActivos || document.hidden || estaSilenciada() || hayModalAbierto())) return;
    if (!forzar && ui.panel && !ui.panel.classList.contains("oculto")) return;
    if (!forzar && ui.globo && !ui.globo.classList.contains("oculto")) return;

    detenerPaseoCrm();
    // En automático solo actividades tranquilas (sin borrar letras del título, ni audio sorpresa, ni tapar la tabla)
    const actividades = forzar
        ? ["sax", "rubik", "dormida", "maldad", "chiste", "caminar"]
        : ["chiste", "rubik", "dormida"];
    const elegida = tipo || actividades[Math.floor(Math.random() * actividades.length)];

    if (elegida === "caminar") {
        ejecutarPaseoCrm();
        return;
    }

    if (elegida === "sax") {
        const cancion = reproducirCancionSax(forzar ? null : null);
        mostrarGlobo({
            html: `<strong>🎷 ¡Solo de Saxofón!</strong><br>Tocando: <em>${escapeHtml(cancion.nombre)}</em> 🎶😎`,
            modo: "sax",
            clave: null,
            textoAccion: "🎷 Otra canción",
            onAccion: () => ejecutarActividadLepa("sax", true),
            textoCerrar: "¡Bravo!",
            autoOcultarMs: 11000
        });
        return;
    }

    if (elegida === "rubik") {
        mostrarGlobo({
            html: `<strong>🧊 Armando el Cubo Rubik...</strong><br>Dame 30 segundos y te armo 2 caras sin quitarme los lentes 😎`,
            modo: "rubik",
            clave: null,
            textoCerrar: "Échale",
            autoOcultarMs: 10000
        });
        return;
    }

    if (elegida === "dormida") {
        mostrarGlobo({
            html: `<strong>😴 Zzz...</strong><br><em>(No estoy dormida, estoy descansando la vista tras los lentes…)</em>`,
            modo: "dormida",
            clave: null,
            textoCerrar: "¡Despierta!",
            autoOcultarMs: 11000
        });
        return;
    }

    if (elegida === "maldad") {
        const res = ejecutarTravesuraComerLetras();
        const msg = res
            ? `<strong>😈 ¡Ups! Me comí “${escapeHtml(res.comidas)}” del título…</strong><br>¡Ñam ñam! Sabe a café de agencia ☕ (ahorita las devuelvo, tranqui).`
            : `<strong>😈 Modo travesura:</strong><br>Vine a revisar que nadie deje clientes sin seguimiento… ¡aguas!`;
        mostrarGlobo({
            html: msg,
            modo: "maldad",
            clave: null,
            textoCerrar: "¡Devuélvelas! 😂",
            autoOcultarMs: 8000
        });
        return;
    }

    contarChisteEspontaneo(true);
}

function ocultarGloboYEsconder() {
    if (timerOcultar) clearTimeout(timerOcultar);
    if (ui.globo) ui.globo.classList.add("oculto");
    if (ui.panel && !ui.panel.classList.contains("oculto")) return;
    mostrarActor(false);
}

function mostrarGlobo({ html, modo = "normal", clave = null, textoAccion = "", onAccion = null, textoCerrar = "✓ Va", autoOcultarMs = 0 }) {
    if (!lepaMontada || !ui.globo || !ui.globoTexto) return;
    if (timerOcultar) clearTimeout(timerOcultar);

    claveAlertaActual = clave;
    accionGloboActual = onAccion;

    actualizarVisualTortuga(modo);
    mostrarActor(true);

    ui.globoTexto.innerHTML = html;
    ui.globo.classList.toggle("urgente", modo === "enojada" || modo === "molesta");
    ui.globo.classList.remove("oculto");

    if (ui.btnAccion) {
        if (textoAccion && typeof onAccion === "function") {
            ui.btnAccion.textContent = textoAccion;
            ui.btnAccion.classList.remove("hidden");
        } else {
            ui.btnAccion.classList.add("hidden");
        }
    }
    if (ui.btnCerrarGlobo) ui.btnCerrarGlobo.textContent = textoCerrar;

    if (autoOcultarMs > 0) {
        timerOcultar = setTimeout(() => {
            if (ui.panel && !ui.panel.classList.contains("oculto")) return;
            ocultarGloboYEsconder();
        }, autoOcultarMs);
    }
}

function contarChisteEspontaneo(forzar = false) {
    if (!lepaMontada) return;
    if (!forzar && (!chistesActivos || document.hidden || estaSilenciada() || hayModalAbierto())) return;
    if (!forzar && ui.panel && !ui.panel.classList.contains("oculto")) return;
    if (!forzar && ui.globo && !ui.globo.classList.contains("oculto")) return;

    const chiste = obtenerChisteAleatorioLepa();
    mostrarGlobo({
        html: `<strong>🐢 Chiste rápido de Lepa:</strong><br>${escapeHtml(chiste)}`,
        modo: "chiste",
        clave: null,
        textoAccion: "😂 Otro chiste",
        onAccion: () => contarChisteEspontaneo(true),
        textoCerrar: "Jaja va",
        autoOcultarMs: 13000
    });
}

function programarSiguienteChiste() {
    if (timerChiste) clearTimeout(timerChiste);
    const mins = 7 + Math.random() * 6; // Cada 7-13 min hace alguna actividad o chiste si está inactiva
    timerChiste = setTimeout(() => {
        ejecutarActividadLepa(null, false);
        programarSiguienteChiste();
    }, mins * 60 * 1000);
}

function abrirClienteDesdeLepa(client) {
    if (!client || !client.firebaseId) return;
    ocultarGloboYEsconder();
    if (ui.panel) ui.panel.classList.add("oculto");
    if (typeof window.openModal === "function") {
        window.openModal(client.firebaseId);
    }
}

function irACitadosVencidos() {
    ocultarGloboYEsconder();
    if (ui.panel) ui.panel.classList.add("oculto");

    const stats = analizarCarteraRAM();
    const primera = stats.citasVencidas[0];
    if (primera) {
        const targetTab = esClienteRezagado(primera)
            ? "rezagados"
            : (primera.tab_type === "inactivos" ? "inactivos" : (primera.tab_type === "primer" ? "primer" : "activos"));

        const mesInput = document.getElementById("mes-filtro");
        if (targetTab !== "inactivos" && primera.mes_anio && mesInput && mesInput.value !== primera.mes_anio) {
            mesInput.value = primera.mes_anio;
            mesInput.dispatchEvent(new Event("change"));
        }

        const tabBtn = document.querySelector(`.tabs-container .tab-btn[data-target="${targetTab}"]`);
        if (tabBtn && !tabBtn.classList.contains("active")) {
            tabBtn.click();
        }
    }

    setTimeout(() => {
        const btn = document.getElementById("filter-agendados");
        if (btn) btn.click();
    }, 60);
}

function evaluarPendientesCrm(permitirGlobo = true) {
    if (!lepaMontada) return;
    const stats = analizarCarteraRAM();
    const totalPend = stats.objetivoHoy.length + stats.noContactadosAyer.length + stats.citasVencidas.length;

    if (ui.badge) {
        ui.badge.textContent = String(totalPend);
        ui.badge.classList.toggle("hidden", totalPend === 0);
    }
    if (ui.badgeLlamador) {
        ui.badgeLlamador.textContent = String(totalPend);
        ui.badgeLlamador.classList.toggle("hidden", totalPend === 0);
    }

    // Si el usuario bajó pendientes respecto al estado anterior, limpiamos enojo y celebramos si cerró Objetivo de Hoy
    if (conteosPrevios) {
        if (stats.rezagadosHoy.length < conteosPrevios.rezagadosHoy) limpiarIgnorado("crm_rezagados_hoy");
        if (stats.citasVencidas.length < conteosPrevios.citasVencidas) limpiarIgnorado("crm_citas_vencidas");
        if (stats.noContactadosAyer.length < conteosPrevios.noContactadosAyer) limpiarIgnorado("crm_no_contactados");
        if (stats.objetivoHoy.length < conteosPrevios.objetivoHoy) limpiarIgnorado("crm_objetivo_hoy");

        if (conteosPrevios.objetivoHoy > 0 && stats.objetivoHoy.length === 0 && !estaSilenciada() && !hayModalAbierto()) {
            faseEnojoActual = 0;
            conteosPrevios = {
                rezagadosHoy: stats.rezagadosHoy.length,
                citasVencidas: stats.citasVencidas.length,
                noContactadosAyer: stats.noContactadosAyer.length,
                objetivoHoy: stats.objetivoHoy.length
            };
            reproducirCancionSax("victoria");
            mostrarGlobo({
                html: `<strong>¡Esoooo! 🎷🎉</strong><br>Terminaste todo tu <strong>Objetivo de Hoy</strong>. ¡Ahí te va tu solo de saxofón de victoria!`,
                modo: "sax",
                clave: null,
                textoCerrar: "¡Gracias!",
                autoOcultarMs: 9500
            });
            return;
        }
    }

    conteosPrevios = {
        rezagadosHoy: stats.rezagadosHoy.length,
        citasVencidas: stats.citasVencidas.length,
        noContactadosAyer: stats.noContactadosAyer.length,
        objetivoHoy: stats.objetivoHoy.length
    };

    if (ui.panel && !ui.panel.classList.contains("oculto")) {
        renderPulsoCrm(stats);
    }

    if (!permitirGlobo || document.hidden || estaSilenciada() || hayModalAbierto()) return;
    if (ui.panel && !ui.panel.classList.contains("oculto")) return;

    const ahora = Date.now();
    const candidatos = [];

    if (stats.rezagadosHoy.length > 0) {
        const primero = stats.rezagadosHoy[0];
        candidatos.push({
            clave: "crm_rezagados_hoy",
            cuerpo: `tienes <strong>${stats.rezagadosHoy.length} cliente(s) prioritarios de Rezagados</strong> para hoy (como <strong>${escapeHtml(primero.cliente)}</strong>). ¿Lo abrimos de una vez?`,
            textoAccion: "Abrir prioritario",
            onAccion: () => abrirClienteDesdeLepa(primero)
        });
    } else {
        limpiarIgnorado("crm_rezagados_hoy");
    }

    if (stats.citasVencidas.length > 0) {
        candidatos.push({
            clave: "crm_citas_vencidas",
            cuerpo: `hay <strong>${stats.citasVencidas.length} cita(s) vencida(s)</strong> sin validar asistencia. Échales un ojo para ver si reagendaron.`,
            textoAccion: "Ver citas vencidas",
            onAccion: irACitadosVencidos
        });
    } else {
        limpiarIgnorado("crm_citas_vencidas");
    }

    if (stats.noContactadosAyer.length > 0) {
        const primero = stats.noContactadosAyer[0];
        candidatos.push({
            clave: "crm_no_contactados",
            cuerpo: `quedaron <strong>${stats.noContactadosAyer.length} pendiente(s) de ayer</strong> sin contactar (${escapeHtml(primero.cliente)}). Te puedo abrir el primero.`,
            textoAccion: "Abrir pendiente",
            onAccion: () => abrirClienteDesdeLepa(primero)
        });
    } else {
        limpiarIgnorado("crm_no_contactados");
    }

    if (stats.objetivoHoy.length > 0) {
        const primero = stats.objetivoHoy[0];
        const extraDiaCero = stats.diaCeroHoy.length > 0 ? ` (incluye <strong>${stats.diaCeroHoy.length}</strong> en Día Cero)` : "";
        candidatos.push({
            clave: "crm_objetivo_hoy",
            cuerpo: `te quedan <strong>${stats.objetivoHoy.length} contacto(s)</strong> en tu Objetivo de Hoy${extraDiaCero}. ¿Le damos al siguiente?`,
            textoAccion: "Abrir siguiente",
            onAccion: () => abrirClienteDesdeLepa(primero)
        });
    } else {
        limpiarIgnorado("crm_objetivo_hoy");
    }

    const elegido = candidatos.find(c => (enfriamiento.get(c.clave) || 0) <= ahora);
    if (!elegido) {
        if (candidatos.length === 0) {
            faseEnojoActual = 0;
            actualizarVisualTortuga("normal");
        }
        return;
    }

    const veces = obtenerConteoIgnorado(elegido.clave);
    const { fase, modo } = calcularFasePorIgnorados(veces);
    faseEnojoActual = fase;

    const prefijo = obtenerPrefijoFase(fase);
    const textoCerrar = fase >= 3 ? "Ya voy 😅" : (fase === 2 ? "Ahorita" : "Después");

    mostrarGlobo({
        html: `${prefijo}${elegido.cuerpo}`,
        modo,
        clave: elegido.clave,
        textoAccion: elegido.textoAccion,
        onAccion: elegido.onAccion,
        textoCerrar
    });
}

function renderPulsoCrm(stats = analizarCarteraRAM()) {
    if (!ui.pulsoBox) return;
    const primeroHoy = stats.rezagadosHoy[0] || stats.objetivoHoy[0] || stats.noContactadosAyer[0] || null;

    ui.pulsoBox.innerHTML = `
        <div class="lepa-crm-stat-grid">
            <div class="lepa-crm-stat"><span>Objetivo Hoy</span><strong>${stats.objetivoHoy.length}</strong></div>
            <div class="lepa-crm-stat is-prio"><span>Rezagados Hoy</span><strong>${stats.rezagadosHoy.length}</strong></div>
            <div class="lepa-crm-stat is-prio"><span>No Contactados</span><strong>${stats.noContactadosAyer.length}</strong></div>
            <div class="lepa-crm-stat"><span>Citas Vencidas</span><strong>${stats.citasVencidas.length}</strong></div>
        </div>
        ${primeroHoy
            ? `<button type="button" class="btn-corp-primary lepa-crm-fullbtn" id="lepaCrmAbrirSiguiente">Abrir siguiente: ${escapeHtml(primeroHoy.cliente)}</button>`
            : `<div class="lepa-crm-ok">✓ ¡Sin pendientes atrasados por ahora!</div>`
        }
    `;

    const btnSig = document.getElementById("lepaCrmAbrirSiguiente");
    if (btnSig && primeroHoy) {
        btnSig.addEventListener("click", () => abrirClienteDesdeLepa(primeroHoy));
    }
}

function responderChatCrm(texto) {
    const q = normalizar(texto);
    if (!q) return { modo: "normal", html: "Escríbeme el nombre de un cliente, un VIN, una objeción o pídeme un chiste 🐢👓" };

    // 1. Chiste
    if (/\b(chiste|risa|broma|cuentame algo|divierteme)\b/.test(q)) {
        return { modo: "chiste", html: `<strong>¡Ahí te va! 🐢😂</strong><br>${escapeHtml(obtenerChisteAleatorioLepa())}` };
    }

    // 2. Cálculo IVA rápido
    if (/\b(iva|impuesto|desglos|sin iva|con iva|mas iva)\b/.test(q)) {
        const m = q.replace(/,/g, "").match(/(\d+(?:\.\d+)?)/);
        if (m) {
            const monto = parseFloat(m[1]);
            if (monto > 0) {
                const fmt = (n) => "$" + n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                if (/\b(sin iva|desglos)\b/.test(q)) {
                    const sub = monto / 1.16;
                    return { modo: "hablando", html: `<strong>Desglose IVA (16%):</strong><br>• Subtotal: <strong>${fmt(sub)}</strong><br>• IVA: ${fmt(monto - sub)}` };
                }
                return { modo: "hablando", html: `<strong>Cálculo +16% IVA:</strong><br>• Subtotal: ${fmt(monto)}<br>• Total con IVA: <strong>${fmt(monto * 1.16)}</strong>` };
            }
        }
    }

    // 3. Resumen / Cómo voy
    if (/\b(como voy|resumen|pendiente|objetivo|hoy|rezagado|prioridad)\b/.test(q)) {
        const s = analizarCarteraRAM();
        return {
            modo: s.objetivoHoy.length === 0 && s.noContactadosAyer.length === 0 ? "exito" : "hablando",
            html: `<strong>Tu pulso de hoy 🐢👓</strong><br>• Objetivo de Hoy: <strong>${s.objetivoHoy.length}</strong> (Rezagados: <strong>${s.rezagadosHoy.length}</strong> · Día Cero: <strong>${s.diaCeroHoy.length}</strong>)<br>• No Contactados ayer: <strong>${s.noContactadosAyer.length}</strong><br>• Citas vencidas: <strong>${s.citasVencidas.length}</strong>`
        };
    }

    // 4. Guías por kilometraje
    const matchKm = q.match(/\b(10|20|30|40|50|60|80|100)\s*(?:k|mil|000)?\b/);
    if (matchKm && /\b(servicio|mant|km|kilomet|toca|incluye|guia)\b/.test(q)) {
        const km = parseInt(matchKm[1], 10);
        const guia = GUIAS_KM_CRM[km] || GUIAS_KM_CRM[40];
        return { modo: "hablando", html: `<strong>Guía rápida Hyundai:</strong><br>${escapeHtml(guia)}` };
    }

    // 5. Objeciones de clientes
    const obj = OBJECIONES_CRM.find(o => o.claves.some(c => q.includes(c)));
    if (obj) {
        return { modo: "hablando", html: `<strong>${escapeHtml(obj.titulo)}</strong><br>${obj.texto}` };
    }

    // 6. Buscar cliente en RAM (por nombre, VIN, orden o teléfono)
    const palabras = q.split(" ").filter(w => w.length >= 3);
    if (palabras.length > 0) {
        const found = dbRef.find(c => {
            if (!c || c.tab_type === "papelera") return false;
            const hay = normalizar(`${c.cliente || ""} ${c.vin || ""} ${c.orden || ""} ${c.telefono || ""}`);
            return palabras.every(p => hay.includes(p));
        });
        if (found) {
            const safeId = escapeHtml(found.firebaseId || "");
            return {
                modo: "exito",
                html: `<strong>Encontré a ${escapeHtml(found.cliente)}</strong><br>• Auto: ${escapeHtml(found.auto || "N/D")} (${escapeHtml(found.modelo_anio || "N/D")})<br>• Tel: <strong>${escapeHtml(found.telefono || "Pendiente")}</strong> · VIN: ${escapeHtml(found.vin || "N/D")}<br>• Próx. servicio: ${escapeHtml(found.proximo_servicio || "Sin Fecha")}<br><button type="button" class="lepa-crm-inline-btn" onclick="window.openModal('${safeId}')">Abrir ficha del cliente</button>`
            };
        }
    }

    return null; // Delegar a Gemini + Google Search
}

function agregarMensajeChat(autor, html, modo = "hablando") {
    if (!ui.chatBox) return;
    const div = document.createElement("div");
    div.className = autor === "yo" ? "lepa-crm-msg yo" : "lepa-crm-msg ia";
    div.innerHTML = autor === "yo"
        ? `<div>${escapeHtml(html)}</div>`
        : `<span class="lepa-crm-msg-av">${generarSvgTortuga(modo, 28, paletaActual, false)}</span><div>${html}</div>`;
    ui.chatBox.appendChild(div);
    ui.chatBox.scrollTop = ui.chatBox.scrollHeight;
}

function construirUI() {
    if (document.getElementById("lepaCrmRoot")) return;

    const contenedorLepa = document.getElementById("main-screen") || document.body;
    contenedorLepa.insertAdjacentHTML("beforeend", `
        <div id="lepaCrmRoot" class="lepa-crm-escenario">
            <!-- Escenario vivo de la Tortuga con Lentes -->
            <div class="lepa-crm-actor transicion-suave" id="lepaCrmActor">
                <div class="lepa-crm-globo oculto" id="lepaCrmGlobo">
                    <div class="lepa-crm-globo-txt" id="lepaCrmGloboTexto"></div>
                    <div class="lepa-crm-globo-acciones">
                        <button type="button" class="lepa-crm-btn-accion hidden" id="lepaCrmBtnAccion"></button>
                        <button type="button" class="lepa-crm-btn-mini" id="lepaCrmBtnAbrirPanel" title="Abrir Chat IA de Lepa">💬</button>
                        <button type="button" class="lepa-crm-btn-cerrar" id="lepaCrmBtnCerrarGlobo">✓ Va</button>
                    </div>
                </div>

                <!-- Burbujas difuminadas radiales alrededor de Lepa (mismo diseño que Prepiking) -->
                <div class="lepa-burbujas-menu" id="lepaCrmMenuBurbujas" aria-label="Menú rápido de Lepa">
                    <button type="button" class="lepa-burbuja-item" id="lepaCrmBurbujaChat" style="--bx:-24px; --by:-112px;" title="Abrir Chat IA de Lepa">
                        <span class="lepa-burbuja-icono">💬</span>
                        <span class="lepa-burbuja-lbl">Chat IA</span>
                    </button>
                    <button type="button" class="lepa-burbuja-item" id="lepaCrmBurbujaMensajes" style="--bx:48px; --by:-122px;" title="Mensajes vía Lepa">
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

                <button type="button" class="lepa-crm-personaje" id="lepaCrmPersonaje" title="Clic para ver opciones de Lepa">
                    <span id="lepaCrmPersonajeSvg">${generarSvgTortuga("normal", 90, paletaActual, true)}</span>
                    <span class="lepa-crm-badge hidden" id="lepaCrmBadge">0</span>
                </button>
            </div>

            <!-- Caparazón en esquina inferior izquierda: al darle clic sale Lepa -->
            <button type="button" class="lepa-crm-llamador visible" id="lepaCrmLlamador" title="Clic en el caparazón para que salga Lepa">
                <span id="lepaCrmLlamadorSvg">${generarSvgTortugaLlamador(paletaActual, 0)}</span>
                <span class="lepa-crm-badge hidden" id="lepaCrmBadgeLlamador">0</span>
            </button>

            <!-- Panel minimalista de Chat IA -->
            <div class="lepa-crm-panel oculto" id="lepaCrmPanel" role="dialog" aria-label="Chat IA de Lepa">
                <div class="lepa-crm-panel-head">
                    <div class="lepa-crm-head-id">
                        <span class="lepa-crm-head-av" id="lepaCrmHeaderAvatar">${generarSvgTortuga("normal", 46, paletaActual, false)}</span>
                        <div>
                            <div class="lepa-crm-head-title"><strong>Lepa</strong> <span class="lepa-crm-pill">IA</span></div>
                            <div class="lepa-crm-head-sub" id="lepaCrmEstadoTxt">En línea · Lista para orientarte</div>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:5px;">
                        <button type="button" class="lepa-crm-x" id="lepaCrmToggleGeminiBox" title="Configurar Gemini Worker" style="font-size:13px;">⚙</button>
                        <button type="button" class="lepa-crm-x" id="lepaCrmCerrarPanel" title="Cerrar">✕</button>
                    </div>
                </div>

                <div class="lepa-crm-bloque oculto" id="lepaCrmGeminiBox" style="padding:8px 12px; border-bottom:1px solid rgba(0,0,0,0.08); background:#faf8f2;">
                    <span class="lepa-crm-label" style="display:block; margin-bottom:4px;">✨ Endpoint Gemini Worker</span>
                    <div style="display:flex; gap:5px;">
                        <input type="text" id="lepaCrmGeminiUrl" class="lepa-crm-input" style="font-size:11px; padding:6px 10px;" placeholder="URL de Worker o AIza... (solo esta PC)" value="${escapeHtml(obtenerEndpointGemini())}">
                        <button type="button" id="lepaCrmGeminiSave" class="lepa-crm-chip" style="font-weight:700;">Guardar</button>
                    </div>
                </div>

                <div class="lepa-crm-body" id="lepaCrmTab-chat">
                    <div class="lepa-crm-chat-box" id="lepaCrmChatBox"></div>
                    <div class="lepa-crm-chips" id="lepaCrmChips"></div>
                    <form class="lepa-crm-form" id="lepaCrmForm" autocomplete="off">
                        <input type="text" id="lepaCrmInput" class="lepa-crm-input" placeholder="Busca cliente/VIN, objeción o pregunta a Google/Gemini...">
                        <button type="submit" class="lepa-crm-send" title="Enviar">➤</button>
                    </form>
                </div>
            </div>
        </div>
    `);

    ui.actor = document.getElementById("lepaCrmActor");
    ui.personaje = document.getElementById("lepaCrmPersonaje");
    ui.personajeSvg = document.getElementById("lepaCrmPersonajeSvg");
    ui.menuBurbujas = document.getElementById("lepaCrmMenuBurbujas");
    ui.llamador = document.getElementById("lepaCrmLlamador");
    ui.llamadorSvg = document.getElementById("lepaCrmLlamadorSvg");
    ui.badge = document.getElementById("lepaCrmBadge");
    ui.badgeLlamador = document.getElementById("lepaCrmBadgeLlamador");
    ui.globo = document.getElementById("lepaCrmGlobo");
    ui.globoTexto = document.getElementById("lepaCrmGloboTexto");
    ui.btnAccion = document.getElementById("lepaCrmBtnAccion");
    ui.btnCerrarGlobo = document.getElementById("lepaCrmBtnCerrarGlobo");
    ui.panel = document.getElementById("lepaCrmPanel");
    ui.headerAvatar = document.getElementById("lepaCrmHeaderAvatar");
    ui.estadoTxt = document.getElementById("lepaCrmEstadoTxt");
    ui.chatBox = document.getElementById("lepaCrmChatBox");
    ui.pulsoBox = null;
    ui.input = document.getElementById("lepaCrmInput");

    const renderChipsPersonalizados = () => {
        const cont = document.getElementById("lepaCrmChips");
        if (!cont) return;
        const lista = adminMode
            ? [
                { q: "¿Cómo voy hoy?", lbl: "¿Cómo voy?" },
                { q: "Garantía Hyundai", lbl: "Garantía" },
                { q: "Servicio 40,000 km", lbl: "Guía 40k" },
                { q: "Cuéntame un chiste", lbl: "😂 Chiste" }
            ]
            : [
                { q: "¿Cómo voy hoy?", lbl: "¿Cómo voy?" },
                { q: "Dice que está caro", lbl: "Objeción precio" },
                { q: "Lo llevó a otro taller", lbl: "Otro taller" },
                { q: "Apenas tiene pocos kilómetros", lbl: "Poco km" },
                { q: "Cuéntame un chiste", lbl: "😂 Chiste" }
            ];
        cont.innerHTML = lista.map(c => `<button type="button" class="lepa-crm-chip" data-q="${escapeHtml(c.q)}">${escapeHtml(c.lbl)}</button>`).join("");
    };
    renderChipsPersonalizados();

    const toggleBurbujas = (abrir = null) => {
        if (!ui.menuBurbujas) return;
        const abrirReal = abrir === null ? !ui.menuBurbujas.classList.contains("abierto") : abrir;
        if (abrirReal) {
            ui.panel.classList.add("oculto");
            ui.globo.classList.add("oculto");
            mostrarActor(true);
            actualizarVisualTortuga("saludar");
            ui.menuBurbujas.classList.add("abierto");
        } else {
            ui.menuBurbujas.classList.remove("abierto");
            if (ui.panel.classList.contains("oculto") && ui.globo.classList.contains("oculto")) {
                mostrarActor(false);
            }
        }
    };

    const togglePanel = (abrir = null) => {
        const abrirReal = abrir === null ? ui.panel.classList.contains("oculto") : abrir;
        if (ui.menuBurbujas) ui.menuBurbujas.classList.remove("abierto");
        ui.panel.classList.toggle("oculto", !abrirReal);
        if (abrirReal) {
            ui.globo.classList.add("oculto");
            mostrarActor(true);
            renderChipsPersonalizados();
            if (ui.chatBox.children.length === 0) {
                const perfilSaludo = adminMode ? "Modo Administrador" : "Control de Citas";
                agregarMensajeChat("ia", `¡Hola (${perfilSaludo})! Soy <strong>Lepa</strong> 🐢😎. Pregúntame por cualquier cliente/VIN, objeciones, dudas técnicas (busco con Google/Gemini) o pídeme un chiste.`, "saludar");
            }
            setTimeout(() => ui.input?.focus(), 60);
        } else {
            if (ui.globo.classList.contains("oculto")) mostrarActor(false);
        }
    };

    ui.llamador.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBurbujas(true);
    });
    ui.personaje.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!ui.panel.classList.contains("oculto")) {
            togglePanel(false);
        } else {
            toggleBurbujas();
        }
    });

    document.getElementById("lepaCrmBurbujaChat")?.addEventListener("click", (e) => {
        e.stopPropagation();
        togglePanel(true);
    });
    document.getElementById("lepaCrmBurbujaMensajes")?.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBurbujas(false);
        if (typeof window.abrirMensajeClienteCrm === "function") {
            window.abrirMensajeClienteCrm(null);
        }
    });
    document.addEventListener("click", (e) => {
        if (!ui.menuBurbujas?.classList.contains("abierto")) return;
        if (e.target.closest("#lepaCrmActor") || e.target.closest("#lepaCrmLlamador")) return;
        toggleBurbujas(false);
    });

    document.getElementById("lepaCrmBtnAbrirPanel").addEventListener("click", () => togglePanel(true));
    document.getElementById("lepaCrmCerrarPanel").addEventListener("click", () => togglePanel(false));
    document.getElementById("lepaCrmToggleGeminiBox")?.addEventListener("click", () => {
        document.getElementById("lepaCrmGeminiBox")?.classList.toggle("oculto");
    });

    ui.btnAccion.addEventListener("click", () => {
        if (typeof accionGloboActual === "function") accionGloboActual();
    });

    ui.btnCerrarGlobo.addEventListener("click", () => {
        if (claveAlertaActual) {
            const veces = registrarIgnorado(claveAlertaActual);
            enfriamiento.set(claveAlertaActual, Date.now() + 8 * 60 * 1000);
            faseEnojoActual = calcularFasePorIgnorados(veces).fase;
            actualizarVisualTortuga(calcularFasePorIgnorados(veces).modo);
        }
        claveAlertaActual = null;
        accionGloboActual = null;
        ocultarGloboYEsconder();
    });

    // Chat submit + chips (local instantáneo -> Gemini + Google Search si es duda abierta)
    const enviar = async (txt) => {
        const limpio = String(txt || "").trim();
        if (!limpio) return;
        agregarMensajeChat("yo", limpio);
        if (ui.input) ui.input.value = "";

        const respLocal = responderChatCrm(limpio);
        if (respLocal) {
            agregarMensajeChat("ia", respLocal.html, respLocal.modo);
            actualizarVisualTortuga(respLocal.modo);
            return;
        }

        actualizarVisualTortuga("pensando");
        const placeholder = document.createElement("div");
        placeholder.className = "lepa-crm-msg ia";
        placeholder.innerHTML = `<span class="lepa-crm-msg-av">${generarSvgTortuga("pensando", 28, paletaActual, false)}</span><div><em>Consultando con Google + Gemini...</em></div>`;
        ui.chatBox.appendChild(placeholder);
        ui.chatBox.scrollTop = ui.chatBox.scrollHeight;

        const respAi = await consultarLepaGemini({
            pregunta: limpio,
            rol: adminMode ? "Administrador CRM Retención Hyundai" : "Control de Citas / CRM Retención Hyundai",
            nombre: adminMode ? "Admin" : "Control de Citas"
        });
        placeholder.remove();
        if (respAi) {
            agregarMensajeChat("ia", respAi.html, respAi.modo || "hablando");
            actualizarVisualTortuga(respAi.modo || "hablando");
        }
    };

    document.getElementById("lepaCrmForm").addEventListener("submit", (e) => {
        e.preventDefault();
        enviar(ui.input.value);
    });

    document.getElementById("lepaCrmChips").addEventListener("click", (e) => {
        const chip = e.target.closest(".lepa-crm-chip");
        if (chip) enviar(chip.dataset.q);
    });

    document.getElementById("lepaCrmGeminiSave")?.addEventListener("click", () => {
        const inp = document.getElementById("lepaCrmGeminiUrl");
        const btn = document.getElementById("lepaCrmGeminiSave");
        if (!inp) return;
        guardarEndpointGemini(inp.value);
        if (btn) {
            btn.textContent = "✓ Guardado";
            setTimeout(() => { btn.textContent = "Guardar"; }, 1800);
        }
    });
}

export function initLepaCrm(databaseRef) {
    if (Array.isArray(databaseRef)) dbRef = databaseRef;
    if (lepaMontada) {
        evaluarPendientesCrm(false);
        return;
    }
    lepaMontada = true;
    construirUI();

    // Primer chequeo suave después de 6s para no interrumpir la entrada inicial
    setTimeout(() => evaluarPendientesCrm(true), 6000);
    timerChequeo = setInterval(() => evaluarPendientesCrm(true), 120 * 1000);
    programarSiguienteChiste();
}

export function actualizarLepaCrm(databaseRef) {
    if (Array.isArray(databaseRef)) dbRef = databaseRef;
    if (!lepaMontada) return;
    evaluarPendientesCrm(false);
}
