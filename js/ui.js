import { createIcon } from './icons.js';
import { COLOR_SWATCHES, FURNITURE_PRESETS, ROOM_PRESETS } from './constants.js';
import { formatCount, getEffectiveSize } from './geometry.js';

const MAX_TOASTS = 3;
const STARTER_PRESET_IDS = ['sofa', 'corner-sofa', 'bed-double'];
const SVG_NS = 'http://www.w3.org/2000/svg';

const CORNER_OPTIONS = [
    { id: 'top-left', label: 'שמאלית עליונה', path: 'M10 3h11v18H3V10h7z' },
    { id: 'top-right', label: 'ימנית עליונה', path: 'M3 3h11v7h7v11H3z' },
    { id: 'bottom-left', label: 'שמאלית תחתונה', path: 'M3 3h18v18H10v-7H3z' },
    { id: 'bottom-right', label: 'ימנית תחתונה', path: 'M3 3h18v11h-7v7H3z' }
];

const FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    'a[href]',
    'input:not([disabled]):not([type="hidden"]):not(.sr-only)',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
].join(',');

const openModalStack = [];
const menuKeyBound = new WeakSet();
let confirmResolver = null;

function getVisibleFocusables(root) {
    return Array.from(root.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
        el => el instanceof HTMLElement && !el.hidden && el.getClientRects().length > 0
    );
}

/**
 * Replaces every [data-icon="..."] element's content with an inline stroke SVG icon.
 */
export function hydrateStaticIcons() {
    const slots = document.querySelectorAll('[data-icon]');
    for (const el of slots) {
        const name = el.dataset.icon;
        if (!name) continue;
        const size = Number(el.dataset.iconSize) || 16;
        el.textContent = '';
        el.appendChild(createIcon(name, size));
    }
}

/**
 * Displays a stacked, click-to-dismiss toast notification (max 3 visible).
 */
export function showToast(message, type = 'info', durationMs = 2800) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    while (container.children.length >= MAX_TOASTS) {
        container.firstElementChild.remove();
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.title = 'לחץ לסגירה';
    toast.textContent = message;

    let dismissed = false;
    let timerId = null;
    const dismiss = () => {
        if (dismissed) return;
        dismissed = true;
        if (timerId !== null) clearTimeout(timerId);
        toast.classList.add('toast-exit');
        const remove = () => toast.remove();
        toast.addEventListener('transitionend', remove, { once: true });
        setTimeout(remove, 260);
    };

    toast.addEventListener('click', dismiss);
    container.appendChild(toast);
    timerId = setTimeout(dismiss, durationMs);
}

export function isAnyModalOpen() {
    return Boolean(document.querySelector('.modal-backdrop.open'));
}

/**
 * Opens a modal dialog with Tab/Shift+Tab focus trapping and focus restoration on close.
 */
export function openModal(modalEl, initialFocusEl = null) {
    if (!modalEl) return;

    const existingIdx = openModalStack.findIndex(entry => entry.modalEl === modalEl);
    if (existingIdx !== -1) {
        const target = initialFocusEl && typeof initialFocusEl.focus === 'function'
            ? initialFocusEl
            : getVisibleFocusables(modalEl)[0];
        if (target) target.focus();
        return;
    }

    const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onKeyDown = (e) => {
        if (e.key !== 'Tab') return;
        const top = openModalStack[openModalStack.length - 1];
        if (!top || top.modalEl !== modalEl) return;

        const focusables = getVisibleFocusables(modalEl);
        if (focusables.length === 0) {
            e.preventDefault();
            return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
            if (active === first || !modalEl.contains(active)) {
                e.preventDefault();
                last.focus();
            }
        } else if (active === last || !modalEl.contains(active)) {
            e.preventDefault();
            first.focus();
        }
    };

    modalEl.classList.add('open');
    modalEl.setAttribute('aria-hidden', 'false');
    modalEl.addEventListener('keydown', onKeyDown);
    openModalStack.push({ modalEl, triggerEl, onKeyDown });

    const focusTarget = initialFocusEl && initialFocusEl instanceof HTMLElement && !initialFocusEl.disabled
        ? initialFocusEl
        : getVisibleFocusables(modalEl)[0];
    if (focusTarget) {
        focusTarget.focus();
    }
}

/**
 * Closes a modal dialog, removes its focus trap listener, and restores focus to its trigger.
 */
export function closeModal(modalEl) {
    if (!modalEl) return;

    const idx = openModalStack.findIndex(entry => entry.modalEl === modalEl);
    let triggerEl = null;
    if (idx !== -1) {
        const [entry] = openModalStack.splice(idx, 1);
        modalEl.removeEventListener('keydown', entry.onKeyDown);
        triggerEl = entry.triggerEl;
    }

    modalEl.classList.remove('open');
    modalEl.setAttribute('aria-hidden', 'true');

    if (triggerEl && triggerEl.isConnected && typeof triggerEl.focus === 'function') {
        triggerEl.focus();
    }
}

