import { parseBulkInput } from './bulk-import.js';
import { COLOR_PALETTE } from './constants.js';
import {
    clamp,
    computeFurnitureDistance,
    computePixelSnapThreshold,
    computePlacementPositions,
    computePointDistance,
    computeResizedItem,
    computeSnappedPosition,
    findFurnitureAtPoint,
    formatCount,
    formatDistanceLabel,
    getEffectiveSize,
    ltrIsolate,
    round1,
    snapRulerPoint
} from './geometry.js';
import { createIcon } from './icons.js';
import { RoomRenderer } from './renderer.js';
import { RoomStore } from './state.js';
import {
    exportProjectJson,
    loadFromLocalStorage,
    saveToLocalStorage,
    validateProjectPayload
} from './storage.js';
import {
    buildColorSwatches,
    buildPresetGrids,
    closeModal,
    hydrateStaticIcons,
    isAnyModalOpen,
    openModal,
    positionContextMenu,
    positionPopover,
    renderBulkPreview,
    renderFurnitureList,
    resolvePendingConfirm,
    setActiveSwatch,
    showConfirmDialog,
    showToast,
    syncFurnitureListSelection
} from './ui.js';

// Hydrate all static inline SVG icons before any DOM interaction
hydrateStaticIcons();

// Bootstrap persisted state
const savedData = loadFromLocalStorage();
const store = new RoomStore(savedData);

// DOM references
const canvas = document.getElementById('roomCanvas');
const canvasStage = document.getElementById('canvasStage');
const renderer = new RoomRenderer(canvas);

const autosaveIndicator = document.getElementById('autosaveIndicator');
const roomSizeTrigger = document.getElementById('roomSizeTrigger');
const roomSizeLabel = document.getElementById('roomSizeLabel');
const roomSizePopover = document.getElementById('roomSizePopover');
const roomWidthInput = document.getElementById('roomWidth');
const roomHeightInput = document.getElementById('roomHeight');
const roomAreaLabel = document.getElementById('roomAreaLabel');
const updateRoomBtn = document.getElementById('updateRoomBtn');

