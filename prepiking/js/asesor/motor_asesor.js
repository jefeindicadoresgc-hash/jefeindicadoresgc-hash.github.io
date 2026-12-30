// #region 1. IMPORTACIONES Y CONEXIÓN FIREBASE
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js";
import { getDatabase, ref, onValue, update, get, set } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js";
import { getFirestore, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.4.0/firebase-firestore.js";
import { iniciarLepa, actualizarDatosLepa, actualizarObjetivosLepa, notificarCotizacionesLepa, mostrarAlertaSolicitudLepa, preguntarSleepingConLepa } from "../lepa/lepa.js";
import { iniciarMensajeriaAsesor, abrirModalMensajeAsesor, abrirBandejaAsesor } from "../lepa/mensajeria_taller.js";
import { sincronizarVerificadorLlegadas } from "../ordenes/verificador.js";
import { cargarChartJs } from "../core/loaders.js";
import { dbOrdenes, ref as refOrd, get as getOrd, update as updateOrd } from "../core/firebase-ordenes.js";
import { extraerVinFila, extraerPlacasFila, normalizarVin, normalizarPlaca, fechaModStr, mostrarToast } from "../core/utils-ordenes.js";
import { cargarCacheExcelLocal, obtenerExcelDesdeNube } from "../ordenes/excel.js";
import { MODELOS_CATALOGO, KM_OPCIONES, detectarModeloCatalogo, obtenerPreciosServicio } from "../../CRM/js/logic/preciosServicio.js";
import { inicializarAvisoNovedades } from "../core/aviso_novedades.js";
import { escapeHtml, normalizeText, parseDMYInt, createPeriodicPoller, safeRtdbGet } from "../../../JS/shared/firebase_sync.js";
import { mountTeamTasksPanel } from "../../../JS/shared/team_tasks.js";
import { mountIdeaGaeseonPanel } from "../../../JS/shared/idea_gaeseon.js";

const app = initializeApp({
    apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
    authDomain: "tablero-pruebas.firebaseapp.com",
    databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
    projectId: "tablero-pruebas"
});
const db = getDatabase(app);
const dbFirestore = getFirestore(app);
// #endregion

// #region 2. CONFIGURACIÓN Y ESTADO GLOBAL
const ASESOR = window.CONFIG_ASESOR || {
    id: "JARED",
    nombreCorto: "Luis Jared",
    nombreOficial: "01 ASE- LUIS JARED",
    companero: "EUGENIA",
    nombreCompaneroCorto: "Eugenia Narcia",
    rutaDiccionario: "config_jared"
};

let folioActivo = null;
let vpKeyActiva = null;
let noShowPendiente = null;
let vistaActual = "prepiking";
let vpMesSeleccionado = "";
let vpModoPeriodoAsesor = "mes"; // "mes" | "semana"
let vpSemanaSeleccionada = "";
let vpFiltroEstado = "TODOS"; // "TODOS" | "URGENTES" | "SIN_CONTACTO" | "EN_SEGUIMIENTO" | "SIN_STOCK" | "RECUPERADA" | "PERDIDA"
let vpBuscarTexto = "";
let vpCanalSeleccionado = "Llamada";
let citaEntregaActual = null;
let grafMesSeleccionado = "";
let chartAsesorPresupuestos = null;
let chartAsesorEfectivas = null;
let chartAsesorNoShow = null;
let listaAprendizajePiezas = [];
let datosCitasCache = {};
let datosAdicTallerCache = {};
let datosPausasTallerCache = {};
let datosHistorialCache = {};
let asesorHistFiltro = { activo: false, fromISO: "", toISO: "", text: "" };
let notasAsesorCache = {};
let datosAdicionalesMesCache = {};
let adicMesSeleccionado = "";
let adicFolioActivo = null;
let adicCotizacionActiva = null;
let adicUnsubsActual = null;
let folioSolicitudActiva = null;

const frasesExperiencia = [
    "Cada entrega a tiempo construye confianza duradera.",
    "Escuchar al cliente con claridad convierte una visita en lealtad.",
    "La precisión en el seguimiento define la experiencia Hyundai.",
    "Un detalle bien explicado evita dudas y fortalece la relación."
];
// #endregion

// #region 3. CONSTRUCCIÓN DE INTERFAZ (DOM)

// #region 3.1 ICONOS SVG REUTILIZABLES
const contenedorPrincipal = document.getElementById("app-asesor-root") || document.getElementById("app-asesor-contenedor");

const svgIconoRefacciones = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
    </svg>
`;

const svgFlechaUiverse = `
    <svg viewBox="0 0 46 40" xmlns="http://www.w3.org/2000/svg">
        <path d="M46 20.038c0-.7-.3-1.5-.8-2.1l-16-17c-1.1-1-3.2-1.4-4.4-.3-1.2 1.1-1.2 3.3 0 4.4l11.3 11.9H3c-1.7 0-3 1.3-3 3s1.3 3 3 3h33.1l-11.3 11.9c-1 1-1.2 3.3 0 4.4 1.2 1.1 3.3.8 4.4-.3l16-17c.5-.5.8-1.1.8-1.9z" transform="rotate(180 23 20)"></path>
    </svg>
`;
// #endregion

// #region 3.2 ESTRUCTURA PRINCIPAL (MENÚ LATERAL + TABLAS + CONFIG + RIEL)
if (contenedorPrincipal) {
    contenedorPrincipal.innerHTML = `
        <aside class="dock-flotante-izq escondido" id="dockMenu" aria-label="Menú lateral retraíble">
            <div class="dock-columna">
                <div class="action-wrap">
                    <button type="button" class="action activa" data-view="prepiking">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="9" x2="9" y2="21"/></svg>
                        </span>
                        <span class="action-content" data-content="Prepiking"></span>
                    </button>

                    <button type="button" class="action" id="btnIrOrdenesAsesor">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                        </span>
                        <span class="action-content" data-content="Órdenes"></span>
                    </button>

                    <button type="button" class="action" data-view="adicionales" style="position:relative;">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                        </span>
                        <span id="badgeAdicAsesor" class="vp-badge-dock oculto" style="background:var(--color-ok);">0</span>
                        <span class="action-content" data-content="Adicionales"></span>
                    </button>

                    <button type="button" class="action" data-view="perdidas" style="position:relative;">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg>
                        </span>
                        <span id="badgeVpAsesor" class="vp-badge-dock oculto">0</span>
                        <span class="action-content" data-content="Ventas Perdidas"></span>
                    </button>

                    <button type="button" class="action" data-view="objetivo">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
                        </span>
                        <span class="action-content" data-content="Objetivo"></span>
                    </button>

                    <button type="button" class="action" data-view="graficas">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>
                        </span>
                        <span class="action-content" data-content="Gráficas"></span>
                    </button>

                    <button type="button" class="action" data-view="tareas">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
                        </span>
                        <span class="action-content" data-content="Mis Tareas"></span>
                    </button>

                    <button type="button" class="action" data-view="gaeseon">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>
                        </span>
                        <span class="action-content" data-content="Idea Gaeseon"></span>
                    </button>

                    <button type="button" class="action" id="btnMensajesTallerAsesor">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                        </span>
                        <span class="action-content" data-content="Mensajes Taller"></span>
                    </button>

                    <button type="button" class="action" id="btnReportarFalla">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                        </span>
                        <span class="action-content" data-content="Reportar Falla"></span>
                    </button>

                    <button type="button" class="action" id="btnConfigTabla">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                        </span>
                        <span class="action-content" data-content="Configuración"></span>
                    </button>

                    <button type="button" class="action" onclick="location.href='../index.html'">
                        <span class="action-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                        </span>
                        <span class="action-content" data-content="Salida"></span>
                    </button>
                </div>
            </div>

            <div class="dock-flecha-wrap">
                <button type="button" class="dock-flecha-btn" id="btnToggleDock" title="Ocultar / Mostrar barra">
                    <div class="button-box">
                        <span class="button-elem">${svgFlechaUiverse}</span>
                        <span class="button-elem">${svgFlechaUiverse}</span>
                    </div>
                </button>
            </div>
        </aside>

        <main class="area-trabajo dock-oculto" id="areaTrabajo">
            <div class="barra-sobre-tabla" id="barraSobreTabla">
                <div class="capsula-izq-tabla" id="capsulaIzqTabla">
                    <button type="button" class="btn-pildora-barra activa" id="btnTabHoyAsesor" data-view="prepiking" title="Citas de Hoy">
                        <span>Hoy</span>
                        <span class="pill-cnt" id="cntTabHoyAsesor">0</span>
                    </button>
                    <button type="button" class="btn-pildora-barra" id="btnTabMananaAsesor" data-view="manana" title="Ver citas del próximo día laboral (Solo consulta)">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" width="14" height="14" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                        <span id="lblTabMananaAsesor">Mañana</span>
                        <span class="pill-cnt" id="cntTabMananaAsesor">0</span>
                    </button>
                    <button type="button" class="btn-icono-tabla" data-view="companero" title="Ver Compañero">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="7" r="4"/><path d="M5.5 21a6.5 6.5 0 0 1 13 0"/></svg>
                    </button>
                    <button type="button" class="btn-icono-tabla" data-view="sleeping" title="Sleeping Over">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="19" height="19"><path d="M5 17h14v-5l-2-5H7l-2 5v5z"/><circle cx="7.5" cy="17.5" r="1.5"/><circle cx="16.5" cy="17.5" r="1.5"/><path d="M5 12h14"/></svg>
                    </button>
                    <button type="button" class="btn-icono-tabla" data-view="noshow" title="No Show de Hoy">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                    </button>
                    <button type="button" class="btn-icono-tabla" id="btnSinCita" title="Agregar Sin Cita">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="18" height="18"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    </button>
                    <button type="button" class="btn-pildora-barra" id="btnAsesorActualizarAhora" title="Actualizar datos ahora">↻ Actualizar ahora</button>
                    <button type="button" class="btn-pildora-barra" id="btnAsesorHistToggle" title="Buscador de fechas anteriores">Historial</button>
                    <span id="asesorSyncEstado" style="font-size:0.72rem; color:var(--texto-secundario); margin-left:4px;">Sincronizando...</span>
                </div>

                <div class="tira-kpis-der" id="panel-metricas">
                    <span class="kpi-cajita">Sin cita <strong id="m-sincita">0</strong></span>
                    <span class="kpi-cajita">Asistencias <strong id="m-asis" style="color:var(--color-ok);">0</strong></span>
                    <span class="kpi-cajita">No show <strong id="m-noshow" style="color:var(--color-error);">0</strong></span>
                </div>
            </div>

            <!-- PREPIKING -->
            <section class="tarjeta-panel tabla-zoom tabla-asesor-compacta" id="vista-prepiking">
                <div id="asesorHistBox" class="oculto" style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; background:var(--fondo-pagina); border:1px solid var(--borde-suave); border-radius:12px; padding:10px; margin-bottom:10px;">
                    <strong style="font-size:0.78rem;">Buscador de fechas anteriores:</strong>
                    <input type="date" id="asesorHistFrom" style="padding:4px 8px; border-radius:8px; border:1px solid var(--borde-suave);">
                    <input type="date" id="asesorHistTo" style="padding:4px 8px; border-radius:8px; border:1px solid var(--borde-suave);">
                    <input type="text" id="asesorHistBuscar" placeholder="Folio, cliente, placas..." style="padding:4px 8px; border-radius:8px; border:1px solid var(--borde-suave);">
                    <button type="button" id="btnAsesorHistAplicar" class="btn-oscuro" style="height:30px; padding:0 12px; font-size:0.74rem;">Buscar</button>
                    <button type="button" id="btnAsesorHistLimpiar" class="btn-pildora" style="padding:4px 10px; font-size:0.74rem;">Volver a Hoy</button>
                </div>
                <div id="asesorPausasBanner" class="oculto" style="background:#fff7ed; border:1px solid #fed7aa; border-left:4px solid #d97706; border-radius:12px; padding:10px 12px; margin-bottom:10px; font-size:0.78rem;"></div>
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th style="width:34px; text-align:center;">Ref.</th>
                                <th>Hora</th>
                                <th>Cliente</th>
                                <th>Vehículo</th>
                                <th>Servicio</th>
                                <th>Tipo</th>
                                <th>Estatus</th>
                                <th>Asist.</th>
                                <th>Calif.</th>
                                <th>Acción</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-prepiking">
                            <tr><td colspan="10" style="text-align:center; color:var(--texto-secundario); padding:20px;">Cargando citas de Prepiking...</td></tr>
                        </tbody>
                    </table>
                </div>

                <!-- APARTADO DE NOTAS Y SOLICITUDES DEL ASESOR -->
                <div class="notas-asesor-panel" id="panelNotasAsesor">
                    <div class="notas-asesor-head">
                        <div>
                            <strong class="notas-asesor-titulo">📝 Notas y Solicitudes · ${ASESOR.nombreCorto}</strong>
                            <span class="notas-asesor-sub">Apunta pendientes o dale clic al nombre de un cliente en la tabla para anexar una solicitud que Lepa te recordará antes de entregar.</span>
                        </div>
                        <span class="notas-contador-pill" id="notasContador">0 pendientes</span>
                    </div>

                    <form class="notas-form" id="formNotaAsesor" autocomplete="off">
                        <select id="notaTipoSelect" class="notas-select">
                            <option value="Nota">Nota</option>
                            <option value="Cotizar">Cotizar</option>
                            <option value="Resolver">Resolver</option>
                            <option value="Avisar cliente">Avisar cliente</option>
                            <option value="Garantía">Garantía</option>
                        </select>
                        <select id="notaFolioSelect" class="notas-select notas-select-folio">
                            <option value="">General (sin folio)</option>
                        </select>
                        <input type="text" id="notaTextoInput" class="notas-input" placeholder="Ej. Cotizar balatas delanteras, resolver ruido en freno...">
                        <button type="submit" class="btn-oscuro notas-btn-add">+ Anotar</button>
                    </form>

                    <div class="notas-lista" id="listaNotasAsesor"></div>
                </div>
            </section>

            <!-- PRÓXIMO DÍA LABORAL (SOLO CONSULTA) -->
            <section class="tarjeta-panel tabla-zoom tabla-asesor-compacta oculto" id="vista-manana">
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>Hora</th><th>Cliente</th><th>Vehículo</th>
                                <th>Servicio</th><th>Refacciones</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-manana"></tbody>
                    </table>
                </div>
            </section>

            <!-- SLEEPING OVER -->
            <section class="tarjeta-panel tabla-zoom tabla-asesor-compacta oculto" id="vista-sleeping">
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th style="width:34px; text-align:center;">Ref.</th>
                                <th>Fecha</th>
                                <th>Cliente</th>
                                <th>Vehículo</th>
                                <th>Servicio</th>
                                <th>Tipo</th>
                                <th>Estatus</th>
                                <th>Asist.</th>
                                <th>Calif.</th>
                                <th>Bitácora</th>
                                <th>Acción</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-sleeping"></tbody>
                    </table>
                </div>
            </section>

            <!-- VER COMPAÑERO -->
            <section class="tarjeta-panel tabla-zoom tabla-asesor-compacta oculto" id="vista-companero">
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th style="width:34px; text-align:center;">Ref.</th>
                                <th>Hora</th>
                                <th>Cliente</th>
                                <th>Vehículo</th>
                                <th>Servicio</th>
                                <th>Tipo</th>
                                <th>Estatus</th>
                                <th>Asist.</th>
                                <th>Calif.</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-companero"></tbody>
                    </table>
                </div>
            </section>

            <!-- NO SHOW DEL DÍA ACTUAL -->
            <section class="tarjeta-panel tabla-zoom oculto" id="vista-noshow">
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>Fecha</th><th>Hora</th><th>Folio</th><th>Cliente</th>
                                <th>Vehículo</th><th>Placas</th><th>Servicio</th><th>Registro No Show</th><th>Acción</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-noshow"></tbody>
                    </table>
                </div>
            </section>

            <!-- ADICIONALES VENDIDOS POR EL ASESOR -->
            <section class="tarjeta-panel tabla-zoom oculto" id="vista-adicionales">
                <div class="vp-dashboard" style="margin-bottom:14px;">
                    <div class="vp-topbar" style="flex-wrap:wrap; gap:8px;">
                        <strong style="font-size:0.94rem;">⚡ Registro de Adicionales Vendidos · ${ASESOR.nombreCorto}</strong>
                        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <input type="month" id="adicMesSelect" class="vp-select-mes" title="Filtrar mes">
                        </div>
                    </div>
                    <div class="vp-kpis-grid" id="adicKpisGrid"></div>
                </div>
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>Fecha / Hora</th>
                                <th>Folio</th>
                                <th>Cliente / Vehículo</th>
                                <th>Piezas / Trabajos Adicionales</th>
                                <th>Importe Est.</th>
                                <th>Refacciones</th>
                                <th>Progreso Taller</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-adicionales">
                            <tr><td colspan="7" style="text-align:center; color:var(--texto-secundario); padding:20px;">Cargando adicionales registrados...</td></tr>
                        </tbody>
                    </table>
                </div>
            </section>

            <!-- VENTAS PERDIDAS (CRM COMPLETO DEL ASESOR) -->
            <section class="tarjeta-panel tabla-zoom oculto" id="vista-perdidas">
                <div class="vp-dashboard" id="vpDashboard">
                    <div class="vp-topbar" style="flex-wrap:wrap; gap:8px;">
                        <strong style="font-size:0.92rem;">CRM de Seguimiento · Ventas Perdidas</strong>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <button type="button" id="vpBtnPeriodoMes" class="btn-pildora" style="padding:4px 12px; font-size:0.74rem;">Mes</button>
                            <button type="button" id="vpBtnPeriodoSem" class="btn-pildora" style="padding:4px 12px; font-size:0.74rem;">Semana</button>
                            <select id="vpMesSelect" class="vp-select-mes"></select>
                            <select id="vpSemanaSelect" class="vp-select-mes oculto"></select>
                        </div>
                    </div>

                    <div class="vp-meta-bar" id="vpMetaDiariaBar"></div>

                    <div class="vp-filtros-bar">
                        <div class="vp-filtros-chips" id="vpFiltrosChips"></div>
                        <input type="text" id="vpBuscarInput" class="vp-buscar-input" placeholder="Buscar cliente, folio, placas, pieza...">
                    </div>

                    <div class="vp-kpis-grid" id="vpKpisGrid"></div>
                    <div class="vp-charts-grid" id="vpChartsGrid"></div>
                </div>

                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th>Ref.</th><th>Fecha</th><th>Folio</th><th>Cliente / Tel.</th><th>Vehículo</th>
                                <th>Refacciones / Trabajos Rechazados</th><th>Seguimiento / Próx. Cita</th><th>Acciones</th>
                            </tr>
                        </thead>
                        <tbody id="tbody-perdidas"></tbody>
                    </table>
                </div>
            </section>

            <!-- OBJETIVO -->
            <section class="tarjeta-panel oculto" id="vista-objetivo">
                <h3 style="margin-top:0;">Objetivo Mensual</h3>
                <p style="color:var(--texto-secundario); margin-bottom:0;">
                    Espacio listo para mostrar las metas y avances de ${ASESOR.nombreCorto}.
                </p>
            </section>

            <!-- GRÁFICAS (PRESUPUESTOS, CITAS EFECTIVAS Y NO SHOW DIARIOS) -->
            <section class="tarjeta-panel oculto" id="vista-graficas">
                <div class="vp-dashboard" style="margin-bottom:0;">
                    <div class="vp-topbar">
                        <strong style="font-size:0.95rem;">Mis Gráficas Diarias · ${ASESOR.nombreCorto}</strong>
                        <select id="grafMesSelect" class="vp-select-mes"></select>
                    </div>

                    <div class="vp-chart-box" style="background:var(--fondo-tarjeta);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                            <div class="vp-chart-title" style="margin:0;">Presupuestos (Refacciones) vs. Ventas Perdidas Registradas</div>
                            <span id="graf-presup-pill" style="font-size:0.74rem; font-weight:700; padding:4px 10px; border-radius:999px; background:var(--fondo-suave); color:var(--texto-principal);">Presupuestos: 0 · V. Perdidas: 0</span>
                        </div>
                        <div style="position:relative; height:240px; width:100%;">
                            <canvas id="chartAsesorPresupuestos"></canvas>
                        </div>
                    </div>

                    <div class="vp-chart-box" style="background:var(--fondo-tarjeta);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                            <div class="vp-chart-title" style="margin:0;">Citas Efectivas Diarias</div>
                            <span id="graf-efectivas-pill" style="font-size:0.74rem; font-weight:700; padding:4px 10px; border-radius:999px; background:var(--fondo-suave); color:var(--color-ok);">Total mes: 0 · Promedio: 0.0 / día</span>
                        </div>
                        <div style="position:relative; height:240px; width:100%;">
                            <canvas id="chartAsesorEfectivas"></canvas>
                        </div>
                    </div>

                    <div class="vp-chart-box" style="background:var(--fondo-tarjeta);">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                            <div class="vp-chart-title" style="margin:0;">No Show Diarios (A la par de Citas)</div>
                            <span id="graf-noshow-pill" style="font-size:0.74rem; font-weight:700; padding:4px 10px; border-radius:999px; background:var(--fondo-suave); color:var(--color-error);">Total mes: 0 · Promedio: 0.0 / día</span>
                        </div>
                        <div style="position:relative; height:210px; width:100%;">
                            <canvas id="chartAsesorNoShow"></canvas>
                        </div>
                    </div>
                </div>
            </section>

            <!-- MIS TAREAS (R6) -->
            <section class="tarjeta-panel oculto" id="vista-tareas">
                <div id="asesorTeamTasksMount"></div>
            </section>

            <!-- IDEA GAESEON (R7) -->
            <section class="tarjeta-panel oculto" id="vista-gaeseon">
                <div id="asesorIdeaGaeseonMount"></div>
            </section>
        </main>

        <!-- Panel de Configuración (Zoom tabla) -->
        <div class="config-panel oculto" id="configPanel">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
                <strong style="font-size:0.86rem;">Ajuste de Tabla</strong>
                <button type="button" id="configCerrar" style="background:none; border:none; cursor:pointer;">✕</button>
            </div>
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px;">
                <button type="button" class="btn-pildora" id="btnZoomOut" style="padding:4px 12px; font-weight:700;">−</button>
                <span id="zoomLevel" style="font-size:0.86rem; font-weight:700;">100%</span>
                <button type="button" class="btn-pildora" id="btnZoomIn" style="padding:4px 12px; font-weight:700;">+</button>
            </div>
            <button type="button" class="btn-pildora" id="btnZoomReset" style="width:100%; padding:6px; font-size:0.78rem;">Restablecer (100%)</button>
        </div>

        <footer class="riel-inferior" aria-label="Riel de experiencia al cliente">
            <div class="riel-pista" id="railTrack"></div>
        </footer>
    `;
}
// #endregion

// #region 4. MODALES DEL SISTEMA
document.body.insertAdjacentHTML("beforeend", `
    <div id="modalEntregar" class="fondo-modal">
        <div class="caja-modal" style="max-width:560px;">
            <h3 style="margin-top:0;">Cierre de Orden · Candado de Adicional</h3>

            <div id="entregaAdicionalesBox" class="entrega-adic-box oculto"></div>

            <label id="lblCandadoAdicional" class="portal-etiqueta">¿Se ofreció algún adicional que NO se vendió?</label>
            <select id="cotizoAdicional" class="portal-campo">
                <option value="">Selecciona...</option>
                <option value="No">No, nada adicional pendiente</option>
                <option value="NoVendido">Sí, hubo adicional que NO se vendió (registrar Venta Perdida)</option>
            </select>

            <div id="preguntaAutorizo" class="oculto">
                <label class="portal-etiqueta">¿El cliente AUTORIZÓ la cotización adicional?</label>
                <select id="autorizoAlgo" class="portal-campo">
                    <option value="">Selecciona...</option>
                    <option value="Sí">Sí, autorizó TODO (Venta Exitosa)</option>
                    <option value="Parcial">Autorizó SOLO UNA PARTE (registrar piezas rechazadas)</option>
                    <option value="No">No, RECHAZÓ TODO (Venta Perdida 100%)</option>
                </select>
            </div>

            <div id="camposRechazo" class="oculto" style="background:var(--fondo-pagina); padding:12px; border-radius:12px; margin-top:12px;">
                <div id="vpTituloRechazo" style="font-weight:700; font-size:0.84rem; margin-bottom:8px;">Registro Obligatorio de Venta Perdida</div>
                <div id="vpVinSugerencias" class="vp-vin-sugerencias oculto"></div>
                <div id="listaFilasRechazo"></div>
                <button type="button" id="btnAddFila" class="btn-pildora" style="width:100%; margin-top:6px;">+ Agregar otra pieza rechazada</button>
            </div>

            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:16px;">
                <button type="button" id="btnCancelEntregar" class="btn-pildora">Cancelar</button>
                <button type="button" id="btnConfirmEntregar" class="btn-oscuro">Finalizar Entrega</button>
            </div>
        </div>
    </div>

    <div id="modalAdicional" class="fondo-modal">
        <div class="caja-modal" style="max-width:650px; max-height:92vh; overflow-y:auto;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:10px;">
                <div>
                    <h3 style="margin:0; font-size:1.05rem;">⚡ Registrar Adicional Vendido</h3>
                    <div id="adicResumenUnidad" style="font-size:0.78rem; color:var(--texto-secundario); margin-top:2px;"></div>
                </div>
                <button type="button" id="btnCancelAdicX" class="btn-pildora" style="padding:4px 10px;">✕</button>
            </div>

            <div id="adicPreviosBox" class="adic-previos-box oculto"></div>

            <div id="adicCotizacionBox" class="adic-cot-box oculto">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
                    <strong style="font-size:0.8rem; color:#002b5e;">📎 Piezas de la Cotización de Refacciones (marca las vendidas):</strong>
                    <button type="button" id="btnAdicMarcarTodas" class="btn-pildora" style="padding:3px 10px; font-size:0.72rem;">✔ Marcar todas</button>
                </div>
                <div id="adicListaCotizadas"></div>
            </div>

            <div style="margin-top:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                    <label class="portal-etiqueta" style="margin:0;">Otras piezas o mano de obra adicional (manual):</label>
                    <button type="button" id="btnAddFilaAdicManual" class="btn-pildora" style="padding:4px 10px; font-size:0.74rem;">+ Agregar concepto</button>
                </div>
                <div id="adicListaManual"></div>
            </div>

            <div class="adic-taller-box">
                <label style="display:flex; align-items:center; gap:8px; font-size:0.82rem; font-weight:700; cursor:pointer;">
                    <input type="checkbox" id="adicEnviarTaller" checked style="width:16px; height:16px; cursor:pointer;">
                    <span>🔧 Crear nuevo trabajo en Tablero de Progreso de Trabajo (mismos datos de la unidad)</span>
                </label>
                <input type="text" id="adicNotasTaller" class="portal-campo" placeholder="Nota opcional para Jefe de Taller / Técnico (ej. Cliente espera, prioridad)..." style="margin:8px 0 0 0;">
            </div>

            <div id="adicStockAviso" style="font-size:0.74rem; color:#166534; font-weight:600; margin-top:8px;">
                📦 Las piezas con Número de Parte descontarán disponibilidad automáticamente en el Cotizador de Refacciones.
            </div>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-top:14px; flex-wrap:wrap;">
                <strong id="adicTotalPreview" style="font-size:0.9rem; color:var(--texto-principal);">Total estimado: $0.00</strong>
                <div style="display:flex; gap:8px;">
                    <button type="button" id="btnCancelAdic" class="btn-pildora">Cancelar</button>
                    <button type="button" id="btnGuardarAdic" class="btn-oscuro">⚡ Guardar Adicional</button>
                </div>
            </div>
        </div>
    </div>

    <div id="modalSeguimiento" class="fondo-modal">
        <div class="caja-modal" style="max-width:500px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:8px;">
                <div>
                    <h3 style="margin:0; font-size:1.05rem;">🐢 Lepa · Comentario Sleeping Over</h3>
                    <div id="sleepModalSub" style="font-size:0.76rem; color:var(--texto-secundario); margin-top:2px;"></div>
                </div>
                <button type="button" id="btnCancelSeguimientoX" class="btn-pildora" style="padding:4px 10px;">✕</button>
            </div>
            <div id="sleepOrdenEnlaceBox" class="lepa-sleep-enlace-box sin-orden">
                🔎 Buscando orden por Serie (VIN) en Control de Órdenes...
            </div>
            <div id="historialBitacora" style="background:var(--fondo-pagina); padding:10px; border-radius:10px; max-height:150px; overflow-y:auto; margin-bottom:10px; font-size:0.82rem;"></div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                <label class="portal-etiqueta" for="nuevoSeguimientoTexto" style="margin:0;">Comentario del asesor (se guarda hoy):</label>
                <button type="button" id="btnVozSleeping" class="btn-pildora" style="padding:4px 10px; font-size:0.74rem; background:#e0f2fe; border-color:#bae6fd; color:#0369a1; font-weight:700;">🎤 Dictar</button>
            </div>
            <textarea id="nuevoSeguimientoTexto" rows="3" placeholder="Ej. En espera de autorización del cliente o refacción en backorder..." style="width:100%; padding:9px 11px; border-radius:10px; border:1px solid var(--borde-suave); background:var(--fondo-pagina); font-family:inherit; font-size:0.84rem; resize:vertical;"></textarea>
            <div id="estadoVozSleeping" style="min-height:16px; font-size:0.74rem; font-weight:600; color:var(--texto-secundario); margin:4px 0 10px 0;"></div>
            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button type="button" id="btnCancelSeguimiento" class="btn-pildora">Cerrar</button>
                <button type="button" id="btnSaveSeguimiento" class="btn-oscuro" style="height:38px; padding:0 18px; font-size:0.84rem;">Guardar comentario</button>
            </div>
        </div>
    </div>

    <div id="modalFalla" class="fondo-modal">
        <div class="caja-modal">
            <h3 style="margin-top:0;">Reportar Falla al Administrador</h3>
            <label class="portal-etiqueta">Apartado</label>
            <select id="fallaApartado" class="portal-campo">
                <option value="Prepiking">Prepiking</option>
                <option value="Control de Órdenes">Control de Órdenes</option>
                <option value="Cotización / Presupuesto">Cotización / Presupuesto</option>
                <option value="Sleeping Over">Sleeping Over</option>
                <option value="No Show">No Show</option>
                <option value="Otro">Otro</option>
            </select>

            <label class="portal-etiqueta">Describe la falla</label>
            <textarea id="fallaDescripcion" rows="3" placeholder="Ej. No me carga el presupuesto del folio..." style="width:100%; padding:10px; border-radius:12px; border:1px solid var(--borde-suave); background:var(--fondo-pagina); margin-bottom:14px;"></textarea>

            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button type="button" id="btnCancelFalla" class="btn-pildora">Cancelar</button>
                <button type="button" id="btnEnviarFalla" class="btn-oscuro">Enviar Reporte</button>
            </div>
        </div>
    </div>

    <div id="modalMotivoCalif" class="fondo-modal">
        <div class="caja-modal" style="max-width:460px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:10px;">
                <div>
                    <h3 id="modalMotivoCalifTitulo" style="margin:0; font-size:1.06rem;">Motivo de Calificación</h3>
                    <div id="modalMotivoCalifSub" style="font-size:0.76rem; color:var(--texto-secundario); margin-top:2px;"></div>
                </div>
                <button type="button" id="btnMotivoCalifX" class="btn-pildora" style="padding:4px 10px;">✕</button>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                <label class="portal-etiqueta" for="inputMotivoCalifTexto" style="margin:0;">Motivo obligatorio (calificación menor a Excelente)</label>
                <button type="button" id="btnVozMotivoCalif" class="btn-pildora" style="padding:4px 10px; font-size:0.74rem; background:#e0f2fe; border-color:#bae6fd; color:#0369a1; font-weight:700;">🎤 Dictar</button>
            </div>
            <textarea id="inputMotivoCalifTexto" rows="3" placeholder="Escribe o dicta por voz el motivo de la calificación..." style="width:100%; padding:10px 12px; border-radius:12px; border:1px solid var(--borde-suave); background:var(--fondo-pagina); font-family:inherit; font-size:0.86rem; resize:vertical;"></textarea>
            <div id="estadoVozMotivoCalif" style="min-height:16px; font-size:0.74rem; font-weight:600; color:var(--texto-secundario); margin:4px 0 12px 0;"></div>
            <div style="display:flex; justify-content:flex-end; gap:8px;">
                <button type="button" id="btnCancelMotivoCalif" class="btn-pildora">Cancelar</button>
                <button type="button" id="btnGuardarMotivoCalif" class="btn-oscuro" style="height:36px; padding:0 18px; font-size:0.82rem;">Guardar motivo</button>
            </div>
        </div>
    </div>

    <div id="modalServicioCompleto" class="fondo-modal">
        <div class="caja-modal" style="max-width:560px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:10px;">
                <div>
                    <h3 id="modalServicioTitulo" style="margin:0; font-size:1.08rem;">Detalle del Servicio</h3>
                    <div id="modalServicioSub" style="font-size:0.76rem; color:var(--texto-secundario); margin-top:2px;"></div>
                </div>
                <button type="button" id="btnCerrarModalServicio" class="btn-pildora" style="padding:4px 10px;">✕</button>
            </div>
            <div id="modalServicioTexto" style="padding:12px 14px; border-radius:12px; background:var(--fondo-pagina); border:1px solid var(--borde-suave); font-size:0.86rem; line-height:1.5; color:var(--texto-principal); white-space:pre-wrap;"></div>
            <div id="modalServicioRefNota" class="oculto" style="margin-top:10px; padding:10px 12px; border-radius:10px; background:#fff2f1; border:1px solid #f3c4be; font-size:0.8rem; color:#b83227; font-weight:600;"></div>

            <!-- Precios de Paquetes de Servicio (Catálogo CRM) -->
            <div class="srv-precios-box" id="srvPreciosBox">
                <div class="srv-precios-top">
                    <span class="srv-precios-titulo">💲 Precios de Paquetes de Servicio</span>
                    <span class="srv-precios-hint" id="srvPreciosHint">Selecciona modelo y kilometraje</span>
                </div>
                <div class="srv-precios-controles">
                    <select id="srvPrecioModeloSelect" class="srv-precios-select" title="Modelo y año del catálogo Hyundai"></select>
                    <select id="srvPrecioKmSelect" class="srv-precios-select" title="Kilometraje del servicio"></select>
                </div>
                <div id="srvPreciosGrid" class="srv-precios-grid"></div>
            </div>
        </div>
    </div>

    <div id="modalConfirmNoShow" class="fondo-modal">
        <div class="noshow-card">
            <div class="noshow-header">
                <span class="noshow-icon">
                    <svg fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                        <path clip-rule="evenodd" d="M18 3a1 1 0 00-1.447-.894L8.763 6H5a3 3 0 000 6h.28l1.771 5.316A1 1 0 008 18h1a1 1 0 001-1v-4.382l6.553 3.276A1 1 0 0018 15V3z" fill-rule="evenodd"></path>
                    </svg>
                </span>
                <p class="noshow-alert" style="margin:0;">Confirmar No Show</p>
            </div>

            <p class="noshow-message" id="msgConfirmNoShow">
                ¿Confirmas que esta unidad no asistió a su cita? Podrás regresarla hoy mismo desde tu apartado de No Show si llega tarde.
            </p>

            <div class="noshow-actions">
                <button type="button" class="noshow-btn-confirm" id="btnConfirmNoShowOk">Sí, marcar No Asistió</button>
                <button type="button" class="noshow-btn-cancel" id="btnConfirmNoShowCancel">Cancelar</button>
            </div>
        </div>
    </div>

    <div id="modalSeguimientoVP" class="fondo-modal">
        <div class="caja-modal vp-modal-box-wide">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; margin-bottom:8px;">
                <div>
                    <h3 style="margin:0;">Seguimiento de Venta Perdida</h3>
                    <div id="vpResumenCliente" style="font-size:0.8rem; color:var(--texto-secundario); margin-top:3px;"></div>
                </div>
                <div id="vpAccionesRapidasModal" style="display:flex; gap:6px; flex-wrap:wrap;"></div>
            </div>

            <div id="vpPiezasModal" class="vp-piezas-resumen-modal"></div>

            <div id="vpHistorialNotas" style="background:var(--fondo-pagina); padding:10px; border-radius:10px; max-height:130px; overflow-y:auto; margin-bottom:10px; font-size:0.8rem;"></div>

            <label class="portal-etiqueta" style="margin-top:0;">Canal de Contacto</label>
            <div class="vp-chips-quick" id="vpCanalChips">
                <button type="button" class="vp-quick-btn activo" data-canal="Llamada">📞 Llamada</button>
                <button type="button" class="vp-quick-btn" data-canal="WhatsApp">💬 WhatsApp</button>
                <button type="button" class="vp-quick-btn" data-canal="Presencial">👤 Presencial</button>
                <button type="button" class="vp-quick-btn" data-canal="Correo">📩 Correo</button>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                <div>
                    <label class="portal-etiqueta" style="margin-top:0;">Estatus del Rescate</label>
                    <select id="vpEstatusSelect" class="portal-campo">
                        <option value="En seguimiento">En seguimiento (Pendiente / Interesado)</option>
                        <option value="Recuperada">Recuperada / Vendida</option>
                        <option value="Perdida definitiva">Perdida definitiva</option>
                    </select>
                </div>
                <div id="vpProximaWrap">
                    <label class="portal-etiqueta" style="margin-top:0;">Próximo Contacto</label>
                    <input type="date" id="vpProximaFecha" class="portal-campo">
                </div>
            </div>

            <div id="vpProximaAtajos" class="vp-chips-quick" style="margin-top:6px;">
                <span style="font-size:0.7rem; color:var(--texto-secundario); align-self:center; margin-right:2px;">Agendar:</span>
                <button type="button" class="vp-quick-btn" data-dias="1">+1 día</button>
                <button type="button" class="vp-quick-btn" data-dias="3">+3 días</button>
                <button type="button" class="vp-quick-btn" data-dias="7">+1 semana</button>
                <button type="button" class="vp-quick-btn" data-dias="15">+15 días</button>
            </div>

            <div id="vpOrdenWrap" class="oculto">
                <label class="portal-etiqueta">No. de Orden o Factura (Obligatorio para validar recuperación)</label>
                <input type="text" id="vpOrdenFactura" class="portal-campo" placeholder="Ej. N00025410 o CSE00020145">
            </div>

            <div id="vpMotivoCierreWrap" class="oculto">
                <label class="portal-etiqueta">Motivo de Cierre Definitivo</label>
                <select id="vpMotivoCierre" class="portal-campo">
                    <option value="">Selecciona el motivo...</option>
                    <option value="Lo realizó por fuera">Lo realizó por fuera</option>
                    <option value="Precio fuera de presupuesto">Precio fuera de presupuesto</option>
                    <option value="No volvió a contestar">No volvió a contestar</option>
                    <option value="Tiempo de entrega / Backorder">Tiempo de entrega / Backorder</option>
                    <option value="Vendió el vehículo">Vendió el vehículo</option>
                    <option value="Otro">Otro</option>
                </select>
            </div>

            <label class="portal-etiqueta">Nota rápida o comentario de hoy</label>
            <div class="vp-chips-quick" id="vpPlantillasNota">
                <button type="button" class="vp-quick-btn" data-tpl="Se llamó al cliente, no contestó / buzón.">No contestó</button>
                <button type="button" class="vp-quick-btn" data-tpl="Se envió WhatsApp de seguimiento con cotización.">Envié WhatsApp</button>
                <button type="button" class="vp-quick-btn" data-tpl="Cliente interesado, solicita volver a contactar en próxima fecha.">Interesado / reagendar</button>
                <button type="button" class="vp-quick-btn" data-tpl="Pendiente confirmación de llegada de refacción con Almacén.">Esperando stock</button>
                <button type="button" class="vp-quick-btn" data-tpl="Cliente autorizó trabajo y agendó visita a taller.">Autorizó / agendó</button>
            </div>
            <textarea id="vpNuevaNota" rows="2" placeholder="Ej. Se llamó al cliente, viene el viernes por balatas..." style="width:100%; padding:8px; border-radius:10px; border:1px solid var(--borde-suave); margin-bottom:14px;"></textarea>

            <div style="display:flex; justify-content:flex-end; gap:10px;">
                <button type="button" id="btnCancelVP" class="btn-pildora">Cerrar</button>
                <button type="button" id="btnGuardarVP" class="btn-oscuro">Guardar Seguimiento</button>
            </div>
        </div>
    </div>

    <div id="modalSolicitudOrden" class="fondo-modal">
        <div class="caja-modal" style="max-width:460px;">
            <h3 style="margin-top:0;">📌 Solicitud / Nota para esta orden</h3>
            <div id="solResumenOrden" style="font-size:0.82rem; color:var(--texto-secundario); margin-bottom:10px;"></div>

            <label class="portal-etiqueta" style="margin-top:0;">Tipo de solicitud</label>
            <div class="sol-chips-tipo" id="solChipsTipo">
                <button type="button" class="sol-chip activo" data-tipo="Cotizar">Cotizar</button>
                <button type="button" class="sol-chip" data-tipo="Resolver">Resolver</button>
                <button type="button" class="sol-chip" data-tipo="Avisar cliente">Avisar cliente</button>
                <button type="button" class="sol-chip" data-tipo="Garantía">Garantía</button>
                <button type="button" class="sol-chip" data-tipo="Pendiente">Pendiente</button>
            </div>

            <label class="portal-etiqueta">¿Qué hay que revisar o hacer antes de entregar?</label>
            <textarea id="solTextoInput" rows="3" placeholder="Ej. Cotizar balatas delanteras y confirmar si autoriza antes de entregar..." style="width:100%; padding:10px; border-radius:12px; border:1px solid var(--borde-suave); background:var(--fondo-pagina); margin-bottom:14px;"></textarea>

            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <button type="button" id="btnQuitarSol" class="btn-pildora oculto" style="color:var(--color-error); border-color:var(--color-error);">✓ Marcar resuelta</button>
                <div style="display:flex; gap:8px; margin-left:auto;">
                    <button type="button" id="btnCancelSol" class="btn-pildora">Cancelar</button>
                    <button type="button" id="btnGuardarSol" class="btn-oscuro">Guardar Solicitud</button>
                </div>
            </div>
        </div>
    </div>

    <datalist id="dictPiezas"></datalist>
`);
// #endregion

// #region 5. CONTROL DE NAVEGACIÓN, ZOOM, RELOJ Y LEPA

// #region 5.1 NAVEGACIÓN ENTRE VISTAS Y MENÚ RETRAÍBLE
const titulosPorVista = {
    prepiking: `Prepiking · ${ASESOR.nombreCorto}`,
    sleeping: `Sleeping Over · ${ASESOR.nombreCorto}`,
    manana: `Próximo Día (Consulta) · ${ASESOR.nombreCorto}`,
    companero: `Agenda de ${ASESOR.nombreCompaneroCorto}`,
    noshow: `No Show (Hoy) · ${ASESOR.nombreCorto}`,
    adicionales: `Adicionales Vendidos · ${ASESOR.nombreCorto}`,
    perdidas: `Ventas Perdidas · ${ASESOR.nombreCorto}`,
    objetivo: `Objetivo · ${ASESOR.nombreCorto}`,
    graficas: `Gráficas · ${ASESOR.nombreCorto}`,
    tareas: `Mis Tareas · ${ASESOR.nombreCorto}`,
    gaeseon: `Idea Gaeseon · ${ASESOR.nombreCorto}`
};

// Navegación multi-página en la misma pestaña para liberar 100% de RAM en PCs de 4 GB
document.getElementById("btnIrOrdenesAsesor")?.addEventListener("click", () => {
    sessionStorage.setItem("hyundai_ordenes_sesion", JSON.stringify({
        clave: ASESOR.clave || ASESOR.id,
        nombre: ASESOR.nombreCorto,
        rol: "Asesor",
        esAdmin: false,
        esRefacciones: false,
        modoCitas: false,
        secciones: ["N", "S", "V", "A"],
        seccionesPedido: ["N"],
        filtrarPorAsesor: ASESOR.id,
        volverUrl: window.location.href,
        volverTexto: "Prepiking"
    }));
    window.location.href = "ordenes.html";
});

let historialSuscrito = false;
function asegurarHistorialCompletado() {
    if (historialSuscrito) return;
    historialSuscrito = true;
    onValue(ref(db, "historial_completado"), (snapshot) => {
        datosHistorialCache = snapshot.val() || {};
        actualizarBadgeVpAsesor();
        if (vistaActual === "perdidas") renderizarVentasPerdidas();
        if (vistaActual === "graficas") renderizarGraficasAsesor();
        if (lepaAsesorLista) actualizarDatosLepa(datosCitasCache, datosHistorialCache);
    });
}

let comisionesSuscritas = false;
function asegurarComisionesApp() {
    if (comisionesSuscritas) return;
    comisionesSuscritas = true;
    onSnapshot(collection(dbFirestore, "comisiones_app"), (snapshot) => {
        const live = { caratula: {}, kpi_config: {}, kpi_data: {}, kpi_lineas_data: {}, servicios_data: {}, historial_auditorias: {} };
        snapshot.forEach(doc => {
            const d = doc.data()?.datos || {};
            if (doc.id === "datos_caratula") live.caratula = d;
            if (doc.id === "kpi_config") live.kpi_config = d;
            if (doc.id === "kpi_data") live.kpi_data = d;
            if (doc.id === "kpi_lineas_data") live.kpi_lineas_data = d;
            if (doc.id === "servicios_data") live.servicios_data = d;
            if (doc.id === "historial_auditorias") live.historial_auditorias = d;
        });
        datosComisionesCache = live;
        if (vistaActual === "objetivo") renderizarObjetivosAsesor();
    }, (error) => {
        console.error("Error leyendo comisiones_app:", error);
    });
}

function cambiarVista(vista) {
    vistaActual = vista;
    const esVistaOperativa = ["prepiking", "manana", "companero", "sleeping", "noshow"].includes(vista);

    document.querySelectorAll(".action[data-view]").forEach(btn => {
        btn.classList.toggle("activa", btn.dataset.view === vista || (esVistaOperativa && btn.dataset.view === "prepiking"));
    });
    document.querySelectorAll(".btn-icono-tabla[data-view], .btn-pildora-barra[data-view]").forEach(btn => {
        btn.classList.toggle("activa", btn.dataset.view === vista);
    });

    document.getElementById("capsulaIzqTabla").classList.toggle("oculto", !esVistaOperativa);
    document.getElementById("panel-metricas").classList.toggle("oculto", !esVistaOperativa);

    document.querySelectorAll('[id^="vista-"]').forEach(sec => sec.classList.add("oculto"));
    document.getElementById(`vista-${vista}`)?.classList.remove("oculto");
    const elTitVista = document.getElementById("tituloVista");
    if (elTitVista) elTitVista.innerText = titulosPorVista[vista] || ASESOR.nombreCorto;

    // Lazy Render & Lazy Data: solo dibuja la pestaña visible actualmente
    if (esVistaOperativa) {
        renderizarTablasAsesor();
        if (vista === "sleeping" && lepaAsesorLista) {
            const { hoyInt } = obtenerSiguienteDiaLaboralInfo();
            const pendientesSleep = Object.values(datosCitasCache || {})
                .filter(c => c && c.Fecha && !c.oculto && c.asistio !== "No" && c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.id) && fechaAEntero(c.Fecha) < hoyInt)
                .filter(c => !c.ultimo_seguimiento_ts || (Date.now() - c.ultimo_seguimiento_ts) > 86400000)
                .sort((a, b) => fechaAEntero(a.Fecha) - fechaAEntero(b.Fecha));
            if (pendientesSleep.length > 0) {
                preguntarSleepingConLepa(pendientesSleep[0], pendientesSleep.length);
            }
        }
    } else if (vista === "adicionales") {
        asegurarAdicionalesMes();
        renderizarVistaAdicionales();
    } else if (vista === "graficas") {
        asegurarHistorialCompletado();
        setTimeout(() => renderizarGraficasAsesor(), 40);
    } else if (vista === "perdidas") {
        asegurarHistorialCompletado();
        renderizarVentasPerdidas();
    } else if (vista === "objetivo") {
        asegurarComisionesApp();
        renderizarObjetivosAsesor();
    }

    actualizarKPIsPorVista();
}

document.querySelectorAll("[data-view]").forEach(el => {
    el.addEventListener("click", () => cambiarVista(el.dataset.view));
});

const dockMenu = document.getElementById("dockMenu");
const areaTrabajo = document.getElementById("areaTrabajo");
document.getElementById("btnToggleDock").addEventListener("click", () => {
    const escondido = dockMenu.classList.toggle("escondido");
    areaTrabajo.classList.toggle("dock-oculto", escondido);
});
// #endregion

// #region 5.2 ZOOM DE TABLA, RELOJ, RIEL E INICIO DE LEPA
const configPanel = document.getElementById("configPanel");
document.getElementById("btnConfigTabla").addEventListener("click", () => configPanel.classList.toggle("oculto"));
document.getElementById("configCerrar").addEventListener("click", () => configPanel.classList.add("oculto"));

let currentZoom = parseFloat(localStorage.getItem("tableFontSizeGlobal")) || 0.80;
function applyZoom() {
    document.documentElement.style.setProperty("--table-font-size", currentZoom.toFixed(2) + "rem");
    document.getElementById("zoomLevel").innerText = Math.round((currentZoom / 0.80) * 100) + "%";
}
applyZoom();

document.getElementById("btnZoomIn").addEventListener("click", () => {
    if (currentZoom < 1.25) { currentZoom += 0.06; localStorage.setItem("tableFontSizeGlobal", currentZoom.toFixed(2)); applyZoom(); }
});
document.getElementById("btnZoomOut").addEventListener("click", () => {
    if (currentZoom > 0.60) { currentZoom -= 0.06; localStorage.setItem("tableFontSizeGlobal", currentZoom.toFixed(2)); applyZoom(); }
});
document.getElementById("btnZoomReset").addEventListener("click", () => {
    currentZoom = 0.80; localStorage.setItem("tableFontSizeGlobal", "0.80"); applyZoom();
});

document.getElementById("railTrack").innerHTML =
    `<span>✦ ${frasesExperiencia[Math.floor(Math.random() * frasesExperiencia.length)]}</span>`;

document.getElementById("btnMensajesTallerAsesor")?.addEventListener("click", abrirBandejaAsesor);

setTimeout(() => {
    iniciarMensajeriaAsesor({ db, asesorId: ASESOR.id, asesorNombre: ASESOR.nombreCorto });
    inicializarAvisoNovedades({ rol: "asesor", usuarioId: ASESOR.id });
}, 1400);

let lepaAsesorLista = false;
setTimeout(() => {
    iniciarLepa(ASESOR);
    lepaAsesorLista = true;
    if (Object.keys(datosCitasCache).length > 0) {
        actualizarDatosLepa(datosCitasCache, datosHistorialCache);
    }
}, 2200);

// Cargar migracion.js (Firestore Refacciones) y badge de Ventas Perdidas de forma diferida para no frenar el arranque en Celeron
setTimeout(() => {
    asegurarHistorialCompletado();
    import("./migracion.js").then(() => {
        if (typeof window.suscribirCotizacionesRefacciones === "function") {
            window.suscribirCotizacionesRefacciones(() => {
                if (Object.keys(datosCitasCache).length > 0) renderizarTablasAsesor();
                if (vistaActual === "perdidas") renderizarVentasPerdidas();
                if (vistaActual === "graficas") renderizarGraficasAsesor();
                if (lepaAsesorLista) notificarCotizacionesLepa();
            });
        }
    }).catch(err => console.warn("No se pudo cargar migracion.js:", err));
}, 1800);
// #endregion

// #endregion

// #region 6. LECTURA DE FIREBASE EN TIEMPO REAL
const CACHE_CITAS_KEY = "hyundai_cache_citas_v1";
let datosComisionesCache = {
    caratula: {},
    kpi_config: {},
    kpi_data: {},
    kpi_lineas_data: {},
    servicios_data: {},
    historial_auditorias: {}
};

// 1. Pintado instantáneo desde caché local (evita los 3 segundos de espera inicial)
try {
    const cacheLocal = localStorage.getItem(CACHE_CITAS_KEY);
    if (cacheLocal) {
        datosCitasCache = JSON.parse(cacheLocal) || {};
        if (Object.keys(datosCitasCache).length > 0) {
            renderizarTablasAsesor();
        }
    }
} catch { /* sin caché previa */ }

// 2. Prioridad 1 (R2): polling cada 90s pausado en segundo plano + botón "Actualizar ahora"
const rtdbApiAsesor = { ref, get, update, set };
const asesorPoller = createPeriodicPoller({
    intervalMs: 90000,
    onTick: async () => {
        const [citasVal, adicTallerVal, pausasVal] = await Promise.all([
            safeRtdbGet(db, "citas_diarias", {}, rtdbApiAsesor),
            safeRtdbGet(db, "trabajos_adicionales_taller", {}, rtdbApiAsesor),
            safeRtdbGet(db, "pausas_taller_reprogramacion", {}, rtdbApiAsesor)
        ]);
        datosCitasCache = citasVal || {};
        datosAdicTallerCache = adicTallerVal || {};
        datosPausasTallerCache = pausasVal || {};
        try { localStorage.setItem(CACHE_CITAS_KEY, JSON.stringify(datosCitasCache)); } catch { /* cuota llena */ }
        renderizarTablasAsesor();
        renderizarBannerPausasAsesor();
        if (vistaActual === "graficas") renderizarGraficasAsesor();
        if (vistaActual === "perdidas") renderizarVentasPerdidas();
        if (lepaAsesorLista) actualizarDatosLepa(datosCitasCache, datosHistorialCache);
        sincronizarVerificadorLlegadas(datosCitasCache, db);
    },
    onStateChange: (st) => {
        const el = document.getElementById("asesorSyncEstado");
        if (el) el.textContent = st.lastUpdatedText;
    }
});

document.getElementById("btnAsesorActualizarAhora")?.addEventListener("click", () => asesorPoller.refreshNow());
document.getElementById("btnAsesorHistToggle")?.addEventListener("click", () => {
    document.getElementById("asesorHistBox")?.classList.toggle("oculto");
});
document.getElementById("btnAsesorHistAplicar")?.addEventListener("click", () => {
    asesorHistFiltro = {
        activo: true,
        fromISO: document.getElementById("asesorHistFrom")?.value || "",
        toISO: document.getElementById("asesorHistTo")?.value || "",
        text: document.getElementById("asesorHistBuscar")?.value || ""
    };
    renderizarTablasAsesor();
});
document.getElementById("btnAsesorHistLimpiar")?.addEventListener("click", () => {
    asesorHistFiltro = { activo: false, fromISO: "", toISO: "", text: "" };
    document.getElementById("asesorHistBox")?.classList.add("oculto");
    renderizarTablasAsesor();
});

asesorPoller.start();

// Montar Mis Tareas (R6) & Idea Gaeseon (R7) del Asesor
const rolAsesorId = `asesor:${String(ASESOR.id || "jared").toLowerCase()}`;
const asesorTareasMount = document.getElementById("asesorTeamTasksMount");
if (asesorTareasMount) {
    mountTeamTasksPanel(asesorTareasMount, {
        db,
        rtdbApi: rtdbApiAsesor,
        rolId: rolAsesorId,
        isSupervisor: false
    });
}
const asesorGaeseonMount = document.getElementById("asesorIdeaGaeseonMount");
if (asesorGaeseonMount) {
    mountIdeaGaeseonPanel(asesorGaeseonMount, {
        db,
        rtdbApi: rtdbApiAsesor,
        rolId: rolAsesorId,
        isGerencia: false,
        defaultArea: "Asesores",
        defaultNombre: ASESOR.nombreCorto
    });
}

// 3. Prioridad 2 (solo datos ligeros del arranque; Órdenes, Historial y Comisiones se cargan bajo demanda)
setTimeout(() => {
    get(ref(db, `${ASESOR.rutaDiccionario}/dict_piezas`)).then((snap) => {
        listaAprendizajePiezas = snap.val() || ["Frenos", "Llantas", "Batería"];
        document.getElementById("dictPiezas").innerHTML = listaAprendizajePiezas.map(p => `<option value="${p}">`).join("");
    }).catch(() => {});

    onValue(ref(db, `notas_asesor/${ASESOR.id}`), (snap) => {
        notasAsesorCache = snap.val() || {};
        renderizarNotasAsesor();
    });
}, 1200);
// #endregion

// #region 7. MOTOR DE RENDERIZADO

// #region 7.1 UTILIDADES, DETECTOR DE SERVICIO Y KPIS DINÁMICOS
const OPCIONES_TIPO_SERVICIO = [
    "Mant. 10k", "Mant. 20k", "Mant. 30k", "Mant. 40k", "Mant. 50k",
    "Mant. 60k", "Mant. 70k", "Mant. 80k", "Mant. 90k", "Mant. 100k+",
    "Mant. Otro", "Reparación", "Diagnóstico"
];

function detectarTipoServicio(cita) {
    if (!cita) return "";
    if (cita.tipo_servicio) return cita.tipo_servicio;

    const ase = String(cita.Asesor || "").toUpperCase();
    const tipoIng = String(cita.tipo_ingreso || "").toUpperCase();
    if (ase.includes("GARANT") || tipoIng.includes("GARANT")) return "Reparación";

    const txt = String(cita.Servicio || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    // Detectar kilometraje de mantenimiento (ej. 10,000 / 20000 / 80,000 / 110,000)
    const matchKm = txt.match(/\b(\d{2,3})[,.]?000\b/);
    if (matchKm) {
        const km = parseInt(matchKm[1], 10);
        if (km >= 100) return "Mant. 100k+";
        if (km >= 10 && km <= 90 && km % 10 === 0) return `Mant. ${km}k`;
        return "Mant. Otro";
    }

    if (txt.includes("MANTENIMIENTO")) return "Mant. Otro";
    if (txt.includes("DIAGNOSTICO")) return "Diagnóstico";
    if (txt.includes("REPARACION") || txt.includes("INSTALACION") || txt.includes("INSTALAR")) return "Reparación";

    return "";
}

function construirSelectTipo(cita) {
    const actual = detectarTipoServicio(cita);
    const esMant = actual.startsWith("Mant.");
    const colorEstilo = esMant
        ? "color:#1d4ed8; font-weight:700;"
        : (actual === "Reparación" ? "color:#b7791f; font-weight:600;" : "color:var(--texto-principal);");

    const opts = `<option value="">Sin definir...</option>` +
        OPCIONES_TIPO_SERVICIO.map(op => `<option value="${op}" ${actual === op ? "selected" : ""}>${op}</option>`).join("");

    return `<select class="sel-tipo-servicio" data-folio="${cita.Folio}" style="max-width:112px; ${colorEstilo}">${opts}</select>`;
}

function fechaAEntero(fechaStr) {
    if (!fechaStr || typeof fechaStr !== "string") return 0;
    const p = fechaStr.split("/");
    if (p.length !== 3) return 0;
    return parseInt(`${p[2]}${p[1].padStart(2, "0")}${p[0].padStart(2, "0")}`, 10) || 0;
}

function fechaCorta(fechaStr) {
    if (!fechaStr || typeof fechaStr !== "string") return "";
    const p = fechaStr.split("/");
    return p.length >= 2 ? `${p[0]}/${p[1]}` : fechaStr;
}

function obtenerFechaLocalISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

function escaparHtmlAsesor(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function renderBotonRefacciones(vin, fechaCita = "", modo = "dia") {
    const vinLimpio = String(vin || "").trim().toUpperCase();
    if (!vinLimpio || vinLimpio === "S/V" || vinLimpio === "N/A" || vinLimpio === "-") return "";
    if (typeof window.tieneCotizacionVin !== "function" || !window.tieneCotizacionVin(vinLimpio, fechaCita, modo)) return "";
    const vinSeguro = vinLimpio.replace(/[^A-Z0-9-]/g, "");
    return `<button type="button" class="btn-refacciones" title="Ver Presupuesto de Refacciones (del día)" onclick="window.abrirPresupuesto('${vinSeguro}', this)">${svgIconoRefacciones}</button>`;
}

function renderCeldaClienteConSolicitud(cita) {
    const sol = cita.solicitud_asesor;
    const activa = sol && !sol.revisada && sol.texto;
    const badge = activa
        ? `<div class="badge-solicitud-fila" title="${escaparHtmlAsesor(sol.texto)}">📌 ${escaparHtmlAsesor(sol.tipo || "Solicitud")}: ${escaparHtmlAsesor(sol.texto)}</div>`
        : "";
    return `
        <button type="button" class="btn-nombre-solicitud" data-folio="${escaparHtmlAsesor(cita.Folio)}" title="Clic para anexar o ver solicitud / nota de esta orden">
            ${escaparHtmlAsesor(cita.Cliente || "Sin nombre")}
        </button>
        ${badge}
    `;
}

function autoAjustarTextarea(el) {
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
}

function obtenerFechaHoyDMY() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

const FESTIVOS_FIJOS_DM = new Set(["01/01", "01/05", "16/09", "25/12"]);

function esDiaInhabil(d) {
    if (d.getDay() === 0) return true;
    const dm = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    return FESTIVOS_FIJOS_DM.has(dm);
}

function obtenerSiguienteDiaLaboralInfo() {
    const hoy = new Date();
    const mananaCal = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1);
    const prox = new Date(mananaCal.getTime());
    while (esDiaInhabil(prox)) {
        prox.setDate(prox.getDate() + 1); // Salta domingo y festivos oficiales (25/12, 01/01, etc.)
    }
    const proxStr = `${String(prox.getDate()).padStart(2, "0")}/${String(prox.getMonth() + 1).padStart(2, "0")}/${prox.getFullYear()}`;
    const esManana = prox.getTime() === mananaCal.getTime();
    const nombresDia = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
    const nombresCorto = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
    return {
        hoyStr: obtenerFechaHoyDMY(),
        hoyInt: fechaAEntero(obtenerFechaHoyDMY()),
        proxStr,
        proxInt: fechaAEntero(proxStr),
        esManana,
        etiquetaProx: `${nombresDia[prox.getDay()]} ${fechaCorta(proxStr)}`,
        etiquetaTab: esManana ? `Mañana ${fechaCorta(proxStr)}` : `${nombresCorto[prox.getDay()]} ${fechaCorta(proxStr)}`
    };
}

function resolverFechaOperativaHoy() {
    // Corte diario estricto a las 00:00 (medianoche): Hoy siempre es la fecha real en curso
    const { hoyStr, hoyInt } = obtenerSiguienteDiaLaboralInfo();
    return { fechaStr: hoyStr, fechaInt: hoyInt };
}

// Re-render automático exacto a las 00:00 si la pestaña se queda abierta toda la noche
(function programarCorteMedianoche() {
    const ahora = new Date();
    const sigMedianoche = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1, 0, 0, 2);
    const ms = Math.max(5000, sigMedianoche.getTime() - ahora.getTime());
    setTimeout(() => {
        if (Object.keys(datosCitasCache).length > 0) {
            renderizarTablasAsesor();
            if (lepaAsesorLista) actualizarDatosLepa(datosCitasCache, datosHistorialCache);
        }
        programarCorteMedianoche();
    }, ms);
})();

function obtenerModeloCortoVehiculo(vehiculo = "") {
    const raw = String(vehiculo || "").trim();
    if (!raw) return "—";
    const limpio = raw.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const compacto = limpio.replace(/[^A-Z0-9]/g, "");

    if (compacto.includes("CRETAGRAND") || (limpio.includes("CRETA") && limpio.includes("GRAND"))) return "CRETA GRAND";
    if (compacto.includes("CRETA")) return "CRETA";
    if (compacto.includes("GRANDI10") || (limpio.includes("GRAND") && limpio.includes("10"))) return "GRAND i10";
    if (compacto.includes("I10")) return "i10";
    if (compacto.includes("HB20")) return "HB20";
    if (compacto.includes("TUCSON")) return "TUCSON";
    if (compacto.includes("SANTAFE")) return "SANTA FE";
    if (compacto.includes("ELANTRA")) return "ELANTRA";
    if (compacto.includes("ACCENT")) return "ACCENT";
    if (compacto.includes("PALISADE")) return "PALISADE";
    if (compacto.includes("VENUE")) return "VENUE";
    if (compacto.includes("KONA")) return "KONA";
    if (compacto.includes("IONIQ")) return "IONIQ";
    if (compacto.includes("STARIA")) return "STARIA";
    if (compacto.includes("H100")) return "H100";
    if (compacto.includes("IX35")) return "IX35";
    if (compacto.includes("SONATA")) return "SONATA";
    if (compacto.includes("VELOSTER")) return "VELOSTER";
    if (compacto.includes("ATOS")) return "ATOS";
    if (compacto.includes("VERNA")) return "VERNA";
    if (compacto.includes("ATTITUDE")) return "ATTITUDE";

    return limpio.split(/\s+/)[0] || raw;
}

function renderCeldaServicioResumida(cita, badgeHtml = "") {
    const texto = String(cita?.Servicio || "").trim();
    const extra = badgeHtml ? `<div style="margin-top:3px;">${badgeHtml}</div>` : "";
    if (!texto) {
        return `
            <button type="button" class="btn-servicio-resumen" data-folio-servicio="${escaparHtmlAsesor(cita.Folio)}" title="Clic para consultar precios de paquetes de servicio">
                <span>—</span>
                <span class="ver-mas-tag">💲</span>
            </button>
            ${extra}
        `;
    }

    const MAX_CHARS = 40;
    if (texto.length <= MAX_CHARS) {
        return `
            <button type="button" class="btn-servicio-resumen" data-folio-servicio="${escaparHtmlAsesor(cita.Folio)}" title="Clic para ver servicio y precios de paquetes">
                <span>${escaparHtmlAsesor(texto)}</span>
                <span class="ver-mas-tag">💲</span>
            </button>
            ${extra}
        `;
    }

    let corto = texto.slice(0, MAX_CHARS).trim();
    const ultimoEsp = corto.lastIndexOf(" ");
    if (ultimoEsp > 20) corto = corto.slice(0, ultimoEsp);

    return `
        <button type="button" class="btn-servicio-resumen" data-folio-servicio="${escaparHtmlAsesor(cita.Folio)}" title="Clic para leer el servicio completo y ver precios de paquetes">
            <span>${escaparHtmlAsesor(corto)}…</span>
            <span class="ver-mas-tag">ver más · 💲</span>
        </button>
        ${extra}
    `;
}

function detectarAnioDesdeCita(cita) {
    const directo = parseInt(String(cita?.Anio || cita?.anio || cita?.ModeloAnio || "").replace(/[^0-9]/g, ""), 10);
    if (directo >= 2010 && directo <= 2030) return directo;

    const mVeh = String(cita?.Vehiculo || "").match(/\b(20[12]\d)\b/);
    if (mVeh) return parseInt(mVeh[1], 10);

    // 10.º carácter del VIN estándar de 17 dígitos = año modelo oficial
    const vin = normalizarVin(cita?.VIN);
    if (vin.length === 17) {
        const mapaVin = {
            F: 2015, G: 2016, H: 2017, J: 2018, K: 2019,
            L: 2020, M: 2021, N: 2022, P: 2023, R: 2024,
            S: 2025, T: 2026, V: 2027, W: 2028
        };
        if (mapaVin[vin.charAt(9)]) return mapaVin[vin.charAt(9)];
    }
    return 0;
}

function detectarKmServicioCita(servicioTxt = "") {
    const s = String(servicioTxt || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!s) return { km: 10, detectado: false };

    const mKms = s.match(/(\d{1,3}(?:[,.]\d{3})|\d{4,6})\s*(?:KMS?|KILOMETROS?)?\b/);
    if (mKms) {
        const val = parseInt(mKms[1].replace(/[,.]/g, ""), 10);
        if (val >= 5000 && val <= 250000) {
            const miles = Math.min(200, Math.max(10, Math.round(val / 10000) * 10));
            return { km: miles, detectado: true };
        }
    }

    const mK = s.match(/\b(\d{1,3})\s*(?:K|MIL)\b/);
    if (mK) {
        const n = parseInt(mK[1], 10);
        if (n >= 10 && n <= 200) {
            const miles = Math.min(200, Math.max(10, Math.round(n / 10) * 10));
            return { km: miles, detectado: true };
        }
    }

    if (/\b(1ER|PRIMER)\s+SERVICIO\b/.test(s)) return { km: 10, detectado: true };
    return { km: 10, detectado: false };
}

function inicializarSelectoresPreciosServicio() {
    const selMod = document.getElementById("srvPrecioModeloSelect");
    const selKm = document.getElementById("srvPrecioKmSelect");
    if (!selMod || !selKm || selMod.dataset.init === "1") return;

    selMod.dataset.init = "1";
    selMod.innerHTML = `<option value="">-- Seleccionar modelo Hyundai --</option>` +
        MODELOS_CATALOGO.map(m => `<option value="${escaparHtmlAsesor(m)}">${escaparHtmlAsesor(m)}</option>`).join("");
    selKm.innerHTML = KM_OPCIONES.map(k => `<option value="${k}">${k},000 km</option>`).join("");

    selMod.addEventListener("change", renderizarGridPreciosServicio);
    selKm.addEventListener("change", renderizarGridPreciosServicio);
}

function renderizarGridPreciosServicio() {
    const selMod = document.getElementById("srvPrecioModeloSelect");
    const selKm = document.getElementById("srvPrecioKmSelect");
    const grid = document.getElementById("srvPreciosGrid");
    if (!selMod || !selKm || !grid) return;

    const modelo = selMod.value;
    const km = parseInt(selKm.value, 10) || 10;
    const paquetes = modelo ? obtenerPreciosServicio(modelo, km) : null;

    if (!paquetes) {
        grid.innerHTML = `<div class="srv-precio-vacio">Selecciona el modelo Hyundai arriba para ver los 4 paquetes de ${km},000 km.</div>`;
        return;
    }

    grid.innerHTML = paquetes.map(pkg => `
        <div class="srv-precio-card ${pkg.recomendado ? "es-oro" : ""}">
            <div class="srv-precio-nombre">
                <span>${escaparHtmlAsesor(pkg.nombre)}</span>
                ${pkg.recomendado ? `<span class="srv-precio-badge-rec">Recomendado</span>` : ""}
            </div>
            <div class="srv-precio-monto">${escaparHtmlAsesor(pkg.precioTexto)}</div>
        </div>
    `).join("");
}

function abrirModalServicioCompleto(folio) {
    const cita = datosCitasCache[folio];
    const modal = document.getElementById("modalServicioCompleto");
    if (!cita || !modal) return;

    inicializarSelectoresPreciosServicio();

    document.getElementById("modalServicioTitulo").innerText = `Servicio · Folio #${cita.Folio || folio}`;
    const subPartes = [
        cita.Cliente || "Sin cliente",
        cita.Vehiculo || "",
        cita.Placas && cita.Placas !== "S/P" ? cita.Placas : "",
        cita.Fecha ? `${fechaCorta(cita.Fecha)}${cita.Hora ? ` ${cita.Hora}` : ""}` : ""
    ].filter(Boolean);
    document.getElementById("modalServicioSub").innerText = subPartes.join(" · ");
    document.getElementById("modalServicioTexto").innerText = String(cita.Servicio || "Sin descripción.").trim();

    const refNota = document.getElementById("modalServicioRefNota");
    const rp = cita.refacciones_prepiking;
    if (refNota) {
        if (rp && rp.estatus === "rechazada" && rp.faltante) {
            refNota.innerText = `✕ Refacciones rechazó esta cita: ${rp.faltante}`;
            refNota.classList.remove("oculto");
        } else {
            refNota.classList.add("oculto");
            refNota.innerText = "";
        }
    }

    const anioDet = detectarAnioDesdeCita(cita);
    const modeloDet = detectarModeloCatalogo(cita.Vehiculo, anioDet) || "";
    const kmDet = detectarKmServicioCita(cita.Servicio);

    const selMod = document.getElementById("srvPrecioModeloSelect");
    const selKm = document.getElementById("srvPrecioKmSelect");
    const hintEl = document.getElementById("srvPreciosHint");

    if (selMod) selMod.value = modeloDet;
    if (selKm) selKm.value = String(kmDet.km);
    if (hintEl) {
        const partesHint = [];
        if (modeloDet) partesHint.push(anioDet ? `Año ${anioDet}` : "Modelo detectado");
        if (kmDet.detectado) partesHint.push(`${kmDet.km},000 km detectado`);
        hintEl.innerText = partesHint.length > 0
            ? partesHint.join(" · ")
            : "Ajusta modelo y kilometraje si lo necesitas";
    }
    renderizarGridPreciosServicio();

    modal.style.display = "flex";
}

