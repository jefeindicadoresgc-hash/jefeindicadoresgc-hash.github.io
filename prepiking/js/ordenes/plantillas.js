// Plantillas HTML y renderizado puro de Control de Órdenes
import {
    TODAS_LAS_SECCIONES,
    ESTATUS_PIEZA,
    moneyFormat,
    escaparHtml,
    obtenerFechaLocalISO,
    formatearIsoADmy,
    getPastelColor,
    claseBadgeEstatus
} from "../core/utils-ordenes.js";

export const SVG_FILTRO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="12" height="12" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>`;

export function htmlEstructuraBaseOrdenes() {
    return `
        <div class="ord-wrap">
            <div class="ord-toolbar">
                <div class="ord-toolbar-info">
                    <span class="ord-sync-pill">
                        <span class="ord-sync-dot"></span>
                        <span>Última carga: <strong id="ord-ultima-carga">Cargando...</strong></span>
                    </span>
                    <span class="ord-scope-pill" id="ord-scope-pill"></span>
                </div>

                <div class="ord-toolbar-actions">
                    <label class="btn-oscuro ord-btn-sm oculto" id="ord-caja-excel" style="cursor:pointer;">
                        <span>⬆ Cargar Excel</span>
                        <input type="file" id="ord-input-excel" accept=".xls,.xlsx,.csv" style="display:none;">
                    </label>
                    <button type="button" class="btn-pildora ord-btn-sm oculto" id="ord-btn-activity">🕒 Accesos</button>
                    <button type="button" class="btn-pildora ord-btn-sm oculto" id="ord-btn-settings">⚙ Ajustes</button>
                    <button type="button" class="btn-pildora ord-btn-sm" id="ord-btn-toggle-avisos">
                        📢 Avisos <span class="ord-avisos-count oculto" id="ord-avisos-count">0</span>
                    </button>
                    <button type="button" class="btn-pildora ord-btn-sm" id="ord-btn-export">⬇ Exportar Excel</button>
                </div>
            </div>

            <div class="ord-panel-extra oculto" id="ord-activity-panel">
                <div class="ord-panel-extra-head">
                    <strong>🕒 Reporte de Inactividad de Usuarios</strong>
                    <button type="button" class="ord-btn-cerrar-x" id="ord-close-activity">✕</button>
                </div>
                <div class="tabla-scroll">
                    <table>
                        <thead>
                            <tr>
                                <th style="text-align:left;">Usuario</th>
                                <th>Rol</th>
                                <th>Estado de Inactividad</th>
                            </tr>
                        </thead>
                        <tbody id="ord-activity-tbody"></tbody>
                    </table>
                </div>
            </div>

            <div class="ord-avisos-card oculto" id="ord-avisos-panel">
                <div class="ord-avisos-head">
                    <div>
                        <strong>📢 Tablero de Avisos Generales</strong>
                        <span class="ord-avisos-sub">Últimos 30 avisos del equipo de Órdenes</span>
                    </div>
                    <button type="button" class="ord-btn-cerrar-x" id="ord-close-avisos">✕</button>
                </div>
                <div class="ord-avisos-lista" id="ord-avisos-lista">
                    <div class="ord-vacio-mini">Cargando avisos...</div>
                </div>
                <div class="ord-avisos-form">
                    <input type="text" id="ord-nuevo-aviso" class="ord-input-texto" placeholder="Escribe un aviso o actualización para el equipo..." autocomplete="off">
                    <button type="button" id="ord-btn-enviar-aviso" class="btn-oscuro ord-btn-sm">Enviar</button>
                </div>
            </div>

            <div class="ord-admin-subtabs oculto" id="ord-admin-subtabs" role="tablist" aria-label="Vistas de Administrador">
                <button type="button" class="ord-subtab activo" id="ord-subtab-activas" data-admin-tab="activas" role="tab">
                    <span>Órdenes Activas</span>
                    <span class="ord-subtab-count" id="ord-tab-count-activas">0</span>
                </button>
                <button type="button" class="ord-subtab" id="ord-subtab-cancelar" data-admin-tab="cancelar" role="tab">
                    <span>Por Cancelar</span>
                    <span class="ord-subtab-count" id="ord-tab-count-cancelar">0</span>
                </button>
            </div>

            <div class="ord-sin-comision-wrap oculto" id="ord-siniestros-comision-panel"></div>

            <div class="ord-cancel-wrap oculto" id="ord-cancelaciones-panel"></div>

            <div class="ord-kpis-grid oculto" id="ord-summary-panel">
                <div class="ord-kpi-card ord-kpi-total">
                    <div class="ord-kpi-label" id="ord-kpi-total-label">Total Órdenes</div>
                    <div class="ord-kpi-val" id="ord-kpi-total">0</div>
                </div>
                <div class="ord-kpi-card ord-kpi-ok">
                    <div class="ord-kpi-label">&lt; 15 Días</div>
                    <div class="ord-kpi-val" id="ord-kpi-ok">0</div>
                </div>
                <div class="ord-kpi-card ord-kpi-warn">
                    <div class="ord-kpi-label">15 a 29 Días</div>
                    <div class="ord-kpi-val" id="ord-kpi-warn">0</div>
                </div>
                <div class="ord-kpi-card ord-kpi-alert">
                    <div class="ord-kpi-label">≥ 30 Días</div>
                    <div class="ord-kpi-val" id="ord-kpi-alert">0</div>
                </div>
                <div class="ord-kpi-card ord-kpi-bo">
                    <div class="ord-kpi-label">Back Order (BO)</div>
                    <div class="ord-kpi-val" id="ord-kpi-bo">0</div>
                </div>
                <div class="ord-kpi-card ord-kpi-money">
                    <div class="ord-kpi-label">Dinero Total (S/IVA)</div>
                    <div class="ord-kpi-val" id="ord-kpi-money">$0.00</div>
                    <div class="ord-kpi-sub" id="ord-kpi-money-sub"></div>
                </div>
            </div>

            <div class="ord-resumen-card oculto" id="ord-resumen-section">
                <div class="ord-resumen-head">
                    <strong>📊 Resumen Ejecutivo — Total Agencia</strong>
                    <button type="button" class="btn-pildora ord-btn-sm" id="ord-btn-copiar-resumen">📋 Copiar Resumen</button>
                </div>
                <div class="tabla-scroll" id="ord-resumen-container"></div>
            </div>

            <div class="ord-controls-bar oculto" id="ord-controls-bar">
                <input type="search" id="ord-ctrl-buscar" class="ord-search-input" placeholder="🔍 Buscar orden, cliente, placas o asesor..." autocomplete="off">

                <label class="ord-control-group" id="ord-ctrl-asesor-wrap">
                    <span>Asesor:</span>
                    <select id="ord-ctrl-asesor" class="ord-ctrl-select">
                        <option value="">Todos los asesores</option>
                    </select>
                </label>

                <label class="ord-control-group">
                    <span>Antigüedad:</span>
                    <select id="ord-ctrl-semaforo" class="ord-ctrl-select">
                        <option value="todos">Todas</option>
                        <option value="verde">Verde (&lt; 15 días)</option>
                        <option value="amarillo">Amarillo (15-29 días)</option>
                        <option value="rojo">Rojo (≥ 30 días)</option>
                        <option value="bo">Back Order (BO)</option>
                    </select>
                </label>

                <label class="ord-control-group" id="ord-ctrl-estatus-wrap">
                    <span>Estatus:</span>
                    <select id="ord-ctrl-estatus" class="ord-ctrl-select">
                        <option value="todos">Todos</option>
                        <option value="__SIN_COM_3D__">⚠ Sin comentario (≥ 3 días)</option>
                        <option value="__VACIO__">Sin estatus</option>
                        <option value="En Pedido">En Pedido</option>
                        <option value="Llegó Incompleto">Llegó Incompleto</option>
                        <option value="Pieza Llegó">Pieza Llegó</option>
                        <option value="Citada">Citada</option>
                        <option value="Unidad Llegó">Unidad Llegó</option>
                        <option value="No Show">No Show</option>
                    </select>
                </label>

                <label class="ord-control-group">
                    <span>Ordenar por:</span>
                    <select id="ord-ctrl-ordenar" class="ord-ctrl-select">
                        <option value="dias:desc">Días (Mayor a menor)</option>
                        <option value="dias:asc">Días (Menor a mayor)</option>
                        <option value="asesor:asc">Asesor (A → Z)</option>
                        <option value="fecha:desc">Fecha Mod. (Más reciente)</option>
                        <option value="fecha:asc">Fecha Mod. (Más antigua)</option>
                        <option value="importe:desc">Importe (Mayor a menor)</option>
                    </select>
                </label>

                <button type="button" class="btn-pildora ord-btn-sm oculto" id="ord-btn-toggle-all">
                    ⇕ Expandir todas
                </button>

                <button type="button" class="btn-pildora ord-btn-sm oculto" id="ord-btn-reset-ctrl" style="color:var(--color-error); border-color:var(--color-error);">
                    ✕ Limpiar
                </button>
            </div>

            <div class="ord-filter-banner oculto" id="ord-filter-banner">
                <span>⚠ Filtros de Seguimiento activos en <strong id="ord-filtros-seccion"></strong> (ocultando <strong id="ord-filtros-count">0</strong> estatus).</span>
                <button type="button" class="btn-pildora ord-btn-sm" id="ord-btn-clear-filters" style="color:var(--color-error); border-color:var(--color-error);">✕ Quitar Filtros</button>
            </div>

            <div class="ord-empty-state oculto" id="ord-empty-state">
                <div class="ord-empty-title" id="ord-empty-title">Sin datos de órdenes</div>
                <div class="ord-empty-sub" id="ord-empty-sub">Esperando carga del reporte de Excel por el Administrador.</div>
            </div>

            <div class="ord-dashboard" id="ord-dashboard"></div>
        </div>

        <datalist id="ord-list-comentarios"></datalist>
        <datalist id="ord-list-observaciones"></datalist>
    `;
}

export function htmlPanelSiniestrosComision({ registro, mesesDisponibles = [], claveSeleccionada = "", esAdmin = false, colapsado = false }) {
    const titulo = esAdmin ? "Rendimiento Siniestros (Williams · Aseguradoras)" : "Mi Rendimiento · Siniestros (Aseguradoras)";

    if (!registro) {
        return `
            <div class="ord-sin-card${colapsado ? " collapsed" : ""}">
                <div class="ord-sin-head" data-action="toggle-sin-comision">
                    <div class="ord-sin-head-left">
                        <span class="ord-sin-badge">5%</span>
                        <div>
                            <div class="ord-sin-title">${escaparHtml(titulo)}</div>
                            <div class="ord-sin-sub">Esperando sincronización de facturación diaria desde Main</div>
                        </div>
                    </div>
                    <div class="ord-sin-head-right">
                        <span class="ord-chevron">▾</span>
                    </div>
                </div>
                <div class="ord-sin-body">
                    <div class="ord-sin-empty">Aún no se ha cargado la facturación diaria de Aseguradoras en Main para este mes.</div>
                </div>
            </div>
        `;
    }

    const ventaSinIva = Number(registro.ventaSinIva) || 0;
    const utilidad = Number(registro.utilidad) || 0;
    const comisionPct = Number(registro.comisionPct) || 5;
    const comisionEstimada = registro.comisionEstimada !== undefined
        ? Math.max(0, Number(registro.comisionEstimada) || 0)
        : Math.max(0, utilidad * (comisionPct / 100));
    const objetivo = Number(registro.objetivo) || 0;
    const ordenesFacturadas = Math.round(Number(registro.ordenesFacturadas) || 0);
    const alcance = objetivo > 0 ? (ventaSinIva / objetivo) * 100 : 0;
    const faltante = objetivo > 0 ? Math.max(0, objetivo - ventaSinIva) : 0;
    const margenPct = ventaSinIva > 0 ? (utilidad / ventaSinIva) * 100 : 0;
    const barraPct = Math.max(0, Math.min(100, alcance));
    const clsAlcance = objetivo <= 0 ? "neutro" : (alcance >= 100 ? "ok" : (alcance >= 70 ? "warn" : "alert"));

    const periodoLabel = `${registro.mesNombre || registro.mes || ""} ${registro.anio || ""}`.trim() || registro.claveMes || "Mes actual";
    const selectorMesesHtml = mesesDisponibles.length > 1
        ? `<select class="ord-sin-select" id="ord-sin-mes-select" aria-label="Periodo de facturación">
                ${mesesDisponibles.map(m => `<option value="${escaparHtml(m.clave)}" ${m.clave === claveSeleccionada ? "selected" : ""}>${escaparHtml(m.etiqueta)}</option>`).join("")}
           </select>`
        : `<span class="ord-sin-period-pill">${escaparHtml(periodoLabel)}</span>`;

    const resumenCompacto = `
        <span class="ord-sin-mini-summary">
            Venta: <strong>${moneyFormat.format(ventaSinIva)}</strong> ·
            Utilidad: <strong>${moneyFormat.format(utilidad)}</strong> ·
            Est. ${comisionPct}%: <strong class="ord-sin-mini-com">${moneyFormat.format(comisionEstimada)}</strong>
        </span>
    `;

    return `
        <div class="ord-sin-card${colapsado ? " collapsed" : ""}">
            <div class="ord-sin-head" data-action="toggle-sin-comision">
                <div class="ord-sin-head-left">
                    <span class="ord-sin-badge">${comisionPct}%</span>
                    <div>
                        <div class="ord-sin-title">${escaparHtml(titulo)}</div>
                        <div class="ord-sin-sub">
                            Sincronizado en vivo · ${escaparHtml(registro.actualizado_en || "Reciente")}
                        </div>
                    </div>
                </div>
                <div class="ord-sin-head-right">
                    ${colapsado ? resumenCompacto : ""}
                    ${selectorMesesHtml}
                    <span class="ord-chevron">▾</span>
                </div>
            </div>

            <div class="ord-sin-body">
                <div class="ord-sin-grid">
                    <div class="ord-sin-metric">
                        <div class="ord-sin-metric-label">Venta S/IVA</div>
                        <div class="ord-sin-metric-val">${moneyFormat.format(ventaSinIva)}</div>
                        <div class="ord-sin-metric-sub">
                            ${ordenesFacturadas > 0 ? `${ordenesFacturadas} orden${ordenesFacturadas === 1 ? "" : "es"} facturada${ordenesFacturadas === 1 ? "" : "s"}` : "Facturación acumulada Aseguradoras"}
                        </div>
                    </div>

                    <div class="ord-sin-metric">
                        <div class="ord-sin-metric-label">Utilidad Generada</div>
                        <div class="ord-sin-metric-val ${utilidad < 0 ? "neg" : ""}">${moneyFormat.format(utilidad)}</div>
                        <div class="ord-sin-metric-sub">
                            ${ventaSinIva > 0 ? `Margen bruto: ${margenPct.toFixed(1)}%` : "Venta S/IVA menos costo"}
                        </div>
                    </div>

                    <div class="ord-sin-metric ord-sin-metric-hero">
                        <div class="ord-sin-metric-label">Comisión Estimada (${comisionPct}%)</div>
                        <div class="ord-sin-metric-val">${moneyFormat.format(comisionEstimada)}</div>
                        <div class="ord-sin-metric-sub">${comisionPct}% sobre utilidad acumulada</div>
                    </div>

                    <div class="ord-sin-metric ord-sin-metric-obj">
                        <div class="ord-sin-obj-top">
                            <span class="ord-sin-metric-label">Avance vs Objetivo</span>
                            <span class="ord-sin-alcance-pill ${clsAlcance}">
                                ${objetivo > 0 ? `${alcance.toFixed(1)}%` : "Sin meta"}
                            </span>
                        </div>
                        <div class="ord-sin-progress-track">
                            <div class="ord-sin-progress-fill ${clsAlcance}" style="width:${barraPct.toFixed(1)}%;"></div>
                        </div>
                        <div class="ord-sin-metric-sub">
                            ${objetivo > 0
                                ? (faltante > 0
                                    ? `Meta: <strong>${moneyFormat.format(objetivo)}</strong> · Faltante: <strong>${moneyFormat.format(faltante)}</strong>`
                                    : `Meta alcanzada (<strong>${moneyFormat.format(objetivo)}</strong>)`)
                                : "Objetivo de Aseguradoras sin definir en Main"}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