const modeSelectBtn = document.getElementById('modeSelectBtn');
const modeMeasureBtn = document.getElementById('modeMeasureBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const snapToggleBtn = document.getElementById('snapToggleBtn');
const gridSnapSelect = document.getElementById('gridSnapSelect');
const wallDistToggleBtn = document.getElementById('wallDistToggleBtn');

const refMenuBtn = document.getElementById('refMenuBtn');
const refPopover = document.getElementById('refPopover');
const refActiveDot = document.getElementById('refActiveDot');
const saveRefBtn = document.getElementById('saveRefBtn');
const uploadBgBtn = document.getElementById('uploadBgBtn');
const toggleRefVisibleBtn = document.getElementById('toggleRefVisibleBtn');
const bgOpacityInput = document.getElementById('bgOpacityInput');
const bgOpacityLabel = document.getElementById('bgOpacityLabel');
const bgFitSelect = document.getElementById('bgFitSelect');
const clearRefBtn = document.getElementById('clearRefBtn');

const projectMenuBtn = document.getElementById('projectMenuBtn');
const projectPopover = document.getElementById('projectPopover');
const bulkImportBtn = document.getElementById('bulkImportBtn');
const exportJsonBtn = document.getElementById('exportJsonBtn');
const importJsonBtn = document.getElementById('importJsonBtn');
const clearAllMenuBtn = document.getElementById('clearAllMenuBtn');
const exportPngBtn = document.getElementById('exportPngBtn');
const helpBtn = document.getElementById('helpBtn');
const mobileSidebarToggle = document.getElementById('mobileSidebarToggle');
const sidebar = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebarBackdrop');

const imageUploadInput = document.getElementById('imageUploadInput');
const jsonImportInput = document.getElementById('jsonImportInput');

// Sidebar Add / Presets / Inspector
const addPanel = document.getElementById('addPanel');
const tabPresetsBtn = document.getElementById('tabPresetsBtn');
const tabCustomBtn = document.getElementById('tabCustomBtn');
const presetsPane = document.getElementById('presetsPane');
const customPane = document.getElementById('customPane');
const presetsFurnitureGrid = document.getElementById('presetsFurnitureGrid');
const presetsFixturesGrid = document.getElementById('presetsFixturesGrid');

const addFurnitureForm = document.getElementById('addFurnitureForm');
const furnitureNameInput = document.getElementById('furnitureName');
const furnitureWidthInput = document.getElementById('furnitureWidth');
const furnitureHeightInput = document.getElementById('furnitureHeight');
const colorSwatchesEl = document.getElementById('colorSwatches');
const furnitureColorInput = document.getElementById('furnitureColor');
const addFormError = document.getElementById('addFormError');

const inspectorPanel = document.getElementById('inspectorPanel');
const inspectorCloseBtn = document.getElementById('inspectorCloseBtn');
const inspectorForm = document.getElementById('inspectorForm');
const inspNameInput = document.getElementById('inspName');
const inspWidthInput = document.getElementById('inspWidth');
const inspHeightInput = document.getElementById('inspHeight');
const inspXInput = document.getElementById('inspX');
const inspYInput = document.getElementById('inspY');
const inspRotateCcwBtn = document.getElementById('inspRotateCcwBtn');
const inspRotateCwBtn = document.getElementById('inspRotateCwBtn');
const inspColorSwatchesEl = document.getElementById('inspColorSwatches');
const inspColorInput = document.getElementById('inspColor');
const inspError = document.getElementById('inspError');
const inspLockBtn = document.getElementById('inspLockBtn');
const inspDuplicateBtn = document.getElementById('inspDuplicateBtn');
const inspDeleteBtn = document.getElementById('inspDeleteBtn');
const inspFrontBtn = document.getElementById('inspFrontBtn');
const inspForwardBtn = document.getElementById('inspForwardBtn');
const inspBackwardBtn = document.getElementById('inspBackwardBtn');
const inspBackBtn = document.getElementById('inspBackBtn');

// Layers
const furnitureCountEl = document.getElementById('furnitureCount');
const layersClearAllBtn = document.getElementById('layersClearAllBtn');
const referenceBanner = document.getElementById('referenceBanner');
const referenceBannerText = document.getElementById('referenceBannerText');
const bannerToggleVisBtn = document.getElementById('bannerToggleVisBtn');
const bannerClearRefBtn = document.getElementById('bannerClearRefBtn');
const furnitureListEl = document.getElementById('furnitureList');

// Stage overlays & Status bar
const measureBanner = document.getElementById('measureBanner');
const measureBannerText = document.getElementById('measureBannerText');
const exitMeasureBtn = document.getElementById('exitMeasureBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomFitBtn = document.getElementById('zoomFitBtn');
const zoomFitValueEl = zoomFitBtn.querySelector('bdi') || zoomFitBtn;
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomResetFitBtn = document.getElementById('zoomResetFitBtn');

const cursorCoordsValEl = document.getElementById('cursorCoordsVal');
const statusSummaryEl = document.getElementById('statusSummary');
const statusShortcutHintEl = document.getElementById('statusShortcutHint');

// Modals
const editModal = document.getElementById('editModal');
const editForm = document.getElementById('editForm');
const editNameInput = document.getElementById('editName');
const editWidthInput = document.getElementById('editWidth');
const editHeightInput = document.getElementById('editHeight');
const editRotInfo = document.getElementById('editRotInfo');
const editColorSwatchesEl = document.getElementById('editColorSwatches');
const editColorInput = document.getElementById('editColor');
const editIsFixedInput = document.getElementById('editIsFixed');
const editFormError = document.getElementById('editFormError');

const bulkImportModal = document.getElementById('bulkImportModal');
const bulkSampleBtn = document.getElementById('bulkSampleBtn');
const bulkUploadBtn = document.getElementById('bulkUploadBtn');
const bulkFileInput = document.getElementById('bulkFileInput');
const bulkTextarea = document.getElementById('bulkTextarea');
const bulkPreviewSummary = document.getElementById('bulkPreviewSummary');
const bulkPreviewBody = document.getElementById('bulkPreviewBody');
const confirmBulkImportBtn = document.getElementById('confirmBulkImportBtn');

const helpModal = document.getElementById('helpModal');

// Context menus
const furnitureContextMenu = document.getElementById('furnitureContextMenu');
const canvasContextMenu = document.getElementById('canvasContextMenu');
const ctxLockIcon = document.getElementById('ctxLockIcon');
const ctxLockLabel = document.getElementById('ctxLockLabel');

// Interactive state
let mode = 'select'; // 'select' | 'measure'
let zoom = 1;
let selectedAddColor = COLOR_PALETTE[0];
let editingFurnitureId = null;
let contextTargetId = null;
let lastCanvasContextRoomPt = null;
let hoveredId = null;
let cursorCm = null;
let activeGuides = [];
let measurement = null; // { type: 'furniture', firstId, secondId } | { type: 'points', p1, p2 }
let measurePreview = null; // { fromId, toId?, toPointCm? }

// Pointer & gesture state
let isDragging = false;
let isResizing = false;
let activeResizeHandle = null;
let dragOffsetCm = { x: 0, y: 0 };
let dragStartSnapshot = null;
let lockedDragNotified = false;
let pendingLockedHitId = null;
let pendingLockedStartPx = null;

// Pan / Spacebar / Multi-touch state
let isSpaceDown = false;
let isPanning = false;
let panStartClient = { x: 0, y: 0 };
let panStartScroll = { left: 0, top: 0 };
const activePointers = new Map();
let pinchState = null;

// Measure click-vs-drag state
let measureDownInfo = null; // { pointerId, startPx, startPy, startRoomPt, hitId, dragged }

let lastBulkParsed = { rows: [], validItems: [], invalidCount: 0 };
let autosaveTimer = null;
let submittedViaEnter = false;

const BULK_SAMPLE_TEXT = [
    'ספה תלת-מושבית, 220, 90, סלון',
    'שולחן קפה; 110; 60; #EAD5B7',
    'כורסה, 85, 85, סלון',
    'ארון בגדים, 160, 60, אחסון, כן'
].join('\n');

// Restore background image from saved dataUrl if present
function hydrateBackgroundImage(dataUrl) {
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
        store.state.backgroundImage = img;
        drawCanvasOnly();
        updateReferenceIndicators();
    };
    img.src = dataUrl;
}

if (savedData?.backgroundImageDataUrl) {
    hydrateBackgroundImage(savedData.backgroundImageDataUrl);
}

// Inline error helper
function setInlineError(el, msg) {
    if (!el) return;
    if (msg) {
        el.textContent = msg;
        el.hidden = false;
    } else {
        el.textContent = '';
        el.hidden = true;
    }
}

function setButtonIconAndLabel(btn, iconName, labelText, iconSize = 14) {
    btn.textContent = '';
    btn.appendChild(createIcon(iconName, iconSize));
    const span = document.createElement('span');
    span.textContent = labelText;
    btn.appendChild(span);
}

// Rendering helpers
function resizeAndRender() {
    const innerW = canvasStage.clientWidth || 640;
    const innerH = canvasStage.clientHeight || 480;
    renderer.computeMetrics(store.state.room, innerW, innerH, zoom);
    zoomFitValueEl.textContent = `${Math.round(zoom * 100)}%`;
    drawCanvasOnly();
}

function drawCanvasOnly() {
    const selected = store.getSelected();
    renderer.render(store.state, {
        guides: activeGuides,
        measurement,
        measurePreview,
        hoveredId,
        mode,
        cursorCm,
        resizingId: isResizing && selected ? selected.id : null
    });
}

function setZoomAnchored(nextZoom, anchorClientX = null, anchorClientY = null) {
    const clampedZoom = clamp(Math.round(nextZoom * 100) / 100, 0.4, 3.5);
    if (clampedZoom === zoom) return;

    const stageRect = canvasStage.getBoundingClientRect();
    const canvasRectBefore = canvas.getBoundingClientRect();
    let anchorRoomPt = null;
    let relClientX = stageRect.width / 2;
    let relClientY = stageRect.height / 2;

    if (anchorClientX !== null && anchorClientY !== null) {
        relClientX = anchorClientX - stageRect.left;
        relClientY = anchorClientY - stageRect.top;
        anchorRoomPt = renderer.canvasPxToRoomCm(
            anchorClientX - canvasRectBefore.left,
            anchorClientY - canvasRectBefore.top
        );
    }

    zoom = clampedZoom;
    resizeAndRender();

    if (anchorRoomPt) {
        const nextCanvasPx = renderer.roomCmToCanvasPx(anchorRoomPt.x, anchorRoomPt.y);
        const canvasRectAfter = canvas.getBoundingClientRect();
        const currentOffsetInStageX = canvasRectAfter.left - stageRect.left + canvasStage.scrollLeft;
        const currentOffsetInStageY = canvasRectAfter.top - stageRect.top + canvasStage.scrollTop;
        canvasStage.scrollLeft = currentOffsetInStageX + nextCanvasPx.x - relClientX;
        canvasStage.scrollTop = currentOffsetInStageY + nextCanvasPx.y - relClientY;
    }
}

// Popovers & menus
function closeAllPopovers() {
    for (const [menu, trigger] of [
        [roomSizePopover, roomSizeTrigger],
        [refPopover, refMenuBtn],
        [projectPopover, projectMenuBtn]
    ]) {
        menu.classList.remove('open');
        trigger.setAttribute('aria-expanded', 'false');
    }
}

function hideAllMenus() {
    furnitureContextMenu.classList.remove('open');
    canvasContextMenu.classList.remove('open');
    closeAllPopovers();
    contextTargetId = null;
}

function togglePopover(menu, trigger) {
    const willOpen = !menu.classList.contains('open');
    hideAllMenus();
    if (willOpen) {
        menu.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        positionPopover(menu, trigger);
    }
}

// Mobile sidebar drawer
function setMobileSidebarOpen(open) {
    sidebar.classList.toggle('mobile-open', open);
    sidebarBackdrop.classList.toggle('open', open);
    mobileSidebarToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
}

// Sidebar Add Tabs
function switchAddTab(tab) {
    const isPresets = tab === 'presets';
    tabPresetsBtn.classList.toggle('active', isPresets);
    tabPresetsBtn.setAttribute('aria-selected', isPresets ? 'true' : 'false');
    tabCustomBtn.classList.toggle('active', !isPresets);
    tabCustomBtn.setAttribute('aria-selected', !isPresets ? 'true' : 'false');
    presetsPane.hidden = !isPresets;
    customPane.hidden = isPresets;
    if (!isPresets) {
        setInlineError(addFormError, '');
        furnitureNameInput.focus();
    }
}

// Sync UI sections
function updateRoomInputsAndMeta() {
    const { width, height } = store.state.room;
    roomWidthInput.value = String(width);
    roomHeightInput.value = String(height);
    roomSizeLabel.textContent = `${width}×${height}`;
    const areaSqm = ((width * height) / 10000).toFixed(2);
    roomAreaLabel.textContent = `${areaSqm} מ"ר`;
    syncRoomDirtyState();
}

function syncRoomDirtyState() {
    const nextW = Number(roomWidthInput.value);
    const nextH = Number(roomHeightInput.value);
    const dirty = Number.isFinite(nextW) && Number.isFinite(nextH) &&
        (nextW !== store.state.room.width || nextH !== store.state.room.height);
    updateRoomBtn.disabled = !dirty;
    updateRoomBtn.classList.toggle('dirty-btn', dirty);
}

function updateToolbarControls() {
    const canUndo = store.canUndo();
    const canRedo = store.canRedo();
    undoBtn.disabled = !canUndo;
    redoBtn.disabled = !canRedo;
    const undoLabel = store.getUndoLabel();
    const redoLabel = store.getRedoLabel();
    undoBtn.title = undoLabel ? `בטל: ${undoLabel} (Ctrl+Z)` : 'בטל פעולה (Ctrl+Z)';
    redoBtn.title = redoLabel ? `בצע מחדש: ${redoLabel} (Ctrl+Y)` : 'בצע מחדש (Ctrl+Y)';

    const { snapEnabled, gridSnapCm, showWallDistances } = store.state.settings;
    snapToggleBtn.classList.toggle('active', snapEnabled);
    snapToggleBtn.setAttribute('aria-pressed', snapEnabled ? 'true' : 'false');
    gridSnapSelect.value = String(gridSnapCm);
    gridSnapSelect.disabled = !snapEnabled;

    wallDistToggleBtn.classList.toggle('active', showWallDistances);
    wallDistToggleBtn.setAttribute('aria-pressed', showWallDistances ? 'true' : 'false');

    const isMeasure = mode === 'measure';
    modeSelectBtn.classList.toggle('active', !isMeasure);
    modeSelectBtn.setAttribute('aria-pressed', !isMeasure ? 'true' : 'false');
    modeMeasureBtn.classList.toggle('active', isMeasure);
    modeMeasureBtn.classList.toggle('measure-active', isMeasure);
    modeMeasureBtn.setAttribute('aria-pressed', isMeasure ? 'true' : 'false');
    measureBanner.hidden = !isMeasure;

    clearAllMenuBtn.disabled = store.state.furniture.length === 0;
    layersClearAllBtn.disabled = store.state.furniture.length === 0;
}

function updateReferenceIndicators() {
    const hasBgImg = Boolean(store.state.backgroundImage);
    const refCount = store.state.referenceFurniture.length;
    const hasRef = hasBgImg || refCount > 0;
    const visible = store.state.settings.referenceVisible !== false;
    const opacity = store.state.settings.backgroundOpacity ?? 0.35;
    const fit = store.state.settings.backgroundFit || 'contain';

    refActiveDot.classList.toggle('active', hasRef && visible);
    referenceBanner.classList.toggle('visible', hasRef);

    if (hasBgImg && refCount > 0) {
        referenceBannerText.textContent = `ייחוס: תמונה + ${formatCount(refCount, 'רהיט', 'רהיטים')}`;
    } else if (hasBgImg) {
        referenceBannerText.textContent = visible ? 'תמונת ייחוס פעילה' : 'תמונת ייחוס מוסתרת';
    } else if (refCount > 0) {
        const prefix = visible ? 'שכבת ייחוס' : 'ייחוס מוסתר';
        referenceBannerText.textContent = `${prefix}: ${formatCount(refCount, 'רהיט', 'רהיטים')}`;
    }

    const eyeIconName = visible ? 'eye' : 'eyeOff';
    const visLabel = visible ? 'הסתר שכבת ייחוס' : 'הצג שכבת ייחוס';
    setButtonIconAndLabel(toggleRefVisibleBtn, eyeIconName, visLabel, 15);
    toggleRefVisibleBtn.disabled = !hasRef;

    bannerToggleVisBtn.textContent = '';
    bannerToggleVisBtn.appendChild(createIcon(eyeIconName, 14));
    bannerToggleVisBtn.title = visLabel;
    bannerToggleVisBtn.setAttribute('aria-label', visLabel);

    bgOpacityInput.value = String(opacity);
    bgOpacityLabel.textContent = `${Math.round(opacity * 100)}%`;
    bgFitSelect.value = fit;
    clearRefBtn.disabled = !hasRef;
}

function syncContextualSidebar() {
    const selected = store.getSelected();
    if (!selected) {
        addPanel.hidden = false;
        inspectorPanel.hidden = true;
        setInlineError(inspError, '');
        return;
    }

    addPanel.hidden = true;
    inspectorPanel.hidden = false;
    syncInspectorFields(selected);
}

function syncInspectorFields(item) {
    const activeEl = document.activeElement;
    if (activeEl !== inspNameInput) inspNameInput.value = item.name;

    const eff = getEffectiveSize(item);
    if (activeEl !== inspWidthInput) inspWidthInput.value = String(eff.width);
    if (activeEl !== inspHeightInput) inspHeightInput.value = String(eff.height);
    if (activeEl !== inspXInput) inspXInput.value = String(item.x);
    if (activeEl !== inspYInput) inspYInput.value = String(item.y);

    inspColorInput.value = item.color;
    setActiveSwatch(inspColorSwatchesEl, item.color);

    const locked = item.isFixed;
    inspWidthInput.disabled = locked;
    inspHeightInput.disabled = locked;
    inspXInput.disabled = locked;
    inspYInput.disabled = locked;
    inspRotateCcwBtn.disabled = locked;
    inspRotateCwBtn.disabled = locked;

    setButtonIconAndLabel(inspLockBtn, locked ? 'unlock' : 'lock', locked ? 'בטל נעילה' : 'נעל', 14);
    inspLockBtn.classList.toggle('locked-active', locked);

    const idx = store.state.furniture.findIndex(f => f.id === item.id);
    const isTop = idx === store.state.furniture.length - 1;
    const isBottom = idx <= 0;
    inspFrontBtn.disabled = isTop;
    inspForwardBtn.disabled = isTop;
    inspBackwardBtn.disabled = isBottom;
    inspBackBtn.disabled = isBottom;
}

function updateStatusBar() {
    const selected = store.getSelected();
    statusSummaryEl.textContent = '';

    if (mode === 'measure') {
        const chip = document.createElement('span');
        chip.className = 'status-chip measure';
        if (measurement?.type === 'furniture' && measurement.firstId && measurement.secondId) {
            const a = store.getById(measurement.firstId);
            const b = store.getById(measurement.secondId);
            if (a && b) {
                const dist = computeFurnitureDistance(a, b);
                chip.textContent = dist.overlapping
                    ? `חפיפה בין "${a.name}" ל-"${b.name}"`
                    : `מרחק נקי: ${formatDistanceLabel(dist.edgeDistance)}`;
                measureBannerText.textContent = dist.overlapping
                    ? `חפיפה בין "${a.name}" ל-"${b.name}"`
                    : `מרחק נקי בין "${a.name}" ל-"${b.name}": ${formatDistanceLabel(dist.edgeDistance)}`;
            }
        } else if (measurement?.type === 'furniture' && measurement.firstId) {
            const a = store.getById(measurement.firstId);
            const msg = a ? `נבחר "${a.name}" — לחץ על רהיט שני למדידה` : 'בחר שני רהיטים או גרור סרגל חופשי';
            chip.textContent = msg;
            measureBannerText.textContent = msg;
        } else if (measurement?.type === 'points' && measurement.p1 && measurement.p2) {
            const dist = computePointDistance(measurement.p1, measurement.p2);
            chip.appendChild(document.createTextNode(`סרגל: ${formatDistanceLabel(dist.distance)} (`));
            const deltaBdi = document.createElement('bdi');
            deltaBdi.className = 'ltr-num';
            deltaBdi.textContent = `Δx: ${dist.dx}, Δy: ${dist.dy}`;
            chip.append(deltaBdi, document.createTextNode(')'));
            measureBannerText.textContent = `סרגל: ${formatDistanceLabel(dist.distance)}`;
        } else {
            chip.textContent = 'מצב מדידה';
            measureBannerText.textContent = 'מצב מדידה — לחץ על שני רהיטים או גרור סרגל חופשי';
        }
        statusSummaryEl.appendChild(chip);
        statusShortcutHintEl.textContent = 'Shift ליישור 45°/90° · Esc ליציאה';
        return;
    }

    if (selected) {
        const eff = getEffectiveSize(selected);
        const chip = document.createElement('span');
        chip.className = 'status-chip';
        chip.appendChild(document.createTextNode(`${selected.name} (`));
        const dimsBdi = document.createElement('bdi');
        dimsBdi.className = 'ltr-num';
        dimsBdi.textContent = `${eff.width}×${eff.height}`;
        chip.append(dimsBdi, document.createTextNode(' ס"מ'));
        if (selected.rotation) {
            chip.appendChild(document.createTextNode(' · '));
            const rotBdi = document.createElement('bdi');
            rotBdi.className = 'ltr-num';
            rotBdi.textContent = `${selected.rotation}°`;
            chip.appendChild(rotBdi);
        }
        if (selected.isFixed) {
            chip.appendChild(document.createTextNode(' · נעול'));
        }
        chip.appendChild(document.createTextNode(')'));
        statusSummaryEl.appendChild(chip);
        statusShortcutHintEl.textContent = selected.isFixed
            ? 'Ctrl+L לביטול נעילה'
            : 'R סיבוב · חיצים להזזה · Shift לביטול הצמדה';
        return;
    }

    statusShortcutHintEl.textContent = 'Space+גרירה להזזת לוח · Ctrl+גלגלת לזום · M מדידה';
}

function renderSidebarList() {
    furnitureCountEl.textContent = formatCount(store.state.furniture.length, 'רהיט', 'רהיטים');
    renderFurnitureList(furnitureListEl, store.state, {
        onSelect: (id) => store.select(id),
        onEdit: (id) => openEditModal(id),
        onDelete: (id) => handleDeleteFurniture(id),
        onToggleLock: (id) => {
            const res = store.toggleLock(id);
            if (res.ok) showToast(res.isFixed ? 'הפריט ננעל' : 'הנעילה בוטלה', 'info', 1800);
        },
        onReorder: (fromUi, toUi) => {
            store.reorderByUiIndex(fromUi, toUi);
        },
        onContextMenu: (cx, cy, id) => {
            store.select(id);
            openFurnitureContextMenu(cx, cy, id);
        },
        onStarterPreset: (preset) => handleAddPreset(preset),
        onOpenBulk: () => openBulkModal()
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
                autosaveIndicator.textContent = `נשמר ללא רקע ${hh}:${mm}`;
                autosaveIndicator.className = 'autosave-indicator warn';
                showToast(res.warning, 'warning', 3500);
            } else {
                autosaveIndicator.textContent = `נשמר ${hh}:${mm}`;
                autosaveIndicator.className = 'autosave-indicator saved';
            }
        } else {
            autosaveIndicator.textContent = 'שגיאת שמירה';
            autosaveIndicator.className = 'autosave-indicator warn';
        }
    }, 350);
}

