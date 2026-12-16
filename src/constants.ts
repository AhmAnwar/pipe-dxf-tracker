import type { DrawingUnit, LayerKeywordSettings, StatusDefinition } from './types';

export const DEFAULT_STATUSES: StatusDefinition[] = [
  {
    id: 'unstarted',
    name: 'Not Started',
    color: '#9E9E9E',
    isDefaultUnstarted: true,
  },
  {
    id: 'excavation',
    name: 'Excavation',
    color: '#D97706',
  },
  {
    id: 'installation',
    name: 'Installation',
    color: '#2563EB',
  },
  {
    id: 'backfilling',
    name: 'Backfilling',
    color: '#EAB308',
  },
  {
    id: 'testing',
    name: 'Testing',
    color: '#16A34A',
    isFinalCompleted: true,
  },
];

export const DEFAULT_PIPE_KEYWORDS: string[] = [
  'PIPE',
  'NET',
  'WATER',
  'SEWER',
  'FORCE',
  'MAIN',
  'IRRIG',
  'DRAIN',
  'UPVC',
  'HDPE',
  'GRP',
  'DI',
  'FF',
];

export const DEFAULT_EXCLUDE_KEYWORDS: string[] = [
  'ROAD',
  'CURB',
  'BLDG',
  'BUILD',
  'TEXT',
  'DIM',
  'TITLE',
  'BORDER',
  'FRAME',
  'HATCH',
  'CONTOUR',
  'MH',
  'MANHOLE',
  'GRID',
  'AXIS',
];

export const DEFAULT_LAYER_KEYWORD_SETTINGS: LayerKeywordSettings = {
  pipeKeywords: [...DEFAULT_PIPE_KEYWORDS],
  excludeKeywords: [...DEFAULT_EXCLUDE_KEYWORDS],
};

export const DRAWING_UNITS: Record<
  DrawingUnit,
  { label: string; shortLabel: string; scaleToMeters: number }
> = {
  m: { label: 'Meters (m)', shortLabel: 'm', scaleToMeters: 1 },
  cm: { label: 'Centimeters (cm)', shortLabel: 'cm', scaleToMeters: 0.01 },
  mm: { label: 'Millimeters (mm)', shortLabel: 'mm', scaleToMeters: 0.001 },
  km: { label: 'Kilometers (km)', shortLabel: 'km', scaleToMeters: 1000 },
  ft: { label: 'Feet (ft)', shortLabel: 'ft', scaleToMeters: 0.3048 },
  in: { label: 'Inches (in)', shortLabel: 'in', scaleToMeters: 0.0254 },
  unit: { label: 'Drawing Units (1:1 m)', shortLabel: 'm', scaleToMeters: 1 },
};

// Keep storage keys unchanged so previously saved browser data is preserved
export const LOCAL_STORAGE_KEY = 'pipe_dxf_tracker_project_v1';
export const KEYWORDS_STORAGE_KEY = 'pipe_dxf_tracker_keywords_v1';
export const LAYER_CLASSIFICATIONS_STORAGE_KEY = 'pipe_dxf_tracker_layer_classifications_v1';
export const THEME_STORAGE_KEY = 'pipe_dxf_tracker_theme_v1';
