import { CUTOUT_CORNERS, FURNITURE_LIMITS, ROOM_LIMITS } from './constants.js';

/**
 * Pure geometry, snapping, resizing, measurement, placement, and formatting helpers.
 * All coordinates and sizes are in centimeters (cm) in room space.
 */

export function clamp(val, min, max) {
    if (max < min) return min;
    return Math.max(min, Math.min(max, val));
}

export function round1(val) {
    const rounded = Math.round(val * 10) / 10;
    return Object.is(rounded, -0) ? 0 : rounded;
}

export function normalizeRotation(deg) {
    return ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
}

export function computePixelSnapThreshold(scale) {
    return clamp(8 / Math.max(0.2, scale), 2, 14);
}

export function getEffectiveSize(item) {
    const rot = normalizeRotation(item.rotation || 0);
    if (rot === 90 || rot === 270) {
        return { width: item.height, height: item.width };
    }
    return { width: item.width, height: item.height };
}

export function getFurnitureBounds(item) {
    const { width, height } = getEffectiveSize(item);
    const left = item.x;
    const top = item.y;
    const right = left + width;
    const bottom = top + height;
    return {
        left,
        top,
        right,
        bottom,
        width,
        height,
        cx: left + width / 2,
        cy: top + height / 2
    };
}

export function fitsInRoom(width, height, rotation, room) {
    const { width: effW, height: effH } = getEffectiveSize({ width, height, rotation });
    return effW <= room.width && effH <= room.height;
}

export function clampFurnitureToRoom(item, room) {
    const { width: effW, height: effH } = getEffectiveSize(item);
    const x = round1(clamp(item.x, 0, Math.max(0, room.width - effW)));
    const y = round1(clamp(item.y, 0, Math.max(0, room.height - effH)));
    return { x, y };
}

export function rotateFurnitureInRoom(item, room, deltaDeg = 90) {
    const newRotation = normalizeRotation((item.rotation || 0) + deltaDeg);
    if (!fitsInRoom(item.width, item.height, newRotation, room)) {
        return { ok: false, reason: 'too_large' };
    }

    const oldBounds = getFurnitureBounds(item);
    const newSize = getEffectiveSize({ width: item.width, height: item.height, rotation: newRotation });
    const rawX = oldBounds.cx - newSize.width / 2;
    const rawY = oldBounds.cy - newSize.height / 2;
    const { x, y } = clampFurnitureToRoom(
        { x: rawX, y: rawY, width: item.width, height: item.height, rotation: newRotation },
        room
    );

    return { ok: true, rotation: newRotation, x, y };
}

export function normalizeCutout(cutout, width, height, minSize = FURNITURE_LIMITS.min) {
    if (!cutout || typeof cutout !== 'object') return null;
    const corner = CUTOUT_CORNERS.includes(cutout.corner) ? cutout.corner : null;
    if (!corner) return null;
    const w = Number(width);
    const h = Number(height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < minSize * 2 || h < minSize * 2) {
        return null;
    }
    const cw = Number(cutout.width);
    const ch = Number(cutout.height);
    if (!Number.isFinite(cw) || !Number.isFinite(ch)) return null;
    return {
        corner,
        width: round1(clamp(cw, minSize, w - minSize)),
        height: round1(clamp(ch, minSize, h - minSize))
    };
}

export function getEffectiveCutout(item) {
    if (!item || !item.cutout) return null;
    const base = normalizeCutout(item.cutout, item.width, item.height);
    if (!base) return null;
    const rot = normalizeRotation(item.rotation || 0);
    const steps = (rot / 90) % 4;
    const cornerIdx = CUTOUT_CORNERS.indexOf(base.corner);
    const nextCorner = CUTOUT_CORNERS[(cornerIdx + steps) % 4];
    const swapped = rot === 90 || rot === 270;
    return {
        corner: nextCorner,
        width: swapped ? base.height : base.width,
        height: swapped ? base.width : base.height
    };
}

export function effectiveCutoutToLocal(effCutout, rotation, localWidth, localHeight) {
    if (!effCutout || typeof effCutout !== 'object') return null;
    const cornerIdx = CUTOUT_CORNERS.indexOf(effCutout.corner);
    if (cornerIdx === -1) return null;
    const rot = normalizeRotation(rotation || 0);
    const steps = (rot / 90) % 4;
    const localCorner = CUTOUT_CORNERS[(cornerIdx - steps + 4) % 4];
    const swapped = rot === 90 || rot === 270;
    return normalizeCutout({
        corner: localCorner,
        width: swapped ? effCutout.height : effCutout.width,
        height: swapped ? effCutout.width : effCutout.height
    }, localWidth, localHeight);
}

function makeRect(left, top, right, bottom) {
    const width = round1(right - left);
    const height = round1(bottom - top);
    return {
        left: round1(left),
        top: round1(top),
        right: round1(right),
        bottom: round1(bottom),
        width,
        height,
        cx: round1(left + width / 2),
        cy: round1(top + height / 2)
    };
}

export function getFurnitureRects(item) {
    const b = getFurnitureBounds(item);
    const effCutout = getEffectiveCutout(item);
    if (!effCutout) return [b];

    const { left, top, right, bottom } = b;
    const cw = effCutout.width;
    const ch = effCutout.height;

    switch (effCutout.corner) {
        case 'top-left':
            return [
                makeRect(left + cw, top, right, bottom),
                makeRect(left, top + ch, left + cw, bottom)
            ];
        case 'top-right':
            return [
                makeRect(left, top, right - cw, bottom),
                makeRect(right - cw, top + ch, right, bottom)
            ];
        case 'bottom-right':
            return [
                makeRect(left, top, right - cw, bottom),
                makeRect(right - cw, top, right, bottom - ch)
            ];
        case 'bottom-left':
            return [
                makeRect(left + cw, top, right, bottom),
                makeRect(left, top, left + cw, bottom - ch)
            ];
        default:
            return [b];
    }
}

export function getLargestFurnitureRect(item) {
    const rects = getFurnitureRects(item);
    if (rects.length === 1) return rects[0];
    return rects.reduce((best, cur) => (cur.width * cur.height > best.width * best.height ? cur : best), rects[0]);
}

export function getInnerCornerPoint(item) {
    const effCutout = getEffectiveCutout(item);
    if (!effCutout) return null;
    const b = getFurnitureBounds(item);
    switch (effCutout.corner) {
        case 'top-left':
            return { x: round1(b.left + effCutout.width), y: round1(b.top + effCutout.height), corner: effCutout.corner };
        case 'top-right':
            return { x: round1(b.right - effCutout.width), y: round1(b.top + effCutout.height), corner: effCutout.corner };
        case 'bottom-right':
            return { x: round1(b.right - effCutout.width), y: round1(b.bottom - effCutout.height), corner: effCutout.corner };
        case 'bottom-left':
            return { x: round1(b.left + effCutout.width), y: round1(b.bottom - effCutout.height), corner: effCutout.corner };
        default:
            return null;
    }
}

export function getFurniturePolygon(item) {
    const b = getFurnitureBounds(item);
    const effCutout = getEffectiveCutout(item);
    const { left, top, right, bottom } = b;
    if (!effCutout) {
        return [
            { x: left, y: top },
            { x: right, y: top },
            { x: right, y: bottom },
            { x: left, y: bottom }
        ];
    }

    const cw = effCutout.width;
    const ch = effCutout.height;
    switch (effCutout.corner) {
        case 'top-left':
            return [
                { x: round1(left + cw), y: top },
                { x: right, y: top },
                { x: right, y: bottom },
                { x: left, y: bottom },
                { x: left, y: round1(top + ch) },
                { x: round1(left + cw), y: round1(top + ch) }
            ];
        case 'top-right':
            return [
                { x: left, y: top },
                { x: round1(right - cw), y: top },
                { x: round1(right - cw), y: round1(top + ch) },
                { x: right, y: round1(top + ch) },
                { x: right, y: bottom },
                { x: left, y: bottom }
            ];
        case 'bottom-right':
            return [
                { x: left, y: top },
                { x: right, y: top },
                { x: right, y: round1(bottom - ch) },
                { x: round1(right - cw), y: round1(bottom - ch) },
                { x: round1(right - cw), y: bottom },
                { x: left, y: bottom }
            ];
        case 'bottom-left':
            return [
                { x: left, y: top },
                { x: right, y: top },
                { x: right, y: bottom },
                { x: round1(left + cw), y: bottom },
                { x: round1(left + cw), y: round1(bottom - ch) },
                { x: left, y: round1(bottom - ch) }
            ];
        default:
            return [
                { x: left, y: top },
                { x: right, y: top },
                { x: right, y: bottom },
                { x: left, y: bottom }
            ];
    }
}

