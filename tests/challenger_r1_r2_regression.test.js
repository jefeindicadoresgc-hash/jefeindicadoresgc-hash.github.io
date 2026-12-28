'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    REPO_ROOT,
    createFirebaseMock,
    createBrowserEnv,
    runScript,
    loadEsModule
} = require('./helpers/env_mock');

const PYTHON_DB_URL = 'https://tablero-pruebas-default-rtdb.firebaseio.com';
const flush = () => new Promise(r => setTimeout(r, 0));

function makeConv(overrides = {}) {
    return {
        meta: {
            unidadKey: 'U_12345',
            folio: '12345',
            cliente: 'Juan Pérez',
            vehiculo: 'TUCSON',
            vehiculoCompleto: 'TUCSON 2024',
            placas: 'YXX-123-A',
            asesorId: 'asesor:jared',
            asesorNombre: 'Luis Jared',
            tecnicoId: 'taller:daniel',
            tecnicoNombre: 'Daniel',
            servicio: 'Mantenimiento 20k',
            participantes: ['asesor:jared', 'taller:daniel', 'taller:jefe'],
            ultimoTexto: 'Unidad en bahía',
            ultimoDe: 'taller:daniel',
            ultimoDeNombre: 'Daniel · Técnico',
            ultimoTs: 1700000000000,
            ultimaHora: '10:30',
            responsableActualId: 'taller:daniel',
            responsableActualNombre: 'Daniel · Técnico',
            responsableActualRol: 'tecnico',
            estadoActual: 'En Diagnóstico',
            ultimoReporte: 'Revisando suspensión',
            actualizadoPorId: 'taller:daniel',
            actualizadoPorNombre: 'Daniel · Técnico',
            actualizadoTs: 1700000000000,
            actualizadoHora: '10:30',
            ...(overrides.meta || {})
        },
        mensajes: overrides.mensajes || {
            m1: {
                id: 'm1',
                de: 'taller:daniel',
                deNombre: 'Daniel · Técnico',
                rol: 'tecnico',
                texto: 'Unidad en bahía',
                ts: 1700000000000,
                hora: '10:30',
                esAlerta: false,
                destinatarios: ['asesor:jared', 'taller:jefe'],
                leidoPor: { 'taller:daniel': { nombre: 'Daniel · Técnico', hora: '10:30', ts: 1700000000000 } }
            }
        }
    };
}

