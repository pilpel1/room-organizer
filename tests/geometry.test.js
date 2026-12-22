import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    clampFurnitureToRoom,
    computeFurnitureDistance,
    computePlacementPositions,
    computePointDistance,
    computeSnappedPosition,
    computeWallDistances,
    findFurnitureAtPoint,
    fitsInRoom,
    formatCm,
    formatDistanceLabel,
    getContrastTextColor,
    getEffectiveSize,
    getFurnitureBounds,
    pointInFurniture,
    rotateFurnitureInRoom
} from '../js/geometry.js';

describe('geometry helpers', () => {
    const room = { width: 400, height: 300 };

    it('swaps effective size at 90 and 270 degree rotations', () => {
        assert.deepEqual(getEffectiveSize({ width: 120, height: 60, rotation: 0 }), { width: 120, height: 60 });
        assert.deepEqual(getEffectiveSize({ width: 120, height: 60, rotation: 90 }), { width: 60, height: 120 });
        assert.deepEqual(getEffectiveSize({ width: 120, height: 60, rotation: 180 }), { width: 120, height: 60 });
        assert.deepEqual(getEffectiveSize({ width: 120, height: 60, rotation: 270 }), { width: 60, height: 120 });
    });

    it('rotates furniture around its center and clamps inside room bounds', () => {
        const sofa = { width: 120, height: 60, x: 100, y: 80, rotation: 0 };
        const oldBounds = getFurnitureBounds(sofa);
        const res = rotateFurnitureInRoom(sofa, room, 90);
        assert.equal(res.ok, true);
        assert.equal(res.rotation, 90);
        const newBounds = getFurnitureBounds({ ...sofa, ...res });
        assert.equal(newBounds.cx, oldBounds.cx);
        assert.equal(newBounds.cy, oldBounds.cy);

        // Near wall should clamp cleanly without exceeding bounds
        const corner = { width: 120, height: 60, x: 0, y: 0, rotation: 0 };
        const cornerRot = rotateFurnitureInRoom(corner, room, 90);
        assert.equal(cornerRot.ok, true);
        assert.equal(cornerRot.x, 30);
        assert.equal(cornerRot.y, 0);
    });

    it('rejects rotation when rotated dimensions exceed room bounds', () => {
        const wideWardrobe = { width: 350, height: 60, x: 10, y: 10, rotation: 0 };
        assert.equal(fitsInRoom(350, 60, 0, room), true);
        assert.equal(fitsInRoom(350, 60, 90, room), false);
        const res = rotateFurnitureInRoom(wideWardrobe, room, 90);
        assert.equal(res.ok, false);
        assert.equal(res.reason, 'too_large');
    });

    it('clamps furniture positions inside room bounds', () => {
        assert.deepEqual(
            clampFurnitureToRoom({ width: 100, height: 50, x: -25, y: 280, rotation: 0 }, room),
            { x: 0, y: 250 }
        );
        assert.deepEqual(
            clampFurnitureToRoom({ width: 100, height: 50, x: 380, y: -10, rotation: 90 }, room),
            { x: 350, y: 0 }
        );
    });

    it('performs accurate point hit-testing respecting z-order', () => {
        const bottom = { id: 'a', width: 100, height: 100, x: 50, y: 50, rotation: 0 };
        const top = { id: 'b', width: 60, height: 100, x: 80, y: 80, rotation: 90 };
        assert.equal(pointInFurniture(100, 100, top), true);
        assert.equal(pointInFurniture(200, 200, top), false);
        assert.equal(findFurnitureAtPoint([bottom, top], 100, 100)?.id, 'b');
        assert.equal(findFurnitureAtPoint([bottom, top], 60, 60)?.id, 'a');
        assert.equal(findFurnitureAtPoint([bottom, top], 10, 10), null);
    });

    it('snaps to walls, neighbors, and grid with alignment guides', () => {
        const item = { id: 'self', width: 80, height: 40, x: 0, y: 0, rotation: 0 };
        const neighbor = { id: 'n1', width: 100, height: 60, x: 150, y: 50, rotation: 0 };

        // Wall snap on X, pure grid snap on Y (no neighbor within 7cm of Y=163..203)
        const wallSnap = computeSnappedPosition(4, 163, item, [neighbor], room, {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(wallSnap.x, 0);
        assert.equal(wallSnap.y, 165);
        assert.ok(wallSnap.guides.some(g => g.axis === 'x' && g.posCm === 0));

        // Neighbor bottom-to-top snap (rawY=13, effH=40 -> bottom 53 near neighbor top 50 -> y=10)
        const bottomSnap = computeSnappedPosition(4, 13, item, [neighbor], room, {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(bottomSnap.x, 0);
        assert.equal(bottomSnap.y, 10);
        assert.ok(bottomSnap.guides.some(g => g.axis === 'y' && g.posCm === 50));

        // Neighbor left-edge and top-edge snap
        const nSnap = computeSnappedPosition(153, 47, item, [neighbor], room, {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(nSnap.x, 150);
        assert.equal(nSnap.y, 50);
        assert.equal(nSnap.guides.length, 2);

        // Snap disabled clamps only
        const free = computeSnappedPosition(4.3, 13.7, item, [neighbor], room, {
            snapEnabled: false,
            gridSnapCm: 5
        });
        assert.equal(free.x, 4.3);
        assert.equal(free.y, 13.7);
        assert.equal(free.guides.length, 0);
    });

    it('computes wall distances and point distances accurately', () => {
        const item = { width: 100, height: 50, x: 40, y: 30, rotation: 0 };
        assert.deepEqual(computeWallDistances(item, room), {
            left: 40,
            right: 260,
            top: 30,
            bottom: 220
        });
        assert.deepEqual(computePointDistance({ x: 0, y: 0 }, { x: 30, y: 40 }), {
            dx: 30,
            dy: 40,
            distance: 50
        });
    });

    it('computes edge-to-edge clearance between furniture pieces', () => {
        const a = { width: 100, height: 60, x: 20, y: 50, rotation: 0 };
        const b = { width: 80, height: 60, x: 170, y: 50, rotation: 0 };
        const hDist = computeFurnitureDistance(a, b);
        assert.equal(hDist.overlapping, false);
        assert.equal(hDist.horizontalGap, 50);
        assert.equal(hDist.verticalGap, 0);
        assert.equal(hDist.edgeDistance, 50);

        // Vertical separation
        const c = { width: 100, height: 40, x: 20, y: 150, rotation: 0 };
        const vDist = computeFurnitureDistance(a, c);
        assert.equal(vDist.overlapping, false);
        assert.equal(vDist.verticalGap, 40);
        assert.equal(vDist.edgeDistance, 40);

        // Diagonal separation (3-4-5 triangle)
        const d = { width: 50, height: 50, x: 150, y: 150, rotation: 0 };
        const dDist = computeFurnitureDistance(a, d);
        assert.equal(dDist.horizontalGap, 30);
        assert.equal(dDist.verticalGap, 40);
        assert.equal(dDist.edgeDistance, 50);

        // Touching
        const touch = { width: 50, height: 60, x: 120, y: 50, rotation: 0 };
        const tDist = computeFurnitureDistance(a, touch);
        assert.equal(tDist.overlapping, false);
        assert.equal(tDist.edgeDistance, 0);

        // Overlapping
        const overlap = { width: 60, height: 60, x: 90, y: 60, rotation: 0 };
        const oDist = computeFurnitureDistance(a, overlap);
        assert.equal(oDist.overlapping, true);
        assert.equal(oDist.edgeDistance, 0);
    });

    it('computes grid, cascade, and center placement strategies', () => {
        const items = [
            { width: 200, height: 80, rotation: 0 },
            { width: 200, height: 80, rotation: 0 },
            { width: 100, height: 50, rotation: 0 }
        ];
        const gridPos = computePlacementPositions(items, room, 'grid');
        assert.deepEqual(gridPos[0], { x: 10, y: 10 });
        assert.deepEqual(gridPos[1], { x: 10, y: 100 }); // wrapped to next row
        assert.deepEqual(gridPos[2], { x: 220, y: 100 });

        const cascadePos = computePlacementPositions(items.slice(0, 2), room, 'cascade');
        assert.deepEqual(cascadePos[0], { x: 15, y: 15 });
        assert.deepEqual(cascadePos[1], { x: 30, y: 30 });

        const centerPos = computePlacementPositions([{ width: 100, height: 60, rotation: 0 }], room, 'center');
        assert.deepEqual(centerPos[0], { x: 150, y: 120 });

        // Explicit position preserved when flagged
        const explicit = computePlacementPositions(
            [{ width: 80, height: 50, x: 250, y: 200, hasExplicitPos: true }],
            room,
            'grid'
        );
        assert.deepEqual(explicit[0], { x: 250, y: 200 });

        // Avoids overlapping existing obstacle when open space exists
        const existing = [{ id: 'obs', width: 100, height: 100, x: 10, y: 10, rotation: 0 }];
        const placedAround = computePlacementPositions(
            [{ width: 100, height: 60, rotation: 0 }],
            room,
            'grid',
            existing
        );
        assert.ok(placedAround[0].x >= 114 || placedAround[0].y >= 114);
    });

    it('selects contrasting text colors and formats cm labels', () => {
        assert.equal(getContrastTextColor('#FFFFFF'), '#1E242B');
        assert.equal(getContrastTextColor('#C9D6DF'), '#1E242B');
        assert.equal(getContrastTextColor('#1D5B79'), '#FFFFFF');
        assert.equal(getContrastTextColor('#000000'), '#FFFFFF');
        assert.equal(formatCm(85), '85 ס"מ');
        assert.equal(formatCm(12.5), '12.5 ס"מ');
        assert.equal(formatDistanceLabel(145), '145 ס"מ (1.45 מ\')');
        assert.equal(formatDistanceLabel(45), '45 ס"מ');
    });
});
