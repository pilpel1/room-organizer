import { parseBulkInput } from './bulk-import.js';
import { COLOR_PALETTE } from './constants.js';
import {
    clamp,
    computeFurnitureDistance,
    computePlacementPositions,
    computePointDistance,
    computeSnappedPosition,
    findFurnitureAtPoint,
    formatDistanceLabel,
    getEffectiveSize,
    round1
} from './geometry.js';
import { RoomRenderer } from './renderer.js';
import { RoomStore } from './state.js';
import {
    exportProjectJson,
    loadFromLocalStorage,
    saveToLocalStorage,
    validateProjectPayload
} from './storage.js';
import {
    buildCategoryChips,
    buildColorSwatches,
    positionContextMenu,
    renderBulkPreview,
    renderFurnitureList,
    resolvePendingConfirm,
    setActiveCategoryChip,
    setActiveSwatch,
    showConfirmDialog,
    showToast
} from './ui.js';

// Bootstrap persisted state
const savedData = loadFromLocalStorage();
const store = new RoomStore(savedData);

// DOM references
const canvas = document.getElementById('roomCanvas');
const canvasStage = document.getElementById('canvasStage');
const renderer = new RoomRenderer(canvas);

const autosaveBadge = document.getElementById('autosaveBadge');
const modeSelectBtn = document.getElementById('modeSelectBtn');
const modeMeasureBtn = document.getElementById('modeMeasureBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const snapToggleBtn = document.getElementById('snapToggleBtn');
const gridSnapSelect = document.getElementById('gridSnapSelect');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomFitBtn = document.getElementById('zoomFitBtn');
const zoomInBtn = document.getElementById('zoomInBtn');

const refMenuBtn = document.getElementById('refMenuBtn');
const refPopover = document.getElementById('refPopover');
const refActiveDot = document.getElementById('refActiveDot');
const saveRefBtn = document.getElementById('saveRefBtn');
const uploadBgBtn = document.getElementById('uploadBgBtn');
const clearRefBtn = document.getElementById('clearRefBtn');

const bulkImportBtn = document.getElementById('bulkImportBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const importJsonBtn = document.getElementById('importJsonBtn');
const exportPngBtn = document.getElementById('exportPngBtn');
const helpBtn = document.getElementById('helpBtn');
const imageUploadInput = document.getElementById('imageUploadInput');
const jsonImportInput = document.getElementById('jsonImportInput');

const roomWidthInput = document.getElementById('roomWidth');
const roomHeightInput = document.getElementById('roomHeight');
const updateRoomBtn = document.getElementById('updateRoomBtn');
const roomAreaLabel = document.getElementById('roomAreaLabel');

const furnitureNameInput = document.getElementById('furnitureName');
const furnitureWidthInput = document.getElementById('furnitureWidth');
const furnitureHeightInput = document.getElementById('furnitureHeight');
const categoryPresetsEl = document.getElementById('categoryPresets');
const colorSwatchesEl = document.getElementById('colorSwatches');
const furnitureColorInput = document.getElementById('furnitureColor');
const addFurnitureBtn = document.getElementById('addFurnitureBtn');
const openBulkImportLink = document.getElementById('openBulkImportLink');

const furnitureCountEl = document.getElementById('furnitureCount');
const referenceBanner = document.getElementById('referenceBanner');
const referenceBannerText = document.getElementById('referenceBannerText');
const bannerClearRefBtn = document.getElementById('bannerClearRefBtn');
const furnitureListEl = document.getElementById('furnitureList');

const cursorCoordsEl = document.getElementById('cursorCoords');
const statusSummaryEl = document.getElementById('statusSummary');
const quickRotateBtn = document.getElementById('quickRotateBtn');
const quickLockBtn = document.getElementById('quickLockBtn');
const quickDuplicateBtn = document.getElementById('quickDuplicateBtn');
const quickEditBtn = document.getElementById('quickEditBtn');
const quickDeleteBtn = document.getElementById('quickDeleteBtn');

// Modals
const editModal = document.getElementById('editModal');
const editNameInput = document.getElementById('editName');
const editWidthInput = document.getElementById('editWidth');
const editHeightInput = document.getElementById('editHeight');
const editColorSwatchesEl = document.getElementById('editColorSwatches');
const editColorInput = document.getElementById('editColor');
const editIsFixedInput = document.getElementById('editIsFixed');
const saveEditBtn = document.getElementById('saveEditBtn');

const bulkImportModal = document.getElementById('bulkImportModal');
const bulkTextarea = document.getElementById('bulkTextarea');
const bulkUploadBtn = document.getElementById('bulkUploadBtn');
const bulkFileInput = document.getElementById('bulkFileInput');
const bulkPreviewSummary = document.getElementById('bulkPreviewSummary');
const bulkPreviewBody = document.getElementById('bulkPreviewBody');
const confirmBulkImportBtn = document.getElementById('confirmBulkImportBtn');

const helpModal = document.getElementById('helpModal');

// Context menus
const furnitureContextMenu = document.getElementById('furnitureContextMenu');
const canvasContextMenu = document.getElementById('canvasContextMenu');
const ctxLockText = document.getElementById('ctxLockText');

// Local interactive UI state
let mode = 'select'; // 'select' | 'measure'
let zoom = 1;
let selectedCategory = '';
let selectedAddColor = COLOR_PALETTE[0];
let editingFurnitureId = null;
let contextTargetId = null;
let hoveredId = null;
let activeGuides = [];
let measurement = null; // { type: 'furniture', firstId, secondId } | { type: 'points', p1, p2 }
let isDragging = false;
let dragOffsetCm = { x: 0, y: 0 };
let dragStartSnapshot = null;
let isDrawingRuler = false;
let rulerStartCm = null;
let lastBulkParsed = { rows: [], validItems: [], invalidCount: 0 };
let autosaveTimer = null;

// Restore background image from saved dataUrl if present
function hydrateBackgroundImage(dataUrl) {
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
        // Set image without polluting undo history
        store.state.backgroundImage = img;
        drawCanvasOnly();
        updateReferenceIndicators();
    };
    img.src = dataUrl;
}

if (savedData?.backgroundImageDataUrl) {
    hydrateBackgroundImage(savedData.backgroundImageDataUrl);
}

// Rendering helpers
function resizeAndRender() {
    const rect = canvasStage.getBoundingClientRect();
    renderer.computeMetrics(store.state.room, rect.width || 640, rect.height || 480, zoom);
    zoomFitBtn.textContent = `${Math.round(zoom * 100)}%`;
    drawCanvasOnly();
}

function drawCanvasOnly() {
    renderer.render(store.state, {
        guides: activeGuides,
        measurement,
        hoveredId,
        mode
    });
}

function updateRoomInputsAndMeta() {
    const { width, height } = store.state.room;
    roomWidthInput.value = String(width);
    roomHeightInput.value = String(height);
    const areaSqm = ((width * height) / 10000).toFixed(2);
    roomAreaLabel.textContent = `${areaSqm} מ"ר`;
}

function updateToolbarControls() {
    undoBtn.disabled = !store.canUndo();
    redoBtn.disabled = !store.canRedo();

    const { snapEnabled, gridSnapCm } = store.state.settings;
    snapToggleBtn.classList.toggle('active', snapEnabled);
    gridSnapSelect.value = String(gridSnapCm);

    modeSelectBtn.classList.toggle('active', mode === 'select');
    modeMeasureBtn.classList.toggle('active', mode === 'measure');
    modeMeasureBtn.classList.toggle('measure-active', mode === 'measure');
    canvas.classList.toggle('mode-measure', mode === 'measure');
}

function updateReferenceIndicators() {
    const hasBgImg = Boolean(store.state.backgroundImage);
    const refCount = store.state.referenceFurniture.length;
    const hasRef = hasBgImg || refCount > 0;

    refActiveDot.classList.toggle('active', hasRef);
    referenceBanner.classList.toggle('visible', hasRef);
    if (hasBgImg) {
        referenceBannerText.textContent = 'תמונת רקע פעילה';
    } else if (refCount > 0) {
        referenceBannerText.textContent = `רקע רפרנס: ${refCount} רהיטים`;
    }
    clearRefBtn.disabled = !hasRef;
}

function updateStatusBar() {
    const selected = store.getSelected();
    const showQuick = Boolean(selected && mode === 'select');

    quickRotateBtn.hidden = !showQuick;
    quickLockBtn.hidden = !showQuick;
    quickDuplicateBtn.hidden = !showQuick;
    quickEditBtn.hidden = !showQuick;
    quickDeleteBtn.hidden = !showQuick;

    statusSummaryEl.textContent = '';

    if (mode === 'measure') {
        const pill = document.createElement('span');
        pill.className = 'status-pill measure';
        if (measurement?.type === 'furniture' && measurement.firstId && measurement.secondId) {
            const a = store.getById(measurement.firstId);
            const b = store.getById(measurement.secondId);
            if (a && b) {
                const dist = computeFurnitureDistance(a, b);
                pill.textContent = dist.overlapping
                    ? `חפיפה בין "${a.name}" ל-"${b.name}"`
                    : `מרחק נקי בין "${a.name}" ל-"${b.name}": ${formatDistanceLabel(dist.edgeDistance)}`;
            }
        } else if (measurement?.type === 'furniture' && measurement.firstId) {
            const a = store.getById(measurement.firstId);
            pill.textContent = a ? `נבחר "${a.name}" — לחץ על רהיט שני למדידה` : 'בחר שני רהיטים או גרור סרגל';
        } else if (measurement?.type === 'points' && measurement.p1 && measurement.p2) {
            const dist = computePointDistance(measurement.p1, measurement.p2);
            pill.textContent = `סרגל: ${formatDistanceLabel(dist.distance)} (Δx: ${dist.dx}, Δy: ${dist.dy})`;
        } else {
            pill.textContent = 'מצב מדידה: לחץ על שני רהיטים או גרור קו מדידה חופשי';
        }
        statusSummaryEl.appendChild(pill);
        return;
    }

    if (selected) {
        const eff = getEffectiveSize(selected);
        const pill = document.createElement('span');
        pill.className = 'status-pill';
        pill.appendChild(document.createTextNode(`${selected.name} (`));
        const dimsBdi = document.createElement('bdi');
        dimsBdi.className = 'ltr-num';
        dimsBdi.textContent = `${eff.width}×${eff.height}`;
        pill.appendChild(dimsBdi);
        pill.appendChild(document.createTextNode(' ס"מ'));
        if (selected.rotation) {
            pill.appendChild(document.createTextNode(' · '));
            const rotBdi = document.createElement('bdi');
            rotBdi.className = 'ltr-num';
            rotBdi.textContent = `${selected.rotation}°`;
            pill.appendChild(rotBdi);
        }
        if (selected.isFixed) {
            pill.appendChild(document.createTextNode(' · נעול'));
        }
        pill.appendChild(document.createTextNode(')'));
        statusSummaryEl.appendChild(pill);

        quickLockBtn.textContent = selected.isFixed ? '🔓 שחרר' : '🔒 נעל';
        quickRotateBtn.disabled = selected.isFixed;
    }
}

function renderSidebarList() {
    furnitureCountEl.textContent = `${store.state.furniture.length} פריטים`;
    renderFurnitureList(furnitureListEl, store.state, {
        onSelect: (id) => store.select(id),
        onEdit: (id) => openEditModal(id),
        onDelete: (id) => handleDeleteFurniture(id),
        onToggleLock: (id) => {
            const res = store.toggleLock(id);
            if (res.ok) showToast(res.isFixed ? 'הרהיט ננעל' : 'נעילת הרהיט בוטלה', 'info', 1800);
        },
        onReorder: (fromUi, toUi) => {
            store.reorderByUiIndex(fromUi, toUi);
        },
        onContextMenu: (cx, cy, id) => {
            store.select(id);
            openFurnitureContextMenu(cx, cy, id);
        }
    });
}

function scheduleAutosave() {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
        const res = saveToLocalStorage(store.getSerializableState());
        if (res.ok) {
            const now = new Date();
            const hh = String(now.getHours()).padStart(2, '0');
            const mm = String(now.getMinutes()).padStart(2, '0');
            if (res.warning) {
                autosaveBadge.textContent = `נשמר ללא רקע ${hh}:${mm}`;
                autosaveBadge.className = 'autosave-badge warn';
                showToast(res.warning, 'warning', 3500);
            } else {
                autosaveBadge.textContent = `נשמר ${hh}:${mm}`;
                autosaveBadge.className = 'autosave-badge saved';
            }
        } else {
            autosaveBadge.textContent = 'שגיאת שמירה';
            autosaveBadge.className = 'autosave-badge warn';
        }
    }, 350);
}

