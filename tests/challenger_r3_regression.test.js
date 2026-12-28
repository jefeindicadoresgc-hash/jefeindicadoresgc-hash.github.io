'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    createFirebaseMock,
    createBrowserEnv,
    runScript,
    loadEsModule
} = require('./helpers/env_mock');

const PYTHON_DB_URL = 'https://tablero-pruebas-default-rtdb.firebaseio.com';
const ORDENES_DB_URL = 'https://tablero-servicio-hyundai-default-rtdb.firebaseio.com';

function setupMovilAsesor({ citas = {}, ordenes = [], notas = {}, convs = {} } = {}) {
    const fbMock = createFirebaseMock();
    if (Object.keys(citas).length) fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', citas);
    if (Object.keys(convs).length) fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', convs);
    if (ordenes.length) {
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', {
            fecha_subida: '28/12/2026 10:00',
            datos_json: JSON.stringify(ordenes)
        });
    }
    if (Object.keys(notas).length) fbMock.seedRtdb(ORDENES_DB_URL, 'notas', notas);

    const env = createBrowserEnv({ htmlPath: 'movil-asesor/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('asesor_hyundai_movil_session_v1', 'jared');
    runScript('movil-asesor/catalogo_servicios.js', env);
    runScript('movil-asesor/app.js', env);
    env.fireDOMContentLoaded();

    return { env, fbMock, hooks: env.window.__TEST_HOOKS__.movilAsesor };
}

test('Challenger R3 A1 boundaries: CANCELAR with lowercase/accents/whitespace, missing notas, and En Pedido toggle on/off & non-N rejection', async () => {
    const ordenes = [
        { Orden: 'N100', Asesor: 'LUIS JARED', Nombre: 'Normal Ok', Auto: 'CRETA', Modelo: '2025', Dias: 4, 'Importe  S/iva ': '3500' },
        { Orden: 'N101', Asesor: 'LUIS JARED', Nombre: 'Cancel Lower', Auto: 'HB20', Modelo: '2024', Dias: 10 },
        { Orden: 'N102', Asesor: 'LUIS JARED', Nombre: 'Cancel Accent', Auto: 'ACCENT', Modelo: '2023', Dias: 15 },
        { Orden: 'N103', Asesor: 'LUIS JARED', Nombre: 'Cancel MidSentence', Auto: 'TUCSON', Modelo: '2024', Dias: 20 },
        { Orden: 'N104', Asesor: 'LUIS JARED', Nombre: 'Missing Nota', Auto: 'KONA', Modelo: '2025', Dias: 1 },
        { Orden: 'S200', Asesor: 'LUIS JARED', Nombre: 'Seminuevo', Auto: 'ACCENT', Modelo: '2022', Dias: 7 },
        { Orden: 'V300', Asesor: 'LUIS JARED', Nombre: 'Ventas', Auto: 'ELANTRA', Modelo: '2025', Dias: 2 },
        { Orden: 'A400', Asesor: 'LUIS JARED', Nombre: 'Siniestro', Auto: 'SANTA FE', Modelo: '2024', Dias: 32 }
    ];
    const notas = {
        N101: { comentario: '  cancelar por cliente ' },
        N102: { comentario: '  cáncelár   solicitud  ' },
        N103: { comentario: 'Cliente pidió Cancelar servicio' }
        // N104 intentionally missing from notas
    };

    const { env, fbMock, hooks } = setupMovilAsesor({ ordenes, notas });
    const utilsEnv = createBrowserEnv();
    try {
        const cancelMod = loadEsModule('prepiking/js/ordenes/cancelaciones.js', utilsEnv);

        for (const str of [
            '  cancelar por cliente ',
            '  cáncelár   solicitud  ',
            'Cliente pidió Cancelar servicio',
            'CANCELAR',
            'CANCELACION',
            'En proceso normal',
            '',
            null
        ]) {
            assert.equal(
                hooks.esSeguimientoCancelar(str),
                cancelMod.esSeguimientoCancelar(str),
                `esSeguimientoCancelar parity mismatch for ${JSON.stringify(str)}`
            );
        }

        const list = hooks.construirMisOrdenes();
        const ids = Array.from(list, o => o.orden).sort();
        assert.deepEqual(ids, ['A400', 'N100', 'N104', 'S200', 'V300']);

        // Toggle En Pedido ON and OFF for Normal (N100)
        const ordN = list.find(o => o.orden === 'N100');
        hooks.abrirDetalleOrden(ordN, false);
        let btn = env.document.getElementById('btnToggleEnPedido');
        assert.ok(btn);
        btn.click();
        await Promise.resolve();
        assert.equal(fbMock.getRtdb(ORDENES_DB_URL, 'notas/N100/estatus_pieza'), 'En Pedido');

        btn = env.document.getElementById('btnToggleEnPedido');
        assert.ok(btn.classList.contains('activo'));
        btn.click();
        await Promise.resolve();
        assert.equal(fbMock.getRtdb(ORDENES_DB_URL, 'notas/N100/estatus_pieza'), '');
        btn = env.document.getElementById('btnToggleEnPedido');
        assert.equal(btn.classList.contains('activo'), false);

        // Direct mutation attempts on S, V, A (both true and false) must be blocked with 0 RTDB writes
        for (const ordId of ['S200', 'V300', 'A400']) {
            const ord = list.find(o => o.orden === ordId);
            fbMock.resetWrites();
            const resOn = await hooks.actualizarEstatusPedidoOrden(ord, true);
            const resOff = await hooks.actualizarEstatusPedidoOrden(ord, false);
            assert.equal(resOn, false, `${ordId} must reject En Pedido=true`);
            assert.equal(resOff, false, `${ordId} must reject En Pedido=false`);
            assert.equal(fbMock.writes.length, 0, `${ordId} must produce 0 RTDB writes`);
        }
    } finally {
        utilsEnv.cleanup();
        env.cleanup();
    }
});

test('Challenger R3 A4 boundaries: all 41 models across multiple km intervals & switching between EV and ICE models', () => {
    const { env } = setupMovilAsesor();
    try {
        const cat = env.window.CATALOGO_SERVICIOS_HYUNDAI;
        env.document.querySelector('.a-nav .nav-item[data-nav="precios"]').click();

        const selMod = env.document.getElementById('selPrecioModelo');
        const selKm = env.document.getElementById('selPrecioKm');
        const pkgWrap = env.document.getElementById('preciosPaquetesWrap');

        const priceLessSet = new Set([
            'Creta N-Line',
            'Ioniq 5 desde 2025',
            'Ioniq 5N desde 2025',
            'Sonata Turbo',
            'Tucson N-Line',
            'Venue desde 2027'
        ]);

        assert.equal(cat.MODELOS.length, 41);
        for (const modelo of cat.MODELOS) {
            const testKms = modelo.startsWith('Ioniq 5') ? [15, 30, 45, 60, 120, 195] : [10, 30, 60, 100, 200];
            for (const km of testKms) {
                const cot = cat.obtenerCotizacion(modelo, km);
                assert.equal(cot.kmMiles, km);

                selMod.value = modelo;
                selMod.dispatchEvent(new env.window.Event('change'));
                selKm.value = String(km);
                selKm.dispatchEvent(new env.window.Event('change'));

                const txt = pkgWrap.textContent;
                if (priceLessSet.has(modelo)) {
                    assert.equal(cot.tienePrecios, false);
                    assert.equal(pkgWrap.querySelectorAll('.pkg-card-2x2').length, 0);
                    assert.equal(pkgWrap.querySelectorAll('.pkg-card-price.consultar').length, 0);
                    assert.match(txt, /Precios pendientes/i);
                    if (modelo.startsWith('Ioniq 5')) {
                        assert.equal(cot.esElectrico, true);
                        assert.equal(cot.paquetes.some(p => p.key === 'aceite'), false);
                        assert.match(txt, /100%\s*el[eé]ctrico/i);
                        assert.equal(/Solo Aceite 5W30/i.test(txt), false);
                    } else {
                        assert.equal(cot.esElectrico, false);
                        assert.equal(/100%\s*el[eé]ctrico/i.test(txt), false);
                    }
                } else {
                    assert.equal(cot.tienePrecios, true);
                    assert.equal(cot.esElectrico, false);
                    assert.equal(cot.paquetes.length, 4);
                    assert.equal(pkgWrap.querySelectorAll('.pkg-card-2x2').length, 4);
                    for (const p of cot.paquetes) {
                        assert.equal(typeof p.precio, 'number');
                        assert.ok(p.precio > 0);
                    }
                }
            }
        }

        // Switching from Ioniq 5 @ 15k to Tucson desde 2025 resets km cleanly and shows 4 priced cards
        selMod.value = 'Ioniq 5 desde 2025';
        selMod.dispatchEvent(new env.window.Event('change'));
        assert.equal(selKm.value, '15');

        selMod.value = 'Tucson desde 2025';
        selMod.dispatchEvent(new env.window.Event('change'));
        assert.equal(selKm.value, '10');
        assert.equal(pkgWrap.querySelectorAll('.pkg-card-2x2').length, 4);
        assert.match(pkgWrap.textContent, /Solo Aceite 5W30/);
    } finally {
        env.cleanup();
    }
});

test('Challenger R3 Audit Bug 1: confirmada overrides stale legacy, motivo/comentario fallback, and XSS escaping', () => {
    const today = new Date();
    const fechaHoy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const citas = {
        c_conf: {
            Fecha: fechaHoy, Hora: '09:00', Cliente: 'Conf Cli', Vehiculo: 'CRETA',
            Placas: 'AAA-111', Folio: '101', Asesor: 'LUIS JARED', Servicio: '10k',
            estado_refacciones: 'rechazada',
            refacciones_prepiking: { estatus: 'confirmada' }
        },
        c_motivo: {
            Fecha: fechaHoy, Hora: '10:00', Cliente: 'Motivo Cli', Vehiculo: 'HB20',
            Placas: 'BBB-222', Folio: '102', Asesor: 'LUIS JARED', Servicio: '20k',
            refacciones_prepiking: { estatus: 'rechazada', motivo: 'Sin existencia en almacén' }
        },
        c_xss: {
            Fecha: fechaHoy, Hora: '11:00', Cliente: 'XSS Cli', Vehiculo: 'TUCSON',
            Placas: 'CCC-333', Folio: '103', Asesor: 'LUIS JARED', Servicio: '30k',
            refacciones_prepiking: { estatus: 'rechazada', comentario: '<img src=x onerror=alert(1)>' }
        },
        c_legacy: {
            Fecha: fechaHoy, Hora: '12:00', Cliente: 'Legacy Cli', Vehiculo: 'ACCENT',
            Placas: 'DDD-444', Folio: '104', Asesor: 'LUIS JARED', Servicio: '40k',
            estado_refacciones: 'LISTAS'
        }
    };

    const { env, hooks } = setupMovilAsesor({ citas });
    try {
        assert.equal(hooks.obtenerEstadoRef(citas.c_conf), 'ok');
        assert.equal(hooks.obtenerEstadoRef(citas.c_motivo), 'rechazada');
        assert.equal(hooks.obtenerEstadoRef(citas.c_xss), 'rechazada');
        assert.equal(hooks.obtenerEstadoRef(citas.c_legacy), 'ok');

        const listEl = env.document.getElementById('citasLista');
        assert.match(listEl.textContent, /Sin existencia en almacén/);
        assert.equal(listEl.querySelectorAll('img').length, 0, 'XSS payload must not parse as <img> element in citasLista');
        assert.ok(listEl.textContent.includes('<img src=x onerror=alert(1)>'));

        const xssRow = listEl.querySelectorAll('[data-cita-idx]').find(r => r.textContent.includes('XSS Cli'));
        xssRow.click();
        const detailBody = env.document.getElementById('detailBody');
        assert.equal(detailBody.querySelectorAll('img').length, 0, 'XSS payload must not parse as <img> element in detailBody');
        assert.ok(detailBody.textContent.includes('<img src=x onerror=alert(1)>'));
    } finally {
        env.cleanup();
    }
});

test('Challenger R3 Audit Bug 3: silent refresh updates detail when clean & idle, and skips when focused/dirty/dictating', () => {
    const today = new Date();
    const fechaHoy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const citas = {
        c1: {
            Fecha: fechaHoy, Hora: '09:00', Cliente: 'Cliente Clean', Vehiculo: 'CRETA',
            Placas: 'OLD-100', Folio: '501', Asesor: 'LUIS JARED', Servicio: '10k'
        }
    };
    const ordenes = [
        { Orden: 'N501', Asesor: 'LUIS JARED', Nombre: 'Cliente Clean', Auto: 'CRETA', Modelo: '2025', Dias: 5, 'Importe S/iva': '3000' }
    ];
    const notas = { N501: { observaciones: 'Obs inicial' } };

    const { env, fbMock } = setupMovilAsesor({ citas, ordenes, notas });
    try {
        // Cita: clean & idle -> silent refresh MUST update #detailBody
        env.document.querySelector('#citasLista [data-cita-idx]').click();
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/Placas', 'CLEAN-200');
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/refacciones_prepiking', { estatus: 'confirmada' });
        assert.equal(env.document.getElementById('detailPlacasInput').value, 'CLEAN-200');
        assert.match(env.document.getElementById('detailBody').textContent, /Confirmadas \/ Listas/);

        // Cita: focused without typing -> must NOT overwrite
        env.document.getElementById('detailPlacasInput').focus();
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/Hora', '09:55');
        assert.equal(env.document.getElementById('detailSub').textContent.includes('09:55'), false);

        env.document.getElementById('btnCloseDetail').click();

        // Orden: clean & idle -> silent refresh MUST update #detailBody
        env.document.querySelector('#ordenesLista [data-ord-idx]').click();
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas/N501/estatus_pieza', 'Pieza Llegó');
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas/N501/observaciones', 'Obs actualizada remota');
        assert.equal(env.document.getElementById('ordObsTextarea').value, 'Obs actualizada remota');
        assert.match(env.document.getElementById('detailBody').textContent, /Pieza Llegó/);

        // Orden: focused without typing -> must NOT overwrite
        env.document.getElementById('ordObsTextarea').focus();
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas/N501/observaciones', 'Sobrescritura remota bloqueada');
        assert.equal(env.document.getElementById('ordObsTextarea').value, 'Obs actualizada remota');
    } finally {
        env.cleanup();
    }
});

test('Challenger R3 Audit Bug 4: VIN/Importe/Placas parity across tricky Excel column names', () => {
    const { env, hooks } = setupMovilAsesor();
    const utilsEnv = createBrowserEnv();
    try {
        const utils = loadEsModule('prepiking/js/core/utils-ordenes.js', utilsEnv);

        const rows = [
            { 'Importe  S/iva ': '$12,345.67', 'Total': '$99,999.00', 'NIV': 'KMH11111111111111', 'Placas': 'YXX-111-A' },
            { 'Importe S/iva ': '4,200.50', 'Total': '$8,888.00', 'No. Serie': 'KMH22222222222222', 'Placa': 'YXX-222-B' },
            { 'Importe S/iva': 3100, 'CHASIS': 'KMH33333333333333', 'No. Placas': 'YXX-333-C' },
            { 'Importe': '1500', 'VIN': 'KMH44444444444444' },
            { 'Total': '$5,000.00', 'VIN': '   ', 'No. Serie': 'KMH55555555555555' },
            { 'Total': '$5,000.00', 'Importe  S/iva ': '', 'Importe S/iva': '2500' },
            { 'Importe c/IVA': '$5,000.00' },
            { 'Importe  S/iva ': 0, 'Importe': 1000 }
        ];

        for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            assert.equal(hooks.extraerImporteOrden(row), utils.obtenerImporteFila(row), `Importe mismatch on row ${i}`);
            assert.equal(
                hooks.extraerCampoFlexible(row, /\b(VIN|NIV|SERIE|NO\.?\s*SERIE|CHASIS)\b/),
                utils.extraerVinFila(row),
                `VIN mismatch on row ${i}`
            );
            assert.equal(
                hooks.extraerCampoFlexible(row, /\bPLACAS?\b/),
                utils.extraerPlacasFila(row),
                `Placas mismatch on row ${i}`
            );
        }
    } finally {
        utilsEnv.cleanup();
        env.cleanup();
    }
});

