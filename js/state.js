import {
    COLOR_PALETTE,
    DEFAULT_FURNITURE_NAME,
    DEFAULT_ROOM,
    DEFAULT_ROOM_NAME,
    DEFAULT_SETTINGS,
    FURNITURE_LIMITS,
    HOUSE_ELEMENT_LIMITS,
    MAX_HISTORY,
    ROOM_LIMITS,
    SCHEMA_VERSION
} from './constants.js';
import {
    clamp,
    clampFurnitureToRoom,
    clampGroupDelta,
    findNextRoomPosition,
    fitsInRoom,
    getEffectiveSize,
    ltrIsolate,
    normalizeCutout,
    normalizeRotation,
    rotateFurnitureInRoom,
    rotateGroupInRoom,
    round1
} from './geometry.js';

let idCounter = 0;
const NUDGE_COALESCE_MS = 500;

function generateId(prefix = 'item') {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID().slice(0, 12);
    }
    idCounter += 1;
    return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function isValidHexColor(color) {
    return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color.trim());
}

export function createFurnitureItem(props = {}, colorIndex = 0) {
    const width = round1(Number(props.width) || 100);
    const height = round1(Number(props.height) || 60);
    const rotation = normalizeRotation(Number(props.rotation) || 0);
    const fallbackColor = COLOR_PALETTE[Math.abs(colorIndex) % COLOR_PALETTE.length];
    const color = isValidHexColor(props.color) ? props.color.trim().toUpperCase() : fallbackColor;
    const cutout = normalizeCutout(props.cutout, width, height);
    const groupId = typeof props.groupId === 'string' && props.groupId.trim() ? props.groupId.trim() : null;

    return {
        id: typeof props.id === 'string' && props.id.trim() ? props.id.trim() : generateId('item'),
        name: (typeof props.name === 'string' ? props.name.trim() : '') || DEFAULT_FURNITURE_NAME,
        width,
        height,
        x: round1(Number.isFinite(Number(props.x)) ? Number(props.x) : 0),
        y: round1(Number.isFinite(Number(props.y)) ? Number(props.y) : 0),
        rotation,
        isFixed: Boolean(props.isFixed),
        color,
        category: typeof props.category === 'string' ? props.category : '',
        shape: typeof props.shape === 'string' ? props.shape : '',
        cutout,
        groupId
    };
}

export function createGroupItem(props = {}, index = 1) {
    const name = (typeof props.name === 'string' ? props.name.trim() : '') || `קבוצה ${index}`;
    return {
        id: typeof props.id === 'string' && props.id.trim() ? props.id.trim() : generateId('grp'),
        name,
        isLocked: Boolean(props.isLocked),
        collapsed: Boolean(props.collapsed)
    };
}

export function createHouseElement(props = {}) {
    const kind = props.kind === 'opening' ? 'opening' : 'wall';
    const defaultThick = kind === 'opening'
        ? HOUSE_ELEMENT_LIMITS.defaultOpeningThickness
        : HOUSE_ELEMENT_LIMITS.defaultWallThickness;
    const rawThick = Number(props.thickness);
    const thickness = round1(clamp(
        Number.isFinite(rawThick) ? rawThick : defaultThick,
        HOUSE_ELEMENT_LIMITS.minThickness,
        HOUSE_ELEMENT_LIMITS.maxThickness
    ));
    return {
        id: typeof props.id === 'string' && props.id.trim() ? props.id.trim() : generateId(kind === 'opening' ? 'opn' : 'wall'),
        kind,
        x1: round1(Number.isFinite(Number(props.x1)) ? Number(props.x1) : 0),
        y1: round1(Number.isFinite(Number(props.y1)) ? Number(props.y1) : 0),
        x2: round1(Number.isFinite(Number(props.x2)) ? Number(props.x2) : 0),
        y2: round1(Number.isFinite(Number(props.y2)) ? Number(props.y2) : 0),
        thickness
    };
}

export function createRoomEntry(props = {}, index = 1) {
    const rawW = Number(props.room?.width ?? props.width);
    const rawH = Number(props.room?.height ?? props.height);
    const validRoom = Number.isFinite(rawW) && rawW >= ROOM_LIMITS.min && rawW <= ROOM_LIMITS.max &&
        Number.isFinite(rawH) && rawH >= ROOM_LIMITS.min && rawH <= ROOM_LIMITS.max;
    const room = validRoom ? { width: round1(rawW), height: round1(rawH) } : { ...DEFAULT_ROOM };
    const name = (typeof props.name === 'string' ? props.name.trim() : '') ||
        (index === 1 ? DEFAULT_ROOM_NAME : `חדר ${index}`);
    const kind = props.kind === 'hallway' ? 'hallway' : 'room';
    const houseX = round1(Number.isFinite(Number(props.houseX)) ? Number(props.houseX) : 0);
    const houseY = round1(Number.isFinite(Number(props.houseY)) ? Number(props.houseY) : 0);

    const groups = Array.isArray(props.groups)
        ? props.groups.map((g, i) => createGroupItem(g, i + 1))
        : [];
    const validGroupIds = new Set(groups.map(g => g.id));

    const furniture = Array.isArray(props.furniture)
        ? props.furniture.map((f, i) => {
            const item = createFurnitureItem(f, i);
            const pos = clampFurnitureToRoom(item, room);
            const groupId = item.groupId && validGroupIds.has(item.groupId) ? item.groupId : null;
            return { ...item, ...pos, groupId };
        })
        : [];

    const referenceFurniture = Array.isArray(props.referenceFurniture)
        ? props.referenceFurniture.map((f, i) => createFurnitureItem(f, i))
        : [];

    const backgroundImageDataUrl =
        typeof props.backgroundImageDataUrl === 'string' && props.backgroundImageDataUrl.startsWith('data:image/')
            ? props.backgroundImageDataUrl
            : null;

    return {
        id: typeof props.id === 'string' && props.id.trim() ? props.id.trim() : generateId('room'),
        name,
        kind,
        room,
        houseX,
        houseY,
        furniture,
        groups,
        referenceFurniture,
        backgroundImage: props.backgroundImage || null,
        backgroundImageDataUrl
    };
}

function cloneItem(item) {
    return {
        ...item,
        cutout: item.cutout ? { ...item.cutout } : null
    };
}

function cloneGroup(group) {
    return { ...group };
}

function cloneHouseElement(el) {
    return { ...el };
}

function cloneRoom(entry) {
    return {
        id: entry.id,
        name: entry.name,
        kind: entry.kind === 'hallway' ? 'hallway' : 'room',
        room: { width: entry.room.width, height: entry.room.height },
        houseX: entry.houseX,
        houseY: entry.houseY,
        furniture: entry.furniture.map(cloneItem),
        groups: entry.groups.map(cloneGroup),
        referenceFurniture: entry.referenceFurniture.map(cloneItem),
        backgroundImage: entry.backgroundImage || null,
        backgroundImageDataUrl: entry.backgroundImageDataUrl || null
    };
}

function cloneSnapshot(state, label = '') {
    const rooms = state.rooms.map(cloneRoom);
    const activeRoom = rooms.find(r => r.id === state.activeRoomId) || rooms[0];
    return {
        label,
        activeRoomId: activeRoom.id,
        rooms,
        houseElements: (state.houseElements || []).map(cloneHouseElement),
        room: activeRoom.room,
        furniture: activeRoom.furniture,
        groups: activeRoom.groups,
        referenceFurniture: activeRoom.referenceFurniture,
        backgroundImage: activeRoom.backgroundImage,
        backgroundImageDataUrl: activeRoom.backgroundImageDataUrl
    };
}

function cutoutsEqual(a, b) {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return a.corner === b.corner && a.width === b.width && a.height === b.height;
}

function validateDimension(value, limits, label) {
    const num = Number(value);
    if (!Number.isFinite(num) || num < limits.min || num > limits.max) {
        return {
            ok: false,
            error: `${label} חייב להיות בין ${ltrIsolate(limits.min)} ל-${ltrIsolate(limits.max)} ס"מ`
        };
    }
    return { ok: true, value: round1(num) };
}

export function uiIndexToArrayIndex(uiIndex, length) {
    return length - 1 - uiIndex;
}

