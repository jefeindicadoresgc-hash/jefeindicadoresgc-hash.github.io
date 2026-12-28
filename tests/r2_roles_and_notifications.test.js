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
const flush = () => new Promise(r => setTimeout(r, 0));

function sampleConversacion(overrides = {}) {
    const meta = {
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
        ultimoTexto: 'Unidad en bahía 2',
        ultimoDe: 'taller:daniel',
        ultimoDeNombre: 'Daniel · Técnico',
        ultimoTs: 1700000000000,
        ultimaHora: '10:30',
        responsableActualId: 'taller:daniel',
        responsableActualNombre: 'Daniel · Técnico',
        responsableActualRol: 'tecnico',
        estadoActual: 'En Diagnóstico',
        ultimoReporte: 'Revisando ruido en suspensión delantera',
        actualizadoPorId: 'taller:daniel',
        actualizadoPorNombre: 'Daniel · Técnico',
        actualizadoTs: 1700000000000,
        actualizadoHora: '10:30',
        ...(overrides.meta || {})
    };
    const mensajes = overrides.mensajes || {
        m1: {
            id: 'm1',
            de: 'taller:daniel',
            deNombre: 'Daniel · Técnico',
            rol: 'tecnico',
            texto: 'Unidad en bahía 2',
            ts: 1700000000000,
            hora: '10:30',
            esAlerta: false,
            destinatarios: ['asesor:jared', 'taller:jefe'],
            leidoPor: { 'taller:daniel': { nombre: 'Daniel · Técnico', hora: '10:30', ts: 1700000000000 } }
        }
    };
    return { meta, mensajes };
}

function assertFieldLevelMetaWrites(writes, uKey) {
    const wholeMetaOverwrite = writes.some(w => {
        if (w.path === `conversaciones_unidad/${uKey}/meta`) return true;
        if (w.payload && typeof w.payload === 'object') {
            return Object.keys(w.payload).some(k =>
                k === `conversaciones_unidad/${uKey}/meta` || k === 'meta'
            );
        }
        return false;
    });
    assert.equal(wholeMetaOverwrite, false, `Must use field-level multi-path updates on conversaciones_unidad/${uKey}/meta, never overwrite whole meta object`);
}

function assertNoMetaHolderClobberByComment(writes, uKey) {
    for (const w of writes) {
        if (!w.payload || typeof w.payload !== 'object') continue;
        for (const k of Object.keys(w.payload)) {
            const full = w.path ? `${w.path}/${k}` : k;
            assert.equal(
                /responsableActual|estadoActual|ultimoReporte/.test(full),
                false,
                `Comment-only write must not overwrite holder/status field: ${full}`
            );
        }
    }
    assertFieldLevelMetaWrites(writes, uKey);
}

// ============================================================================
// 1. GERENTE (admin:main) — DESKTOP KPI (JS/lepa_admin.js)
// ============================================================================
test('R2 Gerente Desktop (JS/lepa_admin.js): displays unit situation strictly read-only, blocks comments/holder writes, allows read-receipts', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', sampleConversacion());

    const env = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    const toasts = [];
    env.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });
    env.window.mostrarToast = (msg) => toasts.push(msg);

    try {
        runScript('JS/lepa_admin.js', env);
        env.fireDOMContentLoaded();
        fbMock.resetWrites();

        env.window.abrirChatUnidadAdmin({
            unidadKey: 'U_12345',
            folio: '12345',
            cliente: 'Juan Pérez',
            vehiculoCorto: 'TUCSON',
            placas: 'YXX-123-A'
        });

        const modal = env.document.getElementById('lepaChatUnidadModal');
        assert.ok(modal, 'lepaChatUnidadModal must exist');
        const text = modal.textContent;
        assert.match(text, /Daniel · Técnico/);
        assert.match(text, /En Diagnóstico/);
        assert.match(text, /Revisando ruido en suspensión delantera/);
        assert.match(text, /Unidad en bahía 2/);
        assert.match(text, /solo lectura/i);

        // Strictly read-only: no compose form or send button or reassign controls
        assert.equal(env.document.getElementById('formLepaChatUnidad'), null, 'Compose form must not be rendered for Gerente');
        assert.equal(env.document.getElementById('btnEnviarLepaChat'), null, 'Send button must not be rendered for Gerente');
        assert.equal(env.document.getElementById('lepaChatInput'), null, 'Message input must not be rendered for Gerente');

        // Only read-receipt leidoPor/admin:main is permitted (0 comment/meta mutations)
        const nonReceiptWrites = fbMock.writes.filter(w => {
            if (!w.payload || typeof w.payload !== 'object') return true;
            return Object.keys(w.payload).some(k => !k.includes('/leidoPor/admin:main'));
        });
        assert.deepEqual(nonReceiptWrites, [], 'Opening thread as Gerente must perform zero message/meta mutations');
    } finally {
        env.cleanup();
    }
});