// Store subscription with fast paths
store.subscribe((_state, { reason }) => {
    if (reason === 'drag' || reason === 'resize') {
        drawCanvasOnly();
        updateStatusBar();
        const sel = store.getSelected();
        if (sel && !inspectorPanel.hidden) {
            syncInspectorFields(sel);
        }
        return;
    }

    if (reason === 'select') {
        syncFurnitureListSelection(furnitureListEl, store.state.selectedId);
        syncContextualSidebar();
        updateStatusBar();
        drawCanvasOnly();
        return;
    }

    if (reason === 'room' || reason === 'load' || reason === 'undo' || reason === 'redo') {
        updateRoomInputsAndMeta();
        resizeAndRender();
    } else {
        drawCanvasOnly();
    }

    renderSidebarList();
    syncContextualSidebar();
    updateToolbarControls();
    updateReferenceIndicators();
    updateStatusBar();

    scheduleAutosave();
});

// Mode handling
function setMode(nextMode) {
    mode = nextMode;
    isDragging = false;
    isResizing = false;
    activeResizeHandle = null;
    activeGuides = [];
    measurePreview = null;
    measureDownInfo = null;
    if (mode === 'select') {
        measurement = null;
    } else {
        measurement = null;
    }
    updateToolbarControls();
    updateStatusBar();
    updateCanvasCursor(null);
    drawCanvasOnly();
}

