import { createIcon } from './icons.js';
import { COLOR_SWATCHES, FURNITURE_PRESETS } from './constants.js';
import { formatCount, getEffectiveSize } from './geometry.js';

const MAX_TOASTS = 3;
const STARTER_PRESET_IDS = ['sofa', 'bed-double', 'desk'];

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
 * Populates 1-click furniture and fixed fixture preset grids with vector icons and LTR dims.
 */
export function buildPresetGrids(furnitureGrid, fixturesGrid, onAddPreset) {
    const populate = (container, presets) => {
        if (!container) return;
        container.textContent = '';

        for (const preset of presets) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'preset-tile';
            btn.dataset.presetId = preset.id;
            btn.title = `${preset.name} (${preset.width}×${preset.height} ס"מ)`;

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
            btn.addEventListener('click', () => onAddPreset(preset));
            container.appendChild(btn);
        }
    };

    populate(furnitureGrid, FURNITURE_PRESETS.furniture);
    populate(fixturesGrid, FURNITURE_PRESETS.fixtures);
}

/**
 * Renders the sidebar layers list with accessible rows, keyboard actions,
 * touch-friendly reorder buttons, and accurate top/bottom half drag-and-drop.
 */
export function renderFurnitureList(listEl, state, handlers) {
    if (!listEl) return;
    listEl.textContent = '';
    const items = state.furniture || [];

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
        desc.textContent = 'בחר תבנית להתחלה מהירה או ייבא רשימת רהיטים.';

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
    let dragFromUiIndex = null;

    const clearDragIndicators = () => {
        for (const el of listEl.children) {
            el.classList.remove('dragging-row', 'drag-over-top', 'drag-over-bottom');
        }
    };

    displayList.forEach((item, uiIndex) => {
        const isSelected = state.selectedId === item.id;
        const row = document.createElement('div');
        row.className = 'furniture-item'
            + (isSelected ? ' selected' : '')
            + (item.isFixed ? ' fixed' : '');
        row.setAttribute('role', 'listitem');
        row.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        row.tabIndex = 0;
        row.draggable = true;
        row.dataset.id = item.id;
        row.dataset.uiIndex = String(uiIndex);

        const handle = document.createElement('span');
        handle.className = 'drag-handle';
        handle.setAttribute('aria-hidden', 'true');
        handle.title = 'גרור לשינוי סדר השכבות';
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

        actions.append(upBtn, downBtn, lockBtn, delBtn);
        row.append(handle, swatch, meta, actions);

        row.addEventListener('click', () => handlers.onSelect?.(item.id));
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
            dragFromUiIndex = uiIndex;
            row.classList.add('dragging-row');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', String(uiIndex));
        });

        row.addEventListener('dragover', (e) => {
            if (dragFromUiIndex === null || dragFromUiIndex === uiIndex) return;
            e.preventDefault();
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
            e.preventDefault();
            const fromIdx = dragFromUiIndex;
            dragFromUiIndex = null;
            clearDragIndicators();
            if (fromIdx === null || fromIdx === uiIndex) return;

            const rect = row.getBoundingClientRect();
            const isTopHalf = e.clientY < rect.top + rect.height / 2;
            const insertPos = isTopHalf ? uiIndex : uiIndex + 1;
            const toUiIndex = fromIdx < insertPos ? insertPos - 1 : insertPos;
            if (toUiIndex !== fromIdx) {
                handlers.onReorder?.(fromIdx, toUiIndex);
            }
        });

        row.addEventListener('dragend', () => {
            dragFromUiIndex = null;
            clearDragIndicators();
        });

        listEl.appendChild(row);
    });
}

/**
 * Updates row selection highlight in-place without rebuilding DOM (preserves dblclick).
 */
export function syncFurnitureListSelection(listEl, selectedId) {
    if (!listEl) return;
    const rows = listEl.querySelectorAll('.furniture-item');
    for (const row of rows) {
        const isSelected = Boolean(selectedId) && row.dataset.id === selectedId;
        row.classList.toggle('selected', isSelected);
        row.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        if (isSelected && typeof row.scrollIntoView === 'function') {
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