// Store subscription
store.subscribe((_state, { reason }) => {
    if (reason === 'drag') {
        drawCanvasOnly();
        updateStatusBar();
        return;
    }

    if (reason === 'room' || reason === 'load' || reason === 'undo' || reason === 'redo') {
        updateRoomInputsAndMeta();
        resizeAndRender();
    } else {
        drawCanvasOnly();
    }

    renderSidebarList();
    updateToolbarControls();
    updateReferenceIndicators();
    updateStatusBar();

    if (reason !== 'select') {
        scheduleAutosave();
    }
});

// Mode handling
function setMode(nextMode) {
    mode = nextMode;
    if (mode === 'select') {
        measurement = null;
        isDrawingRuler = false;
        rulerStartCm = null;
    } else {
        isDragging = false;
        activeGuides = [];
        measurement = null;
    }
    updateToolbarControls();
    updateStatusBar();
    drawCanvasOnly();
}

// Context menus
function hideAllMenus() {
    furnitureContextMenu.classList.remove('open');
    canvasContextMenu.classList.remove('open');
    refPopover.classList.remove('open');
    refMenuBtn.setAttribute('aria-expanded', 'false');
    contextTargetId = null;
}

function openFurnitureContextMenu(clientX, clientY, id) {
    hideAllMenus();
    const item = store.getById(id);
    if (!item) return;
    contextTargetId = id;
    ctxLockText.textContent = item.isFixed ? '🔓 בטל נעילה' : '🔒 נעל רהיט';
    positionContextMenu(furnitureContextMenu, clientX, clientY);
}