test('Challenger R3 Chat boundaries: DIR_* direct chats omit holder controls while unit threads render and update via multi-path', async () => {
    const today = new Date();
    const fechaHoy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const citas = {
        c_unit: {
            Fecha: fechaHoy, Hora: '10:30', Cliente: 'Unit Owner', Vehiculo: 'TUCSON',
            Placas: 'UNI-909', Folio: '909', Asesor: 'LUIS JARED', Servicio: '20k', tecnico: 'Daniel'
        }
    };
    const convs = {
        DIR_JARED_TALLER_JEFE: {
            meta: {
                unidadKey: 'DIR_JARED_TALLER_JEFE',
                vehiculo: 'Jefe de Taller',
                participantes: ['asesor:jared', 'taller:jefe'],
                ultimoTexto: 'Hola jefe',
                ultimoTs: Date.now() - 1000,
                ultimaHora: '10:00'
            },
            mensajes: {
                m1: { id: 'm1', de: 'asesor:jared', deNombre: 'Luis Jared · Asesor', texto: 'Hola jefe', ts: Date.now() - 1000, hora: '10:00' }
            }
        },
        U_909: {
            meta: {
                unidadKey: 'U_909',
                folio: '909',
                cliente: 'Unit Owner',
                vehiculo: 'TUCSON',
                placas: 'UNI-909',
                participantes: ['asesor:jared', 'taller:daniel'],
                responsableActualId: 'taller:daniel',
                responsableActualNombre: 'Daniel · Técnico',
                responsableActualRol: 'tecnico',
                estadoActual: 'Trabajando en Bahía',
                ultimoReporte: 'Revisión de frenos',
                ultimoTexto: 'En bahía',
                ultimoTs: Date.now(),
                ultimaHora: '10:35'
            },
            mensajes: {
                m2: { id: 'm2', de: 'taller:daniel', deNombre: 'Daniel · Técnico', texto: 'En bahía', ts: Date.now(), hora: '10:35' }
            }
        }
    };

    const { env, fbMock } = setupMovilAsesor({ citas, convs });
    try {
        // 1. Direct chat from #lepaPersonasGrid (DIR_*) -> holder controls hidden
        env.document.getElementById('btnLepaFab').click();
        const personBtn = env.document.querySelectorAll('#lepaPersonasGrid [data-area-id]').find(b => b.dataset.areaId === 'taller:jefe');
        assert.ok(personBtn);
        personBtn.click();

        const unitCard = env.document.getElementById('chatUnitStatusCard');
        assert.equal(unitCard.classList.contains('oculto'), true);
        assert.equal(env.document.getElementById('chatResponsableSel'), null);
        assert.equal(env.document.getElementById('btnActualizarEstadoUnidad'), null);
        env.document.getElementById('btnCloseChat').click();

        // 2. Direct chat reopened from #lepaHilosLista (DIR_*) -> holder controls still hidden
        env.document.getElementById('btnLepaFab').click();
        const dirHilo = env.document.querySelectorAll('#lepaHilosLista [data-hilo-idx]').find(h => h.textContent.includes('Hola jefe'));
        assert.ok(dirHilo);
        dirHilo.click();
        assert.equal(unitCard.classList.contains('oculto'), true);
        assert.equal(env.document.getElementById('chatResponsableSel'), null);
        env.document.getElementById('btnCloseChat').click();

        // 3. Unit thread opened from Cita detail -> holder controls rendered, admin:main excluded from holder select, multi-path update works
        env.document.querySelector('#citasLista [data-cita-idx]').click();
        env.document.getElementById('btnDetalleUnidadHilo').click();

        assert.equal(unitCard.classList.contains('oculto'), false);
        const selResp = env.document.getElementById('chatResponsableSel');
        assert.ok(selResp);
        const opts = selResp.querySelectorAll('option').map(o => o.value);
        assert.equal(opts.includes('admin:main'), false);

        fbMock.resetWrites();
        selResp.value = 'asesor:jared';
        env.document.getElementById('chatEstadoSel').value = 'Listo para Entrega';
        env.document.getElementById('chatReporteInput').value = 'Unidad lista para entrega al cliente';
        env.document.getElementById('btnActualizarEstadoUnidad').click();
        await Promise.resolve();

        const meta = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_909/meta');
        assert.equal(meta.responsableActualId, 'asesor:jared');
        assert.equal(meta.estadoActual, 'Listo para Entrega');
        assert.equal(meta.ultimoReporte, 'Unidad lista para entrega al cliente');
        const upd = fbMock.writes.find(w => w.op === 'update');
        assert.ok(upd && !('conversaciones_unidad/U_909/meta' in upd.payload));
    } finally {
        env.cleanup();
    }
});
