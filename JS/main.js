// #region 1. CONEXIONES FIREBASE (TRIPLE BASE DE DATOS) Y UTILIDADES GLOBALES
const configOrdenes = {
    apiKey: "AIzaSyCNnyVRFkdclX8SFTbilAmC05cXy63Me64",
    authDomain: "tablero-servicio-hyundai.firebaseapp.com",
    databaseURL: "https://tablero-servicio-hyundai-default-rtdb.firebaseio.com",
    projectId: "tablero-servicio-hyundai",
    storageBucket: "tablero-servicio-hyundai.firebasestorage.app",
    messagingSenderId: "455631253850",
    appId: "1:455631253850:web:f9385b23ebb6c333a14363"
};

const configAsesores = {
    apiKey: "AIzaSyA-x8ZZvJXAOK7Q18PVWPybmfPZ7xDBNHo",
    authDomain: "tablero-pruebas.firebaseapp.com",
    databaseURL: "https://tablero-pruebas-default-rtdb.firebaseio.com",
    projectId: "tablero-pruebas",
    storageBucket: "tablero-pruebas.firebasestorage.app",
    messagingSenderId: "900913447132",
    appId: "1:900913447132:web:fd3b5cc73af4263d69b419"
};

const configCRM = {
    apiKey: "AIzaSyC1DVA61DPFlbGSWr45GYqeAGg89-k5a4g",
    authDomain: "citas-hyundai-coatza.firebaseapp.com",
    projectId: "citas-hyundai-coatza",
    storageBucket: "citas-hyundai-coatza.firebasestorage.app",
    messagingSenderId: "333064695297",
    appId: "1:333064695297:web:da997c42555b2cb7bc1a00"
};

if (typeof firebase !== 'undefined' && !firebase.apps.length) {
    firebase.initializeApp(configOrdenes);
}

window.appPython = null;
window.firestorePython = null;
try {
    window.appPython = firebase.initializeApp(configAsesores, "AppPython");
    window.firestorePython = window.appPython.firestore();
} catch (error) {
    window.appPython = firebase.app("AppPython");
    window.firestorePython = window.appPython.firestore();
}

window.appCRM = null;
window.dbFirestoreCRM = null;
try {
    window.appCRM = firebase.initializeApp(configCRM, "AppCRM");
    window.dbFirestoreCRM = window.appCRM.firestore();
} catch (error) {
    window.appCRM = firebase.app("AppCRM");
    window.dbFirestoreCRM = window.appCRM.firestore();
}

window.database = firebase.database();
window.dbFirestore = window.firestorePython;

window.DB_NOTAS_COMPARTIDAS = {};
window.mxnFormat = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
window.datosRentabilidad = { totalGlobal: 0, items: [] };
window.utilidadMostrador = 0;
window.datosAsesores = { caratula: {}, kpi_config: {}, kpi_data: {}, servicios: {}, historial: {} };
window.objFilaMemoria = {};
window.vistaAdminActual = 'dashboard';

window.parseNumero = function (valor) {
    if (typeof valor === 'number') return isNaN(valor) ? 0 : valor;
    if (valor === null || valor === undefined) return 0;
    const limpio = String(valor).replace(/[^0-9.-]+/g, "");
    const num = parseFloat(limpio);
    return isNaN(num) ? 0 : num;
};

window.safeJSONParse = function (texto, respaldo = {}) {
    if (!texto) return respaldo;
    try { return JSON.parse(texto); } catch { return respaldo; }
};

