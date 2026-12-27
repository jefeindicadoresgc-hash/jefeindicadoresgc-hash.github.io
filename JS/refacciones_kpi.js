// =========================================================================
// KPI DE ALMACÉN, UBICACIONES Y COTIZACIONES POR SEMANA (REFACCIONES-HYUNDAI)
// Optimizado con caché en memoria (recálculo <5ms al cambiar semanas/periodos)
// Integrado en #vista-refacciones del Panel Administrador KPI (Desktop/main)
// =========================================================================
(function () {
    const configRefacciones = {
        apiKey: "AIzaSyCcA4WzZolfHyfVE7YZso37iAZn5Ppt7hI",
        authDomain: "refacciones-hyundai.firebaseapp.com",
        projectId: "refacciones-hyundai",
        storageBucket: "refacciones-hyundai.firebasestorage.app",
        messagingSenderId: "866017744551",
        appId: "1:866017744551:web:32e03be4b8152f504aad82"
    };

    let appRefacciones = null;
    let dbRefacciones = null;

    function asegurarFirestoreRefacciones() {
        if (dbRefacciones) return dbRefacciones;
        if (typeof firebase === "undefined") return null;
        try {
            appRefacciones = firebase.apps.find(a => a.name === "AppRefacciones") || firebase.initializeApp(configRefacciones, "AppRefacciones");
            dbRefacciones = appRefacciones.firestore();
            window.dbFirestoreRefacciones = dbRefacciones;
            return dbRefacciones;
        } catch (err) {
            console.error("Error inicializando Firestore Refacciones:", err);
            return null;
        }
    }

    let chartRefTendencia = null;
    let chartRefUbicaciones = null;
    let chartRefTipos = null;
    let chartRefSemanalMes = null;

    function construirSemanasDelMesRef(mesStr, anioStr) {
        const mesIdx = parseInt(mesStr, 10) - 1;
        const anio = parseInt(anioStr, 10);
        const totalDias = new Date(anio, mesIdx + 1, 0).getDate();
        const pad = (n) => String(n).padStart(2, "0");
        const semanas = [];
        let inicio = 1;
        let numSem = 1;

        while (inicio <= totalDias) {
            const fechaIni = new Date(anio, mesIdx, inicio);
            const diaSem = fechaIni.getDay(); // 0=Dom..6=Sab
            const diasHastaDom = diaSem === 0 ? 0 : (7 - diaSem);
            const fin = Math.min(totalDias, inicio + diasHastaDom);
            semanas.push({
                key: `${anioStr}_${mesStr}_S${numSem}`,
                numSem,
                diaIni: inicio,
                diaFin: fin,
                label: `Sem ${numSem} (${pad(inicio)}–${pad(fin)}/${mesStr})`,
                labelCorto: `Sem ${numSem} (${pad(inicio)}-${pad(fin)})`,
                cotizaciones: 0,
                monto: 0,
                stockOk: 0,
                stockNo: 0
            });
            inicio = fin + 1;
            numSem++;
        }
        return semanas;
    }

    // Caché de datos descargados de Firestore para filtrar instantáneamente sin re-descargar
    let cacheDatosFirestore = null;
    let cacheCotizacionesSolo = null;
    let promesaCotizacionesSolo = null;
    let ultimaSyncHora = "";

    let cacheRefConUbi = [];
    let cacheRefSinUbi = [];
    let cacheRefSinUbiStock = [];
    let cacheRefTabUbi = "sin-stock";
    let modoGraficaRef = "semanal"; // "semanal" | "diario"
    let lastFechasCountRef = {};
    let lastFechasMontoRef = {};
    let lastSemanasMapRef = {};
    let kpiRefCargando = false;

    function cleanPart(s) {
        return String(s || "").replace(/[^A-Z0-9]/ig, "").toUpperCase();
    }

    function sanitizeExcelCell(value) {
        if (typeof value === "number") return Number.isFinite(value) ? value : 0;
        if (value === null || value === undefined) return "";
        const str = String(value);
        return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    }

    function parseDDMMYYYY(str) {
        if (!str || typeof str !== "string") return 0;
        const p = str.trim().split("/");
        if (p.length !== 3) return 0;
        const d = parseInt(p[0], 10);
        const m = parseInt(p[1], 10);
        let y = parseInt(p[2], 10);
        if (y < 100) y += 2000;
        const dt = new Date(y, (m || 1) - 1, d || 1);
        return isNaN(dt.getTime()) ? 0 : dt.getTime();
    }

    function esHoy(str) {
        const ts = parseDDMMYYYY(str);
        if (!ts) return false;
        const d = new Date(ts);
        const h = new Date();
        return d.getDate() === h.getDate() && d.getMonth() === h.getMonth() && d.getFullYear() === h.getFullYear();
    }

    function getWeekInfo(ts) {
        if (!ts) return null;
        const d = new Date(ts);
        if (isNaN(d.getTime())) return null;
        const day = d.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diff);
        const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);

        const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const dayNum = target.getUTCDay() || 7;
        target.setUTCDate(target.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
        const weekNo = Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
        const isoYear = target.getUTCFullYear();

        const fmt = (dt) => `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}`;
        return {
            key: `${isoYear}-W${String(weekNo).padStart(2, "0")}`,
            week: weekNo,
            year: isoYear,
            label: `Sem ${String(weekNo).padStart(2, "0")} (${fmt(monday)}-${fmt(sunday)})`,
            startTs: monday.getTime(),
            endTs: sunday.getTime()
        };
    }

    function cumpleFiltroRef(fechaStr, periodo, semanaKey) {
        if (!fechaStr) return periodo === "TODO" && semanaKey === "ALL";
        const ts = parseDDMMYYYY(fechaStr);
        if (!ts) return false;

        const wkDoc = getWeekInfo(ts);
        if (semanaKey && semanaKey !== "ALL") {
            return Boolean(wkDoc && wkDoc.key === semanaKey);
        }
        if (periodo === "TODO") return true;

        const hoy = new Date();
        const hoyInicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
        const wkActual = getWeekInfo(hoyInicio);

        if (periodo === "HOY") return esHoy(fechaStr);
        if (periodo === "SEMANA_ACTUAL") return Boolean(wkDoc && wkActual && wkDoc.key === wkActual.key);
        if (periodo === "SEMANA_PASADA") {
            const wkPrev = getWeekInfo(wkActual.startTs - 86400000);
            return Boolean(wkDoc && wkPrev && wkDoc.key === wkPrev.key);
        }
        if (periodo === "4SEM") return ts >= (wkActual.startTs - 3 * 7 * 86400000) && ts <= wkActual.endTs;
        if (periodo === "8SEM") return ts >= (wkActual.startTs - 7 * 7 * 86400000) && ts <= wkActual.endTs;
        if (periodo === "MES_SEL") {
            const mesSel = parseInt(document.getElementById("select-mes")?.value || String(hoy.getMonth() + 1), 10) - 1;
            const anioSel = parseInt(document.getElementById("select-anio")?.value || String(hoy.getFullYear()), 10);
            const d = new Date(ts);
            return d.getMonth() === mesSel && d.getFullYear() === anioSel;
        }
        if (periodo === "30D") return (hoyInicio - ts) <= 29 * 86400000 && ts <= hoyInicio + 86400000;
        return true;
    }

    function fmtMoney(v) {
        const n = Number(v) || 0;
        return window.mxnFormat ? window.mxnFormat.format(n) : "$" + n.toFixed(2);
    }

    function esc(s) {
        return window.escapeHTML ? window.escapeHTML(s) : String(s ?? "");
    }

    function setTxt(id, val) {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    }

    async function descargarDatosFirestore() {
        const db = asegurarFirestoreRefacciones();
        if (!db) throw new Error("Firebase Firestore no disponible.");

        const [ubiSnap, metaSnap, sobSnap, obsSnap, cotSnap] = await Promise.all([
            db.collection("configuracion").doc("ubicaciones_almacen").get(),
            db.collection("configuracion").doc("inventario_meta").get(),
            db.collection("configuracion").doc("almacen").get(),
            db.collection("configuracion").doc("obsoletos").get(),
            db.collection("cotizaciones").get()
        ]);

        const rawUbi = ubiSnap.exists ? (ubiSnap.data().datos || {}) : {};
        const ubicaciones = {};
        for (const k in rawUbi) {
            const ck = cleanPart(k);
            if (ck) ubicaciones[ck] = rawUbi[k];
        }

        let piezasInventario = [];
        if (metaSnap.exists) {
            const numPartes = metaSnap.data().partes || 0;
            const promesas = [];
            for (let i = 0; i < numPartes; i++) {
                promesas.push(db.collection("configuracion").doc(`inventario_parte_${i}`).get());
            }
            const snaps = await Promise.all(promesas);
            snaps.forEach(s => {
                if (s.exists && Array.isArray(s.data().lista)) {
                    piezasInventario = piezasInventario.concat(s.data().lista);
                }
            });
        }

        const sobrantes = sobSnap.exists ? (sobSnap.data().lista || []) : [];
        const obsoletos = obsSnap.exists ? (obsSnap.data().lista || []) : [];
        const obsTS = obsSnap.exists ? obsSnap.data().fechaActualizacionTS : 0;
        const obsVencido = !obsTS || ((Date.now() - obsTS) / 86400000 > 7);

        const docsAll = [];
        const semanasDisp = new Map();
        cotSnap.forEach(doc => {
            const d = doc.data() || {};
            docsAll.push(d);
            const wk = getWeekInfo(parseDDMMYYYY(d.fecha));
            if (wk && !semanasDisp.has(wk.key)) semanasDisp.set(wk.key, wk);
        });

        ultimaSyncHora = new Date().toLocaleTimeString("es-MX");
        cacheCotizacionesSolo = docsAll;
        cacheDatosFirestore = { ubicaciones, piezasInventario, sobrantes, obsoletos, obsVencido, docsAll, semanasDisp };
        return cacheDatosFirestore;
    }

    // Caché ligera compartida para otros módulos (ej. KPI Ventas Perdidas -> Números de Parte por carro)
    window.obtenerCotizacionesRefaccionesCache = async function (forzar = false) {
        if (!forzar && Array.isArray(cacheDatosFirestore?.docsAll)) {
            return cacheDatosFirestore.docsAll;
        }
        if (!forzar && Array.isArray(cacheCotizacionesSolo)) {
            return cacheCotizacionesSolo;
        }
        if (promesaCotizacionesSolo && !forzar) return promesaCotizacionesSolo;

        const db = asegurarFirestoreRefacciones();
        if (!db) return [];

        promesaCotizacionesSolo = db.collection("cotizaciones").get()
            .then(snap => {
                const lista = [];
                snap.forEach(doc => lista.push(doc.data() || {}));
                cacheCotizacionesSolo = lista;
                return lista;
            })
            .catch(err => {
                console.error("Error leyendo cotizaciones Refacciones (caché compartida):", err);
                return cacheCotizacionesSolo || [];
            })
            .finally(() => {
                promesaCotizacionesSolo = null;
            });
        return promesaCotizacionesSolo;
    };

    function procesarYRenderizarKpi(datos) {
        const { ubicaciones, piezasInventario, sobrantes, obsoletos, obsVencido, docsAll, semanasDisp } = datos;

        const obsoletosSet = new Set(obsoletos.map(o => cleanPart(o.serie)));
        const invMap = new Map();
        const invCleanSet = new Set();

        cacheRefConUbi = [];
        cacheRefSinUbi = [];
        cacheRefSinUbiStock = [];

        let valorCosto = 0;
        let valorLista = 0;
        let skusConStock = 0;
        let unidadesFisicas = 0;
        let capitalObsoleto = 0;
        let obsConStock = 0;
        const valoresABC = [];

        piezasInventario.forEach(p => {
            const ck = cleanPart(p.serie);
            invCleanSet.add(ck);
            if (ck && !invMap.has(ck)) invMap.set(ck, p);

            const disp = Number(p.disponible) || 0;
            const costo = Number(p.costoPromedio) || 0;
            const precio = Number(p.precio) || 0;
            const valC = costo * Math.max(0, disp);
            const valL = precio * Math.max(0, disp);

            valorCosto += valC;
            valorLista += valL;

            if (disp > 0) {
                skusConStock++;
                unidadesFisicas += disp;
                valoresABC.push(valC);
            }

            if (obsoletosSet.has(ck) && disp > 0) {
                capitalObsoleto += valC;
                obsConStock++;
            }

            const infoUbi = ubicaciones[ck];
            const tieneUbi = Boolean(infoUbi && (infoUbi.ubicacionStr || infoUbi.ubicacion || infoUbi.anaquelKey));
            const reg = {
                serie: p.serie || "",
                descripcion: p.descripcion || "",
                disponible: disp,
                valor: valC,
                ubicacion: tieneUbi ? (infoUbi.ubicacionStr || infoUbi.ubicacion || infoUbi.anaquelKey) : "Sin Asignar"
            };

            if (tieneUbi) cacheRefConUbi.push(reg);
            else {
                cacheRefSinUbi.push(reg);
                if (disp > 0) cacheRefSinUbiStock.push(reg);
            }
        });

        cacheRefSinUbiStock.sort((a, b) => (b.valor - a.valor) || (b.disponible - a.disponible));
        cacheRefSinUbi.sort((a, b) => (b.disponible - a.disponible) || (b.valor - a.valor));
        cacheRefConUbi.sort((a, b) => a.ubicacion.localeCompare(b.ubicacion));

        let huerfanas = 0;
        for (const k in ubicaciones) {
            if (!invCleanSet.has(k)) huerfanas++;
        }

        valoresABC.sort((a, b) => b - a);
        let acum = 0, cA = 0, cB = 0, cC = 0;
        valoresABC.forEach(v => {
            if (valorCosto <= 0) return;
            const pct = (acum / valorCosto) * 100;
            acum += v;
            if (pct < 80) cA++;
            else if (pct < 95) cB++;
            else cC++;
        });

        const totalSkus = piezasInventario.length;
        const pctConUbi = totalSkus > 0 ? (cacheRefConUbi.length / totalSkus) * 100 : 0;
        const pctSinUbi = totalSkus > 0 ? (cacheRefSinUbi.length / totalSkus) * 100 : 0;
        const conUbiStock = cacheRefConUbi.filter(p => p.disponible > 0).length;
        const pctCobStock = skusConStock > 0 ? (conUbiStock / skusConStock) * 100 : 0;
        const margenPot = valorLista > 0 ? ((valorLista - valorCosto) / valorLista) * 100 : 0;

        // Poblar selector de semanas disponibles
        const selSem = document.getElementById("ref-kpi-semana");
        if (selSem) {
            const prev = selSem.value || "ALL";
            const opts = Array.from(semanasDisp.values())
                .sort((a, b) => b.startTs - a.startTs)
                .map(w => `<option value="${esc(w.key)}">${esc(w.label)}</option>`)
                .join("");
            selSem.innerHTML = `<option value="ALL">Todas las semanas</option>${opts}`;
            selSem.value = semanasDisp.has(prev) ? prev : "ALL";
        }

        const periodo = document.getElementById("ref-kpi-periodo")?.value || "MES_SEL";
        const semanaActiva = selSem ? selSem.value : "ALL";

        // Semanas del MES seleccionado arriba (Sem 1..5 · Lun-Dom, igual que Ventas Perdidas)
        const hoyRef = new Date();
        const mesSelStr = String(document.getElementById("select-mes")?.value || String(hoyRef.getMonth() + 1).padStart(2, "0")).padStart(2, "0");
        const anioSelStr = String(document.getElementById("select-anio")?.value || hoyRef.getFullYear());
        const mesSelIdx = parseInt(mesSelStr, 10) - 1;
        const anioSelNum = parseInt(anioSelStr, 10);
        const semanasMesArr = construirSemanasDelMesRef(mesSelStr, anioSelStr);

        let cotHoy = 0, cotPer = 0, montoPer = 0, okPart = 0, noPart = 0;
        const piezasMap = {};
        const lostMap = {};
        const fechasCount = {};
        const fechasMonto = {};
        const semanasMap = {};
        const tiposCount = {};

        docsAll.forEach(data => {
            const f = data.fecha || "";
            const tsF = parseDDMMYYYY(f);
            const monto = Number(data.totales?.total) || 0;

            // Acumular Comparativa Semanal del Mes seleccionado (siempre refleja todo el mes Sem 1..5)
            if (tsF) {
                const dtF = new Date(tsF);
                if (dtF.getMonth() === mesSelIdx && dtF.getFullYear() === anioSelNum) {
                    const diaF = dtF.getDate();
                    const semObj = semanasMesArr.find(s => diaF >= s.diaIni && diaF <= s.diaFin);
                    if (semObj) {
                        semObj.cotizaciones++;
                        semObj.monto += monto;
                        if (Array.isArray(data.refacciones)) {
                            data.refacciones.forEach(r => {
                                const dn = parseInt(r.disponibilidad, 10);
                                if (!isNaN(dn) && dn > 0) semObj.stockOk++;
                                else semObj.stockNo++;
                            });
                        }
                    }
                }
            }

            if (esHoy(f)) cotHoy++;
            if (!cumpleFiltroRef(f, periodo, semanaActiva)) return;

            cotPer++;
            montoPer += monto;

            if (f) {
                fechasCount[f] = (fechasCount[f] || 0) + 1;
                fechasMonto[f] = (fechasMonto[f] || 0) + monto;
            }

            const wk = getWeekInfo(parseDDMMYYYY(f));
            if (wk) {
                if (!semanasMap[wk.key]) semanasMap[wk.key] = { ...wk, cotizaciones: 0, monto: 0, stockOk: 0, stockNo: 0 };
                semanasMap[wk.key].cotizaciones++;
                semanasMap[wk.key].monto += monto;
            }

            const tipo = data.tipoCotizacion || "MOSTRADOR";
            tiposCount[tipo] = (tiposCount[tipo] || 0) + 1;

            if (Array.isArray(data.refacciones)) {
                data.refacciones.forEach(r => {
                    const np = String(r.numeroParte || "SIN-PARTE").trim().toUpperCase();
                    const ck = cleanPart(np);
                    const cant = parseInt(r.cantidad, 10) || 1;
                    const imp = Number(r.importe) || ((Number(r.precioUnitario) || 0) * cant);
                    const desc = r.descripcion || invMap.get(ck)?.descripcion || "";

                    if (!piezasMap[np]) piezasMap[np] = { np, ck, desc, piezas: 0 };
                    piezasMap[np].piezas += cant;

                    const dn = parseInt(r.disponibilidad, 10);
                    if (!isNaN(dn) && dn > 0) {
                        okPart++;
                        if (wk) semanasMap[wk.key].stockOk++;
                    } else {
                        noPart++;
                        if (wk) semanasMap[wk.key].stockNo++;
                        if (!lostMap[np]) lostMap[np] = { np, desc, solicitudes: 0, monto: 0 };
                        lostMap[np].solicitudes++;
                        lostMap[np].monto += imp;
                    }
                });
            }
        });

        lastFechasCountRef = fechasCount;
        lastFechasMontoRef = fechasMonto;
        lastSemanasMapRef = semanasMap;

        const totPart = okPart + noPart;
        const fillRate = totPart > 0 ? (okPart / totPart) * 100 : 0;
        const ticketProm = cotPer > 0 ? montoPer / cotPer : 0;
        const topRanking = Object.values(piezasMap).sort((a, b) => b.piezas - a.piezas);
        const lostRanking = Object.values(lostMap).sort((a, b) => b.monto - a.monto || b.solicitudes - a.solicitudes);

        setTxt("ref-kpi-ubi-con", cacheRefConUbi.length.toLocaleString("es-MX"));
        setTxt("ref-kpi-ubi-con-sub", `${pctConUbi.toFixed(1)}% del catálogo`);
        setTxt("ref-kpi-ubi-sin", cacheRefSinUbi.length.toLocaleString("es-MX"));
        setTxt("ref-kpi-ubi-sin-sub", `${pctSinUbi.toFixed(1)}% del catálogo`);
        setTxt("ref-kpi-ubi-sinstock", cacheRefSinUbiStock.length.toLocaleString("es-MX"));
        setTxt("ref-kpi-ubi-mapa", Object.keys(ubicaciones).length.toLocaleString("es-MX"));
        setTxt("ref-kpi-ubi-huerfanas", `${huerfanas} fuera de inventario`);
        setTxt("ref-kpi-cob-pct", `${pctCobStock.toFixed(1)}% (${conUbiStock}/${skusConStock} SKUs con stock)`);

        const bar = document.getElementById("ref-kpi-cob-bar");
        if (bar) {
            bar.style.width = `${Math.min(100, pctCobStock).toFixed(1)}%`;
            bar.style.background = pctCobStock >= 85 ? "var(--color-ok)" : (pctCobStock >= 50 ? "var(--color-alerta)" : "var(--color-error)");
        }

        setTxt("ref-kpi-val-costo", fmtMoney(valorCosto));
        setTxt("ref-kpi-val-lista", `Lista: ${fmtMoney(valorLista)} (Margen ${margenPot.toFixed(1)}%)`);
        setTxt("ref-kpi-skus-disp", `${totalSkus.toLocaleString("es-MX")} SKUs`);
        setTxt("ref-kpi-skus-sub", `${skusConStock.toLocaleString("es-MX")} c/stock · ${unidadesFisicas.toLocaleString("es-MX")} pz`);
        setTxt("ref-kpi-sob-obs", `${sobrantes.length} / ${obsoletos.length}`);
        setTxt("ref-kpi-cap-obs", `Capital G3/G4 (${obsConStock}): ${fmtMoney(capitalObsoleto)}`);
        setTxt("ref-kpi-abc", `A:${cA} · B:${cB} · C:${cC}`);

        setTxt("ref-kpi-cot-hoy", cotHoy.toLocaleString("es-MX"));
        setTxt("ref-kpi-cot-per", `Periodo: ${cotPer.toLocaleString("es-MX")} cotizaciones`);
        setTxt("ref-kpi-monto", fmtMoney(montoPer));
        setTxt("ref-kpi-ticket", `Ticket prom: ${fmtMoney(ticketProm)}`);
        setTxt("ref-kpi-fillrate", `${fillRate.toFixed(1)}%`);
        setTxt("ref-kpi-fillrate-sub", `${okPart} stock vs ${noPart} BO/PDC`);
        setTxt("ref-kpi-top", topRanking[0] ? `${topRanking[0].np} (${topRanking[0].piezas} pz)` : "Sin datos");

        renderInsightsRef({ sinUbiStock: cacheRefSinUbiStock.length, pctCobStock, fillRate, noPart, capitalObsoleto, huerfanas, obsVencido, totalSkus });
        renderTablaUbiRef();
        renderTablaSemanalRef(semanasMesArr, mesSelStr, anioSelStr);
        dibujarGraficaSemanalMesRef(semanasMesArr, mesSelStr, anioSelStr);
        renderTopYLostRef(topRanking.slice(0, 8), lostRanking.slice(0, 8), invMap, ubicaciones);
        dibujarGraficaTendenciaRef();
        dibujarDonutsRef(cacheRefConUbi.length, cacheRefSinUbiStock.length, Math.max(0, cacheRefSinUbi.length - cacheRefSinUbiStock.length), tiposCount);

        setTxt("ref-kpi-sync-pill", `● Almacén sincronizado (${ultimaSyncHora})`);
    }

    window.cargarKpiAlmacenRefacciones = async function (forzarRecarga = false) {
        if (kpiRefCargando) return;

        // Si ya tenemos los datos en caché y no se forzó recarga, recalcula en <5ms sin tocar Firestore
        if (cacheDatosFirestore && !forzarRecarga) {
            procesarYRenderizarKpi(cacheDatosFirestore);
            return;
        }

        kpiRefCargando = true;
        setTxt("ref-kpi-sync-pill", "● Sincronizando Almacén...");

        try {
            const datos = await descargarDatosFirestore();
            procesarYRenderizarKpi(datos);
        } catch (err) {
            console.error("Error cargando KPI Almacén en main:", err);
            setTxt("ref-kpi-sync-pill", "● Error al sincronizar almacén");
        } finally {
            kpiRefCargando = false;
        }
    };

    function renderInsightsRef(m) {
        const box = document.getElementById("ref-kpi-insights");
        if (!box) return;
        const list = [];
        if (m.sinUbiStock > 0) list.push({ t: "err", msg: `${m.sinUbiStock} piezas CON stock físico sin ubicación asignada (cobertura stock: ${m.pctCobStock.toFixed(1)}%).` });
        else if (m.totalSkus > 0) list.push({ t: "ok", msg: "100% de las piezas con stock físico cuentan con ubicación asignada." });
        if (m.noPart > 0 && m.fillRate < 75) list.push({ t: "warn", msg: `Fill Rate en ${m.fillRate.toFixed(1)}%: revisa demanda insatisfecha para ajustar mínimos de compra.` });
        if (m.capitalObsoleto > 0) list.push({ t: "warn", msg: `Capital inmovilizado en obsoletos G3/G4: ${fmtMoney(m.capitalObsoleto)}.` });
        if (m.huerfanas > 0) list.push({ t: "info", msg: `${m.huerfanas} ubicaciones en anaquel cuyas piezas ya no aparecen en el inventario actual.` });
        if (m.obsVencido) list.push({ t: "info", msg: "El reporte de obsoletos (G3/G4) lleva más de 7 días sin actualizarse." });

        box.innerHTML = list.map(i => `<div class="ref-kpi-insight ref-ins-${i.t}">${esc(i.msg)}</div>`).join("");
    }

    function renderTablaUbiRef() {
        const tbody = document.getElementById("tbody-ref-kpi-ubi");
        if (!tbody) return;
        const term = (document.getElementById("ref-kpi-ubi-buscar")?.value || "").trim().toUpperCase();
        const base = cacheRefTabUbi === "sin-stock" ? cacheRefSinUbiStock : (cacheRefTabUbi === "sin-todas" ? cacheRefSinUbi : cacheRefConUbi);
        const filt = term ? base.filter(p => p.serie.toUpperCase().includes(term) || p.descripcion.toUpperCase().includes(term) || p.ubicacion.toUpperCase().includes(term)) : base;
        const show = filt.slice(0, 120);

        if (show.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="padding:16px; color:var(--texto-secundario);">Sin piezas en esta categoría.</td></tr>`;
            return;
        }
        tbody.innerHTML = show.map(p => `
            <tr>
                <td style="text-align:left; font-weight:700;">${esc(p.serie)}</td>
                <td style="text-align:left;">${esc(p.descripcion)}</td>
                <td style="font-weight:700; color:${p.disponible > 0 ? "var(--color-ok)" : "var(--texto-secundario)"};">${p.disponible}</td>
                <td>${fmtMoney(p.valor)}</td>
                <td><span class="vp-badge ${p.ubicacion === "Sin Asignar" ? "vp-badge-err" : "vp-badge-ok"}">${esc(p.ubicacion)}</span></td>
            </tr>
        `).join("") + (filt.length > 120 ? `<tr><td colspan="5" style="color:var(--texto-secundario);">Mostrando 120 de ${filt.length} piezas. Exporta a Excel para ver todas.</td></tr>` : "");
    }

    function renderTablaSemanalRef(semanasMesArr, mesStr, anioStr) {
        const tbody = document.getElementById("tbody-ref-kpi-semanal");
        if (!tbody) return;
        const semanas = Array.isArray(semanasMesArr) ? semanasMesArr : [];
        const totalMesCot = semanas.reduce((a, s) => a + s.cotizaciones, 0);
        const totalMesMonto = semanas.reduce((a, s) => a + s.monto, 0);
        const semsConDato = semanas.filter(s => s.cotizaciones > 0).length || 1;
        const promSem = totalMesCot / semsConDato;

        const nombresMes = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
        const mesNom = nombresMes[Math.max(0, parseInt(mesStr || "1", 10) - 1)] || mesStr;
        setTxt("ref-semanal-mes-titulo", `📅 Comparativa Semanal · ${mesNom} ${anioStr || ""}`);
        setTxt("ref-semanal-mes-pill", `${totalMesCot} cotizaciones · ${fmtMoney(totalMesMonto)} · Prom: ${promSem.toFixed(1)}/sem`);

        if (semanas.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" style="padding:16px; color:var(--texto-secundario);">Sin semanas disponibles.</td></tr>`;
            return;
        }
        const rows = semanas.map((s, idx) => {
            const ticket = s.cotizaciones > 0 ? s.monto / s.cotizaciones : 0;
            const tot = s.stockOk + s.stockNo;
            const fr = tot > 0 ? (s.stockOk / tot) * 100 : 0;
            let varH = `<span style="color:var(--texto-secundario);">—</span>`;
            if (idx > 0 && semanas[idx - 1].cotizaciones > 0) {
                const pv = ((s.cotizaciones - semanas[idx - 1].cotizaciones) / semanas[idx - 1].cotizaciones) * 100;
                varH = `<span style="color:${pv >= 0 ? "var(--color-ok)" : "var(--color-error)"}; font-weight:700;">${pv >= 0 ? "▲" : "▼"} ${Math.abs(pv).toFixed(0)}%</span>`;
            }
            return `<tr>
                <td style="text-align:left; font-weight:700;">${esc(s.label)}</td>
                <td style="font-weight:700;">${s.cotizaciones}</td>
                <td style="font-weight:700;">${fmtMoney(s.monto)}</td>
                <td>${fmtMoney(ticket)}</td>
                <td style="font-weight:700; color:${tot === 0 ? "var(--texto-secundario)" : (fr >= 75 ? "var(--color-ok)" : "var(--color-alerta)")};">${tot > 0 ? `${fr.toFixed(1)}%` : "—"}</td>
                <td>${varH}</td>
            </tr>`;
        });
        tbody.innerHTML = rows.join("");
    }

    function dibujarGraficaSemanalMesRef(semanasMesArr) {
        const canvas = document.getElementById("chartRefKpiSemanalMes");
        if (!canvas || typeof Chart === "undefined") return;

        const semanas = Array.isArray(semanasMesArr) ? semanasMesArr : [];
        const labels = semanas.map(s => s.labelCorto);
        const cants = semanas.map(s => s.cotizaciones);
        const montos = semanas.map(s => Number(s.monto.toFixed(2)));

        if (chartRefSemanalMes) chartRefSemanalMes.destroy();
        chartRefSemanalMes = new Chart(canvas.getContext("2d"), {
            type: "bar",
            data: {
                labels,
                datasets: [
                    {
                        type: "bar",
                        label: "Cotizaciones",
                        data: cants,
                        backgroundColor: "rgba(0, 44, 95, 0.86)",
                        borderRadius: 8,
                        maxBarThickness: 56,
                        yAxisID: "y"
                    },
                    {
                        type: "line",
                        label: "Monto cotizado ($)",
                        data: montos,
                        borderColor: "#256d47",
                        backgroundColor: "rgba(37, 109, 71, 0.14)",
                        tension: 0.3,
                        borderWidth: 2.5,
                        pointRadius: 4,
                        yAxisID: "y1"
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                plugins: {
                    legend: { position: "bottom", labels: { boxWidth: 11, font: { size: 11 } } },
                    tooltip: {
                        backgroundColor: "#181818",
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => {
                                if (ctx.dataset.yAxisID === "y1") {
                                    return ` Monto cotizado: ${fmtMoney(ctx.parsed.y || 0)}`;
                                }
                                return ` Cotizaciones: ${ctx.parsed.y || 0}`;
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        position: "left",
                        title: { display: true, text: "Cantidad de cotizaciones", color: "#002c5f", font: { size: 10, weight: "700" } },
                        ticks: { stepSize: 1 }
                    },
                    y1: {
                        beginAtZero: true,
                        position: "right",
                        title: { display: true, text: "Monto ($)", color: "#256d47", font: { size: 10, weight: "700" } },
                        grid: { drawOnChartArea: false },
                        ticks: { callback: v => "$" + Number(v).toLocaleString("es-MX") }
                    }
                }
            }
        });
    }

    function renderTopYLostRef(top, lost, invMap, ubicaciones) {
        const tbTop = document.getElementById("tbody-ref-kpi-top");
        if (tbTop) {
            tbTop.innerHTML = top.length ? top.map(i => {
                const st = invMap.get(i.ck)?.disponible ?? 0;
                const ubi = ubicaciones[i.ck]?.ubicacionStr || "Sin Asignar";
                return `<tr><td style="text-align:left; font-weight:700;">${esc(i.np)}</td><td style="text-align:left;">${esc(i.desc || "-")}</td><td style="font-weight:700;">${i.piezas}</td><td style="font-weight:700; color:${st > 0 ? "var(--color-ok)" : "var(--color-error)"};">${st}</td><td>${esc(ubi)}</td></tr>`;
            }).join("") : `<tr><td colspan="5" style="padding:14px; color:var(--texto-secundario);">Sin datos.</td></tr>`;
        }
        const tbLost = document.getElementById("tbody-ref-kpi-lost");
        if (tbLost) {
            tbLost.innerHTML = lost.length ? lost.map(i => `<tr><td style="text-align:left; font-weight:700;">${esc(i.np)}</td><td style="text-align:left;">${esc(i.desc || "-")}</td><td style="font-weight:700; color:var(--color-error);">${i.solicitudes}</td><td style="font-weight:700;">${fmtMoney(i.monto)}</td></tr>`).join("")
                : `<tr><td colspan="4" style="padding:14px; color:var(--color-ok); font-weight:600;">¡Sin demanda insatisfecha en este periodo!</td></tr>`;
        }
    }

    function dibujarGraficaTendenciaRef() {
        const canvas = document.getElementById("chartRefKpiTendencia");
        if (!canvas || typeof Chart === "undefined") return;
        const titulo = document.getElementById("ref-kpi-chart-titulo");
        if (typeof window.actualizarAyudaGrafica === "function") {
            window.actualizarAyudaGrafica("ref_tendencia", modoGraficaRef);
        }

        let labels = [], cants = [], montos = [];
        if (modoGraficaRef === "semanal") {
            if (titulo) titulo.innerText = "Tendencia Semanal · Cotizaciones y Monto ($)";
            const sems = Object.values(lastSemanasMapRef).sort((a, b) => a.startTs - b.startTs);
            labels = sems.map(s => s.label);
            cants = sems.map(s => s.cotizaciones);
            montos = sems.map(s => Number(s.monto.toFixed(2)));
        } else {
            if (titulo) titulo.innerText = "Tendencia Diaria · Cotizaciones y Monto ($)";
            labels = Object.keys(lastFechasCountRef).sort((a, b) => parseDDMMYYYY(a) - parseDDMMYYYY(b));
            cants = labels.map(l => lastFechasCountRef[l]);
            montos = labels.map(l => Number((lastFechasMontoRef[l] || 0).toFixed(2)));
        }

        if (chartRefTendencia) chartRefTendencia.destroy();
        chartRefTendencia = new Chart(canvas.getContext("2d"), {
            type: "bar",
            data: {
                labels,
                datasets: [
                    { type: "bar", label: "Cantidad de cotizaciones", data: cants, backgroundColor: "rgba(24, 24, 24, 0.82)", borderRadius: 6, yAxisID: "y" },
                    { type: "line", label: "Monto cotizado ($)", data: montos, borderColor: "#256d47", backgroundColor: "rgba(37, 109, 71, 0.14)", tension: 0.3, borderWidth: 2.5, yAxisID: "y1" }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                plugins: {
                    tooltip: {
                        backgroundColor: "#181818",
                        padding: 10,
                        cornerRadius: 8,
                        callbacks: {
                            label: (ctx) => {
                                if (ctx.dataset.yAxisID === "y1") {
                                    return ` Monto cotizado: ${fmtMoney(ctx.parsed.y || 0)}`;
                                }
                                const n = ctx.parsed.y || 0;
                                return ` Cotizaciones: ${n}`;
                            }
                        }
                    }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        position: "left",
                        title: { display: true, text: "Cotizaciones", color: "#5c5950", font: { size: 10, weight: "600" } },
                        ticks: { stepSize: 1 }
                    },
                    y1: {
                        beginAtZero: true,
                        position: "right",
                        title: { display: true, text: "Monto ($)", color: "#256d47", font: { size: 10, weight: "600" } },
                        grid: { drawOnChartArea: false },
                        ticks: { callback: v => "$" + Number(v).toLocaleString("es-MX") }
                    }
                }
            }
        });
    }

    function dibujarDonutsRef(conUbi, sinUbiStock, sinUbiAgot, tiposCount) {
        if (typeof Chart === "undefined") return;
        const c1 = document.getElementById("chartRefKpiUbi");
        if (c1) {
            if (chartRefUbicaciones) chartRefUbicaciones.destroy();
            const totUbi = (conUbi || 0) + (sinUbiStock || 0) + (sinUbiAgot || 0);
            chartRefUbicaciones = new Chart(c1.getContext("2d"), {
                type: "doughnut",
                data: {
                    labels: ["Con Ubicación", "Sin Ubicación (Con Stock)", "Sin Ubicación (Agotado)"],
                    datasets: [{ data: [conUbi, sinUbiStock, sinUbiAgot], backgroundColor: ["#256d47", "#b83227", "#dfd9c8"], borderWidth: 2, borderColor: "#fff" }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: "62%",
                    plugins: {
                        legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } },
                        title: { display: true, text: "Inventario por Ubicación", font: { size: 11 } },
                        tooltip: {
                            backgroundColor: "#181818",
                            padding: 9,
                            cornerRadius: 8,
                            callbacks: {
                                label: (ctx) => {
                                    const v = ctx.parsed || 0;
                                    const pct = totUbi > 0 ? ((v / totUbi) * 100).toFixed(1) : "0.0";
                                    return ` ${ctx.label}: ${v} piezas (${pct}%)`;
                                }
                            }
                        }
                    }
                }
            });
        }
        const c2 = document.getElementById("chartRefKpiTipos");
        if (c2) {
            if (chartRefTipos) chartRefTipos.destroy();
            const lbs = Object.keys(tiposCount);
            const vals = Object.values(tiposCount);
            const totTipos = vals.reduce((s, n) => s + (Number(n) || 0), 0);
            chartRefTipos = new Chart(c2.getContext("2d"), {
                type: "doughnut",
                data: {
                    labels: lbs.length ? lbs : ["Sin datos"],
                    datasets: [{ data: vals.length ? vals : [1], backgroundColor: vals.length ? ["#181818", "#256d47", "#b7791f", "#1d4ed8", "#5c5950"] : ["#ece8dc"], borderWidth: 2, borderColor: "#fff" }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: "62%",
                    plugins: {
                        legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } },
                        title: { display: true, text: "Cotizaciones por Tipo", font: { size: 11 } },
                        tooltip: {
                            enabled: vals.length > 0,
                            backgroundColor: "#181818",
                            padding: 9,
                            cornerRadius: 8,
                            callbacks: {
                                label: (ctx) => {
                                    const v = ctx.parsed || 0;
                                    const pct = totTipos > 0 ? ((v / totTipos) * 100).toFixed(1) : "0.0";
                                    return ` ${ctx.label}: ${v} cotizaciones (${pct}%)`;
                                }
                            }
                        }
                    }
                }
            });
        }
    }

    async function exportarUbiExcelRef() {
        const base = cacheRefTabUbi === "sin-stock" ? cacheRefSinUbiStock : (cacheRefTabUbi === "sin-todas" ? cacheRefSinUbi : cacheRefConUbi);
        if (!base.length) {
            if (window.mostrarToast) window.mostrarToast("Sin registros para exportar.");
            return;
        }
        if (typeof XLSX === "undefined") {
            if (window.mostrarToast) window.mostrarToast("Cargando motor de Excel...");
            const ok = await window.asegurarLibreria?.("xlsx");
            if (!ok) {
                if (window.mostrarToast) window.mostrarToast("No se pudo cargar la librería de Excel.");
                return;
            }
        }
        const rows = [["No. Parte", "Descripción", "Stock", "Valor Costo", "Ubicación"]];
        base.forEach(p => rows.push([
            sanitizeExcelCell(p.serie),
            sanitizeExcelCell(p.descripcion),
            p.disponible,
            Number(p.valor.toFixed(2)),
            sanitizeExcelCell(p.ubicacion)
        ]));
        const ws = XLSX.utils.aoa_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Ubicaciones");
        XLSX.writeFile(wb, `Auditoria_Ubicaciones_${cacheRefTabUbi}.xlsx`);
    }

    document.addEventListener("DOMContentLoaded", () => {
        // Al cambiar periodo general, reinicia el selector de semana específica a "ALL"
        document.getElementById("ref-kpi-periodo")?.addEventListener("change", () => {
            const selSem = document.getElementById("ref-kpi-semana");
            if (selSem) selSem.value = "ALL";
            window.cargarKpiAlmacenRefacciones(false);
        });
        document.getElementById("ref-kpi-semana")?.addEventListener("change", () => {
            window.cargarKpiAlmacenRefacciones(false);
        });
        document.getElementById("btn-ref-kpi-refresh")?.addEventListener("click", () => {
            window.cargarKpiAlmacenRefacciones(true);
        });
        document.getElementById("ref-kpi-ubi-buscar")?.addEventListener("input", renderTablaUbiRef);
        document.getElementById("btn-ref-kpi-export-ubi")?.addEventListener("click", exportarUbiExcelRef);

        document.addEventListener("click", (e) => {
            const tab = e.target.closest("[data-ref-ubi-tab]");
            if (tab) {
                document.querySelectorAll("[data-ref-ubi-tab]").forEach(b => b.classList.remove("pildora-activa"));
                tab.classList.add("pildora-activa");
                cacheRefTabUbi = tab.dataset.refUbiTab;
                renderTablaUbiRef();
                return;
            }
            const modo = e.target.closest("[data-ref-modo]");
            if (modo) {
                document.querySelectorAll("[data-ref-modo]").forEach(b => b.classList.remove("pildora-activa"));
                modo.classList.add("pildora-activa");
                modoGraficaRef = modo.dataset.refModo;
                dibujarGraficaTendenciaRef();
            }
        });
    });
})();
