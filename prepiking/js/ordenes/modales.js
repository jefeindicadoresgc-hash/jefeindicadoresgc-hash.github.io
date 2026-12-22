// Capa flotante: Menú de Filtros por Seguimiento, Modal de Desglose y Ajustes de Usuarios
import { dbOrdenes, ref, set, remove } from "../core/firebase-ordenes.js";
import {
    METADATOS_SECCIONES,
    moneyFormat,
    escaparHtml,
    getPastelColor,
    cargarXlsx,
    mostrarToast,
    copiarTablaHtml
} from "../core/utils-ordenes.js";

export function montarCapaFlotanteOrdenes({
    getDatosGlobales,
    getEstatusDisponibles,
    getFiltrosSeccion,
    onAplicarFiltro,
    esSuperAdmin,
    onAbrirUsuarios
}) {
    document.getElementById("ord-floating-layer")?.remove();
    const layer = document.createElement("div");
    layer.id = "ord-floating-layer";
    layer.innerHTML = `
        <div id="ord-floating-filter" class="ord-floating-filter oculto">
            <div class="ord-floating-filter-head">
                <span>Filtrar: <strong id="ord-filter-title"></strong></span>
                <button type="button" class="ord-btn-cerrar-x" id="ord-close-filter">✕</button>
            </div>
            <div id="ord-filter-list" class="ord-floating-filter-list"></div>
            <div class="ord-floating-filter-foot">
                <button type="button" class="btn-oscuro ord-btn-sm" id="ord-apply-filter" style="width:100%;">Aplicar Filtro</button>
            </div>
        </div>

        <div id="ord-kpi-modal" class="fondo-modal">
            <div class="caja-modal ord-modal-grande">
                <div class="ord-modal-head">
                    <h3 id="ord-modal-title" style="margin:0;">Desglose de Datos</h3>
                    <button type="button" class="ord-btn-cerrar-x" id="ord-close-modal">✕</button>
                </div>

                <div class="ord-modal-filtro-bar">
                    <label for="ord-modal-semaforo" style="font-size:0.82rem; font-weight:600; color:var(--texto-secundario);">Antigüedad:</label>
                    <select id="ord-modal-semaforo" class="portal-campo ord-select-sm">
                        <option value="todos">Mostrar Todas las Órdenes</option>
                        <option value="verde">Solo Verde (&lt; 15 días)</option>
                        <option value="amarillo">Solo Amarillo (15 a 29 días)</option>
                        <option value="rojo">Solo Rojo (≥ 30 días)</option>
                        <option value="bo">Solo Back Order (BO)</option>
                    </select>
                </div>

                <div id="ord-modal-main-view">
                    <div style="font-size:0.76rem; color:var(--texto-secundario); margin-bottom:10px;">
                        Haz clic en cualquier fila para ver el detalle filtrado.
                    </div>
                    <div class="ord-desglose-grid">
                        <div class="ord-desglose-box">
                            <h4>Por Seguimiento</h4>
                            <div id="ord-table-estatus"></div>
                        </div>
                        <div class="ord-desglose-box">
                            <h4>Por Comentarios</h4>
                            <div id="ord-table-obs"></div>
                        </div>
                        <div class="ord-desglose-box">
                            <h4>Por Asesor</h4>
                            <div id="ord-table-asesor"></div>
                        </div>
                    </div>
                </div>

                <div id="ord-modal-detail-view" class="oculto">
                    <div class="ord-detail-bar">
                        <button type="button" class="btn-pildora ord-btn-sm" id="ord-back-modal">← Volver</button>
                        <strong id="ord-detalle-titulo" style="font-size:0.9rem;">Detalle Filtrado</strong>
                        <div style="display:flex; gap:8px; margin-left:auto;">
                            <button type="button" class="btn-pildora ord-btn-sm" id="ord-copy-detail">📋 Copiar</button>
                            <button type="button" class="btn-oscuro ord-btn-sm" id="ord-export-detail">⬇ Excel</button>
                        </div>
                    </div>
                    <div class="tabla-scroll" id="ord-detalle-tabla"></div>
                </div>
            </div>
        </div>

        <div id="ord-settings-modal" class="fondo-modal">
            <div class="caja-modal ord-modal-grande">
                <div class="ord-modal-head">
                    <h3 style="margin:0;">⚙ Gestión de Usuarios — Control de Órdenes</h3>
                    <button type="button" class="ord-btn-cerrar-x" id="ord-close-settings">✕</button>
                </div>

                <div class="ord-settings-form">
                    <div>
                        <label class="portal-etiqueta" style="margin-top:0;">Contraseña / Código</label>
                        <input type="text" id="ord-set-pass" class="portal-campo ord-input-sm" placeholder="Ej. YCD3">
                    </div>
                    <div>
                        <label class="portal-etiqueta" style="margin-top:0;">Nombre Real del Usuario</label>
                        <input type="text" id="ord-set-nombre" class="portal-campo ord-input-sm" placeholder="Ej. Juan Pérez">
                    </div>
                    <div>
                        <label class="portal-etiqueta" style="margin-top:0;">Rol del Sistema</label>
                        <select id="ord-set-rol" class="portal-campo ord-input-sm">
                            <option value="Administrador">Administrador</option>
                            <option value="Asesor">Asesor (Standard)</option>
                            <option value="Refacciones">Refacciones (Solo En Pedido)</option>
                            <option value="Visor">Visor (Solo Lectura)</option>
                        </select>
                    </div>
                    <div>
                        <label class="portal-etiqueta" style="margin-top:0;">Secciones Permitidas (Ver y Editar)</label>
                        <div class="ord-chk-grid">
                            <label><input type="checkbox" class="ord-chk-sec" value="S"> Seminuevos (S)</label>
                            <label><input type="checkbox" class="ord-chk-sec" value="A"> Siniestros (A)</label>
                            <label><input type="checkbox" class="ord-chk-sec" value="N"> Normales (N)</label>
                            <label><input type="checkbox" class="ord-chk-sec" value="G"> Garantías (G)</label>
                            <label><input type="checkbox" class="ord-chk-sec" value="V"> Ventas/Previas (V)</label>
                            <label><input type="checkbox" class="ord-chk-sec" value="I"> Internas (I)</label>
                        </div>
                    </div>
                    <div style="grid-column: 1 / -1; display:flex; justify-content:flex-end;">
                        <button type="button" class="btn-oscuro ord-btn-sm" id="ord-btn-save-user">Guardar Usuario</button>
                    </div>
                </div>

                <div class="tabla-scroll" style="margin-top:14px;">
                    <table>
                        <thead>
                            <tr>
                                <th>Código</th>
                                <th>Nombre</th>
                                <th>Rol</th>
                                <th>Secciones</th>
                                <th>Último Acceso</th>
                                <th>Acción</th>
                            </tr>
                        </thead>
                        <tbody id="ord-usuarios-tbody"></tbody>
                    </table>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(layer);

    const elFloatingFilter = document.getElementById("ord-floating-filter");
    const elFilterTitle = document.getElementById("ord-filter-title");
    const elFilterList = document.getElementById("ord-filter-list");
    const elKpiModal = document.getElementById("ord-kpi-modal");
    const elModalTitle = document.getElementById("ord-modal-title");
    const elModalSemaforo = document.getElementById("ord-modal-semaforo");
    const elModalMainView = document.getElementById("ord-modal-main-view");
    const elModalDetailView = document.getElementById("ord-modal-detail-view");
    const elTableEstatus = document.getElementById("ord-table-estatus");
    const elTableObs = document.getElementById("ord-table-obs");
    const elTableAsesor = document.getElementById("ord-table-asesor");
    const elDetalleTitulo = document.getElementById("ord-detalle-titulo");
    const elDetalleTabla = document.getElementById("ord-detalle-tabla");
    const elSettingsModal = document.getElementById("ord-settings-modal");
    const elUsuariosTbody = document.getElementById("ord-usuarios-tbody");

    let activeFilterSection = null;
    let currentSectionKey = null;

    function sincronizarChkAll() {
        const chkAll = document.getElementById("ord-chk-all-filtro");
        const items = Array.from(elFilterList.querySelectorAll(".ord-chk-filtro"));
        if (chkAll) chkAll.checked = items.length > 0 && items.every(c => c.checked);
    }

    function cerrarMenuFiltro() {
        elFloatingFilter.classList.add("oculto");
        activeFilterSection = null;
    }

    function abrirMenuFiltro(boton, sectionKey) {
        activeFilterSection = sectionKey;
        elFilterTitle.textContent = METADATOS_SECCIONES[sectionKey]?.titulo || sectionKey;

        const estatusLista = getEstatusDisponibles(sectionKey);
        const ocultos = getFiltrosSeccion(sectionKey) || new Set();

        const itemsHtml = estatusLista.map(est => `
            <label class="ord-filter-item">
                <input type="checkbox" class="ord-chk-filtro" value="${escaparHtml(est)}" ${ocultos.has(est) ? "" : "checked"}>
                <span>${escaparHtml(est)}</span>
            </label>
        `).join("");

        elFilterList.innerHTML = `
            <label class="ord-filter-item ord-filter-all">
                <input type="checkbox" id="ord-chk-all-filtro">
                <strong>(Seleccionar Todo)</strong>
            </label>
            ${itemsHtml || '<div class="ord-vacio-mini">Sin estatus disponibles</div>'}
        `;

        const rect = boton.getBoundingClientRect();
        const left = Math.min(window.innerWidth - 265, Math.max(12, rect.left - 180));
        const top = Math.min(window.innerHeight - 280, rect.bottom + 8);
        elFloatingFilter.style.left = `${left}px`;
        elFloatingFilter.style.top = `${top}px`;
        elFloatingFilter.classList.remove("oculto");

        sincronizarChkAll();
    }

    function aplicarFiltroModal() {
        const datosGlobales = getDatosGlobales();
        if (!currentSectionKey || !datosGlobales?.[currentSectionKey]) return;

        const filtro = elModalSemaforo.value;
        const ordenes = datosGlobales[currentSectionKey].ordenes.filter(
            o => filtro === "todos" || o.semaforo === filtro
        );

        const cs = {};
        const co = {};
        const ca = {};
        ordenes.forEach(o => {
            const s1 = o.comentario?.trim() || "Sin Estatus";
            const s2 = o.observaciones?.trim() || "Sin Comentario";
            const s3 = o.asesor || "Sin Asignar";
            cs[s1] = (cs[s1] || 0) + 1;
            co[s2] = (co[s2] || 0) + 1;
            ca[s3] = (ca[s3] || 0) + 1;
        });

        const construirTabla = (obj, tipo, badgeCls) => {
            const entries = Object.entries(obj).sort((a, b) => b[1] - a[1]);
            if (entries.length === 0) return '<div class="ord-vacio-mini">Sin datos.</div>';
            return `
                <table class="ord-desglose-table">
                    <thead><tr><th style="text-align:left;">Categoría</th><th style="text-align:right;">Cant.</th></tr></thead>
                    <tbody>
                        ${entries.map(([label, count]) => `
                            <tr data-action="ver-detalle" data-tipo="${tipo}" data-valor="${escaparHtml(label)}">
                                <td style="text-align:left;">${escaparHtml(label)}</td>
                                <td style="text-align:right;"><span class="ord-count-badge ${badgeCls}">${count}</span></td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            `;
        };

        elTableEstatus.innerHTML = construirTabla(cs, "comentario", "gris");
        elTableObs.innerHTML = construirTabla(co, "observaciones", "verde");
        elTableAsesor.innerHTML = construirTabla(ca, "asesor", "oscuro");
    }

    function abrirDesglose(key) {
        const datosGlobales = getDatosGlobales();
        if (!datosGlobales?.[key]) return;
        currentSectionKey = key;
        elModalTitle.textContent = `Análisis: ${datosGlobales[key].titulo}`;
        elModalSemaforo.value = "todos";
        elModalMainView.classList.remove("oculto");
        elModalDetailView.classList.add("oculto");
        elKpiModal.style.display = "flex";
        aplicarFiltroModal();
    }

    function verDetalleFiltrado(tipo, valor) {
        const datosGlobales = getDatosGlobales();
        if (!currentSectionKey || !datosGlobales?.[currentSectionKey]) return;

        elModalMainView.classList.add("oculto");
        elModalDetailView.classList.remove("oculto");
        elDetalleTitulo.textContent = `Filtrado por: ${valor}`;

        const filtro = elModalSemaforo.value;
        const filtradas = datosGlobales[currentSectionKey].ordenes
            .filter(o => {
                if (filtro !== "todos" && o.semaforo !== filtro) return false;
                const val = tipo === "asesor"
                    ? (o.asesor || "Sin Asignar")
                    : (tipo === "comentario" ? (o.comentario?.trim() || "Sin Estatus") : (o.observaciones?.trim() || "Sin Comentario"));
                return val === valor;
            })
            .sort((a, b) => b.dias - a.dias);

        elDetalleTabla.innerHTML = `
            <table id="ord-tabla-detalle-copiar">
                <thead>
                    <tr>
                        <th>Orden</th><th>Cliente</th><th>Asesor</th><th>Días</th>
                        <th style="text-align:right;">Importe</th><th>Estatus</th><th>Seguimiento</th><th>Comentarios</th>
                    </tr>
                </thead>
                <tbody>
                    ${filtradas.map(o => `
                        <tr style="background-color:${getPastelColor(o.comentario)};">
                            <td><strong>${escaparHtml(o.orden)}</strong></td>
                            <td>${escaparHtml(o.nombre)}</td>
                            <td>${escaparHtml(o.asesor)}</td>
                            <td style="text-align:center;">${o.semaforo === "bo" ? "BO" : o.dias}</td>
                            <td style="text-align:right;">${moneyFormat.format(o.importe)}</td>
                            <td>${escaparHtml(o.estatus_pieza || "—")}</td>
                            <td>${escaparHtml(o.comentario || "—")}</td>
                            <td>${escaparHtml(o.observaciones || "—")}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        `;
    }

    function abrirAjustes() {
        if (!esSuperAdmin()) {
            const pwd = prompt("Acceso Restringido (Súper Administrador):");
            if (pwd !== "2099") {
                if (pwd !== null) alert("Acceso denegado.");
                return;
            }
        }
        onAbrirUsuarios?.();
        elSettingsModal.style.display = "flex";
    }

    function renderizarUsuarios(dbUsuarios, elActivityTbody) {
        const ahora = Date.now();
        const filasAjustes = [];
        const filasActividad = [];

        Object.entries(dbUsuarios || {}).forEach(([pwd, u]) => {
            if (!u) return;
            const secStr = Array.isArray(u.secciones) && u.secciones.length > 0 ? u.secciones.join(", ") : "Ninguna";
            const ultimoAcceso = u.ultimo_acceso || "Nunca";

            let inactividadHtml = '<span style="color:var(--texto-secundario); font-weight:600;">Nunca ha entrado</span>';
            if (u.timestamp_acceso) {
                const dias = Math.floor((ahora - u.timestamp_acceso) / 86400000);
                inactividadHtml = dias <= 0
                    ? '<span style="color:var(--color-ok); font-weight:700;">Activo hoy</span>'
                    : `<span style="color:var(--color-error); font-weight:700;">Inactivo hace ${dias} día(s)</span>`;
            }

            filasAjustes.push(`
                <tr>
                    <td><strong>${escaparHtml(pwd)}</strong></td>
                    <td>${escaparHtml(u.nombre || "")}</td>
                    <td>${escaparHtml(u.rol || "")}</td>
                    <td>${escaparHtml(secStr)}</td>
                    <td style="color:var(--texto-secundario); font-size:0.78rem;">${escaparHtml(ultimoAcceso)}</td>
                    <td style="text-align:center;">
                        <button type="button" class="btn-pildora ord-btn-sm" data-action="del-user" data-pwd="${escaparHtml(pwd)}" style="color:var(--color-error); border-color:var(--color-error);">Eliminar</button>
                    </td>
                </tr>
            `);

            filasActividad.push(`
                <tr>
                    <td style="text-align:left;"><strong>${escaparHtml(u.nombre || "")}</strong> <span style="color:var(--texto-secundario); font-size:0.75rem;">(${escaparHtml(pwd)})</span></td>
                    <td>${escaparHtml(u.rol || "")}</td>
                    <td>${inactividadHtml}</td>
                </tr>
            `);
        });

        elUsuariosTbody.innerHTML = filasAjustes.join("") || '<tr><td colspan="6" style="text-align:center; padding:14px;">Sin usuarios registrados.</td></tr>';
        if (elActivityTbody) {
            elActivityTbody.innerHTML = filasActividad.join("") || '<tr><td colspan="3" style="text-align:center; padding:14px;">Sin usuarios registrados.</td></tr>';
        }
    }

    // Listeners de la capa flotante
    document.getElementById("ord-close-filter").addEventListener("click", cerrarMenuFiltro);
    document.getElementById("ord-apply-filter").addEventListener("click", () => {
        if (!activeFilterSection) return;
        const ocultos = new Set();
        elFilterList.querySelectorAll(".ord-chk-filtro").forEach(chk => {
            if (!chk.checked) ocultos.add(chk.value);
        });
        const sec = activeFilterSection;
        cerrarMenuFiltro();
        onAplicarFiltro(sec, ocultos);
    });

    elFilterList.addEventListener("change", (e) => {
        if (e.target.id === "ord-chk-all-filtro") {
            elFilterList.querySelectorAll(".ord-chk-filtro").forEach(chk => { chk.checked = e.target.checked; });
        } else if (e.target.classList.contains("ord-chk-filtro")) {
            sincronizarChkAll();
        }
    });

    document.getElementById("ord-close-modal").addEventListener("click", () => { elKpiModal.style.display = "none"; });
    elModalSemaforo.addEventListener("change", aplicarFiltroModal);
    document.getElementById("ord-back-modal").addEventListener("click", () => {
        elModalDetailView.classList.add("oculto");
        elModalMainView.classList.remove("oculto");
    });
    document.getElementById("ord-copy-detail").addEventListener("click", () => {
        copiarTablaHtml("ord-tabla-detalle-copiar", "Detalle copiado al portapapeles");
    });
    document.getElementById("ord-export-detail").addEventListener("click", async () => {
        const tabla = document.getElementById("ord-tabla-detalle-copiar");
        if (!tabla) return;
        try {
            const XLSX = await cargarXlsx();
            const fecha = new Date().toLocaleDateString("es-MX").replace(/\//g, "-");
            XLSX.writeFile(XLSX.utils.table_to_book(tabla, { sheet: "Detalle" }), `Detalle_Ordenes_${fecha}.xlsx`);
        } catch (err) {
            alert("Error al exportar detalle: " + err.message);
        }
    });
    elModalMainView.addEventListener("click", (e) => {
        const row = e.target.closest("tr[data-action='ver-detalle']");
        if (row) verDetalleFiltrado(row.dataset.tipo, row.dataset.valor);
    });

    document.getElementById("ord-close-settings").addEventListener("click", () => { elSettingsModal.style.display = "none"; });
    document.getElementById("ord-btn-save-user").addEventListener("click", () => {
        const pass = document.getElementById("ord-set-pass").value.trim();
        const nombre = document.getElementById("ord-set-nombre").value.trim();
        const rol = document.getElementById("ord-set-rol").value;
        const secciones = Array.from(document.querySelectorAll(".ord-chk-sec:checked")).map(cb => cb.value);

        if (!pass || !nombre) return alert("Completa el código y el nombre del usuario.");
        set(ref(dbOrdenes, `usuarios/${pass}`), { nombre, rol, secciones })
            .then(() => {
                mostrarToast("Usuario guardado");
                document.getElementById("ord-set-pass").value = "";
                document.getElementById("ord-set-nombre").value = "";
                document.querySelectorAll(".ord-chk-sec").forEach(cb => { cb.checked = false; });
            })
            .catch(err => alert("Error al guardar usuario: " + err.message));
    });

    elUsuariosTbody.addEventListener("click", (e) => {
        const btnDel = e.target.closest("[data-action='del-user']");
        if (!btnDel) return;
        const pwd = btnDel.dataset.pwd;
        if (confirm(`¿Eliminar al usuario "${pwd}"?`)) {
            remove(ref(dbOrdenes, `usuarios/${pwd}`))
                .then(() => mostrarToast("Usuario eliminado"))
                .catch(err => alert("Error al eliminar usuario: " + err.message));
        }
    });

    document.addEventListener("click", (e) => {
        if (e.target === elKpiModal) elKpiModal.style.display = "none";
        if (e.target === elSettingsModal) elSettingsModal.style.display = "none";
        if (!elFloatingFilter.classList.contains("oculto") && !elFloatingFilter.contains(e.target) && !e.target.closest("[data-action='open-filter']")) {
            cerrarMenuFiltro();
        }
    });

    return { abrirMenuFiltro, abrirDesglose, abrirAjustes, renderizarUsuarios };
}