// Context menus
function openFurnitureContextMenu(clientX, clientY, id) {
    hideAllMenus();
    const item = store.getById(id);
    if (!item) return;
    contextTargetId = id;

    ctxLockIcon.textContent = '';
    ctxLockIcon.appendChild(createIcon(item.isFixed ? 'unlock' : 'lock', 15));
    ctxLockLabel.textContent = item.isFixed ? 'בטל נעילה' : 'נעל פריט';

    const idx = store.state.furniture.findIndex(f => f.id === id);
    const isTop = idx === store.state.furniture.length - 1;
    const isBottom = idx <= 0;

    const rotateBtn = furnitureContextMenu.querySelector('[data-ctx="rotate"]');
    const frontBtn = furnitureContextMenu.querySelector('[data-ctx="front"]');
    const forwardBtn = furnitureContextMenu.querySelector('[data-ctx="forward"]');
    const backwardBtn = furnitureContextMenu.querySelector('[data-ctx="backward"]');
    const backBtn = furnitureContextMenu.querySelector('[data-ctx="back"]');
    if (rotateBtn) rotateBtn.disabled = item.isFixed;
    if (frontBtn) frontBtn.disabled = isTop;
    if (forwardBtn) forwardBtn.disabled = isTop;
    if (backwardBtn) backwardBtn.disabled = isBottom;
    if (backBtn) backBtn.disabled = isBottom;

    positionContextMenu(furnitureContextMenu, clientX, clientY);
}

function openCanvasContextMenu(clientX, clientY, roomPt = null) {
    hideAllMenus();
    lastCanvasContextRoomPt = roomPt;

    const hasRef = store.state.referenceFurniture.length > 0 || Boolean(store.state.backgroundImage);
    const hasItems = store.state.furniture.length > 0;
    const clearRefItem = canvasContextMenu.querySelector('[data-canvas-ctx="clear-ref"]');
    const saveRefItem = canvasContextMenu.querySelector('[data-canvas-ctx="save-ref"]');
    const clearAllItem = canvasContextMenu.querySelector('[data-canvas-ctx="clear-all"]');
    if (clearRefItem) clearRefItem.disabled = !hasRef;
    if (saveRefItem) saveRefItem.disabled = !hasItems;
    if (clearAllItem) clearAllItem.disabled = !hasItems;

    positionContextMenu(canvasContextMenu, clientX, clientY);
}

// Edit modal
function openEditModal(id) {
    const item = store.getById(id);
    if (!item) return;
    editingFurnitureId = id;
    const eff = getEffectiveSize(item);
    editNameInput.value = item.name;
    editWidthInput.value = String(eff.width);
    editHeightInput.value = String(eff.height);
    editColorInput.value = item.color;
    editIsFixedInput.checked = item.isFixed;
    setInlineError(editFormError, '');

    if (item.rotation) {
        editRotInfo.textContent = `הפריט מסובב ב-${ltrIsolate(`${item.rotation}°`)} — המידות המוצגות הן רוחב ועומק בפועל.`;
        editRotInfo.hidden = false;
    } else {
        editRotInfo.hidden = true;
    }

    buildColorSwatches(editColorSwatchesEl, item.color, (hex) => {
        editColorInput.value = hex;
        setActiveSwatch(editColorSwatchesEl, hex);
    });
    openModal(editModal, editNameInput);
    editNameInput.select();
}

function handleSaveEdit(e) {
    if (e) e.preventDefault();
    if (!editingFurnitureId) return;
    const item = store.getById(editingFurnitureId);
    if (!item) return;

    const effW = Number(editWidthInput.value);
    const effH = Number(editHeightInput.value);
    const swapped = item.rotation === 90 || item.rotation === 270;

    const res = store.updateFurniture(editingFurnitureId, {
        name: editNameInput.value,
        width: swapped ? effH : effW,
        height: swapped ? effW : effH,
        color: editColorInput.value,
        isFixed: editIsFixedInput.checked
    });

    if (!res.ok) {
        setInlineError(editFormError, res.error || 'לא ניתן לשמור שינויים');
        return;
    }
    editingFurnitureId = null;
    closeModal(editModal);
    showToast('הפריט עודכן בהצלחה', 'success', 2000);
}

