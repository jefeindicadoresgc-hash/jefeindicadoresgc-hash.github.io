(() => {
    'use strict';

    const getM = () => window.MKPI;

    const PARTICIPANTES_CATALOGO = {
        'admin:main':       { id: 'admin:main',       nombre: 'Erick · KPI',           corto: 'Erick',       rol: 'admin',       badge: 'Gerencia' },
        'taller:jefe':      { id: 'taller:jefe',      nombre: 'Jefe de Taller',        corto: 'Jefe Taller', rol: 'jefe',        badge: 'Alerta' },
        'taller:daniel':    { id: 'taller:daniel',    nombre: 'Daniel · Técnico',      corto: 'Daniel',      rol: 'tecnico',     badge: 'Alerta Bahía' },
        'taller:jorge':     { id: 'taller:jorge',     nombre: 'Jorge · Técnico',       corto: 'Jorge',       rol: 'tecnico',     badge: 'Alerta Bahía' },
        'taller:luis':      { id: 'taller:luis',      nombre: 'Luis · Técnico',        corto: 'Luis',        rol: 'tecnico',     badge: 'Alerta Bahía' },
        'asesor:jared':     { id: 'asesor:jared',     nombre: 'Luis Jared · Asesor',   corto: 'Luis Jared',  rol: 'asesor',      badge: 'Asesor' },
        'asesor:eugenia':   { id: 'asesor:eugenia',   nombre: 'Eugenia · Asesora',     corto: 'Eugenia',     rol: 'asesor',      badge: 'Asesora' },
        'citas:control':    { id: 'citas:control',    nombre: 'Control de Citas',      corto: 'Citas',       rol: 'citas',       badge: 'Citas' },
        'refacciones:area': { id: 'refacciones:area', nombre: 'Refacciones',           corto: 'Refacciones', rol: 'refacciones', badge: 'Almacén' }
    };

    const CHIPS_GERENCIA = [
        '¿Cómo vamos con esta unidad? Confirmen avance.',
        'Cliente pregunta hora de entrega, dar prioridad.',
        'Confirmar si falta refacción o autorización.',
        'Favor de avisar al cliente el estatus real.',
        'Revisemos esta unidad juntos en bahía.'
    ];

    const TECNICOS_IDS = ['taller:daniel', 'taller:jorge', 'taller:luis'];

    const chatState = {
        conversaciones: {},
        unidadActiva: null,
        unidadKeyActiva: '',
        participantesSel: new Set(),
        alertaPrioritaria: true,
        mensajesVistosIds: new Set(),
        fxDisparadosIds: new Set(),
        fxToolbarCtrl: null,
        cargaInicialLista: false,
        reconocimientoVoz: null,
        hubTab: 'activos'
    };

    function haptic(ms = 10) {
        try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
    }

    function chimeNotificacion() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            [740, 987.77].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                const t0 = ctx.currentTime + i * 0.12;
                gain.gain.setValueAtTime(0.001, t0);
                gain.gain.exponentialRampToValueAtTime(0.11, t0 + 0.025);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.30);
            });
        } catch {}
    }

    function sanitizarKey(raw) {
        return String(raw || '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_|_$/g, '')
            .slice(0, 64);
    }

    function construirUnidadKey(u) {
        if (!u) return '';
        if (u.unidadKey) return sanitizarKey(u.unidadKey);
        const fol = String(u.Folio || u.folio || u.key || '').trim();
        if (fol) return `U_${sanitizarKey(fol)}`;
        const pl = String(u.Placas || u.placas || '').trim();
        if (pl && pl !== 'S/P' && pl !== '—') return `P_${sanitizarKey(pl)}`;
        return `C_${sanitizarKey(u.Cliente || u.cliente || Date.now())}`;
    }

    function detectarAsesorId(raw) {
        const up = String(raw || '').toUpperCase();
        if (up.includes('EUGENIA')) return 'asesor:eugenia';
        if (up.includes('JARED')) return 'asesor:jared';
        return '';
    }

    function detectarTecnicoId(raw) {
        const low = String(raw || '').trim().toLowerCase();
        if (!low) return '';
        if (low.includes('daniel')) return 'taller:daniel';
        if (low.includes('jorge')) return 'taller:jorge';
        if (low.includes('luis')) return 'taller:luis';
        return '';
    }

    function nombreParticipante(id) {
        return PARTICIPANTES_CATALOGO[id]?.nombre || id;
    }

    function nombreCortoParticipante(id) {
        return PARTICIPANTES_CATALOGO[id]?.corto || id;
    }

    function normalizarUnidad(u) {
        const M = getM();
        const raw = u?.raw || u || {};
        const folio = String(u?.folio || raw.Folio || raw.folio || u?.key || raw.key || '').trim();
        const cliente = String(u?.cliente || u?.Cliente || raw.Cliente || raw.cliente || 'Cliente').replace(/^⚡\s*/, '').trim();
        const vehiculo = String(u?.vehiculo || u?.Vehiculo || raw.Vehiculo || raw.vehiculo || 'Unidad').trim();
        const placas = String(u?.placas || u?.Placas || raw.Placas || raw.placas || 'S/P').trim();
        const asesorRaw = u?.asesor || u?.Asesor || u?.asesorNombre || raw.Asesor || raw.asesor || '';
        const tecnicoRaw = u?.tecnicoRaw || raw.tecnico || u?.tecnico || u?.tecnicoNombre || '';
        const servicio = String(u?.servicio || u?.Servicio || raw.Servicio || raw.servicio || '').trim();
        const asesorId = u?.asesorId || detectarAsesorId(asesorRaw);
        const tecnicoId = u?.tecnicoId || detectarTecnicoId(tecnicoRaw);
        const unidadKey = construirUnidadKey({ unidadKey: u?.unidadKey, Folio: folio, Placas: placas, Cliente: cliente });

        return {
            unidadKey,
            folio,
            cliente,
            vehiculo: M ? M.modeloCorto(vehiculo) : vehiculo,
            vehiculoCompleto: vehiculo,
            placas,
            asesorNombre: asesorId ? nombreCortoParticipante(asesorId) : (M ? M.normAsesor(asesorRaw) : (asesorRaw || 'Sin asesor')),
            asesorId,
            tecnicoNombre: tecnicoId ? nombreCortoParticipante(tecnicoId) : (String(tecnicoRaw || '').split('·')[0].trim() || 'Sin técnico'),
            tecnicoId,
            servicio,
            estadoTaller: String(raw.estado_taller || u?.tipo || '').toUpperCase()
        };
    }

    function obtenerConteoConversacion(unidadKey) {
        const conv = chatState.conversaciones[unidadKey];
        if (!conv || !conv.mensajes) return { total: 0, noLeidos: 0, ultimoTs: 0 };
        const msgs = Object.values(conv.mensajes).filter(Boolean);
        const noLeidos = msgs.filter(m => m.de !== 'admin:main' && !(m.leidoPor && m.leidoPor['admin:main'])).length;
        const ultimoTs = conv.meta?.ultimoTs || (msgs.length ? Math.max(...msgs.map(m => m.ts || 0)) : 0);
        return { total: msgs.length, noLeidos, ultimoTs };
    }

    function obtenerTotalNoLeidosGlobal() {
        return Object.keys(chatState.conversaciones).reduce((acc, k) => acc + obtenerConteoConversacion(k).noLeidos, 0);
    }

    function actualizarBadgesComunicacion() {
        const M = getM();
        if (!M) return;
        const noLeidos = obtenerTotalNoLeidosGlobal();
        const badgeTxt = noLeidos > 9 ? '9+' : String(noLeidos);
        ['hdrChatBadge', 'fabChatBadge', 'homeChatBadge'].forEach(id => {
            const el = M.$(id);
            if (!el) return;
            el.textContent = badgeTxt;
            el.classList.toggle('oculto', noLeidos === 0);
        });
        const activosCnt = obtenerUnidadesActivasParaChat().length;
        M.setTxt('homeChatResumen', noLeidos > 0
            ? `${noLeidos} respuesta(s) nueva(s) · ${activosCnt} unidades en taller`
            : `${activosCnt} unidades en taller · Jefe, Técnico y Asesor`);
    }

    // #region 1. BANNER DE NOTIFICACIÓN PUSH IN-APP
    function mostrarPushBanner({ titulo, sub, texto, unidadKey }) {
        const M = getM();
        const banner = M?.$('mPushBanner');
        if (!banner) return;
        M.setTxt('mPushTitle', titulo);
        M.setTxt('mPushSub', sub);
        M.setTxt('mPushText', texto);
        banner.dataset.unidadKey = unidadKey || '';
        banner.classList.add('visible');
        chimeNotificacion();
        haptic([18, 40, 18]);

        clearTimeout(banner._timer);
        banner._timer = setTimeout(() => banner.classList.remove('visible'), 5200);
    }
    // #endregion

    // #region 2. SUSCRIPCIÓN REALTIME FIREBASE (`conversaciones_unidad`)
    function iniciarComunicacionRealtime() {
        const M = getM();
        if (!M?.fb?.dbPython) return;

        // Presencia en vivo de Gerencia KPI (móvil)
        const presRef = M.fb.dbPython.ref('presencia_usuarios/admin:main');
        const publicarPresMob = () => {
            presRef.update({
                online: true,
                nombre: 'Erick · Gerencia KPI',
                ts: Date.now(),
                hora: M.horaAhora(),
                origen: 'kpi_movil'
            }).catch(() => {});
        };
        try { presRef.onDisconnect().update({ online: false }); } catch (_) { /* noop */ }
        publicarPresMob();
        setInterval(() => {
            if (document.visibilityState !== 'hidden') publicarPresMob();
        }, 60000);

        M.fb.dbPython.ref('conversaciones_unidad').limitToLast(50).on('value', (snap) => {
            const prev = chatState.conversaciones || {};
            const next = snap.val() || {};
            chatState.conversaciones = next;

            // Detectar nuevos mensajes entrantes de otros roles para lanzar notificación tipo app nativa
            if (chatState.cargaInicialLista) {
                Object.entries(next).forEach(([uKey, conv]) => {
                    if (!conv || !conv.mensajes) return;
                    const prevMsgs = prev[uKey]?.mensajes || {};
                    Object.entries(conv.mensajes).forEach(([mId, msg]) => {
                        if (!msg || prevMsgs[mId] || chatState.mensajesVistosIds.has(mId)) return;
                        chatState.mensajesVistosIds.add(mId);
                        if (msg.de && msg.de !== 'admin:main') {
                            if (msg.tipoFx && !chatState.fxDisparadosIds.has(mId)) {
                                chatState.fxDisparadosIds.add(mId);
                                window.LepaMessengerFX?.triggerIncomingFx(msg);
                            }
                            const abiertaEsta = chatState.unidadKeyActiva === uKey && !M.$('chatSheetBackdrop')?.classList.contains('oculto');
                            if (abiertaEsta) {
                                marcarMensajesLeidosPorAdmin(uKey);
                            } else if (msg.tipoFx !== 'zumbido') {
                                const meta = conv.meta || {};
                                mostrarPushBanner({
                                    titulo: `${msg.deNombre || 'Equipo'} respondió`,
                                    sub: [meta.vehiculo, meta.placas, meta.cliente].filter(Boolean).join(' · ') || 'Conversación de unidad',
                                    texto: msg.texto || '',
                                    unidadKey: uKey
                                });
                            }
                            window.LepaMessengerFX?.notifySystem(`LEPA · ${msg.deNombre || 'Equipo'}`, msg.texto || 'Nuevo mensaje');
                        }
                    });
                });
            } else {
                Object.values(next).forEach(conv => {
                    Object.keys(conv?.mensajes || {}).forEach(mId => {
                        chatState.mensajesVistosIds.add(mId);
                        chatState.fxDisparadosIds.add(mId);
                    });
                });
                chatState.cargaInicialLista = true;
            }

            actualizarBadgesComunicacion();

            if (!M.$('chatSheetBackdrop')?.classList.contains('oculto') && chatState.unidadKeyActiva) {
                renderMensajesChatActivo();
            }
            if (!M.$('hubChatBackdrop')?.classList.contains('oculto')) {
                renderHubConversaciones();
            }
            // Refrescar badges en tarjetas visibles
            if (M.state.vista === 'inicio') M.renderInicio?.();
            else if (M.state.vista === 'taller') M.renderTaller?.();
            else if (M.state.vista === 'citas') {
                if (M.state.subVista.citas === 'prepiking') M.renderPrepiking?.();
                else if (M.state.subVista.citas === 'citas') M.renderCitas?.();
            }
        });
    }

    function marcarMensajesLeidosPorAdmin(unidadKey) {
        const M = getM();
        if (!unidadKey || !M?.fb?.dbPython) return;
        const conv = chatState.conversaciones[unidadKey];
        if (!conv || !conv.mensajes) return;
        const updates = {};
        const now = Date.now();
        const hora = M.horaAhora();
        Object.entries(conv.mensajes).forEach(([mId, msg]) => {
            if (msg && (!msg.leidoPor || !msg.leidoPor['admin:main'])) {
                updates[`conversaciones_unidad/${unidadKey}/mensajes/${mId}/leidoPor/admin:main`] = {
                    nombre: 'Erick · KPI',
                    hora,
                    ts: now
                };
            }
        });
        // También marcar mensajes_lepa pendientes dirigidos a admin:main de esta unidad
        (M.state.mensajesLepa || []).forEach(lm => {
            if (lm && lm.para === 'admin:main' && lm.estado === 'pendiente' && lm.unidadKey === unidadKey) {
                updates[`mensajes_lepa/${lm.id}/estado`] = 'atendido';
                updates[`mensajes_lepa/${lm.id}/atendidoTs`] = now;
                updates[`mensajes_lepa/${lm.id}/atendidoHora`] = hora;
                updates[`mensajes_lepa/${lm.id}/respuestaTexto`] = 'Visto en Chat Unidad (Móvil)';
            }
        });
        if (Object.keys(updates).length) {
            M.fb.dbPython.ref().update(updates).catch(() => {});
        }
    }
    // #endregion

    // #region 3. CARROS ACTIVOS PARA SELECTOR DEL HUB
    function obtenerUnidadesActivasParaChat() {
        const M = getM();
        if (!M) return [];
        const hoyInt = M.dateToInt(M.hoyDate());
        const anioNum = parseInt(M.state.anio, 10);
        const map = new Map();

        Object.entries(M.state.citasRaw || {}).forEach(([k, c]) => {
            if (!c || c.oculto === true || M.esNoShow(c)) return;
            const fObj = M.parseFecha(c.Fecha || c.fecha_cita || c.fecha, anioNum);
            const fInt = M.dateToInt(fObj);
            if (!fObj || fInt > hoyInt) return;
            const estT = String(c.estado_taller || c.estatus_taller || '').toUpperCase();
            const tieneFin = Boolean(c.hora_termino || estT.includes('TERMIN') || estT.includes('LISTO'));
            if (tieneFin && fInt < hoyInt) return;
            const activo = (fInt < hoyInt) || (fInt === hoyInt && (M.esRecibidoCita(c) || Boolean(c.tecnico) || estT === 'CONFIRMADO' || estT === 'PAUSADO'));
            if (!activo) return;

            const u = normalizarUnidad({ ...c, key: k });
            u._prioridad = estT === 'PAUSADO' ? 1 : (c.tecnico ? 2 : (fInt < hoyInt ? 3 : 4));
            u._tag = estT === 'PAUSADO' ? 'Pausado' : (c.tecnico ? u.tecnicoNombre : (fInt < hoyInt ? 'En Taller' : 'En Espera'));
            u._sev = estT === 'PAUSADO' ? 'warn' : (c.tecnico ? 'info' : (fInt < hoyInt ? 'err' : 'ok'));
            map.set(u.unidadKey, u);
        });

        Object.entries(M.state.adicionalesTallerRaw || {}).forEach(([k, a]) => {
            if (!a || a.oculto === true) return;
            const est = String(a.estado_taller || a.estado || '').toUpperCase();
            if (est === 'TERMINADO' || est === 'FINALIZADO' || a.hora_termino) return;
            const u = normalizarUnidad({ ...a, key: k });
            u._prioridad = 0;
            u._tag = `Adic · ${u.tecnicoNombre}`;
            u._sev = 'err';
            map.set(u.unidadKey, u);
        });

        return Array.from(map.values()).sort((a, b) => {
            const ca = obtenerConteoConversacion(a.unidadKey);
            const cb = obtenerConteoConversacion(b.unidadKey);
            if (cb.noLeidos !== ca.noLeidos) return cb.noLeidos - ca.noLeidos;
            if (cb.ultimoTs !== ca.ultimoTs) return cb.ultimoTs - ca.ultimoTs;
            return (a._prioridad || 5) - (b._prioridad || 5);
        });
    }
    // #endregion

    // #region 4. ABRIR CHAT / AVISO SIMULTÁNEO DE UNA UNIDAD
    function abrirChatUnidad(unidadInput) {
        const M = getM();
        if (!M) return;
        haptic(12);

        const u = normalizarUnidad(unidadInput);
        chatState.unidadActiva = u;
        chatState.unidadKeyActiva = u.unidadKey;
        chatState.alertaPrioritaria = true;

        // Preseleccionar simultáneamente: Jefe de Taller + Técnico que trabaja la unidad + Asesor
        const prevPart = chatState.conversaciones[u.unidadKey]?.meta?.participantes;
        const setP = new Set(['taller:jefe']);
        if (u.tecnicoId) setP.add(u.tecnicoId);
        if (u.asesorId) setP.add(u.asesorId);
        if (Array.isArray(prevPart)) {
            prevPart.forEach(p => { if (p && p !== 'admin:main') setP.add(p); });
        }
        // Si no se detectó asesor por nombre, ofrecer ambos en los chips pero no forzar si ya existe
        chatState.participantesSel = setP;

        M.setTxt('chatSheetTitle', `${u.vehiculo} · ${u.placas}`);
        M.setTxt('chatSheetSub', `${u.cliente}${u.folio ? ` · Folio ${u.folio}` : ''} · ${u.asesorNombre}`);

        renderParticipantesSelector();
        renderChipsGerencia();
        renderMensajesChatActivo();

        const fxHost = M.$('chatFxToolbarMovil');
        if (fxHost && window.LepaMessengerFX) {
            chatState.fxToolbarCtrl = window.LepaMessengerFX.mountFxToolbar(fxHost, {
                theme: 'dark',
                onSendNudge: async () => {
                    const ok = await enviarPayloadUnidad({ texto: '⚡ Zumbido', tipoFx: 'zumbido', fxId: 'zumbido' });
                    if (ok) {
                        window.LepaMessengerFX.playNudge({
                            deNombre: 'Tú',
                            vibrar: true,
                            sonido: true,
                            targetEl: document.querySelector('#chatSheetBackdrop .sheet-panel')
                        });
                    }
                    return ok;
                },
                onSendWink: async ({ fxId, tipoFx, texto }) => {
                    const ok = await enviarPayloadUnidad({ texto, tipoFx, fxId });
                    if (ok && tipoFx === 'guino') {
                        window.LepaMessengerFX.playWink(fxId, { deNombre: 'Erick · KPI', sonido: true });
                    }
                }
            });
        }

        const inp = M.$('chatMsgInput');
        if (inp) inp.value = '';
        const chkAl = M.$('chatAlertaToggle');
        if (chkAl) chkAl.checked = true;

        M.closeSheet?.();
        M.$('hubChatBackdrop')?.classList.add('oculto');
        M.$('chatSheetBackdrop')?.classList.remove('oculto');
        marcarMensajesLeidosPorAdmin(u.unidadKey);
    }

    function cerrarChatUnidad() {
        detenerVozChat();
        chatState.fxToolbarCtrl?.closePicker?.();
        getM()?.$('chatSheetBackdrop')?.classList.add('oculto');
    }

    function renderParticipantesSelector() {
        const M = getM();
        const cont = M?.$('chatDestChips');
        const u = chatState.unidadActiva;
        if (!cont || !u) return;

        // Orden inteligente: primero los 3 principales de la unidad (Jefe + Técnico asignado + Asesor asignado), luego el resto opcional
        const listaIds = ['taller:jefe'];
        if (u.tecnicoId) listaIds.push(u.tecnicoId);
        if (u.asesorId) listaIds.push(u.asesorId);
        TECNICOS_IDS.forEach(t => { if (!listaIds.includes(t)) listaIds.push(t); });
        ['asesor:jared', 'asesor:eugenia', 'citas:control', 'refacciones:area'].forEach(id => {
            if (!listaIds.includes(id)) listaIds.push(id);
        });

        cont.innerHTML = listaIds.map(id => {
            const info = PARTICIPANTES_CATALOGO[id];
            const activo = chatState.participantesSel.has(id);
            const esTecUnidad = id === u.tecnicoId;
            const esAseUnidad = id === u.asesorId;
            const esJefe = id === 'taller:jefe';
            const tag = esTecUnidad ? 'Técnico' : (esJefe ? 'Jefe' : (esAseUnidad ? 'Asesor' : ''));
            return `<button type="button" class="dest-chip ${activo ? 'activo' : ''} ${info.rol}" data-dest-id="${id}">
                <span class="dest-check">${activo ? '•' : '+'}</span>
                <span>${M.esc(info.corto)}</span>
                ${tag ? `<small>${tag}</small>` : ''}
            </button>`;
        }).join('');

        cont.querySelectorAll('[data-dest-id]').forEach(btn => {
            btn.addEventListener('click', () => {
                haptic(8);
                const id = btn.dataset.destId;
                if (chatState.participantesSel.has(id)) chatState.participantesSel.delete(id);
                else chatState.participantesSel.add(id);
                renderParticipantesSelector();
            });
        });

        const nSel = chatState.participantesSel.size;
        const resumen = nSel > 0
            ? `Aviso simultáneo para ${nSel}: ${Array.from(chatState.participantesSel).map(nombreCortoParticipante).join(', ')}`
            : 'Selecciona al menos 1 destinatario (Jefe, Técnico o Asesor)';
        M.setTxt('chatDestResumen', resumen);
    }

    function renderChipsGerencia() {
        const M = getM();
        const cont = M?.$('chatQuickChips');
        if (!cont || cont.dataset.ready) return;
        cont.dataset.ready = '1';
        cont.innerHTML = CHIPS_GERENCIA.map(txt =>
            `<button type="button" class="chat-quick-chip" data-qmsg="${M.esc(txt)}">${M.esc(txt)}</button>`
        ).join('');
        cont.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-qmsg]');
            if (!btn) return;
            haptic(8);
            const inp = M.$('chatMsgInput');
            if (inp) {
                inp.value = inp.value.trim() ? `${inp.value.trim()} ${btn.dataset.qmsg}` : btn.dataset.qmsg;
                inp.focus();
            }
        });
    }

    function renderMensajesChatActivo() {
        const M = getM();
        const cont = M?.$('chatThreadList');
        if (!cont) return;
        const conv = chatState.conversaciones[chatState.unidadKeyActiva];
        const msgs = conv?.mensajes
            ? Object.values(conv.mensajes).filter(Boolean).sort((a, b) => (a.ts || 0) - (b.ts || 0))
            : [];

        if (!msgs.length) {
            cont.innerHTML = `
                <div class="chat-empty">
                    <div class="chat-empty-ico" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>
                    </div>
                    <strong>Aviso simultáneo por unidad</strong>
                    <p>Escribe, dicta o manda un zumbido/guiño: le llegará <b>al mismo tiempo</b> al Jefe de Taller, al Técnico y al Asesor.</p>
                </div>`;
            return;
        }

        const participantesBase = Array.isArray(conv?.meta?.participantes) ? conv.meta.participantes : [];

        cont.innerHTML = msgs.map(m => {
            const propio = m.de === 'admin:main';
            const rolCls = m.rol || (String(m.de || '').startsWith('taller:jefe') ? 'jefe' : (String(m.de || '').startsWith('taller:') ? 'tecnico' : (String(m.de || '').startsWith('asesor:') ? 'asesor' : 'admin')));
            const leidoPor = m.leidoPor || {};
            const targets = (Array.isArray(m.destinatarios) && m.destinatarios.length ? m.destinatarios : participantesBase)
                .filter(id => id && id !== m.de);

            const receiptsHtml = targets.length ? `<div class="chat-receipts">${targets.map(pid => {
                const visto = leidoPor[pid];
                return `<span class="rcpt-pill ${visto ? 'visto' : ''}">${visto ? 'Visto' : 'Pend.'} · ${M.esc(nombreCortoParticipante(pid))}${visto?.hora ? ` ${M.esc(visto.hora)}` : ''}</span>`;
            }).join('')}</div>` : '';

            const fxHtml = window.LepaMessengerFX?.renderMessageFxHtml(m);
            const cuerpoHtml = fxHtml
                ? `<div class="chat-bubble-txt">${fxHtml}</div>`
                : `<div class="chat-bubble-txt">${M.esc(m.texto || '')}</div>`;

            return `
                <div class="chat-bubble-row ${propio ? 'propio' : 'externo'}">
                    <div class="chat-bubble rol-${M.esc(rolCls)}">
                        <div class="chat-bubble-head">
                            <strong>${M.esc(m.deNombre || nombreParticipante(m.de))}</strong>
                            <span>${m.esAlerta ? 'Alerta · ' : ''}${M.esc(m.hora || '')}</span>
                        </div>
                        ${cuerpoHtml}
                        ${receiptsHtml}
                    </div>
                </div>`;
        }).join('');

        requestAnimationFrame(() => { cont.scrollTop = cont.scrollHeight; });
    }

    async function enviarPayloadUnidad({ texto, tipoFx = '', fxId = '' }) {
        const M = getM();
        if (!M?.fb?.dbPython || !chatState.unidadActiva) return false;
        const destinatarios = Array.from(chatState.participantesSel);
        if (!destinatarios.length) {
            M.showToast('Selecciona al menos un destinatario');
            haptic([25, 30, 25]);
            return false;
        }
        const textoLimpio = String(texto || '').trim();
        if (!textoLimpio) return false;

        const btn = M.$('btnEnviarChatUnidad');
        if (btn) { btn.disabled = true; btn.classList.add('loading'); }

        const u = chatState.unidadActiva;
        const uKey = chatState.unidadKeyActiva;
        const ahora = Date.now();
        const hora = M.horaAhora();
        const esAlerta = Boolean(M.$('chatAlertaToggle')?.checked ?? true) || tipoFx === 'zumbido';
        const participantesTodos = Array.from(new Set(['admin:main', ...destinatarios]));
        const participantesNombres = destinatarios.map(nombreCortoParticipante).join(', ');

        try {
            const msgRef = M.fb.dbPython.ref(`conversaciones_unidad/${uKey}/mensajes`).push();
            const msgId = msgRef.key;

            const updates = {};
            updates[`conversaciones_unidad/${uKey}/meta`] = {
                unidadKey: uKey,
                folio: u.folio,
                cliente: u.cliente,
                vehiculo: u.vehiculo,
                vehiculoCompleto: u.vehiculoCompleto,
                placas: u.placas,
                asesorId: u.asesorId,
                asesorNombre: u.asesorNombre,
                tecnicoId: u.tecnicoId,
                tecnicoNombre: u.tecnicoNombre,
                servicio: u.servicio,
                participantes: participantesTodos,
                ultimoTexto: textoLimpio,
                ultimoDe: 'admin:main',
                ultimoDeNombre: 'Erick · KPI',
                ultimoTs: ahora,
                ultimaHora: hora
            };

            const msgObj = {
                id: msgId,
                de: 'admin:main',
                deNombre: 'Erick · KPI',
                rol: 'admin',
                texto: textoLimpio,
                ts: ahora,
                hora,
                esAlerta,
                destinatarios,
                leidoPor: {
                    'admin:main': { nombre: 'Erick · KPI', hora, ts: ahora }
                }
            };
            if (tipoFx) msgObj.tipoFx = tipoFx;
            if (fxId) msgObj.fxId = fxId;
            updates[`conversaciones_unidad/${uKey}/mensajes/${msgId}`] = msgObj;

            destinatarios.forEach(destId => {
                const lepaRef = M.fb.dbPython.ref('mensajes_lepa').push();
                const lepaPayload = {
                    id: lepaRef.key,
                    de: 'admin:main',
                    deNombre: 'Erick · Gerencia KPI',
                    para: destId,
                    paraNombre: nombreParticipante(destId),
                    folio: u.folio,
                    vehiculo: u.vehiculoCompleto || u.vehiculo,
                    placas: u.placas,
                    cliente: u.cliente,
                    texto: textoLimpio,
                    esRespuestaDe: '',
                    unidadKey: uKey,
                    conversacionMsgId: msgId,
                    esGrupoUnidad: true,
                    alertaUrgente: esAlerta,
                    tipoAlerta: tipoFx === 'zumbido' ? 'zumbido_messenger' : 'aviso_unidad_simultaneo',
                    participantes: participantesTodos,
                    participantesNombres,
                    estado: 'pendiente',
                    ts: ahora,
                    hora,
                    atendidoTs: null,
                    respuestaTexto: ''
                };
                if (tipoFx) lepaPayload.tipoFx = tipoFx;
                if (fxId) lepaPayload.fxId = fxId;
                updates[`mensajes_lepa/${lepaRef.key}`] = lepaPayload;
            });

            await M.fb.dbPython.ref().update(updates);
            haptic([12, 30, 15]);
            const pref = tipoFx === 'zumbido' ? '⚡ Zumbido enviado' : (tipoFx === 'guino' ? '🎬 Guiño enviado' : (tipoFx === 'sticker' ? '✨ Sticker enviado' : `Aviso enviado a ${destinatarios.length}`));
            M.showToast(`${pref}: ${participantesNombres}`);
            return true;
        } catch (err) {
            console.error('Error enviando aviso simultáneo:', err);
            M.showToast('Error al enviar aviso. Revisa tu conexión.');
            return false;
        } finally {
            if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
        }
    }

    async function enviarAvisoSimultaneoUnidad(e) {
        if (e) e.preventDefault();
        const M = getM();
        detenerVozChat();
        const inp = M?.$('chatMsgInput');
        const texto = (inp?.value || '').trim();
        if (!texto) {
            M?.showToast('Escribe o dicta un mensaje');
            inp?.focus();
            return;
        }
        const ok = await enviarPayloadUnidad({ texto });
        if (ok && inp) inp.value = '';
    }
    // #endregion

    // #region 5. HUB DE CONVERSACIONES Y CARROS EN TALLER
    function abrirHubComunicacion(tab = 'activos') {
        const M = getM();
        if (!M) return;
        haptic(10);
        chatState.hubTab = tab;
        document.querySelectorAll('#hubChatTabs .seg-btn').forEach(b => b.classList.toggle('activa', b.dataset.hubtab === tab));
        renderHubConversaciones();
        M.$('hubChatBackdrop')?.classList.remove('oculto');
    }

    function cerrarHubComunicacion() {
        getM()?.$('hubChatBackdrop')?.classList.add('oculto');
    }

    function renderHubConversaciones() {
        const M = getM();
        const cont = M?.$('hubChatLista');
        if (!cont) return;
        const q = (M.$('hubChatBuscar')?.value || '').trim().toLowerCase();

        if (chatState.hubTab === 'hilos') {
            const hilos = Object.entries(chatState.conversaciones || {})
                .map(([uKey, conv]) => ({ uKey, meta: conv?.meta || {}, stats: obtenerConteoConversacion(uKey) }))
                .filter(h => h.stats.total > 0)
                .filter(h => !q || `${h.meta.cliente || ''} ${h.meta.vehiculo || ''} ${h.meta.placas || ''} ${h.meta.folio || ''} ${h.meta.ultimoTexto || ''}`.toLowerCase().includes(q))
                .sort((a, b) => (b.stats.noLeidos - a.stats.noLeidos) || (b.stats.ultimoTs - a.stats.ultimoTs));

            if (!hilos.length) {
                cont.innerHTML = `<div class="empty-state">Aún no hay conversaciones activas. Selecciona un carro en "En Taller" para iniciar un aviso simultáneo.</div>`;
                return;
            }

            cont.innerHTML = hilos.map((h, idx) => {
                const m = h.meta;
                const sev = h.stats.noLeidos > 0 ? 'err' : 'info';
                const parts = (m.participantes || []).filter(p => p !== 'admin:main').map(nombreCortoParticipante).join(' · ');
                return `<button type="button" class="unit-card ${sev} hub-unit-btn" data-hub-hilo="${idx}">
                    <div class="unit-top">
                        <span class="unit-title">${M.esc(m.vehiculo || 'Unidad')} · ${M.esc(m.placas || 'S/P')}</span>
                        <span class="unit-tag ${sev}">${h.stats.noLeidos > 0 ? `${h.stats.noLeidos} nuevo(s)` : `${h.stats.total} msg · ${M.esc(m.ultimaHora || '')}`}</span>
                    </div>
                    <div class="unit-sub">${M.esc(m.cliente || 'Cliente')} · ${M.esc(parts || 'Equipo')}</div>
                    <div class="unit-desc"><b>${M.esc(m.ultimoDeNombre || '')}:</b> ${M.esc(m.ultimoTexto || '')}</div>
                </button>`;
            }).join('');

            cont.querySelectorAll('[data-hub-hilo]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const h = hilos[parseInt(btn.dataset.hubHilo, 10)];
                    if (h) abrirChatUnidad({ ...h.meta, unidadKey: h.uKey });
                });
            });
            return;
        }

        // Tab "activos": carros actualmente en taller/bahía/espera
        const unidades = obtenerUnidadesActivasParaChat()
            .filter(u => !q || `${u.cliente} ${u.vehiculo} ${u.placas} ${u.folio} ${u.tecnicoNombre} ${u.asesorNombre}`.toLowerCase().includes(q));

        if (!unidades.length) {
            cont.innerHTML = `<div class="empty-state">No hay unidades activas en taller en este momento.</div>`;
            return;
        }

        cont.innerHTML = unidades.slice(0, 40).map((u, idx) => {
            const st = obtenerConteoConversacion(u.unidadKey);
            const badgeChat = st.noLeidos > 0
                ? `<span class="chat-mini-badge unread">${st.noLeidos} nuevo</span>`
                : (st.total > 0 ? `<span class="chat-mini-badge">${st.total} msg</span>` : `<span class="chat-mini-badge nuevo">Avisar</span>`);
            return `<button type="button" class="unit-card ${u._sev} hub-unit-btn" data-hub-u="${idx}">
                <div class="unit-top">
                    <span class="unit-title">${M.esc(u.vehiculo)} · ${M.esc(u.placas)}</span>
                    ${badgeChat}
                </div>
                <div class="unit-sub">${M.esc(u.cliente)} · ${M.esc(u._tag)} · ${M.esc(u.asesorNombre)}</div>
                <div class="unit-desc">${M.esc(u.servicio || 'Unidad en proceso')}</div>
            </button>`;
        }).join('');

        cont.querySelectorAll('[data-hub-u]').forEach(btn => {
            btn.addEventListener('click', () => {
                const u = unidades[parseInt(btn.dataset.hubU, 10)];
                if (u) abrirChatUnidad(u);
            });
        });
    }
    // #endregion

    // #region 6. DICTADO POR VOZ EN MÓVIL (es-MX)
    function detenerVozChat() {
        if (chatState.reconocimientoVoz) {
            try { chatState.reconocimientoVoz.stop(); } catch {}
            chatState.reconocimientoVoz = null;
        }
        getM()?.$('btnVozChatUnidad')?.classList.remove('recording');
    }

    function toggleVozChat() {
        const M = getM();
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRec) {
            M.showToast('Dictado no disponible en este navegador');
            return;
        }
        if (chatState.reconocimientoVoz) {
            detenerVozChat();
            return;
        }
        const inp = M.$('chatMsgInput');
        const btn = M.$('btnVozChatUnidad');
        const rec = new SpeechRec();
        rec.lang = 'es-MX';
        rec.continuous = false;
        rec.interimResults = true;
        const base = (inp?.value || '').trim();
        chatState.reconocimientoVoz = rec;
        btn?.classList.add('recording');
        haptic(15);
        M.showToast('Escuchando… habla ahora');

        rec.onresult = (e) => {
            let trans = '';
            for (let i = 0; i < e.results.length; i++) trans += e.results[i][0].transcript;
            if (inp) inp.value = base ? `${base} ${trans.trim()}` : trans.trim();
        };
        rec.onerror = () => detenerVozChat();
        rec.onend = () => detenerVozChat();
        try { rec.start(); } catch { detenerVozChat(); }
    }
    // #endregion

    // #region 7. HELPER PARA BOTÓN DE CHAT EN TARJETAS DE UNIDADES
    function badgeHtmlParaUnidad(u) {
        const uKey = construirUnidadKey(u);
        const st = obtenerConteoConversacion(uKey);
        if (st.noLeidos > 0) return `Equipo (${st.noLeidos} nuevo)`;
        if (st.total > 0) return `Chat (${st.total})`;
        return 'Aviso Equipo';
    }
    // #endregion

    // #region 8. REGISTRO EN MKPI Y EVENTOS DOM
    function registrarEnMKPI() {
        const M = getM();
        if (!M) return;
        M.iniciarComunicacionRealtime = iniciarComunicacionRealtime;
        M.abrirChatUnidad = abrirChatUnidad;
        M.cerrarChatUnidad = cerrarChatUnidad;
        M.abrirHubComunicacion = abrirHubComunicacion;
        M.cerrarHubComunicacion = cerrarHubComunicacion;
        M.construirUnidadKey = construirUnidadKey;
        M.obtenerConteoConversacion = obtenerConteoConversacion;
        M.badgeHtmlParaUnidad = badgeHtmlParaUnidad;
        M.actualizarBadgesComunicacion = actualizarBadgesComunicacion;
        M.haptic = haptic;
    }
    registrarEnMKPI();

    document.addEventListener('DOMContentLoaded', () => {
        registrarEnMKPI();
        const M = getM();
        if (!M) return;

        M.$('btnHeaderChat')?.addEventListener('click', () => abrirHubComunicacion(obtenerTotalNoLeidosGlobal() > 0 ? 'hilos' : 'activos'));
        M.$('btnFabChat')?.addEventListener('click', () => abrirHubComunicacion(obtenerTotalNoLeidosGlobal() > 0 ? 'hilos' : 'activos'));
        M.$('btnCloseChatSheet')?.addEventListener('click', cerrarChatUnidad);
        M.$('chatSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === M.$('chatSheetBackdrop')) cerrarChatUnidad(); });
        M.$('formChatUnidad')?.addEventListener('submit', enviarAvisoSimultaneoUnidad);
        M.$('btnVozChatUnidad')?.addEventListener('click', toggleVozChat);

        M.$('btnCloseHubChat')?.addEventListener('click', cerrarHubComunicacion);
        M.$('hubChatBackdrop')?.addEventListener('click', (e) => { if (e.target === M.$('hubChatBackdrop')) cerrarHubComunicacion(); });
        M.$('hubChatBuscar')?.addEventListener('input', renderHubConversaciones);
        document.querySelectorAll('#hubChatTabs .seg-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                haptic(8);
                chatState.hubTab = btn.dataset.hubtab;
                document.querySelectorAll('#hubChatTabs .seg-btn').forEach(x => x.classList.toggle('activa', x === btn));
                renderHubConversaciones();
            });
        });

        M.$('mPushBanner')?.addEventListener('click', (e) => {
            const uKey = e.currentTarget.dataset.unidadKey;
            e.currentTarget.classList.remove('visible');
            if (uKey && chatState.conversaciones[uKey]?.meta) {
                abrirChatUnidad({ ...chatState.conversaciones[uKey].meta, unidadKey: uKey });
            } else {
                abrirHubComunicacion('hilos');
            }
        });
    });
    // #endregion
})();
