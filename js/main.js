import { parseBulkInput } from './bulk-import.js';
import { COLOR_PALETTE, ROOM_PRESETS } from './constants.js';
import {
    clamp,
    computeFurnitureDistance,
    computeGroupSnappedDelta,
    computePixelSnapThreshold,
    computePlacementPositions,
    computePointDistance,
    computeResizedCutout,
    computeResizedHouseRoom,
    computeResizedItem,
    computeSnappedPosition,
    computeSnappedRoomPosition,
    effectiveCutoutToLocal,
    findFurnitureAtPoint,
    fitsInRoom,
    formatCount,
    formatDistanceLabel,
    getEffectiveCutout,
    getEffectiveSize,
    getMultiBounds,
    inferSpaceKindAndName,
    itemIntersectsRect,
    ltrIsolate,
    normalizeCutout,
    normalizeRotation,
    round1,
    snapHousePoint,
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
    buildCornerPicker,
    buildPresetGrids,
    buildRoomPresetsGrid,
    closeModal,
    hydrateStaticIcons,
    isAnyModalOpen,
    openModal,
    positionContextMenu,
    positionPopover,
    renderBulkPreview,
    renderFurnitureList,
    renderHouseElementsList,
    renderHouseRoomsList,
    renderRoomSwitcherList,
    resolvePendingConfirm,
    setActiveCorner,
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
const roomSwitcherTrigger = document.getElementById('roomSwitcherTrigger');
const activeRoomNameLabel = document.getElementById('activeRoomNameLabel');
const roomSwitcherPopover = document.getElementById('roomSwitcherPopover');
const roomSwitcherCount = document.getElementById('roomSwitcherCount');
const roomSwitcherList = document.getElementById('roomSwitcherList');
const switcherHouseViewBtn = document.getElementById('switcherHouseViewBtn');
const switcherAddRoomBtn = document.getElementById('switcherAddRoomBtn');

const roomSizeAnchor = document.getElementById('roomSizeAnchor');
const roomSizeTrigger = document.getElementById('roomSizeTrigger');
const roomSizeLabel = document.getElementById('roomSizeLabel');
const roomSizePopover = document.getElementById('roomSizePopover');
const roomWidthInput = document.getElementById('roomWidth');
const roomHeightInput = document.getElementById('roomHeight');
const roomAreaLabel = document.getElementById('roomAreaLabel');
const updateRoomBtn = document.getElementById('updateRoomBtn');

const backToRoomBtn = document.getElementById('backToRoomBtn');
const modeToolGroup = document.getElementById('modeToolGroup');
const houseToolGroup = document.getElementById('houseToolGroup');
const houseToolSelectBtn = document.getElementById('houseToolSelectBtn');
const houseToolSpaceBtn = document.getElementById('houseToolSpaceBtn');
const houseToolWallBtn = document.getElementById('houseToolWallBtn');
const houseToolOpeningBtn = document.getElementById('houseToolOpeningBtn');
const snapToolGroup = document.getElementById('snapToolGroup');
const modeSelectBtn = document.getElementById('modeSelectBtn');
const modeMeasureBtn = document.getElementById('modeMeasureBtn');
const undoBtn = document.getElementById('undoBtn');
const redoBtn = document.getElementById('redoBtn');
const snapToggleBtn = document.getElementById('snapToggleBtn');
const gridSnapSelect = document.getElementById('gridSnapSelect');
const wallDistToggleBtn = document.getElementById('wallDistToggleBtn');

const refMenuAnchor = document.getElementById('refMenuAnchor');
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

// House Sidebar
const houseTotalAreaMeta = document.getElementById('houseTotalAreaMeta');
const houseQuickDrawSpaceBtn = document.getElementById('houseQuickDrawSpaceBtn');
const houseQuickDrawWallBtn = document.getElementById('houseQuickDrawWallBtn');
const houseQuickDrawOpeningBtn = document.getElementById('houseQuickDrawOpeningBtn');
const roomPresetsGrid = document.getElementById('roomPresetsGrid');
const houseAddCustomRoomBtn = document.getElementById('houseAddCustomRoomBtn');
const houseRoomsCount = document.getElementById('houseRoomsCount');
const houseRoomsList = document.getElementById('houseRoomsList');
const houseElementsSection = document.getElementById('houseElementsSection');
const houseElementsCount = document.getElementById('houseElementsCount');
const houseElementsList = document.getElementById('houseElementsList');

// Sidebar Add / Presets / Inspectors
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
const addShapeRectBtn = document.getElementById('addShapeRectBtn');
const addShapeLBtn = document.getElementById('addShapeLBtn');
const addCutoutFields = document.getElementById('addCutoutFields');
const addCutoutCorners = document.getElementById('addCutoutCorners');
const addCutoutWInput = document.getElementById('addCutoutW');
const addCutoutHInput = document.getElementById('addCutoutH');
const colorSwatchesEl = document.getElementById('colorSwatches');
const furnitureColorInput = document.getElementById('furnitureColor');
const addIsFixedInput = document.getElementById('addIsFixed');
const addFormError = document.getElementById('addFormError');

// Single Item Inspector
const inspectorPanel = document.getElementById('inspectorPanel');
const inspectorCloseBtn = document.getElementById('inspectorCloseBtn');
const inspectorForm = document.getElementById('inspectorForm');
const inspGroupRow = document.getElementById('inspGroupRow');
const inspGroupLabel = document.getElementById('inspGroupLabel');
const inspSelectGroupBtn = document.getElementById('inspSelectGroupBtn');
const inspRemoveFromGroupBtn = document.getElementById('inspRemoveFromGroupBtn');
const inspNameInput = document.getElementById('inspName');
const inspWidthInput = document.getElementById('inspWidth');
const inspHeightInput = document.getElementById('inspHeight');
const inspXInput = document.getElementById('inspX');
const inspYInput = document.getElementById('inspY');
const inspShapeRectBtn = document.getElementById('inspShapeRectBtn');
const inspShapeLBtn = document.getElementById('inspShapeLBtn');
const inspCutoutFields = document.getElementById('inspCutoutFields');
const inspCutoutCorners = document.getElementById('inspCutoutCorners');
const inspCutoutWInput = document.getElementById('inspCutoutW');
const inspCutoutHInput = document.getElementById('inspCutoutH');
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

// Group Inspector
const groupInspectorPanel = document.getElementById('groupInspectorPanel');
const groupInspCloseBtn = document.getElementById('groupInspCloseBtn');
const groupInspNameInput = document.getElementById('groupInspName');
const groupInspMeta = document.getElementById('groupInspMeta');
const groupRotateCcwBtn = document.getElementById('groupRotateCcwBtn');
const groupRotateCwBtn = document.getElementById('groupRotateCwBtn');
const groupLockBtn = document.getElementById('groupLockBtn');
const groupDuplicateBtn = document.getElementById('groupDuplicateBtn');
const groupUngroupBtn = document.getElementById('groupUngroupBtn');
const groupFrontBtn = document.getElementById('groupFrontBtn');
const groupForwardBtn = document.getElementById('groupForwardBtn');
const groupBackwardBtn = document.getElementById('groupBackwardBtn');
const groupBackBtn = document.getElementById('groupBackBtn');
const groupDeleteBtn = document.getElementById('groupDeleteBtn');

// Multi-Selection Inspector
const multiInspectorPanel = document.getElementById('multiInspectorPanel');
const multiInspCloseBtn = document.getElementById('multiInspCloseBtn');
const multiInspTitle = document.getElementById('multiInspTitle');
const multiInspSummary = document.getElementById('multiInspSummary');
const multiGroupNameInput = document.getElementById('multiGroupNameInput');
const multiGroupBtn = document.getElementById('multiGroupBtn');
const multiLockAllBtn = document.getElementById('multiLockAllBtn');
const multiUnlockAllBtn = document.getElementById('multiUnlockAllBtn');
const multiDeleteBtn = document.getElementById('multiDeleteBtn');

// Layers
const furnitureCountEl = document.getElementById('furnitureCount');
const layersGroupBtn = document.getElementById('layersGroupBtn');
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
const placementBanner = document.getElementById('placementBanner');
const placementBannerText = document.getElementById('placementBannerText');
const cancelPlacementBtn = document.getElementById('cancelPlacementBtn');

const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomFitBtn = document.getElementById('zoomFitBtn');
const zoomFitValueEl = zoomFitBtn.querySelector('bdi') || zoomFitBtn;
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomResetFitBtn = document.getElementById('zoomResetFitBtn');
const houseViewToggleBtn = document.getElementById('houseViewToggleBtn');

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
const editShapeRectBtn = document.getElementById('editShapeRectBtn');
const editShapeLBtn = document.getElementById('editShapeLBtn');
const editCutoutFields = document.getElementById('editCutoutFields');
const editCutoutCorners = document.getElementById('editCutoutCorners');
const editCutoutWInput = document.getElementById('editCutoutW');
const editCutoutHInput = document.getElementById('editCutoutH');
const editColorSwatchesEl = document.getElementById('editColorSwatches');
const editColorInput = document.getElementById('editColor');
const editIsFixedInput = document.getElementById('editIsFixed');
const editFormError = document.getElementById('editFormError');

const roomModal = document.getElementById('roomModal');
const roomModalTitle = document.getElementById('roomModalTitle');
const roomModalForm = document.getElementById('roomModalForm');
const roomModalPresetsWrap = document.getElementById('roomModalPresetsWrap');
const roomModalPresets = document.getElementById('roomModalPresets');
const roomModalNameInput = document.getElementById('roomModalName');
const roomKindRoomBtn = document.getElementById('roomKindRoomBtn');
const roomKindHallwayBtn = document.getElementById('roomKindHallwayBtn');
const roomModalDimsRow = document.getElementById('roomModalDimsRow');
const roomModalWidthInput = document.getElementById('roomModalWidth');
const roomModalHeightInput = document.getElementById('roomModalHeight');
const roomModalError = document.getElementById('roomModalError');
const roomModalSubmitBtn = document.getElementById('roomModalSubmitBtn');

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
const ctxCutoutLabel = document.getElementById('ctxCutoutLabel');

// Interactive state
let viewMode = 'room'; // 'room' | 'house'
let mode = 'select'; // 'select' | 'measure'
let houseTool = 'select'; // 'select' | 'draw-space' | 'draw-wall' | 'draw-opening'
let zoom = 1;
let houseZoom = 1;
let houseSelectedRoomId = null;
let houseHoveredRoomId = null;
let houseSelectedElementId = null;
let houseHoveredElementId = null;

let selectedAddColor = COLOR_PALETTE[0];
let addCutoutEnabled = false;
let addCutoutCorner = 'bottom-right';
let inspCutoutCorner = 'bottom-right';
let editCutoutEnabled = false;
let editCutoutCorner = 'bottom-right';

let editingFurnitureId = null;
let roomModalMode = 'create'; // 'create' | 'rename'
let roomModalTargetId = null;
let roomModalKind = 'room'; // 'room' | 'hallway'
let contextTargetId = null;
let lastCanvasContextRoomPt = null;
let hoveredId = null;
let cursorCm = null;
let activeGuides = [];
let measurement = null;
let measurePreview = null;

// Placement / drag-from-sidebar state
let pendingPlacePreset = null; // { preset, rotation }
let presetDrag = null; // { preset, pointerId, pointerType, startX, startY, started, rotation, ghostEl, btn }
let placementPreview = null; // { item, fits, showDistances }

// Pointer & gesture state
let isDragging = false;
let dragAllowFixed = false;
let dragMode = 'single'; // 'single' | 'group'
let dragGroupIds = [];
let dragStartRoomPt = { x: 0, y: 0 };
let dragStartPosMap = null; // Map<id, {x,y}>
let dragOffsetCm = { x: 0, y: 0 };

let isResizing = false;
let resizingMode = null; // 'resize' | 'cutout'
let activeResizeHandle = null;
let activeCutoutAxis = 'both'; // 'both' | 'x' | 'y'
let dragStartSnapshot = null;

let lockedDragNotified = false;
let pendingLockedHitId = null;
let pendingLockedStartPx = null;

// Marquee selection state
let marqueeActive = false;
let marqueeStartPx = null;
let marqueeRectPx = null;

// House drag / resize / freeform draw state
let isDraggingHouseRoom = false;
let houseDragRoomId = null;
let houseDragOffsetCm = { x: 0, y: 0 };
let houseDragStartSnapshot = null;
let houseResizingRoom = null; // { roomId, handle, startRoom, startFurniture, startRefFurniture, snapshot }
let houseDraggingElement = null; // { elementId, mode: 'body'|'p1'|'p2', startEl, startPtCm, snapshot }
let houseDrawState = null; // { kind: 'space'|'wall'|'opening', p1, p2 }
let houseSnapIndicatorCm = null;

// Pan / Spacebar / Multi-touch state
let isSpaceDown = false;
let isPanning = false;
let panStartClient = { x: 0, y: 0 };
let panStartScroll = { left: 0, top: 0 };
const activePointers = new Map();
let pinchState = null;

// Measure click-vs-drag state
let measureDownInfo = null;

let lastBulkParsed = { rows: [], validItems: [], invalidCount: 0 };
let autosaveTimer = null;
let submittedViaEnter = false;

const BULK_SAMPLE_TEXT = [
    'ספה תלת-מושבית, 220, 90, סלון',
    'שולחן קפה; 110; 60; #EAD5B7',
    'כורסה, 85, 85, סלון',
    'ארון בגדים, 160, 60, אחסון, כן'
].join('\n');

// Hydrate background images for all rooms
function hydrateRoomImage(roomEntry) {
    if (!roomEntry?.backgroundImageDataUrl) return;
    const img = new Image();
    img.onload = () => {
        const target = store.getRoomById(roomEntry.id);
        if (!target) return;
        target.backgroundImage = img;
        drawCanvasOnly();
        updateReferenceIndicators();
    };
    img.src = roomEntry.backgroundImageDataUrl;
}

function hydrateAllRoomImages() {
    for (const r of store.state.rooms) {
        if (r.backgroundImageDataUrl && !r.backgroundImage) {
            hydrateRoomImage(r);
        }
    }
}
hydrateAllRoomImages();

// Helpers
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

function setShapeToggleState(rectBtn, lBtn, fieldsEl, isL) {
    rectBtn.classList.toggle('active', !isL);
    rectBtn.setAttribute('aria-pressed', !isL ? 'true' : 'false');
    lBtn.classList.toggle('active', isL);
    lBtn.setAttribute('aria-pressed', isL ? 'true' : 'false');
    fieldsEl.hidden = !isL;
}

function makeDefaultCutout(width, height, corner = 'bottom-right') {
    const w = Math.max(10, Number(width) || 100);
    const h = Math.max(10, Number(height) || 80);
    return normalizeCutout({
        corner,
        width: Math.round(w * 0.55),
        height: Math.round(h * 0.55)
    }, w, h) || { corner, width: 5, height: 5 };
}

function buildPlacementCandidate(preset, centerRoomPt, rotation, snapDisabled = false) {
    const rot = normalizeRotation(rotation || 0);
    const temp = {
        id: '__preview__',
        name: preset.name,
        width: preset.width,
        height: preset.height,
        rotation: rot,
        color: preset.color,
        category: preset.category || '',
        shape: preset.shape || '',
        cutout: preset.cutout ? { ...preset.cutout } : null,
        isFixed: Boolean(preset.isFixed),
        x: 0,
        y: 0
    };
    const fits = fitsInRoom(temp.width, temp.height, rot, store.state.room);
    const eff = getEffectiveSize(temp);
    if (!fits) {
        return {
            item: {
                ...temp,
                x: round1(centerRoomPt.x - eff.width / 2),
                y: round1(centerRoomPt.y - eff.height / 2)
            },
            fits: false,
            guides: []
        };
    }

    const rawX = centerRoomPt.x - eff.width / 2;
    const rawY = centerRoomPt.y - eff.height / 2;
    const snapped = computeSnappedPosition(
        rawX,
        rawY,
        temp,
        store.state.furniture,
        store.state.room,
        {
            snapEnabled: store.state.settings.snapEnabled && !snapDisabled,
            gridSnapCm: store.state.settings.gridSnapCm,
            snapThresholdCm: computePixelSnapThreshold(renderer.metrics.scale)
        }
    );
    return {
        item: { ...temp, x: snapped.x, y: snapped.y },
        fits: true,
        guides: snapped.guides
    };
}

function clearPlacementMode() {
    pendingPlacePreset = null;
    placementPreview = null;
    activeGuides = [];
    placementBanner.hidden = true;
    updateCanvasCursor();
    drawCanvasOnly();
}

function enterPlacementMode(preset) {
    if (viewMode === 'house') setViewMode('room');
    if (mode === 'measure') setMode('select');
    pendingPlacePreset = { preset, rotation: 0 };
    placementPreview = null;
    placementBannerText.textContent = `מקם "${preset.name}"${preset.isFixed ? ' (נעול)' : ''} — לחץ בחדר · R לסיבוב`;
    placementBanner.hidden = false;
    updateCanvasCursor();
    if (window.innerWidth <= 900) setMobileSidebarOpen(false);
}

// Rendering helpers
function resizeAndRender() {
    const innerW = canvasStage.clientWidth || 640;
    const innerH = canvasStage.clientHeight || 480;
    if (viewMode === 'house') {
        renderer.computeHouseMetrics(store.state.rooms, innerW, innerH, houseZoom, store.state.houseElements);
        zoomFitValueEl.textContent = `${Math.round(houseZoom * 100)}%`;
    } else {
        renderer.computeMetrics(store.state.room, innerW, innerH, zoom);
        zoomFitValueEl.textContent = `${Math.round(zoom * 100)}%`;
    }
    drawCanvasOnly();
}

function drawCanvasOnly() {
    if (viewMode === 'house') {
        const drawPreview = houseDrawState ? {
            type: houseDrawState.kind,
            p1: houseDrawState.p1,
            p2: houseDrawState.p2
        } : null;
        renderer.renderHouse(store.state, {
            hoveredRoomId: houseHoveredRoomId,
            selectedRoomId: houseTool === 'select' ? (houseSelectedRoomId || store.state.activeRoomId) : null,
            selectedElementId: houseSelectedElementId,
            hoveredElementId: houseHoveredElementId,
            resizingRoomId: houseResizingRoom ? houseResizingRoom.roomId : null,
            drawPreview,
            snapIndicatorCm: houseTool !== 'select' ? houseSnapIndicatorCm : null,
            guides: activeGuides
        });
        return;
    }

    const selected = store.getSelected();
    renderer.render(store.state, {
        guides: activeGuides,
        measurement,
        measurePreview,
        hoveredId,
        mode,
        cursorCm,
        resizingId: isResizing && selected ? selected.id : null,
        resizingMode: isResizing ? resizingMode : null,
        marqueeRectPx,
        placementPreview
    });
}

function syncHouseToolButtons() {
    const map = [
        [houseToolSelectBtn, 'select'],
        [houseToolSpaceBtn, 'draw-space'],
        [houseToolWallBtn, 'draw-wall'],
        [houseToolOpeningBtn, 'draw-opening']
    ];
    for (const [btn, tool] of map) {
        if (!btn) continue;
        const active = houseTool === tool;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    const quickMap = [
        [houseQuickDrawSpaceBtn, 'draw-space'],
        [houseQuickDrawWallBtn, 'draw-wall'],
        [houseQuickDrawOpeningBtn, 'draw-opening']
    ];
    for (const [btn, tool] of quickMap) {
        if (!btn) continue;
        const active = houseTool === tool;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
}

function setHouseTool(nextTool) {
    houseTool = nextTool;
    houseDrawState = null;
    houseResizingRoom = null;
    houseDraggingElement = null;
    houseSnapIndicatorCm = null;
    isDraggingHouseRoom = false;
    activeGuides = [];

    if (nextTool !== 'select') {
        houseSelectedElementId = null;
    }

    syncHouseToolButtons();

    if (viewMode === 'house') {
        if (nextTool === 'draw-space') {
            placementBannerText.textContent = 'ציור חלל: גרור על הרשת ליצירת חדר או מסדרון · Shift לביטול הצמדה';
            placementBanner.hidden = false;
        } else if (nextTool === 'draw-wall') {
            placementBannerText.textContent = 'קיר חופשי: גרור לשרטוט קיר · Shift לנעילת זווית 45°/90°';
            placementBanner.hidden = false;
        } else if (nextTool === 'draw-opening') {
            placementBannerText.textContent = 'מעבר פתוח: גרור לאורך קיר משותף לפתיחת מעבר';
            placementBanner.hidden = false;
        } else if (!pendingPlacePreset) {
            placementBanner.hidden = true;
        }
    }

    updateCanvasCursor();
    updateStatusBar();
    drawCanvasOnly();
}

function setViewMode(nextMode) {
    if (viewMode === nextMode) return;
    hideAllMenus();
    isDragging = false;
    isResizing = false;
    activeCutoutAxis = 'both';
    isDraggingHouseRoom = false;
    houseResizingRoom = null;
    houseDraggingElement = null;
    houseDrawState = null;
    houseSelectedElementId = null;
    houseHoveredElementId = null;
    houseSnapIndicatorCm = null;
    houseTool = 'select';
    marqueeActive = false;
    marqueeRectPx = null;
    activeGuides = [];
    clearPlacementMode();

    viewMode = nextMode;
    const isHouse = viewMode === 'house';
    if (isHouse) {
        mode = 'select';
        measurement = null;
        measurePreview = null;
        houseSelectedRoomId = store.state.activeRoomId;
    }

    sidebar.classList.toggle('house-mode', isHouse);
    backToRoomBtn.hidden = !isHouse;
    roomSizeAnchor.hidden = isHouse;
    modeToolGroup.hidden = isHouse;
    houseToolGroup.hidden = !isHouse;
    gridSnapSelect.hidden = isHouse;
    wallDistToggleBtn.hidden = isHouse;
    refMenuAnchor.hidden = isHouse;
    houseViewToggleBtn.classList.toggle('active', isHouse);
    houseViewToggleBtn.setAttribute('aria-pressed', isHouse ? 'true' : 'false');
    syncHouseToolButtons();

    updateToolbarControls();
    updateRoomInputsAndMeta();
    renderHouseUI();
    updateStatusBar();
    resizeAndRender();
}

function setZoomAnchored(nextZoom, anchorClientX = null, anchorClientY = null) {
    if (viewMode === 'house') {
        const clamped = clamp(Math.round(nextZoom * 100) / 100, 0.35, 3.0);
        if (clamped === houseZoom) return;
        houseZoom = clamped;
        resizeAndRender();
        return;
    }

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
        [roomSwitcherPopover, roomSwitcherTrigger],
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
    const activeEntry = store.getActiveRoom();
    const { width, height } = activeEntry.room;
    activeRoomNameLabel.textContent = activeEntry.name;
    roomWidthInput.value = String(width);
    roomHeightInput.value = String(height);
    roomSizeLabel.textContent = `${width}×${height}`;
    const areaSqm = ((width * height) / 10000).toFixed(2);
    roomAreaLabel.textContent = `${areaSqm} מ"ר`;
    syncRoomDirtyState();
}

function renderHouseUI() {
    const rooms = store.state.rooms || [];
    const totalArea = rooms.reduce((sum, r) => sum + (r.room.width * r.room.height) / 10000, 0).toFixed(2);
    const countLabel = formatCount(rooms.length, 'חדר', 'חדרים');
    roomSwitcherCount.textContent = countLabel;
    houseRoomsCount.textContent = countLabel;
    houseTotalAreaMeta.textContent = `${totalArea} מ"ר`;

    renderRoomSwitcherList(roomSwitcherList, store.state, {
        onSelectRoom: (id) => {
            hideAllMenus();
            store.setActiveRoom(id);
            houseSelectedRoomId = id;
            if (viewMode === 'house') setViewMode('room');
        }
    });

    renderHouseRoomsList(houseRoomsList, store.state, {
        onSelectRoom: (id) => {
            houseSelectedElementId = null;
            houseSelectedRoomId = id;
            store.setActiveRoom(id);
            drawCanvasOnly();
            renderHouseUI();
        },
        onOpenRoom: (id) => {
            store.setActiveRoom(id);
            setViewMode('room');
        },
        onRotateRoom: (id) => {
            const res = store.rotateRoom(id, 90);
            if (res.ok) showToast(`"${res.room.name}" סובב ב-${ltrIsolate('90°')}`, 'info', 1600);
        },
        onRenameRoom: (id) => openRoomModal('rename', id),
        onDuplicateRoom: (id) => {
            const res = store.duplicateRoom(id);
            if (res.ok) {
                houseSelectedRoomId = res.room.id;
                showToast(`שוכפל "${res.room.name}"`, 'success', 1800);
            }
        },
        onDeleteRoom: async (id) => {
            const target = store.getRoomById(id);
            if (!target) return;
            const ok = await showConfirmDialog({
                title: 'מחיקת חלל',
                message: `למחוק את "${target.name}" ואת כל הרהיטים שבו? ניתן לבטל עם Ctrl+Z.`,
                okLabel: 'מחק חלל',
                danger: true
            });
            if (!ok) return;
            const res = store.deleteRoom(id);
            if (res.ok) {
                houseSelectedRoomId = store.state.activeRoomId;
                showToast(`נמחק "${target.name}"`, 'info', 2000);
            } else if (res.error) {
                showToast(res.error, 'warning');
            }
        }
    });

    const elements = store.state.houseElements || [];
    if (houseSelectedElementId && !elements.some(el => el.id === houseSelectedElementId)) {
        houseSelectedElementId = null;
    }
    houseElementsSection.hidden = elements.length === 0;
    houseElementsCount.textContent = String(elements.length);
    renderHouseElementsList(houseElementsList, elements, houseSelectedElementId, {
        onSelectElement: (id) => {
            houseSelectedElementId = id;
            if (houseTool !== 'select') setHouseTool('select');
            renderHouseUI();
            drawCanvasOnly();
        },
        onDeleteElement: (id) => {
            const el = store.getHouseElementById(id);
            const res = store.deleteHouseElement(id);
            if (res.ok) {
                if (houseSelectedElementId === id) houseSelectedElementId = null;
                showToast(el?.kind === 'opening' ? 'המעבר נמחק' : 'הקיר נמחק', 'info', 1800);
            }
        }
    });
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

    const isMeasure = viewMode === 'room' && mode === 'measure';
    modeSelectBtn.classList.toggle('active', !isMeasure);
    modeSelectBtn.setAttribute('aria-pressed', !isMeasure ? 'true' : 'false');
    modeMeasureBtn.classList.toggle('active', isMeasure);
    modeMeasureBtn.classList.toggle('measure-active', isMeasure);
    modeMeasureBtn.setAttribute('aria-pressed', isMeasure ? 'true' : 'false');
    measureBanner.hidden = !isMeasure;

    clearAllMenuBtn.disabled = store.state.furniture.length === 0;
    layersClearAllBtn.disabled = store.state.furniture.length === 0;
    layersGroupBtn.disabled = store.state.selectedIds.length < 2 || Boolean(store.state.selectedGroupId);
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
    const selectedGroup = store.getSelectedGroup();
    const selectedItems = store.getSelectedItems();
    const singleItem = store.getSelected();

    addPanel.hidden = true;
    inspectorPanel.hidden = true;
    groupInspectorPanel.hidden = true;
    multiInspectorPanel.hidden = true;

    if (selectedGroup && selectedItems.length > 0) {
        groupInspectorPanel.hidden = false;
        syncGroupInspectorFields(selectedGroup, selectedItems);
        return;
    }

    if (selectedItems.length > 1) {
        multiInspectorPanel.hidden = false;
        multiInspTitle.textContent = `נבחרו ${formatCount(selectedItems.length, 'פריט', 'פריטים')}`;
        const gb = getMultiBounds(selectedItems);
        multiInspSummary.textContent = gb
            ? `תיחום משותף: ${ltrIsolate(`${gb.width}×${gb.height}`)} ס"מ`
            : `${formatCount(selectedItems.length, 'פריט', 'פריטים')} נבחרו`;
        return;
    }

    if (singleItem) {
        inspectorPanel.hidden = false;
        syncInspectorFields(singleItem);
        return;
    }

    addPanel.hidden = false;
    setInlineError(inspError, '');
}

function syncInspectorFields(item) {
    const activeEl = document.activeElement;
    if (activeEl !== inspNameInput) inspNameInput.value = item.name;

    const eff = getEffectiveSize(item);
    if (activeEl !== inspWidthInput) inspWidthInput.value = String(eff.width);
    if (activeEl !== inspHeightInput) inspHeightInput.value = String(eff.height);
    if (activeEl !== inspXInput) inspXInput.value = String(item.x);
    if (activeEl !== inspYInput) inspYInput.value = String(item.y);

    // Group membership pill
    const grp = item.groupId ? store.getGroupById(item.groupId) : null;
    if (grp) {
        inspGroupRow.hidden = false;
        inspGroupLabel.textContent = `בקבוצה: ${grp.name}`;
    } else {
        inspGroupRow.hidden = true;
    }

    // L-shape cutout fields (shown in effective screen orientation!)
    const effCutout = getEffectiveCutout(item);
    const hasCutout = Boolean(effCutout);
    setShapeToggleState(inspShapeRectBtn, inspShapeLBtn, inspCutoutFields, hasCutout);
    if (effCutout) {
        inspCutoutCorner = effCutout.corner;
        setActiveCorner(inspCutoutCorners, inspCutoutCorner);
        if (activeEl !== inspCutoutWInput) inspCutoutWInput.value = String(effCutout.width);
        if (activeEl !== inspCutoutHInput) inspCutoutHInput.value = String(effCutout.height);
    }

    inspColorInput.value = item.color;
    setActiveSwatch(inspColorSwatchesEl, item.color);

    const locked = item.isFixed;
    inspWidthInput.disabled = locked;
    inspHeightInput.disabled = locked;
    inspXInput.disabled = locked;
    inspYInput.disabled = locked;
    inspShapeRectBtn.disabled = locked;
    inspShapeLBtn.disabled = locked;
    inspCutoutWInput.disabled = locked;
    inspCutoutHInput.disabled = locked;
    inspCutoutCorners.querySelectorAll('button').forEach(b => { b.disabled = locked; });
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

function syncGroupInspectorFields(group, members) {
    if (document.activeElement !== groupInspNameInput) {
        groupInspNameInput.value = group.name;
    }
    const gb = getMultiBounds(members);
    const isLocked = group.isLocked || members.every(m => m.isFixed);
    groupInspMeta.textContent = `${formatCount(members.length, 'פריט', 'פריטים')}${gb ? ` · ${ltrIsolate(`${gb.width}×${gb.height}`)} ס"מ` : ''}${isLocked ? ' · נעולה' : ''}`;

    groupRotateCcwBtn.disabled = isLocked || members.some(m => m.isFixed);
    groupRotateCwBtn.disabled = isLocked || members.some(m => m.isFixed);
    setButtonIconAndLabel(groupLockBtn, isLocked ? 'unlock' : 'lock', isLocked ? 'שחרר' : 'נעל', 14);
    groupLockBtn.classList.toggle('locked-active', isLocked);
}

function updateStatusBar() {
    statusSummaryEl.textContent = '';

    if (viewMode === 'house') {
        const rooms = store.state.rooms || [];
        const totalArea = rooms.reduce((sum, r) => sum + (r.room.width * r.room.height) / 10000, 0).toFixed(1);
        const chip = document.createElement('span');
        chip.className = 'status-chip';
        if (houseTool === 'draw-space') {
            chip.textContent = 'ציור חלל (חדר / מסדרון)';
            statusShortcutHintEl.textContent = 'גרור לציור · Shift לביטול הצמדה · Esc לחזרה לבחירה';
        } else if (houseTool === 'draw-wall') {
            chip.textContent = 'ציור קיר חופשי';
            statusShortcutHintEl.textContent = 'גרור לשרטוט קיר · Shift לנעילת זווית · Esc לחזרה לבחירה';
        } else if (houseTool === 'draw-opening') {
            chip.textContent = 'פתיחת מעבר בקיר';
            statusShortcutHintEl.textContent = 'גרור לאורך קיר משותף · Esc לחזרה לבחירה';
        } else if (houseSelectedElementId) {
            const el = store.getHouseElementById(houseSelectedElementId);
            chip.textContent = el?.kind === 'opening' ? 'מעבר פתוח נבחר' : 'קיר חופשי נבחר';
            statusShortcutHintEl.textContent = 'גרור קצוות לשינוי אורך · Delete למחיקה · Esc לביטול';
        } else {
            chip.textContent = `תצוגת כל הבית: ${formatCount(rooms.length, 'חלל', 'חללים')} (${ltrIsolate(totalArea)} מ"ר)`;
            statusShortcutHintEl.textContent = 'גרור להזזה · ידיות לשינוי גודל · R לסיבוב · לחיצה כפולה לפתיחה';
        }
        statusSummaryEl.appendChild(chip);
        return;
    }

    if (pendingPlacePreset) {
        const chip = document.createElement('span');
        chip.className = 'status-chip';
        chip.textContent = `מצב מיקום: ${pendingPlacePreset.preset.name}`;
        statusSummaryEl.appendChild(chip);
        statusShortcutHintEl.textContent = 'לחץ למיקום · R לסיבוב · Shift לביטול הצמדה · Esc לביטול';
        return;
    }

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

    const selectedGroup = store.getSelectedGroup();
    const selectedItems = store.getSelectedItems();
    if (selectedGroup && selectedItems.length > 0) {
        const chip = document.createElement('span');
        chip.className = 'status-chip';
        chip.textContent = `קבוצה "${selectedGroup.name}" (${formatCount(selectedItems.length, 'פריט', 'פריטים')})${selectedGroup.isLocked ? ' · נעולה' : ''}`;
        statusSummaryEl.appendChild(chip);
        statusShortcutHintEl.textContent = selectedGroup.isLocked
            ? 'Ctrl+L לשחרור · Alt+גרירה להזזה זמנית'
            : 'R סיבוב · Ctrl+Shift+G פירוק · לחיצה כפולה על פריט לבחירה בודדת';
        return;
    }

    if (selectedItems.length > 1) {
        const chip = document.createElement('span');
        chip.className = 'status-chip';
        chip.textContent = `${formatCount(selectedItems.length, 'פריט', 'פריטים')} נבחרו`;
        statusSummaryEl.appendChild(chip);
        statusShortcutHintEl.textContent = 'Ctrl+G לקיבוץ · חיצים להזזה · Delete למחיקה';
        return;
    }

    const selected = store.getSelected();
    if (selected) {
        const eff = getEffectiveSize(selected);
        const chip = document.createElement('span');
        chip.className = 'status-chip';
        chip.appendChild(document.createTextNode(`${selected.name} (`));
        const dimsBdi = document.createElement('bdi');
        dimsBdi.className = 'ltr-num';
        dimsBdi.textContent = `${eff.width}×${eff.height}`;
        chip.append(dimsBdi, document.createTextNode(' ס"מ'));
        if (selected.cutout) chip.appendChild(document.createTextNode(' · L'));
        if (selected.rotation) {
            chip.appendChild(document.createTextNode(' · '));
            const rotBdi = document.createElement('bdi');
            rotBdi.className = 'ltr-num';
            rotBdi.textContent = `${selected.rotation}°`;
            chip.appendChild(rotBdi);
        }
        if (selected.isFixed) chip.appendChild(document.createTextNode(' · נעול'));
        chip.appendChild(document.createTextNode(')'));
        statusSummaryEl.appendChild(chip);
        statusShortcutHintEl.textContent = selected.isFixed
            ? 'Ctrl+L לביטול נעילה · Alt+גרירה להזזה מהירה'
            : (selected.cutout ? 'גרור את היהלום לעריכת שבירת הפינה · R סיבוב' : 'R סיבוב · חיצים להזזה · Shift לביטול הצמדה');
        return;
    }

    statusShortcutHintEl.textContent = 'גרור תבנית ללוח · Space+גרירה לפאן · H כל הבית';
}

function renderSidebarList() {
    furnitureCountEl.textContent = formatCount(store.state.furniture.length, 'רהיט', 'רהיטים');
    renderFurnitureList(furnitureListEl, store.state, {
        onSelect: (id) => store.select(id),
        onToggleSelect: (id) => store.toggleSelectItem(id),
        onSelectGroup: (gid) => store.selectGroup(gid),
        onToggleGroupCollapse: (gid) => store.toggleGroupCollapsed(gid),
        onToggleGroupLock: (gid) => {
            const res = store.toggleGroupLock(gid);
            if (res.ok) showToast(res.isLocked ? 'הקבוצה ננעלה' : 'נעילת הקבוצה בוטלה', 'info', 1800);
        },
        onUngroup: (gid) => {
            const res = store.ungroup(gid);
            if (res.ok) showToast('הקבוצה פורקה', 'info', 1800);
        },
        onDeleteGroup: (gid) => {
            const grp = store.getGroupById(gid);
            const res = store.deleteGroup(gid);
            if (res.ok) showToast(grp ? `נמחקה קבוצה "${grp.name}"` : 'הקבוצה נמחקה', 'info', 2000);
        },
        onAddToGroup: (itemId, gid) => {
            const res = store.addItemToGroup(itemId, gid);
            if (res.ok) showToast('הפריט צורף לקבוצה', 'info', 1600);
        },
        onRemoveFromGroup: (itemId) => {
            const res = store.removeItemFromGroup(itemId);
            if (res.ok) showToast('הפריט הוצא מהקבוצה', 'info', 1600);
        },
        onEdit: (id) => openEditModal(id),
        onDelete: (id) => handleDeleteFurniture(id),
        onToggleLock: (id) => {
            const res = store.toggleLock(id);
            if (res.ok) showToast(res.isFixed ? 'הפריט ננעל' : 'הנעילה בוטלה', 'info', 1800);
        },
        onReorder: (fromUi, toUi) => store.reorderByUiIndex(fromUi, toUi),
        onReorderByIds: (fromId, toId, insertAbove) => store.reorderLayerByIds(fromId, toId, insertAbove),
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
    if (reason === 'drag' || reason === 'resize' || reason === 'house-drag') {
        drawCanvasOnly();
        updateStatusBar();
        const sel = store.getSelected();
        if (sel && !inspectorPanel.hidden) syncInspectorFields(sel);
        return;
    }

    if (reason === 'select') {
        syncFurnitureListSelection(furnitureListEl, store.state);
        syncContextualSidebar();
        updateToolbarControls();
        updateStatusBar();
        drawCanvasOnly();
        return;
    }

    if (reason === 'room' || reason === 'room-switch' || reason === 'room-add' ||
        reason === 'room-delete' || reason === 'room-meta' || reason === 'house-element' ||
        (viewMode === 'house' && reason === 'commit') ||
        reason === 'load' || reason === 'undo' || reason === 'redo') {
        updateRoomInputsAndMeta();
        resizeAndRender();
    } else {
        drawCanvasOnly();
    }

    renderSidebarList();
    renderHouseUI();
    syncContextualSidebar();
    updateToolbarControls();
    updateReferenceIndicators();
    updateStatusBar();
    scheduleAutosave();
});

// Mode handling
function setMode(nextMode) {
    if (viewMode === 'house') setViewMode('room');
    clearPlacementMode();
    mode = nextMode;
    isDragging = false;
    isResizing = false;
    activeCutoutAxis = 'both';
    activeResizeHandle = null;
    activeGuides = [];
    measurePreview = null;
    measureDownInfo = null;
    measurement = null;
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
    ctxCutoutLabel.textContent = item.cutout ? 'הפוך למלבן (בטל חיתוך)' : 'שבירת פינה (צורת L)';

    const idx = store.state.furniture.findIndex(f => f.id === id);
    const isTop = idx === store.state.furniture.length - 1;
    const isBottom = idx <= 0;

    const q = sel => furnitureContextMenu.querySelector(sel);
    if (q('[data-ctx="rotate"]')) q('[data-ctx="rotate"]').disabled = item.isFixed;
    if (q('[data-ctx="toggle-cutout"]')) q('[data-ctx="toggle-cutout"]').disabled = item.isFixed;
    if (q('[data-ctx="group"]')) q('[data-ctx="group"]').disabled = store.state.selectedIds.length < 2 && !item.groupId;
    if (q('[data-ctx="select-group"]')) q('[data-ctx="select-group"]').hidden = !item.groupId;
    if (q('[data-ctx="remove-from-group"]')) q('[data-ctx="remove-from-group"]').hidden = !item.groupId;
    if (q('[data-ctx="ungroup"]')) q('[data-ctx="ungroup"]').hidden = !item.groupId;
    if (q('[data-ctx="front"]')) q('[data-ctx="front"]').disabled = isTop;
    if (q('[data-ctx="forward"]')) q('[data-ctx="forward"]').disabled = isTop;
    if (q('[data-ctx="backward"]')) q('[data-ctx="backward"]').disabled = isBottom;
    if (q('[data-ctx="back"]')) q('[data-ctx="back"]').disabled = isBottom;

    positionContextMenu(furnitureContextMenu, clientX, clientY);
}

function openCanvasContextMenu(clientX, clientY, roomPt = null) {
    hideAllMenus();
    lastCanvasContextRoomPt = roomPt;

    const hasRef = store.state.referenceFurniture.length > 0 || Boolean(store.state.backgroundImage);
    const hasItems = store.state.furniture.length > 0;
    const q = sel => canvasContextMenu.querySelector(sel);
    if (q('[data-canvas-ctx="clear-ref"]')) q('[data-canvas-ctx="clear-ref"]').disabled = !hasRef;
    if (q('[data-canvas-ctx="save-ref"]')) q('[data-canvas-ctx="save-ref"]').disabled = !hasItems;
    if (q('[data-canvas-ctx="select-all"]')) q('[data-canvas-ctx="select-all"]').disabled = !hasItems;
    if (q('[data-canvas-ctx="clear-all"]')) q('[data-canvas-ctx="clear-all"]').disabled = !hasItems;

    positionContextMenu(canvasContextMenu, clientX, clientY);
}

// Room Modal (Add / Edit name & kind)
function setRoomModalKind(kind) {
    roomModalKind = kind === 'hallway' ? 'hallway' : 'room';
    const isHall = roomModalKind === 'hallway';
    roomKindRoomBtn.classList.toggle('active', !isHall);
    roomKindRoomBtn.setAttribute('aria-pressed', !isHall ? 'true' : 'false');
    roomKindHallwayBtn.classList.toggle('active', isHall);
    roomKindHallwayBtn.setAttribute('aria-pressed', isHall ? 'true' : 'false');
}

function openRoomModal(modalMode = 'create', targetRoomId = null) {
    hideAllMenus();
    roomModalMode = modalMode;
    roomModalTargetId = targetRoomId;
    setInlineError(roomModalError, '');

    if (modalMode === 'rename') {
        const entry = store.getRoomById(targetRoomId);
        if (!entry) return;
        roomModalTitle.textContent = 'עריכת שם וסוג חלל';
        roomModalPresetsWrap.hidden = true;
        roomModalDimsRow.hidden = true;
        roomModalSubmitBtn.textContent = 'שמור שינויים';
        roomModalNameInput.value = entry.name;
        setRoomModalKind(entry.kind || 'room');
    } else {
        roomModalTitle.textContent = 'הוספת חלל חדש לבית';
        roomModalPresetsWrap.hidden = false;
        roomModalDimsRow.hidden = false;
        roomModalSubmitBtn.textContent = 'צור חלל';
        roomModalNameInput.value = '';
        roomModalWidthInput.value = '400';
        roomModalHeightInput.value = '300';
        setRoomModalKind('room');
    }
    openModal(roomModal, roomModalNameInput);
    if (modalMode === 'rename') roomModalNameInput.select();
}

function handleRoomModalSubmit(e) {
    e.preventDefault();
    if (roomModalMode === 'rename') {
        const res = store.updateRoomMeta(roomModalTargetId, {
            name: roomModalNameInput.value,
            kind: roomModalKind
        });
        if (!res.ok) {
            setInlineError(roomModalError, res.error || 'שם לא תקין');
            return;
        }
        closeModal(roomModal);
        showToast(`"${res.room.name}" עודכן`, 'success', 1800);
        return;
    }

    const fallbackName = roomModalKind === 'hallway'
        ? inferSpaceKindAndName(Number(roomModalWidthInput.value) || 120, Number(roomModalHeightInput.value) || 380, store.state.rooms).name
        : `חדר ${store.state.rooms.length + 1}`;

    const res = store.addRoom({
        name: roomModalNameInput.value || fallbackName,
        width: Number(roomModalWidthInput.value),
        height: Number(roomModalHeightInput.value),
        kind: roomModalKind,
        switchTo: viewMode === 'room'
    });
    if (!res.ok) {
        setInlineError(roomModalError, res.error || 'לא ניתן להוסיף חלל');
        return;
    }
    houseSelectedRoomId = res.room.id;
    closeModal(roomModal);
    showToast(`נוסף "${res.room.name}"`, 'success', 2000);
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

    const effCutout = getEffectiveCutout(item);
    editCutoutEnabled = Boolean(effCutout);
    editCutoutCorner = effCutout?.corner || 'bottom-right';
    setShapeToggleState(editShapeRectBtn, editShapeLBtn, editCutoutFields, editCutoutEnabled);
    editCutoutWInput.value = String(effCutout ? effCutout.width : Math.max(5, Math.round(eff.width * 0.5)));
    editCutoutHInput.value = String(effCutout ? effCutout.height : Math.max(5, Math.round(eff.height * 0.5)));

    buildCornerPicker(editCutoutCorners, editCutoutCorner, (corner) => {
        editCutoutCorner = corner;
        setActiveCorner(editCutoutCorners, corner);
    });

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
    const localW = swapped ? effH : effW;
    const localH = swapped ? effW : effH;

    let nextCutout = null;
    if (editCutoutEnabled) {
        nextCutout = effectiveCutoutToLocal(
            {
                corner: editCutoutCorner,
                width: Number(editCutoutWInput.value),
                height: Number(editCutoutHInput.value)
            },
            item.rotation,
            localW,
            localH
        );
    }

    const res = store.updateFurniture(editingFurnitureId, {
        name: editNameInput.value,
        width: localW,
        height: localH,
        color: editColorInput.value,
        isFixed: editIsFixedInput.checked,
        cutout: nextCutout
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

function handleAddPreset(preset, explicitPos = null, rotation = 0) {
    let pos = explicitPos;
    const rot = normalizeRotation(rotation || 0);
    if (!pos) {
        const placements = computePlacementPositions(
            [{ width: preset.width, height: preset.height, rotation: rot }],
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
        rotation: rot,
        color: preset.color,
        category: preset.category || '',
        shape: preset.shape || '',
        cutout: preset.cutout ? { ...preset.cutout } : null,
        isFixed: Boolean(preset.isFixed)
    });

    if (!res.ok) {
        showToast(res.error, 'error', 3200);
        return;
    }
    showToast(`נוסף "${res.item.name}"${res.item.isFixed ? ' (נעול)' : ''}`, 'success', 1800);
    if (window.innerWidth <= 900) setMobileSidebarOpen(false);
}

function handleAddFurnitureSubmit(e) {
    e.preventDefault();
    const viaEnter = submittedViaEnter;
    submittedViaEnter = false;

    const name = furnitureNameInput.value.trim() || 'רהיט';
    const width = Number(furnitureWidthInput.value);
    const height = Number(furnitureHeightInput.value);
    const cutout = addCutoutEnabled
        ? normalizeCutout({
            corner: addCutoutCorner,
            width: Number(addCutoutWInput.value),
            height: Number(addCutoutHInput.value)
        }, width, height)
        : null;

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
        color: selectedAddColor,
        cutout,
        isFixed: Boolean(addIsFixedInput.checked)
    });

    if (!res.ok) {
        setInlineError(addFormError, res.error || 'לא ניתן להוסיף את הפריט');
        return;
    }

    setInlineError(addFormError, '');
    furnitureNameInput.value = '';
    if (viaEnter) furnitureNameInput.focus();
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    showToast(`נוסף "${res.item.name}"`, 'success', 1800);
}

function handleInspectorFieldCommit() {
    const selected = store.getSelected();
    if (!selected) return;

    const nextName = inspNameInput.value.trim() || 'רהיט';
    if (selected.isFixed) {
        if (nextName !== selected.name) store.updateFurniture(selected.id, { name: nextName });
        setInlineError(inspError, '');
        return;
    }

    const effW = Number(inspWidthInput.value);
    const effH = Number(inspHeightInput.value);
    const nextX = Number(inspXInput.value);
    const nextY = Number(inspYInput.value);
    const swapped = selected.rotation === 90 || selected.rotation === 270;
    const localW = swapped ? effH : effW;
    const localH = swapped ? effW : effH;

    let nextCutout = selected.cutout;
    if (!inspCutoutFields.hidden) {
        nextCutout = effectiveCutoutToLocal(
            {
                corner: inspCutoutCorner,
                width: Number(inspCutoutWInput.value),
                height: Number(inspCutoutHInput.value)
            },
            selected.rotation,
            localW,
            localH
        );
    }

    const res = store.updateFurniture(selected.id, {
        name: nextName,
        width: localW,
        height: localH,
        x: Number.isFinite(nextX) ? nextX : selected.x,
        y: Number.isFinite(nextY) ? nextY : selected.y,
        cutout: nextCutout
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

function handleDeleteSelection() {
    const grp = store.getSelectedGroup();
    if (grp) {
        const res = store.deleteGroup(grp.id);
        if (res.ok) showToast(`נמחקה קבוצה "${grp.name}"`, 'info', 2000);
        return;
    }
    const items = store.getSelectedItems();
    if (items.length === 1) {
        handleDeleteFurniture(items[0].id);
    } else if (items.length > 1) {
        const res = store.deleteItems(items.map(it => it.id));
        if (res.ok) showToast(`נמחקו ${formatCount(res.count, 'פריט', 'פריטים')}`, 'info', 2000);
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

function handleCreateGroupFromSelection(customName = '') {
    const ids = store.state.selectedIds;
    if (ids.length < 2) {
        showToast('בחר לפחות 2 פריטים (Shift+לחיצה או גרירת בחירה) כדי ליצור קבוצה', 'info', 2500);
        return;
    }
    const res = store.createGroup(ids, customName);
    if (res.ok) {
        multiGroupNameInput.value = '';
        showToast(`נוצרה קבוצה "${res.group.name}"`, 'success', 2000);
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
    if (res.ok && res.label) showToast(`בוטל: ${res.label}`, 'info', 1800);
}

function handleRedo() {
    const res = store.redo();
    if (res.ok && res.label) showToast(`בוצע מחדש: ${res.label}`, 'info', 1800);
}

function handleRotateSelected(deltaDeg = 90) {
    if (pendingPlacePreset) {
        pendingPlacePreset.rotation = normalizeRotation(pendingPlacePreset.rotation + deltaDeg);
        if (cursorCm) {
            const c = buildPlacementCandidate(pendingPlacePreset.preset, cursorCm, pendingPlacePreset.rotation, false);
            placementPreview = { item: c.item, fits: c.fits, showDistances: true };
            activeGuides = c.guides;
            drawCanvasOnly();
        }
        return;
    }
    if (presetDrag && presetDrag.started) {
        presetDrag.rotation = normalizeRotation(presetDrag.rotation + deltaDeg);
        if (presetDrag.lastRoomPt) {
            const c = buildPlacementCandidate(
                presetDrag.preset,
                presetDrag.lastRoomPt,
                presetDrag.rotation,
                Boolean(presetDrag.lastShiftKey)
            );
            placementPreview = { item: c.item, fits: c.fits, showDistances: true };
            activeGuides = c.guides;
            drawCanvasOnly();
        }
        return;
    }
    const grp = store.getSelectedGroup();
    if (grp) {
        const res = store.rotateGroup(grp.id, deltaDeg);
        if (!res.ok && res.error) showToast(res.error, 'error');
        return;
    }
    const selected = store.getSelected();
    if (!selected) return;
    const res = store.rotateFurniture(selected.id, deltaDeg);
    if (!res.ok && res.error) showToast(res.error, 'error');
}

function handleDuplicateSelected() {
    const grp = store.getSelectedGroup();
    if (grp) {
        const res = store.duplicateGroup(grp.id);
        if (res.ok) showToast(`שוכפלה קבוצה "${res.group.name}"`, 'success', 1800);
        return;
    }
    const selected = store.getSelected();
    if (!selected) return;
    const res = store.duplicateFurniture(selected.id);
    if (res.ok) showToast(`שוכפל "${res.item.name}"`, 'success', 1800);
}

function handleToggleCutoutForItem(itemId) {
    const item = store.getById(itemId);
    if (!item) return;
    if (item.isFixed) {
        showToast('לא ניתן לשנות צורה של פריט נעול', 'warning', 2000);
        return;
    }
    if (item.cutout) {
        store.updateFurniture(itemId, { cutout: null });
        showToast('הפריט הפך למלבן', 'info', 1600);
    } else {
        const cutout = makeDefaultCutout(item.width, item.height, 'bottom-right');
        store.updateFurniture(itemId, { cutout });
        showToast('נוספה שבירת פינה (צורת L) — גרור את היהלום לעריכה', 'success', 2200);
    }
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
    if (viewMode === 'house') {
        if (houseTool !== 'select') {
            canvas.style.cursor = 'crosshair';
            return;
        }
        if (handleHit) {
            canvas.style.cursor = handleHit.cursor;
            return;
        }
        if (houseResizingRoom || houseDraggingElement || isDraggingHouseRoom) {
            canvas.style.cursor = 'grabbing';
            return;
        }
        canvas.style.cursor = (houseHoveredElementId || houseHoveredRoomId) ? 'grab' : 'default';
        return;
    }
    if (pendingPlacePreset) {
        canvas.style.cursor = 'crosshair';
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
        canvas.style.cursor = store.isItemEffectivelyLocked(itemHit) ? 'default' : 'grab';
        return;
    }
    canvas.style.cursor = 'default';
}

// Canvas coordinate helper
function getCanvasLocalPos(e) {
    const rect = canvas.getBoundingClientRect();
    return { px: e.clientX - rect.left, py: e.clientY - rect.top };
}

function isPointInsideStage(clientX, clientY) {
    const r = canvasStage.getBoundingClientRect();
    return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}

// Pointer-based drag-and-drop from preset tiles to canvas
function createDragGhost(preset) {
    const ghost = document.createElement('div');
    ghost.className = 'preset-drag-ghost';
    ghost.appendChild(createIcon(preset.icon, 16));
    const txt = document.createElement('span');
    txt.textContent = preset.name;
    ghost.appendChild(txt);
    document.body.appendChild(ghost);
    return ghost;
}

function onPresetPointerMove(e) {
    if (!presetDrag || e.pointerId !== presetDrag.pointerId) return;
    const dist = Math.hypot(e.clientX - presetDrag.startX, e.clientY - presetDrag.startY);
    const threshold = presetDrag.pointerType === 'touch' ? 10 : 6;

    if (!presetDrag.started && dist >= threshold) {
        presetDrag.started = true;
        presetDrag.btn.dataset.suppressClick = '1';
        document.body.classList.add('preset-dragging');
        if (viewMode === 'house') setViewMode('room');
        if (mode === 'measure') setMode('select');
        clearPlacementMode();
        if (window.innerWidth <= 900) setMobileSidebarOpen(false);
        presetDrag.ghostEl = createDragGhost(presetDrag.preset);
    }

    if (!presetDrag.started) return;

    if (isPointInsideStage(e.clientX, e.clientY)) {
        if (presetDrag.ghostEl) presetDrag.ghostEl.style.opacity = '0';
        const { px, py } = getCanvasLocalPos(e);
        const roomPt = renderer.canvasPxToRoomCm(px, py);
        presetDrag.lastRoomPt = roomPt;
        presetDrag.lastShiftKey = e.shiftKey;
        const cand = buildPlacementCandidate(presetDrag.preset, roomPt, presetDrag.rotation, e.shiftKey);
        placementPreview = { item: cand.item, fits: cand.fits, showDistances: true };
        activeGuides = cand.guides;
        drawCanvasOnly();
    } else {
        presetDrag.lastRoomPt = null;
        presetDrag.lastShiftKey = false;
        if (presetDrag.ghostEl) {
            presetDrag.ghostEl.style.opacity = '1';
            presetDrag.ghostEl.style.left = `${e.clientX}px`;
            presetDrag.ghostEl.style.top = `${e.clientY}px`;
        }
        if (placementPreview) {
            placementPreview = null;
            activeGuides = [];
            drawCanvasOnly();
        }
    }
}

function cleanupPresetDrag() {
    if (!presetDrag) return;
    if (presetDrag.ghostEl) presetDrag.ghostEl.remove();
    document.body.classList.remove('preset-dragging');
    window.removeEventListener('pointermove', onPresetPointerMove);
    window.removeEventListener('pointerup', onPresetPointerUp);
    window.removeEventListener('pointercancel', onPresetPointerCancel);
    presetDrag = null;
    placementPreview = null;
    activeGuides = [];
    drawCanvasOnly();
}

function onPresetPointerUp(e) {
    if (!presetDrag || e.pointerId !== presetDrag.pointerId) return;
    const stateSnap = presetDrag;
    const droppedInside = stateSnap.started && isPointInsideStage(e.clientX, e.clientY);
    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const cand = droppedInside
        ? buildPlacementCandidate(stateSnap.preset, roomPt, stateSnap.rotation, e.shiftKey)
        : null;

    cleanupPresetDrag();

    if (droppedInside && cand) {
        if (!cand.fits) {
            showToast('הפריט גדול מדי עבור החדר', 'error', 2800);
            return;
        }
        handleAddPreset(stateSnap.preset, { x: cand.item.x, y: cand.item.y }, cand.item.rotation);
    }
}

function onPresetPointerCancel(e) {
    if (!presetDrag || e.pointerId !== presetDrag.pointerId) return;
    cleanupPresetDrag();
}

function startPresetPointerDown(e, preset, btn) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (presetDrag) cleanupPresetDrag();
    presetDrag = {
        preset,
        btn,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        started: false,
        rotation: 0,
        ghostEl: null
    };
    window.addEventListener('pointermove', onPresetPointerMove);
    window.addEventListener('pointerup', onPresetPointerUp);
    window.addEventListener('pointercancel', onPresetPointerCancel);
}

// Multi-touch & Panning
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

// Ctrl/Cmd + Wheel cursor-anchored zoom (zooming out past minimum enters House View)
canvasStage.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (viewMode === 'room' && e.deltaY > 0 && zoom <= 0.44) {
        setViewMode('house');
        return;
    }
    const factor = Math.exp(-e.deltaY * 0.0022);
    const base = viewMode === 'house' ? houseZoom : zoom;
    setZoomAnchored(base * factor, e.clientX, e.clientY);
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
        activeCutoutAxis = 'both';
        isDraggingHouseRoom = false;
        houseResizingRoom = null;
        houseDraggingElement = null;
        houseDrawState = null;
        marqueeActive = false;
        marqueeRectPx = null;
        measureDownInfo = null;
        activeGuides = [];
        const pts = Array.from(activePointers.values());
        pinchState = {
            startDist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
            startZoom: viewMode === 'house' ? houseZoom : zoom
        };
        return;
    }

    const { px, py } = getCanvasLocalPos(e);

    // Whole-House View pointerdown
    if (viewMode === 'house') {
        const ptCm = renderer.housePxToCm(px, py);
        const snapThresh = Math.max(15, computePixelSnapThreshold(renderer.houseMetrics.scale) * 2.2);

        // Draw tools (space / freeform wall / open passage)
        if (houseTool !== 'select') {
            const snap = snapHousePoint(ptCm, store.state.rooms, store.state.houseElements, {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: 10,
                snapThresholdCm: snapThresh
            });
            const drawKind = houseTool === 'draw-space'
                ? 'space'
                : (houseTool === 'draw-opening' ? 'opening' : 'wall');
            houseDrawState = {
                kind: drawKind,
                p1: { x: snap.x, y: snap.y },
                p2: { x: snap.x, y: snap.y }
            };
            houseSnapIndicatorCm = snap.snapped ? { x: snap.x, y: snap.y } : null;
            activeGuides = snap.guides;
            canvas.setPointerCapture(e.pointerId);
            drawCanvasOnly();
            return;
        }

        // Priority 1: selected room resize / rotate handles
        if (!houseSelectedElementId) {
            const rHandle = renderer.hitTestHouseRoomHandle(store.state, houseSelectedRoomId || store.state.activeRoomId, px, py);
            if (rHandle) {
                if (rHandle.type === 'house-room-rotate') {
                    const res = store.rotateRoom(rHandle.roomId, e.shiftKey ? -90 : 90);
                    if (res.ok) showToast(`"${res.room.name}" סובב ב-${ltrIsolate(e.shiftKey ? '-90°' : '90°')}`, 'info', 1600);
                    return;
                }
                if (rHandle.type === 'house-room-resize') {
                    const entry = store.getRoomById(rHandle.roomId);
                    if (entry) {
                        houseResizingRoom = {
                            roomId: entry.id,
                            handle: rHandle.handle,
                            startRoom: {
                                id: entry.id,
                                houseX: entry.houseX,
                                houseY: entry.houseY,
                                room: { ...entry.room },
                                furniture: entry.furniture.map(f => ({ ...f }))
                            },
                            startFurniture: entry.furniture.map(f => ({ ...f, cutout: f.cutout ? { ...f.cutout } : null })),
                            startRefFurniture: entry.referenceFurniture.map(f => ({ ...f, cutout: f.cutout ? { ...f.cutout } : null })),
                            snapshot: store.captureSnapshot(`שינוי מידות "${entry.name}"`)
                        };
                        canvas.style.cursor = rHandle.cursor;
                        canvas.setPointerCapture(e.pointerId);
                        return;
                    }
                }
            }
        }

        // Priority 2: selected element endpoint handle
        if (houseSelectedElementId) {
            const eHandle = renderer.hitTestHouseElementHandle(store.state, houseSelectedElementId, px, py);
            if (eHandle) {
                const el = store.getHouseElementById(eHandle.elementId);
                if (el) {
                    houseDraggingElement = {
                        elementId: el.id,
                        mode: eHandle.endpoint,
                        startEl: { ...el },
                        startPtCm: ptCm,
                        snapshot: store.captureSnapshot(el.kind === 'opening' ? 'עריכת מעבר פתוח' : 'עריכת קיר חופשי')
                    };
                    canvas.setPointerCapture(e.pointerId);
                    updateCanvasCursor(eHandle);
                    return;
                }
            }
        }

        // Priority 3: freeform wall / opening body drag
        const hitEl = renderer.hitTestHouseElement(store.state.houseElements, px, py);
        if (hitEl) {
            houseSelectedElementId = hitEl.id;
            houseDraggingElement = {
                elementId: hitEl.id,
                mode: 'body',
                startEl: { ...hitEl },
                startPtCm: ptCm,
                snapshot: store.captureSnapshot(hitEl.kind === 'opening' ? 'הזזת מעבר פתוח' : 'הזזת קיר חופשי')
            };
            canvas.setPointerCapture(e.pointerId);
            renderHouseUI();
            updateStatusBar();
            updateCanvasCursor();
            drawCanvasOnly();
            return;
        }

        // Priority 4: room body select & drag
        const hitRoom = renderer.hitTestHouseRoom(store.state.rooms, px, py);
        if (hitRoom) {
            houseSelectedElementId = null;
            houseSelectedRoomId = hitRoom.id;
            store.setActiveRoom(hitRoom.id);
            isDraggingHouseRoom = true;
            houseDragRoomId = hitRoom.id;
            houseDragStartSnapshot = store.captureSnapshot(`הזזת "${hitRoom.name}"`);
            houseDragOffsetCm = { x: ptCm.x - hitRoom.houseX, y: ptCm.y - hitRoom.houseY };
            canvas.setPointerCapture(e.pointerId);
            renderHouseUI();
            updateStatusBar();
            updateCanvasCursor();
            drawCanvasOnly();
            return;
        }

        // Empty canvas clears element selection
        if (houseSelectedElementId) {
            houseSelectedElementId = null;
            renderHouseUI();
            updateStatusBar();
            drawCanvasOnly();
        }
        return;
    }

    const roomPt = renderer.canvasPxToRoomCm(px, py);

    // Click-to-place mode (e.g. clicked a locked fixture preset)
    if (pendingPlacePreset) {
        const cand = buildPlacementCandidate(pendingPlacePreset.preset, roomPt, pendingPlacePreset.rotation, e.shiftKey);
        if (!cand.fits) {
            showToast('הפריט גדול מדי עבור החדר', 'error', 2800);
            return;
        }
        const preset = pendingPlacePreset.preset;
        clearPlacementMode();
        handleAddPreset(preset, { x: cand.item.x, y: cand.item.y }, cand.item.rotation);
        return;
    }

    // Measure Mode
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

    // Select Mode: check resize / cutout / rotate / group-rotate handles first!
    const handleHit = renderer.hitTestSelectionHandle(store.state, px, py);
    if (handleHit) {
        if (handleHit.type === 'group-rotate') {
            handleRotateSelected(e.shiftKey ? -90 : 90);
            return;
        }
        const selected = store.getSelected();
        if (selected && !selected.isFixed) {
            if (handleHit.type === 'rotate') {
                handleRotateSelected(e.shiftKey ? -90 : 90);
                return;
            }
            if (handleHit.type === 'cutout') {
                isResizing = true;
                resizingMode = 'cutout';
                activeCutoutAxis = handleHit.axis || 'both';
                dragStartSnapshot = store.captureSnapshot('עריכת שבירת פינה');
                canvas.style.cursor = handleHit.cursor;
                canvas.setPointerCapture(e.pointerId);
                return;
            }
            if (handleHit.type === 'resize') {
                isResizing = true;
                resizingMode = 'resize';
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
        // Multi-select toggle with Shift / Ctrl / Cmd
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
            store.toggleSelectItem(hit.id);
            return;
        }

        // Determine whether to drag single item, whole group, or multi-selection
        let dragTargets = [hit];
        let nextDragMode = 'single';

        if (hit.groupId && store.state.selectedId !== hit.id) {
            store.selectGroup(hit.groupId);
            dragTargets = store.getGroupMembers(hit.groupId);
            nextDragMode = 'group';
        } else if (store.state.selectedIds.length > 1 && store.state.selectedIds.includes(hit.id) && !store.state.selectedGroupId) {
            dragTargets = store.getSelectedItems();
            nextDragMode = 'group';
        } else {
            store.select(hit.id);
        }

        const anyLocked = dragTargets.some(it => store.isItemEffectivelyLocked(it));
        if (anyLocked && !e.altKey) {
            pendingLockedHitId = hit.id;
            pendingLockedStartPx = { x: e.clientX, y: e.clientY };
            lockedDragNotified = false;
            return;
        }

        dragAllowFixed = anyLocked && e.altKey;
        isDragging = true;
        dragMode = nextDragMode;
        dragGroupIds = dragTargets.map(it => it.id);
        dragStartRoomPt = roomPt;
        dragStartPosMap = new Map(dragTargets.map(it => [it.id, { x: it.x, y: it.y }]));
        dragStartSnapshot = store.captureSnapshot(nextDragMode === 'group' ? 'הזזת קבוצה' : 'הזזת פריט');
        dragOffsetCm = { x: roomPt.x - hit.x, y: roomPt.y - hit.y };
        canvas.setPointerCapture(e.pointerId);
        updateCanvasCursor();
        return;
    }

    // Empty canvas click starts marquee rubber-band selection
    marqueeActive = true;
    marqueeStartPx = { x: px, y: py };
    marqueeRectPx = null;
    canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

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

    // House View move
    if (viewMode === 'house') {
        const ptCm = renderer.housePxToCm(px, py);
        const snapThresh = Math.max(15, computePixelSnapThreshold(renderer.houseMetrics.scale) * 2.2);
        cursorCoordsValEl.textContent = `${Math.round(ptCm.x)}, ${Math.round(ptCm.y)}`;

        if (houseDrawState) {
            const isLine = houseDrawState.kind !== 'space';
            const snap = snapHousePoint(ptCm, store.state.rooms, store.state.houseElements, {
                snapEnabled: store.state.settings.snapEnabled && !(e.shiftKey && !isLine),
                gridSnapCm: 10,
                snapThresholdCm: snapThresh,
                anchorPt: houseDrawState.p1,
                lockOrtho: isLine && e.shiftKey,
                autoOrtho: isLine
            });
            houseDrawState.p2 = { x: snap.x, y: snap.y };
            houseSnapIndicatorCm = snap.snapped ? { x: snap.x, y: snap.y } : null;
            activeGuides = snap.guides;
            drawCanvasOnly();
            return;
        }

        if (houseResizingRoom) {
            const res = computeResizedHouseRoom(
                houseResizingRoom.startRoom,
                houseResizingRoom.handle,
                ptCm,
                store.state.rooms,
                {
                    snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                    gridSnapCm: 10,
                    snapThresholdCm: snapThresh
                }
            );
            activeGuides = res.guides;
            store.resizeRoomTransient(houseResizingRoom.roomId, {
                houseX: res.houseX,
                houseY: res.houseY,
                width: res.width,
                height: res.height,
                furnitureShiftX: res.furnitureShiftX,
                furnitureShiftY: res.furnitureShiftY,
                baseFurniture: houseResizingRoom.startFurniture,
                baseReferenceFurniture: houseResizingRoom.startRefFurniture
            });
            return;
        }

        if (houseDraggingElement) {
            const { elementId, mode: dragM, startEl, startPtCm } = houseDraggingElement;
            if (dragM === 'body') {
                const dx = ptCm.x - startPtCm.x;
                const dy = ptCm.y - startPtCm.y;
                const step = store.state.settings.snapEnabled && !e.shiftKey ? 10 : 1;
                const sdx = Math.round(dx / step) * step;
                const sdy = Math.round(dy / step) * step;
                store.updateHouseElementTransient(elementId, {
                    x1: startEl.x1 + sdx,
                    y1: startEl.y1 + sdy,
                    x2: startEl.x2 + sdx,
                    y2: startEl.y2 + sdy
                });
            } else {
                const anchor = dragM === 'p1'
                    ? { x: startEl.x2, y: startEl.y2 }
                    : { x: startEl.x1, y: startEl.y1 };
                const snap = snapHousePoint(ptCm, store.state.rooms, store.state.houseElements, {
                    snapEnabled: store.state.settings.snapEnabled,
                    gridSnapCm: 10,
                    snapThresholdCm: snapThresh,
                    anchorPt: anchor,
                    lockOrtho: e.shiftKey,
                    autoOrtho: true,
                    ignoreElementId: elementId
                });
                activeGuides = snap.guides;
                if (dragM === 'p1') {
                    store.updateHouseElementTransient(elementId, { x1: snap.x, y1: snap.y });
                } else {
                    store.updateHouseElementTransient(elementId, { x2: snap.x, y2: snap.y });
                }
            }
            return;
        }

        if (isDraggingHouseRoom && houseDragRoomId) {
            const moving = store.getRoomById(houseDragRoomId);
            if (!moving) return;
            const snapped = computeSnappedRoomPosition(
                ptCm.x - houseDragOffsetCm.x,
                ptCm.y - houseDragOffsetCm.y,
                moving,
                store.state.rooms,
                {
                    snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                    gridSnapCm: 10,
                    snapThresholdCm: Math.max(15, computePixelSnapThreshold(renderer.houseMetrics.scale) * 2)
                }
            );
            activeGuides = snapped.guides;
            store.moveRoomTransient(houseDragRoomId, snapped.x, snapped.y);
            return;
        }

        // Idle hover feedback in draw tools
        if (houseTool !== 'select') {
            const snap = snapHousePoint(ptCm, store.state.rooms, store.state.houseElements, {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: 10,
                snapThresholdCm: snapThresh
            });
            houseSnapIndicatorCm = snap.snapped ? { x: snap.x, y: snap.y } : null;
            updateCanvasCursor();
            drawCanvasOnly();
            return;
        }

        // Idle hover feedback in select tool
        let hHit = null;
        if (houseSelectedElementId) {
            hHit = renderer.hitTestHouseElementHandle(store.state, houseSelectedElementId, px, py);
        } else {
            hHit = renderer.hitTestHouseRoomHandle(store.state, houseSelectedRoomId || store.state.activeRoomId, px, py);
        }
        const hitEl = hHit ? null : renderer.hitTestHouseElement(store.state.houseElements, px, py);
        const hitRoom = (hHit || hitEl) ? null : renderer.hitTestHouseRoom(store.state.rooms, px, py);
        const nextElHover = hitEl ? hitEl.id : null;
        const nextRoomHover = hitRoom ? hitRoom.id : null;
        if (nextElHover !== houseHoveredElementId || nextRoomHover !== houseHoveredRoomId || hHit) {
            houseHoveredElementId = nextElHover;
            houseHoveredRoomId = nextRoomHover;
            updateCanvasCursor(hHit);
            drawCanvasOnly();
        } else {
            updateCanvasCursor(null);
        }
        return;
    }

    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const insideRoom = roomPt.x >= 0 && roomPt.x <= store.state.room.width &&
        roomPt.y >= 0 && roomPt.y <= store.state.room.height;

    cursorCm = insideRoom ? { x: round1(roomPt.x), y: round1(roomPt.y) } : null;
    cursorCoordsValEl.textContent = insideRoom ? `${Math.round(roomPt.x)}, ${Math.round(roomPt.y)}` : '—';

    // Gentle hint when user tries regular drag on locked item
    if (pendingLockedHitId && pendingLockedStartPx && !lockedDragNotified) {
        if (Math.hypot(e.clientX - pendingLockedStartPx.x, e.clientY - pendingLockedStartPx.y) > 6) {
            lockedDragNotified = true;
            showToast('הפריט נעול — בטל נעילה עם Ctrl+L או גרור עם Alt', 'warning', 2500);
        }
    }

    // Placement mode preview
    if (pendingPlacePreset) {
        const cand = buildPlacementCandidate(pendingPlacePreset.preset, roomPt, pendingPlacePreset.rotation, e.shiftKey);
        placementPreview = { item: cand.item, fits: cand.fits, showDistances: true };
        activeGuides = cand.guides;
        drawCanvasOnly();
        return;
    }

    // Marquee drag
    if (marqueeActive && marqueeStartPx) {
        marqueeRectPx = { x1: marqueeStartPx.x, y1: marqueeStartPx.y, x2: px, y2: py };
        drawCanvasOnly();
        return;
    }

    const thresholdCm = computePixelSnapThreshold(renderer.metrics.scale);

    // Measure Mode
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

    // Cutout diamond & inner-edge handle drag
    if (isResizing && resizingMode === 'cutout' && store.state.selectedId) {
        const selected = store.getSelected();
        if (!selected) return;
        const res = computeResizedCutout(
            selected,
            roomPt,
            store.state.room,
            store.state.furniture,
            {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: store.state.settings.gridSnapCm,
                snapThresholdCm: thresholdCm,
                axis: activeCutoutAxis
            }
        );
        activeGuides = res.guides;
        store.resizeCutoutTransient(selected.id, res.cutout);
        return;
    }

    // Outer edge & corner resize drag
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
            height: resized.height,
            ...(resized.cutout !== undefined ? { cutout: resized.cutout } : {})
        });
        return;
    }

    // Group / multi-item rigid drag
    if (isDragging && dragMode === 'group' && dragGroupIds.length > 0 && dragStartPosMap) {
        const rawDx = roomPt.x - dragStartRoomPt.x;
        const rawDy = roomPt.y - dragStartRoomPt.y;
        const baseItems = store.state.furniture
            .filter(f => dragStartPosMap.has(f.id))
            .map(f => ({ ...f, ...dragStartPosMap.get(f.id) }));
        const snapped = computeGroupSnappedDelta(
            baseItems,
            rawDx,
            rawDy,
            store.state.furniture,
            store.state.room,
            {
                snapEnabled: store.state.settings.snapEnabled && !e.shiftKey,
                gridSnapCm: store.state.settings.gridSnapCm,
                snapThresholdCm: thresholdCm
            }
        );
        activeGuides = snapped.guides;
        store.moveItemsTransient(dragGroupIds, snapped.dx, snapped.dy, dragStartPosMap, { allowFixed: dragAllowFixed });
        return;
    }

    // Single-item drag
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
        store.moveFurnitureTransient(selected.id, snapped.x, snapped.y, { allowFixed: dragAllowFixed });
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
    if (activePointers.size < 2) pinchState = null;

    pendingLockedHitId = null;
    pendingLockedStartPx = null;
    lockedDragNotified = false;

    if (houseDrawState) {
        const draw = houseDrawState;
        houseDrawState = null;
        houseSnapIndicatorCm = null;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        const { p1, p2 } = draw;
        if (draw.kind === 'space') {
            const left = Math.min(p1.x, p2.x);
            const top = Math.min(p1.y, p2.y);
            const w = round1(Math.abs(p2.x - p1.x));
            const h = round1(Math.abs(p2.y - p1.y));
            if (w >= 50 && h >= 50) {
                const { kind, name } = inferSpaceKindAndName(w, h, store.state.rooms);
                const res = store.addRoom({
                    name,
                    width: w,
                    height: h,
                    houseX: left,
                    houseY: top,
                    kind,
                    switchTo: false
                });
                if (res.ok) {
                    houseSelectedElementId = null;
                    houseSelectedRoomId = res.room.id;
                    showToast(`נוסף "${res.room.name}" (${ltrIsolate(`${w}×${h}`)} ס"מ)`, 'success', 2000);
                } else if (res.error) {
                    showToast(res.error, 'error', 2600);
                }
            } else if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 8) {
                showToast(`מינימום לגודל חלל הוא ${ltrIsolate('50×50')} ס"מ`, 'warning', 2200);
            }
        } else {
            const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
            if (len >= 20) {
                const res = store.addHouseElement({
                    kind: draw.kind,
                    x1: p1.x,
                    y1: p1.y,
                    x2: p2.x,
                    y2: p2.y
                });
                if (res.ok) {
                    showToast(draw.kind === 'opening' ? 'נוסף מעבר פתוח' : 'נוסף קיר חופשי', 'success', 1800);
                } else if (res.error) {
                    showToast(res.error, 'warning', 2200);
                }
            } else if (len > 4) {
                showToast(`האורך המינימלי הוא ${ltrIsolate('20')} ס"מ`, 'warning', 2000);
            }
        }
        updateCanvasCursor();
        drawCanvasOnly();
        return;
    }

    if (houseResizingRoom) {
        const r = houseResizingRoom;
        houseResizingRoom = null;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        store.commitRoomTransform(r.roomId, r.snapshot, 'שינוי מידות חלל');
        updateCanvasCursor();
        drawCanvasOnly();
        return;
    }

    if (houseDraggingElement) {
        const d = houseDraggingElement;
        houseDraggingElement = null;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        store.commitHouseElementTransform(
            d.elementId,
            d.snapshot,
            d.startEl.kind === 'opening' ? 'עריכת מעבר פתוח' : 'עריכת קיר חופשי'
        );
        updateCanvasCursor();
        drawCanvasOnly();
        return;
    }

    if (isDraggingHouseRoom) {
        const id = houseDragRoomId;
        const snap = houseDragStartSnapshot;
        isDraggingHouseRoom = false;
        houseDragRoomId = null;
        houseDragStartSnapshot = null;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        if (id && snap) store.commitRoomMove(id, snap);
        updateCanvasCursor();
        drawCanvasOnly();
        return;
    }

    if (marqueeActive) {
        marqueeActive = false;
        const r = marqueeRectPx;
        marqueeRectPx = null;
        marqueeStartPx = null;
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        if (r && (Math.abs(r.x2 - r.x1) > 5 || Math.abs(r.y2 - r.y1) > 5)) {
            const p1 = renderer.canvasPxToRoomCm(Math.min(r.x1, r.x2), Math.min(r.y1, r.y2));
            const p2 = renderer.canvasPxToRoomCm(Math.max(r.x1, r.x2), Math.max(r.y1, r.y2));
            const selRect = { left: p1.x, top: p1.y, right: p2.x, bottom: p2.y };
            const hitIds = store.state.furniture
                .filter(item => itemIntersectsRect(item, selRect))
                .map(item => item.id);
            store.selectMultiple(hitIds);
        } else {
            store.select(null);
        }
        drawCanvasOnly();
        return;
    }

    if (measureDownInfo && measureDownInfo.pointerId === e.pointerId) {
        const info = measureDownInfo;
        measureDownInfo = null;
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        if (!info.dragged) {
            if (info.hitId) {
                if (measurement?.type === 'furniture' && measurement.firstId && !measurement.secondId && measurement.firstId !== info.hitId) {
                    measurement = { type: 'furniture', firstId: measurement.firstId, secondId: info.hitId };
                    measurePreview = null;
                } else {
                    measurement = { type: 'furniture', firstId: info.hitId, secondId: null };
                }
            } else {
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
        const rMode = resizingMode;
        isResizing = false;
        resizingMode = null;
        activeResizeHandle = null;
        activeCutoutAxis = 'both';
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        if (id && dragStartSnapshot) {
            store.commitFurnitureTransform(id, dragStartSnapshot, rMode === 'cutout' ? 'עריכת שבירת פינה' : 'שינוי גודל');
        }
        dragStartSnapshot = null;
        updateCanvasCursor();
        drawCanvasOnly();
        return;
    }

    if (isDragging) {
        const dMode = dragMode;
        const dIds = dragGroupIds;
        const singleId = store.state.selectedId;
        isDragging = false;
        dragAllowFixed = false;
        dragMode = 'single';
        dragGroupIds = [];
        dragStartPosMap = null;
        activeGuides = [];
        if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
        if (dragStartSnapshot) {
            if (dMode === 'group' && dIds.length > 0) {
                store.commitItemsTransform(dIds, dragStartSnapshot, 'הזזת קבוצה');
            } else if (singleId) {
                store.commitFurnitureTransform(singleId, dragStartSnapshot, 'הזזת פריט');
            }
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
    if (!isDragging && !isResizing && !pendingPlacePreset && !houseDrawState && !houseResizingRoom && !houseDraggingElement) {
        hoveredId = null;
        houseHoveredRoomId = null;
        houseHoveredElementId = null;
        houseSnapIndicatorCm = null;
        if (mode === 'measure') measurePreview = null;
    }
    drawCanvasOnly();
});

canvas.addEventListener('dblclick', (e) => {
    const { px, py } = getCanvasLocalPos(e);
    if (viewMode === 'house') {
        if (houseTool !== 'select') return;
        if (renderer.hitTestHouseElement(store.state.houseElements, px, py)) return;
        const hitRoom = renderer.hitTestHouseRoom(store.state.rooms, px, py);
        if (hitRoom) {
            store.setActiveRoom(hitRoom.id);
            setViewMode('room');
        }
        return;
    }
    if (mode !== 'select' || pendingPlacePreset) return;
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    if (!hit) return;

    // Double-clicking a member of a selected group drills into that individual item
    if (hit.groupId && store.state.selectedGroupId === hit.groupId) {
        store.select(hit.id);
        return;
    }
    store.select(hit.id);
    openEditModal(hit.id);
});

canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (viewMode === 'house') return;
    const { px, py } = getCanvasLocalPos(e);
    const roomPt = renderer.canvasPxToRoomCm(px, py);
    const hit = findFurnitureAtPoint(store.state.furniture, roomPt.x, roomPt.y);
    if (hit) {
        if (!store.state.selectedIds.includes(hit.id)) store.select(hit.id);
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
            hydrateAllRoomImages();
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
roomSwitcherTrigger.addEventListener('click', (e) => {
    e.stopPropagation();
    renderHouseUI();
    togglePopover(roomSwitcherPopover, roomSwitcherTrigger);
});
switcherHouseViewBtn.addEventListener('click', () => {
    hideAllMenus();
    setViewMode('house');
});
switcherAddRoomBtn.addEventListener('click', () => openRoomModal('create'));
backToRoomBtn.addEventListener('click', () => setViewMode('room'));
houseAddCustomRoomBtn.addEventListener('click', () => openRoomModal('create'));
houseViewToggleBtn.addEventListener('click', () => setViewMode(viewMode === 'house' ? 'room' : 'house'));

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
houseToolSelectBtn.addEventListener('click', () => setHouseTool('select'));
houseToolSpaceBtn.addEventListener('click', () => setHouseTool('draw-space'));
houseToolWallBtn.addEventListener('click', () => setHouseTool('draw-wall'));
houseToolOpeningBtn.addEventListener('click', () => setHouseTool('draw-opening'));
houseQuickDrawSpaceBtn.addEventListener('click', () => setHouseTool(houseTool === 'draw-space' ? 'select' : 'draw-space'));
houseQuickDrawWallBtn.addEventListener('click', () => setHouseTool(houseTool === 'draw-wall' ? 'select' : 'draw-wall'));
houseQuickDrawOpeningBtn.addEventListener('click', () => setHouseTool(houseTool === 'draw-opening' ? 'select' : 'draw-opening'));
roomKindRoomBtn.addEventListener('click', () => setRoomModalKind('room'));
roomKindHallwayBtn.addEventListener('click', () => setRoomModalKind('hallway'));
cancelPlacementBtn.addEventListener('click', () => {
    if (viewMode === 'house' && houseTool !== 'select') {
        setHouseTool('select');
    } else {
        clearPlacementMode();
    }
});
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
layersGroupBtn.addEventListener('click', () => handleCreateGroupFromSelection());

exportPngBtn.addEventListener('click', () => {
    if (viewMode === 'house') renderer.exportHousePng(store.state);
    else renderer.exportPng(store.state);
    showToast('תמונת PNG יוצאה בהצלחה', 'success', 2000);
});
helpBtn.addEventListener('click', () => openModal(helpModal));

mobileSidebarToggle.addEventListener('click', () => {
    setMobileSidebarOpen(!sidebar.classList.contains('mobile-open'));
});
sidebarBackdrop.addEventListener('click', () => setMobileSidebarOpen(false));

// Zoom HUD
zoomOutBtn.addEventListener('click', () => {
    if (viewMode === 'room' && zoom <= 0.45) {
        setViewMode('house');
        return;
    }
    const base = viewMode === 'house' ? houseZoom : zoom;
    setZoomAnchored(base / 1.18);
});
zoomInBtn.addEventListener('click', () => {
    const base = viewMode === 'house' ? houseZoom : zoom;
    setZoomAnchored(base * 1.18);
});
zoomFitBtn.addEventListener('click', () => {
    if (viewMode === 'house') houseZoom = 1;
    else zoom = 1;
    resizeAndRender();
});
zoomResetFitBtn.addEventListener('click', () => {
    if (viewMode === 'house') houseZoom = 1;
    else zoom = 1;
    resizeAndRender();
});

// Sidebar Tabs & Add Form
tabPresetsBtn.addEventListener('click', () => switchAddTab('presets'));
tabCustomBtn.addEventListener('click', () => switchAddTab('custom'));

addShapeRectBtn.addEventListener('click', () => {
    addCutoutEnabled = false;
    setShapeToggleState(addShapeRectBtn, addShapeLBtn, addCutoutFields, false);
});
addShapeLBtn.addEventListener('click', () => {
    addCutoutEnabled = true;
    const def = makeDefaultCutout(Number(furnitureWidthInput.value), Number(furnitureHeightInput.value), addCutoutCorner);
    addCutoutWInput.value = String(def.width);
    addCutoutHInput.value = String(def.height);
    setShapeToggleState(addShapeRectBtn, addShapeLBtn, addCutoutFields, true);
});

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

// Single Inspector wiring
inspectorCloseBtn.addEventListener('click', () => store.select(null));
inspSelectGroupBtn.addEventListener('click', () => {
    const sel = store.getSelected();
    if (sel?.groupId) store.selectGroup(sel.groupId);
});
inspRemoveFromGroupBtn.addEventListener('click', () => {
    const sel = store.getSelected();
    if (sel?.groupId) {
        store.removeItemFromGroup(sel.id);
        showToast('הפריט הוצא מהקבוצה', 'info', 1600);
    }
});
inspectorForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleInspectorFieldCommit();
});
for (const input of [inspNameInput, inspWidthInput, inspHeightInput, inspXInput, inspYInput, inspCutoutWInput, inspCutoutHInput]) {
    input.addEventListener('change', handleInspectorFieldCommit);
}
inspShapeRectBtn.addEventListener('click', () => {
    const sel = store.getSelected();
    if (!sel || sel.isFixed || !sel.cutout) return;
    store.updateFurniture(sel.id, { cutout: null });
});
inspShapeLBtn.addEventListener('click', () => {
    const sel = store.getSelected();
    if (!sel || sel.isFixed || sel.cutout) return;
    const eff = getEffectiveSize(sel);
    const effCut = makeDefaultCutout(eff.width, eff.height, inspCutoutCorner);
    const localCut = effectiveCutoutToLocal(effCut, sel.rotation, sel.width, sel.height);
    store.updateFurniture(sel.id, { cutout: localCut });
});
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

// Group Inspector wiring
groupInspCloseBtn.addEventListener('click', () => store.select(null));
groupInspNameInput.addEventListener('change', () => {
    const grp = store.getSelectedGroup();
    if (grp) store.renameGroup(grp.id, groupInspNameInput.value);
});
groupRotateCcwBtn.addEventListener('click', () => handleRotateSelected(-90));
groupRotateCwBtn.addEventListener('click', () => handleRotateSelected(90));
groupLockBtn.addEventListener('click', () => {
    const grp = store.getSelectedGroup();
    if (grp) store.toggleGroupLock(grp.id);
});
groupDuplicateBtn.addEventListener('click', handleDuplicateSelected);
groupUngroupBtn.addEventListener('click', () => {
    const grp = store.getSelectedGroup();
    if (grp) {
        store.ungroup(grp.id);
        showToast('הקבוצה פורקה', 'info', 1800);
    }
});
groupFrontBtn.addEventListener('click', () => { const g = store.getSelectedGroup(); if (g) store.reorderGroupZOrder(g.id, 'front'); });
groupForwardBtn.addEventListener('click', () => { const g = store.getSelectedGroup(); if (g) store.reorderGroupZOrder(g.id, 'forward'); });
groupBackwardBtn.addEventListener('click', () => { const g = store.getSelectedGroup(); if (g) store.reorderGroupZOrder(g.id, 'backward'); });
groupBackBtn.addEventListener('click', () => { const g = store.getSelectedGroup(); if (g) store.reorderGroupZOrder(g.id, 'back'); });
groupDeleteBtn.addEventListener('click', () => {
    const grp = store.getSelectedGroup();
    if (grp) {
        const res = store.deleteGroup(grp.id);
        if (res.ok) showToast(`נמחקה קבוצה "${grp.name}"`, 'info', 2000);
    }
});

// Multi-Selection Inspector wiring
multiInspCloseBtn.addEventListener('click', () => store.select(null));
multiGroupBtn.addEventListener('click', () => handleCreateGroupFromSelection(multiGroupNameInput.value));
multiLockAllBtn.addEventListener('click', () => {
    const res = store.setMultipleLock(store.state.selectedIds, true);
    if (res.ok) showToast(`ננעלו ${formatCount(res.count, 'פריט', 'פריטים')}`, 'info', 1800);
});
multiUnlockAllBtn.addEventListener('click', () => {
    const res = store.setMultipleLock(store.state.selectedIds, false);
    if (res.ok) showToast(`שוחררו ${formatCount(res.count, 'פריט', 'פריטים')}`, 'info', 1800);
});
multiDeleteBtn.addEventListener('click', handleDeleteSelection);

// Edit, Room & Bulk modals
editShapeRectBtn.addEventListener('click', () => {
    editCutoutEnabled = false;
    setShapeToggleState(editShapeRectBtn, editShapeLBtn, editCutoutFields, false);
});
editShapeLBtn.addEventListener('click', () => {
    editCutoutEnabled = true;
    setShapeToggleState(editShapeRectBtn, editShapeLBtn, editCutoutFields, true);
});
editForm.addEventListener('submit', handleSaveEdit);
editColorInput.addEventListener('input', () => setActiveSwatch(editColorSwatchesEl, editColorInput.value));

roomModalForm.addEventListener('submit', handleRoomModalSubmit);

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
    const item = store.getById(id);
    hideAllMenus();

    switch (action) {
        case 'lock': store.toggleLock(id); break;
        case 'edit': openEditModal(id); break;
        case 'toggle-cutout': handleToggleCutoutForItem(id); break;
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
        case 'group': handleCreateGroupFromSelection(); break;
        case 'select-group': if (item?.groupId) store.selectGroup(item.groupId); break;
        case 'remove-from-group':
            if (item?.groupId) {
                store.removeItemFromGroup(id);
                showToast('הפריט הוצא מהקבוצה', 'info', 1600);
            }
            break;
        case 'ungroup':
            if (item?.groupId) {
                store.ungroup(item.groupId);
                showToast('הקבוצה פורקה', 'info', 1800);
            }
            break;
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
        case 'select-all': store.selectAll(); break;
        case 'house-view': setViewMode('house'); break;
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
        roomSwitcherPopover.contains(e.target) ||
        roomSwitcherTrigger.contains(e.target) ||
        roomSizePopover.contains(e.target) ||
        roomSizeTrigger.contains(e.target) ||
        refPopover.contains(e.target) ||
        refMenuBtn.contains(e.target) ||
        projectPopover.contains(e.target) ||
        projectMenuBtn.contains(e.target);
    if (!insideMenuOrPopover) hideAllMenus();
});

// Layout-independent keyboard shortcuts (e.code)
document.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
        if (presetDrag) {
            cleanupPresetDrag();
            return;
        }
        if (pendingPlacePreset) {
            clearPlacementMode();
            return;
        }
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
            roomSwitcherPopover.classList.contains('open') ||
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
        if (viewMode === 'house') {
            if (houseTool !== 'select' || houseDrawState) {
                setHouseTool('select');
            } else if (houseSelectedElementId) {
                houseSelectedElementId = null;
                renderHouseUI();
                updateStatusBar();
                drawCanvasOnly();
            } else {
                setViewMode('room');
            }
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
        if (store.state.selectedIds.length > 0 || store.state.selectedGroupId) {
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
        if (viewMode === 'room') handleSaveReference();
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

    // Whole-house overview toggle (H or Shift+0)
    if ((e.code === 'KeyH' && !mod) || (e.code === 'Digit0' && e.shiftKey)) {
        e.preventDefault();
        setViewMode(viewMode === 'house' ? 'room' : 'house');
        return;
    }

    // Zoom shortcuts
    if (e.code === 'Digit0' && !e.shiftKey) {
        e.preventDefault();
        if (viewMode === 'house') houseZoom = 1;
        else zoom = 1;
        resizeAndRender();
        return;
    }
    if ((e.code === 'Equal' || e.code === 'NumpadAdd') && !e.altKey) {
        e.preventDefault();
        const base = viewMode === 'house' ? houseZoom : zoom;
        setZoomAnchored(base * 1.18);
        return;
    }
    if ((e.code === 'Minus' || e.code === 'NumpadSubtract') && !e.altKey) {
        e.preventDefault();
        if (viewMode === 'room' && zoom <= 0.45) {
            setViewMode('house');
            return;
        }
        const base = viewMode === 'house' ? houseZoom : zoom;
        setZoomAnchored(base / 1.18);
        return;
    }

    if (viewMode === 'house') {
        if ((e.code === 'Delete' || e.code === 'Backspace') && houseSelectedElementId) {
            e.preventDefault();
            const el = store.getHouseElementById(houseSelectedElementId);
            const res = store.deleteHouseElement(houseSelectedElementId);
            if (res.ok) {
                houseSelectedElementId = null;
                showToast(el?.kind === 'opening' ? 'המעבר נמחק' : 'הקיר נמחק', 'info', 1800);
            }
            return;
        }
        if (e.code === 'KeyR' && !mod && houseTool === 'select' && !houseSelectedElementId) {
            const targetId = houseSelectedRoomId || store.state.activeRoomId;
            if (targetId) {
                e.preventDefault();
                const res = store.rotateRoom(targetId, e.shiftKey ? -90 : 90);
                if (res.ok) showToast(`"${res.room.name}" סובב ב-${ltrIsolate(e.shiftKey ? '-90°' : '90°')}`, 'info', 1600);
            }
            return;
        }
        if (e.code === 'Enter' && houseSelectedRoomId) {
            e.preventDefault();
            store.setActiveRoom(houseSelectedRoomId);
            setViewMode('room');
        }
        return;
    }

    // Select all
    if (mod && e.code === 'KeyA') {
        e.preventDefault();
        store.selectAll();
        return;
    }

    // Group / Ungroup
    if (mod && e.code === 'KeyG') {
        e.preventDefault();
        if (e.shiftKey) {
            const grp = store.getSelectedGroup();
            if (grp) {
                store.ungroup(grp.id);
                showToast('הקבוצה פורקה', 'info', 1800);
            }
        } else {
            handleCreateGroupFromSelection();
        }
        return;
    }

    // Rotate active placement preview or preset drag
    if (e.code === 'KeyR' && !mod && (pendingPlacePreset || presetDrag?.started)) {
        e.preventDefault();
        handleRotateSelected(e.shiftKey ? -90 : 90);
        return;
    }

    // Tab cycles through furniture selection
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
        const grp = store.getSelectedGroup();
        if (grp) {
            const res = store.toggleGroupLock(grp.id);
            if (res.ok) showToast(res.isLocked ? 'הקבוצה ננעלה' : 'נעילת הקבוצה בוטלה', 'info', 1600);
            return;
        }
        const items = store.getSelectedItems();
        if (items.length > 1) {
            const allLocked = items.every(it => it.isFixed);
            const res = store.setMultipleLock(items.map(it => it.id), !allLocked);
            if (res.ok) showToast(!allLocked ? 'הפריטים ננעלו' : 'הנעילה בוטלה', 'info', 1600);
            return;
        }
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
        const grp = store.getSelectedGroup();
        if (grp) store.reorderGroupZOrder(grp.id, 'forward');
        else if (store.getSelected()) store.bringForward(store.getSelected().id);
        return;
    }

    if (mod && e.code === 'BracketLeft') {
        e.preventDefault();
        const grp = store.getSelectedGroup();
        if (grp) store.reorderGroupZOrder(grp.id, 'backward');
        else if (store.getSelected()) store.sendBackward(store.getSelected().id);
        return;
    }

    if (e.code === 'KeyM' && !mod) {
        e.preventDefault();
        setMode(mode === 'measure' ? 'select' : 'measure');
        return;
    }

    const selectedItems = store.getSelectedItems();
    if (selectedItems.length === 0) return;

    if (e.code === 'KeyR' && !mod) {
        e.preventDefault();
        handleRotateSelected(e.shiftKey ? -90 : 90);
        return;
    }

    if (e.code === 'Delete' || e.code === 'Backspace') {
        e.preventDefault();
        handleDeleteSelection();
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
        const res = store.nudgeItems(selectedItems.map(it => it.id), dx, dy);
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
    if (presetDrag) cleanupPresetDrag();
});

// Initialize presets, corner pickers, room templates & color swatches
buildPresetGrids(presetsFurnitureGrid, presetsFixturesGrid, {
    onClickPreset: (preset) => {
        if (preset.isFixed) {
            enterPlacementMode(preset);
        } else {
            handleAddPreset(preset);
        }
    },
    onPointerDownPreset: startPresetPointerDown
});

buildRoomPresetsGrid(roomPresetsGrid, (preset) => {
    const res = store.addRoom({
        name: preset.name,
        width: preset.width,
        height: preset.height,
        kind: preset.kind || 'room',
        switchTo: false
    });
    if (res.ok) {
        houseSelectedElementId = null;
        houseSelectedRoomId = res.room.id;
        showToast(`נוסף "${res.room.name}" לבית`, 'success', 2000);
    }
});

// Populate room modal quick preset chips
ROOM_PRESETS.forEach((preset) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'room-modal-chip' + (preset.kind === 'hallway' ? ' hallway-chip' : '');
    chip.textContent = preset.name;
    chip.addEventListener('click', () => {
        roomModalNameInput.value = preset.name;
        roomModalWidthInput.value = String(preset.width);
        roomModalHeightInput.value = String(preset.height);
        setRoomModalKind(preset.kind || 'room');
    });
    roomModalPresets.appendChild(chip);
});

buildCornerPicker(addCutoutCorners, addCutoutCorner, (corner) => {
    addCutoutCorner = corner;
    setActiveCorner(addCutoutCorners, corner);
});

buildCornerPicker(inspCutoutCorners, inspCutoutCorner, (corner) => {
    inspCutoutCorner = corner;
    setActiveCorner(inspCutoutCorners, corner);
    const sel = store.getSelected();
    if (!sel || sel.isFixed || !sel.cutout) return;
    const effCut = getEffectiveCutout(sel);
    if (!effCut) return;
    const localCut = effectiveCutoutToLocal(
        { corner, width: effCut.width, height: effCut.height },
        sel.rotation,
        sel.width,
        sel.height
    );
    store.updateFurniture(sel.id, { cutout: localCut });
});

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
renderHouseUI();
syncContextualSidebar();
updateStatusBar();
resizeAndRender();

if (savedData) {
    autosaveIndicator.textContent = 'שוחזר אוטומטית';
    autosaveIndicator.className = 'autosave-indicator saved';
}