// Bulk import modal
function openBulkModal() {
    hideAllMenus();
    updateBulkPreview();
    openModal(bulkImportModal, bulkTextarea);
}

function updateBulkPreview() {
    const raw = bulkTextarea.value;
    const trimmed = raw.trim();
    const isJson = trimmed.startsWith('[') || trimmed.startsWith('{');
    bulkTextarea.classList.toggle('json-mode', isJson);

    lastBulkParsed = parseBulkInput(raw, store.state.room);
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
    showToast(`יובאו ${formatCount(res.count, 'רהיט', 'רהיטים')} בהצלחה`, 'success');
}

// Core actions
async function handleUpdateRoom() {
    const nextW = Number(roomWidthInput.value);
    const nextH = Number(roomHeightInput.value);
    if (nextW === store.state.room.width && nextH === store.state.room.height) {
        closeAllPopovers();
        return;
    }

    const hasRef = store.state.referenceFurniture.length > 0 || Boolean(store.state.backgroundImage);
    let clearReference = false;
    if (hasRef) {
        closeAllPopovers();
        const confirmed = await showConfirmDialog({
            title: 'שינוי גודל החדר',
            message: 'קיימת שכבת ייחוס פעילה. האם להסיר אותה כדי למנוע אי-התאמה למידות החדשות?',
            okLabel: 'עדכן והסר ייחוס'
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
    closeAllPopovers();
    showToast(`מידות החדר עודכנו ל-${ltrIsolate(`${res.room.width}×${res.room.height}`)} ס"מ`, 'success');
}

function handleAddPreset(preset, explicitPos = null) {
    let pos = explicitPos;
    if (!pos) {
        const placements = computePlacementPositions(
            [{ width: preset.width, height: preset.height, rotation: 0 }],
            store.state.room,
            'grid',
            store.state.furniture
        );
        pos = placements[0];
    }

    const res = store.addFurniture({
        name: preset.name,
        width: preset.width,
        height: preset.height,
        x: pos.x,
        y: pos.y,
        color: preset.color,
        category: preset.category || '',
        shape: preset.shape || '',
        isFixed: Boolean(preset.isFixed)
    });

    if (!res.ok) {
        showToast(res.error, 'error', 3200);
        return;
    }
    showToast(`נוסף "${res.item.name}"`, 'success', 1800);
    if (window.innerWidth <= 900) {
        setMobileSidebarOpen(false);
    }
}

function handleAddFurnitureSubmit(e) {
    e.preventDefault();
    const viaEnter = submittedViaEnter;
    submittedViaEnter = false;

    const name = furnitureNameInput.value.trim() || 'רהיט';
    const width = Number(furnitureWidthInput.value);
    const height = Number(furnitureHeightInput.value);

    let pos;
    if (lastCanvasContextRoomPt) {
        pos = lastCanvasContextRoomPt;
        lastCanvasContextRoomPt = null;
    } else {
        pos = computePlacementPositions(
            [{ width, height, rotation: 0 }],
            store.state.room,
            'grid',
            store.state.furniture
        )[0];
    }

    const res = store.addFurniture({
        name,
        width,
        height,
        x: pos.x,
        y: pos.y,
        color: selectedAddColor
    });

    if (!res.ok) {
        setInlineError(addFormError, res.error || 'לא ניתן להוסיף את הפריט');
        return;
    }

    setInlineError(addFormError, '');
    furnitureNameInput.value = '';
    if (viaEnter) {
        furnitureNameInput.focus();
    } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
    }
    showToast(`נוסף "${res.item.name}"`, 'success', 1800);
}

function handleInspectorFieldCommit() {
    const selected = store.getSelected();
    if (!selected) return;

    const nextName = inspNameInput.value.trim() || 'רהיט';
    if (selected.isFixed) {
        if (nextName !== selected.name) {
            store.updateFurniture(selected.id, { name: nextName });
        }
        setInlineError(inspError, '');
        return;
    }

    const effW = Number(inspWidthInput.value);
    const effH = Number(inspHeightInput.value);
    const nextX = Number(inspXInput.value);
    const nextY = Number(inspYInput.value);
    const swapped = selected.rotation === 90 || selected.rotation === 270;

    const res = store.updateFurniture(selected.id, {
        name: nextName,
        width: swapped ? effH : effW,
        height: swapped ? effW : effH,
        x: Number.isFinite(nextX) ? nextX : selected.x,
        y: Number.isFinite(nextY) ? nextY : selected.y
    });

    if (!res.ok) {
        setInlineError(inspError, res.error || 'ערך לא תקין');
        syncInspectorFields(selected);
        return;
    }
    setInlineError(inspError, '');
}

function handleDeleteFurniture(id) {
    const item = store.getById(id);
    if (!item) return;
    const res = store.deleteFurniture(id);
    if (res.ok) {
        if (measurement?.type === 'furniture' &&
            (measurement.firstId === id || measurement.secondId === id)) {
            measurement = null;
            measurePreview = null;
            updateStatusBar();
            drawCanvasOnly();
        }
        showToast(`נמחק "${item.name}"`, 'info', 2000);
    }
}

async function handleClearAllFurniture() {
    hideAllMenus();
    if (store.state.furniture.length === 0) return;
    const count = store.state.furniture.length;
    const confirmed = await showConfirmDialog({
        title: 'ניקוי החדר',
        message: `להסיר את כל ${formatCount(count, 'הפריט', 'הפריטים')} מהחדר? ניתן לבטל את הפעולה עם Ctrl+Z.`,
        okLabel: 'נקה הכל',
        danger: true
    });
    if (!confirmed) return;

    const res = store.clearAllFurniture();
    if (res.ok) {
        measurement = null;
        measurePreview = null;
        showToast(`החדר נוקה (${formatCount(res.count, 'פריט', 'פריטים')})`, 'info');
    }
}

function handleSaveReference() {
    hideAllMenus();
    const res = store.saveCurrentAsReference();
    if (!res.ok) {
        showToast(res.error, 'error');
        return;
    }
    showToast(`נשמרו ${formatCount(res.count, 'רהיט', 'רהיטים')} כשכבת ייחוס`, 'success');
}

function handleClearReference() {
    hideAllMenus();
    const res = store.clearReference();
    if (res.ok) showToast('שכבת הייחוס הוסרה', 'info');
}

function handleUndo() {
    const res = store.undo();
    if (res.ok && res.label) {
        showToast(`בוטל: ${res.label}`, 'info', 1800);
    }
}

function handleRedo() {
    const res = store.redo();
    if (res.ok && res.label) {
        showToast(`בוצע מחדש: ${res.label}`, 'info', 1800);
    }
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

// Dynamic cursor helper
function updateCanvasCursor(handleHit = null, itemHit = null) {
    if (isPanning) {
        canvas.style.cursor = 'grabbing';
        return;
    }
    if (isSpaceDown) {
        canvas.style.cursor = 'grab';
        return;
    }
    if (mode === 'measure') {
        canvas.style.cursor = 'crosshair';
        return;
    }
    if (isResizing) return;
    if (isDragging) {
        canvas.style.cursor = 'grabbing';
        return;
    }
    if (handleHit) {
        canvas.style.cursor = handleHit.cursor;
        return;
    }
    if (itemHit) {
        canvas.style.cursor = itemHit.isFixed ? 'default' : 'grab';
        return;
    }
    canvas.style.cursor = 'default';
}

// Canvas coordinate helper
function getCanvasLocalPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
}

// Multi-touch & Pointer events
canvasStage.addEventListener('pointerdown', (e) => {
    if (e.button === 1 || (isSpaceDown && e.button === 0)) {
        e.preventDefault();
        hideAllMenus();
        isPanning = true;
        panStartClient = { x: e.clientX, y: e.clientY };
        panStartScroll = { left: canvasStage.scrollLeft, top: canvasStage.scrollTop };
        canvasStage.classList.add('panning');
        canvasStage.setPointerCapture(e.pointerId);
        updateCanvasCursor();
    }
});

canvasStage.addEventListener('pointermove', (e) => {
    if (!isPanning) return;
    const dx = e.clientX - panStartClient.x;
    const dy = e.clientY - panStartClient.y;
    canvasStage.scrollLeft = panStartScroll.left - dx;
    canvasStage.scrollTop = panStartScroll.top - dy;
});

function stopPanning(e) {
    if (!isPanning) return;
    isPanning = false;
    canvasStage.classList.remove('panning');
    if (canvasStage.hasPointerCapture(e.pointerId)) {
        canvasStage.releasePointerCapture(e.pointerId);
    }
    updateCanvasCursor();
}
canvasStage.addEventListener('pointerup', stopPanning);
canvasStage.addEventListener('pointercancel', stopPanning);

// Ctrl/Cmd + Wheel cursor-anchored zoom
canvasStage.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0022);
    setZoomAnchored(zoom * factor, e.clientX, e.clientY);
}, { passive: false });

canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 1 || (isSpaceDown && e.button === 0)) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    hideAllMenus();

    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch-zoom start
    if (activePointers.size === 2) {
        isDragging = false;
        isResizing = false;
        measureDownInfo = null;
        activeGuides = [];
        const pts = Array.from(activePointers.values());
        pinchState = {
            startDist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
            startZoom: zoom,
            midX: (pts[0].x + pts[1].x) / 2,
            midY: (pts[0].y + pts[1].y) / 2,
            scrollLeft: canvasStage.scrollLeft,
            scrollTop: canvasStage.scrollTop
        };
        return;
    }

    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);

    // Measure Mode (click-vs-drag disambiguation)
    if (mode === 'measure') {
        const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
        measureDownInfo = {
            pointerId: e.pointerId,
            startPx: px,
            startPy: py,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startRoomPt: snapRulerPoint(roomPt, store.state.room, store.state.furniture, {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: store.state.settings.gridSnapCm,
                snapThresholdCm: computePixelSnapThreshold(renderer.metrics.scale)
            }),
            hitId: hit ? hit.id : null,
            dragged: false
        };
        canvas.setPointerCapture(e.pointerId);
        return;
    }

    // Select Mode: check resize / rotate handles first!
    const handleHit = renderer.hitTestSelectionHandle(store.state, px, py);
    if (handleHit) {
        const selected = store.getSelected();
        if (selected && !selected.isFixed) {
            if (handleHit.type === 'rotate') {
                handleRotateSelected(e.shiftKey ? -90 : 90);
                return;
            }
            if (handleHit.type === 'resize') {
                isResizing = true;
                activeResizeHandle = handleHit.handle;
                dragStartSnapshot = store.captureSnapshot('שינוי גודל');
                canvas.style.cursor = handleHit.cursor;
                canvas.setPointerCapture(e.pointerId);
                return;
            }
        }
    }

    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    if (hit) {
        store.select(hit.id);
        if (hit.isFixed) {
            pendingLockedHitId = hit.id;
            pendingLockedStartPx = { x: e.clientX, y: e.clientY };
            lockedDragNotified = false;
            return;
        }
        isDragging = true;
        dragStartSnapshot = store.captureSnapshot('הזזת פריט');
        dragOffsetCm = { x: roomPt.x - hit.x, y: roomPt.y - hit.y };
        canvas.setPointerCapture(e.pointerId);
        updateCanvasCursor();
    } else {
        store.select(null);
    }
});

canvas.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger pinch zoom & pan
    if (pinchState && activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const nextZoom = pinchState.startZoom * (dist / pinchState.startDist);
        setZoomAnchored(nextZoom, midX, midY);
        return;
    }

    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const insideRoom = roomPt.x >= 0 && roomPt.x <= store.state.room.width &&
        roomPt.y >= 0 && roomPt.y <= store.state.room.height;

    cursorCm = insideRoom ? { x: round1(roomPt.x), y: round1(roomPt.y) } : null;
    cursorCoordsValEl.textContent = insideRoom ? `${Math.round(roomPt.x)}, ${Math.round(roomPt.y)}` : '—';

    // Gentle hint when user tries dragging a locked item
    if (pendingLockedHitId && pendingLockedStartPx && !lockedDragNotified) {
        if (Math.hypot(e.clientX - pendingLockedStartPx.x, e.clientY - pendingLockedStartPx.y) > 6) {
            lockedDragNotified = true;
            showToast('הפריט נעול — בטל נעילה עם Ctrl+L', 'warning', 2200);
        }
    }

    const thresholdCm = computePixelSnapThreshold(renderer.metrics.scale);

    // Measure Mode move
    if (mode === 'measure') {
        if (measureDownInfo && measureDownInfo.pointerId === e.pointerId) {
            const movedPx = Math.hypot(e.clientX - measureDownInfo.startClientX, e.clientY - measureDownInfo.startClientY);
            if (movedPx > 4) {
                measureDownInfo.dragged = true;
                const snappedEnd = snapRulerPoint(roomPt, store.state.room, store.state.furniture, {
                    snapEnabled: store.state.settings.snapEnabled,
                    gridSnapCm: store.state.settings.gridSnapCm,
                    snapThresholdCm: thresholdCm,
                    anchorPt: measureDownInfo.startRoomPt,
                    lockOrtho: e.shiftKey
                });
                measurePreview = null;
                measurement = { type: 'points', p1: measureDownInfo.startRoomPt, p2: snappedEnd };
                updateStatusBar();
                drawCanvasOnly();
                return;
            }
        }

        // Hover preview when first furniture item is selected
        const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
        hoveredId = hit ? hit.id : null;
        if (measurement?.type === 'furniture' && measurement.firstId && !measurement.secondId) {
            if (hit && hit.id !== measurement.firstId) {
                measurePreview = { fromId: measurement.firstId, toId: hit.id };
            } else if (insideRoom) {
                measurePreview = { fromId: measurement.firstId, toPointCm: roomPt };
            } else {
                measurePreview = null;
            }
        } else {
            measurePreview = null;
        }
        updateCanvasCursor(null, hit);
        drawCanvasOnly();
        return;
    }

    // Resizing selected furniture via 8 handles
    if (isResizing && activeResizeHandle && store.state.selectedId) {
        const selected = store.getSelected();
        if (!selected) return;
        const resized = computeResizedItem(
            selected,
            activeResizeHandle,
            roomPt,
            store.state.room,
            store.state.furniture,
            {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: store.state.settings.gridSnapCm,
                snapThresholdCm: thresholdCm
            }
        );
        activeGuides = resized.guides;
        store.resizeFurnitureTransient(selected.id, {
            x: resized.x,
            y: resized.y,
            width: resized.width,
            height: resized.height
        });
        return;
    }

    // Dragging selected furniture
    if (isDragging && store.state.selectedId) {
        const selected = store.getSelected();
        if (!selected) return;
        const rawX = roomPt.x - dragOffsetCm.x;
        const rawY = roomPt.y - dragOffsetCm.y;
        const snapped = computeSnappedPosition(
            rawX,
            rawY,
            selected,
            store.state.furniture,
            store.state.room,
            {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: store.state.settings.gridSnapCm,
                snapThresholdCm: thresholdCm
            }
        );
        activeGuides = snapped.guides;
        store.moveFurnitureTransient(selected.id, snapped.x, snapped.y);
        return;
    }

    // Hover feedback & ruler cursor projection
    const handleHit = renderer.hitTestSelectionHandle(store.state, px, py);
    const hit = handleHit ? null : findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    hoveredId = hit ? hit.id : null;
    updateCanvasCursor(handleHit, hit);
    drawCanvasOnly();
});

