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
const flush = () => new Promise(r => setTimeout(r, 10));

const plain = (v) => JSON.parse(JSON.stringify(v));

function loadSharedModules(fbMock = createFirebaseMock()) {
    const env = createBrowserEnv({ firebaseMock: fbMock });
    const tasksMod = loadEsModule('JS/shared/team_tasks.js', env);
    const gaeseonMod = loadEsModule('JS/shared/idea_gaeseon.js', env);
    return { env, fbMock, tasksMod, gaeseonMod };
}

test('R6 team_tasks: supervisor-only creation, ayudantes progress, leader completion check, traffic light & non-double-counting summary', () => {
    const { env, tasksMod } = loadSharedModules();
    try {
        // 1. Supervisor-only creation
        for (const nonSup of ['taller:jefe', 'taller:daniel', 'asesor:jared', 'refacciones:area', 'citas:control', 'garantias:area']) {
            assert.throws(() => {
                tasksMod.buildNewTaskPayload({
                    titulo: 'Tarea no autorizada',
                    liderId: 'taller:daniel',
                    fechaCompromiso: '2026-12-30',
                    actorRole: nonSup
                });
            }, /Solo Gerencia/i, `Non-supervisor ${nonSup} must be blocked`);
        }

        const created = tasksMod.buildNewTaskPayload({
            titulo: 'Auditoría de bahías',
            objetivo: 'Ordenar herramienta y bahías',
            prioridad: 'Urgente',
            fechaCompromiso: '2026-12-29',
            liderId: 'taller:jefe',
            ayudantes: [
                { id: 'taller:daniel', parteAsignada: 'Bahía 1' },
                { id: 'taller:jorge', parteAsignada: 'Bahía 2' },
                { id: 'taller:jefe', parteAsignada: 'Duplicado como líder debe filtrarse' }
            ],
            actorRole: 'admin:main'
        });
        assert.equal(created.estado, 'pendiente');
        assert.equal(created.prioridad, 'Urgente');
        assert.equal(created.ayudantes.length, 2, 'Leader must not be duplicated into ayudantes');
        assert.equal(created.ayudantes[0].listo, false);

        // 2. Ayudantes "Mi parte lista" + Leader completion check
        let task = { id: 't1', ...created };
        assert.equal(tasksMod.canLeaderMarkComplete(task).allowed, false, 'Cannot close silently while ayudantes pending');
        assert.equal(
            tasksMod.canLeaderMarkComplete(task, { confirmOverride: true, notaLiderCierre: '' }).allowed,
            false,
            'Override without closure note must be rejected'
        );
        assert.equal(
            tasksMod.canLeaderMarkComplete(task, { confirmOverride: true, notaLiderCierre: 'Ayudante incapacitado' }).overrideSinAyudantes,
            true
        );

        task.ayudantes = tasksMod.applyAyudanteProgress(task, 'taller:daniel', { listo: true, notaAvance: 'Bahía 1 lista' });
        assert.equal(tasksMod.getAyudantesProgress(task).todosListos, false);
        task.ayudantes = tasksMod.applyAyudanteProgress(task, 'taller:jorge', { listo: true, notaAvance: 'Bahía 2 lista' });
        assert.equal(tasksMod.getAyudantesProgress(task).todosListos, true);
        assert.equal(tasksMod.canLeaderMarkComplete(task).allowed, true);
        assert.equal(tasksMod.canLeaderMarkComplete(task).requiresOverride, false);

        // 3. Traffic light classification (vencida, para_hoy, proxima, por_revisar, aprobada)
        const today = '2026-12-29';
        assert.equal(tasksMod.clasificarSemaforoTarea({ fechaCompromiso: '2026-12-28', estado: 'pendiente' }, today), 'vencida');
        assert.equal(tasksMod.clasificarSemaforoTarea({ fechaCompromiso: '2026-12-29', estado: 'pendiente' }, today), 'para_hoy');
        assert.equal(tasksMod.clasificarSemaforoTarea({ fechaCompromiso: '2026-12-31', estado: 'pendiente' }, today), 'proxima');
        assert.equal(tasksMod.clasificarSemaforoTarea({ fechaCompromiso: '2026-12-20', estado: 'lista_para_revisar' }, today), 'por_revisar');
        assert.equal(tasksMod.clasificarSemaforoTarea({ fechaCompromiso: '2026-12-20', estado: 'aprobada' }, today), 'aprobada');

        // 4. Non-double-counting in buildGerenciaTasksSummary
        const tasksMap = {
            tShared: {
                id: 'tShared',
                titulo: 'Inventario express',
                fechaCompromiso: '2026-12-29',
                estado: 'pendiente',
                liderId: 'refacciones:area',
                liderNombre: 'Almacén / Refacciones',
                ayudantes: [
                    { id: 'taller:daniel', nombre: 'Daniel · Técnico', listo: false },
                    { id: 'asesor:jared', nombre: 'Luis Jared · Asesor', listo: true }
                ]
            },
            tOverdue: {
                id: 'tOverdue',
                titulo: 'Seguimiento garantía',
                fechaCompromiso: '2026-12-27',
                estado: 'devuelta',
                liderId: 'garantias:area',
                liderNombre: 'Garantías',
                ayudantes: []
            },
            tReview: {
                id: 'tReview',
                titulo: 'Revisar citas semana',
                fechaCompromiso: '2026-12-30',
                estado: 'lista_para_revisar',
                liderId: 'citas:control',
                liderNombre: 'Control de Citas',
                ayudantes: []
            },
            tClosed: {
                id: 'tClosed',
                titulo: 'Cerrada',
                fechaCompromiso: '2026-12-26',
                estado: 'aprobada',
                liderId: 'taller:daniel',
                ayudantes: []
            }
        };

        const summary = tasksMod.buildGerenciaTasksSummary(tasksMap, today);
        assert.deepEqual(plain(summary.totales), {
            total: 3,
            vencidas: 1,
            paraHoy: 1,
            proximas: 0,
            porRevisar: 1,
            aprobadas: 1
        }, 'Agency totals must count each task exactly once');

        const refCard = summary.porPersona.find(p => p.id === 'refacciones:area');
        assert.equal(refCard.total, 1);
        assert.equal(refCard.paraHoy, 1);
        assert.equal(refCard.tareas[0].rolEnTarea, 'Líder');

        const danielCard = summary.porPersona.find(p => p.id === 'taller:daniel');
        assert.equal(danielCard.total, 0, 'Shared task must NOT inflate ayudante open total');
        assert.equal(danielCard.comoAyudante, 1);
        const sharedOnDaniel = danielCard.tareas.find(t => t.id === 'tShared');
        assert.equal(sharedOnDaniel.esAyudante, true);
        assert.equal(sharedOnDaniel.rolEnTarea, 'Ayudante');
    } finally {
        env.cleanup();
    }
});