export class RoomStore {
    constructor(initialData = null) {
        this.listeners = new Set();
        this.undoStack = [];
        this.redoStack = [];
        this._colorSeed = 0;
        this._lastNudgeKey = null;
        this._lastNudgeAt = 0;

        const defaultRoom = createRoomEntry({ name: DEFAULT_ROOM_NAME, room: { ...DEFAULT_ROOM } }, 1);
        const state = {
            rooms: [defaultRoom],
            houseElements: [],
            activeRoomId: defaultRoom.id,
            selectedIds: [],
            selectedGroupId: null,
            settings: { ...DEFAULT_SETTINGS }
        };

        const getActive = () => state.rooms.find(r => r.id === state.activeRoomId) || state.rooms[0];

        Object.defineProperties(state, {
            room: {
                enumerable: true,
                configurable: true,
                get: () => getActive().room,
                set: (v) => { getActive().room = v; }
            },
            furniture: {
                enumerable: true,
                configurable: true,
                get: () => getActive().furniture,
                set: (v) => { getActive().furniture = v; }
            },
            groups: {
                enumerable: true,
                configurable: true,
                get: () => getActive().groups,
                set: (v) => { getActive().groups = v; }
            },
            referenceFurniture: {
                enumerable: true,
                configurable: true,
                get: () => getActive().referenceFurniture,
                set: (v) => { getActive().referenceFurniture = v; }
            },
            backgroundImage: {
                enumerable: true,
                configurable: true,
                get: () => getActive().backgroundImage,
                set: (v) => { getActive().backgroundImage = v; }
            },
            backgroundImageDataUrl: {
                enumerable: true,
                configurable: true,
                get: () => getActive().backgroundImageDataUrl,
                set: (v) => { getActive().backgroundImageDataUrl = v; }
            },
            selectedId: {
                enumerable: true,
                configurable: true,
                get: () => (state.selectedGroupId ? null : (state.selectedIds.length === 1 ? state.selectedIds[0] : null)),
                set: (v) => {
                    state.selectedGroupId = null;
                    state.selectedIds = v ? [v] : [];
                }
            }
        });

        this.state = state;

        if (initialData) {
            this._applyInitialData(initialData);
        }
    }

    _applyInitialData(data) {
        if (Array.isArray(data.rooms) && data.rooms.length > 0) {
            this.state.rooms = data.rooms.map((r, i) => createRoomEntry(r, i + 1));
            const foundActive = data.activeRoomId && this.state.rooms.some(r => r.id === data.activeRoomId);
            this.state.activeRoomId = foundActive ? data.activeRoomId : this.state.rooms[0].id;
            const active = this.getActiveRoom();
            this._colorSeed = active.furniture.length;
        } else {
            const roomEntry = createRoomEntry({
                id: data.id,
                name: data.name || DEFAULT_ROOM_NAME,
                room: data.room,
                furniture: data.furniture,
                groups: data.groups,
                referenceFurniture: data.referenceFurniture,
                backgroundImageDataUrl: data.backgroundImageDataUrl
            }, 1);
            this.state.rooms = [roomEntry];
            this.state.activeRoomId = roomEntry.id;
            this._colorSeed = roomEntry.furniture.length;
        }

        this.state.houseElements = Array.isArray(data.houseElements)
            ? data.houseElements.map(createHouseElement)
            : [];

        if (data.settings && typeof data.settings === 'object') {
            this.state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
        }
        this.state.selectedIds = [];
        this.state.selectedGroupId = null;
    }

    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    _emit(reason = 'change') {
        for (const listener of this.listeners) {
            listener(this.state, { reason });
        }
    }

    _breakNudgeCoalesce() {
        this._lastNudgeKey = null;
        this._lastNudgeAt = 0;
    }

    _sanitizeSelection() {
        const ids = new Set(this.state.furniture.map(f => f.id));
        this.state.selectedIds = this.state.selectedIds.filter(id => ids.has(id));
        if (this.state.selectedGroupId) {
            const grp = this.getGroupById(this.state.selectedGroupId);
            if (!grp) {
                this.state.selectedGroupId = null;
            } else {
                const memberIds = this.getGroupMembers(grp.id).map(m => m.id);
                if (memberIds.length === 0) {
                    this.state.selectedGroupId = null;
                    this.state.selectedIds = [];
                } else {
                    this.state.selectedIds = memberIds;
                }
            }
        }
    }

    _pruneEmptyGroups() {
        const usedGroupIds = new Set(this.state.furniture.map(f => f.groupId).filter(Boolean));
        this.state.groups = this.state.groups.filter(g => usedGroupIds.has(g.id));
        if (this.state.selectedGroupId && !usedGroupIds.has(this.state.selectedGroupId)) {
            this.state.selectedGroupId = null;
        }
    }

    _makeGroupContiguous(groupId, targetTopIdx = null) {
        const members = this.state.furniture.filter(f => f.groupId === groupId);
        if (members.length <= 1) return;

        let insertAt = targetTopIdx;
        if (insertAt === null) {
            let maxIdx = -1;
            this.state.furniture.forEach((f, i) => {
                if (f.groupId === groupId && i > maxIdx) maxIdx = i;
            });
            insertAt = maxIdx;
        }

        const removedBefore = this.state.furniture.slice(0, insertAt + 1).filter(f => f.groupId === groupId).length;
        const others = this.state.furniture.filter(f => f.groupId !== groupId);
        const clampedPos = Math.max(0, Math.min(others.length, insertAt + 1 - removedBefore));
        others.splice(clampedPos, 0, ...members);
        this.state.furniture = others;
    }

    _syncGroupLockFromMembers(groupId) {
        if (!groupId) return;
        const gIdx = this.state.groups.findIndex(g => g.id === groupId);
        if (gIdx === -1) return;
        const members = this.getGroupMembers(groupId);
        if (members.length === 0) return;
        const allLocked = members.every(m => m.isFixed);
        this.state.groups[gIdx] = { ...this.state.groups[gIdx], isLocked: allLocked };
    }

    // --- History ---

    captureSnapshot(label = '') {
        return cloneSnapshot(this.state, label);
    }

    pushHistory(snapshot = null, label = '') {
        this._breakNudgeCoalesce();
        const entry = snapshot ? {
            label: label || snapshot.label || '',
            activeRoomId: snapshot.activeRoomId || this.state.activeRoomId,
            rooms: Array.isArray(snapshot.rooms)
                ? snapshot.rooms.map(cloneRoom)
                : this.state.rooms.map(cloneRoom),
            houseElements: Array.isArray(snapshot.houseElements)
                ? snapshot.houseElements.map(cloneHouseElement)
                : (this.state.houseElements || []).map(cloneHouseElement)
        } : this.captureSnapshot(label);

        this.undoStack.push(entry);
        if (this.undoStack.length > MAX_HISTORY) {
            this.undoStack.shift();
        }
        this.redoStack = [];
    }

    canUndo() {
        return this.undoStack.length > 0;
    }

    canRedo() {
        return this.redoStack.length > 0;
    }

    getUndoLabel() {
        return this.undoStack.length > 0 ? this.undoStack[this.undoStack.length - 1].label : '';
    }

    getRedoLabel() {
        return this.redoStack.length > 0 ? this.redoStack[this.redoStack.length - 1].label : '';
    }

    _restoreSnapshot(snapshot) {
        if (Array.isArray(snapshot.rooms) && snapshot.rooms.length > 0) {
            this.state.rooms = snapshot.rooms.map(cloneRoom);
            const activeExists = snapshot.activeRoomId && this.state.rooms.some(r => r.id === snapshot.activeRoomId);
            this.state.activeRoomId = activeExists ? snapshot.activeRoomId : this.state.rooms[0].id;
        } else if (snapshot.room) {
            this.state.room = { ...snapshot.room };
            this.state.furniture = snapshot.furniture.map(cloneItem);
            this.state.groups = (snapshot.groups || []).map(cloneGroup);
            this.state.referenceFurniture = snapshot.referenceFurniture.map(cloneItem);
            this.state.backgroundImage = snapshot.backgroundImage || null;
            this.state.backgroundImageDataUrl = snapshot.backgroundImageDataUrl || null;
        }
        if (Array.isArray(snapshot.houseElements)) {
            this.state.houseElements = snapshot.houseElements.map(cloneHouseElement);
        }
        this._sanitizeSelection();
    }

    undo() {
        if (!this.canUndo()) return { ok: false };
        this._breakNudgeCoalesce();
        const prev = this.undoStack.pop();
        this.redoStack.push(this.captureSnapshot(prev.label));
        this._restoreSnapshot(prev);
        this._emit('undo');
        return { ok: true, label: prev.label };
    }

    redo() {
        if (!this.canRedo()) return { ok: false };
        this._breakNudgeCoalesce();
        const next = this.redoStack.pop();
        this.undoStack.push(this.captureSnapshot(next.label));
        this._restoreSnapshot(next);
        this._emit('redo');
        return { ok: true, label: next.label };
    }

    // --- Room Management ---

    getActiveRoom() {
        return this.state.rooms.find(r => r.id === this.state.activeRoomId) || this.state.rooms[0];
    }

    getRoomById(id) {
        return this.state.rooms.find(r => r.id === id) || null;
    }

