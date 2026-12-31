'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    REPO_ROOT,
    createFirebaseMock,
    createBrowserEnv,
    loadEsModule
} = require('./helpers/env_mock');

const PYTHON_DB_URL = 'https://tablero-pruebas-default-rtdb.firebaseio.com';
const ORDENES_DB_URL = 'https://tablero-servicio-hyundai-default-rtdb.firebaseio.com';
const flush = (ms = 25) => new Promise(r => setTimeout(r, ms));

function buildExtendedStubs(fbMock, firestoreStore = new Map()) {
    const rtdbApi = fbMock.getModularRtdbApi(fbMock.getDb(PYTHON_DB_URL));
    const deepClone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
    const mergeDeep = (target, src) => {
        const out = { ...(target && typeof target === 'object' ? target : {}) };
        for (const [k, v] of Object.entries(src || {})) {
            if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
                out[k] = mergeDeep(out[k], v);
            } else {
                out[k] = deepClone(v);
            }
        }
        return out;
    };

    const fsInstance = { _store: firestoreStore };
    const fsApi = {
        getFirestore: () => fsInstance,
        collection: (_db, colName) => ({ colName }),
        doc: (_db, colName, docId) => ({ colName, docId }),
        getDoc: async (docRef) => {
            const key = `${docRef.colName}/${docRef.docId}`;
            const val = firestoreStore.get(key);
            return {
                exists: () => val !== undefined,
                data: () => deepClone(val)
            };
        },
        setDoc: async (docRef, val, opts = {}) => {
            const key = `${docRef.colName}/${docRef.docId}`;
            const prev = firestoreStore.get(key);
            const next = opts?.merge ? mergeDeep(prev, val) : deepClone(val);
            firestoreStore.set(key, next);
            fbMock.writes.push({ dbKey: 'firestore', op: 'setDoc', path: key, payload: deepClone(val), merge: Boolean(opts?.merge), ts: Date.now() });
        },
        addDoc: async (colRef, val) => {
            const id = `FS_${firestoreStore.size + 1}`;
            const key = `${colRef.colName}/${id}`;
            firestoreStore.set(key, deepClone(val));
            fbMock.writes.push({ dbKey: 'firestore', op: 'addDoc', path: key, payload: deepClone(val), ts: Date.now() });
            return { id };
        },
        serverTimestamp: () => 1700000000000
    };

    const appApi = {
        initializeApp: (cfg, name) => fbMock.firebase.initializeApp(cfg, name),
        getApps: () => fbMock.firebase.apps,
        getApp: (name) => fbMock.firebase.app(name)
    };

    const dbApi = {
        ...rtdbApi,
        child: (refObj, sub) => refObj.child(sub)
    };

    return {
        'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js': appApi,
        'https://www.gstatic.com/firebasejs/10.4.0/firebase-app.js': appApi,
        'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js': fsApi,
        'https://www.gstatic.com/firebasejs/10.4.0/firebase-firestore.js': fsApi,
        'https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js': dbApi,
        'https://www.gstatic.com/firebasejs/10.4.0/firebase-database.js': dbApi
    };
}

function seedOrdenesUsers(fbMock) {
    fbMock.seedRtdb(ORDENES_DB_URL, 'usuarios', {
        YCD0: { nombre: 'Almacén Coatza', rol: 'Refacciones', secciones: ['A', 'S', 'N', 'V', 'G', 'I'] },
        GAR1: { nombre: 'Ana Garantías', rol: 'Garantías', secciones: ['G'] },
        SIN1: { nombre: 'Carlos Siniestros', rol: 'Siniestros', secciones: ['A'] },
        YCA0: { nombre: 'Admin Órdenes', rol: 'Administrador', esAdmin: true, secciones: ['A', 'S', 'N', 'V', 'G', 'I'] }
    });
}

