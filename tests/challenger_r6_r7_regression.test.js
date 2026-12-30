'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
    REPO_ROOT,
    createFirebaseMock,
    createBrowserEnv,
    loadEsModule
} = require('./helpers/env_mock');

const PYTHON_DB_URL = 'https://tablero-pruebas-default-rtdb.firebaseio.com';
const ORDENES_DB_URL = 'https://tablero-servicio-hyundai-default-rtdb.firebaseio.com';
const flush = (ms = 25) => new Promise((r) => setTimeout(r, ms));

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
            return { exists: () => val !== undefined, data: () => deepClone(val) };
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
    const dbApi = { ...rtdbApi, child: (refObj, sub) => refObj.child(sub) };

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
// 1. BOUNDARY & SECURITY REGRESSION GUARDS (SHARD 2)
// ============================================================================
test('Challenger R1/R4 Auth Matrix: strict cross-role rejection across Garantías, Siniestros, Administrador & Refacciones', async () => {
    const uiAuthMatrix = [
        { name: 'movil-garantias', html: 'movil-garantias/index.html', js: 'movil-garantias/app.js', keyId: 'authClaveInput', exp: { YCD0: false, YCA0: false, GAR1: true, SIN1: false, '0520': false, '2099': true, UNKNOWN: false } },
        { name: 'movil-siniestros', html: 'movil-siniestros/index.html', js: 'movil-siniestros/app.js', keyId: 'authClaveInput', exp: { YCD0: false, YCA0: false, GAR1: false, SIN1: true, '0520': false, '2099': true, UNKNOWN: false } },
        { name: 'movil-administrador', html: 'movil-administrador/index.html', js: 'movil-administrador/app.js', keyId: 'authClaveInput', exp: { YCD0: false, YCA0: true, GAR1: false, SIN1: false, '0520': true, '2099': true, UNKNOWN: false } },
        { name: 'movil-refacciones', html: 'movil-refacciones/index.html', js: 'movil-refacciones/app.js', keyId: 'authKeyInput', exp: { YCD0: true, YCA0: false, GAR1: false, SIN1: false, '0520': false, '2099': true, UNKNOWN: false } }
    ];

    for (const appSpec of uiAuthMatrix) {
        for (const [key, expectedOpen] of Object.entries(appSpec.exp)) {
            const fbMock = createFirebaseMock();
            seedOrdenesUsers(fbMock);
            const env = createBrowserEnv({ htmlPath: appSpec.html, firebaseMock: fbMock });
            loadEsModule(appSpec.js, env, { extraStubs: buildExtendedStubs(fbMock) });
            env.fireDOMContentLoaded();
            await flush(15);
            try {
                env.document.getElementById(appSpec.keyId).value = key;
                env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
                await flush(30);
                const opened = !env.document.getElementById('appShell').classList.contains('oculto');
                assert.equal(opened, expectedOpen, `${appSpec.name} with key ${key} expected open=${expectedOpen}, got ${opened}`);
            } finally {
                env.cleanup();
            }
        }
    }
});

