(() => {
    'use strict';

    const USER_ID = 'admin:main';
    const getM = () => window.MKPI;

    const PARTICIPANTES_CATALOGO = {
        'admin:main':       { id: 'admin:main',       nombre: 'Erick · KPI',           corto: 'Erick',       rol: 'admin',       badge: 'Gerencia' },
        'taller:jefe':      { id: 'taller:jefe',      nombre: 'Jefe de Taller',        corto: 'Jefe Taller', rol: 'jefe',        badge: 'Jefe' },
        'taller:daniel':    { id: 'taller:daniel',    nombre: 'Daniel · Técnico',      corto: 'Daniel',      rol: 'tecnico',     badge: 'Técnico' },
        'taller:jorge':     { id: 'taller:jorge',     nombre: 'Jorge · Técnico',       corto: 'Jorge',       rol: 'tecnico',     badge: 'Técnico' },
        'taller:luis':      { id: 'taller:luis',      nombre: 'Luis · Técnico',        corto: 'Luis',        rol: 'tecnico',     badge: 'Técnico' },
        'asesor:jared':     { id: 'asesor:jared',     nombre: 'Luis Jared · Asesor',   corto: 'Luis Jared',  rol: 'asesor',      badge: 'Asesor' },
        'asesor:eugenia':   { id: 'asesor:eugenia',   nombre: 'Eugenia · Asesora',     corto: 'Eugenia',     rol: 'asesor',      badge: 'Asesora' },
        'citas:control':    { id: 'citas:control',    nombre: 'Control de Citas',      corto: 'Citas',       rol: 'citas',       badge: 'Citas' },
        'refacciones:area': { id: 'refacciones:area', nombre: 'Refacciones',           corto: 'Refacciones', rol: 'refacciones', badge: 'Almacén' }
    };

    const ROL_LABELS = {
        asesor: 'Asesor',
        tecnico: 'Técnico',
        jefe: 'Jefe de Taller',
        refacciones: 'Refacciones',
        citas: 'Control de Citas',
        admin: 'Gerencia KPI',
        otro: 'Equipo'
    };

    const chatState = {
        conversaciones: {},
        unidadActiva: null,
        unidadKeyActiva: '',
        mensajesVistosIds: new Set(),
        cargaInicialLista: false,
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

    // #region REGLAS DE ROL, SITUACIÓN DE UNIDAD Y FILTRO DE NOTIFICACIONES
    function esSoloLectura(rol, canalId) {
        return canalId === USER_ID || rol === 'admin';
    }

    function puedeEditarEstadoUnidad(rol, canalId) {
        if (canalId === USER_ID) return false;
        return rol === 'asesor' || rol === 'tecnico';
    }

    function puedeComentarHilo(rol, canalId) {
        if (canalId === USER_ID || rol === 'admin') return false;
        return Boolean(rol);
    }

    function usuarioParticipaOAsignado(conv, msg, userId = USER_ID) {
        if (!userId || !conv) return false;
        const meta = conv.meta || {};
        const participantes = Array.isArray(meta.participantes) ? meta.participantes : [];
        const destinatarios = Array.isArray(msg?.destinatarios) ? msg.destinatarios : [];
        const responsableActual = String(meta.responsableActualId || '').trim();
        return participantes.includes(userId)
            || destinatarios.includes(userId)
            || (responsableActual !== '' && responsableActual === userId);
    }

    function debeNotificarConversacion(conv, msg, userId = USER_ID) {
        if (!msg || !userId) return false;
        if (msg.de === userId) return false;
        return usuarioParticipaOAsignado(conv, msg, userId);
    }

    function resolverEstadoUnidad(meta = {}, fallback = {}) {
        const m = meta || {};
        const f = fallback || {};
        const responsableId = String(
            m.responsableActualId || m.tecnicoId || f.tecnicoId || m.asesorId || f.asesorId || ''
        ).trim();
        const responsableNombre = String(
            m.responsableActualNombre
            || (responsableId && PARTICIPANTES_CATALOGO[responsableId]?.nombre)
            || m.tecnicoNombre
            || f.tecnicoNombre
            || m.asesorNombre
            || f.asesorNombre
            || 'Sin responsable asignado'
        ).trim();
        let responsableRol = String(m.responsableActualRol || '').trim();
        if (!responsableRol && responsableId) {
            responsableRol = PARTICIPANTES_CATALOGO[responsableId]?.rol
                || (responsableId.startsWith('asesor:') ? 'asesor'
                    : (responsableId === 'taller:jefe' ? 'jefe'
                        : (responsableId.startsWith('taller:') ? 'tecnico' : 'otro')));
        }
        const estadoActual = String(
            m.estadoActual || ((m.tecnicoId || f.tecnicoId) ? 'Asignado a Taller' : 'En seguimiento')
        ).trim();
        const ultimoReporte = String(
            m.ultimoReporte || m.ultimoTexto || 'Sin reporte registrado'
        ).trim();
        return {
            responsableId,
            responsableNombre,
            responsableRol: responsableRol || 'otro',
            estadoActual,
            ultimoReporte,
            actualizadoPorNombre: String(m.actualizadoPorNombre || m.ultimoDeNombre || '').trim(),
            actualizadoHora: String(m.actualizadoHora || m.ultimaHora || '').trim()
        };
    }
    // #endregion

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
        const noLeidos = msgs.filter(m =>
            m.de !== USER_ID
            && !(m.leidoPor && m.leidoPor[USER_ID])
            && usuarioParticipaOAsignado(conv, m, USER_ID)
        ).length;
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
            ? `${noLeidos} mensaje(s) asignado(s) · ${activosCnt} unidades en taller`
            : `${activosCnt} unidades en taller · Estado e hilos`);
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

        M.fb.dbPython.ref('conversaciones_unidad').orderByChild('meta/ultimoTs').limitToLast(50).on('value', (snap) => {
            const prev = chatState.conversaciones || {};
            const next = snap.val() || {};
            chatState.conversaciones = next;
            M.conversacionesCache = next;
            if (M.state) M.state.conversaciones = next;

            // Notificar ÚNICAMENTE hilos donde admin:main participa o tiene asignada la unidad actualmente
            if (chatState.cargaInicialLista) {
                Object.entries(next).forEach(([uKey, conv]) => {
                    if (!conv || !conv.mensajes) return;
                    const prevMsgs = prev[uKey]?.mensajes || {};
                    Object.entries(conv.mensajes).forEach(([mId, msg]) => {
                        if (!msg || prevMsgs[mId] || chatState.mensajesVistosIds.has(mId)) return;
                        chatState.mensajesVistosIds.add(mId);
                        if (!debeNotificarConversacion(conv, msg, USER_ID)) return;

                        const abiertaEsta = chatState.unidadKeyActiva === uKey && !M.$('chatSheetBackdrop')?.classList.contains('oculto');
                        if (abiertaEsta) {
                            marcarMensajesLeidosPorAdmin(uKey);
                        } else {
                            const meta = conv.meta || {};
                            mostrarPushBanner({
                                titulo: `${msg.deNombre || 'Equipo'} actualizó unidad`,
                                sub: [meta.vehiculo, meta.placas, meta.cliente].filter(Boolean).join(' · ') || 'Conversación de unidad',
                                texto: msg.texto || '',
                                unidadKey: uKey
                            });
                        }
                    });
                });
            } else {
                Object.values(next).forEach(conv => {
                    Object.keys(conv?.mensajes || {}).forEach(mId => {
                        chatState.mensajesVistosIds.add(mId);
                    });
                });
                chatState.cargaInicialLista = true;
            }

            actualizarBadgesComunicacion();

            if (!M.$('chatSheetBackdrop')?.classList.contains('oculto') && chatState.unidadKeyActiva) {
                renderSituacionBannerMovil();
                renderMensajesChatActivo();
            }
            if (!M.$('hubChatBackdrop')?.classList.contains('oculto')) {
                renderHubConversaciones();
            }
            // Refrescar badges y vistas visibles
            if (M.state.vista === 'inicio' || M.state.vista === 'resumen') M.renderInicio?.();
            else if (M.state.vista === 'taller') M.renderTaller?.();
            else if (M.state.vista === 'citas') {
                if (M.state.subVista.citas === 'prepiking') M.renderPrepiking?.();
                else if (M.state.subVista.citas === 'citas') M.renderCitas?.();
            } else if (M.state.vista === 'gestion' && M.state.subVista.gestion === 'lepa') {
                M.renderInicio?.();
                M.renderCalidad?.();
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
            if (msg && (!msg.leidoPor || !msg.leidoPor[USER_ID])) {
                updates[`conversaciones_unidad/${unidadKey}/mensajes/${mId}/leidoPor/${USER_ID}`] = {
                    nombre: 'Erick · KPI',
                    hora,
                    ts: now
                };
            }
        });
        (M.state.mensajesLepa || []).forEach(lm => {
            if (lm && lm.para === USER_ID && lm.estado === 'pendiente' && lm.unidadKey === unidadKey) {
                updates[`mensajes_lepa/${lm.id}/estado`] = 'atendido';
                updates[`mensajes_lepa/${lm.id}/atendidoTs`] = now;
                updates[`mensajes_lepa/${lm.id}/atendidoHora`] = hora;
                updates[`mensajes_lepa/${lm.id}/respuestaTexto`] = 'Visto en Visor de Unidad (Móvil)';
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

    // #region 4. VISOR DE SITUACIÓN E HILO POR UNIDAD (GERENCIA · SOLO LECTURA)
    function renderSituacionBannerMovil() {
        const M = getM();
        const cont = M?.$('chatSituacionBanner');
        if (!cont) return;
        const conv = chatState.conversaciones[chatState.unidadKeyActiva];
        const sit = resolverEstadoUnidad(conv?.meta, chatState.unidadActiva);
        const rolLabel = ROL_LABELS[sit.responsableRol] || 'Equipo';
        const actMeta = [sit.actualizadoPorNombre, sit.actualizadoHora].filter(Boolean).join(' · ');

        cont.innerHTML = `
            <div class="chat-sit-grid">
                <div class="chat-sit-cell">
                    <span class="chat-sit-lbl">En manos de</span>
                    <div class="chat-sit-val-row">
                        <strong>${M.esc(sit.responsableNombre)}</strong>
                        <span class="chat-sit-rol-pill rol-${M.esc(sit.responsableRol)}">${M.esc(rolLabel)}</span>
                    </div>
                </div>
                <div class="chat-sit-cell">
                    <span class="chat-sit-lbl">Estado actual</span>
                    <strong>${M.esc(sit.estadoActual)}</strong>
                </div>
            </div>
            <div class="chat-sit-reporte">
                <span class="chat-sit-lbl">Último reporte</span>
                <div class="chat-sit-rep-txt">${M.esc(sit.ultimoReporte)}</div>
                ${actMeta ? `<div class="chat-sit-rep-meta">Actualizado por ${M.esc(actMeta)}</div>` : ''}
            </div>`;
    }

    function abrirChatUnidad(unidadInput) {
        const M = getM();
        if (!M) return;
        haptic(12);

        const u = normalizarUnidad(unidadInput);
        chatState.unidadActiva = u;
        chatState.unidadKeyActiva = u.unidadKey;

        M.setTxt('chatSheetTitle', `${u.vehiculo} · ${u.placas}`);
        M.setTxt('chatSheetSub', `${u.cliente}${u.folio ? ` · Folio ${u.folio}` : ''} · ${u.asesorNombre}`);

        renderSituacionBannerMovil();
        renderMensajesChatActivo();

        M.closeSheet?.();
        M.$('hubChatBackdrop')?.classList.add('oculto');
        M.$('chatSheetBackdrop')?.classList.remove('oculto');
        marcarMensajesLeidosPorAdmin(u.unidadKey);
    }

    function cerrarChatUnidad() {
        getM()?.$('chatSheetBackdrop')?.classList.add('oculto');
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
                    <strong>Sin mensajes todavía en esta unidad</strong>
                    <p>Aquí podrás validar en vivo quién tiene el carro, su estado actual y los comentarios de Asesor, Técnico y Jefe de Taller.</p>
                </div>`;
            return;
        }

        const participantesBase = Array.isArray(conv?.meta?.participantes) ? conv.meta.participantes : [];

        cont.innerHTML = msgs.map(m => {
            const propio = m.de === USER_ID;
            const rolCls = m.rol || (String(m.de || '').startsWith('taller:jefe') ? 'jefe' : (String(m.de || '').startsWith('taller:') ? 'tecnico' : (String(m.de || '').startsWith('asesor:') ? 'asesor' : 'admin')));
            const leidoPor = m.leidoPor || {};
            const targets = (Array.isArray(m.destinatarios) && m.destinatarios.length ? m.destinatarios : participantesBase)
                .filter(id => id && id !== m.de);

            const receiptsHtml = targets.length ? `<div class="chat-receipts">${targets.map(pid => {
                const visto = leidoPor[pid];
                return `<span class="rcpt-pill ${visto ? 'visto' : ''}">${visto ? 'Visto' : 'Pend.'} · ${M.esc(nombreCortoParticipante(pid))}${visto?.hora ? ` ${M.esc(visto.hora)}` : ''}</span>`;
            }).join('')}</div>` : '';

            return `
                <div class="chat-bubble-row ${propio ? 'propio' : 'externo'}">
                    <div class="chat-bubble rol-${M.esc(rolCls)}">
                        <div class="chat-bubble-head">
                            <strong>${M.esc(m.deNombre || nombreParticipante(m.de))}</strong>
                            <span>${m.esAlerta ? 'Alerta · ' : ''}${M.esc(m.hora || '')}</span>
                        </div>
                        <div class="chat-bubble-txt">${M.esc(m.texto || '')}</div>
                        ${receiptsHtml}
                    </div>
                </div>`;
        }).join('');

        requestAnimationFrame(() => { cont.scrollTop = cont.scrollHeight; });
    }

    // Guardas estrictas de solo lectura para Gerencia KPI (admin:main)
    async function enviarPayloadUnidad() {
        getM()?.showToast?.('Modo solo lectura · Gerencia KPI no puede comentar ni modificar unidades');
        return false;
    }

    async function enviarAvisoSimultaneoUnidad(e) {
        if (e) e.preventDefault();
        return enviarPayloadUnidad();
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
                .filter(h => h.stats.total > 0 || Boolean(h.meta.responsableActualNombre || h.meta.estadoActual))
                .filter(h => !q || `${h.meta.cliente || ''} ${h.meta.vehiculo || ''} ${h.meta.placas || ''} ${h.meta.folio || ''} ${h.meta.ultimoTexto || ''} ${h.meta.responsableActualNombre || ''} ${h.meta.estadoActual || ''}`.toLowerCase().includes(q))
                .sort((a, b) => (b.stats.noLeidos - a.stats.noLeidos) || (b.stats.ultimoTs - a.stats.ultimoTs));

            if (!hilos.length) {
                cont.innerHTML = `<div class="empty-state">Aún no hay hilos registrados. Selecciona un carro en "En Taller" para ver su situación actual.</div>`;
                return;
            }

            cont.innerHTML = hilos.map((h, idx) => {
                const m = h.meta;
                const sit = resolverEstadoUnidad(m);
                const sev = h.stats.noLeidos > 0 ? 'err' : 'info';
                const tagTxt = h.stats.noLeidos > 0
                    ? `${h.stats.noLeidos} nuevo(s)`
                    : (h.stats.total > 0 ? `${h.stats.total} msg · ${M.esc(m.ultimaHora || '')}` : M.esc(sit.estadoActual));
                return `<button type="button" class="unit-card ${sev} hub-unit-btn" data-hub-hilo="${idx}">
                    <div class="unit-top">
                        <span class="unit-title">${M.esc(m.vehiculo || 'Unidad')} · ${M.esc(m.placas || 'S/P')}</span>
                        <span class="unit-tag ${sev}">${tagTxt}</span>
                    </div>
                    <div class="unit-sub">${M.esc(m.cliente || 'Cliente')} · En manos de: ${M.esc(sit.responsableNombre)} · ${M.esc(sit.estadoActual)}</div>
                    <div class="unit-desc"><b>${M.esc(m.ultimoDeNombre || 'Reporte')}:</b> ${M.esc(sit.ultimoReporte)}</div>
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

        const unidades = obtenerUnidadesActivasParaChat()
            .filter(u => !q || `${u.cliente} ${u.vehiculo} ${u.placas} ${u.folio} ${u.tecnicoNombre} ${u.asesorNombre}`.toLowerCase().includes(q));

        if (!unidades.length) {
            cont.innerHTML = `<div class="empty-state">No hay unidades activas en taller en este momento.</div>`;
            return;
        }

        cont.innerHTML = unidades.slice(0, 40).map((u, idx) => {
            const st = obtenerConteoConversacion(u.unidadKey);
            const conv = chatState.conversaciones[u.unidadKey];
            const sit = resolverEstadoUnidad(conv?.meta, u);
            const badgeChat = st.noLeidos > 0
                ? `<span class="chat-mini-badge unread">${st.noLeidos} nuevo</span>`
                : (st.total > 0 ? `<span class="chat-mini-badge">${st.total} msg</span>` : `<span class="chat-mini-badge nuevo">Ver hilo</span>`);
            return `<button type="button" class="unit-card ${u._sev} hub-unit-btn" data-hub-u="${idx}">
                <div class="unit-top">
                    <span class="unit-title">${M.esc(u.vehiculo)} · ${M.esc(u.placas)}</span>
                    ${badgeChat}
                </div>
                <div class="unit-sub">${M.esc(u.cliente)} · ${M.esc(sit.responsableNombre)} · ${M.esc(sit.estadoActual)}</div>
                <div class="unit-desc">${M.esc(sit.ultimoReporte !== 'Sin reporte registrado' ? sit.ultimoReporte : (u.servicio || 'Unidad en proceso'))}</div>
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

    // #region 6. HELPER PARA BOTÓN DE ESTADO E HILO EN TARJETAS DE UNIDADES
    function badgeHtmlParaUnidad(u) {
        const uKey = construirUnidadKey(u);
        const st = obtenerConteoConversacion(uKey);
        if (st.noLeidos > 0) return `Estado (${st.noLeidos} nuevo)`;
        if (st.total > 0) return `Estado e Hilo (${st.total})`;
        return 'Ver Estado e Hilo';
    }
    // #endregion

    // #region 7. REGISTRO EN MKPI Y EVENTOS DOM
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
        M.usuarioParticipaOAsignado = usuarioParticipaOAsignado;
        M.debeNotificarConversacion = debeNotificarConversacion;
        M.resolverEstadoUnidad = resolverEstadoUnidad;
        M.conversacionesCache = chatState.conversaciones;
    }
    registrarEnMKPI();

    window.__TEST_HOOKS__ = window.__TEST_HOOKS__ || {};
    window.__TEST_HOOKS__.movilComunicacion = {
        esSoloLectura,
        puedeEditarEstadoUnidad,
        puedeComentarHilo,
        usuarioParticipaOAsignado,
        debeNotificarConversacion,
        resolverEstadoUnidad,
        obtenerConteoConversacion,
        enviarPayloadUnidad,
        enviarAvisoSimultaneoUnidad,
        chatState
    };

    document.addEventListener('DOMContentLoaded', () => {
        registrarEnMKPI();
        const M = getM();
        if (!M) return;

        M.$('btnHeaderChat')?.addEventListener('click', () => abrirHubComunicacion(obtenerTotalNoLeidosGlobal() > 0 ? 'hilos' : 'activos'));
        M.$('btnFabChat')?.addEventListener('click', () => abrirHubComunicacion(obtenerTotalNoLeidosGlobal() > 0 ? 'hilos' : 'activos'));
        M.$('btnCloseChatSheet')?.addEventListener('click', cerrarChatUnidad);
        M.$('chatSheetBackdrop')?.addEventListener('click', (e) => { if (e.target === M.$('chatSheetBackdrop')) cerrarChatUnidad(); });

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