function openCanvasContextMenu(clientX, clientY) {
    hideAllMenus();
    positionContextMenu(canvasContextMenu, clientX, clientY);
}

// Modals
function closeModal(modalEl) {
    if (!modalEl) return;
    modalEl.classList.remove('open');
    if (modalEl === editModal) editingFurnitureId = null;
}

function isAnyModalOpen() {
    return document.querySelector('.modal-backdrop.open') !== null;
}

function openEditModal(id) {
    const item = store.getById(id);
    if (!item) return;
    editingFurnitureId = id;
    editNameInput.value = item.name;
    editWidthInput.value = String(item.width);
    editHeightInput.value = String(item.height);
    editColorInput.value = item.color;
    editIsFixedInput.checked = item.isFixed;
    buildColorSwatches(editColorSwatchesEl, item.color, (hex) => {
        editColorInput.value = hex;
        setActiveSwatch(editColorSwatchesEl, hex);
    });
    editModal.classList.add('open');
    editNameInput.focus();
    editNameInput.select();
}

function handleSaveEdit() {
    if (!editingFurnitureId) return;
    const res = store.updateFurniture(editingFurnitureId, {
        name: editNameInput.value,
        width: Number(editWidthInput.value),
        height: Number(editHeightInput.value),
        color: editColorInput.value,
        isFixed: editIsFixedInput.checked
    });
    if (!res.ok) {
        showToast(res.error || 'לא ניתן לשמור שינויים', 'error');
        return;
    }
    closeModal(editModal);
    showToast('הרהיט עודכן בהצלחה', 'success', 2000);
}

