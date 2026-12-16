export interface StatusDefinition {
  id: string;
  name: string;
  color: string;
  isDefaultUnstarted?: boolean;
  isFinalCompleted?: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ArcGeometry {
  cx: number;
  cy: number;
  r: number;
  startAngle: number; // radians CCW
  endAngle: number;   // radians CCW
}

export type PipeEntityType = 'LINE' | 'LWPOLYLINE' | 'POLYLINE' | 'ARC';

export interface PipeElement {
  id: string;
  handle?: string;
  type: PipeEntityType;
  layer: string;
  /** Tessellated polyline points for fast rendering & hit-testing */
  points: Point2D[];
  /** Original arc metadata if entity is ARC */
  arc?: ArcGeometry;
  closed?: boolean;
  /** Exact geometric length in drawing units */
  lengthRaw: number;
  statusId: string;
  code: string;
  diameter: string;
  notes: string;
  updatedAt?: string;
  bbox: BoundingBox;
  midpoint: Point2D;
}

export interface AnnotationEntity {
  id: string;
  type: 'TEXT' | 'MTEXT' | 'CIRCLE';
  layer: string;
  x: number;
  y: number;
  text?: string;
  height?: number;
  radius?: number;
  color?: string;
}

export type LayerClassificationSource = 'auto' | 'manual';

export interface LayerKeywordSettings {
  pipeKeywords: string[];
  excludeKeywords: string[];
}

export interface DxfLayer {
  name: string;
  color: string;
  visible: boolean;
  isReference: boolean;
  entityCount: number;
  classificationSource?: LayerClassificationSource;
  matchedKeyword?: string;
}

export type DrawingUnit = 'm' | 'cm' | 'mm' | 'km' | 'ft' | 'in' | 'unit';

export interface ProjectMeta {
  projectName: string;
  projectCode: string;
  clientName: string;
  contractorName: string;
  engineerName: string;
  fileName: string;
  drawingUnit: DrawingUnit;
  unitScaleToMeters: number;
  savedAt: string;
}

export interface ProjectState {
  version: number;
  meta: ProjectMeta;
  originOffset?: Point2D;
  layerKeywordSettings?: LayerKeywordSettings;
  statuses: StatusDefinition[];
  layers: Record<string, DxfLayer>;
  elements: PipeElement[];
  annotations: AnnotationEntity[];
  bounds: BoundingBox;
}

export interface StatusStat {
  status: StatusDefinition;
  count: number;
  lengthMeters: number;
  countPercent: number;
  lengthPercent: number;
}

export interface DashboardSummary {
  totalCount: number;
  totalLengthMeters: number;
  startedCount: number;
  startedLengthMeters: number;
  startedPercent: number;
  completedCount: number;
  completedLengthMeters: number;
  completedPercent: number;
  stats: StatusStat[];
}