/**
 * Opens an accessible confirmation dialog. Focuses cancel button on dangerous actions.
 */
export function showConfirmDialog({ title = 'אישור פעולה', message = '', okLabel = 'אישור', danger = false } = {}) {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmModalTitle');
    const msgEl = document.getElementById('confirmModalMessage');
    const okBtn = document.getElementById('confirmOkBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');

    if (!modal || !titleEl || !msgEl || !okBtn || !cancelBtn) {
        return Promise.resolve(false);
    }

    if (confirmResolver) {
        confirmResolver(false);
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';

    return new Promise((resolve) => {
        const cleanup = (result) => {
            if (confirmResolver !== cleanup) return;
            confirmResolver = null;
            okBtn.removeEventListener('click', onOk);
            cancelBtn.removeEventListener('click', onCancel);
            closeModal(modal);
            resolve(result);
        };
        const onOk = () => cleanup(true);
        const onCancel = () => cleanup(false);

        confirmResolver = cleanup;
        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        openModal(modal, danger ? cancelBtn : okBtn);
    });
}

export function resolvePendingConfirm(result = false) {
    if (confirmResolver) {
        confirmResolver(result);
    }
}

/**
 * Renders color swatch buttons using Hebrew labels from COLOR_SWATCHES.
 */
export function buildColorSwatches(container, activeColor, onSelect) {
    if (!container) return;
    container.textContent = '';
    const normalizedActive = (activeColor || '').toUpperCase();

    for (const { hex, name } of COLOR_SWATCHES) {
        const isActive = hex.toUpperCase() === normalizedActive;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch' + (isActive ? ' active' : '');
        btn.style.backgroundColor = hex;
        btn.title = name;
        btn.setAttribute('aria-label', name);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        btn.dataset.color = hex;
        btn.addEventListener('click', () => onSelect(hex));
        container.appendChild(btn);
    }
}

export function setActiveSwatch(container, color) {
    if (!container) return;
    const target = (color || '').toUpperCase();
    for (const child of container.children) {
        const match = (child.dataset.color || '').toUpperCase() === target;
        child.classList.toggle('active', match);
        child.setAttribute('aria-pressed', match ? 'true' : 'false');
    }
}

/**
 * Builds a 2x2 LTR visual picker for choosing which corner of an L-shaped item is cut out.
 */
export function buildCornerPicker(container, activeCorner, onSelect) {
    if (!container) return;
    container.textContent = '';

    for (const opt of CORNER_OPTIONS) {
        const isActive = opt.id === activeCorner;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'corner-btn' + (isActive ? ' active' : '');
        btn.dataset.corner = opt.id;
        btn.title = `שבירת פינה ${opt.label}`;
        btn.setAttribute('aria-label', `פינה ${opt.label}`);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');

        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('fill', 'currentColor');
        svg.setAttribute('fill-opacity', '0.28');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', opt.path);
        svg.appendChild(path);
        btn.appendChild(svg);

        btn.addEventListener('click', () => onSelect(opt.id));
        container.appendChild(btn);
    }
}

export function setActiveCorner(container, corner) {
    if (!container) return;
    for (const child of container.children) {
        const match = child.dataset.corner === corner;
        child.classList.toggle('active', match);
        child.setAttribute('aria-pressed', match ? 'true' : 'false');
    }
}

/**
 * Populates 1-click & pointer-draggable furniture and fixed fixture preset grids.
 */
export function buildPresetGrids(furnitureGrid, fixturesGrid, callbacks) {
    const onClickPreset = typeof callbacks === 'function' ? callbacks : callbacks?.onClickPreset;
    const onPointerDownPreset = typeof callbacks === 'object' ? callbacks?.onPointerDownPreset : null;

    const populate = (container, presets, isFixtureGroup) => {
        if (!container) return;
        container.textContent = '';

        for (const preset of presets) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'preset-tile' + (isFixtureGroup ? ' fixture' : '');
            btn.draggable = false;
            btn.dataset.presetId = preset.id;
            btn.title = `${preset.name} (${preset.width}×${preset.height} ס"מ)${preset.isFixed ? ' · נעול כברירת מחדל' : ''}`;

            const iconWrap = document.createElement('span');
            iconWrap.className = 'preset-icon';
            iconWrap.setAttribute('aria-hidden', 'true');
            iconWrap.appendChild(createIcon(preset.icon, 20));

            const nameEl = document.createElement('span');
            nameEl.className = 'preset-name';
            nameEl.textContent = preset.name;

            const dimsEl = document.createElement('bdi');
            dimsEl.className = 'preset-dims ltr-num';
            dimsEl.textContent = `${preset.width}×${preset.height}`;

            btn.append(iconWrap, nameEl, dimsEl);

            if (onPointerDownPreset) {
                btn.addEventListener('pointerdown', (e) => {
                    onPointerDownPreset(e, preset, btn);
                });
            }
            btn.addEventListener('click', (e) => {
                if (btn.dataset.suppressClick === '1') {
                    delete btn.dataset.suppressClick;
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }
                onClickPreset?.(preset);
            });
            container.appendChild(btn);
        }
    };

    populate(furnitureGrid, FURNITURE_PRESETS.furniture, false);
    populate(fixturesGrid, FURNITURE_PRESETS.fixtures, true);
}