function renderBadgeRefaccionesAsesor(cita, compacto = false, mostrarPendiente = false) {
    const esSinCita = String(cita?.tipo_ingreso || "").toUpperCase().includes("SIN CITA");
    const rp = cita?.refacciones_prepiking;
    if (!rp || !rp.estatus || rp.estatus === "pendiente") {
        if (esSinCita) return "";
        if (compacto && !mostrarPendiente) return "";
        if (compacto) {
            return `<span title="Refacciones aún no confirma disponibilidad de piezas para esta cita" style="display:inline-block; padding:2px 7px; border-radius:999px; font-size:0.68rem; font-weight:700; background:#fff4d6; color:#92400e; border:1px solid #eed492;">⚠️ Sin confirmar Ref.</span>`;
        }
        return `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.7rem; font-weight:700; background:#ece8dc; color:#5c5950;">⏳ Pendiente</span>`;
    }
    if (rp.estatus === "confirmada") {
        return `<span style="display:inline-block; padding:2px 7px; border-radius:999px; font-size:0.68rem; font-weight:700; background:#e4f2e8; color:#256d47;">✓ Ref. OK</span>`;
    }
    if (rp.estatus === "rechazada") {
        const mot = escaparHtmlAsesor(rp.faltante || "Faltante");
        return compacto
            ? `<span title="${mot}" style="display:inline-block; padding:2px 7px; border-radius:999px; font-size:0.68rem; font-weight:700; background:#fbeae8; color:#b83227;">✕ Rechazada Ref.</span><div style="font-size:0.66rem; color:#b83227; font-weight:600; margin-top:2px;">${mot}</div>`
            : `<span style="display:inline-block; padding:2px 8px; border-radius:999px; font-size:0.7rem; font-weight:700; background:#fbeae8; color:#b83227;">✕ Rechazada</span><div style="font-size:0.68rem; color:#b83227; font-weight:600; margin-top:2px;">${mot}</div>`;
    }
    return "";
}