window.escapeHTML = function (texto) {
    return String(texto ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
};

// Cargador bajo demanda (lazy) de librerías pesadas (Excel/PDF) para acelerar arranque
const _lazyLibsCache = {};
const _LAZY_LIBS_URLS = {
    xlsx: {
        url: 'https://cdn.sheetjs.com/xlsx-latest/package/dist/xlsx.full.min.js',
        check: () => typeof window.XLSX !== 'undefined'
    },
    exceljs: {
        url: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js',
        check: () => typeof window.ExcelJS !== 'undefined'
    },
    filesaver: {
        url: 'https://cdnjs.cloudflare.com/ajax/libs/FileSaver.js/2.0.5/FileSaver.min.js',
        check: () => typeof window.saveAs !== 'undefined'
    },
    jspdf: {
        url: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
        check: () => Boolean(window.jspdf?.jsPDF)
    }
};

window.asegurarLibreria = function (nombre) {
    const info = _LAZY_LIBS_URLS[nombre];
    if (!info) return Promise.resolve(false);
    if (info.check()) return Promise.resolve(true);
    if (_lazyLibsCache[nombre]) return _lazyLibsCache[nombre];

    _lazyLibsCache[nombre] = new Promise((resolve) => {
        const sc = document.createElement('script');
        sc.src = info.url;
        sc.async = true;
        sc.onload = () => resolve(info.check());
        sc.onerror = () => {
            delete _lazyLibsCache[nombre];
            resolve(false);
        };
        document.head.appendChild(sc);
    });
    return _lazyLibsCache[nombre];
};
// #endregion

// #region 2. INTERFAZ, NAVEGACIÓN BLINDADA, CAJÓN Y TOAST
const titulosAdmin = {
    dashboard: "KPI Ejecutivo y Rentabilidad · Hyundai Coatzacoalcos",
    rentabilidad: "KPI Ejecutivo y Rentabilidad · Hyundai Coatzacoalcos",
    refacciones: "Refacciones · Hyundai Coatzacoalcos",
    asesores: "Asesores y Ventas Perdidas · Hyundai Coatzacoalcos",
    "ventas-perdidas": "Asesores y Ventas Perdidas · Hyundai Coatzacoalcos",
    citas: "Citas, Prepiking y Auditoría · Hyundai Coatzacoalcos",
    prepiking: "Citas, Prepiking y Auditoría · Hyundai Coatzacoalcos",
    auditoria: "Citas, Prepiking y Auditoría · Hyundai Coatzacoalcos",
    taller: "Taller · Hyundai Coatzacoalcos",
    psfu: "PSFU · Hyundai Coatzacoalcos",
    equipo: "Equipo y Tareas · Hyundai Coatzacoalcos",
    gaeseon: "Idea Gaeseon · Mejora Continua"
};

const GRUPOS_ADMIN = {
    dashboard: {
        sidebarView: 'dashboard',
        tabs: [
            { view: 'dashboard', label: 'KPI Ejecutivo (30 Días)' },
            { view: 'rentabilidad', label: 'Rentabilidad' }
        ]
    },
    asesores: {
        sidebarView: 'asesores',
        tabs: [
            { view: 'asesores', label: 'Asesores y Comisiones' },
            { view: 'ventas-perdidas', label: 'Ventas Perdidas', badgeSource: 'badgeVpAdmin' }
        ]
    },
    citas: {
        sidebarView: 'citas',
        tabs: [
            { view: 'citas', label: 'Citas y Retención' },
            { view: 'prepiking', label: 'Prepiking' },
            { view: 'auditoria', label: 'Auditoría Citas', badgeSource: 'badgeAuditoriaAdmin' }
        ]
    }
};

const VISTA_A_GRUPO = {
    dashboard: 'dashboard',
    rentabilidad: 'dashboard',
    asesores: 'asesores',
    'ventas-perdidas': 'asesores',
    citas: 'citas',
    prepiking: 'citas',
    auditoria: 'citas'
};

function renderizarSubtabsGrupo(vista) {
    const bar = document.getElementById('subtabsGrupoAdmin');
    if (!bar) return;
    const grupoKey = VISTA_A_GRUPO[vista];
    const grupo = grupoKey ? GRUPOS_ADMIN[grupoKey] : null;
    if (!grupo) {
        bar.innerHTML = '';
        bar.classList.add('oculto');
        return;
    }

    bar.classList.remove('oculto');
    bar.innerHTML = grupo.tabs.map(tab => {
        const activa = tab.view === vista ? 'activa' : '';
        let badgeHtml = '';
        if (tab.badgeSource) {
            const src = document.getElementById(tab.badgeSource);
            const txt = src && !src.classList.contains('oculto') ? src.textContent.trim() : '';
            badgeHtml = `<span class="admin-subtab-badge ${txt && txt !== '0' ? '' : 'oculto'}" data-badge-mirror="${tab.badgeSource}">${window.escapeHTML(txt || '0')}</span>`;
        }
        return `<button type="button" class="admin-subtab-btn ${activa}" data-subview="${tab.view}"><span>${tab.label}</span>${badgeHtml}</button>`;
    }).join('');
}

function sincronizarBadgesSubtabs() {
    document.querySelectorAll('[data-badge-mirror]').forEach(el => {
        const src = document.getElementById(el.dataset.badgeMirror);
        if (!src) return;
        const ocultar = src.classList.contains('oculto') || !src.textContent.trim() || src.textContent.trim() === '0';
        el.textContent = src.textContent.trim() || '0';
        el.classList.toggle('oculto', ocultar);
    });
}

let toastTimer = null;
window.mostrarToast = function (mensaje) {
    const el = document.getElementById('toastAviso');
    if (!el) return alert(mensaje);
    el.innerText = mensaje;
    el.style.display = 'block';
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3400);
};
window.mostrarAlertaSpidey = window.mostrarToast;

window.toggleDrawer = function (forzarCerrar = false) {
    const drawer = document.getElementById('side-drawer');
    const backdrop = document.getElementById('drawerBackdrop');
    if (!drawer) return;
    const abrir = forzarCerrar ? false : !drawer.classList.contains('open');
    if (abrir && typeof window.activarTelemetriaOrdenes === 'function') {
        window.activarTelemetriaOrdenes();
    }
    drawer.classList.toggle('open', abrir);
    backdrop?.classList.toggle('open', abrir);
};