    setActiveRoom(id) {
        const target = this.getRoomById(id);
        if (!target) return { ok: false };
        if (this.state.activeRoomId === target.id) return { ok: true, room: target };
        this._breakNudgeCoalesce();
        this.state.activeRoomId = target.id;
        this.state.selectedIds = [];
        this.state.selectedGroupId = null;
        this._colorSeed = target.furniture.length;
        this._emit('room-switch');
        return { ok: true, room: target };
    }

    addRoom({ name, width = DEFAULT_ROOM.width, height = DEFAULT_ROOM.height, houseX, houseY, kind = 'room', switchTo = true } = {}) {
        const wCheck = validateDimension(width, ROOM_LIMITS, 'רוחב החדר');
        if (!wCheck.ok) return wCheck;
        const hCheck = validateDimension(height, ROOM_LIMITS, 'אורך החדר');
        if (!hCheck.ok) return hCheck;

        const nextPos = (Number.isFinite(Number(houseX)) && Number.isFinite(Number(houseY)))
            ? { x: round1(Number(houseX)), y: round1(Number(houseY)) }
            : findNextRoomPosition({ width: wCheck.value, height: hCheck.value }, this.state.rooms);

        const safeKind = kind === 'hallway' ? 'hallway' : 'room';
        const roomName = (typeof name === 'string' ? name.trim() : '') ||
            (safeKind === 'hallway' ? 'מסדרון' : `חדר ${this.state.rooms.length + 1}`);
        const entry = createRoomEntry({
            name: roomName,
            kind: safeKind,
            room: { width: wCheck.value, height: hCheck.value },
            houseX: nextPos.x,
            houseY: nextPos.y
        }, this.state.rooms.length + 1);

        this.pushHistory(null, `הוספת "${entry.name}"`);
        this.state.rooms.push(entry);
        if (switchTo) {
            this.state.activeRoomId = entry.id;
            this.state.selectedIds = [];
            this.state.selectedGroupId = null;
            this._colorSeed = 0;
        }
        this._emit('room-add');
        return { ok: true, room: entry };
    }

    renameRoom(id, name) {
        return this.updateRoomMeta(id, { name });
    }

    updateRoomMeta(id, { name, kind } = {}) {
        const idx = this.state.rooms.findIndex(r => r.id === id);
        if (idx === -1) return { ok: false, error: 'החדר לא נמצא' };
        const current = this.state.rooms[idx];
        const nextName = name !== undefined ? String(name || '').trim() : current.name;
        if (!nextName) return { ok: false, error: 'שם החדר לא יכול להיות ריק' };
        const nextKind = kind !== undefined ? (kind === 'hallway' ? 'hallway' : 'room') : current.kind;
        if (current.name === nextName && current.kind === nextKind) {
            return { ok: true, room: current };
        }

        this.pushHistory(null, `עדכון פרטי "${current.name}"`);
        this.state.rooms[idx] = { ...current, name: nextName, kind: nextKind };
        this._emit('room-meta');
        return { ok: true, room: this.state.rooms[idx] };
    }

    duplicateRoom(id) {
        const source = this.getRoomById(id);
        if (!source) return { ok: false, error: 'החדר לא נמצא' };

        const pos = findNextRoomPosition(source.room, this.state.rooms);
        const groupIdMap = new Map();
        const groups = source.groups.map((g) => {
            const nextId = generateId('grp');
            groupIdMap.set(g.id, nextId);
            return { ...cloneGroup(g), id: nextId };
        });
        const furniture = source.furniture.map((f) => ({
            ...cloneItem(f),
            id: generateId('item'),
            groupId: f.groupId && groupIdMap.has(f.groupId) ? groupIdMap.get(f.groupId) : null
        }));
        const referenceFurniture = source.referenceFurniture.map((f) => ({
            ...cloneItem(f),
            id: `${generateId('ref')}_ref`
        }));

        const copy = createRoomEntry({
            name: `${source.name} (עותק)`,
            kind: source.kind,
            room: { ...source.room },
            houseX: pos.x,
            houseY: pos.y,
            groups,
            furniture,
            referenceFurniture,
            backgroundImage: source.backgroundImage,
            backgroundImageDataUrl: source.backgroundImageDataUrl
        }, this.state.rooms.length + 1);

        this.pushHistory(null, `שכפול חדר "${source.name}"`);
        this.state.rooms.push(copy);
        this.state.activeRoomId = copy.id;
        this.state.selectedIds = [];
        this.state.selectedGroupId = null;
        this._emit('room-add');
        return { ok: true, room: copy };
    }

    deleteRoom(id) {
        if (this.state.rooms.length <= 1) {
            return { ok: false, error: 'לא ניתן למחוק את החדר היחיד בפרויקט' };
        }
        const idx = this.state.rooms.findIndex(r => r.id === id);
        if (idx === -1) return { ok: false, error: 'החדר לא נמצא' };

        const target = this.state.rooms[idx];
        this.pushHistory(null, `מחיקת חדר "${target.name}"`);
        this.state.rooms.splice(idx, 1);
        if (this.state.activeRoomId === id) {
            const nextIdx = Math.max(0, Math.min(idx, this.state.rooms.length - 1));
            this.state.activeRoomId = this.state.rooms[nextIdx].id;
            this.state.selectedIds = [];
            this.state.selectedGroupId = null;
        }
        this._emit('room-delete');
        return { ok: true, room: target };
    }

    moveRoomTransient(id, houseX, houseY) {
        const idx = this.state.rooms.findIndex(r => r.id === id);
        if (idx === -1) return;
        this.state.rooms[idx] = {
            ...this.state.rooms[idx],
            houseX: round1(houseX),
            houseY: round1(houseY)
        };
        this._emit('house-drag');
    }

    commitRoomMove(id, beforeSnapshot) {
        if (!beforeSnapshot || !Array.isArray(beforeSnapshot.rooms)) return { ok: false };
        const before = beforeSnapshot.rooms.find(r => r.id === id);
        const after = this.getRoomById(id);
        if (!before || !after) return { ok: false };
        const changed = before.houseX !== after.houseX || before.houseY !== after.houseY;
        if (changed) {
            this.pushHistory(beforeSnapshot, `הזזת חדר "${after.name}"`);
            this._emit('commit');
            return { ok: true, moved: true };
        }
        return { ok: true, moved: false };
    }

    resizeRoomTransient(id, {
        houseX,
        houseY,
        width,
        height,
        furnitureShiftX = 0,
        furnitureShiftY = 0,
        baseFurniture = null,
        baseReferenceFurniture = null
    }) {
        const idx = this.state.rooms.findIndex(r => r.id === id);
        if (idx === -1) return;
        const current = this.state.rooms[idx];
        const nextRoom = {
            width: round1(clamp(width, ROOM_LIMITS.min, ROOM_LIMITS.max)),
            height: round1(clamp(height, ROOM_LIMITS.min, ROOM_LIMITS.max))
        };
        const shiftX = round1(Number(furnitureShiftX) || 0);
        const shiftY = round1(Number(furnitureShiftY) || 0);
        const srcFurniture = Array.isArray(baseFurniture) ? baseFurniture : current.furniture;
        const srcRef = Array.isArray(baseReferenceFurniture) ? baseReferenceFurniture : current.referenceFurniture;

        const shiftedFurniture = srcFurniture.map((f) => {
            const moved = { ...cloneItem(f), x: round1(f.x + shiftX), y: round1(f.y + shiftY) };
            const clamped = clampFurnitureToRoom(moved, nextRoom);
            return { ...moved, ...clamped };
        });
        const shiftedRef = srcRef.map((f) => ({
            ...cloneItem(f),
            x: round1(f.x + shiftX),
            y: round1(f.y + shiftY)
        }));

        this.state.rooms[idx] = {
            ...current,
            houseX: round1(houseX),
            houseY: round1(houseY),
            room: nextRoom,
            furniture: shiftedFurniture,
            referenceFurniture: shiftedRef
        };
        this._emit('house-drag');
    }

    commitRoomTransform(id, beforeSnapshot, label = 'שינוי מידות חדר') {
        if (!beforeSnapshot || !Array.isArray(beforeSnapshot.rooms)) return { ok: false };
        const before = beforeSnapshot.rooms.find(r => r.id === id);
        const after = this.getRoomById(id);
        if (!before || !after) return { ok: false };
        const changed = before.houseX !== after.houseX ||
            before.houseY !== after.houseY ||
            before.room.width !== after.room.width ||
            before.room.height !== after.room.height;
        if (changed) {
            this.pushHistory(beforeSnapshot, `${label} "${after.name}"`);
            this._emit('commit');
            return { ok: true, changed: true };
        }
        return { ok: true, changed: false };
    }