function actualizarKPIsPorVista() {
    const datosFull = Object.values(datosCitasCache).filter(c => c && c.Fecha);
    if (datosFull.length === 0) return;

    const { fechaInt: fechaOpInt } = resolverFechaOperativaHoy(datosFull);

    const idObjetivo = vistaActual === "companero" ? ASESOR.companero : ASESOR.id;
    const citasHoy = datosFull.filter(c => c.Asesor && c.Asesor.toUpperCase().includes(idObjetivo) && fechaAEntero(c.Fecha) === fechaOpInt);

    let gHoy = 0, scHoy = 0, normHoy = 0, mantHoy = 0, asisHoy = 0, noHoy = 0;
    citasHoy.forEach(c => {
        if ((c.Asesor || "").includes("GARANTÍA")) gHoy++;
        else if (c.tipo_ingreso === "Sin Cita") scHoy++;
        else normHoy++;

        if (detectarTipoServicio(c).startsWith("Mant.")) mantHoy++;
        if (c.asistio === "Sí") asisHoy++;
        if (c.asistio === "No") noHoy++;
    });

    const elNorm = document.getElementById("m-normales");
    if (elNorm) elNorm.innerText = normHoy;
    const elMant = document.getElementById("m-mant");
    if (elMant) elMant.innerText = mantHoy;
    const elGar = document.getElementById("m-garantias");
    if (elGar) elGar.innerText = gHoy;
    const elSc = document.getElementById("m-sincita");
    if (elSc) elSc.innerText = scHoy;
    const elAs = document.getElementById("m-asis");
    if (elAs) elAs.innerText = asisHoy;
    const elNs = document.getElementById("m-noshow");
    if (elNs) elNs.innerText = noHoy;
}
// #endregion

// #region 7.2 TABLAS OPERATIVAS (PREPIKING, SLEEPING, COMPAÑERO Y NO SHOW)
function renderizarTablasAsesor() {
    const tbodyPrepiking = document.getElementById("tbody-prepiking");
    const tbodyManana = document.getElementById("tbody-manana");
    const tbodySleep = document.getElementById("tbody-sleeping");
    const tbodyComp = document.getElementById("tbody-companero");
    const tbodyNoShow = document.getElementById("tbody-noshow");

    const datosFull = Object.values(datosCitasCache).filter(c => c && c.Fecha);
    if (datosFull.length === 0) {
        tbodyPrepiking.innerHTML = `<tr><td colspan="10" style="text-align:center; color:var(--texto-secundario); padding:20px;">No hay citas registradas en la base de datos.</td></tr>`;
        if (tbodyManana) tbodyManana.innerHTML = "";
        tbodySleep.innerHTML = "";
        tbodyComp.innerHTML = "";
        tbodyNoShow.innerHTML = "";
        return;
    }

    const { hoyInt, etiquetaProx, proxStr, etiquetaTab } = obtenerSiguienteDiaLaboralInfo();
    const { fechaStr: maxDateStr, fechaInt: fechaOpInt } = resolverFechaOperativaHoy(datosFull);

    actualizarKPIsPorVista();

    const citasActivas = datosFull.filter(c => !c.oculto && c.asistio !== "No");
    const misCitasActivas = citasActivas.filter(c => c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.id));
    const arrPrepiking = misCitasActivas
        .filter(c => fechaAEntero(c.Fecha) === fechaOpInt)
        .sort((a, b) => (a.Hora || "").localeCompare(b.Hora || ""));

    const arrManana = misCitasActivas
        .filter(c => fechaAEntero(c.Fecha) > hoyInt)
        .sort((a, b) => fechaAEntero(a.Fecha) - fechaAEntero(b.Fecha) || (a.Hora || "").localeCompare(b.Hora || ""));

    const elCntHoy = document.getElementById("cntTabHoyAsesor");
    if (elCntHoy) elCntHoy.innerText = arrPrepiking.length;
    const elCntMan = document.getElementById("cntTabMananaAsesor");
    if (elCntMan) elCntMan.innerText = arrManana.length;
    const elLblMan = document.getElementById("lblTabMananaAsesor");
    if (elLblMan) {
        elLblMan.innerText = etiquetaTab;
    }

    const arrSleep = misCitasActivas
        .filter(c => fechaAEntero(c.Fecha) < fechaOpInt)
        .sort((a, b) => {
            const cmp = fechaAEntero(a.Fecha) - fechaAEntero(b.Fecha);
            return cmp !== 0 ? cmp : (a.Hora || "").localeCompare(b.Hora || "");
        });

    const citasCompanero = citasActivas
        .filter(c => c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.companero) && fechaAEntero(c.Fecha) === fechaOpInt)
        .sort((a, b) => (a.Hora || "").localeCompare(b.Hora || ""));

    const misNoShowHoy = datosFull
        .filter(c => !c.oculto && c.asistio === "No" && fechaAEntero(c.Fecha) === fechaOpInt && c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.id))
        .sort((a, b) => (a.Hora || "").localeCompare(b.Hora || ""));

    const btnEntregarHTML = (folio, citaObj) => {
        const adicCount = citaObj?.adicionales_vendidos ? Object.keys(citaObj.adicionales_vendidos).length : 0;
        const adicCls = adicCount > 0 ? "btn-adic-min tiene" : "btn-adic-min";
        const adicLbl = adicCount > 0 ? `⚡ ${adicCount}` : "⚡ Adic.";
        return `
        <div style="display:inline-flex; align-items:center; gap:4px;">
            <button type="button" class="btn-msg-taller" data-folio="${folio}" title="Mensaje oficial de Lepa al Técnico / Taller">💬</button>
            <button type="button" class="${adicCls} btn-abrir-adicional" data-folio="${folio}" title="Registrar adicional vendido (descuenta Refacciones y crea trabajo en Taller)">${adicLbl}</button>
            <button type="button" class="btn-entregar-min btn-abrir-modal" data-folio="${folio}" title="Finalizar entrega">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" width="13" height="13"><polyline points="20 6 9 17 4 12"/></svg>
                <span>Entregar</span>
            </button>
        </div>
    `;
    };

    const arrPrepikingBase = asesorHistFiltro.activo
        ? misCitasActivas.filter(c => {
            const fInt = parseDMYInt(c.Fecha);
            const fromInt = asesorHistFiltro.fromISO ? parseDMYInt(asesorHistFiltro.fromISO) : 0;
            const toInt = asesorHistFiltro.toISO ? parseDMYInt(asesorHistFiltro.toISO) : 0;
            const q = normalizeText(asesorHistFiltro.text);
            if (fromInt && (!fInt || fInt < fromInt)) return false;
            if (toInt && (!fInt || fInt > toInt)) return false;
            if (q && !normalizeText(`${c.Folio} ${c.Cliente} ${c.Vehiculo} ${c.Placas} ${c.Servicio}`).includes(q)) return false;
            return true;
        }).sort((a, b) => fechaAEntero(b.Fecha) - fechaAEntero(a.Fecha) || (a.Hora || "").localeCompare(b.Hora || ""))
        : arrPrepiking;

    // Renderizado perezoso (Modo PC Ligera): solo construye el DOM de la pestaña visible
    if (vistaActual === "prepiking") {
        tbodyPrepiking.innerHTML = arrPrepikingBase.length === 0
            ? `<tr><td colspan="10" style="text-align:center; color:var(--texto-secundario); padding:20px;">Sin citas activas para ${ASESOR.nombreCorto}.</td></tr>`
            : arrPrepikingBase.map(cita => {
                const btnCotiza = renderBotonRefacciones(cita.VIN, cita.Fecha, "dia");
                const clsAsistio = cita.asistio === "Sí" ? 'class="fila-asistio"' : "";
                const badgeRefHoy = renderBadgeRefaccionesAsesor(cita, true, true);
                const modeloCorto = obtenerModeloCortoVehiculo(cita.Vehiculo);
                return `
                    <tr ${clsAsistio}>
                        <td style="text-align:center;">${btnCotiza}</td>
                        <td><strong>${cita.Hora || "—"}</strong></td>
                        <td>${renderCeldaClienteConSolicitud(cita)}</td>
                        <td>
                            <div class="celda-apilada">
                                <strong title="${escaparHtmlAsesor(cita.Vehiculo || "")}">${escaparHtmlAsesor(modeloCorto)}</strong>
                                <input type="text" class="inp-placas inp-placas-compacto" data-folio="${cita.Folio}" value="${cita.Placas || ""}" placeholder="Placas">
                            </div>
                        </td>
                        <td class="celda-servicio-compacta">${renderCeldaServicioResumida(cita, badgeRefHoy)}</td>
                        <td>${construirSelectTipo(cita)}</td>
                        <td style="text-align:center;">${renderEstatusTallerAsesor(cita)}</td>
                        <td>
                            <select class="sel-asistencia" data-folio="${cita.Folio}" data-cliente="${cita.Cliente || ""}" data-prev="${cita.asistio || ""}" data-hora="${cita.Hora || ""}">
                                <option value="">Pend...</option>
                                <option value="Sí" ${cita.asistio === "Sí" ? "selected" : ""}>Sí</option>
                                <option value="No" ${cita.asistio === "No" ? "selected" : ""}>No Show</option>
                            </select>
                        </td>
                        <td>
                            <select class="sel-calif" data-folio="${cita.Folio}" data-prev="${cita.calif || ""}" ${cita.asistio !== "Sí" ? "disabled" : ""}>
                                <option value="">Calif...</option>
                                <option value="molesto" ${cita.calif === "molesto" ? "selected" : ""}>Molesto</option>
                                <option value="dudoso" ${cita.calif === "dudoso" ? "selected" : ""}>Dudoso</option>
                                <option value="contento" ${cita.calif === "contento" ? "selected" : ""}>Contento</option>
                                <option value="excelente" ${cita.calif === "excelente" ? "selected" : ""}>Excelente</option>
                            </select>
                        </td>
                        <td>${btnEntregarHTML(cita.Folio, cita)}</td>
                    </tr>
                `;
            }).join("");
    } else if (vistaActual === "manana" && tbodyManana) {
        tbodyManana.innerHTML = arrManana.length === 0
            ? `<tr><td colspan="5" style="text-align:center; color:var(--texto-secundario); padding:20px;">Aún no hay citas cargadas para ${etiquetaProx}.</td></tr>`
            : arrManana.map(cita => {
                const esRech = cita.refacciones_prepiking?.estatus === "rechazada";
                const modeloCorto = obtenerModeloCortoVehiculo(cita.Vehiculo);
                return `
                    <tr ${esRech ? 'style="background:#fff2f1;"' : ""}>
                        <td><strong>${cita.Hora || "—"}</strong></td>
                        <td><strong>${escaparHtmlAsesor(cita.Cliente || "Sin nombre")}</strong></td>
                        <td>
                            <div class="celda-apilada">
                                <strong title="${escaparHtmlAsesor(cita.Vehiculo || "")}">${escaparHtmlAsesor(modeloCorto)}</strong>
                                <span class="celda-sub-muted">${escaparHtmlAsesor(cita.Placas || "S/P")}</span>
                            </div>
                        </td>
                        <td class="celda-servicio-compacta">${renderCeldaServicioResumida(cita)}</td>
                        <td>${renderBadgeRefaccionesAsesor(cita, false)}</td>
                    </tr>
                `;
            }).join("");
    } else if (vistaActual === "sleeping") {
        tbodySleep.innerHTML = arrSleep.length === 0
            ? `<tr><td colspan="11" style="text-align:center; color:var(--texto-secundario); padding:20px;">Sin unidades en Sleeping Over.</td></tr>`
            : arrSleep.map(cita => {
                const sinSegReciente = !cita.ultimo_seguimiento_ts || (Date.now() - cita.ultimo_seguimiento_ts) > 86400000;
                const btnCotiza = renderBotonRefacciones(cita.VIN, cita.Fecha, "sleeping");
                const clsAsistio = cita.asistio === "Sí" ? 'class="fila-asistio"' : 'style="background:#faf8f2;"';
                const modeloCorto = obtenerModeloCortoVehiculo(cita.Vehiculo);
                return `
                    <tr ${clsAsistio}>
                        <td style="text-align:center;">${btnCotiza}</td>
                        <td>
                            <div class="celda-apilada">
                                <strong>${fechaCorta(cita.Fecha)}</strong>
                                <span class="celda-sub-muted">${cita.Hora || "—"}</span>
                            </div>
                        </td>
                        <td>${renderCeldaClienteConSolicitud(cita)}</td>
                        <td>
                            <div class="celda-apilada">
                                <strong title="${escaparHtmlAsesor(cita.Vehiculo || "")}">${escaparHtmlAsesor(modeloCorto)}</strong>
                                <input type="text" class="inp-placas inp-placas-compacto" data-folio="${cita.Folio}" value="${cita.Placas || ""}" placeholder="Placas">
                            </div>
                        </td>
                        <td class="celda-servicio-compacta">${renderCeldaServicioResumida(cita)}</td>
                        <td>${construirSelectTipo(cita)}</td>
                        <td style="text-align:center;">${renderEstatusTallerAsesor(cita)}</td>
                        <td>
                            <select class="sel-asistencia" data-folio="${cita.Folio}" data-cliente="${cita.Cliente || ""}" data-prev="${cita.asistio || ""}" data-hora="${cita.Hora || ""}">
                                <option value="">Pend...</option>
                                <option value="Sí" ${cita.asistio === "Sí" ? "selected" : ""}>Sí</option>
                                <option value="No" ${cita.asistio === "No" ? "selected" : ""}>No Show</option>
                            </select>
                        </td>
                        <td>
                            <select class="sel-calif" data-folio="${cita.Folio}" data-prev="${cita.calif || ""}" ${cita.asistio !== "Sí" ? "disabled" : ""}>
                                <option value="">Calif...</option>
                                <option value="molesto" ${cita.calif === "molesto" ? "selected" : ""}>Molesto</option>
                                <option value="dudoso" ${cita.calif === "dudoso" ? "selected" : ""}>Dudoso</option>
                                <option value="contento" ${cita.calif === "contento" ? "selected" : ""}>Contento</option>
                                <option value="excelente" ${cita.calif === "excelente" ? "selected" : ""}>Excelente</option>
                            </select>
                        </td>
                        <td><button type="button" class="btn-pildora btn-seguimiento" data-folio="${cita.Folio}" style="padding:4px 10px; font-size:0.74rem; ${sinSegReciente ? "border-color:#b83227; color:#b83227; font-weight:700;" : ""}">Bitácora</button></td>
                        <td>${btnEntregarHTML(cita.Folio, cita)}</td>
                    </tr>
                `;
            }).join("");
    } else if (vistaActual === "companero") {
        tbodyComp.innerHTML = citasCompanero.length === 0
            ? `<tr><td colspan="9" style="text-align:center; color:var(--texto-secundario); padding:20px;">Sin citas activas para ${ASESOR.nombreCompaneroCorto}.</td></tr>`
            : citasCompanero.map(cita => {
                const btnCotiza = renderBotonRefacciones(cita.VIN, cita.Fecha, "dia");
                const clsAsistio = cita.asistio === "Sí" ? 'class="fila-asistio"' : "";
                const tipoDet = detectarTipoServicio(cita) || "—";
                const modeloCorto = obtenerModeloCortoVehiculo(cita.Vehiculo);
                return `
                    <tr ${clsAsistio}>
                        <td style="text-align:center;">${btnCotiza}</td>
                        <td><strong>${cita.Hora || "—"}</strong></td>
                        <td>${cita.Cliente || ""}</td>
                        <td>
                            <div class="celda-apilada">
                                <strong title="${escaparHtmlAsesor(cita.Vehiculo || "")}">${escaparHtmlAsesor(modeloCorto)}</strong>
                                <span class="celda-sub-muted">${cita.Placas || "S/P"}</span>
                            </div>
                        </td>
                        <td class="celda-servicio-compacta">${renderCeldaServicioResumida(cita)}</td>
                        <td><strong>${tipoDet}</strong></td>
                        <td style="text-align:center;">${renderEstatusTallerAsesor(cita)}</td>
                        <td>${cita.asistio || "Pendiente"}</td>
                        <td>${cita.calif ? cita.calif.toUpperCase() : "Sin calif."}</td>
                    </tr>
                `;
            }).join("");
    } else if (vistaActual === "noshow") {
        tbodyNoShow.innerHTML = misNoShowHoy.length === 0
            ? `<tr><td colspan="9" style="text-align:center; color:var(--texto-secundario); padding:20px;">Sin No Show registrados hoy (${fechaCorta(maxDateStr)}).</td></tr>`
            : misNoShowHoy.map(cita => `
                <tr>
                    <td>${fechaCorta(cita.Fecha)}</td>
                    <td><strong>${cita.Hora || ""}</strong></td>
                    <td>${cita.Folio}</td>
                    <td>${cita.Cliente || ""}</td>
                    <td><strong>${cita.Vehiculo || ""}</strong></td>
                    <td><strong>${cita.Placas || "S/P"}</strong></td>
                    <td class="celda-servicio-compacta">${renderCeldaServicioResumida(cita)}</td>
                    <td style="color:var(--color-error); font-weight:600;">${cita.fechaHoraNoShow || "Registrado"}</td>
                    <td><button type="button" class="btn-pildora btn-regresar-noshow" data-folio="${cita.Folio}" style="padding:5px 12px; font-size:0.76rem;">↩ Regresar a Prepiking</button></td>
                </tr>
            `).join("");
    }

    document.querySelectorAll(".textarea-comentario").forEach(autoAjustarTextarea);
    actualizarSelectorFoliosNotas([...arrPrepiking, ...arrSleep]);
    asignarEventosTabla();
}