test('R2 Gerente Desktop (JS/lepa_admin.js): notification filtering (only participating or assigned, never unrelated or self-authored)', () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', {
        U_UNREL: sampleConversacion({
            meta: {
                unidadKey: 'U_UNREL',
                participantes: ['asesor:jared', 'taller:daniel'],
                responsableActualId: 'taller:daniel'
            }
        }),
        U_PART: sampleConversacion({
            meta: {
                unidadKey: 'U_PART',
                participantes: ['asesor:jared', 'admin:main'],
                responsableActualId: 'taller:daniel'
            }
        }),
        U_ASSIGN: sampleConversacion({
            meta: {
                unidadKey: 'U_ASSIGN',
                participantes: ['asesor:jared'],
                responsableActualId: 'admin:main'
            }
        })
    });

    const env = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    const toasts = [];
    env.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });
    env.window.mostrarToast = (msg) => toasts.push(msg);

    try {
        runScript('JS/lepa_admin.js', env);
        env.fireDOMContentLoaded();
        env.audioEvents.length = 0;
        toasts.length = 0;

        // Unread stats: unrelated thread has noLeidos === 0 for admin:main, participating/assigned > 0
        assert.equal(env.window.obtenerStatsChatUnidadAdmin({ unidadKey: 'U_UNREL' }).noLeidos, 0);
        assert.equal(env.window.obtenerStatsChatUnidadAdmin({ unidadKey: 'U_PART' }).noLeidos, 1);
        assert.equal(env.window.obtenerStatsChatUnidadAdmin({ unidadKey: 'U_ASSIGN' }).noLeidos, 1);

        // Case A: unrelated thread incoming message -> 0 notifications
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_UNREL/mensajes/m2', {
            id: 'm2', de: 'taller:daniel', deNombre: 'Daniel · Técnico', texto: 'Mensaje ajeno', ts: Date.now(), hora: '10:35', destinatarios: ['asesor:jared']
        });
        assert.equal(env.audioEvents.length, 0, 'Unrelated unit message must trigger 0 audio chimes');
        assert.equal(toasts.length, 0, 'Unrelated unit message must trigger 0 notification toasts');

        // Case A2: mensajes_lepa with esGrupoUnidad for unrelated unit directed to admin:main -> 0 alerts
        fbMock.seedRtdb(PYTHON_DB_URL, 'mensajes_lepa/lepa_unrel', {
            id: 'lepa_unrel', para: 'admin:main', de: 'taller:daniel', estado: 'pendiente',
            esGrupoUnidad: true, unidadKey: 'U_UNREL', texto: 'No debe alertar a Gerente', ts: Date.now()
        });
        assert.equal(env.document.getElementById('lepaAdminFloat').classList.contains('abierto'), false);

        // Case D: self-authored message in participating thread -> 0 notifications
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_PART/mensajes/m_self', {
            id: 'm_self', de: 'admin:main', deNombre: 'Erick', texto: 'Propio', ts: Date.now(), hora: '10:36'
        });
        assert.equal(env.audioEvents.length, 0, 'Self-authored message must trigger 0 notifications');

        // Case B: participating thread incoming message -> fires notification
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_PART/mensajes/m3', {
            id: 'm3', de: 'asesor:jared', deNombre: 'Luis Jared', texto: 'Confirmar autorizacion', ts: Date.now(), hora: '10:37'
        });
        assert.ok(env.audioEvents.length > 0, 'Participating unit message must fire audio chime');
        assert.ok(toasts.length > 0, 'Participating unit message must fire toast notification');

        // Case C: assigned to admin:main -> fires notification
        env.audioEvents.length = 0;
        toasts.length = 0;
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_ASSIGN/mensajes/m4', {
            id: 'm4', de: 'asesor:jared', deNombre: 'Luis Jared', texto: 'Unidad en manos de Gerencia', ts: Date.now(), hora: '10:38'
        });
        assert.ok(env.audioEvents.length > 0, 'Assigned unit message must fire audio chime');
        assert.ok(toasts.length > 0, 'Assigned unit message must fire toast notification');
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 2. GERENTE (admin:main) — MÓVIL KPI (movil/app.js + movil/mod_comunicacion.js)
// ============================================================================
test('R2 Gerente Móvil (movil/mod_comunicacion.js & app.js): read-only situation view + notification filtering', () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad', {
        U_12345: sampleConversacion({
            meta: {
                unidadKey: 'U_12345',
                participantes: ['asesor:jared', 'taller:daniel'],
                responsableActualId: 'taller:daniel'
            }
        }),
        U_PART: sampleConversacion({
            meta: {
                unidadKey: 'U_PART',
                participantes: ['asesor:jared', 'admin:main'],
                responsableActualId: 'taller:daniel'
            }
        }),
        U_ASSIGN: sampleConversacion({
            meta: {
                unidadKey: 'U_ASSIGN',
                participantes: ['asesor:jared'],
                responsableActualId: 'admin:main'
            }
        })
    });

    const env = createBrowserEnv({ htmlPath: 'movil/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('kpi_hyundai_movil_auth_v1', '1');
    env.window.Chart = function MockChart() { return { destroy() {}, update() {} }; };

    try {
        runScript('movil/app.js', env);
        runScript('movil/mod_comunicacion.js', env);
        runScript('movil/mod_operativo.js', env);
        runScript('movil/mod_taller_calidad.js', env);
        env.fireDOMContentLoaded();
        fbMock.resetWrites();
        env.audioEvents.length = 0;

        // Notification filtering checks
        const pushBanner = env.document.getElementById('mPushBanner');

        // Case A: not participating & not assigned -> 0 notifications
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/mensajes/m2', {
            id: 'm2', de: 'taller:daniel', deNombre: 'Daniel', texto: 'Ajeno', ts: Date.now(), hora: '11:00'
        });
        assert.equal(pushBanner.classList.contains('visible'), false, 'Unrelated chat must not show push banner');
        assert.equal(env.audioEvents.length, 0, 'Unrelated chat must not play chime');
        assert.equal(env.window.MKPI.obtenerConteoConversacion('U_12345').noLeidos, 0);

        // Case D: self-authored -> 0 notifications
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_PART/mensajes/m_self', {
            id: 'm_self', de: 'admin:main', deNombre: 'Erick', texto: 'Mío', ts: Date.now(), hora: '11:01'
        });
        assert.equal(pushBanner.classList.contains('visible'), false);
        assert.equal(env.audioEvents.length, 0);

        // Case B: participating -> fires notification
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_PART/mensajes/m3', {
            id: 'm3', de: 'asesor:jared', deNombre: 'Luis Jared', texto: 'Te aviso', ts: Date.now(), hora: '11:02'
        });
        assert.equal(pushBanner.classList.contains('visible'), true, 'Participating chat must show push banner');
        assert.ok(env.audioEvents.length > 0, 'Participating chat must play chime');

        // Case C: assigned -> fires notification
        pushBanner.classList.remove('visible');
        env.audioEvents.length = 0;
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_ASSIGN/mensajes/m4', {
            id: 'm4', de: 'asesor:jared', deNombre: 'Luis Jared', texto: 'Asignado a Gerencia', ts: Date.now(), hora: '11:03'
        });
        assert.equal(pushBanner.classList.contains('visible'), true, 'Assigned unit chat must show push banner');
        assert.ok(env.audioEvents.length > 0, 'Assigned unit chat must play chime');

        // Read-only unit sheet inspection
        fbMock.resetWrites();
        env.window.MKPI.abrirChatUnidad({ unidadKey: 'U_12345', folio: '12345', cliente: 'Juan Pérez', vehiculo: 'TUCSON', placas: 'YXX-123-A' });
        const sheet = env.document.getElementById('chatSheetBackdrop');
        assert.equal(sheet.classList.contains('oculto'), false);
        assert.match(sheet.textContent, /Daniel · Técnico/);
        assert.match(sheet.textContent, /En Diagnóstico/);
        assert.match(sheet.textContent, /Revisando ruido en suspensión delantera/);

        // No compose/send controls active for Gerente
        const form = env.document.getElementById('formChatUnidad');
        const sendBtn = env.document.getElementById('btnEnviarChatUnidad');
        if (form) {
            form.dispatchEvent(new env.window.Event('submit'));
        }
        if (sendBtn && !sendBtn.disabled) {
            sendBtn.click();
        }
        const nonReceiptWrites = fbMock.writes.filter(w => {
            if (!w.payload || typeof w.payload !== 'object') return true;
            return Object.keys(w.payload).some(k => !k.includes('/leidoPor/admin:main'));
        });
        assert.deepEqual(nonReceiptWrites, [], 'Gerente móvil must perform zero comment or holder writes');

        // mensajes_lepa: esGrupoUnidad for unrelated unit does NOT increment navAlertBadge, whereas rechazo_prepiking DOES
        fbMock.seedRtdb(PYTHON_DB_URL, 'mensajes_lepa', {
            g1: { id: 'g1', para: 'admin:main', de: 'taller:daniel', estado: 'pendiente', esGrupoUnidad: true, unidadKey: 'U_12345', texto: 'Grupo ajeno', ts: Date.now() },
            r1: { id: 'r1', para: 'admin:main', de: 'refacciones:area', estado: 'pendiente', tipoAlerta: 'rechazo_prepiking', esGrupoUnidad: false, texto: 'Rechazo filtro', ts: Date.now() }
        });
        assert.equal(env.document.getElementById('navAlertBadge').textContent, '1');
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 3. ASESOR (movil-asesor/app.js) — SITUATION DISPLAY + HOLDER/STATUS + COMMENT
// ============================================================================
test('R2 Asesor (movil-asesor/app.js): displays unit situation, updates holder/status & comments via field-level multi-path writes, and omits admin:main auto-participation', async () => {
    const fbMock = createFirebaseMock();
    const today = new Date();
    const fechaHoy = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1', {
        Fecha: fechaHoy,
        Hora: '09:00',
        Cliente: 'Juan Pérez',
        Vehiculo: 'TUCSON',
        Placas: 'YXX-123-A',
        Folio: '12345',
        Asesor: 'LUIS JARED',
        Servicio: 'Mantenimiento 20k',
        tecnico: 'Daniel'
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', sampleConversacion());

    const env = createBrowserEnv({ htmlPath: 'movil-asesor/index.html', firebaseMock: fbMock });
    env.localStorage.setItem('asesor_hyundai_movil_session_v1', 'jared');

    try {
        runScript('movil-asesor/catalogo_servicios.js', env);
        runScript('movil-asesor/app.js', env);
        env.fireDOMContentLoaded();

        // Open citation detail from list
        const citaRow = env.document.querySelector('#citasLista [data-cita-idx]');
        assert.ok(citaRow, 'Cita row must render');
        citaRow.click();

        const detailBody = env.document.getElementById('detailBody');
        assert.match(detailBody.textContent, /Daniel · Técnico/);
        assert.match(detailBody.textContent, /En Diagnóstico/);
        assert.match(detailBody.textContent, /Revisando ruido en suspensión delantera/);

        const openThreadBtn = detailBody.querySelector('#btnCitaAbrirHilo, [data-abrir-hilo-unidad]') ||
            detailBody.querySelectorAll('button').find(b => /estado e hilo/i.test(b.textContent));
        assert.ok(openThreadBtn, 'abrirDetalleCita must expose Estado e Hilo de Unidad button');
        openThreadBtn.click();

        const chatBackdrop = env.document.getElementById('chatSheetBackdrop');
        assert.equal(chatBackdrop.classList.contains('oculto'), false);
        assert.match(chatBackdrop.textContent, /Daniel · Técnico/);
        assert.match(chatBackdrop.textContent, /En Diagnóstico/);

        // Asesor updates holder & status
        fbMock.resetWrites();
        const holderSel = env.document.getElementById('chatResponsableSel') || chatBackdrop.querySelector('select[data-role="responsable"], #chatHolderSelect');
        assert.ok(holderSel, 'Asesor unit thread must render holder selector');
        holderSel.value = 'asesor:jared';

        const estadoSel = env.document.getElementById('chatEstadoSel') || chatBackdrop.querySelector('select[data-role="estado"]');
        const estadoInput = env.document.getElementById('chatEstadoInput');
        if (estadoSel) estadoSel.value = 'Listo para Entrega';
        if (estadoInput) estadoInput.value = 'Listo para Entrega';
        const chipEstado = chatBackdrop.querySelector('[data-estado-chip="Listo para Entrega"]');
        if (chipEstado) chipEstado.click();

        const reporteInp = env.document.getElementById('chatReporteInput') || chatBackdrop.querySelector('input[data-role="reporte"], textarea[data-role="reporte"]');
        if (reporteInp) reporteInp.value = 'Unidad lavada y lista para entrega';

        const updateBtn = env.document.getElementById('btnActualizarEstadoUnidad') ||
            chatBackdrop.querySelectorAll('button').find(b => /actualizar estado/i.test(b.textContent));
        assert.ok(updateBtn, 'Asesor unit thread must render Actualizar estado button');
        updateBtn.click();
        await Promise.resolve();

        const metaAfterUpdate = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(metaAfterUpdate.responsableActualId, 'asesor:jared');
        assert.equal(metaAfterUpdate.estadoActual, 'Listo para Entrega');
        assert.equal(metaAfterUpdate.ultimoReporte, 'Unidad lavada y lista para entrega');
        assertFieldLevelMetaWrites(fbMock.writes, 'U_12345');

        // Asesor posts comment without auto-adding admin:main and without FX
        fbMock.resetWrites();
        const chatInp = env.document.getElementById('chatInput');
        chatInp.value = 'Cliente viene en camino a recoger';
        env.document.getElementById('chatForm').dispatchEvent(new env.window.Event('submit'));
        await Promise.resolve();

        const msgs = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/mensajes');
        const posted = Object.values(msgs).find(m => m.texto === 'Cliente viene en camino a recoger');
        assert.ok(posted, 'Asesor comment must be written to mensajes');
        assert.equal(posted.tipoFx, undefined, 'No tipoFx allowed');
        assert.equal(posted.fxId, undefined, 'No fxId allowed');
        assertNoMetaHolderClobberByComment(fbMock.writes, 'U_12345');

        const metaAfterComment = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(metaAfterComment.participantes.includes('admin:main'), false, 'admin:main must not be auto-added to participantes');
        assert.equal(metaAfterComment.responsableActualId, 'asesor:jared', 'Comment must preserve responsableActualId');
        assert.equal(metaAfterComment.estadoActual, 'Listo para Entrega', 'Comment must preserve estadoActual');
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 4. TÉCNICO vs JEFE DE TALLER (progreso_trabajo/mensajeria_lepa.js & script.js)
// ============================================================================
test('R2 Técnico vs Jefe de Taller (progreso_trabajo/mensajeria_lepa.js): Técnico edits holder/status & comments; Jefe comments only (blocked from holder/status)', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', sampleConversacion());

    const env = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const db = fbMock.getDb(PYTHON_DB_URL);

    try {
        const mod = loadEsModule('progreso_trabajo/mensajeria_lepa.js', env, { firebaseDb: db });

        // Role guard checks
        assert.equal(mod.puedeEditarEstadoUnidad('tecnico', 'taller:daniel'), true);
        assert.equal(mod.puedeEditarEstadoUnidad('asesor', 'asesor:jared'), true);
        assert.equal(mod.puedeEditarEstadoUnidad('jefe', 'taller:jefe'), false);
        assert.equal(mod.puedeEditarEstadoUnidad('admin', 'admin:main'), false);
        assert.equal(mod.puedeComentarHilo('jefe', 'taller:jefe'), true);
        assert.equal(mod.puedeComentarHilo('admin', 'admin:main'), false);

        // --- A. TÉCNICO ---
        mod.iniciarMensajeriaLepa({
            db,
            userRole: 'daniel',
            userName: 'Daniel',
            esJefeTaller: false,
            onToast: () => {}
        });

        mod.abrirModalMensajeLepa({
            Folio: '12345',
            Cliente: 'Juan Pérez',
            Vehiculo: 'TUCSON',
            Placas: 'YXX-123-A',
            Asesor: 'JARED'
        });

        const modal = env.document.getElementById('modalLepaEnviar');
        assert.ok(modal.classList.contains('abierto'));
        assert.match(modal.textContent, /Daniel · Técnico/);
        assert.match(modal.textContent, /En Diagnóstico/);
        assert.match(modal.textContent, /Revisando ruido en suspensión delantera/);

        // Técnico updates holder/status via UI
        fbMock.resetWrites();
        const tecHolderSel = modal.querySelector('#lepaEstadoResponsable, #lepaEnvResponsableSel, select[data-role="responsable"]');
        const tecEstadoSel = modal.querySelector('#lepaEstadoSelect, #lepaEnvEstadoSel, select[data-role="estado"]');
        const tecReporteInp = modal.querySelector('#lepaEstadoReporte, #lepaEnvReporteInput, input[data-role="reporte"], textarea[data-role="reporte"]');
        const tecUpdateBtn = modal.querySelector('#btnGuardarEstadoUnidad, #btnLepaActualizarEstado') ||
            modal.querySelectorAll('button').find(b => /actualizar/i.test(b.textContent));

        assert.ok(tecHolderSel, 'Técnico must see holder selector');
        assert.ok(tecUpdateBtn, 'Técnico must see Actualizar estado button');

        tecHolderSel.value = 'refacciones:area';
        if (tecEstadoSel) tecEstadoSel.value = 'Esperando Refacción';
        if (tecReporteInp) tecReporteInp.value = 'Se solicita kit de balero delantero';
        tecUpdateBtn.click();
        await flush();

        const metaTec = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(metaTec.responsableActualId, 'refacciones:area');
        assert.equal(metaTec.estadoActual, 'Esperando Refacción');
        assert.equal(metaTec.ultimoReporte, 'Se solicita kit de balero delantero');
        assertFieldLevelMetaWrites(fbMock.writes, 'U_12345');

        // Técnico posts comment (no admin:main auto-added)
        fbMock.resetWrites();
        const envTxt = env.document.getElementById('lepaEnvTexto');
        envTxt.value = 'Favor de revisar existencia';
        env.document.getElementById('formLepaEnviar').dispatchEvent(new env.window.Event('submit'));
        await flush();

        const metaAfterTecMsg = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(metaAfterTecMsg.participantes.includes('admin:main'), false, 'admin:main must not be auto-added');
        assertNoMetaHolderClobberByComment(fbMock.writes, 'U_12345');

        mod.detenerMensajeriaLepa();

        // --- B. JEFE DE TALLER ---
        mod.iniciarMensajeriaLepa({
            db,
            userRole: 'jefe',
            userName: 'Jefe de Taller',
            esJefeTaller: true,
            onToast: () => {}
        });

        mod.abrirModalMensajeLepa({
            Folio: '12345',
            Cliente: 'Juan Pérez',
            Vehiculo: 'TUCSON',
            Placas: 'YXX-123-A',
            Asesor: 'JARED'
        });

        const modalJefe = env.document.getElementById('modalLepaEnviar');
        assert.match(modalJefe.textContent, /Refacciones/i);
        assert.match(modalJefe.textContent, /Esperando Refacción/);
        assert.match(modalJefe.textContent, /Se solicita kit de balero delantero/);

        // Jefe must NOT see editable holder/status controls
        assert.equal(modalJefe.querySelector('#lepaEstadoResponsable, #lepaEnvResponsableSel, select[data-role="responsable"]'), null, 'Jefe must not see holder selector');
        assert.equal(modalJefe.querySelector('#btnGuardarEstadoUnidad, #btnLepaActualizarEstado'), null, 'Jefe must not see update state button');

        // Jefe CAN comment in the thread without clobbering holder/status
        fbMock.resetWrites();
        env.document.getElementById('lepaEnvTexto').value = 'Doy seguimiento con refacciones';
        env.document.getElementById('formLepaEnviar').dispatchEvent(new env.window.Event('submit'));
        await flush();

        const msgsJefe = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/mensajes');
        assert.ok(Object.values(msgsJefe).some(m => m.texto === 'Doy seguimiento con refacciones'), 'Jefe comment must be saved');
        assertNoMetaHolderClobberByComment(fbMock.writes, 'U_12345');

        const metaJefeAfter = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(metaJefeAfter.responsableActualId, 'refacciones:area');
        assert.equal(metaJefeAfter.estadoActual, 'Esperando Refacción');
    } finally {
        env.cleanup();
    }
});

test('R2 progreso_trabajo/script.js: Technician actions update conversaciones_unidad possession/status while Jefe de Taller actions never mutate possession', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1', {
        Folio: '12345',
        Cliente: 'Juan Pérez',
        Vehiculo: 'TUCSON',
        Placas: 'YXX-123-A',
        Asesor: 'JARED',
        Servicio: 'Mantenimiento',
        asistio: 'Sí',
        tecnico: 'daniel',
        categoria: 'Mantenimiento',
        estado_taller: 'asignado'
    });
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', sampleConversacion({
        meta: {
            responsableActualId: 'taller:jefe',
            responsableActualNombre: 'Jefe de Taller',
            responsableActualRol: 'jefe',
            estadoActual: 'En Espera de Bahía',
            ultimoReporte: 'Asignado a Daniel'
        }
    }));

    const env = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const db = fbMock.getDb(PYTHON_DB_URL);
    env.sessionStorage.setItem('hyundai_taller_sesion_v1', JSON.stringify({ userRole: 'daniel', isSuperAdmin: false }));

    try {
        loadEsModule('progreso_trabajo/script.js', env, {
            firebaseDb: db,
            extraStubs: {
                './lepa_taller.js': { iniciarLepaTaller: () => {}, actualizarLepaTaller: () => {}, destruirLepaTaller: () => {} },
                './juegos_lepa.js': { iniciarModuloJuegos: () => {}, detenerJuego: () => {}, destruirModuloJuegos: () => {} }
            }
        });

        const confirmBtn = env.document.querySelector('[data-action="confirmar"][data-key="c1"]');
        assert.ok(confirmBtn, 'Technician confirmar button must render');
        fbMock.resetWrites();
        confirmBtn.click();
        await flush();

        const metaConfirmed = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
        assert.equal(metaConfirmed.responsableActualId, 'taller:daniel');
        assert.equal(metaConfirmed.estadoActual, 'Trabajando en Bahía');
        assertFieldLevelMetaWrites(fbMock.writes, 'U_12345');

        // Now switch to Jefe de Taller and trigger reanudar/pausar -> must NOT touch conversaciones_unidad holder/state
        env.sessionStorage.setItem('hyundai_taller_sesion_v1', JSON.stringify({ userRole: 'jefe', isSuperAdmin: false }));
        const envJefe = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
        envJefe.sessionStorage.setItem('hyundai_taller_sesion_v1', JSON.stringify({ userRole: 'jefe', isSuperAdmin: false }));
        try {
            fbMock.seedRtdb(PYTHON_DB_URL, 'citas_diarias/c1/estado_taller', 'pausado');
            loadEsModule('progreso_trabajo/script.js', envJefe, {
                firebaseDb: db,
                extraStubs: {
                    './lepa_taller.js': { iniciarLepaTaller: () => {}, actualizarLepaTaller: () => {}, destruirLepaTaller: () => {} },
                    './juegos_lepa.js': { iniciarModuloJuegos: () => {}, detenerJuego: () => {}, destruirModuloJuegos: () => {} }
                }
            });
            fbMock.resetWrites();
            const reanudarBtn = envJefe.document.querySelector('[data-action="reanudar"][data-key="c1"]');
            assert.ok(reanudarBtn, 'reanudar button must render');
            reanudarBtn.click();
            await flush();
            const convWritesByJefe = fbMock.writes.filter(w =>
                JSON.stringify(w).includes('conversaciones_unidad')
            );
            assert.deepEqual(convWritesByJefe, [], 'Jefe de Taller workshop actions must not mutate conversaciones_unidad possession/state');
        } finally {
            envJefe.cleanup();
        }
    } finally {
        env.cleanup();
    }
});

