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
const flush = (ms = 25) => new Promise(r => setTimeout(r, ms));

function loadTallerRules() {
    const env = createBrowserEnv();
    const rules = loadEsModule('JS/shared/taller_rules.js', env);
    return { env, rules };
}

test('R3 esCitaVisibleParaTaller: strictly hides future dates for tecnico & jefe, shows for citas & gerencia', () => {
    const { env, rules } = loadTallerRules();
    try {
        const hoy = new Date(2026, 11, 29); // 29/12/2026
        const cases = [
            { cita: { Fecha: '29/12/2026' }, role: 'tecnico', expected: true },
            { cita: { Fecha: '28/12/2026' }, role: 'tecnico', expected: true },
            { cita: { Fecha: '30/12/2026' }, role: 'tecnico', expected: false },
            { cita: { Fecha: '02/01/2027' }, role: 'jefe', expected: false },
            { cita: { Fecha: '29/12/2026' }, role: 'jefe', expected: true },
            { cita: { es_adicional: true }, role: 'tecnico', expected: true },
            { cita: { Fecha: '30/12/2026' }, role: 'citas', expected: true },
            { cita: { Fecha: '02/01/2027' }, role: 'citas:control', expected: true },
            { cita: { Fecha: '02/01/2027' }, role: 'gerencia', expected: true },
            { cita: { Fecha: '02/01/2027' }, role: 'admin:main', expected: true }
        ];

        for (const tc of cases) {
            assert.equal(
                rules.esCitaVisibleParaTaller(tc.cita, hoy, tc.role),
                tc.expected,
                `Failed visibility for ${JSON.stringify(tc)}`
            );
        }
    } finally {
        env.cleanup();
    }
});