export function getLShapeEdges(item) {
    const effCutout = getEffectiveCutout(item);
    if (!effCutout) return null;
    const inner = getInnerCornerPoint(item);
    if (!inner) return null;

    const b = getFurnitureBounds(item);
    const ix = inner.x;
    const iy = inner.y;
    const isLeftCut = effCutout.corner === 'top-left' || effCutout.corner === 'bottom-left';
    const isTopCut = effCutout.corner === 'top-left' || effCutout.corner === 'top-right';

    const makeEdge = (id, kind, axis, isShort, x1, y1, x2, y2, cursor) => {
        const rx1 = round1(x1);
        const ry1 = round1(y1);
        const rx2 = round1(x2);
        const ry2 = round1(y2);
        return {
            id,
            kind,
            axis,
            isShort,
            x1: rx1,
            y1: ry1,
            x2: rx2,
            y2: ry2,
            mx: round1((rx1 + rx2) / 2),
            my: round1((ry1 + ry2) / 2),
            length: round1(Math.hypot(rx2 - rx1, ry2 - ry1)),
            cursor
        };
    };

    const nX1 = isTopCut ? (isLeftCut ? ix : b.left) : b.left;
    const nX2 = isTopCut ? (isLeftCut ? b.right : ix) : b.right;

    const sX1 = !isTopCut ? (isLeftCut ? ix : b.left) : b.left;
    const sX2 = !isTopCut ? (isLeftCut ? b.right : ix) : b.right;

    const wY1 = isLeftCut ? (isTopCut ? iy : b.top) : b.top;
    const wY2 = isLeftCut ? (isTopCut ? b.bottom : iy) : b.bottom;

    const eY1 = !isLeftCut ? (isTopCut ? iy : b.top) : b.top;
    const eY2 = !isLeftCut ? (isTopCut ? b.bottom : iy) : b.bottom;

    const cutXY1 = isTopCut ? b.top : iy;
    const cutXY2 = isTopCut ? iy : b.bottom;

    const cutYX1 = isLeftCut ? b.left : ix;
    const cutYX2 = isLeftCut ? ix : b.right;

    return [
        makeEdge('n', 'outer', 'y', isTopCut, nX1, b.top, nX2, b.top, 'ns-resize'),
        makeEdge('s', 'outer', 'y', !isTopCut, sX1, b.bottom, sX2, b.bottom, 'ns-resize'),
        makeEdge('w', 'outer', 'x', isLeftCut, b.left, wY1, b.left, wY2, 'ew-resize'),
        makeEdge('e', 'outer', 'x', !isLeftCut, b.right, eY1, b.right, eY2, 'ew-resize'),
        makeEdge('cut-x', 'cutout', 'x', true, ix, cutXY1, ix, cutXY2, 'ew-resize'),
        makeEdge('cut-y', 'cutout', 'y', true, cutYX1, iy, cutYX2, iy, 'ns-resize')
    ];
}

export function computeResizedCutout(
    item,
    pointerCm,
    room,
    others = [],
    { snapEnabled = true, gridSnapCm = 5, snapThresholdCm = 7, minSize = FURNITURE_LIMITS.min, axis = 'both' } = {}
) {
    const effCutout = getEffectiveCutout(item);
    if (!effCutout) return { cutout: null, guides: [] };

    const b = getFurnitureBounds(item);
    const minX = b.left + minSize;
    const maxX = b.right - minSize;
    const minY = b.top + minSize;
    const maxY = b.bottom - minSize;

    const step = Math.max(1, Number(gridSnapCm) || 1);
    const guides = [];

    const snapCoord = (rawVal, snapAxis, lo, hi, originOffset) => {
        const clamped = clamp(rawVal, lo, hi);
        if (!snapEnabled) return { val: round1(clamped), guide: null };

        let best = null;
        const consider = (target, guide) => {
            if (target < lo || target > hi) return;
            const abs = Math.abs(rawVal - target);
            if (abs <= snapThresholdCm && (!best || abs < best.abs)) {
                best = { abs, val: target, guide };
            }
        };

        if (snapAxis === 'x') {
            consider(b.cx, { axis: 'x', posCm: round1(b.cx), startCm: b.top, endCm: b.bottom });
            if (room) {
                consider(room.width / 2, { axis: 'x', posCm: round1(room.width / 2), startCm: 0, endCm: room.height });
            }
            for (const other of others) {
                if (!other || other.id === item.id) continue;
                const ob = getFurnitureBounds(other);
                consider(ob.left, { axis: 'x', posCm: round1(ob.left), startCm: Math.min(b.top, ob.top), endCm: Math.max(b.bottom, ob.bottom) });
                consider(ob.right, { axis: 'x', posCm: round1(ob.right), startCm: Math.min(b.top, ob.top), endCm: Math.max(b.bottom, ob.bottom) });
                const oInner = other.cutout ? getInnerCornerPoint(other) : null;
                if (oInner) {
                    consider(oInner.x, { axis: 'x', posCm: round1(oInner.x), startCm: Math.min(b.top, ob.top), endCm: Math.max(b.bottom, ob.bottom) });
                }
            }
        } else {
            consider(b.cy, { axis: 'y', posCm: round1(b.cy), startCm: b.left, endCm: b.right });
            if (room) {
                consider(room.height / 2, { axis: 'y', posCm: round1(room.height / 2), startCm: 0, endCm: room.width });
            }
            for (const other of others) {
                if (!other || other.id === item.id) continue;
                const ob = getFurnitureBounds(other);
                consider(ob.top, { axis: 'y', posCm: round1(ob.top), startCm: Math.min(b.left, ob.left), endCm: Math.max(b.right, ob.right) });
                consider(ob.bottom, { axis: 'y', posCm: round1(ob.bottom), startCm: Math.min(b.left, ob.left), endCm: Math.max(b.right, ob.right) });
                const oInner = other.cutout ? getInnerCornerPoint(other) : null;
                if (oInner) {
                    consider(oInner.y, { axis: 'y', posCm: round1(oInner.y), startCm: Math.min(b.left, ob.left), endCm: Math.max(b.right, ob.right) });
                }
            }
        }

        if (best) return { val: round1(best.val), guide: best.guide };
        const snappedRel = Math.round((clamped - originOffset) / step) * step;
        return { val: round1(clamp(originOffset + snappedRel, lo, hi)), guide: null };
    };

    const isLeftCut = effCutout.corner === 'top-left' || effCutout.corner === 'bottom-left';
    const isTopCut = effCutout.corner === 'top-left' || effCutout.corner === 'top-right';

    let effW = effCutout.width;
    let effH = effCutout.height;

    if (axis === 'both' || axis === 'x') {
        const sx = snapCoord(pointerCm.x, 'x', minX, maxX, isLeftCut ? b.left : b.right);
        if (sx.guide) guides.push(sx.guide);
        effW = isLeftCut ? sx.val - b.left : b.right - sx.val;
    }

    if (axis === 'both' || axis === 'y') {
        const sy = snapCoord(pointerCm.y, 'y', minY, maxY, isTopCut ? b.top : b.bottom);
        if (sy.guide) guides.push(sy.guide);
        effH = isTopCut ? sy.val - b.top : b.bottom - sy.val;
    }

    return {
        cutout: effectiveCutoutToLocal(
            { corner: effCutout.corner, width: effW, height: effH },
            item.rotation || 0,
            item.width,
            item.height
        ),
        guides
    };
}

export function pointInFurniture(pxCm, pyCm, item) {
    const rects = getFurnitureRects(item);
    return rects.some(r => pxCm >= r.left && pxCm <= r.right && pyCm >= r.top && pyCm <= r.bottom);
}

export function findFurnitureAtPoint(furnitureList, pxCm, pyCm) {
    for (let i = furnitureList.length - 1; i >= 0; i--) {
        if (pointInFurniture(pxCm, pyCm, furnitureList[i])) {
            return furnitureList[i];
        }
    }
    return null;
}

