'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
    REPO_ROOT,
    createBrowserEnv,
    loadEsModule
} = require('./helpers/env_mock');

const plain = (v) => JSON.parse(JSON.stringify(v));

function loadParser() {
    const env = createBrowserEnv();
    const parser = loadEsModule('JS/shared/repcitasdet_parser.js', env);
    return { env, parser };
}

function buildBusinessProFixtureRows() {
    return [
        ['CRUFER 2000 S DE RL DE CV', 46384.0, 0.636, 'Business PRO - Indicadores de citas', 'RepCitasDet.rpt', 'Pagina', 1.0, 'Del 29/12/2026', 'AL 31/12/2026', '', '', ''],
        ['Fech Inicio', 'Hora Ini.', 'Hora Fin', 'Uni Tiempo', 'Operación', 'Técnico / Proveedor', '', '', '', '', '', ''],
        // Cita 1: Standard 1.0 Uni Tiempo (60 min) with Hora Fin = 0.0
        [178691.0, '29/12/2026', '08:20', 'GRANDI10GLMT', 'GRAND I10 5DR HB GL MANUAL', '2026', 'YXX101', 'MALB25AC0TM761176', 'Cliente Uno', '9210000001', '02 ASE- EUGENIA NARCIA RAMOS', 'INGRESADA'],
        ['29/12/2026', '08:40', 0.0, 1.0, 'SERVICIO DE 10,000 KMS', 'MO DE MANTENIMIENTO', '01  TEC - JOSE DANIEL MAYO CORZO', '', '', '', '', ''],
        ['Observaciones: SERVICIO DE 10,000 KMS', '', '', '', '', '', '', '', '', '', '', ''],
        // Cita 2: Multiple ops, fallback duration (Hora Fin - Hora Ini when Uni Tiempo == 0) + lunch overlap 13:30-14:30
        [178692, '29/12/2026', '09:00', 'TUCSON', 'TUCSON GLS', '2025', 'YXX202', 'KM8J33AL0SU000202', 'Cliente Dos', '9210000002', '01 ASE- LUIS JARED ANGEL VAZQUEZ', 'INGRESADA'],
        ['29/12/2026', '13:30', '14:30', 0, 'REVISION FRENOS', 'MO DE DIAGNOSTICO', '02  TEC- LUIS ANGEL ZETINA FIERRO', '', '', '', '', ''],
        // Cita 3: Unassigned technician ("Por asignar") + new advisor
        [178693, '29/12/2026', '10:00', 'CRETA', 'CRETA GLS', '2024', 'YXX303', 'MALC281CA000303', 'Cliente Tres', '9210000003', '03 ASE- ANA SOFIA PEREZ', 'INGRESADA'],
        ['29/12/2026', '10:30', 0.0, 1.5, 'DIAGNOSTICO ELECTRICO', 'MO DE DIAGNOSTICO', '', '', '', '', '', ''],
        // Cita 4: Post-18:00 spillover (17:30 + 1.5h = 19:00) + new technician extracted from file
        [178694, '29/12/2026', '17:00', 'HB20', 'HB20 SEDAN', '2025', 'YXX404', '9BHBG51CA000404', 'Cliente Cuatro', '9210000004', '01 ASE- LUIS JARED ANGEL VAZQUEZ', 'INGRESADA'],
        ['29/12/2026', '17:30', 0.0, 1.5, 'CAMBIO EMBRAGUE', 'MO DE REPARACION', '04  TEC - CARLOS MENDEZ', '', '', '', '', ''],
        // Cita 5: Cross-date late drop-off (advisor 29/12/2026 17:40, tech 30/12/2026 07:50)
        [178723, '29/12/2026', '17:40', 'ELANTRA', 'ELANTRA GLS', '2024', 'YXX505', 'KMHLN41BA000505', 'Cliente Cinco', '9210000005', '02 ASE- EUGENIA NARCIA RAMOS', 'INGRESADA'],
        ['30/12/2026', '07:50', 0.0, 0.5, 'SERVICIO EXPRESS', 'MO DE MANTENIMIENTO', '03  TEC - JORGE AQUINO', '', '', '', '', ''],
        ['Observaciones: Deja unidad en la tarde para primer turno', '', '', '', '', '', '', '', '', '', '', ''],
        // Cita 6: Cancelled appointment (must be excluded from schedule and counted in cancelledCount)
        [178724, '29/12/2026', '11:00', 'ACCENT', 'ACCENT HB', '2022', 'YXX606', '3KPA251AA000606', 'Cliente Cancelado', '9210000006', '01 ASE- LUIS JARED ANGEL VAZQUEZ', 'CANCELADA'],
        ['29/12/2026', '11:20', 0.0, 1.0, 'SERVICIO', 'MO DE MANTENIMIENTO', '01  TEC - JOSE DANIEL MAYO CORZO', '', '', '', '', ''],
        // Summary footer rows (must be ignored)
        ['N° de Citas', 6.0, '', '', '', '', '', '', '', '', '', ''],
        ['', 'Total', '', '', '', '', '', '', '', '', '', ''],
        ['INGRESADA', 5.0, '', '', '', '', '', '', '', '', '', ''],
        ['CANCELADA', 1.0, '', '', '', '', '', '', '', '', '', ''],
        ['Total', 6.0, '', '', '', '', '', '', '', '', '', '']
    ];
}