function openBulkModal() {
    hideAllMenus();
    updateBulkPreview();
    bulkImportModal.classList.add('open');
    bulkTextarea.focus();
}

function updateBulkPreview() {
    lastBulkParsed = parseBulkInput(bulkTextarea.value, store.state.room);
    renderBulkPreview(bulkPreviewBody, bulkPreviewSummary, confirmBulkImportBtn, lastBulkParsed);
}

function handleConfirmBulkImport() {
    if (lastBulkParsed.validItems.length === 0) return;
    const strategyEl = document.querySelector('input[name="bulkPlacement"]:checked');
    const strategy = strategyEl ? strategyEl.value : 'grid';

    const positions = computePlacementPositions(
        lastBulkParsed.validItems,
        store.state.room,
        strategy,
        store.state.furniture
    );

    const itemsWithPos = lastBulkParsed.validItems.map((item, idx) => ({
        ...item,
        x: positions[idx].x,
        y: positions[idx].y
    }));

    const res = store.addFurnitureBulk(itemsWithPos);
    if (!res.ok) {
        showToast(res.error || 'הייבוא נכשל', 'error');
        return;
    }

    bulkTextarea.value = '';
    updateBulkPreview();
    closeModal(bulkImportModal);
    showToast(`יובאו ${res.count} רהיטים בהצלחה`, 'success');
}

// Core actions
async function handleUpdateRoom() {
    const nextW = Number(roomWidthInput.value);
    const nextH = Number(roomHeightInput.value);
    if (nextW === store.state.room.width && nextH === store.state.room.height) return;

    const hasRef = store.state.referenceFurniture.length > 0 || Boolean(store.state.backgroundImage);
    let clearReference = false;
    if (hasRef) {
        const confirmed = await showConfirmDialog({
            title: 'שינוי גודל החדר',
            message: 'קיים רקע רפרנס פעיל. האם לנקות את רקע הרפרנס כדי למנוע אי-התאמה למידות החדשות?',
            okLabel: 'שנה ונקה רקע'
        });
        if (!confirmed) {
            updateRoomInputsAndMeta();
            return;
        }
        clearReference = true;
    }

    const res = store.setRoomSize(nextW, nextH, { clearReference });
    if (!res.ok) {
        showToast(res.error, 'error', 3600);
        updateRoomInputsAndMeta();
        return;
    }
    showToast(`מידות החדר עודכנו ל-${res.room.width}×${res.room.height} ס"מ`, 'success');
}

