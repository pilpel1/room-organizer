import {
    DEFAULT_ROOM,
    DEFAULT_ROOM_NAME,
    DEFAULT_SETTINGS,
    FURNITURE_LIMITS,
    HOUSE_ELEMENT_LIMITS,
    LEGACY_STORAGE_KEY,
    ROOM_LIMITS,
    SCHEMA_VERSION,
    STORAGE_KEY
} from './constants.js';
import { clamp, normalizeCutout, normalizeRotation, round1 } from './geometry.js';
import { createFurnitureItem, createGroupItem, createHouseElement, createRoomEntry } from './state.js';

function normalizeStoredFurnitureList(list, validGroupIds = null) {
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

        const cleanW = round1(w);
        const cleanH = round1(h);
        const groupId = typeof raw.groupId === 'string' && raw.groupId.trim() &&
            (!validGroupIds || validGroupIds.has(raw.groupId.trim()))
            ? raw.groupId.trim()
            : null;

        result.push(createFurnitureItem({
            ...raw,
            width: cleanW,
            height: cleanH,
            rotation: normalizeRotation(Number(raw.rotation) || 0),
            cutout: normalizeCutout(raw.cutout, cleanW, cleanH),
            groupId
        }, i));
    }
    return result;
}

function normalizeHouseElements(rawList) {
    if (!Array.isArray(rawList)) return [];
    const result = [];
    for (const raw of rawList) {
        if (!raw || typeof raw !== 'object') continue;
        const x1 = Number(raw.x1);
        const y1 = Number(raw.y1);
        const x2 = Number(raw.x2);
        const y2 = Number(raw.y2);
        if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) continue;
        if (Math.hypot(x2 - x1, y2 - y1) < 10) continue;
        const kind = raw.kind === 'opening' ? 'opening' : 'wall';
        const fallbackThickness = kind === 'opening'
            ? HOUSE_ELEMENT_LIMITS.defaultOpeningThickness
            : HOUSE_ELEMENT_LIMITS.defaultWallThickness;
        result.push(createHouseElement({
            id: raw.id,
            kind,
            x1,
            y1,
            x2,
            y2,
            thickness: Number.isFinite(Number(raw.thickness)) ? Number(raw.thickness) : fallbackThickness
        }));
    }
    return result;
}

function normalizeSettings(settingsRaw) {
    const raw = settingsRaw && typeof settingsRaw === 'object' ? settingsRaw : {};
    const gridSnap = Number(raw.gridSnapCm);
    const bgOpacity = Number(raw.backgroundOpacity);

    return {
        snapEnabled: typeof raw.snapEnabled === 'boolean' ? raw.snapEnabled : DEFAULT_SETTINGS.snapEnabled,
        gridSnapCm: Number.isFinite(gridSnap) ? clamp(Math.round(gridSnap), 1, 50) : DEFAULT_SETTINGS.gridSnapCm,
        showWallDistances: typeof raw.showWallDistances === 'boolean'
            ? raw.showWallDistances
            : DEFAULT_SETTINGS.showWallDistances,
        referenceVisible: typeof raw.referenceVisible === 'boolean'
            ? raw.referenceVisible
            : DEFAULT_SETTINGS.referenceVisible,
        backgroundOpacity: Number.isFinite(bgOpacity)
            ? Math.round(clamp(bgOpacity, 0.05, 1) * 100) / 100
            : DEFAULT_SETTINGS.backgroundOpacity,
        backgroundFit: raw.backgroundFit === 'stretch' ? 'stretch' : 'contain'
    };
}