test('R5 Parser: extracts appointment blocks, durations, cross-date ops, Por asignar, staff merge, and excludes footers/cancelled', () => {
    const { env, parser } = loadParser();
    try {
        const rows = buildBusinessProFixtureRows();
        const parsed = parser.parseRepCitasDetRows(rows, { fileName: 'repcitasdet.xls' });

        assert.equal(parsed.appointments.length, 5, '5 active appointments (cancelled and footers excluded)');
        assert.equal(parsed.cancelledCount, 1);
        assert.deepEqual(plain(parsed.dateRange), { del: '29/12/2026', al: '31/12/2026' });

        // Sorted union of advisor dates + tech-only op dates
        assert.deepEqual(plain(parsed.dates), ['29/12/2026', '30/12/2026']);

        // Merged base + file technicians with Por asignar at the end
        assert.ok(parsed.technicians.includes('JOSE DANIEL MAYO CORZO'));
        assert.ok(parsed.technicians.includes('LUIS ANGEL ZETINA FIERRO'));
        assert.ok(parsed.technicians.includes('JORGE AQUINO'));
        assert.ok(parsed.technicians.includes('CARLOS MENDEZ'));
        assert.equal(parsed.technicians[parsed.technicians.length - 1], 'Por asignar');

        // Merged base + file advisors
        assert.ok(parsed.advisors.includes('LUIS JARED ANGEL VAZQUEZ'));
        assert.ok(parsed.advisors.includes('EUGENIA NARCIA RAMOS'));
        assert.ok(parsed.advisors.includes('ANA SOFIA PEREZ'));

        // Cita 1: clean folio, 20 min advisor slot, Uni Tiempo * 60 when Hora Fin == 0.0
        const c1 = parsed.appointments.find(a => a.folio === '178691');
        assert.ok(c1);
        assert.equal(c1.advisorDurationMin, 20);
        assert.equal(c1.horaStr, '08:20');
        assert.equal(c1.observaciones, 'SERVICIO DE 10,000 KMS');
        assert.equal(c1.operations[0].durationMin, 60);
        assert.equal(c1.operations[0].horaFinStr, '09:40');
        assert.equal(c1.operations[0].tecnico, 'JOSE DANIEL MAYO CORZO');

        // Cita 2: fallback horaFin - horaIni when Uni Tiempo == 0
        const c2 = parsed.appointments.find(a => a.folio === '178692');
        assert.equal(c2.operations[0].durationMin, 60);
        assert.equal(c2.operations[0].horaIniStr, '13:30');
        assert.equal(c2.operations[0].horaFinStr, '14:30');

        // Cita 3: unassigned tech -> "Por asignar", 1.5 * 60 = 90 min
        const c3 = parsed.appointments.find(a => a.folio === '178693');
        assert.equal(c3.operations[0].tecnico, 'Por asignar');
        assert.equal(c3.operations[0].durationMin, 90);

        // Cita 5: late drop-off cross-date op (advisor 29/12, tech 30/12)
        const c5 = parsed.appointments.find(a => a.folio === '178723');
        assert.equal(c5.fecha, '29/12/2026');
        assert.equal(c5.operations[0].fecha, '30/12/2026');
        assert.equal(c5.operations[0].durationMin, 30);
    } finally {
        env.cleanup();
    }
});

