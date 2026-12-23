import {
    DEFAULT_ROOM,
    DEFAULT_SETTINGS,
    FURNITURE_LIMITS,
    ROOM_LIMITS,
    SCHEMA_VERSION,
    STORAGE_KEY
} from './constants.js';
import { clamp, normalizeRotation, round1 } from './geometry.js';
import { createFurnitureItem } from './state.js';

function normalizeStoredFurnitureList(list) {
    if (!Array.isArray(list)) return [];
    const result = [];
    for (let i = 0; i < list.length; i++) {
        const raw = list[i];
        if (!raw || typeof raw !== 'object') continue;
        const w = Number(raw.width);
        const h = Number(raw.height);
        if (!Number.isFinite(w) || !Number.isFinite(h)) continue;
        if (w < FURNITURE_LIMITS.min || w > FURNITURE_LIMITS.max) continue;
        if (h < FURNITURE_LIMITS.min || h > FURNITURE_LIMITS.max) continue;

        result.push(createFurnitureItem({
            ...raw,
            width: round1(w),
            height: round1(h),
            rotation: normalizeRotation(Number(raw.rotation) || 0)
        }, i));
    }
    return result;
}

export function validateProjectPayload(data) {
    if (!data || typeof data !== 'object') {
        return { ok: false, error: 'מבנה הקובץ אינו תקין' };
    }

    if (Array.isArray(data)) {
        const furniture = normalizeStoredFurnitureList(data);
        if (furniture.length === 0 && data.length > 0) {
            return { ok: false, error: 'לא נמצאו רהיטים תקינים בקובץ' };
        }
        return {
            ok: true,
            data: {
                version: SCHEMA_VERSION,
                room: { ...DEFAULT_ROOM },
                furniture,
                referenceFurniture: [],
                settings: { ...DEFAULT_SETTINGS },
                backgroundImageDataUrl: null
            }
        };
    }

    const roomRaw = data.room && typeof data.room === 'object' ? data.room : DEFAULT_ROOM;
    const roomW = Number(roomRaw.width);
    const roomH = Number(roomRaw.height);
    if (!Number.isFinite(roomW) || !Number.isFinite(roomH) ||
        roomW < ROOM_LIMITS.min || roomW > ROOM_LIMITS.max ||
        roomH < ROOM_LIMITS.min || roomH > ROOM_LIMITS.max) {
        return { ok: false, error: 'מידות החדר בקובץ אינן תקינות' };
    }

    const furniture = normalizeStoredFurnitureList(data.furniture);
    const referenceFurniture = normalizeStoredFurnitureList(data.referenceFurniture);
    const settingsRaw = data.settings && typeof data.settings === 'object' ? data.settings : {};
    const gridSnap = Number(settingsRaw.gridSnapCm);
    const bgOpacity = Number(settingsRaw.backgroundOpacity);

    const settings = {
        snapEnabled: typeof settingsRaw.snapEnabled === 'boolean' ? settingsRaw.snapEnabled : DEFAULT_SETTINGS.snapEnabled,
        gridSnapCm: Number.isFinite(gridSnap) ? clamp(Math.round(gridSnap), 1, 50) : DEFAULT_SETTINGS.gridSnapCm,
        showWallDistances: typeof settingsRaw.showWallDistances === 'boolean'
            ? settingsRaw.showWallDistances
            : DEFAULT_SETTINGS.showWallDistances,
        referenceVisible: typeof settingsRaw.referenceVisible === 'boolean'
            ? settingsRaw.referenceVisible
            : DEFAULT_SETTINGS.referenceVisible,
        backgroundOpacity: Number.isFinite(bgOpacity)
            ? Math.round(clamp(bgOpacity, 0.05, 1) * 100) / 100
            : DEFAULT_SETTINGS.backgroundOpacity,
        backgroundFit: settingsRaw.backgroundFit === 'stretch' ? 'stretch' : 'contain'
    };

    const backgroundImageDataUrl =
        typeof data.backgroundImageDataUrl === 'string' && data.backgroundImageDataUrl.startsWith('data:image/')
            ? data.backgroundImageDataUrl
            : null;

    return {
        ok: true,
        data: {
            version: SCHEMA_VERSION,
            room: { width: round1(roomW), height: round1(roomH) },
            furniture,
            referenceFurniture,
            settings,
            backgroundImageDataUrl
        }
    };
}

export function saveToLocalStorage(serializedState) {
    if (typeof globalThis.localStorage === 'undefined') {
        return { ok: false, error: 'localStorage unavailable' };
    }

    try {
        globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializedState));
        return { ok: true };
    } catch (err) {
        if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
            try {
                const compact = { ...serializedState, backgroundImageDataUrl: null };
                globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
                return {
                    ok: true,
                    warning: 'תמונת הרקע גדולה מדי לשמירה אוטומטית בדפדפן, אך הסידור נשמר'
                };
            } catch {
                return { ok: false, error: 'שטח האחסון המקומי בדפדפן מלא' };
            }
        }
        return { ok: false, error: 'שגיאה בשמירה אוטומטית בדפדפן' };
    }
}

export function loadFromLocalStorage() {
    if (typeof globalThis.localStorage === 'undefined') return null;

    try {
        const raw = globalThis.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const validated = validateProjectPayload(parsed);
        return validated.ok ? validated.data : null;
    } catch {
        return null;
    }
}

export function exportProjectJson(serializedState) {
    const clean = {
        ...serializedState,
        version: SCHEMA_VERSION
    };
    const json = JSON.stringify(clean, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const datePart = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `room-organizer-${datePart}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