function handleAddFurniture() {
    const name = furnitureNameInput.value.trim() || 'רהיט';
    const width = Number(furnitureWidthInput.value);
    const height = Number(furnitureHeightInput.value);

    // Place nicely using cascade-like offset so stacked adds don't completely hide each other
    const offset = (store.state.furniture.length % 6) * 15;
    const res = store.addFurniture({
        name,
        width,
        height,
        x: 20 + offset,
        y: 20 + offset,
        color: selectedAddColor,
        category: selectedCategory
    });

    if (!res.ok) {
        showToast(res.error, 'error', 3200);
        return;
    }

    furnitureNameInput.value = '';
    furnitureNameInput.focus();
    showToast(`נוסף "${res.item.name}"`, 'success', 1800);
}

function handleDeleteFurniture(id) {
    const item = store.getById(id);
    if (!item) return;
    const res = store.deleteFurniture(id);
    if (res.ok) {
        if (measurement?.type === 'furniture' &&
            (measurement.firstId === id || measurement.secondId === id)) {
            measurement = null;
            updateStatusBar();
            drawCanvasOnly();
        }
        showToast(`נמחק "${item.name}"`, 'info', 2000);
    }
}

function handleSaveReference() {
    hideAllMenus();
    const res = store.saveCurrentAsReference();
    if (!res.ok) {
        showToast(res.error, 'error');
        return;
    }
    showToast(`נשמרו ${res.count} רהיטים כרקע רפרנס`, 'success');
}

function handleClearReference() {
    hideAllMenus();
    const res = store.clearReference();
    if (res.ok) showToast('רקע הרפרנס נוקה', 'info');
}

function handleRotateSelected(deltaDeg = 90) {
    const selected = store.getSelected();
    if (!selected) return;
    const res = store.rotateFurniture(selected.id, deltaDeg);
    if (!res.ok && res.error) showToast(res.error, 'error');
}

function handleDuplicateSelected() {
    const selected = store.getSelected();
    if (!selected) return;
    const res = store.duplicateFurniture(selected.id);
    if (res.ok) showToast(`שוכפל "${res.item.name}"`, 'success', 1800);
}

// File inputs
imageUploadInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
        const dataUrl = String(ev.target?.result || '');
        const img = new Image();
        img.onload = () => {
            store.setBackgroundImage(img, dataUrl);
            showToast('תמונת הרקע נטענה בהצלחה', 'success');
        };
        img.onerror = () => showToast('לא ניתן לטעון את קובץ התמונה', 'error');
        img.src = dataUrl;
    };
    reader.readAsDataURL(file);
});

jsonImportInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
        try {
            const parsed = JSON.parse(String(ev.target?.result || ''));
            const validated = validateProjectPayload(parsed);
            if (!validated.ok) {
                showToast(validated.error, 'error');
                return;
            }
            store.loadProjectData(validated.data);
            if (validated.data.backgroundImageDataUrl) {
                hydrateBackgroundImage(validated.data.backgroundImageDataUrl);
            }
            showToast('הפרויקט נטען בהצלחה', 'success');
        } catch {
            showToast('שגיאה בקריאת קובץ JSON', 'error');
        }
    };
    reader.readAsText(file, 'utf-8');
});

bulkFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (ev) => {
        bulkTextarea.value = String(ev.target?.result || '');
        updateBulkPreview();
    };
    reader.readAsText(file, 'utf-8');
});

// Canvas pointer events (mouse + touch)
function getCanvasLocalPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
}

canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    hideAllMenus();

    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);

    if (mode === 'measure') {
        if (hit) {
            if (measurement?.type === 'furniture' && measurement.firstId && !measurement.secondId && measurement.firstId !== hit.id) {
                measurement = { type: 'furniture', firstId: measurement.firstId, secondId: hit.id };
            } else {
                measurement = { type: 'furniture', firstId: hit.id, secondId: null };
            }
            isDrawingRuler = false;
            updateStatusBar();
            drawCanvasOnly();
            return;
        }

        // Start free point-to-point ruler drag
        const clampedStart = {
            x: round1(clamp(roomPt.x, 0, store.state.room.width)),
            y: round1(clamp(roomPt.y, 0, store.state.room.height))
        };
        rulerStartCm = clampedStart;
        isDrawingRuler = true;
        measurement = { type: 'points', p1: clampedStart, p2: clampedStart };
        canvas.setPointerCapture(e.pointerId);
        updateStatusBar();
        drawCanvasOnly();
        return;
    }

    // Select mode
    if (hit) {
        store.select(hit.id);
        if (!hit.isFixed) {
            isDragging = true;
            dragStartSnapshot = store.captureSnapshot();
            dragOffsetCm = { x: roomPt.x - hit.x, y: roomPt.y - hit.y };
            canvas.classList.add('dragging');
            canvas.setPointerCapture(e.pointerId);
        }
    } else {
        store.select(null);
    }
});

