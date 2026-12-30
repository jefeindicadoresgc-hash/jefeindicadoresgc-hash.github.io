import { dbCorporativo } from "../config/firebase.js";
import { ref, get, child } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { escapeHTML, formatMoney } from "../utils/formatters.js";
import { createPeriodicPoller, normalizeText } from "../../../JS/shared/firebase_sync.js";

const LINEAS_COMPRAS = ["MOBIS", "SEMI-SINTETICO", "SINTETICO", "WURTH", "LLANTAS", "ACCESORIOS"];

let acmeRowsCache = [];
let eventosRegistrados = false;
let pollerAcme = null;

function buildConsultaRows(data) {
    if (!data || typeof data !== "object") return [];
    const rows = [];

    if (data.ventas && typeof data.ventas === "object") {
        const m = data.ventas.mostrador || {};
        const t = data.ventas.taller || {};

        const mObj = Number(m.obj) || 0;
        const mVen = Number(m.venta) || 0;
        const mCos = Number(m.costo) || 0;
        const mUti = mVen - mCos;
        const mAlc = mObj > 0 ? Math.round((mVen / mObj) * 100) : 0;

        const tObj = Number(t.obj) || 0;
        const tVen = Number(t.venta) || 0;
        const tCos = Number(t.costo) || 0;
        const tUti = tVen - tCos;
        const tAlc = tObj > 0 ? Math.round((tVen / tObj) * 100) : 0;

        rows.push({
            categoria: "VENTAS",
            categoriaLabel: "Ventas Refacciones",
            concepto: "Mostrador",
            colObj: formatMoney(mObj),
            colReal: formatMoney(mVen),
            colSec: formatMoney(mCos),
            colRes: `${formatMoney(mUti)} (${mAlc}%)`,
            ok: mAlc >= 100
        });
        rows.push({
            categoria: "VENTAS",
            categoriaLabel: "Ventas Refacciones",
            concepto: "Taller",
            colObj: formatMoney(tObj),
            colReal: formatMoney(tVen),
            colSec: formatMoney(tCos),
            colRes: `${formatMoney(tUti)} (${tAlc}%)`,
            ok: tAlc >= 100
        });

        const totObj = mObj + tObj;
        const totVen = mVen + tVen;
        const totCos = mCos + tCos;
        const totUti = totVen - totCos;
        const totAlc = totObj > 0 ? Math.round((totVen / totObj) * 100) : 0;
        rows.push({
            categoria: "VENTAS",
            categoriaLabel: "Ventas Refacciones",
            concepto: "Total Ventas",
            colObj: formatMoney(totObj),
            colReal: formatMoney(totVen),
            colSec: formatMoney(totCos),
            colRes: `${formatMoney(totUti)} (${totAlc}%)`,
            ok: totAlc >= 100,
            esTotal: true
        });
    }

    if (data.compras && typeof data.compras === "object") {
        const extraKeys = Object.keys(data.compras).filter((k) => !LINEAS_COMPRAS.includes(k));
        const allLines = [...LINEAS_COMPRAS, ...extraKeys];
        let totObj = 0;
        let totReal = 0;

        allLines.forEach((linea) => {
            const row = data.compras[linea];
            if (!row || typeof row !== "object") return;
            const obj = Number(row.obj) || 0;
            const real = Number(row.real) || 0;
            totObj += obj;
            totReal += real;
            const dif = real - obj;
            const alc = obj > 0 ? Math.round((real / obj) * 100) : 0;
            rows.push({
                categoria: "COMPRAS",
                categoriaLabel: "Compras Planta",
                concepto: linea,
                colObj: formatMoney(obj),
                colReal: formatMoney(real),
                colSec: formatMoney(dif),
                colRes: `${alc}%`,
                ok: alc >= 100
            });
        });

        if (allLines.some((l) => data.compras[l])) {
            const totDif = totReal - totObj;
            const totAlc = totObj > 0 ? Math.round((totReal / totObj) * 100) : 0;
            rows.push({
                categoria: "COMPRAS",
                categoriaLabel: "Compras Planta",
                concepto: "Total Compras",
                colObj: formatMoney(totObj),
                colReal: formatMoney(totReal),
                colSec: formatMoney(totDif),
                colRes: `${totAlc}%`,
                ok: totAlc >= 100,
                esTotal: true
            });
        }
    }

    return rows;
}