// ============================================================================
// 5. PREPIKING & CRM MULTI-ÁREA (prepiking/js/lepa/mensajeria_taller.js & CRM)
// ============================================================================
test('R2 Prepiking (mensajeria_taller.js): admin:main is strictly read-only and esGrupoUnidad is filtered', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', sampleConversacion());

    const env = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
    const db = fbMock.getDb(PYTHON_DB_URL);

    try {
        const mod = loadEsModule('prepiking/js/lepa/mensajeria_taller.js', env, { firebaseDb: db });
        let badgeCount = -1;
        mod.iniciarMensajeriaArea({
            db,
            canalId: 'admin:main',
            nombreVisible: 'Administrador KPI',
            rol: 'admin',
            flotante: true,
            onBadgeChange: (n) => { badgeCount = n; }
        });

        // Unrelated esGrupoUnidad alert directed to admin:main must NOT raise badge or open float
        fbMock.seedRtdb(PYTHON_DB_URL, 'mensajes_lepa/m_grp', {
            id: 'm_grp', para: 'admin:main', de: 'taller:daniel', estado: 'pendiente',
            esGrupoUnidad: true, unidadKey: 'U_12345', texto: 'Mensaje unidad sin participar', ts: Date.now()
        });
        assert.equal(badgeCount, 0, 'esGrupoUnidad for non-participating unit must not increment badge for admin:main');

        // Non-group rechazo_prepiking alert DOES raise badge for admin:main
        fbMock.seedRtdb(PYTHON_DB_URL, 'mensajes_lepa/m_ref', {
            id: 'm_ref', para: 'admin:main', de: 'refacciones:area', estado: 'pendiente',
            esGrupoUnidad: false, tipoAlerta: 'rechazo_prepiking', texto: 'Sin stock en filtro', ts: Date.now()
        });
        assert.equal(badgeCount, 1, 'Non-group operational alert must notify admin:main');

        // Opening send modal as admin:main must remain read-only (0 writes)
        fbMock.resetWrites();
        mod.abrirModalMensajeAsesor({ Folio: '12345', Cliente: 'Juan Pérez', Vehiculo: 'TUCSON', Placas: 'YXX-123-A' });
        const envModal = env.document.getElementById('modalLepaAsesorEnviar');
        const envBtn = env.document.getElementById('lpSubmitEnv');
        const envForm = env.document.getElementById('lpFormEnviar');
        assert.equal(envModal?.classList.contains('abierto'), false, 'admin:main must not open compose modal');
        if (envBtn && !envBtn.disabled && envForm) {
            env.document.getElementById('lpEnvTexto').value = 'Intento escribir como gerente';
            envForm.dispatchEvent(new env.window.Event('submit'));
            await flush();
        }
        assert.deepEqual(fbMock.writes, [], 'Gerente admin:main in prepiking must perform 0 message writes');
    } finally {
        env.cleanup();
    }
});