function actualizarSelectorFoliosNotas(citasActivasLista) {
    const sel = document.getElementById("notaFolioSelect");
    if (!sel) return;
    const prev = sel.value;
    const opciones = citasActivasLista.map(c =>
        `<option value="${escaparHtmlAsesor(c.Folio)}">${escaparHtmlAsesor(c.Folio)} · ${escaparHtmlAsesor((c.Cliente || "").slice(0, 22))}</option>`
    ).join("");
    sel.innerHTML = `<option value="">General (sin folio)</option>${opciones}`;
    if (prev && sel.querySelector(`option[value="${prev}"]`)) sel.value = prev;
}

function renderizarNotasAsesor() {
    const listaEl = document.getElementById("listaNotasAsesor");
    const contEl = document.getElementById("notasContador");
    if (!listaEl) return;

    const notas = Object.values(notasAsesorCache)
        .filter(n => n && n.texto)
        .sort((a, b) => Number(Boolean(a.hecha)) - Number(Boolean(b.hecha)) || (b.ts || 0) - (a.ts || 0));

    const pendientes = notas.filter(n => !n.hecha).length;
    if (contEl) {
        contEl.innerText = pendientes === 1 ? "1 pendiente" : `${pendientes} pendientes`;
        contEl.classList.toggle("tiene-pendientes", pendientes > 0);
    }

    if (notas.length === 0) {
        listaEl.innerHTML = `<div class="notas-vacio">Todavía no hay notas. Escribe arriba algún pendiente del día o da clic en el nombre de un cliente en la tabla.</div>`;
        return;
    }

    listaEl.innerHTML = notas.map(n => {
        const folioChip = n.folio ? `<span class="nota-folio-tag">Folio ${escaparHtmlAsesor(n.folio)}${n.cliente ? ` · ${escaparHtmlAsesor(n.cliente)}` : ""}</span>` : "";
        return `
            <div class="nota-item ${n.hecha ? "hecha" : ""}">
                <button type="button" class="nota-check-btn" data-id="${n.id}" title="${n.hecha ? "Marcar pendiente" : "Marcar lista"}">${n.hecha ? "✓" : ""}</button>
                <div class="nota-contenido">
                    <div class="nota-meta-row">
                        <span class="nota-tipo-tag">${escaparHtmlAsesor(n.tipo || "Nota")}</span>
                        ${folioChip}
                        <span class="nota-fecha">${escaparHtmlAsesor(n.fechaStr || "")}</span>
                    </div>
                    <div class="nota-texto">${escaparHtmlAsesor(n.texto)}</div>
                </div>
                <button type="button" class="nota-del-btn" data-id="${n.id}" title="Eliminar nota">✕</button>
            </div>
        `;
    }).join("");
}
// #endregion

// #region 7.3 DASHBOARD Y NORMALIZADOR DE VENTAS PERDIDAS (MINI CRM)
function normalizarMotivoVP(texto = "") {
    const t = texto.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (t.includes("NO HAY") || t.includes("NO HABIA") || t.includes("REFACCION") || t.includes("EXISTENCIA") || t.includes("BACKORDER")) {
        return "Sin existencia en Refacciones";
    }
    if (t.includes("PRESUPUESTO") || t.includes("DINERO") || t.includes("PRECIO") || t.includes("CARO")) {
        return "Falta de presupuesto";
    }
    if (t.includes("TIEMPO")) return "Falta de tiempo";
    if (t.includes("QUISO") || t.includes("MOMENTO") || t.includes("CONSULTA") || t.includes("POSPUSO") || t.includes("DESPUES")) {
        return "Cliente lo pospuso";
    }
    return "Otro";
}

function normalizarPiezaVP(texto = "", categoriaGuardada = "") {
    if (categoriaGuardada) return categoriaGuardada;
    const t = texto.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (t.includes("BALATA") || t.includes("FRENO") || t.includes("DISCO")) return "Frenos / Balatas";
    if (t.includes("LLANTA") || t.includes("NEUMATICO")) return "Llantas";
    if (t.includes("BATERIA") || t.includes("ACUMULADOR")) return "Batería";
    if (t.includes("AMORTIGUADOR") || t.includes("HORQUILLA") || t.includes("SUSPENSION")) return "Suspensión";
    if (t.includes("BANDA")) return "Bandas";
    if (t.includes("FILTRO") || t.includes("ACEITE") || t.includes("BUJIA")) return "Mantenimiento";
    return texto.trim() ? texto.trim().toUpperCase() : "Otro";
}

function normalizarModeloVP(vehiculo = "") {
    const v = vehiculo.toUpperCase();
    if (v.includes("CRETA GRAND")) return "CRETA GRAND";
    if (v.includes("CRETA")) return "CRETA";
    if (v.includes("HB20")) return "HB20";
    if (v.includes("GRAND") && v.includes("10")) return "GRAND i10";
    if (v.includes("TUCSON")) return "TUCSON";
    if (v.includes("ELANTRA")) return "ELANTRA";
    if (v.includes("ACCENT")) return "ACCENT";
    if (v.includes("SANTA FE")) return "SANTA FE";
    if (v.includes("PALISADE")) return "PALISADE";
    if (v.includes("SEDAN")) return "SEDÁN";
    return v.split(" ")[0] || "OTRO";
}

function renderBarrasHTML(mapaConteo, totalBase, esAlerta = false) {
    const ordenado = Object.entries(mapaConteo).sort((a, b) => b[1] - a[1]).slice(0, 5);
    if (ordenado.length === 0) return `<div style="font-size:0.76rem; color:var(--texto-secundario);">Sin registros en este periodo.</div>`;
    const maxVal = ordenado[0][1] || 1;
    return ordenado.map(([nombre, cant]) => {
        const pct = totalBase > 0 ? Math.round((cant / totalBase) * 100) : 0;
        const ancho = Math.round((cant / maxVal) * 100);
        return `
            <div class="vp-bar-row">
                <div class="vp-bar-meta">
                    <span>${nombre}</span>
                    <strong>${cant} (${pct}%)</strong>
                </div>
                <div class="vp-bar-track">
                    <div class="vp-bar-fill ${esAlerta ? "alerta" : ""}" style="width:${ancho}%;"></div>
                </div>
            </div>
        `;
    }).join("");
}

function obtenerHoyIsoLocal() {
    const h = new Date();
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}

function sumarDiasIso(dias) {
    const d = new Date();
    d.setDate(d.getDate() + dias);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatearIsoADmy(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}` : "";
}

function construirSemanasMesAsesor(mesAnio) {
    const p = String(mesAnio || "").split("/");
    if (p.length !== 2) return [];
    const mesStr = p[0].padStart(2, "0");
    const anioStr = p[1];
    const mesIdx = parseInt(mesStr, 10) - 1;
    const anio = parseInt(anioStr, 10);
    if (isNaN(mesIdx) || isNaN(anio)) return [];
    const totalDias = new Date(anio, mesIdx + 1, 0).getDate();
    const sems = [];
    let ini = 1, num = 1;
    while (ini <= totalDias) {
        const dSem = new Date(anio, mesIdx, ini).getDay();
        const fin = Math.min(totalDias, ini + (dSem === 0 ? 0 : 7 - dSem));
        sems.push({
            key: `${anioStr}_${mesStr}_S${num}`,
            label: `Sem ${num} (${String(ini).padStart(2, "0")}–${String(fin).padStart(2, "0")}/${mesStr})`,
            diaIni: ini,
            diaFin: fin
        });
        ini = fin + 1;
        num++;
    }
    return sems;
}

function obtenerTelefonoLimpioVP(cita) {
    const raw = String(cita?.Telefono || cita?.telefono || cita?.celular || "").replace(/\D/g, "");
    if (raw.length < 10) return "";
    return raw.slice(-10);
}

function construirUrlWhatsAppVP(cita) {
    const tel10 = obtenerTelefonoLimpioVP(cita);
    if (!tel10) return "";
    const cliente = String(cita?.Cliente || "estimado cliente").trim();
    const vehiculo = String(cita?.Vehiculo || "su vehículo Hyundai").trim();
    const piezasArr = Array.isArray(cita?.venta_perdida_array) ? cita.venta_perdida_array : [];
    const piezasTxt = piezasArr.map(r => r.pieza || r.categoria).filter(Boolean).slice(0, 3).join(", ");
    const tieneSinStock = piezasArr.some(r => normalizarMotivoVP(r.motivo) === "Sin existencia en Refacciones");

    const msg = tieneSinStock
        ? `Hola ${cliente}, le saluda ${ASESOR.nombreCorto} de Hyundai Coatzacoalcos. Dando seguimiento a su ${vehiculo}, le escribo respecto a la disponibilidad y pedido de las refacciones cotizadas (${piezasTxt || "cotización pendiente"}). ¿Le gustaría que lo revisemos?`
        : `Hola ${cliente}, le saluda ${ASESOR.nombreCorto} de Hyundai Coatzacoalcos. Dando seguimiento a la cotización de su ${vehiculo} (${piezasTxt || "trabajos adicionales"}), ¿le gustaría que agendemos fecha o revisemos opciones para realizarlo?`;

    return `https://wa.me/52${tel10}?text=${encodeURIComponent(msg)}`;
}

function evaluarEstadoUrgenciaVP(cita, ahora, hoyIso) {
    const seg = cita.seguimiento_vp || null;
    const diasEntrega = cita.timestampEntrega ? Math.max(0, Math.floor((ahora - cita.timestampEntrega) / 86400000)) : 0;
    const diasSinMov = seg?.ultimoContactoTs ? Math.max(0, Math.floor((ahora - seg.ultimoContactoTs) / 86400000)) : diasEntrega;
    const sinContacto = !seg || !seg.estatus;
    const esAbierta = sinContacto || seg.estatus === "En seguimiento";
    const prox = seg?.proximaFecha || "";
    const proxVencida = Boolean(esAbierta && prox && prox < hoyIso);
    const proxHoy = Boolean(esAbierta && prox && prox === hoyIso);
    const rezagoSinContacto = sinContacto && diasEntrega >= 2;
    const estancadoSeg = !sinContacto && seg.estatus === "En seguimiento" && diasSinMov >= 3 && (!prox || prox <= hoyIso);
    const esUrgente = rezagoSinContacto || proxVencida || proxHoy || estancadoSeg;
    let prioridadOrden = 3;
    if (proxVencida || (sinContacto && diasEntrega >= 3)) prioridadOrden = 0;
    else if (proxHoy || rezagoSinContacto || estancadoSeg) prioridadOrden = 1;
    else if (esAbierta) prioridadOrden = 2;

    return { diasEntrega, diasSinMov, sinContacto, esAbierta, prox, proxVencida, proxHoy, estancadoSeg, esUrgente, prioridadOrden };
}

function contarContactosHoyAsesor(todas) {
    const hoyIso = obtenerHoyIsoLocal();
    let totalHoy = 0;
    (todas || []).forEach(c => {
        const bit = c?.seguimiento_vp?.bitacora;
        if (!bit) return;
        Object.values(bit).forEach(lg => {
            if (!lg?.ts) return;
            const d = new Date(lg.ts);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            if (iso === hoyIso) totalHoy++;
        });
    });
    return totalHoy;
}

function actualizarBadgeVpAsesor() {
    const badge = document.getElementById("badgeVpAsesor");
    if (!badge) return;
    const ahora = Date.now();
    const hoyIso = obtenerHoyIsoLocal();
    const hoy = new Date();
    const mesActual = `${String(hoy.getMonth() + 1).padStart(2, "0")}/${hoy.getFullYear()}`;
    let urgentes = 0;

    Object.values(datosHistorialCache || {}).forEach(c => {
        if (!c || !c.Fecha || !c.Asesor || !c.Asesor.toUpperCase().includes(ASESOR.id)) return;
        if (!Array.isArray(c.venta_perdida_array) || c.venta_perdida_array.length === 0) return;
        if (!c.Fecha.endsWith(mesActual)) return;
        if (evaluarEstadoUrgenciaVP(c, ahora, hoyIso).esUrgente) urgentes++;
    });

    badge.innerText = String(urgentes);
    badge.classList.toggle("oculto", urgentes === 0);
}

