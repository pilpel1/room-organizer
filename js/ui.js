import { CATEGORIES, COLOR_PALETTE } from './constants.js';
import { getEffectiveSize } from './geometry.js';

export function showToast(message, type = 'info', durationMs = 2800) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(6px)';
        setTimeout(() => toast.remove(), 200);
    }, durationMs);
}

let confirmResolver = null;

export function showConfirmDialog({ title = 'אישור פעולה', message = '', okLabel = 'אישור', danger = false } = {}) {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmModalTitle');
    const msgEl = document.getElementById('confirmModalMessage');
    const okBtn = document.getElementById('confirmOkBtn');
    const cancelBtn = document.getElementById('confirmCancelBtn');

    if (!modal || !titleEl || !msgEl || !okBtn || !cancelBtn) {
        return Promise.resolve(false);
    }

    titleEl.textContent = title;
    msgEl.textContent = message;
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    modal.classList.add('open');

    return new Promise((resolve) => {
        const cleanup = (result) => {
            modal.classList.remove('open');
            okBtn.removeEventListener('click', onOk);
            cancelBtn.removeEventListener('click', onCancel);
            confirmResolver = null;
            resolve(result);
        };
        const onOk = () => cleanup(true);
        const onCancel = () => cleanup(false);

        if (confirmResolver) confirmResolver(false);
        confirmResolver = cleanup;
        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        okBtn.focus();
    });
}

export function resolvePendingConfirm(result = false) {
    if (confirmResolver) {
        confirmResolver(result);
    }
}

export function buildColorSwatches(container, activeColor, onSelect) {
    container.textContent = '';
    const normalizedActive = (activeColor || '').toUpperCase();

    for (const hex of COLOR_PALETTE) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch' + (hex.toUpperCase() === normalizedActive ? ' active' : '');
        btn.style.backgroundColor = hex;
        btn.title = hex;
        btn.setAttribute('aria-label', `צבע ${hex}`);
        btn.dataset.color = hex;
        btn.addEventListener('click', () => onSelect(hex));
        container.appendChild(btn);
    }
}

export function setActiveSwatch(container, color) {
    const target = (color || '').toUpperCase();
    for (const child of container.children) {
        const match = (child.dataset.color || '').toUpperCase() === target;
        child.classList.toggle('active', match);
    }
}

export function buildCategoryChips(container, activeCategoryId, onSelect) {
    container.textContent = '';
    for (const cat of CATEGORIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'category-chip' + (cat.id === activeCategoryId ? ' active' : '');
        btn.dataset.categoryId = cat.id;

        const dot = document.createElement('span');
        dot.className = 'chip-dot';
        dot.style.backgroundColor = cat.color;

        const label = document.createElement('span');
        label.textContent = cat.label;

        btn.append(dot, label);
        btn.addEventListener('click', () => onSelect(cat));
        container.appendChild(btn);
    }
}

export function setActiveCategoryChip(container, categoryId) {
    for (const child of container.children) {
        child.classList.toggle('active', child.dataset.categoryId === categoryId);
    }
}

