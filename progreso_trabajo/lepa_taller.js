// #region 1. CONFIGURACIÓN Y AVATAR UNIFICADO DE LEPA (TORTUGUITA AZUL + CAPARAZÓN + BURBUJAS)
import {
    PALETAS_TORTUGA,
    normalizarPaletaTortuga,
    generarSvgTortuga,
    generarSvgTortugaLlamador
} from "../prepiking/js/lepa/lepa-avatar.js";

const FMT_MXN = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const CACHE_CLIMA_KEY = "lepa_cache_clima_v1";
const AVATAR_ESTILO_KEY = "lepa_paleta_tortuga_v1";
const SILENCIO_KEY = "lepa_taller_silencio_hasta";

let cfg = { rol: "", nombre: "Taller", esJefe: false, onNavegar: null, onAbrirMensajes: null, onAbrirGuia: null };
let datosActuales = null;
let clima = { temp: null, viento: 0, texto: "Coatzacoalcos, Ver.", esCalor: false, esNorte: false, esLluvia: false };
let paletaActual = normalizarPaletaTortuga(localStorage.getItem(AVATAR_ESTILO_KEY) || "clasico");

let tabActiva = "resumen";
let alertaDescartadaKey = "";
let escondido = true; // Inicia en su caparazón igual que en Prepiking
let ui = null;
let timerClima = null;