export function computeSnappedPosition(
    rawX,
    rawY,
    item,
    others,
    room,
    { snapEnabled = true, gridSnapCm = 5, snapThresholdCm = 7, ignoreIds = null } = {}
) {
    const { width: effW, height: effH } = getEffectiveSize(item);
    const maxX = Math.max(0, room.width - effW);
    const maxY = Math.max(0, room.height - effH);

    if (!snapEnabled) {
        return {
            x: round1(clamp(rawX, 0, maxX)),
            y: round1(clamp(rawY, 0, maxY)),
            guides: []
        };
    }

    const skipSet = ignoreIds
        ? (ignoreIds instanceof Set ? ignoreIds : new Set(ignoreIds))
        : null;

    let bestX = null;
    let bestY = null;

    const considerX = (delta, targetX, guide) => {
        const abs = Math.abs(delta);
        if (abs <= snapThresholdCm && (!bestX || abs < bestX.abs)) {
            bestX = { abs, value: targetX, guide };
        }
    };

    const considerY = (delta, targetY, guide) => {
        const abs = Math.abs(delta);
        if (abs <= snapThresholdCm && (!bestY || abs < bestY.abs)) {
            bestY = { abs, value: targetY, guide };
        }
    };

    const selfLeft = rawX;
    const selfRight = rawX + effW;
    const selfCx = rawX + effW / 2;
    const selfTop = rawY;
    const selfBottom = rawY + effH;
    const selfCy = rawY + effH / 2;

    const selfInner = item.cutout ? getInnerCornerPoint({ ...item, x: rawX, y: rawY }) : null;

    // Wall & room centerline snapping
    considerX(selfLeft - 0, 0, { axis: 'x', posCm: 0, startCm: 0, endCm: room.height });
    considerX(selfRight - room.width, room.width - effW, { axis: 'x', posCm: room.width, startCm: 0, endCm: room.height });
    considerX(selfCx - room.width / 2, room.width / 2 - effW / 2, {
        axis: 'x',
        posCm: round1(room.width / 2),
        startCm: 0,
        endCm: room.height
    });

    considerY(selfTop - 0, 0, { axis: 'y', posCm: 0, startCm: 0, endCm: room.width });
    considerY(selfBottom - room.height, room.height - effH, { axis: 'y', posCm: room.height, startCm: 0, endCm: room.width });
    considerY(selfCy - room.height / 2, room.height / 2 - effH / 2, {
        axis: 'y',
        posCm: round1(room.height / 2),
        startCm: 0,
        endCm: room.width
    });

    if (selfInner) {
        const innerRelX = selfInner.x - rawX;
        const innerRelY = selfInner.y - rawY;
        considerX(selfInner.x - room.width / 2, room.width / 2 - innerRelX, {
            axis: 'x',
            posCm: round1(room.width / 2),
            startCm: 0,
            endCm: room.height
        });
        considerY(selfInner.y - room.height / 2, room.height / 2 - innerRelY, {
            axis: 'y',
            posCm: round1(room.height / 2),
            startCm: 0,
            endCm: room.width
        });
    }

    // Neighbor snapping (edges, centers, and inner cutout edges)
    for (const other of others) {
        if (!other || other.id === item.id || (skipSet && skipSet.has(other.id))) continue;
        const ob = getFurnitureBounds(other);
        const oInner = other.cutout ? getInnerCornerPoint(other) : null;

        const xAnchors = [
            { pos: ob.left, targets: [[selfLeft, ob.left], [selfRight, ob.left - effW], [selfCx, ob.left - effW / 2]] },
            { pos: ob.right, targets: [[selfLeft, ob.right], [selfRight, ob.right - effW], [selfCx, ob.right - effW / 2]] },
            { pos: ob.cx, targets: [[selfCx, ob.cx - effW / 2]] }
        ];
        if (selfInner) {
            const innerRelX = selfInner.x - rawX;
            xAnchors[0].targets.push([selfInner.x, ob.left - innerRelX]);
            xAnchors[1].targets.push([selfInner.x, ob.right - innerRelX]);
        }
        if (oInner) {
            xAnchors.push({
                pos: oInner.x,
                targets: [[selfLeft, oInner.x], [selfRight, oInner.x - effW]]
            });
        }

        for (const anchor of xAnchors) {
            for (const [selfVal, snappedX] of anchor.targets) {
                if (snappedX < -snapThresholdCm || snappedX > maxX + snapThresholdCm) continue;
                considerX(selfVal - anchor.pos, snappedX, {
                    axis: 'x',
                    posCm: round1(anchor.pos),
                    startCm: round1(Math.min(selfTop, ob.top)),
                    endCm: round1(Math.max(selfBottom, ob.bottom))
                });
            }
        }

        const yAnchors = [
            { pos: ob.top, targets: [[selfTop, ob.top], [selfBottom, ob.top - effH], [selfCy, ob.top - effH / 2]] },
            { pos: ob.bottom, targets: [[selfTop, ob.bottom], [selfBottom, ob.bottom - effH], [selfCy, ob.bottom - effH / 2]] },
            { pos: ob.cy, targets: [[selfCy, ob.cy - effH / 2]] }
        ];
        if (selfInner) {
            const innerRelY = selfInner.y - rawY;
            yAnchors[0].targets.push([selfInner.y, ob.top - innerRelY]);
            yAnchors[1].targets.push([selfInner.y, ob.bottom - innerRelY]);
        }
        if (oInner) {
            yAnchors.push({
                pos: oInner.y,
                targets: [[selfTop, oInner.y], [selfBottom, oInner.y - effH]]
            });
        }

        for (const anchor of yAnchors) {
            for (const [selfVal, snappedY] of anchor.targets) {
                if (snappedY < -snapThresholdCm || snappedY > maxY + snapThresholdCm) continue;
                considerY(selfVal - anchor.pos, snappedY, {
                    axis: 'y',
                    posCm: round1(anchor.pos),
                    startCm: round1(Math.min(selfLeft, ob.left)),
                    endCm: round1(Math.max(selfRight, ob.right))
                });
            }
        }
    }

    const step = Math.max(1, Number(gridSnapCm) || 1);
    const snappedX = bestX ? bestX.value : Math.round(rawX / step) * step;
    const snappedY = bestY ? bestY.value : Math.round(rawY / step) * step;

    const finalX = round1(clamp(snappedX, 0, maxX));
    const finalY = round1(clamp(snappedY, 0, maxY));

    const guides = [];
    if (bestX) {
        const guide = { ...bestX.guide };
        if (guide.posCm > 0 && guide.posCm < room.width && guide.posCm !== round1(room.width / 2)) {
            guide.startCm = round1(Math.min(guide.startCm, finalY));
            guide.endCm = round1(Math.max(guide.endCm, finalY + effH));
        }
        guides.push(guide);
    }
    if (bestY) {
        const guide = { ...bestY.guide };
        if (guide.posCm > 0 && guide.posCm < room.height && guide.posCm !== round1(room.height / 2)) {
            guide.startCm = round1(Math.min(guide.startCm, finalX));
            guide.endCm = round1(Math.max(guide.endCm, finalX + effW));
        }
        guides.push(guide);
    }

    return { x: finalX, y: finalY, guides };
}

/**
 * Computes resized item bounds & local width/height when dragging any of 8 handles.
 * Handles rotation (90 / 270 swap effective vs local dimensions automatically).
 */
