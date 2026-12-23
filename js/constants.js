export const STORAGE_KEY = 'room-organizer:state:v3';
export const LEGACY_STORAGE_KEY = 'room-organizer:state:v2';
export const SCHEMA_VERSION = 3;

export const DEFAULT_ROOM = { width: 400, height: 300 };
export const DEFAULT_ROOM_NAME = 'חדר ראשי';
export const ROOM_LIMITS = { min: 50, max: 2000 };
export const FURNITURE_LIMITS = { min: 5, max: 2000 };

export const CUTOUT_CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];

export const ROOM_PADDING = 48;
export const MAX_HISTORY = 50;

export const GRID_SNAP_OPTIONS = [1, 5, 10, 25];
export const DEFAULT_SETTINGS = {
    snapEnabled: true,
    gridSnapCm: 5,
    showWallDistances: true,
    referenceVisible: true,
    backgroundOpacity: 0.35,
    backgroundFit: 'contain'
};

export const HOUSE_ELEMENT_LIMITS = {
    minLength: 20,
    minThickness: 5,
    maxThickness: 60,
    defaultWallThickness: 15,
    defaultOpeningThickness: 18
};

export const ROOM_PRESETS = [
    { id: 'living', name: 'סלון', width: 500, height: 400, kind: 'room' },
    { id: 'bedroom', name: 'חדר שינה', width: 360, height: 320, kind: 'room' },
    { id: 'kitchen', name: 'מטבח', width: 350, height: 300, kind: 'room' },
    { id: 'office', name: 'חדר עבודה', width: 300, height: 280, kind: 'room' },
    { id: 'kids', name: 'חדר ילדים', width: 320, height: 300, kind: 'room' },
    { id: 'bath', name: 'אמבטיה', width: 240, height: 200, kind: 'room' },
    { id: 'hallway', name: 'מסדרון', width: 120, height: 380, kind: 'hallway' },
    { id: 'hallway-wide', name: 'מסדרון רוחבי', width: 380, height: 120, kind: 'hallway' },
    { id: 'foyer', name: 'מבואה', width: 200, height: 160, kind: 'hallway' }
];

export const COLOR_SWATCHES = [
    { hex: '#CFDCE6', name: 'תכלת אבן' },
    { hex: '#D4E0D7', name: 'מרווה' },
    { hex: '#EAD5B7', name: 'אלון טבעי' },
    { hex: '#DEC3A5', name: 'אגוז בהיר' },
    { hex: '#D7D0E4', name: 'לבנדר אפור' },
    { hex: '#C4D9EC', name: 'כחול בהיר' },
    { hex: '#E5C5C1', name: 'חימר ורדרד' },
    { hex: '#D3DBB8', name: 'זית רך' },
    { hex: '#DDE0E4', name: 'בטון בהיר' },
    { hex: '#EFE2C2', name: 'פשתן' }
];

export const COLOR_PALETTE = COLOR_SWATCHES.map(c => c.hex);

export const CATEGORIES = [
    { id: 'living', label: 'סלון', color: '#CFDCE6' },
    { id: 'bedroom', label: 'חדר שינה', color: '#D7D0E4' },
    { id: 'kitchen', label: 'מטבח / אוכל', color: '#EAD5B7' },
    { id: 'office', label: 'משרד', color: '#C4D9EC' },
    { id: 'storage', label: 'אחסון', color: '#DEC3A5' },
    { id: 'bath', label: 'אמבטיה', color: '#D4E0D7' }
];

export const DEFAULT_FIXED_COLOR = '#C7B8A6';
export const DEFAULT_FURNITURE_NAME = 'רהיט';

export const FURNITURE_PRESETS = {
    furniture: [
        { id: 'sofa', name: 'ספה', width: 220, height: 90, color: '#CFDCE6', category: 'living', shape: 'sofa', icon: 'preset-sofa', isFixed: false },
        { id: 'corner-sofa', name: 'ספה פינתית', width: 250, height: 190, color: '#CFDCE6', category: 'living', shape: 'corner-sofa', icon: 'preset-corner-sofa', isFixed: false, cutout: { corner: 'bottom-right', width: 155, height: 100 } },
        { id: 'armchair', name: 'כורסה', width: 85, height: 85, color: '#CFDCE6', category: 'living', shape: 'armchair', icon: 'preset-armchair', isFixed: false },
        { id: 'coffee-table', name: 'שולחן קפה', width: 110, height: 60, color: '#EAD5B7', category: 'living', shape: 'table', icon: 'preset-table', isFixed: false },
        { id: 'dining-table', name: 'שולחן אוכל', width: 160, height: 90, color: '#DEC3A5', category: 'kitchen', shape: 'table', icon: 'preset-table', isFixed: false },
        { id: 'bed-double', name: 'מיטה זוגית', width: 160, height: 200, color: '#D7D0E4', category: 'bedroom', shape: 'bed-double', icon: 'preset-bed-double', isFixed: false },
        { id: 'bed-single', name: 'מיטת יחיד', width: 90, height: 200, color: '#D7D0E4', category: 'bedroom', shape: 'bed-single', icon: 'preset-bed-single', isFixed: false },
        { id: 'desk', name: 'שולחן עבודה', width: 140, height: 70, color: '#C4D9EC', category: 'office', shape: 'desk', icon: 'preset-desk', isFixed: false },
        { id: 'l-desk', name: 'שולחן פינתי', width: 160, height: 140, color: '#C4D9EC', category: 'office', shape: 'l-desk', icon: 'preset-l-desk', isFixed: false, cutout: { corner: 'bottom-left', width: 90, height: 75 } },
        { id: 'wardrobe', name: 'ארון', width: 160, height: 60, color: '#DEC3A5', category: 'storage', shape: 'wardrobe', icon: 'preset-wardrobe', isFixed: false },
        { id: 'nightstand', name: 'שידה', width: 50, height: 45, color: '#DEC3A5', category: 'bedroom', shape: 'table', icon: 'preset-nightstand', isFixed: false },
        { id: 'rug', name: 'שטיח', width: 200, height: 300, color: '#EFE2C2', category: 'living', shape: 'rug', icon: 'preset-rug', isFixed: false }
    ],
    fixtures: [
        { id: 'door', name: 'דלת', width: 80, height: 80, color: '#E8E3DC', category: '', shape: 'door', icon: 'preset-door', isFixed: true },
        { id: 'window', name: 'חלון', width: 120, height: 15, color: '#D6E8F5', category: '', shape: 'window', icon: 'preset-window', isFixed: true },
        { id: 'column', name: 'עמוד', width: 30, height: 30, color: '#C8CFD6', category: '', shape: 'column', icon: 'preset-column', isFixed: true }
    ]
};
