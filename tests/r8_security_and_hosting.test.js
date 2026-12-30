'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
    REPO_ROOT,
    MockEvent,
    createFirebaseMock,
    createBrowserEnv,
    loadEsModule
} = require('./helpers/env_mock');

const ORDENES_DB_URL = 'https://tablero-servicio-hyundai-default-rtdb.firebaseio.com';
const flush = () => new Promise(r => setTimeout(r, 15));

test('R8 Hosting & Git security: firebase.json has all 6 mobile redirects, ignores *.xls/*.xlsx, and git tracks zero Excel files', () => {
    const firebaseJson = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'firebase.json'), 'utf8'));
    const hosting = firebaseJson.hosting;
    assert.ok(hosting);

    const ignore = hosting.ignore || [];
    assert.ok(ignore.includes('**/*.xls'), 'firebase.json must ignore **/*.xls');
    assert.ok(ignore.includes('**/*.xlsx'), 'firebase.json must ignore **/*.xlsx');
    assert.ok(ignore.includes('tests/**'), 'firebase.json must ignore tests/**');

    const redirects = hosting.redirects || [];
    const expectedRedirects = [
        ['/encargado-movil', '/movil-encargado/'],
        ['/encargado-movil/', '/movil-encargado/'],
        ['/mecanico-movil', '/movil-mecanico/'],
        ['/mecanico-movil/', '/movil-mecanico/'],
        ['/tecnico-movil', '/movil-mecanico/'],
        ['/tecnico-movil/', '/movil-mecanico/'],
        ['/refacciones-movil', '/movil-refacciones/'],
        ['/refacciones-movil/', '/movil-refacciones/'],
        ['/almacen-movil', '/movil-refacciones/'],
        ['/almacen-movil/', '/movil-refacciones/'],
        ['/garantias-movil', '/movil-garantias/'],
        ['/garantias-movil/', '/movil-garantias/'],
        ['/administrador-movil', '/movil-administrador/'],
        ['/administrador-movil/', '/movil-administrador/'],
        ['/admin-ordenes-movil', '/movil-administrador/'],
        ['/admin-ordenes-movil/', '/movil-administrador/'],
        ['/siniestros-movil', '/movil-siniestros/'],
        ['/siniestros-movil/', '/movil-siniestros/']
    ];

    for (const [source, destination] of expectedRedirects) {
        const hit = redirects.find(r => r.source === source && r.destination === destination);
        assert.ok(hit, `Missing firebase.json redirect ${source} -> ${destination}`);
    }

    const trackedExcel = execFileSync('git', ['ls-files', '*.xls', '*.xlsx'], {
        cwd: REPO_ROOT,
        encoding: 'utf8'
    }).trim();
    assert.equal(trackedExcel, '', 'Zero *.xls / *.xlsx files may be tracked in git');
});