export function computeResizedItem(
    item,
    handle,
    pointerCm,
    room,
    others = [],
    { snapEnabled = true, gridSnapCm = 5, snapThresholdCm = 7, minSize = FURNITURE_LIMITS.min } = {}
) {
    const b = getFurnitureBounds(item);
    const effCutout = getEffectiveCutout(item);
    const inner = effCutout ? getInnerCornerPoint(item) : null;
    let left = b.left;
    let top = b.top;
    let right = b.right;
    let bottom = b.bottom;

    const affectsLeft = handle.includes('w');
    const affectsRight = handle.includes('e');
    const affectsTop = handle.includes('n');
    const affectsBottom = handle.includes('s');

    const step = Math.max(1, Number(gridSnapCm) || 1);
    const guides = [];

    const snapEdge = (rawVal, axis, minVal, maxVal) => {
        const clamped = clamp(rawVal, minVal, maxVal);
        if (!snapEnabled) return { val: round1(clamped), guide: null };

        let best = null;
        const consider = (target, guide) => {
            if (target < minVal || target > maxVal) return;
            const abs = Math.abs(rawVal - target);
            if (abs <= snapThresholdCm && (!best || abs < best.abs)) {
                best = { abs, val: target, guide };
            }
        };

        if (axis === 'x') {
            consider(0, { axis: 'x', posCm: 0, startCm: 0, endCm: room.height });
            consider(room.width, { axis: 'x', posCm: room.width, startCm: 0, endCm: room.height });
            consider(room.width / 2, { axis: 'x', posCm: round1(room.width / 2), startCm: 0, endCm: room.height });
            for (const other of others) {
                if (!other || other.id === item.id) continue;
                const ob = getFurnitureBounds(other);
                consider(ob.left, { axis: 'x', posCm: round1(ob.left), startCm: Math.min(top, ob.top), endCm: Math.max(bottom, ob.bottom) });
                consider(ob.right, { axis: 'x', posCm: round1(ob.right), startCm: Math.min(top, ob.top), endCm: Math.max(bottom, ob.bottom) });
                const oInner = other.cutout ? getInnerCornerPoint(other) : null;
                if (oInner) {
                    consider(oInner.x, { axis: 'x', posCm: round1(oInner.x), startCm: Math.min(top, ob.top), endCm: Math.max(bottom, ob.bottom) });
                }
            }
        } else {
            consider(0, { axis: 'y', posCm: 0, startCm: 0, endCm: room.width });
            consider(room.height, { axis: 'y', posCm: room.height, startCm: 0, endCm: room.width });
            consider(room.height / 2, { axis: 'y', posCm: round1(room.height / 2), startCm: 0, endCm: room.width });
            for (const other of others) {
                if (!other || other.id === item.id) continue;
                const ob = getFurnitureBounds(other);
                consider(ob.top, { axis: 'y', posCm: round1(ob.top), startCm: Math.min(left, ob.left), endCm: Math.max(right, ob.right) });
                consider(ob.bottom, { axis: 'y', posCm: round1(ob.bottom), startCm: Math.min(left, ob.left), endCm: Math.max(right, ob.right) });
                const oInner = other.cutout ? getInnerCornerPoint(other) : null;
                if (oInner) {
                    consider(oInner.y, { axis: 'y', posCm: round1(oInner.y), startCm: Math.min(left, ob.left), endCm: Math.max(right, ob.right) });
                }
            }
        }

        if (best) return { val: round1(best.val), guide: best.guide };
        return { val: round1(clamp(Math.round(rawVal / step) * step, minVal, maxVal)), guide: null };
    };

    if (affectsLeft) {
        const minVal = inner ? Math.max(0, right - FURNITURE_LIMITS.max) : 0;
        const maxVal = inner ? inner.x - minSize : right - minSize;
        const res = snapEdge(pointerCm.x, 'x', minVal, maxVal);
        left = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsRight) {
        const minVal = inner ? inner.x + minSize : left + minSize;
        const maxVal = inner ? Math.min(room.width, left + FURNITURE_LIMITS.max) : room.width;
        const res = snapEdge(pointerCm.x, 'x', minVal, maxVal);
        right = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsTop) {
        const minVal = inner ? Math.max(0, bottom - FURNITURE_LIMITS.max) : 0;
        const maxVal = inner ? inner.y - minSize : bottom - minSize;
        const res = snapEdge(pointerCm.y, 'y', minVal, maxVal);
        top = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsBottom) {
        const minVal = inner ? inner.y + minSize : top + minSize;
        const maxVal = inner ? Math.min(room.height, top + FURNITURE_LIMITS.max) : room.height;
        const res = snapEdge(pointerCm.y, 'y', minVal, maxVal);
        bottom = res.val;
        if (res.guide) guides.push(res.guide);
    }

    const effW = round1(Math.max(minSize, right - left));
    const effH = round1(Math.max(minSize, bottom - top));
    const rot = normalizeRotation(item.rotation || 0);
    const swapped = rot === 90 || rot === 270;
    const localW = swapped ? effH : effW;
    const localH = swapped ? effW : effH;

    const result = {
        x: round1(clamp(left, 0, Math.max(0, room.width - effW))),
        y: round1(clamp(top, 0, Math.max(0, room.height - effH))),
        width: localW,
        height: localH,
        guides
    };

    if (effCutout && inner) {
        const isLeftCut = effCutout.corner === 'top-left' || effCutout.corner === 'bottom-left';
        const isTopCut = effCutout.corner === 'top-left' || effCutout.corner === 'top-right';
        result.cutout = effectiveCutoutToLocal(
            {
                corner: effCutout.corner,
                width: round1(isLeftCut ? (inner.x - left) : (right - inner.x)),
                height: round1(isTopCut ? (inner.y - top) : (bottom - inner.y))
            },
            rot,
            localW,
            localH
        );
    }

    return result;
}

/**
 * Snaps a free ruler endpoint to room corners, furniture corners/edges, walls, or grid,
 * with optional Shift orthogonal lock (0° / 45° / 90° relative to anchorPt).
 */
export function snapRulerPoint(
    rawPt,
    room,
    furniture = [],
    { snapEnabled = true, gridSnapCm = 5, snapThresholdCm = 7, anchorPt = null, lockOrtho = false } = {}
) {
    let x = clamp(rawPt.x, 0, room.width);
    let y = clamp(rawPt.y, 0, room.height);

    if (lockOrtho && anchorPt) {
        const dx = x - anchorPt.x;
        const dy = y - anchorPt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.1) {
            const angle = Math.atan2(dy, dx);
            const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            x = clamp(anchorPt.x + Math.cos(snappedAngle) * dist, 0, room.width);
            y = clamp(anchorPt.y + Math.sin(snappedAngle) * dist, 0, room.height);
        }
    }

    if (!snapEnabled) {
        return { x: round1(x), y: round1(y), snapped: false };
    }

    // 1. Check room corners & furniture corners first (highest priority, incl. inner L-corners)
    const corners = [
        { x: 0, y: 0 },
        { x: room.width, y: 0 },
        { x: 0, y: room.height },
        { x: room.width, y: room.height }
    ];
    for (const item of furniture) {
        for (const pt of getFurniturePolygon(item)) {
            corners.push(pt);
        }
    }

    let bestCorner = null;
    for (const c of corners) {
        const d = Math.hypot(x - c.x, y - c.y);
        if (d <= snapThresholdCm && (!bestCorner || d < bestCorner.d)) {
            bestCorner = { d, x: c.x, y: c.y };
        }
    }
    if (bestCorner) {
        return { x: round1(bestCorner.x), y: round1(bestCorner.y), snapped: true };
    }

    // 2. Snap axes independently to walls or furniture edges (incl. inner cutout edges)
    let bestX = null;
    let bestY = null;
    const considerX = (tx) => {
        const d = Math.abs(x - tx);
        if (d <= snapThresholdCm && (!bestX || d < bestX.d)) bestX = { d, v: tx };
    };
    const considerY = (ty) => {
        const d = Math.abs(y - ty);
        if (d <= snapThresholdCm && (!bestY || d < bestY.d)) bestY = { d, v: ty };
    };

    considerX(0);
    considerX(room.width);
    considerY(0);
    considerY(room.height);
    for (const item of furniture) {
        const b = getFurnitureBounds(item);
        considerX(b.left);
        considerX(b.right);
        considerY(b.top);
        considerY(b.bottom);
        const inner = item.cutout ? getInnerCornerPoint(item) : null;
        if (inner) {
            considerX(inner.x);
            considerY(inner.y);
        }
    }

    const step = Math.max(1, Number(gridSnapCm) || 1);
    const fx = bestX ? bestX.v : (lockOrtho ? x : Math.round(x / step) * step);
    const fy = bestY ? bestY.v : (lockOrtho ? y : Math.round(y / step) * step);

    return {
        x: round1(clamp(fx, 0, room.width)),
        y: round1(clamp(fy, 0, room.height)),
        snapped: Boolean(bestX || bestY)
    };
}

export function computeWallDistances(item, room) {
    const b = getFurnitureBounds(item);
    return {
        left: round1(Math.max(0, b.left)),
        right: round1(Math.max(0, room.width - b.right)),
        top: round1(Math.max(0, b.top)),
        bottom: round1(Math.max(0, room.height - b.bottom))
    };
}