window.cambiarVistaAdmin = function (vista) {
    if (!vista) return;
    window.vistaAdminActual = vista;

    const grupoKey = VISTA_A_GRUPO[vista];
    const sidebarActivo = grupoKey ? GRUPOS_ADMIN[grupoKey].sidebarView : vista;

    document.querySelectorAll('.action[data-view]').forEach(btn => {
        btn.classList.toggle('activa', btn.dataset.view === sidebarActivo);
    });

    document.querySelectorAll('section[id^="vista-"]').forEach(sec => {
        sec.classList.add('oculto');
    });

    const target = document.getElementById(`vista-${vista}`);
    if (target) target.classList.remove('oculto');

    renderizarSubtabsGrupo(vista);
    document.getElementById('citasTopStrip')?.classList.toggle('oculto', vista !== 'citas');
    document.getElementById('prepTopStrip')?.classList.toggle('oculto', vista !== 'prepiking');

    const tituloEl = document.getElementById('tituloAdmin');
    if (tituloEl) tituloEl.innerText = titulosAdmin[vista] || "Administrador KPI";

    if (vista === 'dashboard') {
        if (typeof window.renderizarTablasSleepingOver === 'function') window.renderizarTablasSleepingOver();
        if (typeof window.actualizarGraficas === 'function') setTimeout(() => window.actualizarGraficas(true), 60);
    }
    if (vista === 'rentabilidad') {
        if (typeof window.activarTelemetriaOrdenes === 'function') window.activarTelemetriaOrdenes();
        if (typeof window.dibujarGraficaRentabilidad === 'function') setTimeout(() => window.dibujarGraficaRentabilidad(), 40);
    }
    if (vista === 'asesores') {
        if (typeof window.calcularRecepcionYSleepingAsesores === 'function') window.calcularRecepcionYSleepingAsesores();
        if (typeof window.dibujarGraficasAsesoresDetalle === 'function') setTimeout(() => window.dibujarGraficasAsesoresDetalle(true), 40);
    }
    if (vista === 'citas') {
        if (typeof window.activarTelemetriaOrdenes === 'function') window.activarTelemetriaOrdenes();
        setTimeout(() => {
            if (typeof window.dibujarGraficaCitasDiarias === 'function') window.dibujarGraficaCitasDiarias();
            if (typeof window.dibujarGraficaNoShowDiarios === 'function') window.dibujarGraficaNoShowDiarios();
            if (typeof window.dibujarGraficaSleepingDiarios === 'function') window.dibujarGraficaSleepingDiarios();
            if (typeof window.dibujarGraficaMotivosNoShow === 'function') window.dibujarGraficaMotivosNoShow();
        }, 40);
    }
    if (vista === 'prepiking' && typeof window.renderizarPrepiking === 'function') {
        window.renderizarPrepiking();
    }
    if (vista === 'taller') {
        if (typeof window.activarVistaTaller === 'function') window.activarVistaTaller();
        else if (typeof window.procesarDatosTaller === 'function') window.procesarDatosTaller();
    }
    if (vista === 'ventas-perdidas' && typeof window.renderizarVentasPerdidasAdmin === 'function') {
        setTimeout(() => window.renderizarVentasPerdidasAdmin(true), 40);
    }
    if (vista === 'auditoria' && typeof window.cargarAuditoriaCitas === 'function') {
        window.cargarAuditoriaCitas();
    }
    if (vista === 'refacciones' && typeof window.cargarKpiAlmacenRefacciones === 'function') {
        setTimeout(() => window.cargarKpiAlmacenRefacciones(), 40);
    }
    if (vista === 'psfu') {
        if (typeof window.activarVistaPsfu === 'function') window.activarVistaPsfu();
        else if (typeof window.renderizarPsfuAdmin === 'function') window.renderizarPsfuAdmin();
    }
    if (vista === 'equipo') {
        window.HyundaiGerenciaHubs?.refreshTasks?.();
    }
    if (vista === 'gaeseon') {
        window.HyundaiGerenciaHubs?.refreshGaeseon?.();
    }
};

