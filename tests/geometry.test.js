import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    clampFurnitureToRoom,
    clampGroupDelta,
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
    computeWallDistanceSegments,
    computeWallDistances,
    effectiveCutoutToLocal,
    findFurnitureAtPoint,
    findNextRoomPosition,
    fitsInRoom,
    formatCm,
    formatCount,
    formatDistanceLabel,
    getContrastTextColor,
    getEffectiveCutout,
    getEffectiveSize,
    getFurnitureBounds,
    getFurniturePolygon,
    getFurnitureRects,
    getHouseBounds,
    getInnerCornerPoint,
    getLShapeEdges,
    getMultiBounds,
    getNearestPointOnFurniture,
    inferSpaceKindAndName,
    itemIntersectsRect,
    normalizeCutout,
    pointInFurniture,
    pointToSegmentDistance,
    rotateFurnitureInRoom,
    snapHousePoint,
    rotateGroupInRoom,
    snapRulerPoint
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
        assert.equal(getContrastTextColor('#FFFFFF'), '#11161C');
        assert.equal(getContrastTextColor('#CFDCE6'), '#11161C');
        assert.equal(getContrastTextColor('#0F4C81'), '#FFFFFF');
        assert.equal(getContrastTextColor('#000000'), '#FFFFFF');
        assert.equal(formatCm(85), '85 ס"מ');
        assert.equal(formatCm(12.5), '12.5 ס"מ');
        assert.equal(formatDistanceLabel(145), '145 ס"מ (1.45 מ\')');
        assert.equal(formatDistanceLabel(45), '45 ס"מ');
        assert.equal(formatCount(0, 'רהיט', 'רהיטים'), '0 רהיטים');
        assert.equal(formatCount(1, 'רהיט', 'רהיטים'), 'רהיט אחד');
        assert.equal(formatCount(3, 'רהיט', 'רהיטים'), '3 רהיטים');
    });

    it('snaps to room centerlines and scales snap threshold by zoom', () => {
        const sofa = { id: 's1', width: 100, height: 60, x: 0, y: 0, rotation: 0 };
        const centered = computeSnappedPosition(153, 122, sofa, [], room, {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(centered.x, 150);
        assert.equal(centered.y, 120);
        assert.ok(centered.guides.some(g => g.axis === 'x' && g.posCm === 200));
        assert.ok(centered.guides.some(g => g.axis === 'y' && g.posCm === 150));

        assert.equal(computePixelSnapThreshold(2), 4);
        assert.equal(computePixelSnapThreshold(0.2), 14);
    });

    it('resizes furniture at 0° and 90° rotations respecting minSize and room bounds', () => {
        const item = { id: 'r1', width: 100, height: 60, x: 50, y: 50, rotation: 0 };
        const growSE = computeResizedItem(item, 'se', { x: 200, y: 150 }, room, [], {
            snapEnabled: true,
            gridSnapCm: 5
        });
        assert.equal(growSE.x, 50);
        assert.equal(growSE.y, 50);
        assert.equal(growSE.width, 150);
        assert.equal(growSE.height, 100);

        // Min size enforced when dragging west handle past east edge
        const clampedMin = computeResizedItem(item, 'w', { x: 300, y: 50 }, room, [], {
            snapEnabled: false,
            minSize: 5
        });
        assert.equal(clampedMin.width, 5);
        assert.equal(clampedMin.x, 145);

        // Rotated 90° item swaps local width/height cleanly when dragging east handle
        const rotated = { id: 'r2', width: 120, height: 60, x: 40, y: 40, rotation: 90 };
        // Effective size is 60x120 (x:40..100, y:40..160)
        const grown = computeResizedItem(rotated, 'e', { x: 140, y: 160 }, room, [], {
            snapEnabled: false
        });
        assert.equal(grown.height, 100); // local height is effective width (140 - 40)
        assert.equal(grown.width, 120);  // local width is effective height (unchanged)
    });

    it('snaps free ruler points to furniture corners and Shift orthogonal lock', () => {
        const bed = { id: 'b1', width: 160, height: 200, x: 40, y: 40, rotation: 0 };
        const snappedCorner = snapRulerPoint({ x: 203, y: 242 }, room, [bed], {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(snappedCorner.x, 200);
        assert.equal(snappedCorner.y, 240);
        assert.equal(snappedCorner.snapped, true);

        const ortho = snapRulerPoint({ x: 150, y: 42 }, room, [], {
            snapEnabled: false,
            anchorPt: { x: 50, y: 30 },
            lockOrtho: true
        });
        assert.equal(ortho.y, 30);
    });

    it('normalizes, rotates, hit-tests, measures, and resizes L-shape cutouts accurately', () => {
        // Normalization clamps inside [min, dim - min]
        assert.deepEqual(normalizeCutout({ corner: 'bottom-right', width: 2, height: 500 }, 200, 150, 5), {
            corner: 'bottom-right',
            width: 5,
            height: 145
        });
        assert.equal(normalizeCutout({ corner: 'bad', width: 50, height: 50 }, 200, 150), null);

        // Effective cutout rotates CW and swaps dimensions at 90/270
        const sofa = {
            id: 'lsofa',
            width: 240,
            height: 180,
            x: 20,
            y: 20,
            rotation: 90,
            cutout: { corner: 'bottom-right', width: 140, height: 100 }
        };
        const effCut = getEffectiveCutout(sofa);
        assert.deepEqual(effCut, { corner: 'bottom-left', width: 100, height: 140 });
        assert.deepEqual(effectiveCutoutToLocal(effCut, 90, 240, 180), sofa.cutout);

        // Hit-testing at 0°: clicks inside empty cutout void miss the sofa
        const sofa0 = { ...sofa, rotation: 0 };
        assert.equal(getFurnitureRects(sofa0).length, 2);
        assert.equal(getFurniturePolygon(sofa0).length, 6);
        // Bounds: x 20..260, y 20..200. Cutout bottom-right 140x100 => void x 120..260, y 100..200
        assert.equal(pointInFurniture(50, 50, sofa0), true);   // solid left column
        assert.equal(pointInFurniture(200, 50, sofa0), true);  // solid top-right arm
        assert.equal(pointInFurniture(200, 160, sofa0), false); // empty void!
        assert.deepEqual(getInnerCornerPoint(sofa0), { x: 120, y: 100, corner: 'bottom-right' });

        // Coffee table placed neatly inside L-sofa nook does NOT overlap
        const nookTable = { id: 'tbl', width: 80, height: 60, x: 150, y: 130, rotation: 0 };
        const dist = computeFurnitureDistance(sofa0, nookTable);
        assert.equal(dist.overlapping, false);
        assert.equal(dist.edgeDistance, 30); // gap to inner left/top walls is min(150-120=30, 130-100=30)

        // Free ruler snaps to inner reflex corner
        const snappedInner = snapRulerPoint({ x: 123, y: 98 }, room, [sofa0], {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(snappedInner.x, 120);
        assert.equal(snappedInner.y, 100);
        assert.equal(snappedInner.snapped, true);

        // Resizing cutout by dragging inner corner
        const resizedCut = computeResizedCutout(sofa0, { x: 160, y: 120 }, room, [], {
            snapEnabled: false
        });
        assert.deepEqual(resizedCut.cutout, { corner: 'bottom-right', width: 100, height: 80 });
    });

    it('computes group bounds, clamped/snapped delta, rotation, and marquee intersection', () => {
        const items = [
            { id: 'a', width: 100, height: 50, x: 40, y: 40, rotation: 0 },
            { id: 'b', width: 60, height: 50, x: 160, y: 40, rotation: 0 }
        ];
        const gb = getMultiBounds(items);
        assert.equal(gb.left, 40);
        assert.equal(gb.right, 220);
        assert.equal(gb.width, 180);
        assert.equal(gb.height, 50);

        const clamped = clampGroupDelta(items, -100, 300, room);
        assert.equal(clamped.dx, -40);
        assert.equal(clamped.dy, 210);

        const snapped = computeGroupSnappedDelta(items, -37, 0, items, room, {
            snapEnabled: true,
            gridSnapCm: 5,
            snapThresholdCm: 7
        });
        assert.equal(snapped.dx, -40);
        assert.ok(snapped.guides.some(g => g.axis === 'x' && g.posCm === 0));

        const rot = rotateGroupInRoom(items, room, 90);
        assert.equal(rot.ok, true);
        assert.equal(rot.updates[0].rotation, 90);
        assert.equal(rot.updates[1].rotation, 90);

        assert.equal(itemIntersectsRect(items[0], { left: 100, top: 20, right: 150, bottom: 100 }), true);
        assert.equal(itemIntersectsRect(items[1], { left: 100, top: 20, right: 150, bottom: 100 }), false);
    });

    it('computes house bounds, room-to-room snapping, and next room placement', () => {
        const rooms = [
            { id: 'r1', houseX: 0, houseY: 0, room: { width: 400, height: 300 } },
            { id: 'r2', houseX: 400, houseY: 0, room: { width: 350, height: 320 } }
        ];
        const hb = getHouseBounds(rooms);
        assert.equal(hb.width, 750);
        assert.equal(hb.height, 320);

        const nextPos = findNextRoomPosition({ width: 300, height: 250 }, rooms);
        assert.deepEqual(nextPos, { x: 750, y: 0 });

        const snapped = computeSnappedRoomPosition(412, 8, rooms[1], [rooms[0]], {
            snapEnabled: true,
            gridSnapCm: 10,
            snapThresholdCm: 20
        });
        assert.equal(snapped.x, 400);
        assert.equal(snapped.y, 0);
        assert.equal(snapped.guides.length, 2);
    });

    it('computes 6 L-shape edges, dual wall distance segments, independent edge resizing, single-axis cutout resizing, and solid nearest point', () => {
        const testRoom = { width: 400, height: 300 };

        // Exact screenshot case: 225x95 corner sofa rotated 180° at (175, 205), local bottom-right 140x65 => effective top-left 140x65
        const screenshotSofa = {
            id: 's1',
            width: 225,
            height: 95,
            x: 175,
            y: 205,
            rotation: 180,
            cutout: { corner: 'bottom-right', width: 140, height: 65 }
        };

        const edges = getLShapeEdges(screenshotSofa);
        assert.equal(edges.length, 6);
        const byId = new Map(edges.map(e => [e.id, e]));
        assert.deepEqual(
            { mx: byId.get('n').mx, my: byId.get('n').my, length: byId.get('n').length, isShort: byId.get('n').isShort },
            { mx: 357.5, my: 205, length: 85, isShort: true }
        );
        assert.deepEqual(
            { mx: byId.get('s').mx, my: byId.get('s').my, length: byId.get('s').length, isShort: byId.get('s').isShort },
            { mx: 287.5, my: 300, length: 225, isShort: false }
        );
        assert.deepEqual(
            { mx: byId.get('w').mx, my: byId.get('w').my, length: byId.get('w').length, isShort: byId.get('w').isShort },
            { mx: 175, my: 285, length: 30, isShort: true }
        );
        assert.deepEqual(
            { mx: byId.get('e').mx, my: byId.get('e').my, length: byId.get('e').length, isShort: byId.get('e').isShort },
            { mx: 400, my: 252.5, length: 95, isShort: false }
        );
        assert.deepEqual(
            { mx: byId.get('cut-x').mx, my: byId.get('cut-x').my, length: byId.get('cut-x').length },
            { mx: 315, my: 237.5, length: 65 }
        );
        assert.deepEqual(
            { mx: byId.get('cut-y').mx, my: byId.get('cut-y').my, length: byId.get('cut-y').length },
            { mx: 245, my: 270, length: 140 }
        );

        // All 4 cutout orientations return 6 valid edges with matching midpoints
        for (const corner of ['top-left', 'top-right', 'bottom-right', 'bottom-left']) {
            const sample = {
                id: `c-${corner}`,
                width: 200,
                height: 150,
                x: 50,
                y: 40,
                rotation: 0,
                cutout: { corner, width: 100, height: 80 }
            };
            const sampleEdges = getLShapeEdges(sample);
            assert.equal(sampleEdges.length, 6);
            assert.ok(sampleEdges.every(e => e.length > 0 && e.mx === Math.round(((e.x1 + e.x2) / 2) * 10) / 10));
        }

        // Dual wall distance segments for screenshot corner sofa
        const segs = computeWallDistanceSegments(screenshotSofa, testRoom);
        const topSegs = segs.filter(s => s.side === 'top');
        const leftSegs = segs.filter(s => s.side === 'left');
        const rightSegs = segs.filter(s => s.side === 'right');
        const bottomSegs = segs.filter(s => s.side === 'bottom');
        assert.equal(topSegs.length, 2);
        assert.equal(leftSegs.length, 2);
        assert.equal(rightSegs.length, 0);
        assert.equal(bottomSegs.length, 0);
        assert.deepEqual(
            topSegs.map(s => ({ x: s.x1, dist: s.distance, isInner: s.isInner })).sort((a, b) => a.dist - b.dist),
            [
                { x: 357.5, dist: 205, isInner: false },
                { x: 245, dist: 270, isInner: true }
            ]
        );
        assert.deepEqual(
            leftSegs.map(s => ({ y: s.y1, dist: s.distance, isInner: s.isInner })).sort((a, b) => a.dist - b.dist),
            [
                { y: 285, dist: 175, isInner: false },
                { y: 237.5, dist: 315, isInner: true }
            ]
        );

        // Standard rectangle returns 1 segment per non-zero side
        const rectSegs = computeWallDistanceSegments({ id: 'r', width: 100, height: 60, x: 50, y: 40, rotation: 0 }, testRoom);
        assert.equal(rectSegs.length, 4);
        assert.ok(rectSegs.every(s => s.isInner === false));
        assert.equal(getLShapeEdges({ id: 'r', width: 100, height: 60, x: 50, y: 40, rotation: 0 }), null);

        // Single-edge resizing keeps inner corner stationary at 180° (short 'n' edge)
        const origInner180 = getInnerCornerPoint(screenshotSofa); // (315, 270)
        const extendN = computeResizedItem(screenshotSofa, 'n', { x: 357, y: 165 }, testRoom, [], { snapEnabled: false });
        const afterN = { ...screenshotSofa, ...extendN };
        assert.equal(afterN.y, 165);
        assert.equal(afterN.height, 135);
        assert.equal(afterN.width, 225);
        assert.deepEqual(getInnerCornerPoint(afterN), origInner180);

        // Clamping stops cleanly at inner - minSize
        const clampedN = computeResizedItem(screenshotSofa, 'n', { x: 357, y: 290 }, testRoom, [], { snapEnabled: false, minSize: 5 });
        assert.equal(clampedN.y, 265);
        assert.deepEqual(getInnerCornerPoint({ ...screenshotSofa, ...clampedN }), origInner180);

        // Short 'w' edge at 0° keeps inner corner stationary
        const sofa0 = {
            id: 's0',
            width: 200,
            height: 150,
            x: 60,
            y: 40,
            rotation: 0,
            cutout: { corner: 'top-left', width: 100, height: 80 }
        };
        const origInner0 = getInnerCornerPoint(sofa0); // (160, 120)
        const extendW = computeResizedItem(sofa0, 'w', { x: 30, y: 135 }, testRoom, [], { snapEnabled: false });
        assert.equal(extendW.x, 30);
        assert.equal(extendW.width, 230);
        assert.deepEqual(getInnerCornerPoint({ ...sofa0, ...extendW }), origInner0);

        // Full outer 'e' and 's' edges at 90° keep inner corner stationary
        const sofa90 = {
            id: 's90',
            width: 180,
            height: 120,
            x: 50,
            y: 30,
            rotation: 90,
            cutout: { corner: 'bottom-right', width: 90, height: 60 } // effective bottom-left 60x90
        };
        const origInner90 = getInnerCornerPoint(sofa90); // (110, 120)
        const dragE90 = computeResizedItem(sofa90, 'e', { x: 210, y: 100 }, testRoom, [], { snapEnabled: false });
        assert.deepEqual(getInnerCornerPoint({ ...sofa90, ...dragE90 }), origInner90);
        const dragS90 = computeResizedItem(sofa90, 's', { x: 100, y: 240 }, testRoom, [], { snapEnabled: false });
        assert.deepEqual(getInnerCornerPoint({ ...sofa90, ...dragS90 }), origInner90);

        // Single-axis cutout resize modifies only one cutout dimension
        const cutOnlyX = computeResizedCutout(screenshotSofa, { x: 295, y: 100 }, testRoom, [], { snapEnabled: false, axis: 'x' });
        assert.equal(cutOnlyX.cutout.width, 120);
        assert.equal(cutOnlyX.cutout.height, 65);
        const cutOnlyY = computeResizedCutout(screenshotSofa, { x: 100, y: 255 }, testRoom, [], { snapEnabled: false, axis: 'y' });
        assert.equal(cutOnlyY.cutout.width, 140);
        assert.equal(cutOnlyY.cutout.height, 50);

        // getNearestPointOnFurniture snaps void point to nearest solid L-shape edge (not empty bbox)
        const nearest = getNearestPointOnFurniture(screenshotSofa, { x: 260, y: 240 });
        assert.deepEqual(nearest, { x: 260, y: 270 }); // 30cm to cut-y vs 55cm to cut-x
    });

    it('supports House View freeform bounds, snapping, furniture-safe room resizing, segment distance, and hallway inference', () => {
        const rooms = [
            { id: 'r1', name: 'חדר ראשי', houseX: 0, houseY: 0, room: { width: 400, height: 300 }, furniture: [] },
            { id: 'r2', name: 'מטבח', houseX: 520, houseY: 0, room: { width: 300, height: 300 }, furniture: [] }
        ];
        const elements = [
            { id: 'w1', kind: 'wall', x1: -100, y1: 50, x2: 0, y2: 50, thickness: 20 }
        ];

        // getHouseBounds expands to cover freeform walls
        const hb = getHouseBounds(rooms, elements);
        assert.equal(hb.left, -110);
        assert.equal(hb.right, 820);
        assert.equal(hb.width, 930);

        // pointToSegmentDistance
        assert.equal(pointToSegmentDistance(50, 20, 0, 0, 100, 0), 20);
        assert.equal(pointToSegmentDistance(130, 40, 0, 0, 100, 0), 50);

        // inferSpaceKindAndName detects narrow elongated spaces as hallways with unique names
        assert.deepEqual(inferSpaceKindAndName(120, 380, rooms), { kind: 'hallway', name: 'מסדרון' });
        assert.deepEqual(
            inferSpaceKindAndName(360, 100, [...rooms, { name: 'מסדרון' }]),
            { kind: 'hallway', name: 'מסדרון 2' }
        );
        assert.deepEqual(inferSpaceKindAndName(350, 300, rooms), { kind: 'room', name: 'חדר 3' });

        // snapHousePoint: room corner, wall endpoint, edge, autoOrtho, lockOrtho, and grid fallback
        const snapCorner = snapHousePoint({ x: 392, y: 8 }, rooms, elements, { snapThresholdCm: 20 });
        assert.deepEqual({ x: snapCorner.x, y: snapCorner.y, snapped: snapCorner.snapped }, { x: 400, y: 0, snapped: true });

        const snapElEnd = snapHousePoint({ x: -94, y: 55 }, rooms, elements, { snapThresholdCm: 20 });
        assert.deepEqual({ x: snapElEnd.x, y: snapElEnd.y, snapped: snapElEnd.snapped }, { x: -100, y: 50, snapped: true });

        const snapOrtho = snapHousePoint({ x: 105, y: 200 }, [], [], {
            snapEnabled: true,
            anchorPt: { x: 100, y: 50 },
            autoOrtho: true,
            snapThresholdCm: 20
        });
        assert.equal(snapOrtho.x, 100);
        assert.equal(snapOrtho.y, 200);

        const snapLock45 = snapHousePoint({ x: 110, y: 90 }, [], [], {
            snapEnabled: true,
            anchorPt: { x: 0, y: 0 },
            lockOrtho: true,
            snapThresholdCm: 20
        });
        assert.ok(Math.abs(snapLock45.x - snapLock45.y) < 0.2);

        const snapGrid = snapHousePoint({ x: 124, y: 187 }, [], [], {
            snapEnabled: true,
            gridSnapCm: 10,
            snapThresholdCm: 10
        });
        assert.equal(snapGrid.x, 120);
        assert.equal(snapGrid.y, 190);

        // computeResizedHouseRoom: empty hallway snaps flush to neighbor room
        const hall = { id: 'h1', houseX: 400, houseY: 0, room: { width: 105, height: 300 }, furniture: [] };
        const snapEast = computeResizedHouseRoom(hall, 'e', { x: 514, y: 150 }, rooms, {
            snapEnabled: true,
            gridSnapCm: 10,
            snapThresholdCm: 20
        });
        assert.equal(snapEast.width, 120);
        assert.ok(snapEast.guides.some(g => g.axis === 'x' && g.posCm === 520));

        // computeResizedHouseRoom: furnished room resizing from 'w' keeps furniture fixed & prevents clipping
        const furnished = {
            id: 'f1',
            houseX: 100,
            houseY: 100,
            room: { width: 400, height: 300 },
            furniture: [{ id: 'sofa', x: 50, y: 40, width: 120, height: 80, rotation: 0 }]
        };
        const shrinkW = computeResizedHouseRoom(furnished, 'w', { x: 200, y: 200 }, [], { snapEnabled: false });
        // Cannot shrink past furniture's left wall at houseX = 100 + 50 = 150
        assert.equal(shrinkW.houseX, 150);
        assert.equal(shrinkW.width, 350);
        assert.equal(shrinkW.furnitureShiftX, -50);
        // Furniture stays at houseX = 150 + (50 + (-50)) = 150

        const expandN = computeResizedHouseRoom(furnished, 'n', { x: 200, y: 60 }, [], { snapEnabled: false });
        assert.equal(expandN.houseY, 60);
        assert.equal(expandN.height, 340);
        assert.equal(expandN.furnitureShiftY, 40);
    });
});