export function computeWallDistanceSegments(item, room, { minDistance = 1 } = {}) {
    const effCutout = getEffectiveCutout(item);
    const segments = [];

    if (!effCutout) {
        const b = getFurnitureBounds(item);
        const d = computeWallDistances(item, room);
        segments.push(
            { side: 'left', x1: 0, y1: round1(b.cy), x2: round1(b.left), y2: round1(b.cy), distance: d.left, isInner: false },
            { side: 'right', x1: round1(b.right), y1: round1(b.cy), x2: round1(room.width), y2: round1(b.cy), distance: d.right, isInner: false },
            { side: 'top', x1: round1(b.cx), y1: 0, x2: round1(b.cx), y2: round1(b.top), distance: d.top, isInner: false },
            { side: 'bottom', x1: round1(b.cx), y1: round1(b.bottom), x2: round1(b.cx), y2: round1(room.height), distance: d.bottom, isInner: false }
        );
        return segments.filter(s => s.distance >= minDistance);
    }

    const edges = getLShapeEdges(item);
    if (!edges) return [];
    const byId = new Map(edges.map(e => [e.id, e]));
    const isLeftCut = effCutout.corner === 'top-left' || effCutout.corner === 'bottom-left';
    const isTopCut = effCutout.corner === 'top-left' || effCutout.corner === 'top-right';

    const n = byId.get('n');
    const s = byId.get('s');
    const w = byId.get('w');
    const e = byId.get('e');
    const cutX = byId.get('cut-x');
    const cutY = byId.get('cut-y');

    if (w) {
        segments.push({ side: 'left', x1: 0, y1: w.my, x2: w.mx, y2: w.my, distance: round1(Math.max(0, w.mx)), isInner: false });
    }
    if (e) {
        segments.push({ side: 'right', x1: e.mx, y1: e.my, x2: round1(room.width), y2: e.my, distance: round1(Math.max(0, room.width - e.mx)), isInner: false });
    }
    if (n) {
        segments.push({ side: 'top', x1: n.mx, y1: 0, x2: n.mx, y2: n.my, distance: round1(Math.max(0, n.my)), isInner: false });
    }
    if (s) {
        segments.push({ side: 'bottom', x1: s.mx, y1: s.my, x2: s.mx, y2: round1(room.height), distance: round1(Math.max(0, room.height - s.my)), isInner: false });
    }
    if (cutX) {
        if (isLeftCut) {
            segments.push({ side: 'left', x1: 0, y1: cutX.my, x2: cutX.mx, y2: cutX.my, distance: round1(Math.max(0, cutX.mx)), isInner: true });
        } else {
            segments.push({ side: 'right', x1: cutX.mx, y1: cutX.my, x2: round1(room.width), y2: cutX.my, distance: round1(Math.max(0, room.width - cutX.mx)), isInner: true });
        }
    }
    if (cutY) {
        if (isTopCut) {
            segments.push({ side: 'top', x1: cutY.mx, y1: 0, x2: cutY.mx, y2: cutY.my, distance: round1(Math.max(0, cutY.my)), isInner: true });
        } else {
            segments.push({ side: 'bottom', x1: cutY.mx, y1: cutY.my, x2: cutY.mx, y2: round1(room.height), distance: round1(Math.max(0, room.height - cutY.my)), isInner: true });
        }
    }

    return segments.filter(seg => seg.distance >= minDistance);
}

export function getNearestPointOnFurniture(item, pt) {
    const rects = getFurnitureRects(item);
    let best = null;
    let bestDistSq = Infinity;
    for (const r of rects) {
        const cx = clamp(pt.x, r.left, r.right);
        const cy = clamp(pt.y, r.top, r.bottom);
        const dx = pt.x - cx;
        const dy = pt.y - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
            bestDistSq = distSq;
            best = { x: round1(cx), y: round1(cy) };
        }
    }
    return best || { x: round1(pt.x), y: round1(pt.y) };
}

export function computePointDistance(p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const distance = Math.hypot(dx, dy);
    return {
        dx: round1(Math.abs(dx)),
        dy: round1(Math.abs(dy)),
        distance: round1(distance)
    };
}

function computeRectPairDistance(ba, bb) {
    const horizontalGap = Math.max(0, bb.left - ba.right, ba.left - bb.right);
    const verticalGap = Math.max(0, bb.top - ba.bottom, ba.top - bb.bottom);
    const overlapping = ba.left < bb.right && ba.right > bb.left && ba.top < bb.bottom && ba.bottom > bb.top;

    let x1, x2, y1, y2;

    if (ba.right < bb.left) {
        x1 = ba.right;
        x2 = bb.left;
    } else if (bb.right < ba.left) {
        x1 = ba.left;
        x2 = bb.right;
    } else {
        const overlapX = (Math.max(ba.left, bb.left) + Math.min(ba.right, bb.right)) / 2;
        x1 = overlapX;
        x2 = overlapX;
    }

    if (ba.bottom < bb.top) {
        y1 = ba.bottom;
        y2 = bb.top;
    } else if (bb.bottom < ba.top) {
        y1 = ba.top;
        y2 = bb.bottom;
    } else {
        const overlapY = (Math.max(ba.top, bb.top) + Math.min(ba.bottom, bb.bottom)) / 2;
        y1 = overlapY;
        y2 = overlapY;
    }

    const edgeDistance = round1(overlapping ? 0 : Math.hypot(x2 - x1, y2 - y1));
    return {
        x1: round1(x1),
        y1: round1(y1),
        x2: round1(x2),
        y2: round1(y2),
        edgeDistance,
        overlapping,
        horizontalGap: round1(horizontalGap),
        verticalGap: round1(verticalGap)
    };
}

export function computeFurnitureDistance(a, b) {
    const ba = getFurnitureBounds(a);
    const bb = getFurnitureBounds(b);
    const centerDistance = round1(Math.hypot(bb.cx - ba.cx, bb.cy - ba.cy));

    const rectsA = getFurnitureRects(a);
    const rectsB = getFurnitureRects(b);

    let best = null;
    for (const ra of rectsA) {
        for (const rb of rectsB) {
            const d = computeRectPairDistance(ra, rb);
            if (d.overlapping) {
                return { ...d, centerDistance };
            }
            if (!best || d.edgeDistance < best.edgeDistance) {
                best = d;
            }
        }
    }

    return { ...(best || computeRectPairDistance(ba, bb)), centerDistance };
}

export function computePlacementPositions(items, room, strategy = 'grid', existingFurniture = []) {
    const gap = 10;
    const margin = 10;
    const results = [];

    if (strategy === 'grid') {
        const occupied = [];
        for (const f of existingFurniture) {
            for (const r of getFurnitureRects(f)) {
                occupied.push(r);
            }
        }
        const rectsOverlap = (x, y, w, h) => {
            const pad = 4;
            return occupied.some(b =>
                x < b.right + pad &&
                x + w > b.left - pad &&
                y < b.bottom + pad &&
                y + h > b.top - pad
            );
        };

        const findOpenSpot = (effW, effH) => {
            const maxX = Math.max(margin, room.width - effW - margin);
            const maxY = Math.max(margin, room.height - effH - margin);
            const step = 10;
            for (let y = margin; y <= maxY; y += step) {
                for (let x = margin; x <= maxX; x += step) {
                    if (!rectsOverlap(x, y, effW, effH)) {
                        return { x, y };
                    }
                }
            }
            return null;
        };

        let cursorX = margin;
        let cursorY = margin;
        let rowHeight = 0;

        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const { width: effW, height: effH } = getEffectiveSize(item);

            if (item.hasExplicitPos && Number.isFinite(item.x) && Number.isFinite(item.y)) {
                const pos = clampFurnitureToRoom(item, room);
                results.push(pos);
                for (const r of getFurnitureRects({ ...item, ...pos })) {
                    occupied.push(r);
                }
                continue;
            }

            let chosen = null;
            if (existingFurniture.length > 0) {
                chosen = findOpenSpot(effW, effH);
            }

            if (!chosen) {
                if (cursorX > margin && cursorX + effW > room.width - margin) {
                    cursorX = margin;
                    cursorY += rowHeight + gap;
                    rowHeight = 0;
                }

                if (cursorY + effH > room.height - margin) {
                    const wrapOffset = (i % 5) * 12;
                    cursorX = margin + wrapOffset;
                    cursorY = margin + wrapOffset;
                    rowHeight = 0;
                }

                chosen = { x: cursorX, y: cursorY };
                cursorX += effW + gap;
                rowHeight = Math.max(rowHeight, effH);
            }

            const pos = clampFurnitureToRoom(
                { x: chosen.x, y: chosen.y, width: item.width, height: item.height, rotation: item.rotation || 0 },
                room
            );
            results.push(pos);
            for (const r of getFurnitureRects({ ...item, ...pos })) {
                occupied.push(r);
            }
        }
        return results;
    }

    if (strategy === 'cascade') {
        const baseOffset = (existingFurniture.length % 4) * 10;
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.hasExplicitPos && Number.isFinite(item.x) && Number.isFinite(item.y)) {
                results.push(clampFurnitureToRoom(item, room));
                continue;
            }
            const rawX = 15 + baseOffset + i * 15;
            const rawY = 15 + baseOffset + i * 15;
            const { width: effW, height: effH } = getEffectiveSize(item);
            const maxX = Math.max(0, room.width - effW);
            const maxY = Math.max(0, room.height - effH);
            const wrappedX = maxX > 0 ? rawX % Math.max(1, maxX) : 0;
            const wrappedY = maxY > 0 ? rawY % Math.max(1, maxY) : 0;
            results.push(clampFurnitureToRoom(
                { x: rawX <= maxX ? rawX : wrappedX, y: rawY <= maxY ? rawY : wrappedY, width: item.width, height: item.height, rotation: item.rotation || 0 },
                room
            ));
        }
        return results;
    }

    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.hasExplicitPos && Number.isFinite(item.x) && Number.isFinite(item.y)) {
            results.push(clampFurnitureToRoom(item, room));
            continue;
        }
        const { width: effW, height: effH } = getEffectiveSize(item);
        const cx = (room.width - effW) / 2;
        const cy = (room.height - effH) / 2;
        results.push(clampFurnitureToRoom(
            { x: cx, y: cy, width: item.width, height: item.height, rotation: item.rotation || 0 },
            room
        ));
    }
    return results;
}

