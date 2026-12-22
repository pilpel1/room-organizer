/**
 * Pure geometry, snapping, measurement, placement, and formatting helpers.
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
    const normalized = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
    return normalized;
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

    // Wall snapping
    considerX(rawX - 0, 0, {
        axis: 'x',
        posCm: 0,
        startCm: 0,
        endCm: room.height
    });
    considerX((rawX + effW) - room.width, room.width - effW, {
        axis: 'x',
        posCm: room.width,
        startCm: 0,
        endCm: room.height
    });
    considerY(rawY - 0, 0, {
        axis: 'y',
        posCm: 0,
        startCm: 0,
        endCm: room.width
    });
    considerY((rawY + effH) - room.height, room.height - effH, {
        axis: 'y',
        posCm: room.height,
        startCm: 0,
        endCm: room.width
    });

    // Neighbor snapping (edges and centers)
    const selfLeft = rawX;
    const selfRight = rawX + effW;
    const selfCx = rawX + effW / 2;
    const selfTop = rawY;
    const selfBottom = rawY + effH;
    const selfCy = rawY + effH / 2;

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
        // Recompute Y span with finalY so guide neatly connects both items
        const guide = { ...bestX.guide };
        if (guide.posCm > 0 && guide.posCm < room.width) {
            guide.startCm = round1(Math.min(guide.startCm, finalY));
            guide.endCm = round1(Math.max(guide.endCm, finalY + effH));
        }
        guides.push(guide);
    }
    if (bestY) {
        const guide = { ...bestY.guide };
        if (guide.posCm > 0 && guide.posCm < room.height) {
            guide.startCm = round1(Math.min(guide.startCm, finalX));
            guide.endCm = round1(Math.max(guide.endCm, finalX + effW));
        }
        guides.push(guide);
    }

    return { x: finalX, y: finalY, guides };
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

    // Closest points between axis-aligned bounding boxes
    let x1, x2, y1, y2;

    if (ba.right < bb.left) {
        x1 = ba.right;
        x2 = bb.left;
    } else if (bb.right < ba.left) {
        x1 = ba.left;
        x2 = bb.right;
    } else {
        // Overlapping horizontally: pick midpoint of overlap span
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
        // Overlapping vertically: pick midpoint of overlap span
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

    // 'center' strategy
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
    if (typeof hexColor !== 'string') return '#1E242B';
    let hex = hexColor.trim().replace('#', '');
    if (hex.length === 3) {
        hex = hex.split('').map(c => c + c).join('');
    }
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        return '#1E242B';
    }

    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;

    const toLinear = c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

    // WCAG contrast against dark (#1E242B) vs white (#FFFFFF)
    return luminance > 0.42 ? '#1E242B' : '#FFFFFF';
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