// ============================================================================
// 1. ROLE BYPASS PROBES (R2)
// ============================================================================
test('Challenger R2 Role Bypass: admin:main programmatic write hooks are blocked across lepa_admin, movil/mod_comunicacion, prepiking, and CRM', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', makeConv());

    const envDesk = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    envDesk.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });
    envDesk.window.mostrarToast = () => {};
    try {
        runScript('JS/lepa_admin.js', envDesk);
        envDesk.fireDOMContentLoaded();
        const hooks = envDesk.window.__TEST_HOOKS__.lepaAdmin;
        assert.equal(hooks.esSoloLectura('admin', 'admin:main'), true);
        assert.equal(hooks.puedeEditarEstadoUnidad('admin', 'admin:main'), false);
        assert.equal(hooks.puedeComentarHilo('admin', 'admin:main'), false);
        fbMock.resetWrites();
        assert.equal(await hooks.enviarPayloadChatAdmin({ texto: 'bypass' }), false);
        assert.equal(await hooks.enviarMensajeChatAdmin({ preventDefault() {} }), false);
        assert.deepEqual(fbMock.writes, []);
    } finally {
        envDesk.cleanup();
    }

    const envMob = createBrowserEnv({ htmlPath: 'movil/index.html', firebaseMock: fbMock });
    envMob.localStorage.setItem('kpi_hyundai_movil_auth_v1', '1');
    envMob.window.Chart = function () { return { destroy() {}, update() {} }; };
    try {
        runScript('movil/app.js', envMob);
        runScript('movil/mod_comunicacion.js', envMob);
        envMob.fireDOMContentLoaded();
        const hooks = envMob.window.__TEST_HOOKS__.movilComunicacion;
        assert.equal(hooks.esSoloLectura('admin', 'admin:main'), true);
        assert.equal(hooks.puedeEditarEstadoUnidad('admin', 'admin:main'), false);
        assert.equal(hooks.puedeComentarHilo('admin', 'admin:main'), false);
        fbMock.resetWrites();
        assert.equal(await hooks.enviarPayloadUnidad({ texto: 'bypass' }), false);
        assert.equal(await hooks.enviarAvisoSimultaneoUnidad({ preventDefault() {} }), false);
        assert.equal(envMob.document.getElementById('formChatUnidad'), null);
        assert.equal(envMob.document.getElementById('btnEnviarChatUnidad'), null);
        assert.deepEqual(fbMock.writes, []);
    } finally {
        envMob.cleanup();
    }

    for (const modPath of ['prepiking/js/lepa/mensajeria_taller.js', 'prepiking/CRM/js/lepa/mensajeria_taller.js']) {
        const envPre = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
        const db = fbMock.getDb(PYTHON_DB_URL);
        try {
            const mod = loadEsModule(modPath, envPre, { firebaseDb: db });
            mod.iniciarMensajeriaArea({
                db,
                canalId: 'admin:main',
                nombreVisible: 'Administrador KPI (2099)',
                rol: 'admin',
                flotante: true
            });
            fbMock.resetWrites();
            assert.equal(mod.esSoloLectura('admin', 'admin:main'), true);
            assert.equal(mod.puedeEditarEstadoUnidad('admin', 'admin:main'), false);
            assert.equal(mod.puedeComentarHilo('admin', 'admin:main'), false);
            assert.equal(mod.abrirModalMensajeAsesor({ Folio: '12345', Cliente: 'Juan', Placas: 'YXX-123-A' }), false);
            assert.equal(await mod.enviarMensaje({ para: 'taller:daniel', texto: 'bypass' }), false);
            assert.equal(await mod.enviarMensajeGrupoUnidadArea({ participantes: ['taller:daniel'], texto: 'bypass', unidadKeyForzada: 'U_12345' }), false);
            assert.equal(await mod.actualizarEstadoUnidadArea({ uKey: 'U_12345', responsableId: 'asesor:jared', estadoActual: 'Entregado' }), false);
            assert.deepEqual(fbMock.writes, [], `${modPath} must perform 0 writes as admin:main`);
        } finally {
            envPre.cleanup();
        }
    }
});

test('Challenger R2 Role Bypass: area roles (refacciones:area, citas:control) can comment but cannot edit unit holder/status', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', makeConv());

    for (const modPath of ['prepiking/js/lepa/mensajeria_taller.js', 'prepiking/CRM/js/lepa/mensajeria_taller.js']) {
        for (const [canalId, rol] of [['refacciones:area', 'refacciones'], ['citas:control', 'citas']]) {
            const env = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
            const db = fbMock.getDb(PYTHON_DB_URL);
            try {
                const mod = loadEsModule(modPath, env, { firebaseDb: db });
                mod.iniciarMensajeriaArea({ db, canalId, nombreVisible: canalId, rol, flotante: true });
                assert.equal(mod.puedeEditarEstadoUnidad(rol, canalId), false);
                assert.equal(mod.puedeComentarHilo(rol, canalId), true);

                assert.equal(mod.abrirModalMensajeAsesor({ Folio: '12345', Cliente: 'Juan', Vehiculo: 'TUCSON', Placas: 'YXX-123-A' }), true);
                assert.equal(env.document.getElementById('lpBtnGuardarEstadoUnidad'), null, `${modPath} (${canalId}) must not show holder/state edit button`);

                fbMock.resetWrites();
                const okUpdate = await mod.actualizarEstadoUnidadArea({
                    uKey: 'U_12345',
                    responsableId: 'citas:control',
                    estadoActual: 'Entregado',
                    ultimoReporte: 'Bypass'
                });
                assert.equal(okUpdate, false);
                assert.deepEqual(fbMock.writes, [], `${modPath} (${canalId}) must block actualizarEstadoUnidadArea`);

                const msgId = await mod.enviarMensajeGrupoUnidadArea({
                    participantes: ['taller:daniel'],
                    texto: `Comentario de ${rol}`,
                    unidadKeyForzada: 'U_12345'
                });
                assert.ok(msgId, `${modPath} (${canalId}) must allow commenting`);
                const meta = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
                assert.equal(meta.responsableActualId, 'taller:daniel');
                assert.equal(meta.estadoActual, 'En Diagnóstico');
            } finally {
                env.cleanup();
            }
        }
    }
});