function finishPointerInteraction(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
        pinchState = null;
    }

    pendingLockedHitId = null;
    pendingLockedStartPx = null;
    lockedDragNotified = false;

    if (measureDownInfo && measureDownInfo.pointerId === e.pointerId) {
        const info = measureDownInfo;
        measureDownInfo = null;
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
        if (!info.dragged) {
            if (info.hitId) {
                if (measurement?.type === 'furniture' && measurement.firstId && !measurement.secondId && measurement.firstId !== info.hitId) {
                    measurement = { type: 'furniture', firstId: measurement.firstId, secondId: info.hitId };
                    measurePreview = null;
                } else {
                    measurement = { type: 'furniture', firstId: info.hitId, secondId: null };
                }
            } else {
                // Click on empty space clears active measurement!
                measurement = null;
                measurePreview = null;
            }
            updateStatusBar();
            drawCanvasOnly();
        }
        return;
    }

    if (isResizing) {
        const id = store.state.selectedId;
        isResizing = false;
        activeResizeHandle = null;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
        if (id && dragStartSnapshot) {
            store.commitFurnitureTransform(id, dragStartSnapshot, 'שינוי גודל');
        }
        dragStartSnapshot = null;
        updateCanvasCursor();
        drawCanvasOnly();
        return;
    }

    if (isDragging) {
        const id = store.state.selectedId;
        isDragging = false;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) {
            canvas.releasePointerCapture(e.pointerId);
        }
        if (id && dragStartSnapshot) {
            store.commitFurnitureTransform(id, dragStartSnapshot, 'הזזת פריט');
        }
        dragStartSnapshot = null;
        updateCanvasCursor();
        drawCanvasOnly();
    }
}

canvas.addEventListener('pointerup', finishPointerInteraction);
canvas.addEventListener('pointercancel', finishPointerInteraction);
canvas.addEventListener('pointerleave', () => {
    cursorCm = null;
    cursorCoordsValEl.textContent = '—';
    if (!isDragging && !isResizing) {
        hoveredId = null;
        if (mode === 'measure') measurePreview = null;
    }
    drawCanvasOnly();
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
        const clamped = {
            x: round1(clamp(roomPt.x, 0, store.state.room.width)),
            y: round1(clamp(roomPt.y, 0, store.state.room.height))
        };
        openCanvasContextMenu(e.clientX, e.clientY, clamped);
    }
});

// File upload handlers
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
            showToast('תמונת הייחוס נטענה בהצלחה', 'success');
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

// Wire controls
roomSizeTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover(roomSizePopover, roomSizeTrigger);
    if (roomSizePopover.classList.contains('open')) {
        syncRoomDirtyState();
        roomWidthInput.focus();
    }
});
roomWidthInput.addEventListener('input', syncRoomDirtyState);
roomHeightInput.addEventListener('input', syncRoomDirtyState);
roomWidthInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleUpdateRoom(); });
roomHeightInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleUpdateRoom(); });
updateRoomBtn.addEventListener('click', handleUpdateRoom);

modeSelectBtn.addEventListener('click', () => setMode('select'));
modeMeasureBtn.addEventListener('click', () => setMode('measure'));
exitMeasureBtn.addEventListener('click', () => setMode('select'));
undoBtn.addEventListener('click', handleUndo);
redoBtn.addEventListener('click', handleRedo);

snapToggleBtn.addEventListener('click', () => {
    store.updateSettings({ snapEnabled: !store.state.settings.snapEnabled });
});
gridSnapSelect.addEventListener('change', () => {
    store.updateSettings({ gridSnapCm: Number(gridSnapSelect.value) });
});
wallDistToggleBtn.addEventListener('click', () => {
    store.updateSettings({ showWallDistances: !store.state.settings.showWallDistances });
});

refMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover(refPopover, refMenuBtn);
});
saveRefBtn.addEventListener('click', handleSaveReference);
uploadBgBtn.addEventListener('click', () => {
    hideAllMenus();
    imageUploadInput.click();
});
const toggleRefVisibility = () => {
    store.updateSettings({ referenceVisible: store.state.settings.referenceVisible === false });
};
toggleRefVisibleBtn.addEventListener('click', toggleRefVisibility);
bannerToggleVisBtn.addEventListener('click', toggleRefVisibility);
bgOpacityInput.addEventListener('input', () => {
    const val = Number(bgOpacityInput.value);
    bgOpacityLabel.textContent = `${Math.round(val * 100)}%`;
    store.updateSettings({ backgroundOpacity: val });
});
bgFitSelect.addEventListener('change', () => {
    store.updateSettings({ backgroundFit: bgFitSelect.value === 'stretch' ? 'stretch' : 'contain' });
});
clearRefBtn.addEventListener('click', handleClearReference);
bannerClearRefBtn.addEventListener('click', handleClearReference);

projectMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePopover(projectPopover, projectMenuBtn);
});
bulkImportBtn.addEventListener('click', openBulkModal);
exportJsonBtn.addEventListener('click', () => {
    hideAllMenus();
    exportProjectJson(store.getSerializableState());
    showToast('קובץ הפרויקט נשמר (JSON)', 'success', 2000);
});
importJsonBtn.addEventListener('click', () => {
    hideAllMenus();
    jsonImportInput.click();
});
clearAllMenuBtn.addEventListener('click', handleClearAllFurniture);
layersClearAllBtn.addEventListener('click', handleClearAllFurniture);

exportPngBtn.addEventListener('click', () => {
    renderer.exportPng(store.state);
    showToast('תמונת PNG יוצאה בהצלחה', 'success', 2000);
});
helpBtn.addEventListener('click', () => openModal(helpModal));

mobileSidebarToggle.addEventListener('click', () => {
    setMobileSidebarOpen(!sidebar.classList.contains('mobile-open'));
});
sidebarBackdrop.addEventListener('click', () => setMobileSidebarOpen(false));

// Zoom HUD
zoomOutBtn.addEventListener('click', () => setZoomAnchored(zoom / 1.18));
zoomInBtn.addEventListener('click', () => setZoomAnchored(zoom * 1.18));
zoomFitBtn.addEventListener('click', () => { zoom = 1; resizeAndRender(); });
zoomResetFitBtn.addEventListener('click', () => { zoom = 1; resizeAndRender(); });

// Sidebar Tabs & Add Form
tabPresetsBtn.addEventListener('click', () => switchAddTab('presets'));
tabCustomBtn.addEventListener('click', () => switchAddTab('custom'));

for (const input of [furnitureNameInput, furnitureWidthInput, furnitureHeightInput]) {
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submittedViaEnter = true;
    });
}
addFurnitureForm.addEventListener('submit', handleAddFurnitureSubmit);
furnitureColorInput.addEventListener('input', () => {
    selectedAddColor = furnitureColorInput.value.toUpperCase();
    setActiveSwatch(colorSwatchesEl, selectedAddColor);
});

// Inspector wiring
inspectorCloseBtn.addEventListener('click', () => store.select(null));
inspectorForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleInspectorFieldCommit();
});
for (const input of [inspNameInput, inspWidthInput, inspHeightInput, inspXInput, inspYInput]) {
    input.addEventListener('change', handleInspectorFieldCommit);
}
inspColorInput.addEventListener('input', () => {
    const sel = store.getSelected();
    if (!sel) return;
    setActiveSwatch(inspColorSwatchesEl, inspColorInput.value);
    store.updateFurniture(sel.id, { color: inspColorInput.value });
});
inspRotateCcwBtn.addEventListener('click', () => handleRotateSelected(-90));
inspRotateCwBtn.addEventListener('click', () => handleRotateSelected(90));
inspLockBtn.addEventListener('click', () => {
    const sel = store.getSelected();
    if (sel) store.toggleLock(sel.id);
});
inspDuplicateBtn.addEventListener('click', handleDuplicateSelected);
inspDeleteBtn.addEventListener('click', () => {
    const sel = store.getSelected();
    if (sel) handleDeleteFurniture(sel.id);
});
inspFrontBtn.addEventListener('click', () => { const s = store.getSelected(); if (s) store.bringToFront(s.id); });
inspForwardBtn.addEventListener('click', () => { const s = store.getSelected(); if (s) store.bringForward(s.id); });
inspBackwardBtn.addEventListener('click', () => { const s = store.getSelected(); if (s) store.sendBackward(s.id); });
inspBackBtn.addEventListener('click', () => { const s = store.getSelected(); if (s) store.sendToBack(s.id); });