test('R2 firebase_sync: createPeriodicPoller visibility pause, manual refreshNow, date helpers & conditional excel fetch', async () => {
    const fbMock = createFirebaseMock();
    const env = createBrowserEnv({ firebaseMock: fbMock });
    const sync = loadEsModule('JS/shared/firebase_sync.js', env);

    try {
        // 1. Date helpers
        const ref = new Date(2026, 11, 29);
        assert.equal(sync.todayISO(ref), '2026-12-29');
        assert.equal(sync.todayDMY(ref), '29/12/2026');
        assert.equal(sync.parseDMYInt('29/12/2026'), 20261229);
        assert.equal(sync.parseDMYInt('2026-12-30'), 20261230);
        assert.equal(sync.dmyToISO('29/12/2026'), '2026-12-29');
        assert.equal(sync.isoToDMY('2026-12-29'), '29/12/2026');
        assert.equal(sync.isTodayOrFutureDMY('29/12/2026', ref), true);
        assert.equal(sync.isTodayOrFutureDMY('28/12/2026', ref), false);
        assert.equal(sync.isWithinRecentDays('22/12/2026', 7, ref), true);
        assert.equal(sync.isWithinRecentDays('20/12/2026', 7, ref), false);

        const dateFilter = sync.createDateSearchFilter({ defaultDaysBack: 0, includeOpenByDefault: true });
        assert.equal(dateFilter.matches({ Fecha: '20/12/2026', abierto: false }, { refDate: ref }), false);
        assert.equal(dateFilter.matches({ Fecha: '20/12/2026', abierto: true }, { refDate: ref, isOpen: r => r.abierto }), true);
        assert.equal(dateFilter.matches({ Fecha: '20/12/2026', abierto: false }, { refDate: ref, fromISO: '2026-12-19', toISO: '2026-12-21' }), true);

        // 2. Periodic poller: immediate start, visibility pause/resume, manual refreshNow
        let ticks = [];
        const states = [];
        const poller = sync.createPeriodicPoller({
            intervalMs: 60000,
            minThrottleMs: 0,
            onTick: ({ source }) => { ticks.push(source); },
            onStateChange: (st) => { states.push(st); }
        });

        poller.start();
        await flush();
        assert.deepEqual(ticks, ['start']);
        assert.equal(poller.isRunning(), true);
        assert.match(poller.getLastUpdatedText(), /^Actualizado \d{2}:\d{2}:\d{2}$/);

        // Unforced refresh within throttle window is skipped; manual force refresh executes immediately
        await poller.refreshNow();
        assert.deepEqual(ticks, ['start']);

        await poller.refreshNow({ force: true });
        assert.deepEqual(ticks, ['start', 'manual']);

        // Visibility hidden pauses without firing extra tick; visible when not stale does not fire immediately
        env.document.visibilityState = 'hidden';
        env.document.dispatchEvent(new MockEvent('visibilitychange', { bubbles: false }));
        assert.equal(ticks.length, 2);

        env.document.visibilityState = 'visible';
        env.document.dispatchEvent(new MockEvent('visibilitychange', { bubbles: false }));
        await flush();
        assert.equal(ticks.length, 2, 'Recently updated poller must not redundantly re-fetch on quick visibility toggle');

        poller.stop();
        assert.equal(poller.isRunning(), false);

        // 3. Conditional excel fetch gated by excel_meta
        const db = fbMock.getDb(ORDENES_DB_URL);
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_meta', { fecha_subida: '29/12/2026 09:00', ts: 1001 });
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', { fecha_subida: '29/12/2026 09:00', datos_json: '[{"Orden":"N1"}]' });

        const first = await sync.fetchSharedExcelIfChanged(db, { lastToken: null });
        assert.equal(first.changed, true);
        assert.ok(first.data);

        const unchanged = await sync.fetchSharedExcelIfChanged(db, { lastToken: first.token });
        assert.equal(unchanged.changed, false);
        assert.equal(unchanged.data, null);

        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_meta', { fecha_subida: '29/12/2026 10:00', ts: 2002 });
        const updated = await sync.fetchSharedExcelIfChanged(db, { lastToken: first.token });
        assert.equal(updated.changed, true);
        assert.ok(updated.data);
    } finally {
        env.cleanup();
    }
});