test('R5 Schedule Math: 07:00-18:00 bounds, lunch excluded from free time even with overlap, post-18:00 clamping, 20-min advisor slots', () => {
    const { env, parser } = loadParser();
    try {
        const parsed = parser.parseRepCitasDetRows(buildBusinessProFixtureRows());

        // Day 1: 29/12/2026
        const day1 = parser.computeScheduleForDay(parsed, '29/12/2026');
        assert.equal(day1.date, '29/12/2026');
        assert.equal(day1.dayStartMin, 420);
        assert.equal(day1.dayEndMin, 1080);

        // Daniel: booked 08:40-09:40 (60 min) + lunch 14:00-15:00 (60 min)
        // Total workday = 660 min; unavailable = 60 + 60 = 120 -> free = 540 min
        const daniel = day1.mechanics.find(m => m.name === 'JOSE DANIEL MAYO CORZO');
        assert.equal(daniel.bookedSlots.length, 1);
        assert.equal(daniel.totalBookedMin, 60);
        assert.equal(daniel.totalFreeMin, 540);
        assert.deepEqual(
            plain(daniel.freeSlots.map(f => `${f.startStr}-${f.endStr}`)),
            ['07:00-08:40', '09:40-14:00', '15:00-18:00']
        );

        // Luis: booked 13:30-14:30 overlapping lunch 14:00-15:00
        // Unavailable union = [13:30, 15:00] (90 min) -> free = 660 - 90 = 570 min
        const luis = day1.mechanics.find(m => m.name === 'LUIS ANGEL ZETINA FIERRO');
        assert.equal(luis.bookedSlots[0].overlapsLunch, true);
        assert.equal(luis.totalFreeMin, 570);
        assert.deepEqual(
            plain(luis.freeSlots.map(f => `${f.startStr}-${f.endStr}`)),
            ['07:00-13:30', '15:00-18:00']
        );

        // Carlos: booked 17:30-19:00 (90 min), clamped at 18:00 for free-time math
        // Unavailable = lunch 14:00-15:00 (60) + 17:30-18:00 (30) = 90 -> free = 570 min
        const carlos = day1.mechanics.find(m => m.name === 'CARLOS MENDEZ');
        assert.equal(carlos.bookedSlots[0].startStr, '17:30');
        assert.equal(carlos.bookedSlots[0].endStr, '19:00');
        assert.equal(carlos.totalBookedMin, 90);
        assert.equal(carlos.totalFreeMin, 570);
        assert.deepEqual(
            plain(carlos.freeSlots.map(f => `${f.startStr}-${f.endStr}`)),
            ['07:00-14:00', '15:00-17:30']
        );

        // Por asignar has Cita 3 (10:30-12:00, 90 min)
        const porAsignar = day1.mechanics.find(m => m.name === 'Por asignar');
        assert.equal(porAsignar.bookedSlots.length, 1);
        assert.equal(porAsignar.bookedSlots[0].folio, '178693');
        assert.equal(porAsignar.totalFreeMin, 510);

        // Eugenia advisor on 29/12/2026 has both Cita 1 (08:20-08:40) and Cita 5 (17:40-18:00)
        const eugenia = day1.advisors.find(a => a.name === 'EUGENIA NARCIA RAMOS');
        assert.equal(eugenia.bookedSlots.length, 2);
        assert.equal(eugenia.totalBookedMin, 40);
        assert.deepEqual(
            plain(eugenia.bookedSlots.map(s => `${s.startStr}-${s.endStr}`)),
            ['08:20-08:40', '17:40-18:00']
        );

        // Configurable lunch (e.g. 13:00-14:00 = 780-840)
        const customLunch = parser.computeScheduleForDay(parsed, '29/12/2026', {
            lunchStartMin: 780,
            lunchEndMin: 840
        });
        const danielCustom = customLunch.mechanics.find(m => m.name === 'JOSE DANIEL MAYO CORZO');
        assert.deepEqual(
            plain(danielCustom.freeSlots.map(f => `${f.startStr}-${f.endStr}`)),
            ['07:00-08:40', '09:40-13:00', '14:00-18:00']
        );

        // Day 2: 30/12/2026 has ONLY Jorge's late drop-off tech op (07:50-08:20), 0 advisor slots
        const day2 = parser.computeScheduleForDay(parsed, '30/12/2026');
        const jorgeDay2 = day2.mechanics.find(m => m.name === 'JORGE AQUINO');
        const eugeniaDay2 = day2.advisors.find(a => a.name === 'EUGENIA NARCIA RAMOS');
        assert.equal(jorgeDay2.bookedSlots.length, 1);
        assert.equal(jorgeDay2.bookedSlots[0].folio, '178723');
        assert.equal(jorgeDay2.totalBookedMin, 30);
        assert.equal(eugeniaDay2.bookedSlots.length, 0);
        assert.equal(eugeniaDay2.totalFreeMin, 600); // 11h - 1h lunch = 10h = 600 min
    } finally {
        env.cleanup();
    }
});