test('R6 mountTeamTasksPanel UI flow: Ayudante marks ready -> Líder sends to review -> Supervisor returns/approves', async () => {
    const fbMock = createFirebaseMock();
    fbMock.seedRtdb(PYTHON_DB_URL, 'equipo_tareas/t100', {
        id: 't100',
        titulo: 'Limpieza bahía 3',
        objetivo: 'Dejar lista bahía 3',
        prioridad: 'Normal',
        fechaCompromiso: '2026-12-29',
        liderId: 'taller:jefe',
        liderNombre: 'Encargado de Taller',
        ayudantes: [
            { id: 'taller:daniel', nombre: 'Daniel · Técnico', parteAsignada: 'Piso', listo: false, notaAvance: '' }
        ],
        estado: 'pendiente',
        creadoTs: 1000
    });

    const { env, tasksMod } = loadSharedModules(fbMock);
    const db = fbMock.getDb(PYTHON_DB_URL);

    // Ayudante panel
    const cAy = env.document.createElement('div');
    env.document.body.appendChild(cAy);
    const pAy = tasksMod.mountTeamTasksPanel(cAy, { db, rolId: 'taller:daniel', isSupervisor: false });
    await flush();

    assert.equal(cAy.querySelector('[data-tt-action="toggle-create"]'), null, 'Non-supervisor cannot create tasks');
    assert.match(cAy.textContent, /Ayudante/);
    cAy.querySelector('[data-ay-nota="t100"]').value = 'Piso lavado';
    cAy.querySelector('[data-action="ayudante-listo"][data-id="t100"]').click();
    await flush();

    const afterAy = fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t100');
    assert.equal(afterAy.ayudantes[0].listo, true);
    assert.equal(afterAy.ayudantes[0].notaAvance, 'Piso lavado');

    // Líder panel
    const cLid = env.document.createElement('div');
    env.document.body.appendChild(cLid);
    const pLid = tasksMod.mountTeamTasksPanel(cLid, { db, rolId: 'taller:jefe', isSupervisor: false });
    await flush();

    cLid.querySelector('[data-lider-nota="t100"]').value = 'Verificado al 100%';
    cLid.querySelector('[data-action="lider-terminar"][data-id="t100"]').click();
    await flush();

    assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t100/estado'), 'lista_para_revisar');

    // Supervisor panel: return requires observation, then approve
    const cSup = env.document.createElement('div');
    env.document.body.appendChild(cSup);
    const pSup = tasksMod.mountTeamTasksPanel(cSup, { db, rolId: 'admin:main', isSupervisor: true });
    await flush();

    assert.ok(cSup.querySelector('[data-tt-action="toggle-create"]'), 'Supervisor must see + Nueva Tarea');
    cSup.querySelector('[data-action="sup-regresar"][data-id="t100"]').click();
    await flush();
    assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t100/estado'), 'lista_para_revisar', 'Return without observation blocked');

    cSup.querySelector('[data-sup-obs="t100"]').value = 'Faltó foto';
    cSup.querySelector('[data-action="sup-regresar"][data-id="t100"]').click();
    await flush();
    assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t100/estado'), 'devuelta');

    // Líder re-submits, Supervisor approves (permanently deletes task node)
    await pLid.refresh();
    cLid.querySelector('[data-action="lider-terminar"][data-id="t100"]').click();
    await flush();
    await pSup.refresh();
    cSup.querySelector('[data-sup-obs="t100"]').value = 'Aprobado OK';
    cSup.querySelector('[data-action="sup-aprobar"][data-id="t100"]').click();
    await flush();

    const deleted = fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/t100');
    assert.equal(deleted, null, 'Approving a task must permanently remove equipo_tareas/{id} from RTDB');

    pAy.destroy();
    pLid.destroy();
    pSup.destroy();
    env.cleanup();
});

