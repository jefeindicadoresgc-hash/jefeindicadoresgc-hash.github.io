import { dbCorporativo } from "../config/firebase.js";
import { ref, get } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { escapeHTML, formatMoney } from "../utils/formatters.js";
import { createPeriodicPoller, normalizeText } from "../../../JS/shared/firebase_sync.js";

const MESES = [
    "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
    "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"
];

let datosConsulta = [];
let eventosInicializados = false;
let pollerAccesorios = null;

function getPeriodoSeleccionado() {
    const anio = document.getElementById("acc-anio-reporte")?.value || String(new Date().getFullYear());
    const mes = document.getElementById("acc-mes-reporte")?.value || MESES[new Date().getMonth()];
    return { anio, mes };
}

function normalizarListaFirebase(valor) {
    if (!valor) return [];
    if (Array.isArray(valor)) return valor.filter(Boolean);
    if (typeof valor === "object") return Object.values(valor).filter(Boolean);
    return [];
}

function poblarSelectoresAnio() {
    const anioActual = new Date().getFullYear();
    const anios = [];
    const inicio = Math.min(2025, anioActual - 1);
    const fin = Math.max(2028, anioActual + 2);
    for (let y = inicio; y <= fin; y++) anios.push(y);

    const sel = document.getElementById("acc-anio-reporte");
    if (!sel) return;
    const valorPrevio = sel.value;
    sel.innerHTML = anios.map((y) => `<option value="${y}">${y}</option>`).join("");
    sel.value = valorPrevio || String(anioActual);
}

function poblarFiltroAsesores() {
    const sel = document.getElementById("acc-filtro-asesor");
    if (!sel) return;
    const prev = sel.value || "TODOS";
    const asesores = Array.from(new Set(
        datosConsulta.map((d) => String(d.nombreAsesor || "").trim()).filter(Boolean)
    )).sort((a, b) => a.localeCompare(b));

    sel.innerHTML = `<option value="TODOS">Todos los asesores</option>` +
        asesores.map((a) => `<option value="${escapeHTML(a)}">${escapeHTML(a)}</option>`).join("");
    if (asesores.includes(prev)) sel.value = prev;
}

function renderTablaResultados() {
    const tbody = document.getElementById("acc-tbody-resultados");
    if (!tbody) return;

    const filtroAsesor = document.getElementById("acc-filtro-asesor")?.value || "TODOS";
    const q = normalizeText(document.getElementById("acc-buscar")?.value || "");

    const filtrados = datosConsulta.filter((item) => {
        if (filtroAsesor !== "TODOS" && String(item.nombreAsesor || "").trim() !== filtroAsesor) {
            return false;
        }
        if (q) {
            const hay = normalizeText(`${item.factura || ""} ${item.cliente || ""} ${item.idAsesor || ""} ${item.nombreAsesor || ""}`);
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (filtrados.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:var(--texto-secundario); padding:24px;">No hay registros para mostrar en este periodo o filtro.</td></tr>`;
        return;
    }

    const fragment = document.createDocumentFragment();
    filtrados.forEach((item) => {
        const costo = Number(item.costo_M) || 0;
        const venta = Number(item.venta_J) || 0;
        const ventaIva = Number(item.ventaIva_L) || 0;
        const utilidad = Number(item.utilidad_N) || 0;

        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td><strong>${escapeHTML(item.factura || "")}</strong></td>
            <td>${escapeHTML(item.cliente || "")}</td>
            <td style="text-align:center;">${escapeHTML(item.idAsesor || "")}</td>
            <td>${escapeHTML(item.nombreAsesor || "")}</td>
            <td style="text-align:right;">${formatMoney(costo)}</td>
            <td style="text-align:right;">${formatMoney(venta)}</td>
            <td style="text-align:right;">${formatMoney(ventaIva)}</td>
            <td style="text-align:right; font-weight:700; color:${utilidad < 0 ? "var(--color-error)" : "var(--color-ok)"};">${formatMoney(utilidad)}</td>
        `;
        fragment.appendChild(tr);
    });
    tbody.innerHTML = "";
    tbody.appendChild(fragment);
}

async function cargarMesDesdeNube() {
    const { anio, mes } = getPeriodoSeleccionado();
    try {
        const snapshot = await get(ref(dbCorporativo, `accesorios/ventas_${anio}/${mes}`));
        datosConsulta = snapshot.exists() ? normalizarListaFirebase(snapshot.val()) : [];
        poblarFiltroAsesores();
        renderTablaResultados();
    } catch (error) {
        console.error("Error cargando consulta de accesorios:", error);
        const tbody = document.getElementById("acc-tbody-resultados");
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:var(--color-error); padding:20px;">No se pudieron consultar los datos en la nube.</td></tr>`;
        }
    }
}

function registrarEventosAccesorios() {
    if (eventosInicializados) return;
    eventosInicializados = true;

    document.addEventListener("click", async (e) => {
        if (e.target.closest("#btn-acc-refresh")) {
            await (pollerAccesorios ? pollerAccesorios.refreshNow({ force: true }) : cargarMesDesdeNube());
        }
    });

    document.addEventListener("change", async (e) => {
        if (!e.target) return;
        if (e.target.id === "acc-mes-reporte" || e.target.id === "acc-anio-reporte") {
            await (pollerAccesorios ? pollerAccesorios.refreshNow({ force: true }) : cargarMesDesdeNube());
        } else if (e.target.id === "acc-filtro-asesor") {
            renderTablaResultados();
        }
    });

    document.addEventListener("input", (e) => {
        if (e.target && e.target.id === "acc-buscar") {
            renderTablaResultados();
        }
    });
}

window.inicializarAccesorios = async function () {
    poblarSelectoresAnio();

    const mesSelect = document.getElementById("acc-mes-reporte");
    if (mesSelect && !mesSelect.dataset.initialized) {
        mesSelect.value = MESES[new Date().getMonth()];
        mesSelect.dataset.initialized = "true";
    }

    registrarEventosAccesorios();

    if (!pollerAccesorios) {
        pollerAccesorios = createPeriodicPoller({
            intervalMs: 90000,
            immediate: false,
            onTick: async () => {
                const sec = document.getElementById("sec-accesorios");
                if (sec && sec.style.display === "none") return;
                await cargarMesDesdeNube();
            },
            onStateChange: (st) => {
                const el = document.getElementById("acc-sync-status");
                if (el) el.textContent = st.lastUpdatedText;
            }
        });
        pollerAccesorios.start();
    }

    await pollerAccesorios.refreshNow({ force: true });
};

window.refrescarAccesoriosConsulta = () => pollerAccesorios ? pollerAccesorios.refreshNow({ force: true }) : cargarMesDesdeNube();
