import {
    COLOR_PALETTE,
    DEFAULT_FURNITURE_NAME,
    DEFAULT_ROOM,
    DEFAULT_SETTINGS,
    FURNITURE_LIMITS,
    MAX_HISTORY,
    ROOM_LIMITS,
    SCHEMA_VERSION
} from './constants.js';
import {
    clampFurnitureToRoom,
    fitsInRoom,
    getEffectiveSize,
    ltrIsolate,
    normalizeRotation,
    rotateFurnitureInRoom,
    round1
} from './geometry.js';

let idCounter = 0;
const NUDGE_COALESCE_MS = 500;

function generateId() {
    if (typeof globalThis.crypto?.randomUUID === 'function') {
        return globalThis.crypto.randomUUID().slice(0, 12);
    }
    idCounter += 1;
    return `item-${Date.now().toString(36)}-${idCounter}`;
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

    return {
        id: typeof props.id === 'string' && props.id.trim() ? props.id.trim() : generateId(),
        name: (typeof props.name === 'string' ? props.name.trim() : '') || DEFAULT_FURNITURE_NAME,
        width,
        height,
        x: round1(Number.isFinite(Number(props.x)) ? Number(props.x) : 0),
        y: round1(Number.isFinite(Number(props.y)) ? Number(props.y) : 0),
        rotation,
        isFixed: Boolean(props.isFixed),
        color,
        category: typeof props.category === 'string' ? props.category : '',
        shape: typeof props.shape === 'string' ? props.shape : ''
    };
}

function cloneItem(item) {
    return { ...item };
}