test('R5 Workbook/Worksheet adapter & offline localStorage backup roundtrip', () => {
    const { env, parser } = loadParser();
    try {
        const rows = buildBusinessProFixtureRows();
        const fakeXlsx = {
            utils: {
                sheet_to_json: (ws) => ws._rows
            }
        };
        const fakeWb = {
            SheetNames: ['Sheet1'],
            Sheets: { Sheet1: { _rows: rows } }
        };

        const parsed = parser.parseRepCitasDetWorkbook(fakeWb, fakeXlsx, { fileName: 'repcitasdet.xls' });
        assert.equal(parsed.appointments.length, 5);

        const saved = parser.saveOfflinePrepikingData({
            fileName: 'repcitasdet.xls',
            lunchStart: '14:00',
            lunchEnd: '15:00',
            parsed
        }, env.localStorage);
        assert.equal(saved, true);

        const rawStored = env.localStorage.getItem(parser.OFFLINE_PREPIKING_KEY);
        assert.ok(rawStored, 'Offline backup must be written to localStorage');

        const hydrated = parser.loadOfflinePrepikingData(env.localStorage);
        assert.equal(hydrated.fileName, 'repcitasdet.xls');
        assert.equal(hydrated.parsed.appointments.length, 5);
        assert.ok(hydrated.savedAt);

        const daySchedule = parser.computeScheduleForDay(hydrated.parsed, '29/12/2026');
        assert.equal(daySchedule.appointmentsCount, 5);

        assert.equal(parser.clearOfflinePrepikingData(env.localStorage), true);
        assert.equal(parser.loadOfflinePrepikingData(env.localStorage), null);
    } finally {
        env.cleanup();
    }
});

function buildStoredZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const { name, data } of entries) {
        const nameBuf = Buffer.from(name, 'utf8');
        const dataBuf = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');

        const lfh = Buffer.alloc(30);
        lfh.writeUInt32LE(0x04034b50, 0);
        lfh.writeUInt16LE(20, 4);
        lfh.writeUInt16LE(0, 6);
        lfh.writeUInt16LE(0, 8); // STORED
        lfh.writeUInt32LE(dataBuf.length, 18);
        lfh.writeUInt32LE(dataBuf.length, 22);
        lfh.writeUInt16LE(nameBuf.length, 26);
        localParts.push(lfh, nameBuf, dataBuf);

        const cdh = Buffer.alloc(46);
        cdh.writeUInt32LE(0x02014b50, 0);
        cdh.writeUInt16LE(20, 4);
        cdh.writeUInt16LE(20, 6);
        cdh.writeUInt16LE(0, 10); // STORED
        cdh.writeUInt32LE(dataBuf.length, 20);
        cdh.writeUInt32LE(dataBuf.length, 24);
        cdh.writeUInt16LE(nameBuf.length, 28);
        cdh.writeUInt32LE(offset, 42);
        centralParts.push(cdh, nameBuf);

        offset += lfh.length + nameBuf.length + dataBuf.length;
    }

    const centralBuf = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);

    return Buffer.concat([...localParts, centralBuf, eocd]);
}

function colLetter(c) {
    let s = '';
    let n = c + 1;
    while (n > 0) {
        const rem = (n - 1) % 26;
        s = String.fromCharCode(65 + rem) + s;
        n = Math.floor((n - 1) / 26);
    }
    return s;
}

