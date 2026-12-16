import type { DrawingUnit, LayerKeywordSettings, StatusDefinition } from './types';

export const DEFAULT_STATUSES: StatusDefinition[] = [
  {
    id: 'unstarted',
    name: 'لم يبدأ / غير محدد',
    color: '#9E9E9E',
    isDefaultUnstarted: true,
  },
  {
    id: 'excavation',
    name: 'الحفر (Excavation)',
    color: '#D97706',
  },
  {
    id: 'installation',
    name: 'التركيب (Installation)',
    color: '#2563EB',
  },
  {
    id: 'backfilling',
    name: 'الردم (Backfilling)',
    color: '#EAB308',
  },
  {
    id: 'testing',
    name: 'الاختبار (Testing)',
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
  m: { label: 'متر (m)', shortLabel: 'م', scaleToMeters: 1 },
  cm: { label: 'سنتيمتر (cm)', shortLabel: 'سم', scaleToMeters: 0.01 },
  mm: { label: 'ملليمتر (mm)', shortLabel: 'مم', scaleToMeters: 0.001 },
  km: { label: 'كيلومتر (km)', shortLabel: 'كم', scaleToMeters: 1000 },
  ft: { label: 'قدم (ft)', shortLabel: 'قدم', scaleToMeters: 0.3048 },
  in: { label: 'بوصة (in)', shortLabel: 'بوصة', scaleToMeters: 0.0254 },
  unit: { label: 'وحدة رسم (1:1 م)', shortLabel: 'م', scaleToMeters: 1 },
};

export const LOCAL_STORAGE_KEY = 'pipe_dxf_tracker_project_v1';
export const KEYWORDS_STORAGE_KEY = 'pipe_dxf_tracker_keywords_v1';
export const LAYER_CLASSIFICATIONS_STORAGE_KEY = 'pipe_dxf_tracker_layer_classifications_v1';
export const THEME_STORAGE_KEY = 'pipe_dxf_tracker_theme_v1';