window.actualizarTodoGerencia = async function () {
    const btn = document.getElementById('btnAdminActualizarAhora');
    if (btn) btn.disabled = true;
    try {
        const tareas = [];
        if (window.DataHub?.refreshNow) tareas.push(window.DataHub.refreshNow());
        if (typeof window.refrescarTelemetriaOrdenes === 'function') tareas.push(window.refrescarTelemetriaOrdenes(true));
        if (typeof window.escucharRefaccionesEnVivo === 'function') tareas.push(window.escucharRefaccionesEnVivo(true));
        if (typeof window.cargarAccesoriosEnVivo === 'function') tareas.push(window.cargarAccesoriosEnVivo(true));
        if (typeof window.refrescarPsfuAgregados === 'function') tareas.push(window.refrescarPsfuAgregados());
        if (window.HyundaiGerenciaHubs?.refreshAll) tareas.push(window.HyundaiGerenciaHubs.refreshAll());
        if (window.vistaAdminActual === 'refacciones' && typeof window.cargarKpiAlmacenRefacciones === 'function') {
            tareas.push(window.cargarKpiAlmacenRefacciones(true));
        }
        await Promise.allSettled(tareas);
        const syncEl = document.getElementById('adminSyncMeta');
        if (syncEl && window.DataHub?.getLastUpdatedText) {
            syncEl.textContent = window.DataHub.getLastUpdatedText();
        }
        window.mostrarToast?.('Datos actualizados.');
    } finally {
        if (btn) btn.disabled = false;
    }
};

// Delegación global de clics en el menú lateral y subpestañas (nunca falla)
document.addEventListener('click', (e) => {
    const subBtn = e.target.closest('.admin-subtab-btn[data-subview]');
    if (subBtn && subBtn.dataset.subview) {
        window.cambiarVistaAdmin(subBtn.dataset.subview);
        return;
    }
    const btn = e.target.closest('.action[data-view]');
    if (btn && btn.dataset.view) {
        window.cambiarVistaAdmin(btn.dataset.view);
    }
});
// #endregion

// #region 3. SNAPSHOTS MENSUALES (GUARDAR Y CARGAR EN FIRESTORE)
window.subirSnapshotMes = function () {
    if (!window.dbFirestore) return window.mostrarToast("Sin conexión a Firestore.");
    const mes = document.getElementById('select-mes').value;
    const anio = document.getElementById('select-anio').value;
    const clave = `${anio}_${mes}`;
    const fechaGuardado = new Date().toLocaleString('es-MX');

    if (typeof window.registrarCorteDiarioRentabilidad === 'function' &&
        (!window.curvaDiariaRentabilidad || Object.keys(window.curvaDiariaRentabilidad).length === 0) &&
        Array.isArray(window.datosRentabilidad?.items) && window.datosRentabilidad.items.length > 0) {
        window.registrarCorteDiarioRentabilidad();
    }

    const snapshotCompleto = {
        fecha_registro: fechaGuardado,
        mes,
        anio,
        objetivoMensual: window.parseNumero(document.getElementById('input-objetivo')?.value) || 1000000,
        rentabilidad: window.datosRentabilidad,
        asesores: window.datosAsesores,
        ordenesNotas: window.DB_NOTAS_COMPARTIDAS,
        ordenesMemoria: window.objOrdenesFacturadas || {},
        anioPasadoMemoria: window.objAnioPasado || {},
        objetivosFilaMemoria: window.objFilaMemoria || {},
        curvaDiariaRentabilidad: window.curvaDiariaRentabilidad || {},
        retencionConfig: {
            diasLV: document.getElementById('ret-dias-lv')?.value || 22,
            diasSab: document.getElementById('ret-dias-sab')?.value || 4,
            tecnicos: document.getElementById('ret-tecnicos')?.value || 5,
            objMant: document.getElementById('ret-obj-mant')?.value || 300,
            objOrd: document.getElementById('ret-obj-ord')?.value || 250
        }
    };

    window.dbFirestore.collection('historico_mensual').doc(clave).set(snapshotCompleto)
        .then(() => {
            if (typeof window.sincronizarSiniestrosWilliamsLive === 'function') {
                window.sincronizarSiniestrosWilliamsLive('guardar_mes');
            }
            window.mostrarToast(`Mes ${mes}/${anio} guardado en la nube.`);
            const lbl = document.getElementById('rentabilidad-fecha-act');
            if (lbl) lbl.innerText = "ÚLT. ACT: " + fechaGuardado;
            localStorage.removeItem(`objetivo_${anio}_${mes}`);
        })
        .catch((error) => {
            console.error("Error al guardar snapshot:", error);
            window.mostrarToast("Error al guardar: " + error.message);
        });
};