export function getContrastTextColor(hexColor) {
    if (typeof hexColor !== 'string') return '#11161C';
    let hex = hexColor.trim().replace('#', '');
    if (hex.length === 3) {
        hex = hex.split('').map(c => c + c).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        return '#11161C';
    }

    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;

    const toLinear = c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

    return luminance > 0.42 ? '#11161C' : '#FFFFFF';
}

export function formatCm(cm) {
    const val = round1(cm);
    const numStr = Number.isInteger(val) ? String(val) : val.toFixed(1);
    return `${numStr} ס"מ`;
}

export function formatDistanceLabel(cm) {
    const val = round1(cm);
    if (val >= 100) {
        const meters = (val / 100).toFixed(2).replace(/\.?0+$/, '');
        return `${formatCm(val)} (${meters} מ')`;
    }
    return formatCm(val);
}

export function formatCount(n, singular, plural) {
    if (n === 1) return `${singular} אחד`;
    return `${n} ${plural}`;
}

export function ltrIsolate(str) {
    return `\u2066${str}\u2069`;
}

// --- Group / Multi-Item Geometry ---

export function getMultiBounds(items) {
    if (!Array.isArray(items) || items.length === 0) return null;
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const item of items) {
        const b = getFurnitureBounds(item);
        if (b.left < left) left = b.left;
        if (b.top < top) top = b.top;
        if (b.right > right) right = b.right;
        if (b.bottom > bottom) bottom = b.bottom;
    }
    return makeRect(left, top, right, bottom);
}

export function clampGroupDelta(items, dx, dy, room) {
    const b = getMultiBounds(items);
    if (!b) return { dx: 0, dy: 0 };
    const minDx = -b.left;
    const maxDx = Math.max(minDx, room.width - b.right);
    const minDy = -b.top;
    const maxDy = Math.max(minDy, room.height - b.bottom);
    return {
        dx: round1(clamp(dx, minDx, maxDx)),
        dy: round1(clamp(dy, minDy, maxDy))
    };
}

export function computeGroupSnappedDelta(
    items,
    rawDx,
    rawDy,
    allFurniture,
    room,
    { snapEnabled = true, gridSnapCm = 5, snapThresholdCm = 7 } = {}
) {
    const b = getMultiBounds(items);
    if (!b) return { dx: 0, dy: 0, guides: [] };

    const ignoreIds = new Set(items.map(it => it.id));
    const virtualItem = {
        id: '__group__',
        width: b.width,
        height: b.height,
        rotation: 0,
        x: b.left,
        y: b.top
    };
    const snapped = computeSnappedPosition(
        b.left + rawDx,
        b.top + rawDy,
        virtualItem,
        allFurniture,
        room,
        { snapEnabled, gridSnapCm, snapThresholdCm, ignoreIds }
    );
    const clamped = clampGroupDelta(items, snapped.x - b.left, snapped.y - b.top, room);
    return {
        dx: clamped.dx,
        dy: clamped.dy,
        guides: snapped.guides
    };
}

export function rotateGroupInRoom(items, room, deltaDeg = 90) {
    if (!Array.isArray(items) || items.length === 0) return { ok: false, reason: 'empty' };
    const gb = getMultiBounds(items);
    const steps = (normalizeRotation(deltaDeg) / 90) % 4;
    if (steps === 0) {
        return {
            ok: true,
            updates: items.map(it => ({ id: it.id, x: it.x, y: it.y, rotation: normalizeRotation(it.rotation || 0) }))
        };
    }

    const rotated = items.map((item) => {
        const ob = getFurnitureBounds(item);
        let vx = ob.cx - gb.cx;
        let vy = ob.cy - gb.cy;
        for (let s = 0; s < steps; s++) {
            const nextVx = -vy;
            const nextVy = vx;
            vx = nextVx;
            vy = nextVy;
        }
        const ncx = gb.cx + vx;
        const ncy = gb.cy + vy;
        const rotation = normalizeRotation((item.rotation || 0) + steps * 90);
        const eff = getEffectiveSize({ width: item.width, height: item.height, rotation });
        return {
            id: item.id,
            x: ncx - eff.width / 2,
            y: ncy - eff.height / 2,
            effW: eff.width,
            effH: eff.height,
            rotation
        };
    });

    let minL = Infinity;
    let minT = Infinity;
    let maxR = -Infinity;
    let maxB = -Infinity;
    for (const r of rotated) {
        if (r.x < minL) minL = r.x;
        if (r.y < minT) minT = r.y;
        if (r.x + r.effW > maxR) maxR = r.x + r.effW;
        if (r.y + r.effH > maxB) maxB = r.y + r.effH;
    }

    if (maxR - minL > room.width + 0.01 || maxB - minT > room.height + 0.01) {
        return { ok: false, reason: 'too_large' };
    }

    let shiftX = 0;
    let shiftY = 0;
    if (minL < 0) shiftX = -minL;
    else if (maxR > room.width) shiftX = room.width - maxR;
    if (minT < 0) shiftY = -minT;
    else if (maxB > room.height) shiftY = room.height - maxB;

    return {
        ok: true,
        updates: rotated.map(r => ({
            id: r.id,
            x: round1(clamp(r.x + shiftX, 0, Math.max(0, room.width - r.effW))),
            y: round1(clamp(r.y + shiftY, 0, Math.max(0, room.height - r.effH))),
            rotation: r.rotation
        }))
    };
}

export function itemIntersectsRect(item, rect) {
    const rects = getFurnitureRects(item);
    return rects.some(r =>
        r.left < rect.right &&
        r.right > rect.left &&
        r.top < rect.bottom &&
        r.bottom > rect.top
    );
}

// --- Whole-House Geometry ---

export function getHouseBounds(rooms, houseElements = []) {
    const hasRooms = Array.isArray(rooms) && rooms.length > 0;
    const hasElements = Array.isArray(houseElements) && houseElements.length > 0;
    if (!hasRooms && !hasElements) {
        return makeRect(0, 0, 400, 300);
    }
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    if (hasRooms) {
        for (const entry of rooms) {
            const rx = Number(entry.houseX) || 0;
            const ry = Number(entry.houseY) || 0;
            const rw = Number(entry.room?.width) || 0;
            const rh = Number(entry.room?.height) || 0;
            if (rx < left) left = rx;
            if (ry < top) top = ry;
            if (rx + rw > right) right = rx + rw;
            if (ry + rh > bottom) bottom = ry + rh;
        }
    }
    if (hasElements) {
        for (const el of houseElements) {
            if (!el) continue;
            const pad = Math.max(10, (Number(el.thickness) || 15) / 2);
            const x1 = Number(el.x1) || 0;
            const y1 = Number(el.y1) || 0;
            const x2 = Number(el.x2) || 0;
            const y2 = Number(el.y2) || 0;
            left = Math.min(left, Math.min(x1, x2) - pad);
            top = Math.min(top, Math.min(y1, y2) - pad);
            right = Math.max(right, Math.max(x1, x2) + pad);
            bottom = Math.max(bottom, Math.max(y1, y2) + pad);
        }
    }
    return makeRect(left, top, right, bottom);
}