export function htmlVistaPorCancelar({ lista = [], seleccionadas = new Set(), motivos = {} }) {
    const total = lista.length;
    const totalSeleccionadas = lista.filter(it => seleccionadas.has(it.orden)).length;
    const totalDinero = lista.reduce((acc, it) => acc + (Number(it.importe) || 0), 0);
    const totalSust = lista.filter(it => it.motivo === motivos.SUSTITUYO_GARANTIA).length;
    const totalDiag = total - totalSust;
    const todasMarcadas = total > 0 && totalSeleccionadas === total;

    if (total === 0) {
        return `
            <div class="ord-empty-state">
                <div class="ord-empty-title">Sin órdenes marcadas para cancelación</div>
                <div class="ord-empty-sub">Cuando escribas <strong>"cancelar"</strong> en la columna <strong>Seguimiento</strong> de una orden, aparecerá automáticamente aquí separada del tablero activo y lista para descargar el formato oficial de firma.</div>
            </div>
        `;
    }

    const filasHtml = lista.map((it) => {
        const checked = seleccionadas.has(it.orden) ? "checked" : "";
        const esSust = it.motivo === motivos.SUSTITUYO_GARANTIA;
        const ordSafe = escaparHtml(it.orden);
        const previoTxt = it.comentario_previo_cancelar
            ? `Previo: ${escaparHtml(it.comentario_previo_cancelar)}`
            : "Previo: (Vacío)";

        return `
            <tr data-cancel-row="${ordSafe}">
                <td style="text-align:center;">
                    <input type="checkbox" class="ord-cancel-chk" data-orden="${ordSafe}" ${checked} aria-label="Incluir ${ordSafe}">
                </td>
                <td class="ord-cell-orden">
                    <strong>${ordSafe}</strong>
                    <div class="ord-sub-vehiculo">${escaparHtml(it.seccionTitulo || it.letra)} · ${it.dias}d</div>
                </td>
                <td style="white-space:nowrap;">
                    <strong>${escaparHtml(it.fechaAperturaDmy || "—")}</strong>
                    <div class="ord-sub-vehiculo">${it.fechaAperturaOrigen === "dias" ? "Calc. por días" : "Del Excel"}</div>
                </td>
                <td>
                    <div style="font-weight:700; font-size:0.78rem;">${escaparHtml(it.vin || "SIN VIN")}</div>
                    <div class="ord-sub-vehiculo">${escaparHtml(it.nombre || "Sin Nombre")}</div>
                </td>
                <td>
                    <div class="ord-asesor-txt" style="color:var(--texto-principal);">${escaparHtml(it.asesorCompleto || it.asesor || "No Asignado")}</div>
                    <div class="ord-sub-vehiculo">${moneyFormat.format(it.importe || 0)}</div>
                </td>
                <td>
                    <select class="ord-cancel-motivo" data-orden="${ordSafe}" aria-label="Motivo de cancelación">
                        <option value="${escaparHtml(motivos.NO_PROCEDIO)}" ${!esSust ? "selected" : ""}>1. No procedió diagnóstico</option>
                        <option value="${escaparHtml(motivos.SUSTITUYO_GARANTIA)}" ${esSust ? "selected" : ""}>2. Se sustituyó con pieza de garantías</option>
                    </select>
                    <div class="ord-sub-vehiculo" style="margin-top:3px;">
                        ${it.autoDetectadoSustitucion ? `<span class="ord-cancel-auto-pill">Auto VIN</span> ` : ""}${previoTxt}
                    </div>
                </td>
                <td>
                    ${esSust ? `
                        <div class="ord-cancel-sust-box">
                            <input type="text" class="ord-cancel-input-sm" data-campo-cancel="ordenSustituye" data-orden="${ordSafe}"
                                value="${escaparHtml(it.ordenSustituye || "")}" placeholder="Orden sustituye (ej. G24100)">
                            <input type="text" class="ord-cancel-input-sm" data-campo-cancel="fechaNuevaOrdenDmy" data-orden="${ordSafe}"
                                value="${escaparHtml(it.fechaNuevaOrdenDmy || "")}" placeholder="DD/MM/AAAA">
                        </div>
                    ` : `<span style="color:var(--texto-secundario); font-size:0.78rem;">—</span>`}
                </td>
                <td style="text-align:center;">
                    <button type="button" class="btn-pildora ord-btn-mini ord-btn-regresar-cancel" data-action="regresar-cancelacion" data-orden="${ordSafe}"
                        title="No procedió la cancelación: regresa la orden a Órdenes Activas">
                        ↩ No procedió
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    return `
        <div class="ord-cancel-card">
            <div class="ord-cancel-head">
                <div>
                    <div class="ord-cancel-title">Solicitudes de Firma para Cancelación</div>
                    <div class="ord-cancel-sub">
                        Órdenes con <strong>"cancelar"</strong> en Seguimiento · Cruce automático por VIN sobre órdenes abiertas
                    </div>
                </div>
                <div class="ord-cancel-head-actions">
                    <span class="ord-bd-chip alert">${total} por cancelar</span>
                    <span class="ord-bd-chip warn">No procedió: ${totalDiag}</span>
                    <span class="ord-bd-chip ok">Sustituida: ${totalSust}</span>
                    <span class="ord-card-money">${moneyFormat.format(totalDinero)}</span>
                    <button type="button" class="btn-oscuro ord-btn-sm" id="ord-btn-descargar-cancel-excel" data-action="descargar-cancel-excel" ${totalSeleccionadas === 0 ? "disabled" : ""}>
                        ⬇ Descargar Solicitud Excel (${totalSeleccionadas})
                    </button>
                </div>
            </div>

            <div class="tabla-scroll">
                <table class="ord-table ord-cancel-table">
                    <thead>
                        <tr>
                            <th style="width:38px; text-align:center;">
                                <input type="checkbox" id="ord-cancel-chk-all" ${todasMarcadas ? "checked" : ""} title="Seleccionar / deseleccionar todas">
                            </th>
                            <th>Orden de Servicio</th>
                            <th>Fecha Apertura</th>
                            <th>VIN / Cliente</th>
                            <th>Asesor</th>
                            <th style="min-width:225px;">Comentarios (Formato Firma)</th>
                            <th style="min-width:170px;">Orden Sustituye / Fecha Nueva</th>
                            <th style="text-align:center;">Acción</th>
                        </tr>
                    </thead>
                    <tbody>${filasHtml}</tbody>
                </table>
            </div>
        </div>
    `;
}

export function htmlTablaResumenEjecutivo(secciones, global) {
    let html = `
        <table class="ord-mini-summary" id="ord-tabla-resumen-copiar">
            <thead>
                <tr>
                    <th style="text-align:left;">Departamento</th>
                    <th>&lt; 15 Días</th>
                    <th>15-29 Días</th>
                    <th>≥ 30 Días</th>
                    <th>Back Order (BO)</th>
                    <th>Total General</th>
                </tr>
            </thead>
            <tbody>
    `;

    TODAS_LAS_SECCIONES.forEach(k => {
        const sec = secciones[k];
        if (!sec || sec.ordenes.length === 0) return;
        html += `
            <tr>
                <td style="text-align:left;"><strong>${escaparHtml(sec.titulo)}</strong></td>
                <td class="ord-cell-ok"><strong>${sec.countOk}</strong><br><small>${moneyFormat.format(sec.moneyOk)}</small></td>
                <td class="${sec.countWarn > 0 ? "ord-cell-warn" : ""}"><strong>${sec.countWarn}</strong><br><small>${moneyFormat.format(sec.moneyWarn)}</small></td>
                <td class="${sec.countAlert > 0 ? "ord-cell-alert" : ""}"><strong>${sec.countAlert}</strong><br><small>${moneyFormat.format(sec.moneyAlert)}</small></td>
                <td class="${sec.countBO > 0 ? "ord-cell-bo" : ""}"><strong>${sec.countBO}</strong><br><small>${moneyFormat.format(sec.moneyBO)}</small></td>
                <td><strong>${sec.ordenes.length}</strong><br><strong style="color:var(--texto-principal);">${moneyFormat.format(sec.total)}</strong></td>
            </tr>
        `;
    });

    html += `
            <tr class="ord-summary-total-row">
                <td style="text-align:left;"><strong>TOTAL AGENCIA</strong></td>
                <td><strong>${global.ok}</strong><br><small>${moneyFormat.format(global.dineroOk)}</small></td>
                <td><strong>${global.warn}</strong><br><small>${moneyFormat.format(global.dineroWarn)}</small></td>
                <td><strong>${global.alert}</strong><br><small>${moneyFormat.format(global.dineroAlert)}</small></td>
                <td><strong>${global.bo}</strong><br><small>${moneyFormat.format(global.dineroBO)}</small></td>
                <td><strong>${global.total}</strong><br><small>${moneyFormat.format(global.dinero)}</small></td>
            </tr>
            </tbody>
        </table>
    `;
    return html;
}

export function htmlCeldaEstatus(item, key, cfg, puedePedir) {
    if (cfg.esRefacciones) {
        const esSiniestro = key === "A";
        const estaIncompleto = esSiniestro && item.estatus_pieza === ESTATUS_PIEZA.PIEZA_INCOMPLETA;

        if (estaIncompleto) {
            return `
                <div class="ord-estatus-stack">
                    <span class="ord-est-pill incompleto">⚠ Llegó Incompleto</span>
                    ${item.fecha_incompleto ? `<small class="ord-est-meta">Incompleto: ${escaparHtml(item.fecha_incompleto)}</small>` : ""}
                    ${item.detalle_incompleto ? `<small class="ord-est-meta ord-est-meta-warn">Falta: ${escaparHtml(item.detalle_incompleto)}</small>` : ""}
                    <button type="button" class="btn-oscuro ord-btn-mini" data-action="confirmar-pieza" data-orden="${escaparHtml(item.orden)}">
                        ✓ Llegó completo
                    </button>
                    <button type="button" class="btn-pildora ord-btn-mini ord-btn-incompleto" data-action="pieza-incompleta" data-orden="${escaparHtml(item.orden)}">
                        ✎ Editar faltante
                    </button>
                </div>
            `;
        }

        return `
            <div class="ord-estatus-stack">
                <span class="ord-est-pill pedido">En Pedido</span>
                ${item.fecha_pedido ? `<small class="ord-est-meta">${escaparHtml(item.fecha_pedido)}</small>` : ""}
                <button type="button" class="btn-oscuro ord-btn-mini" data-action="confirmar-pieza" data-orden="${escaparHtml(item.orden)}">
                    ${esSiniestro ? "✓ Llegó completo" : "✓ Confirmar llegada"}
                </button>
                ${esSiniestro ? `
                    <button type="button" class="btn-pildora ord-btn-mini ord-btn-incompleto" data-action="pieza-incompleta" data-orden="${escaparHtml(item.orden)}">
                        ⚠ Llegó incompleto
                    </button>
                ` : ""}
            </div>
        `;
    }

    if (cfg.modoCitas) {
        const hoyIso = obtenerFechaLocalISO();
        return `
            <div class="ord-citar-wrap">
                <span class="ord-est-pill llego">Pieza Llegó${item.fecha_llegada_pieza ? ` · ${escaparHtml(item.fecha_llegada_pieza)}` : ""}</span>
                <div class="ord-citar-row">
                    <input type="date" class="ord-input-fecha-cita" id="ord-fecha-cita-${escaparHtml(item.orden)}" min="${hoyIso}" value="${hoyIso}">
                    <button type="button" class="btn-oscuro ord-btn-mini" data-action="citar-unidad" data-orden="${escaparHtml(item.orden)}">
                        ✓ Citar
                    </button>
                </div>
            </div>
        `;
    }

    const est = item.estatus_pieza || "";
    const detalleExtra = est === ESTATUS_PIEZA.PIEZA_INCOMPLETA
        ? `${item.fecha_incompleto ? `<small class="ord-est-meta ord-est-meta-warn">Incompleto: ${escaparHtml(item.fecha_incompleto)}</small>` : ""}${item.detalle_incompleto ? `<small class="ord-est-meta ord-est-meta-warn">Falta: ${escaparHtml(item.detalle_incompleto)}</small>` : ""}`
        : (est === ESTATUS_PIEZA.CITADA && item.fecha_cita
            ? `<small class="ord-est-meta">Cita: ${escaparHtml(formatearIsoADmy(item.fecha_cita))}</small>`
            : (est === ESTATUS_PIEZA.PIEZA_LLEGO && item.fecha_llegada_pieza
                ? `<small class="ord-est-meta">Llegó: ${escaparHtml(item.fecha_llegada_pieza)}</small>`
                : (est === ESTATUS_PIEZA.UNIDAD_LLEGO && item.llegada_verificada_fecha
                    ? `<small class="ord-est-meta">Asistió: ${escaparHtml(item.llegada_verificada_fecha)}</small>`
                    : "")));

    if (cfg.esAdmin) {
        return `
            <div class="ord-estatus-stack">
                <select class="ord-sel-estatus ${claseBadgeEstatus(est)}" data-orden="${escaparHtml(item.orden)}" data-sec="${key}">
                    <option value="" ${est === "" ? "selected" : ""}>Sin estatus</option>
                    <option value="En Pedido" ${est === ESTATUS_PIEZA.EN_PEDIDO ? "selected" : ""}>En Pedido</option>
                    ${key === "A" || est === ESTATUS_PIEZA.PIEZA_INCOMPLETA ? `<option value="Llegó Incompleto" ${est === ESTATUS_PIEZA.PIEZA_INCOMPLETA ? "selected" : ""}>Llegó Incompleto</option>` : ""}
                    <option value="Pieza Llegó" ${est === ESTATUS_PIEZA.PIEZA_LLEGO ? "selected" : ""}>Pieza Llegó</option>
                    <option value="Citada" ${est === ESTATUS_PIEZA.CITADA ? "selected" : ""}>Citada</option>
                    <option value="Unidad Llegó" ${est === ESTATUS_PIEZA.UNIDAD_LLEGO ? "selected" : ""}>Unidad Llegó</option>
                    <option value="No Show" ${est === ESTATUS_PIEZA.NO_SHOW ? "selected" : ""}>No Show</option>
                </select>
                ${detalleExtra}
            </div>
        `;
    }

    if (puedePedir) {
        const extraOpt = est && est !== ESTATUS_PIEZA.EN_PEDIDO
            ? `<option value="${escaparHtml(est)}" selected>${escaparHtml(est)}</option>`
            : "";
        return `
            <div class="ord-estatus-stack">
                <select class="ord-sel-estatus ${claseBadgeEstatus(est)}" data-orden="${escaparHtml(item.orden)}" data-sec="${key}">
                    <option value="" ${est === "" ? "selected" : ""}>Sin estatus</option>
                    <option value="En Pedido" ${est === ESTATUS_PIEZA.EN_PEDIDO ? "selected" : ""}>En Pedido</option>
                    ${extraOpt}
                </select>
                ${detalleExtra}
            </div>
        `;
    }

    return est
        ? `<div class="ord-estatus-stack"><span class="ord-est-pill ${claseBadgeEstatus(est)}">${escaparHtml(est)}</span>${detalleExtra}</div>`
        : `<span style="color:var(--texto-secundario);">—</span>`;
}

function indicadorOrden(sortCfg, campo) {
    if (sortCfg.campo !== campo) return '<span class="ord-sort-ind">⇅</span>';
    return `<span class="ord-sort-ind">${sortCfg.dir === "asc" ? "▲" : "▼"}</span>`;
}

export function htmlTablaSeccion({ key, sec, sortCfg, tieneFiltro, cfg, puedePedir }) {
    const puedeEditarSeg = cfg.esAdmin;
    const puedeEditarObs = !cfg.esRefacciones && !cfg.modoCitas && (cfg.esAdmin || (cfg.rol !== "Visor" && cfg.seccionesEditables.includes(key)));
    const attrSeg = puedeEditarSeg ? "" : 'readonly disabled title="Solo Administrador puede editar Seguimiento"';
    const attrObs = puedeEditarObs ? "" : 'readonly disabled title="Solo lectura en esta sección"';
    const tituloColEstatus = cfg.esRefacciones ? "Confirmar Pieza" : (cfg.modoCitas ? "Programar Cita" : "Estatus");

    const filasHtml = sec.ordenes.map(item => {
        const badgeClass = item.semaforo === "bo" ? "bo" : (item.semaforo === "verde" ? "ok" : (item.semaforo === "amarillo" ? "warn" : "alert"));
        const bgColor = getPastelColor(item.comentario);
        const rowStyle = bgColor ? `style="background-color:${bgColor};"` : "";
        const subInfoAuto = item.placas || item.vin
            ? `<div class="ord-sub-vehiculo">${item.placas ? `Placas: <strong>${escaparHtml(item.placas)}</strong>` : ""}${item.placas && item.vin ? " · " : ""}${item.vin ? `VIN: ${escaparHtml(item.vin)}` : ""}</div>`
            : "";

        return `
            <tr id="ord-row-${escaparHtml(item.orden)}" ${rowStyle}>
                <td class="ord-cell-orden">
                    <div class="ord-orden-wrap">
                        <strong>${escaparHtml(item.orden)}</strong>
                        <button type="button" class="ord-btn-msg-fila" data-action="msg-orden" data-orden="${escaparHtml(item.orden)}" title="Enviar mensaje vía Lepa sobre esta orden">💬</button>
                    </div>
                </td>
                <td>${escaparHtml(item.nombre)}${subInfoAuto}</td>
                <td><span class="ord-asesor-txt">${escaparHtml(item.asesor)}</span></td>
                <td style="text-align:center;">
                    <span class="ord-badge-dias ${badgeClass}">${item.semaforo === "bo" ? "BO" : item.dias}</span>
                </td>
                <td class="ord-cell-money">${moneyFormat.format(item.importe)}</td>
                <td id="ord-est-cell-${escaparHtml(item.orden)}">${htmlCeldaEstatus(item, key, cfg, puedePedir)}</td>
                <td>
                    <input type="text" id="ord-seg-${escaparHtml(item.orden)}" class="ord-cell-input"
                        list="ord-list-comentarios" data-orden="${escaparHtml(item.orden)}" data-campo="comentario" data-sec="${key}"
                        placeholder="${puedeEditarSeg ? "Estatus..." : "—"}" value="${escaparHtml(item.comentario)}" ${attrSeg}>
                </td>
                <td>
                    <input type="text" id="ord-obs-${escaparHtml(item.orden)}" class="ord-cell-input"
                        list="ord-list-observaciones" data-orden="${escaparHtml(item.orden)}" data-campo="observaciones" data-sec="${key}"
                        placeholder="${puedeEditarObs ? "Añadir comentario..." : "—"}" value="${escaparHtml(item.observaciones)}" ${attrObs}>
                </td>
                <td id="ord-autor-${escaparHtml(item.orden)}"><span class="ord-autor-txt">${escaparHtml(item.autor || "—")}</span></td>
                <td class="ord-date-cell" id="ord-date-${escaparHtml(item.orden)}">${escaparHtml(item.fecha_mod || "")}</td>
            </tr>
        `;
    }).join("");

    return `
        <table class="ord-table">
            <thead>
                <tr>
                    <th>Orden</th>
                    <th>Cliente</th>
                    <th class="ord-th-sort ${sortCfg.campo === "asesor" ? "active" : ""}" data-action="sort" data-sec="${key}" data-campo="asesor" title="Clic para ordenar por Asesor">
                        Asesor ${indicadorOrden(sortCfg, "asesor")}
                    </th>
                    <th class="ord-th-sort ${sortCfg.campo === "dias" ? "active" : ""}" style="text-align:center;" data-action="sort" data-sec="${key}" data-campo="dias" title="Clic para ordenar por Días">
                        Días ${indicadorOrden(sortCfg, "dias")}
                    </th>
                    <th class="ord-th-sort ${sortCfg.campo === "importe" ? "active" : ""}" style="text-align:right;" data-action="sort" data-sec="${key}" data-campo="importe" title="Clic para ordenar por Importe">
                        Importe ${indicadorOrden(sortCfg, "importe")}
                    </th>
                    <th style="min-width:145px;">${tituloColEstatus}</th>
                    <th style="min-width:140px;">
                        <div class="ord-th-filter-wrap">
                            <span>Seguimiento</span>
                            <button type="button" class="ord-btn-filter ${tieneFiltro ? "activo" : ""}" data-action="open-filter" data-sec="${key}" title="Filtrar por Seguimiento">
                                ${SVG_FILTRO}
                            </button>
                        </div>
                    </th>
                    <th style="min-width:170px;">Comentarios</th>
                    <th>Autor</th>
                    <th class="ord-th-sort ${sortCfg.campo === "fecha" ? "active" : ""}" data-action="sort" data-sec="${key}" data-campo="fecha" title="Clic para ordenar por Fecha de modificación">
                        Fecha Mod. ${indicadorOrden(sortCfg, "fecha")}
                    </th>
                </tr>
            </thead>
            <tbody>${filasHtml}</tbody>
        </table>
    `;
}