    rotateRoom(id, deltaDeg = 90) {
        const idx = this.state.rooms.findIndex(r => r.id === id);
        if (idx === -1) return { ok: false, error: 'החדר לא נמצא' };
        const current = this.state.rooms[idx];
        const steps = (normalizeRotation(deltaDeg) / 90) % 4;
        if (steps === 0) return { ok: true, room: current };

        const oldW = current.room.width;
        const oldH = current.room.height;
        const swapped = steps === 1 || steps === 3;
        const newW = swapped ? oldH : oldW;
        const newH = swapped ? oldW : oldH;
        const nextRoom = { width: newW, height: newH };
        const cx = current.houseX + oldW / 2;
        const cy = current.houseY + oldH / 2;
        const nextHouseX = round1(cx - newW / 2);
        const nextHouseY = round1(cy - newH / 2);

        const transformItem = (item) => {
            const effOld = getEffectiveSize(item);
            let vx = (item.x + effOld.width / 2) - oldW / 2;
            let vy = (item.y + effOld.height / 2) - oldH / 2;
            for (let s = 0; s < steps; s++) {
                const nx = -vy;
                const ny = vx;
                vx = nx;
                vy = ny;
            }
            const nextRot = normalizeRotation((item.rotation || 0) + steps * 90);
            const effNew = getEffectiveSize({ width: item.width, height: item.height, rotation: nextRot });
            const moved = {
                ...cloneItem(item),
                rotation: nextRot,
                x: round1(newW / 2 + vx - effNew.width / 2),
                y: round1(newH / 2 + vy - effNew.height / 2)
            };
            const clamped = clampFurnitureToRoom(moved, nextRoom);
            return { ...moved, ...clamped };
        };

        this.pushHistory(null, `סיבוב "${current.name}"`);
        this.state.rooms[idx] = {
            ...current,
            houseX: nextHouseX,
            houseY: nextHouseY,
            room: nextRoom,
            furniture: current.furniture.map(transformItem),
            referenceFurniture: current.referenceFurniture.map(transformItem)
        };
        this._emit('room-meta');
        return { ok: true, room: this.state.rooms[idx] };
    }

    // --- Freeform House Elements (Walls & Open Passages) ---

    getHouseElementById(id) {
        return (this.state.houseElements || []).find(el => el.id === id) || null;
    }

    addHouseElement({ kind = 'wall', x1, y1, x2, y2, thickness } = {}) {
        const nx1 = Number(x1);
        const ny1 = Number(y1);
        const nx2 = Number(x2);
        const ny2 = Number(y2);
        if (!Number.isFinite(nx1) || !Number.isFinite(ny1) || !Number.isFinite(nx2) || !Number.isFinite(ny2)) {
            return { ok: false, error: 'קואורדינטות לא תקינות' };
        }
        const len = Math.hypot(nx2 - nx1, ny2 - ny1);
        if (len < HOUSE_ELEMENT_LIMITS.minLength) {
            return { ok: false, error: `האורך המינימלי הוא ${ltrIsolate(HOUSE_ELEMENT_LIMITS.minLength)} ס"מ` };
        }
        const el = createHouseElement({ kind, x1: nx1, y1: ny1, x2: nx2, y2: ny2, thickness });
        this.pushHistory(null, el.kind === 'opening' ? 'הוספת מעבר פתוח' : 'הוספת קיר חופשי');
        if (!Array.isArray(this.state.houseElements)) this.state.houseElements = [];
        this.state.houseElements.push(el);
        this._emit('house-element');
        return { ok: true, element: el };
    }

    updateHouseElementTransient(id, { x1, y1, x2, y2 }) {
        const list = this.state.houseElements || [];
        const idx = list.findIndex(el => el.id === id);
        if (idx === -1) return;
        const curr = list[idx];
        const nx1 = x1 !== undefined ? round1(Number(x1)) : curr.x1;
        const ny1 = y1 !== undefined ? round1(Number(y1)) : curr.y1;
        const nx2 = x2 !== undefined ? round1(Number(x2)) : curr.x2;
        const ny2 = y2 !== undefined ? round1(Number(y2)) : curr.y2;
        if (Math.hypot(nx2 - nx1, ny2 - ny1) < HOUSE_ELEMENT_LIMITS.minLength) return;
        list[idx] = { ...curr, x1: nx1, y1: ny1, x2: nx2, y2: ny2 };
        this._emit('house-drag');
    }

    commitHouseElementTransform(id, beforeSnapshot, label = 'עריכת קיר/מעבר') {
        if (!beforeSnapshot || !Array.isArray(beforeSnapshot.houseElements)) return { ok: false };
        const before = beforeSnapshot.houseElements.find(el => el.id === id);
        const after = this.getHouseElementById(id);
        if (!before || !after) return { ok: false };
        const changed = before.x1 !== after.x1 || before.y1 !== after.y1 ||
            before.x2 !== after.x2 || before.y2 !== after.y2;
        if (changed) {
            this.pushHistory(beforeSnapshot, label);
            this._emit('commit');
            return { ok: true, changed: true };
        }
        return { ok: true, changed: false };
    }

    deleteHouseElement(id) {
        const list = this.state.houseElements || [];
        const idx = list.findIndex(el => el.id === id);
        if (idx === -1) return { ok: false };
        const target = list[idx];
        this.pushHistory(null, target.kind === 'opening' ? 'מחיקת מעבר פתוח' : 'מחיקת קיר חופשי');
        list.splice(idx, 1);
        this._emit('house-element');
        return { ok: true, element: target };
    }

    // --- Selection & Groups Lookup ---

    getSelected() {
        if (this.state.selectedGroupId || this.state.selectedIds.length !== 1) return null;
        return this.getById(this.state.selectedIds[0]);
    }

    getSelectedItems() {
        if (this.state.selectedIds.length === 0) return [];
        const idSet = new Set(this.state.selectedIds);
        return this.state.furniture.filter(f => idSet.has(f.id));
    }

    getSelectedGroup() {
        if (!this.state.selectedGroupId) return null;
        return this.getGroupById(this.state.selectedGroupId);
    }

    getById(id) {
        return this.state.furniture.find(f => f.id === id) || null;
    }

    getGroupById(groupId) {
        return this.state.groups.find(g => g.id === groupId) || null;
    }

    getGroupMembers(groupId) {
        if (!groupId) return [];
        return this.state.furniture.filter(f => f.groupId === groupId);
    }

    isItemEffectivelyLocked(item) {
        if (!item) return false;
        if (item.isFixed) return true;
        if (item.groupId) {
            const grp = this.getGroupById(item.groupId);
            if (grp?.isLocked) return true;
        }
        return false;
    }

    select(id) {
        const nextIds = id && this.state.furniture.some(f => f.id === id) ? [id] : [];
        const same = this.state.selectedGroupId === null &&
            this.state.selectedIds.length === nextIds.length &&
            this.state.selectedIds.every((val, idx) => val === nextIds[idx]);
        if (same) return;
        this.state.selectedGroupId = null;
        this.state.selectedIds = nextIds;
        this._emit('select');
    }

    selectMultiple(ids) {
        const validSet = new Set(this.state.furniture.map(f => f.id));
        const unique = [];
        for (const id of ids || []) {
            if (validSet.has(id) && !unique.includes(id)) unique.push(id);
        }
        this.state.selectedGroupId = null;
        this.state.selectedIds = unique;
        this._emit('select');
    }

    toggleSelectItem(id) {
        if (!this.state.furniture.some(f => f.id === id)) return;
        const curr = new Set(this.state.selectedIds);
        if (curr.has(id)) curr.delete(id);
        else curr.add(id);
        this.state.selectedGroupId = null;
        this.state.selectedIds = Array.from(curr);
        this._emit('select');
    }

    selectGroup(groupId) {
        const grp = this.getGroupById(groupId);
        if (!grp) return;
        const memberIds = this.getGroupMembers(groupId).map(m => m.id);
        if (memberIds.length === 0) return;
        this.state.selectedGroupId = groupId;
        this.state.selectedIds = memberIds;
        this._emit('select');
    }

    selectAll() {
        const allIds = this.state.furniture.map(f => f.id);
        if (allIds.length === 0) return;
        this.state.selectedGroupId = null;
        this.state.selectedIds = allIds;
        this._emit('select');
    }

    // --- Settings & Room Dimensions ---

    updateSettings(partial) {
        this.state.settings = { ...this.state.settings, ...partial };
        this._emit('settings');
    }

