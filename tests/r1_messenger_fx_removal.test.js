'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    REPO_ROOT,
    createFirebaseMock,
    createBrowserEnv,
    runScript
} = require('./helpers/env_mock');

const EXTENSIONS = new Set(['.html', '.js', '.css']);
const EXCLUDED_DIRS = new Set(['.git', 'node_modules', 'tests']);
const PRESERVED_TRIVIA_FILES = new Set([
    'cotizador-refacciones/js/modules/lepaContenido.js',
    'prepiking/js/lepa/lepa-contenido.js'
]);

function walkFiles(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            if (!EXCLUDED_DIRS.has(entry.name)) {
                walkFiles(path.join(dir, entry.name), out);
            }
        } else if (EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
            out.push(path.join(dir, entry.name));
        }
    }
    return out;
}

test('R1: JS/lepa_messenger_fx.js is deleted', () => {
    const fxPath = path.join(REPO_ROOT, 'JS', 'lepa_messenger_fx.js');
    assert.equal(fs.existsSync(fxPath), false, 'JS/lepa_messenger_fx.js must not exist');
});

test('R1: zero active references to LepaMessengerFX, FX toolbars, or Messenger zumbido/guino/sticker across HTML/JS/CSS', () => {
    const files = walkFiles(REPO_ROOT);
    const forbiddenIdentifierPatterns = [
        /lepa_messenger_fx/i,
        /LepaMessengerFX/,
        /mountFxToolbar/,
        /renderMessageFxHtml/,
        /triggerIncomingFx/,
        /\bplayNudge\b/,
        /\bplayWink\b/,
        /zumbido_messenger/,
        /\blfx-[a-z0-9_-]+/,
        /lepaChatFxToolbarAdmin/,
        /chatFxToolbarMovil/,
        /chatFxToolbar/,
        /lpEnvFxToolbar/,
        /lepaEnvFxToolbarTaller/,
        /ensureLepaFxLoaded/,
        /fxDisparadosIds/,
        /fxToolbarCtrl/
    ];

    const messengerCopyPatterns = [
        /\bzumbidos?\b/i,
        /\bguiñ(o|os)\b/i,
        /\bguino\b/i,
        /\bstickers?\b/i
    ];

    const violations = [];

    for (const abs of files) {
        const rel = path.relative(REPO_ROOT, abs).replace(/\\/g, '/');
        const content = fs.readFileSync(abs, 'utf8');
        const lines = content.split(/\r?\n/);

        lines.forEach((line, idx) => {
            for (const re of forbiddenIdentifierPatterns) {
                if (re.test(line)) {
                    violations.push(`${rel}:${idx + 1} matches ${re}`);
                }
            }
            if (!PRESERVED_TRIVIA_FILES.has(rel)) {
                for (const re of messengerCopyPatterns) {
                    if (re.test(line)) {
                        violations.push(`${rel}:${idx + 1} contains Messenger FX term ${re}`);
                    }
                }
            }
        });
    }

    assert.deepEqual(
        violations,
        [],
        `Found leftover Messenger FX references:\n${violations.join('\n')}`
    );
});

test('R1: unrelated automotive wheel-bearing zumbido trivia is preserved intact', () => {
    for (const rel of PRESERVED_TRIVIA_FILES) {
        const abs = path.join(REPO_ROOT, rel);
        assert.equal(fs.existsSync(abs), true, `${rel} must remain in repo`);
        const content = fs.readFileSync(abs, 'utf8');
        assert.match(content, /zumbido/i, `${rel} must keep automotive bearing trivia`);
    }
});

test('R1: Service Workers omit lepa_messenger_fx.js and bump cache version', () => {
    const movilSw = fs.readFileSync(path.join(REPO_ROOT, 'movil/sw.js'), 'utf8');
    assert.equal(/lepa_messenger_fx/i.test(movilSw), false, 'movil/sw.js must not cache lepa_messenger_fx.js');
    assert.equal(/kpi-hyundai-movil-v9['"]/.test(movilSw), false, 'movil/sw.js CACHE_NAME must be bumped past v9');

    const asesorSw = fs.readFileSync(path.join(REPO_ROOT, 'movil-asesor/sw.js'), 'utf8');
    assert.equal(/lepa_messenger_fx/i.test(asesorSw), false, 'movil-asesor/sw.js must not cache lepa_messenger_fx.js');
    assert.equal(/asesor-hyundai-movil-v5['"]/.test(asesorSw), false, 'movil-asesor/sw.js CACHE_NAME must be bumped past v5');
});

test('R1: legacy DB messages with tipoFx render safely as plain text without LepaMessengerFX', () => {
    const fbMock = createFirebaseMock();
    const PYTHON_DB_URL = 'https://tablero-pruebas-default-rtdb.firebaseio.com';
    fbMock.seedRtdb(PYTHON_DB_URL, 'conversaciones_unidad/U_LEGACY', {
        meta: {
            unidadKey: 'U_LEGACY',
            folio: '999',
            cliente: 'Cliente Legacy',
            vehiculo: 'CRETA',
            placas: 'LEG-999',
            participantes: ['asesor:jared', 'taller:daniel']
        },
        mensajes: {
            m1: {
                id: 'm1',
                de: 'taller:daniel',
                deNombre: 'Daniel · Técnico',
                texto: 'Mensaje histórico con FX',
                tipoFx: 'zumbido',
                fxId: 'zumbido',
                hora: '09:00',
                ts: 1700000000000
            }
        }
    });

    const env = createBrowserEnv({ htmlPath: 'erick-kpi_hyundai/index.html', firebaseMock: fbMock });
    env.window.appPython = fbMock.firebase.initializeApp({ databaseURL: PYTHON_DB_URL });
    try {
        runScript('JS/lepa_admin.js', env);
        env.fireDOMContentLoaded();
        env.window.abrirChatUnidadAdmin({ unidadKey: 'U_LEGACY', folio: '999', cliente: 'Cliente Legacy', vehiculoCorto: 'CRETA', placas: 'LEG-999' });
        const hilo = env.document.getElementById('lepaChatHilo');
        assert.ok(hilo);
        assert.match(hilo.textContent, /Mensaje histórico con FX/);
    } finally {
        env.cleanup();
    }
});
