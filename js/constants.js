export const STORAGE_KEY = 'room-organizer:state:v2';
export const SCHEMA_VERSION = 2;

export const DEFAULT_ROOM = { width: 400, height: 300 };
export const ROOM_LIMITS = { min: 50, max: 2000 };
export const FURNITURE_LIMITS = { min: 5, max: 2000 };

export const ROOM_PADDING = 44;
export const MAX_HISTORY = 50;

export const GRID_SNAP_OPTIONS = [1, 5, 10, 25];
export const DEFAULT_SETTINGS = {
    snapEnabled: true,
    gridSnapCm: 5,
    showWallDistances: true
};

export const COLOR_PALETTE = [
    '#C9D6DF',
    '#D8E2DC',
    '#F3D5B5',
    '#E6CCB2',
    '#D6CEEB',
    '#BDE0FE',
    '#E8C5C5',
    '#D4DDB7',
    '#E2DFD7',
    '#F4DFB6'
];

export const CATEGORIES = [
    { id: 'living', label: 'סלון', color: '#C9D6DF' },
    { id: 'bedroom', label: 'חדר שינה', color: '#D6CEEB' },
    { id: 'kitchen', label: 'מטבח / אוכל', color: '#F3D5B5' },
    { id: 'office', label: 'משרד', color: '#BDE0FE' },
    { id: 'storage', label: 'אחסון', color: '#E6CCB2' },
    { id: 'bath', label: 'אמבטיה', color: '#D8E2DC' }
];

export const DEFAULT_FIXED_COLOR = '#8B5A3C';
export const DEFAULT_FURNITURE_NAME = 'רהיט';