canvas.addEventListener('pointermove', (e) => {
    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);

    // Update live cursor readout when inside room
    if (roomPt.x >= 0 && roomPt.x <= store.state.room.width &&
        roomPt.y >= 0 && roomPt.y <= store.state.room.height) {
        cursorCoordsEl.textContent = 'סמן: ';
        const coordBdi = document.createElement('bdi');
        coordBdi.className = 'ltr-num';
        coordBdi.textContent = `${Math.round(roomPt.x)}, ${Math.round(roomPt.y)}`;
        cursorCoordsEl.append(coordBdi, document.createTextNode(' ס"מ'));
    } else {
        cursorCoordsEl.textContent = 'סמן: —';
    }

    if (isDrawingRuler && rulerStartCm) {
        const clampedEnd = {
            x: round1(clamp(roomPt.x, 0, store.state.room.width)),
            y: round1(clamp(roomPt.y, 0, store.state.room.height))
        };
        measurement = { type: 'points', p1: rulerStartCm, p2: clampedEnd };
        updateStatusBar();
        drawCanvasOnly();
        return;
    }

    if (isDragging && store.state.selectedId) {
        const selected = store.getSelected();
        if (!selected) return;
        const rawX = roomPt.x - dragOffsetCm.x;
        const rawY = roomPt.y - dragOffsetCm.y;

        // Holding Shift temporarily disables snapping
        const snapEnabled = store.state.settings.snapEnabled && !e.shiftKey;
        const snapped = computeSnappedPosition(
            rawX,
            rawY,
            selected,
            store.state.furniture,
            store.state.room,
            {
                snapEnabled,
                gridSnapCm: store.state.settings.gridSnapCm
            }
        );

        activeGuides = snapped.guides;
        store.moveFurnitureTransient(selected.id, snapped.x, snapped.y);
        return;
    }

    // Hover highlight
    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    const nextHover = hit ? hit.id : null;
    if (nextHover !== hoveredId) {
        hoveredId = nextHover;
        drawCanvasOnly();
    }
});

function finishPointerInteraction(e) {
    if (isDrawingRuler) {
        isDrawingRuler = false;
        rulerStartCm = null;
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
        return;
    }

    if (isDragging) {
        const draggedId = store.state.selectedId;
        isDragging = false;
        activeGuides = [];
        canvas.classList.remove('dragging');
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
        if (draggedId && dragStartSnapshot) {
            store.commitFurnitureMove(draggedId, dragStartSnapshot);
        }
        dragStartSnapshot = null;
        drawCanvasOnly();
    }
}

canvas.addEventListener('pointerup', finishPointerInteraction);
canvas.addEventListener('pointercancel', finishPointerInteraction);
canvas.addEventListener('pointerleave', () => {
    if (!isDragging && hoveredId !== null) {
        hoveredId = null;
        drawCanvasOnly();
    }
});

canvas.addEventListener('dblclick', (e) => {
    if (mode !== 'select') return;
    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    if (hit) {
        store.select(hit.id);
        openEditModal(hit.id);
    }
});

canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    if (hit) {
        store.select(hit.id);
        openFurnitureContextMenu(e.clientX, e.clientY, hit.id);
    } else {
        openCanvasContextMenu(e.clientX, e.clientY);
    }
});

// Toolbar & button wiring
modeSelectBtn.addEventListener('click', () => setMode('select'));
modeMeasureBtn.addEventListener('click', () => setMode('measure'));
undoBtn.addEventListener('click', () => store.undo());
redoBtn.addEventListener('click', () => store.redo());

snapToggleBtn.addEventListener('click', () => {
    store.updateSettings({ snapEnabled: !store.state.settings.snapEnabled });
});

gridSnapSelect.addEventListener('change', () => {
    store.updateSettings({ gridSnapCm: Number(gridSnapSelect.value) });
});

zoomOutBtn.addEventListener('click', () => {
    zoom = clamp(round1(zoom - 0.15), 0.4, 3.5);
    resizeAndRender();
});

zoomInBtn.addEventListener('click', () => {
    zoom = clamp(round1(zoom + 0.15), 0.4, 3.5);
    resizeAndRender();
});

zoomFitBtn.addEventListener('click', () => {
    zoom = 1;
    resizeAndRender();
});

refMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = !refPopover.classList.contains('open');
    hideAllMenus();
    if (willOpen) {
        refPopover.classList.add('open');
        refMenuBtn.setAttribute('aria-expanded', 'true');
    }
});

saveRefBtn.addEventListener('click', handleSaveReference);
uploadBgBtn.addEventListener('click', () => {
    hideAllMenus();
    imageUploadInput.click();
});
clearRefBtn.addEventListener('click', handleClearReference);
bannerClearRefBtn.addEventListener('click', handleClearReference);

bulkImportBtn.addEventListener('click', openBulkModal);
openBulkImportLink.addEventListener('click', openBulkModal);
exportJsonBtn.addEventListener('click', () => {
    exportProjectJson(store.getSerializableState());
    showToast('קובץ JSON יוצא בהצלחה', 'success', 2000);
});
importJsonBtn.addEventListener('click', () => jsonImportInput.click());
exportPngBtn.addEventListener('click', () => {
    renderer.exportPng(store.state);
    showToast('תמונת PNG יוצאה בהצלחה', 'success', 2000);
});
helpBtn.addEventListener('click', () => helpModal.classList.add('open'));

updateRoomBtn.addEventListener('click', handleUpdateRoom);
addFurnitureBtn.addEventListener('click', handleAddFurniture);

furnitureColorInput.addEventListener('input', () => {
    selectedAddColor = furnitureColorInput.value.toUpperCase();
    selectedCategory = '';
    setActiveCategoryChip(categoryPresetsEl, '');
    setActiveSwatch(colorSwatchesEl, selectedAddColor);
});

editColorInput.addEventListener('input', () => {
    setActiveSwatch(editColorSwatchesEl, editColorInput.value);
});

saveEditBtn.addEventListener('click', handleSaveEdit);
bulkUploadBtn.addEventListener('click', () => bulkFileInput.click());
bulkTextarea.addEventListener('input', updateBulkPreview);
confirmBulkImportBtn.addEventListener('click', handleConfirmBulkImport);

// Status bar quick actions
quickRotateBtn.addEventListener('click', () => handleRotateSelected(90));
quickLockBtn.addEventListener('click', () => {
    const selected = store.getSelected();
    if (selected) store.toggleLock(selected.id);
});
quickDuplicateBtn.addEventListener('click', handleDuplicateSelected);
quickEditBtn.addEventListener('click', () => {
    const selected = store.getSelected();
    if (selected) openEditModal(selected.id);
});
quickDeleteBtn.addEventListener('click', () => {
    const selected = store.getSelected();
    if (selected) handleDeleteFurniture(selected.id);
});

// Context menu actions
furnitureContextMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ctx]');
    if (!btn || !contextTargetId) return;
    const action = btn.dataset.ctx;
    const id = contextTargetId;
    hideAllMenus();

    switch (action) {
        case 'lock':
            store.toggleLock(id);
            break;
        case 'edit':
            openEditModal(id);
            break;
        case 'duplicate': {
            const res = store.duplicateFurniture(id);
            if (res.ok) showToast(`שוכפל "${res.item.name}"`, 'success', 1800);
            break;
        }
        case 'rotate': {
            const res = store.rotateFurniture(id, 90);
            if (!res.ok && res.error) showToast(res.error, 'error');
            break;
        }
        case 'front':
            store.bringToFront(id);
            break;
        case 'forward':
            store.bringForward(id);
            break;
        case 'backward':
            store.sendBackward(id);
            break;
        case 'back':
            store.sendToBack(id);
            break;
        case 'delete':
            handleDeleteFurniture(id);
            break;
    }
});

canvasContextMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-canvas-ctx]');
    if (!btn) return;
    const action = btn.dataset.canvasCtx;
    hideAllMenus();

    switch (action) {
        case 'add':
            furnitureNameInput.focus();
            furnitureNameInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
            break;
        case 'bulk':
            openBulkModal();
            break;
        case 'save-ref':
            handleSaveReference();
            break;
        case 'upload-bg':
            imageUploadInput.click();
            break;
        case 'clear-ref':
            handleClearReference();
            break;
        case 'measure':
            setMode(mode === 'measure' ? 'select' : 'measure');
            break;
        case 'export-png':
            renderer.exportPng(store.state);
            break;
    }
});

// Close buttons & outside clicks
document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const modalId = btn.dataset.closeModal;
        if (modalId === 'confirmModal') {
            resolvePendingConfirm(false);
        } else {
            closeModal(document.getElementById(modalId));
        }
    });
});