test('Challenger R1 Garantías/Siniestros write guard: cannot overwrite comentario or non-En-Pedido estatus_pieza', async () => {
    for (const roleCase of [
        { html: 'movil-garantias/index.html', js: 'movil-garantias/app.js', key: 'GAR1', ord: 'G200', extraInput: 'detFolioInput', extraVal: 'FG-NEW' },
        { html: 'movil-siniestros/index.html', js: 'movil-siniestros/app.js', key: 'SIN1', ord: 'A200', extraInput: 'detAseguradoraInput', extraVal: 'MAPFRE' }
    ]) {
        const fbMock = createFirebaseMock();
        seedOrdenesUsers(fbMock);
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_meta', { ts: 1 });
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', { datos_json: JSON.stringify([{ Orden: roleCase.ord, Nombre: 'Cliente' }]) });
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas', {
            [roleCase.ord]: { estatus_pieza: 'Pieza Llegó', comentario: 'ADMIN_ONLY_COMMENT', observaciones: 'Old obs' }
        });
        const env = createBrowserEnv({ htmlPath: roleCase.html, firebaseMock: fbMock });
        loadEsModule(roleCase.js, env, { extraStubs: buildExtendedStubs(fbMock) });
        env.fireDOMContentLoaded();
        await flush(20);
        try {
            env.document.getElementById('authClaveInput').value = roleCase.key;
            env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
            await flush(40);
            env.document.querySelector(`[data-orden="${roleCase.ord}"]`).click();
            assert.equal(env.document.getElementById('detSegInput'), null);
            env.document.getElementById('detObsInput').value = 'Updated obs';
            env.document.getElementById(roleCase.extraInput).value = roleCase.extraVal;
            fbMock.resetWrites();
            env.document.getElementById('btnGuardarOrden').click();
            await flush(30);
            assert.equal(fbMock.writes.some((w) => JSON.stringify(w).includes('comentario')), false);
            const notaFinal = fbMock.getRtdb(ORDENES_DB_URL, `notas/${roleCase.ord}`);
            assert.equal(notaFinal.comentario, 'ADMIN_ONLY_COMMENT');
            assert.equal(notaFinal.estatus_pieza, 'Pieza Llegó');
            assert.equal(notaFinal.observaciones, 'Updated obs');
        } finally {
            env.cleanup();
        }
    }
});

test('Challenger R4 Refacciones boundaries: stale inventario_meta unlocks Cotizador & 2099 unlocks 0 controls on web acme/accesorios', async () => {
    // 1. Stale inventario_meta (inventarioAlDia = false on web) still allows Cotizador in movil-refacciones
    {
        const fbMock = createFirebaseMock();
        seedOrdenesUsers(fbMock);
        const fsStore = new Map([
            ['configuracion/inventario_meta', { fechaActualizacion: '01/01/2020', partes: 1 }],
            ['configuracion/inventario_parte_0', { lista: [{ serie: '26300-35505', descripcion: 'FILTRO', precio: 200, disponible: 3 }] }]
        ]);
        const env = createBrowserEnv({ htmlPath: 'movil-refacciones/index.html', firebaseMock: fbMock });
        loadEsModule('movil-refacciones/app.js', env, { extraStubs: buildExtendedStubs(fbMock, fsStore) });
        env.fireDOMContentLoaded();
        await flush(20);
        try {
            env.document.getElementById('authKeyInput').value = 'YCD0';
            env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
            await flush(45);
            env.document.getElementById('btnCotAddManual').click();
            const inp = env.document.querySelector('[data-cot-field="numeroParte"]');
            inp.value = '26300-35505';
            inp.dispatchEvent(new env.window.Event('input'));
            assert.match(env.document.getElementById('cotTotal').textContent, /\$232\.00/);
        } finally {
            env.cleanup();
        }
    }

    // 2. 2099 cannot unlock write/save/delete/upload controls on acme or accesorios
    for (const mod of [
        { html: 'cotizador-refacciones/views/acme.html', js: 'cotizador-refacciones/js/modules/acme.js', init: 'inicializarAcme' },
        { html: 'cotizador-refacciones/views/accesorios.html', js: 'cotizador-refacciones/js/modules/accesorios.js', init: 'inicializarAccesorios' }
    ]) {
        const fbMock = createFirebaseMock();
        const env = createBrowserEnv({ htmlPath: mod.html, firebaseMock: fbMock });
        const stubs = {
            ...buildExtendedStubs(fbMock),
            [path.resolve(REPO_ROOT, 'cotizador-refacciones/js/config/firebase.js')]: { dbCorporativo: fbMock.getDb(PYTHON_DB_URL) }
        };
        loadEsModule(mod.js, env, { extraStubs: stubs });
        try {
            await env.window[mod.init]();
            for (const ch of ['2', '0', '9', '9']) {
                env.document.dispatchEvent(new env.window.Event('keydown', { key: ch, bubbles: true }));
            }
            const writeInputs = env.document.querySelectorAll('input[type="file"], input[type="number"], textarea');
            const writeBtns = env.document.querySelectorAll('button').filter((b) => /guardar|eliminar|subir|editar|agregar|nuevo/i.test(b.textContent));
            assert.equal(writeInputs.length, 0);
            assert.equal(writeBtns.length, 0);
            assert.equal(fbMock.writes.length, 0);
        } finally {
            env.cleanup();
        }
    }
});