    setRoomSize(width, height, { clearReference = false } = {}) {
        const wCheck = validateDimension(width, ROOM_LIMITS, 'רוחב החדר');
        if (!wCheck.ok) return wCheck;
        const hCheck = validateDimension(height, ROOM_LIMITS, 'אורך החדר');
        if (!hCheck.ok) return hCheck;

        const nextRoom = { width: wCheck.value, height: hCheck.value };

        const tooLarge = this.state.furniture.find(
            f => !fitsInRoom(f.width, f.height, f.rotation, nextRoom)
        );
        if (tooLarge) {
            const eff = getEffectiveSize(tooLarge);
            return {
                ok: false,
                error: `הרהיט "${tooLarge.name}" (${ltrIsolate(`${eff.width}×${eff.height}`)} ס"מ) גדול מדי עבור החדר החדש (${ltrIsolate(`${nextRoom.width}×${nextRoom.height}`)} ס"מ)`
            };
        }

        this.pushHistory(null, 'שינוי מידות חדר');
        this.state.room = nextRoom;
        this.state.furniture = this.state.furniture.map(f => ({
            ...f,
            ...clampFurnitureToRoom(f, nextRoom)
        }));

        if (clearReference) {
            this.state.referenceFurniture = [];
            this.state.backgroundImage = null;
            this.state.backgroundImageDataUrl = null;
        }

        this._emit('room');
        return { ok: true, room: { ...nextRoom } };
    }

    // --- Furniture CRUD ---

    addFurniture(props) {
        const wCheck = validateDimension(props.width, FURNITURE_LIMITS, 'רוחב הרהיט');
        if (!wCheck.ok) return wCheck;
        const hCheck = validateDimension(props.height, FURNITURE_LIMITS, 'עומק הרהיט');
        if (!hCheck.ok) return hCheck;

        const rotation = normalizeRotation(Number(props.rotation) || 0);
        if (!fitsInRoom(wCheck.value, hCheck.value, rotation, this.state.room)) {
            return {
                ok: false,
                error: `הרהיט (${ltrIsolate(`${wCheck.value}×${hCheck.value}`)} ס"מ) גדול מדי עבור החדר (${ltrIsolate(`${this.state.room.width}×${this.state.room.height}`)} ס"מ)`
            };
        }

        const item = createFurnitureItem({
            ...props,
            width: wCheck.value,
            height: hCheck.value,
            rotation,
            x: props.x ?? 20,
            y: props.y ?? 20
        }, this._colorSeed++);

        const clamped = clampFurnitureToRoom(item, this.state.room);
        item.x = clamped.x;
        item.y = clamped.y;

        this.pushHistory(null, `הוספת "${item.name}"`);
        this.state.furniture.push(item);
        this.state.selectedGroupId = null;
        this.state.selectedIds = [item.id];
        this._emit('add');
        return { ok: true, item };
    }

    addFurnitureBulk(items) {
        if (!Array.isArray(items) || items.length === 0) {
            return { ok: false, error: 'אין רהיטים תקינים לייבוא' };
        }

        const prepared = [];
        for (let i = 0; i < items.length; i++) {
            const raw = items[i];
            const wCheck = validateDimension(raw.width, FURNITURE_LIMITS, 'רוחב הרהיט');
            const hCheck = validateDimension(raw.height, FURNITURE_LIMITS, 'עומק הרהיט');
            if (!wCheck.ok || !hCheck.ok) continue;

            const rotation = normalizeRotation(Number(raw.rotation) || 0);
            if (!fitsInRoom(wCheck.value, hCheck.value, rotation, this.state.room)) continue;

            const item = createFurnitureItem({
                ...raw,
                width: wCheck.value,
                height: hCheck.value,
                rotation
            }, this._colorSeed + prepared.length);

            const clamped = clampFurnitureToRoom(item, this.state.room);
            item.x = clamped.x;
            item.y = clamped.y;
            prepared.push(item);
        }

        if (prepared.length === 0) {
            return { ok: false, error: 'אף רהיט לא התאים למידות החדר' };
        }

        this.pushHistory(null, 'ייבוא רהיטים');
        this._colorSeed += prepared.length;
        this.state.furniture.push(...prepared);
        this.state.selectedGroupId = null;
        this.state.selectedIds = [prepared[prepared.length - 1].id];
        this._emit('bulk-add');
        return { ok: true, count: prepared.length, items: prepared };
    }

    updateFurniture(id, updates) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return { ok: false, error: 'הרהיט לא נמצא' };

        const current = this.state.furniture[index];
        const nextWidth = updates.width !== undefined ? updates.width : current.width;
        const nextHeight = updates.height !== undefined ? updates.height : current.height;

        const wCheck = validateDimension(nextWidth, FURNITURE_LIMITS, 'רוחב הרהיט');
        if (!wCheck.ok) return wCheck;
        const hCheck = validateDimension(nextHeight, FURNITURE_LIMITS, 'עומק הרהיט');
        if (!hCheck.ok) return hCheck;

        const nextRotation = updates.rotation !== undefined
            ? normalizeRotation(updates.rotation)
            : current.rotation;

        if (!fitsInRoom(wCheck.value, hCheck.value, nextRotation, this.state.room)) {
            const eff = getEffectiveSize({ width: wCheck.value, height: hCheck.value, rotation: nextRotation });
            return {
                ok: false,
                error: `המידות החדשות (${ltrIsolate(`${eff.width}×${eff.height}`)} ס"מ) גדולות מדי עבור החדר (${ltrIsolate(`${this.state.room.width}×${this.state.room.height}`)} ס"מ)`
            };
        }

        const nextCutoutRaw = updates.cutout !== undefined ? updates.cutout : current.cutout;
        const nextCutout = normalizeCutout(nextCutoutRaw, wCheck.value, hCheck.value);

        const nextItem = {
            ...current,
            name: updates.name !== undefined ? (String(updates.name).trim() || DEFAULT_FURNITURE_NAME) : current.name,
            width: wCheck.value,
            height: hCheck.value,
            x: updates.x !== undefined && Number.isFinite(Number(updates.x)) ? round1(Number(updates.x)) : current.x,
            y: updates.y !== undefined && Number.isFinite(Number(updates.y)) ? round1(Number(updates.y)) : current.y,
            rotation: nextRotation,
            isFixed: updates.isFixed !== undefined ? Boolean(updates.isFixed) : current.isFixed,
            color: updates.color && isValidHexColor(updates.color) ? updates.color.trim().toUpperCase() : current.color,
            category: updates.category !== undefined ? updates.category : current.category,
            shape: updates.shape !== undefined ? updates.shape : current.shape,
            cutout: nextCutout
        };

        const clamped = clampFurnitureToRoom(nextItem, this.state.room);
        nextItem.x = clamped.x;
        nextItem.y = clamped.y;

