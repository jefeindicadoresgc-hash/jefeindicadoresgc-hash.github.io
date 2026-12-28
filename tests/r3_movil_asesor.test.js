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
const ORDENES_DB_URL = 'https://tablero-servicio-hyundai-default-rtdb.firebaseio.com';

function setupMovilAsesorEnv({ citas = {}, ordenes = [], notas = {} } = {}) {
    const fbMock = createFirebaseMock();
    if (Object.keys(citas).length) {
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias', citas);
    }
    if (ordenes.length) {
        fbMock.seedRtdb(ORDENES_DB_URL, 'excel_compartido', {
            fecha_subida: '28/12/2026 10:00',
            datos_json: JSON.stringify(ordenes)
        });
    }
    if (Object.keys(notas).length) {
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas', notas);
    }

    const env = createBrowserEnv({ htmlPath: 'movil-asesor/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('asesor_hyundai_movil_session_v1', 'jared');

    runScript('movil-asesor/catalogo_servicios.js', env);
    runScript('movil-asesor/app.js', env);
    env.fireDOMContentLoaded();

    return { env, fbMock };
}

test('R3 A1 & Audit Bug 2: En Pedido only on N, CANCELAR hidden, and TITULOS_SECCION.S is Seminuevos', async () => {
    const ordenes = [
        { Orden: 'N1001', Asesor: 'LUIS JARED', Nombre: 'Cliente Normal', Auto: 'CRETA', Modelo: '2024', Dias: 5, 'Importe S/iva': '4500' },
        { Orden: 'N1002', Asesor: 'LUIS JARED', Nombre: 'Cliente Cancelado', Auto: 'HB20', Modelo: '2025', Dias: 12, 'Importe S/iva': '3200' },
        { Orden: 'S2001', Asesor: 'LUIS JARED', Nombre: 'Cliente Seminuevo', Auto: 'ACCENT', Modelo: '2022', Dias: 8, 'Importe S/iva': '2800' },
        { Orden: 'V3001', Asesor: 'LUIS JARED', Nombre: 'Cliente Ventas', Auto: 'TUCSON', Modelo: '2025', Dias: 3, 'Importe S/iva': '1900' },
        { Orden: 'A4001', Asesor: 'LUIS JARED', Nombre: 'Cliente Siniestro', Auto: 'ELANTRA', Modelo: '2023', Dias: 20, 'Importe S/iva': '9500' },
        { Orden: 'G5001', Asesor: 'LUIS JARED', Nombre: 'Cliente Garantia', Auto: 'IONIQ', Modelo: '2024', Dias: 4, 'Importe S/iva': '1500' }
    ];
    const notas = {
        N1002: { comentario: 'CANCELAR por indicación de admin', observaciones: '' }
    };

    const { env, fbMock } = setupMovilAsesorEnv({ ordenes, notas });
    try {
        const listEl = env.document.getElementById('ordenesLista');
        const listTxt = listEl.textContent;

        assert.match(listTxt, /N1001/);
        assert.match(listTxt, /S2001/);
        assert.match(listTxt, /V3001/);
        assert.match(listTxt, /A4001/);
        assert.equal(listTxt.includes('N1002'), false, 'CANCELAR order N1002 must be hidden');
        assert.equal(listTxt.includes('Cliente Cancelado'), false, 'CANCELAR client must be hidden');
        assert.equal(listTxt.includes('G5001'), false, 'Garantías G5001 must remain excluded');

        // Audit Bug 2: TITULOS_SECCION.S === 'Seminuevos'
        assert.match(listTxt, /S2001\s*·\s*Seminuevos/);
        assert.equal(/S2001\s*·\s*Servicio/.test(listTxt), false, 'S section must not be labeled Servicio');

        // Open Normal (N1001) -> #btnToggleEnPedido MUST exist and work
        const rows = listEl.querySelectorAll('[data-ord-idx]');
        const rowN = rows.find(r => r.textContent.includes('N1001'));
        assert.ok(rowN);
        rowN.click();

        const btnPedidoN = env.document.getElementById('btnToggleEnPedido');
        assert.ok(btnPedidoN, 'Normal order (N) must show En Pedido toggle');
        fbMock.resetWrites();
        btnPedidoN.click();
        await Promise.resolve();

        const notaN = fbMock.getRtdb(ORDENES_DB_URL, 'notas/N1001');
        assert.equal(notaN.estatus_pieza, 'En Pedido', 'Normal order (N) must allow En Pedido write');

        // Open S, V, A -> #btnToggleEnPedido MUST NOT exist
        for (const ordId of ['S2001', 'V3001', 'A4001']) {
            const row = env.document.getElementById('ordenesLista').querySelectorAll('[data-ord-idx]').find(r => r.textContent.includes(ordId));
            assert.ok(row, `Order ${ordId} must be rendered`);
            row.click();
            assert.equal(env.document.getElementById('btnToggleEnPedido'), null, `Order ${ordId} must NOT allow En Pedido toggle`);
            assert.match(env.document.getElementById('detailBody').textContent, /Solo Normales \(N\)|Sin estatus|Solo/i);
        }
    } finally {
        env.cleanup();
    }
});

test('R3 A4: 6 price-less models show clean notice, Ioniq 5 / 5N show 100% electric without Solo Aceite 5W30, priced models show 4 cards', () => {
    const { env } = setupMovilAsesorEnv();
    try {
        const cat = env.window.CATALOGO_SERVICIOS_HYUNDAI;
        assert.ok(cat, 'CATALOGO_SERVICIOS_HYUNDAI must be exposed');

        // Navigate to precios view to initialize select/tabs
        const preciosTab = env.document.querySelector('.a-nav .nav-item[data-nav="precios"]');
        preciosTab.click();

        const selMod = env.document.getElementById('selPrecioModelo');
        const pkgWrap = env.document.getElementById('preciosPaquetesWrap');

        const sinPrecio = [
            'Creta N-Line',
            'Ioniq 5 desde 2025',
            'Ioniq 5N desde 2025',
            'Sonata Turbo',
            'Tucson N-Line',
            'Venue desde 2027'
        ];

        for (const modelo of sinPrecio) {
            const cot = cat.obtenerCotizacion(modelo, 30);
            assert.equal(cot.tienePrecios, false, `${modelo} must have tienePrecios === false`);

            selMod.value = modelo;
            selMod.dispatchEvent(new env.window.Event('change'));

            const txt = pkgWrap.textContent;
            assert.equal(pkgWrap.querySelectorAll('.pkg-card-price.consultar').length, 0, `${modelo} must not render 'Consultar' price cards`);
            assert.match(txt, /pendiente|publicaci[oó]n|gerencia|refacciones/i);
            assert.equal(pkgWrap.querySelectorAll('.pkg-card-2x2').length, 0, `${modelo} must not render 4 price cards`);

            if (modelo.startsWith('Ioniq 5')) {
                assert.equal(cot.esElectrico, true, `${modelo} must have esElectrico === true`);
                assert.equal(cot.paquetes.some(p => p.key === 'aceite' || /aceite/i.test(p.nombre)), false, `${modelo} must exclude Solo Aceite 5W30 from catalog`);
                assert.match(txt, /100%\s*el[eé]ctrico/i, `${modelo} must display 100% electric banner`);
                assert.equal(/Solo Aceite 5W30/i.test(txt), false, `${modelo} must NOT render Solo Aceite 5W30`);
            } else {
                assert.equal(cot.esElectrico, false);
            }
        }

        // Priced model check (Accent)
        const cotAccent = cat.obtenerCotizacion('Accent', 10);
        assert.equal(cotAccent.tienePrecios, true);
        assert.equal(cotAccent.esElectrico, false);
        assert.equal(cotAccent.paquetes.length, 4);

        selMod.value = 'Accent';
        selMod.dispatchEvent(new env.window.Event('change'));
        assert.equal(pkgWrap.querySelectorAll('.pkg-card-2x2').length, 4, 'Accent must render all 4 package cards');
        assert.match(pkgWrap.textContent, /Paquete Oro/);
        assert.match(pkgWrap.textContent, /Solo Aceite 5W30/);
        assert.match(pkgWrap.textContent, /\$4,999/);
    } finally {
        env.cleanup();
    }
});

test('R3 Audit Bug 1: obtenerEstadoRef reads refacciones_prepiking.estatus and renders faltante in list and detail', () => {
    const today = new Date();
    const fechaHoy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const citas = {
        c_ref: {
            Fecha: fechaHoy,
            Hora: '10:00',
            Cliente: 'María López',
            Vehiculo: 'CRETA',
            Placas: 'ABC-123',
            Folio: '555',
            Asesor: 'LUIS JARED',
            Servicio: 'Mantenimiento 20k',
            refacciones_prepiking: {
                estatus: 'rechazada',
                faltante: 'Filtro de aire 28113'
            }
        }
    };

    const { env } = setupMovilAsesorEnv({ citas });
    try {
        const listTxt = env.document.getElementById('citasLista').textContent;
        assert.match(listTxt, /Rechazad/i);
        assert.match(listTxt, /Filtro de aire 28113/);

        const row = env.document.querySelector('#citasLista [data-cita-idx]');
        row.click();

        const detailTxt = env.document.getElementById('detailBody').textContent;
        assert.match(detailTxt, /Rechazad/i);
        assert.match(detailTxt, /Filtro de aire 28113/);
    } finally {
        env.cleanup();
    }
});

test('R3 Audit Bug 3: citas_diarias and notas listeners do not overwrite #detailBody during plate edit, voice dictation, or unsaved edits', () => {
    const today = new Date();
    const fechaHoy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    const citas = {
        c1: {
            Fecha: fechaHoy,
            Hora: '09:30',
            Cliente: 'Carlos Ruiz',
            Vehiculo: 'TUCSON',
            Placas: 'OLD-111',
            Folio: '777',
            Asesor: 'LUIS JARED',
            Servicio: 'Servicio 10k'
        }
    };
    const ordenes = [
        { Orden: 'N777', Asesor: 'LUIS JARED', Nombre: 'Carlos Ruiz', Auto: 'TUCSON', Modelo: '2024', Dias: 4, 'Importe S/iva': '4000' }
    ];
    const notas = {
        N777: { observaciones: 'Nota inicial' }
    };

    const { env, fbMock } = setupMovilAsesorEnv({ citas, ordenes, notas });
    try {
        // 1. Citas listener must NOT overwrite #detailPlacasInput while focused or dirty
        const citaRow = env.document.querySelector('#citasLista [data-cita-idx]');
        citaRow.click();

        const inpPlacas = env.document.getElementById('detailPlacasInput');
        assert.ok(inpPlacas);
        inpPlacas.focus();
        inpPlacas.value = 'NEW-999';
        inpPlacas.dispatchEvent(new env.window.Event('input'));

        // Live RTDB update while focused
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/Hora', '09:45');
        assert.equal(env.document.getElementById('detailPlacasInput').value, 'NEW-999', 'Focused plate input must not be overwritten');

        // Live RTDB update while blurred but dirty
        inpPlacas.blur();
        fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/Hora', '09:50');
        assert.equal(env.document.getElementById('detailPlacasInput').value, 'NEW-999', 'Dirty plate input must not be overwritten even after blur');

        // Close detail
        env.document.getElementById('btnCloseDetail').click();

        // 2. Notas listener must NOT overwrite #ordObsTextarea during voice dictation or unsaved edits
        const ordRow = env.document.querySelector('#ordenesLista [data-ord-idx]');
        ordRow.click();

        const micBtn = env.document.getElementById('btnOrdMic');
        const ta = env.document.getElementById('ordObsTextarea');
        assert.ok(micBtn && ta);

        // Start voice dictation (focus moves to mic button, not textarea)
        micBtn.focus();
        micBtn.click();
        assert.equal(env.speechInstances.length, 1);
        const rec = env.speechInstances[0];
        assert.equal(rec.started, true);
        rec.emitResult('Dictado en progreso sin guardar');
        assert.match(ta.value, /Dictado en progreso sin guardar/);

        // Push remote notas update while dictating -> must NOT overwrite or stop dictation
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas/N777/observaciones', 'Otro cambio remoto');
        assert.match(env.document.getElementById('ordObsTextarea').value, /Dictado en progreso sin guardar/, 'Voice dictation text must not be overwritten by notas listener');
        assert.equal(rec.stopped, false, 'Silent notas refresh must not kill active voice recognition');

        // Stop dictation, leave unsaved text while textarea is NOT focused, push another remote update
        micBtn.click();
        ta.value = 'Edicion manual sin guardar';
        env.document.body.focus();
        fbMock.seedRtdb(ORDENES_DB_URL, 'notas/N777/observaciones', 'Cambio remoto 2');
        assert.equal(env.document.getElementById('ordObsTextarea').value, 'Edicion manual sin guardar', 'Unsaved textarea edits must not be overwritten by notas listener');
    } finally {
        env.cleanup();
    }
});

test('R3 Audit Bug 4: VIN, Importe, and Placas extraction match prepiking/js/core/utils-ordenes.js', () => {
    const ordenes = [
        {
            Orden: 'N888',
            Asesor: 'LUIS JARED',
            Nombre: 'Pedro Gómez',
            Auto: 'ELANTRA',
            Modelo: '2024',
            Dias: 10,
            'Total c/IVA': '$99,999.00',
            'Importe  S/iva ': '$12,345.00',
            'No. Serie': 'KMHCT41DBGU654321',
            'Placas': 'YXX-888-A'
        },
        {
            Orden: 'N889',
            Asesor: 'LUIS JARED',
            Nombre: 'Ana Torres',
            Auto: 'KONA',
            Modelo: '2025',
            Dias: 2,
            'Importe S/iva': '$8,500.00',
            'CHASIS': 'KMHK381ABSU998877',
            'Placa': 'YAA123B'
        }
    ];

    const { env } = setupMovilAsesorEnv({ ordenes });
    try {
        const utilsEnv = createBrowserEnv();
        const utils = loadEsModule('prepiking/js/core/utils-ordenes.js', utilsEnv);

        try {
            for (const fila of ordenes) {
                const expectedImp = Math.round(utils.obtenerImporteFila(fila));
                const expectedVin = utils.extraerVinFila(fila).toUpperCase();
                const expectedPlacas = utils.extraerPlacasFila(fila).toUpperCase();

                const row = env.document.getElementById('ordenesLista').querySelectorAll('[data-ord-idx]').find(r => r.textContent.includes(fila.Orden));
                assert.ok(row, `Row for ${fila.Orden} must render`);
                row.click();

                const detailTxt = env.document.getElementById('detailBody').textContent;
                const subTxt = env.document.getElementById('detailSub').textContent;

                assert.match(detailTxt, new RegExp(expectedVin), `${fila.Orden} VIN must match utils-ordenes (${expectedVin})`);
                assert.match(detailTxt, new RegExp(expectedPlacas), `${fila.Orden} Placas must match utils-ordenes (${expectedPlacas})`);
                assert.ok(subTxt.includes(expectedImp.toLocaleString('es-MX')), `${fila.Orden} Importe must match utils-ordenes (${expectedImp}) and ignore Total c/IVA`);
            }
        } finally {
            utilsEnv.cleanup();
        }
    } finally {
        env.cleanup();
    }
});

test('R3 Audit Bug 5: zero dead code for #installBanner and .lepa-speech in movil-asesor/', () => {
    const appJs = fs.readFileSync(path.join(REPO_ROOT, 'movil-asesor/app.js'), 'utf8');
    const indexHtml = fs.readFileSync(path.join(REPO_ROOT, 'movil-asesor/index.html'), 'utf8');
    const styleCss = fs.readFileSync(path.join(REPO_ROOT, 'movil-asesor/style.css'), 'utf8');

    for (const token of ['installBanner', 'btnInstallBannerOpen', 'btnInstallBannerClose', 'INSTALL_DISMISS_KEY', 'actualizarBannerInstalacion']) {
        assert.equal(appJs.includes(token), false, `movil-asesor/app.js must not contain dead token ${token}`);
        assert.equal(indexHtml.includes(token), false, `movil-asesor/index.html must not contain dead token ${token}`);
    }
    for (const token of ['lepa-speech', 'popSpeech']) {
        assert.equal(styleCss.includes(token), false, `movil-asesor/style.css must not contain dead CSS ${token}`);
        assert.equal(appJs.includes(token), false, `movil-asesor/app.js must not contain dead token ${token}`);
    }
});
