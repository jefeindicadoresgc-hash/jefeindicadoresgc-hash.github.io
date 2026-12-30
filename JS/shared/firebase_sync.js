// Shared R2 Firebase sync, visibility-aware polling, date-bounded filtering & safe helpers

export function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function normalizeText(value) {
    return String(value ?? "")
        .toUpperCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

export function toLocalDate(d = new Date()) {
    const base = d instanceof Date ? d : new Date(d);
    if (Number.isNaN(base.getTime())) {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }
    return new Date(base.getFullYear(), base.getMonth(), base.getDate());
}

export function formatISO(d = new Date()) {
    const dt = toLocalDate(d);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const day = String(dt.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

export function formatDMY(d = new Date()) {
    const dt = toLocalDate(d);
    const day = String(dt.getDate()).padStart(2, "0");
    const m = String(dt.getMonth() + 1).padStart(2, "0");
    const y = dt.getFullYear();
    return `${day}/${m}/${y}`;
}

export function todayISO(refDate = new Date()) {
    return formatISO(refDate);
}

export function todayDMY(refDate = new Date()) {
    return formatDMY(refDate);
}

export function parseFlexibleDate(val, fallbackYear = null) {
    if (val === null || val === undefined || val === "") return null;
    if (val instanceof Date) {
        return Number.isNaN(val.getTime())
            ? null
            : new Date(val.getFullYear(), val.getMonth(), val.getDate());
    }
    if (typeof val === "number") {
        if (!Number.isFinite(val)) return null;
        if (val > 100000000000) {
            const d = new Date(val);
            return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
        }
        if (val > 20000 && val < 90000) {
            const utc = new Date(Math.round((val - 25569) * 86400 * 1000));
            return Number.isNaN(utc.getTime())
                ? null
                : new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
        }
        return null;
    }

    const str = String(val).trim();
    if (!str) return null;

    if (/^\d{12,13}$/.test(str)) {
        const d = new Date(Number(str));
        return Number.isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }

    const mIso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mIso) {
        const y = parseInt(mIso[1], 10);
        const m = parseInt(mIso[2], 10);
        const day = parseInt(mIso[3], 10);
        const d = new Date(y, m - 1, day);
        if (d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === day) return d;
        return null;
    }

    const mDmy = str.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
    if (mDmy) {
        const day = parseInt(mDmy[1], 10);
        const m = parseInt(mDmy[2], 10);
        let y = mDmy[3] ? parseInt(mDmy[3], 10) : (fallbackYear || new Date().getFullYear());
        if (y < 100) y += 2000;
        const d = new Date(y, m - 1, day);
        if (d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === day) return d;
        return null;
    }

    return null;
}

export function parseDMYInt(val, fallbackYear = null) {
    const d = parseFlexibleDate(val, fallbackYear);
    if (!d) return 0;
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

export function dmyToISO(dmy, fallbackYear = null) {
    const d = parseFlexibleDate(dmy, fallbackYear);
    return d ? formatISO(d) : "";
}

export function isoToDMY(iso) {
    const d = parseFlexibleDate(iso);
    return d ? formatDMY(d) : "";
}

export function isTodayOrFutureDMY(dmyStr, refDate = new Date()) {
    const targetInt = parseDMYInt(dmyStr);
    const todayInt = parseDMYInt(refDate);
    if (!targetInt || !todayInt) return false;
    return targetInt >= todayInt;
}

export function isWithinRecentDays(val, days = 7, refDate = new Date(), { includeFuture = true } = {}) {
    const targetInt = parseDMYInt(val);
    if (!targetInt) return false;
    const base = toLocalDate(refDate);
    const minDate = new Date(base.getFullYear(), base.getMonth(), base.getDate() - Math.max(0, Number(days) || 0));
    const minInt = parseDMYInt(minDate);
    const todayInt = parseDMYInt(base);
    if (targetInt < minInt) return false;
    if (!includeFuture && targetInt > todayInt) return false;
    return true;
}

export function createDateSearchFilter({ defaultDaysBack = 0, includeFutureByDefault = true, includeOpenByDefault = true } = {}) {
    return {
        matches(record, {
            fromISO = "",
            toISO = "",
            text = "",
            refDate = new Date(),
            includeAllHistorical = false,
            getDateVal = (r) => r?.Fecha || r?.fecha || r?.fechaCompromiso || r?.creadoTs || r?.ts,
            isOpen = () => false,
            getSearchText = (r) => JSON.stringify(r || "")
        } = {}) {
            const q = normalizeText(text);
            if (q) {
                const hay = normalizeText(getSearchText(record));
                if (!hay.includes(q)) return false;
            }

            const fromInt = fromISO ? parseDMYInt(fromISO) : 0;
            const toInt = toISO ? parseDMYInt(toISO) : 0;
            const recInt = parseDMYInt(getDateVal(record));

            if (fromInt || toInt) {
                if (!recInt) return false;
                if (fromInt && recInt < fromInt) return false;
                if (toInt && recInt > toInt) return false;
                return true;
            }

            if (includeAllHistorical || q) {
                return true;
            }

            if (includeOpenByDefault && isOpen(record)) {
                return true;
            }

            if (!recInt) return false;
            const base = toLocalDate(refDate);
            const minD = new Date(base.getFullYear(), base.getMonth(), base.getDate() - Math.max(0, Number(defaultDaysBack) || 0));
            const minInt = parseDMYInt(minD);
            const todayInt = parseDMYInt(base);
            if (recInt < minInt) return false;
            if (!includeFutureByDefault && recInt > todayInt) return false;
            return true;
        }
    };
}

export function createPeriodicPoller({
    intervalMs = 90000,
    minThrottleMs = 1200,
    onTick,
    onStateChange = null,
    immediate = true
} = {}) {
    if (typeof onTick !== "function") {
        throw new Error("createPeriodicPoller requires an onTick function");
    }

    const safeInterval = Math.max(15000, Number(intervalMs) || 90000);
    const throttleMs = Math.max(0, Number(minThrottleMs) || 1200);

    let timerId = null;
    let running = false;
    let inFlightPromise = null;
    let lastAttemptAt = 0;
    let lastUpdatedAt = 0;
    let lastError = null;
    let visHandler = null;

    const emitState = () => {
        if (typeof onStateChange === "function") {
            try {
                onStateChange({
                    running,
                    inFlight: Boolean(inFlightPromise),
                    lastUpdatedAt,
                    lastUpdatedText: getLastUpdatedText(),
                    lastError
                });
            } catch { /* noop */ }
        }
    };

    const getLastUpdatedText = () => {
        if (inFlightPromise && !lastUpdatedAt) return "Actualizando...";
        if (!lastUpdatedAt) return "Sin actualizar";
        const d = new Date(lastUpdatedAt);
        const h = String(d.getHours()).padStart(2, "0");
        const m = String(d.getMinutes()).padStart(2, "0");
        const s = String(d.getSeconds()).padStart(2, "0");
        return `Actualizado ${h}:${m}:${s}`;
    };

    const executeTick = async ({ force = false, source = "manual" } = {}) => {
        if (inFlightPromise) return inFlightPromise;
        const now = Date.now();
        if (!force && lastAttemptAt && (now - lastAttemptAt) < throttleMs) {
            return null;
        }
        lastAttemptAt = now;
        lastError = null;
        emitState();

        inFlightPromise = Promise.resolve()
            .then(() => onTick({ force, source, now }))
            .then((res) => {
                lastUpdatedAt = Date.now();
                return res;
            })
            .catch((err) => {
                lastError = err;
                throw err;
            })
            .finally(() => {
                inFlightPromise = null;
                emitState();
            });

        return inFlightPromise;
    };

    const clearTimer = () => {
        if (timerId !== null) {
            clearInterval(timerId);
            timerId = null;
        }
    };

    const armTimer = () => {
        clearTimer();
        if (!running) return;
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        timerId = setInterval(() => {
            if (typeof document !== "undefined" && document.visibilityState === "hidden") {
                clearTimer();
                return;
            }
            executeTick({ force: false, source: "interval" }).catch(() => {});
        }, safeInterval);
        if (timerId && typeof timerId.unref === "function") timerId.unref();
    };

    const refreshNow = ({ force = false } = {}) => executeTick({ force, source: "manual" });

    const start = () => {
        if (running) return api;
        running = true;
        if (typeof document !== "undefined" && !visHandler) {
            visHandler = () => {
                if (!running) return;
                if (document.visibilityState === "hidden") {
                    clearTimer();
                } else {
                    armTimer();
                    const stale = !lastUpdatedAt || (Date.now() - lastUpdatedAt) >= Math.min(safeInterval, 30000);
                    if (stale) {
                        executeTick({ force: false, source: "visibility" }).catch(() => {});
                    }
                }
            };
            document.addEventListener("visibilitychange", visHandler);
        }
        armTimer();
        if (immediate) {
            executeTick({ force: true, source: "start" }).catch(() => {});
        }
        return api;
    };

    const stop = () => {
        running = false;
        clearTimer();
        if (typeof document !== "undefined" && visHandler) {
            document.removeEventListener("visibilitychange", visHandler);
            visHandler = null;
        }
        emitState();
        return api;
    };

    const api = {
        start,
        stop,
        refreshNow,
        getLastUpdatedText,
        isRunning: () => running,
        getLastUpdatedAt: () => lastUpdatedAt
    };
    return api;
}

export function createRtdbClient(db, rtdbApi = null) {
    const isModular = Boolean(rtdbApi && typeof rtdbApi.ref === "function");
    const isCompat = Boolean(db && typeof db.ref === "function");

    const buildRef = (pathOrRef = "") => {
        if (pathOrRef && typeof pathOrRef === "object" && (pathOrRef._isMockRef || pathOrRef.key !== undefined || pathOrRef.ref)) {
            return pathOrRef;
        }
        const path = String(pathOrRef || "");
        if (isModular) return rtdbApi.ref(db, path);
        if (isCompat) return db.ref(path);
        return null;
    };

    const getVal = async (pathOrRef, fallback = null) => {
        const target = buildRef(pathOrRef);
        if (!target) return fallback;
        try {
            if (isModular && typeof rtdbApi.get === "function") {
                const snap = await rtdbApi.get(target);
                return snap && typeof snap.val === "function" ? (snap.val() ?? fallback) : fallback;
            }
            if (typeof target.once === "function") {
                const snap = await target.once("value");
                return snap && typeof snap.val === "function" ? (snap.val() ?? fallback) : fallback;
            }
            return fallback;
        } catch (err) {
            console.warn("safeRtdbGet error:", err);
            return fallback;
        }
    };

    const updatePaths = async (updates) => {
        if (!updates || typeof updates !== "object") return false;
        const rootRef = buildRef("");
        if (!rootRef) return false;
        if (isModular && typeof rtdbApi.update === "function") {
            await rtdbApi.update(rootRef, updates);
            return true;
        }
        if (typeof rootRef.update === "function") {
            await rootRef.update(updates);
            return true;
        }
        return false;
    };

    const setPath = async (pathStr, val) => {
        const target = buildRef(pathStr);
        if (!target) return false;
        if (isModular && typeof rtdbApi.set === "function") {
            await rtdbApi.set(target, val);
            return true;
        }
        if (typeof target.set === "function") {
            await target.set(val);
            return true;
        }
        return false;
    };

    const pushItem = async (pathStr, val) => {
        const target = buildRef(pathStr);
        if (!target) return null;
        if (isModular && typeof rtdbApi.push === "function") {
            const pushed = rtdbApi.push(target);
            const key = pushed.key;
            if (val !== undefined) {
                const payload = (val && typeof val === "object" && !Array.isArray(val) && !val.id)
                    ? { ...val, id: key }
                    : val;
                await rtdbApi.set(pushed, payload);
            }
            return key;
        }
        if (typeof target.push === "function") {
            const pushed = target.push();
            const key = pushed.key;
            if (val !== undefined) {
                const payload = (val && typeof val === "object" && !Array.isArray(val) && !val.id)
                    ? { ...val, id: key }
                    : val;
                await pushed.set(payload);
            }
            return key;
        }
        return null;
    };

    return { buildRef, getVal, updatePaths, setPath, pushItem };
}

export async function safeRtdbGet(db, pathOrRef, fallback = null, rtdbApi = null) {
    return createRtdbClient(db, rtdbApi).getVal(pathOrRef, fallback);
}

export async function fetchSharedExcelIfChanged(db, {
    metaPath = "excel_meta",
    dataPath = "excel_compartido",
    lastToken = null,
    rtdbApi = null
} = {}) {
    const client = createRtdbClient(db, rtdbApi);
    const meta = await client.getVal(metaPath, null);
    const token = meta
        ? `${meta.fecha_subida || meta.timestamp || meta.ts || meta.hash || JSON.stringify(meta)}`
        : null;

    if (lastToken && token && lastToken === token) {
        return { changed: false, token, meta, data: null };
    }
    const data = await client.getVal(dataPath, null);
    const resolvedToken = token || (data ? `${data.fecha_subida || data.ts || "loaded"}` : null);
    if (lastToken && resolvedToken && lastToken === resolvedToken) {
        return { changed: false, token: resolvedToken, meta, data: null };
    }
    return { changed: true, token: resolvedToken, meta, data };
}

export async function safeFsGetDoc(fsDb, colName, docId, fsApi = null, fallback = null) {
    if (!fsDb || !colName || !docId) return fallback;
    try {
        if (fsApi && typeof fsApi.doc === "function" && typeof fsApi.getDoc === "function") {
            const snap = await fsApi.getDoc(fsApi.doc(fsDb, colName, docId));
            return snap && snap.exists() ? snap.data() : fallback;
        }
        if (typeof fsDb.collection === "function") {
            const snap = await fsDb.collection(colName).doc(docId).get();
            if (!snap) return fallback;
            const exists = typeof snap.exists === "function" ? snap.exists() : Boolean(snap.exists);
            return exists ? snap.data() : fallback;
        }
        return fallback;
    } catch (err) {
        console.warn("safeFsGetDoc error:", err);
        return fallback;
    }
}

export async function safeFsGetCollection(fsDb, colName, fsApi = null, fallback = []) {
    if (!fsDb || !colName) return fallback;
    try {
        if (fsApi && typeof fsApi.collection === "function" && typeof fsApi.getDocs === "function") {
            const snap = await fsApi.getDocs(fsApi.collection(fsDb, colName));
            const out = [];
            snap.forEach((d) => out.push({ id: d.id, ...(d.data() || {}) }));
            return out;
        }
        if (typeof fsDb.collection === "function") {
            const snap = await fsDb.collection(colName).get();
            const out = [];
            snap.forEach((d) => out.push({ id: d.id, ...(d.data() || {}) }));
            return out;
        }
        return fallback;
    } catch (err) {
        console.warn("safeFsGetCollection error:", err);
        return fallback;
    }
}

if (typeof window !== "undefined") {
    window.HyundaiSync = {
        escapeHtml,
        normalizeText,
        toLocalDate,
        formatISO,
        formatDMY,
        todayISO,
        todayDMY,
        parseFlexibleDate,
        parseDMYInt,
        dmyToISO,
        isoToDMY,
        isTodayOrFutureDMY,
        isWithinRecentDays,
        createDateSearchFilter,
        createPeriodicPoller,
        createRtdbClient,
        safeRtdbGet,
        fetchSharedExcelIfChanged,
        safeFsGetDoc,
        safeFsGetCollection
    };
}
