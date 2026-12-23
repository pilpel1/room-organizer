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
});