function renderizarVentasPerdidas() {
    const tbodyVentas = document.getElementById("tbody-perdidas");
    const selectMes = document.getElementById("vpMesSelect");
    const selectSem = document.getElementById("vpSemanaSelect");
    const metaBar = document.getElementById("vpMetaDiariaBar");
    const filtrosChips = document.getElementById("vpFiltrosChips");
    const kpisGrid = document.getElementById("vpKpisGrid");
    const chartsGrid = document.getElementById("vpChartsGrid");
    if (!tbodyVentas || !selectMes) return;
    tbodyVentas.innerHTML = "";

    const ahora = Date.now();
    const hoyIso = obtenerHoyIsoLocal();

    const todas = Object.entries(datosHistorialCache)
        .map(([key, c]) => ({ ...c, _idKey: key }))
        .filter(c => c && c.Fecha && c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.id) && Array.isArray(c.venta_perdida_array) && c.venta_perdida_array.length > 0)
        .sort((a, b) => (b.timestampEntrega || 0) - (a.timestampEntrega || 0));

    const hoyDate = new Date();
    const mesHoyStr = `${String(hoyDate.getMonth() + 1).padStart(2, "0")}/${hoyDate.getFullYear()}`;
    const mesesSet = new Set(todas.map(c => c.Fecha.split("/").slice(1).join("/")));
    mesesSet.add(mesHoyStr);
    const mesesOrdenados = [...mesesSet].sort((a, b) => {
        const [ma, ya] = a.split("/").map(Number);
        const [mb, yb] = b.split("/").map(Number);
        return (yb * 100 + mb) - (ya * 100 + ma);
    });

    if (!vpMesSeleccionado || !mesesSet.has(vpMesSeleccionado)) {
        vpMesSeleccionado = mesesOrdenados[0] || mesHoyStr;
    }

    selectMes.innerHTML = mesesOrdenados.map(m =>
        `<option value="${m}" ${vpMesSeleccionado === m ? "selected" : ""}>Mes ${m}</option>`
    ).join("");

    // Semanas del mes elegido
    const semanas = construirSemanasMesAsesor(vpMesSeleccionado);
    let semObj = semanas.find(s => s.key === vpSemanaSeleccionada) || null;
    if (!semObj && semanas.length > 0) {
        if (vpMesSeleccionado === mesHoyStr) {
            semObj = semanas.find(s => hoyDate.getDate() >= s.diaIni && hoyDate.getDate() <= s.diaFin) || semanas[semanas.length - 1];
        } else {
            semObj = semanas[semanas.length - 1];
        }
        vpSemanaSeleccionada = semObj.key;
    }
    if (selectSem) {
        selectSem.classList.toggle("oculto", vpModoPeriodoAsesor !== "semana");
        selectSem.innerHTML = semanas.map(s =>
            `<option value="${s.key}" ${s.key === vpSemanaSeleccionada ? "selected" : ""}>${s.label}</option>`
        ).join("");
    }
    document.getElementById("vpBtnPeriodoMes")?.classList.toggle("btn-oscuro", vpModoPeriodoAsesor === "mes");
    document.getElementById("vpBtnPeriodoSem")?.classList.toggle("btn-oscuro", vpModoPeriodoAsesor === "semana");

    const cumplePeriodo = (fechaStr) => {
        if (!fechaStr || !fechaStr.endsWith(vpMesSeleccionado)) return false;
        if (vpModoPeriodoAsesor !== "semana" || !semObj) return true;
        const dia = parseInt(String(fechaStr).split("/")[0], 10);
        return !isNaN(dia) && dia >= semObj.diaIni && dia <= semObj.diaFin;
    };

    const filtradasPeriodo = todas.filter(c => cumplePeriodo(c.Fecha));
    const recibidosPeriodo = Object.values(datosCitasCache).filter(c =>
        c && c.Fecha && c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.id) &&
        String(c.asistio || "").toLowerCase().trim().startsWith("s") &&
        cumplePeriodo(c.Fecha)
    );
    const totalRecibidos = recibidosPeriodo.length;
    const pctPerdidaVsRecibidos = totalRecibidos > 0 ? ((filtradasPeriodo.length / totalRecibidos) * 100).toFixed(1) : "0.0";

    // Métricas de periodo y urgencias
    const META_CONTACTOS_DIA = 3;
    const contactosHoy = contarContactosHoyAsesor(todas);
    let totalPiezas = 0, porFaltaRefaccion = 0, recuperadas = 0, contactadas = 0;
    let cntUrgentes = 0, cntSinContacto = 0, cntEnSeg = 0, cntSinStock = 0, cntPerdidas = 0, cntCompromisosHoy = 0;
    const conteoPiezas = {}, conteoMotivos = {}, conteoModelos = {}, conteoSinStock = {};

    const enriquecidas = filtradasPeriodo.map(cita => {
        const urg = evaluarEstadoUrgenciaVP(cita, ahora, hoyIso);
        const modelo = normalizarModeloVP(cita.Vehiculo);
        conteoModelos[modelo] = (conteoModelos[modelo] || 0) + 1;

        const seg = cita.seguimiento_vp;
        if (seg && seg.estatus) {
            contactadas++;
            if (seg.estatus === "Recuperada") recuperadas++;
            else if (seg.estatus === "En seguimiento") cntEnSeg++;
            else if (seg.estatus === "Perdida definitiva") cntPerdidas++;
        } else {
            cntSinContacto++;
        }
        if (urg.esUrgente) cntUrgentes++;
        if (urg.proxHoy || urg.proxVencida) cntCompromisosHoy++;

        let ordenTieneSinStock = false;
        cita.venta_perdida_array.forEach(r => {
            totalPiezas++;
            const motivoStd = normalizarMotivoVP(r.motivo);
            const piezaStd = normalizarPiezaVP(r.pieza, r.categoria);
            conteoMotivos[motivoStd] = (conteoMotivos[motivoStd] || 0) + 1;
            conteoPiezas[piezaStd] = (conteoPiezas[piezaStd] || 0) + 1;
            if (motivoStd === "Sin existencia en Refacciones") {
                porFaltaRefaccion++;
                ordenTieneSinStock = true;
                conteoSinStock[piezaStd] = (conteoSinStock[piezaStd] || 0) + 1;
            }
        });
        if (ordenTieneSinStock) cntSinStock++;

        return { ...cita, _urg: urg, _tieneSinStock: ordenTieneSinStock, _modelo: modelo };
    });

    const pctRef = totalPiezas > 0 ? Math.round((porFaltaRefaccion / totalPiezas) * 100) : 0;
    const pctRecup = filtradasPeriodo.length > 0 ? Math.round((recuperadas / filtradasPeriodo.length) * 100) : 0;
    const topPieza = Object.entries(conteoPiezas).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";
    const topModelo = Object.entries(conteoModelos).sort((a, b) => b[1] - a[1])[0]?.[0] || "—";

    // Barra de Meta Diaria de Seguimiento del Asesor
    if (metaBar) {
        const abiertas = cntSinContacto + cntEnSeg;
        const metaCumplida = contactosHoy >= META_CONTACTOS_DIA || (abiertas === 0 && cntUrgentes === 0);
        const clsMeta = metaCumplida ? "ok" : (contactosHoy > 0 ? "warn" : "err");
        const clsUrg = cntUrgentes === 0 ? "ok" : (cntUrgentes >= 2 ? "err" : "warn");
        const clsComp = cntCompromisosHoy === 0 ? "ok" : "warn";
        metaBar.innerHTML = `
            <div class="vp-meta-chips">
                <span class="vp-meta-chip ${clsMeta}">Meta diaria contactos: <strong>${contactosHoy} / ${META_CONTACTOS_DIA} hoy</strong></span>
                <span class="vp-meta-chip ${clsUrg}">Urgentes / Vencidos: <strong>${cntUrgentes}</strong></span>
                <span class="vp-meta-chip ${clsComp}">Compromisos hoy/atrasados: <strong>${cntCompromisosHoy}</strong></span>
                <span class="vp-meta-chip">Abiertas: <strong>${abiertas}</strong></span>
            </div>
            <span style="font-size:0.72rem; color:var(--texto-secundario);">
                ${metaCumplida ? "✔ Al día con seguimiento" : "Registra tus contactos de hoy para mantener tu disciplina"}
            </span>
        `;
    }

    // Chips de filtro rápido
    if (filtrosChips) {
        const defs = [
            { id: "TODOS", lbl: "Todos", cnt: enriquecidas.length },
            { id: "URGENTES", lbl: "🔥 Urgentes / Hoy", cnt: cntUrgentes, extra: cntUrgentes > 0 ? "urgente" : "" },
            { id: "SIN_CONTACTO", lbl: "Sin contacto", cnt: cntSinContacto },
            { id: "EN_SEGUIMIENTO", lbl: "En seguimiento", cnt: cntEnSeg },
            { id: "SIN_STOCK", lbl: "Sin stock Refacc.", cnt: cntSinStock },
            { id: "RECUPERADA", lbl: "Recuperadas", cnt: recuperadas },
            { id: "PERDIDA", lbl: "Perdidas", cnt: cntPerdidas }
        ];
        filtrosChips.innerHTML = defs.map(d =>
            `<button type="button" class="vp-chip-filtro ${d.extra || ""} ${vpFiltroEstado === d.id ? "activo" : ""}" data-vp-est="${d.id}">${d.lbl} <span>${d.cnt}</span></button>`
        ).join("");
    }

    kpisGrid.innerHTML = `
        <div class="vp-kpi-card">
            <div class="vp-kpi-label">Autos Recibidos</div>
            <div class="vp-kpi-val" style="color:var(--color-ok);">${totalRecibidos}</div>
            <div class="vp-kpi-sub">Con VP: <strong>${filtradasPeriodo.length} (${pctPerdidaVsRecibidos}%)</strong></div>
        </div>
        <div class="vp-kpi-card">
            <div class="vp-kpi-label">Tasa de Recuperación</div>
            <div class="vp-kpi-val" style="color:var(--color-ok);">${pctRecup}%</div>
            <div class="vp-kpi-sub">${recuperadas} recup. · ${contactadas}/${filtradasPeriodo.length} contactadas</div>
        </div>
        <div class="vp-kpi-card">
            <div class="vp-kpi-label">Falta en Refacciones</div>
            <div class="vp-kpi-val" style="color:var(--color-error);">${pctRef}%</div>
            <div class="vp-kpi-sub">${porFaltaRefaccion} de ${totalPiezas} piezas</div>
        </div>
        <div class="vp-kpi-card">
            <div class="vp-kpi-label">Pieza más perdida</div>
            <div class="vp-kpi-val" style="font-size:1.02rem;">${escaparHtmlAsesor(topPieza)}</div>
            <div class="vp-kpi-sub">Modelo top: ${escaparHtmlAsesor(topModelo)}</div>
        </div>
    `;

    chartsGrid.innerHTML = `
        <div class="vp-chart-box">
            <div class="vp-chart-title">Top Piezas Rechazadas</div>
            ${renderBarrasHTML(conteoPiezas, totalPiezas)}
        </div>
        <div class="vp-chart-box">
            <div class="vp-chart-title">Motivos de Rechazo</div>
            ${renderBarrasHTML(conteoMotivos, totalPiezas)}
        </div>
        <div class="vp-chart-box">
            <div class="vp-chart-title">Modelos con Más Rechazos</div>
            ${renderBarrasHTML(conteoModelos, filtradasPeriodo.length)}
        </div>
        <div class="vp-chart-box">
            <div class="vp-chart-title">Faltantes en Refacciones (Sin Stock)</div>
            ${renderBarrasHTML(conteoSinStock, porFaltaRefaccion, true)}
        </div>
    `;

    // Aplicar filtro de estado y búsqueda + ordenar urgentes primero
    const q = vpBuscarTexto.trim().toUpperCase();
    const visibles = enriquecidas
        .filter(c => {
            const est = c.seguimiento_vp?.estatus || "";
            if (vpFiltroEstado === "URGENTES" && !c._urg.esUrgente) return false;
            if (vpFiltroEstado === "SIN_CONTACTO" && est) return false;
            if (vpFiltroEstado === "EN_SEGUIMIENTO" && est !== "En seguimiento") return false;
            if (vpFiltroEstado === "SIN_STOCK" && !c._tieneSinStock) return false;
            if (vpFiltroEstado === "RECUPERADA" && est !== "Recuperada") return false;
            if (vpFiltroEstado === "PERDIDA" && est !== "Perdida definitiva") return false;
            if (q) {
                const piezasTxt = c.venta_perdida_array.map(r => `${r.pieza || ""} ${r.numeroParte || ""} ${r.motivo || ""}`).join(" ");
                const blob = `${c.Folio || ""} ${c.Cliente || ""} ${c.Vehiculo || ""} ${c.Placas || ""} ${c.Telefono || ""} ${piezasTxt}`.toUpperCase();
                if (!blob.includes(q)) return false;
            }
            return true;
        })
        .sort((a, b) => (a._urg.prioridadOrden - b._urg.prioridadOrden) || ((b.timestampEntrega || 0) - (a.timestampEntrega || 0)));

    if (visibles.length === 0) {
        tbodyVentas.innerHTML = `<tr><td colspan="8" style="text-align:center; color:var(--texto-secundario); padding:20px;">Sin ventas perdidas para este filtro.</td></tr>`;
        return;
    }

    tbodyVentas.innerHTML = visibles.map(cita => {
        const btnCotiza = renderBotonRefacciones(cita.VIN, cita.Fecha, "historial");
        const htmlRechazos = cita.venta_perdida_array.map(r => {
            const npTag = r.numeroParte ? `<code style="font-size:0.7rem; background:var(--fondo-suave); padding:1px 4px; border-radius:4px; margin-right:3px;">${escaparHtmlAsesor(r.numeroParte)}</code>` : "";
            return `• ${npTag}<strong style="color:#b83227;">${escaparHtmlAsesor(r.pieza || r.categoria)}</strong> <em>(${escaparHtmlAsesor(r.motivo)})</em>`;
        }).join("<br>");

        const seg = cita.seguimiento_vp || null;
        const u = cita._urg;
        const intentos = seg?.bitacora ? Object.keys(seg.bitacora).length : 0;

        let badgeSeg = "";
        if (!seg || !seg.estatus) {
            const colorDias = u.diasEntrega >= 3 ? "var(--color-error)" : (u.diasEntrega >= 2 ? "#b7791f" : "var(--texto-secundario)");
            badgeSeg = `<span style="color:${colorDias}; font-weight:700;">Sin contacto</span><br><span style="font-size:0.72rem; color:${colorDias};">Lleva ${u.diasEntrega} día(s)</span>`;
        } else {
            const colorEst = seg.estatus === "Recuperada" ? "var(--color-ok)" : (seg.estatus === "Perdida definitiva" ? "var(--color-error)" : "#1d4ed8");
            const extraOrden = seg.ordenFactura ? `<div style="font-size:0.71rem; color:var(--color-ok); font-weight:700;">Ord: ${escaparHtmlAsesor(seg.ordenFactura)}</div>` : "";
            let proxHtml = "";
            if (seg.estatus === "En seguimiento" && u.prox) {
                const lblProx = u.proxVencida ? `⚠ Vencido (${formatearIsoADmy(u.prox)})` : (u.proxHoy ? "🔔 Llamar HOY" : `Próx: ${formatearIsoADmy(u.prox)}`);
                const colProx = u.proxVencida ? "var(--color-error)" : (u.proxHoy ? "#b7791f" : "var(--texto-secundario)");
                proxHtml = `<div style="font-size:0.71rem; font-weight:700; color:${colProx};">${lblProx}</div>`;
            } else if (seg.estatus === "En seguimiento" && u.estancadoSeg) {
                proxHtml = `<div style="font-size:0.71rem; font-weight:700; color:var(--color-error);">⚠ ${u.diasSinMov}d sin movimiento</div>`;
            } else if (seg.estatus === "Perdida definitiva" && seg.motivoCierre) {
                proxHtml = `<div style="font-size:0.7rem; color:var(--texto-secundario);">${escaparHtmlAsesor(seg.motivoCierre)}</div>`;
            }
            const canalTxt = seg.canal ? ` · ${escaparHtmlAsesor(seg.canal)}` : "";
            badgeSeg = `<strong style="color:${colorEst};">${escaparHtmlAsesor(seg.estatus)}</strong>${extraOrden}${proxHtml}<span style="font-size:0.7rem; color:var(--texto-secundario);">${intentos} contacto(s)${canalTxt}</span>`;
        }

        const urlWa = construirUrlWhatsAppVP(cita);
        const telMostrar = obtenerTelefonoLimpioVP(cita);
        const rowCls = u.prioridadOrden === 0 ? "vp-row-urgente" : (u.prioridadOrden === 1 ? "vp-row-hoy" : "");

        return `
            <tr class="${rowCls}">
                <td style="text-align:center;">${btnCotiza}</td>
                <td><strong>${fechaCorta(cita.Fecha)}</strong></td>
                <td><strong>${escaparHtmlAsesor(cita.Folio)}</strong></td>
                <td><strong>${escaparHtmlAsesor(cita.Cliente || "")}</strong>${telMostrar ? `<div style="font-size:0.71rem; color:var(--texto-secundario);">📞 ${telMostrar}</div>` : ""}</td>
                <td>${escaparHtmlAsesor(cita.Vehiculo || "")}<div style="font-size:0.71rem; font-weight:700; color:var(--texto-secundario);">${escaparHtmlAsesor(cita.Placas || "S/P")}</div></td>
                <td style="text-align:left; font-size:0.78rem; line-height:1.4;">${htmlRechazos}</td>
                <td>${badgeSeg}</td>
                <td>
                    <div class="vp-acciones-celda">
                        ${urlWa ? `<a href="${urlWa}" target="_blank" rel="noopener" class="vp-btn-wa" title="Enviar seguimiento por WhatsApp">💬 WA</a>` : ""}
                        <button type="button" class="btn-pildora btn-seg-vp" data-key="${escaparHtmlAsesor(cita._idKey)}" style="padding:5px 10px; font-size:0.73rem;">Seguimiento</button>
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    if (typeof window.verificarVinsFaltantes === "function") {
        window.verificarVinsFaltantes(visibles.map(c => c.VIN).filter(Boolean));
    }

    document.querySelectorAll(".btn-seg-vp").forEach(btn => {
        btn.addEventListener("click", (e) => abrirModalSeguimientoVP(e.currentTarget.dataset.key));
    });
}
// #endregion

// #region 7.4 APARTADO DE OBJETIVOS, COMISIONES Y EFICIENCIA DEL ASESOR
const fmtMxnAsesor = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });

function buscarClaveAsesor(objMapa) {
    if (!objMapa) return null;
    const idBuscado = String(ASESOR.id || "").toUpperCase();
    return Object.keys(objMapa).find(k => k.toUpperCase().includes(idBuscado)) || null;
}

function esConceptoAceiteSintetico(texto = "") {
    const t = String(texto).toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return t.includes("5W30") || t.includes("5W-30") || t.includes("SINTETICO");
}

function renderizarObjetivosAsesor() {
    const cont = document.getElementById("vista-objetivo");
    if (!cont) return;

    const { caratula, kpi_config, kpi_data, kpi_lineas_data, servicios_data, historial_auditorias } = datosComisionesCache;
    const claveAsesor = buscarClaveAsesor(caratula) || buscarClaveAsesor(kpi_data) || buscarClaveAsesor(servicios_data);

    if (!claveAsesor) {
        cont.innerHTML = `
            <h3 style="margin-top:0;">Objetivo Mensual · ${ASESOR.nombreCorto}</h3>
            <p style="color:var(--texto-secundario); margin-bottom:0;">Aún no hay datos sincronizados para ${ASESOR.nombreCorto} en este mes.</p>
        `;
        return;
    }

    const misCaratula = caratula[claveAsesor] || {};
    const misKpis = kpi_data[claveAsesor] || {};
    const misLineas = kpi_lineas_data[claveAsesor] || {};
    const misServicios = servicios_data[claveAsesor] || {};
    const miHistorial = historial_auditorias[claveAsesor] || {};

    // Reparto de meta agencia: 60% Jared (mayor experiencia) / 40% Eugenia
    const porcentajeMeta = String(ASESOR.id || "").toUpperCase() === "JARED" ? 0.60 : 0.40;
    const etiquetaPorcentaje = Math.round(porcentajeMeta * 100) + "%";

    // 1. Ventas, Objetivo y Faltante
    const objetivo = parseFloat(misCaratula.objetivo) || 0;
    const venta = parseFloat(misCaratula.venta) || 0;
    const faltante = Math.max(0, objetivo - venta);
    const alcance = objetivo > 0 ? (venta / objetivo) * 100 : 0;
    const comisionSabana = parseFloat(misCaratula.comision) || 0;

    // 2. Bonos Wurth, Kits y Aceite Sintético
    let bonoWurth = 0;
    let totalKits = 0;
    let aceiteSintQty = 0;
    let aceiteSintLineas = 0;

    for (const [concepto, cantRaw] of Object.entries(misKpis)) {
        const cant = parseFloat(cantRaw) || 0;
        const cUpper = String(concepto).trim().toUpperCase();
        if (cUpper.startsWith("KIT")) {
            totalKits += cant;
            bonoWurth += cUpper === "KIT ESTETICA EXTERIOR" ? (cant * 25) : (cant * 50);
        }
        if (esConceptoAceiteSintetico(cUpper)) {
            aceiteSintQty += cant;
        }
    }

    for (const [concepto, lineasRaw] of Object.entries(misLineas)) {
        if (esConceptoAceiteSintetico(concepto)) {
            aceiteSintLineas += parseInt(lineasRaw, 10) || 0;
        }
    }

    const comisionTotal = comisionSabana + bonoWurth;

    // 3. Servicios y Eficiencia
    const categoriasServ = ["10", "20", "30", "40", "50", "60", "70", "80", "90", "100 o más"];
    const totalServicios = categoriasServ.reduce((acc, cat) => acc + (parseInt(misServicios[cat], 10) || 0), 0);

    const pctWurth = totalServicios > 0 ? (totalKits / totalServicios) * 100 : 0;
    const promAceite = totalServicios > 0 ? (aceiteSintQty / totalServicios) : 0;
    const pctPaqueteOro = totalServicios > 0 ? (aceiteSintLineas / totalServicios) * 100 : 0;

    // 4. Filas de KPIs Refacciones (une kpi_config + misKpis para que no falte el aceite sintético)
    const todosLosConceptos = Array.from(new Set([...Object.keys(kpi_config || {}), ...Object.keys(misKpis || {})]));

    const filasKpis = todosLosConceptos.length > 0
        ? todosLosConceptos.map((concepto) => {
            const metaAgencia = parseFloat(kpi_config[concepto]) || 0;
            const miMeta = metaAgencia > 0 ? Math.round(metaAgencia * porcentajeMeta) : 0;
            const cant = parseFloat(misKpis[concepto]) || 0;
            const faltanteItem = Math.max(0, miMeta - cant);
            const cUpper = String(concepto).trim().toUpperCase();

            let bonoItem = 0;
            if (cUpper.startsWith("KIT")) {
                bonoItem = cUpper === "KIT ESTETICA EXTERIOR" ? (cant * 25) : (cant * 50);
            }

            const esAceite = esConceptoAceiteSintetico(cUpper);
            const colorFalt = miMeta === 0 ? "var(--texto-secundario)" : (faltanteItem === 0 ? "var(--color-ok)" : "var(--color-error)");
            const textoFalt = miMeta === 0 ? "—" : (faltanteItem === 0 ? "✓ Cumplida" : faltanteItem);

            return `
                <tr ${esAceite ? 'style="background:#fff9eb;"' : ""}>
                    <td style="text-align:left; font-weight:600;">${concepto}${esAceite ? ' <span style="font-size:0.7rem; color:#b7791f;">(Sintético)</span>' : ""}</td>
                    <td><strong>${cant}</strong></td>
                    <td style="font-weight:600;">${miMeta > 0 ? miMeta : "—"}</td>
                    <td style="color:${colorFalt}; font-weight:700;">${textoFalt}</td>
                    <td style="color:var(--color-ok); font-weight:600;">${bonoItem > 0 ? fmtMxnAsesor.format(bonoItem) : "—"}</td>
                </tr>
            `;
        }).join("")
        : `<tr><td colspan="5" style="text-align:center; color:var(--texto-secundario); padding:14px;">Sin KPIs configurados.</td></tr>`;

    // 5. Filas de Servicios
    const filasServ = categoriasServ.map(cat => {
        const cant = parseInt(misServicios[cat], 10) || 0;
        return `<tr><td style="text-align:left; font-weight:600;">Servicio ${cat}k</td><td><strong>${cant}</strong></td></tr>`;
    }).join("");

    const colorAlc = alcance >= 100 ? "var(--color-ok)" : (alcance >= 75 ? "#b7791f" : "var(--color-error)");
    const anchoBarra = Math.min(100, Math.round(alcance));

    cont.innerHTML = `
        <div class="vp-dashboard">
            <div class="vp-topbar">
                <div>
                    <strong style="font-size:0.95rem;">Mi Avance Mensual · ${ASESOR.nombreCorto}</strong>
                    <div style="font-size:0.74rem; color:var(--texto-secundario);">
                        Última actualización: ${miHistorial.fecha || "En vivo"} · Participación en meta agencia: <strong>${etiquetaPorcentaje}</strong>
                    </div>
                </div>
                <span style="font-size:0.82rem; font-weight:700; color:${colorAlc};">Alcance: ${alcance.toFixed(1)}%</span>
            </div>

            <div class="vp-kpis-grid">
                <div class="vp-kpi-card">
                    <div class="vp-kpi-label">Venta Acumulada</div>
                    <div class="vp-kpi-val">${fmtMxnAsesor.format(venta)}</div>
                    <div class="vp-kpi-sub">Meta: <strong>${fmtMxnAsesor.format(objetivo)}</strong></div>
                    <div class="vp-bar-track" style="margin-top:8px;">
                        <div class="vp-bar-fill" style="width:${anchoBarra}%; background:${colorAlc};"></div>
                    </div>
                </div>

                <div class="vp-kpi-card">
                    <div class="vp-kpi-label">Faltante para Meta</div>
                    <div class="vp-kpi-val" style="color:${faltante === 0 ? "var(--color-ok)" : "var(--color-error)"};">${fmtMxnAsesor.format(faltante)}</div>
                    <div class="vp-kpi-sub">${faltante === 0 ? "¡Meta superada!" : "Por cubrir este mes"}</div>
                </div>

                <div class="vp-kpi-card">
                    <div class="vp-kpi-label">Comisión Total Estimada</div>
                    <div class="vp-kpi-val" style="color:var(--color-ok);">${fmtMxnAsesor.format(comisionTotal)}</div>
                    <div class="vp-kpi-sub">Sábana: <strong>${fmtMxnAsesor.format(comisionSabana)}</strong> · Wurth: <strong>${fmtMxnAsesor.format(bonoWurth)}</strong></div>
                </div>

                <div class="vp-kpi-card">
                    <div class="vp-kpi-label">Aceite Sintético (5W30)</div>
                    <div class="vp-kpi-val" style="color:#b7791f;">${aceiteSintQty} <span style="font-size:0.82rem; font-weight:600; color:var(--texto-secundario);">uds/L</span></div>
                    <div class="vp-kpi-sub">Órdenes: <strong>${aceiteSintLineas}</strong> · Paquete Oro: <strong>${pctPaqueteOro.toFixed(0)}%</strong></div>
                </div>

                <div class="vp-kpi-card">
                    <div class="vp-kpi-label">Eficiencia Wurth</div>
                    <div class="vp-kpi-val">${pctWurth.toFixed(0)}%</div>
                    <div class="vp-kpi-sub">Kits: <strong>${totalKits}</strong> · Prom. 5W30: <strong>${promAceite.toFixed(2)}</strong>/ord</div>
                </div>
            </div>

            <div class="vp-charts-grid">
                <div class="vp-chart-box">
                    <div class="vp-chart-title">Mis Kits y Refacciones (Mi Meta: ${etiquetaPorcentaje} de Agencia)</div>
                    <div class="tabla-scroll">
                        <table>
                            <thead>
                                <tr>
                                    <th style="text-align:left;">Concepto</th>
                                    <th>Mis Ventas</th>
                                    <th>Mi Meta (${etiquetaPorcentaje})</th>
                                    <th>Faltante</th>
                                    <th>Bono Wurth</th>
                                </tr>
                            </thead>
                            <tbody>${filasKpis}</tbody>
                        </table>
                    </div>
                </div>

                <div class="vp-chart-box">
                    <div class="vp-chart-title">Servicios de Mantenimiento (${totalServicios} totales · ${aceiteSintLineas} con Sintético)</div>
                    <div class="tabla-scroll">
                        <table>
                            <thead><tr><th style="text-align:left;">Kilometraje</th><th>Cantidad</th></tr></thead>
                            <tbody>
                                ${filasServ}
                                <tr style="background:var(--fondo-suave); font-weight:700;">
                                    <td style="text-align:left;">TOTAL SERVICIOS</td>
                                    <td>${totalServicios}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Enviar resumen en vivo a Lepa
    actualizarObjetivosLepa({
        objetivo,
        venta,
        faltante,
        alcance,
        comisionSabana,
        bonoWurth,
        comisionTotal,
        totalKits,
        totalServicios,
        pctWurth,
        pctPaqueteOro,
        aceiteSintQty,
        aceiteSintLineas,
        fechaAct: miHistorial.fecha || "Reciente"
    });
}
// #endregion

// #region 7.5 GRÁFICAS DEL ASESOR (PRESUPUESTOS, CITAS EFECTIVAS Y NO SHOW DIARIOS)
async function renderizarGraficasAsesor() {
    const canvasPre = document.getElementById("chartAsesorPresupuestos");
    const canvasEf = document.getElementById("chartAsesorEfectivas");
    const canvasNs = document.getElementById("chartAsesorNoShow");
    const selectMes = document.getElementById("grafMesSelect");
    if (!canvasPre || !canvasEf || !canvasNs || !selectMes) return;
    if (typeof Chart === "undefined") {
        try { await cargarChartJs(); } catch { return; }
    }

    if (!selectMes.dataset.bound) {
        selectMes.dataset.bound = "1";
        selectMes.addEventListener("change", (e) => {
            grafMesSeleccionado = e.target.value;
            renderizarGraficasAsesor();
        });
    }

    const misCitas = Object.values(datosCitasCache).filter(c =>
        c && c.Fecha && c.Asesor && c.Asesor.toUpperCase().includes(ASESOR.id)
    );

    const mesesSet = new Set(
        misCitas.map(c => {
            const p = String(c.Fecha).split("/");
            return p.length === 3 ? `${p[1].trim().padStart(2, "0")}/${p[2].trim()}` : "";
        }).filter(Boolean)
    );

    const mesesOrdenados = [...mesesSet].sort((a, b) => {
        const [ma, ya] = a.split("/").map(Number);
        const [mb, yb] = b.split("/").map(Number);
        return (yb * 100 + mb) - (ya * 100 + ma);
    });

    if (!grafMesSeleccionado && mesesOrdenados.length > 0) {
        grafMesSeleccionado = mesesOrdenados[0];
    }

    selectMes.innerHTML = mesesOrdenados.length > 0
        ? mesesOrdenados.map(m => `<option value="${m}" ${grafMesSeleccionado === m ? "selected" : ""}>Mes ${m}</option>`).join("")
        : `<option value="">Sin registros</option>`;

    // Consultar cotizaciones de Refacciones en caché para cruzar por VIN
    const cotizacionesRef = typeof window.obtenerCotizacionesRefacciones === "function"
        ? await window.obtenerCotizacionesRefacciones()
        : [];
    const vinsConPresupuesto = new Set(
        cotizacionesRef.map(q => String(q.vin || "").trim().toUpperCase()).filter(v => v && v !== "S/V")
    );

    const efectivasPorDia = {};
    const noShowPorDia = {};
    const presupuestosPorDia = {};
    const vpPorDia = {};
    const diasActivos = new Set();

    misCitas.forEach(c => {
        const p = String(c.Fecha).split("/");
        if (p.length !== 3) return;
        const d = p[0].trim().padStart(2, "0");
        const mY = `${p[1].trim().padStart(2, "0")}/${p[2].trim()}`;
        if (grafMesSeleccionado && mY !== grafMesSeleccionado) return;

        diasActivos.add(d);
        const asis = String(c.asistio || "").toLowerCase().trim();
        if (asis === "sí" || asis === "si") {
            efectivasPorDia[d] = (efectivasPorDia[d] || 0) + 1;
        } else if (asis === "no") {
            noShowPorDia[d] = (noShowPorDia[d] || 0) + 1;
        }

        const vinLimpio = String(c.VIN || "").trim().toUpperCase();
        if (vinLimpio && vinLimpio !== "S/V" && vinsConPresupuesto.has(vinLimpio)) {
            presupuestosPorDia[d] = (presupuestosPorDia[d] || 0) + 1;
        }
    });

    // Contar Ventas Perdidas registradas por día
    Object.values(datosHistorialCache).forEach(c => {
        if (!c || !c.Fecha || !c.Asesor || !c.Asesor.toUpperCase().includes(ASESOR.id)) return;
        if (!Array.isArray(c.venta_perdida_array) || c.venta_perdida_array.length === 0) return;
        const p = String(c.Fecha).split("/");
        if (p.length !== 3) return;
        const d = p[0].trim().padStart(2, "0");
        const mY = `${p[1].trim().padStart(2, "0")}/${p[2].trim()}`;
        if (grafMesSeleccionado && mY !== grafMesSeleccionado) return;

        diasActivos.add(d);
        vpPorDia[d] = (vpPorDia[d] || 0) + 1;
    });

    const diasOrd = [...diasActivos].sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    const hayDatos = diasOrd.length > 0;
    const labels = hayDatos ? diasOrd.map(d => `Día ${parseInt(d, 10)}`) : ["Sin citas"];
    const dataPresup = hayDatos ? diasOrd.map(d => presupuestosPorDia[d] || 0) : [0];
    const dataVP = hayDatos ? diasOrd.map(d => vpPorDia[d] || 0) : [0];
    const dataEf = hayDatos ? diasOrd.map(d => efectivasPorDia[d] || 0) : [0];
    const dataNs = hayDatos ? diasOrd.map(d => noShowPorDia[d] || 0) : [0];

    const sumPresup = dataPresup.reduce((a, b) => a + b, 0);
    const sumVP = dataVP.reduce((a, b) => a + b, 0);
    const sumEf = dataEf.reduce((a, b) => a + b, 0);
    const promEf = hayDatos ? (sumEf / dataEf.length) : 0;
    const sumNs = dataNs.reduce((a, b) => a + b, 0);
    const promNs = hayDatos ? (sumNs / dataNs.length) : 0;

    const pillPre = document.getElementById("graf-presup-pill");
    if (pillPre) pillPre.innerText = `Presupuestos Ref.: ${sumPresup} · Ventas Perdidas Reg.: ${sumVP}`;

    const pillEf = document.getElementById("graf-efectivas-pill");
    if (pillEf) pillEf.innerText = `Total mes: ${sumEf} · Promedio: ${promEf.toFixed(1)} / día`;

    const pillNs = document.getElementById("graf-noshow-pill");
    if (pillNs) {
        pillNs.innerText = `Total mes: ${sumNs} · Promedio: ${promNs.toFixed(1)} / día`;
        pillNs.style.color = sumNs > 0 ? "var(--color-error)" : "var(--color-ok)";
    }

    const crearPluginEtiquetas = (coloresPorDataset) => ({
        id: "etiquetasPuntosAsesor",
        afterDatasetsDraw(chart) {
            if (!hayDatos) return;
            const { ctx } = chart;
            ctx.save();
            ctx.font = "700 11px 'DM Sans', sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "bottom";

            chart.data.datasets.forEach((ds, dsIdx) => {
                const meta = chart.getDatasetMeta(dsIdx);
                if (meta.hidden) return;
                ctx.fillStyle = Array.isArray(coloresPorDataset) ? coloresPorDataset[dsIdx] : coloresPorDataset;
                meta.data.forEach((punto, i) => {
                    const val = ds.data[i];
                    if (val === undefined || val === null) return;
                    ctx.fillText(String(val), punto.x, punto.y - 6);
                });
            });
            ctx.restore();
        }
    });

    const pluginPromedioEf = {
        id: "lineaPromedioEfectivas",
        afterDatasetsDraw(chart) {
            if (!hayDatos) return;
            const { ctx, chartArea: { left, right }, scales: { y } } = chart;
            const yPos = y.getPixelForValue(promEf);
            ctx.save();
            ctx.beginPath();
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = "#256d47";
            ctx.moveTo(left, yPos);
            ctx.lineTo(right, yPos);
            ctx.stroke();

            ctx.fillStyle = "#256d47";
            ctx.font = "700 11px 'DM Sans', sans-serif";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(`X̄ = ${promEf.toFixed(1)}`, right + 8, yPos);
            ctx.restore();
        }
    };

    // 1. Gráfica Presupuestos vs. Ventas Perdidas
    if (chartAsesorPresupuestos) chartAsesorPresupuestos.destroy();
    chartAsesorPresupuestos = new Chart(canvasPre.getContext("2d"), {
        type: "bar",
        data: {
            labels,
            datasets: [
                {
                    label: "Presupuestos (Refacciones)",
                    data: dataPresup,
                    backgroundColor: "rgba(24, 24, 24, 0.78)",
                    borderRadius: 6,
                    maxBarThickness: 22
                },
                {
                    label: "Ventas Perdidas Registradas",
                    data: dataVP,
                    backgroundColor: "rgba(184, 50, 39, 0.82)",
                    borderRadius: 6,
                    maxBarThickness: 22
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 75, top: 20 } },
            plugins: {
                legend: { position: "top", align: "end", labels: { boxWidth: 10, usePointStyle: true, pointStyle: "circle", font: { size: 11 } } },
                tooltip: { backgroundColor: "#181818", padding: 10, cornerRadius: 8 }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: "#5c5950", font: { size: 11, weight: "600" } } },
                y: {
                    beginAtZero: true,
                    suggestedMax: Math.max(...dataPresup, ...dataVP, 4) + 2,
                    grid: { color: "#ece8dc" },
                    ticks: { stepSize: 1, precision: 0, color: "#5c5950", font: { size: 11 } }
                }
            }
        },
        plugins: [crearPluginEtiquetas(["#181818", "#b83227"])]
    });

    // 2. Gráfica Citas Efectivas Diarias
    if (chartAsesorEfectivas) chartAsesorEfectivas.destroy();
    chartAsesorEfectivas = new Chart(canvasEf.getContext("2d"), {
        type: "line",
        data: {
            labels,
            datasets: [{
                label: "Citas Efectivas",
                data: dataEf,
                borderColor: "#1d4ed8",
                backgroundColor: "#1d4ed8",
                borderWidth: 2,
                tension: 0,
                pointBackgroundColor: "#1d4ed8",
                pointBorderColor: "#ffffff",
                pointBorderWidth: 1.5,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 75, top: 22 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: "#181818",
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: { label: (ctx) => ` Citas efectivas: ${ctx.parsed.y || 0}` }
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: "#5c5950", font: { size: 11, weight: "600" } } },
                y: {
                    beginAtZero: true,
                    suggestedMax: Math.max(...dataEf, 6) + 2,
                    grid: { color: "#ece8dc" },
                    ticks: { stepSize: 1, precision: 0, color: "#5c5950", font: { size: 11 } }
                }
            }
        },
        plugins: [pluginPromedioEf, crearPluginEtiquetas("#181818")]
    });

    // 3. Gráfica No Show Diarios
    if (chartAsesorNoShow) chartAsesorNoShow.destroy();
    chartAsesorNoShow = new Chart(canvasNs.getContext("2d"), {
        type: "line",
        data: {
            labels,
            datasets: [{
                label: "No Show",
                data: dataNs,
                borderColor: "#b83227",
                backgroundColor: "rgba(184, 50, 39, 0.08)",
                fill: true,
                borderWidth: 2,
                tension: 0,
                pointBackgroundColor: "#b83227",
                pointBorderColor: "#ffffff",
                pointBorderWidth: 1.5,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { right: 75, top: 22 } },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: "#181818",
                    padding: 10,
                    cornerRadius: 8,
                    callbacks: { label: (ctx) => ` No Show: ${ctx.parsed.y || 0}` }
                }
            },
            scales: {
                x: { grid: { display: false }, ticks: { color: "#5c5950", font: { size: 11, weight: "600" } } },
                y: {
                    beginAtZero: true,
                    suggestedMax: Math.max(...dataNs, 3) + 1,
                    grid: { color: "#ece8dc" },
                    ticks: { stepSize: 1, precision: 0, color: "#5c5950", font: { size: 11 } }
                }
            }
        },
        plugins: [crearPluginEtiquetas("#b83227")]
    });
}
// #endregion

// #region 8. EVENTOS E INTERACCIONES

// #region 8.1 EVENTOS DE TABLA
document.getElementById("vpMesSelect").addEventListener("change", (e) => {
    vpMesSeleccionado = e.target.value;
    vpSemanaSeleccionada = "";
    renderizarVentasPerdidas();
});

document.getElementById("vpSemanaSelect")?.addEventListener("change", (e) => {
    vpSemanaSeleccionada = e.target.value;
    renderizarVentasPerdidas();
});

document.getElementById("vpBtnPeriodoMes")?.addEventListener("click", () => {
    vpModoPeriodoAsesor = "mes";
    renderizarVentasPerdidas();
});

document.getElementById("vpBtnPeriodoSem")?.addEventListener("click", () => {
    vpModoPeriodoAsesor = "semana";
    renderizarVentasPerdidas();
});

document.getElementById("vpFiltrosChips")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-vp-est]");
    if (!btn) return;
    vpFiltroEstado = btn.dataset.vpEst || "TODOS";
    renderizarVentasPerdidas();
});