test('R1 ordenes_movil_core: field extraction, strict cross-role rejection, filtering & scoped updates', () => {
    const env = createBrowserEnv();
    const core = loadEsModule('JS/shared/ordenes_movil_core.js', env);

    try {
        // 1. Strict cross-role login validation
        const usrGar = { claveReal: 'GAR1', nombre: 'Ana Garantías', rol: 'Garantías', secciones: ['G'] };
        const usrSin = { claveReal: 'SIN1', nombre: 'Carlos Siniestros', rol: 'Siniestros', secciones: ['A'] };
        const usrRef = { claveReal: 'YCD0', nombre: 'Almacén', rol: 'Refacciones', secciones: ['A', 'S', 'N', 'V', 'G', 'I'] };
        const usrAdm = { claveReal: 'YCA0', nombre: 'Admin Órdenes', rol: 'Administrador', esAdmin: true, secciones: ['A', 'S', 'N', 'V', 'G', 'I'] };
        const usrSuper = { claveReal: '2099', nombre: 'Super Admin', esSuperAdmin: true };

        assert.equal(core.validarUsuarioOrdenesApp(usrGar, 'garantias').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrGar, 'siniestros').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrGar, 'administrador').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrGar, 'refacciones').valid, false);

        assert.equal(core.validarUsuarioOrdenesApp(usrSin, 'siniestros').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrSin, 'garantias').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrSin, 'administrador').valid, false);

        assert.equal(core.validarUsuarioOrdenesApp(usrRef, 'refacciones').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrRef, 'garantias').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrRef, 'siniestros').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrRef, 'administrador').valid, false);

        assert.equal(core.validarUsuarioOrdenesApp(usrAdm, 'administrador').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrAdm, 'garantias').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrAdm, 'siniestros').valid, false);
        assert.equal(core.validarUsuarioOrdenesApp(usrAdm, 'refacciones').valid, false);

        assert.equal(core.validarUsuarioOrdenesApp(usrSuper, 'garantias').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrSuper, 'siniestros').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrSuper, 'administrador').valid, true);
        assert.equal(core.validarUsuarioOrdenesApp(usrSuper, 'refacciones').valid, true);

        // 2. Field extraction & cross-match technician from cita
        const citasMap = {
            c1: { VIN: 'KM8J33AL0SU000202', Placas: 'YXX-202', tecnico: 'daniel', Fecha: '30/12/2026' }
        };
        const rowG = {
            Orden: 'G5001',
            Cliente: 'Roberto Gómez',
            Vehiculo: 'TUCSON',
            Placas: 'YXX-202',
            VIN: 'KM8J33AL0SU000202',
            'Folio Garantia': 'FG-9988',
            Asesor: 'LUIS JARED',
            'Fecha Promesa': '31/12/2026',
            Dias: 6,
            'Importe S/iva': '4200'
        };
        const match = core.matchOrdenWithCita(rowG, citasMap);
        const extractedG = core.extraerCamposOrden(rowG, { estatus_pieza: 'En Pedido', observaciones: 'Esperando módulo' }, match);

        assert.equal(extractedG.orden, 'G5001');
        assert.equal(extractedG.cliente, 'Roberto Gómez');
        assert.match(extractedG.vehiculo, /TUCSON/);
        assert.equal(extractedG.folioGarantiaOrAseguradora, 'FG-9988');
        assert.equal(extractedG.estatusPieza, 'En Pedido');
        assert.equal(extractedG.asesor, 'LUIS JARED');
        assert.equal(extractedG.tecnico, 'daniel');
        assert.equal(extractedG.fechaPromesa, '31/12/2026');

        const rowA = {
            Orden: 'A4001',
            Nombre: 'Lucía Díaz',
            Auto: 'CRETA',
            Aseguradora: 'QUALITAS',
            Asesor: 'EUGENIA NARCIA',
            Dias: 12
        };
        const extractedA = core.extraerCamposOrden(rowA, { comentario: 'En valuación' });
        assert.equal(extractedA.folioGarantiaOrAseguradora, 'QUALITAS');

        // 3. Role-scoped filtering & note updates
        const allOrd = [extractedG, extractedA];
        assert.deepEqual(core.filterOrdenesMovil(allOrd, { appType: 'garantias' }).map(o => o.orden), ['G5001']);
        assert.deepEqual(core.filterOrdenesMovil(allOrd, { appType: 'siniestros' }).map(o => o.orden), ['A4001']);
        assert.deepEqual(core.filterOrdenesMovil(allOrd, { appType: 'administrador' }).map(o => o.orden), ['A4001', 'G5001']);

        assert.throws(() => core.buildOrdenNoteUpdatePayload({ orden: 'A4001', appType: 'garantias', observaciones: 'x' }));
        assert.throws(() => core.buildOrdenNoteUpdatePayload({ orden: 'G5001', appType: 'siniestros', observaciones: 'x' }));
        assert.throws(() => core.buildOrdenNoteUpdatePayload({ orden: 'G5001', appType: 'garantias', estatus_pieza: 'Entregada' }));

        const garUpd = core.buildOrdenNoteUpdatePayload({
            orden: 'G5001',
            appType: 'garantias',
            observaciones: 'Autorizada por planta',
            estatus_pieza: 'En Pedido',
            comentario: 'NO DEBE ESCRIBIRSE',
            actorNombre: 'Ana Garantías'
        });
        assert.equal(garUpd['notas/G5001/observaciones'], 'Autorizada por planta');
        assert.equal(garUpd['notas/G5001/estatus_pieza'], 'En Pedido');
        assert.equal(garUpd['notas/G5001/comentario'], undefined, 'Garantías must not overwrite admin comentario');

        const admUpd = core.buildOrdenNoteUpdatePayload({
            orden: 'A4001',
            appType: 'administrador',
            comentario: 'Seguimiento OK',
            estatus_pieza: 'Citada',
            observaciones: 'Nota admin'
        });
        assert.equal(admUpd['notas/A4001/comentario'], 'Seguimiento OK');
        assert.equal(admUpd['notas/A4001/estatus_pieza'], 'Citada');
    } finally {
        env.cleanup();
    }
});