export function computeSnappedRoomPosition(
    rawX,
    rawY,
    movingRoom,
    otherRooms,
    { snapEnabled = true, gridSnapCm = 10, snapThresholdCm = 20 } = {}
) {
    const rw = Number(movingRoom.room?.width) || 0;
    const rh = Number(movingRoom.room?.height) || 0;
    if (!snapEnabled) {
        return { x: round1(rawX), y: round1(rawY), guides: [] };
    }

    let bestX = null;
    let bestY = null;

    const considerX = (delta, targetX, guide) => {
        const abs = Math.abs(delta);
        if (abs <= snapThresholdCm && (!bestX || abs < bestX.abs)) {
            bestX = { abs, value: targetX, guide };
        }
    };
    const considerY = (delta, targetY, guide) => {
        const abs = Math.abs(delta);
        if (abs <= snapThresholdCm && (!bestY || abs < bestY.abs)) {
            bestY = { abs, value: targetY, guide };
        }
    };

    const selfLeft = rawX;
    const selfRight = rawX + rw;
    const selfTop = rawY;
    const selfBottom = rawY + rh;

    for (const other of otherRooms || []) {
        if (!other || other.id === movingRoom.id) continue;
        const ox = Number(other.houseX) || 0;
        const oy = Number(other.houseY) || 0;
        const ow = Number(other.room?.width) || 0;
        const oh = Number(other.room?.height) || 0;
        const oLeft = ox;
        const oRight = ox + ow;
        const oTop = oy;
        const oBottom = oy + oh;

        const minSpanY = Math.min(selfTop, oTop);
        const maxSpanY = Math.max(selfBottom, oBottom);
        considerX(selfLeft - oRight, oRight, { axis: 'x', posCm: round1(oRight), startCm: round1(minSpanY), endCm: round1(maxSpanY) });
        considerX(selfRight - oLeft, oLeft - rw, { axis: 'x', posCm: round1(oLeft), startCm: round1(minSpanY), endCm: round1(maxSpanY) });
        considerX(selfLeft - oLeft, oLeft, { axis: 'x', posCm: round1(oLeft), startCm: round1(minSpanY), endCm: round1(maxSpanY) });
        considerX(selfRight - oRight, oRight - rw, { axis: 'x', posCm: round1(oRight), startCm: round1(minSpanY), endCm: round1(maxSpanY) });

        const minSpanX = Math.min(selfLeft, oLeft);
        const maxSpanX = Math.max(selfRight, oRight);
        considerY(selfTop - oBottom, oBottom, { axis: 'y', posCm: round1(oBottom), startCm: round1(minSpanX), endCm: round1(maxSpanX) });
        considerY(selfBottom - oTop, oTop - rh, { axis: 'y', posCm: round1(oTop), startCm: round1(minSpanX), endCm: round1(maxSpanX) });
        considerY(selfTop - oTop, oTop, { axis: 'y', posCm: round1(oTop), startCm: round1(minSpanX), endCm: round1(maxSpanX) });
        considerY(selfBottom - oBottom, oBottom - rh, { axis: 'y', posCm: round1(oBottom), startCm: round1(minSpanX), endCm: round1(maxSpanX) });
    }

    const step = Math.max(1, Number(gridSnapCm) || 10);
    const finalX = round1(bestX ? bestX.value : Math.round(rawX / step) * step);
    const finalY = round1(bestY ? bestY.value : Math.round(rawY / step) * step);

    const guides = [];
    if (bestX) {
        guides.push({
            ...bestX.guide,
            startCm: round1(Math.min(bestX.guide.startCm, finalY)),
            endCm: round1(Math.max(bestX.guide.endCm, finalY + rh))
        });
    }
    if (bestY) {
        guides.push({
            ...bestY.guide,
            startCm: round1(Math.min(bestY.guide.startCm, finalX)),
            endCm: round1(Math.max(bestY.guide.endCm, finalX + rw))
        });
    }
    return { x: finalX, y: finalY, guides };
}

export function findNextRoomPosition(newSize, existingRooms) {
    void newSize;
    if (!Array.isArray(existingRooms) || existingRooms.length === 0) {
        return { x: 0, y: 0 };
    }
    let rightmost = existingRooms[0];
    let maxRight = (Number(rightmost.houseX) || 0) + (Number(rightmost.room?.width) || 0);
    for (const r of existingRooms) {
        const right = (Number(r.houseX) || 0) + (Number(r.room?.width) || 0);
        if (right > maxRight) {
            maxRight = right;
            rightmost = r;
        }
    }
    return {
        x: round1(maxRight),
        y: round1(Number(rightmost.houseY) || 0)
    };
}

export function pointToSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq <= 1e-6) {
        return Math.hypot(px - x1, py - y1);
    }
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function inferSpaceKindAndName(width, height, existingRooms = []) {
    const minSide = Math.min(width, height);
    const maxSide = Math.max(width, height);
    const isHallway = minSide <= 150 && (maxSide / Math.max(1, minSide)) >= 2.0;
    const names = new Set((existingRooms || []).map(r => r?.name));
    if (isHallway) {
        if (!names.has('מסדרון')) return { kind: 'hallway', name: 'מסדרון' };
        let idx = 2;
        while (names.has(`מסדרון ${idx}`)) idx += 1;
        return { kind: 'hallway', name: `מסדרון ${idx}` };
    }
    let idx = (existingRooms || []).length + 1;
    while (names.has(`חדר ${idx}`)) idx += 1;
    return { kind: 'room', name: `חדר ${idx}` };
}

