import { CATEGORIES, COLOR_PALETTE, FURNITURE_LIMITS } from './constants.js';
import { fitsInRoom, ltrIsolate, normalizeCutout, normalizeRotation, round1 } from './geometry.js';
import { isValidHexColor } from './state.js';

const HEADER_TOKENS = ['שם', 'רהיט', 'name', 'title', 'רוחב', 'width', 'אורך', 'עומק', 'גובה', 'height', 'length', 'depth'];

function isHeaderRow(cells) {
    if (!cells || cells.length < 3) return false;
    const second = String(cells[1]).trim().toLowerCase();
    const third = String(cells[2]).trim().toLowerCase();
    const num2 = Number(second);
    const num3 = Number(third);
    if (Number.isFinite(num2) && Number.isFinite(num3)) return false;

    const joined = cells.slice(0, 3).map(c => String(c).trim().toLowerCase()).join(' ');
    return HEADER_TOKENS.some(tok => joined.includes(tok));
}

function resolveColorAndCategory(token, colorIndex) {
    const fallback = COLOR_PALETTE[Math.abs(colorIndex) % COLOR_PALETTE.length];
    if (!token) return { color: fallback, category: '' };

    const clean = String(token).trim();
    if (isValidHexColor(clean)) {
        return { color: clean.toUpperCase(), category: '' };
    }

    const lower = clean.toLowerCase();
    const matched = CATEGORIES.find(
        c => c.id.toLowerCase() === lower || c.label.toLowerCase() === lower || c.label.includes(clean)
    );
    if (matched) {
        return { color: matched.color, category: matched.id };
    }

    return { color: fallback, category: '' };
}

function parseFixedFlag(token) {
    if (typeof token === 'boolean') return token;
    if (token === undefined || token === null) return false;
    const normalized = String(token).trim().toLowerCase();
    return ['true', '1', 'yes', 'fixed', 'כן', 'קבוע', 'נעול'].includes(normalized);
}

function validateRowItem(rawItem, room, colorIndex) {
    const name = String(rawItem.name || '').trim();
    if (!name) {
        return { valid: false, error: 'חסר שם רהיט', item: null };
    }

    const width = Number(rawItem.width);
    const height = Number(rawItem.height);
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
        return { valid: false, error: 'מידות לא מספריות', item: null };
    }

    if (width < FURNITURE_LIMITS.min || width > FURNITURE_LIMITS.max ||
        height < FURNITURE_LIMITS.min || height > FURNITURE_LIMITS.max) {
        return {
            valid: false,
            error: `מידות חייבות להיות בין ${ltrIsolate(FURNITURE_LIMITS.min)} ל-${ltrIsolate(FURNITURE_LIMITS.max)} ס"מ`,
            item: null
        };
    }

    const rotation = normalizeRotation(Number(rawItem.rotation) || 0);
    if (!fitsInRoom(width, height, rotation, room)) {
        return {
            valid: false,
            error: `גדול מדי לחדר (${ltrIsolate(`${room.width}×${room.height}`)} ס"מ)`,
            item: null
        };
    }

    const cleanW = round1(width);
    const cleanH = round1(height);
    const resolved = resolveColorAndCategory(rawItem.color || rawItem.category, colorIndex);
    const hasExplicitPos = Number.isFinite(Number(rawItem.x)) && Number.isFinite(Number(rawItem.y)) &&
        rawItem.x !== '' && rawItem.y !== '' && rawItem.x !== undefined && rawItem.y !== undefined;
    const cutout = normalizeCutout(rawItem.cutout, cleanW, cleanH);

    return {
        valid: true,
        error: null,
        item: {
            name,
            width: cleanW,
            height: cleanH,
            rotation,
            color: resolved.color,
            category: rawItem.category && !resolved.category ? String(rawItem.category) : resolved.category,
            shape: typeof rawItem.shape === 'string' ? rawItem.shape : '',
            ...(cutout ? { cutout } : {}),
            isFixed: parseFixedFlag(rawItem.isFixed),
            ...(hasExplicitPos ? { x: round1(Number(rawItem.x)), y: round1(Number(rawItem.y)), hasExplicitPos: true } : {})
        }
    };
}

function splitDelimitedLine(line) {
    // Support tab, semicolon, or comma delimited lines with simple quotes handling
    const tabParts = line.split('\t');
    if (tabParts.length >= 3) return tabParts.map(p => p.trim().replace(/^"|"$/g, ''));

    const semiParts = line.split(';');
    if (semiParts.length >= 3) return semiParts.map(p => p.trim().replace(/^"|"$/g, ''));

    return line.split(',').map(p => p.trim().replace(/^"|"$/g, ''));
}

export function parseBulkInput(rawText, room) {
    const trimmed = String(rawText || '').trim();
    if (!trimmed) {
        return { rows: [], validItems: [], invalidCount: 0, format: 'empty' };
    }

    const rows = [];
    const validItems = [];
    let colorIndex = 0;

    // JSON mode (array or full project object)
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        let parsed;
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            return {
                rows: [{ lineNumber: 1, raw: trimmed.slice(0, 60), valid: false, error: 'JSON לא תקין', item: null }],
                validItems: [],
                invalidCount: 1,
                format: 'json'
            };
        }

        const list = Array.isArray(parsed)
            ? parsed
            : (Array.isArray(parsed.furniture) ? parsed.furniture : null);

        if (!list) {
            return {
                rows: [{ lineNumber: 1, raw: trimmed.slice(0, 60), valid: false, error: 'קובץ JSON חייב להכיל מערך רהיטים או שדה furniture', item: null }],
                validItems: [],
                invalidCount: 1,
                format: 'json'
            };
        }

        list.forEach((entry, idx) => {
            if (!entry || typeof entry !== 'object') {
                rows.push({ lineNumber: idx + 1, raw: String(entry), valid: false, error: 'רשומה לא תקינה', item: null });
                return;
            }
            const res = validateRowItem(entry, room, colorIndex);
            if (res.valid) {
                colorIndex += 1;
                validItems.push(res.item);
            }
            rows.push({
                lineNumber: idx + 1,
                raw: `${entry.name || ''}, ${entry.width || ''}, ${entry.height || ''}`,
                ...res
            });
        });

        const invalidCount = rows.filter(r => !r.valid).length;
        return { rows, validItems, invalidCount, format: 'json' };
    }

    // Delimited text mode
    const lines = trimmed.split(/\r?\n/);
    let headerChecked = false;

    lines.forEach((line, idx) => {
        const cleanLine = line.trim();
        if (!cleanLine) return;

        const cells = splitDelimitedLine(cleanLine);
        if (!headerChecked) {
            headerChecked = true;
            if (isHeaderRow(cells)) return;
        }

        if (cells.length < 3) {
            rows.push({
                lineNumber: idx + 1,
                raw: cleanLine,
                valid: false,
                error: 'נדרשים לפחות 3 ערכים: שם, רוחב, אורך',
                item: null
            });
            return;
        }

        const res = validateRowItem({
            name: cells[0],
            width: cells[1],
            height: cells[2],
            color: cells[3] || '',
            isFixed: cells[4] || false
        }, room, colorIndex);

        if (res.valid) {
            colorIndex += 1;
            validItems.push(res.item);
        }

        rows.push({
            lineNumber: idx + 1,
            raw: cleanLine,
            ...res
        });
    });

    const invalidCount = rows.filter(r => !r.valid).length;
    return { rows, validItems, invalidCount, format: 'text' };
}