test('Challenger R6/R7 Stress, Forged Role, Whitespace, XSS & Conversion guards', async () => {
    const fbMock = createFirebaseMock();
    const env = createBrowserEnv({ firebaseMock: fbMock });
    const tasksMod = loadEsModule('JS/shared/team_tasks.js', env);
    const gaeseonMod = loadEsModule('JS/shared/idea_gaeseon.js', env);
    const db = fbMock.getDb(PYTHON_DB_URL);

    try {
        // 1. Stress-test 40 shared tasks with 4 ayudantes each
        const today = '2026-12-29';
        const statuses = ['pendiente', 'lista_para_revisar', 'aprobada', 'devuelta'];
        const dates = ['2026-12-25', '2026-12-29', '2027-01-05'];
        const tasks = [];
        const expected = { total: 0, vencidas: 0, paraHoy: 0, proximas: 0, porRevisar: 0, aprobadas: 0 };

        for (let i = 0; i < 40; i++) {
            const st = statuses[i % statuses.length];
            const dt = dates[i % dates.length];
            const lider = i % 2 === 0 ? 'taller:jefe' : 'refacciones:area';
            tasks.push({
                id: `tk_${i}`,
                titulo: `Task ${i}`,
                estado: st,
                fechaCompromiso: dt,
                liderId: lider,
                ayudantes: [
                    { id: 'taller:daniel', nombre: 'Daniel', listo: i % 2 === 0 },
                    { id: 'taller:jorge', nombre: 'Jorge', listo: true },
                    { id: 'asesor:jared', nombre: 'Jared', listo: false },
                    { id: 'citas:control', nombre: 'Citas', listo: true }
                ]
            });
            if (st === 'aprobada') expected.aprobadas++;
            else {
                expected.total++;
                if (st === 'lista_para_revisar') expected.porRevisar++;
                else if (dt < today) expected.vencidas++;
                else if (dt === today) expected.paraHoy++;
                else expected.proximas++;
            }
        }
        const summary = tasksMod.buildGerenciaTasksSummary(tasks, today);
        assert.deepEqual(JSON.parse(JSON.stringify(summary.totales)), expected);
        assert.equal(summary.porPersona.reduce((a, p) => a + p.total, 0), expected.total);
        assert.equal(summary.porPersona.find((p) => p.id === 'taller:daniel').total, 0);

        // 2. Non-supervisor forged create/approve/return blocked
        fbMock.seedRtdb(PYTHON_DB_URL, 'equipo_tareas/t_forge', {
            id: 't_forge', titulo: 'Forge', estado: 'lista_para_revisar', fechaCompromiso: today, liderId: 'taller:jefe', ayudantes: []
        });
        const cNonSup = env.document.createElement('div');
        env.document.body.appendChild(cNonSup);
        const nonSupCtrl = tasksMod.mountTeamTasksPanel(cNonSup, { db, rolId: 'taller:jefe', isSupervisor: false });
        await flush(20);
        fbMock.resetWrites();
        assert.equal(nonSupCtrl.openCreateForm({ titulo: 'Forged' }), false);
        cNonSup.insertAdjacentHTML('beforeend', `
            <form id="ttCreateForm"><input name="titulo" value="Forged"><input name="liderId" value="taller:daniel"><input name="fechaCompromiso" value="${today}"></form>
            <button type="button" id="forgeApp" data-action="sup-aprobar" data-id="t_forge"></button>
            <button type="button" id="forgeReg" data-action="sup-regresar" data-id="t_forge"></button>
            <input type="text" data-sup-obs="t_forge" value="obs">
        `);
        cNonSup.querySelector('#ttCreateForm').dispatchEvent(new env.window.Event('submit', { bubbles: true }));
        cNonSup.querySelector('#forgeApp').click();
        cNonSup.querySelector('#forgeReg').click();
        await flush(20);
        assert.equal(fbMock.writes.length, 0);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t_forge/estado'), 'lista_para_revisar');
        nonSupCtrl.destroy();

        // 3. Idea Gaeseon whitespace rejection, XSS escaping & Convert to Team Task
        for (const bad of [
            { autorNombre: '   \t\n ', autorArea: 'Taller', problema: 'p', propuesta: 'q' },
            { autorNombre: 'Ana', autorArea: '  \n ', problema: 'p', propuesta: 'q' },
            { autorNombre: 'Ana', autorArea: 'Taller', problema: '  \t ', propuesta: 'q' },
            { autorNombre: 'Ana', autorArea: 'Taller', problema: 'p', propuesta: '   ' }
        ]) {
            assert.throws(() => gaeseonMod.buildIdeaPayload(bad, { rolId: 'taller:daniel' }));
        }

        const xss = '<img src=x onerror="alert(1)"><script>evil()</script><svg onload=alert(2)>';
        fbMock.seedRtdb(PYTHON_DB_URL, 'ideas_gaeseon/ixss', {
            id: 'ixss',
            autorNombre: xss,
            autorArea: 'Taller',
            autorRolId: 'taller:daniel',
            areaAplica: 'Taller',
            problema: `Prob ${xss}`,
            propuesta: `Prop ${xss}`,
            beneficioEsperado: 'Calidad',
            estado: 'Aprobada para implementar',
            comentariosRevision: `Com ${xss}`,
            fechaRevision: '2026-12-29',
            creadoTs: 1000
        });
        const cG = env.document.createElement('div');
        const cT = env.document.createElement('div');
        env.document.body.appendChild(cG);
        env.document.body.appendChild(cT);
        let tCtrl = null;
        let gCtrl = null;
        tCtrl = tasksMod.mountTeamTasksPanel(cT, {
            db,
            rolId: 'admin:main',
            isSupervisor: true,
            onIdeaConverted: async (ideaId, taskId) => { await gCtrl.markConverted(ideaId, taskId); }
        });
        gCtrl = gaeseonMod.mountIdeaGaeseonPanel(cG, {
            db,
            rolId: 'admin:main',
            isGerencia: true,
            onConvertToTask: (prefill) => { tCtrl.openCreateForm(prefill); }
        });
        await flush(25);
        assert.equal(cG.querySelectorAll('script, img, svg').length, 0, 'XSS must be escaped, never injected as DOM nodes');
        assert.equal(cG.textContent.includes('<script>evil()</script>'), true);

        cG.querySelector('[data-ig-convert="ixss"]').click();
        await flush(10);
        const form = cT.querySelector('#ttCreateForm');
        assert.ok(form);
        assert.equal(form.querySelector('[name="origenIdeaId"]').value, 'ixss');
        assert.equal(form.querySelector('[name="liderId"]').value, 'taller:jefe');
        form.dispatchEvent(new env.window.Event('submit', { bubbles: true }));
        await flush(25);
        const convId = fbMock.getRtdb(PYTHON_DB_URL, 'ideas_gaeseon/ixss/tareaConvertidaId');
        assert.ok(convId);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, `equipo_tareas/${convId}/origenIdeaId`), 'ixss');
        gCtrl.destroy();
        tCtrl.destroy();
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 2. REPRODUCIBLE BUGS DISCOVERED IN GATE 2 CHALLENGE (SHARD 2)
// ============================================================================
test('Challenger R6 REGRESSION BUG: movil-refacciones fails to parse excel_compartido.datos_json when stored as raw Array, raw Object map, or JSON-stringified Object map', async () => {
    const shapes = [
        { label: 'raw_array', datos_json: [{ Orden: 'G101', Nombre: 'Ana' }] },
        { label: 'raw_object_map', datos_json: { '0': { Orden: 'G101', Nombre: 'Ana' } } },
        { label: 'json_string_object_map', datos_json: JSON.stringify({ k1: { Orden: 'G101', Nombre: 'Ana' } }) }
    ];

    for (const s of shapes) {
        const fbMock = createFirebaseMock();
        seedOrdenesUsers(fbMock);
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_meta', { fecha_subida: '29/12/2026', ts: 123 });
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', { fecha_subida: '29/12/2026', datos_json: s.datos_json });
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas', {});
        const env = createBrowserEnv({ htmlPath: 'movil-refacciones/index.html', firebaseMock: fbMock });
        loadEsModule('movil-refacciones/app.js', env, { extraStubs: buildExtendedStubs(fbMock) });
        env.fireDOMContentLoaded();
        await flush(20);
        try {
            env.document.getElementById('authKeyInput').value = 'YCD0';
            env.document.getElementById('authForm').dispatchEvent(new env.window.Event('submit'));
            await flush(45);
            env.document.querySelector('[data-nav="ordenes"]').click();
            env.document.querySelector('[data-ord-tab="todas"]').click();
            const txt = env.document.getElementById('ordList').textContent;
            assert.match(txt, /G101/, `movil-refacciones must parse datos_json shape=${s.label}`);
        } finally {
            env.cleanup();
        }
    }
});

test('Challenger R6 REGRESSION BUG: team_tasks buildGerenciaTasksSummary & buildNewTaskPayload duplicate Ayudante count and entries for duplicate ayudante IDs', () => {
    const env = createBrowserEnv();
    const tasksMod = loadEsModule('JS/shared/team_tasks.js', env);
    try {
        const created = tasksMod.buildNewTaskPayload({
            titulo: 'Dup ayudante',
            liderId: 'taller:jefe',
            fechaCompromiso: '2026-12-29',
            ayudantes: [
                { id: 'taller:daniel', parteAsignada: 'Parte A' },
                { id: 'taller:daniel', parteAsignada: 'Parte B' }
            ],
            actorRole: 'admin:main'
        });
        assert.equal(created.ayudantes.length, 1, 'buildNewTaskPayload must deduplicate ayudantes by id');

        const summary = tasksMod.buildGerenciaTasksSummary([
            {
                id: 'dup_t1',
                titulo: 'Legacy dup task',
                estado: 'pendiente',
                fechaCompromiso: '2026-12-29',
                liderId: 'taller:jefe',
                ayudantes: [
                    { id: 'taller:daniel', nombre: 'Daniel', listo: false },
                    { id: 'taller:daniel', nombre: 'Daniel', listo: false }
                ]
            }
        ], '2026-12-29');
        const daniel = summary.porPersona.find((p) => p.id === 'taller:daniel');
        assert.equal(daniel.comoAyudante, 1, 'comoAyudante must count a shared task only once per collaborator');
        assert.equal(daniel.tareas.length, 1, 'Ayudante card must list a shared task only once');
    } finally {
        env.cleanup();
    }
});

test('Challenger R6 REGRESSION BUG: mountTeamTasksPanel allows non-leader ayudante to transition task via forged lider-terminar action', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'equipo_tareas/t_nl', {
        id: 't_nl',
        titulo: 'Solo líder puede terminar',
        estado: 'pendiente',
        fechaCompromiso: '2026-12-29',
        liderId: 'taller:jefe',
        ayudantes: [{ id: 'taller:daniel', nombre: 'Daniel', listo: true }]
    });
    const env = createBrowserEnv({ firebaseMock: fbMock });
    const tasksMod = loadEsModule('JS/shared/team_tasks.js', env);
    const c = env.document.createElement('div');
    env.document.body.appendChild(c);
    const ctrl = tasksMod.mountTeamTasksPanel(c, { db: fbMock.getDb(PYTHON_DB_URL), rolId: 'taller:daniel', isSupervisor: false });
    await flush(25);
    try {
        c.insertAdjacentHTML('beforeend', `<button type="button" id="forgedLid" data-action="lider-terminar" data-id="t_nl"></button>`);
        c.querySelector('#forgedLid').click();
        await flush(25);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t_nl/estado'), 'pendiente', 'Non-leader must not be allowed to mark task ready for review');
    } finally {
        ctrl.destroy();
        env.cleanup();
    }
});