document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
        if (e.target !== backdrop) return;
        if (backdrop.id === 'confirmModal') {
            resolvePendingConfirm(false);
        } else {
            closeModal(backdrop);
        }
    });
});

window.addEventListener('click', (e) => {
    if (!furnitureContextMenu.contains(e.target) &&
        !canvasContextMenu.contains(e.target) &&
        !refPopover.contains(e.target) &&
        !refMenuBtn.contains(e.target)) {
        hideAllMenus();
    }
});

// Enter-key helpers inside inputs
for (const input of [roomWidthInput, roomHeightInput]) {
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleUpdateRoom();
    });
}

for (const input of [furnitureNameInput, furnitureWidthInput, furnitureHeightInput]) {
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleAddFurniture();
    });
}

editModal.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        handleSaveEdit();
    }
});

// Layout-independent keyboard shortcuts (e.code works in Hebrew & English!)
document.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
        if (document.getElementById('confirmModal').classList.contains('open')) {
            resolvePendingConfirm(false);
            return;
        }
        const openModal = document.querySelector('.modal-backdrop.open');
        if (openModal) {
            closeModal(openModal);
            return;
        }
        hideAllMenus();
        if (mode === 'measure') {
            setMode('select');
        }
        return;
    }

    if (isAnyModalOpen()) return;

    const tag = e.target?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;

    if (mod && e.code === 'KeyS') {
        e.preventDefault();
        handleSaveReference();
        return;
    }

    if (mod && e.code === 'KeyZ' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) {
            store.redo();
        } else {
            store.undo();
        }
        return;
    }

    if (mod && e.code === 'KeyY' && !isTyping) {
        e.preventDefault();
        store.redo();
        return;
    }

    if (isTyping) return;

    if (mod && e.code === 'KeyL') {
        e.preventDefault();
        const sel = store.getSelected();
        if (sel) {
            const res = store.toggleLock(sel.id);
            if (res.ok) showToast(res.isFixed ? 'הרהיט ננעל' : 'נעילת הרהיט בוטלה', 'info', 1600);
        }
        return;
    }

    if (mod && e.code === 'KeyD') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
    }

    if (mod && e.code === 'BracketRight') {
        e.preventDefault();
        const sel = store.getSelected();
        if (sel) store.bringForward(sel.id);
        return;
    }

    if (mod && e.code === 'BracketLeft') {
        e.preventDefault();
        const sel = store.getSelected();
        if (sel) store.sendBackward(sel.id);
        return;
    }

    if (e.code === 'KeyM' && !mod) {
        e.preventDefault();
        setMode(mode === 'measure' ? 'select' : 'measure');
        return;
    }

    const selected = store.getSelected();
    if (!selected) return;

    if (e.code === 'KeyR' && !mod) {
        e.preventDefault();
        handleRotateSelected(e.shiftKey ? -90 : 90);
        return;
    }

    if (e.code === 'Delete' || e.code === 'Backspace') {
        e.preventDefault();
        handleDeleteFurniture(selected.id);
        return;
    }

    const step = e.shiftKey ? 10 : 1;
    let dx = 0;
    let dy = 0;
    if (e.code === 'ArrowLeft') dx = -step;
    else if (e.code === 'ArrowRight') dx = step;
    else if (e.code === 'ArrowUp') dy = -step;
    else if (e.code === 'ArrowDown') dy = step;

    if (dx !== 0 || dy !== 0) {
        e.preventDefault();
        const res = store.nudgeFurniture(selected.id, dx, dy);
        if (!res.ok && res.error) showToast(res.error, 'error', 1800);
    }
});

// Initialize sidebar selectors & layout
buildCategoryChips(categoryPresetsEl, selectedCategory, (cat) => {
    selectedCategory = cat.id;
    selectedAddColor = cat.color;
    furnitureColorInput.value = cat.color;
    setActiveCategoryChip(categoryPresetsEl, cat.id);
    setActiveSwatch(colorSwatchesEl, cat.color);
});

buildColorSwatches(colorSwatchesEl, selectedAddColor, (hex) => {
    selectedAddColor = hex;
    furnitureColorInput.value = hex;
    setActiveSwatch(colorSwatchesEl, hex);
});

// Responsive canvas sizing
const resizeObserver = new ResizeObserver(() => resizeAndRender());
resizeObserver.observe(canvasStage);

// Initial paint
updateRoomInputsAndMeta();
updateToolbarControls();
updateReferenceIndicators();
renderSidebarList();
updateStatusBar();
resizeAndRender();

if (savedData) {
    autosaveBadge.textContent = 'שוחזר אוטומטית';
    autosaveBadge.className = 'autosave-badge saved';
}
