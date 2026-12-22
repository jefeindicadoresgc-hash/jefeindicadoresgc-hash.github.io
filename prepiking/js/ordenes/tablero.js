// Orquestador principal de Control de Órdenes (estado, filtros, ordenamiento y sync Firebase)
import {
    dbOrdenes,
    ref,
    onValue,
    onChildAdded,
    onChildChanged,
    onChildRemoved,
    query,
    limitToLast,
    get
} from "../core/firebase-ordenes.js";
import {
    METADATOS_SECCIONES,
    TODAS_LAS_SECCIONES,
    ESTATUS_PIEZA,
    moneyFormat,
    asegurarEstilosOrdenes,
    escaparHtml,
    normalizarTexto,
    parseFechaModOrden,
    getPastelColor,
    obtenerImporteFila,
    extraerPlacasFila,
    extraerVinFila,
    copiarTablaHtml,
    mostrarToast
} from "../core/utils-ordenes.js";
import {
    cargarCacheExcelLocal,
    obtenerExcelDesdeNube,
    subirExcelANube,
    exportarOrdenesVisiblesAExcel
} from "./excel.js";
import { renderizarAlertaLepaAdmin, renderizarPresionOrdenesSinComentario } from "./alerta-lepa.js";
import { montarCapaFlotanteOrdenes } from "./modales.js";
import {
    SVG_FILTRO,
    htmlEstructuraBaseOrdenes,
    htmlPanelSiniestrosComision,
    htmlVistaPorCancelar,
    htmlTablaResumenEjecutivo,
    htmlCeldaEstatus,
    htmlTablaSeccion
} from "./plantillas.js";
import {
    guardarNotaOrden,
    regresarOrdenDesdeCancelacion,
    actualizarEstatusPieza,
    confirmarLlegadaPiezaRefacciones,
    confirmarLlegadaIncompletaRefacciones,
    programarCitaOrden,
    publicarAvisoGeneral,
    eliminarAvisoGeneral
} from "./acciones.js";
import {
    MOTIVOS_CANCELACION,
    esSeguimientoCancelar,
    extraerAsesorCompletoFila,
    extraerFechaAperturaFila,
    parsearFechaExcelFlexible,
    construirIndiceVinOrdenesAbiertas,
    evaluarOrdenCancelacion,
    descargarFormatoCancelacionExcel
} from "./cancelaciones.js";