function validateRoomEntry(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    const roomRaw = raw.room && typeof raw.room === 'object' ? raw.room : DEFAULT_ROOM;
    const roomW = Number(roomRaw.width);
    const roomH = Number(roomRaw.height);
    if (!Number.isFinite(roomW) || !Number.isFinite(roomH) ||
        roomW < ROOM_LIMITS.min || roomW > ROOM_LIMITS.max ||
        roomH < ROOM_LIMITS.min || roomH > ROOM_LIMITS.max) {
        return null;
    }

    const groups = Array.isArray(raw.groups)
        ? raw.groups.filter(g => g && typeof g === 'object').map((g, i) => createGroupItem(g, i + 1))
        : [];
    const validGroupIds = new Set(groups.map(g => g.id));
    const furniture = normalizeStoredFurnitureList(raw.furniture, validGroupIds);
    const referenceFurniture = normalizeStoredFurnitureList(raw.referenceFurniture, null);

    const backgroundImageDataUrl =
        typeof raw.backgroundImageDataUrl === 'string' && raw.backgroundImageDataUrl.startsWith('data:image/')
            ? raw.backgroundImageDataUrl
            : null;

    return createRoomEntry({
        id: raw.id,
        name: raw.name || (index === 0 ? DEFAULT_ROOM_NAME : `חדר ${index + 1}`),
        kind: raw.kind === 'hallway' ? 'hallway' : 'room',
        room: { width: round1(roomW), height: round1(roomH) },
        houseX: Number.isFinite(Number(raw.houseX)) ? round1(Number(raw.houseX)) : 0,
        houseY: Number.isFinite(Number(raw.houseY)) ? round1(Number(raw.houseY)) : 0,
        furniture,
        groups,
        referenceFurniture,
        backgroundImageDataUrl
    }, index + 1);
}

export function validateProjectPayload(data) {
    if (!data || typeof data !== 'object') {
        return { ok: false, error: 'מבנה הקובץ אינו תקין' };
    }

    // Legacy v1 array format
    if (Array.isArray(data)) {
        const furniture = normalizeStoredFurnitureList(data);
        if (furniture.length === 0 && data.length > 0) {
            return { ok: false, error: 'לא נמצאו רהיטים תקינים בקובץ' };
        }
        const entry = createRoomEntry({
            name: DEFAULT_ROOM_NAME,
            room: { ...DEFAULT_ROOM },
            furniture,
            groups: [],
            referenceFurniture: [],
            backgroundImageDataUrl: null
        }, 1);
        return {
            ok: true,
            data: {
                version: SCHEMA_VERSION,
                activeRoomId: entry.id,
                rooms: [entry],
                houseElements: [],
                room: entry.room,
                furniture: entry.furniture,
                groups: entry.groups,
                referenceFurniture: entry.referenceFurniture,
                settings: { ...DEFAULT_SETTINGS },
                backgroundImageDataUrl: null
            }
        };
    }

    const settings = normalizeSettings(data.settings);

    // Schema v3 multi-room format
    if (Array.isArray(data.rooms)) {
        const rooms = data.rooms.map((r, i) => validateRoomEntry(r, i)).filter(Boolean);
        if (rooms.length === 0) {
            return { ok: false, error: 'לא נמצאו חדרים תקינים בקובץ' };
        }
        const active = (data.activeRoomId && rooms.find(r => r.id === data.activeRoomId)) || rooms[0];
        return {
            ok: true,
            data: {
                version: SCHEMA_VERSION,
                activeRoomId: active.id,
                rooms,
                houseElements: normalizeHouseElements(data.houseElements),
                room: active.room,
                furniture: active.furniture,
                groups: active.groups,
                referenceFurniture: active.referenceFurniture,
                settings,
                backgroundImageDataUrl: active.backgroundImageDataUrl
            }
        };
    }

    // Schema v2 single-room format
    const entry = validateRoomEntry(data, 0);
    if (!entry) {
        return { ok: false, error: 'מידות החדר בקובץ אינן תקינות' };
    }

    return {
        ok: true,
        data: {
            version: SCHEMA_VERSION,
            activeRoomId: entry.id,
            rooms: [entry],
            houseElements: [],
            room: entry.room,
            furniture: entry.furniture,
            groups: entry.groups,
            referenceFurniture: entry.referenceFurniture,
            settings,
            backgroundImageDataUrl: entry.backgroundImageDataUrl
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
                const compact = {
                    ...serializedState,
                    backgroundImageDataUrl: null,
                    rooms: Array.isArray(serializedState.rooms)
                        ? serializedState.rooms.map(r => ({ ...r, backgroundImageDataUrl: null }))
                        : undefined
                };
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
        const raw = globalThis.localStorage.getItem(STORAGE_KEY) ||
            globalThis.localStorage.getItem(LEGACY_STORAGE_KEY);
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