test('R3 clasificarTrabajoEncargado: preprogramado vs listo_para_trabajar on asistio === Sí, hides future & No', () => {
    const { env, rules } = loadTallerRules();
    try {
        const hoy = new Date(2026, 11, 29);
        const cases = [
            { cita: { Fecha: '30/12/2026', asistio: '' }, expected: null },
            { cita: { Fecha: '29/12/2026', asistio: '' }, expected: 'preprogramado' },
            { cita: { Fecha: '29/12/2026', asistio: 'No' }, expected: null },
            { cita: { Fecha: '29/12/2026', asistio: 'Sí', oculto: true }, expected: null },
            { cita: { Fecha: '29/12/2026', asistio: 'Sí', estado_taller: 'archivado' }, expected: null },
            { cita: { Fecha: '29/12/2026', asistio: 'Sí', tecnico: '' }, expected: 'listo_para_trabajar' },
            { cita: { Fecha: '29/12/2026', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado' }, expected: 'en_bahia' },
            { cita: { Fecha: '29/12/2026', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'terminado' }, expected: 'terminado' }
        ];

        for (const tc of cases) {
            assert.equal(
                rules.clasificarTrabajoEncargado(tc.cita, hoy),
                tc.expected,
                `Failed Encargado tray for ${JSON.stringify(tc.cita)}`
            );
        }
    } finally {
        env.cleanup();
    }
});

test('R3 clasificarColaMecanico: 1 actual + max 3 enCola + remaining in otrosPendientes', () => {
    const { env, rules } = loadTallerRules();
    try {
        const hoy = new Date(2026, 11, 29);
        const trabajos = {
            fFuture: { Fecha: '30/12/2026', Hora: '08:00', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado' },
            fNoArrivo: { Fecha: '29/12/2026', Hora: '08:10', asistio: '', tecnico: 'daniel', estado_taller: 'asignado' },
            fOtroTec: { Fecha: '29/12/2026', Hora: '08:20', asistio: 'Sí', tecnico: 'jorge', estado_taller: 'confirmado' },
            fTerminado: { Fecha: '29/12/2026', Hora: '08:30', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'terminado' },
            fConfirmado: { Fecha: '29/12/2026', Hora: '11:00', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'confirmado', ts_confirmacion: 100 },
            fQ1: { Fecha: '29/12/2026', Hora: '09:00', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 200 },
            fQ2: { Fecha: '29/12/2026', Hora: '09:30', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 300 },
            fQ3: { Fecha: '29/12/2026', Hora: '10:00', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 400 },
            fQ4: { Fecha: '29/12/2026', Hora: '10:30', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 500 },
            fQ5: { Fecha: '29/12/2026', Hora: '12:00', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 600 }
        };

        const cola = rules.clasificarColaMecanico(trabajos, 'taller:daniel', hoy);
        assert.equal(cola.totalPendientes, 6);
        assert.equal(cola.actual.key, 'fConfirmado', 'Confirmed job must be actual');
        assert.deepEqual(cola.enCola.map(x => x.key), ['fQ1', 'fQ2', 'fQ3'], 'Only next 3 jobs in enCola');
        assert.deepEqual(cola.otrosPendientes.map(x => x.key), ['fQ4', 'fQ5'], 'Rest moved to otrosPendientes');

        // Also test maxCola = 2 option
        const cola2 = rules.clasificarColaMecanico(trabajos, 'daniel', hoy, { maxCola: 2 });
        assert.equal(cola2.enCola.length, 2);
        assert.equal(cola2.otrosPendientes.length, 3);
    } finally {
        env.cleanup();
    }
});

test('R3 evaluarAtrasoMantenimiento: >90 min net active ONLY for Mantenimiento, strictly false for Diagnostico/Reparacion/pausado/asignado', () => {
    const { env, rules } = loadTallerRules();
    try {
        const now = 1_700_010_000_000;
        const m91 = 91 * 60 * 1000;
        const m90 = 90 * 60 * 1000;

        // 1. Active Mantenimiento > 90 min -> atrasado: true
        const mtoLate = rules.evaluarAtrasoMantenimiento({
            categoria: 'MO DE MANTENIMIENTO',
            estado_taller: 'confirmado',
            ts_ultimo_inicio: now - m91
        }, now);
        assert.equal(mtoLate.atrasado, true);
        assert.equal(mtoLate.minutosTranscurridos, 91);

        // 2. Active Mantenimiento with prior tiempo_trabajado_ms (excluding pause) + current slice = 95 min -> atrasado: true
        const mtoNet = rules.evaluarAtrasoMantenimiento({
            categoria: 'Mantenimiento',
            estado_taller: 'confirmado',
            tiempo_trabajado_ms: 60 * 60 * 1000,
            ts_ultimo_inicio: now - 35 * 60 * 1000
        }, now);
        assert.equal(mtoNet.atrasado, true);
        assert.equal(mtoNet.minutosTranscurridos, 95);

        // 3. Exactly 90 min -> NOT overdue (must exceed 1.5 hours)
        assert.equal(rules.evaluarAtrasoMantenimiento({
            categoria: 'Mantenimiento',
            estado_taller: 'confirmado',
            ts_ultimo_inicio: now - m90
        }, now).atrasado, false);

        // 4. Strictly false for Diagnostico, Reparacion, Diagnostico y Reparacion, paused, assigned, terminado
        const nonOverdueCases = [
            { categoria: 'Diagnostico', estado_taller: 'confirmado', ts_ultimo_inicio: now - 180 * 60 * 1000 },
            { categoria: 'MO DE DIAGNOSTICO', estado_taller: 'confirmado', ts_ultimo_inicio: now - 180 * 60 * 1000 },
            { categoria: 'Reparacion', estado_taller: 'confirmado', ts_ultimo_inicio: now - 240 * 60 * 1000 },
            { categoria: 'Diagnostico y Reparacion', estado_taller: 'confirmado', ts_ultimo_inicio: now - 240 * 60 * 1000 },
            { categoria: 'Mantenimiento', estado_taller: 'pausado', tiempo_trabajado_ms: m91, ts_ultimo_inicio: now - m91 },
            { categoria: 'Mantenimiento', estado_taller: 'asignado', ts_confirmacion: now - m91 },
            { categoria: 'Mantenimiento', estado_taller: 'terminado', tiempo_trabajado_ms: m91 }
        ];
        for (const c of nonOverdueCases) {
            assert.equal(
                rules.evaluarAtrasoMantenimiento(c, now).atrasado,
                false,
                `Expected atrasado=false for ${JSON.stringify(c)}`
            );
        }
    } finally {
        env.cleanup();
    }
});

test('R3 canAlertCitasFromPause & buildPausePayload: alert to Citas allowed ONLY when requiereMasTiempoDiagnostico === true', () => {
    const { env, rules } = loadTallerRules();
    try {
        assert.equal(rules.canAlertCitasFromPause({ requiereMasTiempoDiagnostico: true }), true);
        assert.equal(rules.canAlertCitasFromPause({ requiereMasTiempoDiagnostico: false }), false);
        assert.equal(rules.canAlertCitasFromPause({ motivo: 'Esperando refacciones' }), false);
        assert.equal(rules.canAlertCitasFromPause(null), false);

        const pParts = rules.buildPausePayload({
            folio: '178700',
            motivo: 'Esperando refacciones',
            tecnicoId: 'taller:daniel',
            asesorId: 'asesor:jared'
        });
        assert.equal(pParts.requiereMasTiempoDiagnostico, false);
        assert.equal(rules.canAlertCitasFromPause(pParts), false);
        assert.equal(pParts.tecnicoId, 'daniel');
        assert.equal(pParts.estado, 'pausado_en_taller');

        const pDiag = rules.buildPausePayload({
            folio: '178701',
            motivo: rules.PAUSE_REASON_DIAGNOSTIC,
            tecnicoId: 'taller:jorge',
            asesorId: 'asesor:eugenia',
            fechaSolicitada: '30/12/2026'
        });
        assert.equal(pDiag.requiereMasTiempoDiagnostico, true);
        assert.equal(rules.canAlertCitasFromPause(pDiag), true);
    } finally {
        env.cleanup();
    }
});

test('R3 Integration movil-encargado: hides future dates, Preprogramados/Listos trays, mechanic/bay grouping, >1.5h Mto-only alert & Citas-alert guard', async () => {
    const fbMock = createFirebaseMock();
    const now = Date.now();
    const today = new Date(now);
    const dmyToday = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const dmyTomorrow = `${String(tomorrow.getDate()).padStart(2, '0')}/${String(tomorrow.getMonth() + 1).padStart(2, '0')}/${tomorrow.getFullYear()}`;

    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', {
        F_FUTURE: { Folio: 'F_FUTURE', Fecha: dmyTomorrow, Hora: '08:00', Cliente: 'Cliente Futuro', Vehiculo: 'CRETA', asistio: '' },
        F_PREPROG: { Folio: 'F_PREPROG', Fecha: dmyToday, Hora: '09:00', Cliente: 'Cliente Preprog', Vehiculo: 'HB20', asistio: '' },
        F_LISTO: { Folio: 'F_LISTO', Fecha: dmyToday, Hora: '09:30', Cliente: 'Cliente Listo', Vehiculo: 'I10', asistio: 'Sí', tecnico: '' },
        F_MTO_LATE: {
            Folio: 'F_MTO_LATE', Fecha: dmyToday, Hora: '07:30', Cliente: 'Cliente Mto', Vehiculo: 'TUCSON',
            asistio: 'Sí', tecnico: 'daniel', categoria: 'Mantenimiento', estado_taller: 'confirmado',
            ts_ultimo_inicio: now - (95 * 60 * 1000)
        },
        F_DIAG_LONG: {
            Folio: 'F_DIAG_LONG', Fecha: dmyToday, Hora: '07:00', Cliente: 'Cliente Diag', Vehiculo: 'ELANTRA',
            asistio: 'Sí', tecnico: 'jorge', categoria: 'Diagnostico', estado_taller: 'confirmado',
            ts_ultimo_inicio: now - (140 * 60 * 1000)
        }
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'pausas_taller_reprogramacion', {
        pParts: {
            id: 'pParts', folio: 'F_MTO_LATE', trabajoKey: 'F_MTO_LATE', nodoOrigen: 'citas_diarias',
            cliente: 'Cliente Mto', vehiculo: 'TUCSON', placas: 'YAA1',
            asesorId: 'asesor:jared', asesorNombre: 'Luis Jared',
            tecnicoId: 'daniel', tecnicoNombre: 'Daniel',
            motivo: 'Esperando refacciones', requiereMasTiempoDiagnostico: false,
            estado: 'pausado_en_taller', ts: now - 1000
        },
        pDiag: {
            id: 'pDiag', folio: 'F_DIAG_LONG', trabajoKey: 'F_DIAG_LONG', nodoOrigen: 'citas_diarias',
            cliente: 'Cliente Diag', vehiculo: 'ELANTRA', placas: 'YBB2',
            asesorId: 'asesor:eugenia', asesorNombre: 'Eugenia Narcia',
            tecnicoId: 'jorge', tecnicoNombre: 'Jorge',
            motivo: 'Requiere más tiempo diagnóstico', requiereMasTiempoDiagnostico: true,
            fechaSolicitada: dmyTomorrow, estado: 'pausado_en_taller', ts: now
        }
    });

    const env = createBrowserEnv({ htmlPath: 'movil-encargado/index.html', firebaseMock: fbMock });
    loadEsModule('movil-encargado/app.js', env);
    await flush(30);

    try {
        // Enter PIN 0520
        for (const d of ['0', '5', '2', '0']) {
            env.document.querySelector(`[data-digit="${d}"]`).click();
        }
        await flush(40);
        assert.equal(env.document.getElementById('appShell').classList.contains('oculto'), false);

        const contentTxt = env.document.getElementById('tallerContent').textContent;
        assert.equal(contentTxt.includes('Cliente Futuro'), false, 'Encargado must NOT see future-day appointments');
        assert.match(contentTxt, /Cliente Preprog/);
        assert.match(contentTxt, /Cliente Listo/);
        assert.equal(env.document.getElementById('kpiPreprog').textContent, '1');
        assert.equal(env.document.getElementById('kpiListos').textContent, '1');
        assert.equal(env.document.getElementById('kpiBahia').textContent, '2');
        assert.equal(env.document.getElementById('kpiAtrasos').textContent, '1', 'Only Mantenimiento >1.5h triggers delay KPI');

        const mtoCard = env.document.querySelector('[data-job-key="F_MTO_LATE"]');
        const diagCard = env.document.querySelector('[data-job-key="F_DIAG_LONG"]');
        assert.match(mtoCard.textContent, /Atraso Mantenimiento/);
        assert.equal(/Atraso Mantenimiento/.test(diagCard.textContent), false, 'Diagnostico must never show maintenance delay alert');

        // Bay grouping toggle
        env.document.querySelector('[data-groupby="bahia"]').click();
        assert.match(env.document.getElementById('tallerContent').textContent, /Bahía 1 · Daniel/);

        // Pausas & Citas-alert guard
        env.document.querySelector('[data-nav="pausas"]').click();
        const btnCitasParts = env.document.querySelector('[data-paction="alertar-citas"][data-pid="pParts"]');
        const btnCitasDiag = env.document.querySelector('[data-paction="alertar-citas"][data-pid="pDiag"]');
        assert.equal(btnCitasParts.disabled, true, 'Alertar a Citas must be disabled when requiereMasTiempoDiagnostico === false');
        assert.equal(btnCitasDiag.disabled, false, 'Alertar a Citas must be enabled when requiereMasTiempoDiagnostico === true');

        // Trigger Alertar a Citas on pDiag -> updates pausas_taller_reprogramacion & mensajes_lepa
        btnCitasDiag.click();
        await flush(30);
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'pausas_taller_reprogramacion/pDiag/estado'), 'solicitado_a_citas');
        const msgs = Object.values(fbMock.getRtdb(PYTHON_DB_URL, 'mensajes_lepa') || {});
        assert.ok(msgs.some(m => m.para === 'citas:control' && m.pausaId === 'pDiag'));
        assert.ok(msgs.some(m => m.para === 'asesor:eugenia' && m.pausaId === 'pDiag'));
    } finally {
        env.cleanup();
    }
});