/**
 * Renders quick room template buttons for the House View sidebar.
 */
export function buildRoomPresetsGrid(container, onSelectPreset) {
    if (!container) return;
    container.textContent = '';

    for (const preset of ROOM_PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'room-preset-tile' + (preset.kind === 'hallway' ? ' hallway-preset' : '');

        const nameEl = document.createElement('strong');
        nameEl.textContent = preset.name;
        const dimsEl = document.createElement('small');
        dimsEl.textContent = `${preset.width}×${preset.height}`;

        btn.append(nameEl, dimsEl);
        btn.addEventListener('click', () => onSelectPreset(preset));
        container.appendChild(btn);
    }
}

/**
 * Renders the topbar room switcher popover list.
 */
export function renderRoomSwitcherList(container, state, handlers) {
    if (!container) return;
    container.textContent = '';
    const rooms = state.rooms || [];

    for (const entry of rooms) {
        const isActive = entry.id === state.activeRoomId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'room-switcher-item' + (isActive ? ' active' : '');
        btn.setAttribute('role', 'menuitem');

        const nameSpan = document.createElement('span');
        nameSpan.textContent = entry.name;

        const dimsSpan = document.createElement('bdi');
        dimsSpan.className = 'room-switcher-dims ltr-num';
        dimsSpan.textContent = `${entry.room.width}×${entry.room.height}`;

        btn.append(nameSpan, dimsSpan);
        btn.addEventListener('click', () => handlers.onSelectRoom?.(entry.id));
        container.appendChild(btn);
    }
}

/**
 * Renders the House Overview sidebar rooms list with rotate/rename/duplicate/delete actions.
 */
export function renderHouseRoomsList(container, state, handlers) {
    if (!container) return;
    container.textContent = '';
    const rooms = state.rooms || [];

    for (const entry of rooms) {
        const isActive = entry.id === state.activeRoomId;
        const isHallway = entry.kind === 'hallway';
        const card = document.createElement('div');
        card.className = 'room-card' + (isHallway ? ' hallway-card' : '') + (isActive ? ' active' : '');
        card.setAttribute('role', 'listitem');
        card.tabIndex = 0;

        const meta = document.createElement('div');
        meta.className = 'room-card-meta';

        const nameRow = document.createElement('div');
        nameRow.className = 'room-card-name-row';
        const nameEl = document.createElement('div');
        nameEl.className = 'room-card-name';
        nameEl.textContent = entry.name;
        nameRow.appendChild(nameEl);
        if (isHallway) {
            const badge = document.createElement('span');
            badge.className = 'room-kind-badge';
            badge.textContent = 'מסדרון';
            nameRow.appendChild(badge);
        }

        const areaSqm = ((entry.room.width * entry.room.height) / 10000).toFixed(1);
        const infoEl = document.createElement('div');
        infoEl.className = 'room-card-info';
        const dimsBdi = document.createElement('bdi');
        dimsBdi.className = 'ltr-num';
        dimsBdi.textContent = `${entry.room.width}×${entry.room.height}`;
        infoEl.append(
            dimsBdi,
            document.createTextNode(` ס"מ · ${areaSqm} מ"ר · ${formatCount((entry.furniture || []).length, 'רהיט', 'רהיטים')}`)
        );
        meta.append(nameRow, infoEl);

        const actions = document.createElement('div');
        actions.className = 'room-card-actions';

        const rotBtn = document.createElement('button');
        rotBtn.type = 'button';
        rotBtn.className = 'item-icon-btn';
        rotBtn.title = 'סובב חלל ב-90°';
        rotBtn.setAttribute('aria-label', `סובב את ${entry.name} ב-90 מעלות`);
        rotBtn.appendChild(createIcon('rotateCw', 13));
        rotBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onRotateRoom?.(entry.id);
        });

        const renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.className = 'item-icon-btn';
        renameBtn.title = 'ערוך שם / סוג';
        renameBtn.setAttribute('aria-label', `ערוך את ${entry.name}`);
        renameBtn.appendChild(createIcon('edit', 13));
        renameBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onRenameRoom?.(entry.id);
        });

        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.className = 'item-icon-btn';
        dupBtn.title = 'שכפל חלל';
        dupBtn.setAttribute('aria-label', `שכפל את ${entry.name}`);
        dupBtn.appendChild(createIcon('copy', 13));
        dupBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onDuplicateRoom?.(entry.id);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'item-icon-btn danger';
        delBtn.title = rooms.length <= 1 ? 'לא ניתן למחוק חדר יחיד' : 'מחק חלל';
        delBtn.setAttribute('aria-label', `מחק את ${entry.name}`);
        delBtn.disabled = rooms.length <= 1;
        delBtn.appendChild(createIcon('trash', 13));
        delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onDeleteRoom?.(entry.id);
        });

        actions.append(rotBtn, renameBtn, dupBtn, delBtn);
        card.append(meta, actions);

        card.addEventListener('click', () => handlers.onSelectRoom?.(entry.id));
        card.addEventListener('dblclick', () => handlers.onOpenRoom?.(entry.id));
        card.addEventListener('keydown', (e) => {
            if (e.target !== card) return;
            if (e.key === 'Enter') {
                e.preventDefault();
                handlers.onOpenRoom?.(entry.id);
            }
        });
        container.appendChild(card);
    }
}

