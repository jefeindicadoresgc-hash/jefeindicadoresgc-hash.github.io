// ============================================================================
// DATA HUB CENTRALIZADO DE FIREBASE (R2: GET/ONCE + POLLING 90s VISIBILITY-AWARE)
// Unifica descargas de Firestore y Realtime DB evitando listeners abiertos
// continuos innecesarios y exponiendo refreshNow() + estado de sincronización.
// ============================================================================

(function () {
    const cache = {
        comisiones_app: null,             // { docs: { [id]: datos }, rawDocs: { [id]: docData } }
        citas_diarias: null,              // objeto raw RTDB
        historial_completado: null,       // objeto raw RTDB
        ordenes_facturadas_detalle: null, // objeto raw RTDB { YYYY_MM: {...} }
        kpi_taller: null                  // objeto raw RTDB
    };

    const subscribers = {
        comisiones_app: new Set(),
        citas_diarias: new Set(),
        historial_completado: new Set(),
        ordenes_facturadas_detalle: new Set(),
        kpi_taller: new Set()
    };

    const started = {
        comisiones_app: false,
        citas_diarias: false,
        historial_completado: false,
        ordenes_facturadas_detalle: false,
        kpi_taller: false
    };

    const inFlight = new Map();
    let pollerInstance = null;
    let lastUpdatedAt = 0;

    function getSelectedMonthKey() {
        const hoy = new Date();
        const mes = document.getElementById('select-mes')?.value || String(hoy.getMonth() + 1).padStart(2, '0');
        const anio = document.getElementById('select-anio')?.value || String(hoy.getFullYear());
        return `${anio}_${String(mes).padStart(2, '0')}`;
    }

    function notificar(canal, payload) {
        cache[canal] = payload;
        subscribers[canal].forEach(cb => {
            try {
                cb(payload);
            } catch (err) {
                console.error(`Error en suscriptor DataHub (${canal}):`, err);
            }
        });
    }

    function formatSyncText(ts) {
        if (!ts) return 'Sin actualizar';
        const d = new Date(ts);
        return `Actualizado ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    }

    function actualizarMetaUI() {
        const el = document.getElementById('adminSyncMeta');
        if (el) el.textContent = pollerInstance ? pollerInstance.getLastUpdatedText() : formatSyncText(lastUpdatedAt);
    }

    function fetchFsQueryOnce(queryRef) {
        if (!queryRef) return Promise.resolve({ empty: true, forEach: () => {} });
        if (typeof queryRef.get === 'function') return queryRef.get();
        if (typeof queryRef.onSnapshot === 'function') {
            return new Promise((resolve, reject) => {
                let unsub = null;
                let settled = false;
                try {
                    unsub = queryRef.onSnapshot(
                        (snap) => {
                            if (settled) return;
                            settled = true;
                            if (typeof unsub === 'function') {
                                try { unsub(); } catch (_) {}
                            }
                            resolve(snap || { empty: true, forEach: () => {} });
                        },
                        (err) => {
                            if (settled) return;
                            settled = true;
                            if (typeof unsub === 'function') {
                                try { unsub(); } catch (_) {}
                            }
                            reject(err);
                        }
                    );
                    if (settled && typeof unsub === 'function') {
                        try { unsub(); } catch (_) {}
                    }
                } catch (err) {
                    reject(err);
                }
            });
        }
        return Promise.resolve({ empty: true, forEach: () => {} });
    }

    async function fetchCanal(canal, { fullHistorical = false } = {}) {
        if (inFlight.has(canal)) return inFlight.get(canal);

        const job = (async () => {
            if (canal === 'comisiones_app') {
                if (!window.dbFirestore) return null;
                const snapshot = await fetchFsQueryOnce(window.dbFirestore.collection('comisiones_app'));
                const docs = {};
                const rawDocs = {};
                snapshot.forEach(doc => {
                    const data = doc.data() || {};
                    rawDocs[doc.id] = data;
                    docs[doc.id] = data.datos;
                });
                const payload = { docs, rawDocs, empty: Boolean(snapshot.empty) };
                notificar('comisiones_app', payload);
                return payload;
            }

            if (canal === 'ordenes_facturadas_detalle') {
                if (!window.appPython) return null;
                if (fullHistorical) {
                    const snap = await window.appPython.database().ref('ordenes_facturadas_detalle').once('value');
                    const payload = snap.val() || {};
                    notificar('ordenes_facturadas_detalle', payload);
                    return payload;
                }
                const claveMes = getSelectedMonthKey();
                const snap = await window.appPython.database().ref(`ordenes_facturadas_detalle/${claveMes}`).once('value');
                const valMes = snap.val();
                const next = { ...(cache.ordenes_facturadas_detalle || {}) };
                if (valMes) next[claveMes] = valMes;
                else delete next[claveMes];
                notificar('ordenes_facturadas_detalle', next);
                return next;
            }

            if (canal === 'citas_diarias' || canal === 'historial_completado' || canal === 'kpi_taller') {
                if (!window.appPython) return null;
                const snap = await window.appPython.database().ref(canal).once('value');
                const payload = snap.val() || {};
                notificar(canal, payload);
                return payload;
            }
            return null;
        })().catch(err => {
            console.error(`DataHub error leyendo ${canal}:`, err);
            return cache[canal];
        }).finally(() => {
            inFlight.delete(canal);
        });

        inFlight.set(canal, job);
        return job;
    }

    function asegurarPoller() {
        if (pollerInstance) return pollerInstance;

        const onTick = async () => {
            const activos = Object.keys(subscribers).filter(c => started[c] && subscribers[c].size > 0);
            if (!activos.length) return;
            await Promise.all(activos.map(c => fetchCanal(c)));
            lastUpdatedAt = Date.now();
            actualizarMetaUI();
        };

        if (window.HyundaiSync && typeof window.HyundaiSync.createPeriodicPoller === 'function') {
            pollerInstance = window.HyundaiSync.createPeriodicPoller({
                intervalMs: 90000,
                immediate: false,
                onTick,
                onStateChange: () => actualizarMetaUI()
            }).start();
        } else {
            let timerId = null;
            const arm = () => {
                if (timerId) clearInterval(timerId);
                if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
                timerId = setInterval(() => {
                    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
                        clearInterval(timerId);
                        timerId = null;
                        return;
                    }
                    onTick().catch(() => {});
                }, 90000);
                if (timerId && typeof timerId.unref === 'function') timerId.unref();
            };
            if (typeof document !== 'undefined') {
                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'hidden') {
                        if (timerId) { clearInterval(timerId); timerId = null; }
                    } else {
                        arm();
                        if (!lastUpdatedAt || Date.now() - lastUpdatedAt >= 30000) {
                            onTick().catch(() => {});
                        }
                    }
                });
            }
            arm();
            pollerInstance = {
                refreshNow: () => onTick(),
                getLastUpdatedText: () => formatSyncText(lastUpdatedAt),
                stop: () => { if (timerId) clearInterval(timerId); }
            };
        }
        return pollerInstance;
    }

    function iniciarCanal(canal) {
        if (started[canal]) return;
        if (canal === 'comisiones_app' && !window.dbFirestore) return;
        if (canal !== 'comisiones_app' && !window.appPython) return;

        started[canal] = true;
        asegurarPoller();
        fetchCanal(canal).then(() => {
            lastUpdatedAt = Date.now();
            actualizarMetaUI();
        });
    }

    window.DataHub = {
        subscribe(canal, callback) {
            if (!subscribers[canal] || typeof callback !== 'function') return () => {};
            subscribers[canal].add(callback);
            iniciarCanal(canal);
            if (cache[canal] !== null) {
                try {
                    callback(cache[canal]);
                } catch (err) {
                    console.error(`Error entregando caché DataHub (${canal}):`, err);
                }
            }
            return () => subscribers[canal].delete(callback);
        },

        async refreshNow(canal = null) {
            if (canal && subscribers[canal]) {
                const res = await fetchCanal(canal);
                lastUpdatedAt = Date.now();
                actualizarMetaUI();
                return res;
            }
            const activos = Object.keys(subscribers).filter(c => started[c] || subscribers[c].size > 0);
            await Promise.all(activos.map(c => fetchCanal(c)));
            lastUpdatedAt = Date.now();
            actualizarMetaUI();
            return true;
        },

        async loadHistorical(canal) {
            if (!subscribers[canal]) return null;
            const res = await fetchCanal(canal, { fullHistorical: true });
            lastUpdatedAt = Date.now();
            actualizarMetaUI();
            return res;
        },

        getCached(canal) {
            return cache[canal];
        },

        getComisionesDoc(docId, fallback = null) {
            const val = cache.comisiones_app?.docs?.[docId];
            return val !== undefined ? val : fallback;
        },

        getLastUpdatedText() {
            return pollerInstance ? pollerInstance.getLastUpdatedText() : formatSyncText(lastUpdatedAt);
        }
    };
})();