export function renderFurnitureList(listEl, state, handlers) {
    listEl.textContent = '';
    const items = state.furniture;

    if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        const title = document.createElement('strong');
        title.textContent = 'החדר ריק כרגע';
        const desc = document.createElement('span');
        desc.textContent = 'הוסף רהיט מהטופס למעלה או השתמש בייבוא מרובה.';
        empty.append(title, desc);
        listEl.appendChild(empty);
        return;
    }

    // Topmost layer rendered first (reversed from canvas draw order)
    const displayList = [...items].reverse();
    let dragFromUiIndex = null;

    displayList.forEach((item, uiIndex) => {
        const row = document.createElement('div');
        row.className = 'furniture-item'
            + (state.selectedId === item.id ? ' selected' : '')
            + (item.isFixed ? ' fixed' : '');
        row.setAttribute('role', 'listitem');
        row.draggable = true;
        row.dataset.id = item.id;
        row.dataset.uiIndex = String(uiIndex);

        // Drag handle
        const handle = document.createElement('span');
        handle.className = 'drag-handle';
        handle.textContent = '⋮⋮';
        handle.title = 'גרור לשינוי סדר השכבות';

        // Color swatch
        const swatch = document.createElement('span');
        swatch.className = 'item-swatch';
        swatch.style.backgroundColor = item.color;

        // Meta (name + dims)
        const meta = document.createElement('div');
        meta.className = 'item-meta';

        const nameEl = document.createElement('div');
        nameEl.className = 'item-name';
        nameEl.textContent = item.isFixed ? `🔒 ${item.name}` : item.name;

        const eff = getEffectiveSize(item);
        const dimsEl = document.createElement('div');
        dimsEl.className = 'item-dims';
        const dimsBdi = document.createElement('bdi');
        dimsBdi.className = 'ltr-num';
        dimsBdi.textContent = `${eff.width}×${eff.height}`;
        dimsEl.appendChild(dimsBdi);
        dimsEl.appendChild(document.createTextNode(' ס"מ'));
        if (item.rotation) {
            dimsEl.appendChild(document.createTextNode(' · '));
            const rotBdi = document.createElement('bdi');
            rotBdi.className = 'ltr-num';
            rotBdi.textContent = `${item.rotation}°`;
            dimsEl.appendChild(rotBdi);
        }

        meta.append(nameEl, dimsEl);

        // Quick row actions
        const actions = document.createElement('div');
        actions.className = 'item-actions';

        const lockBtn = document.createElement('button');
        lockBtn.type = 'button';
        lockBtn.className = 'item-icon-btn';
        lockBtn.textContent = item.isFixed ? '🔓' : '🔒';
        lockBtn.title = item.isFixed ? 'בטל נעילה' : 'נעל רהיט';
        lockBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onToggleLock(item.id);
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'item-icon-btn danger';
        delBtn.textContent = '✕';
        delBtn.title = 'מחק רהיט';
        delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            handlers.onDelete(item.id);
        });

        actions.append(lockBtn, delBtn);
        row.append(handle, swatch, meta, actions);

        row.addEventListener('click', () => handlers.onSelect(item.id));
        row.addEventListener('dblclick', () => handlers.onEdit(item.id));
        row.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            handlers.onContextMenu(e.clientX, e.clientY, item.id);
        });

        // HTML5 Drag & Drop for layer reordering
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
            row.classList.remove('drag-over-top', 'drag-over-bottom');
            if (dragFromUiIndex === null || dragFromUiIndex === uiIndex) return;
            handlers.onReorder(dragFromUiIndex, uiIndex);
            dragFromUiIndex = null;
        });

        row.addEventListener('dragend', () => {
            dragFromUiIndex = null;
            for (const el of listEl.children) {
                el.classList.remove('dragging-row', 'drag-over-top', 'drag-over-bottom');
            }
        });

        listEl.appendChild(row);
    });
}

export function renderBulkPreview(tbody, summaryEl, confirmBtn, parsedResult) {
    tbody.textContent = '';
    const { rows, validItems, invalidCount } = parsedResult;

    if (rows.length === 0) {
        summaryEl.textContent = 'הזן נתונים או העלה קובץ כדי לראות תצוגה מקדימה.';
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'ייבא רהיטים';
        return;
    }

    summaryEl.textContent = `תקינים: ${validItems.length} · שגויים: ${invalidCount}`;
    confirmBtn.disabled = validItems.length === 0;
    confirmBtn.textContent = validItems.length > 0 ? `ייבא ${validItems.length} רהיטים` : 'ייבא רהיטים';

    for (const row of rows) {
        const tr = document.createElement('tr');
        if (!row.valid) tr.className = 'invalid';

        const tdNum = document.createElement('td');
        tdNum.className = 'tabular-nums';
        tdNum.textContent = String(row.lineNumber);

        const tdName = document.createElement('td');
        tdName.textContent = row.item ? row.item.name : row.raw;

        const tdDims = document.createElement('td');
        tdDims.className = 'tabular-nums';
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
            badge.textContent = row.item.isFixed ? 'תקין (קבוע)' : 'תקין';
        } else {
            badge.className = 'badge-err';
            badge.textContent = row.error || 'שגיאה';
        }
        tdStatus.appendChild(badge);

        tr.append(tdNum, tdName, tdDims, tdStatus);
        tbody.appendChild(tr);
    }
}

export function positionContextMenu(menuEl, clientX, clientY) {
    menuEl.style.left = `${clientX}px`;
    menuEl.style.top = `${clientY}px`;
    menuEl.classList.add('open');

    const rect = menuEl.getBoundingClientRect();
    const pad = 8;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    const left = Math.min(Math.max(pad, clientX), maxLeft);
    const top = Math.min(Math.max(pad, clientY), maxTop);

    menuEl.style.left = `${left}px`;
    menuEl.style.top = `${top}px`;
}
