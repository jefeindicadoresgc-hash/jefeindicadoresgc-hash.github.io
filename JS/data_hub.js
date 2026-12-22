// ============================================================================
// DATA HUB CENTRALIZADO DE FIREBASE (SINGLETON PUB/SUB)
// Unifica los listeners repetidos de Firestore y Realtime DB para evitar
// descargas redundantes (ej. comisiones_app 4x -> 1x, historial 3x -> 1x).
// ============================================================================

(function () {
    const cache = {
        comisiones_app: null,             // { docs: { [id]: datos }, rawDocs: { [id]: docData } }
        citas_diarias: null,              // objeto raw RTDB
        historial_completado: null,       // objeto raw RTDB
        ordenes_facturadas_detalle: null, // objeto raw RTDB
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

    function iniciarCanal(canal) {
        if (started[canal]) return;

        if (canal === 'comisiones_app') {
            if (!window.dbFirestore) return;
            started[canal] = true;
            window.dbFirestore.collection('comisiones_app').onSnapshot((snapshot) => {
                const docs = {};
                const rawDocs = {};
                snapshot.forEach(doc => {
                    const data = doc.data() || {};
                    rawDocs[doc.id] = data;
                    docs[doc.id] = data.datos;
                });
                notificar('comisiones_app', { docs, rawDocs, empty: snapshot.empty });
            }, (err) => console.error('DataHub error leyendo comisiones_app:', err));
            return;
        }

        if (canal === 'citas_diarias' || canal === 'historial_completado' || canal === 'ordenes_facturadas_detalle' || canal === 'kpi_taller') {
            if (!window.appPython) return;
            started[canal] = true;
            window.appPython.database().ref(canal).on('value', (snap) => {
                notificar(canal, snap.val() || {});
            }, (err) => console.error(`DataHub error leyendo ${canal}:`, err));
        }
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

        getCached(canal) {
            return cache[canal];
        },

        getComisionesDoc(docId, fallback = null) {
            const val = cache.comisiones_app?.docs?.[docId];
            return val !== undefined ? val : fallback;
        }
    };
})();
