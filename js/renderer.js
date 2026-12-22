import { ROOM_PADDING } from './constants.js';
import {
    computeFurnitureDistance,
    computePointDistance,
    computeWallDistances,
    formatCm,
    formatDistanceLabel,
    getContrastTextColor,
    getEffectiveSize,
    getFurnitureBounds
} from './geometry.js';

const FONT_FAMILY = "'Heebo', 'Segoe UI', Arial, sans-serif";

function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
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

function truncateText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let out = text;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
        out = out.slice(0, -1);
    }
    return `${out}…`;
}

function chooseRulerStep(scale) {
    const minPxBetweenLabels = 44;
    const rawStep = minPxBetweenLabels / Math.max(0.1, scale);
    const niceSteps = [20, 25, 50, 100, 200, 250, 500];
    return niceSteps.find(s => s >= rawStep) || 500;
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
    }

    computeMetrics(room, viewportWidth, viewportHeight, zoom = 1) {
        const pad = ROOM_PADDING;
        const availW = Math.max(160, viewportWidth - pad * 2 - 24);
        const availH = Math.max(160, viewportHeight - pad * 2 - 24);

        const fitScale = Math.min(availW / room.width, availH / room.height, 2.2);
        const safeZoom = Math.max(0.4, Math.min(3.5, zoom));
        const scale = Math.max(0.25, fitScale * safeZoom);

        const roomPxW = Math.round(room.width * scale);
        const roomPxH = Math.round(room.height * scale);
        const cssWidth = roomPxW + pad * 2;
        const cssHeight = roomPxH + pad * 2;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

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

    render(state, overlay = {}) {
        this._drawScene(this.ctx, this.metrics, state, overlay);
    }

    _drawScene(ctx, m, state, overlay = {}) {
        const {
            guides = [],
            measurement = null,
            hoveredId = null,
            mode = 'select',
            isExport = false,
            exportFooter = ''
        } = overlay;

        const { scale, offsetX, offsetY, roomPxW, roomPxH, cssWidth, cssHeight, dpr } = m;
        const room = state.room;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // 1. Margin background
        ctx.fillStyle = isExport ? '#FFFFFF' : '#FAF9F6';
        ctx.fillRect(0, 0, cssWidth, cssHeight);

        // 2. Room paper floor + subtle elevation shadow on screen
        if (!isExport) {
            ctx.save();
            ctx.shadowColor = 'rgba(30, 36, 43, 0.08)';
            ctx.shadowBlur = 18;
            ctx.shadowOffsetY = 4;
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(offsetX, offsetY, roomPxW, roomPxH);
            ctx.restore();
        } else {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(offsetX, offsetY, roomPxW, roomPxH);
        }

        // Clip inside room for background image and grid
        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, offsetY, roomPxW, roomPxH);
        ctx.clip();

        // 3. Optional reference background image (aspect-preserving centered cover/contain)
        if (state.backgroundImage) {
            const img = state.backgroundImage;
            ctx.save();
            ctx.globalAlpha = 0.38;
            ctx.drawImage(img, offsetX, offsetY, roomPxW, roomPxH);
            ctx.restore();
        }

        // 4. Interior architectural grid
        if (scale >= 1.15) {
            ctx.strokeStyle = '#F3F1EC';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let xCm = 10; xCm < room.width; xCm += 10) {
                if (xCm % 50 === 0) continue;
                const x = offsetX + xCm * scale;
                ctx.moveTo(x, offsetY);
                ctx.lineTo(x, offsetY + roomPxH);
            }
            for (let yCm = 10; yCm < room.height; yCm += 10) {
                if (yCm % 50 === 0) continue;
                const y = offsetY + yCm * scale;
                ctx.moveTo(offsetX, y);
                ctx.lineTo(offsetX + roomPxW, y);
            }
            ctx.stroke();
        }

        ctx.strokeStyle = '#E6E2D9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let xCm = 50; xCm < room.width; xCm += 50) {
            const x = offsetX + xCm * scale;
            ctx.moveTo(x, offsetY);
            ctx.lineTo(x, offsetY + roomPxH);
        }
        for (let yCm = 50; yCm < room.height; yCm += 50) {
            const y = offsetY + yCm * scale;
            ctx.moveTo(offsetX, y);
            ctx.lineTo(offsetX + roomPxW, y);
        }
        ctx.stroke();

        ctx.restore(); // end room interior clip

        // 5. Architectural rulers
        this._drawRulers(ctx, m, room);

        // 6. Reference furniture (faded dashed ghost layer)
        ctx.save();
        ctx.beginPath();
        ctx.rect(offsetX, offsetY, roomPxW, roomPxH);
        ctx.clip();
        for (const refItem of state.referenceFurniture) {
            this._drawReferenceFurniture(ctx, refItem, m);
        }
        ctx.restore();

        // 7. Active furniture (bottom-to-top z-order)
        const selectedId = isExport ? null : state.selectedId;
        const measureAId = !isExport && measurement?.type === 'furniture' ? measurement.firstId : null;
        const measureBId = !isExport && measurement?.type === 'furniture' ? measurement.secondId : null;

        for (const item of state.furniture) {
            const isSelected = item.id === selectedId;
            const isHovered = !isExport && item.id === hoveredId;
            const isMeasureTarget = item.id === measureAId || item.id === measureBId;
            this._drawFurniture(ctx, item, m, {
                isSelected,
                isHovered,
                isMeasureTarget,
                mode,
                isExport
            });
        }

        // 8. Room perimeter walls drawn crisp on top of furniture edges
        ctx.strokeStyle = '#2B3440';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(offsetX, offsetY, roomPxW, roomPxH);

        // 9. Interactive overlays (excluded on export)
        if (!isExport) {
            // Wall clearance hairlines for selected furniture
            if (selectedId && state.settings?.showWallDistances && mode === 'select') {
                const selectedItem = state.furniture.find(f => f.id === selectedId);
                if (selectedItem) {
                    this._drawWallDistances(ctx, selectedItem, room, m);
                }
            }

            // Alignment snap guides during drag
            if (guides.length > 0) {
                this._drawGuides(ctx, guides, m);
            }

            // Measurement overlay (two furniture items or point-to-point)
            if (measurement) {
                this._drawMeasurement(ctx, state, measurement, m);
            }
        } else if (exportFooter) {
            ctx.save();
            ctx.direction = 'rtl';
            ctx.fillStyle = '#5A6570';
            ctx.font = `500 12px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(exportFooter, offsetX + roomPxW / 2, offsetY + roomPxH + 28);
            ctx.restore();
        }

        ctx.restore();
    }

    _drawRulers(ctx, m, room) {
        const { offsetX, offsetY, roomPxW, roomPxH, scale } = m;
        const step = chooseRulerStep(scale);

        ctx.save();
        ctx.direction = 'ltr';
        ctx.font = `500 10px ${FONT_FAMILY}`;
        ctx.fillStyle = '#6B7280';
        ctx.strokeStyle = '#9CA3AF';
        ctx.lineWidth = 1;

        // Top horizontal ruler ticks & labels
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.beginPath();
        for (let xCm = 0; xCm <= room.width; xCm += step) {
            const x = offsetX + xCm * scale;
            ctx.moveTo(x, offsetY - 6);
            ctx.lineTo(x, offsetY - 1);
            ctx.fillText(String(xCm), x, offsetY - 9);
        }
        if (room.width % step !== 0) {
            const x = offsetX + roomPxW;
            ctx.moveTo(x, offsetY - 6);
            ctx.lineTo(x, offsetY - 1);
            if (room.width % step >= step * 0.45) {
                ctx.fillText(String(room.width), x, offsetY - 9);
            }
        }

        // Left vertical ruler ticks & labels
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let yCm = 0; yCm <= room.height; yCm += step) {
            const y = offsetY + yCm * scale;
            ctx.moveTo(offsetX - 6, y);
            ctx.lineTo(offsetX - 1, y);
            ctx.fillText(String(yCm), offsetX - 9, y);
        }
        if (room.height % step !== 0) {
            const y = offsetY + roomPxH;
            ctx.moveTo(offsetX - 6, y);
            ctx.lineTo(offsetX - 1, y);
            if (room.height % step >= step * 0.45) {
                ctx.fillText(String(room.height), offsetX - 9, y);
            }
        }
        ctx.stroke();

        // Total dimension callouts on top & right edges
        ctx.font = `600 10.5px ${FONT_FAMILY}`;
        ctx.fillStyle = '#374151';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${room.width} cm`, offsetX + roomPxW / 2, offsetY - 24);

        ctx.save();
        ctx.translate(offsetX + roomPxW + 18, offsetY + roomPxH / 2);
        ctx.rotate(Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${room.height} cm`, 0, 0);
        ctx.restore();

        ctx.restore();
    }

    _drawReferenceFurniture(ctx, item, m) {
        const eff = getEffectiveSize(item);
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const h = eff.height * m.scale;

        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(x, y, w, h);

        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(x, y, w, h);
        ctx.setLineDash([]);

        if (w >= 32 && h >= 18) {
            ctx.beginPath();
            ctx.rect(x + 2, y + 2, w - 4, h - 4);
            ctx.clip();
            ctx.direction = 'rtl';
            ctx.fillStyle = '#475569';
            ctx.font = `500 ${Math.max(9, Math.min(11, Math.floor(h * 0.35)))}px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(truncateText(ctx, item.name, w - 8), x + w / 2, y + h / 2);
        }
        ctx.restore();
    }

    _drawFurniture(ctx, item, m, { isSelected, isHovered, isMeasureTarget, mode }) {
        const eff = getEffectiveSize(item);
        const x = m.offsetX + item.x * m.scale;
        const y = m.offsetY + item.y * m.scale;
        const w = eff.width * m.scale;
        const h = eff.height * m.scale;
        const fill = item.color || '#C9D6DF';
        const textColor = getContrastTextColor(fill);

        ctx.save();

        // Elevation shadow for selected or hovered item
        if (isSelected) {
            ctx.shadowColor = 'rgba(29, 91, 121, 0.26)';
            ctx.shadowBlur = 12;
            ctx.shadowOffsetY = 3;
        } else if (isHovered && mode === 'select') {
            ctx.shadowColor = 'rgba(30, 36, 43, 0.14)';
            ctx.shadowBlur = 8;
            ctx.shadowOffsetY = 2;
        }

        // Main body fill
        ctx.fillStyle = fill;
        drawRoundedRect(ctx, x, y, w, h, 3);
        ctx.fill();
        ctx.shadowColor = 'transparent';

        // Fixed item hatch overlay + double inner border
        if (item.isFixed) {
            ctx.save();
            drawRoundedRect(ctx, x, y, w, h, 3);
            ctx.clip();
            ctx.strokeStyle = textColor === '#FFFFFF' ? 'rgba(255,255,255,0.16)' : 'rgba(30,36,43,0.11)';
            ctx.lineWidth = 1;
            const hatchStep = 9;
            ctx.beginPath();
            for (let d = -h; d < w + h; d += hatchStep) {
                ctx.moveTo(x + d, y);
                ctx.lineTo(x + d - h, y + h);
            }
            ctx.stroke();
            ctx.restore();

            if (w > 12 && h > 12) {
                ctx.strokeStyle = textColor === '#FFFFFF' ? 'rgba(255,255,255,0.45)' : 'rgba(30,36,43,0.32)';
                ctx.lineWidth = 1;
                ctx.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
            }
        }

        // Perimeter border
        if (isMeasureTarget) {
            ctx.strokeStyle = '#C86D51';
            ctx.lineWidth = 2.6;
        } else if (isSelected) {
            ctx.strokeStyle = '#1D5B79';
            ctx.lineWidth = 2.5;
        } else if (isHovered && mode === 'measure') {
            ctx.strokeStyle = '#C86D51';
            ctx.lineWidth = 2;
        } else {
            ctx.strokeStyle = item.isFixed ? '#5C3A21' : '#475569';
            ctx.lineWidth = item.isFixed ? 1.8 : 1.2;
        }
        drawRoundedRect(ctx, x, y, w, h, 3);
        ctx.stroke();

        // Clipped label & dimensions
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 2, y + 2, Math.max(0, w - 4), Math.max(0, h - 4));
        ctx.clip();

        if (w >= 26 && h >= 18) {
            const nameFontSize = Math.max(9.5, Math.min(13, Math.floor(Math.min(w * 0.16, h * 0.34))));
            const showDims = h >= 36 && w >= 52;
            const labelY = showDims ? y + h / 2 - 6 : y + h / 2;

            ctx.direction = 'rtl';
            ctx.fillStyle = textColor;
            ctx.font = `${item.isFixed ? '700' : '600'} ${nameFontSize}px ${FONT_FAMILY}`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const displayName = truncateText(ctx, item.name, w - (item.isFixed ? 24 : 10));
            ctx.fillText(displayName, x + w / 2, labelY);

            if (showDims) {
                ctx.direction = 'ltr';
                ctx.globalAlpha = 0.78;
                ctx.font = `500 ${Math.max(8.5, Math.min(10.5, nameFontSize - 2))}px ${FONT_FAMILY}`;
                const rotTag = item.rotation ? ` · ${item.rotation}°` : '';
                const dimsText = `${eff.width}×${eff.height}${rotTag}`;
                ctx.fillText(truncateText(ctx, dimsText, w - 10), x + w / 2, y + h / 2 + 8.5);
                ctx.globalAlpha = 1;
            }
        }

        // Lock indicator badge for fixed furniture
        if (item.isFixed && w >= 20 && h >= 20) {
            ctx.direction = 'ltr';
            ctx.font = '10px Arial';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText('🔒', x + 5, y + 4);
        }

        ctx.restore();
        ctx.restore();
    }

    _drawWallDistances(ctx, item, room, m) {
        const b = getFurnitureBounds(item);
        const d = computeWallDistances(item, room);
        const { offsetX, offsetY, scale, roomPxW, roomPxH } = m;

        const leftPx = offsetX + b.left * scale;
        const rightPx = offsetX + b.right * scale;
        const topPx = offsetY + b.top * scale;
        const bottomPx = offsetY + b.bottom * scale;
        const cxPx = offsetX + b.cx * scale;
        const cyPx = offsetY + b.cy * scale;

        ctx.save();
        ctx.strokeStyle = 'rgba(29, 91, 121, 0.52)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);

        const lines = [];
        if (d.left >= 1) {
            lines.push({ x1: offsetX, y1: cyPx, x2: leftPx, y2: cyPx, label: formatCm(d.left) });
        }
        if (d.right >= 1) {
            lines.push({ x1: rightPx, y1: cyPx, x2: offsetX + roomPxW, y2: cyPx, label: formatCm(d.right) });
        }
        if (d.top >= 1) {
            lines.push({ x1: cxPx, y1: offsetY, x2: cxPx, y2: topPx, label: formatCm(d.top) });
        }
        if (d.bottom >= 1) {
            lines.push({ x1: cxPx, y1: bottomPx, x2: cxPx, y2: offsetY + roomPxH, label: formatCm(d.bottom) });
        }

        ctx.beginPath();
        for (const l of lines) {
            ctx.moveTo(l.x1, l.y1);
            ctx.lineTo(l.x2, l.y2);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw compact clearance badges only when segment is long enough
        for (const l of lines) {
            const len = Math.hypot(l.x2 - l.x1, l.y2 - l.y1);
            if (len < 34) continue;
            const mx = (l.x1 + l.x2) / 2;
            const my = (l.y1 + l.y2) / 2;
            this._drawBadge(ctx, mx, my, l.label, '#FFFFFF', '#1D5B79', 'rgba(29, 91, 121, 0.25)', 10);
        }

        ctx.restore();
    }

    _drawGuides(ctx, guides, m) {
        const { offsetX, offsetY, scale } = m;
        ctx.save();
        ctx.strokeStyle = '#C86D51';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (const g of guides) {
            if (g.axis === 'x') {
                const x = offsetX + g.posCm * scale;
                ctx.moveTo(x, offsetY + g.startCm * scale);
                ctx.lineTo(x, offsetY + g.endCm * scale);
            } else {
                const y = offsetY + g.posCm * scale;
                ctx.moveTo(offsetX + g.startCm * scale, y);
                ctx.lineTo(offsetX + g.endCm * scale, y);
            }
        }
        ctx.stroke();
        ctx.restore();
    }

    _drawMeasurement(ctx, state, measurement, m) {
        const { offsetX, offsetY, scale } = m;

        let x1Cm, y1Cm, x2Cm, y2Cm, label;
        if (measurement.type === 'furniture' && measurement.firstId && measurement.secondId) {
            const a = state.furniture.find(f => f.id === measurement.firstId);
            const b = state.furniture.find(f => f.id === measurement.secondId);
            if (!a || !b) return;
            const dist = computeFurnitureDistance(a, b);
            x1Cm = dist.x1;
            y1Cm = dist.y1;
            x2Cm = dist.x2;
            y2Cm = dist.y2;
            label = dist.overlapping
                ? 'חפיפה (0 ס"מ)'
                : (dist.edgeDistance === 0 ? 'צמודים (0 ס"מ)' : formatDistanceLabel(dist.edgeDistance));
        } else if (measurement.type === 'points' && measurement.p1 && measurement.p2) {
            const dist = computePointDistance(measurement.p1, measurement.p2);
            x1Cm = measurement.p1.x;
            y1Cm = measurement.p1.y;
            x2Cm = measurement.p2.x;
            y2Cm = measurement.p2.y;
            label = formatDistanceLabel(dist.distance);
        } else {
            return;
        }

        const x1 = offsetX + x1Cm * scale;
        const y1 = offsetY + y1Cm * scale;
        const x2 = offsetX + x2Cm * scale;
        const y2 = offsetY + y2Cm * scale;

        ctx.save();
        ctx.strokeStyle = '#C86D51';
        ctx.fillStyle = '#C86D51';
        ctx.lineWidth = 2.2;

        // Main dimension line
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Perpendicular end-ticks when line has length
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

        // Endpoint dots
        for (const [px, py] of [[x1, y1], [x2, y2]]) {
            ctx.beginPath();
            ctx.arc(px, py, 3.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.strokeStyle = '#C86D51';
            ctx.lineWidth = 2.2;
        }

        const mx = (x1 + x2) / 2;
        const my = (y1 + y2) / 2;
        const badgeY = len < 20 ? my - 18 : my;
        this._drawBadge(ctx, mx, badgeY, label, '#C86D51', '#FFFFFF', '#A9553B', 11.5);
        ctx.restore();
    }

    _drawBadge(ctx, cx, cy, text, bgColor, fgColor, borderColor, fontSize = 11) {
        ctx.save();
        ctx.direction = 'rtl';
        ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
        const metrics = ctx.measureText(text);
        const padX = 7;
        const w = metrics.width + padX * 2;
        const h = fontSize + 9;
        const x = cx - w / 2;
        const y = cy - h / 2;

        ctx.fillStyle = bgColor;
        drawRoundedRect(ctx, x, y, w, h, h / 2);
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

    exportPng(state) {
        const room = state.room;
        const exportScale = Math.max(2, Math.min(3, 1200 / Math.max(room.width, room.height)));
        const pad = 52;
        const roomPxW = Math.round(room.width * exportScale);
        const roomPxH = Math.round(room.height * exportScale);
        const cssWidth = roomPxW + pad * 2;
        const cssHeight = roomPxH + pad * 2 + 18;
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
        const footer = `מסדר החדר · ${room.width}×${room.height} ס"מ (${areaSqm} מ"ר) · ${state.furniture.length} רהיטים`;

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
}