/**
 * Renders the freeform walls and open passages list inside the House View sidebar.
 */
export function renderHouseElementsList(container, elements, selectedId, handlers) {
    if (!container) return;
    container.textContent = '';
    const list = Array.isArray(elements) ? elements : [];

    for (const el of list) {
        const isOpening = el.kind === 'opening';
        const len = Math.round(Math.hypot(el.x2 - el.x1, el.y2 - el.y1));
        const row = document.createElement('div');
        row.className = 'house-element-row' + (el.id === selectedId ? ' selected' : '');
        row.setAttribute('role', 'listitem');
        row.tabIndex = 0;

        const iconWrap = document.createElement('span');
        iconWrap.className = 'house-element-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        iconWrap.appendChild(createIcon(isOpening ? 'opening' : 'wall', 14));

        const meta = document.createElement('div');
        meta.className = 'house-element-meta';
        const nameEl = document.createElement('span');
        nameEl.className = 'house-element-name';
        nameEl.textContent = isOpening ? 'מעבר פתוח' : 'קיר חופשי';
        const dimsEl = document.createElement('span');
        dimsEl.className = 'house-element-dims';
        const lenBdi = document.createElement('bdi');
        lenBdi.className = 'ltr-num';
        lenBdi.textContent = String(len);
        dimsEl.append(lenBdi, document.createTextNode(' ס"מ'));
        meta.append(nameEl, dimsEl);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'item-icon-btn danger';
        delBtn.title = isOpening ? 'מחק מעבר פתוח' : 'מחק קיר חופשי';
        delBtn.setAttribute('aria-label', isOpening ? 'מחק מעבר פתוח' : 'מחק קיר חופשי');
        delBtn.appendChild(createIcon('trash', 13));
        delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onDeleteElement?.(el.id);
        });

        row.append(iconWrap, meta, delBtn);
        row.addEventListener('click', () => handlers.onSelectElement?.(el.id));
        row.addEventListener('keydown', (e) => {
            if (e.target !== row) return;
            if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                handlers.onDeleteElement?.(el.id);
            } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlers.onSelectElement?.(el.id);
            }
        });
        container.appendChild(row);
    }
}

/**
 * Renders the sidebar layers list with collapsible group containers, multi-selection,
 * keyboard actions, and drag-and-drop reordering / grouping.
 */
