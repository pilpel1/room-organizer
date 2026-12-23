import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RoomStore, uiIndexToArrayIndex } from '../js/state.js';
import { validateProjectPayload } from '../js/storage.js';

describe('RoomStore', () => {
    it('adds, updates, duplicates, locks, rotates, and deletes furniture', () => {
        const store = new RoomStore();
        const addRes = store.addFurniture({ name: 'ספה', width: 200, height: 90, x: 50, y: 50, color: '#112233' });
        assert.equal(addRes.ok, true);
        const id = addRes.item.id;
        assert.equal(store.state.furniture.length, 1);
        assert.equal(store.state.selectedId, id);

        const updRes = store.updateFurniture(id, { name: 'ספה גדולה', width: 220, height: 95 });
        assert.equal(updRes.ok, true);
        assert.equal(store.getById(id).name, 'ספה גדולה');
        assert.equal(store.getById(id).width, 220);

        const dupRes = store.duplicateFurniture(id);
        assert.equal(dupRes.ok, true);
        assert.equal(store.state.furniture.length, 2);
        assert.equal(dupRes.item.name, 'ספה גדולה (עותק)');

        // Lock blocks rotation and nudging
        store.toggleLock(id);
        assert.equal(store.getById(id).isFixed, true);
        assert.equal(store.rotateFurniture(id, 90).ok, false);
        assert.equal(store.nudgeFurniture(id, 10, 0).ok, false);

        // Unlock allows rotation and nudging
        store.toggleLock(id);
        assert.equal(store.rotateFurniture(id, 90).ok, true);
        assert.equal(store.getById(id).rotation, 90);
        const beforeX = store.getById(id).x;
        assert.equal(store.nudgeFurniture(id, 10, 0).ok, true);
        assert.equal(store.getById(id).x, beforeX + 10);

        // Delete removes item and clears selection
        store.select(id);
        assert.equal(store.deleteFurniture(id).ok, true);
        assert.equal(store.state.furniture.length, 1);
        assert.equal(store.state.selectedId, null);
    });

    it('rejects room shrink if furniture exceeds new dimensions and clamps otherwise', () => {
        const store = new RoomStore();
        store.addFurniture({ name: 'מיטה', width: 200, height: 160, x: 180, y: 120 });

        const failRes = store.setRoomSize(180, 300);
        assert.equal(failRes.ok, false);
        assert.equal(store.state.room.width, 400);

        const okRes = store.setRoomSize(300, 250);
        assert.equal(okRes.ok, true);
        const bed = store.state.furniture[0];
        assert.equal(bed.x, 100); // clamped from 180 to 300-200
        assert.equal(bed.y, 90);  // clamped from 120 to 250-160
    });

    it('manages layer z-order operations and UI drag-and-drop reordering', () => {
        const store = new RoomStore();
        const a = store.addFurniture({ name: 'A', width: 50, height: 50 }).item.id;
        const b = store.addFurniture({ name: 'B', width: 50, height: 50 }).item.id;
        const c = store.addFurniture({ name: 'C', width: 50, height: 50 }).item.id;

        const order = () => store.state.furniture.map(f => f.name);
        assert.deepEqual(order(), ['A', 'B', 'C']);

        store.bringToFront(a);
        assert.deepEqual(order(), ['B', 'C', 'A']);

        store.sendToBack(a);
        assert.deepEqual(order(), ['A', 'B', 'C']);

        store.sendBackward(c);
        assert.deepEqual(order(), ['A', 'C', 'B']);

        store.bringForward(c);
        assert.deepEqual(order(), ['A', 'B', 'C']);

        // UI index 0 is topmost ('C'), UI index 2 is bottom ('A')
        assert.equal(uiIndexToArrayIndex(0, 3), 2);
        assert.equal(uiIndexToArrayIndex(2, 3), 0);
        store.reorderByUiIndex(0, 2); // drag top ('C') to bottom
        assert.deepEqual(order(), ['C', 'A', 'B']);
    });

    it('supports undo/redo stack, clearing redo on new action, and single-step bulk undo', () => {
        const store = new RoomStore();
        assert.equal(store.canUndo(), false);
        assert.equal(store.canRedo(), false);

        store.addFurniture({ name: 'שולחן', width: 120, height: 80 });
        assert.equal(store.state.furniture.length, 1);
        assert.equal(store.canUndo(), true);

        store.undo();
        assert.equal(store.state.furniture.length, 0);
        assert.equal(store.canRedo(), true);

        store.redo();
        assert.equal(store.state.furniture.length, 1);
        assert.equal(store.canRedo(), false);

        store.undo();
        assert.equal(store.canRedo(), true);
        // New bulk add clears redo and creates single undo step
        const bulkRes = store.addFurnitureBulk([
            { name: 'כיסא 1', width: 45, height: 45, x: 10, y: 10 },
            { name: 'כיסא 2', width: 45, height: 45, x: 65, y: 10 },
            { name: 'כיסא 3', width: 45, height: 45, x: 120, y: 10 }
        ]);
        assert.equal(bulkRes.ok, true);
        assert.equal(bulkRes.count, 3);
        assert.equal(store.canRedo(), false);

        store.undo();
        assert.equal(store.state.furniture.length, 0);
    });

    it('commits transient drag moves cleanly only when position changed', () => {
        const store = new RoomStore();
        const item = store.addFurniture({ name: 'ארון', width: 100, height: 60, x: 10, y: 10 }).item;
        const snap = store.captureSnapshot();
        const undoBefore = store.undoStack.length;

        store.moveFurnitureTransient(item.id, 10, 10);
        assert.equal(store.commitFurnitureMove(item.id, snap).moved, false);
        assert.equal(store.undoStack.length, undoBefore);

        store.moveFurnitureTransient(item.id, 80, 90);
        assert.equal(store.commitFurnitureMove(item.id, snap).moved, true);
        assert.equal(store.undoStack.length, undoBefore + 1);
        store.undo();
        assert.equal(store.getById(item.id).x, 10);
        assert.equal(store.getById(item.id).y, 10);
    });

    it('validates serialized v2 and legacy array JSON payloads', () => {
        const store = new RoomStore();
        store.addFurniture({ name: 'שידה', width: 60, height: 40, x: 10, y: 20 });
        const serialized = store.getSerializableState();
        const validated = validateProjectPayload(serialized);
        assert.equal(validated.ok, true);
        assert.equal(validated.data.furniture.length, 1);

        // Legacy array format
        const legacy = validateProjectPayload([{ name: 'מנורה', width: 30, height: 30 }]);
        assert.equal(legacy.ok, true);
        assert.equal(legacy.data.furniture[0].name, 'מנורה');

        // Invalid room size
        const bad = validateProjectPayload({ room: { width: 10, height: 300 }, furniture: [] });
        assert.equal(bad.ok, false);

        // Extended v2.1 settings normalized
        const ext = validateProjectPayload({
            room: { width: 400, height: 300 },
            furniture: [],
            settings: { referenceVisible: false, backgroundOpacity: 0.35, backgroundFit: 'stretch' }
        });
        assert.equal(ext.ok, true);
        assert.equal(ext.data.settings.referenceVisible, false);
        assert.equal(ext.data.settings.backgroundOpacity, 0.35);
        assert.equal(ext.data.settings.backgroundFit, 'stretch');
    });

    it('preserves backgroundImage across undo/redo and decouples it from referenceFurniture', () => {
        const store = new RoomStore();
        store.addFurniture({ name: 'שולחן', width: 120, height: 60, x: 20, y: 20 });

        const fakeImg = { width: 100, height: 100 };
        store.setBackgroundImage(fakeImg, 'data:image/png;base64,AAA');
        assert.equal(store.state.backgroundImage, fakeImg);

        // Saving reference snapshot must NOT wipe uploaded background image
        store.saveCurrentAsReference();
        assert.equal(store.state.referenceFurniture.length, 1);
        assert.equal(store.state.backgroundImage, fakeImg);

        // Clearing reference preserves image on undo
        store.clearReference();
        assert.equal(store.state.backgroundImage, null);
        assert.equal(store.state.referenceFurniture.length, 0);

        const undoRes = store.undo();
        assert.equal(undoRes.ok, true);
        assert.equal(store.state.backgroundImage, fakeImg);
        assert.equal(store.state.referenceFurniture.length, 1);
    });

    it('coalesces rapid arrow-key nudges into a single undo entry and supports clearAllFurniture', () => {
        const store = new RoomStore();
        const item = store.addFurniture({ name: 'כסא', width: 50, height: 50, x: 20, y: 20 }).item;
        const depthAfterAdd = store.undoStack.length;

        store.nudgeFurniture(item.id, 1, 0);
        store.nudgeFurniture(item.id, 1, 0);
        store.nudgeFurniture(item.id, 1, 0);
        assert.equal(store.getById(item.id).x, 23);
        assert.equal(store.undoStack.length, depthAfterAdd + 1);

        store.undo();
        assert.equal(store.getById(item.id).x, 20);

        store.addFurniture({ name: 'שידה', width: 60, height: 40, x: 100, y: 100 });
        assert.equal(store.state.furniture.length, 2);
        const clearRes = store.clearAllFurniture();
        assert.equal(clearRes.ok, true);
        assert.equal(clearRes.count, 2);
        assert.equal(store.state.furniture.length, 0);

        store.undo();
        assert.equal(store.state.furniture.length, 2);
    });

    it('supports L-shape cutout updates, clamping on resize, deep-cloned undo, and allowFixed drag override', () => {
        const store = new RoomStore();
        const sofa = store.addFurniture({
            name: 'ספה פינתית',
            width: 240,
            height: 180,
            x: 20,
            y: 20,
            cutout: { corner: 'bottom-right', width: 140, height: 100 }
        }).item;
        assert.deepEqual(sofa.cutout, { corner: 'bottom-right', width: 140, height: 100 });

        // Shrinking outer width clamps cutout automatically
        const snap = store.captureSnapshot();
        store.resizeFurnitureTransient(sofa.id, { x: 20, y: 20, width: 120, height: 180 });
        assert.equal(store.getById(sofa.id).cutout.width, 115); // clamped to 120 - 5
        store.commitFurnitureTransform(sofa.id, snap, 'שינוי גודל');

        // Undo restores original cutout cleanly (no reference aliasing)
        store.undo();
        assert.deepEqual(store.getById(sofa.id).cutout, { corner: 'bottom-right', width: 140, height: 100 });

        // Transient cutout drag commits only when changed
        const cutSnap = store.captureSnapshot();
        store.resizeCutoutTransient(sofa.id, { corner: 'bottom-right', width: 100, height: 80 });
        assert.equal(store.commitFurnitureTransform(sofa.id, cutSnap, 'שבירת פינה').changed, true);
        assert.deepEqual(store.getById(sofa.id).cutout, { corner: 'bottom-right', width: 100, height: 80 });

        // Explicit cutout update preserves stationary inner corner on single-edge resize and undoes cleanly
        const edgeSnap = store.captureSnapshot();
        store.resizeFurnitureTransient(sofa.id, {
            x: 20,
            y: 10,
            width: 240,
            height: 190,
            cutout: { corner: 'bottom-right', width: 100, height: 80 }
        });
        assert.deepEqual(store.getById(sofa.id).cutout, { corner: 'bottom-right', width: 100, height: 80 });
        assert.equal(store.commitFurnitureTransform(sofa.id, edgeSnap, 'שינוי צד').changed, true);
        store.undo();
        assert.equal(store.getById(sofa.id).y, 20);
        assert.equal(store.getById(sofa.id).height, 180);
        assert.deepEqual(store.getById(sofa.id).cutout, { corner: 'bottom-right', width: 100, height: 80 });
        store.redo();
        assert.equal(store.getById(sofa.id).y, 10);
        assert.equal(store.getById(sofa.id).height, 190);
        assert.deepEqual(store.getById(sofa.id).cutout, { corner: 'bottom-right', width: 100, height: 80 });

        // Fixed item blocks regular drag but allows allowFixed override
        store.toggleLock(sofa.id);
        store.moveFurnitureTransient(sofa.id, 80, 60);
        assert.equal(store.getById(sofa.id).x, 20);
        store.moveFurnitureTransient(sofa.id, 80, 60, { allowFixed: true });
        assert.equal(store.getById(sofa.id).x, 80);
        assert.equal(store.getById(sofa.id).y, 60);
        assert.equal(store.getById(sofa.id).isFixed, true);
    });

    it('manages multi-room projects, switching, duplication, deletion, and house positioning with undo', () => {
        const store = new RoomStore();
        const r1Id = store.state.activeRoomId;
        store.addFurniture({ name: 'ספה', width: 200, height: 90, x: 10, y: 10 });

        const addRes = store.addRoom({ name: 'חדר שינה', width: 360, height: 320 });
        assert.equal(addRes.ok, true);
        const r2Id = addRes.room.id;
        assert.equal(store.state.rooms.length, 2);
        assert.equal(store.state.activeRoomId, r2Id);
        assert.equal(store.state.furniture.length, 0);
        assert.equal(addRes.room.houseX, 400); // placed flush to right of default 400cm room

        store.addFurniture({ name: 'מיטה', width: 160, height: 200, x: 50, y: 50 });
        store.setActiveRoom(r1Id);
        assert.equal(store.state.furniture.length, 1);
        assert.equal(store.state.furniture[0].name, 'ספה');

        // Rename & move in house overview
        store.renameRoom(r1Id, 'סלון');
        assert.equal(store.getRoomById(r1Id).name, 'סלון');

        const moveSnap = store.captureSnapshot();
        store.moveRoomTransient(r2Id, 400, 120);
        assert.equal(store.commitRoomMove(r2Id, moveSnap).moved, true);
        store.undo();
        assert.equal(store.getRoomById(r2Id).houseY, 0);

        // Duplicate room copies furniture independently
        const dupRes = store.duplicateRoom(r1Id);
        assert.equal(dupRes.ok, true);
        assert.equal(store.state.rooms.length, 3);
        assert.equal(dupRes.room.furniture.length, 1);

        // Delete works down to 1 room and blocks deleting the last remaining room
        assert.equal(store.deleteRoom(dupRes.room.id).ok, true);
        assert.equal(store.deleteRoom(r2Id).ok, true);
        assert.equal(store.state.rooms.length, 1);
        assert.equal(store.deleteRoom(r1Id).ok, false);
    });

    it('supports layer groups: create, lock, move, rotate, duplicate, z-order, ungroup, and delete', () => {
        const store = new RoomStore();
        const a = store.addFurniture({ name: 'שולחן', width: 100, height: 60, x: 50, y: 50 }).item.id;
        const b = store.addFurniture({ name: 'כיסא', width: 45, height: 45, x: 160, y: 55 }).item.id;
        const c = store.addFurniture({ name: 'שידה', width: 50, height: 50, x: 300, y: 200 }).item.id;

        const grpRes = store.createGroup([a, b], 'פינת אוכל');
        assert.equal(grpRes.ok, true);
        const gid = grpRes.group.id;
        assert.equal(store.state.selectedGroupId, gid);
        assert.equal(store.getGroupMembers(gid).length, 2);

        // Lock group syncs member isFixed and blocks nudge/rotate
        store.toggleGroupLock(gid);
        assert.equal(store.getById(a).isFixed, true);
        assert.equal(store.getById(b).isFixed, true);
        assert.equal(store.nudgeItems([a, b], 10, 0).ok, false);
        assert.equal(store.rotateGroup(gid, 90).ok, false);

        // Unlock group and move/rotate/duplicate together
        store.toggleGroupLock(gid);
        const moveSnap = store.captureSnapshot();
        const startPos = new Map([[a, { x: 50, y: 50 }], [b, { x: 160, y: 55 }]]);
        store.moveItemsTransient([a, b], 20, 10, startPos);
        assert.equal(store.getById(a).x, 70);
        assert.equal(store.getById(b).x, 180);
        assert.equal(store.commitItemsTransform([a, b], moveSnap, 'הזזת קבוצה').moved, true);

        const rotRes = store.rotateGroup(gid, 90);
        assert.equal(rotRes.ok, true);
        assert.equal(store.getById(a).rotation, 90);
        assert.equal(store.getById(b).rotation, 90);

        // Z-order block moves group past standalone item
        store.reorderGroupZOrder(gid, 'front');
        const namesFront = store.state.furniture.map(f => f.name);
        assert.deepEqual(namesFront, ['שידה', 'שולחן', 'כיסא']);
        store.reorderGroupZOrder(gid, 'back');
        assert.deepEqual(store.state.furniture.map(f => f.name), ['שולחן', 'כיסא', 'שידה']);

        // Duplicate group
        const dupRes = store.duplicateGroup(gid);
        assert.equal(dupRes.ok, true);
        assert.equal(store.state.groups.length, 2);
        assert.equal(store.state.furniture.length, 5);

        // Delete duplicated group atomically
        store.deleteGroup(dupRes.group.id);
        assert.equal(store.state.groups.length, 1);
        assert.equal(store.state.furniture.length, 3);

        // Ungroup retains members multi-selected
        const ungRes = store.ungroup(gid);
        assert.equal(ungRes.ok, true);
        assert.equal(store.state.groups.length, 0);
        assert.equal(store.state.selectedIds.length, 2);
        assert.equal(store.getById(c).groupId, null);
    });

    it('validates v3 multi-room payloads with cutouts and groups', () => {
        const store = new RoomStore();
        const item = store.addFurniture({
            name: 'ספה פינתית',
            width: 240,
            height: 180,
            x: 10,
            y: 10,
            cutout: { corner: 'bottom-right', width: 120, height: 90 }
        }).item;
        store.createGroup([item.id], 'סלון');
        store.addRoom({ name: 'חדר עבודה', width: 320, height: 280, switchTo: false });

        const serialized = store.getSerializableState();
        assert.equal(serialized.version, 3);
        assert.equal(serialized.rooms.length, 2);

        const validated = validateProjectPayload(serialized);
        assert.equal(validated.ok, true);
        assert.equal(validated.data.rooms.length, 2);
        assert.equal(validated.data.groups.length, 1);
        assert.deepEqual(validated.data.furniture[0].cutout, { corner: 'bottom-right', width: 120, height: 90 });
        assert.equal(validated.data.furniture[0].groupId, validated.data.groups[0].id);
    });

    it('supports hallway kind, room resize/rotate with furniture, houseElements CRUD, undo/redo, and v3 serialization', () => {
        const store = new RoomStore();
        const r1Id = store.state.activeRoomId;
        store.addFurniture({ name: 'ספה', width: 160, height: 80, x: 40, y: 30, rotation: 0 });

        // Hallway creation, meta update, and duplicate preserving kind
        const hallRes = store.addRoom({ name: 'מסדרון', width: 120, height: 380, houseX: 400, houseY: 0, kind: 'hallway', switchTo: false });
        assert.equal(hallRes.ok, true);
        assert.equal(hallRes.room.kind, 'hallway');

        const metaRes = store.updateRoomMeta(hallRes.room.id, { name: 'מסדרון ראשי', kind: 'hallway' });
        assert.equal(metaRes.ok, true);
        assert.equal(store.getRoomById(hallRes.room.id).name, 'מסדרון ראשי');

        const dupRes = store.duplicateRoom(hallRes.room.id);
        assert.equal(dupRes.ok, true);
        assert.equal(dupRes.room.kind, 'hallway');

        // Rotate furnished room 90° around center and verify furniture stays inside & rotates + undo/redo
        store.setActiveRoom(r1Id);
        const beforeRotRoom = { ...store.getRoomById(r1Id).room };
        const rotRes = store.rotateRoom(r1Id, 90);
        assert.equal(rotRes.ok, true);
        assert.equal(rotRes.room.room.width, beforeRotRoom.height);
        assert.equal(rotRes.room.room.height, beforeRotRoom.width);
        assert.equal(rotRes.room.furniture[0].rotation, 90);
        store.undo();
        assert.equal(store.getRoomById(r1Id).room.width, 400);
        assert.equal(store.getRoomById(r1Id).furniture[0].rotation, 0);

        // Resize room transiently from left edge with baseFurniture, then commit & undo/redo
        const rSnap = store.captureSnapshot();
        const baseFurn = store.getRoomById(r1Id).furniture.map(f => ({ ...f }));
        store.resizeRoomTransient(r1Id, {
            houseX: -50,
            houseY: 0,
            width: 450,
            height: 300,
            furnitureShiftX: 50,
            furnitureShiftY: 0,
            baseFurniture: baseFurn
        });
        assert.equal(store.getRoomById(r1Id).room.width, 450);
        assert.equal(store.getRoomById(r1Id).furniture[0].x, 90);
        assert.equal(store.commitRoomTransform(r1Id, rSnap).changed, true);
        store.undo();
        assert.equal(store.getRoomById(r1Id).room.width, 400);
        assert.equal(store.getRoomById(r1Id).furniture[0].x, 40);

        // Freeform walls & openings CRUD + undo/redo
        const badWall = store.addHouseElement({ kind: 'wall', x1: 0, y1: 0, x2: 10, y2: 0 });
        assert.equal(badWall.ok, false);

        const wallRes = store.addHouseElement({ kind: 'wall', x1: 0, y1: 300, x2: 200, y2: 300 });
        assert.equal(wallRes.ok, true);
        const openRes = store.addHouseElement({ kind: 'opening', x1: 400, y1: 80, x2: 400, y2: 180 });
        assert.equal(openRes.ok, true);
        assert.equal(store.state.houseElements.length, 2);

        const elSnap = store.captureSnapshot();
        store.updateHouseElementTransient(wallRes.element.id, { x2: 250 });
        assert.equal(store.commitHouseElementTransform(wallRes.element.id, elSnap).changed, true);
        assert.equal(store.getHouseElementById(wallRes.element.id).x2, 250);
        store.undo();
        assert.equal(store.getHouseElementById(wallRes.element.id).x2, 200);
        store.redo();
        assert.equal(store.getHouseElementById(wallRes.element.id).x2, 250);

        // Serialization & validation round-trip preserves kind and houseElements
        const serialized = store.getSerializableState();
        assert.equal(serialized.houseElements.length, 2);
        const validated = validateProjectPayload(serialized);
        assert.equal(validated.ok, true);
        assert.equal(validated.data.houseElements.length, 2);
        assert.equal(validated.data.rooms.find(r => r.name === 'מסדרון ראשי').kind, 'hallway');

        // Delete element + undo
        store.deleteHouseElement(openRes.element.id);
        assert.equal(store.state.houseElements.length, 1);
        store.undo();
        assert.equal(store.state.houseElements.length, 2);

        // Legacy v3 payload without houseElements or kind validates cleanly with safe defaults
        const legacy = {
            version: 3,
            activeRoomId: 'r_old',
            rooms: [{ id: 'r_old', name: 'חדר ישן', room: { width: 400, height: 300 }, furniture: [] }]
        };
        const legacyValidated = validateProjectPayload(legacy);
        assert.equal(legacyValidated.ok, true);
        assert.equal(legacyValidated.data.rooms[0].kind, 'room');
        assert.deepEqual(legacyValidated.data.houseElements, []);
    });
});