document.getElementById("vpBuscarInput")?.addEventListener("input", (e) => {
    vpBuscarTexto = e.target.value || "";
    renderizarVentasPerdidas();
});

function asignarEventosTabla() {
    document.querySelectorAll(".inp-placas").forEach(el => {
        el.addEventListener("change", (e) => {
            update(ref(db, `citas_diarias/${e.currentTarget.dataset.folio}`), { Placas: e.currentTarget.value.toUpperCase() });
        });
    });

    document.querySelectorAll(".sel-tipo-servicio").forEach(el => {
        el.addEventListener("change", (e) => {
            update(ref(db, `citas_diarias/${e.currentTarget.dataset.folio}`), { tipo_servicio: e.currentTarget.value });
        });
    });

    document.querySelectorAll(".inp-comentario").forEach(el => {
        el.addEventListener("input", (e) => autoAjustarTextarea(e.currentTarget));
        el.addEventListener("change", (e) => {
            update(ref(db, `citas_diarias/${e.currentTarget.dataset.folio}`), { comentarios: e.currentTarget.value });
        });
    });

    document.querySelectorAll(".sel-asistencia").forEach(el => {
        el.addEventListener("change", (e) => {
            const target = e.currentTarget;
            const val = target.value;
            const folio = target.dataset.folio;
            const cliente = target.dataset.cliente || folio;

            if (val === "No") {
                noShowPendiente = { selectEl: target, folio, prevVal: target.dataset.prev || "" };
                document.getElementById("msgConfirmNoShow").innerHTML =
                    `¿Confirmas que <strong>${cliente}</strong> (Folio ${folio}) no asistió? Podrás regresarla hoy mismo desde tu apartado de No Show si llega tarde.`;
                document.getElementById("modalConfirmNoShow").style.display = "flex";
                return;
            }

            const actualizaciones = { asistio: val };
            if (val === "Sí") {
                actualizaciones.timeAsis = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                actualizaciones.fechaHoraNoShow = "";
            } else {
                actualizaciones.fechaHoraNoShow = "";
                actualizaciones.timeAsis = "";
            }
            update(ref(db, `citas_diarias/${folio}`), actualizaciones).then(() => asesorPoller.refreshNow({ force: true }));
        });
    });

    document.querySelectorAll(".sel-calif").forEach(el => {
        el.addEventListener("change", (e) => {
            const sel = e.currentTarget;
            const folio = sel.dataset.folio;
            const nuevaCalif = sel.value;
            const prevVal = sel.dataset.prev || "";

            if (!nuevaCalif || nuevaCalif === "excelente") {
                sel.dataset.prev = nuevaCalif;
                update(ref(db, `citas_diarias/${folio}`), { calif: nuevaCalif });
                return;
            }

            // Calificación menor a Excelente (Contento / Dudoso / Molesto): motivo obligatorio con voz
            abrirModalMotivoCalif({ folio, nuevaCalif, selectEl: sel, prevVal, onGuardado: null });
        });
    });

    document.querySelectorAll(".btn-regresar-noshow").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const folio = e.currentTarget.dataset.folio;
            update(ref(db, `citas_diarias/${folio}`), { asistio: "", timeAsis: "", fechaHoraNoShow: "" }).then(() => asesorPoller.refreshNow({ force: true }));
        });
    });

    document.querySelectorAll(".btn-nombre-solicitud").forEach(btn => {
        btn.addEventListener("click", (e) => {
            abrirModalSolicitudOrden(e.currentTarget.dataset.folio);
        });
    });

    document.querySelectorAll(".btn-msg-taller").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const folio = e.currentTarget.dataset.folio;
            const cita = datosCitasCache[folio] || { Folio: folio };
            abrirModalMensajeAsesor(cita);
        });
    });

    document.querySelectorAll(".btn-abrir-adicional").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const folio = e.currentTarget.dataset.folio;
            abrirModalAdicional(folio);
        });
    });

    document.querySelectorAll(".btn-abrir-modal").forEach(btn => {
        btn.addEventListener("click", (e) => {
            const folio = e.currentTarget.dataset.folio;
            get(ref(db, `citas_diarias/${folio}`)).then(snap => {
                const data = snap.val() || {};
                if (!data.calif) {
                    alert("Primero califica el estado de la unidad en la tabla antes de entregar.");
                    return;
                }
                if (data.calif !== "excelente" && !String(data.comentarios || "").trim()) {
                    abrirModalMotivoCalif({
                        folio,
                        nuevaCalif: data.calif,
                        selectEl: null,
                        prevVal: data.calif,
                        onGuardado: () => btn.click()
                    });
                    return;
                }

                const abrirModalEntregaFinal = () => {
                    folioActivo = folio;
                    citaEntregaActual = data;
                    prepararCandadoEntrega(data);
                    document.getElementById("listaFilasRechazo").innerHTML = "";
                    renderizarSugerenciasVinEntrega(data);
                    actualizarVisibilidadRechazo();
                    document.getElementById("modalEntregar").style.display = "flex";
                };

                // Revisar si hay solicitud pendiente en la orden o notas vinculadas a este folio
                const itemsPendientes = [];
                if (data.solicitud_asesor && !data.solicitud_asesor.revisada && data.solicitud_asesor.texto) {
                    itemsPendientes.push({
                        tipo: data.solicitud_asesor.tipo || "Solicitud",
                        texto: data.solicitud_asesor.texto,
                        autor: data.solicitud_asesor.autor || ASESOR.nombreCorto,
                        fechaStr: data.solicitud_asesor.fechaStr || ""
                    });
                }

                const notasFolioPendientes = Object.values(notasAsesorCache).filter(
                    n => n && !n.hecha && String(n.folio || "") === String(folio)
                );
                notasFolioPendientes.forEach(n => {
                    itemsPendientes.push({
                        tipo: n.tipo || "Nota",
                        texto: n.texto,
                        autor: n.autor || ASESOR.nombreCorto,
                        fechaStr: n.fechaStr || ""
                    });
                });

                if (itemsPendientes.length > 0) {
                    mostrarAlertaSolicitudLepa({
                        folio,
                        cliente: data.Cliente || "",
                        vehiculo: data.Vehiculo || "",
                        items: itemsPendientes,
                        onContinuar: () => {
                            if (data.solicitud_asesor && !data.solicitud_asesor.revisada) {
                                update(ref(db, `citas_diarias/${folio}/solicitud_asesor`), {
                                    revisada: true,
                                    revisadaTs: Date.now()
                                });
                            }
                            notasFolioPendientes.forEach(n => {
                                update(ref(db, `notas_asesor/${ASESOR.id}/${n.id}`), { hecha: true });
                            });
                            abrirModalEntregaFinal();
                        }
                    });
                    return;
                }

                abrirModalEntregaFinal();
            });
        });
    });

    document.querySelectorAll(".btn-seguimiento").forEach(btn => {
        btn.addEventListener("click", (e) => {
            abrirModalSleepingConEnlace(e.currentTarget.dataset.folio);
        });
    });
}
// #endregion

// #region 8.2 MODALES (NO SHOW, REPORTAR FALLA, BITÁCORA, ENTREGA Y SEGUIMIENTO VP)
document.getElementById("btnConfirmNoShowOk").addEventListener("click", () => {
    if (!noShowPendiente) return;
    const { folio } = noShowPendiente;
    update(ref(db, `citas_diarias/${folio}`), {
        asistio: "No",
        fechaHoraNoShow: new Date().toLocaleString("es-MX"),
        timeAsis: ""
    });
    noShowPendiente = null;
    document.getElementById("modalConfirmNoShow").style.display = "none";
});

document.getElementById("btnConfirmNoShowCancel").addEventListener("click", () => {
    if (noShowPendiente) {
        noShowPendiente.selectEl.value = noShowPendiente.prevVal;
        noShowPendiente = null;
    }
    document.getElementById("modalConfirmNoShow").style.display = "none";
});

document.getElementById("btnReportarFalla").addEventListener("click", () => {
    document.getElementById("fallaDescripcion").value = "";
    document.getElementById("modalFalla").style.display = "flex";
});

document.getElementById("btnCancelFalla").addEventListener("click", () => {
    document.getElementById("modalFalla").style.display = "none";
});

document.getElementById("btnEnviarFalla").addEventListener("click", () => {
    const apartado = document.getElementById("fallaApartado").value;
    const descripcion = document.getElementById("fallaDescripcion").value.trim();
    if (!descripcion) return alert("Describe brevemente la falla antes de enviar.");
    const ts = Date.now();
    const reporte = {
        id: ts,
        ts,
        fechaStr: new Date().toLocaleString("es-MX"),
        asesor: ASESOR.nombreCorto,
        apartado,
        descripcion,
        leido: false
    };
    set(ref(db, `reportes_fallas/${ts}`), reporte).then(() => {
        document.getElementById("modalFalla").style.display = "none";
        alert("Reporte enviado al Administrador.");
    });
});

function inferirCategoriaPiezaEntrega(desc = "") {
    const std = normalizarPiezaVP(desc, "");
    const permitidas = ["Frenos / Balatas", "Llantas", "Batería", "Suspensión", "Bandas", "Mantenimiento"];
    return permitidas.includes(std) ? std : "Otro";
}

function renderizarSugerenciasVinEntrega(citaData) {
    const box = document.getElementById("vpVinSugerencias");
    if (!box) return;
    const cot = (typeof window.obtenerCotizacionPorVin === "function" && citaData?.VIN)
        ? window.obtenerCotizacionPorVin(citaData.VIN, citaData.Fecha, "sleeping")
        : null;
    const refs = Array.isArray(cot?.refacciones) ? cot.refacciones : [];
    if (refs.length === 0) {
        box.classList.add("oculto");
        box.innerHTML = "";
        return;
    }
    box.classList.remove("oculto");
    box.innerHTML = `
        <div style="font-size:0.72rem; font-weight:700; color:#1e3a8a; margin-bottom:4px;">
            📎 Refacciones cotizadas a este VIN (clic para agregar como rechazada):
        </div>
        <div>
            ${refs.map((r, idx) => {
                const dn = parseInt(r.disponibilidad, 10);
                const sinStock = isNaN(dn) || dn <= 0;
                const np = String(r.numeroParte || "").trim().toUpperCase();
                const desc = String(r.descripcion || "").trim();
                const dispTag = sinStock ? "Sin Stock" : `Stock: ${dn}`;
                return `<button type="button" class="vp-vin-sug-chip ${sinStock ? "sinstock" : ""}" data-sug-idx="${idx}" data-np="${escaparHtmlAsesor(np)}" data-desc="${escaparHtmlAsesor(desc)}" data-sinstock="${sinStock ? "1" : "0"}">
                    ${np ? `<span>[${escaparHtmlAsesor(np)}]</span>` : ""} ${escaparHtmlAsesor(desc || "Refacción")} · <strong>${dispTag}</strong>
                </button>`;
            }).join("")}
        </div>
    `;
}

document.getElementById("vpVinSugerencias")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".vp-vin-sug-chip");
    if (!btn) return;
    const desc = btn.dataset.desc || "";
    const np = btn.dataset.np || "";
    const sinStock = btn.dataset.sinstock === "1";
    const lista = document.getElementById("listaFilasRechazo");
    // Si solo hay una fila vacía por defecto, reemplazarla en lugar de duplicar
    if (lista && lista.children.length === 1) {
        const f0 = lista.children[0];
        if (!f0.querySelector(".cat-pieza")?.value && !f0.querySelector(".desc-pieza")?.value.trim()) {
            f0.remove();
        }
    }
    agregarFilaRechazo({
        categoria: inferirCategoriaPiezaEntrega(desc),
        pieza: desc,
        numeroParte: np,
        motivo: sinStock ? "Sin existencia en Refacciones" : ""
    });
});

function prepararCandadoEntrega(citaData) {
    const box = document.getElementById("entregaAdicionalesBox");
    const lbl = document.getElementById("lblCandadoAdicional");
    const sel = document.getElementById("cotizoAdicional");
    const selAut = document.getElementById("autorizoAlgo");
    if (!sel) return;

    const adicMap = citaData?.adicionales_vendidos && typeof citaData.adicionales_vendidos === "object"
        ? Object.values(citaData.adicionales_vendidos)
        : [];
    const tieneAdic = adicMap.length > 0;

    if (selAut) selAut.value = "";

    if (tieneAdic) {
        const itemsResumen = adicMap.flatMap(a => Array.isArray(a.items) ? a.items : [])
            .map(it => `${it.cantidad || 1}x ${it.descripcion || it.numeroParte || "Adicional"}`);
        if (box) {
            box.classList.remove("oculto");
            box.className = "entrega-adic-box tiene";
            box.innerHTML = `
                <div style="font-weight:700; color:#166534; font-size:0.8rem; margin-bottom:4px;">
                    ✅ Adicional(es) vendido(s) registrados en esta orden (${adicMap.length}):
                </div>
                <div style="font-size:0.76rem; color:#14532d;">${escaparHtmlAsesor(itemsResumen.join(" · ") || "Adicional registrado")}</div>
            `;
        }
        if (lbl) lbl.textContent = "Candado de cierre: ¿Hubo algún adicional cotizado que NO se vendió?";
        sel.innerHTML = `
            <option value="">Selecciona...</option>
            <option value="No">No, todo lo cotizado se vendió</option>
            <option value="Parcial">Sí, hubo piezas/trabajos que NO se vendieron (registrar Venta Perdida)</option>
        `;
    } else {
        if (box) {
            box.classList.remove("oculto");
            box.className = "entrega-adic-box sin";
            box.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                    <span style="font-size:0.77rem; color:#92400e; font-weight:600;">ℹ️ No registraste adicionales vendidos en esta orden.</span>
                    <button type="button" id="btnEntregaRegistrarAdic" class="btn-pildora" style="padding:3px 10px; font-size:0.72rem; background:#fff; border-color:#d97706; color:#92400e; font-weight:700;">⚡ Registrar adicional vendido</button>
                </div>
            `;
            document.getElementById("btnEntregaRegistrarAdic")?.addEventListener("click", () => {
                const fol = folioActivo;
                document.getElementById("modalEntregar").style.display = "none";
                if (fol) abrirModalAdicional(fol);
            });
        }
        if (lbl) lbl.textContent = "Candado de cierre: ¿Se le ofreció / cotizó algún adicional que NO se vendió?";
        sel.innerHTML = `
            <option value="">Selecciona...</option>
            <option value="No">No, no se ofreció ningún adicional</option>
            <option value="NoVendido">Sí, se ofreció y NO se vendió (registrar Venta Perdida obligatorio)</option>
        `;
    }
    sel.value = "";
}

function actualizarVisibilidadRechazo() {
    const cotizo = document.getElementById("cotizoAdicional").value;
    const autorizo = document.getElementById("autorizoAlgo").value;
    const divAuto = document.getElementById("preguntaAutorizo");
    const divRechazo = document.getElementById("camposRechazo");
    const tituloRech = document.getElementById("vpTituloRechazo");

    if (cotizo === "NoVendido" || cotizo === "Parcial") {
        divAuto.classList.add("oculto");
        divRechazo.classList.remove("oculto");
        if (tituloRech) {
            tituloRech.innerText = cotizo === "Parcial"
                ? "Registro Obligatorio de Piezas NO Vendidas (Venta Perdida Parcial)"
                : "Registro Obligatorio de Venta Perdida (Adicional NO Vendido)";
        }
        if (document.getElementById("listaFilasRechazo").children.length === 0) agregarFilaRechazo();
    } else if (cotizo === "Sí") {
        divAuto.classList.remove("oculto");
        if (autorizo === "No" || autorizo === "Parcial") {
            divRechazo.classList.remove("oculto");
            if (tituloRech) {
                tituloRech.innerText = autorizo === "Parcial"
                    ? "Registro de Piezas Rechazadas (Autorización Parcial)"
                    : "Registro de Venta Perdida 100%";
            }
            if (document.getElementById("listaFilasRechazo").children.length === 0) agregarFilaRechazo();
        } else {
            divRechazo.classList.add("oculto");
        }
    } else {
        divAuto.classList.add("oculto");
        divRechazo.classList.add("oculto");
        document.getElementById("autorizoAlgo").value = "";
    }
}

function agregarFilaRechazo(prefill = {}) {
    const cat = prefill.categoria || "";
    const pieza = prefill.pieza || "";
    const np = prefill.numeroParte || "";
    const motivo = prefill.motivo || "";
    const cats = ["Frenos / Balatas", "Llantas", "Batería", "Suspensión", "Bandas", "Mantenimiento", "Otro"];
    const mots = ["Sin existencia en Refacciones", "Falta de presupuesto", "Falta de tiempo", "Cliente lo pospuso", "Otro"];

    document.getElementById("listaFilasRechazo").insertAdjacentHTML("beforeend", `
        <div class="fila-dinamica" style="display:grid; grid-template-columns:1fr 1.15fr 0.85fr 1fr auto; gap:5px; margin-bottom:8px;">
            <select class="cat-pieza" style="padding:6px; border-radius:8px; border:1px solid var(--borde-suave); background:var(--fondo-tarjeta); font-size:0.75rem;">
                <option value="">Categoría...</option>
                ${cats.map(c => `<option value="${c}" ${c === cat ? "selected" : ""}>${c}</option>`).join("")}
            </select>
            <input type="text" class="desc-pieza" list="dictPiezas" value="${escaparHtmlAsesor(pieza)}" placeholder="Detalle (ej. Balatas del.)" style="padding:6px; border-radius:8px; border:1px solid var(--borde-suave); font-size:0.75rem;">
            <input type="text" class="np-pieza" value="${escaparHtmlAsesor(np)}" placeholder="No. Parte (opc.)" style="padding:6px; border-radius:8px; border:1px solid var(--borde-suave); font-size:0.74rem; font-family:monospace;">
            <select class="desc-motivo" style="padding:6px; border-radius:8px; border:1px solid var(--borde-suave); background:var(--fondo-tarjeta); font-size:0.75rem;">
                <option value="">Motivo...</option>
                ${mots.map(m => `<option value="${m}" ${m === motivo ? "selected" : ""}>${m}</option>`).join("")}
            </select>
            <button type="button" onclick="this.parentElement.remove()" class="btn-pildora" style="padding:4px 8px;">✕</button>
        </div>
    `);
}

document.getElementById("cotizoAdicional").addEventListener("change", actualizarVisibilidadRechazo);
document.getElementById("autorizoAlgo").addEventListener("change", actualizarVisibilidadRechazo);
document.getElementById("btnAddFila").addEventListener("click", () => agregarFilaRechazo());

// Enlace Sleeping Over (Serie / VIN) <-> Control de Órdenes con ayuda de Lepa
let cacheExcelOrdenes = null;
let cacheExcelOrdenesTs = 0;
let sleepOrdenEnlazada = null;
let vozSleepRec = null;

function detenerVozSleeping() {
    if (vozSleepRec) {
        try { vozSleepRec.stop(); } catch { /* noop */ }
        vozSleepRec = null;
    }
    const btnVoz = document.getElementById("btnVozSleeping");
    if (btnVoz) {
        btnVoz.innerText = "🎤 Dictar";
        btnVoz.style.background = "#e0f2fe";
        btnVoz.style.borderColor = "#bae6fd";
        btnVoz.style.color = "#0369a1";
    }
}

async function obtenerFilasOrdenesAbiertas() {
    const ahora = Date.now();
    if (Array.isArray(cacheExcelOrdenes) && (ahora - cacheExcelOrdenesTs) < 3 * 60 * 1000) {
        return cacheExcelOrdenes;
    }
    try {
        const nube = await obtenerExcelDesdeNube();
        if (Array.isArray(nube?.datos) && nube.datos.length > 0) {
            cacheExcelOrdenes = nube.datos;
            cacheExcelOrdenesTs = ahora;
            return cacheExcelOrdenes;
        }
    } catch (err) {
        console.warn("No se pudo leer excel_compartido desde nube:", err);
    }
    const local = cargarCacheExcelLocal();
    if (Array.isArray(local?.datos) && local.datos.length > 0) {
        cacheExcelOrdenes = local.datos;
        cacheExcelOrdenesTs = ahora;
        return cacheExcelOrdenes;
    }
    return [];
}

async function buscarOrdenAbiertaPorCita(cita) {
    const filas = await obtenerFilasOrdenesAbiertas();
    if (!filas || filas.length === 0) return null;

    const vinCita = normalizarVin(cita?.VIN);
    const placaCita = normalizarPlaca(cita?.Placas);
    if (!vinCita && !placaCita) return null;

    const candidatos = [];
    for (let i = 0; i < filas.length; i++) {
        const f = filas[i];
        const ordenNum = String(f?.Orden ?? f?.ORDEN ?? "").trim().toUpperCase();
        if (!ordenNum) continue;

        const vinFila = normalizarVin(extraerVinFila(f));
        const placaFila = normalizarPlaca(extraerPlacasFila(f));
        let score = 0;
        let metodo = "";

        if (vinCita && vinFila) {
            if (vinFila === vinCita) {
                score = 100;
                metodo = "Serie (VIN) exacta";
            } else if (
                vinFila.endsWith(vinCita) ||
                vinCita.endsWith(vinFila) ||
                (vinCita.length >= 8 && vinFila.length >= 8 && vinFila.slice(-8) === vinCita.slice(-8)) ||
                (vinCita.length >= 6 && vinFila.length >= 6 && vinFila.slice(-6) === vinCita.slice(-6))
            ) {
                score = 85;
                metodo = "Serie (VIN)";
            }
        }
        if (score === 0 && placaCita && placaFila && placaFila === placaCita) {
            score = 60;
            metodo = "Placas";
        }

        if (score > 0) {
            const aseFila = String(f?.Asesor ?? f?.ASESOR ?? "").toUpperCase();
            if (ASESOR.id && aseFila.includes(ASESOR.id)) score += 10;
            candidatos.push({ orden: ordenNum, vin: vinFila, placas: placaFila, metodo, score });
        }
    }

    if (candidatos.length === 0) return null;
    candidatos.sort((a, b) => b.score - a.score);
    const mejor = candidatos[0];

    let notaActual = null;
    try {
        const snapNota = await getOrd(refOrd(dbOrdenes, `notas/${mejor.orden}`));
        notaActual = snapNota.val() || null;
    } catch { /* sin nota previa */ }

    return { ...mejor, notaActual };
}

async function abrirModalSleepingConEnlace(folio) {
    if (!folio) return;
    detenerVozSleeping();
    folioActivo = folio;
    sleepOrdenEnlazada = null;

    const modal = document.getElementById("modalSeguimiento");
    const subEl = document.getElementById("sleepModalSub");
    const enlaceBox = document.getElementById("sleepOrdenEnlaceBox");
    const cajon = document.getElementById("historialBitacora");
    const ta = document.getElementById("nuevoSeguimientoTexto");
    const estVoz = document.getElementById("estadoVozSleeping");

    if (!modal) return;
    if (ta) ta.value = "";
    if (estVoz) {
        estVoz.style.color = "var(--texto-secundario)";
        estVoz.innerText = "";
    }
    if (enlaceBox) {
        enlaceBox.className = "lepa-sleep-enlace-box sin-orden";
        enlaceBox.innerHTML = "🔎 Lepa está buscando la Serie (VIN) en Control de Órdenes...";
    }

    let data = datosCitasCache[folio] || null;
    try {
        const snap = await get(ref(db, `citas_diarias/${folio}`));
        if (snap.exists()) data = snap.val();
    } catch { /* usar cache */ }
    data = data || { Folio: folio };

    const vinTexto = String(data.VIN || "").trim().toUpperCase();
    const tieneVin = vinTexto && vinTexto !== "S/V" && vinTexto !== "N/A";
    if (subEl) {
        subEl.innerText = [
            data.Cliente || `Folio #${folio}`,
            obtenerModeloCortoVehiculo(data.Vehiculo),
            data.Fecha ? fechaCorta(data.Fecha) : "",
            tieneVin ? `Serie: ${vinTexto}` : "Sin Serie (VIN)"
        ].filter(Boolean).join(" · ");
    }

    if (cajon) {
        if (data.bitacora_seguimiento) {
            const logs = Object.values(data.bitacora_seguimiento).sort((a, b) => b.ts - a.ts);
            cajon.innerHTML = logs.map(lg => {
                const tagOrd = lg.ordenEnlazada
                    ? ` <span style="display:inline-block; padding:1px 6px; border-radius:999px; background:#e4f2e8; color:#256d47; font-size:0.68rem; font-weight:700;">Orden ${escaparHtmlAsesor(lg.ordenEnlazada)}</span>`
                    : "";
                return `<div style="border-bottom:1px solid var(--borde-suave); padding:6px 0;"><strong>${escaparHtmlAsesor(lg.fechaStr)}</strong>${tagOrd}<div>${escaparHtmlAsesor(lg.comentario)}</div></div>`;
            }).join("");
        } else {
            cajon.innerHTML = "<em style='color:var(--texto-secundario);'>Sin comentarios registrados aún en Sleeping Over.</em>";
        }
    }

    modal.style.display = "flex";
    setTimeout(() => ta?.focus(), 60);

    const folioConsultado = folio;
    const match = await buscarOrdenAbiertaPorCita(data);
    if (folioActivo !== folioConsultado) return; // El asesor cerró o cambió de folio

    sleepOrdenEnlazada = match;
    if (enlaceBox) {
        if (match) {
            const obsPrevia = String(match.notaActual?.observaciones || "").trim();
            enlaceBox.className = "lepa-sleep-enlace-box enlazado";
            enlaceBox.innerHTML = `
                <div>🔗 <strong>Enlazado por ${escaparHtmlAsesor(match.metodo)}</strong> → Orden <strong>${escaparHtmlAsesor(match.orden)}</strong></div>
                ${obsPrevia ? `<div style="font-size:0.74rem; color:#264b35;">Comentario actual en Órdenes: <em>“${escaparHtmlAsesor(obsPrevia)}”</em></div>` : `<div style="font-size:0.74rem; color:#264b35;">Sin comentario previo en Estatus de Órdenes.</div>`}
                <label class="lepa-sleep-check-row">
                    <input type="checkbox" id="chkSyncOrdenSleep" checked>
                    <span>Lepa guardará mi comentario también en la Orden <strong>${escaparHtmlAsesor(match.orden)}</strong></span>
                </label>
            `;
        } else {
            enlaceBox.className = "lepa-sleep-enlace-box sin-orden";
            enlaceBox.innerHTML = `
                <div>ℹ️ ${tieneVin ? `Serie <code>${escaparHtmlAsesor(vinTexto)}</code> aún no aparece en Órdenes abiertas.` : "Esta cita no tiene Serie (VIN) registrada."}</div>
                <div style="font-size:0.73rem;">Tu comentario se guardará en la Bitácora de Sleeping Over.</div>
            `;
        }
    }
}

window.abrirLepaSleepingOrden = (folio) => abrirModalSleepingConEnlace(folio);

function cerrarModalSeguimiento() {
    detenerVozSleeping();
    document.getElementById("modalSeguimiento").style.display = "none";
    folioActivo = null;
    sleepOrdenEnlazada = null;
}

document.getElementById("btnVozSleeping")?.addEventListener("click", () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const estEl = document.getElementById("estadoVozSleeping");
    const ta = document.getElementById("nuevoSeguimientoTexto");
    const btnVoz = document.getElementById("btnVozSleeping");
    if (!SpeechRec) {
        if (estEl) estEl.innerText = "Usa Chrome o Edge para dictado por voz, o escribe tu comentario.";
        return;
    }
    if (vozSleepRec) {
        detenerVozSleeping();
        return;
    }
    const rec = new SpeechRec();
    rec.lang = "es-MX";
    rec.continuous = false;
    rec.interimResults = true;
    const base = (ta?.value || "").trim();
    vozSleepRec = rec;

    if (btnVoz) {
        btnVoz.innerText = "🔴 Escuchando...";
        btnVoz.style.background = "#b83227";
        btnVoz.style.borderColor = "#b83227";
        btnVoz.style.color = "#ffffff";
    }
    if (estEl) estEl.innerText = "Habla claro cerca del micrófono...";

    rec.onresult = (e) => {
        let trans = "";
        for (let i = 0; i < e.results.length; i++) trans += e.results[i][0].transcript;
        if (ta) ta.value = base ? `${base} ${trans.trim()}` : trans.trim();
    };
    rec.onerror = () => {
        detenerVozSleeping();
        if (estEl) estEl.innerText = "No se pudo capturar el audio. Intenta de nuevo o escríbelo.";
    };
    rec.onend = () => {
        detenerVozSleeping();
        if (estEl) estEl.innerText = "Dictado listo. Revisa y presiona Guardar comentario.";
    };
    try { rec.start(); } catch { detenerVozSleeping(); }
});