function cloneSnapshot(state, label = '') {
    return {
        label,
        room: { width: state.room.width, height: state.room.height },
        furniture: state.furniture.map(cloneItem),
        referenceFurniture: state.referenceFurniture.map(cloneItem),
        backgroundImage: state.backgroundImage || null,
        backgroundImageDataUrl: state.backgroundImageDataUrl || null
    };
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
        this._lastNudgeId = null;
        this._lastNudgeAt = 0;

        this.state = {
            room: { ...DEFAULT_ROOM },
            furniture: [],
            referenceFurniture: [],
            backgroundImage: null,
            backgroundImageDataUrl: null,
            selectedId: null,
            settings: { ...DEFAULT_SETTINGS }
        };

        if (initialData) {
            this._applyInitialData(initialData);
        }
    }

    _applyInitialData(data) {
        if (data.room) {
            const w = Number(data.room.width);
            const h = Number(data.room.height);
            if (Number.isFinite(w) && w >= ROOM_LIMITS.min && w <= ROOM_LIMITS.max &&
                Number.isFinite(h) && h >= ROOM_LIMITS.min && h <= ROOM_LIMITS.max) {
                this.state.room = { width: round1(w), height: round1(h) };
            }
        }
        if (Array.isArray(data.furniture)) {
            this.state.furniture = data.furniture.map((f, i) => {
                const item = createFurnitureItem(f, i);
                const pos = clampFurnitureToRoom(item, this.state.room);
                return { ...item, ...pos };
            });
            this._colorSeed = this.state.furniture.length;
        }
        if (Array.isArray(data.referenceFurniture)) {
            this.state.referenceFurniture = data.referenceFurniture.map((f, i) => createFurnitureItem(f, i));
        }
        if (data.settings && typeof data.settings === 'object') {
            this.state.settings = { ...DEFAULT_SETTINGS, ...data.settings };
        }
        if (typeof data.backgroundImageDataUrl === 'string' && data.backgroundImageDataUrl.startsWith('data:image/')) {
            this.state.backgroundImageDataUrl = data.backgroundImageDataUrl;
        }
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
        this._lastNudgeId = null;
        this._lastNudgeAt = 0;
    }

    captureSnapshot(label = '') {
        return cloneSnapshot(this.state, label);
    }

    pushHistory(snapshot = null, label = '') {
        this._breakNudgeCoalesce();
        const entry = snapshot ? {
            label: label || snapshot.label || '',
            room: { ...snapshot.room },
            furniture: snapshot.furniture.map(cloneItem),
            referenceFurniture: snapshot.referenceFurniture.map(cloneItem),
            backgroundImage: snapshot.backgroundImage || null,
            backgroundImageDataUrl: snapshot.backgroundImageDataUrl || null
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
        this.state.room = { ...snapshot.room };
        this.state.furniture = snapshot.furniture.map(cloneItem);
        this.state.referenceFurniture = snapshot.referenceFurniture.map(cloneItem);
        this.state.backgroundImage = snapshot.backgroundImage || null;
        this.state.backgroundImageDataUrl = snapshot.backgroundImageDataUrl || null;

        if (this.state.selectedId && !this.state.furniture.some(f => f.id === this.state.selectedId)) {
            this.state.selectedId = null;
        }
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

    getSelected() {
        if (!this.state.selectedId) return null;
        return this.state.furniture.find(f => f.id === this.state.selectedId) || null;
    }

    getById(id) {
        return this.state.furniture.find(f => f.id === id) || null;
    }

    select(id) {
        const nextId = id && this.state.furniture.some(f => f.id === id) ? id : null;
        if (this.state.selectedId === nextId) return;
        this.state.selectedId = nextId;
        this._emit('select');
    }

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
        this.state.selectedId = item.id;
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
        this.state.selectedId = prepared[prepared.length - 1].id;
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
            shape: updates.shape !== undefined ? updates.shape : current.shape
        };

        const clamped = clampFurnitureToRoom(nextItem, this.state.room);
        nextItem.x = clamped.x;
        nextItem.y = clamped.y;

        this.pushHistory(null, `עריכת "${current.name}"`);
        this.state.furniture[index] = nextItem;
        this._emit('update');
        return { ok: true, item: nextItem };
    }

    deleteFurniture(id) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return { ok: false };

        const target = this.state.furniture[index];
        this.pushHistory(null, `מחיקת "${target.name}"`);
        const [removed] = this.state.furniture.splice(index, 1);
        if (this.state.selectedId === id) {
            this.state.selectedId = null;
        }
        this._emit('delete');
        return { ok: true, item: removed };
    }

    clearAllFurniture() {
        if (this.state.furniture.length === 0) return { ok: false };
        this.pushHistory(null, 'ניקוי החדר');
        const count = this.state.furniture.length;
        this.state.furniture = [];
        this.state.selectedId = null;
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
            isFixed: false
        });
        const clamped = clampFurnitureToRoom(copy, this.state.room);
        copy.x = clamped.x;
        copy.y = clamped.y;

        this.state.furniture.push(copy);
        this.state.selectedId = copy.id;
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
        this._emit('lock');
        return { ok: true, isFixed: nextFixed };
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

    moveFurnitureTransient(id, x, y) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return;
        const current = this.state.furniture[index];
        if (current.isFixed) return;

        const clamped = clampFurnitureToRoom({ ...current, x, y }, this.state.room);
        this.state.furniture[index] = { ...current, x: clamped.x, y: clamped.y };
        this._emit('drag');
    }

    resizeFurnitureTransient(id, { x, y, width, height }) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return;
        const current = this.state.furniture[index];
        if (current.isFixed) return;

        const nextW = round1(Math.max(FURNITURE_LIMITS.min, Math.min(FURNITURE_LIMITS.max, width)));
        const nextH = round1(Math.max(FURNITURE_LIMITS.min, Math.min(FURNITURE_LIMITS.max, height)));
        if (!fitsInRoom(nextW, nextH, current.rotation, this.state.room)) return;

        const clamped = clampFurnitureToRoom({ ...current, x, y, width: nextW, height: nextH }, this.state.room);
        this.state.furniture[index] = { ...current, x: clamped.x, y: clamped.y, width: nextW, height: nextH };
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
            beforeItem.height !== afterItem.height;

        if (changed) {
            this.pushHistory(beforeSnapshot, label || `עדכון "${afterItem.name}"`);
            this._emit('commit');
            return { ok: true, moved: true, changed: true };
        }
        return { ok: true, moved: false, changed: false };
    }

    nudgeFurniture(id, dx, dy) {
        const index = this.state.furniture.findIndex(f => f.id === id);
        if (index === -1) return { ok: false };
        const current = this.state.furniture[index];
        if (current.isFixed) {
            return { ok: false, error: 'לא ניתן להזיז רהיט נעול' };
        }

        const clamped = clampFurnitureToRoom(
            { ...current, x: current.x + dx, y: current.y + dy },
            this.state.room
        );
        if (clamped.x === current.x && clamped.y === current.y) {
            return { ok: true, moved: false };
        }

        const now = Date.now();
        const shouldCoalesce = this._lastNudgeId === id && (now - this._lastNudgeAt) < NUDGE_COALESCE_MS && this.undoStack.length > 0;
        if (!shouldCoalesce) {
            this.pushHistory(null, `הזזת "${current.name}"`);
        }
        this._lastNudgeId = id;
        this._lastNudgeAt = now;

        this.state.furniture[index] = { ...current, x: clamped.x, y: clamped.y };
        this._emit('nudge');
        return { ok: true, moved: true };
    }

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

    // Decoupled reference snapshot (does NOT wipe uploaded floor-plan image!)
    saveCurrentAsReference() {
        if (this.state.furniture.length === 0) {
            return { ok: false, error: 'אין רהיטים לשמירה כשכבת ייחוס' };
        }

        this.pushHistory(null, 'שמירת שכבת ייחוס');
        this.state.referenceFurniture = this.state.furniture.map(f => ({
            ...cloneItem(f),
            id: `${f.id}_ref`
        }));
        this.state.settings = { ...this.state.settings, referenceVisible: true };
        this._emit('reference');
        return { ok: true, count: this.state.referenceFurniture.length };
    }

    // Decoupled background image upload (does NOT wipe referenceFurniture!)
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

    loadProjectData(data) {
        this.pushHistory(null, 'טעינת פרויקט');
        this.state.backgroundImage = null;
        this.state.backgroundImageDataUrl = null;
        this.state.selectedId = null;
        this._applyInitialData(data);
        this._emit('load');
        return { ok: true };
    }

    getSerializableState() {
        return {
            version: SCHEMA_VERSION,
            updatedAt: new Date().toISOString(),
            room: { width: this.state.room.width, height: this.state.room.height },
            furniture: this.state.furniture.map(cloneItem),
            referenceFurniture: this.state.referenceFurniture.map(cloneItem),
            settings: { ...this.state.settings },
            backgroundImageDataUrl: this.state.backgroundImageDataUrl || null
        };
    }
}