// Edit & Bulk modals
editForm.addEventListener('submit', handleSaveEdit);
editColorInput.addEventListener('input', () => setActiveSwatch(editColorSwatchesEl, editColorInput.value));
bulkSampleBtn.addEventListener('click', () => {
    bulkTextarea.value = BULK_SAMPLE_TEXT;
    updateBulkPreview();
});
bulkUploadBtn.addEventListener('click', () => bulkFileInput.click());
bulkTextarea.addEventListener('input', updateBulkPreview);
confirmBulkImportBtn.addEventListener('click', handleConfirmBulkImport);

// Context menu actions
furnitureContextMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ctx]');
    if (!btn || btn.disabled || !contextTargetId) return;
    const action = btn.dataset.ctx;
    const id = contextTargetId;
    hideAllMenus();

    switch (action) {
        case 'lock': store.toggleLock(id); break;
        case 'edit': openEditModal(id); break;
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
        case 'front': store.bringToFront(id); break;
        case 'forward': store.bringForward(id); break;
        case 'backward': store.sendBackward(id); break;
        case 'back': store.sendToBack(id); break;
        case 'delete': handleDeleteFurniture(id); break;
    }
});

canvasContextMenu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-canvas-ctx]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.canvasCtx;
    const savedPt = lastCanvasContextRoomPt;
    hideAllMenus();

    switch (action) {
        case 'add':
            lastCanvasContextRoomPt = savedPt;
            store.select(null);
            switchAddTab('custom');
            if (window.innerWidth <= 900) setMobileSidebarOpen(true);
            break;
        case 'bulk': openBulkModal(); break;
        case 'save-ref': handleSaveReference(); break;
        case 'upload-bg': imageUploadInput.click(); break;
        case 'clear-ref': handleClearReference(); break;
        case 'measure': setMode(mode === 'measure' ? 'select' : 'measure'); break;
        case 'export-png': renderer.exportPng(store.state); break;
        case 'clear-all': handleClearAllFurniture(); break;
    }
});

// Modal close triggers & outside clicks
document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
        const modalId = btn.dataset.closeModal;
        if (modalId === 'confirmModal') {
            resolvePendingConfirm(false);
        } else {
            const el = document.getElementById(modalId);
            if (el === editModal) editingFurnitureId = null;
            closeModal(el);
        }
    });
});

document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
        if (e.target !== backdrop) return;
        if (backdrop.id === 'confirmModal') {
            resolvePendingConfirm(false);
        } else {
            if (backdrop === editModal) editingFurnitureId = null;
            closeModal(backdrop);
        }
    });
});

window.addEventListener('click', (e) => {
    const insideMenuOrPopover =
        furnitureContextMenu.contains(e.target) ||
        canvasContextMenu.contains(e.target) ||
        roomSizePopover.contains(e.target) ||
        roomSizeTrigger.contains(e.target) ||
        refPopover.contains(e.target) ||
        refMenuBtn.contains(e.target) ||
        projectPopover.contains(e.target) ||
        projectMenuBtn.contains(e.target);
    if (!insideMenuOrPopover) {
        hideAllMenus();
    }
});

// Layout-independent keyboard shortcuts (e.code)
document.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
        if (document.getElementById('confirmModal').classList.contains('open')) {
            resolvePendingConfirm(false);
            return;
        }
        const openModalEl = document.querySelector('.modal-backdrop.open');
        if (openModalEl) {
            if (openModalEl === editModal) editingFurnitureId = null;
            closeModal(openModalEl);
            return;
        }
        if (furnitureContextMenu.classList.contains('open') ||
            canvasContextMenu.classList.contains('open') ||
            roomSizePopover.classList.contains('open') ||
            refPopover.classList.contains('open') ||
            projectPopover.classList.contains('open')) {
            hideAllMenus();
            return;
        }
        if (sidebar.classList.contains('mobile-open')) {
            setMobileSidebarOpen(false);
            return;
        }
        if (mode === 'measure') {
            if (measurement || measurePreview) {
                measurement = null;
                measurePreview = null;
                updateStatusBar();
                drawCanvasOnly();
            } else {
                setMode('select');
            }
            return;
        }
        if (store.state.selectedId) {
            store.select(null);
        }
        return;
    }

    if (isAnyModalOpen()) return;

    const tag = e.target?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;

    if (e.code === 'Space' && !isTyping && !e.repeat) {
        e.preventDefault();
        isSpaceDown = true;
        canvasStage.classList.add('space-ready');
        updateCanvasCursor();
        return;
    }

    if (mod && e.code === 'KeyS') {
        e.preventDefault();
        handleSaveReference();
        return;
    }

    if (mod && e.code === 'KeyZ' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
    }

    if (mod && e.code === 'KeyY' && !isTyping) {
        e.preventDefault();
        handleRedo();
        return;
    }

    if (isTyping) return;

    // Zoom shortcuts
    if (e.code === 'Digit0' && (!mod || mod)) {
        e.preventDefault();
        zoom = 1;
        resizeAndRender();
        return;
    }
    if ((e.code === 'Equal' || e.code === 'NumpadAdd') && !e.altKey) {
        e.preventDefault();
        setZoomAnchored(zoom * 1.18);
        return;
    }
    if ((e.code === 'Minus' || e.code === 'NumpadSubtract') && !e.altKey) {
        e.preventDefault();
        setZoomAnchored(zoom / 1.18);
        return;
    }

    // Tab cycles through furniture selection when inside workspace
    if (e.code === 'Tab' && store.state.furniture.length > 0 && document.activeElement === document.body) {
        e.preventDefault();
        const arr = store.state.furniture;
        const currIdx = arr.findIndex(f => f.id === store.state.selectedId);
        const nextIdx = e.shiftKey
            ? (currIdx <= 0 ? arr.length - 1 : currIdx - 1)
            : (currIdx + 1) % arr.length;
        store.select(arr[nextIdx].id);
        return;
    }

    if (mod && e.code === 'KeyL') {
        e.preventDefault();
        const sel = store.getSelected();
        if (sel) {
            const res = store.toggleLock(sel.id);
            if (res.ok) showToast(res.isFixed ? 'הפריט ננעל' : 'הנעילה בוטלה', 'info', 1600);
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

document.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && isSpaceDown) {
        isSpaceDown = false;
        canvasStage.classList.remove('space-ready');
        updateCanvasCursor();
    }
});

window.addEventListener('blur', () => {
    isSpaceDown = false;
    canvasStage.classList.remove('space-ready');
    canvasStage.classList.remove('panning');
    activePointers.clear();
    pinchState = null;
});

// Initialize presets & color swatches
buildPresetGrids(presetsFurnitureGrid, presetsFixturesGrid, (preset) => handleAddPreset(preset));

buildColorSwatches(colorSwatchesEl, selectedAddColor, (hex) => {
    selectedAddColor = hex;
    furnitureColorInput.value = hex;
    setActiveSwatch(colorSwatchesEl, hex);
});

buildColorSwatches(inspColorSwatchesEl, selectedAddColor, (hex) => {
    const sel = store.getSelected();
    if (!sel) return;
    inspColorInput.value = hex;
    setActiveSwatch(inspColorSwatchesEl, hex);
    store.updateFurniture(sel.id, { color: hex });
});

// Responsive canvas sizing
const resizeObserver = new ResizeObserver(() => resizeAndRender());
resizeObserver.observe(canvasStage);

// Initial paint
updateRoomInputsAndMeta();
updateToolbarControls();
updateReferenceIndicators();
renderSidebarList();
syncContextualSidebar();
updateStatusBar();
resizeAndRender();

if (savedData) {
    autosaveIndicator.textContent = 'שוחזר אוטומטית';
    autosaveIndicator.className = 'autosave-indicator saved';
}