window.cargarSnapshotMes = function (silent = false) {
    if (!window.dbFirestore) return;
    const mes = document.getElementById('select-mes').value;
    const anio = document.getElementById('select-anio').value;
    const clave = `${anio}_${mes}`;

    const hoy = new Date();
    const esMesEnCurso = (mes === String(hoy.getMonth() + 1).padStart(2, '0') && anio === String(hoy.getFullYear()));

    if (document.getElementById('rentabilidad-fecha-act')) document.getElementById('rentabilidad-fecha-act').innerText = "ÚLT. ACT: BUSCANDO...";

    window.objOrdenesFacturadas = {};
    window.objAnioPasado = {};
    window.objFilaMemoria = {};
    window.curvaDiariaRentabilidad = {};
    window.datosRentabilidad = { items: [], totalGlobal: 0 };

    if (!esMesEnCurso) {
        window.datosAsesores = { caratula: {}, kpi_config: {}, kpi_data: {}, servicios: {}, historial: {} };
        ['asesores-ventas-objetivos', 'asesores-kpi-refacciones', 'asesores-pagos-totales', 'asesores-cantidad-servicios'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = "";
        });
        const labelAsesores = document.getElementById('asesores-fecha-act');
        if (labelAsesores) labelAsesores.innerText = "ÚLTIMA SINCRONIZACIÓN: SIN DATOS";
        window.totalServiciosAsesores = 0;
        window.datosAsesoresGrafica = { labels: [], objetivos: [], ventas: [] };
        window.datosAsesoresDetalleGrafica = { ventas: null, kpiRef: null, servicios: null };
        if (typeof window.dibujarGraficasAsesoresDetalle === 'function') window.dibujarGraficasAsesoresDetalle();
    } else if (window.datosAsesoresLive) {
        window.datosAsesores = window.datosAsesoresLive;
        if (typeof window.construirTablasAsesores === 'function') window.construirTablasAsesores();
    }

    window.dbFirestore.collection('historico_mensual').doc(clave).get()
        .then((doc) => {
            const objLocalGuardado = localStorage.getItem(`objetivo_${anio}_${mes}`);
            const inputObj = document.getElementById('input-objetivo');

            if (doc.exists) {
                const data = doc.data();
                if (document.getElementById('rentabilidad-fecha-act')) {
                    document.getElementById('rentabilidad-fecha-act').innerText = "ÚLT. ACT: " + (data.fecha_registro || "SIN REGISTRO");
                }

                if (inputObj) {
                    if (objLocalGuardado !== null) inputObj.value = objLocalGuardado;
                    else if (data.objetivoMensual) inputObj.value = data.objetivoMensual;
                    else inputObj.value = 1000000;
                }

                if (data.ordenesMemoria) window.objOrdenesFacturadas = data.ordenesMemoria;
                if (data.anioPasadoMemoria) window.objAnioPasado = data.anioPasadoMemoria;
                if (data.objetivosFilaMemoria) window.objFilaMemoria = data.objetivosFilaMemoria;
                if (data.curvaDiariaRentabilidad) window.curvaDiariaRentabilidad = data.curvaDiariaRentabilidad;

                if (data.rentabilidad) window.datosRentabilidad = data.rentabilidad;
                if (data.asesores && !esMesEnCurso) {
                    window.datosAsesores = data.asesores;
                    if (typeof window.construirTablasAsesores === 'function') window.construirTablasAsesores();
                }

                if (data.retencionConfig) {
                    if (document.getElementById('ret-dias-lv')) document.getElementById('ret-dias-lv').value = data.retencionConfig.diasLV;
                    if (document.getElementById('ret-dias-sab')) document.getElementById('ret-dias-sab').value = data.retencionConfig.diasSab;
                    if (document.getElementById('ret-tecnicos')) document.getElementById('ret-tecnicos').value = data.retencionConfig.tecnicos;
                    if (document.getElementById('ret-obj-mant')) document.getElementById('ret-obj-mant').value = data.retencionConfig.objMant;
                    if (document.getElementById('ret-obj-ord')) document.getElementById('ret-obj-ord').value = data.retencionConfig.objOrd;
                }

                if (!silent) window.mostrarToast(`Datos de ${mes}/${anio} cargados.`);
            } else {
                if (document.getElementById('rentabilidad-fecha-act')) document.getElementById('rentabilidad-fecha-act').innerText = "ÚLT. ACT: SIN DATOS GUARDADOS";
                if (inputObj) inputObj.value = objLocalGuardado !== null ? objLocalGuardado : 1000000;
            }

            if (typeof window.calcularRentabilidad === 'function') window.calcularRentabilidad();
            if (typeof window.calcularRetencion === 'function') window.calcularRetencion();
            if (esMesEnCurso && doc.exists && Array.isArray(window.datosRentabilidad?.items) && window.datosRentabilidad.items.length > 0 && typeof window.sincronizarSiniestrosWilliamsLive === 'function') {
                window.sincronizarSiniestrosWilliamsLive('carga_mes_actual');
            }
        })
        .catch((error) => {
            console.error("Error al cargar snapshot:", error);
            if (typeof window.calcularRentabilidad === 'function') window.calcularRentabilidad();
        });
};
// #endregion

// #region 4. SINCRONIZACIÓN DE BADGES EN SUBPESTAÑAS
function observarBadgesSubtabs() {
    ['badgeVpAdmin', 'badgeAuditoriaAdmin'].forEach(id => {
        const el = document.getElementById(id);
        if (!el || typeof MutationObserver === 'undefined') return;
        const obs = new MutationObserver(sincronizarBadgesSubtabs);
        obs.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
    });
}
// #endregion