export function snapHousePoint(
    rawPt,
    rooms = [],
    houseElements = [],
    {
        snapEnabled = true,
        gridSnapCm = 10,
        snapThresholdCm = 20,
        anchorPt = null,
        lockOrtho = false,
        autoOrtho = false,
        ignoreElementId = null
    } = {}
) {
    let x = Number(rawPt?.x) || 0;
    let y = Number(rawPt?.y) || 0;

    if (lockOrtho && anchorPt) {
        const dx = x - anchorPt.x;
        const dy = y - anchorPt.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.1) {
            const angle = Math.atan2(dy, dx);
            const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
            x = anchorPt.x + Math.cos(snappedAngle) * dist;
            y = anchorPt.y + Math.sin(snappedAngle) * dist;
        }
    }

    if (!snapEnabled) {
        return { x: round1(x), y: round1(y), snapped: false, guides: [] };
    }

    // Priority 1: Room outer corners, wall midpoints, and existing element endpoints
    const points = [];
    for (const entry of rooms || []) {
        if (!entry) continue;
        const rx = Number(entry.houseX) || 0;
        const ry = Number(entry.houseY) || 0;
        const rw = Number(entry.room?.width) || 0;
        const rh = Number(entry.room?.height) || 0;
        points.push(
            { x: rx, y: ry },
            { x: rx + rw, y: ry },
            { x: rx + rw, y: ry + rh },
            { x: rx, y: ry + rh },
            { x: rx + rw / 2, y: ry },
            { x: rx + rw / 2, y: ry + rh },
            { x: rx, y: ry + rh / 2 },
            { x: rx + rw, y: ry + rh / 2 }
        );
    }
    for (const el of houseElements || []) {
        if (!el || el.id === ignoreElementId) continue;
        points.push(
            { x: Number(el.x1) || 0, y: Number(el.y1) || 0 },
            { x: Number(el.x2) || 0, y: Number(el.y2) || 0 }
        );
    }

    let bestPt = null;
    for (const pt of points) {
        const d = Math.hypot(x - pt.x, y - pt.y);
        if (d <= snapThresholdCm && (!bestPt || d < bestPt.d)) {
            bestPt = { d, x: pt.x, y: pt.y };
        }
    }
    if (bestPt) {
        return { x: round1(bestPt.x), y: round1(bestPt.y), snapped: true, guides: [] };
    }

    // Priority 2: Independent X/Y snapping to room edges, straight elements, and optional autoOrtho
    let bestX = null;
    let bestY = null;
    const considerX = (target, guide, tol = snapThresholdCm) => {
        const d = Math.abs(x - target);
        if (d <= tol && (!bestX || d < bestX.d)) bestX = { d, val: target, guide };
    };
    const considerY = (target, guide, tol = snapThresholdCm) => {
        const d = Math.abs(y - target);
        if (d <= tol && (!bestY || d < bestY.d)) bestY = { d, val: target, guide };
    };

    if (autoOrtho && anchorPt && !lockOrtho) {
        const orthoTol = snapThresholdCm * 0.65;
        considerX(anchorPt.x, { axis: 'x', posCm: round1(anchorPt.x), startCm: Math.min(anchorPt.y, y), endCm: Math.max(anchorPt.y, y) }, orthoTol);
        considerY(anchorPt.y, { axis: 'y', posCm: round1(anchorPt.y), startCm: Math.min(anchorPt.x, x), endCm: Math.max(anchorPt.x, x) }, orthoTol);
    }

    for (const entry of rooms || []) {
        if (!entry) continue;
        const rx = Number(entry.houseX) || 0;
        const ry = Number(entry.houseY) || 0;
        const rw = Number(entry.room?.width) || 0;
        const rh = Number(entry.room?.height) || 0;
        considerX(rx, { axis: 'x', posCm: round1(rx), startCm: Math.min(ry, y), endCm: Math.max(ry + rh, y) });
        considerX(rx + rw, { axis: 'x', posCm: round1(rx + rw), startCm: Math.min(ry, y), endCm: Math.max(ry + rh, y) });
        considerY(ry, { axis: 'y', posCm: round1(ry), startCm: Math.min(rx, x), endCm: Math.max(rx + rw, x) });
        considerY(ry + rh, { axis: 'y', posCm: round1(ry + rh), startCm: Math.min(rx, x), endCm: Math.max(rx + rw, x) });
    }

    for (const el of houseElements || []) {
        if (!el || el.id === ignoreElementId) continue;
        const x1 = Number(el.x1) || 0;
        const y1 = Number(el.y1) || 0;
        const x2 = Number(el.x2) || 0;
        const y2 = Number(el.y2) || 0;
        if (Math.abs(x1 - x2) <= 0.5) {
            considerX(x1, { axis: 'x', posCm: round1(x1), startCm: Math.min(y1, y2, y), endCm: Math.max(y1, y2, y) });
        }
        if (Math.abs(y1 - y2) <= 0.5) {
            considerY(y1, { axis: 'y', posCm: round1(y1), startCm: Math.min(x1, x2, x), endCm: Math.max(x1, x2, x) });
        }
    }

    const step = Math.max(1, Number(gridSnapCm) || 10);
    const fx = bestX ? bestX.val : (lockOrtho ? x : Math.round(x / step) * step);
    const fy = bestY ? bestY.val : (lockOrtho ? y : Math.round(y / step) * step);

    const guides = [];
    if (bestX) guides.push({ ...bestX.guide, startCm: round1(Math.min(bestX.guide.startCm, fy)), endCm: round1(Math.max(bestX.guide.endCm, fy)) });
    if (bestY) guides.push({ ...bestY.guide, startCm: round1(Math.min(bestY.guide.startCm, fx)), endCm: round1(Math.max(bestY.guide.endCm, fx)) });

    return {
        x: round1(fx),
        y: round1(fy),
        snapped: Boolean(bestX || bestY),
        guides
    };
}

export function computeResizedHouseRoom(
    entry,
    handle,
    pointerCm,
    otherRooms = [],
    { snapEnabled = true, gridSnapCm = 10, snapThresholdCm = 20 } = {}
) {
    const oldLeft = Number(entry.houseX) || 0;
    const oldTop = Number(entry.houseY) || 0;
    const oldW = Number(entry.room?.width) || ROOM_LIMITS.min;
    const oldH = Number(entry.room?.height) || ROOM_LIMITS.min;
    const oldRight = oldLeft + oldW;
    const oldBottom = oldTop + oldH;

    let left = oldLeft;
    let top = oldTop;
    let right = oldRight;
    let bottom = oldBottom;

    const furniture = Array.isArray(entry.furniture) ? entry.furniture : [];
    let minFX = Infinity;
    let maxFX = -Infinity;
    let minFY = Infinity;
    let maxFY = -Infinity;
    for (const item of furniture) {
        const fb = getFurnitureBounds(item);
        if (fb.left < minFX) minFX = fb.left;
        if (fb.right > maxFX) maxFX = fb.right;
        if (fb.top < minFY) minFY = fb.top;
        if (fb.bottom > maxFY) maxFY = fb.bottom;
    }
    const hasFurniture = furniture.length > 0;

    const affectsLeft = handle.includes('w');
    const affectsRight = handle.includes('e');
    const affectsTop = handle.includes('n');
    const affectsBottom = handle.includes('s');

    const step = Math.max(1, Number(gridSnapCm) || 10);
    const guides = [];

    const snapEdge = (rawVal, axis, minVal, maxVal) => {
        const clamped = clamp(rawVal, minVal, maxVal);
        if (!snapEnabled) return { val: round1(clamped), guide: null };

        let best = null;
        const consider = (target, guide) => {
            if (target < minVal || target > maxVal) return;
            const abs = Math.abs(rawVal - target);
            if (abs <= snapThresholdCm && (!best || abs < best.abs)) {
                best = { abs, val: target, guide };
            }
        };

        for (const other of otherRooms || []) {
            if (!other || other.id === entry.id) continue;
            const ox = Number(other.houseX) || 0;
            const oy = Number(other.houseY) || 0;
            const ow = Number(other.room?.width) || 0;
            const oh = Number(other.room?.height) || 0;
            if (axis === 'x') {
                const spanStart = Math.min(top, oy);
                const spanEnd = Math.max(bottom, oy + oh);
                consider(ox, { axis: 'x', posCm: round1(ox), startCm: round1(spanStart), endCm: round1(spanEnd) });
                consider(ox + ow, { axis: 'x', posCm: round1(ox + ow), startCm: round1(spanStart), endCm: round1(spanEnd) });
            } else {
                const spanStart = Math.min(left, ox);
                const spanEnd = Math.max(right, ox + ow);
                consider(oy, { axis: 'y', posCm: round1(oy), startCm: round1(spanStart), endCm: round1(spanEnd) });
                consider(oy + oh, { axis: 'y', posCm: round1(oy + oh), startCm: round1(spanStart), endCm: round1(spanEnd) });
            }
        }

        if (best) return { val: round1(best.val), guide: best.guide };
        return { val: round1(clamp(Math.round(rawVal / step) * step, minVal, maxVal)), guide: null };
    };

    if (affectsLeft) {
        const minVal = oldRight - ROOM_LIMITS.max;
        const maxVal = hasFurniture
            ? Math.min(oldRight - ROOM_LIMITS.min, oldLeft + minFX)
            : oldRight - ROOM_LIMITS.min;
        const res = snapEdge(pointerCm.x, 'x', minVal, maxVal);
        left = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsRight) {
        const minVal = hasFurniture
            ? Math.max(oldLeft + ROOM_LIMITS.min, oldLeft + maxFX)
            : oldLeft + ROOM_LIMITS.min;
        const maxVal = oldLeft + ROOM_LIMITS.max;
        const res = snapEdge(pointerCm.x, 'x', minVal, maxVal);
        right = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsTop) {
        const minVal = oldBottom - ROOM_LIMITS.max;
        const maxVal = hasFurniture
            ? Math.min(oldBottom - ROOM_LIMITS.min, oldTop + minFY)
            : oldBottom - ROOM_LIMITS.min;
        const res = snapEdge(pointerCm.y, 'y', minVal, maxVal);
        top = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsBottom) {
        const minVal = hasFurniture
            ? Math.max(oldTop + ROOM_LIMITS.min, oldTop + maxFY)
            : oldTop + ROOM_LIMITS.min;
        const maxVal = oldTop + ROOM_LIMITS.max;
        const res = snapEdge(pointerCm.y, 'y', minVal, maxVal);
        bottom = res.val;
        if (res.guide) guides.push(res.guide);
    }

    return {
        houseX: round1(left),
        houseY: round1(top),
        width: round1(Math.max(ROOM_LIMITS.min, right - left)),
        height: round1(Math.max(ROOM_LIMITS.min, bottom - top)),
        furnitureShiftX: round1(oldLeft - left),
        furnitureShiftY: round1(oldTop - top),
        guides
    };
}
