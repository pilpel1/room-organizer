import { ROOM_PADDING } from './constants.js';
import {
    computeFurnitureDistance,
    computePointDistance,
    computeWallDistanceSegments,
    formatCm,
    formatCount,
    formatDistanceLabel,
    getContrastTextColor,
    getEffectiveCutout,
    getEffectiveSize,
    getFurnitureBounds,
    getFurniturePolygon,
    getHouseBounds,
    getInnerCornerPoint,
    getLargestFurnitureRect,
    getLShapeEdges,
    getMultiBounds,
    getNearestPointOnFurniture,
    inferSpaceKindAndName,
    ltrIsolate,
    normalizeCutout,
    pointToSegmentDistance
} from './geometry.js';

const FONT_FAMILY = "'Heebo', 'Segoe UI', Arial, sans-serif";

// Swiss Architectural Blueprint & Drafting Palette
const COLOR_COBALT = '#0F4C81';
const COLOR_COBALT_SOFT = 'rgba(15, 76, 129, 0.14)';
const COLOR_COBALT_HAIRLINE = 'rgba(15, 76, 129, 0.50)';
const COLOR_COBALT_BORDER = 'rgba(15, 76, 129, 0.36)';

const COLOR_REF_FILL = 'rgba(15, 76, 129, 0.08)';
const COLOR_REF_STROKE = '#4F7DA3';
const COLOR_REF_TEXT = '#2E587A';

const COLOR_RED = '#B83227';
const COLOR_RED_DARK = '#8F241B';
const COLOR_RED_SOFT = 'rgba(184, 50, 39, 0.55)';
const COLOR_RED_PREVIEW = 'rgba(184, 50, 39, 0.65)';

const COLOR_WALL_SHELL = '#2B343E';
const COLOR_WALL_INNER = '#11161C';
const COLOR_WALL_OUTER = '#1A2129';
const COLOR_HALLWAY_FLOOR = '#FAF8F4';

const COLOR_GRID_MINOR = '#F1F3F5';
const COLOR_GRID_MED = '#E2E6EB';
const COLOR_GRID_MAJOR = '#CDD4DC';

const COLOR_RULER_TEXT = '#4D5865';
const COLOR_RULER_TICK = '#8C97A4';
const COLOR_RULER_CALLOUT = '#1F2933';

const COLOR_LOCKED_OUTLINE = '#5A4634';
const COLOR_ITEM_BORDER = '#475569';

const WALL_THICKNESS = 7;
const HANDLE_SIZE = 7;
const HANDLE_HIT_RADIUS = 11;
const ROTATE_OFFSET_PX = 18;
const ROTATE_KNOB_RADIUS = 7.5;
const SAFETY_BUFFER_PX = 44;
const CAD_TAG_RADIUS = 3;

function snapHalf(val) {
    return Math.round(val) + 0.5;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
}

const CUTOUT_CORNER_TO_HANDLE = {
    'top-left': 'nw',
    'top-right': 'ne',
    'bottom-right': 'se',
    'bottom-left': 'sw'
};

function drawItemPath(ctx, item, m) {
    if (!item.cutout) {
        const eff = getEffectiveSize(item);
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const h = eff.height * m.scale;
        drawRoundedRect(ctx, x, y, w, h, CAD_TAG_RADIUS);
        return;
    }

    const poly = getFurniturePolygon(item);
    ctx.beginPath();
    poly.forEach((pt, idx) => {
        const px = m.offsetX + pt.x * m.scale;
        const py = m.offsetY + pt.y * m.scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    });
    ctx.closePath();
}

function drawDiamond(ctx, cx, cy, halfDiag) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - halfDiag);
    ctx.lineTo(cx + halfDiag, cy);
    ctx.lineTo(cx, cy + halfDiag);
    ctx.lineTo(cx - halfDiag, cy);
    ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
    if (maxWidth <= 0) return '';
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
        out = out.slice(0, -1);
    }
    return `${out}…`;
}

function chooseRulerStep(scale) {
    const minPxBetweenLabels = 44;
    const rawStep = minPxBetweenLabels / Math.max(0.05, scale);
    const niceSteps = [10, 20, 25, 50, 100, 200, 250, 500, 1000];
    return niceSteps.find(s => s >= rawStep) || 1000;
}

function normalizeRot(deg) {
    return ((Math.round((deg || 0) / 90) * 90) % 360 + 360) % 360;
}

/**
 * Draws a crisp geometric vector padlock badge (zero emoji).
 * Centered at (cx, cy); inner padlock silhouette fits roughly 8x10px.
 */