test('R2 Prepiking & CRM area role (refacciones:area): comments allowed without holder/status editing', async () => {
    for (const modPath of ['prepiking/js/lepa/mensajeria_taller.js', 'prepiking/CRM/js/lepa/mensajeria_taller.js']) {
        const fbMock = createFirebaseMock();
        fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345', sampleConversacion());

        const env = createBrowserEnv({ htmlPath: 'progreso_trabajo/index.html', firebaseMock: fbMock });
        const db = fbMock.getDb(PYTHON_DB_URL);

        try {
            const mod = loadEsModule(modPath, env, { firebaseDb: db });
            mod.iniciarMensajeriaArea({
                db,
                canalId: 'refacciones:area',
                nombreVisible: 'Refacciones',
                rol: 'refacciones',
                flotante: true
            });

            mod.abrirModalMensajeAsesor({
                Folio: '12345',
                Cliente: 'Juan Pérez',
                Vehiculo: 'TUCSON',
                Placas: 'YXX-123-A',
                Asesor: 'JARED'
            });

            const modal = env.document.getElementById('modalLepaAsesorEnviar');
            assert.ok(modal.classList.contains('abierto'), `${modPath} must open modal for refacciones:area`);
            assert.match(env.document.getElementById('lpEnvSituacion').textContent, /Daniel · Técnico/);

            // Area role (not asesor/tecnico) must NOT have editable holder/status controls
            const ctrlWrap = env.document.getElementById('lpEnvEstadoControls');
            assert.ok(
                ctrlWrap.classList.contains('oculto') || !ctrlWrap.querySelector('#lpEnvEstadoResp, #lpBtnActualizarEstadoUnidad'),
                `${modPath}: area role refacciones must not edit car holder/status`
            );

            // Area role CAN comment in the unit thread via field-level meta summary paths
            fbMock.resetWrites();
            env.document.getElementById('lpEnvDestino').value = 'equipo:unidad';
            env.document.getElementById('lpEnvTexto').value = 'Pieza disponible en almacén';
            env.document.getElementById('lpFormEnviar').dispatchEvent(new env.window.Event('submit'));
            await flush();

            const msgs = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/mensajes');
            assert.ok(
                Object.values(msgs || {}).some(m => m.texto === 'Pieza disponible en almacén'),
                `${modPath}: refacciones:area comment must be persisted`
            );
            assertNoMetaHolderClobberByComment(fbMock.writes, 'U_12345');

            const metaAfter = fbMock.getRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_12345/meta');
            assert.equal(metaAfter.participantes.includes('admin:main'), false, `${modPath}: admin:main must not be auto-added`);
            assert.equal(metaAfter.responsableActualId, 'taller:daniel');
            assert.equal(metaAfter.estadoActual, 'En Diagnóstico');
        } finally {
            env.cleanup();
        }
    }
});