export function renderFurnitureList(listEl, state, handlers) {
    if (!listEl) return;
    listEl.textContent = '';
    const items = state.furniture || [];
    const groups = state.groups || [];
    const groupMap = new Map(groups.map(g => [g.id, g]));
    const selectedIds = new Set(
        Array.isArray(state.selectedIds) && state.selectedIds.length > 0
            ? state.selectedIds
            : (state.selectedId ? [state.selectedId] : [])
    );
    const selectedGroupId = state.selectedGroupId || null;

    if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';

        const iconWrap = document.createElement('div');
        iconWrap.className = 'empty-state-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        iconWrap.appendChild(createIcon('logo', 28));

        const title = document.createElement('strong');
        title.textContent = 'החדר ריק כרגע';

        const desc = document.createElement('p');
        desc.textContent = 'בחר או גרור תבנית להתחלה מהירה, או ייבא רשימת רהיטים.';

        const starterActions = document.createElement('div');
        starterActions.className = 'empty-state-actions';

        for (const presetId of STARTER_PRESET_IDS) {
            const preset = FURNITURE_PRESETS.furniture.find(p => p.id === presetId);
            if (!preset) continue;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-sm empty-starter-btn';
            btn.appendChild(createIcon(preset.icon, 14));
            const label = document.createElement('span');
            label.textContent = preset.name;
            btn.appendChild(label);
            btn.addEventListener('click', () => handlers.onStarterPreset?.(preset));
            starterActions.appendChild(btn);
        }

        const bulkBtn = document.createElement('button');
        bulkBtn.type = 'button';
        bulkBtn.className = 'btn btn-sm btn-primary empty-bulk-btn';
        bulkBtn.appendChild(createIcon('tableImport', 14));
        const bulkLabel = document.createElement('span');
        bulkLabel.textContent = 'ייבוא רשימה';
        bulkBtn.appendChild(bulkLabel);
        bulkBtn.addEventListener('click', () => handlers.onOpenBulk?.());
        starterActions.appendChild(bulkBtn);

        empty.append(iconWrap, title, desc, starterActions);
        listEl.appendChild(empty);
        return;
    }

    // Topmost layer rendered first (reversed from canvas draw order)
    const displayList = [...items].reverse();
    let draggedItemId = null;

    const clearDragIndicators = () => {
        listEl.querySelectorAll('.dragging-row, .drag-over-top, .drag-over-bottom, .drag-over-group')
            .forEach(el => el.classList.remove('dragging-row', 'drag-over-top', 'drag-over-bottom', 'drag-over-group'));
    };

    // Allow dropping a grouped item on empty root list space to remove it from its group
    listEl.ondragover = (e) => {
        if (!draggedItemId) return;
        if (e.target === listEl) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        }
    };
    listEl.ondrop = (e) => {
        if (!draggedItemId || e.target !== listEl) return;
        e.preventDefault();
        const id = draggedItemId;
        draggedItemId = null;
        clearDragIndicators();
        handlers.onRemoveFromGroup?.(id);
    };

    const buildItemRow = (item, uiIndex, inGroup = false) => {
        const isSingleSelected = !selectedGroupId && selectedIds.size === 1 && selectedIds.has(item.id);
        const isMultiSelected = selectedIds.size > 1 && selectedIds.has(item.id);
        const row = document.createElement('div');
        row.className = 'furniture-item'
            + (isSingleSelected ? ' selected' : '')
            + (isMultiSelected ? ' multi-selected' : '')
            + (item.isFixed ? ' fixed' : '');
        row.setAttribute('role', 'listitem');
        row.setAttribute('aria-selected', selectedIds.has(item.id) ? 'true' : 'false');
        row.tabIndex = 0;
        row.draggable = true;
        row.dataset.id = item.id;
        row.dataset.uiIndex = String(uiIndex);

        const handle = document.createElement('span');
        handle.className = 'drag-handle';
        handle.setAttribute('aria-hidden', 'true');
        handle.title = inGroup ? 'גרור לשינוי סדר או להוצאה מקבוצה' : 'גרור לשינוי שכבה או שיוך לקבוצה';
        handle.appendChild(createIcon('grip', 14));

        const swatch = document.createElement('span');
        swatch.className = 'item-swatch';
        swatch.setAttribute('aria-hidden', 'true');
        swatch.style.backgroundColor = item.color;

        const meta = document.createElement('div');
        meta.className = 'item-meta';

        const nameEl = document.createElement('div');
        nameEl.className = 'item-name';
        nameEl.textContent = item.name;

        const eff = getEffectiveSize(item);
        const dimsEl = document.createElement('div');
        dimsEl.className = 'item-dims';
        const dimsBdi = document.createElement('bdi');
        dimsBdi.className = 'ltr-num';
        dimsBdi.textContent = `${eff.width}×${eff.height}`;
        dimsEl.append(dimsBdi, document.createTextNode(' ס"מ'));
        if (item.cutout) {
            dimsEl.appendChild(document.createTextNode(' · L'));
        }
        if (item.rotation) {
            dimsEl.appendChild(document.createTextNode(' · '));
            const rotBdi = document.createElement('bdi');
            rotBdi.className = 'ltr-num';
            rotBdi.textContent = `${item.rotation}°`;
            dimsEl.appendChild(rotBdi);
        }

        meta.append(nameEl, dimsEl);

        const actions = document.createElement('div');
        actions.className = 'item-actions';

        if (!inGroup) {
            const upBtn = document.createElement('button');
            upBtn.type = 'button';
            upBtn.className = 'item-icon-btn item-reorder-btn';
            upBtn.title = 'העלה שכבה';
            upBtn.setAttribute('aria-label', `העלה שכבה עבור ${item.name}`);
            upBtn.disabled = uiIndex === 0;
            upBtn.appendChild(createIcon('chevronUp', 14));
            upBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (uiIndex > 0) handlers.onReorder?.(uiIndex, uiIndex - 1);
            });

            const downBtn = document.createElement('button');
            downBtn.type = 'button';
            downBtn.className = 'item-icon-btn item-reorder-btn';
            downBtn.title = 'הורד שכבה';
            downBtn.setAttribute('aria-label', `הורד שכבה עבור ${item.name}`);
            downBtn.disabled = uiIndex === displayList.length - 1;
            downBtn.appendChild(createIcon('chevronDown', 14));
            downBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (uiIndex < displayList.length - 1) handlers.onReorder?.(uiIndex, uiIndex + 1);
            });
            actions.append(upBtn, downBtn);
        }

        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'item-icon-btn' + (item.isFixed ? ' locked-active' : '');
        lockBtn.title = item.isFixed ? 'בטל נעילה' : 'נעל פריט';
        lockBtn.setAttribute('aria-label', item.isFixed ? `בטל נעילה עבור ${item.name}` : `נעל את ${item.name}`);
        lockBtn.setAttribute('aria-pressed', item.isFixed ? 'true' : 'false');
        lockBtn.appendChild(createIcon(item.isFixed ? 'lock' : 'unlock', 14));
        lockBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onToggleLock?.(item.id);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'item-icon-btn danger';
        delBtn.title = 'מחק פריט';
        delBtn.setAttribute('aria-label', `מחק את ${item.name}`);
        delBtn.appendChild(createIcon('trash', 14));
        delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onDelete?.(item.id);
        });

        actions.append(lockBtn, delBtn);
        row.append(handle, swatch, meta, actions);

        row.addEventListener('click', (e) => {
            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                handlers.onToggleSelect?.(item.id);
            } else {
                handlers.onSelect?.(item.id);
            }
        });
        row.addEventListener('dblclick', () => handlers.onEdit?.(item.id));
        row.addEventListener('keydown', (e) => {
            if (e.target !== row) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handlers.onSelect?.(item.id);
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                e.preventDefault();
                handlers.onDelete?.(item.id);
            }
        });
        row.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            handlers.onContextMenu?.(e.clientX, e.clientY, item.id);
        });

        row.addEventListener('dragstart', (e) => {
            e.stopPropagation();
            draggedItemId = item.id;
            row.classList.add('dragging-row');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', item.id);
        });

        row.addEventListener('dragover', (e) => {
            if (!draggedItemId || draggedItemId === item.id) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            const rect = row.getBoundingClientRect();
            const isTopHalf = e.clientY < rect.top + rect.height / 2;
            row.classList.toggle('drag-over-top', isTopHalf);
            row.classList.toggle('drag-over-bottom', !isTopHalf);
        });

        row.addEventListener('dragleave', () => {
            row.classList.remove('drag-over-top', 'drag-over-bottom');
        });

        row.addEventListener('drop', (e) => {
            if (!draggedItemId || draggedItemId === item.id) return;
            e.preventDefault();
            e.stopPropagation();
            const fromId = draggedItemId;
            draggedItemId = null;
            clearDragIndicators();

            const rect = row.getBoundingClientRect();
            const isTopHalf = e.clientY < rect.top + rect.height / 2;
            if (handlers.onReorderByIds) {
                handlers.onReorderByIds(fromId, item.id, isTopHalf);
            } else {
                const fromUi = displayList.findIndex(x => x.id === fromId);
                if (fromUi !== -1) {
                    const insertPos = isTopHalf ? uiIndex : uiIndex + 1;
                    const toUi = fromUi < insertPos ? insertPos - 1 : insertPos;
                    if (toUi !== fromUi) handlers.onReorder?.(fromUi, toUi);
                }
            }
        });

        row.addEventListener('dragend', () => {
            draggedItemId = null;
            clearDragIndicators();
        });

        return row;
    };

    // Group contiguous display entries by groupId
    const renderedGroups = new Set();
    let i = 0;
    while (i < displayList.length) {
        const item = displayList[i];
        const grp = item.groupId ? groupMap.get(item.groupId) : null;

        if (!grp) {
            listEl.appendChild(buildItemRow(item, i, false));
            i += 1;
            continue;
        }

        if (renderedGroups.has(grp.id)) {
            listEl.appendChild(buildItemRow(item, i, true));
            i += 1;
            continue;
        }
        renderedGroups.add(grp.id);

        const groupEntries = [];
        let j = i;
        while (j < displayList.length && displayList[j].groupId === grp.id) {
            groupEntries.push({ item: displayList[j], uiIndex: j });
            j += 1;
        }
        const allMembersLocked = grp.isLocked || groupEntries.every(en => en.item.isFixed);
        const isGroupSelected = selectedGroupId === grp.id;

        const container = document.createElement('div');
        container.className = 'layer-group' + (isGroupSelected ? ' selected' : '');
        container.dataset.groupId = grp.id;

        const header = document.createElement('div');
        header.className = 'layer-group-header'
            + (isGroupSelected ? ' selected' : '')
            + (allMembersLocked ? ' locked' : '');
        header.dataset.groupId = grp.id;

        const collapseBtn = document.createElement('button');
        collapseBtn.type = 'button';
        collapseBtn.className = 'group-collapse-btn';
        collapseBtn.title = grp.collapsed ? 'הרחב קבוצה' : 'כווץ קבוצה';
        collapseBtn.setAttribute('aria-label', grp.collapsed ? `הרחב קבוצה ${grp.name}` : `כווץ קבוצה ${grp.name}`);
        collapseBtn.setAttribute('aria-expanded', grp.collapsed ? 'false' : 'true');
        collapseBtn.appendChild(createIcon(grp.collapsed ? 'chevronLeft' : 'chevronDown', 13));
        collapseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onToggleGroupCollapse?.(grp.id);
        });

        const iconWrap = document.createElement('span');
        iconWrap.className = 'group-folder-icon';
        iconWrap.setAttribute('aria-hidden', 'true');
        iconWrap.appendChild(createIcon('group', 14));

        const gMeta = document.createElement('div');
        gMeta.className = 'group-meta';
        const gName = document.createElement('span');
        gName.className = 'group-name';
        gName.textContent = grp.name;
        const gCount = document.createElement('span');
        gCount.className = 'group-count';
        gCount.textContent = `(${groupEntries.length})`;
        gMeta.append(gName, gCount);

        const gActions = document.createElement('div');
        gActions.className = 'item-actions';

        const gLockBtn = document.createElement('button');
        gLockBtn.type = 'button';
        gLockBtn.className = 'item-icon-btn' + (allMembersLocked ? ' locked-active' : '');
        gLockBtn.title = allMembersLocked ? 'בטל נעילת קבוצה' : 'נעל קבוצה';
        gLockBtn.setAttribute('aria-label', allMembersLocked ? `בטל נעילת קבוצה ${grp.name}` : `נעל קבוצה ${grp.name}`);
        gLockBtn.appendChild(createIcon(allMembersLocked ? 'lock' : 'unlock', 13));
        gLockBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onToggleGroupLock?.(grp.id);
        });

        const gUngroupBtn = document.createElement('button');
        gUngroupBtn.type = 'button';
        gUngroupBtn.className = 'item-icon-btn';
        gUngroupBtn.title = 'פרק קבוצה';
        gUngroupBtn.setAttribute('aria-label', `פרק קבוצה ${grp.name}`);
        gUngroupBtn.appendChild(createIcon('ungroup', 13));
        gUngroupBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onUngroup?.(grp.id);
        });

        const gDelBtn = document.createElement('button');
        gDelBtn.type = 'button';
        gDelBtn.className = 'item-icon-btn danger';
        gDelBtn.title = 'מחק קבוצה';
        gDelBtn.setAttribute('aria-label', `מחק קבוצה ${grp.name}`);
        gDelBtn.appendChild(createIcon('trash', 13));
        gDelBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onDeleteGroup?.(grp.id);
        });

        gActions.append(gLockBtn, gUngroupBtn, gDelBtn);
        header.append(collapseBtn, iconWrap, gMeta, gActions);
        header.addEventListener('click', () => handlers.onSelectGroup?.(grp.id));

        // Drop an item onto group header to add it into this group
        header.addEventListener('dragover', (e) => {
            if (!draggedItemId) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = 'move';
            container.classList.add('drag-over-group');
        });
        header.addEventListener('dragleave', () => {
            container.classList.remove('drag-over-group');
        });
        header.addEventListener('drop', (e) => {
            if (!draggedItemId) return;
            e.preventDefault();
            e.stopPropagation();
            const fromId = draggedItemId;
            draggedItemId = null;
            clearDragIndicators();
            handlers.onAddToGroup?.(fromId, grp.id);
        });

        container.appendChild(header);

        if (!grp.collapsed) {
            const childrenWrap = document.createElement('div');
            childrenWrap.className = 'layer-group-children';
            for (const entry of groupEntries) {
                childrenWrap.appendChild(buildItemRow(entry.item, entry.uiIndex, true));
            }
            container.appendChild(childrenWrap);
        }

        listEl.appendChild(container);
        i = j;
    }
}