test('R7 idea_gaeseon: mandatory author+area, author-only vs Gerencia visibility, 5 statuses, summary & Convert to Team Task', async () => {
    const fbMock = createFirebaseMock();
    const { env, gaeseonMod } = loadSharedModules(fbMock);
    const db = fbMock.getDb(PYTHON_DB_URL);

    try {
        // 1. Reject anonymous / incomplete ideas
        for (const bad of [
            { autorNombre: '', autorArea: 'Taller', problema: 'x', propuesta: 'y' },
            { autorNombre: 'Daniel', autorArea: '', problema: 'x', propuesta: 'y' },
            { autorNombre: 'Daniel', autorArea: 'Taller', problema: '', propuesta: 'y' },
            { autorNombre: 'Daniel', autorArea: 'Taller', problema: 'x', propuesta: '' }
        ]) {
            assert.throws(() => gaeseonMod.buildIdeaPayload(bad, { rolId: 'taller:daniel' }));
        }

        // 2. All 5 statuses supported
        assert.deepEqual(plain(gaeseonMod.IDEA_STATUSES), [
            'Nueva / En revisión',
            'Aprobada para implementar',
            'En implementación',
            'Implementada (validada)',
            'Descartada / Pospuesta'
        ]);

        // 3. Seed ideas across roles & shared station
        const idea1 = { id: 'i1', ...gaeseonMod.buildIdeaPayload({ autorNombre: 'Daniel', autorArea: 'Taller', areaAplica: 'Taller', problema: 'Falta luz', propuesta: 'Instalar lámpara LED', beneficioEsperado: 'Calidad' }, { rolId: 'taller:daniel' }), estado: 'Aprobada para implementar', fechaRevision: '2026-12-29', comentariosRevision: 'Aprobada' };
        const idea2 = { id: 'i2', ...gaeseonMod.buildIdeaPayload({ autorNombre: 'Ana', autorArea: 'Refacciones', areaAplica: 'Refacciones', problema: 'Sin etiqueta', propuesta: 'Etiquetar anaquel A', beneficioEsperado: 'Orden' }, { rolId: 'refacciones:area' }), estado: 'Implementada (validada)', fechaRevision: '2026-12-28', comentariosRevision: 'Validada' };
        const idea3 = { id: 'i3', ...gaeseonMod.buildIdeaPayload({ autorNombre: 'Luis', autorArea: 'Refacciones', areaAplica: 'Refacciones', problema: 'Demora entrega', propuesta: 'Campana de aviso', beneficioEsperado: 'Ahorro de tiempo' }, { rolId: 'refacciones:area' }), estado: 'En implementación' };
        const idea4 = { id: 'i4', ...gaeseonMod.buildIdeaPayload({ autorNombre: 'Jared', autorArea: 'Asesores', areaAplica: 'Citas', problema: 'Doble captura', propuesta: 'Formato único', beneficioEsperado: 'Ahorro de dinero' }, { rolId: 'asesor:jared' }), estado: 'Descartada / Pospuesta' };

        const allIdeas = { i1: idea1, i2: idea2, i3: idea3, i4: idea4 };
        fbMock.seedRtdb(PYTHON_DB_URL, 'ideas_gaeseon', allIdeas);

        // Visibility: Daniel sees only i1
        const danielVisible = gaeseonMod.filterIdeasForRole(allIdeas, { isGerencia: false, rolId: 'taller:daniel' });
        assert.deepEqual(plain(danielVisible.map(i => i.id)), ['i1']);

        // Shared station (refacciones:area) matches stored author identity
        const anaVisible = gaeseonMod.filterIdeasForRole(allIdeas, {
            isGerencia: false,
            rolId: 'refacciones:area',
            authorIdentity: { nombre: 'Ana', area: 'Refacciones' }
        });
        assert.deepEqual(plain(anaVisible.map(i => i.id)), ['i2']);

        // Gerencia sees all 4
        const gerenciaVisible = gaeseonMod.filterIdeasForRole(allIdeas, { isGerencia: true, rolId: 'admin:main' });
        assert.equal(gerenciaVisible.length, 4);

        // Summary counts by area & person + implemented
        const sum = gaeseonMod.buildGaeseonSummary(allIdeas);
        assert.equal(sum.total, 4);
        assert.equal(sum.implementadas, 1);
        assert.equal(sum.aprobadas, 1);
        assert.equal(sum.enImplementacion, 1);
        assert.equal(sum.descartadas, 1);
        const refSummary = sum.porArea.find(a => a.area === 'Refacciones');
        assert.equal(refSummary.total, 2);
        assert.equal(refSummary.implementadas, 1);

        // Convert approved idea to Team Task prefill
        const prefill = gaeseonMod.buildTaskPrefillFromIdea(idea1);
        assert.equal(prefill.origenIdeaId, 'i1');
        assert.equal(prefill.liderId, 'taller:jefe');
        assert.match(prefill.titulo, /Instalar lámpara LED/);
        assert.match(prefill.objetivo, /Daniel \(Taller\)/);

        // UI mount: Gerencia updates status + triggers Convertir en Tarea de Equipo
        const container = env.document.createElement('div');
        env.document.body.appendChild(container);
        let convertedPrefill = null;
        const panel = gaeseonMod.mountIdeaGaeseonPanel(container, {
            db,
            rolId: 'admin:main',
            isGerencia: true,
            onConvertToTask: (p) => { convertedPrefill = p; }
        });
        await flush();

        // Only approved idea i1 should expose convert button
        assert.ok(container.querySelector('[data-ig-convert="i1"]'));
        assert.equal(container.querySelector('[data-ig-convert="i3"]'), null);

        container.querySelector('[data-ig-convert="i1"]').click();
        assert.equal(convertedPrefill.origenIdeaId, 'i1');

        // Change i3 to Implementada (validada) with comment & verify review date saved
        container.querySelector('[data-ig-estado="i3"]').value = 'Implementada (validada)';
        container.querySelector('[data-ig-com="i3"]').value = 'Campana instalada y probada';
        container.querySelector('[data-ig-save="i3"]').click();
        await flush();

        const updatedI3 = fbMock.getRtdb(PYTHON_DB_URL, 'ideas_gaeseon/i3');
        assert.equal(updatedI3.estado, 'Implementada (validada)');
        assert.equal(updatedI3.comentariosRevision, 'Campana instalada y probada');
        assert.match(updatedI3.fechaRevision, /^\d{4}-\d{2}-\d{2}$/);

        await panel.markConverted('i1', 't_from_i1');
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'ideas_gaeseon/i1/tareaConvertidaId'), 't_from_i1');

        panel.destroy();
    } finally {
        env.cleanup();
    }
});