test('R2 Global optimization: 60-120s periodic polling, Actualizar ahora & Buscador de fechas anteriores across modules', () => {
    const readRel = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

    // Modules required to use createPeriodicPoller (60-120s) and manual Actualizar ahora
    const r2Modules = [
        { label: 'JS/data_hub.js', files: ['JS/data_hub.js', 'erick-kpi_hyundai/index.html', 'JS/main.js'], needsHist: true },
        { label: 'JS/rentabilidad.js', files: ['JS/rentabilidad.js', 'erick-kpi_hyundai/index.html', 'JS/main.js'], needsHist: false },
        { label: 'movil/', files: ['movil/index.html', 'movil/app.js'], needsHist: true },
        { label: 'movil-asesor/', files: ['movil-asesor/index.html', 'movil-asesor/app.js'], needsHist: true },
        { label: 'movil-encargado/', files: ['movil-encargado/index.html', 'movil-encargado/app.js'], needsHist: true },
        { label: 'movil-mecanico/', files: ['movil-mecanico/index.html', 'movil-mecanico/app.js'], needsHist: true },
        { label: 'movil-refacciones/', files: ['movil-refacciones/index.html', 'movil-refacciones/app.js'], needsHist: true },
        { label: 'movil-garantias/', files: ['movil-garantias/index.html', 'movil-garantias/app.js'], needsHist: true },
        { label: 'movil-administrador/', files: ['movil-administrador/index.html', 'movil-administrador/app.js'], needsHist: true },
        { label: 'movil-siniestros/', files: ['movil-siniestros/index.html', 'movil-siniestros/app.js'], needsHist: true },
        { label: 'progreso_trabajo/', files: ['progreso_trabajo/index.html', 'progreso_trabajo/script.js'], needsHist: true },
        { label: 'prepiking/PRINCIPAL/citas.html', files: ['prepiking/PRINCIPAL/citas.html'], needsHist: true },
        { label: 'prepiking/js/asesor/motor_asesor.js', files: ['prepiking/js/asesor/motor_asesor.js'], needsHist: true }
    ];

    for (const mod of r2Modules) {
        const txt = mod.files.map(readRel).join('\n');
        assert.match(txt, /createPeriodicPoller/, `${mod.label} must use createPeriodicPoller`);
        assert.match(txt, /intervalMs:\s*(60000|90000|120000)/, `${mod.label} must poll every 60-120s`);
        assert.match(txt, /Actualizar ahora/i, `${mod.label} must expose "Actualizar ahora" button`);
        if (mod.needsHist) {
            assert.match(txt, /Buscador de fechas anteriores|Fechas ant\./i, `${mod.label} must expose historical date search`);
        }
    }

    // Verify heavy historical/excel datasets in JS/rentabilidad.js do not use continuous .on('value') listeners
    const rentJs = readRel('JS/rentabilidad.js');
    assert.equal(/\.ref\(['"](notas|excel_compartido)['"]\)\.on\(['"]value['"]/.test(rentJs), false, 'JS/rentabilidad.js must not open continuous listeners on notas/excel_compartido');

    // Verify cotizador-refacciones acme & accesorios also poll & expose Actualizar ahora
    for (const refMod of [
        ['cotizador-refacciones/views/acme.html', 'cotizador-refacciones/js/modules/acme.js'],
        ['cotizador-refacciones/views/accesorios.html', 'cotizador-refacciones/js/modules/accesorios.js']
    ]) {
        const txt = refMod.map(readRel).join('\n');
        assert.match(txt, /createPeriodicPoller/);
        assert.match(txt, /Actualizar ahora/i);
    }
});
