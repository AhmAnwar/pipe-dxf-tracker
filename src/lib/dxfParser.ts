import type {
  AnnotationEntity,
  BoundingBox,
  DrawingUnit,
  DxfLayer,
  PipeElement,
  Point2D,
} from '../types';
import { DRAWING_UNITS } from '../constants';

interface DxfPair {
  code: number;
  value: string;
}

export interface ParsedDxfResult {
  elements: PipeElement[];
  annotations: AnnotationEntity[];
  layers: Record<string, DxfLayer>;
  bounds: BoundingBox;
  detectedUnit: DrawingUnit;
  stats: {
    lineCount: number;
    lwPolylineCount: number;
    polylineCount: number;
    arcCount: number;
    annotationCount: number;
  };
}

/** AutoCAD Color Index (ACI) partial lookup for standard layer colors */
const ACI_COLORS: Record<number, string> = {
  1: '#EF4444', // Red
  2: '#EAB308', // Yellow
  3: '#22C55E', // Green
  4: '#06B6D4', // Cyan
  5: '#3B82F6', // Blue
  6: '#D946EF', // Magenta
  7: '#64748B', // White/Black adaptive
  8: '#6B7280', // Dark gray
  9: '#94A3B8', // Light gray
  30: '#F97316', // Orange
  40: '#F59E0B',
  94: '#10B981',
  140: '#0EA5E9',
  250: '#475569',
  252: '#94A3B8',
};

function aciToHex(aci: number | undefined): string {
  if (!aci) return '#64748B';
  const abs = Math.abs(aci);
  if (ACI_COLORS[abs]) return ACI_COLORS[abs];
  const hue = (abs * 37) % 360;
  return `hsl(${hue}, 65%, 52%)`;
}

function insunitsToDrawingUnit(insunits: number | undefined): DrawingUnit {
  switch (insunits) {
    case 1:
      return 'in';
    case 2:
      return 'ft';
    case 4:
      return 'mm';
    case 5:
      return 'cm';
    case 6:
      return 'm';
    case 7:
      return 'km';
    default:
      return 'm';
  }
}

function parsePairs(content: string): DxfPair[] {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs: DxfPair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    pairs.push({ code, value: lines[i + 1].trim() });
  }
  return pairs;
}

function computeBBox(points: Point2D[]): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  }
  return { minX, minY, maxX, maxY };
}

function computePolylineMidpoint(points: Point2D[], totalLength: number): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1 || totalLength <= 1e-9) return points[0];
  const half = totalLength / 2;
  let acc = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    const segLen = Math.hypot(dx, dy);
    if (acc + segLen >= half && segLen > 1e-9) {
      const t = (half - acc) / segLen;
      return {
        x: points[i].x + dx * t,
        y: points[i].y + dy * t,
      };
    }
    acc += segLen;
  }
  return points[Math.floor(points.length / 2)];
}

/**
 * Tessellate a segment between p1 and p2 with DXF bulge factor.
 * Returns intermediate+end points and exact arc length.
 */
function tessellateBulgeSegment(
  p1: Point2D,
  p2: Point2D,
  bulge: number
): { pts: Point2D[]; length: number } {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-9 || Math.abs(bulge) < 1e-6) {
    return { pts: [p2], length: chord };
  }

  const theta = 4 * Math.atan(bulge); // signed included angle
  const absTheta = Math.abs(theta);
  const sinHalf = Math.sin(absTheta / 2);
  if (sinHalf < 1e-9) {
    return { pts: [p2], length: chord };
  }
  const radius = chord / (2 * sinHalf);
  const exactLength = radius * absTheta;

  // Distance from chord midpoint to center
  const sagittaSign = bulge > 0 ? 1 : -1;
  const d = (chord / 2) * (1 / Math.tan(absTheta / 2));
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  // Normal to chord (CCW)
  const nx = -dy / chord;
  const ny = dx / chord;
  const cx = mx + sagittaSign * d * nx;
  const cy = my + sagittaSign * d * ny;

  const startAngle = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(8, Math.min(48, Math.ceil((absTheta / (Math.PI * 2)) * 48)));
  const pts: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const angle = startAngle + theta * t;
    pts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return { pts, length: exactLength };
}

function buildPolylinePointsAndLength(
  vertices: Array<{ x: number; y: number; bulge: number }>,
  closed: boolean
): { points: Point2D[]; length: number } {
  if (vertices.length === 0) return { points: [], length: 0 };
  if (vertices.length === 1) return { points: [{ x: vertices[0].x, y: vertices[0].y }], length: 0 };

  const points: Point2D[] = [{ x: vertices[0].x, y: vertices[0].y }];
  let totalLength = 0;
  const segCount = closed ? vertices.length : vertices.length - 1;

  for (let i = 0; i < segCount; i++) {
    const v1 = vertices[i];
    const v2 = vertices[(i + 1) % vertices.length];
    const { pts, length } = tessellateBulgeSegment(
      { x: v1.x, y: v1.y },
      { x: v2.x, y: v2.y },
      v1.bulge
    );
    points.push(...pts);
    totalLength += length;
  }

  return { points, length: totalLength };
}

function tessellateArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): { points: Point2D[]; length: number; startAngle: number; endAngle: number } {
  const startAngle = (startDeg * Math.PI) / 180;
  let endAngle = (endDeg * Math.PI) / 180;
  let sweep = endAngle - startAngle;
  while (sweep <= 0) sweep += Math.PI * 2;
  if (sweep > Math.PI * 2 + 1e-6) sweep = sweep % (Math.PI * 2);
  endAngle = startAngle + sweep;

  const length = r * sweep;
  const steps = Math.max(12, Math.min(72, Math.ceil((sweep / (Math.PI * 2)) * 72)));
  const points: Point2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (sweep * i) / steps;
    points.push({
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
    });
  }
  return { points, length, startAngle, endAngle };
}

function cleanDxfText(raw: string): string {
  return raw
    .replace(/\\P/gi, ' ')
    .replace(/\{\\[^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .trim();
}

function guessReferenceLayer(layerName: string): boolean {
  const lower = layerName.toLowerCase();
  const refKeywords = [
    'bldg',
    'building',
    'road',
    'street',
    'curb',
    'pavement',
    'text',
    'anno',
    'label',
    'dim',
    'title',
    'border',
    'frame',
    'grid',
    'hatch',
    'tree',
    'landscape',
    'مباني',
    'طرق',
    'شوارع',
    'نصوص',
    'ابعاد',
    'اطار',
  ];
  return refKeywords.some((kw) => lower.includes(kw));
}

export function parseDxfString(
  dxfContent: string,
  defaultStatusId: string
): ParsedDxfResult {
  const pairs = parsePairs(dxfContent);
  const layers: Record<string, DxfLayer> = {
    '0': {
      name: '0',
      color: '#64748B',
      visible: true,
      isReference: false,
      entityCount: 0,
    },
  };

  let detectedInsunits: number | undefined;
  const elements: PipeElement[] = [];
  const annotations: AnnotationEntity[] = [];

  let lineCount = 0;
  let lwPolylineCount = 0;
  let polylineCount = 0;
  let arcCount = 0;

  let i = 0;
  let currentSection = '';

  const ensureLayer = (name: string): DxfLayer => {
    const cleanName = name || '0';
    if (!layers[cleanName]) {
      layers[cleanName] = {
        name: cleanName,
        color: '#64748B',
        visible: true,
        isReference: guessReferenceLayer(cleanName),
        entityCount: 0,
      };
    }
    return layers[cleanName];
  };

  while (i < pairs.length) {
    const { code, value } = pairs[i];

    if (code === 0 && value === 'SECTION') {
      if (i + 1 < pairs.length && pairs[i + 1].code === 2) {
        currentSection = pairs[i + 1].value.toUpperCase();
        i += 2;
        continue;
      }
    }

    if (code === 0 && value === 'ENDSEC') {
      currentSection = '';
      i += 1;
      continue;
    }

    // Parse HEADER ($INSUNITS)
    if (currentSection === 'HEADER') {
      if (code === 9 && value === '$INSUNITS') {
        if (i + 1 < pairs.length && pairs[i + 1].code === 70) {
          detectedInsunits = parseInt(pairs[i + 1].value, 10);
          i += 2;
          continue;
        }
      }
      i += 1;
      continue;
    }

    // Parse TABLES -> LAYER
    if (currentSection === 'TABLES') {
      if (code === 0 && value === 'LAYER') {
        i += 1;
        let layerName = '';
        let aci = 7;
        let flags = 0;
        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 2) layerName = p.value;
          else if (p.code === 62) aci = parseInt(p.value, 10);
          else if (p.code === 70) flags = parseInt(p.value, 10);
          i += 1;
        }
        if (layerName) {
          const isOffOrFrozen = aci < 0 || (flags & 1) !== 0;
          layers[layerName] = {
            name: layerName,
            color: aciToHex(aci),
            visible: !isOffOrFrozen,
            isReference: guessReferenceLayer(layerName),
            entityCount: layers[layerName]?.entityCount ?? 0,
          };
        }
        continue;
      }
      i += 1;
      continue;
    }

    // Parse ENTITIES section only (ignore BLOCKS definitions)
    if (currentSection === 'ENTITIES' && code === 0) {
      const entityType = value.toUpperCase();
      i += 1;

      if (entityType === 'LINE') {
        let layer = '0';
        let handle: string | undefined;
        let x1 = 0,
          y1 = 0,
          x2 = 0,
          y2 = 0;
        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 8) layer = p.value;
          else if (p.code === 5) handle = p.value;
          else if (p.code === 10) x1 = parseFloat(p.value) || 0;
          else if (p.code === 20) y1 = parseFloat(p.value) || 0;
          else if (p.code === 11) x2 = parseFloat(p.value) || 0;
          else if (p.code === 21) y2 = parseFloat(p.value) || 0;
          i += 1;
        }
        const lengthRaw = Math.hypot(x2 - x1, y2 - y1);
        if (lengthRaw > 1e-6) {
          const pts = [
            { x: x1, y: y1 },
            { x: x2, y: y2 },
          ];
          const lyr = ensureLayer(layer);
          lyr.entityCount += 1;
          lineCount += 1;
          const idx = elements.length + 1;
          elements.push({
            id: `P-${String(idx).padStart(4, '0')}`,
            handle,
            type: 'LINE',
            layer: lyr.name,
            points: pts,
            lengthRaw,
            statusId: defaultStatusId,
            code: `L-${String(idx).padStart(3, '0')}`,
            diameter: '',
            notes: '',
            bbox: computeBBox(pts),
            midpoint: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
          });
        }
        continue;
      }

      if (entityType === 'LWPOLYLINE') {
        let layer = '0';
        let handle: string | undefined;
        let closed = false;
        const vertices: Array<{ x: number; y: number; bulge: number }> = [];
        let currentVertex: { x: number; y: number; bulge: number } | null = null;

        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 8) layer = p.value;
          else if (p.code === 5) handle = p.value;
          else if (p.code === 70) {
            const flags = parseInt(p.value, 10) || 0;
            closed = (flags & 1) !== 0;
          } else if (p.code === 10) {
            if (currentVertex) vertices.push(currentVertex);
            currentVertex = { x: parseFloat(p.value) || 0, y: 0, bulge: 0 };
          } else if (p.code === 20 && currentVertex) {
            currentVertex.y = parseFloat(p.value) || 0;
          } else if (p.code === 42 && currentVertex) {
            currentVertex.bulge = parseFloat(p.value) || 0;
          }
          i += 1;
        }
        if (currentVertex) vertices.push(currentVertex);

        const { points, length } = buildPolylinePointsAndLength(vertices, closed);
        if (points.length >= 2 && length > 1e-6) {
          const lyr = ensureLayer(layer);
          lyr.entityCount += 1;
          lwPolylineCount += 1;
          const idx = elements.length + 1;
          elements.push({
            id: `P-${String(idx).padStart(4, '0')}`,
            handle,
            type: 'LWPOLYLINE',
            layer: lyr.name,
            points,
            closed,
            lengthRaw: length,
            statusId: defaultStatusId,
            code: `P-${String(idx).padStart(3, '0')}`,
            diameter: '',
            notes: '',
            bbox: computeBBox(points),
            midpoint: computePolylineMidpoint(points, length),
          });
        }
        continue;
      }

      if (entityType === 'POLYLINE') {
        let layer = '0';
        let handle: string | undefined;
        let closed = false;
        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 8) layer = p.value;
          else if (p.code === 5) handle = p.value;
          else if (p.code === 70) {
            const flags = parseInt(p.value, 10) || 0;
            closed = (flags & 1) !== 0;
          }
          i += 1;
        }

        const vertices: Array<{ x: number; y: number; bulge: number }> = [];
        while (i < pairs.length) {
          if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'VERTEX') {
            i += 1;
            let vx = 0,
              vy = 0,
              vBulge = 0;
            while (i < pairs.length && pairs[i].code !== 0) {
              const p = pairs[i];
              if (p.code === 10) vx = parseFloat(p.value) || 0;
              else if (p.code === 20) vy = parseFloat(p.value) || 0;
              else if (p.code === 42) vBulge = parseFloat(p.value) || 0;
              i += 1;
            }
            vertices.push({ x: vx, y: vy, bulge: vBulge });
          } else if (pairs[i].code === 0 && pairs[i].value.toUpperCase() === 'SEQEND') {
            i += 1;
            while (i < pairs.length && pairs[i].code !== 0) i += 1;
            break;
          } else {
            break;
          }
        }

        const { points, length } = buildPolylinePointsAndLength(vertices, closed);
        if (points.length >= 2 && length > 1e-6) {
          const lyr = ensureLayer(layer);
          lyr.entityCount += 1;
          polylineCount += 1;
          const idx = elements.length + 1;
          elements.push({
            id: `P-${String(idx).padStart(4, '0')}`,
            handle,
            type: 'POLYLINE',
            layer: lyr.name,
            points,
            closed,
            lengthRaw: length,
            statusId: defaultStatusId,
            code: `PL-${String(idx).padStart(3, '0')}`,
            diameter: '',
            notes: '',
            bbox: computeBBox(points),
            midpoint: computePolylineMidpoint(points, length),
          });
        }
        continue;
      }

      if (entityType === 'ARC') {
        let layer = '0';
        let handle: string | undefined;
        let cx = 0,
          cy = 0,
          r = 0,
          startDeg = 0,
          endDeg = 0;
        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 8) layer = p.value;
          else if (p.code === 5) handle = p.value;
          else if (p.code === 10) cx = parseFloat(p.value) || 0;
          else if (p.code === 20) cy = parseFloat(p.value) || 0;
          else if (p.code === 40) r = parseFloat(p.value) || 0;
          else if (p.code === 50) startDeg = parseFloat(p.value) || 0;
          else if (p.code === 51) endDeg = parseFloat(p.value) || 0;
          i += 1;
        }

        if (r > 1e-6) {
          const { points, length, startAngle, endAngle } = tessellateArc(
            cx,
            cy,
            r,
            startDeg,
            endDeg
          );
          const lyr = ensureLayer(layer);
          lyr.entityCount += 1;
          arcCount += 1;
          const idx = elements.length + 1;
          elements.push({
            id: `P-${String(idx).padStart(4, '0')}`,
            handle,
            type: 'ARC',
            layer: lyr.name,
            points,
            arc: { cx, cy, r, startAngle, endAngle },
            lengthRaw: length,
            statusId: defaultStatusId,
            code: `A-${String(idx).padStart(3, '0')}`,
            diameter: '',
            notes: '',
            bbox: computeBBox(points),
            midpoint: computePolylineMidpoint(points, length),
          });
        }
        continue;
      }

      if (entityType === 'CIRCLE') {
        let layer = '0';
        let cx = 0,
          cy = 0,
          r = 0;
        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 8) layer = p.value;
          else if (p.code === 10) cx = parseFloat(p.value) || 0;
          else if (p.code === 20) cy = parseFloat(p.value) || 0;
          else if (p.code === 40) r = parseFloat(p.value) || 0;
          i += 1;
        }
        if (r > 1e-6) {
          const lyr = ensureLayer(layer);
          annotations.push({
            id: `ANN-${annotations.length + 1}`,
            type: 'CIRCLE',
            layer: lyr.name,
            x: cx,
            y: cy,
            radius: r,
            color: lyr.color,
          });
        }
        continue;
      }

      if (entityType === 'TEXT' || entityType === 'MTEXT') {
        let layer = '0';
        let x = 0,
          y = 0,
          height = 2,
          text = '';
        while (i < pairs.length && pairs[i].code !== 0) {
          const p = pairs[i];
          if (p.code === 8) layer = p.value;
          else if (p.code === 10) x = parseFloat(p.value) || 0;
          else if (p.code === 20) y = parseFloat(p.value) || 0;
          else if (p.code === 40) height = parseFloat(p.value) || 2;
          else if (p.code === 1 || p.code === 3) text += p.value;
          i += 1;
        }
        const cleaned = cleanDxfText(text);
        if (cleaned) {
          const lyr = ensureLayer(layer);
          annotations.push({
            id: `ANN-${annotations.length + 1}`,
            type: entityType,
            layer: lyr.name,
            x,
            y,
            height,
            text: cleaned,
            color: lyr.color,
          });
        }
        continue;
      }

      // Skip unsupported entity attributes cleanly
      while (i < pairs.length && pairs[i].code !== 0) {
        i += 1;
      }
      continue;
    }

    i += 1;
  }

  // Compute global bounds across all elements & annotations
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const el of elements) {
    if (el.bbox.minX < minX) minX = el.bbox.minX;
    if (el.bbox.minY < minY) minY = el.bbox.minY;
    if (el.bbox.maxX > maxX) maxX = el.bbox.maxX;
    if (el.bbox.maxY > maxY) maxY = el.bbox.maxY;
  }
  for (const ann of annotations) {
    const r = ann.radius ?? 0;
    if (ann.x - r < minX) minX = ann.x - r;
    if (ann.y - r < minY) minY = ann.y - r;
    if (ann.x + r > maxX) maxX = ann.x + r;
    if (ann.y + r > maxY) maxY = ann.y + r;
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 100;
  }

  const detectedUnit = insunitsToDrawingUnit(detectedInsunits);
  void DRAWING_UNITS[detectedUnit];

  return {
    elements,
    annotations,
    layers,
    bounds: { minX, minY, maxX, maxY },
    detectedUnit,
    stats: {
      lineCount,
      lwPolylineCount,
      polylineCount,
      arcCount,
      annotationCount: annotations.length,
    },
  };
}