function escapeXml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildSyntheticXlsxBuffer(rows) {
    const rowXml = rows.map((row, rIdx) => {
        const cells = row.map((val, cIdx) => {
            if (val === '' || val === null || val === undefined) return '';
            const ref = `${colLetter(cIdx)}${rIdx + 1}`;
            if (typeof val === 'number') {
                return `<c r="${ref}"><v>${val}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
        }).filter(Boolean).join('');
        return `<row r="${rIdx + 1}">${cells}</row>`;
    }).join('');

    return buildStoredZip([
        {
            name: 'xl/workbook.xml',
            data: `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`
        },
        {
            name: 'xl/_rels/workbook.xml.rels',
            data: `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
        },
        {
            name: 'xl/worksheets/sheet1.xml',
            data: `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml}</sheetData></worksheet>`
        }
    ]);
}

function buildSyntheticXml2003XlsBuffer(rows) {
    const rowXml = rows.map((row) => {
        const cells = row.map((val) => {
            if (val === '' || val === null || val === undefined) return '<Cell><Data ss:Type="String"></Data></Cell>';
            const type = typeof val === 'number' ? 'Number' : 'String';
            return `<Cell><Data ss:Type="${type}">${escapeXml(val)}</Data></Cell>`;
        }).join('');
        return `<Row>${cells}</Row>`;
    }).join('');
    return Buffer.from(`<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Sheet1"><Table>${rowXml}</Table></Worksheet></Workbook>`, 'utf8');
}

test('R5 Offline Vendor XLSX + prepiking/sw.js + citas.html isolated board & Citas confirmation UI', () => {
    const XLSX = require(path.join(REPO_ROOT, 'prepiking/vendor/xlsx.full.min.js'));
    const { env, parser } = loadParser();

    try {
        const fixtureRows = buildBusinessProFixtureRows();

        // 1. Self-contained synthetic .xlsx (OOXML ZIP)
        const xlsxBuf = buildSyntheticXlsxBuffer(fixtureRows);
        const wbXlsx = XLSX.read(new Uint8Array(xlsxBuf), { type: 'array', cellDates: true });
        const parsedXlsx = parser.parseRepCitasDetWorkbook(wbXlsx, XLSX, { fileName: 'synthetic.xlsx' });
        assert.equal(parsedXlsx.appointments.length, 5);
        assert.deepEqual(plain(parsedXlsx.dates), ['29/12/2026', '30/12/2026']);

        // 2. Self-contained synthetic XML2003 .xls
        const xmlXlsBuf = buildSyntheticXml2003XlsBuffer(fixtureRows);
        const wbXls = XLSX.read(new Uint8Array(xmlXlsBuf), { type: 'array', cellDates: true });
        const parsedXls = parser.parseRepCitasDetWorkbook(wbXls, XLSX, { fileName: 'synthetic.xls' });
        assert.equal(parsedXls.appointments.length, 5);

        // 3. Optional real repcitasdet.xls check only if present locally (never required)
        const realXlsPath = path.join(REPO_ROOT, 'repcitasdet.xls');
        if (fs.existsSync(realXlsPath)) {
            const realBuf = fs.readFileSync(realXlsPath);
            const realWb = XLSX.read(new Uint8Array(realBuf), { type: 'array', cellDates: true });
            const parsedReal = parser.parseRepCitasDetWorkbook(realWb, XLSX, { fileName: 'repcitasdet.xls' });
            assert.ok(parsedReal.appointments.length > 0, 'Optional real repcitasdet.xls must parse >0 appointments');
            const schedReal = parser.computeScheduleForDay(parsedReal, parsedReal.dates[0]);
            assert.ok(schedReal.mechanics.some(m => m.name === 'Por asignar'));
        }

        // 4. Verify prepiking/sw.js precaching & offline fallback
        const swCode = fs.readFileSync(path.join(REPO_ROOT, 'prepiking/sw.js'), 'utf8');
        for (const asset of [
            '/prepiking/PRINCIPAL/citas.html',
            '/prepiking/CSS/style.css',
            '/prepiking/vendor/xlsx.full.min.js',
            '/prepiking/js/core/loaders.js',
            '/JS/shared/repcitasdet_parser.js'
        ]) {
            assert.ok(swCode.includes(asset), `prepiking/sw.js must precache ${asset}`);
        }
        assert.match(swCode, /caches\.match/);

        // 5. Verify citas.html isolated local Visual Prepiking Board script (zero gstatic.com imports) + Citas confirmation UI
        const citasHtml = fs.readFileSync(path.join(REPO_ROOT, 'prepiking/PRINCIPAL/citas.html'), 'utf8');
        const boardRegion = citasHtml.match(/<!-- #region 4A\. TABLERO VISUAL[\s\S]*?<!-- #endregion -->/);
        assert.ok(boardRegion, 'citas.html must contain isolated region 4A Visual Prepiking Board');
        assert.equal(/gstatic\.com/.test(boardRegion[0]), false, 'Isolated Visual Board script must have ZERO gstatic.com imports');
        assert.match(boardRegion[0], /repcitasdet_parser\.js/);
        assert.match(boardRegion[0], /saveOfflinePrepikingData/);
        assert.match(boardRegion[0], /loadOfflinePrepikingData/);
        assert.match(citasHtml, /id="vista-tablero-visual"/);
        assert.match(citasHtml, /id="visualLunchStart"/);
        assert.match(citasHtml, /id="visualLunchEnd"/);

        // Citas diagnostic extension confirmation UI
        assert.match(citasHtml, /id="vista-pausas-taller"/);
        assert.match(citasHtml, /id="listaPausasTallerCitas"/);
        assert.match(citasHtml, /data-pausa-confirm/);
        assert.match(citasHtml, /confirmado_citas/);
        assert.match(citasHtml, /fechaConfirmadaCitas/);
    } finally {
        env.cleanup();
    }
});