test('Challenger R2 Role Bypass: isSuperAdmin (2099) and taller:jefe pausar/confirmar in progreso_trabajo cannot mutate unit possession', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1', {
        Folio: '12345',
        Cliente: 'Juan Pérez',
        Vehiculo: 'TUCSON',
        Placas: 'YXX-123-A',
        Asesor: 'JARED',
        Servicio: 'Reparación frenos',
        asistio: 'Sí',
        tecnico: 'daniel',
        categoria: 'Reparacion',
        estado_taller: 'asignado'
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', makeConv());

    const envMsg = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const db = fbMock.getDb(PYTHON_DB_URL);
    try {
        const mod = loadEsModule('progreso_trabajo/mensajeria_lepa.js', envMsg, { firebaseDb: db });
        mod.iniciarMensajeriaLepa({ db, userRole: 'jefe', userName: 'Jefe de Taller', esJefeTaller: true, onToast: () => {} });
        fbMock.resetWrites();
        const res = await mod.actualizarEstadoUnidadTaller({
            uKey: 'U_12345',
            responsableId: 'citas:control',
            estadoActual: 'Listo para Entrega',
            ultimoReporte: 'Bypass jefe'
        });
        assert.equal(res, false);
        assert.deepEqual(fbMock.writes, []);
    } finally {
        envMsg.cleanup();
    }

    const envSup = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    envSup.sessionStorage.setItem('hyundai_taller_sesion_v1', JSON.stringify({ userRole: 'daniel', isSuperAdmin: true }));
    try {
        loadEsModule('progreso_trabajo/script.js', envSup, {
            firebaseDb: db,
            extraStubs: {
                './lepa_taller.js': { iniciarLepaTaller: () => {}, actualizarLepaTaller: () => {}, destruirLepaTaller: () => {} },
                './juegos_lepa.js': { iniciarModuloJuegos: () => {}, detenerJuego: () => {}, destruirModuloJuegos: () => {} }
            }
        });
        fbMock.resetWrites();
        envSup.document.querySelector('[data-action="confirmar"][data-key="c1"]').click();
        await flush();
        const convWrites = fbMock.writes.filter(w => JSON.stringify(w).includes('conversaciones_unidad'));
        assert.deepEqual(convWrites, [], 'SuperAdmin (2099) actions in script.js must not mutate conversaciones_unidad');
    } finally {
        envSup.cleanup();
    }

    // Jefe de Taller pausing via modalNotaTecnico must not mutate conversaciones_unidad
    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/estado_taller', 'confirmado');
    const envJefe = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    envJefe.sessionStorage.setItem('hyundai_taller_sesion_v1', JSON.stringify({ userRole: 'jefe', isSuperAdmin: false }));
    try {
        loadEsModule('progreso_trabajo/script.js', envJefe, {
            firebaseDb: db,
            extraStubs: {
                './lepa_taller.js': { iniciarLepaTaller: () => {}, actualizarLepaTaller: () => {}, destruirLepaTaller: () => {} },
                './juegos_lepa.js': { iniciarModuloJuegos: () => {}, detenerJuego: () => {}, destruirModuloJuegos: () => {} }
            }
        });
        fbMock.resetWrites();
        envJefe.document.querySelector('[data-action="pausar"][data-key="c1"]').click();
        envJefe.document.querySelector('#notaTecMotivosChips .chip-motivo-pausa').click();
        envJefe.document.getElementById('notaTecTexto').value = 'Pausa solicitada por jefe de taller';
        envJefe.document.getElementById('formNotaTecnico').dispatchEvent(new envJefe.window.Event('submit'));
        await flush();
        const convWritesJefe = fbMock.writes.filter(w => JSON.stringify(w).includes('conversaciones_unidad'));
        assert.deepEqual(convWritesJefe, [], 'Jefe de Taller pausar via modalNotaTecnico must not mutate conversaciones_unidad');
    } finally {
        envJefe.cleanup();
    }
});