/**
 * Updates row & group selection highlight in-place without rebuilding DOM (preserves dblclick).
 */
export function syncFurnitureListSelection(listEl, stateOrSelectedId) {
    if (!listEl) return;
    let selectedIds;
    let selectedGroupId = null;
    if (typeof stateOrSelectedId === 'string' || stateOrSelectedId === null) {
        selectedIds = new Set(stateOrSelectedId ? [stateOrSelectedId] : []);
    } else {
        selectedGroupId = stateOrSelectedId?.selectedGroupId || null;
        selectedIds = new Set(
            Array.isArray(stateOrSelectedId?.selectedIds)
                ? stateOrSelectedId.selectedIds
                : (stateOrSelectedId?.selectedId ? [stateOrSelectedId.selectedId] : [])
        );
    }

    const groupEls = listEl.querySelectorAll('.layer-group');
    for (const gel of groupEls) {
        const isSel = Boolean(selectedGroupId) && gel.dataset.groupId === selectedGroupId;
        gel.classList.toggle('selected', isSel);
        const hdr = gel.querySelector('.layer-group-header');
        if (hdr) hdr.classList.toggle('selected', isSel);
    }

    const rows = listEl.querySelectorAll('.furniture-item');
    for (const row of rows) {
        const id = row.dataset.id;
        const isInSet = selectedIds.has(id);
        const isSingle = !selectedGroupId && selectedIds.size === 1 && isInSet;
        const isMulti = selectedIds.size > 1 && isInSet;
        row.classList.toggle('selected', isSingle);
        row.classList.toggle('multi-selected', isMulti);
        row.setAttribute('aria-selected', isInSet ? 'true' : 'false');
        if (isSingle && typeof row.scrollIntoView === 'function') {
            row.scrollIntoView({ block: 'nearest' });
        }
    }
}