document.getElementById("btnSaveSeguimiento").addEventListener("click", async () => {
    detenerVozSleeping();
    const texto = document.getElementById("nuevoSeguimientoTexto").value.trim();
    if (!texto) return alert("Escribe o dicta un comentario antes de guardar.");
    if (!folioActivo) return;

    const btnSave = document.getElementById("btnSaveSeguimiento");
    const folioGuardar = folioActivo;
    const ordenMatch = sleepOrdenEnlazada;
    const debeSyncOrden = Boolean(ordenMatch && document.getElementById("chkSyncOrdenSleep")?.checked);

    if (btnSave) {
        btnSave.disabled = true;
        btnSave.innerText = "Guardando...";
    }

    try {
        const ts = Date.now();
        const log = {
            ts,
            fechaStr: new Date().toLocaleString("es-MX"),
            comentario: texto,
            ...(debeSyncOrden ? { ordenEnlazada: ordenMatch.orden } : {})
        };
        await update(ref(db, `citas_diarias/${folioGuardar}/bitacora_seguimiento/${ts}`), log);
        await update(ref(db, `citas_diarias/${folioGuardar}`), { ultimo_seguimiento_ts: ts });

        if (debeSyncOrden) {
            const ordenKey = String(ordenMatch.orden || "").trim().toUpperCase();
            const updatesOrd = {};
            updatesOrd[`notas/${ordenKey}/observaciones`] = texto;
            updatesOrd[`notas/${ordenKey}/fecha`] = fechaModStr();
            updatesOrd[`notas/${ordenKey}/modificado_por`] = `${ASESOR.nombreCorto} (Lepa)`;
            await updateOrd(refOrd(dbOrdenes), updatesOrd);
            mostrarToast(`✓ Lepa guardó el comentario en Bitácora y en la Orden ${ordenKey}`);
        } else {
            mostrarToast("✓ Comentario guardado en Bitácora de Sleeping Over");
        }
        cerrarModalSeguimiento();
    } catch (err) {
        console.error("Error guardando comentario Sleeping Over:", err);
        alert("No se pudo guardar completamente el comentario: " + (err?.message || err));
    } finally {
        if (btnSave) {
            btnSave.disabled = false;
            btnSave.innerText = "Guardar comentario";
        }
    }
});

document.getElementById("btnCancelSeguimiento").addEventListener("click", cerrarModalSeguimiento);
document.getElementById("btnCancelSeguimientoX")?.addEventListener("click", cerrarModalSeguimiento);
document.getElementById("modalSeguimiento")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) cerrarModalSeguimiento();
});

document.getElementById("btnConfirmEntregar").addEventListener("click", () => {
    const cot = document.getElementById("cotizoAdicional").value;
    if (!cot) return alert("Candado obligatorio: responde si hubo algún adicional no vendido.");

    const arrRechazos = [];
    let flagError = false;
    const nuevasPiezas = [];

    const requiereVentaPerdida = (cot === "NoVendido" || cot === "Parcial") ||
        (cot === "Sí" && (document.getElementById("autorizoAlgo").value === "No" || document.getElementById("autorizoAlgo").value === "Parcial"));

    if (cot === "Sí" && !document.getElementById("autorizoAlgo").value) {
        return alert("Indica si el cliente autorizó total, parcial o rechazó la cotización.");
    }

    if (requiereVentaPerdida) {
        const filas = document.querySelectorAll("#listaFilasRechazo .fila-dinamica");
        if (filas.length === 0) return alert("Candado: debes registrar al menos una pieza o trabajo en Venta Perdida.");
        filas.forEach(f => {
            const cat = f.querySelector(".cat-pieza").value;
            const p = f.querySelector(".desc-pieza").value.trim() || cat;
            const np = (f.querySelector(".np-pieza")?.value || "").trim().toUpperCase();
            const m = f.querySelector(".desc-motivo").value;
            if (!cat || !m) flagError = true;
            const itemRech = { categoria: cat, pieza: p.toUpperCase(), motivo: m };
            if (np) itemRech.numeroParte = np;
            arrRechazos.push(itemRech);
            if (p && !listaAprendizajePiezas.includes(p)) nuevasPiezas.push(p);
        });
        if (flagError) return alert("Selecciona categoría y motivo en todas las piezas de Venta Perdida.");
    }

    if (folioActivo) {
        get(ref(db, `citas_diarias/${folioActivo}`)).then(snap => {
            const data = snap.val();
            if (!data) return;
            data.tipo_servicio = data.tipo_servicio || detectarTipoServicio(data);
            data.timestampEntrega = Date.now();
            data.venta_perdida_array = arrRechazos;
            set(ref(db, `historial_completado/${folioActivo}_${data.timestampEntrega}`), data).then(() => {
                update(ref(db, `citas_diarias/${folioActivo}`), { oculto: true, tipo_servicio: data.tipo_servicio });
                if (nuevasPiezas.length > 0) set(ref(db, `${ASESOR.rutaDiccionario}/dict_piezas`), [...listaAprendizajePiezas, ...nuevasPiezas]);
                folioActivo = null;
                document.getElementById("modalEntregar").style.display = "none";
            });
        });
    }
});

document.getElementById("btnCancelEntregar").addEventListener("click", () => {
    document.getElementById("modalEntregar").style.display = "none";
    folioActivo = null;
});

function actualizarCamposModalVP() {
    const est = document.getElementById("vpEstatusSelect")?.value || "En seguimiento";
    document.getElementById("vpOrdenWrap")?.classList.toggle("oculto", est !== "Recuperada");
    document.getElementById("vpMotivoCierreWrap")?.classList.toggle("oculto", est !== "Perdida definitiva");
    document.getElementById("vpProximaWrap")?.classList.toggle("oculto", est !== "En seguimiento");
    document.getElementById("vpProximaAtajos")?.classList.toggle("oculto", est !== "En seguimiento");
}

function abrirModalSeguimientoVP(idKey) {
    vpKeyActiva = idKey;
    const cita = datosHistorialCache[idKey];
    if (!cita) return;

    const seg = cita.seguimiento_vp || {};
    const tel10 = obtenerTelefonoLimpioVP(cita);
    document.getElementById("vpResumenCliente").innerHTML =
        `<strong>${escaparHtmlAsesor(cita.Cliente || "")}</strong> · Folio ${escaparHtmlAsesor(cita.Folio)} · ${escaparHtmlAsesor(cita.Vehiculo || "")} (${escaparHtmlAsesor(cita.Placas || "S/P")})${tel10 ? ` · 📞 ${tel10}` : ""}`;

    // Acciones rápidas dentro del modal (WhatsApp + Presupuesto PDF)
    const accBox = document.getElementById("vpAccionesRapidasModal");
    if (accBox) {
        const urlWa = construirUrlWhatsAppVP(cita);
        const tienePres = typeof window.tieneCotizacionVin === "function" && window.tieneCotizacionVin(cita.VIN, cita.Fecha, "historial");
        accBox.innerHTML = `
            ${urlWa ? `<a href="${urlWa}" target="_blank" rel="noopener" class="vp-btn-wa">💬 WhatsApp</a>` : ""}
            ${tienePres ? `<button type="button" class="btn-pildora" style="padding:4px 10px; font-size:0.72rem;" onclick="window.abrirPresupuesto('${escaparHtmlAsesor(cita.VIN || "")}', this)">📄 Presupuesto</button>` : ""}
        `;
    }

    // Mostrar las piezas rechazadas directo en el modal
    const pzBox = document.getElementById("vpPiezasModal");
    if (pzBox) {
        const items = Array.isArray(cita.venta_perdida_array) ? cita.venta_perdida_array : [];
        pzBox.innerHTML = `<div style="font-size:0.69rem; font-weight:700; text-transform:uppercase; color:var(--texto-secundario); margin-bottom:3px;">Piezas / Trabajos Rechazados</div>` +
            items.map(r => {
                const np = r.numeroParte ? `<code>[${escaparHtmlAsesor(r.numeroParte)}]</code> ` : "";
                return `<div>• ${np}<strong style="color:var(--color-error);">${escaparHtmlAsesor(r.pieza || r.categoria)}</strong> — <em>${escaparHtmlAsesor(r.motivo)}</em></div>`;
            }).join("");
    }

    const cajon = document.getElementById("vpHistorialNotas");
    if (seg.bitacora) {
        const logs = Object.values(seg.bitacora).sort((a, b) => b.ts - a.ts);
        cajon.innerHTML = logs.map(lg => {
            const canalBadge = lg.canal ? ` · <span>${escaparHtmlAsesor(lg.canal)}</span>` : "";
            return `<div style="border-bottom:1px solid var(--borde-suave); padding:5px 0;"><strong>${escaparHtmlAsesor(lg.fechaStr)}</strong> (${escaparHtmlAsesor(lg.estatus)}${canalBadge})<div>${escaparHtmlAsesor(lg.nota)}</div></div>`;
        }).join("");
    } else {
        cajon.innerHTML = "<em style='color:var(--texto-secundario);'>Sin contactos registrados aún.</em>";
    }

    vpCanalSeleccionado = seg.canal || "Llamada";
    document.querySelectorAll("#vpCanalChips [data-canal]").forEach(b => {
        b.classList.toggle("activo", b.dataset.canal === vpCanalSeleccionado);
    });

    const sel = document.getElementById("vpEstatusSelect");
    sel.value = seg.estatus || "En seguimiento";
    document.getElementById("vpOrdenFactura").value = seg.ordenFactura || "";
    document.getElementById("vpMotivoCierre").value = seg.motivoCierre || "";
    document.getElementById("vpProximaFecha").value = seg.proximaFecha || sumarDiasIso(3);
    document.getElementById("vpNuevaNota").value = "";
    actualizarCamposModalVP();
    document.getElementById("modalSeguimientoVP").style.display = "flex";
}

document.getElementById("vpEstatusSelect").addEventListener("change", actualizarCamposModalVP);

document.getElementById("vpCanalChips")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-canal]");
    if (!btn) return;
    vpCanalSeleccionado = btn.dataset.canal || "Llamada";
    document.querySelectorAll("#vpCanalChips [data-canal]").forEach(b => {
        b.classList.toggle("activo", b === btn);
    });
});

document.getElementById("vpProximaAtajos")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-dias]");
    if (!btn) return;
    const d = parseInt(btn.dataset.dias, 10) || 1;
    const inp = document.getElementById("vpProximaFecha");
    if (inp) inp.value = sumarDiasIso(d);
});

document.getElementById("vpPlantillasNota")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tpl]");
    if (!btn) return;
    const ta = document.getElementById("vpNuevaNota");
    if (ta) {
        ta.value = btn.dataset.tpl || "";
        ta.focus();
    }
});

document.getElementById("btnCancelVP").addEventListener("click", () => {
    document.getElementById("modalSeguimientoVP").style.display = "none";
    vpKeyActiva = null;
});

document.getElementById("btnGuardarVP").addEventListener("click", () => {
    if (!vpKeyActiva) return;
    const cita = datosHistorialCache[vpKeyActiva];
    if (!cita) return;

    const estatus = document.getElementById("vpEstatusSelect").value;
    const ordenFactura = document.getElementById("vpOrdenFactura").value.trim().toUpperCase();
    const motivoCierre = document.getElementById("vpMotivoCierre")?.value || "";
    const proximaFecha = document.getElementById("vpProximaFecha")?.value || "";
    const nota = document.getElementById("vpNuevaNota").value.trim();

    if (estatus === "Recuperada" && !ordenFactura) {
        return alert("Para marcar como Recuperada es obligatorio capturar el No. de Orden o Factura.");
    }
    if (estatus === "Perdida definitiva" && !motivoCierre) {
        return alert("Selecciona el motivo de cierre definitivo antes de guardar.");
    }
    if (!nota) return alert("Escribe o elige una nota rápida del seguimiento antes de guardar.");

    const ts = Date.now();
    const segPrevio = cita.seguimiento_vp || {};
    const diasPrimerContacto = segPrevio.diasPrimerContacto !== undefined
        ? segPrevio.diasPrimerContacto
        : (cita.timestampEntrega ? Math.max(0, Math.floor((ts - cita.timestampEntrega) / 86400000)) : 0);
    const intentosPrev = segPrevio.bitacora ? Object.keys(segPrevio.bitacora).length : 0;

    const actualizacion = {
        estatus,
        canal: vpCanalSeleccionado,
        ordenFactura: estatus === "Recuperada" ? ordenFactura : "",
        motivoCierre: estatus === "Perdida definitiva" ? motivoCierre : "",
        proximaFecha: estatus === "En seguimiento" ? proximaFecha : "",
        diasPrimerContacto,
        intentos: intentosPrev + 1,
        ultimoContactoTs: ts
    };

    update(ref(db, `historial_completado/${vpKeyActiva}/seguimiento_vp`), actualizacion).then(() => {
        update(ref(db, `historial_completado/${vpKeyActiva}/seguimiento_vp/bitacora/${ts}`), {
            ts,
            fechaStr: new Date().toLocaleString("es-MX"),
            estatus,
            canal: vpCanalSeleccionado,
            proximaFecha: estatus === "En seguimiento" ? proximaFecha : "",
            nota
        }).then(() => {
            document.getElementById("modalSeguimientoVP").style.display = "none";
            vpKeyActiva = null;
        });
    });
});
// #endregion

// #region 8.2B NOTAS DEBAJO DE LA TABLA Y SOLICITUDES POR ORDEN
let tipoSolicitudSeleccionado = "Cotizar";

function abrirModalSolicitudOrden(folio) {
    folioSolicitudActiva = folio;
    const cita = datosCitasCache[folio] || {};
    const sol = cita.solicitud_asesor && !cita.solicitud_asesor.revisada ? cita.solicitud_asesor : null;

    document.getElementById("solResumenOrden").innerHTML =
        `<strong>${escaparHtmlAsesor(cita.Cliente || "Cliente")}</strong> · Folio ${escaparHtmlAsesor(folio)} · ${escaparHtmlAsesor(cita.Vehiculo || "")}`;

    tipoSolicitudSeleccionado = sol?.tipo || "Cotizar";
    document.querySelectorAll("#solChipsTipo .sol-chip").forEach(ch => {
        ch.classList.toggle("activo", ch.dataset.tipo === tipoSolicitudSeleccionado);
    });
    document.getElementById("solTextoInput").value = sol?.texto || "";
    document.getElementById("btnQuitarSol").classList.toggle("oculto", !sol);
    document.getElementById("modalSolicitudOrden").style.display = "flex";
    setTimeout(() => document.getElementById("solTextoInput").focus(), 50);
}

document.getElementById("solChipsTipo").addEventListener("click", (e) => {
    const chip = e.target.closest(".sol-chip");
    if (!chip) return;
    tipoSolicitudSeleccionado = chip.dataset.tipo;
    document.querySelectorAll("#solChipsTipo .sol-chip").forEach(ch => ch.classList.toggle("activo", ch === chip));
});

document.getElementById("btnCancelSol").addEventListener("click", () => {
    document.getElementById("modalSolicitudOrden").style.display = "none";
    folioSolicitudActiva = null;
});

document.getElementById("btnGuardarSol").addEventListener("click", () => {
    if (!folioSolicitudActiva) return;
    const texto = document.getElementById("solTextoInput").value.trim();
    if (!texto) return alert("Escribe qué hay que cotizar, resolver o revisar.");

    const payload = {
        tipo: tipoSolicitudSeleccionado,
        texto,
        autor: ASESOR.nombreCorto,
        fechaStr: new Date().toLocaleString("es-MX", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }),
        ts: Date.now(),
        revisada: false
    };

    update(ref(db, `citas_diarias/${folioSolicitudActiva}`), { solicitud_asesor: payload }).then(() => {
        document.getElementById("modalSolicitudOrden").style.display = "none";
        folioSolicitudActiva = null;
    });
});

document.getElementById("btnQuitarSol").addEventListener("click", () => {
    if (!folioSolicitudActiva) return;
    update(ref(db, `citas_diarias/${folioSolicitudActiva}/solicitud_asesor`), {
        revisada: true,
        revisadaTs: Date.now()
    }).then(() => {
        document.getElementById("modalSolicitudOrden").style.display = "none";
        folioSolicitudActiva = null;
    });
});

// Clic en el nombre del asesor en el título -> lleva directo al apartado de notas
document.getElementById("tituloVista")?.addEventListener("click", () => {
    if (vistaActual !== "prepiking") cambiarVista("prepiking");
    const panel = document.getElementById("panelNotasAsesor");
    if (panel) {
        panel.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => document.getElementById("notaTextoInput")?.focus(), 250);
    }
});

// Modal de Motivo Obligatorio de Calificación (< Excelente) con Dictado por Voz
let califPendienteModal = null;
let vozCalifRec = null;

function detenerVozMotivoCalif() {
    if (vozCalifRec) {
        try { vozCalifRec.stop(); } catch { /* noop */ }
        vozCalifRec = null;
    }
    const btnVoz = document.getElementById("btnVozMotivoCalif");
    if (btnVoz) {
        btnVoz.innerText = "🎤 Dictar";
        btnVoz.style.background = "#e0f2fe";
        btnVoz.style.borderColor = "#bae6fd";
        btnVoz.style.color = "#0369a1";
    }
}

function abrirModalMotivoCalif({ folio, nuevaCalif, selectEl = null, prevVal = "", onGuardado = null }) {
    const cita = datosCitasCache[folio] || {};
    const modal = document.getElementById("modalMotivoCalif");
    if (!modal) return;

    detenerVozMotivoCalif();
    califPendienteModal = { folio, nuevaCalif, selectEl, prevVal, onGuardado };

    const etiquetaCalif = nuevaCalif.charAt(0).toUpperCase() + nuevaCalif.slice(1);
    document.getElementById("modalMotivoCalifTitulo").innerText = `Motivo · Calificación "${etiquetaCalif}"`;
    const subPartes = [
        cita.Cliente || "Cliente",
        obtenerModeloCortoVehiculo(cita.Vehiculo),
        cita.Hora || ""
    ].filter(Boolean);
    document.getElementById("modalMotivoCalifSub").innerText = subPartes.join(" · ");
    document.getElementById("inputMotivoCalifTexto").value = cita.comentarios || "";
    document.getElementById("estadoVozMotivoCalif").innerText = "";

    modal.style.display = "flex";
    setTimeout(() => document.getElementById("inputMotivoCalifTexto")?.focus(), 60);
}

function cancelarModalMotivoCalif() {
    detenerVozMotivoCalif();
    if (califPendienteModal?.selectEl) {
        califPendienteModal.selectEl.value = califPendienteModal.prevVal || "";
    }
    califPendienteModal = null;
    const modal = document.getElementById("modalMotivoCalif");
    if (modal) modal.style.display = "none";
}

document.getElementById("btnCancelMotivoCalif")?.addEventListener("click", cancelarModalMotivoCalif);
document.getElementById("btnMotivoCalifX")?.addEventListener("click", cancelarModalMotivoCalif);
document.getElementById("modalMotivoCalif")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) cancelarModalMotivoCalif();
});

document.getElementById("btnVozMotivoCalif")?.addEventListener("click", () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const estEl = document.getElementById("estadoVozMotivoCalif");
    const ta = document.getElementById("inputMotivoCalifTexto");
    const btnVoz = document.getElementById("btnVozMotivoCalif");
    if (!SpeechRec) {
        if (estEl) estEl.innerText = "Usa Chrome o Edge para dictado por voz, o escribe el motivo.";
        return;
    }
    if (vozCalifRec) {
        detenerVozMotivoCalif();
        return;
    }
    const rec = new SpeechRec();
    rec.lang = "es-MX";
    rec.continuous = false;
    rec.interimResults = true;
    const base = (ta?.value || "").trim();
    vozCalifRec = rec;

    if (btnVoz) {
        btnVoz.innerText = "🔴 Escuchando...";
        btnVoz.style.background = "#b83227";
        btnVoz.style.borderColor = "#b83227";
        btnVoz.style.color = "#ffffff";
    }
    if (estEl) estEl.innerText = "Habla claro cerca del micrófono...";

    rec.onresult = (e) => {
        let trans = "";
        for (let i = 0; i < e.results.length; i++) trans += e.results[i][0].transcript;
        if (ta) ta.value = base ? `${base} ${trans.trim()}` : trans.trim();
    };
    rec.onerror = () => {
        detenerVozMotivoCalif();
        if (estEl) estEl.innerText = "No se pudo capturar el audio. Puedes intentar de nuevo o escribirlo.";
    };
    rec.onend = () => {
        detenerVozMotivoCalif();
        if (estEl) estEl.innerText = "Dictado listo. Revisa y presiona Guardar motivo.";
    };
    try { rec.start(); } catch { detenerVozMotivoCalif(); }
});

document.getElementById("btnGuardarMotivoCalif")?.addEventListener("click", () => {
    if (!califPendienteModal) return;
    detenerVozMotivoCalif();
    const ta = document.getElementById("inputMotivoCalifTexto");
    const estEl = document.getElementById("estadoVozMotivoCalif");
    const motivo = (ta?.value || "").trim();
    if (!motivo) {
        if (estEl) {
            estEl.style.color = "var(--color-error)";
            estEl.innerText = "Escribe o dicta el motivo antes de guardar.";
        }
        ta?.focus();
        return;
    }

    const { folio, nuevaCalif, selectEl, onGuardado } = califPendienteModal;
    if (selectEl) selectEl.dataset.prev = nuevaCalif;
    update(ref(db, `citas_diarias/${folio}`), {
        calif: nuevaCalif,
        comentarios: motivo
    }).then(() => {
        califPendienteModal = null;
        const modal = document.getElementById("modalMotivoCalif");
        if (modal) modal.style.display = "none";
        if (estEl) estEl.style.color = "var(--texto-secundario)";
        if (typeof onGuardado === "function") onGuardado();
    });
});

// Modal de Servicio Completo (clic en resumen recortado)
document.getElementById("areaTrabajo")?.addEventListener("click", (e) => {
    const btnSrv = e.target.closest(".btn-servicio-resumen");
    if (btnSrv && btnSrv.dataset.folioServicio) {
        abrirModalServicioCompleto(btnSrv.dataset.folioServicio);
    }
});

const modalSrvEl = document.getElementById("modalServicioCompleto");
document.getElementById("btnCerrarModalServicio")?.addEventListener("click", () => {
    if (modalSrvEl) modalSrvEl.style.display = "none";
});
modalSrvEl?.addEventListener("click", (e) => {
    if (e.target === modalSrvEl) modalSrvEl.style.display = "none";
});
document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (modalSrvEl && modalSrvEl.style.display === "flex") modalSrvEl.style.display = "none";
    const modalCalif = document.getElementById("modalMotivoCalif");
    if (modalCalif && modalCalif.style.display === "flex") cancelarModalMotivoCalif();
    const modalSleep = document.getElementById("modalSeguimiento");
    if (modalSleep && modalSleep.style.display === "flex") cerrarModalSeguimiento();
});

// Formulario de notas debajo de la tabla
document.getElementById("formNotaAsesor")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const texto = document.getElementById("notaTextoInput").value.trim();
    if (!texto) return;

    const tipo = document.getElementById("notaTipoSelect").value;
    const folio = document.getElementById("notaFolioSelect").value;
    const citaRef = folio ? datosCitasCache[folio] : null;
    const id = String(Date.now());

    const nuevaNota = {
        id,
        ts: Date.now(),
        tipo,
        folio: folio || "",
        cliente: citaRef?.Cliente || "",
        texto,
        autor: ASESOR.nombreCorto,
        fechaStr: new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }),
        hecha: false
    };

    set(ref(db, `notas_asesor/${ASESOR.id}/${id}`), nuevaNota).then(() => {
        document.getElementById("notaTextoInput").value = "";
        document.getElementById("notaFolioSelect").value = "";
    });
});

// Delegación marcar/eliminar notas
document.getElementById("listaNotasAsesor")?.addEventListener("click", (e) => {
    const btnCheck = e.target.closest(".nota-check-btn");
    if (btnCheck) {
        const id = btnCheck.dataset.id;
        const actual = notasAsesorCache[id];
        if (actual) update(ref(db, `notas_asesor/${ASESOR.id}/${id}`), { hecha: !actual.hecha });
        return;
    }
    const btnDel = e.target.closest(".nota-del-btn");
    if (btnDel) {
        const id = btnDel.dataset.id;
        set(ref(db, `notas_asesor/${ASESOR.id}/${id}`), null);
    }
});
// #endregion

// #region 8.3 ALTA RÁPIDA SIN CITA
document.getElementById("btnSinCita").addEventListener("click", () => {
    const rowId = "row-sin-cita";
    if (document.getElementById(rowId)) return;
    cambiarVista("prepiking");
    const tbody = document.getElementById("tbody-prepiking");
    const hoyHora = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    const hoyFecha = obtenerFechaLocalISO();

    tbody.insertAdjacentHTML("afterbegin", `
        <tr id="${rowId}" style="background:var(--fondo-suave);">
            <td style="text-align:center;">—</td>
            <td>
                <div class="celda-apilada">
                    <input type="text" id="${rowId}-hora" placeholder="HH:MM" maxlength="5" value="${hoyHora}" oninput="let v=this.value.replace(/[^0-9]/g,''); if(v.length>2) v=v.slice(0,2)+':'+v.slice(2); this.value=v.slice(0,5);" style="width:66px; text-align:center; font-weight:700;">
                    <input type="text" id="${rowId}-folio" placeholder="Folio *" style="width:76px;">
                    <input type="date" id="${rowId}-fecha" value="${hoyFecha}" style="width:112px;">
                </div>
            </td>
            <td><input type="text" id="${rowId}-cliente" placeholder="Nombre cliente" style="width:120px;"></td>
            <td>
                <div class="celda-apilada">
                    <input type="text" id="${rowId}-vehiculo" placeholder="Vehículo" style="width:105px;">
                    <input type="text" id="${rowId}-placas" placeholder="Placas" class="inp-placas-compacto">
                </div>
            </td>
            <td><input type="text" id="${rowId}-servicio" placeholder="Servicio" style="width:140px;"></td>
            <td colspan="5">
                <button type="button" id="btnSave-${rowId}" class="btn-oscuro" style="height:30px; padding:0 12px; font-size:0.78rem;">Guardar</button>
                <button type="button" onclick="document.getElementById('${rowId}').remove()" class="btn-pildora" style="padding:4px 10px; font-size:0.78rem;">✕</button>
            </td>
        </tr>
    `);

    document.getElementById(`btnSave-${rowId}`).addEventListener("click", () => {
        const f = document.getElementById(`${rowId}-folio`).value.trim().replace(/[.#$\[\]\/]/g, "");
        const h = document.getElementById(`${rowId}-hora`).value.trim();
        const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
        if (!f) return alert("El Folio es obligatorio.");
        if (!timeRegex.test(h)) return alert("Formato de hora inválido (HH:MM).");
        const pDate = document.getElementById(`${rowId}-fecha`).value.split("-");
        const nCita = {
            Folio: f,
            Fecha: `${pDate[2]}/${pDate[1]}/${pDate[0]}`,
            Asesor: ASESOR.nombreOficial,
            Hora: h,
            Cliente: document.getElementById(`${rowId}-cliente`).value.toUpperCase(),
            Vehiculo: document.getElementById(`${rowId}-vehiculo`).value.toUpperCase(),
            VIN: "S/V",
            Placas: document.getElementById(`${rowId}-placas`).value.toUpperCase() || "S/P",
            Servicio: document.getElementById(`${rowId}-servicio`).value.toUpperCase(),
            estatus: "",
            asistio: "",
            timeAsis: "",
            calif: "",
            comentarios: "",
            oculto: false,
            tipo_ingreso: "Sin Cita"
        };
        update(ref(db, `citas_diarias/${f}`), nCita).then(() => {
            document.getElementById(rowId)?.remove();
            asesorPoller.refreshNow({ force: true });
        });
    });
});
// #endregion

// #region 8.4 MÓDULO ADICIONALES VENDIDOS (STOCK REFACCIONES + NUEVO TRABAJO EN TALLER)
const FMT_MXN_ADIC = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });

function limpiarNumParteAdic(raw) {
    return String(raw || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function obtenerMesActualClave() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function asegurarAdicionalesMes(mesForzado = "") {
    const inpMes = document.getElementById("adicMesSelect");
    const mes = mesForzado || adicMesSeleccionado || inpMes?.value || obtenerMesActualClave();
    adicMesSeleccionado = mes;
    if (inpMes && inpMes.value !== mes) inpMes.value = mes;

    if (typeof adicUnsubsActual === "function") {
        try { adicUnsubsActual(); } catch { /* noop */ }
        adicUnsubsActual = null;
    }

    adicUnsubsActual = onValue(ref(db, `adicionales_vendidos/${mes}`), (snap) => {
        datosAdicionalesMesCache = snap.val() || {};
        actualizarBadgeAdicAsesor();
        if (vistaActual === "adicionales") renderizarVistaAdicionales();
    }, (err) => console.error("Error leyendo adicionales_vendidos:", err));
}

function actualizarBadgeAdicAsesor() {
    const badge = document.getElementById("badgeAdicAsesor");
    if (!badge) return;
    const hoyISO = obtenerFechaLocalISO();
    const miosHoy = Object.values(datosAdicionalesMesCache || {}).filter(a =>
        a && a.asesorId === ASESOR.id && a.fechaISO === hoyISO
    ).length;
    badge.textContent = String(miosHoy);
    badge.classList.toggle("oculto", miosHoy === 0);
}

function agregarFilaAdicManual(prefill = {}) {
    const cont = document.getElementById("adicListaManual");
    if (!cont) return;
    const cats = ["Frenos / Balatas", "Llantas", "Batería", "Suspensión", "Bandas", "Alineación / Balanceo", "Mantenimiento", "Mano de Obra", "Otro"];
    const catSel = prefill.categoria || "";
    cont.insertAdjacentHTML("beforeend", `
        <div class="adic-manual-row">
            <select class="adic-m-cat">
                <option value="">Categoría...</option>
                ${cats.map(c => `<option value="${c}" ${c === catSel ? "selected" : ""}>${c}</option>`).join("")}
            </select>
            <input type="text" class="adic-m-desc" list="dictPiezas" value="${escaparHtmlAsesor(prefill.descripcion || "")}" placeholder="Descripción (ej. Balatas del. / Alineación)">
            <input type="text" class="adic-m-np" value="${escaparHtmlAsesor(prefill.numeroParte || "")}" placeholder="No. Parte (opc.)" style="font-family:monospace; text-transform:uppercase;">
            <input type="number" class="adic-m-cant" value="${Number(prefill.cantidad) || 1}" min="1" step="1" title="Cantidad">
            <input type="number" class="adic-m-precio" value="${prefill.precioUnitario ? Number(prefill.precioUnitario).toFixed(2) : ""}" min="0" step="0.01" placeholder="$ Unit." title="Precio unitario opcional">
            <button type="button" class="btn-pildora adic-m-del" style="padding:4px 8px;">✕</button>
        </div>
    `);
    recalcularTotalAdicionalModal();
}

function recalcularTotalAdicionalModal() {
    let total = 0;
    document.querySelectorAll("#adicListaCotizadas .adic-cot-item").forEach(row => {
        const chk = row.querySelector(".adic-c-chk");
        if (!chk || !chk.checked) return;
        const cant = Math.max(1, parseFloat(row.querySelector(".adic-c-cant")?.value) || 1);
        const pUnit = Math.max(0, parseFloat(row.dataset.precio) || 0);
        total += cant * pUnit;
    });
    document.querySelectorAll("#adicListaManual .adic-manual-row").forEach(row => {
        const desc = (row.querySelector(".adic-m-desc")?.value || "").trim();
        const np = (row.querySelector(".adic-m-np")?.value || "").trim();
        if (!desc && !np) return;
        const cant = Math.max(1, parseFloat(row.querySelector(".adic-m-cant")?.value) || 1);
        const pUnit = Math.max(0, parseFloat(row.querySelector(".adic-m-precio")?.value) || 0);
        total += cant * pUnit;
    });
    const el = document.getElementById("adicTotalPreview");
    if (el) el.textContent = `Total estimado: ${FMT_MXN_ADIC.format(total)}`;
}

function abrirModalAdicional(folio) {
    const cita = datosCitasCache[folio];
    if (!cita) {
        mostrarToast("No se encontró esta orden activa.");
        return;
    }
    adicFolioActivo = folio;

    document.getElementById("adicResumenUnidad").innerHTML =
        `<strong>${escaparHtmlAsesor(cita.Cliente || "Cliente")}</strong> · Folio ${escaparHtmlAsesor(folio)} · ${escaparHtmlAsesor(cita.Vehiculo || "")} (${escaparHtmlAsesor(cita.Placas || "S/P")})${cita.VIN ? ` · VIN ${escaparHtmlAsesor(cita.VIN)}` : ""}`;

    // Mostrar adicionales previos ya registrados en esta unidad
    const prevBox = document.getElementById("adicPreviosBox");
    const previos = cita.adicionales_vendidos && typeof cita.adicionales_vendidos === "object"
        ? Object.values(cita.adicionales_vendidos)
        : [];
    if (previos.length > 0 && prevBox) {
        prevBox.classList.remove("oculto");
        prevBox.innerHTML = `<div style="font-size:0.74rem; font-weight:700; color:#166534; margin-bottom:4px;">✅ Ya registrados en esta unidad (${previos.length}):</div>` +
            previos.map(p => {
                const txt = (p.items || []).map(it => `${it.cantidad || 1}x ${it.descripcion || it.numeroParte}`).join(", ");
                return `<div style="font-size:0.73rem; color:#14532d;">• ${escaparHtmlAsesor(p.hora || "")} — ${escaparHtmlAsesor(txt)}</div>`;
            }).join("");
    } else if (prevBox) {
        prevBox.classList.add("oculto");
        prevBox.innerHTML = "";
    }

    // Precargar piezas de la cotización de Refacciones vinculada al VIN
    const cot = (typeof window.obtenerCotizacionPorVin === "function" && cita.VIN)
        ? window.obtenerCotizacionPorVin(cita.VIN, cita.Fecha, "sleeping")
        : null;
    adicCotizacionActiva = cot;

    const cotBox = document.getElementById("adicCotizacionBox");
    const cotList = document.getElementById("adicListaCotizadas");
    const refs = Array.isArray(cot?.refacciones) ? cot.refacciones : [];

    if (refs.length > 0 && cotBox && cotList) {
        cotBox.classList.remove("oculto");
        cotList.innerHTML = refs.map((r, idx) => {
            const np = String(r.numeroParte || "").trim().toUpperCase();
            const desc = String(r.descripcion || "REFACCIÓN").trim();
            const cant = Math.max(1, parseInt(r.cantidad, 10) || 1);
            const pUnit = Number(r.precioUnitario || 0);
            const dispNum = parseInt(r.disponibilidad, 10);
            const conStock = !Number.isNaN(dispNum) && dispNum > 0;
            return `
                <label class="adic-cot-item" data-idx="${idx}" data-np="${escaparHtmlAsesor(np)}" data-desc="${escaparHtmlAsesor(desc)}" data-precio="${pUnit}">
                    <input type="checkbox" class="adic-c-chk" style="width:16px; height:16px; cursor:pointer;">
                    <div style="flex:1; min-width:0;">
                        <div style="font-size:0.78rem; font-weight:700; color:var(--texto-principal);">
                            ${np ? `<code style="font-size:0.73rem; background:#eef2f7; padding:1px 5px; border-radius:4px;">${escaparHtmlAsesor(np)}</code> ` : ""}
                            ${escaparHtmlAsesor(desc)}
                        </div>
                        <div style="font-size:0.71rem; color:var(--texto-secundario);">
                            ${FMT_MXN_ADIC.format(pUnit)} c/u ·
                            <span style="font-weight:700; color:${conStock ? "#166534" : "#b83227"};">${conStock ? `Almacén: ${dispNum} pz` : `Disp: ${escaparHtmlAsesor(r.disponibilidad || "0")}`}</span>
                        </div>
                    </div>
                    <input type="number" class="adic-c-cant" value="${cant}" min="1" step="1" title="Cantidad vendida" style="width:54px; padding:4px; text-align:center; border:1px solid var(--borde-suave); border-radius:7px; font-weight:700;">
                </label>
            `;
        }).join("");
    } else if (cotBox && cotList) {
        cotBox.classList.add("oculto");
        cotList.innerHTML = "";
    }

    const manCont = document.getElementById("adicListaManual");
    if (manCont) {
        manCont.innerHTML = "";
        if (refs.length === 0) agregarFilaAdicManual();
    }

    const chkTaller = document.getElementById("adicEnviarTaller");
    if (chkTaller) chkTaller.checked = true;
    const inpNotas = document.getElementById("adicNotasTaller");
    if (inpNotas) inpNotas.value = "";

    recalcularTotalAdicionalModal();
    document.getElementById("modalAdicional").style.display = "flex";
}

function cerrarModalAdicional() {
    adicFolioActivo = null;
    adicCotizacionActiva = null;
    document.getElementById("modalAdicional").style.display = "none";
}

document.getElementById("btnCancelAdic")?.addEventListener("click", cerrarModalAdicional);
document.getElementById("btnCancelAdicX")?.addEventListener("click", cerrarModalAdicional);
document.getElementById("btnAddFilaAdicManual")?.addEventListener("click", () => agregarFilaAdicManual());
document.getElementById("btnAdicMarcarTodas")?.addEventListener("click", () => {
    const chks = Array.from(document.querySelectorAll("#adicListaCotizadas .adic-c-chk"));
    const todasMarcadas = chks.length > 0 && chks.every(c => c.checked);
    chks.forEach(c => { c.checked = !todasMarcadas; });
    recalcularTotalAdicionalModal();
});
document.getElementById("modalAdicional")?.addEventListener("input", recalcularTotalAdicionalModal);
document.getElementById("modalAdicional")?.addEventListener("change", recalcularTotalAdicionalModal);
document.getElementById("adicListaManual")?.addEventListener("click", (e) => {
    if (e.target.closest(".adic-m-del")) {
        e.target.closest(".adic-manual-row")?.remove();
        recalcularTotalAdicionalModal();
    }
});

document.getElementById("btnGuardarAdic")?.addEventListener("click", async () => {
    if (!adicFolioActivo) return;
    const cita = datosCitasCache[adicFolioActivo];
    if (!cita) return cerrarModalAdicional();

    const items = [];
    document.querySelectorAll("#adicListaCotizadas .adic-cot-item").forEach(row => {
        if (!row.querySelector(".adic-c-chk")?.checked) return;
        const np = String(row.dataset.np || "").trim().toUpperCase();
        const desc = String(row.dataset.desc || "").trim().toUpperCase();
        const cant = Math.max(1, parseInt(row.querySelector(".adic-c-cant")?.value, 10) || 1);
        const pUnit = Math.max(0, parseFloat(row.dataset.precio) || 0);
        items.push({
            origen: "cotizacion",
            categoria: inferirCategoriaPiezaEntrega(desc),
            numeroParte: np,
            cleanSerie: limpiarNumParteAdic(np),
            descripcion: desc,
            cantidad: cant,
            precioUnitario: pUnit,
            importe: Math.round(cant * pUnit * 100) / 100
        });
    });

    document.querySelectorAll("#adicListaManual .adic-manual-row").forEach(row => {
        const cat = row.querySelector(".adic-m-cat")?.value || "Otro";
        const desc = (row.querySelector(".adic-m-desc")?.value || "").trim().toUpperCase();
        const np = (row.querySelector(".adic-m-np")?.value || "").trim().toUpperCase();
        if (!desc && !np) return;
        const cant = Math.max(1, parseInt(row.querySelector(".adic-m-cant")?.value, 10) || 1);
        const pUnit = Math.max(0, parseFloat(row.querySelector(".adic-m-precio")?.value) || 0);
        items.push({
            origen: "manual",
            categoria: cat,
            numeroParte: np,
            cleanSerie: limpiarNumParteAdic(np),
            descripcion: desc || np,
            cantidad: cant,
            precioUnitario: pUnit,
            importe: Math.round(cant * pUnit * 100) / 100
        });
    });

    if (items.length === 0) {
        return alert("Marca al menos una pieza de la cotización o agrega un concepto manual.");
    }

    const btn = document.getElementById("btnGuardarAdic");
    btn.disabled = true;
    btn.textContent = "Guardando...";

    try {
        const ts = Date.now();
        const hoyISO = obtenerFechaLocalISO();
        const mesClave = hoyISO.slice(0, 7);
        const horaStr = new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });
        const fechaStr = new Date().toLocaleString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
        const adicId = `${adicFolioActivo}_ADIC_${ts}`;
        const enviarTaller = Boolean(document.getElementById("adicEnviarTaller")?.checked);
        const notasTaller = (document.getElementById("adicNotasTaller")?.value || "").trim();
        const totalEstimado = Math.round(items.reduce((s, it) => s + (Number(it.importe) || 0), 0) * 100) / 100;
        const piezasConStock = items.filter(it => Boolean(it.cleanSerie)).length;

        const resumenServicio = items
            .map(it => `${it.cantidad > 1 ? `${it.cantidad}x ` : ""}${it.descripcion}`)
            .join(" + ");

        const registroAdic = {
            id: adicId,
            ts,
            fechaISO: hoyISO,
            fechaStr,
            hora: horaStr,
            folio: String(cita.Folio || adicFolioActivo),
            cliente: cita.Cliente || "",
            vehiculo: cita.Vehiculo || "",
            placas: cita.Placas || "S/P",
            vin: cita.VIN || "",
            asesorId: ASESOR.id,
            asesorNombre: ASESOR.nombreCorto,
            cotizacionFolio: adicCotizacionActiva?.folio || "",
            items,
            totalEstimado,
            piezasConStock,
            enviadoTaller: enviarTaller,
            trabajoTallerId: enviarTaller ? adicId : "",
            estado_taller: enviarTaller ? "espera" : "no_aplica",
            notasTaller
        };

        const updates = {
            [`adicionales_vendidos/${mesClave}/${adicId}`]: registroAdic,
            [`citas_diarias/${adicFolioActivo}/adicionales_vendidos/${adicId}`]: {
                id: adicId,
                hora: horaStr,
                ts,
                totalEstimado,
                enviadoTaller: enviarTaller,
                items: items.map(it => ({
                    numeroParte: it.numeroParte,
                    descripcion: it.descripcion,
                    cantidad: it.cantidad,
                    importe: it.importe
                }))
            }
        };

        // 1. Descontar disponibilidad en vivo en Refacciones para cada pieza con No. Parte
        items.forEach((it, idx) => {
            if (!it.cleanSerie) return;
            updates[`consumos_inventario_dia/${hoyISO}/${adicId}_${idx}`] = {
                cleanSerie: it.cleanSerie,
                numeroParte: it.numeroParte,
                descripcion: it.descripcion,
                cantidad: it.cantidad,
                folio: String(cita.Folio || adicFolioActivo),
                vin: cita.VIN || "",
                asesor: ASESOR.nombreCorto,
                asesorId: ASESOR.id,
                adicId,
                ts
            };
        });

        // 2. Crear nuevo trabajo independiente en Tablero de Progreso de Trabajo con los mismos datos de la unidad
        if (enviarTaller) {
            updates[`trabajos_adicionales_taller/${adicId}`] = {
                Folio: String(cita.Folio || adicFolioActivo),
                FolioOrigen: String(cita.Folio || adicFolioActivo),
                adicional_id: adicId,
                adicional_mes: mesClave,
                es_adicional: true,
                Cliente: cita.Cliente || "",
                Vehiculo: cita.Vehiculo || "",
                Placas: cita.Placas || "S/P",
                VIN: cita.VIN || "",
                Asesor: cita.Asesor || ASESOR.nombreOficial,
                Fecha: cita.Fecha || `${hoyISO.slice(8, 10)}/${hoyISO.slice(5, 7)}/${hoyISO.slice(0, 4)}`,
                Hora: horaStr,
                Servicio: `ADICIONAL: ${resumenServicio}`,
                asistio: "Sí",
                oculto: false,
                estado_taller: "",
                tecnico: "",
                categoria: "Reparacion",
                adicional_items: items.map(it => `${it.cantidad > 1 ? `${it.cantidad}x ` : ""}${it.descripcion}`),
                adicional_notas: notasTaller,
                ts_creacion: ts
            };
        }

        await update(ref(db), updates);
        cerrarModalAdicional();
        asesorPoller.refreshNow({ force: true });
        mostrarToast(
            `⚡ Adicional guardado${piezasConStock > 0 ? ` · ${piezasConStock} pieza(s) descontadas en Refacciones` : ""}${enviarTaller ? " · Nuevo trabajo enviado a Taller" : ""}.`
        );
    } catch (err) {
        console.error("Error guardando adicional:", err);
        alert("No se pudo guardar el adicional. Revisa tu conexión.");
    } finally {
        btn.disabled = false;
        btn.textContent = "⚡ Guardar Adicional";
    }
});

function renderizarVistaAdicionales() {
    const tbody = document.getElementById("tbody-adicionales");
    const kpiGrid = document.getElementById("adicKpisGrid");
    if (!tbody) return;

    const lista = Object.values(datosAdicionalesMesCache || {})
        .filter(a => a && a.asesorId === ASESOR.id)
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));

    const totalAdic = lista.length;
    const totalPiezasStock = lista.reduce((s, a) => s + (Number(a.piezasConStock) || 0), 0);
    const totalTaller = lista.filter(a => a.enviadoTaller).length;
    const totalMonto = lista.reduce((s, a) => s + (Number(a.totalEstimado) || 0), 0);

    if (kpiGrid) {
        kpiGrid.innerHTML = `
            <div class="vp-kpi-card"><div class="vp-kpi-label">Adicionales Vendidos</div><div class="vp-kpi-val">${totalAdic}</div><div class="vp-kpi-sub">Mes ${escaparHtmlAsesor(adicMesSeleccionado)}</div></div>
            <div class="vp-kpi-card"><div class="vp-kpi-label">Importe Estimado</div><div class="vp-kpi-val" style="color:var(--color-ok);">${FMT_MXN_ADIC.format(totalMonto)}</div><div class="vp-kpi-sub">Según precios capturados</div></div>
            <div class="vp-kpi-card"><div class="vp-kpi-label">Stock Descontado</div><div class="vp-kpi-val">${totalPiezasStock}</div><div class="vp-kpi-sub">Piezas con No. Parte</div></div>
            <div class="vp-kpi-card"><div class="vp-kpi-label">Enviados a Taller</div><div class="vp-kpi-val">${totalTaller}</div><div class="vp-kpi-sub">Tablero Progreso de Trabajo</div></div>
        `;
    }

    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--texto-secundario); padding:22px;">Aún no tienes adicionales vendidos registrados en ${escaparHtmlAsesor(adicMesSeleccionado)}. Usa el botón <b>⚡ Adic.</b> en cualquier cita.</td></tr>`;
        return;
    }

    const etiquetaTaller = (est) => {
        if (est === "terminado") return `<span style="color:#166534; font-weight:700;">✅ Terminado</span>`;
        if (est === "confirmado") return `<span style="color:#1d4ed8; font-weight:700;">🔧 Trabajando</span>`;
        if (est === "asignado") return `<span style="color:#b45309; font-weight:700;">🕒 Asignado</span>`;
        if (est === "espera") return `<span style="color:#64748b; font-weight:700;">⏳ En espera</span>`;
        return `<span style="color:var(--texto-secundario);">Solo registro</span>`;
    };

    tbody.innerHTML = lista.map(a => {
        const itemsHtml = (a.items || []).map(it =>
            `<div>• <strong>${it.cantidad || 1}x</strong> ${it.numeroParte ? `<code style="font-size:0.72rem;">${escaparHtmlAsesor(it.numeroParte)}</code> ` : ""}${escaparHtmlAsesor(it.descripcion || "")}</div>`
        ).join("");
        return `
            <tr>
                <td><div class="celda-apilada"><strong>${escaparHtmlAsesor((a.fechaStr || "").split(",")[0] || a.fechaISO)}</strong><span class="celda-sub-muted">${escaparHtmlAsesor(a.hora || "")}</span></div></td>
                <td><strong>${escaparHtmlAsesor(a.folio || "")}</strong></td>
                <td><div class="celda-apilada"><strong>${escaparHtmlAsesor(a.cliente || "")}</strong><span class="celda-sub-muted">${escaparHtmlAsesor(a.vehiculo || "")} · ${escaparHtmlAsesor(a.placas || "S/P")}</span></div></td>
                <td style="text-align:left; font-size:0.76rem;">${itemsHtml}</td>
                <td style="font-weight:700; color:var(--color-ok);">${a.totalEstimado > 0 ? FMT_MXN_ADIC.format(a.totalEstimado) : "—"}</td>
                <td style="font-size:0.74rem;">${a.piezasConStock > 0 ? `<span style="color:#166534; font-weight:700;">−${a.piezasConStock} descontada(s)</span>` : "Sin No. Parte"}</td>
                <td style="font-size:0.76rem;">${etiquetaTaller(a.estado_taller)}</td>
            </tr>
        `;
    }).join("");
}

document.getElementById("adicMesSelect")?.addEventListener("change", (e) => {
    asegurarAdicionalesMes(e.target.value);
});

function obtenerPausasPorFolioAsesor(folioStr, trabajoKeyStr = "") {
    const fClean = String(folioStr || "").trim();
    const tClean = String(trabajoKeyStr || "").trim();
    return Object.entries(datosPausasTallerCache || {})
        .filter(([, p]) => p && typeof p === "object")
        .map(([k, p]) => ({ ...p, id: p.id || k }))
        .filter((p) => (fClean && String(p.folio || "").trim() === fClean) || (tClean && String(p.trabajoKey || "").trim() === tClean))
        .sort((a, b) => (b.actualizadoTs || b.ts || 0) - (a.actualizadoTs || a.ts || 0));
}

function renderizarBannerPausasAsesor() {
    const box = document.getElementById("asesorPausasBanner");
    if (!box) return;
    const miRolId = `asesor:${String(ASESOR.id || "jared").toLowerCase()}`;
    const pausasMias = Object.entries(datosPausasTallerCache || {})
        .filter(([, p]) => p && typeof p === "object" && p.estado !== "cerrado")
        .map(([k, p]) => ({ ...p, id: p.id || k }))
        .filter((p) => {
            if (p.asesorId && String(p.asesorId).toLowerCase() === miRolId) return true;
            if (p.asesorNombre && String(p.asesorNombre).toUpperCase().includes(ASESOR.id)) return true;
            const c = p.folio ? datosCitasCache[p.folio] : null;
            if (c && String(c.Asesor || "").toUpperCase().includes(ASESOR.id)) return true;
            const ad = p.trabajoKey ? datosAdicTallerCache[p.trabajoKey] : null;
            if (ad && String(ad.Asesor || "").toUpperCase().includes(ASESOR.id)) return true;
            return false;
        })
        .sort((a, b) => (b.actualizadoTs || b.ts || 0) - (a.actualizadoTs || a.ts || 0));

    if (pausasMias.length === 0) {
        box.classList.add("oculto");
        box.innerHTML = "";
        return;
    }

    box.classList.remove("oculto");
    box.innerHTML = `
        <div style="font-weight:800; color:#9a3412; margin-bottom:4px;">⏸ Avisos de Pausa y Reprogramación de Taller (${pausasMias.length})</div>
        <div style="display:flex; flex-direction:column; gap:4px;">
            ${pausasMias.slice(0, 6).map((p) => {
                const segHoy = p.nuevoHorarioHoy ? ` · 🕒 Encargado reprogramó hoy: <strong>${escapeHtml(p.nuevoHorarioHoy)}</strong>` : "";
                const citasConf = p.estado === "confirmado_citas"
                    ? ` · 📅 Citas confirmó: <strong>${escapeHtml(p.fechaConfirmadaCitas || "")}${p.horaConfirmadaCitas ? ` ${escapeHtml(p.horaConfirmadaCitas)}` : ""}</strong>${p.comentarioCitas ? ` (${escapeHtml(p.comentarioCitas)})` : ""}`
                    : (p.requiereMasTiempoDiagnostico ? ` · ⏳ Solicitado a Citas (${escapeHtml(p.fechaSolicitada || "próx. día")})` : "");
                return `<div>• <strong>#${escapeHtml(p.folio || "-")} ${escapeHtml(p.cliente || "")}</strong> (${escapeHtml(p.vehiculo || "")}) — Motivo: <strong>${escapeHtml(p.motivo || "-")}</strong>${p.comentarioTecnico ? ` ("${escapeHtml(p.comentarioTecnico)}")` : ""}${segHoy}${citasConf}</div>`;
            }).join("")}
        </div>
    `;
}

function nombreTecnicoCorto(id) {
    const k = String(id || "").trim().toLowerCase();
    const mapa = { daniel: "Daniel", jorge: "Jorge", luis: "Luis", jefe: "Jefe de Taller" };
    return mapa[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1) : "Sin asignar");
}

function renderEstatusTallerAsesor(cita) {
    if (!cita) return `<span style="color:var(--texto-secundario);">—</span>`;

    const estado = String(cita.estado_taller || "").trim().toLowerCase();
    const tec = nombreTecnicoCorto(cita.tecnico);
    const hAsig = String(cita.hora_asignacion || "").trim();
    const hIni = String(cita.hora_confirmacion || cita.hora_asignacion || "").trim();
    const hFin = String(cita.hora_termino || "").trim();

    let principalHtml = "";
    if (estado === "terminado") {
        const horas = hIni && hFin ? `${hIni} → ${hFin}` : (hFin ? `Fin ${hFin}` : "Terminado");
        const tip = `Finalizado en Taller · Técnico: ${tec} · Inicio: ${hIni || "-"} · Fin: ${hFin || "-"}`;
        principalHtml = `<span class="est-taller-pill terminado" title="${escaparHtmlAsesor(tip)}">✅ ${escaparHtmlAsesor(horas)}</span>`;
    } else if (estado === "confirmado") {
        const txt = hIni ? `Ini ${hIni}` : "En proceso";
        const tip = `Trabajando en bahía · Técnico: ${tec} · Inicio: ${hIni || "-"}`;
        principalHtml = `<span class="est-taller-pill trabajando" title="${escaparHtmlAsesor(tip)}">🔧 ${escaparHtmlAsesor(txt)}</span>`;
    } else if (estado === "asignado" || cita.tecnico) {
        const txt = hAsig ? `Asig. ${hAsig}` : "Asignado";
        const tip = `Asignado a bahía (por aceptar) · Técnico: ${tec} · Hora: ${hAsig || "-"}`;
        principalHtml = `<span class="est-taller-pill asignado" title="${escaparHtmlAsesor(tip)}">🕒 ${escaparHtmlAsesor(txt)}</span>`;
    } else if (estado === "rechazado") {
        principalHtml = `<span class="est-taller-pill espera" title="Devuelto a Recepción de Taller · Pendiente reasignar">↩ Espera</span>`;
    } else if (cita.asistio === "Sí") {
        principalHtml = `<span class="est-taller-pill espera" title="Unidad recibida · En espera de asignación en Progreso de Trabajo">⏳ Espera</span>`;
    } else {
        principalHtml = `<span style="color:var(--texto-secundario);">${escaparHtmlAsesor(cita.estatus || "—")}</span>`;
    }

    const folioStr = String(cita.Folio || "").trim();
    const pausasFolio = obtenerPausasPorFolioAsesor(folioStr);
    let pausaPill = "";
    if (pausasFolio.length > 0 && pausasFolio[0].estado !== "cerrado") {
        const pz = pausasFolio[0];
        if (pz.estado === "confirmado_citas") {
            pausaPill = `<span class="est-taller-pill adic-sub" style="background:#dcfce7; color:#166534;" title="Citas confirmó espacio para diagnóstico extendido">📅 ${escaparHtmlAsesor(pz.fechaConfirmadaCitas || "Confirmado")}${pz.horaConfirmadaCitas ? ` ${escaparHtmlAsesor(pz.horaConfirmadaCitas)}` : ""}</span>`;
        } else if (pz.nuevoHorarioHoy) {
            pausaPill = `<span class="est-taller-pill adic-sub asignado" title="Motivo: ${escaparHtmlAsesor(pz.motivo || "")}">🕒 Reprog. ${escaparHtmlAsesor(pz.nuevoHorarioHoy)}</span>`;
        } else {
            pausaPill = `<span class="est-taller-pill adic-sub" style="background:#fee2e2; color:#991b1b;" title="${escaparHtmlAsesor(pz.comentarioTecnico || pz.motivo || "")}">⏸ ${escaparHtmlAsesor(pz.motivo || "Pausado")}</span>`;
        }
    }

    // Si tiene trabajos adicionales activos/terminados en Progreso de Trabajo, mostrar avance compacto debajo
    const adicTrabajos = folioStr
        ? Object.values(datosAdicTallerCache || {})
            .filter(t => t && !t.oculto && t.estado_taller !== "archivado" && String(t.FolioOrigen || t.Folio || "").trim() === folioStr)
            .sort((a, b) => (b.ts_creacion || 0) - (a.ts_creacion || 0))
        : [];

    if (adicTrabajos.length === 0) {
        return pausaPill ? `<div class="est-taller-stack">${principalHtml}${pausaPill}</div>` : principalHtml;
    }

    const ult = adicTrabajos[0];
    const estA = String(ult.estado_taller || "").trim().toLowerCase();
    const tecA = nombreTecnicoCorto(ult.tecnico);
    const iniA = String(ult.hora_confirmacion || ult.hora_asignacion || "").trim();
    const finA = String(ult.hora_termino || "").trim();
    let adicPill = "";
    if (estA === "terminado") {
        const hrsA = iniA && finA ? `${iniA}→${finA}` : (finA || "Fin");
        adicPill = `<span class="est-taller-pill adic-sub terminado" title="Adicional terminado · Técnico: ${escaparHtmlAsesor(tecA)} · ${escaparHtmlAsesor(ult.Servicio || "")}">⚡✅ ${escaparHtmlAsesor(hrsA)}</span>`;
    } else if (estA === "confirmado") {
        adicPill = `<span class="est-taller-pill adic-sub trabajando" title="Adicional en proceso · Técnico: ${escaparHtmlAsesor(tecA)} · Inicio: ${escaparHtmlAsesor(iniA || "-")}">⚡🔧 ${escaparHtmlAsesor(iniA || "En bahía")}</span>`;
    } else if (estA === "asignado" || ult.tecnico) {
        adicPill = `<span class="est-taller-pill adic-sub asignado" title="Adicional asignado · Técnico: ${escaparHtmlAsesor(tecA)}">⚡🕒 ${escaparHtmlAsesor(ult.hora_asignacion || "Asig.")}</span>`;
    } else {
        adicPill = `<span class="est-taller-pill adic-sub espera" title="Adicional en espera de bahía · ${escaparHtmlAsesor(ult.Servicio || "")}">⚡⏳ Espera</span>`;
    }

    return `<div class="est-taller-stack">${principalHtml}${pausaPill}${adicPill}</div>`;
}
// #endregion

// #endregion