// ============================================================================
// 2. CONCURRENT META UPDATE RACE PROBES (R2)
// ============================================================================
test('Challenger R2 Concurrency: Técnico holder/status update and Jefe comment with stale cache do not clobber each other', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', makeConv());

    const envTec = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const envJefe = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const db = fbMock.getDb(PYTHON_DB_URL);

    try {
        const modTec = loadEsModule('progreso_trabajo/mensajeria_lepa.js', envTec, { firebaseDb: db });
        const modJefe = loadEsModule('progreso_trabajo/mensajeria_lepa.js', envJefe, { firebaseDb: db });

        modTec.iniciarMensajeriaLepa({ db, userRole: 'daniel', userName: 'Daniel', esJefeTaller: false, onToast: () => {} });
        modJefe.iniciarMensajeriaLepa({ db, userRole: 'jefe', userName: 'Jefe de Taller', esJefeTaller: true, onToast: () => {} });

        await Promise.all([
            modTec.actualizarEstadoUnidadTaller({
                uKey: 'U_12345',
                cita: { Folio: '12345', Cliente: 'Juan Pérez', Vehiculo: 'TUCSON', Placas: 'YXX-123-A', Asesor: 'JARED', tecnico: 'daniel' },
                responsableId: 'refacciones:area',
                estadoActual: 'Esperando Refacción',
                ultimoReporte: 'Se requiere kit de balero'
            }),
            modJefe.enviarMensajeGrupoUnidad({
                participantes: ['asesor:jared', 'taller:daniel', 'taller:jefe'],
                texto: 'Confirmado, doy seguimiento',
                cita: { Folio: '12345', Cliente: 'Juan Pérez', Vehiculo: 'TUCSON', Placas: 'YXX-123-A', Asesor: 'JARED', tecnico: 'daniel' },
                unidadKeyForzada: 'U_12345'
            })
        ]);

        const meta = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(meta.responsableActualId, 'refacciones:area');
        assert.equal(meta.estadoActual, 'Esperando Refacción');
        assert.equal(meta.ultimoReporte, 'Se requiere kit de balero');
        assert.equal(meta.ultimoTexto, 'Confirmado, doy seguimiento');
        assert.equal(meta.ultimoDe, 'taller:jefe');

        await Promise.all([
            modJefe.enviarMensajeGrupoUnidad({
                participantes: ['asesor:jared', 'taller:daniel', 'taller:jefe'],
                texto: 'Segundo comentario de Jefe',
                unidadKeyForzada: 'U_12345'
            }),
            modTec.actualizarEstadoUnidadTaller({
                uKey: 'U_12345',
                responsableId: 'asesor:jared',
                estadoActual: 'Listo para Entrega',
                ultimoReporte: 'Unidad lista'
            })
        ]);

        const meta2 = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(meta2.responsableActualId, 'asesor:jared');
        assert.equal(meta2.estadoActual, 'Listo para Entrega');
        assert.equal(meta2.ultimoReporte, 'Unidad lista');
        assert.equal(meta2.ultimoTexto, 'Segundo comentario de Jefe');
    } finally {
        envTec.cleanup();
        envJefe.cleanup();
    }
});

// ============================================================================
// 3. NOTIFICATION EDGE CASES & UNCOVERED REGRESSION BUGS (R2)
// ============================================================================
test('Challenger R2 Notification Edge Case: esGrupoUnidad arriving in mensajes_lepa BEFORE conversaciones_unidad cache is populated', () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'mensajes_lepa', {
        g_unrel: {
            id: 'g_unrel', para: 'admin:main', de: 'taller:daniel', estado: 'pendiente',
            esGrupoUnidad: true, unidadKey: 'U_UNREL', texto: 'Unidad ajena', ts: Date.now()
        },
        g_part: {
            id: 'g_part', para: 'admin:main', de: 'asesor:jared', estado: 'pendiente',
            esGrupoUnidad: true, unidadKey: 'U_PART', texto: 'Unidad donde sí participa', ts: Date.now()
        }
    });

    const env = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    env.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });

    try {
        runScript('JS/lepa_admin.js', env);
        env.fireDOMContentLoaded();

        assert.equal(env.window.__TEST_HOOKS__.lepaAdmin.obtenerColaPendientes().length, 0);
        assert.equal(env.document.getElementById('lepaAdminFloat').classList.contains('abierto'), false);

        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', {
            U_UNREL: makeConv({ meta: { unidadKey: 'U_UNREL', participantes: ['asesor:jared', 'taller:daniel'], responsableActualId: 'taller:daniel' } }),
            U_PART: makeConv({ meta: { unidadKey: 'U_PART', participantes: ['asesor:jared', 'admin:main'], responsableActualId: 'taller:daniel' } })
        });

        const cola = env.window.__TEST_HOOKS__.lepaAdmin.obtenerColaPendientes();
        assert.equal(cola.length, 1);
        assert.equal(cola[0].id, 'g_part');
        assert.equal(env.document.getElementById('lepaAdminFloat').classList.contains('abierto'), true);
    } finally {
        env.cleanup();
    }
});