/**
 * Renders the bulk import validation preview table and summary using Hebrew grammar helpers.
 */
export function renderBulkPreview(tbody, summaryEl, confirmBtn, parsedResult) {
    if (!tbody || !summaryEl || !confirmBtn) return;
    tbody.textContent = '';
    const { rows, validItems, invalidCount } = parsedResult;

    if (rows.length === 0) {
        summaryEl.textContent = 'הזן נתונים או העלה קובץ כדי לראות תצוגה מקדימה.';
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'ייבא רהיטים';
        return;
    }

    summaryEl.textContent = `תקינים: ${formatCount(validItems.length, 'רהיט', 'רהיטים')} · שגויים: ${formatCount(invalidCount, 'פריט', 'פריטים')}`;
    confirmBtn.disabled = validItems.length === 0;
    confirmBtn.textContent = validItems.length > 0
        ? `ייבא ${formatCount(validItems.length, 'רהיט', 'רהיטים')}`
        : 'ייבא רהיטים';

    for (const row of rows) {
        const tr = document.createElement('tr');
        if (!row.valid) tr.className = 'invalid';

        const tdNum = document.createElement('td');
        const numBdi = document.createElement('bdi');
        numBdi.className = 'ltr-num';
        numBdi.textContent = String(row.lineNumber);
        tdNum.appendChild(numBdi);

        const tdName = document.createElement('td');
        tdName.textContent = row.item ? row.item.name : row.raw;

        const tdDims = document.createElement('td');
        if (row.item) {
            const bdi = document.createElement('bdi');
            bdi.className = 'ltr-num';
            bdi.textContent = `${row.item.width}×${row.item.height}`;
            tdDims.append(bdi, document.createTextNode(' ס"מ'));
            if (row.item.cutout) {
                tdDims.appendChild(document.createTextNode(' (L)'));
            }
        } else {
            tdDims.textContent = '—';
        }

        const tdStatus = document.createElement('td');
        const badge = document.createElement('span');
        if (row.valid) {
            badge.className = 'badge-ok';
            badge.textContent = row.item.isFixed ? 'תקין (נעול)' : 'תקין';
        } else {
            badge.className = 'badge-err';
            badge.textContent = row.error || 'שגיאה';
        }
        tdStatus.appendChild(badge);

        tr.append(tdNum, tdName, tdDims, tdStatus);
        tbody.appendChild(tr);
    }
}

