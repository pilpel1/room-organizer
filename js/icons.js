/**
 * Unified crisp stroke SVG icon library (24x24 viewBox, 1.75 stroke weight).
 * Zero OS emojis anywhere in the UI.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export const ICONS = {
    // Minimal architectural drafting emblem (no rounded square wrapper)
    logo: '<path d="M4 4h16v16H4z"/><path d="M4 12h8"/><path d="M12 4v8"/><path d="M16 16h.01" stroke-width="2.5"/>',
    select: '<path d="M5 3l14 9-6 1.5L9.5 20 5 3z"/>',
    measure: '<path d="M3 15l12-12 6 6-12 12H3v-6z"/><path d="M10 8l2 2"/><path d="M13 5l2 2"/><path d="M7 11l2 2"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    magnet: '<path d="M6 4v7a6 6 0 0 0 12 0V4"/><path d="M6 8h4"/><path d="M14 8h4"/>',
    rulers: '<path d="M4 20L20 4"/><path d="M4 4h6"/><path d="M4 4v6"/><path d="M20 20h-6"/><path d="M20 20v-6"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    layers: '<path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z"/><path d="M3 12.5l9 4.5 9-4.5"/><path d="M3 17l9 4.5 9-4.5"/>',
    download: '<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    upload: '<path d="M12 15V3"/><path d="M7 8l5-5 5 5"/><path d="M5 20h14"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.9 8.4 2 12 2 12s3.6 7 10 7a10.4 10.4 0 0 0 5.4-1.5"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2.1-2.4 3.6"/><path d="M12 17.5h.01" stroke-width="2.4"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    maximize: '<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>',
    rotateCw: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    rotateCcw: '<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    bringFront: '<path d="M12 18V7"/><path d="M7 12l5-5 5 5"/><path d="M5 4h14"/>',
    bringForward: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
    sendBackward: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
    sendBack: '<path d="M12 6v11"/><path d="M7 12l5 5 5-5"/><path d="M5 20h14"/>',
    chevronUp: '<path d="M6 15l6-6 6 6"/>',
    chevronDown: '<path d="M6 9l6 6 6-6"/>',
    close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    grip: '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
    tableImport: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18"/><path d="M9 10v10"/>',
    check: '<path d="M5 13l4 4L19 7"/>',
    sliders: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--bg-surface, #fff)"/><circle cx="15" cy="12" r="2" fill="var(--bg-surface, #fff)"/><circle cx="8" cy="18" r="2" fill="var(--bg-surface, #fff)"/>',
    dimensions: '<path d="M3 9V5h4"/><path d="M17 5h4v4"/><path d="M21 15v4h-4"/><path d="M7 19H3v-4"/><path d="M7 12h10"/>',
    menu: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
    home: '<path d="M3 10.5L12 3l9 7.5"/><path d="M5 9.5V20h14V9.5"/><path d="M9 20v-6h6v6"/>',
    group: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1" stroke-dasharray="2.5 2"/>',
    ungroup: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M16 4h4v4"/><path d="M8 20H4v-4"/>',
    cornerCut: '<path d="M4 4h16v7h-9v9H4z"/><path d="M14 14l6 6" stroke-dasharray="2 2"/>',
    drawSpace: '<rect x="3" y="5" width="14" height="14" rx="1" stroke-dasharray="3 2"/><path d="M18 3v6"/><path d="M15 6h6"/>',
    wall: '<path d="M5 19L19 5" stroke-width="2.5"/><circle cx="5" cy="19" r="2" fill="currentColor"/><circle cx="19" cy="5" r="2" fill="currentColor"/>',
    opening: '<path d="M3 12h4"/><path d="M17 12h4"/><path d="M7 9v6"/><path d="M17 9v6"/><path d="M10 12h4" stroke-dasharray="2 2"/>',
    chevronLeft: '<path d="M15 6l-6 6 6 6"/>',
    chevronRight: '<path d="M9 6l6 6-6 6"/>',

    // Architectural furniture & fixture mini-symbols
    'preset-sofa': '<path d="M4 10V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3"/><path d="M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3v-5z"/><path d="M5 17v2"/><path d="M19 17v2"/>',
    'preset-corner-sofa': '<path d="M3 5h18v6h-10v8H3z"/><path d="M3 8h18"/><path d="M6 8v11"/><path d="M11 8v3"/>',
    'preset-armchair': '<path d="M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3"/><path d="M4 12a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v5H4v-5z"/><path d="M6 17v2"/><path d="M18 17v2"/>',
    'preset-bed-double': '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 11h18"/><path d="M6 7h4v2.5H6z"/><path d="M14 7h4v2.5h-4z"/>',
    'preset-bed-single': '<rect x="6" y="4" width="12" height="16" rx="1.5"/><path d="M6 10h12"/><path d="M8.5 6h7v2.5h-7z"/>',
    'preset-table': '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M7 6v12" stroke-opacity="0.45"/><path d="M17 6v12" stroke-opacity="0.45"/>',
    'preset-desk': '<rect x="3" y="7" width="18" height="10" rx="1"/><path d="M15 7v10"/><path d="M17 11h2"/><path d="M17 14h2"/>',
    'preset-l-desk': '<path d="M3 5h18v14h-7v-8H3z"/><path d="M14 14h7"/><path d="M14 11h7"/>',
    'preset-wardrobe': '<rect x="4" y="5" width="16" height="14" rx="1"/><path d="M12 5v14"/><path d="M10 11v2"/><path d="M14 11v2"/>',
    'preset-nightstand': '<rect x="6" y="5" width="12" height="14" rx="1.5"/><path d="M6 11h12"/><path d="M10 8h4"/><path d="M10 15h4"/>',
    'preset-rug': '<rect x="3" y="6" width="18" height="12" rx="1"/><rect x="6" y="9" width="12" height="6" stroke-dasharray="2 2"/>',
    'preset-door': '<path d="M5 19V5"/><path d="M5 5a14 14 0 0 1 14 14" stroke-dasharray="2.5 2.5"/><path d="M5 19h14"/>',
    'preset-window': '<rect x="3" y="9" width="18" height="6"/><path d="M3 12h18"/>',
    'preset-column': '<rect x="6" y="6" width="12" height="12"/><path d="M6 6l12 12"/><path d="M18 6L6 18"/>'
};

export function createIcon(name, size = 16, className = '') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);
    svg.innerHTML = ICONS[name] || '';
    return svg;
}