// #region 5. INICIALIZACIÓN Y ATAJOS DE TECLADO
document.addEventListener("DOMContentLoaded", () => {
    const now = new Date();
    const elMes = document.getElementById('select-mes');
    const elAnio = document.getElementById('select-anio');
    if (elMes) elMes.value = String(now.getMonth() + 1).padStart(2, '0');
    if (elAnio) elAnio.value = String(now.getFullYear());

    const selectDiaCitas = document.getElementById('select-dia-citas');
    if (selectDiaCitas) {
        for (let i = 1; i <= 31; i++) {
            const val = String(i).padStart(2, '0');
            selectDiaCitas.innerHTML += `<option value="${val}">Día ${val}</option>`;
        }
    }

    if (elMes) elMes.addEventListener('change', () => {
        window.cargarSnapshotMes(true);
        window.DataHub?.refreshNow?.('ordenes_facturadas_detalle');
        if (typeof window.renderizarVentasPerdidasAdmin === 'function') window.renderizarVentasPerdidasAdmin();
        if (typeof window.renderizarPsfuAdmin === 'function') window.renderizarPsfuAdmin();
        if (window.vistaAdminActual === 'refacciones' && typeof window.cargarKpiAlmacenRefacciones === 'function') window.cargarKpiAlmacenRefacciones();
    });
    if (elAnio) elAnio.addEventListener('change', () => {
        window.cargarSnapshotMes(true);
        window.DataHub?.refreshNow?.('ordenes_facturadas_detalle');
        if (typeof window.renderizarVentasPerdidasAdmin === 'function') window.renderizarVentasPerdidasAdmin();
        if (typeof window.renderizarPsfuAdmin === 'function') window.renderizarPsfuAdmin();
        if (window.vistaAdminActual === 'refacciones' && typeof window.cargarKpiAlmacenRefacciones === 'function') window.cargarKpiAlmacenRefacciones();
    });

    document.getElementById('btnAdminActualizarAhora')?.addEventListener('click', () => {
        window.actualizarTodoGerencia();
    });

    const dockMenu = document.getElementById('dockMenu');
    const areaTrabajo = document.getElementById('areaTrabajo');
    document.getElementById('btnToggleDock')?.addEventListener('click', () => {
        const escondido = dockMenu.classList.toggle('escondido');
        areaTrabajo.classList.toggle('dock-oculto', escondido);
    });

    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
            e.preventDefault();
            window.subirSnapshotMes();
        } else if (e.key === 'Escape') {
            window.toggleDrawer(true);
            ['citas-modal', 'auditoria-modal', 'carpeta-modal', 'vp-bitacora-modal', 'unidad-detalle-modal'].forEach(id => {
                const modal = document.getElementById(id);
                if (modal) modal.style.display = 'none';
            });
        }
    });

    observarBadgesSubtabs();
    renderizarSubtabsGrupo(window.vistaAdminActual || 'dashboard');
    if (typeof window.inicializarCalendariosCustom === 'function') {
        window.inicializarCalendariosCustom();
    }
    window.cargarSnapshotMes(true);
});
// #endregion