test('Challenger R2 REGRESSION BUG: unread badge counters (lepa_admin & movil/mod_comunicacion) count 0 when msg.destinatarios includes admin:main with empty participantes', () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', {
        U_EMPTY_PART_DEST: makeConv({
            meta: {
                unidadKey: 'U_EMPTY_PART_DEST',
                participantes: [],
                responsableActualId: 'taller:daniel'
            }
        })
    });

    const envMob = createBrowserEnv({ htmlPath: 'movil/index.html', firebaseMock: fbMock });
    envMob.localStorage.setItem('kpi_hyundai_movil_auth_v1', '1');
    envMob.window.Chart = function () { return { destroy() {}, update() {} }; };

    const envDesk = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    envDesk.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });

    try {
        runScript('movil/app.js', envMob);
        runScript('movil/mod_comunicacion.js', envMob);
        envMob.fireDOMContentLoaded();

        runScript('JS/lepa_admin.js', envDesk);
        envDesk.fireDOMContentLoaded();

        const pushBanner = envMob.document.getElementById('mPushBanner');
        envMob.audioEvents.length = 0;

        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_EMPTY_PART_DEST/mensajes/m3', {
            id: 'm3', de: 'asesor:jared', deNombre: 'Luis Jared', texto: 'Directo por destinatarios',
            destinatarios: ['admin:main'], ts: Date.now(), hora: '12:02'
        });

        assert.equal(pushBanner.classList.contains('visible'), true);
        assert.ok(envMob.audioEvents.length > 0);
        assert.ok(
            envMob.window.MKPI.obtenerConteoConversacion('U_EMPTY_PART_DEST').noLeidos >= 1,
            'movil obtenerConteoConversacion must count unread messages where msg.destinatarios includes admin:main'
        );
        assert.ok(
            envDesk.window.obtenerStatsChatUnidadAdmin({ unidadKey: 'U_EMPTY_PART_DEST' }).noLeidos >= 1,
            'lepa_admin obtenerStatsChatUnidadAdmin must count unread messages where msg.destinatarios includes admin:main'
        );
    } finally {
        envMob.cleanup();
        envDesk.cleanup();
    }
});

test('Challenger R2 REGRESSION BUG: movil gestion/lepa view fails to refresh alertasLista when conversaciones_unidad loads after mensajes_lepa', () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'mensajes_lepa', {
        g1: {
            id: 'g1', para: 'admin:main', de: 'asesor:jared', estado: 'pendiente',
            esGrupoUnidad: true, unidadKey: 'U_PART', texto: 'Aviso de unidad participada', ts: Date.now()
        }
    });

    const env = createBrowserEnv({ htmlPath: 'movil/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('kpi_hyundai_movil_auth_v1', '1');
    env.window.Chart = function () { return { destroy() {}, update() {} }; };

    try {
        runScript('movil/app.js', env);
        runScript('movil/mod_comunicacion.js', env);
        runScript('movil/mod_operativo.js', env);
        runScript('movil/mod_taller_calidad.js', env);
        env.fireDOMContentLoaded();

        env.window.MKPI.cambiarVista('gestion', 'lepa');
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', {
            U_PART: makeConv({ meta: { unidadKey: 'U_PART', participantes: ['asesor:jared', 'admin:main'] } })
        });

        assert.equal(env.document.getElementById('cntPend').textContent, '1', 'cntPend must refresh when conversaciones_unidad updates on gestion/lepa');
        assert.match(env.document.getElementById('alertasLista').textContent, /Aviso de unidad participada/);
    } finally {
        env.cleanup();
    }
});