function drawLockBadge(ctx, cx, cy) {
    const bw = 15;
    const bh = 15;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;

    ctx.save();
    drawRoundedRect(ctx, bx, by, bw, bh, CAD_TAG_RADIUS);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(43, 52, 62, 0.34)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Shackle (arc + legs)
    ctx.strokeStyle = '#2B343E';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(cx - 2.3, cy - 0.3);
    ctx.lineTo(cx - 2.3, cy - 2.1);
    ctx.arc(cx, cy - 2.1, 2.3, Math.PI, 0, false);
    ctx.lineTo(cx + 2.3, cy - 0.3);
    ctx.stroke();

    // Lock body (8x5.6px)
    drawRoundedRect(ctx, cx - 4, cy - 0.5, 8, 5.6, 1.1);
    ctx.fillStyle = '#2B343E';
    ctx.fill();

    // Crisp keyhole dot
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(cx, cy + 2.1, 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

export class RoomRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.metrics = {
            padding: ROOM_PADDING,
            fitScale: 1,
            zoom: 1,
            scale: 1,
            roomPxW: 400,
            roomPxH: 300,
            cssWidth: 400 + ROOM_PADDING * 2,
            cssHeight: 300 + ROOM_PADDING * 2,
            dpr: 1,
            offsetX: ROOM_PADDING,
            offsetY: ROOM_PADDING
        };
        this.houseMetrics = {
            padding: 64,
            fitScale: 1,
            zoom: 1,
            scale: 1,
            bounds: { left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 },
            cssWidth: 640,
            cssHeight: 480,
            dpr: 1,
            offsetX: 64,
            offsetY: 64
        };
    }

    computeMetrics(room, viewportWidth, viewportHeight, zoom = 1) {
        const pad = ROOM_PADDING;
        const availW = Math.max(80, viewportWidth - pad * 2 - SAFETY_BUFFER_PX);
        const availH = Math.max(80, viewportHeight - pad * 2 - SAFETY_BUFFER_PX);

        const roomW = Math.max(1, room.width);
        const roomH = Math.max(1, room.height);
        const fitScale = Math.min(availW / roomW, availH / roomH, 3.2);
        const safeZoom = Math.max(0.4, Math.min(3.5, Number.isFinite(zoom) ? zoom : 1));
        const scale = Math.max(0.04, fitScale * safeZoom);

        const roomPxW = Math.round(roomW * scale);
        const roomPxH = Math.round(roomH * scale);
        const cssWidth = roomPxW + pad * 2;
        const cssHeight = roomPxH + pad * 2;
        const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);

        this.metrics = {
            padding: pad,
            fitScale,
            zoom: safeZoom,
            scale,
            roomPxW,
            roomPxH,
            cssWidth,
            cssHeight,
            dpr,
            offsetX: pad,
            offsetY: pad
        };

        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(cssHeight * dpr);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }
        this.canvas.style.width = `${cssWidth}px`;
        this.canvas.style.height = `${cssHeight}px`;

        return this.metrics;
    }

    computeHouseMetrics(rooms, viewportWidth, viewportHeight, houseZoom = 1, houseElements = []) {
        const pad = 72;
        const bounds = getHouseBounds(rooms, houseElements);
        const safeW = Math.max(100, bounds.width);
        const safeH = Math.max(100, bounds.height);
        const availW = Math.max(120, viewportWidth - pad * 2 - 40);
        const availH = Math.max(120, viewportHeight - pad * 2 - 40);
        const fitScale = Math.min(availW / safeW, availH / safeH, 1.5);
        const safeZoom = Math.max(0.35, Math.min(3.0, Number.isFinite(houseZoom) ? houseZoom : 1));
        const scale = Math.max(0.03, fitScale * safeZoom);

        const housePxW = Math.round(safeW * scale);
        const housePxH = Math.round(safeH * scale);
        const cssWidth = Math.max(Math.round(viewportWidth - 32), housePxW + pad * 2);
        const cssHeight = Math.max(Math.round(viewportHeight - 32), housePxH + pad * 2);
        const offsetX = Math.round((cssWidth - housePxW) / 2 - bounds.left * scale);
        const offsetY = Math.round((cssHeight - housePxH) / 2 - bounds.top * scale);
        const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);

        this.houseMetrics = {
            padding: pad,
            fitScale,
            zoom: safeZoom,
            scale,
            bounds,
            cssWidth,
            cssHeight,
            dpr,
            offsetX,
            offsetY
        };

        const targetW = Math.round(cssWidth * dpr);
        const targetH = Math.round(cssHeight * dpr);
        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }
        this.canvas.style.width = `${cssWidth}px`;
        this.canvas.style.height = `${cssHeight}px`;

        return this.houseMetrics;
    }

    canvasPxToRoomCm(px, py) {
        const { offsetX, offsetY, scale } = this.metrics;
        return {
            x: (px - offsetX) / scale,
            y: (py - offsetY) / scale
        };
    }

    roomCmToCanvasPx(xCm, yCm) {
        const { offsetX, offsetY, scale } = this.metrics;
        return {
            x: offsetX + xCm * scale,
            y: offsetY + yCm * scale
        };
    }

    housePxToCm(px, py) {
        const { offsetX, offsetY, scale } = this.houseMetrics;
        return {
            x: (px - offsetX) / scale,
            y: (py - offsetY) / scale
        };
    }

    houseCmToPx(xCm, yCm) {
        const { offsetX, offsetY, scale } = this.houseMetrics;
        return {
            x: offsetX + xCm * scale,
            y: offsetY + yCm * scale
        };
    }

    hitTestHouseRoom(rooms, px, py) {
        const pt = this.housePxToCm(px, py);
        for (let i = (rooms || []).length - 1; i >= 0; i--) {
            const entry = rooms[i];
            const rx = Number(entry.houseX) || 0;
            const ry = Number(entry.houseY) || 0;
            const rw = Number(entry.room?.width) || 0;
            const rh = Number(entry.room?.height) || 0;
            if (pt.x >= rx && pt.x <= rx + rw && pt.y >= ry && pt.y <= ry + rh) {
                return entry;
            }
        }
        return null;
    }

    _getHouseRoomSelectionGeometry(entry, m = this.houseMetrics) {
        const rx = m.offsetX + (Number(entry.houseX) || 0) * m.scale;
        const ry = m.offsetY + (Number(entry.houseY) || 0) * m.scale;
        const rw = Math.round(entry.room.width * m.scale);
        const rh = Math.round(entry.room.height * m.scale);
        const wallT = Math.max(4, Math.min(WALL_THICKNESS, Math.round(m.scale * 12)));
        const handles = [
            { id: 'nw', x: rx, y: ry, cursor: 'nwse-resize', isCorner: true },
            { id: 'ne', x: rx + rw, y: ry, cursor: 'nesw-resize', isCorner: true },
            { id: 'se', x: rx + rw, y: ry + rh, cursor: 'nwse-resize', isCorner: true },
            { id: 'sw', x: rx, y: ry + rh, cursor: 'nesw-resize', isCorner: true }
        ];
        if (rw >= 28) {
            handles.push(
                { id: 'n', x: rx + rw / 2, y: ry, cursor: 'ns-resize', isCorner: false },
                { id: 's', x: rx + rw / 2, y: ry + rh, cursor: 'ns-resize', isCorner: false }
            );
        }
        if (rh >= 28) {
            handles.push(
                { id: 'e', x: rx + rw, y: ry + rh / 2, cursor: 'ew-resize', isCorner: false },
                { id: 'w', x: rx, y: ry + rh / 2, cursor: 'ew-resize', isCorner: false }
            );
        }
        // Bottom-center rotate knob so it never collides with the room header tag above
        const rotate = {
            x: rx + rw / 2,
            y: ry + rh + wallT + 16,
            anchorX: rx + rw / 2,
            anchorY: ry + rh
        };
        return { rx, ry, rw, rh, wallT, handles, rotate };
    }

    hitTestHouseRoomHandle(state, selectedRoomId, px, py) {
        if (!state || !selectedRoomId) return null;
        const entry = (state.rooms || []).find(r => r.id === selectedRoomId);
        if (!entry) return null;
        const geom = this._getHouseRoomSelectionGeometry(entry, this.houseMetrics);

        if (Math.hypot(px - geom.rotate.x, py - geom.rotate.y) <= HANDLE_HIT_RADIUS) {
            return { type: 'house-room-rotate', roomId: entry.id, cursor: 'pointer' };
        }

        let best = null;
        for (const h of geom.handles) {
            const dist = Math.hypot(px - h.x, py - h.y);
            if (dist <= HANDLE_HIT_RADIUS) {
                if (!best || dist < best.dist - 0.5 || (Math.abs(dist - best.dist) <= 0.5 && h.isCorner && !best.isCorner)) {
                    best = { ...h, dist };
                }
            }
        }
        if (best) {
            return { type: 'house-room-resize', roomId: entry.id, handle: best.id, cursor: best.cursor };
        }
        return null;
    }

    hitTestHouseElementHandle(state, selectedElementId, px, py) {
        if (!state || !selectedElementId) return null;
        const el = (state.houseElements || []).find(e => e.id === selectedElementId);
        if (!el) return null;
        const p1 = this.houseCmToPx(el.x1, el.y1);
        const p2 = this.houseCmToPx(el.x2, el.y2);
        const d1 = Math.hypot(px - p1.x, py - p1.y);
        const d2 = Math.hypot(px - p2.x, py - p2.y);
        if (d1 <= HANDLE_HIT_RADIUS && d1 <= d2) {
            return { type: 'house-element-endpoint', elementId: el.id, endpoint: 'p1', cursor: 'move' };
        }
        if (d2 <= HANDLE_HIT_RADIUS) {
            return { type: 'house-element-endpoint', elementId: el.id, endpoint: 'p2', cursor: 'move' };
        }
        return null;
    }

    hitTestHouseElement(elements, px, py) {
        const list = Array.isArray(elements) ? elements : [];
        let best = null;
        const tolPx = 10;
        for (let i = list.length - 1; i >= 0; i--) {
            const el = list[i];
            if (!el) continue;
            const p1 = this.houseCmToPx(el.x1, el.y1);
            const p2 = this.houseCmToPx(el.x2, el.y2);
            const d = pointToSegmentDistance(px, py, p1.x, p1.y, p2.x, p2.y);
            if (d <= tolPx) {
                const isOpening = el.kind === 'opening';
                const bestIsOpening = best?.el.kind === 'opening';
                if (!best || (isOpening && !bestIsOpening) || (isOpening === bestIsOpening && d < best.d)) {
                    best = { el, d };
                }
            }
        }
        return best ? best.el : null;
    }

    _getSelectionGeometry(item, m = this.metrics) {
        const eff = getEffectiveSize(item);
        const effCutout = getEffectiveCutout(item);
        const hiddenCorner = effCutout ? CUTOUT_CORNER_TO_HANDLE[effCutout.corner] : null;
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const h = eff.height * m.scale;
        const cx = x + w / 2;
        const cy = y + h / 2;

        const allCorners = [
            { id: 'nw', x, y, cursor: 'nwse-resize', isCorner: true },
            { id: 'ne', x: x + w, y, cursor: 'nesw-resize', isCorner: true },
            { id: 'se', x: x + w, y: y + h, cursor: 'nwse-resize', isCorner: true },
            { id: 'sw', x, y: y + h, cursor: 'nesw-resize', isCorner: true }
        ];
        const handles = allCorners.filter(hd => hd.id !== hiddenCorner);

        let cutoutHandle = null;
        let rotateX = cx;

        if (effCutout) {
            const lEdges = getLShapeEdges(item) || [];
            for (const edge of lEdges) {
                const minEdgePx = edge.isShort ? 18 : 28;
                if (edge.length * m.scale >= minEdgePx) {
                    handles.push({
                        id: edge.id,
                        x: m.offsetX + edge.mx * m.scale,
                        y: m.offsetY + edge.my * m.scale,
                        cursor: edge.cursor,
                        isCorner: false,
                        kind: edge.kind,
                        axis: edge.axis
                    });
                }
            }

            const inner = getInnerCornerPoint(item);
            if (inner) {
                const cursor = (effCutout.corner === 'top-left' || effCutout.corner === 'bottom-right')
                    ? 'nwse-resize'
                    : 'nesw-resize';
                cutoutHandle = {
                    x: m.offsetX + inner.x * m.scale,
                    y: m.offsetY + inner.y * m.scale,
                    cursor,
                    effCutout
                };
            }

            const topEdge = lEdges.find(e => e.id === 'n');
            if (topEdge) {
                rotateX = m.offsetX + topEdge.mx * m.scale;
            }
        } else {
            if (w >= 28) {
                handles.push(
                    { id: 'n', x: cx, y, cursor: 'ns-resize', isCorner: false },
                    { id: 's', x: cx, y: y + h, cursor: 'ns-resize', isCorner: false }
                );
            }
            if (h >= 28) {
                handles.push(
                    { id: 'e', x: x + w, y: cy, cursor: 'ew-resize', isCorner: false },
                    { id: 'w', x, y: cy, cursor: 'ew-resize', isCorner: false }
                );
            }
        }

        const rotate = {
            x: rotateX,
            y: y - ROTATE_OFFSET_PX,
            anchorX: rotateX,
            anchorY: y
        };

        return { x, y, w, h, cx, cy, eff, effCutout, cutoutHandle, handles, rotate };
    }

    hitTestSelectionHandle(state, px, py) {
        if (!state || !Array.isArray(state.furniture)) return null;

        // Group rotate knob check when a group is selected
        if (state.selectedGroupId) {
            const grp = (state.groups || []).find(g => g.id === state.selectedGroupId);
            const members = state.furniture.filter(f => f.groupId === state.selectedGroupId);
            if (grp && members.length > 0 && !grp.isLocked && !members.some(m => m.isFixed)) {
                const gb = getMultiBounds(members);
                if (gb) {
                    const rx = this.metrics.offsetX + gb.cx * this.metrics.scale;
                    const ry = this.metrics.offsetY + gb.top * this.metrics.scale - ROTATE_OFFSET_PX;
                    if (Math.hypot(px - rx, py - ry) <= HANDLE_HIT_RADIUS) {
                        return { type: 'group-rotate', cursor: 'pointer' };
                    }
                }
            }
            return null;
        }

        if (!state.selectedId) return null;
        const item = state.furniture.find(f => f.id === state.selectedId);
        if (!item || item.isFixed) return null;

        const geom = this._getSelectionGeometry(item, this.metrics);

        if (Math.hypot(px - geom.rotate.x, py - geom.rotate.y) <= HANDLE_HIT_RADIUS) {
            return { type: 'rotate', cursor: 'pointer' };
        }

        const candidates = [];
        if (geom.cutoutHandle) {
            candidates.push({
                type: 'cutout',
                axis: 'both',
                x: geom.cutoutHandle.x,
                y: geom.cutoutHandle.y,
                cursor: geom.cutoutHandle.cursor,
                isCorner: true,
                hitRadius: HANDLE_HIT_RADIUS + 1
            });
        }
        for (const h of geom.handles) {
            if (h.kind === 'cutout') {
                candidates.push({
                    type: 'cutout',
                    axis: h.axis,
                    x: h.x,
                    y: h.y,
                    cursor: h.cursor,
                    isCorner: false,
                    hitRadius: HANDLE_HIT_RADIUS
                });
            } else {
                candidates.push({
                    type: 'resize',
                    handle: h.id,
                    x: h.x,
                    y: h.y,
                    cursor: h.cursor,
                    isCorner: h.isCorner,
                    hitRadius: HANDLE_HIT_RADIUS
                });
            }
        }

        let best = null;
        for (const c of candidates) {
            const dist = Math.hypot(px - c.x, py - c.y);
            if (dist <= c.hitRadius) {
                if (
                    !best ||
                    dist < best.dist - 0.5 ||
                    (Math.abs(dist - best.dist) <= 0.5 && c.isCorner && !best.isCorner)
                ) {
                    best = { ...c, dist };
                }
            }
        }

        if (!best) return null;
        if (best.type === 'cutout') {
            return { type: 'cutout', axis: best.axis, cursor: best.cursor };
        }
        return { type: 'resize', handle: best.handle, cursor: best.cursor };
    }

    render(state, overlay = {}) {
        this._drawScene(this.ctx, this.metrics, state, overlay);
    }

    _drawScene(ctx, m, state, overlay = {}) {
        const {
            guides = [],
            measurement = null,
            measurePreview = null,
            hoveredId = null,
            mode = 'select',
            cursorCm = null,
            resizingId = null,
            resizingMode = null,
            marqueeRectPx = null,
            placementPreview = null,
            isExport = false,
            exportFooter = ''
        } = overlay;

        const { scale, offsetX, offsetY, roomPxW, roomPxH, cssWidth, cssHeight, dpr } = m;
        const room = state.room;
        const settings = state.settings || {};
        const referenceVisible = settings.referenceVisible !== false;

        const selectedIds = isExport
            ? []
            : (Array.isArray(state.selectedIds) && state.selectedIds.length > 0
                ? state.selectedIds
                : (state.selectedId ? [state.selectedId] : []));
        const selectedIdSet = new Set(selectedIds);
        const selectedGroup = !isExport && state.selectedGroupId
            ? (state.groups || []).find(g => g.id === state.selectedGroupId) || null
            : null;
        const selectedItems = !isExport
            ? (state.furniture || []).filter(f => selectedIdSet.has(f.id))
            : [];
        const singleSelectedItem = (!selectedGroup && selectedItems.length === 1) ? selectedItems[0] : null;
        const rulerTarget = singleSelectedItem || (selectedItems.length > 1 ? getMultiBounds(selectedItems) : null);

        const measureAId = !isExport && measurement?.type === 'furniture' ? measurement.firstId : null;
        const measureBId = !isExport && measurement?.type === 'furniture' ? measurement.secondId : null;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // 1. Margin background: transparent on screen, pure white on export
        if (isExport) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, cssWidth, cssHeight);
        } else {
            ctx.clearRect(0, 0, cssWidth, cssHeight);
        }

        // 2. Room floor sheet + layered soft architectural shadow (screen only)
        if (!isExport) {
            const envX = offsetX - WALL_THICKNESS;
            const envY = offsetY - WALL_THICKNESS;
            const envW = roomPxW + WALL_THICKNESS * 2;
            const envH = roomPxH + WALL_THICKNESS * 2;

            ctx.save();
            ctx.shadowColor = 'rgba(17, 22, 28, 0.08)';
            ctx.shadowBlur = 26;
            ctx.shadowOffsetY = 9;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(envX, envY, envW, envH);
            ctx.restore();

            ctx.save();
            ctx.shadowColor = 'rgba(17, 22, 28, 0.11)';
            ctx.shadowBlur = 7;
            ctx.shadowOffsetY = 2;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(envX, envY, envW, envH);
            ctx.restore();
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(offsetX, offsetY, roomPxW, roomPxH);

        // 3. Clipped interior layers: background image, 3-tier grid, reference ghosts
        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, offsetY, roomPxW, roomPxH);
        ctx.clip();

        if (state.backgroundImage && referenceVisible) {
            this._drawBackgroundImage(ctx, state.backgroundImage, settings, m);
        }

        this._drawGrid(ctx, room, settings, m);

        if (referenceVisible && Array.isArray(state.referenceFurniture)) {
            for (const refItem of state.referenceFurniture) {
                this._drawReferenceFurniture(ctx, refItem, m);
            }
        }

        // 4. Active furniture (bottom-to-top z-order, kept strictly inside room interior)
        let hoveredSmallItem = null;
        for (const item of state.furniture || []) {
            const isSelected = selectedIdSet.has(item.id);
            const isHovered = !isExport && item.id === hoveredId;
            const isMeasureTarget = item.id === measureAId || item.id === measureBId;
            this._drawFurniture(ctx, item, m, {
                isSelected,
                isHovered,
                isMeasureTarget,
                mode,
                isExport
            });
            if (isHovered) {
                const eff = getEffectiveSize(item);
                if (eff.width * scale < 26 || eff.height * scale < 18) {
                    hoveredSmallItem = item;
                }
            }
        }

        ctx.restore(); // end interior clip

        // 5. Exterior architectural walls strictly outside [offsetX, offsetY, roomPxW, roomPxH]
        this._drawExteriorWalls(ctx, m);

        // 6. Unified Hebrew CAD rulers
        this._drawRulers(ctx, m, room, {
            selectedItem: isExport ? null : rulerTarget,
            cursorCm: isExport ? null : cursorCm
        });

        // 7. Interactive overlays (excluded on export)
        if (!isExport) {
            if (singleSelectedItem && settings.showWallDistances && mode === 'select' && !placementPreview) {
                this._drawWallDistances(ctx, singleSelectedItem, room, m);
            } else if (selectedItems.length > 1 && settings.showWallDistances && mode === 'select' && !placementPreview) {
                const gb = getMultiBounds(selectedItems);
                if (gb) {
                    this._drawWallDistances(ctx, { x: gb.left, y: gb.top, width: gb.width, height: gb.height, rotation: 0 }, room, m);
                }
            }

            if (guides.length > 0) {
                this._drawGuides(ctx, guides, m);
            }

            if (selectedGroup && selectedItems.length > 0 && mode === 'select') {
                this._drawGroupSelectionChrome(ctx, selectedItems, selectedGroup, m);
            } else if (selectedItems.length > 1 && mode === 'select') {
                this._drawGroupSelectionChrome(ctx, selectedItems, null, m);
            } else if (singleSelectedItem && mode === 'select') {
                this._drawSelectionChrome(ctx, singleSelectedItem, m, {
                    isResizing: resizingId === singleSelectedItem.id,
                    resizingMode: resizingId === singleSelectedItem.id ? resizingMode : null
                });
            }

            if (placementPreview) {
                this._drawPlacementPreview(ctx, placementPreview, room, m);
            }

            if (marqueeRectPx) {
                this._drawMarquee(ctx, marqueeRectPx);
            }

            if (measurePreview) {
                this._drawMeasurePreview(ctx, state, measurePreview, m);
            }

            if (measurement) {
                this._drawMeasurement(ctx, state, measurement, m);
            }

            if (hoveredSmallItem) {
                this._drawSmallItemHoverCallout(ctx, hoveredSmallItem, m);
            }
        } else if (exportFooter) {
            ctx.save();
            ctx.direction = 'rtl';
            ctx.fillStyle = COLOR_RULER_TEXT;
            ctx.font = `500 12px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(exportFooter, offsetX + roomPxW / 2, offsetY + roomPxH + WALL_THICKNESS + 24);
            ctx.restore();
        }

        ctx.restore();
    }

    _drawBackgroundImage(ctx, img, settings, m) {
        const { offsetX, offsetY, roomPxW, roomPxH } = m;
        const opacity = settings.backgroundOpacity ?? 0.35;
        const fit = settings.backgroundFit || 'contain';

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, Number(opacity) || 0));
        if (fit === 'stretch') {
            ctx.drawImage(img, offsetX, offsetY, roomPxW, roomPxH);
        } else {
            const natW = img.naturalWidth || img.width || 1;
            const natH = img.naturalHeight || img.height || 1;
            const ratio = Math.min(roomPxW / natW, roomPxH / natH);
            const drawW = natW * ratio;
            const drawH = natH * ratio;
            const drawX = offsetX + (roomPxW - drawW) / 2;
            const drawY = offsetY + (roomPxH - drawH) / 2;
            ctx.drawImage(img, drawX, drawY, drawW, drawH);
        }
        ctx.restore();
    }

    _drawGrid(ctx, room, settings, m) {
        const { offsetX, offsetY, roomPxW, roomPxH, scale } = m;
        const minorStep = Math.max(1, Number(settings.gridSnapCm) || 5);

        ctx.save();
        ctx.lineWidth = 1;

        // Tier 1: minor snap grid (only when spacing >= 12px)
        if (minorStep * scale >= 12) {
            ctx.strokeStyle = COLOR_GRID_MINOR;
            ctx.beginPath();
            for (let xCm = minorStep; xCm < room.width; xCm += minorStep) {
                if (xCm % 50 === 0 || xCm % 100 === 0) continue;
                const x = snapHalf(offsetX + xCm * scale);
                ctx.moveTo(x, offsetY);
                ctx.lineTo(x, offsetY + roomPxH);
            }
            for (let yCm = minorStep; yCm < room.height; yCm += minorStep) {
                if (yCm % 50 === 0 || yCm % 100 === 0) continue;
                const y = snapHalf(offsetY + yCm * scale);
                ctx.moveTo(offsetX, y);
                ctx.lineTo(offsetX + roomPxW, y);
            }
            ctx.stroke();
        }

        // Tier 2: 50cm lines
        if (50 * scale >= 8) {
            ctx.strokeStyle = COLOR_GRID_MED;
            ctx.beginPath();
            for (let xCm = 50; xCm < room.width; xCm += 50) {
                if (xCm % 100 === 0) continue;
                const x = snapHalf(offsetX + xCm * scale);
                ctx.moveTo(x, offsetY);
                ctx.lineTo(x, offsetY + roomPxH);
            }
            for (let yCm = 50; yCm < room.height; yCm += 50) {
                if (yCm % 100 === 0) continue;
                const y = snapHalf(offsetY + yCm * scale);
                ctx.moveTo(offsetX, y);
                ctx.lineTo(offsetX + roomPxW, y);
            }
            ctx.stroke();
        }

        // Tier 3: 100cm (1m) major lines
        ctx.strokeStyle = COLOR_GRID_MAJOR;
        ctx.beginPath();
        for (let xCm = 100; xCm < room.width; xCm += 100) {
            const x = snapHalf(offsetX + xCm * scale);
            ctx.moveTo(x, offsetY);
            ctx.lineTo(x, offsetY + roomPxH);
        }
        for (let yCm = 100; yCm < room.height; yCm += 100) {
            const y = snapHalf(offsetY + yCm * scale);
            ctx.moveTo(offsetX, y);
            ctx.lineTo(offsetX + roomPxW, y);
        }
        ctx.stroke();

        ctx.restore();
    }

    _drawExteriorWalls(ctx, m) {
        const x = Math.round(m.offsetX);
        const y = Math.round(m.offsetY);
        const w = Math.round(m.roomPxW);
        const h = Math.round(m.roomPxH);
        const t = WALL_THICKNESS;

        ctx.save();

        // Solid 7px exterior shell with seamless mitered corners strictly outside room bounds
        ctx.beginPath();
        ctx.rect(x - t, y - t, w + t * 2, h + t * 2);
        ctx.rect(x, y, w, h);
        ctx.fillStyle = COLOR_WALL_SHELL;
        ctx.fill('evenodd');

        // Subtle outer drafting hairline
        ctx.strokeStyle = COLOR_WALL_OUTER;
        ctx.lineWidth = 1;
        ctx.strokeRect(x - t + 0.5, y - t + 0.5, w + t * 2 - 1, h + t * 2 - 1);

        // Crisp 1px inner finish stroke aligned strictly to exterior side of room perimeter
        // Stroke centered at (x - 0.5, y - 0.5) covers [x - 1, x) and [x + w, x + w + 1)
        ctx.strokeStyle = COLOR_WALL_INNER;
        ctx.lineWidth = 1;
        ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);

        ctx.restore();
    }

    _drawRulers(ctx, m, room, { selectedItem = null, cursorCm = null } = {}) {
        const { offsetX, offsetY, roomPxW, roomPxH, scale } = m;
        const step = chooseRulerStep(scale);
        const halfStep = step / 2;
        const drawHalfTicks = halfStep * scale >= 12;

        const topBase = Math.round(offsetY - WALL_THICKNESS - 1);
        const leftBase = Math.round(offsetX - WALL_THICKNESS - 1);

        ctx.save();

        // Selected item X/Y span highlight bands
        if (selectedItem) {
            const b = selectedItem.left !== undefined ? selectedItem : getFurnitureBounds(selectedItem);
            const sx1 = offsetX + b.left * scale;
            const sx2 = offsetX + b.right * scale;
            const sy1 = offsetY + b.top * scale;
            const sy2 = offsetY + b.bottom * scale;

            ctx.fillStyle = COLOR_COBALT_SOFT;
            ctx.fillRect(sx1, topBase - 6, Math.max(1, sx2 - sx1), 6);
            ctx.fillRect(leftBase - 6, sy1, 6, Math.max(1, sy2 - sy1));

            ctx.strokeStyle = COLOR_COBALT;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(snapHalf(sx1), topBase - 7);
            ctx.lineTo(snapHalf(sx1), topBase);
            ctx.moveTo(snapHalf(sx2), topBase - 7);
            ctx.lineTo(snapHalf(sx2), topBase);
            ctx.moveTo(leftBase - 7, snapHalf(sy1));
            ctx.lineTo(leftBase, snapHalf(sy1));
            ctx.moveTo(leftBase - 7, snapHalf(sy2));
            ctx.lineTo(leftBase, snapHalf(sy2));
            ctx.stroke();
        }

        // Ticks & numeric labels (strictly LTR)
        ctx.direction = 'ltr';
        ctx.font = `500 10px ${FONT_FAMILY}`;
        ctx.fillStyle = COLOR_RULER_TEXT;
        ctx.strokeStyle = COLOR_RULER_TICK;
        ctx.lineWidth = 1;

        ctx.beginPath();

        // Top horizontal ruler
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        let lastMajorX = 0;
        for (let xCm = 0; xCm <= room.width; xCm += step) {
            const x = snapHalf(offsetX + xCm * scale);
            ctx.moveTo(x, topBase - 6);
            ctx.lineTo(x, topBase);
            ctx.fillText(String(xCm), Math.round(offsetX + xCm * scale), topBase - 8);
            lastMajorX = xCm;

            if (drawHalfTicks && xCm + halfStep < room.width) {
                const hx = snapHalf(offsetX + (xCm + halfStep) * scale);
                ctx.moveTo(hx, topBase - 3.5);
                ctx.lineTo(hx, topBase);
            }
        }
        if (room.width % step !== 0) {
            const x = snapHalf(offsetX + roomPxW);
            ctx.moveTo(x, topBase - 6);
            ctx.lineTo(x, topBase);
            if ((room.width - lastMajorX) * scale >= 28) {
                ctx.fillText(String(room.width), Math.round(offsetX + roomPxW), topBase - 8);
            }
        }

        // Left vertical ruler (skip duplicate 0 near corner)
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        let lastMajorY = 0;
        for (let yCm = 0; yCm <= room.height; yCm += step) {
            const y = snapHalf(offsetY + yCm * scale);
            ctx.moveTo(leftBase - 6, y);
            ctx.lineTo(leftBase, y);
            if (yCm > 0) {
                ctx.fillText(String(yCm), leftBase - 8, Math.round(offsetY + yCm * scale));
            }
            lastMajorY = yCm;

            if (drawHalfTicks && yCm + halfStep < room.height) {
                const hy = snapHalf(offsetY + (yCm + halfStep) * scale);
                ctx.moveTo(leftBase - 3.5, hy);
                ctx.lineTo(leftBase, hy);
            }
        }
        if (room.height % step !== 0) {
            const y = snapHalf(offsetY + roomPxH);
            ctx.moveTo(leftBase - 6, y);
            ctx.lineTo(leftBase, y);
            if ((room.height - lastMajorY) * scale >= 28) {
                ctx.fillText(String(room.height), leftBase - 8, Math.round(offsetY + roomPxH));
            }
        }

        ctx.stroke();

        // Live cursor projection ticks on top & left rulers
        if (
            cursorCm &&
            Number.isFinite(cursorCm.x) &&
            Number.isFinite(cursorCm.y) &&
            cursorCm.x >= 0 &&
            cursorCm.x <= room.width &&
            cursorCm.y >= 0 &&
            cursorCm.y <= room.height
        ) {
            const cx = offsetX + cursorCm.x * scale;
            const cy = offsetY + cursorCm.y * scale;
            ctx.fillStyle = COLOR_RED;
            ctx.strokeStyle = COLOR_RED;
            ctx.lineWidth = 1.2;

            // Top downward triangle + tick
            ctx.beginPath();
            ctx.moveTo(cx, topBase - 1);
            ctx.lineTo(cx - 3.5, topBase - 6);
            ctx.lineTo(cx + 3.5, topBase - 6);
            ctx.closePath();
            ctx.fill();

            // Left rightward triangle + tick
            ctx.beginPath();
            ctx.moveTo(leftBase - 1, cy);
            ctx.lineTo(leftBase - 6, cy - 3.5);
            ctx.lineTo(leftBase - 6, cy + 3.5);
            ctx.closePath();
            ctx.fill();
        }

        // Top & Right total dimension callouts in Hebrew (ס"מ) with witness ticks
        this._drawTotalCalloutTop(ctx, m, room.width, topBase);
        this._drawTotalCalloutRight(ctx, m, room.height);

        ctx.restore();
    }

    _drawTotalCalloutTop(ctx, m, widthCm, topBase) {
        const { offsetX, roomPxW } = m;
        const dimY = snapHalf(Math.max(10, topBase - 27));
        const label = `${ltrIsolate(widthCm)} ס"מ`;

        ctx.save();
        ctx.direction = 'rtl';
        ctx.font = `600 10.5px ${FONT_FAMILY}`;
        const textW = ctx.measureText(label).width;
        const cx = offsetX + roomPxW / 2;
        const gapHalf = textW / 2 + 7;

        ctx.strokeStyle = '#9AA5B1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        // End witness ticks
        const xLeft = snapHalf(offsetX);
        const xRight = snapHalf(offsetX + roomPxW);
        ctx.moveTo(xLeft, dimY - 3.5);
        ctx.lineTo(xLeft, dimY + 3.5);
        ctx.moveTo(xRight, dimY - 3.5);
        ctx.lineTo(xRight, dimY + 3.5);
        // Dimension line broken cleanly around label when wide enough
        if (roomPxW > textW + 24) {
            ctx.moveTo(xLeft, dimY);
            ctx.lineTo(cx - gapHalf, dimY);
            ctx.moveTo(cx + gapHalf, dimY);
            ctx.lineTo(xRight, dimY);
        }
        ctx.stroke();

        ctx.fillStyle = COLOR_RULER_CALLOUT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, cx, dimY);
        ctx.restore();
    }

    _drawTotalCalloutRight(ctx, m, heightCm) {
        const { offsetX, offsetY, roomPxW, roomPxH } = m;
        const dimX = snapHalf(offsetX + roomPxW + WALL_THICKNESS + 16);
        const label = `${ltrIsolate(heightCm)} ס"מ`;

        ctx.save();
        ctx.direction = 'rtl';
        ctx.font = `600 10.5px ${FONT_FAMILY}`;
        const textW = ctx.measureText(label).width;
        const cy = offsetY + roomPxH / 2;
        const gapHalf = textW / 2 + 7;

        ctx.strokeStyle = '#9AA5B1';
        ctx.lineWidth = 1;
        ctx.beginPath();
        const yTop = snapHalf(offsetY);
        const yBot = snapHalf(offsetY + roomPxH);
        ctx.moveTo(dimX - 3.5, yTop);
        ctx.lineTo(dimX + 3.5, yTop);
        ctx.moveTo(dimX - 3.5, yBot);
        ctx.lineTo(dimX + 3.5, yBot);
        if (roomPxH > textW + 24) {
            ctx.moveTo(dimX, yTop);
            ctx.lineTo(dimX, cy - gapHalf);
            ctx.moveTo(dimX, cy + gapHalf);
            ctx.lineTo(dimX, yBot);
        }
        ctx.stroke();

        ctx.translate(dimX, cy);
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = COLOR_RULER_CALLOUT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0);
        ctx.restore();
    }

    _drawReferenceFurniture(ctx, item, m) {
        const labelRect = getLargestFurnitureRect(item);
        const x = m.offsetX + labelRect.left * m.scale;
        const y = m.offsetY + labelRect.top * m.scale;
        const w = labelRect.width * m.scale;
        const h = labelRect.height * m.scale;

        ctx.save();
        drawItemPath(ctx, item, m);
        ctx.fillStyle = COLOR_REF_FILL;
        ctx.fill();

        ctx.strokeStyle = COLOR_REF_STROKE;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Crisp readable label placed in the largest solid arm
        const isTallNarrow = h > w * 1.8 && h >= 56 && w >= 18;
        if (isTallNarrow) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, h - 4));
            ctx.clip();
            ctx.translate(x + w / 2, y + h / 2);
            ctx.rotate(-Math.PI / 2);
            ctx.direction = 'rtl';
            ctx.fillStyle = COLOR_REF_TEXT;
            ctx.font = `500 ${Math.max(9, Math.min(11, Math.floor(w * 0.44)))}px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(truncateText(ctx, item.name, h - 10), 0, 0);
            ctx.restore();
        } else if (w >= 32 && h >= 18) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, h - 4));
            ctx.clip();
            ctx.direction = 'rtl';
            ctx.fillStyle = COLOR_REF_TEXT;
            ctx.font = `500 ${Math.max(9, Math.min(11, Math.floor(h * 0.34)))}px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(truncateText(ctx, item.name, w - 8), x + w / 2, y + h / 2);
            ctx.restore();
        }
        ctx.restore();
    }

    _drawFurniture(ctx, item, m, { isSelected, isHovered, isMeasureTarget, mode }) {
        const eff = getEffectiveSize(item);
        const effCutout = getEffectiveCutout(item);
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const h = eff.height * m.scale;
        const fill = item.color || '#CFDCE6';
        const textColor = getContrastTextColor(fill);

        ctx.save();

        // Subtle elevation shadow for selected/hovered item on screen
        if (isSelected) {
            ctx.shadowColor = 'rgba(15, 76, 129, 0.22)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 3;
        } else if (isHovered && mode === 'select') {
            ctx.shadowColor = 'rgba(17, 22, 28, 0.14)';
            ctx.shadowBlur = 8;
            ctx.shadowOffsetY = 2;
        }

        // Main body fill
        drawItemPath(ctx, item, m);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.shadowColor = 'transparent';

        // Clipped interior drafting details (hatch, architectural shape linework, orientation tick)
        ctx.save();
        drawItemPath(ctx, item, m);
        ctx.clip();

        // Fixed item diagonal hatch + inner frame
        if (item.isFixed) {
            ctx.strokeStyle = textColor === '#FFFFFF' ? 'rgba(255,255,255,0.16)' : 'rgba(17,22,28,0.09)';
            ctx.lineWidth = 1;
            const hatchStep = 9;
            ctx.beginPath();
            for (let d = -h; d < w + h; d += hatchStep) {
                ctx.moveTo(x + d, y);
                ctx.lineTo(x + d - h, y + h);
            }
            ctx.stroke();

            if (!item.cutout && w > 12 && h > 12 && item.shape !== 'column') {
                ctx.strokeStyle = textColor === '#FFFFFF' ? 'rgba(255,255,255,0.36)' : 'rgba(17,22,28,0.22)';
                ctx.lineWidth = 1;
                ctx.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
            }
        }

        // Rotated local-space architectural linework + directional front-edge indicator
        this._drawArchitecturalShape(ctx, item, x + w / 2, y + h / 2, m.scale, textColor);

        ctx.restore(); // end shape clip

        // Perimeter border
        drawItemPath(ctx, item, m);
        if (isMeasureTarget) {
            ctx.strokeStyle = COLOR_RED;
            ctx.lineWidth = 2.4;
        } else if (isHovered && mode === 'measure') {
            ctx.strokeStyle = COLOR_RED;
            ctx.lineWidth = 2;
        } else if (isSelected && !item.isFixed) {
            ctx.strokeStyle = COLOR_COBALT;
            ctx.lineWidth = 1.6;
        } else {
            ctx.strokeStyle = item.isFixed ? COLOR_LOCKED_OUTLINE : COLOR_ITEM_BORDER;
            ctx.lineWidth = item.isFixed ? 1.5 : 1.1;
        }
        ctx.stroke();

        // Label & dimensions centered in the largest solid arm
        const labelRect = getLargestFurnitureRect(item);
        const lx = m.offsetX + labelRect.left * m.scale;
        const ly = m.offsetY + labelRect.top * m.scale;
        const lw = labelRect.width * m.scale;
        const lh = labelRect.height * m.scale;

        ctx.save();
        ctx.beginPath();
        ctx.rect(lx + 2, ly + 2, Math.max(0, lw - 4), Math.max(0, lh - 4));
        ctx.clip();

        const hasCornerLock = item.isFixed && w >= 24 && h >= 22;
        const lockOnLeft = effCutout?.corner === 'top-right';
        const isTallNarrow = lh > lw * 1.8 && lh >= 56 && lw >= 18;

        if (isTallNarrow) {
            ctx.save();
            ctx.translate(lx + lw / 2, ly + lh / 2);
            ctx.rotate(-Math.PI / 2);

            const availLen = lh - (hasCornerLock ? 28 : 10);
            const nameFontSize = Math.max(9, Math.min(12, Math.floor(lw * 0.42)));
            const showDims = lw >= 34 && lh >= 82;
            const nameY = showDims ? -5.5 : 0;

            ctx.direction = 'rtl';
            ctx.fillStyle = textColor;
            ctx.font = `${item.isFixed ? '700' : '600'} ${nameFontSize}px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const offsetShift = hasCornerLock ? -6 : 0;
            ctx.fillText(truncateText(ctx, item.name, availLen), offsetShift, nameY);

            if (showDims) {
                ctx.direction = 'ltr';
                ctx.globalAlpha = 0.78;
                ctx.font = `500 ${Math.max(8.5, nameFontSize - 2)}px ${FONT_FAMILY}`;
                const rotTag = item.rotation ? ` · ${item.rotation}°` : '';
                ctx.fillText(truncateText(ctx, `${eff.width}×${eff.height}${rotTag}`, availLen), offsetShift, 6.5);
                ctx.globalAlpha = 1;
            }
            ctx.restore();
        } else if (lw >= 26 && lh >= 18) {
            const nameFontSize = Math.max(9.5, Math.min(13, Math.floor(Math.min(lw * 0.18, lh * 0.34))));
            const showDims = lh >= 38 && lw >= 52;
            const labelY = showDims ? ly + lh / 2 - 6 : ly + lh / 2;
            const horizPad = hasCornerLock && !showDims ? 36 : (hasCornerLock ? 26 : 10);
            const labelCx = hasCornerLock && !showDims && !item.cutout
                ? lx + (lw - 18) / 2
                : lx + lw / 2;

            ctx.direction = 'rtl';
            ctx.fillStyle = textColor;
            ctx.font = `${item.isFixed ? '700' : '600'} ${nameFontSize}px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(truncateText(ctx, item.name, lw - horizPad), labelCx, labelY);

            if (showDims) {
                ctx.direction = 'ltr';
                ctx.globalAlpha = 0.78;
                ctx.font = `500 ${Math.max(8.5, Math.min(10.5, nameFontSize - 2))}px ${FONT_FAMILY}`;
                const rotTag = item.rotation ? ` · ${item.rotation}°` : '';
                const dimsText = `${eff.width}×${eff.height}${rotTag}`;
                ctx.fillText(truncateText(ctx, dimsText, lw - 10), lx + lw / 2, ly + lh / 2 + 8.5);
                ctx.globalAlpha = 1;
            }
        }
        ctx.restore();

        // Vector padlock corner badge (shifted to top-left when top-right corner is cut out)
        if (hasCornerLock) {
            drawLockBadge(ctx, lockOnLeft ? x + 10.5 : x + w - 10.5, y + 10.5);
        }

        ctx.restore();
    }

    _drawArchitecturalShape(ctx, item, cx, cy, scale, textColor) {
        const lw = item.width * scale;
        const lh = item.height * scale;
        if (lw < 10 || lh < 8) return;

        const rotDeg = normalizeRot(item.rotation);
        const isLightInk = textColor === '#FFFFFF';
        const lineInk = isLightInk ? 'rgba(255, 255, 255, 0.44)' : 'rgba(17, 22, 28, 0.28)';
        const strongInk = isLightInk ? 'rgba(255, 255, 255, 0.62)' : 'rgba(17, 22, 28, 0.44)';
        const softFill = isLightInk ? 'rgba(255, 255, 255, 0.14)' : 'rgba(17, 22, 28, 0.08)';

        const x0 = -lw / 2;
        const y0 = -lh / 2;
        const shape = item.shape || '';
        const localCutout = item.cutout ? normalizeCutout(item.cutout, item.width, item.height) : null;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((rotDeg * Math.PI) / 180);
        ctx.strokeStyle = lineInk;
        ctx.fillStyle = softFill;
        ctx.lineWidth = 1;

        if ((shape === 'sofa' || shape === 'corner-sofa') && localCutout) {
            const cw = localCutout.width * scale;
            const ch = localCutout.height * scale;
            const isLeftCut = localCutout.corner === 'top-left' || localCutout.corner === 'bottom-left';
            const isTopCut = localCutout.corner === 'top-left' || localCutout.corner === 'top-right';
            const armDepthX = Math.max(10, lw - cw);
            const armDepthY = Math.max(10, lh - ch);
            const backT = Math.max(4, Math.min(Math.min(armDepthX, armDepthY) * 0.26, 15));

            // Horizontal backrest along the wall opposite the cutout
            const by = isTopCut ? y0 + lh - backT : y0;
            ctx.fillRect(x0, by, lw, backT);
            ctx.strokeRect(x0 + 0.5, by + 0.5, lw - 1, backT);

            // Vertical backrest along the wall opposite the cutout
            const bx = isLeftCut ? x0 + lw - backT : x0;
            ctx.fillRect(bx, y0, backT, lh);
            ctx.strokeRect(bx + 0.5, y0 + 0.5, backT, lh - 1);

            // Subtle cushion divider ticks inside both arms
            ctx.beginPath();
            const hSpan = lw - backT;
            const hDivs = hSpan >= 80 ? 3 : 2;
            const hStart = isLeftCut ? x0 : x0 + backT;
            for (let i = 1; i < hDivs; i++) {
                const dx = hStart + (hSpan * i) / hDivs;
                if (isTopCut) {
                    ctx.moveTo(dx, y0 + lh - backT);
                    ctx.lineTo(dx, y0 + lh - armDepthY + 1);
                } else {
                    ctx.moveTo(dx, y0 + backT);
                    ctx.lineTo(dx, y0 + armDepthY - 1);
                }
            }
            const vSpan = lh - backT;
            const vDivs = vSpan >= 70 ? 2 : 1;
            const vStart = isTopCut ? y0 : y0 + backT;
            for (let i = 1; i < vDivs; i++) {
                const dy = vStart + (vSpan * i) / vDivs;
                if (isLeftCut) {
                    ctx.moveTo(x0 + lw - backT, dy);
                    ctx.lineTo(x0 + lw - armDepthX + 1, dy);
                } else {
                    ctx.moveTo(x0 + backT, dy);
                    ctx.lineTo(x0 + armDepthX - 1, dy);
                }
            }
            ctx.stroke();

            // Inner notch edge highlight
            const innerX = isLeftCut ? x0 + cw : x0 + lw - cw;
            const innerY = isTopCut ? y0 + ch : y0 + lh - ch;
            ctx.strokeStyle = strongInk;
            ctx.beginPath();
            ctx.moveTo(innerX, isTopCut ? y0 : y0 + lh);
            ctx.lineTo(innerX, innerY);
            ctx.lineTo(isLeftCut ? x0 : x0 + lw, innerY);
            ctx.stroke();
        } else if (shape === 'sofa' || shape === 'corner-sofa') {
            const backH = Math.max(4, Math.min(lh * 0.26, 15));
            const armW = Math.max(4, Math.min(lw * 0.11, 11));
            ctx.fillRect(x0, y0, lw, backH);
            ctx.strokeRect(x0 + 0.5, y0 + 0.5, lw - 1, backH);
            ctx.fillRect(x0, y0 + backH, armW, lh - backH);
            ctx.fillRect(x0 + lw - armW, y0 + backH, armW, lh - backH);
            ctx.strokeRect(x0 + 0.5, y0 + backH, armW, lh - backH - 0.5);
            ctx.strokeRect(x0 + lw - armW - 0.5, y0 + backH, armW, lh - backH - 0.5);
            const seatW = lw - armW * 2;
            if (seatW >= 24) {
                const count = lw >= 95 ? 3 : 2;
                ctx.beginPath();
                for (let i = 1; i < count; i++) {
                    const dx = x0 + armW + (seatW * i) / count;
                    ctx.moveTo(dx, y0 + backH + 1);
                    ctx.lineTo(dx, y0 + lh - 1);
                }
                ctx.stroke();
            }
        } else if ((shape === 'desk' || shape === 'l-desk') && localCutout) {
            const cw = localCutout.width * scale;
            const ch = localCutout.height * scale;
            const isLeftCut = localCutout.corner === 'top-left' || localCutout.corner === 'bottom-left';
            const isTopCut = localCutout.corner === 'top-left' || localCutout.corner === 'top-right';
            const innerX = isLeftCut ? x0 + cw : x0 + lw - cw;
            const innerY = isTopCut ? y0 + ch : y0 + lh - ch;
            ctx.strokeStyle = strongInk;
            ctx.beginPath();
            ctx.moveTo(innerX, isTopCut ? y0 : y0 + lh);
            ctx.lineTo(innerX, innerY);
            ctx.lineTo(isLeftCut ? x0 : x0 + lw, innerY);
            ctx.stroke();

            // Subtle drawer front band on the wider arm
            const band = Math.max(4, Math.min(lh * 0.14, 9));
            ctx.strokeStyle = lineInk;
            ctx.beginPath();
            const bandY = isTopCut ? y0 + lh - band : y0 + band;
            ctx.moveTo(x0 + 2, bandY);
            ctx.lineTo(x0 + lw - 2, bandY);
            ctx.stroke();
        } else if (shape === 'armchair') {
            const backH = Math.max(4, Math.min(lh * 0.26, 13));
            const armW = Math.max(4, Math.min(lw * 0.17, 10));
            ctx.fillRect(x0, y0, lw, backH);
            ctx.strokeRect(x0 + 0.5, y0 + 0.5, lw - 1, backH);
            ctx.fillRect(x0, y0 + backH, armW, lh - backH);
            ctx.fillRect(x0 + lw - armW, y0 + backH, armW, lh - backH);
            ctx.strokeRect(x0 + 0.5, y0 + backH, armW, lh - backH - 0.5);
            ctx.strokeRect(x0 + lw - armW - 0.5, y0 + backH, armW, lh - backH - 0.5);
        } else if (shape === 'bed-double' || shape === 'bed-single') {
            const headH = Math.max(3, Math.min(lh * 0.08, 7));
            ctx.fillStyle = strongInk;
            ctx.fillRect(x0, y0, lw, headH);
            const pillowCount = shape === 'bed-double' ? 2 : 1;
            const pGap = Math.max(4, lw * 0.07);
            const pPadX = Math.max(5, lw * 0.08);
            const pW = (lw - pPadX * 2 - pGap * (pillowCount - 1)) / pillowCount;
            const pH = Math.max(6, Math.min(lh * 0.17, 22));
            const pY = y0 + headH + Math.max(3, lh * 0.04);
            if (pW >= 8 && pH >= 6 && pY + pH < y0 + lh * 0.45) {
                ctx.fillStyle = isLightInk ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.68)';
                for (let i = 0; i < pillowCount; i++) {
                    const pX = x0 + pPadX + i * (pW + pGap);
                    drawRoundedRect(ctx, pX, pY, pW, pH, 2.5);
                    ctx.fill();
                    ctx.strokeStyle = lineInk;
                    ctx.stroke();
                }
            }
            const foldY = y0 + Math.max(headH + pH + 7, lh * 0.36);
            if (foldY < y0 + lh - 6) {
                ctx.strokeStyle = strongInk;
                ctx.beginPath();
                ctx.moveTo(x0 + 1, foldY);
                ctx.lineTo(x0 + lw - 1, foldY);
                ctx.stroke();
                const cuffY = foldY + Math.min(7, lh * 0.06);
                if (cuffY < y0 + lh - 3) {
                    ctx.strokeStyle = lineInk;
                    ctx.beginPath();
                    ctx.moveTo(x0 + 1, cuffY);
                    ctx.lineTo(x0 + lw - 1, cuffY);
                    ctx.stroke();
                }
            }
        } else if (shape === 'desk' || shape === 'l-desk') {
            const band = Math.max(4, Math.min(lh * 0.22, 11));
            ctx.beginPath();
            ctx.moveTo(x0 + 1, y0 + lh - band);
            ctx.lineTo(x0 + lw - 1, y0 + lh - band);
            ctx.stroke();
            if (lw >= 28) {
                const pullW = Math.min(18, lw * 0.2);
                ctx.beginPath();
                ctx.moveTo(-pullW / 2, y0 + lh - band / 2);
                ctx.lineTo(pullW / 2, y0 + lh - band / 2);
                ctx.stroke();
            }
        } else if (shape === 'wardrobe') {
            const railY = y0 + lh - Math.max(4, Math.min(lh * 0.14, 7));
            ctx.beginPath();
            ctx.moveTo(x0 + 2, railY);
            ctx.lineTo(x0 + lw - 2, railY);
            ctx.moveTo(x0 + 2, railY - 2.5);
            ctx.lineTo(x0 + lw - 2, railY - 2.5);
            ctx.moveTo(0, y0 + 2);
            ctx.lineTo(0, railY - 2.5);
            ctx.stroke();
        } else if (shape === 'door') {
            const leafThick = Math.max(2.5, Math.min(5.5, lw * 0.09));
            const r = Math.max(4, Math.min(lw, lh) - 3);
            const hingeX = x0 + 2;
            const hingeY = y0 + 2;
            ctx.fillStyle = strongInk;
            ctx.fillRect(hingeX, hingeY, leafThick, r);
            ctx.strokeStyle = strongInk;
            ctx.lineWidth = 1.1;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(hingeX, hingeY, r, 0, Math.PI / 2, false);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(hingeX + leafThick / 2, hingeY + 1, 1.5, 0, Math.PI * 2);
            ctx.fill();
        } else if (shape === 'window') {
            const g1 = -lh * 0.17;
            const g2 = lh * 0.17;
            ctx.strokeStyle = strongInk;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x0 + 2, g1);
            ctx.lineTo(x0 + lw - 2, g1);
            ctx.moveTo(x0 + 2, g2);
            ctx.lineTo(x0 + lw - 2, g2);
            ctx.moveTo(x0 + 3, y0 + 1);
            ctx.lineTo(x0 + 3, y0 + lh - 1);
            ctx.moveTo(x0 + lw - 3, y0 + 1);
            ctx.lineTo(x0 + lw - 3, y0 + lh - 1);
            ctx.stroke();
        } else if (shape === 'column') {
            ctx.strokeStyle = strongInk;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(x0 + 1, y0 + 1);
            ctx.lineTo(x0 + lw - 1, y0 + lh - 1);
            ctx.moveTo(x0 + lw - 1, y0 + 1);
            ctx.lineTo(x0 + 1, y0 + lh - 1);
            ctx.stroke();
        } else if (shape === 'rug') {
            const inset = Math.min(6, lw * 0.12, lh * 0.12);
            ctx.strokeStyle = lineInk;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(x0 + inset, y0 + inset, Math.max(2, lw - inset * 2), Math.max(2, lh - inset * 2));
            if (lw >= 52 && lh >= 52) {
                const inset2 = inset + 4.5;
                ctx.setLineDash([]);
                ctx.strokeStyle = isLightInk ? 'rgba(255,255,255,0.22)' : 'rgba(17,22,28,0.14)';
                ctx.strokeRect(x0 + inset2, y0 + inset2, lw - inset2 * 2, lh - inset2 * 2);
            }
            ctx.setLineDash([]);
        }

        // Subtle directional front-edge tick/indicator so 0°/90°/180°/270° is unmistakable
        if (
            !localCutout &&
            lw >= 16 &&
            lh >= 12 &&
            shape !== 'column' &&
            shape !== 'rug' &&
            shape !== 'door' &&
            shape !== 'window'
        ) {
            const tickW = Math.min(12, lw * 0.24);
            ctx.fillStyle = strongInk;
            ctx.beginPath();
            ctx.moveTo(-tickW / 2, y0 + lh);
            ctx.lineTo(tickW / 2, y0 + lh);
            ctx.lineTo(tickW / 2 - 2, y0 + lh - 2.6);
            ctx.lineTo(-tickW / 2 + 2, y0 + lh - 2.6);
            ctx.closePath();
            ctx.fill();
        }

        ctx.restore();
    }

    _drawRotateKnob(ctx, rotate) {
        ctx.strokeStyle = COLOR_COBALT;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(rotate.anchorX, rotate.anchorY);
        const tetherEndY = rotate.y < rotate.anchorY
            ? rotate.y + ROTATE_KNOB_RADIUS
            : rotate.y - ROTATE_KNOB_RADIUS;
        ctx.lineTo(rotate.x, tetherEndY);
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(rotate.x, rotate.y, ROTATE_KNOB_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = COLOR_COBALT;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(rotate.x, rotate.y, 3.6, -Math.PI * 0.75, Math.PI * 0.65, false);
        ctx.strokeStyle = COLOR_COBALT;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        const ax = rotate.x + Math.cos(Math.PI * 0.65) * 3.6;
        const ay = rotate.y + Math.sin(Math.PI * 0.65) * 3.6;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax + 2.4, ay - 0.6);
        ctx.moveTo(ax, ay);
        ctx.lineTo(ax - 0.4, ay - 2.6);
        ctx.stroke();
    }

    _drawSelectionChrome(ctx, item, m, { isResizing = false, resizingMode = null } = {}) {
        const geom = this._getSelectionGeometry(item, m);
        const { x, y, w, h, eff, effCutout, cutoutHandle, handles, rotate } = geom;

        ctx.save();

        if (item.isFixed) {
            // Subtle dashed outline following L-shape or rectangle — NO resize/rotate handles
            ctx.strokeStyle = COLOR_LOCKED_OUTLINE;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([5, 3]);
            drawItemPath(ctx, item, m);
            ctx.stroke();
            ctx.setLineDash([]);

            if (w < 24 || h < 22) {
                drawLockBadge(ctx, x + w / 2, Math.max(12, y - 12));
            }
            ctx.restore();
            return;
        }

        // Subtle dashed outer bounding-box guide when editing an L-shape cutout
        if (effCutout && resizingMode === 'cutout') {
            ctx.strokeStyle = COLOR_COBALT_BORDER;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(x, y, w, h);
            ctx.setLineDash([]);
        }

        // Crisp cobalt selection ring following exact L-shape or rectangle outline
        ctx.strokeStyle = COLOR_COBALT;
        ctx.lineWidth = 1.9;
        drawItemPath(ctx, item, m);
        ctx.stroke();

        // Rotate tether line + knob
        this._drawRotateKnob(ctx, rotate);

        // 7x7px white square resize handles with cobalt border
        const half = HANDLE_SIZE / 2;
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = COLOR_COBALT;
        ctx.lineWidth = 1.5;
        for (const hd of handles) {
            const hx = Math.round(hd.x - half) + 0.5;
            const hy = Math.round(hd.y - half) + 0.5;
            ctx.fillRect(hx, hy, HANDLE_SIZE - 1, HANDLE_SIZE - 1);
            ctx.strokeRect(hx, hy, HANDLE_SIZE - 1, HANDLE_SIZE - 1);
        }

        // Distinct cobalt diamond handle at the inner reflex corner for L-shape cutout editing
        if (cutoutHandle) {
            drawDiamond(ctx, cutoutHandle.x, cutoutHandle.y, 5.5);
            ctx.fillStyle = resizingMode === 'cutout' ? '#FFFFFF' : COLOR_COBALT;
            ctx.fill();
            ctx.strokeStyle = resizingMode === 'cutout' ? COLOR_COBALT : '#FFFFFF';
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }

        // Live floating dimension badge while resizing outer size or cutout
        if (isResizing) {
            const label = resizingMode === 'cutout' && effCutout
                ? `חיתוך: ${ltrIsolate(`${effCutout.width}×${effCutout.height}`)} ס"מ`
                : `${ltrIsolate(`${eff.width}×${eff.height}`)} ס"מ`;
            const preferBelow = y + h + 30 <= m.cssHeight;
            const tagY = preferBelow ? y + h + 18 : Math.max(14, y - 34);
            this._drawBadge(ctx, x + w / 2, tagY, label, COLOR_COBALT, '#FFFFFF', '#0A355C', 10.5);
        }

        ctx.restore();
    }

    _drawGroupSelectionChrome(ctx, items, group, m) {
        const gb = getMultiBounds(items);
        if (!gb) return;
        const x = m.offsetX + gb.left * m.scale;
        const y = m.offsetY + gb.top * m.scale;
        const w = gb.width * m.scale;
        const h = gb.height * m.scale;
        const isLocked = Boolean(group?.isLocked || items.some(it => it.isFixed));

        ctx.save();
        // Thin member highlights
        ctx.strokeStyle = isLocked ? 'rgba(90, 70, 52, 0.50)' : 'rgba(15, 76, 129, 0.45)';
        ctx.lineWidth = 1.2;
        for (const it of items) {
            drawItemPath(ctx, it, m);
            ctx.stroke();
        }

        // Combined bounding frame
        ctx.strokeStyle = isLocked ? COLOR_LOCKED_OUTLINE : COLOR_COBALT;
        ctx.lineWidth = 1.6;
        ctx.setLineDash(group ? (isLocked ? [5, 3] : [6, 3]) : [4, 4]);
        drawRoundedRect(ctx, x - 3, y - 3, w + 6, h + 6, CAD_TAG_RADIUS + 1);
        ctx.stroke();
        ctx.setLineDash([]);

        // Group rotate knob (only when unlocked group is selected)
        if (group && !isLocked) {
            this._drawRotateKnob(ctx, {
                x: x + w / 2,
                y: y - ROTATE_OFFSET_PX,
                anchorX: x + w / 2,
                anchorY: y - 3
            });
        } else if (group && isLocked) {
            drawLockBadge(ctx, x + w + 3, y - 3);
        }

        // Compact CAD tag showing group name / count
        const tagText = group
            ? `${group.name} (${ltrIsolate(items.length)})`
            : `${formatCount(items.length, 'פריט', 'פריטים')} נבחרו`;
        const topSpaceNeeded = group && !isLocked ? 52 : 28;
        const tagY = y > m.offsetY + topSpaceNeeded
            ? y - (group && !isLocked ? 36 : 15)
            : (y + h + 26 <= m.cssHeight ? y + h + 16 : y + 14);
        this._drawBadge(
            ctx,
            Math.max(48, Math.min(m.cssWidth - 48, x + w / 2)),
            Math.max(12, Math.min(m.cssHeight - 12, tagY)),
            tagText,
            isLocked ? COLOR_LOCKED_OUTLINE : COLOR_COBALT,
            '#FFFFFF',
            isLocked ? '#3F3124' : '#0A355C',
            9.5
        );
        ctx.restore();
    }

    _drawMarquee(ctx, rectPx) {
        if (!rectPx) return;
        const x = Math.min(rectPx.x1, rectPx.x2);
        const y = Math.min(rectPx.y1, rectPx.y2);
        const w = Math.abs(rectPx.x2 - rectPx.x1);
        const h = Math.abs(rectPx.y2 - rectPx.y1);
        if (w < 2 && h < 2) return;

        ctx.save();
        ctx.fillStyle = 'rgba(15, 76, 129, 0.10)';
        ctx.strokeStyle = COLOR_COBALT;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 3]);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x + 0.5, y + 0.5, w, h);
        ctx.restore();
    }

    _drawPlacementPreview(ctx, preview, room, m) {
        const { item, fits = true, showDistances = true } = preview;
        if (!item) return;
        const eff = getEffectiveSize(item);
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const h = eff.height * m.scale;

        ctx.save();
        if (fits && showDistances) {
            this._drawWallDistances(ctx, item, room, m);
        }

        ctx.globalAlpha = fits ? 0.65 : 0.45;
        drawItemPath(ctx, item, m);
        ctx.fillStyle = fits ? (item.color || '#CFDCE6') : '#FDEEEE';
        ctx.fill();

        ctx.save();
        drawItemPath(ctx, item, m);
        ctx.clip();
        this._drawArchitecturalShape(ctx, item, x + w / 2, y + h / 2, m.scale, getContrastTextColor(item.color || '#CFDCE6'));
        ctx.restore();

        ctx.globalAlpha = 1;
        drawItemPath(ctx, item, m);
        ctx.strokeStyle = fits ? COLOR_COBALT : COLOR_RED;
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 3]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (item.isFixed && w >= 20 && h >= 18) {
            drawLockBadge(ctx, x + w - 10, y + 10);
        }

        const label = fits
            ? `${item.name} · ${ltrIsolate(`${eff.width}×${eff.height}`)} ס"מ`
            : 'גדול מדי לחדר';
        const tagY = y > 28 ? y - 16 : Math.min(m.cssHeight - 14, y + h + 16);
        this._drawBadge(
            ctx,
            Math.max(48, Math.min(m.cssWidth - 48, x + w / 2)),
            tagY,
            label,
            fits ? COLOR_COBALT : COLOR_RED,
            '#FFFFFF',
            fits ? '#0A355C' : COLOR_RED_DARK,
            10
        );
        ctx.restore();
    }

    _drawSmallItemHoverCallout(ctx, item, m) {
        const eff = getEffectiveSize(item);
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const label = `${item.name} · ${ltrIsolate(`${eff.width}×${eff.height}`)} ס"מ`;

        ctx.save();
        ctx.direction = 'rtl';
        ctx.font = `600 10.5px ${FONT_FAMILY}`;
        const approxW = ctx.measureText(label).width + 16;
        const cx = Math.max(approxW / 2 + 6, Math.min(m.cssWidth - approxW / 2 - 6, x + w / 2));
        const cy = y > 30 ? y - 16 : y + eff.height * m.scale + 18;
        ctx.restore();

        this._drawBadge(ctx, cx, cy, label, '#11161C', '#FFFFFF', '#2B343E', 10.5);
    }

    _drawWallDistances(ctx, item, room, m) {
        const rawSegments = computeWallDistanceSegments(item, room);
        if (rawSegments.length === 0) return;

        const { offsetX, offsetY, scale, roomPxW, roomPxH, cssWidth, cssHeight } = m;

        const segments = rawSegments.map(s => ({
            side: s.side,
            x1: offsetX + s.x1 * scale,
            y1: offsetY + s.y1 * scale,
            x2: offsetX + s.x2 * scale,
            y2: offsetY + s.y2 * scale,
            label: formatCm(s.distance),
            isInner: s.isInner
        }));

        ctx.save();
        ctx.strokeStyle = COLOR_COBALT_HAIRLINE;
        ctx.lineWidth = 1;

        // Dashed blueprint hairlines
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        for (const s of segments) {
            if (s.side === 'left' || s.side === 'right') {
                const y = snapHalf(s.y1);
                ctx.moveTo(s.x1, y);
                ctx.lineTo(s.x2, y);
            } else {
                const x = snapHalf(s.x1);
                ctx.moveTo(x, s.y1);
                ctx.lineTo(x, s.y2);
            }
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Subtle perpendicular endpoint ticks
        ctx.beginPath();
        for (const s of segments) {
            if (s.side === 'left' || s.side === 'right') {
                ctx.moveTo(snapHalf(s.x1), s.y1 - 3);
                ctx.lineTo(snapHalf(s.x1), s.y1 + 3);
                ctx.moveTo(snapHalf(s.x2), s.y2 - 3);
                ctx.lineTo(snapHalf(s.x2), s.y2 + 3);
            } else {
                ctx.moveTo(s.x1 - 3, snapHalf(s.y1));
                ctx.lineTo(s.x1 + 3, snapHalf(s.y1));
                ctx.moveTo(s.x2 - 3, snapHalf(s.y2));
                ctx.lineTo(s.x2 + 3, snapHalf(s.y2));
            }
        }
        ctx.stroke();

        // Track placed boxes (starting with rotate knob footprint) to prevent overlaps
        const placed = [];
        if (item && item.id && !item.isFixed) {
            const rot = this._getSelectionGeometry(item, m).rotate;
            const rr = ROTATE_KNOB_RADIUS + 4;
            placed.push({ left: rot.x - rr, top: rot.y - rr, right: rot.x + rr, bottom: rot.y + rr });
        }

        const overlapsAny = (box) => placed.some(p =>
            box.left < p.right && box.right > p.left && box.top < p.bottom && box.bottom > p.top
        );

        const makeBox = (cx, cy, w, h, pad = 3) => ({
            left: cx - w / 2 - pad,
            top: cy - h / 2 - pad,
            right: cx + w / 2 + pad,
            bottom: cy + h / 2 + pad
        });

        const clampCenter = (cx, cy, w, h) => {
            const minX = offsetX + w / 2 + 2;
            const maxX = offsetX + roomPxW - w / 2 - 2;
            const minY = offsetY + h / 2 + 2;
            const maxY = offsetY + roomPxH - h / 2 - 2;
            return {
                x: maxX >= minX ? Math.max(minX, Math.min(maxX, cx)) : cx,
                y: maxY >= minY ? Math.max(minY, Math.min(maxY, cy)) : cy
            };
        };

        // Compact badges — NEVER suppress tight clearances; avoid overlaps deterministically
        const fractions = [0.5, 0.34, 0.66, 0.22, 0.78];
        for (const s of segments) {
            const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
            const fontSize = len >= 34 ? 9.5 : 9;
            ctx.direction = 'rtl';
            ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
            const bw = ctx.measureText(s.label).width + 13;
            const bh = fontSize + 7;

            if (len >= 34) {
                let chosen = null;
                for (const t of fractions) {
                    const rx = s.x1 + (s.x2 - s.x1) * t;
                    const ry = s.y1 + (s.y2 - s.y1) * t;
                    const clamped = clampCenter(rx, ry, bw, bh);
                    const box = makeBox(clamped.x, clamped.y, bw, bh);
                    if (!overlapsAny(box)) {
                        chosen = { x: clamped.x, y: clamped.y, box };
                        break;
                    }
                }
                if (!chosen) {
                    const fallback = clampCenter((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, bw, bh);
                    chosen = { x: fallback.x, y: fallback.y, box: makeBox(fallback.x, fallback.y, bw, bh) };
                }
                placed.push(chosen.box);
                this._drawBadge(ctx, chosen.x, chosen.y, s.label, '#FFFFFF', COLOR_COBALT, COLOR_COBALT_BORDER, fontSize);
            } else {
                const mx = (s.x1 + s.x2) / 2;
                const my = (s.y1 + s.y2) / 2;
                const isHoriz = s.side === 'left' || s.side === 'right';
                const dirs = isHoriz
                    ? (my + 24 < cssHeight ? [1, -1] : [-1, 1])
                    : (mx + 44 < cssWidth ? [1, -1] : [-1, 1]);

                let chosen = null;
                for (const dir of dirs) {
                    let bx = mx;
                    let by = my;
                    if (isHoriz) {
                        by = my + dir * 19;
                        bx = Math.max(offsetX + bw / 2 + 2, Math.min(offsetX + roomPxW - bw / 2 - 2, mx));
                    } else {
                        bx = mx + dir * 30;
                        by = Math.max(offsetY + bh / 2 + 2, Math.min(offsetY + roomPxH - bh / 2 - 2, my));
                    }
                    const box = makeBox(bx, by, bw, bh);
                    if (!overlapsAny(box)) {
                        chosen = { bx, by, box };
                        break;
                    }
                }
                if (!chosen) {
                    const dir = dirs[0];
                    const bx = isHoriz
                        ? Math.max(offsetX + bw / 2 + 2, Math.min(offsetX + roomPxW - bw / 2 - 2, mx))
                        : mx + dir * 30;
                    const by = isHoriz
                        ? my + dir * 19
                        : Math.max(offsetY + bh / 2 + 2, Math.min(offsetY + roomPxH - bh / 2 - 2, my));
                    chosen = { bx, by, box: makeBox(bx, by, bw, bh) };
                }

                placed.push(chosen.box);
                ctx.strokeStyle = 'rgba(15, 76, 129, 0.40)';
                ctx.lineWidth = 0.9;
                ctx.beginPath();
                ctx.moveTo(mx, my);
                ctx.lineTo(chosen.bx, chosen.by);
                ctx.stroke();
                this._drawBadge(ctx, chosen.bx, chosen.by, s.label, '#FFFFFF', COLOR_COBALT, COLOR_COBALT_BORDER, fontSize);
            }
        }

        ctx.restore();
    }

    _drawGuides(ctx, guides, m) {
        const { offsetX, offsetY, scale } = m;
        ctx.save();
        ctx.strokeStyle = COLOR_RED;
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (const g of guides) {
            if (g.axis === 'x') {
                const x = snapHalf(offsetX + g.posCm * scale);
                ctx.moveTo(x, offsetY + g.startCm * scale);
                ctx.lineTo(x, offsetY + g.endCm * scale);
            } else {
                const y = snapHalf(offsetY + g.posCm * scale);
                ctx.moveTo(offsetX + g.startCm * scale, y);
                ctx.lineTo(offsetX + g.endCm * scale, y);
            }
        }
        ctx.stroke();
        ctx.restore();
    }

    _drawMeasurePreview(ctx, state, preview, m) {
        const { offsetX, offsetY, scale } = m;
        const fromItem = (state.furniture || []).find(f => f.id === preview.fromId);
        if (!fromItem) return;

        let x1Cm, y1Cm, x2Cm, y2Cm, label = '';
        if (preview.toId && preview.toId !== preview.fromId) {
            const toItem = (state.furniture || []).find(f => f.id === preview.toId);
            if (!toItem) return;
            const dist = computeFurnitureDistance(fromItem, toItem);
            x1Cm = dist.x1;
            y1Cm = dist.y1;
            x2Cm = dist.x2;
            y2Cm = dist.y2;
            label = dist.overlapping
                ? 'חפיפה (0 ס"מ)'
                : (dist.edgeDistance === 0 ? 'צמודים (0 ס"מ)' : formatDistanceLabel(dist.edgeDistance));
        } else if (preview.toPointCm && Number.isFinite(preview.toPointCm.x) && Number.isFinite(preview.toPointCm.y)) {
            const p1 = getNearestPointOnFurniture(fromItem, preview.toPointCm);
            x1Cm = p1.x;
            y1Cm = p1.y;
            x2Cm = preview.toPointCm.x;
            y2Cm = preview.toPointCm.y;
            const dist = computePointDistance(p1, preview.toPointCm);
            if (dist.distance >= 0.5) {
                label = formatDistanceLabel(dist.distance);
            }
        } else {
            return;
        }

        const x1 = offsetX + x1Cm * scale;
        const y1 = offsetY + y1Cm * scale;
        const x2 = offsetX + x2Cm * scale;
        const y2 = offsetY + y2Cm * scale;

        ctx.save();
        ctx.strokeStyle = COLOR_RED_PREVIEW;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = COLOR_RED_PREVIEW;
        for (const [px, py] of [[x1, y1], [x2, y2]]) {
            ctx.beginPath();
            ctx.arc(px, py, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        if (label) {
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const { bx, by } = this._offsetBadgePerpendicular(x1, y1, x2, y2, 14, m);
            this._drawBadge(ctx, bx, by, label, '#FFFFFF', COLOR_RED, COLOR_RED_PREVIEW, 10);
            void mx;
            void my;
        }
        ctx.restore();
    }

    _offsetBadgePerpendicular(x1, y1, x2, y2, offsetPx, m) {
        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);

        let bx = mx;
        let by = my - 18;
        if (len > 2) {
            let nx = -dy / len;
            let ny = dx / len;
            // Bias normal upward/outward for crisp horizontal readability
            if (ny > 0.1 || (Math.abs(ny) <= 0.1 && nx < 0)) {
                nx = -nx;
                ny = -ny;
            }
            bx = mx + nx * offsetPx;
            by = my + ny * offsetPx;
        }

        bx = Math.max(40, Math.min(m.cssWidth - 40, bx));
        by = Math.max(14, Math.min(m.cssHeight - 14, by));
        return { bx, by };
    }

    _drawIndexTag(ctx, item, label, m) {
        const eff = getEffectiveSize(item);
        const x = m.offsetX + item.x * m.scale + eff.width * m.scale - 2;
        const y = m.offsetY + item.y * m.scale + 2;
        const size = 16;

        ctx.save();
        drawRoundedRect(ctx, x - size, y, size, size, CAD_TAG_RADIUS);
        ctx.fillStyle = COLOR_RED;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.direction = 'ltr';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 10px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, x - size / 2, y + size / 2 + 0.5);
        ctx.restore();
    }

    _drawMeasurement(ctx, state, measurement, m) {
        const { offsetX, offsetY, scale } = m;

        if (measurement.type === 'furniture') {
            const a = measurement.firstId ? (state.furniture || []).find(f => f.id === measurement.firstId) : null;
            const b = measurement.secondId ? (state.furniture || []).find(f => f.id === measurement.secondId) : null;
            if (a) this._drawIndexTag(ctx, a, '1', m);
            if (b) this._drawIndexTag(ctx, b, '2', m);
            if (!a || !b) return;

            const dist = computeFurnitureDistance(a, b);
            const label = dist.overlapping
                ? 'חפיפה (0 ס"מ)'
                : (dist.edgeDistance === 0 ? 'צמודים (0 ס"מ)' : formatDistanceLabel(dist.edgeDistance));

            const x1 = offsetX + dist.x1 * scale;
            const y1 = offsetY + dist.y1 * scale;
            const x2 = offsetX + dist.x2 * scale;
            const y2 = offsetY + dist.y2 * scale;
            this._drawDimensionLine(ctx, x1, y1, x2, y2, label, m);
            return;
        }

        if (measurement.type === 'points' && measurement.p1 && measurement.p2) {
            const dist = computePointDistance(measurement.p1, measurement.p2);
            const x1 = offsetX + measurement.p1.x * scale;
            const y1 = offsetY + measurement.p1.y * scale;
            const x2 = offsetX + measurement.p2.x * scale;
            const y2 = offsetY + measurement.p2.y * scale;

            // Orthogonal Δx and Δy projection legs when line is diagonal
            if (Math.abs(x2 - x1) >= 4 && Math.abs(y2 - y1) >= 4) {
                ctx.save();
                ctx.strokeStyle = COLOR_RED_SOFT;
                ctx.lineWidth = 1.1;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
                ctx.setLineDash([]);

                // Right-angle corner marker at (x2, y1)
                const sx = x1 < x2 ? -6 : 6;
                const sy = y1 < y2 ? 6 : -6;
                ctx.strokeStyle = COLOR_RED_SOFT;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x2 + sx, y1);
                ctx.lineTo(x2 + sx, y1 + sy);
                ctx.lineTo(x2, y1 + sy);
                ctx.stroke();

                if (Math.abs(x2 - x1) >= 42) {
                    const dyOffset = y1 <= y2 ? -11 : 11;
                    this._drawBadge(
                        ctx,
                        (x1 + x2) / 2,
                        y1 + dyOffset,
                        `Δx ${ltrIsolate(dist.dx)}`,
                        '#FFFFFF',
                        COLOR_RED,
                        'rgba(184, 50, 39, 0.36)',
                        9,
                        'ltr'
                    );
                }
                if (Math.abs(y2 - y1) >= 42) {
                    const dxOffset = x2 >= x1 ? 26 : -26;
                    this._drawBadge(
                        ctx,
                        x2 + dxOffset,
                        (y1 + y2) / 2,
                        `Δy ${ltrIsolate(dist.dy)}`,
                        '#FFFFFF',
                        COLOR_RED,
                        'rgba(184, 50, 39, 0.36)',
                        9,
                        'ltr'
                    );
                }
                ctx.restore();
            }

            this._drawDimensionLine(ctx, x1, y1, x2, y2, formatDistanceLabel(dist.distance), m);
        }
    }

    _drawDimensionLine(ctx, x1, y1, x2, y2, label, m) {
        ctx.save();
        ctx.strokeStyle = COLOR_RED;
        ctx.fillStyle = COLOR_RED;
        ctx.lineWidth = 2;

        // Main dimension line
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Perpendicular end ticks
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len > 2) {
            const nx = (-dy / len) * 6;
            const ny = (dx / len) * 6;
            ctx.beginPath();
            ctx.moveTo(x1 - nx, y1 - ny);
            ctx.lineTo(x1 + nx, y1 + ny);
            ctx.moveTo(x2 - nx, y2 - ny);
            ctx.lineTo(x2 + nx, y2 + ny);
            ctx.stroke();
        }

        // Endpoint dots with white halo
        for (const [px, py] of [[x1, y1], [x2, y2]]) {
            ctx.beginPath();
            ctx.arc(px, py, 3.6, 0, Math.PI * 2);
            ctx.fillStyle = COLOR_RED;
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.2;
            ctx.stroke();
        }

        // Main CAD badge offset perpendicularly by 14px so ticks & line stay unobstructed
        const { bx, by } = this._offsetBadgePerpendicular(x1, y1, x2, y2, 14, m);
        this._drawBadge(ctx, bx, by, label, COLOR_RED, '#FFFFFF', COLOR_RED_DARK, 11);
        ctx.restore();
    }

    _drawBadge(ctx, cx, cy, text, bgColor, fgColor, borderColor, fontSize = 11, direction = 'rtl') {
        ctx.save();
        ctx.direction = direction;
        ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
        const metrics = ctx.measureText(text);
        const padX = 6.5;
        const w = metrics.width + padX * 2;
        const h = fontSize + 7;
        const x = cx - w / 2;
        const y = cy - h / 2;

        drawRoundedRect(ctx, x, y, w, h, CAD_TAG_RADIUS);
        ctx.fillStyle = bgColor;
        ctx.fill();
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = fgColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, cx, cy + 0.5);
        ctx.restore();
    }

    renderHouse(state, overlay = {}) {
        this._drawHouseScene(this.ctx, this.houseMetrics, state, overlay);
    }

    _drawHouseScene(ctx, m, state, overlay = {}) {
        const {
            hoveredRoomId = null,
            selectedRoomId = null,
            selectedElementId = null,
            hoveredElementId = null,
            resizingRoomId = null,
            drawPreview = null,
            snapIndicatorCm = null,
            guides = [],
            isExport = false,
            exportFooter = ''
        } = overlay;

        const { scale, offsetX, offsetY, cssWidth, cssHeight, dpr, bounds } = m;
        const rooms = state.rooms || [];
        const houseElements = state.houseElements || [];
        const activeRoomId = selectedRoomId === undefined ? state.activeRoomId : selectedRoomId;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // Backdrop mat
        ctx.fillStyle = isExport ? '#FFFFFF' : '#EAECEF';
        ctx.fillRect(0, 0, cssWidth, cssHeight);

        // Subtle architectural 1m/5m blueprint grid on drafting sheet
        if (!isExport) {
            ctx.save();
            const startX = Math.floor((0 - offsetX) / scale / 100) * 100;
            const endX = Math.ceil((cssWidth - offsetX) / scale / 100) * 100;
            const startY = Math.floor((0 - offsetY) / scale / 100) * 100;
            const endY = Math.ceil((cssHeight - offsetY) / scale / 100) * 100;

            if (100 * scale >= 16) {
                ctx.strokeStyle = 'rgba(17, 22, 28, 0.045)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (let gx = startX; gx <= endX; gx += 100) {
                    if (gx % 500 === 0) continue;
                    const px = snapHalf(offsetX + gx * scale);
                    ctx.moveTo(px, 0);
                    ctx.lineTo(px, cssHeight);
                }
                for (let gy = startY; gy <= endY; gy += 100) {
                    if (gy % 500 === 0) continue;
                    const py = snapHalf(offsetY + gy * scale);
                    ctx.moveTo(0, py);
                    ctx.lineTo(cssWidth, py);
                }
                ctx.stroke();
            }

            ctx.strokeStyle = 'rgba(17, 22, 28, 0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let gx = startX; gx <= endX; gx += 500) {
                const px = snapHalf(offsetX + gx * scale);
                ctx.moveTo(px, 0);
                ctx.lineTo(px, cssHeight);
            }
            for (let gy = startY; gy <= endY; gy += 500) {
                const py = snapHalf(offsetY + gy * scale);
                ctx.moveTo(0, py);
                ctx.lineTo(cssWidth, py);
            }
            ctx.stroke();
            ctx.restore();
        }

        // Draw rooms in crisp architectural passes so flush shared walls never cover a neighbor's door/furniture
        const roomBoxes = rooms.map((entry) => {
            const rx = offsetX + (Number(entry.houseX) || 0) * scale;
            const ry = offsetY + (Number(entry.houseY) || 0) * scale;
            const rw = Math.round(entry.room.width * scale);
            const rh = Math.round(entry.room.height * scale);
            const wallT = Math.max(4, Math.min(WALL_THICKNESS, Math.round(scale * 12)));
            return {
                entry,
                rx,
                ry,
                rw,
                rh,
                wallT,
                isHallway: entry.kind === 'hallway',
                isActive: !isExport && !selectedElementId && entry.id === activeRoomId,
                isHovered: !isExport && !hoveredElementId && entry.id === hoveredRoomId
            };
        });

        // Pass 1: Shadows & exterior wall shells
        for (const box of roomBoxes) {
            const { rx, ry, rw, rh, wallT, isActive } = box;
            if (!isExport) {
                ctx.save();
                ctx.shadowColor = isActive ? 'rgba(15, 76, 129, 0.22)' : 'rgba(17, 22, 28, 0.09)';
                ctx.shadowBlur = isActive ? 18 : 12;
                ctx.shadowOffsetY = 4;
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(rx - wallT, ry - wallT, rw + wallT * 2, rh + wallT * 2);
                ctx.restore();
            }

            ctx.fillStyle = COLOR_WALL_SHELL;
            ctx.fillRect(rx - wallT, ry - wallT, rw + wallT * 2, rh + wallT * 2);
        }

        // Pass 2: Crisp room & hallway interiors, 1m grids, and furniture
        for (const box of roomBoxes) {
            const { entry, rx, ry, rw, rh, isHallway } = box;
            const rm = { offsetX: rx, offsetY: ry, scale, roomPxW: rw, roomPxH: rh };

            ctx.fillStyle = isHallway ? COLOR_HALLWAY_FLOOR : '#FFFFFF';
            ctx.fillRect(rx, ry, rw, rh);

            ctx.save();
            ctx.beginPath();
            ctx.rect(rx, ry, rw, rh);
            ctx.clip();

            if (100 * scale >= 12) {
                ctx.strokeStyle = isHallway ? 'rgba(90, 70, 52, 0.12)' : COLOR_GRID_MED;
                ctx.lineWidth = 1;
                ctx.beginPath();
                for (let gx = 100; gx < entry.room.width; gx += 100) {
                    const px = snapHalf(rx + gx * scale);
                    ctx.moveTo(px, ry);
                    ctx.lineTo(px, ry + rh);
                }
                for (let gy = 100; gy < entry.room.height; gy += 100) {
                    const py = snapHalf(ry + gy * scale);
                    ctx.moveTo(rx, py);
                    ctx.lineTo(rx + rw, py);
                }
                ctx.stroke();
            }

            // Subtle architectural corridor centerline indicator for hallways
            if (isHallway && rw >= 24 && rh >= 24) {
                ctx.save();
                ctx.strokeStyle = 'rgba(90, 70, 52, 0.24)';
                ctx.lineWidth = 1;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                if (rh >= rw) {
                    const cx = snapHalf(rx + rw / 2);
                    ctx.moveTo(cx, ry + 8);
                    ctx.lineTo(cx, ry + rh - 8);
                } else {
                    const cy = snapHalf(ry + rh / 2);
                    ctx.moveTo(rx + 8, cy);
                    ctx.lineTo(rx + rw - 8, cy);
                }
                ctx.stroke();
                ctx.restore();
            }

            for (const item of entry.furniture || []) {
                this._drawFurniture(ctx, item, rm, {
                    isSelected: false,
                    isHovered: false,
                    isMeasureTarget: false,
                    mode: 'select',
                    isExport
                });
            }
            ctx.restore();
        }

        // Pass 3: Partition wall seam & freeform walls
        for (const box of roomBoxes) {
            const { rx, ry, rw, rh } = box;
            ctx.save();
            ctx.strokeStyle = COLOR_WALL_SHELL;
            ctx.lineWidth = 2;
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.restore();
        }

        for (const el of houseElements) {
            if (!el || el.kind !== 'wall') continue;
            const x1 = offsetX + el.x1 * scale;
            const y1 = offsetY + el.y1 * scale;
            const x2 = offsetX + el.x2 * scale;
            const y2 = offsetY + el.y2 * scale;
            const lw = Math.max(4, Math.min(WALL_THICKNESS + 2, Math.round(scale * (el.thickness * 0.55))));
            ctx.save();
            ctx.strokeStyle = COLOR_WALL_SHELL;
            ctx.lineWidth = lw;
            ctx.lineCap = 'square';
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.restore();
        }

        // Pass 3.5: Freeform open passages carved cleanly through walls
        const defaultWallT = Math.max(4, Math.min(WALL_THICKNESS, Math.round(scale * 12)));
        for (const el of houseElements) {
            if (!el || el.kind !== 'opening') continue;
            this._drawHouseOpening(ctx, el, m, defaultWallT);
        }

        // Pass 4: Interactive borders, handles, element selections, previews & badges
        if (!isExport) {
            for (const box of roomBoxes) {
                const { rx, ry, rw, rh, wallT, isActive, isHovered } = box;
                if (isActive || isHovered) {
                    ctx.save();
                    ctx.strokeStyle = COLOR_COBALT;
                    ctx.lineWidth = isActive ? 2.2 : 1.6;
                    ctx.strokeRect(rx - wallT / 2, ry - wallT / 2, rw + wallT, rh + wallT);
                    ctx.restore();
                }
            }

            // Selected room resize handles & bottom-center rotate knob
            const selBox = roomBoxes.find(b => b.isActive);
            if (selBox) {
                const geom = this._getHouseRoomSelectionGeometry(selBox.entry, m);
                ctx.save();
                // Rotate knob tether & knob
                this._drawRotateKnob(ctx, geom.rotate);

                // 8 square resize handles
                const half = HANDLE_SIZE / 2;
                ctx.fillStyle = '#FFFFFF';
                ctx.strokeStyle = COLOR_COBALT;
                ctx.lineWidth = 1.5;
                for (const hd of geom.handles) {
                    const hx = Math.round(hd.x - half) + 0.5;
                    const hy = Math.round(hd.y - half) + 0.5;
                    ctx.fillRect(hx, hy, HANDLE_SIZE - 1, HANDLE_SIZE - 1);
                    ctx.strokeRect(hx, hy, HANDLE_SIZE - 1, HANDLE_SIZE - 1);
                }

                if (resizingRoomId === selBox.entry.id) {
                    const areaSqm = ((selBox.entry.room.width * selBox.entry.room.height) / 10000).toFixed(1);
                    const tag = `${ltrIsolate(`${selBox.entry.room.width}×${selBox.entry.room.height}`)} ס"מ (${ltrIsolate(areaSqm)} מ"ר)`;
                    this._drawBadge(ctx, geom.rx + geom.rw / 2, geom.ry + geom.rh / 2, tag, COLOR_COBALT, '#FFFFFF', '#0A355C', 10.5);
                }
                ctx.restore();
            }

            // Hovered / selected freeform wall or opening chrome
            for (const el of houseElements) {
                if (!el) continue;
                const isElSel = el.id === selectedElementId;
                const isElHov = el.id === hoveredElementId;
                if (!isElSel && !isElHov) continue;

                const x1 = offsetX + el.x1 * scale;
                const y1 = offsetY + el.y1 * scale;
                const x2 = offsetX + el.x2 * scale;
                const y2 = offsetY + el.y2 * scale;
                ctx.save();
                ctx.strokeStyle = COLOR_COBALT;
                ctx.lineWidth = isElSel ? 2.4 : 1.7;
                ctx.setLineDash(isElSel ? [5, 3] : [3, 3]);
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
                ctx.setLineDash([]);

                if (isElSel) {
                    for (const [hx, hy] of [[x1, y1], [x2, y2]]) {
                        ctx.beginPath();
                        ctx.arc(hx, hy, 5, 0, Math.PI * 2);
                        ctx.fillStyle = '#FFFFFF';
                        ctx.fill();
                        ctx.strokeStyle = COLOR_COBALT;
                        ctx.lineWidth = 1.8;
                        ctx.stroke();
                    }
                    const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
                    const label = `${el.kind === 'opening' ? 'מעבר' : 'קיר'} · ${formatCm(len)}`;
                    const { bx, by } = this._offsetBadgePerpendicular(x1, y1, x2, y2, 16, m);
                    this._drawBadge(ctx, bx, by, label, COLOR_COBALT, '#FFFFFF', '#0A355C', 10);
                }
                ctx.restore();
            }
        }

        // Room header tags drawn after walls/openings with responsive verbosity & collision-free vertical stagger
        const placedHeaders = [];
        const headerOverlaps = (box) => placedHeaders.some(p =>
            box.left < p.right && box.right > p.left && box.top < p.bottom && box.bottom > p.top
        );
        const headerFontSize = 10;
        const headerH = headerFontSize + 7;

        for (const box of roomBoxes) {
            const { entry, rx, ry, rw, wallT, isActive, isHallway } = box;
            const areaSqm = ((entry.room.width * entry.room.height) / 10000).toFixed(1);
            const showKind = isHallway && !entry.name.includes('מסדרון') && !entry.name.includes('מבואה');
            const namePart = showKind ? `${entry.name} (מסדרון)` : entry.name;

            let tagLabel;
            if (rw >= 185) {
                tagLabel = `${namePart} · ${ltrIsolate(`${entry.room.width}×${entry.room.height}`)} (${ltrIsolate(areaSqm)} מ"ר)`;
            } else if (rw >= 115) {
                tagLabel = `${namePart} · ${ltrIsolate(`${entry.room.width}×${entry.room.height}`)}`;
            } else {
                tagLabel = entry.name;
            }

            ctx.save();
            ctx.direction = 'rtl';
            ctx.font = `600 ${headerFontSize}px ${FONT_FAMILY}`;
            const bw = ctx.measureText(tagLabel).width + 13;
            ctx.restore();

            const anchorX = rx + rw / 2;
            const minCx = bw / 2 + 6;
            const maxCx = cssWidth - bw / 2 - 6;
            const cx = maxCx >= minCx ? Math.max(minCx, Math.min(maxCx, anchorX)) : anchorX;
            const baseCy = Math.max(14, ry - wallT - 15);
            let cy = baseCy;

            const makeHeaderBox = (x, y) => ({
                left: x - bw / 2 - 3,
                top: y - headerH / 2 - 2,
                right: x + bw / 2 + 3,
                bottom: y + headerH / 2 + 2
            });

            if (headerOverlaps(makeHeaderBox(cx, cy))) {
                let resolved = false;
                for (let tier = 1; tier <= 3; tier++) {
                    const upCy = baseCy - tier * 21;
                    if (upCy >= 12 && !headerOverlaps(makeHeaderBox(cx, upCy))) {
                        cy = upCy;
                        resolved = true;
                        break;
                    }
                }
                if (!resolved) {
                    for (let tier = 1; tier <= 3; tier++) {
                        const downCy = ry + headerH / 2 + 6 + (tier - 1) * 20;
                        if (downCy + headerH / 2 < cssHeight - 10 && !headerOverlaps(makeHeaderBox(cx, downCy))) {
                            cy = downCy;
                            break;
                        }
                    }
                }
            }

            placedHeaders.push(makeHeaderBox(cx, cy));

            if (cy < baseCy - 4) {
                ctx.save();
                ctx.strokeStyle = isActive ? COLOR_COBALT_BORDER : 'rgba(90, 101, 114, 0.42)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(snapHalf(anchorX), cy + headerH / 2);
                ctx.lineTo(snapHalf(anchorX), ry - wallT);
                ctx.stroke();
                ctx.restore();
            }

            this._drawBadge(
                ctx,
                cx,
                cy,
                tagLabel,
                isActive ? COLOR_COBALT : (isHallway ? COLOR_HALLWAY_FLOOR : '#FFFFFF'),
                isActive ? '#FFFFFF' : COLOR_RULER_CALLOUT,
                isActive ? '#0A355C' : (isHallway ? 'rgba(90, 70, 52, 0.42)' : '#BCC4CE'),
                headerFontSize
            );
        }

        // Live drawing previews for space / wall / opening tools
        if (!isExport && drawPreview) {
            this._drawHouseDrawPreview(ctx, drawPreview, rooms, m, defaultWallT);
        }

        // Snap ring indicator in House draw tools
        if (!isExport && snapIndicatorCm) {
            const sp = this.houseCmToPx(snapIndicatorCm.x, snapIndicatorCm.y);
            ctx.save();
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 6, 0, Math.PI * 2);
            ctx.strokeStyle = COLOR_COBALT;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(sp.x, sp.y, 2.2, 0, Math.PI * 2);
            ctx.fillStyle = COLOR_COBALT;
            ctx.fill();
            ctx.restore();
        }

        // Alignment guides while dragging/resizing/drawing in House View
        if (!isExport && guides.length > 0) {
            this._drawGuides(ctx, guides, m);
        }

        // Subtle overall dimension footer on export
        const totalArea = rooms.reduce((sum, r) => sum + (r.room.width * r.room.height) / 10000, 0).toFixed(2);
        const footerText = exportFooter ||
            `כל הבית: ${formatCount(rooms.length, 'חדר', 'חדרים')} · ${ltrIsolate(`${totalArea}`)} מ"ר כולל · ${ltrIsolate(`${bounds.width}×${bounds.height}`)} ס"מ`;

        if (isExport) {
            ctx.save();
            ctx.direction = 'rtl';
            ctx.fillStyle = COLOR_RULER_TEXT;
            ctx.font = `500 12px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(footerText, cssWidth / 2, cssHeight - 20);
            ctx.restore();
        }

        ctx.restore();
    }

    _drawHouseOpening(ctx, el, m, defaultWallT) {
        const x1 = m.offsetX + el.x1 * m.scale;
        const y1 = m.offsetY + el.y1 * m.scale;
        const x2 = m.offsetX + el.x2 * m.scale;
        const y2 = m.offsetY + el.y2 * m.scale;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len = Math.hypot(dx, dy);
        if (len < 1) return;

        const ux = dx / len;
        const uy = dy / len;
        const nx = -uy;
        const ny = ux;
        const channelW = Math.max(8, defaultWallT * 2 + 2);
        const jambHalf = channelW / 2 + 1;

        ctx.save();
        // Carve clear open floor passage over the wall seam
        ctx.strokeStyle = COLOR_HALLWAY_FLOOR;
        ctx.lineWidth = channelW;
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Crisp architectural perpendicular jamb caps
        ctx.strokeStyle = COLOR_WALL_SHELL;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x1 - nx * jambHalf, y1 - ny * jambHalf);
        ctx.lineTo(x1 + nx * jambHalf, y1 + ny * jambHalf);
        ctx.moveTo(x2 - nx * jambHalf, y2 - ny * jambHalf);
        ctx.lineTo(x2 + nx * jambHalf, y2 + ny * jambHalf);
        ctx.stroke();

        // Dashed threshold centerline
        ctx.strokeStyle = 'rgba(43, 52, 62, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
    }

    _drawHouseDrawPreview(ctx, preview, rooms, m, defaultWallT) {
        const { type, p1, p2 } = preview;
        if (!p1 || !p2) return;

        if (type === 'space') {
            const leftCm = Math.min(p1.x, p2.x);
            const topCm = Math.min(p1.y, p2.y);
            const wCm = Math.abs(p2.x - p1.x);
            const hCm = Math.abs(p2.y - p1.y);
            const valid = wCm >= 50 && hCm >= 50;
            const px = m.offsetX + leftCm * m.scale;
            const py = m.offsetY + topCm * m.scale;
            const pw = wCm * m.scale;
            const ph = hCm * m.scale;

            ctx.save();
            ctx.fillStyle = valid ? 'rgba(15, 76, 129, 0.12)' : 'rgba(184, 50, 39, 0.10)';
            ctx.strokeStyle = valid ? COLOR_COBALT : COLOR_RED;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([6, 4]);
            ctx.fillRect(px, py, pw, ph);
            ctx.strokeRect(px, py, pw, ph);
            ctx.setLineDash([]);

            const info = inferSpaceKindAndName(wCm, hCm, rooms);
            const area = ((wCm * hCm) / 10000).toFixed(1);
            const label = valid
                ? `${info.kind === 'hallway' ? 'מסדרון' : 'חדר'} · ${ltrIsolate(`${Math.round(wCm)}×${Math.round(hCm)}`)} ס"מ (${ltrIsolate(area)} מ"ר)`
                : `קטן מדי — מינימום ${ltrIsolate('50×50')} ס"מ`;
            this._drawBadge(
                ctx,
                Math.max(58, Math.min(m.cssWidth - 58, px + pw / 2)),
                Math.max(16, Math.min(m.cssHeight - 16, py + ph / 2)),
                label,
                valid ? COLOR_COBALT : COLOR_RED,
                '#FFFFFF',
                valid ? '#0A355C' : COLOR_RED_DARK,
                10
            );
            ctx.restore();
            return;
        }

        const x1 = m.offsetX + p1.x * m.scale;
        const y1 = m.offsetY + p1.y * m.scale;
        const x2 = m.offsetX + p2.x * m.scale;
        const y2 = m.offsetY + p2.y * m.scale;
        const lenCm = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const valid = lenCm >= 20;

        ctx.save();
        if (type === 'opening') {
            this._drawHouseOpening(ctx, { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }, m, defaultWallT);
            ctx.strokeStyle = valid ? COLOR_COBALT : COLOR_RED;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        } else {
            ctx.strokeStyle = valid ? COLOR_WALL_SHELL : COLOR_RED;
            ctx.lineWidth = Math.max(4, defaultWallT);
            ctx.globalAlpha = 0.72;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }

        for (const [ex, ey] of [[x1, y1], [x2, y2]]) {
            ctx.beginPath();
            ctx.arc(ex, ey, 4, 0, Math.PI * 2);
            ctx.fillStyle = '#FFFFFF';
            ctx.fill();
            ctx.strokeStyle = valid ? COLOR_COBALT : COLOR_RED;
            ctx.lineWidth = 1.6;
            ctx.stroke();
        }

        const label = valid
            ? `${type === 'opening' ? 'מעבר פתוח' : 'קיר חופשי'} · ${formatDistanceLabel(lenCm)}`
            : `מינימום ${ltrIsolate('20')} ס"מ`;
        const { bx, by } = this._offsetBadgePerpendicular(x1, y1, x2, y2, 18, m);
        this._drawBadge(ctx, bx, by, label, valid ? COLOR_COBALT : COLOR_RED, '#FFFFFF', valid ? '#0A355C' : COLOR_RED_DARK, 10);
        ctx.restore();
    }

    exportPng(state) {
        const room = state.room;
        const activeEntry = Array.isArray(state.rooms)
            ? state.rooms.find(r => r.id === state.activeRoomId)
            : null;
        const exportScale = Math.max(1, Math.min(3, 1200 / Math.max(room.width, room.height)));
        const pad = 56;
        const roomPxW = Math.round(room.width * exportScale);
        const roomPxH = Math.round(room.height * exportScale);
        const cssWidth = roomPxW + pad * 2;
        const cssHeight = roomPxH + pad * 2 + 24;
        const dpr = 2;

        const offscreen = document.createElement('canvas');
        offscreen.width = cssWidth * dpr;
        offscreen.height = cssHeight * dpr;
        const offCtx = offscreen.getContext('2d');

        const exportMetrics = {
            padding: pad,
            fitScale: exportScale,
            zoom: 1,
            scale: exportScale,
            roomPxW,
            roomPxH,
            cssWidth,
            cssHeight,
            dpr,
            offsetX: pad,
            offsetY: pad
        };

        const areaSqm = ((room.width * room.height) / 10000).toFixed(2);
        const countLabel = formatCount(state.furniture.length, 'רהיט', 'רהיטים');
        const roomLabel = activeEntry?.name ? `${activeEntry.name} · ` : '';
        const footer = `מסדר החדר · ${roomLabel}${ltrIsolate(`${room.width}×${room.height}`)} ס"מ (${ltrIsolate(areaSqm)} מ"ר) · ${countLabel}`;

        this._drawScene(offCtx, exportMetrics, state, {
            isExport: true,
            exportFooter: footer
        });

        const timestamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
        const link = document.createElement('a');
        link.download = `room-layout-${timestamp}.png`;
        link.href = offscreen.toDataURL('image/png');
        document.body.appendChild(link);
        link.click();
        link.remove();
    }

    exportHousePng(state) {
        const rooms = state.rooms || [];
        const houseElements = state.houseElements || [];
        const bounds = getHouseBounds(rooms, houseElements);
        const exportScale = Math.max(0.4, Math.min(2, 1400 / Math.max(100, bounds.width, bounds.height)));
        const pad = 72;
        const housePxW = Math.round(bounds.width * exportScale);
        const housePxH = Math.round(bounds.height * exportScale);
        const cssWidth = housePxW + pad * 2;
        const cssHeight = housePxH + pad * 2 + 28;
        const dpr = 2;

        const offscreen = document.createElement('canvas');
        offscreen.width = cssWidth * dpr;
        offscreen.height = cssHeight * dpr;
        const offCtx = offscreen.getContext('2d');

        const exportMetrics = {
            padding: pad,
            fitScale: exportScale,
            zoom: 1,
            scale: exportScale,
            bounds,
            cssWidth,
            cssHeight,
            dpr,
            offsetX: Math.round(pad - bounds.left * exportScale),
            offsetY: Math.round(pad - bounds.top * exportScale)
        };

        const totalArea = rooms.reduce((sum, r) => sum + (r.room.width * r.room.height) / 10000, 0).toFixed(2);
        const footer = `מסדר החדר · כל הבית (${formatCount(rooms.length, 'חדר', 'חדרים')}) · ${ltrIsolate(totalArea)} מ"ר · ${ltrIsolate(`${bounds.width}×${bounds.height}`)} ס"מ`;

        this._drawHouseScene(offCtx, exportMetrics, state, {
            isExport: true,
            exportFooter: footer
        });

        const timestamp = new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
        const link = document.createElement('a');
        link.download = `house-layout-${timestamp}.png`;
        link.href = offscreen.toDataURL('image/png');
        document.body.appendChild(link);
        link.click();
        link.remove();
    }
}