/**
 * Opens an RTL context menu anchored by its top-right corner at (clientX, clientY),
 * clamps inside the viewport, focuses the first enabled item, and enables arrow navigation.
 */
export function positionContextMenu(menuEl, clientX, clientY) {
    if (!menuEl) return;

    if (!menuKeyBound.has(menuEl)) {
        menuKeyBound.add(menuEl);
        menuEl.addEventListener('keydown', (e) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
            const items = Array.from(menuEl.querySelectorAll('[role="menuitem"]:not([disabled])'));
            if (items.length === 0) return;

            e.preventDefault();
            const currentIdx = items.indexOf(document.activeElement);
            let nextIdx = 0;

            if (e.key === 'ArrowDown') {
                nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % items.length;
            } else if (e.key === 'ArrowUp') {
                nextIdx = currentIdx === -1 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
            } else if (e.key === 'Home') {
                nextIdx = 0;
            } else if (e.key === 'End') {
                nextIdx = items.length - 1;
            }
            items[nextIdx].focus();
        });
    }

    menuEl.classList.add('open');
    const rect = menuEl.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    const left = Math.min(Math.max(pad, clientX - rect.width), maxLeft);
    const top = Math.min(Math.max(pad, clientY), maxTop);

    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;

    const firstItem = menuEl.querySelector('[role="menuitem"]:not([disabled])');
    if (firstItem instanceof HTMLElement) {
        firstItem.focus();
    }
}

/**
 * Positions a fixed-layout popover below its anchor element (RTL right-edge aligned),
 * flipping above if needed and clamping within viewport margins.
 */
export function positionPopover(popoverEl, anchorEl) {
    if (!popoverEl || !anchorEl) return;

    const anchorRect = anchorEl.getBoundingClientRect();
    const popRect = popoverEl.getBoundingClientRect();
    const pad = 8;
    const gap = 6;

    const maxLeft = Math.max(pad, window.innerWidth - popRect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - popRect.height - pad);

    const desiredLeft = anchorRect.right - popRect.width;
    const left = Math.min(Math.max(pad, desiredLeft), maxLeft);

    let top = anchorRect.bottom + gap;
    if (top + popRect.height > window.innerHeight - pad && anchorRect.top - popRect.height - gap >= pad) {
        top = anchorRect.top - popRect.height - gap;
    } else {
        top = Math.min(Math.max(pad, top), maxTop);
    }

    popoverEl.style.position = 'fixed';
    popoverEl.style.right = 'auto';
    popoverEl.style.left = `${left}px`;
    popoverEl.style.top = `${top}px`;
}