function esc(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function estaSilenciada() {
    const hasta = parseInt(localStorage.getItem(SILENCIO_KEY) || "0", 10);
    return Date.now() < hasta;
}
// #endregion

// #region 2. SVG UNIFICADO DE LEPA (TORTUGUITA AZUL CON LENTES + CAPARAZÓN)
function generarSvgLepa(modo = "normal", tam = 88, paletaId = paletaActual, cuerpoCompleto = true) {
    return generarSvgTortuga(modo, tam, paletaId, cuerpoCompleto);
}

function generarSvgOrejas(paletaId = paletaActual) {
    return generarSvgTortugaLlamador(paletaId, 0);
}
// #endregion

// #region 3. CLIMA DE COATZACOALCOS (CACHÉ 40 MIN)
async function consultarClima() {
    try {
        const raw = JSON.parse(localStorage.getItem(CACHE_CLIMA_KEY) || "null");
        if (raw?.ts && (Date.now() - raw.ts) < 40 * 60 * 1000 && raw.data) {
            clima = raw.data;
            refrescarUI();
            return;
        }
    } catch { /* sin caché */ }

    try {
        const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=18.1345&longitude=-94.4590&current_weather=true");
        if (!res.ok) return;
        const data = await res.json();
        const cw = data?.current_weather;
        if (!cw) return;
        const temp = Math.round(cw.temperature);
        const viento = Math.round(cw.windspeed || 0);
        const code = Number(cw.weathercode || 0);
        const esNorte = viento >= 35;
        const esLluvia = code >= 51;
        const esCalor = temp >= 31;

        let texto = `Coatzacoalcos ${temp}°C · Viento ${viento} km/h. Buen ritmo en bahía.`;
        if (esNorte) texto = `¡Norte en Coatza! ${temp}°C · Viento ${viento} km/h. Precaución en patios y rampas.`;
        else if (esLluvia) texto = `Lluvia en Coatza (${temp}°C). Revisa limpiaparabrisas y llantas en cada servicio.`;
        else if (esCalor) texto = `Calor fuerte en Coatza (${temp}°C). Mantente hidratado en bahía.`;

        clima = { temp, viento, code, texto, esCalor, esNorte, esLluvia };
        try { localStorage.setItem(CACHE_CLIMA_KEY, JSON.stringify({ ts: Date.now(), data: clima })); } catch { /* cuota */ }
        refrescarUI();
    } catch { /* sin red */ }
}
// #endregion

// #region 4. CONSTRUCCIÓN DE INTERFAZ Y MOTOR DE ALERTAS
function evaluarAlertaActual() {
    if (!datosActuales) return null;

    if (cfg.esJefe) {
        if (datosActuales.devueltos > 0) {
            return {
                key: `dev_${datosActuales.devueltos}`,
                urgente: true,
                badge: datosActuales.devueltos,
                texto: `<strong>${datosActuales.devueltos} unidad(es) devuelta(s)</strong> por técnico esperando reasignación en Recepción.`,
                accionTexto: "Ver Recepción",
                vistaDestino: "recepcion"
            };
        }
        if (datosActuales.espera > 0) {
            return {
                key: `esp_${datosActuales.espera}`,
                urgente: false,
                badge: datosActuales.espera,
                texto: `Tienes <strong>${datosActuales.espera} unidad(es) en espera</strong> listas para asignar a bahía.`,
                accionTexto: "Ir a Recepción",
                vistaDestino: "recepcion"
            };
        }
        return null;
    }

    // Perfil Técnico
    if (datosActuales.porAceptar > 0) {
        return {
            key: `asig_${datosActuales.porAceptar}`,
            urgente: true,
            badge: datosActuales.porAceptar,
            texto: `¡Ey ${esc(cfg.nombre)}! Tienes <strong>${datosActuales.porAceptar} unidad(es) nueva(s)</strong> esperando que aceptes en bahía.`,
            accionTexto: "Ver Bahías",
            vistaDestino: "bahias"
        };
    }

    if (datosActuales.corteAnteriorPorPagar && datosActuales.corteAnteriorPorPagar.monto > 0) {
        const ant = datosActuales.corteAnteriorPorPagar;
        return {
            key: `pago_${ant.id}_${Math.round(ant.monto)}`,
            urgente: false,
            badge: 0,
            texto: `Corte <strong>${esc(ant.etiquetaCorta)}</strong> cerrado: estimado <strong>${FMT_MXN.format(ant.monto)}</strong> (${ant.facturados} mant.). Pago: <strong>${esc(ant.pagoTexto)}</strong>.`,
            accionTexto: "Ver Destajo",
            vistaDestino: "destajo"
        };
    }

    if (datosActuales.corteActual && datosActuales.corteActual.facturados > 0) {
        const cur = datosActuales.corteActual;
        return {
            key: `cur_${cur.id}_${cur.facturados}`,
            urgente: false,
            badge: 0,
            texto: `Llevas <strong>${cur.facturados} mant. facturado(s)</strong> en este corte (${FMT_MXN.format(cur.monto)} est.). Pago: ${esc(cur.pagoTexto)}.`,
            accionTexto: "Ver Destajo",
            vistaDestino: "destajo"
        };
    }

    return null;
}

function resolverModo(alerta) {
    if (alerta?.urgente) return "alerta";
    if (datosActuales?.corteActual?.facturados > 0 && !cfg.esJefe) return "exito";
    if (clima.esNorte) return "norte";
    if (clima.esCalor) return "calor";
    return "normal";
}

function renderizarCuerpoPanel() {
    if (!ui?.tabBody) return;
    const d = datosActuales || {};
    const cur = d.corteActual || { etiquetaCorta: "Corte actual", pagoTexto: "-", facturados: 0, monto: 0, montoMto: 0, montoRep: 0, sinSabana: 0 };
    const ant = d.corteAnteriorPorPagar;

    if (tabActiva === "resumen") {
        if (cfg.esJefe) {
            ui.tabBody.innerHTML = `
                <div class="lepa-bloque">
                    <div class="lepa-label-mini">Pulso en tiempo real</div>
                    <div>En espera: <strong>${d.espera || 0}</strong> · Devueltos: <strong class="txt-err">${d.devueltos || 0}</strong></div>
                    <div>Por aceptar: <strong class="txt-info">${d.porAceptar || 0}</strong> · Trabajando: <strong class="txt-warn">${d.trabajando || 0}</strong></div>
                    <div>Terminados activos hoy: <strong class="txt-ok">${d.terminados || 0}</strong></div>
                </div>
                <div class="lepa-bloque">
                    <div class="lepa-label-mini">Destajo Equipo · ${esc(cur.etiquetaCorta)}</div>
                    <div class="lepa-monto-grande">${FMT_MXN.format(cur.monto || 0)}</div>
                    <div style="color:var(--texto-secundario); font-size:0.74rem; margin-top:2px;">
                        ${cur.facturados || 0} mant. facturados · Pago: <strong>${esc(cur.pagoTexto)}</strong>
                    </div>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-pildora lepa-btn-full" data-lepa-nav="destajo">Ver Pago</button>
                    <button type="button" class="btn-oscuro lepa-btn-full" data-lepa-nav="juegos">Jugar</button>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-pildora lepa-btn-full" id="lepaBtnMensajes">💬 Mensajes</button>
                    <button type="button" class="btn-pildora lepa-btn-full" id="lepaBtnGuia">¿Cómo funciona?</button>
                </div>
            `;
        } else {
            ui.tabBody.innerHTML = `
                <div class="lepa-bloque">
                    <div class="lepa-label-mini">Tu Corte Actual · ${esc(cur.etiquetaCorta)}</div>
                    <div class="lepa-monto-grande">${FMT_MXN.format(cur.monto || 0)}</div>
                    <div style="color:var(--texto-secundario); font-size:0.74rem; margin-top:3px;">
                        Mantenimientos facturados: <strong>${cur.facturados || 0}</strong>
                    </div>
                    <div style="color:var(--texto-secundario); font-size:0.74rem; margin-top:2px;">
                        Fecha de pago: <strong>${esc(cur.pagoTexto)}</strong>
                    </div>
                </div>
                ${ant ? `
                    <div class="lepa-bloque">
                        <div class="lepa-label-mini">Corte Anterior por Cobrar · ${esc(ant.etiquetaCorta)}</div>
                        <div><strong>${FMT_MXN.format(ant.monto || 0)}</strong> (${ant.facturados || 0} mant.)</div>
                        <div style="color:var(--color-ok); font-size:0.74rem; font-weight:700;">Se paga: ${esc(ant.pagoTexto)}</div>
                    </div>
                ` : ""}
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-pildora lepa-btn-full" data-lepa-nav="destajo">Mi Pago</button>
                    <button type="button" class="btn-oscuro lepa-btn-full" data-lepa-nav="juegos">Jugar</button>
                </div>
                <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-pildora lepa-btn-full" id="lepaBtnMensajes">💬 Mensajes</button>
                    <button type="button" class="btn-pildora lepa-btn-full" id="lepaBtnGuia">¿Cómo funciona?</button>
                </div>
            `;
        }
        return;
    }

    if (tabActiva === "pulso") {
        const porTec = Array.isArray(d.resumenTecnicos) && d.resumenTecnicos.length > 0
            ? d.resumenTecnicos.map(t => `<div style="display:flex; justify-content:space-between; padding:3px 0; border-bottom:1px dashed var(--borde-suave);">
                <span><strong>${esc(t.nombre)}</strong> (${t.facturados} mant.)</span>
                <strong class="txt-ok">${FMT_MXN.format(t.monto)}</strong>
            </div>`).join("")
            : `<div style="color:var(--texto-secundario);">Sin mantenimientos facturados en este corte aún.</div>`;

        ui.tabBody.innerHTML = `
            <div class="lepa-bloque">
                <div class="lepa-label-mini">Clima · Coatzacoalcos</div>
                <div>${esc(clima.texto)}</div>
            </div>
            <div class="lepa-bloque">
                <div class="lepa-label-mini">${cfg.esJefe ? "Destajo por técnico (corte actual)" : "Desglose de tu Mano de Obra"}</div>
                ${cfg.esJefe ? porTec : `
                    <div>MO Mantenimiento: <strong>${FMT_MXN.format(cur.montoMto || 0)}</strong></div>
                    <div>MO Reparación / Adic.: <strong>${FMT_MXN.format(cur.montoRep || 0)}</strong></div>
                    ${cur.sinSabana > 0 ? `<div style="color:var(--color-warn); font-size:0.74rem; margin-top:4px;">${cur.sinSabana} factura(s) esperan actualización de Sábana.</div>` : ""}
                `}
            </div>
        `;
        return;
    }

    // Tab: Estilo y preferencias
    const silenciada = estaSilenciada();
    ui.tabBody.innerHTML = `
        <div class="lepa-bloque">
            <div class="lepa-label-mini">Color de Lepa</div>
            <div class="lepa-avatar-grid">
                ${Object.values(PALETAS_LEPA).map(p => `
                    <button type="button" class="lepa-avatar-opcion ${p.id === paletaActual ? "activo" : ""}" data-lepa-paleta="${p.id}">
                        ${generarSvgLepa("saludar", 38, p.id, false)}
                        <span>${p.nombre}</span>
                    </button>
                `).join("")}
            </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
            <button type="button" class="btn-pildora lepa-btn-full" id="lepaBtnSilencio">
                ${silenciada ? "Activar avisos de Lepa" : "Silenciar avisos por 2 horas"}
            </button>
            <button type="button" class="btn-pildora lepa-btn-full" id="lepaBtnEsconder">
                Esconder (dejar solo orejitas)
            </button>
        </div>
    `;
}

function refrescarUI() {
    if (!ui) return;
    const alerta = evaluarAlertaActual();
    const modo = resolverModo(alerta);

    ui.personajeSvg.innerHTML = generarSvgLepa(modo, 82, paletaActual, true);
    ui.headAvatar.innerHTML = generarSvgLepa(modo, 44, paletaActual, false);
    ui.llamadorSvg.innerHTML = generarSvgOrejas(paletaActual);

    const badgeCount = alerta?.badge || 0;
    ui.badge.textContent = badgeCount;
    ui.badge.classList.toggle("oculto", badgeCount === 0);
    ui.llamadorBadge.textContent = badgeCount;
    ui.llamadorBadge.classList.toggle("oculto", badgeCount === 0);

    ui.actor.classList.toggle("escondido", escondido);
    ui.llamador.classList.toggle("visible", escondido);

    // Globo de aviso
    const panelAbierto = !ui.panel.classList.contains("oculto");
    const mostrarGlobo = !escondido && !panelAbierto && !estaSilenciada() && alerta && alerta.key !== alertaDescartadaKey;
    ui.globo.classList.toggle("oculto", !mostrarGlobo);
    if (mostrarGlobo) {
        ui.globo.classList.toggle("urgente", Boolean(alerta.urgente));
        ui.globoTexto.innerHTML = alerta.texto;
        ui.globoAccion.textContent = alerta.accionTexto || "Ver";
        ui.globoAccion.dataset.lepaNav = alerta.vistaDestino || "destajo";
        ui.globoDescartar.dataset.key = alerta.key;
    }

    if (panelAbierto) {
        renderizarCuerpoPanel();
    }
}

function montarDomLepa() {
    const escenario = document.createElement("div");
    escenario.id = "lepaTallerRoot";
    escenario.className = "lepa-escenario";
    escenario.innerHTML = `
        <div class="lepa-actor" id="lepaActor">
            <div class="lepa-globo-comic oculto" id="lepaGlobo">
                <div class="lepa-globo-texto" id="lepaGloboTexto"></div>
                <div class="lepa-globo-acciones">
                    <button type="button" class="lepa-btn-mini" id="lepaGloboAccion">Ver</button>
                    <button type="button" class="lepa-btn-mini" id="lepaGloboOk">Listo</button>
                </div>
            </div>

            <!-- Burbujas difuminadas radiales alrededor de Lepa (estándar unificado) -->
            <div class="lepa-burbujas-menu" id="lepaTallerMenuBurbujas" aria-label="Menú rápido de Lepa">
                <button type="button" class="lepa-burbuja-item" id="lepaTallerBurbujaResumen" style="--bx:-24px; --by:-112px;" title="Ver ${cfg.esJefe ? "Resumen Taller" : "Mi Corte Semanal"}">
                    <span class="lepa-burbuja-icono">💼</span>
                    <span class="lepa-burbuja-lbl">${cfg.esJefe ? "Taller" : "Mi Corte"}</span>
                </button>
                <button type="button" class="lepa-burbuja-item" id="lepaTallerBurbujaMensajes" style="--bx:48px; --by:-122px;" title="Mensajes vía Lepa">
                    <span class="lepa-burbuja-icono">📩</span>
                    <span class="lepa-burbuja-lbl">Mensajes</span>
                </button>
                <button type="button" class="lepa-burbuja-item" id="lepaTallerBurbujaJugar" style="--bx:106px; --by:-82px;" title="Juegos con Lepa">
                    <span class="lepa-burbuja-icono">🎮</span>
                    <span class="lepa-burbuja-lbl">Jugar</span>
                </button>
                <button type="button" class="lepa-burbuja-item reservada" style="--bx:120px; --by:-14px;" title="Espacio reservado" disabled>
                    <span class="lepa-burbuja-icono">＋</span>
                    <span class="lepa-burbuja-lbl">Próximo</span>
                </button>
            </div>

            <button type="button" class="lepa-personaje" id="lepaPersonaje" title="Clic para ver opciones de Lepa">
                <span id="lepaPersonajeSvg"></span>
                <span class="lepa-badge oculto" id="lepaBadge">0</span>
            </button>
        </div>

        <button type="button" class="lepa-llamador" id="lepaLlamador" title="Clic en el caparazón para que salga Lepa">
            <span id="lepaLlamadorSvg"></span>
            <span class="lepa-badge oculto" id="lepaLlamadorBadge">0</span>
        </button>

        <section class="lepa-panel-interactivo oculto" id="lepaPanel" aria-label="Asistente Lepa Taller">
            <div class="lepa-panel-head">
                <div class="lepa-head-identidad">
                    <div class="lepa-head-avatar" id="lepaHeadAvatar"></div>
                    <div>
                        <div class="lepa-head-titulo">
                            <span>Lepa</span>
                            <span class="lepa-ia-pill">TALLER</span>
                        </div>
                        <div class="lepa-head-estado" id="lepaHeadEstado">Hyundai Coatzacoalcos</div>
                    </div>
                </div>
                <button type="button" class="btn-cerrar-x" id="lepaCerrarPanel" aria-label="Cerrar Lepa">✕</button>
            </div>

            <div class="lepa-tab-body" id="lepaTabBody"></div>
        </section>
    `;

    document.body.appendChild(escenario);

    ui = {
        root: escenario,
        actor: escenario.querySelector("#lepaActor"),
        personaje: escenario.querySelector("#lepaPersonaje"),
        personajeSvg: escenario.querySelector("#lepaPersonajeSvg"),
        menuBurbujas: escenario.querySelector("#lepaTallerMenuBurbujas"),
        badge: escenario.querySelector("#lepaBadge"),
        llamador: escenario.querySelector("#lepaLlamador"),
        llamadorSvg: escenario.querySelector("#lepaLlamadorSvg"),
        llamadorBadge: escenario.querySelector("#lepaLlamadorBadge"),
        globo: escenario.querySelector("#lepaGlobo"),
        globoTexto: escenario.querySelector("#lepaGloboTexto"),
        globoAccion: escenario.querySelector("#lepaGloboAccion"),
        globoDescartar: escenario.querySelector("#lepaGloboOk"),
        panel: escenario.querySelector("#lepaPanel"),
        headAvatar: escenario.querySelector("#lepaHeadAvatar"),
        headEstado: escenario.querySelector("#lepaHeadEstado"),
        tabBody: escenario.querySelector("#lepaTabBody")
    };

    ui.headEstado.textContent = `${cfg.nombre} · Hyundai Coatza`;

    const toggleBurbujasTaller = (abrir = null) => {
        if (!ui?.menuBurbujas) return;
        const abrirReal = abrir === null ? !ui.menuBurbujas.classList.contains("abierto") : abrir;
        if (abrirReal) {
            escondido = false;
            ui.panel.classList.add("oculto");
            ui.globo.classList.add("oculto");
            refrescarUI();
            ui.menuBurbujas.classList.add("abierto");
        } else {
            ui.menuBurbujas.classList.remove("abierto");
            if (ui.panel.classList.contains("oculto")) {
                escondido = true;
                refrescarUI();
            }
        }
    };

    ui.llamador.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBurbujasTaller(true);
    });

    ui.personaje.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!ui.panel.classList.contains("oculto")) {
            ui.panel.classList.add("oculto");
            escondido = true;
            refrescarUI();
        } else {
            toggleBurbujasTaller();
        }
    });

    escenario.querySelector("#lepaTallerBurbujaResumen")?.addEventListener("click", (e) => {
        e.stopPropagation();
        ui.menuBurbujas.classList.remove("abierto");
        tabActiva = "resumen";
        ui.panel.classList.remove("oculto");
        ui.globo.classList.add("oculto");
        renderizarCuerpoPanel();
    });

    escenario.querySelector("#lepaTallerBurbujaMensajes")?.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBurbujasTaller(false);
        if (typeof cfg.onAbrirMensajes === "function") cfg.onAbrirMensajes();
    });

    escenario.querySelector("#lepaTallerBurbujaJugar")?.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBurbujasTaller(false);
        if (typeof cfg.onNavegar === "function") cfg.onNavegar("juegos");
    });

    document.addEventListener("click", (e) => {
        if (!ui?.menuBurbujas?.classList.contains("abierto")) return;
        if (e.target.closest("#lepaActor") || e.target.closest("#lepaLlamador")) return;
        toggleBurbujasTaller(false);
    });

    escenario.querySelector("#lepaCerrarPanel").addEventListener("click", () => {
        ui.panel.classList.add("oculto");
        escondido = true;
        refrescarUI();
    });

    ui.globoDescartar.addEventListener("click", () => {
        alertaDescartadaKey = ui.globoDescartar.dataset.key || "";
        ui.globo.classList.add("oculto");
        escondido = true;
        refrescarUI();
    });

    escenario.addEventListener("click", (e) => {
        const navBtn = e.target.closest("[data-lepa-nav]");
        if (navBtn) {
            const vista = navBtn.dataset.lepaNav;
            ui.panel.classList.add("oculto");
            ui.globo.classList.add("oculto");
            escondido = true;
            refrescarUI();
            if (typeof cfg.onNavegar === "function") cfg.onNavegar(vista);
            return;
        }

        if (e.target.id === "lepaBtnMensajes") {
            ui.panel.classList.add("oculto");
            escondido = true;
            refrescarUI();
            if (typeof cfg.onAbrirMensajes === "function") cfg.onAbrirMensajes();
            return;
        }

        if (e.target.id === "lepaBtnGuia") {
            ui.panel.classList.add("oculto");
            escondido = true;
            refrescarUI();
            if (typeof cfg.onAbrirGuia === "function") cfg.onAbrirGuia();
            return;
        }
    });
}
// #endregion

// #region 5. API PÚBLICA
export function iniciarLepaTaller(opciones = {}) {
    destruirLepaTaller();
    cfg = {
        rol: opciones.rol || "",
        nombre: opciones.nombre || "Taller",
        esJefe: Boolean(opciones.esJefe),
        onNavegar: opciones.onNavegar || null,
        onAbrirMensajes: opciones.onAbrirMensajes || null,
        onAbrirGuia: opciones.onAbrirGuia || null
    };
    tabActiva = "resumen";
    alertaDescartadaKey = "";
    montarDomLepa();
    refrescarUI();
    consultarClima();
    timerClima = setInterval(consultarClima, 40 * 60 * 1000);
}

export function actualizarLepaTaller(datos) {
    datosActuales = datos || null;
    refrescarUI();
}

export function destruirLepaTaller() {
    clearInterval(timerClima);
    timerClima = null;
    if (ui?.root) {
        ui.root.remove();
    }
    ui = null;
    datosActuales = null;
}
// #endregion