// ============================================================================
// 1. MOVIL REFACCIONES (R4)
// ============================================================================
test('R4 movil-refacciones: omits excluded modules/VIN history, unlocks Cotizador, mobile Layout merge write, Prepiking/Ordenes 1-tap & read-only Planta', async () => {
    const html = fs.readFileSync(path.join(REPO_ROOT, 'movil-refacciones/index.html'), 'utf8');
    const js = fs.readFileSync(path.join(REPO_ROOT, 'movil-refacciones/app.js'), 'utf8');

    // Structural omissions: no Inventario lock, Sobrantes/Obsoletos, Pedido 1.5m, Accesorios, or past-quote VIN search
    assert.equal(/sobrantes|obsoletos|pedido_estadistico|accesorios/i.test(html), false, 'movil-refacciones HTML must omit Sobrantes/Obsoletos/Pedido/Accesorios');
    assert.equal(/cargarUltimasCotizaciones|recrearCotizacion|inventarioAlDia|pedido_estadistico|obsoletos/i.test(js), false, 'movil-refacciones JS must omit excluded modules and daily inventory lock');
    assert.equal(html.includes('kpi-grid'), false, 'Planta read-only view must have no summary cards');

    const fbMock = createFirebaseMock();
    seedOrdenesUsers(fbMock);

    const fsStore = new Map([
        ['configuracion/ubicaciones_almacen', { datos: { '2630035505': { anaquelKey: 'A1', ubicacionStr: 'ANAQUEL A1 - NIVEL 2 - S3', extra: 'NIVEL 2 - S3' } } }],
        ['configuracion/inventario_meta', { partes: 1 }],
        ['configuracion/inventario_parte_0', { lista: [{ serie: '26300-35505', descripcion: 'FILTRO ACEITE', precio: 185, disponible: 8 }] }],
        ['configuracion/catalogo_cotizadas_meta', { modelos: {} }]
    ]);

    const today = new Date();
    const dmyToday = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const dmyTomorrow = `${String(tomorrow.getDate()).padStart(2, '0')}/${String(tomorrow.getMonth() + 1).padStart(2, '0')}/${tomorrow.getFullYear()}`;
    const ymNow = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', {
        '178801': { Folio: '178801', Fecha: dmyTomorrow, Hora: '09:00', Cliente: 'Pedro Ruiz', Vehiculo: 'CRETA GLS IVT', VIN: 'MALC12345R0123456', Placas: 'YAA100', Servicio: 'Mto 10k', Asesor: '01 ASE- LUIS JARED' }
    });
    fbMock.seedRtdb(ORDENES_DB_URL, 'excel_meta', { fecha_subida: `${dmyToday} 09:00`, ts: 100 });
    fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', {
        fecha_subida: `${dmyToday} 09:00`,
        datos_json: JSON.stringify([
            { Orden: 'G7001', Nombre: 'Lucía Gar', Auto: 'TUCSON', Asesor: 'LUIS JARED', Dias: 5 },
            { Orden: 'A7002', Nombre: 'Mario Sin', Auto: 'HB20', Asesor: 'EUGENIA', Dias: 9 },
            { Orden: 'N7003', Nombre: 'Carla Nor', Auto: 'I10', Asesor: 'LUIS JARED', Dias: 3 },
            { Orden: 'N7004', Nombre: 'Luis BO', Auto: 'CRETA', Asesor: 'LUIS JARED', Dias: 12 }
        ])
    });
    fbMock.seedRtdb(ORDENES_DB_URL, 'notas', {
        G7001: { estatus_pieza: 'En Pedido' },
        A7002: { estatus_pieza: 'En Pedido' },
        N7003: { estatus_pieza: 'En Pedido' },
        N7004: { estatus_pieza: 'En Pedido', comentario: 'BO' }
    });
    fbMock.seedRtdb(PYTHON_DB_URL, `respaldos/${ymNow}`, {
        ventas: { mostrador: { obj: 100000, venta: 80000, costo: 50000 }, taller: { obj: 200000, venta: 210000, costo: 120000 } },
        compras: { MOBIS: { obj: 150000, real: 155000 } }
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'equipo_tareas', {
        tRef1: {
            id: 'tRef1',
            titulo: 'Revisar anaquel A1',
            objetivo: 'Validar etiquetas de nivel 1',
            prioridad: 'Urgente',
            fechaCompromiso: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
            creadoPorId: 'admin:main',
            liderId: 'refacciones:area',
            liderNombre: 'Almacén / Refacciones',
            ayudantes: [],
            estado: 'pendiente',
            creadoTs: 1000
        }
    });

    const env = createBrowserEnv({ htmlPath: 'movil-refacciones/index.html', firebaseMock: fbMock });
    loadEsModule('movil-refacciones/app.js', env, { extraStubs: buildExtendedStubs(fbMock, fsStore) });
    env.fireDOMContentLoaded();
    await flush(30);

    try {
        // Cross-role login rejected
        env.document.getElementById('authKeyInput').value = 'GAR1';
        env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
        await flush(30);
        assert.match(env.document.getElementById('authError').textContent, /no corresponde a Refacciones/i);
        assert.equal(env.document.getElementById('appShell').classList.contains('oculto'), true);

        // Valid login YCD0
        env.document.getElementById('authKeyInput').value = 'YCD0';
        env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
        await flush(50);
        assert.equal(env.document.getElementById('appShell').classList.contains('oculto'), false);

        // 1. Cotizador works without daily inventory lock & saves to Firestore
        env.document.getElementById('btnCotAddManual').click();
        const parteInp = env.document.querySelector('[data-cot-field="numeroParte"]');
        parteInp.value = '26300-35505';
        parteInp.dispatchEvent(new env.window.Event('input'));
        assert.match(env.document.getElementById('cotTotal').textContent, /\$214\.60/); // 185 * 1.16

        fbMock.resetWrites();
        env.document.getElementById('btnCotGuardar').click();
        await flush(30);
        const cotWrite = fbMock.writes.find(w => w.path.startsWith('cotizaciones/'));
        assert.ok(cotWrite, 'Cotizador must save quote to Firestore cotizaciones');

        // 2. Layout: search illuminates shelf & setDoc merge:true updates ubicaciones_almacen without order assignment
        env.document.querySelector('[data-nav="layout"]').click();
        env.document.getElementById('layoutSearchInput').value = '26300-35505';
        env.document.getElementById('btnLayoutBuscar').click();
        assert.match(env.document.getElementById('layoutSearchResult').textContent, /ANAQUEL A1/);
        assert.ok(env.document.querySelector('[data-shelf-key="A1"].highlight'));

        env.document.getElementById('btnLayoutEditFound').click();
        const pickCell = env.document.querySelector('[data-pick-extra="NIVEL 1 - S1"]');
        assert.ok(pickCell);
        pickCell.click();
        fbMock.resetWrites();
        env.document.getElementById('btnSheetGuardarUbi').click();
        await flush(30);
        const ubiWrite = fbMock.writes.find(w => w.path === 'configuracion/ubicaciones_almacen');
        assert.ok(ubiWrite && ubiWrite.merge === true, 'Layout must update ubicaciones_almacen via setDoc merge:true');
        assert.equal(fsStore.get('configuracion/ubicaciones_almacen').datos['2630035505'].extra, 'NIVEL 1 - S1');

        // 3. Prepiking 1-tap statuses (Listas / Faltante only; full model + VIN year pill + service + copy VIN button)
        env.document.querySelector('[data-nav="prepiking"]').click();
        assert.match(env.document.getElementById('prepList').textContent, /178801/);
        assert.match(env.document.querySelector('.prep-veh-name').textContent, /CRETA GLS IVT/);
        assert.equal(env.document.querySelector('.prep-anio-pill').textContent.trim(), '2024', 'Year pill must be derived from 10th VIN character R -> 2024');
        assert.match(env.document.querySelector('.prep-serv-line').textContent, /Mto 10k/);
        assert.ok(env.document.querySelector('[data-copy-vin="MALC12345R0123456"]'), 'Tap-to-copy VIN button must be rendered');
        assert.equal(env.document.getElementById('prepStatusChips'), null, '#prepStatusChips must be removed');
        assert.equal(env.document.getElementById('prepSearchInput'), null, '#prepSearchInput must be removed');
        assert.equal(env.document.querySelector('[data-prep-act="entregada"]'), null, 'Prepiking must omit Entregada button');

        env.document.querySelector('[data-prep-act="faltante"][data-folio="178801"]').click();
        env.document.getElementById('sheetFaltanteTxt').value = 'Falta filtro aire';
        fbMock.resetWrites();
        env.document.getElementById('btnConfirmarFaltante').click();
        await flush(30);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'citas_diarias/178801/refacciones_prepiking/estatus'), 'rechazada');
        const lepaMsgs = Object.values(fbMock.getRtdb(PYTHON_DB_URL, 'mensajes_lepa') || {});
        assert.ok(lepaMsgs.some(m => m.para === 'citas:control' && m.folio === '178801'));

        env.document.querySelector('[data-prep-act="lista"][data-folio="178801"]').click();
        await flush(30);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'citas_diarias/178801/refacciones_prepiking/estatus'), 'confirmada');
        assert.equal(
            env.document.querySelector('[data-prep-act="faltante"][data-folio="178801"]'),
            null,
            'Faltante button must be hidden once cita is marked Listas'
        );

        // 4. Ordenes 1-tap statuses + strict BO separation from En Pedido + compact cards
        env.document.querySelector('[data-nav="ordenes"]').click();
        assert.equal(env.document.querySelector('[data-orden="N7004"]'), null, 'BO order N7004 must be excluded from En Pedido tab');
        env.document.querySelector('[data-ord-tab="bo"]').click();
        assert.ok(env.document.querySelector('[data-orden="N7004"]'), 'BO order N7004 must appear in Back Order tab');
        env.document.querySelector('[data-ord-tab="pedido"]').click();

        env.document.querySelector('[data-ord-act="lista"][data-orden="G7001"]').click();
        await flush(30);
        assert.equal(fbMock.getRtdb(ORDENES_DB_URL, 'notas/G7001/estatus_pieza'), 'Pieza Llegó');
        assert.equal(fbMock.getRtdb(ORDENES_DB_URL, 'notas/G7001/carga_garantia'), 'Pendiente de Cargar');

        env.document.querySelector('[data-ord-act="faltante"][data-orden="A7002"]').click();
        env.document.getElementById('sheetOrdFaltante').value = 'Falta fascia';
        env.document.getElementById('btnOrdConfirmarFalt').click();
        await flush(30);
        assert.equal(fbMock.getRtdb(ORDENES_DB_URL, 'notas/A7002/estatus_pieza'), 'Llegó Incompleto');

        env.document.querySelector('[data-ord-act="entregada"][data-orden="N7003"]').click();
        env.document.getElementById('sheetOrdEntregaDest').value = 'Jorge';
        env.document.getElementById('btnOrdConfirmarEnt').click();
        await flush(30);
        assert.equal(fbMock.getRtdb(ORDENES_DB_URL, 'notas/N7003/estatus_pieza'), 'Entregada');

        // 5. Ventas y Compras (Planta) strictly read-only table, no summary cards (via menu drawer)
        env.document.querySelector('[data-nav="planta"]').click();
        await flush(40);
        const plantaPanel = env.document.getElementById('mas-panel-planta');
        assert.equal(plantaPanel.querySelectorAll('input[type="file"], button[type="submit"]').length, 0);
        assert.match(env.document.getElementById('plantaTbody').textContent, /MOBIS/);
        assert.match(env.document.getElementById('plantaTbody').textContent, /Mostrador/);

        // 6. Round 2 & 3 mobile-first checks: 4-tab nav, animated menu checkbox + division badges, no user name, Prepiking no hist, Kaizen submitOnly, Planta cards & SW v5
        assert.equal(env.document.querySelectorAll('.r-nav .nav-item').length, 4, 'Bottom nav must have exactly 4 tabs');
        assert.equal(env.document.querySelector('h1.auth-title').textContent.trim(), 'Refacciones');
        assert.equal(env.document.querySelector('.auth-sub'), null);
        assert.equal(env.document.querySelector('.auth-hint'), null);
        assert.equal(env.document.getElementById('btnPrepToggleHist'), null, '#btnPrepToggleHist must be removed from Prepiking');
        assert.equal(env.document.getElementById('prepHistBox'), null, '#prepHistBox must be removed from Prepiking');
        assert.equal(env.document.getElementById('menuUserLabel').textContent.trim(), 'Refacciones', 'User name must never be displayed in menu header');
        assert.ok(env.document.querySelector('#plantaTbody .planta-card'), 'Planta must render mobile cards');
        assert.ok(env.document.getElementById('btnInstallApp'), 'Install button must exist on login');
        assert.ok(env.document.getElementById('btnInstallAppMenu'), 'Install button must exist in menu');
        assert.ok(env.document.getElementById('checkbox'), 'Animated hamburger checkbox must exist');
        assert.ok(env.document.getElementById('menuBtnBadgeTotal'), 'Total menu badge must exist');
        assert.ok(env.document.getElementById('navBadgeKaizen'), 'Kaizen badge must exist');
        assert.ok(env.document.getElementById('navBadgeVacaciones'), 'Vacaciones badge must exist');
        assert.ok(env.document.getElementById('navBadgeAuditoria'), 'Auditoria badge must exist');

        // Menu checkbox sync & fixed Refacciones title
        const chk = env.document.getElementById('checkbox');
        chk.checked = true;
        chk.dispatchEvent(new env.window.Event('change'));
        assert.equal(env.document.getElementById('menuBackdrop').classList.contains('oculto'), false);
        assert.equal(env.document.getElementById('menuUserLabel').textContent.trim(), 'Refacciones');
        env.document.getElementById('btnCloseMenuSheet').click();
        assert.equal(env.document.getElementById('menuBackdrop').classList.contains('oculto'), true);
        assert.equal(chk.checked, false);

        // Kaizen submitOnly mode: form visible immediately, no toolbar buttons or list
        env.document.querySelector('[data-nav="kaizen"]').click();
        await flush(30);
        assert.ok(env.document.querySelector('#movilGaeseonRoot #igCreateForm'), 'Kaizen must open form directly in submitOnly mode');
        assert.equal(env.document.querySelector('#movilGaeseonRoot [data-ig-action="refresh"]'), null);
        assert.equal(env.document.querySelector('#movilGaeseonRoot .ig-card'), null);

        // Tasks: badge on bottom nav, compact expandable card, hidden refresh & history, En proceso + photo upload
        const badgeTareas = env.document.getElementById('navBadgeTareas');
        assert.ok(badgeTareas, '#navBadgeTareas must exist on bottom nav');
        assert.equal(badgeTareas.textContent.trim(), '1', '#navBadgeTareas must count pending Gerencia tasks for Refacciones');
        assert.equal(badgeTareas.classList.contains('oculto'), false);

        env.document.querySelector('[data-nav="tareas"]').click();
        await flush(30);
        assert.equal(env.document.querySelector('#movilTareasRoot [data-tt-action="refresh"]'), null, 'Redundant refresh btn must be hidden in movil-refacciones tasks');
        assert.equal(env.document.querySelector('#movilTareasRoot [data-tt-action="toggle-hist"]'), null, 'History search btn must be hidden in movil-refacciones tasks');
        assert.ok(env.document.querySelector('#movilTareasRoot .tt-compact-card[data-task-id="tRef1"]'), 'Refacciones tasks must render compact expandable cards');
        env.document.querySelector('#movilTareasRoot [data-tt-toggle="tRef1"]').click();
        assert.ok(env.document.querySelector('#movilTareasRoot .tt-compact-card.is-expanded'), 'Tapping toggle must expand compact task card');
        assert.ok(env.document.querySelector('#movilTareasRoot [data-photo-input="tRef1"]'), 'Refacciones must expose photo evidence input');
        env.document.querySelector('#movilTareasRoot [data-action="lider-en-proceso"][data-id="tRef1"]').click();
        await flush(30);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef1/estado'), 'en_proceso');

        env.document.querySelector('[data-nav="layout"]').click();
        env.document.querySelector('[data-shelf-key="A1"]').click();
        assert.ok(env.document.querySelector('[data-lvl-filter="1"]'), 'Rack sheet must show N1 level filter chip');
        assert.ok(env.document.querySelector('.rack-item-card.lvl-1'), 'Rack part card must have lvl-1 class');

        const swTxt = fs.readFileSync(path.join(REPO_ROOT, 'movil-refacciones/sw.js'), 'utf8');
        assert.match(swTxt, /refacciones-hyundai-movil-v7/);
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 2. WEB REFACCIONES READ-ONLY: ACME & ACCESORIOS (R4)
// ============================================================================
test('R4 cotizador-refacciones web: acme & accesorios are strictly read-only clean tables with zero kpi-grid or write controls', async () => {
    const today = new Date();
    const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const meses = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
    const mesName = meses[today.getMonth()];

    for (const modInfo of [
        {
            htmlRel: 'cotizador-refacciones/views/acme.html',
            jsRel: 'cotizador-refacciones/js/modules/acme.js',
            initFn: 'inicializarAcme',
            seedPath: `respaldos/${ym}`,
            seedVal: { ventas: { mostrador: { obj: 50000, venta: 60000, costo: 35000 } }, compras: { MOBIS: { obj: 40000, real: 42000 } } },
            tbodyId: 'acme-tbody-consulta',
            expectRegex: /Mostrador[\s\S]*MOBIS/
        },
        {
            htmlRel: 'cotizador-refacciones/views/accesorios.html',
            jsRel: 'cotizador-refacciones/js/modules/accesorios.js',
            initFn: 'inicializarAccesorios',
            seedPath: `accesorios/ventas_${today.getFullYear()}/${mesName}`,
            seedVal: [{ factura: 'CRF-901', cliente: 'María López', idAsesor: '01', nombreAsesor: 'LUIS JARED', costo_M: 1200, venta_J: 2000, ventaIva_L: 2320, utilidad_N: 800 }],
            tbodyId: 'acc-tbody-resultados',
            expectRegex: /CRF-901[\s\S]*María López/
        }
    ]) {
        const rawHtml = fs.readFileSync(path.join(REPO_ROOT, modInfo.htmlRel), 'utf8');
        const rawJs = fs.readFileSync(path.join(REPO_ROOT, modInfo.jsRel), 'utf8');
        assert.equal(rawHtml.includes('kpi-grid'), false, `${modInfo.htmlRel} must have zero kpi-grid summary cards`);
        assert.equal(/input\s+type=["']file["']|guardar|eliminar|asesoresModal|2099/i.test(rawHtml + rawJs), false, `${modInfo.htmlRel}/${modInfo.jsRel} must have zero write/upload/2099 bypass`);

        const fbMock = createFirebaseMock();
        fbMock.seedRtdb(PYTHON_DB_URL, modInfo.seedPath, modInfo.seedVal);
        const env = createBrowserEnv({ htmlPath: modInfo.htmlRel, firebaseMock: fbMock });
        env.document.createDocumentFragment = () => {
            const frag = env.document.createElement('fragment');
            frag.nodeType = 11;
            return frag;
        };
        const origAppend = env.window.Event ? env.document.body.constructor.prototype.appendChild : null;
        if (origAppend) {
            const proto = Object.getPrototypeOf(env.document.body);
            const realAppend = proto.appendChild;
            proto.appendChild = function (node) {
                if (node && node.nodeType === 11) {
                    for (const child of [...node.childNodes]) realAppend.call(this, child);
                    return node;
                }
                return realAppend.call(this, node);
            };
        }
        const stubs = {
            ...buildExtendedStubs(fbMock),
            [path.resolve(REPO_ROOT, 'cotizador-refacciones/js/config/firebase.js')]: {
                dbCorporativo: fbMock.getDb(PYTHON_DB_URL)
            }
        };
        loadEsModule(modInfo.jsRel, env, { extraStubs: stubs });

        try {
            fbMock.resetWrites();
            await env.window[modInfo.initFn]();
            await flush(30);
            assert.match(env.document.getElementById(modInfo.tbodyId).textContent, modInfo.expectRegex);
            assert.equal(fbMock.writes.length, 0, `${modInfo.jsRel} must perform zero database writes`);
        } finally {
            env.cleanup();
        }
    }
});

// ============================================================================
// 3. GARANTÍAS, ADMINISTRADOR & SINIESTROS MÓVILES (R1)
// ============================================================================
test('R1 movil-garantias, movil-administrador & movil-siniestros: strict role gates, order fields, quick filters & role-scoped writes', async () => {
    const today = new Date();
    const dmyToday = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const ordenes = [
        { Orden: 'G8001', Cliente: 'Cliente Gar', Auto: 'TUCSON', Placas: 'YGG101', VIN: 'KM8J000000000001', 'Folio Garantia': 'FG-888', Asesor: 'LUIS JARED', 'Fecha Promesa': dmyToday, Dias: 16 },
        { Orden: 'A8002', Cliente: 'Cliente Sin', Auto: 'CRETA', Placas: 'YAA202', VIN: 'MALC000000000002', Aseguradora: 'QUALITAS', Asesor: 'EUGENIA', 'Fecha Promesa': dmyToday, Dias: 32 },
        { Orden: 'N8003', Cliente: 'Cliente Nor', Auto: 'HB20', Placas: 'YNN303', VIN: '9BHB000000000003', Asesor: 'LUIS JARED', 'Fecha Promesa': dmyToday, Dias: 4 },
        { Orden: 'N8004', Cliente: 'Cliente Cancel', Auto: 'I10', Placas: 'YCC404', Asesor: 'LUIS JARED', Dias: 2 }
    ];
    const notas = {
        G8001: { estatus_pieza: 'En Pedido', comentario: 'Seguimiento admin G', observaciones: 'Obs inicial G' },
        A8002: { estatus_pieza: 'Llegó Incompleto', comentario: 'Seguimiento admin A', observaciones: 'Obs inicial A' },
        N8004: { comentario: 'CANCELAR por duplicado' }
    };

    const runAppCase = async ({ htmlPath, jsPath, wrongKey, validKey, expectedOrd, forbiddenOrd }) => {
        const fbMock = createFirebaseMock();
        seedOrdenesUsers(fbMock);
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_meta', { fecha_subida: `${dmyToday} 08:30`, ts: 500 });
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', { fecha_subida: `${dmyToday} 08:30`, datos_json: JSON.stringify(ordenes) });
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas', notas);
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', {
            c1: { Folio: '178900', Fecha: dmyToday, VIN: 'KM8J000000000001', Placas: 'YGG101', tecnico: 'daniel' }
        });

        const env = createBrowserEnv({ htmlPath, firebaseMock: fbMock });
        loadEsModule(jsPath, env, { extraStubs: buildExtendedStubs(fbMock) });
        env.fireDOMContentLoaded();
        await flush(30);

        // Wrong role rejected
        env.document.getElementById('authClaveInput').value = wrongKey;
        env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
        await flush(30);
        assert.match(env.document.getElementById('authError').textContent, /restringido/i, `${jsPath} must reject wrong role key ${wrongKey}`);

        // Valid role accepted
        env.document.getElementById('authClaveInput').value = validKey;
        env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
        await flush(50);
        assert.equal(env.document.getElementById('appShell').classList.contains('oculto'), false, `${jsPath} must open for ${validKey}`);

        const listTxt = env.document.getElementById('ordenesLista').textContent;
        assert.match(listTxt, new RegExp(expectedOrd), `${jsPath} must render ${expectedOrd} from excel_compartido.datos_json`);
        if (forbiddenOrd) {
            assert.equal(listTxt.includes(forbiddenOrd), false, `${jsPath} must exclude ${forbiddenOrd}`);
        }
        return { env, fbMock };
    };

    // Garantías
    const gar = await runAppCase({
        htmlPath: 'movil-garantias/index.html',
        jsPath: 'movil-garantias/app.js',
        wrongKey: 'SIN1',
        validKey: 'GAR1',
        expectedOrd: 'G8001',
        forbiddenOrd: 'A8002'
    });
    try {
        const listTxt = gar.env.document.getElementById('ordenesLista').textContent;
        assert.match(listTxt, /Cliente Gar/);
        assert.match(listTxt, /FG-888/);
        assert.match(listTxt, /daniel/);
        assert.match(listTxt, new RegExp(dmyToday));

        // Quick filter & role-scoped write
        gar.env.document.querySelector('[data-orden="G8001"]').click();
        gar.env.document.getElementById('detObsInput').value = 'Autorización cargada';
        gar.env.document.getElementById('btnGuardarOrden').click();
        await flush(30);
        assert.equal(gar.fbMock.getRtdb(ORDENES_DB_URL, 'notas/G8001/observaciones'), 'Autorización cargada');
        assert.equal(gar.fbMock.getRtdb(ORDENES_DB_URL, 'notas/G8001/comentario'), 'Seguimiento admin G');
    } finally {
        gar.env.cleanup();
    }

    // Siniestros
    const sin = await runAppCase({
        htmlPath: 'movil-siniestros/index.html',
        jsPath: 'movil-siniestros/app.js',
        wrongKey: 'GAR1',
        validKey: 'SIN1',
        expectedOrd: 'A8002',
        forbiddenOrd: 'G8001'
    });
    try {
        const listTxt = sin.env.document.getElementById('ordenesLista').textContent;
        assert.match(listTxt, /QUALITAS/);
        sin.env.document.querySelector('[data-orden="A8002"]').click();
        sin.env.document.getElementById('detObsInput').value = 'Pieza en tránsito';
        sin.env.document.getElementById('btnGuardarOrden').click();
        await flush(30);
        assert.equal(sin.fbMock.getRtdb(ORDENES_DB_URL, 'notas/A8002/observaciones'), 'Pieza en tránsito');
        assert.equal(sin.fbMock.getRtdb(ORDENES_DB_URL, 'notas/A8002/comentario'), 'Seguimiento admin A');
    } finally {
        sin.env.cleanup();
    }

    // Administrador
    const adm = await runAppCase({
        htmlPath: 'movil-administrador/index.html',
        jsPath: 'movil-administrador/app.js',
        wrongKey: 'YCD0',
        validKey: 'YCA0',
        expectedOrd: 'N8003',
        forbiddenOrd: 'N8004' // hidden from Activas, visible on Por Cancelar tab
    });
    try {
        const listTxt = adm.env.document.getElementById('ordenesLista').textContent;
        assert.match(listTxt, /G8001/);
        assert.match(listTxt, /A8002/);
        adm.env.document.getElementById('btnTabCancelar').click();
        assert.match(adm.env.document.getElementById('ordenesLista').textContent, /N8004/);

        adm.env.document.getElementById('btnTabActivas').click();
        adm.env.document.querySelector('[data-orden="N8003"]').click();
        adm.env.document.getElementById('detSegInput').value = 'Lista para facturar';
        adm.env.document.getElementById('detEstSelect').value = 'Citada';
        adm.env.document.getElementById('btnGuardarOrden').click();
        await flush(30);
        assert.equal(adm.fbMock.getRtdb(ORDENES_DB_URL, 'notas/N8003/comentario'), 'Lista para facturar');
        assert.equal(adm.fbMock.getRtdb(ORDENES_DB_URL, 'notas/N8003/estatus_pieza'), 'Citada');
    } finally {
        adm.env.cleanup();
    }
});