test('Challenger R2 REGRESSION BUG: movil-asesor ignores msg.destinatarios when meta.participantes is empty', () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_DEST', makeConv({
        meta: { unidadKey: 'U_DEST', participantes: [], responsableActualId: 'taller:daniel' }
    }));

    const env = createBrowserEnv({ htmlPath: 'movil-asesor/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('asesor_hyundai_movil_session_v1', 'jared');

    try {
        runScript('movil-asesor/catalogo_servicios.js', env);
        runScript('movil-asesor/app.js', env);
        env.fireDOMContentLoaded();
        env.audioEvents.length = 0;

        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_DEST/mensajes/m2', {
            id: 'm2', de: 'taller:daniel', deNombre: 'Daniel', texto: 'Para Jared via destinatarios',
            destinatarios: ['asesor:jared'], ts: Date.now(), hora: '11:15'
        });

        assert.equal(env.document.getElementById('aPushBanner').classList.contains('visible'), true, 'Asesor must be notified when msg.destinatarios includes asesor:jared');
        assert.ok(env.audioEvents.length > 0);
    } finally {
        env.cleanup();
    }
});

test('Challenger R2 REGRESSION BUG: limitToLast(50) without orderByChild evicts P_* threads once 50 U_* threads exist', () => {
    const fbMock = createFirebaseMock();
    const convs = {
        P_ABC123: makeConv({
            meta: {
                unidadKey: 'P_ABC123',
                placas: 'ABC-123',
                participantes: ['asesor:jared', 'admin:main'],
                responsableActualId: 'admin:main',
                ultimoTs: Date.now()
            }
        })
    };
    for (let i = 1; i <= 50; i++) {
        const k = `U_${String(i).padStart(4, '0')}`;
        convs[k] = makeConv({ meta: { unidadKey: k, participantes: ['asesor:jared'], responsableActualId: 'taller:daniel', ultimoTs: 1000 + i } });
    }
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', convs);

    const env = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    env.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });

    try {
        runScript('JS/lepa_admin.js', env);
        env.fireDOMContentLoaded();
        const cache = env.window.__TEST_HOOKS__.lepaAdmin.obtenerConversacionesCache();
        assert.ok(cache.P_ABC123, 'Most recent P_* thread where admin:main is assigned must not be evicted by lexicographical limitToLast(50)');
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 4. R1 EDGE CASE VERIFICATION
// ============================================================================
test('Challenger R1 Edge Cases: no Messenger FX remnants in manifests/json and no tipoFx/fxId written in RTDB payloads', async () => {
    const hits = [];
    const walk = (d) => {
        for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
            if (ent.isDirectory()) {
                if (!['.git', 'node_modules', 'tests'].includes(ent.name)) walk(path.join(d, ent.name));
            } else if (/\.(json|webmanifest)$/i.test(ent.name)) {
                const rel = path.relative(REPO_ROOT, path.join(d, ent.name)).replace(/\\/g, '/');
                const txt = fs.readFileSync(path.join(d, ent.name), 'utf8');
                if (/LepaMessengerFX|lepa_messenger_fx|zumbido_messenger|playNudge|playWink|\blfx-/i.test(txt)) {
                    hits.push(rel);
                }
            }
        }
    };
    walk(REPO_ROOT);
    assert.deepEqual(hits, []);

    // Verify no tipoFx/fxId written by progreso_trabajo/mensajeria_lepa.js or prepiking/CRM
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', makeConv());
    const env = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const db = fbMock.getDb(PYTHON_DB_URL);
    try {
        const mod = loadEsModule('progreso_trabajo/mensajeria_lepa.js', env, { firebaseDb: db });
        mod.iniciarMensajeriaLepa({ db, userRole: 'daniel', userName: 'Daniel', esJefeTaller: false, onToast: () => {} });
        fbMock.resetWrites();
        await mod.enviarMensajeGrupoUnidad({
            participantes: ['asesor:jared', 'taller:daniel'],
            texto: 'Mensaje limpio sin FX',
            unidadKeyForzada: 'U_12345'
        });
        const serialized = JSON.stringify(fbMock.writes);
        assert.equal(/tipoFx|fxId|zumbido|guino|sticker/i.test(serialized), false);
    } finally {
        env.cleanup();
    }
});