test('R6 & R7 Agency-wide integration: Idea Gaeseon in ALL apps/pages, Mis Tareas in all role apps/pages & Gerencia PC/Mobile counters', async () => {
    const readRel = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

    // 1. Idea Gaeseon integrated in ALL 8 mobile apps + ALL 10 web pages
    const gaeseonTargets = [
        { label: 'movil/', files: ['movil/index.html', 'movil/app.js'], pattern: /mountIdeaGaeseonPanel|mobIdeaGaeseonMount/ },
        { label: 'movil-asesor/', files: ['movil-asesor/index.html', 'movil-asesor/app.js'], pattern: /mountIdeaGaeseonPanel|movilAsesorGaeseonMount/ },
        { label: 'movil-encargado/', files: ['movil-encargado/index.html', 'movil-encargado/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'movil-mecanico/', files: ['movil-mecanico/index.html', 'movil-mecanico/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'movil-refacciones/', files: ['movil-refacciones/index.html', 'movil-refacciones/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'movil-garantias/', files: ['movil-garantias/index.html', 'movil-garantias/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'movil-administrador/', files: ['movil-administrador/index.html', 'movil-administrador/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'movil-siniestros/', files: ['movil-siniestros/index.html', 'movil-siniestros/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'index.html', files: ['index.html'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'erick-kpi_hyundai/index.html', files: ['erick-kpi_hyundai/index.html'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'progreso_trabajo/index.html', files: ['progreso_trabajo/index.html', 'progreso_trabajo/script.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'cotizador-refacciones/index.html', files: ['cotizador-refacciones/index.html', 'cotizador-refacciones/js/main.js', 'cotizador-refacciones/views/idea-gaeseon.html'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'prepiking/PRINCIPAL/citas.html', files: ['prepiking/PRINCIPAL/citas.html'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'prepiking/PRINCIPAL/ordenes.html', files: ['prepiking/PRINCIPAL/ordenes.html'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'prepiking/PRINCIPAL/admin.html', files: ['prepiking/PRINCIPAL/admin.html'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'prepiking/PRINCIPAL/asesor.html', files: ['prepiking/PRINCIPAL/asesor.html', 'prepiking/js/asesor/motor_asesor.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'prepiking/CRM/index.html', files: ['prepiking/CRM/index.html', 'prepiking/CRM/js/app.js'], pattern: /mountIdeaGaeseonPanel/ },
        { label: 'PSFU/index.html', files: ['PSFU/index.html', 'PSFU/app.js'], pattern: /mountIdeaGaeseonPanel/ }
    ];

    for (const t of gaeseonTargets) {
        const combined = t.files.map(readRel).join('\n');
        assert.match(combined, t.pattern, `Idea Gaeseon must be integrated in ${t.label}`);
        assert.match(combined, /Idea Gaeseon/i, `Visible "Idea Gaeseon" label must exist in ${t.label}`);
    }

    // 2. Mis Tareas integrated across all required role apps & pages
    const tareasTargets = [
        ['movil/', ['movil/index.html']],
        ['movil-asesor/', ['movil-asesor/index.html', 'movil-asesor/app.js']],
        ['movil-encargado/', ['movil-encargado/index.html', 'movil-encargado/app.js']],
        ['movil-mecanico/', ['movil-mecanico/index.html', 'movil-mecanico/app.js']],
        ['movil-refacciones/', ['movil-refacciones/index.html', 'movil-refacciones/app.js']],
        ['movil-garantias/', ['movil-garantias/index.html', 'movil-garantias/app.js']],
        ['movil-administrador/', ['movil-administrador/index.html', 'movil-administrador/app.js']],
        ['movil-siniestros/', ['movil-siniestros/index.html', 'movil-siniestros/app.js']],
        ['erick-kpi_hyundai/', ['erick-kpi_hyundai/index.html']],
        ['progreso_trabajo/', ['progreso_trabajo/index.html', 'progreso_trabajo/script.js']],
        ['cotizador-refacciones/', ['cotizador-refacciones/index.html', 'cotizador-refacciones/js/main.js', 'cotizador-refacciones/views/tareas.html']],
        ['prepiking/PRINCIPAL/citas.html', ['prepiking/PRINCIPAL/citas.html']],
        ['prepiking/PRINCIPAL/ordenes.html', ['prepiking/PRINCIPAL/ordenes.html']],
        ['prepiking/PRINCIPAL/admin.html', ['prepiking/PRINCIPAL/admin.html']],
        ['prepiking/PRINCIPAL/asesor.html', ['prepiking/PRINCIPAL/asesor.html', 'prepiking/js/asesor/motor_asesor.js']],
        ['prepiking/CRM/', ['prepiking/CRM/index.html', 'prepiking/CRM/js/app.js']],
        ['PSFU/', ['PSFU/index.html', 'PSFU/app.js']]
    ];

    for (const [label, files] of tareasTargets) {
        const combined = files.map(readRel).join('\n');
        assert.match(combined, /mountTeamTasksPanel/, `mountTeamTasksPanel must be integrated in ${label}`);
        assert.match(combined, /Tareas/i, `Tareas UI must exist in ${label}`);
    }

    // 3. Gerencia PC & Mobile summary counters DOM hooks & non-double-counting behavior
    const pcHtml = readRel('erick-kpi_hyundai/index.html');
    const mobHtml = readRel('movil/index.html');
    for (const id of ['dash-tareas-vencidas', 'dash-tareas-hoy', 'dash-tareas-proximas', 'dash-tareas-revisar', 'dash-gaeseon-nuevas']) {
        assert.ok(pcHtml.includes(id), `erick-kpi_hyundai/index.html must include summary counter #${id}`);
    }
    for (const id of ['homeTareasVencidas', 'homeTareasHoy', 'homeTareasProximas', 'homeTareasRevisar', 'homeGaeseonNuevas']) {
        assert.ok(mobHtml.includes(id), `movil/index.html must include summary counter #${id}`);
    }

    // Execute Gerencia counters callback with shared task (1 Líder + 2 Ayudantes) -> must count 1, not 3
    const fbMock = createFirebaseMock();
    const today = new Date();
    const isoToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const isoYest = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

    fbMock.seedRtdb(PYTHON_DB_URL, 'equipo_tareas', {
        shared1: {
            id: 'shared1',
            titulo: 'Tarea compartida',
            fechaCompromiso: isoToday,
            estado: 'pendiente',
            liderId: 'taller:jefe',
            ayudantes: [
                { id: 'taller:daniel', nombre: 'Daniel', listo: false },
                { id: 'taller:jorge', nombre: 'Jorge', listo: false }
            ]
        },
        vencida1: {
            id: 'vencida1',
            titulo: 'Tarea vencida',
            fechaCompromiso: isoYest,
            estado: 'pendiente',
            liderId: 'refacciones:area',
            ayudantes: [{ id: 'asesor:jared', nombre: 'Jared', listo: false }]
        }
    });

    const { env, tasksMod } = loadSharedModules(fbMock);
    try {
        const db = fbMock.getDb(PYTHON_DB_URL);
        const mount = env.document.createElement('div');
        env.document.body.appendChild(mount);
        let capturedSummary = null;
        const ctrl = tasksMod.mountTeamTasksPanel(mount, {
            db,
            rolId: 'admin:main',
            isSupervisor: true,
            onTasksLoaded: (_tasks, sum) => { capturedSummary = sum; }
        });
        await flush();
        assert.equal(capturedSummary.totales.total, 2, 'Shared tasks must not double-count in Gerencia summary');
        assert.equal(capturedSummary.totales.paraHoy, 1);
        assert.equal(capturedSummary.totales.vencidas, 1);
        ctrl.destroy();
    } finally {
        env.cleanup();
    }
});

test('R6 Refacciones -> Gerencia flow: en_proceso, photo evidence + lightbox, compactMobile/hideHistory, hard delete on approve & Gerencia review badges', async () => {
    const fbMock = createFirebaseMock();
    const tinyPngDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';

    fbMock.seedRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200', {
        id: 'tRef200',
        titulo: 'Ordenar anaquel C1',
        objetivo: 'Acomodar filtros por nivel y mandar foto',
        prioridad: 'Urgente',
        fechaCompromiso: '2026-12-30',
        creadoPorId: 'admin:main',
        creadoPorNombre: 'Gerencia',
        liderId: 'refacciones:area',
        liderNombre: 'Almacén / Refacciones',
        liderNota: 'Nivel 1 y Nivel 2',
        ayudantes: [],
        estado: 'pendiente',
        creadoTs: 2000
    });

    const { env, tasksMod } = loadSharedModules(fbMock);
    const db = fbMock.getDb(PYTHON_DB_URL);

    try {
        assert.equal(tasksMod.TASK_STATUS_LABELS.en_proceso, 'En proceso');

        // Mock FileReader for offline photo upload test
        env.window.FileReader = class MockFileReader {
            readAsDataURL(file) {
                this.result = file._mockDataUrl || tinyPngDataUrl;
                if (typeof this.onload === 'function') this.onload();
            }
        };

        // 1. Refacciones panel in compactMobile + hideHistory + allowPhotoEvidence mode
        const cRef = env.document.createElement('div');
        env.document.body.appendChild(cRef);
        const pRef = tasksMod.mountTeamTasksPanel(cRef, {
            db,
            rolId: 'refacciones:area',
            isSupervisor: false,
            hideRefreshBtn: true,
            hideHistory: true,
            allowPhotoEvidence: true,
            compactMobile: true
        });
        await flush();

        assert.equal(cRef.querySelector('[data-tt-action="refresh"]'), null);
        assert.equal(cRef.querySelector('[data-tt-action="toggle-hist"]'), null);
        const card = cRef.querySelector('.tt-compact-card[data-task-id="tRef200"]');
        assert.ok(card, 'Compact card must render');
        assert.equal(card.classList.contains('is-expanded'), false, 'Compact card starts collapsed');

        // Expand card, mark En proceso
        cRef.querySelector('[data-tt-toggle="tRef200"]').click();
        assert.ok(cRef.querySelector('.tt-compact-card.is-expanded'));
        cRef.querySelector('[data-action="lider-en-proceso"][data-id="tRef200"]').click();
        await flush();
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200/estado'), 'en_proceso');
        assert.match(cRef.textContent, /En proceso/);

        // Upload photo evidence & send to review
        const fileInput = cRef.querySelector('[data-photo-input="tRef200"]');
        assert.ok(fileInput, 'Photo input must be present for Refacciones');
        fileInput.files = [{ _mockDataUrl: tinyPngDataUrl }];
        fileInput.dispatchEvent(new env.window.Event('change'));
        await flush();

        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200/evidenciaFoto'), tinyPngDataUrl);
        assert.ok(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200/evidenciaFotoTs') > 0);

        cRef.querySelector('[data-lider-nota="tRef200"]').value = 'Anaquel ordenado con foto';
        cRef.querySelector('[data-action="lider-terminar"][data-id="tRef200"]').click();
        await flush();
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200/estado'), 'lista_para_revisar');

        // 2. Gerencia Supervisor sees thumbnail, opens lightbox, then approves (permanently deleting task + photo)
        const cSup = env.document.createElement('div');
        env.document.body.appendChild(cSup);
        const pSup = tasksMod.mountTeamTasksPanel(cSup, {
            db,
            rolId: 'admin:main',
            isSupervisor: true
        });
        await flush();

        const thumbBtn = cSup.querySelector('[data-photo-view="tRef200"]');
        assert.ok(thumbBtn, 'Gerencia must see photo evidence thumbnail button');
        thumbBtn.click();
        assert.ok(cSup.querySelector('.tt-lightbox'), 'Clicking thumbnail must open lightbox modal');
        cSup.querySelector('[data-tt-action="close-lightbox"]').click();
        assert.equal(cSup.querySelector('.tt-lightbox'), null, 'Closing lightbox must dismiss modal');

        // Return to Refacciones and verify devuelta -> en_proceso works too
        cSup.querySelector('[data-sup-obs="tRef200"]').value = 'Falta nivel 3';
        cSup.querySelector('[data-action="sup-regresar"][data-id="tRef200"]').click();
        await flush();
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200/estado'), 'devuelta');

        await pRef.refresh();
        assert.match(cRef.textContent, /Falta nivel 3/);
        cRef.querySelector('[data-action="lider-en-proceso"][data-id="tRef200"]').click();
        await flush();
        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200/estado'), 'en_proceso');

        cRef.querySelector('[data-action="lider-terminar"][data-id="tRef200"]').click();
        await flush();
        await pSup.refresh();
        cSup.querySelector('[data-action="sup-aprobar"][data-id="tRef200"]').click();
        await flush();

        assert.equal(fbMock.getRtdb(PYTHON_DB_URL, 'equipo_tareas/tRef200'), null, 'Task and photo evidence must be permanently deleted on approval');

        // 3. Structural checks for Gerencia PC/Mobile review badges and SW versions
        const readRel = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
        assert.ok(readRel('erick-kpi_hyundai/index.html').includes('dash-tareas-revisar-ref'));
        assert.ok(readRel('erick-kpi_hyundai/index.html').includes('btnDashTareasRevisarBadge'));
        assert.ok(readRel('movil/index.html').includes('homeTareasRevisarAlert'));
        assert.match(readRel('movil/sw.js'), /kpi-hyundai-movil-v13/);

        pRef.destroy();
        pSup.destroy();
    } finally {
        env.cleanup();
    }
});
