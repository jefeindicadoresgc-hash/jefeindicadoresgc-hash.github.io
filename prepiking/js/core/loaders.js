// Cargadores bajo demanda (XLSX, Chart.js y CSS de Órdenes) para PCs de bajos recursos

let promesaXlsx = null;
export function cargarXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (promesaXlsx) return promesaXlsx;

    const loadScript = (src) => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = src;
        script.onload = () => (window.XLSX ? resolve(window.XLSX) : reject(new Error("XLSX no disponible tras carga")));
        script.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
        document.head.appendChild(script);
    });

    const localUrl = new URL("../../vendor/xlsx.full.min.js", import.meta.url).href;
    const cdnUrl = "https://cdn.jsdelivr.net/npm/xlsx/dist/xlsx.full.min.js";

    promesaXlsx = loadScript(localUrl)
        .catch(() => loadScript(cdnUrl))
        .catch((err) => {
            promesaXlsx = null;
            throw new Error(err?.message || "No se pudo cargar la librería de Excel.");
        });
    return promesaXlsx;
}

let promesaExcelJs = null;
export function cargarExcelJs() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (promesaExcelJs) return promesaExcelJs;

    promesaExcelJs = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
        script.onload = () => resolve(window.ExcelJS);
        script.onerror = () => {
            promesaExcelJs = null;
            reject(new Error("No se pudo cargar el generador ExcelJS."));
        };
        document.head.appendChild(script);
    });
    return promesaExcelJs;
}

let promesaChart = null;
export function cargarChartJs() {
    if (window.Chart) return Promise.resolve(window.Chart);
    if (promesaChart) return promesaChart;

    promesaChart = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js";
        script.onload = () => resolve(window.Chart);
        script.onerror = () => {
            promesaChart = null;
            reject(new Error("No se pudo cargar Chart.js."));
        };
        document.head.appendChild(script);
    });
    return promesaChart;
}

export function asegurarEstilosOrdenes() {
    if (document.getElementById("ordenes-css-link")) return;
    const existe = Array.from(document.styleSheets || []).some(s => String(s.href || "").includes("ordenes.css"));
    if (existe) return;

    const link = document.createElement("link");
    link.id = "ordenes-css-link";
    link.rel = "stylesheet";
    link.href = new URL("../../CSS/ordenes.css", import.meta.url).href;
    document.head.appendChild(link);
}