test('R3 Integration movil-mecanico: hides future jobs, 1 actual + max 3 enCola + otrosPendientes, notes & quick pause flow', async () => {
    const fbMock = createFirebaseMock();
    const now = Date.now();
    const today = new Date(now);
    const dmyToday = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const dmyTomorrow = `${String(tomorrow.getDate()).padStart(2, '0')}/${String(tomorrow.getMonth() + 1).padStart(2, '0')}/${tomorrow.getFullYear()}`;

    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', {
        F_FUT: { Folio: 'F_FUT', Fecha: dmyTomorrow, Hora: '08:00', Cliente: 'Futuro Tec', Vehiculo: 'CRETA', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado' },
        F_CUR: { Folio: 'F_CUR', Fecha: dmyToday, Hora: '08:00', Cliente: 'Actual Cli', Vehiculo: 'TUCSON', Placas: 'YTT100', Asesor: '01 ASE- LUIS JARED', Observaciones: 'Revisar ruido delantero', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'confirmado', ts_confirmacion: 100 },
        F_Q1:  { Folio: 'F_Q1',  Fecha: dmyToday, Hora: '09:00', Cliente: 'Cola Uno',   Vehiculo: 'HB20', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 200 },
        F_Q2:  { Folio: 'F_Q2',  Fecha: dmyToday, Hora: '10:00', Cliente: 'Cola Dos',   Vehiculo: 'I10',  asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 300 },
        F_Q3:  { Folio: 'F_Q3',  Fecha: dmyToday, Hora: '11:00', Cliente: 'Cola Tres',  Vehiculo: 'ACCENT', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 400 },
        F_Q4:  { Folio: 'F_Q4',  Fecha: dmyToday, Hora: '12:00', Cliente: 'Extra Cuatro', Vehiculo: 'ELANTRA', asistio: 'Sí', tecnico: 'daniel', estado_taller: 'asignado', ts_asignacion: 500 }
    });

    const env = createBrowserEnv({ htmlPath: 'movil-mecanico/index.html', firebaseMock: fbMock });
    loadEsModule('movil-mecanico/app.js', env);
    await flush(30);

    try {
        // Daniel PIN 1234
        for (const d of ['1', '2', '3', '4']) {
            env.document.querySelector(`[data-digit="${d}"]`).click();
        }
        await flush(40);
        assert.equal(env.document.getElementById('appShell').classList.contains('oculto'), false);

        const actualTxt = env.document.getElementById('actualContainer').textContent;
        const colaTxt = env.document.getElementById('colaContainer').textContent;
        const otrosTxt = env.document.getElementById('otrosContainer').textContent;

        assert.match(actualTxt, /Actual Cli/);
        assert.match(actualTxt, /Revisar ruido delantero/, 'Reception notes must be visible');
        assert.equal(env.document.getElementById('colaCountPill').textContent, '3');
        assert.match(colaTxt, /Cola Uno[\s\S]*Cola Dos[\s\S]*Cola Tres/);
        assert.equal(colaTxt.includes('Extra Cuatro'), false);
        assert.equal(env.document.getElementById('otrosCountPill').textContent, '1');
        assert.match(otrosTxt, /Extra Cuatro/);
        assert.equal((actualTxt + colaTxt + otrosTxt).includes('Futuro Tec'), false, 'Future appointment must be hidden');

        // Report quick pause with diagnostic extension
        env.document.querySelector('[data-jaction="pausar"][data-key="F_CUR"]').click();
        env.document.querySelector('[data-motivo="Requiere más tiempo diagnóstico"]').click();
        env.document.getElementById('pauseComentario').value = 'Requiere escaneo profundo';
        env.document.getElementById('pauseForm').dispatchEvent(new env.window.Event('submit'));
        await flush(40);

        const pausas = Object.values(fbMock.getRtdb(PYTHON_DB_URL, 'pausas_taller_reprogramacion') || {});
        assert.equal(pausas.length, 1);
        assert.equal(pausas[0].requiereMasTiempoDiagnostico, true);
        assert.equal(pausas[0].motivo, 'Requiere más tiempo diagnóstico');
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'citas_diarias/F_CUR/estado_taller'), 'pausado');

        const msgs = Object.values(fbMock.getRtdb(PYTHON_DB_URL, 'mensajes_lepa') || {});
        assert.ok(msgs.some(m => m.para === 'asesor:jared' && m.tipoAlerta === 'pausa_taller'));
        assert.ok(msgs.some(m => m.para === 'taller:jefe' && m.tipoAlerta === 'pausa_taller'));
    } finally {
        env.cleanup();
    }
});

