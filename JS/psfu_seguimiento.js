// =====================================================================
// ARCHIVO: /JS/psfu_seguimiento.js
// OBJETIVO: Seguimiento Gerencial PSFU con tolerancia 1-2 días hábiles (L-S),
//           alertas de omisiones de asesores, conciliación Sábana + ordenes.xls
//           y cortes quincenales (1-15 / 16-31).
// =====================================================================

(function () {
    // #region 1. ESTADO Y UTILIDADES DE FECHA / DÍAS HÁBILES (LUN-SÁB)
    let rawHistorialPsfu = {};
    let rawAgregadosPsfu = {};
    let rawOrdenesFactPorMes = {};
    let facturasMtoSabanaMap = new Map();

    let cortePsfuAdmin = new Date().getDate() <= 16 ? 'Q1' : 'Q2'; // 'Q1' | 'Q2' | 'MES'
    let filtroDiaEspecifico = ''; // 'DD/MM/YYYY' cuando dan clic en una fila del historial diario
    let filtroTipoOmision = 'ALL'; // 'ALL' | 'NO_ENTREGO' | 'SIN_CALIF' | 'SIN_OBS_CRITICO' | 'SIN_VIN' | 'SIN_SERVICIO'

    const TOLERANCIA_DIAS_HABILES = 2;

    function normOrden(o) { return String(o || '').trim().toUpperCase(); }
    function normVin(v) { return String(v || '').trim().toUpperCase(); }
    function normFactura(f) {
        const raw = String(f || '').trim().toUpperCase();
        if (!raw) return '';
        const dig = raw.replace(/\D/g, '').replace(/^0+/, '');
        return dig || raw;
    }

    function parseFecha(val) {
        if (!val && val !== 0) return null;
        if (typeof val === 'number') {
            if (val > 100000000000) return new Date(val);
            const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
            return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
        }
        const str = String(val).trim();
        if (!str) return null;
        if (/^\d{12,13}$/.test(str)) return new Date(Number(str));
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
            const [y, m, d] = str.slice(0, 10).split('-').map(Number);
            return new Date(y, m - 1, d);
        }
        const p = str.split('/');
        if (p.length === 3) {
            const d = parseInt(p[0], 10);
            const m = parseInt(p[1], 10);
            let y = parseInt(p[2], 10);
            if (y < 100) y += 2000;
            if (!isNaN(d) && !isNaN(m) && !isNaN(y)) return new Date(y, m - 1, d);
        }
        const fb = new Date(str);
        return isNaN(fb.getTime()) ? null : fb;
    }

    function dateToDMY(d) {
        if (!d || isNaN(d.getTime())) return '';
        return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }

    function obtenerFechaBasePsfu(r) {
        if (!r) return null;
        if (r.timestampEntrega && !isNaN(Number(r.timestampEntrega))) {
            const d = new Date(Number(r.timestampEntrega));
            if (!isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
        }
        return parseFecha(r.Fecha) || parseFecha(r.FechaCierre);
    }

    /**
     * Días hábiles transcurridos de Lunes a Sábado (excluyendo domingos)
     * desde fechaBase hasta hoy.
     */
    function calcularDiasHabilesSinDomingo(fechaBase) {
        if (!fechaBase || isNaN(fechaBase.getTime())) return 0;
        const inicio = new Date(fechaBase.getFullYear(), fechaBase.getMonth(), fechaBase.getDate());
        const hoy = new Date();
        const fin = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
        if (fin <= inicio) return 0;

        let count = 0;
        const cur = new Date(inicio);
        cur.setDate(cur.getDate() + 1);
        while (cur <= fin) {
            if (cur.getDay() !== 0) count++;
            cur.setDate(cur.getDate() + 1);
        }
        return count;
    }

    function perteneceCorte(d, anioNum, mesNum, corte) {
        if (!d || isNaN(d.getTime())) return false;
        if (d.getFullYear() !== anioNum || (d.getMonth() + 1) !== mesNum) return false;
        const dia = d.getDate();
        if (corte === 'Q1') return dia >= 1 && dia <= 15;
        if (corte === 'Q2') return dia >= 16 && dia <= 31;
        return true;
    }

    function idAsesor(aseStr) {
        const u = String(aseStr || '').toUpperCase();
        if (u.includes('JARED')) return 'JARED';
        if (u.includes('EUGENIA')) return 'EUGENIA';
        return 'OTRO';
    }

    function nombreAsesor(aseStr) {
        const id = idAsesor(aseStr);
        if (id === 'JARED') return 'Luis Jared';
        if (id === 'EUGENIA') return 'Eugenia Narcia';
        return String(aseStr || 'Sin asesor').trim();
    }

    function esContactadoSi(r) {
        const v = String(r?.Contactado || '').trim().toLowerCase();
        return v === 'si' || v === 'sí';
    }

    function esContactadoNo(r) {
        return String(r?.Contactado || '').trim().toLowerCase() === 'no';
    }

    function esGestionado(r) {
        return esContactadoSi(r) || esContactadoNo(r);
    }

    function esMolesto(r) { return String(r?.calif || '').toLowerCase().includes('molesto'); }
    function esDudoso(r) { return String(r?.calif || '').toLowerCase().includes('dudoso'); }
    function esNpsBajo(r) {
        if (!r || r.NPS === '' || r.NPS === null || r.NPS === undefined) return false;
        const n = Number(r.NPS);
        return !isNaN(n) && n <= 6;
    }
    function esLavMalo(r) { return String(r?.Calificacion_Lavado || '').toLowerCase() === 'malo'; }
    function esAtMala(r) { return String(r?.Atencion_Entrega || '').toLowerCase() === 'mala'; }
    function esAlertaCalidad(r) { return esMolesto(r) || esNpsBajo(r) || esLavMalo(r) || esAtMala(r); }

    function esMantenimientoTexto(serv) {
        const s = String(serv || '').toUpperCase();
        return /(\d{2,3})[,\.\s]*000/.test(s) || s.includes('MANTENIMIENTO') || s.includes('SERVICIO');
    }

    /**
     * Detector de omisiones del asesor (Prepiking -> PSFU)
     */
    function detectarOmisionesAsesor(item) {
        const omisiones = [];
        const r = item.psfuRow;

        if (item.tipoRegistro === 'falta_psfu') {
            omisiones.push({
                codigo: 'NO_ENTREGO',
                etiqueta: 'No entregó en Prepiking',
                severidad: 'err',
                impacto: 'Servicio facturado que no llegó a la cola de PSFU ni al envío quincenal.'
            });
            return omisiones;
        }

        if (!r) return omisiones;

        if (r._origen === 'psfu_agregados') {
            omisiones.push({
                codigo: 'NO_ENTREGO',
                etiqueta: 'Omitió entrega (rescatado en PSFU)',
                severidad: 'warn',
                impacto: 'El asesor no dio salida en Prepiking; PSFU tuvo que agregarlo desde facturación.'
            });
        }

        // Validaciones sobre entregas registradas por el asesor
        if (r._origen !== 'psfu_agregados') {
            const califTxt = String(r.calif || '').trim();
            if (!califTxt) {
                omisiones.push({
                    codigo: 'SIN_CALIF',
                    etiqueta: 'Omitió calificación',
                    severidad: 'warn',
                    impacto: 'PSFU no sabe si el cliente se fue contento o molesto.'
                });
            }

            if ((esMolesto(r) || esDudoso(r)) && !String(r.comentarios || '').trim()) {
                omisiones.push({
                    codigo: 'SIN_OBS_CRITICO',
                    etiqueta: 'Molesto/Dudoso sin observaciones',
                    severidad: 'err',
                    impacto: 'Cliente insatisfecho sin motivo explicado para llamada de contención.'
                });
            }

            const vinNorm = normVin(r.VIN);
            if (!vinNorm || vinNorm === 'S/V' || vinNorm.length < 10) {
                omisiones.push({
                    codigo: 'SIN_VIN',
                    etiqueta: 'Sin VIN completo',
                    severidad: 'err',
                    impacto: 'Sin VIN correcto no cruza teléfono/correo del Excel DMS.'
                });
            }

            if (!String(r.Servicio || '').trim()) {
                omisiones.push({
                    codigo: 'SIN_SERVICIO',
                    etiqueta: 'Sin motivo de servicio',
                    severidad: 'warn',
                    impacto: 'Sin detalle de servicio no se detecta si es 1ra ocasión (10,000 km).'
                });
            }
        }

        return omisiones;
    }

    function obtenerRegistrosPsfuCombinados() {
        const arr = [];
        Object.keys(rawHistorialPsfu || {}).forEach(id => {
            const r = rawHistorialPsfu[id];
            if (r && !r.descartado) arr.push({ ...r, _id: id, _origen: 'historial_completado' });
        });
        Object.keys(rawAgregadosPsfu || {}).forEach(id => {
            const r = rawAgregadosPsfu[id];
            if (r && !r.descartado) arr.push({ ...r, _id: id, _origen: 'psfu_agregados' });
        });
        return arr;
    }
    // #endregion

    // #region 2. MOTOR DE CONCILIACIÓN, TOLERANCIA Y OMISIONES
    function construirDatasetPsfuAdmin(anioStr, mesStr, corte) {
        const anioNum = parseInt(anioStr, 10);
        const mesNum = parseInt(mesStr, 10);
        const claveMes = `${anioStr}_${mesStr}`;
        const mesOrdObj = rawOrdenesFactPorMes[claveMes];
        const ordenesMes = mesOrdObj?.ordenes ? Object.values(mesOrdObj.ordenes) : [];
        const tieneOrdenes = ordenesMes.length > 0;
        const tieneSabana = facturasMtoSabanaMap.size > 0;

        const psfuActivos = obtenerRegistrosPsfuCombinados();
        const psfuPorOrden = new Map();
        const psfuPorVin = new Map();

        psfuActivos.forEach(r => {
            const o = normOrden(r.OrdenReparacion);
            if (o) psfuPorOrden.set(o, r);
            const v = normVin(r.VIN);
            if (v) {
                if (!psfuPorVin.has(v)) psfuPorVin.set(v, []);
                psfuPorVin.get(v).push(r);
            }
        });

        const buscarPsfu = (ordObj) => {
            const ok = normOrden(ordObj.orden);
            if (ok && psfuPorOrden.has(ok)) return psfuPorOrden.get(ok);
            const vk = normVin(ordObj.vin);
            if (vk && psfuPorVin.has(vk)) {
                const cands = psfuPorVin.get(vk);
                const fOrd = parseFecha(ordObj.fecha);
                const sorted = [...cands].sort((a, b) => {
                    const da = Math.abs((obtenerFechaBasePsfu(a)?.getTime() || 0) - (fOrd?.getTime() || 0));
                    const db = Math.abs((obtenerFechaBasePsfu(b)?.getTime() || 0) - (fOrd?.getTime() || 0));
                    return da - db;
                });
                const best = sorted[0];
                if (best) {
                    const dif = fOrd && obtenerFechaBasePsfu(best)
                        ? Math.abs((obtenerFechaBasePsfu(best).getTime() - fOrd.getTime()) / 86400000)
                        : 0;
                    if (dif <= 20 || cands.length === 1) return best;
                }
            }
            return null;
        };

        const servicios = [];
        const sinFacturar = [];
        const emparejadosIds = new Set();

        if (tieneOrdenes) {
            ordenesMes.forEach(ordObj => {
                const dFac = parseFecha(ordObj.fecha);
                if (!perteneceCorte(dFac, anioNum, mesNum, corte)) return;

                const psfuRow = buscarPsfu(ordObj);
                if (psfuRow) emparejadosIds.add(psfuRow._id);

                const kFac = normFactura(ordObj.factura);
                const sabInfo = kFac ? facturasMtoSabanaMap.get(kFac) : null;
                const esMto = Boolean(sabInfo) ||
                    (!tieneSabana && ordObj.tipo === 'N' && (psfuRow ? esMantenimientoTexto(psfuRow.Servicio) : true));

                if (!esMto) return;

                const gestionado = psfuRow ? esGestionado(psfuRow) : false;
                const diasHab = calcularDiasHabilesSinDomingo(dFac);
                const rezagado = !gestionado && diasHab > TOLERANCIA_DIAS_HABILES;
                const enTolerancia = !gestionado && diasHab <= TOLERANCIA_DIAS_HABILES;

                const item = {
                    tipoRegistro: psfuRow ? 'conciliado' : 'falta_psfu',
                    fechaDate: dFac,
                    fechaDMY: dateToDMY(dFac),
                    orden: ordObj.orden,
                    factura: ordObj.factura || '',
                    asesorRaw: ordObj.asesor || psfuRow?.Asesor || sabInfo?.asesor || '',
                    asesorId: idAsesor(ordObj.asesor || psfuRow?.Asesor || sabInfo?.asesor || ''),
                    asesorNom: nombreAsesor(ordObj.asesor || psfuRow?.Asesor || sabInfo?.asesor || ''),
                    cliente: psfuRow?.NombreExcel || psfuRow?.Cliente || ordObj.cliente || 'Sin nombre',
                    vehiculo: ordObj.vehiculo || psfuRow?.Vehiculo || '—',
                    vin: ordObj.vin || psfuRow?.VIN || '',
                    servicio: sabInfo?.descripcion || psfuRow?.Servicio || 'Servicio de mantenimiento',
                    psfuRow,
                    gestionado,
                    diasHab,
                    rezagado,
                    enTolerancia
                };
                item.omisiones = detectarOmisionesAsesor(item);
                servicios.push(item);
            });
        }

        psfuActivos.forEach(r => {
            if (emparejadosIds.has(r._id)) return;
            const fRef = parseFecha(r.FechaCierre) || obtenerFechaBasePsfu(r);
            if (!perteneceCorte(fRef, anioNum, mesNum, corte)) return;

            const gestionado = esGestionado(r);
            const diasHab = calcularDiasHabilesSinDomingo(fRef);
            const rezagado = !gestionado && diasHab > TOLERANCIA_DIAS_HABILES;
            const enTolerancia = !gestionado && diasHab <= TOLERANCIA_DIAS_HABILES;

            const item = {
                tipoRegistro: tieneOrdenes ? 'sin_facturar' : 'solo_psfu',
                fechaDate: fRef,
                fechaDMY: dateToDMY(fRef),
                orden: r.OrdenReparacion || r.Folio || 'Sin orden',
                factura: r.Factura || '',
                asesorRaw: r.Asesor || '',
                asesorId: idAsesor(r.Asesor),
                asesorNom: nombreAsesor(r.Asesor),
                cliente: r.NombreExcel || r.Cliente || 'Sin nombre',
                vehiculo: r.Vehiculo || '—',
                vin: r.VIN || '',
                servicio: r.Servicio || '—',
                psfuRow: r,
                gestionado,
                diasHab,
                rezagado,
                enTolerancia
            };
            item.omisiones = detectarOmisionesAsesor(item);

            if (tieneOrdenes) {
                sinFacturar.push(item);
            } else if (esMantenimientoTexto(r.Servicio) || !r.Servicio) {
                servicios.push(item);
            }
        });

        return {
            tieneOrdenes,
            ultimaActOrdenes: mesOrdObj?.ultima_act || '',
            tieneSabana,
            servicios,
            sinFacturar
        };
    }
    // #endregion

    // #region 3. RENDERIZADO DE KPIS, ALERTAS DE OMISIONES, HISTORIAL DIARIO, ASESORES Y DETALLE
    function actualizarBadgeDockPsfu() {
        const hoy = new Date();
        const mesHoy = String(hoy.getMonth() + 1).padStart(2, '0');
        const anioHoy = String(hoy.getFullYear());
        const dataHoy = construirDatasetPsfuAdmin(anioHoy, mesHoy, 'MES');

        // Contar casos únicos con rezago > 2 días hábiles O con omisión de asesor
        const alertasUnicas = dataHoy.servicios.filter(s => s.rezagado || (s.omisiones && s.omisiones.length > 0)).length;
        const badge = document.getElementById('badgePsfuAdmin');
        if (badge) {
            badge.innerText = alertasUnicas;
            badge.classList.toggle('oculto', alertasUnicas <= 0);
        }
    }

    function renderizarPanelOmisiones(baseServicios, baseSinFact, buscar) {
        const chipsEl = document.getElementById('psfu-omisiones-chips');
        const pillEl = document.getElementById('psfu-omisiones-pill');
        const tbodyEl = document.getElementById('tbody-psfu-adm-omisiones');
        if (!tbodyEl) return;

        // Evaluar omisiones tanto en servicios conciliados/faltantes como en entregados sin facturar
        const universo = [...baseServicios, ...baseSinFact];
        const conOmisiones = universo.filter(s => Array.isArray(s.omisiones) && s.omisiones.length > 0);

        const conteos = {
            NO_ENTREGO: 0,
            SIN_CALIF: 0,
            SIN_OBS_CRITICO: 0,
            SIN_VIN: 0,
            SIN_SERVICIO: 0
        };
        conOmisiones.forEach(s => {
            s.omisiones.forEach(o => {
                if (conteos[o.codigo] !== undefined) conteos[o.codigo]++;
            });
        });

        if (pillEl) {
            pillEl.innerText = conOmisiones.length > 0
                ? `${conOmisiones.length} orden${conOmisiones.length === 1 ? '' : 'es'} con omisión`
                : '✓ Sin omisiones de asesores';
            pillEl.style.color = conOmisiones.length > 0 ? 'var(--color-error)' : 'var(--color-ok)';
        }

        if (chipsEl) {
            const defs = [
                { k: 'ALL', lbl: 'Todas', n: conOmisiones.length },
                { k: 'NO_ENTREGO', lbl: 'No entregó en Prepiking', n: conteos.NO_ENTREGO },
                { k: 'SIN_CALIF', lbl: 'Sin calificación', n: conteos.SIN_CALIF },
                { k: 'SIN_OBS_CRITICO', lbl: 'Molesto/Dudoso sin obs.', n: conteos.SIN_OBS_CRITICO },
                { k: 'SIN_VIN', lbl: 'Sin VIN', n: conteos.SIN_VIN },
                { k: 'SIN_SERVICIO', lbl: 'Sin motivo servicio', n: conteos.SIN_SERVICIO }
            ];
            chipsEl.innerHTML = `<span class="vp-chips-lbl">Filtrar omisión:</span>` + defs
                .filter(d => d.k === 'ALL' || d.n > 0)
                .map(d => `<button type="button" class="vp-modelo-chip ${filtroTipoOmision === d.k ? 'activo' : ''}" data-omision-tipo="${d.k}">
                    ${window.escapeHTML(d.lbl)} <span>${d.n}</span>
                </button>`).join('');
        }

        let filtradas = conOmisiones;
        if (filtroTipoOmision !== 'ALL') {
            filtradas = filtradas.filter(s => s.omisiones.some(o => o.codigo === filtroTipoOmision));
        }
        if (filtroDiaEspecifico) {
            filtradas = filtradas.filter(s => s.fechaDMY === filtroDiaEspecifico);
        }
        if (buscar) {
            filtradas = filtradas.filter(s => {
                const txt = [s.orden, s.factura, s.cliente, s.vehiculo, s.vin, s.asesorNom, ...s.omisiones.map(o => o.etiqueta)].join(' ').toLowerCase();
                return txt.includes(buscar);
            });
        }

        filtradas.sort((a, b) => {
            const critA = a.omisiones.some(o => o.severidad === 'err') ? 0 : 1;
            const critB = b.omisiones.some(o => o.severidad === 'err') ? 0 : 1;
            if (critA !== critB) return critA - critB;
            return (b.fechaDate?.getTime() || 0) - (a.fechaDate?.getTime() || 0);
        });

        if (filtradas.length === 0) {
            tbodyEl.innerHTML = `<tr><td colspan="6" style="padding:18px; color:var(--color-ok); font-weight:600;">✓ No se detectaron omisiones de asesores en este filtro.</td></tr>`;
            return;
        }

        tbodyEl.innerHTML = filtradas.map(s => {
            const esCrit = s.omisiones.some(o => o.severidad === 'err');
            const badgesHtml = s.omisiones.map(o =>
                `<span class="vp-badge ${o.severidad === 'err' ? 'vp-badge-err' : 'vp-badge-warn'}" style="margin:0 4px 4px 0;">${window.escapeHTML(o.etiqueta)}</span>`
            ).join('');
            const impactosHtml = s.omisiones.map(o => `• ${window.escapeHTML(o.impacto)}`).join('<br>');

            return `<tr style="${esCrit ? 'background:#fff7f7;' : 'background:#fffdf4;'}">
                <td><strong>${window.escapeHTML(s.fechaDMY || '—')}</strong></td>
                <td><strong>${window.escapeHTML(s.orden)}</strong>${s.factura ? `<div style="font-size:0.7rem; color:var(--texto-secundario);">${window.escapeHTML(s.factura)}</div>` : ''}</td>
                <td style="text-align:left; font-weight:700;">${window.escapeHTML(s.asesorNom)}</td>
                <td style="text-align:left;"><strong>${window.escapeHTML(s.cliente)}</strong><div style="font-size:0.71rem; color:var(--texto-secundario);">${window.escapeHTML(s.vehiculo)} · VIN: ${window.escapeHTML(s.vin || 'S/V')}</div></td>
                <td style="text-align:left;">${badgesHtml}</td>
                <td style="text-align:left; font-size:0.76rem; color:var(--texto-secundario); line-height:1.35;">${impactosHtml}</td>
            </tr>`;
        }).join('');
    }

    window.renderizarPsfuAdmin = function () {
        actualizarBadgeDockPsfu();

        const sec = document.getElementById('vista-psfu');
        if (!sec || sec.classList.contains('oculto')) return;

        const mes = document.getElementById('select-mes')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
        const anio = document.getElementById('select-anio')?.value || String(new Date().getFullYear());
        const asesorFil = document.getElementById('psfu-admin-asesor')?.value || 'ALL';
        const estatusFil = document.getElementById('psfu-admin-estatus')?.value || 'ALL';
        const buscar = (document.getElementById('psfu-admin-buscar')?.value || '').trim().toLowerCase();

        document.getElementById('btnPsfuAdminQ1')?.classList.toggle('pildora-activa', cortePsfuAdmin === 'Q1');
        document.getElementById('btnPsfuAdminQ2')?.classList.toggle('pildora-activa', cortePsfuAdmin === 'Q2');
        document.getElementById('btnPsfuAdminMes')?.classList.toggle('pildora-activa', cortePsfuAdmin === 'MES');

        const data = construirDatasetPsfuAdmin(anio, mes, cortePsfuAdmin);

        const baseServicios = asesorFil === 'ALL'
            ? data.servicios
            : data.servicios.filter(s => s.asesorId === asesorFil);
        const baseSinFact = asesorFil === 'ALL'
            ? data.sinFacturar
            : data.sinFacturar.filter(s => s.asesorId === asesorFil);

        // Calcular KPIs
        const totalServ = baseServicios.length;
        const cContactados = baseServicios.filter(s => s.gestionado).length;
        const cTolerancia = baseServicios.filter(s => s.enTolerancia).length;
        const cRezagados = baseServicios.filter(s => s.rezagado).length;
        const cFaltanPsfu = baseServicios.filter(s => s.tipoRegistro === 'falta_psfu').length;
        const cSinFact = baseSinFact.length;

        const universoOmisiones = [...baseServicios, ...baseSinFact];
        const cTotalOmisiones = universoOmisiones.filter(s => s.omisiones && s.omisiones.length > 0).length;
        const cDatosOmitidos = universoOmisiones.filter(s =>
            s.omisiones && s.omisiones.some(o => o.codigo !== 'NO_ENTREGO')
        ).length;

        const pctAvance = totalServ > 0 ? Math.round((cContactados / totalServ) * 100) : 0;
        const enTiempoCount = cContactados + cTolerancia;
        const pctPuntualidad = totalServ > 0 ? Math.round((enTiempoCount / totalServ) * 100) : 100;

        let sumaNps = 0, cntNps = 0, cMolesto = 0, cLavMalo = 0, cAtMala = 0;
        baseServicios.forEach(s => {
            if (!s.psfuRow) return;
            if (s.psfuRow.NPS !== '' && s.psfuRow.NPS !== null && s.psfuRow.NPS !== undefined && !isNaN(Number(s.psfuRow.NPS))) {
                sumaNps += Number(s.psfuRow.NPS);
                cntNps++;
            }
            if (esMolesto(s.psfuRow)) cMolesto++;
            if (esLavMalo(s.psfuRow)) cLavMalo++;
            if (esAtMala(s.psfuRow)) cAtMala++;
        });
        const promNps = cntNps > 0 ? (sumaNps / cntNps).toFixed(1) : '—';

        // Pintar KPIs
        document.getElementById('psfu-adm-avance').innerText = `${cContactados} / ${totalServ}`;
        const elPct = document.getElementById('psfu-adm-pct');
        elPct.innerText = `${pctAvance}%`;
        elPct.className = `kpi-pct-pill ${pctAvance >= 80 ? 'pct-ok' : ''}`;
        document.getElementById('psfu-adm-avance-sub').innerText = data.tieneOrdenes
            ? `${totalServ} servicios facturados · ${totalServ - cFaltanPsfu} en PSFU`
            : `Sin ordenes.xls en ${mes}/${anio} (mostrando entregas PSFU)`;

        const elPunt = document.getElementById('psfu-adm-puntualidad');
        elPunt.innerText = `${pctPuntualidad}%`;
        elPunt.style.color = cRezagados === 0 ? 'var(--color-ok)' : (pctPuntualidad >= 80 ? 'var(--color-alerta)' : 'var(--color-error)');
        document.getElementById('psfu-adm-tol').innerText = cTolerancia;
        document.getElementById('psfu-adm-rez').innerText = cRezagados;

        const elNps = document.getElementById('psfu-adm-nps');
        elNps.innerText = promNps;
        elNps.style.color = cntNps === 0 ? 'var(--texto-principal)' : (Number(promNps) >= 9 ? 'var(--color-ok)' : (Number(promNps) >= 7 ? 'var(--color-alerta)' : 'var(--color-error)'));
        document.getElementById('psfu-adm-molesto').innerText = cMolesto;
        document.getElementById('psfu-adm-lavmalo').innerText = cLavMalo;
        document.getElementById('psfu-adm-atmalo').innerText = cAtMala;

        const elOm = document.getElementById('psfu-adm-omisiones');
        if (elOm) {
            elOm.innerText = cTotalOmisiones;
            elOm.style.color = cTotalOmisiones > 0 ? 'var(--color-error)' : 'var(--color-ok)';
        }
        document.getElementById('psfu-adm-faltan').innerText = cFaltanPsfu;
        const elDatosOm = document.getElementById('psfu-adm-datos-omit');
        if (elDatosOm) elDatosOm.innerText = cDatosOmitidos;
        document.getElementById('psfu-adm-sinfact').innerText = cSinFact;

        // Resaltar KPI activo
        document.querySelectorAll('#vista-psfu .admin-kpi-box[data-psfu-adm-filter]').forEach(card => {
            const f = card.dataset.psfuAdmFilter;
            const act = f === estatusFil;
            card.classList.toggle('kpi-activo', act && f === 'ALL');
            card.classList.toggle('kpi-activo-error', act && f !== 'ALL');
        });

        // Barra de estado de sincronización
        const syncMeta = document.getElementById('psfu-adm-sync-meta');
        if (syncMeta) {
            const etQ = cortePsfuAdmin === 'Q1' ? '1 al 15 (Envío 16)' : (cortePsfuAdmin === 'Q2' ? '16 al 31 (Envío 1)' : 'Mes completo');
            const pOrd = data.tieneOrdenes
                ? `<span class="status-pill" style="color:var(--color-ok);">✓ Órdenes (${window.escapeHTML(data.ultimaActOrdenes || 'activas')})</span>`
                : `<span class="status-pill" style="color:var(--color-error);">⚠ Sube ordenes.xls en Rentabilidad para ${mes}/${anio}</span>`;
            const pSab = data.tieneSabana
                ? `<span class="status-pill" style="color:var(--color-ok);">✓ Sábana (${facturasMtoSabanaMap.size} facturas mto.)</span>`
                : `<span class="status-pill" style="color:var(--color-alerta);">⚠ Sin Sábana en Firestore</span>`;
            syncMeta.innerHTML = `<span class="status-pill">${etQ} · ${mes}/${anio}</span> <span class="status-pill">Tolerancia: ≤ 2 días háb. (L–S)</span> ${pOrd} ${pSab}`;
        }

        const btnLimpDia = document.getElementById('btnPsfuAdmLimpiarDia');
        if (btnLimpDia) {
            btnLimpDia.classList.toggle('oculto', !filtroDiaEspecifico);
            if (filtroDiaEspecifico) btnLimpDia.innerText = `✕ Quitar filtro día (${filtroDiaEspecifico})`;
        }

        // Panel dedicado de Alertas de Omisiones de Asesores
        renderizarPanelOmisiones(baseServicios, baseSinFact, buscar);

        // 1) Tabla Cumplimiento Diario
        const porDia = new Map();
        baseServicios.forEach(s => {
            const k = s.fechaDMY || 'Sin fecha';
            if (!porDia.has(k)) {
                porDia.set(k, {
                    fechaDMY: k,
                    ts: s.fechaDate ? s.fechaDate.getTime() : 0,
                    diasHab: s.diasHab,
                    total: 0,
                    contactados: 0,
                    pendientes: 0,
                    rezagados: 0,
                    sumaNps: 0,
                    cntNps: 0
                });
            }
            const g = porDia.get(k);
            g.total++;
            if (s.gestionado) g.contactados++;
            else g.pendientes++;
            if (s.rezagado) g.rezagados++;
            if (s.psfuRow && s.psfuRow.NPS !== '' && s.psfuRow.NPS !== undefined && !isNaN(Number(s.psfuRow.NPS))) {
                g.sumaNps += Number(s.psfuRow.NPS);
                g.cntNps++;
            }
        });

        const diasArr = Array.from(porDia.values()).sort((a, b) => b.ts - a.ts);
        const tbDiario = document.getElementById('tbody-psfu-adm-diario');
        if (tbDiario) {
            if (diasArr.length === 0) {
                tbDiario.innerHTML = `<tr><td colspan="7" style="padding:18px; color:var(--texto-secundario);">Sin servicios registrados en este corte.</td></tr>`;
            } else {
                tbDiario.innerHTML = diasArr.map(d => {
                    let estBadge = `<span class="vp-badge vp-badge-ok">✓ Cumplido</span>`;
                    if (d.rezagados > 0) estBadge = `<span class="vp-badge vp-badge-err">⚠ Rezagado (${d.rezagados})</span>`;
                    else if (d.pendientes > 0) estBadge = `<span class="vp-badge vp-badge-info">⏳ En tolerancia</span>`;
                    const npsDia = d.cntNps > 0 ? (d.sumaNps / d.cntNps).toFixed(1) : '—';
                    const selRow = filtroDiaEspecifico === d.fechaDMY ? 'background:#faf4e1;' : '';
                    return `<tr style="cursor:pointer; ${selRow}" onclick="window.filtrarDiaPsfuAdmin('${window.escapeHTML(d.fechaDMY)}')" title="Clic para ver los servicios de este día">
                        <td><strong>${window.escapeHTML(d.fechaDMY)}</strong></td>
                        <td>${d.total}</td>
                        <td style="color:var(--color-ok); font-weight:700;">${d.contactados}</td>
                        <td style="color:${d.pendientes > 0 ? 'var(--color-alerta)' : 'var(--texto-secundario)'}; font-weight:700;">${d.pendientes}</td>
                        <td>${d.diasHab}d</td>
                        <td>${estBadge}</td>
                        <td><strong>${npsDia}</strong></td>
                    </tr>`;
                }).join('');
            }
        }

        // 2) Tabla Comparativa por Asesor (incluye columna Omisiones)
        const porAsesor = new Map();
        baseServicios.forEach(s => {
            const k = s.asesorNom || 'Sin asesor';
            if (!porAsesor.has(k)) {
                porAsesor.set(k, { nombre: k, total: 0, cont: 0, rez: 0, omisiones: 0, alertas: 0, sumaNps: 0, cntNps: 0 });
            }
            const a = porAsesor.get(k);
            a.total++;
            if (s.gestionado) a.cont++;
            if (s.rezagado) a.rez++;
            if (s.omisiones && s.omisiones.length > 0) a.omisiones++;
            if (s.psfuRow && esAlertaCalidad(s.psfuRow)) a.alertas++;
            if (s.psfuRow && s.psfuRow.NPS !== '' && s.psfuRow.NPS !== undefined && !isNaN(Number(s.psfuRow.NPS))) {
                a.sumaNps += Number(s.psfuRow.NPS);
                a.cntNps++;
            }
        });

        const tbAses = document.getElementById('tbody-psfu-adm-asesores');
        if (tbAses) {
            const listaA = Array.from(porAsesor.values()).sort((a, b) => b.total - a.total);
            if (listaA.length === 0) {
                tbAses.innerHTML = `<tr><td colspan="8" style="padding:18px; color:var(--texto-secundario);">Sin datos por asesor en este corte.</td></tr>`;
            } else {
                tbAses.innerHTML = listaA.map(a => {
                    const p = a.total > 0 ? Math.round((a.cont / a.total) * 100) : 0;
                    const npsA = a.cntNps > 0 ? (a.sumaNps / a.cntNps).toFixed(1) : '—';
                    return `<tr>
                        <td style="text-align:left; font-weight:700;">${window.escapeHTML(a.nombre)}</td>
                        <td>${a.total}</td>
                        <td style="color:var(--color-ok); font-weight:700;">${a.cont}</td>
                        <td style="font-weight:700; color:${p >= 80 ? 'var(--color-ok)' : 'var(--color-alerta)'};">${p}%</td>
                        <td style="color:${a.rez > 0 ? 'var(--color-error)' : 'var(--texto-secundario)'}; font-weight:700;">${a.rez}</td>
                        <td style="color:${a.omisiones > 0 ? 'var(--color-error)' : 'var(--color-ok)'}; font-weight:700;">${a.omisiones}</td>
                        <td><strong>${npsA}</strong></td>
                        <td style="color:${a.alertas > 0 ? 'var(--color-error)' : 'var(--color-ok)'}; font-weight:700;">${a.alertas}</td>
                    </tr>`;
                }).join('');
            }
        }

        // 3) Tabla de Detalle
        let listaDetalle = estatusFil === 'SIN_FACTURAR' ? baseSinFact : baseServicios;
        if (estatusFil === 'OMISIONES_ASESOR') listaDetalle = universoOmisiones.filter(s => s.omisiones && s.omisiones.length > 0);
        else if (estatusFil === 'REZAGADOS') listaDetalle = baseServicios.filter(s => s.rezagado);
        else if (estatusFil === 'TOLERANCIA') listaDetalle = baseServicios.filter(s => s.enTolerancia);
        else if (estatusFil === 'CONTACTADOS') listaDetalle = baseServicios.filter(s => s.gestionado);
        else if (estatusFil === 'FALTAN_PSFU') listaDetalle = baseServicios.filter(s => s.tipoRegistro === 'falta_psfu');
        else if (estatusFil === 'ALERTAS') listaDetalle = baseServicios.filter(s => s.psfuRow && esAlertaCalidad(s.psfuRow));

        if (filtroDiaEspecifico) {
            listaDetalle = listaDetalle.filter(s => s.fechaDMY === filtroDiaEspecifico);
        }

        if (buscar) {
            listaDetalle = listaDetalle.filter(s => {
                const txt = [s.orden, s.factura, s.cliente, s.vehiculo, s.vin, s.asesorNom, s.servicio, s.psfuRow?.Comentario_PFSU, s.psfuRow?.Area_Mejora].join(' ').toLowerCase();
                return txt.includes(buscar);
            });
        }

        listaDetalle = [...listaDetalle].sort((a, b) => {
            const pA = a.rezagado ? 0 : (a.tipoRegistro === 'falta_psfu' ? 1 : ((a.omisiones?.length || 0) > 0 ? 2 : (a.gestionado ? 4 : 3)));
            const pB = b.rezagado ? 0 : (b.tipoRegistro === 'falta_psfu' ? 1 : ((b.omisiones?.length || 0) > 0 ? 2 : (b.gestionado ? 4 : 3)));
            if (pA !== pB) return pA - pB;
            return (b.fechaDate?.getTime() || 0) - (a.fechaDate?.getTime() || 0);
        });

        const countEl = document.getElementById('psfu-adm-detalle-count');
        if (countEl) countEl.innerText = `${listaDetalle.length} registro${listaDetalle.length === 1 ? '' : 's'}`;

        const tbDet = document.getElementById('tbody-psfu-adm-detalle');
        if (tbDet) {
            if (listaDetalle.length === 0) {
                tbDet.innerHTML = `<tr><td colspan="9" style="padding:20px; color:var(--texto-secundario);">Sin registros para el filtro seleccionado.</td></tr>`;
                return;
            }

            tbDet.innerHTML = listaDetalle.map(s => {
                const r = s.psfuRow;

                let concilHtml = `<span class="vp-badge vp-badge-ok">✓ Facturado · PSFU</span>`;
                if (s.tipoRegistro === 'falta_psfu') concilHtml = `<span class="vp-badge vp-badge-err">🚨 No entregó asesor</span>`;
                else if (s.tipoRegistro === 'sin_facturar') concilHtml = `<span class="vp-badge vp-badge-warn">⏳ Sin facturar</span>`;
                else if (s.tipoRegistro === 'solo_psfu') concilHtml = `<span class="vp-badge vp-badge-neu">Solo PSFU</span>`;

                if (s.omisiones && s.omisiones.length > 0 && s.tipoRegistro !== 'falta_psfu') {
                    concilHtml += `<div style="margin-top:3px;"><span class="vp-badge vp-badge-warn">${s.omisiones.length} omisión${s.omisiones.length > 1 ? 'es' : ''}</span></div>`;
                }

                let estadoPsfuHtml = `<span class="vp-badge vp-badge-err">Sin registro</span>`;
                if (r) {
                    if (esContactadoSi(r)) estadoPsfuHtml = `<span class="vp-badge vp-badge-ok">✓ Contactado</span>`;
                    else if (esContactadoNo(r)) estadoPsfuHtml = `<span class="vp-badge vp-badge-warn">No contestó</span>`;
                    else estadoPsfuHtml = `<span class="vp-badge vp-badge-neu">Pendiente</span>`;
                }

                let puntHtml = `<span class="vp-badge vp-badge-ok">✓ A tiempo</span>`;
                if (s.rezagado) puntHtml = `<span class="vp-badge vp-badge-err">⚠ Rezagado (${s.diasHab}d háb.)</span>`;
                else if (s.enTolerancia) puntHtml = `<span class="vp-badge vp-badge-info">⏳ Tolerancia (${s.diasHab}d háb.)</span>`;

                const npsVal = r && r.NPS !== '' && r.NPS !== undefined ? r.NPS : '—';
                const npsColor = npsVal === '—' ? 'var(--texto-secundario)' : (Number(npsVal) >= 9 ? 'var(--color-ok)' : (Number(npsVal) >= 7 ? 'var(--color-alerta)' : 'var(--color-error)'));

                const comParts = [];
                if (r?.Comentario_PFSU) comParts.push(window.escapeHTML(r.Comentario_PFSU));
                if (r?.Area_Mejora) comParts.push(`<strong>Mejora:</strong> ${window.escapeHTML(r.Area_Mejora)}`);
                if (r?.Comentarios_NPS) comParts.push(`<strong>NPS:</strong> ${window.escapeHTML(r.Comentarios_NPS)}`);
                const comHtml = comParts.length > 0 ? comParts.join('<br>') : `<span style="color:var(--texto-secundario);">—</span>`;

                const rowBg = s.rezagado || s.tipoRegistro === 'falta_psfu' ? 'background:#fff7f7;' : '';

                return `<tr style="${rowBg}">
                    <td><strong>${window.escapeHTML(s.fechaDMY || '—')}</strong></td>
                    <td><strong>${window.escapeHTML(s.orden)}</strong>${s.factura ? `<div style="font-size:0.7rem; color:var(--texto-secundario);">${window.escapeHTML(s.factura)}</div>` : ''}</td>
                    <td style="text-align:left; font-weight:600;">${window.escapeHTML(s.asesorNom)}</td>
                    <td style="text-align:left;"><strong>${window.escapeHTML(s.cliente)}</strong><div style="font-size:0.71rem; color:var(--texto-secundario);">${window.escapeHTML(s.vehiculo)} · ${window.escapeHTML(s.servicio)}</div></td>
                    <td>${concilHtml}</td>
                    <td>${estadoPsfuHtml}</td>
                    <td>${puntHtml}</td>
                    <td style="font-weight:700; color:${npsColor};">${window.escapeHTML(String(npsVal))}</td>
                    <td style="text-align:left; font-size:0.77rem; line-height:1.35;">${comHtml}</td>
                </tr>`;
            }).join('');
        }
    };

    window.filtrarDiaPsfuAdmin = function (fechaDMY) {
        filtroDiaEspecifico = filtroDiaEspecifico === fechaDMY ? '' : fechaDMY;
        window.renderizarPsfuAdmin();
    };
    // #endregion

    // #region 4. LISTENERS EN TIEMPO REAL Y EVENTOS DE INTERFAZ
    function extraerMtoDeSnap(filas, asesor) {
        const res = [];
        if (!Array.isArray(filas)) return res;
        filas.forEach(r => {
            if (!r) return;
            const cl = String(r.CLASIFICACION || r.clasificacion || '').toUpperCase();
            if (!cl.includes('MANTENIMIENTO')) return;
            const fac = String(r['NO.FACTURA'] || r.NO_FACTURA || r.factura || '').trim().toUpperCase();
            if (!fac) return;
            res.push({
                factura: fac,
                asesor,
                descripcion: String(r.DESCRIPCION || r.descripcion || '').trim()
            });
        });
        return res;
    }

    document.addEventListener('DOMContentLoaded', () => {
        let timerPsfuSync = null;
        let psfuActivado = false;
        const programarRenderPsfu = () => {
            if (timerPsfuSync) clearTimeout(timerPsfuSync);
            timerPsfuSync = setTimeout(() => window.renderizarPsfuAdmin(), 45);
        };

        window.activarVistaPsfu = function () {
            if (psfuActivado) {
                programarRenderPsfu();
                return;
            }
            psfuActivado = true;

            if (window.DataHub) {
                window.DataHub.subscribe('historial_completado', (val) => {
                    rawHistorialPsfu = val || {};
                    programarRenderPsfu();
                });
                window.DataHub.subscribe('ordenes_facturadas_detalle', (val) => {
                    rawOrdenesFactPorMes = val || {};
                    programarRenderPsfu();
                });
                window.DataHub.subscribe('comisiones_app', ({ docs }) => {
                    if (!docs) return;
                    const mapa = new Map();
                    const detalleDoc = (docs.servicios_facturas_detalle && typeof docs.servicios_facturas_detalle === 'object')
                        ? docs.servicios_facturas_detalle
                        : null;

                    Object.entries(docs).forEach(([id, d]) => {
                        if (id.startsWith('snap_crudo_') && Array.isArray(d)) {
                            extraerMtoDeSnap(d, id.replace('snap_crudo_', '')).forEach(it => {
                                const k = normFactura(it.factura);
                                if (k && !mapa.has(k)) mapa.set(k, it);
                            });
                        }
                    });

                    if (detalleDoc) {
                        Object.entries(detalleDoc).forEach(([ase, lista]) => {
                            if (!Array.isArray(lista)) return;
                            lista.forEach(it => {
                                const k = normFactura(it.factura);
                                if (k) mapa.set(k, { ...it, asesor: it.asesor || ase });
                            });
                        });
                    }

                    facturasMtoSabanaMap = mapa;
                    programarRenderPsfu();
                });
            }

            if (window.appPython) {
                window.refrescarPsfuAgregados = () => window.appPython.database().ref('psfu_agregados').once('value')
                    .then((snap) => {
                        rawAgregadosPsfu = snap.val() || {};
                        programarRenderPsfu();
                    })
                    .catch((err) => console.error('Error PSFU psfu_agregados:', err));

                window.refrescarPsfuAgregados();
                if (window.HyundaiSync && typeof window.HyundaiSync.createPeriodicPoller === 'function') {
                    window.HyundaiSync.createPeriodicPoller({
                        intervalMs: 90000,
                        immediate: false,
                        onTick: () => window.refrescarPsfuAgregados()
                    }).start();
                } else {
                    setInterval(() => {
                        if (document.visibilityState !== 'hidden') window.refrescarPsfuAgregados();
                    }, 90000);
                }
            }
        };

        // Activar en segundo plano tras pintar el Dashboard para actualizar el badge rojo de PSFU sin frenar el arranque
        setTimeout(() => {
            if (!psfuActivado) window.activarVistaPsfu();
        }, 2800);

        document.getElementById('btnPsfuAdminQ1')?.addEventListener('click', () => {
            cortePsfuAdmin = 'Q1';
            filtroDiaEspecifico = '';
            window.renderizarPsfuAdmin();
        });
        document.getElementById('btnPsfuAdminQ2')?.addEventListener('click', () => {
            cortePsfuAdmin = 'Q2';
            filtroDiaEspecifico = '';
            window.renderizarPsfuAdmin();
        });
        document.getElementById('btnPsfuAdminMes')?.addEventListener('click', () => {
            cortePsfuAdmin = 'MES';
            filtroDiaEspecifico = '';
            window.renderizarPsfuAdmin();
        });

        document.getElementById('psfu-admin-asesor')?.addEventListener('change', window.renderizarPsfuAdmin);
        document.getElementById('psfu-admin-estatus')?.addEventListener('change', window.renderizarPsfuAdmin);
        document.getElementById('psfu-admin-buscar')?.addEventListener('input', window.renderizarPsfuAdmin);

        document.getElementById('btnPsfuAdmLimpiarDia')?.addEventListener('click', () => {
            filtroDiaEspecifico = '';
            window.renderizarPsfuAdmin();
        });

        document.getElementById('psfu-omisiones-chips')?.addEventListener('click', (e) => {
            const chip = e.target.closest('.vp-modelo-chip[data-omision-tipo]');
            if (!chip) return;
            const tipo = chip.dataset.omisionTipo || 'ALL';
            filtroTipoOmision = filtroTipoOmision === tipo ? 'ALL' : tipo;
            window.renderizarPsfuAdmin();
        });

        document.querySelectorAll('#vista-psfu .admin-kpi-box[data-psfu-adm-filter]').forEach(card => {
            card.addEventListener('click', () => {
                const sel = document.getElementById('psfu-admin-estatus');
                const target = card.dataset.psfuAdmFilter || 'ALL';
                if (sel) sel.value = (sel.value === target && target !== 'ALL') ? 'ALL' : target;
                window.renderizarPsfuAdmin();
            });
        });
    });
    // #endregion
})();