        this.pushHistory(null, `עריכת "${current.name}"`);
        this.state.furniture[index] = nextItem;
        if (nextItem.groupId && updates.isFixed !== undefined) {
            this._syncGroupLockFromMembers(nextItem.groupId);
        }
        this._emit('update');
        return { ok: true, item: nextItem };
    }

    deleteFurniture(id) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return { ok: false };

        const target = this.state.furniture[index];
        this.pushHistory(null, `מחיקת "${target.name}"`);
        const [removed] = this.state.furniture.splice(index, 1);
        this._pruneEmptyGroups();
        this._sanitizeSelection();
        this._emit('delete');
        return { ok: true, item: removed };
    }

    deleteItems(ids) {
        const idSet = new Set(ids || []);
        const targets = this.state.furniture.filter(f => idSet.has(f.id));
        if (targets.length === 0) return { ok: false };
        if (targets.length === 1) return this.deleteFurniture(targets[0].id);

        this.pushHistory(null, `מחיקת ${targets.length} פריטים`);
        this.state.furniture = this.state.furniture.filter(f => !idSet.has(f.id));
        this._pruneEmptyGroups();
        this._sanitizeSelection();
        this._emit('delete');
        return { ok: true, count: targets.length };
    }

    clearAllFurniture() {
        if (this.state.furniture.length === 0) return { ok: false };
        this.pushHistory(null, 'ניקוי החדר');
        const count = this.state.furniture.length;
        this.state.furniture = [];
        this.state.groups = [];
        this.state.selectedIds = [];
        this.state.selectedGroupId = null;
        this._emit('clear-all');
        return { ok: true, count };
    }

    duplicateFurniture(id) {
        const source = this.getById(id);
        if (!source) return { ok: false, error: 'לא נבחר רהיט לשכפול' };

        this.pushHistory(null, `שכפול "${source.name}"`);
        const copy = createFurnitureItem({
            ...source,
            id: undefined,
            name: `${source.name} (עותק)`,
            x: source.x + 15,
            y: source.y + 15,
            isFixed: false,
            groupId: null,
            cutout: source.cutout ? { ...source.cutout } : null
        });
        const clamped = clampFurnitureToRoom(copy, this.state.room);
        copy.x = clamped.x;
        copy.y = clamped.y;

        this.state.furniture.push(copy);
        this.state.selectedGroupId = null;
        this.state.selectedIds = [copy.id];
        this._emit('duplicate');
        return { ok: true, item: copy };
    }

    toggleLock(id) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return { ok: false };

        const item = this.state.furniture[index];
        const nextFixed = !item.isFixed;
        this.pushHistory(null, nextFixed ? `נעילת "${item.name}"` : `ביטול נעילת "${item.name}"`);
        this.state.furniture[index] = { ...item, isFixed: nextFixed };
        if (item.groupId) {
            this._syncGroupLockFromMembers(item.groupId);
        }
        this._emit('lock');
        return { ok: true, isFixed: nextFixed };
    }

    setMultipleLock(ids, locked) {
        const idSet = new Set(ids || []);
        const targets = this.state.furniture.filter(f => idSet.has(f.id));
        if (targets.length === 0) return { ok: false };

        const nextFixed = Boolean(locked);
        this.pushHistory(null, nextFixed ? `נעילת ${targets.length} פריטים` : `ביטול נעילת ${targets.length} פריטים`);
        const touchedGroups = new Set();
        this.state.furniture = this.state.furniture.map((f) => {
            if (!idSet.has(f.id)) return f;
            if (f.groupId) touchedGroups.add(f.groupId);
            return { ...f, isFixed: nextFixed };
        });
        for (const gid of touchedGroups) {
            this._syncGroupLockFromMembers(gid);
        }
        this._emit('lock');
        return { ok: true, isFixed: nextFixed, count: targets.length };
    }

    rotateFurniture(id, deltaDeg = 90) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return { ok: false };

        const current = this.state.furniture[index];
        if (current.isFixed) {
            return { ok: false, error: 'לא ניתן לסובב רהיט נעול' };
        }

        const rotated = rotateFurnitureInRoom(current, this.state.room, deltaDeg);
        if (!rotated.ok) {
            return { ok: false, error: 'לא ניתן לסובב — הרהיט יחרוג מגבולות החדר' };
        }

        this.pushHistory(null, `סיבוב "${current.name}"`);
        this.state.furniture[index] = {
            ...current,
            rotation: rotated.rotation,
            x: rotated.x,
            y: rotated.y
        };
        this._emit('rotate');
        return { ok: true, item: this.state.furniture[index] };
    }

    // --- Transient Transforms & Commits ---

    moveFurnitureTransient(id, x, y, { allowFixed = false } = {}) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return;
        const current = this.state.furniture[index];
        if (current.isFixed && !allowFixed) return;

        const clamped = clampFurnitureToRoom({ ...current, x, y }, this.state.room);
        this.state.furniture[index] = { ...current, x: clamped.x, y: clamped.y };
        this._emit('drag');
    }

    moveItemsTransient(ids, dx, dy, startPosMap, { allowFixed = false } = {}) {
        const idSet = new Set(ids || []);
        const items = this.state.furniture.filter(f => idSet.has(f.id));
        if (items.length === 0) return;
        if (!allowFixed && items.some(it => this.isItemEffectivelyLocked(it))) return;

        const baseItems = items.map((it) => {
            const sp = startPosMap?.get(it.id);
            return sp ? { ...it, x: sp.x, y: sp.y } : it;
        });
        const clamped = clampGroupDelta(baseItems, dx, dy, this.state.room);
        const baseMap = new Map(baseItems.map(it => [it.id, it]));

        this.state.furniture = this.state.furniture.map((f) => {
            const base = baseMap.get(f.id);
            if (!base) return f;
            return {
                ...f,
                x: round1(base.x + clamped.dx),
                y: round1(base.y + clamped.dy)
            };
        });
        this._emit('drag');
    }

    resizeFurnitureTransient(id, { x, y, width, height, cutout }) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return;
        const current = this.state.furniture[index];
        if (current.isFixed) return;

        const nextW = round1(Math.max(FURNITURE_LIMITS.min, Math.min(FURNITURE_LIMITS.max, width)));
        const nextH = round1(Math.max(FURNITURE_LIMITS.min, Math.min(FURNITURE_LIMITS.max, height)));
        if (!fitsInRoom(nextW, nextH, current.rotation, this.state.room)) return;

        const rawCutout = cutout !== undefined ? cutout : current.cutout;
        const nextCutout = normalizeCutout(rawCutout, nextW, nextH);
        const clamped = clampFurnitureToRoom({ ...current, x, y, width: nextW, height: nextH }, this.state.room);
        this.state.furniture[index] = {
            ...current,
            x: clamped.x,
            y: clamped.y,
            width: nextW,
            height: nextH,
            cutout: nextCutout
        };
        this._emit('resize');
    }

    resizeCutoutTransient(id, cutout) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return;
        const current = this.state.furniture[index];
        if (current.isFixed) return;

        const nextCutout = normalizeCutout(cutout, current.width, current.height);
        this.state.furniture[index] = { ...current, cutout: nextCutout };
        this._emit('resize');
    }

    commitFurnitureMove(id, beforeSnapshot) {
        return this.commitFurnitureTransform(id, beforeSnapshot, 'הזזת רהיט');
    }

    commitFurnitureTransform(id, beforeSnapshot, label = 'שינוי מיקום') {
        if (!beforeSnapshot) return { ok: false };
        const beforeItem = beforeSnapshot.furniture.find(f => f.id === id);
        const afterItem = this.getById(id);
        if (!beforeItem || !afterItem) return { ok: false };

        const changed = beforeItem.x !== afterItem.x ||
            beforeItem.y !== afterItem.y ||
            beforeItem.width !== afterItem.width ||
            beforeItem.height !== afterItem.height ||
            beforeItem.rotation !== afterItem.rotation ||
            !cutoutsEqual(beforeItem.cutout, afterItem.cutout);

        if (changed) {
            this.pushHistory(beforeSnapshot, label || `עדכון "${afterItem.name}"`);
            this._emit('commit');
            return { ok: true, moved: true, changed: true };
        }
        return { ok: true, moved: false, changed: false };
    }

    commitItemsTransform(ids, beforeSnapshot, label = 'הזזת קבוצה') {
        if (!beforeSnapshot) return { ok: false };
        const idSet = new Set(ids || []);
        const changed = this.state.furniture.some((afterItem) => {
            if (!idSet.has(afterItem.id)) return false;
            const beforeItem = beforeSnapshot.furniture.find(f => f.id === afterItem.id);
            if (!beforeItem) return false;
            return beforeItem.x !== afterItem.x ||
                beforeItem.y !== afterItem.y ||
                beforeItem.width !== afterItem.width ||
                beforeItem.height !== afterItem.height ||
                beforeItem.rotation !== afterItem.rotation ||
                !cutoutsEqual(beforeItem.cutout, afterItem.cutout);
        });

        if (changed) {
            this.pushHistory(beforeSnapshot, label);
            this._emit('commit');
            return { ok: true, moved: true, changed: true };
        }
        return { ok: true, moved: false, changed: false };
    }

    nudgeFurniture(id, dx, dy) {
        return this.nudgeItems([id], dx, dy);
    }

    nudgeItems(ids, dx, dy) {
        const idSet = new Set(ids || []);
        const targets = this.state.furniture.filter(f => idSet.has(f.id));
        if (targets.length === 0) return { ok: false };
        if (targets.some(it => this.isItemEffectivelyLocked(it))) {
            return {
                ok: false,
                error: targets.length === 1 ? 'לא ניתן להזיז רהיט נעול' : 'לא ניתן להזיז — חלק מהפריטים נעולים'
            };
        }

        const clamped = clampGroupDelta(targets, dx, dy, this.state.room);
        if (clamped.dx === 0 && clamped.dy === 0) {
            return { ok: true, moved: false };
        }

        const key = Array.from(idSet).sort().join('|');
        const now = Date.now();
        const shouldCoalesce = this._lastNudgeKey === key && (now - this._lastNudgeAt) < NUDGE_COALESCE_MS && this.undoStack.length > 0;
        if (!shouldCoalesce) {
            const label = targets.length === 1 ? `הזזת "${targets[0].name}"` : `הזזת ${targets.length} פריטים`;
            this.pushHistory(null, label);
        }
        this._lastNudgeKey = key;
        this._lastNudgeAt = now;

        this.state.furniture = this.state.furniture.map((f) => {
            if (!idSet.has(f.id)) return f;
            return {
                ...f,
                x: round1(f.x + clamped.dx),
                y: round1(f.y + clamped.dy)
            };
        });
        this._emit('nudge');
        return { ok: true, moved: true };
    }

    // --- Layer Groups ---

    createGroup(itemIds, name = '') {
        const validSet = new Set(this.state.furniture.map(f => f.id));
        const uniqueIds = [];
        for (const id of itemIds || []) {
            if (validSet.has(id) && !uniqueIds.includes(id)) uniqueIds.push(id);
        }
        if (uniqueIds.length === 0) {
            return { ok: false, error: 'בחר לפחות פריט אחד ליצירת קבוצה' };
        }

        const members = this.state.furniture.filter(f => uniqueIds.includes(f.id));
        const allLocked = members.every(m => m.isFixed);
        const group = createGroupItem({
            name: name || `קבוצה ${this.state.groups.length + 1}`,
            isLocked: allLocked
        }, this.state.groups.length + 1);

        let highestIdx = -1;
        this.state.furniture.forEach((f, i) => {
            if (uniqueIds.includes(f.id) && i > highestIdx) highestIdx = i;
        });

        this.pushHistory(null, `יצירת קבוצה "${group.name}"`);
        this.state.groups.push(group);
        const idSet = new Set(uniqueIds);
        this.state.furniture = this.state.furniture.map(f =>
            idSet.has(f.id) ? { ...f, groupId: group.id } : f
        );
        this._makeGroupContiguous(group.id, highestIdx);
        this._pruneEmptyGroups();
        this.state.selectedGroupId = group.id;
        this.state.selectedIds = this.getGroupMembers(group.id).map(m => m.id);
        this._emit('group');
        return { ok: true, group };
    }

    ungroup(groupId) {
        const grp = this.getGroupById(groupId);
        if (!grp) return { ok: false };
        const memberIds = this.getGroupMembers(groupId).map(m => m.id);

        this.pushHistory(null, `פירוק קבוצה "${grp.name}"`);
        this.state.furniture = this.state.furniture.map(f =>
            f.groupId === groupId ? { ...f, groupId: null } : f
        );
        this.state.groups = this.state.groups.filter(g => g.id !== groupId);
        this.state.selectedGroupId = null;
        this.state.selectedIds = memberIds;
        this._emit('group');
        return { ok: true, memberIds };
    }

    renameGroup(groupId, name) {
        const idx = this.state.groups.findIndex(g => g.id === groupId);
        if (idx === -1) return { ok: false };
        const clean = String(name || '').trim();
        if (!clean) return { ok: false, error: 'שם הקבוצה לא יכול להיות ריק' };
        if (this.state.groups[idx].name === clean) return { ok: true, group: this.state.groups[idx] };

        this.pushHistory(null, `שינוי שם קבוצה "${this.state.groups[idx].name}"`);
        this.state.groups[idx] = { ...this.state.groups[idx], name: clean };
        this._emit('group');
        return { ok: true, group: this.state.groups[idx] };
    }

    toggleGroupCollapsed(groupId) {
        const idx = this.state.groups.findIndex(g => g.id === groupId);
        if (idx === -1) return { ok: false };
        const nextCollapsed = !this.state.groups[idx].collapsed;
        this.state.groups[idx] = { ...this.state.groups[idx], collapsed: nextCollapsed };
        this._emit('group-ui');
        return { ok: true, collapsed: nextCollapsed };
    }

    addItemToGroup(itemId, groupId) {
        const grp = this.getGroupById(groupId);
        const idx = this.state.furniture.findIndex(f => f.id === itemId);
        if (!grp || idx === -1) return { ok: false };
        if (this.state.furniture[idx].groupId === groupId) return { ok: true };

        this.pushHistory(null, `הוספה לקבוצה "${grp.name}"`);
        const nextFixed = grp.isLocked ? true : this.state.furniture[idx].isFixed;
        this.state.furniture[idx] = { ...this.state.furniture[idx], groupId, isFixed: nextFixed };
        this._makeGroupContiguous(groupId);
        this._pruneEmptyGroups();
        if (this.state.selectedGroupId === groupId) {
            this.state.selectedIds = this.getGroupMembers(groupId).map(m => m.id);
        }
        this._emit('group');
        return { ok: true };
    }

    removeItemFromGroup(itemId) {
        const idx = this.state.furniture.findIndex(f => f.id === itemId);
        if (idx === -1 || !this.state.furniture[idx].groupId) return { ok: false };
        const oldGroupId = this.state.furniture[idx].groupId;
        const grp = this.getGroupById(oldGroupId);

        this.pushHistory(null, grp ? `הוצאה מקבוצה "${grp.name}"` : 'הוצאה מקבוצה');
        this.state.furniture[idx] = { ...this.state.furniture[idx], groupId: null };
        this._pruneEmptyGroups();
        this._syncGroupLockFromMembers(oldGroupId);
        if (this.state.selectedGroupId === oldGroupId) {
            this._sanitizeSelection();
        }
        this._emit('group');
        return { ok: true };
    }

    setGroupLock(groupId, locked) {
        const gIdx = this.state.groups.findIndex(g => g.id === groupId);
        if (gIdx === -1) return { ok: false };
        const nextLocked = Boolean(locked);
        const grp = this.state.groups[gIdx];

        this.pushHistory(null, nextLocked ? `נעילת קבוצה "${grp.name}"` : `ביטול נעילת קבוצה "${grp.name}"`);
        this.state.groups[gIdx] = { ...grp, isLocked: nextLocked };
        this.state.furniture = this.state.furniture.map(f =>
            f.groupId === groupId ? { ...f, isFixed: nextLocked } : f
        );
        this._emit('lock');
        return { ok: true, isLocked: nextLocked };
    }

    toggleGroupLock(groupId) {
        const grp = this.getGroupById(groupId);
        if (!grp) return { ok: false };
        const members = this.getGroupMembers(groupId);
        const currentlyLocked = grp.isLocked || (members.length > 0 && members.every(m => m.isFixed));
        return this.setGroupLock(groupId, !currentlyLocked);
    }

    rotateGroup(groupId, deltaDeg = 90) {
        const grp = this.getGroupById(groupId);
        if (!grp) return { ok: false };
        const members = this.getGroupMembers(groupId);
        if (members.length === 0) return { ok: false };
        if (grp.isLocked || members.some(m => m.isFixed)) {
            return { ok: false, error: 'לא ניתן לסובב קבוצה נעולה' };
        }

        const rotated = rotateGroupInRoom(members, this.state.room, deltaDeg);
        if (!rotated.ok) {
            return { ok: false, error: 'לא ניתן לסובב — הקבוצה תחרוג מגבולות החדר' };
        }

        const updateMap = new Map(rotated.updates.map(u => [u.id, u]));
        this.pushHistory(null, `סיבוב קבוצה "${grp.name}"`);
        this.state.furniture = this.state.furniture.map((f) => {
            const u = updateMap.get(f.id);
            return u ? { ...f, x: u.x, y: u.y, rotation: u.rotation } : f;
        });
        this._emit('rotate');
        return { ok: true };
    }

    duplicateGroup(groupId) {
        const grp = this.getGroupById(groupId);
        if (!grp) return { ok: false };
        const members = this.getGroupMembers(groupId);
        if (members.length === 0) return { ok: false };

        const clamped = clampGroupDelta(members, 15, 15, this.state.room);
        const newGroup = createGroupItem({
            name: `${grp.name} (עותק)`,
            isLocked: false,
            collapsed: grp.collapsed
        }, this.state.groups.length + 1);

        const copies = members.map((m) => createFurnitureItem({
            ...m,
            id: undefined,
            x: round1(m.x + clamped.dx),
            y: round1(m.y + clamped.dy),
            isFixed: false,
            groupId: newGroup.id,
            cutout: m.cutout ? { ...m.cutout } : null
        }));

        this.pushHistory(null, `שכפול קבוצה "${grp.name}"`);
        this.state.groups.push(newGroup);
        this.state.furniture.push(...copies);
        this.state.selectedGroupId = newGroup.id;
        this.state.selectedIds = copies.map(c => c.id);
        this._emit('duplicate');
        return { ok: true, group: newGroup, items: copies };
    }

    deleteGroup(groupId) {
        const grp = this.getGroupById(groupId);
        if (!grp) return { ok: false };
        const memberCount = this.getGroupMembers(groupId).length;

        this.pushHistory(null, `מחיקת קבוצה "${grp.name}"`);
        this.state.furniture = this.state.furniture.filter(f => f.groupId !== groupId);
        this.state.groups = this.state.groups.filter(g => g.id !== groupId);
        this._sanitizeSelection();
        this._emit('delete');
        return { ok: true, count: memberCount };
    }

    reorderGroupZOrder(groupId, direction) {
        const members = this.state.furniture.filter(f => f.groupId === groupId);
        if (members.length === 0) return { ok: false };
        const others = this.state.furniture.filter(f => f.groupId !== groupId);

        let firstIdx = -1;
        let lastIdx = -1;
        this.state.furniture.forEach((f, i) => {
            if (f.groupId === groupId) {
                if (firstIdx === -1) firstIdx = i;
                lastIdx = i;
            }
        });

        let nextList = null;
        if (direction === 'front') {
            if (lastIdx >= this.state.furniture.length - 1) return { ok: false };
            nextList = [...others, ...members];
        } else if (direction === 'back') {
            if (firstIdx <= 0) return { ok: false };
            nextList = [...members, ...others];
        } else if (direction === 'forward') {
            if (lastIdx >= this.state.furniture.length - 1) return { ok: false };
            const afterItem = this.state.furniture[lastIdx + 1];
            let blockEnd = lastIdx + 1;
            if (afterItem.groupId) {
                while (blockEnd + 1 < this.state.furniture.length && this.state.furniture[blockEnd + 1].groupId === afterItem.groupId) {
                    blockEnd += 1;
                }
            }
            const beforeSlice = this.state.furniture.slice(0, firstIdx);
            const jumpedSlice = this.state.furniture.slice(lastIdx + 1, blockEnd + 1);
            const afterSlice = this.state.furniture.slice(blockEnd + 1);
            nextList = [...beforeSlice, ...jumpedSlice, ...members, ...afterSlice];
        } else if (direction === 'backward') {
            if (firstIdx <= 0) return { ok: false };
            const prevItem = this.state.furniture[firstIdx - 1];
            let blockStart = firstIdx - 1;
            if (prevItem.groupId) {
                while (blockStart - 1 >= 0 && this.state.furniture[blockStart - 1].groupId === prevItem.groupId) {
                    blockStart -= 1;
                }
            }
            const beforeSlice = this.state.furniture.slice(0, blockStart);
            const jumpedSlice = this.state.furniture.slice(blockStart, firstIdx);
            const afterSlice = this.state.furniture.slice(lastIdx + 1);
            nextList = [...beforeSlice, ...members, ...jumpedSlice, ...afterSlice];
        }

        if (!nextList) return { ok: false };
        this.pushHistory(null, 'שינוי סדר שכבות');
        this.state.furniture = nextList;
        this._emit('layer');
        return { ok: true };
    }

    // --- Single-Item Z-Order ---

    bringForward(id) {
        const idx = this.state.furniture.findIndex(f => f.id === id);
        if (idx === -1 || idx >= this.state.furniture.length - 1) return { ok: false };

        this.pushHistory(null, 'שינוי סדר שכבות');
        const arr = this.state.furniture;
        [arr[idx], arr[idx + 1]] = [arr[idx + 1], arr[idx]];
        this._emit('layer');
        return { ok: true };
    }

    sendBackward(id) {
        const idx = this.state.furniture.findIndex(f => f.id === id);
        if (idx <= 0) return { ok: false };

        this.pushHistory(null, 'שינוי סדר שכבות');
        const arr = this.state.furniture;
        [arr[idx], arr[idx - 1]] = [arr[idx - 1], arr[idx]];
        this._emit('layer');
        return { ok: true };
    }

    bringToFront(id) {
        const idx = this.state.furniture.findIndex(f => f.id === id);
        if (idx === -1 || idx >= this.state.furniture.length - 1) return { ok: false };

        this.pushHistory(null, 'העברה לחזית');
        const [item] = this.state.furniture.splice(idx, 1);
        this.state.furniture.push(item);
        this._emit('layer');
        return { ok: true };
    }

    sendToBack(id) {
        const idx = this.state.furniture.findIndex(f => f.id === id);
        if (idx <= 0) return { ok: false };

        this.pushHistory(null, 'שליחה לרקע');
        const [item] = this.state.furniture.splice(idx, 1);
        this.state.furniture.unshift(item);
        this._emit('layer');
        return { ok: true };
    }

    reorderByUiIndex(fromUiIdx, toUiIdx) {
        const len = this.state.furniture.length;
        if (fromUiIdx === toUiIdx || fromUiIdx < 0 || toUiIdx < 0 || fromUiIdx >= len || toUiIdx >= len) {
            return { ok: false };
        }

        const fromArr = uiIndexToArrayIndex(fromUiIdx, len);
        const toArr = uiIndexToArrayIndex(toUiIdx, len);

        this.pushHistory(null, 'שינוי סדר שכבות');
        const [moved] = this.state.furniture.splice(fromArr, 1);
        this.state.furniture.splice(toArr, 0, moved);
        this._emit('layer');
        return { ok: true };
    }

    reorderLayerByIds(draggedId, targetId, insertAbove = true) {
        if (!draggedId || !targetId || draggedId === targetId) return { ok: false };
        const fromArr = this.state.furniture.findIndex(f => f.id === draggedId);
        const targetArr = this.state.furniture.findIndex(f => f.id === targetId);
        if (fromArr === -1 || targetArr === -1) return { ok: false };

        const dragged = this.state.furniture[fromArr];
        const target = this.state.furniture[targetArr];
        if (dragged.groupId !== target.groupId) {
            const oldGroupId = dragged.groupId;
            const nextGroupId = target.groupId || null;
            this.pushHistory(null, 'שינוי סדר שכבות');
            const [rawMoved] = this.state.furniture.splice(fromArr, 1);
            const moved = cloneItem(rawMoved);
            const newTargetArr = this.state.furniture.findIndex(f => f.id === targetId);
            const insertAt = insertAbove ? newTargetArr + 1 : newTargetArr;
            moved.groupId = nextGroupId;
            if (nextGroupId) {
                const grp = this.getGroupById(nextGroupId);
                if (grp?.isLocked) moved.isFixed = true;
            }
            this.state.furniture.splice(insertAt, 0, moved);
            if (nextGroupId) this._makeGroupContiguous(nextGroupId);
            this._pruneEmptyGroups();
            if (oldGroupId) this._syncGroupLockFromMembers(oldGroupId);
            if (nextGroupId) this._syncGroupLockFromMembers(nextGroupId);
            this._emit('layer');
            return { ok: true };
        }

        this.pushHistory(null, 'שינוי סדר שכבות');
        const [moved] = this.state.furniture.splice(fromArr, 1);
        const newTargetArr = this.state.furniture.findIndex(f => f.id === targetId);
        const insertAt = insertAbove ? newTargetArr + 1 : newTargetArr;
        this.state.furniture.splice(insertAt, 0, moved);
        this._emit('layer');
        return { ok: true };
    }

    // --- Decoupled Reference Layer ---

    saveCurrentAsReference() {
        if (this.state.furniture.length === 0) {
            return { ok: false, error: 'אין רהיטים לשמירה כשכבת ייחוס' };
        }

        this.pushHistory(null, 'שמירת שכבת ייחוס');
        this.state.referenceFurniture = this.state.furniture.map(f => ({
            ...cloneItem(f),
            id: `${f.id}_ref`,
            groupId: null
        }));
        this.state.settings = { ...this.state.settings, referenceVisible: true };
        this._emit('reference');
        return { ok: true, count: this.state.referenceFurniture.length };
    }

    setBackgroundImage(img, dataUrl) {
        this.pushHistory(null, 'העלאת תמונת רקע');
        this.state.backgroundImage = img || null;
        this.state.backgroundImageDataUrl = typeof dataUrl === 'string' ? dataUrl : null;
        this.state.settings = { ...this.state.settings, referenceVisible: true };
        this._emit('reference');
        return { ok: true };
    }

    clearReferenceFurniture() {
        if (this.state.referenceFurniture.length === 0) return { ok: false };
        this.pushHistory(null, 'הסרת שכבת ייחוס');
        this.state.referenceFurniture = [];
        this._emit('reference');
        return { ok: true };
    }

    clearBackgroundImage() {
        if (!this.state.backgroundImage && !this.state.backgroundImageDataUrl) return { ok: false };
        this.pushHistory(null, 'הסרת תמונת רקע');
        this.state.backgroundImage = null;
        this.state.backgroundImageDataUrl = null;
        this._emit('reference');
        return { ok: true };
    }

    clearReference() {
        if (this.state.referenceFurniture.length === 0 && !this.state.backgroundImage && !this.state.backgroundImageDataUrl) {
            return { ok: false };
        }
        this.pushHistory(null, 'הסרת רקע ושכבת ייחוס');
        this.state.referenceFurniture = [];
        this.state.backgroundImage = null;
        this.state.backgroundImageDataUrl = null;
        this._emit('reference');
        return { ok: true };
    }

    // --- Serialization ---

    loadProjectData(data) {
        this.pushHistory(null, 'טעינת פרויקט');
        this._applyInitialData(data);
        this._emit('load');
        return { ok: true };
    }

    getSerializableState() {
        return {
            version: SCHEMA_VERSION,
            updatedAt: new Date().toISOString(),
            activeRoomId: this.state.activeRoomId,
            rooms: this.state.rooms.map((r) => ({
                id: r.id,
                name: r.name,
                kind: r.kind === 'hallway' ? 'hallway' : 'room',
                room: { width: r.room.width, height: r.room.height },
                houseX: r.houseX,
                houseY: r.houseY,
                furniture: r.furniture.map(cloneItem),
                groups: r.groups.map(cloneGroup),
                referenceFurniture: r.referenceFurniture.map(cloneItem),
                backgroundImageDataUrl: r.backgroundImageDataUrl || null
            })),
            houseElements: (this.state.houseElements || []).map(cloneHouseElement),
            settings: { ...this.state.settings }
        };
    }
}
