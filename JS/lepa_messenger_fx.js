// ============================================================================
// LEPA MESSENGER FX — MOTOR COMPARTIDO DE ZUMBIDOS, GUIÑOS Y STICKERS
// Estilo clásico MSN Messenger adaptado al ecosistema Hyundai Coatzacoalcos
// Compatible con: movil-asesor, movil, erick-kpi_hyundai, prepiking, progreso_trabajo
// ============================================================================
(function () {
    'use strict';

    if (window.LepaMessengerFX && window.LepaMessengerFX.__version === '1.0') return;

    const NUDGE_COOLDOWN_MS = 10000; // 10 segundos anti-spam
    const NUDGE_STORAGE_KEY = 'lepa_last_nudge_ts_v1';

    const esc = (s) => String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    // Catálogo de 9 guiños/stickers: 5 clásicos MSN + 4 prácticos de agencia/taller
    const WINKS = [
        {
            id: 'knock',
            categoria: 'msn',
            nombre: 'Toc-Toc',
            texto: '¡Toc-Toc! ¿Sigues ahí?',
            color: '#0EA5E9',
            bg: 'rgba(14,165,233,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-knock" aria-hidden="true">
                <circle cx="60" cy="60" r="46" fill="none" stroke="#38BDF8" stroke-width="4" class="lfx-ring-1"/>
                <circle cx="60" cy="60" r="30" fill="none" stroke="#0284C7" stroke-width="3.5" class="lfx-ring-2"/>
                <g class="lfx-fist">
                    <rect x="34" y="42" width="52" height="42" rx="16" fill="#FDBA74" stroke="#1E293B" stroke-width="3.5"/>
                    <rect x="36" y="34" width="13" height="24" rx="6" fill="#FED7AA" stroke="#1E293B" stroke-width="3"/>
                    <rect x="48" y="31" width="13" height="27" rx="6" fill="#FED7AA" stroke="#1E293B" stroke-width="3"/>
                    <rect x="60" y="32" width="13" height="26" rx="6" fill="#FED7AA" stroke="#1E293B" stroke-width="3"/>
                    <rect x="72" y="36" width="12" height="22" rx="6" fill="#FED7AA" stroke="#1E293B" stroke-width="3"/>
                    <path d="M35 64 Q60 56 84 65" fill="none" stroke="#1E293B" stroke-width="3" stroke-linecap="round"/>
                </g>
            </svg>`
        },
        {
            id: 'beso',
            categoria: 'msn',
            nombre: 'Beso',
            texto: '¡Muah! Un beso de Messenger',
            color: '#E11D48',
            bg: 'rgba(225,29,72,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-beso" aria-hidden="true">
                <path d="M24 28 C24 22 32 22 34 27 C36 22 44 22 44 28 C44 35 34 41 34 41 C34 41 24 35 24 28Z" fill="#FB7185" class="lfx-heart-a"/>
                <path d="M80 22 C80 17 87 17 89 21 C91 17 98 17 98 22 C98 28 89 33 89 33 C89 33 80 28 80 22Z" fill="#F43F5E" class="lfx-heart-b"/>
                <g class="lfx-lips">
                    <path d="M18 66 C30 46 48 44 60 55 C72 44 90 46 102 66 C86 62 72 64 60 66 C48 64 34 62 18 66 Z" fill="#E11D48" stroke="#881337" stroke-width="3" stroke-linejoin="round"/>
                    <path d="M18 66 C34 92 86 92 102 66 C85 73 72 72 60 70 C48 72 35 73 18 66 Z" fill="#F43F5E" stroke="#881337" stroke-width="3" stroke-linejoin="round"/>
                    <ellipse cx="45" cy="75" rx="9" ry="3.2" fill="#FFFFFF" opacity="0.55" transform="rotate(-10 45 75)"/>
                </g>
            </svg>`
        },
        {
            id: 'risa',
            categoria: 'msn',
            nombre: 'Carcajada',
            texto: '¡JAJAJA! Qué buena',
            color: '#F59E0B',
            bg: 'rgba(245,158,11,0.16)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-risa" aria-hidden="true">
                <g class="lfx-face">
                    <circle cx="60" cy="62" r="42" fill="#FDE047" stroke="#92400E" stroke-width="3.5"/>
                    <path d="M35 50 L49 55 L35 60" fill="none" stroke="#1E293B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M85 50 L71 55 L85 60" fill="none" stroke="#1E293B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
                    <path d="M34 70 Q60 100 86 70 Z" fill="#7F1D1D" stroke="#1E293B" stroke-width="3" stroke-linejoin="round"/>
                    <path d="M40 72 Q60 78 80 72" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>
                    <path d="M23 58 C17 65 20 74 26 72 C31 70 28 62 23 58Z" fill="#38BDF8" class="lfx-tear-l"/>
                    <path d="M97 58 C103 65 100 74 94 72 C89 70 92 62 97 58Z" fill="#38BDF8" class="lfx-tear-r"/>
                </g>
                <text x="14" y="26" font-size="14" font-weight="900" fill="#D97706" class="lfx-ha-1">JA!</text>
                <text x="82" y="24" font-size="13" font-weight="900" fill="#B45309" class="lfx-ha-2">JA!</text>
            </svg>`
        },
        {
            id: 'fiesta',
            categoria: 'msn',
            nombre: 'Cerdita Fiesta',
            texto: '¡Modo fiesta activado!',
            color: '#EC4899',
            bg: 'rgba(236,72,153,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-fiesta" aria-hidden="true">
                <circle cx="20" cy="28" r="4" fill="#F59E0B" class="lfx-conf-1"/>
                <circle cx="100" cy="24" r="4.5" fill="#10B981" class="lfx-conf-2"/>
                <rect x="92" y="42" width="7" height="7" rx="1.5" fill="#3B82F6" class="lfx-conf-3"/>
                <rect x="18" y="48" width="7" height="7" rx="1.5" fill="#EF4444" class="lfx-conf-2"/>
                <g class="lfx-pig">
                    <polygon points="60,12 46,38 74,38" fill="#8B5CF6" stroke="#1E293B" stroke-width="3" stroke-linejoin="round"/>
                    <circle cx="60" cy="11" r="4.5" fill="#FDE047" stroke="#1E293B" stroke-width="2"/>
                    <ellipse cx="34" cy="48" rx="11" ry="13" fill="#F9A8D4" stroke="#1E293B" stroke-width="3" transform="rotate(-24 34 48)"/>
                    <ellipse cx="86" cy="48" rx="11" ry="13" fill="#F9A8D4" stroke="#1E293B" stroke-width="3" transform="rotate(24 86 48)"/>
                    <circle cx="60" cy="68" r="34" fill="#FBCFE8" stroke="#1E293B" stroke-width="3.2"/>
                    <circle cx="47" cy="60" r="4" fill="#1E293B"/>
                    <circle cx="73" cy="60" r="4" fill="#1E293B"/>
                    <ellipse cx="60" cy="74" rx="15" ry="11" fill="#F472B6" stroke="#1E293B" stroke-width="2.8"/>
                    <circle cx="55" cy="74" r="2.7" fill="#831843"/>
                    <circle cx="65" cy="74" r="2.7" fill="#831843"/>
                    <path d="M48 90 Q60 98 72 90" fill="none" stroke="#1E293B" stroke-width="3" stroke-linecap="round"/>
                </g>
            </svg>`
        },
        {
            id: 'ojo',
            categoria: 'msn',
            nombre: 'Ojo Curioso',
            texto: 'Te estoy observando… 👀',
            color: '#6366F1',
            bg: 'rgba(99,102,241,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-ojo" aria-hidden="true">
                <g class="lfx-eye-wrap">
                    <path d="M12 60 Q60 16 108 60 Q60 104 12 60 Z" fill="#FFFFFF" stroke="#1E293B" stroke-width="4" stroke-linejoin="round"/>
                    <g class="lfx-iris">
                        <circle cx="60" cy="60" r="21" fill="#4F46E5" stroke="#1E293B" stroke-width="3"/>
                        <circle cx="60" cy="60" r="10" fill="#0F172A"/>
                        <circle cx="53" cy="53" r="5" fill="#FFFFFF"/>
                        <circle cx="67" cy="66" r="2.5" fill="#FFFFFF" opacity="0.7"/>
                    </g>
                </g>
            </svg>`
        },
        {
            id: 'reloj',
            categoria: 'agencia',
            nombre: '¡Apúrate!',
            texto: '¡Corre el tiempo! Cliente esperando',
            color: '#DC2626',
            bg: 'rgba(220,38,38,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-reloj" aria-hidden="true">
                <g class="lfx-clock">
                    <path d="M22 36 A16 16 0 0 1 44 22" fill="#EF4444" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
                    <path d="M98 36 A16 16 0 0 0 76 22" fill="#EF4444" stroke="#1E293B" stroke-width="3.2" stroke-linecap="round"/>
                    <line x1="36" y1="96" x2="28" y2="106" stroke="#1E293B" stroke-width="5" stroke-linecap="round"/>
                    <line x1="84" y1="96" x2="92" y2="106" stroke="#1E293B" stroke-width="5" stroke-linecap="round"/>
                    <circle cx="60" cy="64" r="36" fill="#EF4444" stroke="#1E293B" stroke-width="3.5"/>
                    <circle cx="60" cy="64" r="28" fill="#FFFFFF" stroke="#1E293B" stroke-width="2.5"/>
                    <line x1="60" y1="64" x2="60" y2="44" stroke="#1E293B" stroke-width="4" stroke-linecap="round" class="lfx-hand-m"/>
                    <line x1="60" y1="64" x2="76" y2="64" stroke="#DC2626" stroke-width="3.5" stroke-linecap="round"/>
                    <circle cx="60" cy="64" r="4" fill="#1E293B"/>
                </g>
            </svg>`
        },
        {
            id: 'fuego',
            categoria: 'agencia',
            nombre: '¡Urgente!',
            texto: '¡Unidad urgente / en llamas!',
            color: '#EA580C',
            bg: 'rgba(234,88,12,0.15)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-fuego" aria-hidden="true">
                <g class="lfx-flame-outer">
                    <path d="M60 12 C78 34 96 52 94 75 C92 95 78 106 60 106 C42 106 28 95 26 75 C24 56 36 42 42 32 C44 43 49 47 52 46 C48 32 52 20 60 12 Z" fill="#F97316" stroke="#9A3412" stroke-width="3.2" stroke-linejoin="round"/>
                    <path d="M60 44 C72 58 80 70 78 84 C76 96 69 102 60 102 C51 102 44 96 42 84 C40 71 49 58 60 44 Z" fill="#FDE047" class="lfx-flame-inner"/>
                </g>
            </svg>`
        },
        {
            id: 'aplausos',
            categoria: 'agencia',
            nombre: '¡Bien hecho!',
            texto: '¡Excelente trabajo equipo!',
            color: '#16A34A',
            bg: 'rgba(22,163,74,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-aplausos" aria-hidden="true">
                <g class="lfx-trophy">
                    <path d="M36 26 H84 V52 C84 68 73 79 60 79 C47 79 36 68 36 52 Z" fill="#FACC15" stroke="#854D0E" stroke-width="3.2"/>
                    <path d="M36 34 H22 C22 50 28 58 37 58" fill="none" stroke="#CA8A04" stroke-width="4" stroke-linecap="round"/>
                    <path d="M84 34 H98 C98 50 92 58 83 58" fill="none" stroke="#CA8A04" stroke-width="4" stroke-linecap="round"/>
                    <rect x="54" y="79" width="12" height="14" fill="#CA8A04" stroke="#854D0E" stroke-width="2.5"/>
                    <rect x="40" y="93" width="40" height="11" rx="4" fill="#854D0E"/>
                    <polygon points="60,36 64,46 75,46 66,53 69,63 60,57 51,63 54,53 45,46 56,46" fill="#FFFFFF" opacity="0.9"/>
                </g>
                <circle cx="24" cy="20" r="4" fill="#22C55E" class="lfx-conf-1"/>
                <circle cx="96" cy="22" r="4" fill="#F59E0B" class="lfx-conf-2"/>
            </svg>`
        },
        {
            id: 'rayo',
            categoria: 'agencia',
            nombre: 'Prioridad',
            texto: '¡Atención prioritaria ahora!',
            color: '#2563EB',
            bg: 'rgba(37,99,235,0.14)',
            svg: `<svg viewBox="0 0 120 120" class="lfx-svg lfx-anim-rayo" aria-hidden="true">
                <circle cx="60" cy="60" r="45" fill="#DBEAFE" stroke="#2563EB" stroke-width="3" class="lfx-ring-1"/>
                <polygon points="68,14 28,66 56,66 48,106 92,52 63,52" fill="#FACC15" stroke="#1E3A8A" stroke-width="3.5" stroke-linejoin="round" class="lfx-bolt"/>
            </svg>`
        }
    ];

    const WINKS_MAP = Object.fromEntries(WINKS.map(w => [w.id, w]));

    function getWink(id) {
        return WINKS_MAP[id] || WINKS[0];
    }

    // ==================== AUDIO WEB AUDIO API (CERO ARCHIVOS EXTERNOS) ====================
    function getAudioCtx() {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        try { return new Ctx(); } catch { return null; }
    }

    function playBuzzSound() {
        const ctx = getAudioCtx();
        if (!ctx) return;
        try {
            // Sonido clásico de zumbido MSN (doble ráfaga vibrante)
            [0, 0.24].forEach((offset) => {
                const osc = ctx.createOscillator();
                const lfo = ctx.createOscillator();
                const lfoGain = ctx.createGain();
                const gain = ctx.createGain();

                osc.type = 'sawtooth';
                osc.frequency.value = 175;
                lfo.type = 'square';
                lfo.frequency.value = 28;
                lfoGain.gain.value = 42;

                lfo.connect(lfoGain);
                lfoGain.connect(osc.frequency);

                const t0 = ctx.currentTime + offset;
                gain.gain.setValueAtTime(0.001, t0);
                gain.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
                gain.gain.setValueAtTime(0.15, t0 + 0.14);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.20);

                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t0);
                lfo.start(t0);
                osc.stop(t0 + 0.21);
                lfo.stop(t0 + 0.21);
            });
        } catch { /* autoplay bloqueado */ }
    }

    function playWinkSound(fxId) {
        const ctx = getAudioCtx();
        if (!ctx) return;
        const playTone = (freq, start, dur, type = 'sine', vol = 0.12, endFreq = null) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            const t0 = ctx.currentTime + start;
            osc.frequency.setValueAtTime(freq, t0);
            if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + dur);
            gain.gain.setValueAtTime(0.001, t0);
            gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + dur + 0.02);
        };

        try {
            switch (fxId) {
                case 'knock':
                    [0, 0.17, 0.34].forEach(t => playTone(210, t, 0.09, 'triangle', 0.22, 85));
                    break;
                case 'beso':
                    playTone(420, 0, 0.14, 'sine', 0.14, 980);
                    playTone(980, 0.14, 0.18, 'triangle', 0.12, 520);
                    break;
                case 'risa':
                    [523, 659, 587, 784, 659, 880].forEach((f, i) => playTone(f, i * 0.085, 0.08, 'triangle', 0.12));
                    break;
                case 'fiesta':
                    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, i * 0.09, 0.22, 'triangle', 0.13));
                    break;
                case 'ojo':
                    playTone(300, 0, 0.18, 'sine', 0.13, 680);
                    playTone(680, 0.22, 0.18, 'sine', 0.11, 380);
                    break;
                case 'reloj':
                    for (let i = 0; i < 6; i++) {
                        playTone(i % 2 === 0 ? 1280 : 1020, i * 0.075, 0.07, 'square', 0.08);
                    }
                    break;
                case 'fuego':
                    playTone(320, 0, 0.25, 'sawtooth', 0.1, 620);
                    playTone(620, 0.22, 0.28, 'triangle', 0.13, 880);
                    break;
                case 'aplausos':
                    [587.33, 739.99, 880, 1174.66].forEach((f, i) => playTone(f, i * 0.08, 0.26, 'sine', 0.13));
                    break;
                case 'rayo':
                    playTone(920, 0, 0.12, 'sawtooth', 0.11, 260);
                    playTone(1180, 0.13, 0.18, 'triangle', 0.12, 420);
                    break;
                default:
                    playTone(660, 0, 0.15, 'sine', 0.12);
                    playTone(880, 0.14, 0.2, 'sine', 0.12);
            }
        } catch { /* noop */ }
    }

    // ==================== COOLDOWN ANTI-SPAM (10 SEGUNDOS) ====================
    let lastNudgeMemory = 0;

    function getLastNudgeTs() {
        try {
            const s = Number(sessionStorage.getItem(NUDGE_STORAGE_KEY) || 0);
            return Math.max(lastNudgeMemory, Number.isFinite(s) ? s : 0);
        } catch {
            return lastNudgeMemory;
        }
    }

    function getNudgeCooldownRemaining() {
        const diff = Date.now() - getLastNudgeTs();
        return diff >= NUDGE_COOLDOWN_MS ? 0 : (NUDGE_COOLDOWN_MS - diff);
    }

    function canSendNudge() {
        return getNudgeCooldownRemaining() === 0;
    }

    function markNudgeSent() {
        lastNudgeMemory = Date.now();
        try { sessionStorage.setItem(NUDGE_STORAGE_KEY, String(lastNudgeMemory)); } catch { /* noop */ }
    }

    // ==================== NOTIFICACIONES DEL SISTEMA ====================
    function requestNotifyPermission() {
        try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
            }
        } catch { /* noop */ }
    }

    function notifySystem(title, body, force = false) {
        try {
            if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
            if (!force && document.visibilityState === 'visible' && document.hasFocus()) return;
            const n = new Notification(title || 'LEPA · Hyundai Coatza', {
                body: body || '',
                tag: 'lepa-hyundai-msg',
                renotify: true
            });
            n.onclick = () => { try { window.focus(); n.close(); } catch { /* noop */ } };
        } catch { /* noop */ }
    }

    // ==================== ESTILOS CSS INYECTADOS UNA SOLA VEZ ====================
    function injectStyles() {
        if (document.getElementById('lepa-messenger-fx-css')) return;
        const style = document.createElement('style');
        style.id = 'lepa-messenger-fx-css';
        style.textContent = `
            /* Sacudida de pantalla (Zumbido MSN) */
            @keyframes lfxScreenShake {
                0%, 100% { transform: translate3d(0, 0, 0); }
                10% { transform: translate3d(-10px, -6px, 0) rotate(-0.6deg); }
                20% { transform: translate3d(10px, 6px, 0) rotate(0.6deg); }
                30% { transform: translate3d(-11px, 5px, 0) rotate(-0.6deg); }
                40% { transform: translate3d(11px, -5px, 0) rotate(0.6deg); }
                50% { transform: translate3d(-8px, 4px, 0); }
                60% { transform: translate3d(8px, -4px, 0); }
                75% { transform: translate3d(-5px, 2px, 0); }
                90% { transform: translate3d(4px, -2px, 0); }
            }
            .lfx-nudge-shake {
                animation: lfxScreenShake 0.68s cubic-bezier(.36,.07,.19,.97) both !important;
            }

            /* Banner flotante de Zumbido */
            #lfxNudgeBanner {
                position: fixed;
                top: 16px;
                left: 50%;
                transform: translate(-50%, -140%);
                z-index: 99999;
                background: linear-gradient(135deg, #002C5F, #1D4ED8);
                color: #FFFFFF;
                padding: 11px 18px;
                border-radius: 999px;
                border: 2px solid rgba(250, 204, 21, 0.85);
                box-shadow: 0 14px 36px rgba(0, 44, 95, 0.42);
                display: flex;
                align-items: center;
                gap: 9px;
                font-family: -apple-system, BlinkMacSystemFont, 'DM Sans', 'Segoe UI', sans-serif;
                font-size: 0.86rem;
                font-weight: 800;
                max-width: calc(100vw - 28px);
                transition: transform 0.28s cubic-bezier(0.22, 1.2, 0.36, 1);
                pointer-events: none;
            }
            #lfxNudgeBanner.visible { transform: translate(-50%, 0); }
            #lfxNudgeBanner .lfx-bolt-ic { font-size: 1.15rem; animation: lfxPulse 0.4s infinite alternate; }

            /* Escenario pantalla grande para Guiños (Winks) */
            #lfxWinkStage {
                position: fixed;
                inset: 0;
                z-index: 99998;
                background: rgba(10, 16, 28, 0.56);
                backdrop-filter: blur(6px);
                -webkit-backdrop-filter: blur(6px);
                display: none;
                align-items: center;
                justify-content: center;
                padding: 20px;
                cursor: pointer;
                font-family: -apple-system, BlinkMacSystemFont, 'DM Sans', 'Segoe UI', sans-serif;
            }
            #lfxWinkStage.abierto {
                display: flex;
                animation: lfxStageIn 0.26s cubic-bezier(0.22, 1.25, 0.36, 1);
            }
            @keyframes lfxStageIn {
                from { opacity: 0; transform: scale(0.84); }
                to { opacity: 1; transform: scale(1); }
            }
            .lfx-stage-card {
                width: min(320px, 90vw);
                background: radial-gradient(circle at top, #FFFFFF 0%, #F1F5F9 100%);
                color: #0F172A;
                border-radius: 28px;
                padding: 24px 20px 20px;
                text-align: center;
                box-shadow: 0 28px 64px rgba(0, 0, 0, 0.38);
                border: 2px solid rgba(255, 255, 255, 0.8);
                position: relative;
            }
            .lfx-stage-sender {
                display: inline-block;
                font-size: 0.72rem;
                font-weight: 800;
                text-transform: uppercase;
                letter-spacing: 0.05em;
                padding: 4px 11px;
                border-radius: 999px;
                background: #002C5F;
                color: #FFFFFF;
                margin-bottom: 10px;
            }
            .lfx-stage-art {
                width: 178px;
                height: 178px;
                margin: 2px auto 8px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            .lfx-stage-title {
                font-size: 1.22rem;
                font-weight: 800;
                letter-spacing: -0.02em;
                color: #0F172A;
                margin: 0;
            }
            .lfx-stage-sub {
                font-size: 0.82rem;
                font-weight: 600;
                color: #475569;
                margin-top: 4px;
            }
            .lfx-stage-hint {
                font-size: 0.68rem;
                color: #94A3B8;
                margin-top: 10px;
            }

            /* Animaciones SVG de los 9 guiños/stickers */
            .lfx-svg { width: 100%; height: 100%; overflow: visible; }
            @keyframes lfxPulse { from { transform: scale(0.95); } to { transform: scale(1.14); } }
            @keyframes lfxKnock {
                0%, 100% { transform: scale(1) translateY(0); }
                15%, 45%, 75% { transform: scale(1.22) translateY(-4px); }
                30%, 60% { transform: scale(0.92) translateY(2px); }
            }
            @keyframes lfxRing {
                0% { opacity: 0.9; transform: scale(0.75); }
                100% { opacity: 0; transform: scale(1.32); }
            }
            .lfx-anim-knock .lfx-fist { transform-origin: 60px 62px; animation: lfxKnock 1.2s ease-in-out infinite; }
            .lfx-anim-knock .lfx-ring-1 { transform-origin: 60px 60px; animation: lfxRing 1.2s ease-out infinite; }
            .lfx-anim-knock .lfx-ring-2 { transform-origin: 60px 60px; animation: lfxRing 1.2s ease-out 0.25s infinite; }

            @keyframes lfxBeso {
                0%, 100% { transform: scale(1); }
                35% { transform: scale(1.18) rotate(-5deg); }
                65% { transform: scale(0.94) rotate(4deg); }
            }
            @keyframes lfxFloatUp {
                0% { transform: translateY(6px) scale(0.75); opacity: 0.2; }
                50% { transform: translateY(-6px) scale(1.1); opacity: 1; }
                100% { transform: translateY(-14px) scale(0.9); opacity: 0; }
            }
            .lfx-anim-beso .lfx-lips { transform-origin: 60px 68px; animation: lfxBeso 1.15s ease-in-out infinite; }
            .lfx-anim-beso .lfx-heart-a { animation: lfxFloatUp 1.3s ease-out infinite; }
            .lfx-anim-beso .lfx-heart-b { animation: lfxFloatUp 1.3s ease-out 0.45s infinite; }

            @keyframes lfxLaugh {
                0%, 100% { transform: translateY(0) rotate(0deg); }
                20% { transform: translateY(-6px) rotate(-6deg); }
                40% { transform: translateY(2px) rotate(6deg); }
                60% { transform: translateY(-5px) rotate(-4deg); }
                80% { transform: translateY(1px) rotate(4deg); }
            }
            .lfx-anim-risa .lfx-face { transform-origin: 60px 62px; animation: lfxLaugh 0.72s ease-in-out infinite; }
            .lfx-anim-risa .lfx-ha-1 { animation: lfxFloatUp 1.1s ease-out infinite; }
            .lfx-anim-risa .lfx-ha-2 { animation: lfxFloatUp 1.1s ease-out 0.35s infinite; }

            @keyframes lfxDance {
                0%, 100% { transform: translateY(0) rotate(-5deg); }
                50% { transform: translateY(-9px) rotate(5deg); }
            }
            .lfx-anim-fiesta .lfx-pig { transform-origin: 60px 72px; animation: lfxDance 0.65s ease-in-out infinite; }
            .lfx-conf-1 { animation: lfxFloatUp 1.2s ease-in-out infinite; }
            .lfx-conf-2 { animation: lfxFloatUp 1.2s ease-in-out 0.35s infinite; }
            .lfx-conf-3 { animation: lfxFloatUp 1.2s ease-in-out 0.7s infinite; }

            @keyframes lfxEyeScan {
                0%, 100% { transform: translateX(0); }
                25% { transform: translateX(-12px); }
                75% { transform: translateX(12px); }
            }
            @keyframes lfxBlink {
                0%, 44%, 52%, 100% { transform: scaleY(1); }
                48% { transform: scaleY(0.12); }
            }
            .lfx-anim-ojo .lfx-iris { animation: lfxEyeScan 1.8s ease-in-out infinite; }
            .lfx-anim-ojo .lfx-eye-wrap { transform-origin: 60px 60px; animation: lfxBlink 2.4s ease-in-out infinite; }

            @keyframes lfxAlarm {
                0%, 100% { transform: rotate(0deg); }
                15% { transform: rotate(-13deg) translateY(-3px); }
                30% { transform: rotate(13deg) translateY(-3px); }
                45% { transform: rotate(-11deg) translateY(-2px); }
                60% { transform: rotate(11deg) translateY(-2px); }
            }
            .lfx-anim-reloj .lfx-clock { transform-origin: 60px 64px; animation: lfxAlarm 0.55s ease-in-out infinite; }

            @keyframes lfxFlame {
                0%, 100% { transform: scaleY(1) scaleX(1) skewX(0deg); }
                50% { transform: scaleY(1.1) scaleX(0.94) skewX(-3deg); }
            }
            .lfx-anim-fuego .lfx-flame-outer { transform-origin: 60px 104px; animation: lfxFlame 0.55s ease-in-out infinite; }
            .lfx-anim-fuego .lfx-flame-inner { transform-origin: 60px 102px; animation: lfxFlame 0.42s ease-in-out 0.1s infinite; }

            .lfx-anim-aplausos .lfx-trophy { transform-origin: 60px 96px; animation: lfxDance 0.78s ease-in-out infinite; }
            .lfx-anim-rayo .lfx-bolt { transform-origin: 60px 60px; animation: lfxPulse 0.45s ease-in-out infinite alternate; }
            .lfx-anim-rayo .lfx-ring-1 { transform-origin: 60px 60px; animation: lfxRing 1.1s ease-out infinite; }

            /* Render dentro de burbujas de chat */
            .lfx-msg-zumbido {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                padding: 7px 11px;
                border-radius: 12px;
                background: linear-gradient(135deg, rgba(250,204,21,0.22), rgba(245,158,11,0.18));
                border: 1px solid rgba(245,158,11,0.5);
                font-size: 0.8rem;
                font-weight: 800;
                line-height: 1.3;
            }
            .lfx-msg-guino {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 8px 11px;
                border-radius: 14px;
                background: rgba(255, 255, 255, 0.14);
                border: 1px solid rgba(148, 163, 184, 0.35);
                cursor: pointer;
                text-align: left;
                color: inherit;
                font-family: inherit;
                width: 100%;
                transition: transform 0.14s ease;
            }
            .lfx-msg-guino:active { transform: scale(0.97); }
            .lfx-msg-guino-ico { width: 48px; height: 48px; flex-shrink: 0; }
            .lfx-msg-guino-meta { min-width: 0; flex: 1; }
            .lfx-msg-guino-meta strong { display: block; font-size: 0.83rem; font-weight: 800; }
            .lfx-msg-guino-meta span { display: block; font-size: 0.7rem; opacity: 0.82; margin-top: 2px; }

            .lfx-msg-sticker {
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 4px;
                padding: 4px 8px;
                text-align: center;
            }
            .lfx-msg-sticker-art { width: 74px; height: 74px; }
            .lfx-msg-sticker-lbl { font-size: 0.74rem; font-weight: 700; opacity: 0.9; }

            /* Toolbar y Popover selector de Zumbido / Guiños */
            .lfx-toolbar-wrap {
                position: relative;
                display: flex;
                flex-direction: column;
                gap: 6px;
            }
            .lfx-toolbar-row {
                display: flex;
                align-items: center;
                gap: 7px;
                flex-wrap: wrap;
            }
            .lfx-tool-btn {
                border: 1px solid rgba(0, 44, 95, 0.18);
                background: #F1F5F9;
                color: #0F172A;
                border-radius: 999px;
                height: 34px;
                padding: 0 12px;
                font-family: inherit;
                font-size: 0.76rem;
                font-weight: 800;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                cursor: pointer;
                transition: transform 0.12s ease, background-color 0.14s ease;
            }
            .lfx-tool-btn:active { transform: scale(0.95); }
            .lfx-tool-btn.nudge {
                background: #FEF3C7;
                border-color: rgba(217, 119, 6, 0.35);
                color: #92400E;
            }
            .lfx-tool-btn.nudge:disabled {
                opacity: 0.55;
                cursor: not-allowed;
            }
            .lfx-tool-btn.wink.abierto {
                background: #002C5F;
                border-color: #002C5F;
                color: #FFFFFF;
            }
            .lfx-toolbar-wrap.theme-dark .lfx-tool-btn {
                background: rgba(255, 255, 255, 0.08);
                border-color: rgba(255, 255, 255, 0.16);
                color: #F8FAFC;
            }
            .lfx-toolbar-wrap.theme-dark .lfx-tool-btn.nudge {
                background: rgba(245, 158, 11, 0.22);
                border-color: rgba(251, 191, 36, 0.4);
                color: #FDE68A;
            }
            .lfx-toolbar-wrap.theme-dark .lfx-tool-btn.wink.abierto {
                background: #38BDF8;
                border-color: #38BDF8;
                color: #0F172A;
            }

            .lfx-picker {
                display: none;
                background: #FFFFFF;
                color: #0F172A;
                border: 1px solid rgba(15, 23, 42, 0.12);
                border-radius: 16px;
                padding: 10px;
                box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
            }
            .lfx-picker.abierto { display: block; }
            .lfx-toolbar-wrap.theme-dark .lfx-picker {
                background: #1C2331;
                color: #F8FAFC;
                border-color: rgba(255, 255, 255, 0.14);
            }
            .lfx-mode-bar {
                display: grid;
                grid-template-columns: repeat(2, 1fr);
                gap: 4px;
                padding: 3px;
                border-radius: 11px;
                background: rgba(148, 163, 184, 0.18);
                margin-bottom: 9px;
            }
            .lfx-mode-btn {
                border: none;
                background: transparent;
                color: inherit;
                opacity: 0.72;
                border-radius: 8px;
                height: 30px;
                font-family: inherit;
                font-size: 0.72rem;
                font-weight: 700;
                cursor: pointer;
            }
            .lfx-mode-btn.activo {
                background: #002C5F;
                color: #FFFFFF;
                opacity: 1;
            }
            .lfx-toolbar-wrap.theme-dark .lfx-mode-btn.activo {
                background: #38BDF8;
                color: #0F172A;
            }
            .lfx-wink-grid {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 6px;
            }
            .lfx-wink-opt {
                border: 1px solid rgba(148, 163, 184, 0.24);
                background: rgba(148, 163, 184, 0.08);
                color: inherit;
                border-radius: 12px;
                padding: 7px 4px;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 4px;
                font-family: inherit;
                cursor: pointer;
                transition: transform 0.12s ease, border-color 0.14s ease;
            }
            .lfx-wink-opt:active { transform: scale(0.93); }
            .lfx-wink-opt:hover { border-color: #002C5F; }
            .lfx-wink-opt-art { width: 42px; height: 42px; }
            .lfx-wink-opt span { font-size: 0.68rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        `;
        document.head.appendChild(style);
    }

    // ==================== REPRODUCCIÓN DE ZUMBIDOS Y GUIÑOS ====================
    let nudgeBannerTimer = null;
    let winkStageTimer = null;

    function playNudge({ deNombre = 'Alguien', texto = '', vibrar = true, sonido = true, targetEl = null } = {}) {
        injectStyles();

        // 1. Sonido clásico MSN
        if (sonido) playBuzzSound();

        // 2. Vibración física en celular
        if (vibrar) {
            try { if (navigator.vibrate) navigator.vibrate([110, 50, 110, 50, 160]); } catch { /* noop */ }
        }

        // 3. Sacudida visual de la ventana/app
        const el = targetEl || document.querySelector('.app-shell') || document.body;
        if (el) {
            el.classList.remove('lfx-nudge-shake');
            void el.offsetWidth;
            el.classList.add('lfx-nudge-shake');
            setTimeout(() => el.classList.remove('lfx-nudge-shake'), 750);
        }

        // 4. Banner flotante de zumbido
        let banner = document.getElementById('lfxNudgeBanner');
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'lfxNudgeBanner';
            banner.setAttribute('role', 'alert');
            document.body.appendChild(banner);
        }
        const label = `${deNombre} te envió un zumbido`;
        banner.innerHTML = `<span class="lfx-bolt-ic">⚡</span><span>${esc(label)}${texto && !/zumbido/i.test(texto) ? ` · ${esc(texto)}` : ''}</span>`;
        banner.classList.add('visible');
        clearTimeout(nudgeBannerTimer);
        nudgeBannerTimer = setTimeout(() => banner.classList.remove('visible'), 3400);

        // 5. Notificación del navegador si está en segundo plano
        notifySystem('⚡ Zumbido LEPA', label);
    }

    function playWink(fxId, { deNombre = 'Equipo', sonido = true } = {}) {
        injectStyles();
        const w = getWink(fxId);

        let stage = document.getElementById('lfxWinkStage');
        if (!stage) {
            stage = document.createElement('div');
            stage.id = 'lfxWinkStage';
            stage.addEventListener('click', () => {
                clearTimeout(winkStageTimer);
                stage.classList.remove('abierto');
            });
            document.body.appendChild(stage);
        }

        stage.innerHTML = `
            <div class="lfx-stage-card">
                <div class="lfx-stage-sender">🎬 ${esc(deNombre)}</div>
                <div class="lfx-stage-art">${w.svg}</div>
                <h4 class="lfx-stage-title">${esc(w.nombre)}</h4>
                <div class="lfx-stage-sub">${esc(w.texto)}</div>
                <div class="lfx-stage-hint">Toca para cerrar</div>
            </div>
        `;
        stage.classList.add('abierto');

        if (sonido) playWinkSound(w.id);
        try { if (navigator.vibrate) navigator.vibrate([22, 35, 22]); } catch { /* noop */ }
        notifySystem(`🎬 Guiño de ${deNombre}`, `${w.nombre}: ${w.texto}`);

        clearTimeout(winkStageTimer);
        winkStageTimer = setTimeout(() => {
            stage.classList.remove('abierto');
        }, 2800);
    }

    function triggerIncomingFx(msg, { vibrar = true, sonido = true, targetEl = null } = {}) {
        if (!msg || !msg.tipoFx) return false;
        const deNombre = msg.deNombre || 'Equipo';
        if (msg.tipoFx === 'zumbido') {
            playNudge({ deNombre, texto: msg.texto || '', vibrar, sonido, targetEl });
            return true;
        }
        if (msg.tipoFx === 'guino') {
            playWink(msg.fxId || 'knock', { deNombre, sonido });
            return true;
        }
        if (msg.tipoFx === 'sticker') {
            if (sonido) playWinkSound(msg.fxId || 'knock');
            notifySystem(`✨ Sticker de ${deNombre}`, msg.texto || getWink(msg.fxId).nombre);
            return true;
        }
        return false;
    }

    // ==================== RENDER HTML PARA BURBUJAS Y TARJETAS ====================
    function renderMessageFxHtml(msg) {
        if (!msg || !msg.tipoFx) return null;
        injectStyles();

        if (msg.tipoFx === 'zumbido') {
            const extra = msg.texto && !/^⚡\s*zumbido/i.test(msg.texto) ? ` · ${esc(msg.texto)}` : '';
            return `<div class="lfx-msg-zumbido"><span>⚡</span><span>Zumbido enviado${extra}</span></div>`;
        }

        if (msg.tipoFx === 'guino') {
            const w = getWink(msg.fxId);
            return `<button type="button" class="lfx-msg-guino" data-lepa-replay-wink="${esc(w.id)}" data-lepa-replay-from="${esc(msg.deNombre || 'Equipo')}">
                <span class="lfx-msg-guino-ico">${w.svg}</span>
                <span class="lfx-msg-guino-meta">
                    <strong>${esc(w.nombre)}</strong>
                    <span>▶ Toca para ver guiño en grande</span>
                </span>
            </button>`;
        }

        if (msg.tipoFx === 'sticker') {
            const w = getWink(msg.fxId);
            return `<div class="lfx-msg-sticker">
                <div class="lfx-msg-sticker-art">${w.svg}</div>
                <div class="lfx-msg-sticker-lbl">${esc(w.nombre)}</div>
            </div>`;
        }

        return null;
    }

    // Listener global delegado para reproducir cualquier guiño al tocarlo en el historial
    document.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-lepa-replay-wink]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        playWink(btn.dataset.lepaReplayWink, {
            deNombre: btn.dataset.lepaReplayFrom || 'LEPA',
            sonido: true
        });
    });

    // ==================== TOOLBAR REUTILIZABLE (ZUMBIDO + GUIÑOS / STICKERS) ====================
    function mountFxToolbar(container, { onSendNudge, onSendWink, theme = 'light', compact = false } = {}) {
        if (!container) return null;
        injectStyles();

        let mode = 'guino'; // 'guino' (pantalla grande) | 'sticker' (burbuja)
        let cooldownInterval = null;

        container.innerHTML = `
            <div class="lfx-toolbar-wrap ${theme === 'dark' ? 'theme-dark' : ''}">
                <div class="lfx-toolbar-row">
                    <button type="button" class="lfx-tool-btn nudge" data-lfx-nudge>
                        <span>⚡</span>
                        <span data-lfx-nudge-lbl>${compact ? 'Zumbido' : 'Enviar Zumbido'}</span>
                    </button>
                    <button type="button" class="lfx-tool-btn wink" data-lfx-toggle-picker>
                        <span>🎬</span>
                        <span>${compact ? 'Guiños' : 'Guiños y Stickers'}</span>
                    </button>
                </div>
                <div class="lfx-picker" data-lfx-picker>
                    <div class="lfx-mode-bar">
                        <button type="button" class="lfx-mode-btn activo" data-lfx-mode="guino">🎬 Guiño (pantalla)</button>
                        <button type="button" class="lfx-mode-btn" data-lfx-mode="sticker">✨ Sticker (en chat)</button>
                    </div>
                    <div class="lfx-wink-grid">
                        ${WINKS.map(w => `
                            <button type="button" class="lfx-wink-opt" data-lfx-wink-id="${esc(w.id)}" title="${esc(w.texto)}">
                                <span class="lfx-wink-opt-art">${w.svg}</span>
                                <span>${esc(w.nombre)}</span>
                            </button>
                        `).join('')}
                    </div>
                </div>
            </div>
        `;

        const btnNudge = container.querySelector('[data-lfx-nudge]');
        const lblNudge = container.querySelector('[data-lfx-nudge-lbl]');
        const btnToggle = container.querySelector('[data-lfx-toggle-picker]');
        const picker = container.querySelector('[data-lfx-picker]');

        const syncCooldown = () => {
            const rem = getNudgeCooldownRemaining();
            if (rem > 0) {
                btnNudge.disabled = true;
                lblNudge.textContent = `Espera ${Math.ceil(rem / 1000)}s`;
                if (!cooldownInterval) {
                    cooldownInterval = setInterval(syncCooldown, 400);
                }
            } else {
                btnNudge.disabled = false;
                lblNudge.textContent = compact ? 'Zumbido' : 'Enviar Zumbido';
                if (cooldownInterval) {
                    clearInterval(cooldownInterval);
                    cooldownInterval = null;
                }
            }
        };
        syncCooldown();

        btnNudge.addEventListener('click', async () => {
            requestNotifyPermission();
            const rem = getNudgeCooldownRemaining();
            if (rem > 0) {
                syncCooldown();
                return;
            }
            if (typeof onSendNudge === 'function') {
                const ok = await onSendNudge();
                if (ok !== false) {
                    markNudgeSent();
                    syncCooldown();
                }
            }
        });

        btnToggle.addEventListener('click', () => {
            requestNotifyPermission();
            const open = picker.classList.toggle('abierto');
            btnToggle.classList.toggle('abierto', open);
        });

        container.querySelectorAll('[data-lfx-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                mode = btn.dataset.lfxMode === 'sticker' ? 'sticker' : 'guino';
                container.querySelectorAll('[data-lfx-mode]').forEach(b => b.classList.toggle('activo', b === btn));
            });
        });

        container.querySelectorAll('[data-lfx-wink-id]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const w = getWink(btn.dataset.lfxWinkId);
                picker.classList.remove('abierto');
                btnToggle.classList.remove('abierto');
                if (typeof onSendWink === 'function') {
                    await onSendWink({
                        fxId: w.id,
                        tipoFx: mode,
                        nombre: w.nombre,
                        texto: `${mode === 'guino' ? '🎬' : '✨'} ${w.nombre}: ${w.texto}`
                    });
                }
            });
        });

        return {
            closePicker() {
                picker.classList.remove('abierto');
                btnToggle.classList.remove('abierto');
            },
            syncCooldown
        };
    }

    injectStyles();

    window.LepaMessengerFX = {
        __version: '1.0',
        NUDGE_COOLDOWN_MS,
        WINKS,
        getWink,
        canSendNudge,
        getNudgeCooldownRemaining,
        markNudgeSent,
        playNudge,
        playWink,
        triggerIncomingFx,
        renderMessageFxHtml,
        mountFxToolbar,
        requestNotifyPermission,
        notifySystem
    };
})();