function renderTablaAcme() {
    const tbody = document.getElementById("acme-tbody-consulta");
    if (!tbody) return;

    const filtroTipo = document.getElementById("acme-filtro-tipo")?.value || "TODOS";
    const q = normalizeText(document.getElementById("acme-buscar")?.value || "");

    const filtradas = acmeRowsCache.filter((r) => {
        if (filtroTipo !== "TODOS" && r.categoria !== filtroTipo) return false;
        if (q) {
            const hay = normalizeText(`${r.categoriaLabel} ${r.concepto}`);
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (filtradas.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--texto-secundario); padding:24px;">No hay datos registrados para este periodo o filtro.</td></tr>`;
        return;
    }

    tbody.innerHTML = filtradas.map((r) => `
        <tr style="${r.esTotal ? "background:var(--fondo-suave); font-weight:700;" : ""}">
            <td>${escapeHTML(r.categoriaLabel)}</td>
            <td style="font-weight:700;">${escapeHTML(r.concepto)}</td>
            <td style="text-align:right;">${escapeHTML(r.colObj)}</td>
            <td style="text-align:right; font-weight:700;">${escapeHTML(r.colReal)}</td>
            <td style="text-align:right;">${escapeHTML(r.colSec)}</td>
            <td style="text-align:right; font-weight:700; color:${r.ok ? "var(--color-ok)" : "var(--color-error)"};">${escapeHTML(r.colRes)}</td>
        </tr>
    `).join("");
}

async function cargarDatosAcme() {
    const monthEl = document.getElementById("acme-month");
    const month = monthEl ? monthEl.value : "";
    if (!/^\d{4}-\d{2}$/.test(month)) return;

    try {
        const snapshot = await get(child(ref(dbCorporativo), `respaldos/${month}`));
        acmeRowsCache = snapshot.exists() ? buildConsultaRows(snapshot.val() || {}) : [];
        renderTablaAcme();
    } catch (error) {
        console.error("Error cargando consulta ACME:", error);
        const tbody = document.getElementById("acme-tbody-consulta");
        if (tbody) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--color-error); padding:20px;">No se pudieron consultar los datos en la nube.</td></tr>`;
        }
    }
}

function registrarEventosAcme() {
    if (eventosRegistrados) return;
    eventosRegistrados = true;

    document.addEventListener("click", async (e) => {
        if (e.target.closest("#btn-acme-load")) {
            await (pollerAcme ? pollerAcme.refreshNow({ force: true }) : cargarDatosAcme());
        }
    });

    document.addEventListener("change", async (e) => {
        if (!e.target) return;
        if (e.target.id === "acme-month") {
            await (pollerAcme ? pollerAcme.refreshNow({ force: true }) : cargarDatosAcme());
        } else if (e.target.id === "acme-filtro-tipo") {
            renderTablaAcme();
        }
    });

    document.addEventListener("input", (e) => {
        if (e.target && e.target.id === "acme-buscar") {
            renderTablaAcme();
        }
    });
}

window.inicializarAcme = function () {
    const today = new Date();
    const acmeMonth = document.getElementById("acme-month");
    if (acmeMonth && !acmeMonth.value) {
        acmeMonth.value = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
    }

    registrarEventosAcme();

    if (!pollerAcme) {
        pollerAcme = createPeriodicPoller({
            intervalMs: 90000,
            immediate: false,
            onTick: async () => {
                const sec = document.getElementById("sec-acme");
                if (sec && sec.style.display === "none") return;
                await cargarDatosAcme();
            },
            onStateChange: (st) => {
                const el = document.getElementById("acme-sync-status");
                if (el) el.textContent = st.lastUpdatedText;
            }
        });
        pollerAcme.start();
    }

    pollerAcme.refreshNow({ force: true });
};

window.refrescarAcmeConsulta = () => pollerAcme ? pollerAcme.refreshNow({ force: true }) : cargarDatosAcme();
