import { FURNITURE_LIMITS } from './constants.js';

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

export function pointInFurniture(pxCm, pyCm, item) {
    const b = getFurnitureBounds(item);
    return pxCm >= b.left && pxCm <= b.right && pyCm >= b.top && pyCm <= b.bottom;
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
    { snapEnabled = true, gridSnapCm = 5, snapThresholdCm = 7 } = {}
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

    // Neighbor snapping (edges and centers)
    for (const other of others) {
        if (!other || other.id === item.id) continue;
        const ob = getFurnitureBounds(other);

        const xAnchors = [
            { pos: ob.left, targets: [[selfLeft, ob.left], [selfRight, ob.left - effW], [selfCx, ob.left - effW / 2]] },
            { pos: ob.right, targets: [[selfLeft, ob.right], [selfRight, ob.right - effW], [selfCx, ob.right - effW / 2]] },
            { pos: ob.cx, targets: [[selfCx, ob.cx - effW / 2]] }
        ];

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
            }
        }

        if (best) return { val: round1(best.val), guide: best.guide };
        return { val: round1(clamp(Math.round(rawVal / step) * step, minVal, maxVal)), guide: null };
    };

    if (affectsLeft) {
        const res = snapEdge(pointerCm.x, 'x', 0, right - minSize);
        left = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsRight) {
        const res = snapEdge(pointerCm.x, 'x', left + minSize, room.width);
        right = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsTop) {
        const res = snapEdge(pointerCm.y, 'y', 0, bottom - minSize);
        top = res.val;
        if (res.guide) guides.push(res.guide);
    }
    if (affectsBottom) {
        const res = snapEdge(pointerCm.y, 'y', top + minSize, room.height);
        bottom = res.val;
        if (res.guide) guides.push(res.guide);
    }

    const effW = round1(Math.max(minSize, right - left));
    const effH = round1(Math.max(minSize, bottom - top));
    const rot = normalizeRotation(item.rotation || 0);
    const swapped = rot === 90 || rot === 270;

    return {
        x: round1(clamp(left, 0, Math.max(0, room.width - effW))),
        y: round1(clamp(top, 0, Math.max(0, room.height - effH))),
        width: swapped ? effH : effW,
        height: swapped ? effW : effH,
        guides
    };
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

    // 1. Check room corners & furniture corners first (highest priority)
    const corners = [
        { x: 0, y: 0 },
        { x: room.width, y: 0 },
        { x: 0, y: room.height },
        { x: room.width, y: room.height }
    ];
    for (const item of furniture) {
        const b = getFurnitureBounds(item);
        corners.push(
            { x: b.left, y: b.top },
            { x: b.right, y: b.top },
            { x: b.left, y: b.bottom },
            { x: b.right, y: b.bottom }
        );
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

    // 2. Snap axes independently to walls or furniture edges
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

export function computeFurnitureDistance(a, b) {
    const ba = getFurnitureBounds(a);
    const bb = getFurnitureBounds(b);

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
    const centerDistance = round1(Math.hypot(bb.cx - ba.cx, bb.cy - ba.cy));

    return {
        x1: round1(x1),
        y1: round1(y1),
        x2: round1(x2),
        y2: round1(y2),
        edgeDistance,
        overlapping,
        horizontalGap: round1(horizontalGap),
        verticalGap: round1(verticalGap),
        centerDistance
    };
}

export function computePlacementPositions(items, room, strategy = 'grid', existingFurniture = []) {
    const gap = 10;
    const margin = 10;
    const results = [];

    if (strategy === 'grid') {
        const occupied = existingFurniture.map(f => getFurnitureBounds(f));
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
                occupied.push(getFurnitureBounds({ ...item, ...pos }));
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
            occupied.push(getFurnitureBounds({ ...item, ...pos }));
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
