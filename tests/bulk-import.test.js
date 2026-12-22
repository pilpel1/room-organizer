import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseBulkInput } from '../js/bulk-import.js';

describe('parseBulkInput', () => {
    const room = { width: 400, height: 300 };

    it('parses comma, semicolon, and tab delimited lines and skips headers', () => {
        const text = [
            'שם, רוחב, אורך, קטגוריה, קבוע',
            'ספה, 200, 90, סלון, לא',
            'שולחן; 120; 70; #AABBCC; כן',
            'מיטה\t160\t200\tחדר שינה\tfalse'
        ].join('\n');

        const result = parseBulkInput(text, room);
        assert.equal(result.format, 'text');
        assert.equal(result.validItems.length, 3);
        assert.equal(result.invalidCount, 0);
        assert.equal(result.validItems[0].category, 'living');
        assert.equal(result.validItems[1].color, '#AABBCC');
        assert.equal(result.validItems[1].isFixed, true);
        assert.equal(result.validItems[2].category, 'bedroom');
    });

    it('flags invalid rows and items exceeding room dimensions', () => {
        const text = [
            'ספה, 200, 90',
            'גדול מדי, 500, 100',
            'רק שני ערכים, 50',
            'לא מספרי, abc, 60',
            'קטן מדי, 2, 20'
        ].join('\n');

        const result = parseBulkInput(text, room);
        assert.equal(result.validItems.length, 1);
        assert.equal(result.invalidCount, 4);
        assert.equal(result.rows.length, 5);
        assert.ok(result.rows[1].error.includes('גדול מדי'));
    });

    it('parses JSON array and full project object formats', () => {
        const arrJson = JSON.stringify([
            { name: 'שולחן עבודה', width: 140, height: 70, x: 50, y: 60 },
            { name: 'כיסא', width: 50, height: 50, color: '#112233' }
        ]);
        const arrRes = parseBulkInput(arrJson, room);
        assert.equal(arrRes.format, 'json');
        assert.equal(arrRes.validItems.length, 2);
        assert.equal(arrRes.validItems[0].hasExplicitPos, true);
        assert.equal(arrRes.validItems[0].x, 50);

        const projectJson = JSON.stringify({
            version: 2,
            room: { width: 400, height: 300 },
            furniture: [{ name: 'ארון', width: 120, height: 60 }]
        });
        const projRes = parseBulkInput(projectJson, room);
        assert.equal(projRes.validItems.length, 1);
        assert.equal(projRes.validItems[0].name, 'ארון');
    });

    it('handles malformed JSON gracefully', () => {
        const res = parseBulkInput('[{broken json', room);
        assert.equal(res.validItems.length, 0);
        assert.equal(res.invalidCount, 1);
        assert.equal(res.rows[0].error, 'JSON לא תקין');
    });
});