test('R3 Integration progreso_trabajo & Asesor (movil-asesor + motor_asesor): pause/adicional visibility & Citas confirmation', async () => {
    const progScript = fs.readFileSync(path.join(REPO_ROOT, 'progreso_trabajo/script.js'), 'utf8');
    const motorAsesor = fs.readFileSync(path.join(REPO_ROOT, 'prepiking/js/asesor/motor_asesor.js'), 'utf8');

    assert.match(progScript, /esCitaVisibleParaTaller/);
    assert.match(progScript, /evaluarAtrasoMantenimiento/);
    assert.match(progScript, /canAlertCitasFromPause/);
    assert.match(progScript, /pausas_taller_reprogramacion/);

    assert.match(motorAsesor, /pausas_taller_reprogramacion/);
    assert.match(motorAsesor, /trabajos_adicionales_taller/);

    // movil-asesor renders pause + Citas confirmation banner including trabajos_adicionales_taller
    const fbMock = createFirebaseMock();
    const today = new Date();
    const dmyToday = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    const dmyTomorrow = `${String(tomorrow.getDate()).padStart(2, '0')}/${String(tomorrow.getMonth() + 1).padStart(2, '0')}/${tomorrow.getFullYear()}`;

    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', {
        '178950': { Folio: '178950', Fecha: dmyToday, Hora: '09:00', Cliente: 'Cliente Pausa', Vehiculo: 'CRETA', Asesor: '01 ASE- LUIS JARED' }
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'trabajos_adicionales_taller', {
        ADIC_1: { Folio: '178951', Fecha: dmyToday, Cliente: 'Cliente Adicional', Vehiculo: 'HB20', Asesor: '01 ASE- LUIS JARED' }
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'pausas_taller_reprogramacion', {
        p1: {
            id: 'p1', folio: '178951', trabajoKey: 'ADIC_1', nodoOrigen: 'trabajos_adicionales_taller',
            cliente: 'Cliente Adicional', motivo: 'Requiere más tiempo diagnóstico',
            requiereMasTiempoDiagnostico: true, estado: 'confirmado_citas',
            fechaConfirmadaCitas: dmyTomorrow, horaConfirmadaCitas: '10:00',
            ts: Date.now()
        }
    });

    const env = createBrowserEnv({ htmlPath: 'movil-asesor/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('asesor_hyundai_movil_session_v1', 'jared');
    try {
        runScript('movil-asesor/catalogo_servicios.js', env);
        runScript('movil-asesor/app.js', env);
        env.fireDOMContentLoaded();
        // Trigger shared-ready to mount poller & render pausas banner from trabajos_adicionales_taller
        env.window.HyundaiShared = loadEsModule('JS/shared/firebase_sync.js', env);
        env.window.dispatchEvent(new env.window.Event('hyundai-shared-ready'));
        await flush(40);
        const banner = env.document.getElementById('avPausasBanner');
        assert.ok(banner && !banner.classList.contains('oculto'), 'avPausasBanner must be visible for advisor pause');
        assert.match(banner.textContent, /178951/);
        assert.match(banner.textContent, new RegExp(dmyTomorrow.replace(/\//g, '\\/')));
    } finally {
        env.cleanup();
    }
});