export function montarModuloOrdenes(contenedor, configInicial = {}) {
    if (!contenedor) return null;
    asegurarEstilosOrdenes();

    const cfg = {
        nombre: configInicial.nombre || "Usuario",
        clave: configInicial.clave || "",
        rol: configInicial.rol || "Asesor",
        esAdmin: Boolean(configInicial.esAdmin),
        esSuperAdmin: Boolean(configInicial.esSuperAdmin),
        esRefacciones: Boolean(configInicial.esRefacciones || configInicial.rol === "Refacciones" || String(configInicial.clave || "").toUpperCase() === "YCD0"),
        modoCitas: Boolean(configInicial.modoCitas),
        seccionesVisibles: Array.isArray(configInicial.seccionesVisibles)
            ? [...configInicial.seccionesVisibles]
            : (configInicial.esAdmin ? [...TODAS_LAS_SECCIONES] : []),
        seccionesEditables: Array.isArray(configInicial.seccionesEditables)
            ? [...configInicial.seccionesEditables]
            : (configInicial.esAdmin ? [...TODAS_LAS_SECCIONES] : []),
        seccionesPedido: Array.isArray(configInicial.seccionesPedido) ? [...configInicial.seccionesPedido] : null,
        filtrarPorAsesor: configInicial.filtrarPorAsesor ? normalizarTexto(configInicial.filtrarPorAsesor) : "",
        mostrarResumenEjecutivo: configInicial.mostrarResumenEjecutivo !== undefined
            ? Boolean(configInicial.mostrarResumenEjecutivo)
            : Boolean(configInicial.esAdmin),
        sincronizarPerfilFirebase: Boolean(configInicial.sincronizarPerfilFirebase),
        ocultarPresionWidget: Boolean(configInicial.ocultarPresionWidget),
        onStatsChange: typeof configInicial.onStatsChange === "function" ? configInicial.onStatsChange : null,
        onOrdenesLepaUpdate: typeof configInicial.onOrdenesLepaUpdate === "function" ? configInicial.onOrdenesLepaUpdate : null,
        onMensajeOrden: typeof configInicial.onMensajeOrden === "function" ? configInicial.onMensajeOrden : null,
        onPerfilActualizado: typeof configInicial.onPerfilActualizado === "function" ? configInicial.onPerfilActualizado : null
    };

    const STORAGE_FILTROS_KEY = `hyundai_ordenes_filtros_${normalizarTexto(cfg.clave || cfg.nombre).replace(/\s+/g, "_")}`;

    let rawExcelData = null;
    let excelFechaCargada = "";
    let dbNotas = {};
    let dbUsuarios = {};
    let datosGlobales = null;
    let indiceOrdenesVisibles = new Map();
    let avisosColapsados = true;
    let avisosSuscritos = false;
    let usuariosSuscritos = false;
    let siniestrosComisionSuscrito = false;
    let dataSiniestrosComision = null;
    let mesSiniestrosSeleccionado = "";
    let siniestrosComisionColapsado = Boolean(cfg.esAdmin);
    let adminTabActivo = "activas"; // "activas" | "cancelar"
    let listaPorCancelar = [];
    let ultimoGlobalStats = null;
    let ultimoSinCom3d = [];
    const seleccionCancelacion = new Set();
    const seleccionCancelacionDesmarcadas = new Set();
    const overridesCancelacion = new Map();
    let timerDatalist = null;

    const ordenPorSeccion = {};
    let ordenGlobal = { campo: "dias", dir: "desc" };
    const filtrosRapidos = { busqueda: "", asesor: "", semaforo: "todos", estatus: "todos" };
    let filtrosSeguimientoPorSeccion = {};
    const seccionesAbiertas = new Set();
    let aperturaInicialResuelta = false;

    try {
        const guardado = localStorage.getItem(STORAGE_FILTROS_KEY);
        if (guardado) {
            const parsed = JSON.parse(guardado);
            for (const k in parsed) {
                if (Array.isArray(parsed[k])) filtrosSeguimientoPorSeccion[k] = new Set(parsed[k]);
            }
        }
    } catch { /* sin filtros previos */ }

    const puedePonerEnPedido = (letra) => {
        if (cfg.esRefacciones || cfg.modoCitas || cfg.rol === "Visor") return false;
        if (cfg.esAdmin) return true;
        if (Array.isArray(cfg.seccionesPedido)) return cfg.seccionesPedido.includes(letra);
        return (letra === "A" || letra === "G" || letra === "N") && cfg.seccionesEditables.includes(letra);
    };

    contenedor.innerHTML = htmlEstructuraBaseOrdenes();

    const q = (sel) => contenedor.querySelector(sel);
    const elUltimaCarga = q("#ord-ultima-carga");
    const elScopePill = q("#ord-scope-pill");
    const elCajaExcel = q("#ord-caja-excel");
    const elInputExcel = q("#ord-input-excel");
    const elBtnActivity = q("#ord-btn-activity");
    const elBtnSettings = q("#ord-btn-settings");
    const elBtnExport = q("#ord-btn-export");
    const elBtnToggleAvisos = q("#ord-btn-toggle-avisos");
    const elAvisosCount = q("#ord-avisos-count");
    const elActivityPanel = q("#ord-activity-panel");
    const elActivityTbody = q("#ord-activity-tbody");
    const elAvisosPanel = q("#ord-avisos-panel");
    const elAvisosLista = q("#ord-avisos-lista");
    const elNuevoAviso = q("#ord-nuevo-aviso");
    const elBtnEnviarAviso = q("#ord-btn-enviar-aviso");
    const elControlsBar = q("#ord-controls-bar");
    const elCtrlBuscar = q("#ord-ctrl-buscar");
    const elCtrlAsesorWrap = q("#ord-ctrl-asesor-wrap");
    const elCtrlAsesor = q("#ord-ctrl-asesor");
    const elCtrlSemaforo = q("#ord-ctrl-semaforo");
    const elCtrlEstatusWrap = q("#ord-ctrl-estatus-wrap");
    const elCtrlEstatus = q("#ord-ctrl-estatus");
    const elCtrlOrdenar = q("#ord-ctrl-ordenar");
    const elBtnToggleAll = q("#ord-btn-toggle-all");
    const elBtnResetCtrl = q("#ord-btn-reset-ctrl");
    const elFilterBanner = q("#ord-filter-banner");
    const elFiltrosSeccion = q("#ord-filtros-seccion");
    const elFiltrosCount = q("#ord-filtros-count");
    const elEmptyState = q("#ord-empty-state");
    const elEmptyTitle = q("#ord-empty-title");
    const elEmptySub = q("#ord-empty-sub");
    const elSummaryPanel = q("#ord-summary-panel");
    const elAdminSubtabs = q("#ord-admin-subtabs");
    const elTabActivasCount = q("#ord-tab-count-activas");
    const elTabCancelarCount = q("#ord-tab-count-cancelar");
    const elCancelacionesPanel = q("#ord-cancelaciones-panel");
    const elSiniestrosComisionPanel = q("#ord-siniestros-comision-panel");
    const elKpiTotalLabel = q("#ord-kpi-total-label");
    const elResumenSection = q("#ord-resumen-section");
    const elResumenContainer = q("#ord-resumen-container");
    const elDashboard = q("#ord-dashboard");
    const elListComentarios = q("#ord-list-comentarios");
    const elListObservaciones = q("#ord-list-observaciones");

    function aplicarControlesPorRol() {
        elCajaExcel.classList.toggle("oculto", !cfg.esAdmin);
        elBtnActivity.classList.toggle("oculto", !cfg.esAdmin);
        elBtnSettings.classList.toggle("oculto", !cfg.esAdmin);
        elAdminSubtabs?.classList.toggle("oculto", !cfg.esAdmin);
        if (!cfg.esAdmin) {
            elActivityPanel.classList.add("oculto");
            adminTabActivo = "activas";
            elCancelacionesPanel?.classList.add("oculto");
        }

        elCtrlAsesorWrap.classList.toggle("oculto", Boolean(cfg.filtrarPorAsesor));
        elCtrlEstatusWrap.classList.toggle("oculto", cfg.esRefacciones || cfg.modoCitas);

        if (cfg.esAdmin) {
            elScopePill.textContent = "Vista completa · Administrador";
            elKpiTotalLabel.textContent = "Total Órdenes";
        } else if (cfg.esRefacciones) {
            elScopePill.textContent = "Refacciones · Solo órdenes En Pedido";
            elKpiTotalLabel.textContent = "Pendientes en Pedido";
        } else if (cfg.modoCitas) {
            elScopePill.textContent = "Por Citar · Normales (N) y Garantías (G) con Pieza Llegó";
            elKpiTotalLabel.textContent = "Listas para Citar";
        } else {
            const nombresSec = cfg.seccionesVisibles.map(k => METADATOS_SECCIONES[k]?.titulo || k);
            const prefijo = cfg.filtrarPorAsesor ? `Solo órdenes de ${cfg.nombre} · ` : "";
            elScopePill.textContent = nombresSec.length > 0 ? `${prefijo}${nombresSec.join(", ")}` : "Sin secciones asignadas";
            elKpiTotalLabel.textContent = "Total Órdenes";
        }
        actualizarVisibilidadComisionSiniestros();
    }

    function tieneAccesoComisionSiniestros() {
        return cfg.esAdmin || (!cfg.esRefacciones && !cfg.modoCitas && cfg.seccionesVisibles.includes("A"));
    }

    function renderizarComisionSiniestros() {
        if (!elSiniestrosComisionPanel) return;
        if (!tieneAccesoComisionSiniestros()) {
            elSiniestrosComisionPanel.classList.add("oculto");
            elSiniestrosComisionPanel.innerHTML = "";
            return;
        }

        const mesesObj = dataSiniestrosComision?.meses || {};
        const mesesDisponibles = Object.entries(mesesObj)
            .filter(([, v]) => v && typeof v === "object")
            .map(([clave, v]) => ({
                clave,
                etiqueta: `${v.mesNombre || v.mes || ""} ${v.anio || ""}`.trim() || clave,
                ts: Number(v.ts) || 0
            }))
            .sort((a, b) => b.clave.localeCompare(a.clave));

        const claveActual = dataSiniestrosComision?.actual?.claveMes || "";
        if (!mesSiniestrosSeleccionado || (mesesDisponibles.length > 0 && !mesesObj[mesSiniestrosSeleccionado])) {
            mesSiniestrosSeleccionado = (claveActual && mesesObj[claveActual])
                ? claveActual
                : (mesesDisponibles[0]?.clave || claveActual);
        }

        const registro = (mesSiniestrosSeleccionado && mesesObj[mesSiniestrosSeleccionado])
            || dataSiniestrosComision?.actual
            || null;

        elSiniestrosComisionPanel.classList.remove("oculto");
        elSiniestrosComisionPanel.innerHTML = htmlPanelSiniestrosComision({
            registro,
            mesesDisponibles,
            claveSeleccionada: mesSiniestrosSeleccionado,
            esAdmin: cfg.esAdmin,
            colapsado: siniestrosComisionColapsado
        });
        emitirSnapshotLepaOrdenes();
    }

    function emitirSnapshotLepaOrdenes() {
        if (!cfg.onOrdenesLepaUpdate || !ultimoGlobalStats) return;
        const mesesObj = dataSiniestrosComision?.meses || {};
        const regSin = (mesSiniestrosSeleccionado && mesesObj[mesSiniestrosSeleccionado])
            || dataSiniestrosComision?.actual
            || null;
        cfg.onOrdenesLepaUpdate({
            nombre: cfg.nombre,
            ordenes: [...indiceOrdenesVisibles.values()],
            stats: ultimoGlobalStats,
            sinCom3d: ultimoSinCom3d,
            comisionSiniestros: regSin,
            onFiltrarSinCom: () => {
                filtrosRapidos.estatus = "__SIN_COM_3D__";
                elCtrlEstatus.value = "__SIN_COM_3D__";
                if (rawExcelData) analizarDatos(rawExcelData);
            }
        });
    }

    function actualizarVisibilidadComisionSiniestros() {
        if (!elSiniestrosComisionPanel) return;
        if (!tieneAccesoComisionSiniestros()) {
            elSiniestrosComisionPanel.classList.add("oculto");
            return;
        }
        if (!siniestrosComisionSuscrito) {
            siniestrosComisionSuscrito = true;
            onValue(ref(dbOrdenes, "rentabilidad_siniestros"), (snap) => {
                dataSiniestrosComision = snap.val() || null;
                renderizarComisionSiniestros();
            }, (err) => console.warn("No se pudo leer rentabilidad_siniestros:", err));
        } else {
            renderizarComisionSiniestros();
        }
    }
    aplicarControlesPorRol();

    function leerDatosNota(orden) {
        const n = dbNotas?.[orden];
        return {
            comentario: n?.comentario || "",
            comentario_previo_cancelar: n?.comentario_previo_cancelar || "",
            fecha_marcado_cancelar: n?.fecha_marcado_cancelar || "",
            observaciones: n?.observaciones || "",
            fecha: n?.fecha || "",
            modificado_por: n?.modificado_por || "",
            estatus_pieza: n?.estatus_pieza || "",
            fecha_pedido: n?.fecha_pedido || "",
            fecha_llegada_pieza: n?.fecha_llegada_pieza || "",
            confirmado_por: n?.confirmado_por || "",
            fecha_incompleto: n?.fecha_incompleto || "",
            incompleto_por: n?.incompleto_por || "",
            detalle_incompleto: n?.detalle_incompleto || "",
            fecha_cita: n?.fecha_cita || "",
            llegada_verificada_fecha: n?.llegada_verificada_fecha || ""
        };
    }

    function filaPerteneceAlUsuario(fila, letra, notas) {
        if (cfg.esRefacciones) {
            return notas.estatus_pieza === ESTATUS_PIEZA.EN_PEDIDO
                || (letra === "A" && notas.estatus_pieza === ESTATUS_PIEZA.PIEZA_INCOMPLETA);
        }
        if (cfg.modoCitas) return (letra === "N" || letra === "G") && notas.estatus_pieza === ESTATUS_PIEZA.PIEZA_LLEGO;
        if (!cfg.esAdmin && !cfg.seccionesVisibles.includes(letra)) return false;
        if (cfg.filtrarPorAsesor && !normalizarTexto(fila["Asesor"] || "").includes(cfg.filtrarPorAsesor)) return false;
        return true;
    }

    function obtenerOrdenSecciones() {
        if (cfg.esAdmin || cfg.esRefacciones) return [...TODAS_LAS_SECCIONES];
        if (cfg.modoCitas) return ["N", "G"];
        return cfg.seccionesVisibles.filter(k => Boolean(METADATOS_SECCIONES[k]));
    }

    function ordenarListaOrdenes(ordenes, sortCfg) {
        const mult = sortCfg.dir === "asc" ? 1 : -1;
        ordenes.sort((a, b) => {
            if (sortCfg.campo === "asesor") {
                const cmp = a.asesor.localeCompare(b.asesor);
                return cmp !== 0 ? cmp * mult : b.dias - a.dias;
            }
            if (sortCfg.campo === "fecha") {
                const cmp = (a.fecha_mod_ts || 0) - (b.fecha_mod_ts || 0);
                return cmp !== 0 ? cmp * mult : b.dias - a.dias;
            }
            if (sortCfg.campo === "importe") return (a.importe - b.importe) * mult;
            return (a.dias - b.dias) * mult;
        });
    }

    function actualizarBannersYSelectores(asesoresSet) {
        const hayRapido = Boolean(filtrosRapidos.busqueda || filtrosRapidos.asesor || filtrosRapidos.semaforo !== "todos" || filtrosRapidos.estatus !== "todos");
        elBtnResetCtrl.classList.toggle("oculto", !hayRapido);

        let total = 0;
        const secs = [];
        const permitidas = new Set(obtenerOrdenSecciones());
        for (const k in filtrosSeguimientoPorSeccion) {
            if (permitidas.has(k) && filtrosSeguimientoPorSeccion[k]?.size > 0) {
                total += filtrosSeguimientoPorSeccion[k].size;
                secs.push(METADATOS_SECCIONES[k]?.titulo || k);
            }
        }
        if (total > 0) {
            elFiltrosCount.textContent = String(total);
            elFiltrosSeccion.textContent = secs.join(", ");
            elFilterBanner.classList.remove("oculto");
        } else {
            elFilterBanner.classList.add("oculto");
        }

        const ordenados = [...asesoresSet].sort((a, b) => a.localeCompare(b));
        elCtrlAsesor.innerHTML = `<option value="">Todos los asesores</option>` +
            ordenados.map(a => `<option value="${escaparHtml(a)}" ${filtrosRapidos.asesor === a ? "selected" : ""}>${escaparHtml(a)}</option>`).join("");
    }

    function programarDatalist() {
        clearTimeout(timerDatalist);
        timerDatalist = setTimeout(() => {
            const com = new Set();
            const obs = new Set();
            indiceOrdenesVisibles.forEach(item => {
                if (item.comentario) com.add(item.comentario);
                if (item.observaciones) obs.add(item.observaciones);
            });
            elListComentarios.innerHTML = [...com].map(c => `<option value="${escaparHtml(c)}">`).join("");
            elListObservaciones.innerHTML = [...obs].map(o => `<option value="${escaparHtml(o)}">`).join("");
        }, 250);
    }

    function analizarDatos(datos, preventRender = false) {
        const secciones = {};
        TODAS_LAS_SECCIONES.forEach(k => {
            secciones[k] = {
                titulo: METADATOS_SECCIONES[k].titulo,
                ordenes: [], total: 0,
                countOk: 0, countWarn: 0, countAlert: 0, countBO: 0,
                moneyOk: 0, moneyWarn: 0, moneyAlert: 0, moneyBO: 0
            };
        });

        const global = { total: 0, ok: 0, warn: 0, alert: 0, bo: 0, dinero: 0, dineroOk: 0, dineroWarn: 0, dineroAlert: 0, dineroBO: 0 };
        const asesoresSet = new Set();
        const ordenesSinCom3d = [];
        const busqNorm = normalizarTexto(filtrosRapidos.busqueda);
        indiceOrdenesVisibles = new Map();

        const indiceVin = cfg.esAdmin ? construirIndiceVinOrdenesAbiertas(datos, extraerVinFila) : null;
        const nuevasPorCancelar = [];

        datos.forEach(fila => {
            const orden = String(fila["Orden"] || "").trim().toUpperCase();
            if (orden.length <= 1) return;
            const letra = orden.charAt(0);
            const sec = secciones[letra];
            if (!sec) return;

            const notas = leerDatosNota(orden);
            if (!filaPerteneceAlUsuario(fila, letra, notas)) return;

            const dias = parseFloat(fila["Dias"]) || 0;
            const importe = obtenerImporteFila(fila);
            const placas = extraerPlacasFila(fila);
            const vin = extraerVinFila(fila);
            const nombreCliente = String(fila["Nombre"] || "Sin Nombre");

            // Para Admin (Miguel YCA0 / 2099): separar órdenes con "cancelar" en Seguimiento a su pestaña dedicada
            if (cfg.esAdmin && esSeguimientoCancelar(notas.comentario)) {
                const apertura = extraerFechaAperturaFila(fila, dias);
                const asesorCompleto = extraerAsesorCompletoFila(fila);
                const baseItem = {
                    orden,
                    letra,
                    seccionTitulo: METADATOS_SECCIONES[letra]?.titulo || letra,
                    nombre: nombreCliente,
                    asesor: asesorCompleto.substring(0, 22),
                    asesorCompleto,
                    vin,
                    dias,
                    importe,
                    comentario: notas.comentario,
                    comentario_previo_cancelar: notas.comentario_previo_cancelar || "",
                    fecha_marcado_cancelar: notas.fecha_marcado_cancelar || "",
                    observaciones: notas.observaciones,
                    fecha_apertura_obj: apertura.dateObj,
                    fechaAperturaObj: apertura.dateObj,
                    fechaAperturaDmy: apertura.textoDmy,
                    fechaAperturaOrigen: apertura.origen
                };
                const evalAuto = evaluarOrdenCancelacion(baseItem, indiceVin);
                const ov = overridesCancelacion.get(orden);
                const motivoFinal = ov?.motivo || evalAuto.motivo;
                const ordenSustFinal = ov?.ordenSustituye !== undefined ? ov.ordenSustituye : evalAuto.ordenSustituye;
                const fechaNuevaDmyFinal = ov?.fechaNuevaOrdenDmy !== undefined ? ov.fechaNuevaOrdenDmy : evalAuto.fechaNuevaOrdenDmy;
                const fechaNuevaObjFinal = ov?.fechaNuevaOrdenDmy !== undefined
                    ? parsearFechaExcelFlexible(ov.fechaNuevaOrdenDmy)
                    : evalAuto.fechaNuevaOrdenObj;

                nuevasPorCancelar.push({
                    ...baseItem,
                    motivo: motivoFinal,
                    ordenSustituye: ordenSustFinal,
                    fechaNuevaOrdenDmy: fechaNuevaDmyFinal,
                    fechaNuevaOrdenObj: fechaNuevaObjFinal,
                    autoDetectadoSustitucion: Boolean(evalAuto.ordenSustituye)
                });

                if (!seleccionCancelacionDesmarcadas.has(orden)) {
                    seleccionCancelacion.add(orden);
                }
                return;
            }

            const asesorLimpio = String(fila["Asesor"] || "No Asignado").replace(/^\d+\s*ASE-\s*/i, "").trim().substring(0, 22);
            asesoresSet.add(asesorLimpio);

            const estatusFiltro = notas.comentario ? notas.comentario.trim() : "(Vacío)";
            if ((filtrosSeguimientoPorSeccion[letra] || new Set()).has(estatusFiltro)) return;

            const semaforo = estatusFiltro.toUpperCase() === "BO" ? "bo" : (dias >= 30 ? "rojo" : (dias >= 15 ? "amarillo" : "verde"));

            // Contabilizar órdenes con >= 3 días sin comentario para presión operativa de Lepa
            const sinComentario = !String(notas.observaciones || "").trim();
            if (dias >= 3 && sinComentario) {
                ordenesSinCom3d.push({ orden, nombre: nombreCliente, dias, letra });
            }

            if (filtrosRapidos.asesor && asesorLimpio !== filtrosRapidos.asesor) return;
            if (filtrosRapidos.semaforo !== "todos" && semaforo !== filtrosRapidos.semaforo) return;
            if (filtrosRapidos.estatus !== "todos") {
                if (filtrosRapidos.estatus === "__SIN_COM_3D__" && !(dias >= 3 && sinComentario)) return;
                if (filtrosRapidos.estatus === "__VACIO__" && notas.estatus_pieza) return;
                if (filtrosRapidos.estatus !== "__VACIO__" && filtrosRapidos.estatus !== "__SIN_COM_3D__" && notas.estatus_pieza !== filtrosRapidos.estatus) return;
            }
            if (busqNorm) {
                const hay = `${orden} ${normalizarTexto(nombreCliente)} ${normalizarTexto(placas)} ${normalizarTexto(vin)} ${normalizarTexto(asesorLimpio)} ${normalizarTexto(notas.comentario)} ${normalizarTexto(notas.observaciones)}`;
                if (!hay.includes(busqNorm)) return;
            }

            const registro = {
                orden, letra, nombre: nombreCliente, asesor: asesorLimpio, placas, vin, dias, importe, semaforo,
                comentario: notas.comentario, observaciones: notas.observaciones, autor: notas.modificado_por,
                fecha_mod: notas.fecha, fecha_mod_ts: parseFechaModOrden(notas.fecha),
                estatus_pieza: notas.estatus_pieza, fecha_pedido: notas.fecha_pedido,
                fecha_llegada_pieza: notas.fecha_llegada_pieza, confirmado_por: notas.confirmado_por,
                fecha_incompleto: notas.fecha_incompleto, incompleto_por: notas.incompleto_por,
                detalle_incompleto: notas.detalle_incompleto,
                fecha_cita: notas.fecha_cita, llegada_verificada_fecha: notas.llegada_verificada_fecha
            };

            sec.ordenes.push(registro);
            indiceOrdenesVisibles.set(orden, registro);

            sec.total += importe;
            global.total++;
            global.dinero += importe;
            if (semaforo === "bo") { sec.countBO++; sec.moneyBO += importe; global.bo++; global.dineroBO += importe; }
            else if (semaforo === "rojo") { sec.countAlert++; sec.moneyAlert += importe; global.alert++; global.dineroAlert += importe; }
            else if (semaforo === "amarillo") { sec.countWarn++; sec.moneyWarn += importe; global.warn++; global.dineroWarn += importe; }
            else { sec.countOk++; sec.moneyOk += importe; global.ok++; global.dineroOk += importe; }
        });

        nuevasPorCancelar.sort((a, b) => b.dias - a.dias);
        listaPorCancelar = nuevasPorCancelar;
        const setActivasCancel = new Set(listaPorCancelar.map(x => x.orden));
        for (const ord of [...seleccionCancelacion]) {
            if (!setActivasCancel.has(ord)) seleccionCancelacion.delete(ord);
        }

        if (elTabActivasCount) elTabActivasCount.textContent = String(global.total);
        if (elTabCancelarCount) elTabCancelarCount.textContent = String(listaPorCancelar.length);
        q("#ord-subtab-cancelar")?.classList.toggle("has-cancel", listaPorCancelar.length > 0);

        datosGlobales = secciones;
        actualizarBannersYSelectores(asesoresSet);

        q("#ord-kpi-total").textContent = String(global.total);
        q("#ord-kpi-ok").textContent = String(global.ok);
        q("#ord-kpi-warn").textContent = String(global.warn);
        q("#ord-kpi-alert").textContent = String(global.alert);
        q("#ord-kpi-bo").textContent = String(global.bo);
        q("#ord-kpi-money").textContent = moneyFormat.format(global.dinero);
        q("#ord-kpi-money-sub").innerHTML =
            `<span style="color:var(--color-error); font-weight:700;">${moneyFormat.format(global.dineroAlert)}</span> crítico · ` +
            `<span style="color:#6d28d9; font-weight:700;">${moneyFormat.format(global.dineroBO)}</span> en BO`;

        cfg.onStatsChange?.({ total: global.total, criticas: global.alert, bo: global.bo });

        if (cfg.esAdmin && adminTabActivo === "cancelar") {
            elSummaryPanel.classList.add("oculto");
            elResumenSection.classList.add("oculto");
            elControlsBar.classList.add("oculto");
            elFilterBanner.classList.add("oculto");
            elEmptyState.classList.add("oculto");
            elDashboard.classList.add("oculto");
            renderizarVistaPorCancelar();
        } else {
            elCancelacionesPanel?.classList.add("oculto");
            elDashboard.classList.remove("oculto");
            elSummaryPanel.classList.remove("oculto");
            elControlsBar.classList.remove("oculto");

            if (cfg.mostrarResumenEjecutivo && cfg.esAdmin) {
                elResumenSection.classList.remove("oculto");
                elResumenContainer.innerHTML = htmlTablaResumenEjecutivo(secciones, global);
            } else {
                elResumenSection.classList.add("oculto");
            }

            programarDatalist();
            if (!preventRender) renderizarTablero(secciones);
        }

        ultimoGlobalStats = global;
        ultimoSinCom3d = [...ordenesSinCom3d].sort((a, b) => b.dias - a.dias);
        emitirSnapshotLepaOrdenes();

        // Guardar resumen ligero para Lepa en Prepiking + presionar si hay órdenes >= 3 días sin comentar
        if (!cfg.esAdmin && !cfg.esRefacciones && !cfg.modoCitas && cfg.rol !== "Visor") {
            const claveResumen = normalizarTexto(cfg.filtrarPorAsesor || cfg.clave || cfg.nombre);
            try {
                localStorage.setItem(`lepa_ordenes_sin_com_${claveResumen}`, JSON.stringify({
                    total: ordenesSinCom3d.length,
                    top: ultimoSinCom3d.slice(0, 3),
                    ts: Date.now()
                }));
            } catch { /* sin storage */ }

            if (!cfg.ocultarPresionWidget) {
                renderizarPresionOrdenesSinComentario({
                    ordenesSinCom: ordenesSinCom3d,
                    nombre: cfg.nombre,
                    onFiltrarSinCom: () => {
                        filtrosRapidos.estatus = "__SIN_COM_3D__";
                        elCtrlEstatus.value = "__SIN_COM_3D__";
                        if (rawExcelData) analizarDatos(rawExcelData);
                    }
                });
            }
        }
    }

    function renderizarTablero(secciones) {
        const seccionesConDatos = obtenerOrdenSecciones().filter(k => secciones[k]?.ordenes.length > 0);
        if (seccionesConDatos.length === 0) {
            elDashboard.innerHTML = "";
            if (cfg.esRefacciones) {
                elEmptyTitle.textContent = "Sin piezas pendientes en pedido";
                elEmptySub.textContent = "Cuando Garantías, Normales o Siniestros marquen una orden como 'En Pedido', aparecerá aquí para confirmar su llegada.";
            } else if (cfg.modoCitas) {
                elEmptyTitle.textContent = "Sin unidades pendientes por citar";
                elEmptySub.textContent = "Solo aparecen órdenes Normales o de Garantía cuya refacción ya confirmó Refacciones que llegó.";
            } else if (cfg.seccionesVisibles.length === 0 && !cfg.esAdmin) {
                elEmptyTitle.textContent = "Sin secciones asignadas";
                elEmptySub.textContent = "Pide al Administrador de Órdenes que te asigne tus secciones.";
            } else {
                elEmptyTitle.textContent = "Sin órdenes para mostrar con los filtros actuales";
                elEmptySub.textContent = "Ajusta o limpia los filtros para volver a ver todas tus órdenes.";
            }
            elEmptyState.classList.remove("oculto");
            return;
        }

        elEmptyState.classList.add("oculto");

        // Modo PC Ligera: si solo hay 1 sección pequeña (≤25 órdenes) se abre; si hay varias, inician colapsadas (0 DOM extra)
        if (!aperturaInicialResuelta) {
            aperturaInicialResuelta = true;
            if (seccionesConDatos.length === 1 && secciones[seccionesConDatos[0]].ordenes.length <= 25) {
                seccionesAbiertas.add(seccionesConDatos[0]);
            }
        }

        // Si el usuario buscó o filtró específicamente, abrir secciones con coincidencias (hasta 40 filas totales)
        const hayFiltroActivo = Boolean(filtrosRapidos.busqueda || filtrosRapidos.asesor || filtrosRapidos.semaforo !== "todos" || filtrosRapidos.estatus !== "todos");
        if (hayFiltroActivo) {
            const totalFilas = seccionesConDatos.reduce((acc, k) => acc + secciones[k].ordenes.length, 0);
            if (totalFilas <= 40) seccionesConDatos.forEach(k => seccionesAbiertas.add(k));
        }

        elDashboard.innerHTML = seccionesConDatos.map(key => {
            const sec = secciones[key];
            const estaAbierta = seccionesAbiertas.has(key);
            const clsCollapsed = estaAbierta ? "" : " collapsed";
            const tieneFiltroSeg = (filtrosSeguimientoPorSeccion[key] || new Set()).size > 0;
            return `
                <div class="ord-card${clsCollapsed}" data-sec="${key}" id="ord-card-${key}">
                    <div class="ord-card-head" data-action="toggle-card" data-sec="${key}">
                        <div class="ord-card-title">
                            <span>${escaparHtml(sec.titulo)}</span>
                            <span class="ord-count-pill">${sec.ordenes.length}</span>
                        </div>
                        <div class="ord-card-right">
                            <span class="ord-card-money">${moneyFormat.format(sec.total)}</span>
                            <span class="ord-chevron">▾</span>
                        </div>
                    </div>
                    <div class="ord-card-body">
                        <div class="ord-breakdown-bar">
                            <div class="ord-bd-stats">
                                <span class="ord-bd-chip ok">Verde: ${sec.countOk}</span>
                                <span class="ord-bd-chip warn">Amarillo: ${sec.countWarn}</span>
                                <span class="ord-bd-chip alert">Rojo: ${sec.countAlert}</span>
                                <span class="ord-bd-chip bo">BO: ${sec.countBO}</span>
                            </div>
                            <div class="ord-bd-actions">
                                <button type="button" class="btn-pildora ord-btn-sm ${tieneFiltroSeg ? "ord-btn-filter activo" : ""}" data-action="open-filter" data-sec="${key}">
                                    ${SVG_FILTRO} Filtrar Seguimiento
                                </button>
                                <button type="button" class="btn-pildora ord-btn-sm" data-action="open-desglose" data-sec="${key}">
                                    📊 Ver Desglose
                                </button>
                            </div>
                        </div>
                        <div class="tabla-scroll" id="ord-table-wrap-${key}" data-rendered="0"></div>
                    </div>
                </div>
            `;
        }).join("");

        // Solo renderizar las tablas de secciones abiertas (ahorro masivo de RAM en Celeron)
        seccionesConDatos.forEach(key => {
            if (seccionesAbiertas.has(key)) renderizarTablaSeccion(key);
        });

        // Botón rápido Expandir/Colapsar todas (muy útil para Admin con buena PC)
        elBtnToggleAll.classList.toggle("oculto", seccionesConDatos.length <= 1);
        const todasAbiertas = seccionesConDatos.length > 0 && seccionesConDatos.every(k => seccionesAbiertas.has(k));
        elBtnToggleAll.textContent = todasAbiertas ? "⇕ Colapsar todas" : "⇕ Expandir todas";
    }

    function renderizarTablaSeccion(key) {
        const wrap = q(`#ord-table-wrap-${key}`);
        if (!wrap || !datosGlobales?.[key]) return;
        const sec = datosGlobales[key];
        const sortCfg = ordenPorSeccion[key] || ordenGlobal;
        ordenarListaOrdenes(sec.ordenes, sortCfg);

        wrap.innerHTML = htmlTablaSeccion({
            key,
            sec,
            sortCfg,
            tieneFiltro: (filtrosSeguimientoPorSeccion[key] || new Set()).size > 0,
            cfg,
            puedePedir: puedePonerEnPedido(key)
        });
        wrap.dataset.rendered = "1";
    }

    function actualizarFilaEnDom(ordenKey, nuevaNota) {
        const trRow = q(`#ord-row-${CSS.escape(ordenKey)}`);
        if (!trRow) return;
        const inSeg = q(`#ord-seg-${CSS.escape(ordenKey)}`);
        const inObs = q(`#ord-obs-${CSS.escape(ordenKey)}`);
        const tdAutor = q(`#ord-autor-${CSS.escape(ordenKey)}`);
        const tdFecha = q(`#ord-date-${CSS.escape(ordenKey)}`);
        const tdEst = q(`#ord-est-cell-${CSS.escape(ordenKey)}`);

        if (inSeg && document.activeElement !== inSeg) inSeg.value = nuevaNota.comentario || "";
        if (inObs && document.activeElement !== inObs) inObs.value = nuevaNota.observaciones || "";
        if (tdAutor) tdAutor.innerHTML = `<span class="ord-autor-txt">${escaparHtml(nuevaNota.modificado_por || "—")}</span>`;
        if (tdFecha) tdFecha.textContent = nuevaNota.fecha || "";
        trRow.style.backgroundColor = getPastelColor(nuevaNota.comentario || "");

        const item = indiceOrdenesVisibles.get(ordenKey);
        if (item) {
            Object.assign(item, {
                comentario: nuevaNota.comentario || "",
                observaciones: nuevaNota.observaciones || "",
                autor: nuevaNota.modificado_por || "",
                fecha_mod: nuevaNota.fecha || "",
                fecha_mod_ts: parseFechaModOrden(nuevaNota.fecha || ""),
                estatus_pieza: nuevaNota.estatus_pieza || "",
                fecha_pedido: nuevaNota.fecha_pedido || "",
                fecha_llegada_pieza: nuevaNota.fecha_llegada_pieza || "",
                fecha_incompleto: nuevaNota.fecha_incompleto || "",
                incompleto_por: nuevaNota.incompleto_por || "",
                detalle_incompleto: nuevaNota.detalle_incompleto || "",
                fecha_cita: nuevaNota.fecha_cita || "",
                llegada_verificada_fecha: nuevaNota.llegada_verificada_fecha || ""
            });
            if (tdEst) tdEst.innerHTML = htmlCeldaEstatus(item, item.letra, cfg, puedePonerEnPedido(item.letra));
        }
    }

    function suscribirAvisosBajoDemanda() {
        if (avisosSuscritos) return;
        avisosSuscritos = true;
        onValue(query(ref(dbOrdenes, "comentarios_generales"), limitToLast(30)), (snapshot) => {
            const entries = snapshot.val() ? Object.entries(snapshot.val()) : [];
            elAvisosCount.textContent = String(entries.length);
            elAvisosCount.classList.toggle("oculto", entries.length === 0);
            elAvisosLista.innerHTML = entries.length === 0
                ? '<div class="ord-vacio-mini">No hay avisos aún. ¡Escribe el primero!</div>'
                : entries.map(([key, c]) => `
                    <div class="ord-aviso-item">
                        <div class="ord-aviso-meta">
                            <strong>${escaparHtml(c.autor || "Equipo")}</strong>
                            <span>${escaparHtml(c.fecha || "")}</span>
                            ${cfg.esAdmin ? `<button type="button" class="ord-aviso-del" data-action="del-aviso" data-key="${escaparHtml(key)}" title="Eliminar aviso">✕</button>` : ""}
                        </div>
                        <div class="ord-aviso-texto">${escaparHtml(c.texto || "")}</div>
                    </div>
                `).join("");
            elAvisosLista.scrollTop = elAvisosLista.scrollHeight;
        });
    }

    function suscribirUsuariosSiFalta() {
        if (usuariosSuscritos) return;
        usuariosSuscritos = true;
        onValue(ref(dbOrdenes, "usuarios"), (snapshot) => {
            dbUsuarios = snapshot.val() || {};
            if (cfg.esAdmin) modales.renderizarUsuarios(dbUsuarios, elActivityTbody);
        });
    }

    const modales = montarCapaFlotanteOrdenes({
        getDatosGlobales: () => datosGlobales,
        getEstatusDisponibles: (sectionKey) => {
            const setEst = new Set();
            (rawExcelData || []).forEach(fila => {
                const orden = String(fila["Orden"] || "").trim().toUpperCase();
                if (orden.length <= 1 || orden.charAt(0) !== sectionKey) return;
                const n = leerDatosNota(orden);
                if (!filaPerteneceAlUsuario(fila, sectionKey, n)) return;
                setEst.add(n.comentario ? n.comentario.trim() : "(Vacío)");
            });
            return [...setEst].sort();
        },
        getFiltrosSeccion: (sectionKey) => filtrosSeguimientoPorSeccion[sectionKey],
        onAplicarFiltro: (sectionKey, ocultos) => {
            if (ocultos.size > 0) filtrosSeguimientoPorSeccion[sectionKey] = ocultos;
            else delete filtrosSeguimientoPorSeccion[sectionKey];
            try {
                const ser = Object.fromEntries(Object.entries(filtrosSeguimientoPorSeccion).map(([k, v]) => [k, [...v]]));
                localStorage.setItem(STORAGE_FILTROS_KEY, JSON.stringify(ser));
            } catch { /* noop */ }
            if (rawExcelData) analizarDatos(rawExcelData);
        },
        esSuperAdmin: () => cfg.esSuperAdmin,
        onAbrirUsuarios: suscribirUsuariosSiFalta
    });

    // Eventos de controles rápidos
    elCtrlBuscar.addEventListener("input", (e) => { filtrosRapidos.busqueda = e.target.value.trim(); if (rawExcelData) analizarDatos(rawExcelData); });
    elCtrlAsesor.addEventListener("change", (e) => { filtrosRapidos.asesor = e.target.value; if (rawExcelData) analizarDatos(rawExcelData); });
    elCtrlSemaforo.addEventListener("change", (e) => { filtrosRapidos.semaforo = e.target.value; if (rawExcelData) analizarDatos(rawExcelData); });
    elCtrlEstatus.addEventListener("change", (e) => { filtrosRapidos.estatus = e.target.value; if (rawExcelData) analizarDatos(rawExcelData); });
    elCtrlOrdenar.addEventListener("change", (e) => {
        const [campo, dir] = String(e.target.value || "dias:desc").split(":");
        ordenGlobal = { campo, dir };
        for (const k in ordenPorSeccion) delete ordenPorSeccion[k];
        if (datosGlobales) renderizarTablero(datosGlobales);
    });
    elBtnToggleAll.addEventListener("click", () => {
        if (!datosGlobales) return;
        const conDatos = obtenerOrdenSecciones().filter(k => datosGlobales[k]?.ordenes.length > 0);
        const todasAbiertas = conDatos.length > 0 && conDatos.every(k => seccionesAbiertas.has(k));
        if (todasAbiertas) {
            seccionesAbiertas.clear();
        } else {
            conDatos.forEach(k => seccionesAbiertas.add(k));
        }
        renderizarTablero(datosGlobales);
    });

    elBtnResetCtrl.addEventListener("click", () => {
        Object.assign(filtrosRapidos, { busqueda: "", asesor: "", semaforo: "todos", estatus: "todos" });
        elCtrlBuscar.value = "";
        elCtrlAsesor.value = "";
        elCtrlSemaforo.value = "todos";
        elCtrlEstatus.value = "todos";
        if (rawExcelData) analizarDatos(rawExcelData);
    });

    // Eventos barra superior y avisos
    elInputExcel.addEventListener("change", async (e) => {
        const archivo = e.target.files?.[0];
        if (!archivo) return;
        try {
            const res = await subirExcelANube(archivo, (txt) => { elUltimaCarga.textContent = txt; });
            rawExcelData = res.datos;
            excelFechaCargada = res.fecha;
            elUltimaCarga.textContent = res.fecha;
            analizarDatos(rawExcelData);
        } catch (err) {
            alert("Error al cargar Excel: " + err.message);
            elUltimaCarga.textContent = excelFechaCargada || "Error al cargar";
        } finally { e.target.value = ""; }
    });

    elBtnExport.addEventListener("click", () => {
        exportarOrdenesVisiblesAExcel(rawExcelData, () => {
            const filas = [];
            (rawExcelData || []).forEach(fila => {
                const orden = String(fila["Orden"] || "").trim().toUpperCase();
                if (indiceOrdenesVisibles.has(orden)) filas.push({ filaOriginal: fila, notas: leerDatosNota(orden) });
            });
            return filas;
        }).catch(err => alert("Error al exportar Excel: " + err.message));
    });

    elBtnActivity.addEventListener("click", () => { suscribirUsuariosSiFalta(); elActivityPanel.classList.toggle("oculto"); });
    q("#ord-close-activity").addEventListener("click", () => elActivityPanel.classList.add("oculto"));
    elBtnSettings.addEventListener("click", () => modales.abrirAjustes());

    elBtnToggleAvisos.addEventListener("click", () => {
        avisosColapsados = !avisosColapsados;
        elAvisosPanel.classList.toggle("oculto", avisosColapsados);
        if (!avisosColapsados) suscribirAvisosBajoDemanda();
    });
    q("#ord-close-avisos").addEventListener("click", () => { avisosColapsados = true; elAvisosPanel.classList.add("oculto"); });

    const enviarAviso = () => {
        const texto = elNuevoAviso.value.trim();
        if (!texto) return;
        elBtnEnviarAviso.disabled = true;
        publicarAvisoGeneral(texto, cfg.nombre)
            .then(() => { elNuevoAviso.value = ""; })
            .catch(err => alert("Error al enviar aviso: " + err.message))
            .finally(() => { elBtnEnviarAviso.disabled = false; });
    };
    elBtnEnviarAviso.addEventListener("click", enviarAviso);
    elNuevoAviso.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); enviarAviso(); } });
    elAvisosLista.addEventListener("click", (e) => {
        const btnDel = e.target.closest("[data-action='del-aviso']");
        if (btnDel && cfg.esAdmin && confirm("¿Seguro que deseas eliminar este aviso del tablero para todos?")) {
            eliminarAvisoGeneral(btnDel.dataset.key).catch(err => alert("Error al eliminar: " + err.message));
        }
    });

    q("#ord-btn-clear-filters").addEventListener("click", () => {
        filtrosSeguimientoPorSeccion = {};
        try { localStorage.removeItem(STORAGE_FILTROS_KEY); } catch { /* noop */ }
        if (rawExcelData) analizarDatos(rawExcelData);
    });
    q("#ord-btn-copiar-resumen").addEventListener("click", () => copiarTablaHtml("ord-tabla-resumen-copiar", "Resumen ejecutivo copiado"));

    elSiniestrosComisionPanel?.addEventListener("click", (e) => {
        if (e.target.closest("#ord-sin-mes-select")) return;
        if (e.target.closest("[data-action='toggle-sin-comision']")) {
            siniestrosComisionColapsado = !siniestrosComisionColapsado;
            renderizarComisionSiniestros();
        }
    });
    elSiniestrosComisionPanel?.addEventListener("change", (e) => {
        const sel = e.target.closest("#ord-sin-mes-select");
        if (sel) {
            e.stopPropagation();
            mesSiniestrosSeleccionado = sel.value;
            renderizarComisionSiniestros();
        }
    });

    function renderizarVistaPorCancelar() {
        if (!elCancelacionesPanel) return;
        elCancelacionesPanel.classList.remove("oculto");
        elCancelacionesPanel.innerHTML = htmlVistaPorCancelar({
            lista: listaPorCancelar,
            seleccionadas: seleccionCancelacion,
            motivos: MOTIVOS_CANCELACION
        });
    }

    function seleccionarAdminTab(tab) {
        if (!cfg.esAdmin) return;
        adminTabActivo = tab === "cancelar" ? "cancelar" : "activas";
        q("#ord-subtab-activas")?.classList.toggle("activo", adminTabActivo === "activas");
        q("#ord-subtab-cancelar")?.classList.toggle("activo", adminTabActivo === "cancelar");
        if (rawExcelData) analizarDatos(rawExcelData);
        else if (adminTabActivo === "cancelar") renderizarVistaPorCancelar();
    }

    elAdminSubtabs?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-admin-tab]");
        if (btn) seleccionarAdminTab(btn.dataset.adminTab);
    });

    elCancelacionesPanel?.addEventListener("click", (e) => {
        const btnDesc = e.target.closest("[data-action='descargar-cancel-excel']");
        if (btnDesc) {
            const elegidas = listaPorCancelar.filter(it => seleccionCancelacion.has(it.orden));
            descargarFormatoCancelacionExcel(elegidas).catch(err => alert("Error al generar formato de cancelación: " + err.message));
            return;
        }

        const btnReg = e.target.closest("[data-action='regresar-cancelacion']");
        if (btnReg) {
            const ord = btnReg.dataset.orden;
            const item = listaPorCancelar.find(x => x.orden === ord);
            if (!item) return;
            const previo = item.comentario_previo_cancelar || "";
            const msgConf = previo
                ? `¿No procedió la cancelación de ${ord}?\n\nLa orden regresará a Órdenes Activas con su seguimiento anterior ("${previo}").`
                : `¿No procedió la cancelación de ${ord}?\n\nLa orden regresará a Órdenes Activas.`;
            if (!confirm(msgConf)) return;
            overridesCancelacion.delete(ord);
            seleccionCancelacion.delete(ord);
            seleccionCancelacionDesmarcadas.delete(ord);
            regresarOrdenDesdeCancelacion({ orden: ord, comentarioPrevio: previo, cfg });
        }
    });

    elCancelacionesPanel?.addEventListener("change", (e) => {
        if (e.target.id === "ord-cancel-chk-all") {
            const marcar = e.target.checked;
            listaPorCancelar.forEach(it => {
                if (marcar) {
                    seleccionCancelacion.add(it.orden);
                    seleccionCancelacionDesmarcadas.delete(it.orden);
                } else {
                    seleccionCancelacion.delete(it.orden);
                    seleccionCancelacionDesmarcadas.add(it.orden);
                }
            });
            renderizarVistaPorCancelar();
            return;
        }

        const chk = e.target.closest(".ord-cancel-chk");
        if (chk) {
            const ord = chk.dataset.orden;
            if (chk.checked) {
                seleccionCancelacion.add(ord);
                seleccionCancelacionDesmarcadas.delete(ord);
            } else {
                seleccionCancelacion.delete(ord);
                seleccionCancelacionDesmarcadas.add(ord);
            }
            const totalSel = listaPorCancelar.filter(it => seleccionCancelacion.has(it.orden)).length;
            const btnDesc = q("#ord-btn-descargar-cancel-excel");
            if (btnDesc) {
                btnDesc.textContent = `⬇ Descargar Solicitud Excel (${totalSel})`;
                btnDesc.disabled = totalSel === 0;
            }
            const chkAll = q("#ord-cancel-chk-all");
            if (chkAll) chkAll.checked = listaPorCancelar.length > 0 && totalSel === listaPorCancelar.length;
            return;
        }

        const selMot = e.target.closest(".ord-cancel-motivo");
        if (selMot) {
            const ord = selMot.dataset.orden;
            const item = listaPorCancelar.find(x => x.orden === ord);
            if (!item) return;
            const actualOv = overridesCancelacion.get(ord) || {};
            actualOv.motivo = selMot.value;
            overridesCancelacion.set(ord, actualOv);
            item.motivo = selMot.value;
            renderizarVistaPorCancelar();
            return;
        }

        const inpExtra = e.target.closest(".ord-cancel-input-sm");
        if (inpExtra) {
            const ord = inpExtra.dataset.orden;
            const campo = inpExtra.dataset.campoCancel;
            const item = listaPorCancelar.find(x => x.orden === ord);
            if (!item || !campo) return;
            const val = inpExtra.value.trim();
            const actualOv = overridesCancelacion.get(ord) || {};
            actualOv[campo] = campo === "ordenSustituye" ? val.toUpperCase() : val;
            overridesCancelacion.set(ord, actualOv);
            item[campo] = actualOv[campo];
            if (campo === "fechaNuevaOrdenDmy") {
                item.fechaNuevaOrdenObj = parsearFechaExcelFlexible(val);
            }
        }
    });

    // Eventos delegados del tablero
    elDashboard.addEventListener("click", (e) => {
        const btnMsg = e.target.closest("[data-action='msg-orden']");
        if (btnMsg) {
            e.stopPropagation();
            const ordKey = String(btnMsg.dataset.orden || "").trim().toUpperCase();
            const item = indiceOrdenesVisibles.get(ordKey);
            if (item) cfg.onMensajeOrden?.(item);
            return;
        }

        const btnConfirm = e.target.closest("[data-action='confirmar-pieza']");
        if (btnConfirm) {
            e.stopPropagation();
            const ordKey = String(btnConfirm.dataset.orden || "").trim().toUpperCase();
            confirmarLlegadaPiezaRefacciones(ordKey, cfg.nombre);
            return;
        }

        const btnIncompleta = e.target.closest("[data-action='pieza-incompleta']");
        if (btnIncompleta) {
            e.stopPropagation();
            const ordKey = String(btnIncompleta.dataset.orden || "").trim().toUpperCase();
            confirmarLlegadaIncompletaRefacciones(
                ordKey,
                cfg.nombre,
                dbNotas?.[ordKey]?.detalle_incompleto || ""
            );
            return;
        }

        const btnCitar = e.target.closest("[data-action='citar-unidad']");
        if (btnCitar) {
            e.stopPropagation();
            const orden = btnCitar.dataset.orden;
            programarCitaOrden({
                orden,
                fechaIso: q(`#ord-fecha-cita-${CSS.escape(orden)}`)?.value || "",
                item: indiceOrdenesVisibles.get(orden),
                nombreUsuario: cfg.nombre
            });
            return;
        }

        const btnDesglose = e.target.closest("[data-action='open-desglose']");
        if (btnDesglose) { e.stopPropagation(); modales.abrirDesglose(btnDesglose.dataset.sec); return; }

        const btnFilter = e.target.closest("[data-action='open-filter']");
        if (btnFilter) { e.stopPropagation(); modales.abrirMenuFiltro(btnFilter, btnFilter.dataset.sec); return; }

        const thSort = e.target.closest("[data-action='sort']");
        if (thSort) {
            const sec = thSort.dataset.sec;
            const campo = thSort.dataset.campo;
            const actual = ordenPorSeccion[sec] || ordenGlobal;
            const dir = actual.campo === campo ? (actual.dir === "asc" ? "desc" : "asc") : (campo === "asesor" ? "asc" : "desc");
            ordenPorSeccion[sec] = { campo, dir };
            renderizarTablaSeccion(sec);
            return;
        }

        const headCard = e.target.closest("[data-action='toggle-card']");
        if (headCard) {
            const card = headCard.closest(".ord-card");
            if (!card) return;
            const secKey = card.dataset.sec;
            const ahoraColapsada = card.classList.toggle("collapsed");
            const wrap = q(`#ord-table-wrap-${secKey}`);
            if (ahoraColapsada) {
                seccionesAbiertas.delete(secKey);
                if (wrap) { wrap.innerHTML = ""; wrap.dataset.rendered = "0"; }
            } else {
                seccionesAbiertas.add(secKey);
                if (wrap && wrap.dataset.rendered !== "1") renderizarTablaSeccion(secKey);
            }
        }
    });

    elDashboard.addEventListener("change", (e) => {
        const selEst = e.target.closest(".ord-sel-estatus");
        if (selEst) {
            actualizarEstatusPieza({
                orden: selEst.dataset.orden,
                nuevoEstatus: selEst.value,
                permitido: puedePonerEnPedido(selEst.dataset.sec),
                cfg
            });
            return;
        }
        const input = e.target.closest(".ord-cell-input");
        if (input && !input.disabled && !input.readOnly) {
            const ordKey = String(input.dataset.orden || "").trim().toUpperCase();
            guardarNotaOrden({
                orden: ordKey,
                campo: input.dataset.campo,
                valor: input.value,
                secKey: input.dataset.sec,
                cfg,
                comentarioPrevio: dbNotas?.[ordKey]?.comentario || "",
                onRechazo: renderizarTablaSeccion
            });
        }
    });

    // Sync eficiente con Firebase (caché por versión + notas incrementales)
    async function cargarExcelDesdeNube() {
        const { datos, fecha } = await obtenerExcelDesdeNube();
        if (datos) {
            rawExcelData = datos;
            excelFechaCargada = fecha;
            elUltimaCarga.textContent = fecha;
            analizarDatos(rawExcelData);
        } else {
            rawExcelData = null;
            excelFechaCargada = "";
            elUltimaCarga.textContent = "Esperando Excel";
            elSummaryPanel.classList.add("oculto");
            elResumenSection.classList.add("oculto");
            elControlsBar.classList.add("oculto");
            elDashboard.innerHTML = "";
            elEmptyTitle.textContent = "Base de órdenes vacía";
            elEmptySub.textContent = cfg.esAdmin ? "Carga el reporte de Excel para comenzar." : "Aún no se ha cargado el reporte de órdenes del día.";
            elEmptyState.classList.remove("oculto");
        }
    }

    const cacheLocal = cargarCacheExcelLocal();
    if (cacheLocal && Array.isArray(cacheLocal.datos)) {
        rawExcelData = cacheLocal.datos;
        excelFechaCargada = cacheLocal.fecha;
        elUltimaCarga.textContent = excelFechaCargada;
    }

    let notasInicialesListas = false;
    const notasRef = ref(dbOrdenes, "notas");
    const procesarCambioNota = (childSnap) => {
        const ordenKey = childSnap.key;
        const nuevaNota = childSnap.val() || {};
        const previa = dbNotas[ordenKey] || {};
        dbNotas[ordenKey] = nuevaNota;
        if (!notasInicialesListas || !rawExcelData) return;

        const cambioComentario = (previa.observaciones || "") !== (nuevaNota.observaciones || "");
        const cambioEstatus = (previa.estatus_pieza || "") !== (nuevaNota.estatus_pieza || "");
        const cambioCritico = cambioEstatus ||
            normalizarTexto(previa.comentario || "") !== normalizarTexto(nuevaNota.comentario || "") ||
            filtrosRapidos.estatus === "__SIN_COM_3D__";

        const letra = String(ordenKey || "").charAt(0);
        const sortActivo = ordenPorSeccion[letra] || ordenGlobal;
        const requiereReordenPorFecha = sortActivo.campo === "fecha" && (cambioComentario || cambioEstatus);

        if (cambioCritico || cfg.esRefacciones || cfg.modoCitas) {
            const escribiendo = Boolean(document.activeElement?.classList?.contains("ord-cell-input"));
            analizarDatos(rawExcelData, escribiendo);
            if (escribiendo) actualizarFilaEnDom(ordenKey, nuevaNota);
        } else {
            actualizarFilaEnDom(ordenKey, nuevaNota);
            if (requiereReordenPorFecha && seccionesAbiertas.has(letra)) {
                renderizarTablaSeccion(letra);
            }
        }

        // Feedback visual instantáneo en tiempo real para el Administrador cuando otro usuario edita
        if (cfg.esAdmin && (cambioComentario || cambioEstatus)) {
            const autorMod = nuevaNota.modificado_por || "";
            if (autorMod && autorMod !== cfg.nombre) {
                mostrarToast(`✏️ ${autorMod} actualizó ${ordenKey}`);
            }
            const trRow = q(`#ord-row-${CSS.escape(ordenKey)}`);
            if (trRow) {
                trRow.classList.remove("ord-row-live-updated");
                void trRow.offsetWidth;
                trRow.classList.add("ord-row-live-updated");
            }
        }
    };

    onChildAdded(notasRef, (s) => { if (!notasInicialesListas) { dbNotas[s.key] = s.val() || {}; return; } procesarCambioNota(s); });
    onChildChanged(notasRef, procesarCambioNota);
    onChildRemoved(notasRef, (s) => { delete dbNotas[s.key]; if (notasInicialesListas && rawExcelData) analizarDatos(rawExcelData); });
    onValue(notasRef, () => { notasInicialesListas = true; if (rawExcelData) analizarDatos(rawExcelData); }, (e) => console.error(e), { onlyOnce: true });

    onValue(ref(dbOrdenes, "excel_meta"), (snap) => {
        const meta = snap.val();
        if (meta?.fecha_subida) {
            if (meta.fecha_subida !== excelFechaCargada || !rawExcelData) cargarExcelDesdeNube().catch(console.error);
        } else if (!rawExcelData) {
            cargarExcelDesdeNube().catch(console.error);
        } else {
            get(ref(dbOrdenes, "excel_compartido/fecha_subida")).then((fSnap) => {
                const fRemota = fSnap.val();
                if (fRemota && fRemota !== excelFechaCargada) cargarExcelDesdeNube().catch(() => {});
            }).catch(() => {});
        }
    }, () => { elUltimaCarga.textContent = "Sin conexión"; });

    if (cfg.sincronizarPerfilFirebase && cfg.clave && !cfg.esSuperAdmin) {
        onValue(ref(dbOrdenes, `usuarios/${cfg.clave}`), (snap) => {
            const uLive = snap.val();
            if (!uLive) return;
            const esAdminLive = uLive.rol === "Administrador";
            const esRefLive = uLive.rol === "Refacciones" || String(cfg.clave).toUpperCase() === "YCD0";
            Object.assign(cfg, {
                nombre: uLive.nombre || cfg.nombre,
                rol: uLive.rol || cfg.rol,
                esAdmin: esAdminLive,
                esRefacciones: esRefLive,
                mostrarResumenEjecutivo: esAdminLive,
                seccionesVisibles: esAdminLive ? [...TODAS_LAS_SECCIONES] : (uLive.secciones || []),
                seccionesEditables: esAdminLive ? [...TODAS_LAS_SECCIONES] : (uLive.rol === "Visor" ? [] : (uLive.secciones || []))
            });
            aplicarControlesPorRol();
            if (rawExcelData) analizarDatos(rawExcelData);
            cfg.onPerfilActualizado?.(cfg);
        });
    }

    if (cfg.esAdmin) {
        onValue(ref(dbOrdenes, "alertas_admin_ordenes"), (snap) => renderizarAlertaLepaAdmin(snap.val() || {}));
    }

    return { refrescar: () => { if (rawExcelData) analizarDatos(rawExcelData); } };
}