// #region 6. CALENDARIO EDITORIAL PERSONALIZADO (GLOBAL PARA TODOS LOS INPUT DATE)
(function () {
    const MESES_LARGO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const DIAS_SEMANA = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];

    let popoverEl = null;
    let inputActivo = null;
    let triggerActivo = null;
    let vistaAnio = new Date().getFullYear();
    let vistaMes = new Date().getMonth();

    function formatearISO(anio, mesIdx, dia) {
        return `${anio}-${String(mesIdx + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }

    function parsearISO(iso) {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return null;
        return { anio: parseInt(m[1], 10), mes: parseInt(m[2], 10) - 1, dia: parseInt(m[3], 10) };
    }

    function formatearTextoBoton(iso) {
        const p = parsearISO(iso);
        if (!p) return 'Seleccionar fecha';
        return `${String(p.dia).padStart(2, '0')} ${MESES_CORTO[p.mes]} ${p.anio}`;
    }

    function obtenerMapaActividadPrepiking(anio, mesIdx) {
        const mapa = {};
        if (!inputActivo || inputActivo.id !== 'prepiking-fecha' || !window.datosCitasRaw) return mapa;
        const mesStr = String(mesIdx + 1).padStart(2, '0');
        const anioStr = String(anio);

        Object.values(window.datosCitasRaw).forEach(c => {
            if (!c || !c.Fecha) return;
            const p = String(c.Fecha).split('/');
            if (p.length < 3) return;
            const d = parseInt(p[0].trim(), 10);
            const m = p[1].trim().padStart(2, '0');
            const a = p[2].trim();
            if (m === mesStr && a === anioStr && !isNaN(d)) {
                if (!mapa[d]) mapa[d] = { citas: 0, noShow: 0 };
                mapa[d].citas++;
                const asist = String(c.asistio || '').toLowerCase().trim();
                if (asist === 'no' || asist === 'no show') mapa[d].noShow++;
            }
        });
        return mapa;
    }

    function asegurarPopover() {
        if (popoverEl) return popoverEl;
        popoverEl = document.createElement('div');
        popoverEl.id = 'customCalendarPopover';
        popoverEl.className = 'custom-calendar-popover';
        popoverEl.setAttribute('role', 'dialog');
        popoverEl.setAttribute('aria-label', 'Selector de fecha');
        document.body.appendChild(popoverEl);

        popoverEl.addEventListener('click', (e) => e.stopPropagation());

        document.addEventListener('click', (e) => {
            if (!popoverEl.classList.contains('abierto')) return;
            if (popoverEl.contains(e.target)) return;
            if (triggerActivo && triggerActivo.contains(e.target)) return;
            cerrarCalendario();
        });

        window.addEventListener('resize', () => {
            if (popoverEl.classList.contains('abierto')) posicionarPopover();
        });

        window.addEventListener('scroll', () => {
            if (popoverEl.classList.contains('abierto')) posicionarPopover();
        }, true);

        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && popoverEl.classList.contains('abierto')) {
                cerrarCalendario();
            }
        });

        return popoverEl;
    }

    function cerrarCalendario() {
        if (popoverEl) popoverEl.classList.remove('abierto');
        if (triggerActivo) triggerActivo.classList.remove('abierto');
        inputActivo = null;
        triggerActivo = null;
    }

    function posicionarPopover() {
        if (!popoverEl || !triggerActivo) return;
        const rect = triggerActivo.getBoundingClientRect();
        const popW = 292;
        const popH = popoverEl.offsetHeight || 310;

        let left = rect.left;
        if (left + popW > window.innerWidth - 12) {
            left = Math.max(12, window.innerWidth - popW - 12);
        }

        let top = rect.bottom + 8;
        if (top + popH > window.innerHeight - 12 && rect.top - popH - 8 > 12) {
            top = rect.top - popH - 8;
        }

        popoverEl.style.left = `${left}px`;
        popoverEl.style.top = `${top}px`;
    }

    function seleccionarFecha(iso) {
        if (!inputActivo) return;
        const target = inputActivo;
        target.value = iso;
        target.dispatchEvent(new Event('change', { bubbles: true }));
        cerrarCalendario();
    }

    function renderizarCalendario() {
        const pop = asegurarPopover();
        const hoy = new Date();
        const hoyISO = formatearISO(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
        const selISO = inputActivo ? inputActivo.value : '';
        const actividad = obtenerMapaActividadPrepiking(vistaAnio, vistaMes);

        const primerDiaSem = new Date(vistaAnio, vistaMes, 1).getDay();
        const diasEnMes = new Date(vistaAnio, vistaMes + 1, 0).getDate();
        const diasMesAnt = new Date(vistaAnio, vistaMes, 0).getDate();

        const anioMin = Math.min(2024, vistaAnio - 2);
        const anioMax = Math.max(2028, vistaAnio + 2);
        let opcionesAnio = '';
        for (let a = anioMin; a <= anioMax; a++) {
            opcionesAnio += `<option value="${a}" ${a === vistaAnio ? 'selected' : ''}>${a}</option>`;
        }
        const opcionesMes = MESES_LARGO.map((m, idx) =>
            `<option value="${idx}" ${idx === vistaMes ? 'selected' : ''}>${m}</option>`
        ).join('');

        let diasHTML = '';
        for (let i = primerDiaSem - 1; i >= 0; i--) {
            const d = diasMesAnt - i;
            const fAnt = new Date(vistaAnio, vistaMes - 1, d);
            const iso = formatearISO(fAnt.getFullYear(), fAnt.getMonth(), fAnt.getDate());
            diasHTML += `<button type="button" class="cal-day fuera-mes" data-iso="${iso}">${d}</button>`;
        }

        for (let d = 1; d <= diasEnMes; d++) {
            const iso = formatearISO(vistaAnio, vistaMes, d);
            const clases = ['cal-day'];
            if (iso === hoyISO) clases.push('es-hoy');
            if (iso === selISO) clases.push('seleccionado');

            const act = actividad[d];
            let dots = '';
            if (act) {
                dots = `<span class="cal-day-dots">
                    ${act.citas > act.noShow ? '<span class="cal-dot"></span>' : ''}
                    ${act.noShow > 0 ? '<span class="cal-dot noshow"></span>' : ''}
                </span>`;
            }

            diasHTML += `<button type="button" class="${clases.join(' ')}" data-iso="${iso}">
                <span>${d}</span>
                ${dots}
            </button>`;
        }

        const totalCeldas = primerDiaSem + diasEnMes;
        const restantes = (7 - (totalCeldas % 7)) % 7;
        for (let d = 1; d <= restantes; d++) {
            const fSig = new Date(vistaAnio, vistaMes + 1, d);
            const iso = formatearISO(fSig.getFullYear(), fSig.getMonth(), fSig.getDate());
            diasHTML += `<button type="button" class="cal-day fuera-mes" data-iso="${iso}">${d}</button>`;
        }

        pop.innerHTML = `
            <div class="cal-head">
                <div class="cal-title-group">
                    <select class="cal-select" id="calSelMes" aria-label="Mes">${opcionesMes}</select>
                    <select class="cal-select" id="calSelAnio" aria-label="Año">${opcionesAnio}</select>
                </div>
                <div class="cal-nav-group">
                    <button type="button" class="cal-nav-btn" id="calPrevMes" title="Mes anterior" aria-label="Mes anterior">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="15 18 9 12 15 6"/></svg>
                    </button>
                    <button type="button" class="cal-nav-btn" id="calNextMes" title="Mes siguiente" aria-label="Mes siguiente">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
                    </button>
                </div>
            </div>
            <div class="cal-weekdays">${DIAS_SEMANA.map(d => `<span>${d}</span>`).join('')}</div>
            <div class="cal-days">${diasHTML}</div>
            <div class="cal-footer">
                <button type="button" class="cal-foot-btn" id="calBtnCerrar">Cerrar</button>
                <button type="button" class="cal-foot-btn primario" id="calBtnHoy">Ir a Hoy</button>
            </div>
        `;

        pop.querySelector('#calSelMes')?.addEventListener('change', (e) => {
            vistaMes = parseInt(e.target.value, 10);
            renderizarCalendario();
        });
        pop.querySelector('#calSelAnio')?.addEventListener('change', (e) => {
            vistaAnio = parseInt(e.target.value, 10);
            renderizarCalendario();
        });
        pop.querySelector('#calPrevMes')?.addEventListener('click', () => {
            vistaMes--;
            if (vistaMes < 0) { vistaMes = 11; vistaAnio--; }
            renderizarCalendario();
        });
        pop.querySelector('#calNextMes')?.addEventListener('click', () => {
            vistaMes++;
            if (vistaMes > 11) { vistaMes = 0; vistaAnio++; }
            renderizarCalendario();
        });
        pop.querySelector('#calBtnCerrar')?.addEventListener('click', cerrarCalendario);
        pop.querySelector('#calBtnHoy')?.addEventListener('click', () => seleccionarFecha(hoyISO));

        pop.querySelectorAll('.cal-day[data-iso]').forEach(btn => {
            btn.addEventListener('click', () => seleccionarFecha(btn.dataset.iso));
        });
    }

    function abrirCalendario(input, trigger) {
        const pop = asegurarPopover();
        if (inputActivo === input && pop.classList.contains('abierto')) {
            cerrarCalendario();
            return;
        }
        if (triggerActivo) triggerActivo.classList.remove('abierto');

        inputActivo = input;
        triggerActivo = trigger;
        triggerActivo.classList.add('abierto');

        const parsed = parsearISO(input.value);
        const ref = parsed || { anio: new Date().getFullYear(), mes: new Date().getMonth() };
        vistaAnio = ref.anio;
        vistaMes = ref.mes;

        renderizarCalendario();
        pop.classList.add('abierto');
        posicionarPopover();
    }

    window.inicializarCalendariosCustom = function () {
        const inputs = document.querySelectorAll('input[type="date"].admin-input');
        const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

        inputs.forEach(input => {
            if (input.dataset.customDateReady === '1') return;
            input.dataset.customDateReady = '1';

            const wrap = document.createElement('span');
            wrap.className = 'custom-date-wrap';
            input.parentNode.insertBefore(wrap, input);
            wrap.appendChild(input);
            input.classList.add('custom-date-input-nativo');
            input.setAttribute('tabindex', '-1');

            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'custom-date-trigger';
            trigger.innerHTML = `<span class="custom-date-label">${formatearTextoBoton(input.value)}</span>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`;
            wrap.appendChild(trigger);

            const labelEl = trigger.querySelector('.custom-date-label');
            const actualizarLabel = () => {
                if (labelEl) labelEl.textContent = formatearTextoBoton(input.value);
            };

            if (desc && desc.get && desc.set) {
                Object.defineProperty(input, 'value', {
                    configurable: true,
                    get() { return desc.get.call(this); },
                    set(val) {
                        desc.set.call(this, val);
                        actualizarLabel();
                    }
                });
            }

            input.addEventListener('change', actualizarLabel);
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                abrirCalendario(input, trigger);
            });

            // Si un <label for="..."> apunta al input, abrir el calendario al darle clic
            if (input.id) {
                const lbl = document.querySelector(`label[for="${input.id}"]`);
                if (lbl) {
                    lbl.addEventListener('click', (e) => {
                        e.preventDefault();
                        abrirCalendario(input, trigger);
                    });
                }
            }
        });
    };
})();
// #endregion