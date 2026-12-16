import type {
  AnnotationEntity,
  BoundingBox,
  DrawingUnit,
  DxfLayer,
  PipeElement,
  Point2D,
} from '../types';

export interface ParsedDxfResult {
  elements: PipeElement[];
  annotations: AnnotationEntity[];
  layers: Record<string, DxfLayer>;
  bounds: BoundingBox;
  originOffset: Point2D;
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
  1: '#EF4444',
  2: '#EAB308',
  3: '#22C55E',
  4: '#06B6D4',
  5: '#3B82F6',
  6: '#D946EF',
  7: '#64748B',
  8: '#6B7280',
  9: '#94A3B8',
  30: '#F97316',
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

function computeBBox(points: Point2D[]): BoundingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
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

function isFiniteCoord(v: number): boolean {
  return Number.isFinite(v) && Math.abs(v) < 1e12;
}

function tessellateBulgeSegment(
  p1: Point2D,
  p2: Point2D,
  bulge: number
): { pts: Point2D[]; length: number } {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const chord = Math.hypot(dx, dy);
  if (!Number.isFinite(chord) || chord < 1e-9 || !Number.isFinite(bulge) || Math.abs(bulge) < 1e-6) {
    return { pts: [p2], length: Number.isFinite(chord) ? chord : 0 };
  }

  const theta = 4 * Math.atan(bulge);
  const absTheta = Math.abs(theta);
  const sinHalf = Math.sin(absTheta / 2);
  if (sinHalf < 1e-6) {
    return { pts: [p2], length: chord };
  }
  const radius = chord / (2 * sinHalf);
  const exactLength = radius * absTheta;

  const sagittaSign = bulge > 0 ? 1 : -1;
  const tanHalf = Math.tan(absTheta / 2);
  if (Math.abs(tanHalf) < 1e-6) {
    return { pts: [p2], length: chord };
  }
  const d = (chord / 2) / tanHalf;
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const nx = -dy / chord;
  const ny = dx / chord;
  const cx = mx + sagittaSign * d * nx;
  const cy = my + sagittaSign * d * ny;

  if (!isFiniteCoord(cx) || !isFiniteCoord(cy) || !isFiniteCoord(radius) || !Number.isFinite(exactLength)) {
    return { pts: [p2], length: chord };
  }

  const startAngle = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(6, Math.min(24, Math.ceil((absTheta / (Math.PI * 2)) * 24)));
  const pts: Point2D[] = [];
  for (let i = 1; i <= steps; i++) {
    const angle = startAngle + theta * (i / steps);
    const px = cx + radius * Math.cos(angle);
    const py = cy + radius * Math.sin(angle);
    if (!isFiniteCoord(px) || !isFiniteCoord(py)) {
      return { pts: [p2], length: chord };
    }
    pts.push({ x: px, y: py });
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
    if (Math.abs(v1.bulge) < 1e-6) {
      const len = Math.hypot(v2.x - v1.x, v2.y - v1.y);
      points.push({ x: v2.x, y: v2.y });
      totalLength += len;
    } else {
      const { pts, length } = tessellateBulgeSegment(
        { x: v1.x, y: v1.y },
        { x: v2.x, y: v2.y },
        v1.bulge
      );
      for (let k = 0; k < pts.length; k++) points.push(pts[k]);
      totalLength += length;
    }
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
  const steps = Math.max(8, Math.min(32, Math.ceil((sweep / (Math.PI * 2)) * 32)));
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

/**
 * Computes outlier-resistant bounding box using IQR (Q1..Q3) fences so stray
 * entities at (0,0) or huge dummy frames (even up to ~20% of entities) don't
 * collapse a UTM pipe network.
 */
export function computeRobustBounds(
  elements: PipeElement[],
  annotations: AnnotationEntity[]
): BoundingBox {
  const source: PipeElement[] = elements;
  if (source.length === 0) {
    if (annotations.length === 0) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const a of annotations) {
      if (!isFiniteCoord(a.x) || !isFiniteCoord(a.y)) continue;
      if (a.x < minX) minX = a.x;
      if (a.y < minY) minY = a.y;
      if (a.x > maxX) maxX = a.x;
      if (a.y > maxY) maxY = a.y;
    }
    return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  }

  let rawMinX = Infinity,
    rawMinY = Infinity,
    rawMaxX = -Infinity,
    rawMaxY = -Infinity;

  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < source.length; i++) {
    const el = source[i];
    if (
      !isFiniteCoord(el.bbox.minX) ||
      !isFiniteCoord(el.bbox.minY) ||
      !isFiniteCoord(el.bbox.maxX) ||
      !isFiniteCoord(el.bbox.maxY) ||
      !isFiniteCoord(el.midpoint.x) ||
      !isFiniteCoord(el.midpoint.y)
    ) {
      continue;
    }
    if (el.bbox.minX < rawMinX) rawMinX = el.bbox.minX;
    if (el.bbox.minY < rawMinY) rawMinY = el.bbox.minY;
    if (el.bbox.maxX > rawMaxX) rawMaxX = el.bbox.maxX;
    if (el.bbox.maxY > rawMaxY) rawMaxY = el.bbox.maxY;
    xs.push(el.midpoint.x);
    ys.push(el.midpoint.y);
  }

  if (xs.length === 0) {
    return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  }

  if (xs.length < 10) {
    return { minX: rawMinX, minY: rawMinY, maxX: rawMaxX, maxY: rawMaxY };
  }

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const q1Idx = Math.floor(xs.length * 0.25);
  const q3Idx = Math.min(xs.length - 1, Math.floor(xs.length * 0.75));

  const q1x = xs[q1Idx];
  const q3x = xs[q3Idx];
  const q1y = ys[q1Idx];
  const q3y = ys[q3Idx];

  const iqrX = Math.max(10, q3x - q1x);
  const iqrY = Math.max(10, q3y - q1y);
  const rawSpanX = rawMaxX - rawMinX;
  const rawSpanY = rawMaxY - rawMinY;

  const hasOutlierX = rawSpanX > iqrX * 12;
  const hasOutlierY = rawSpanY > iqrY * 12;

  if (!hasOutlierX && !hasOutlierY) {
    return { minX: rawMinX, minY: rawMinY, maxX: rawMaxX, maxY: rawMaxY };
  }

  const limitMinX = q1x - iqrX * 4;
  const limitMaxX = q3x + iqrX * 4;
  const limitMinY = q1y - iqrY * 4;
  const limitMaxY = q3y + iqrY * 4;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (let i = 0; i < source.length; i++) {
    const el = source[i];
    if (
      isFiniteCoord(el.bbox.minX) &&
      isFiniteCoord(el.bbox.maxX) &&
      el.midpoint.x >= limitMinX &&
      el.midpoint.x <= limitMaxX &&
      el.midpoint.y >= limitMinY &&
      el.midpoint.y <= limitMaxY
    ) {
      if (el.bbox.minX < minX) minX = el.bbox.minX;
      if (el.bbox.minY < minY) minY = el.bbox.minY;
      if (el.bbox.maxX > maxX) maxX = el.bbox.maxX;
      if (el.bbox.maxY > maxY) maxY = el.bbox.maxY;
    }
  }

  return Number.isFinite(minX)
    ? { minX, minY, maxX, maxY }
    : { minX: q1x, minY: q1y, maxX: q3x, maxY: q3y };
}

interface RawBlockEntity {
  type: 'LINE' | 'LWPOLYLINE' | 'ARC';
  layer: string;
  points: Point2D[];
  lengthRaw: number;
}

export function parseDxfString(
  rawDxfContent: string,
  defaultStatusId: string
): ParsedDxfResult {
  const dxfContent = rawDxfContent.charCodeAt(0) === 0xfeff ? rawDxfContent.slice(1) : rawDxfContent;
  const len = dxfContent.length;
  let cursor = 0;

  const nextPair = (): { code: number; value: string } | null => {
    while (cursor < len) {
      let nl1 = dxfContent.indexOf('\n', cursor);
      if (nl1 === -1) nl1 = len;
      const codeStr = dxfContent.slice(cursor, nl1).trim();
      cursor = nl1 + 1;
      if (cursor > len) return null;

      let nl2 = dxfContent.indexOf('\n', cursor);
      if (nl2 === -1) nl2 = len;
      const valStr = dxfContent.slice(cursor, nl2).trim();
      cursor = nl2 + 1;

      const code = parseInt(codeStr, 10);
      if (!Number.isNaN(code)) {
        return { code, value: valStr };
      }
    }
    return null;
  };

  const layers: Record<string, DxfLayer> = {
    '0': {
      name: '0',
      color: '#64748B',
      visible: true,
      isReference: false,
      entityCount: 0,
    },
  };

  const blocks = new Map<string, { baseX: number; baseY: number; entities: RawBlockEntity[] }>();
  let detectedInsunits: number | undefined;
  const elements: PipeElement[] = [];
  const annotations: AnnotationEntity[] = [];

  let lineCount = 0;
  let lwPolylineCount = 0;
  let polylineCount = 0;
  let arcCount = 0;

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

  let currentSection = '';
  let pair = nextPair();

  while (pair !== null) {
    if (pair.code === 0 && pair.value === 'SECTION') {
      const namePair = nextPair();
      if (namePair && namePair.code === 2) {
        currentSection = namePair.value.toUpperCase();
      }
      pair = nextPair();
      continue;
    }

    if (pair.code === 0 && pair.value === 'ENDSEC') {
      currentSection = '';
      pair = nextPair();
      continue;
    }

    if (currentSection === 'HEADER') {
      if (pair.code === 9 && pair.value === '$INSUNITS') {
        const valPair = nextPair();
        if (valPair && valPair.code === 70) {
          detectedInsunits = parseInt(valPair.value, 10);
        }
      }
      pair = nextPair();
      continue;
    }

    if (currentSection === 'TABLES') {
      if (pair.code === 0 && pair.value === 'LAYER') {
        let layerName = '';
        let aci = 7;
        let flags = 0;
        pair = nextPair();
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 2) layerName = pair.value;
          else if (pair.code === 62) aci = parseInt(pair.value, 10);
          else if (pair.code === 70) flags = parseInt(pair.value, 10);
          pair = nextPair();
        }
        if (layerName) {
          const isRef = guessReferenceLayer(layerName);
          const isOffOrFrozen = aci < 0 || (flags & 1) !== 0;
          layers[layerName] = {
            name: layerName,
            color: aciToHex(aci),
            // Keep pipe layers visible immediately on import even if frozen/off in CAD table
            visible: isRef ? !isOffOrFrozen : true,
            isReference: isRef,
            entityCount: layers[layerName]?.entityCount ?? 0,
          };
        }
        continue;
      }
      pair = nextPair();
      continue;
    }

    if (currentSection === 'BLOCKS') {
      if (pair.code === 0 && pair.value === 'BLOCK') {
        let blockName = '';
        let baseX = 0;
        let baseY = 0;
        pair = nextPair();
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 2 || pair.code === 3) blockName = pair.value;
          else if (pair.code === 10) baseX = parseFloat(pair.value) || 0;
          else if (pair.code === 20) baseY = parseFloat(pair.value) || 0;
          pair = nextPair();
        }
        const blockEntities: RawBlockEntity[] = [];
        while (pair !== null && !(pair.code === 0 && pair.value === 'ENDBLK')) {
          if (pair.code === 0) {
            const bType = pair.value.toUpperCase();
            if (bType === 'LINE') {
              let layer = '0',
                x1 = 0,
                y1 = 0,
                x2 = 0,
                y2 = 0;
              pair = nextPair();
              while (pair !== null && pair.code !== 0) {
                if (pair.code === 8) layer = pair.value;
                else if (pair.code === 10) x1 = parseFloat(pair.value) || 0;
                else if (pair.code === 20) y1 = parseFloat(pair.value) || 0;
                else if (pair.code === 11) x2 = parseFloat(pair.value) || 0;
                else if (pair.code === 21) y2 = parseFloat(pair.value) || 0;
                pair = nextPair();
              }
              const l = Math.hypot(x2 - x1, y2 - y1);
              if (l > 1e-6) {
                blockEntities.push({
                  type: 'LINE',
                  layer,
                  points: [
                    { x: x1, y: y1 },
                    { x: x2, y: y2 },
                  ],
                  lengthRaw: l,
                });
              }
              continue;
            }
            if (bType === 'LWPOLYLINE') {
              let layer = '0';
              let closed = false;
              const verts: Array<{ x: number; y: number; bulge: number }> = [];
              let curV: { x: number; y: number; bulge: number } | null = null;
              pair = nextPair();
              while (pair !== null && pair.code !== 0) {
                if (pair.code === 8) layer = pair.value;
                else if (pair.code === 70) closed = ((parseInt(pair.value, 10) || 0) & 1) !== 0;
                else if (pair.code === 10) {
                  if (curV) verts.push(curV);
                  curV = { x: parseFloat(pair.value) || 0, y: 0, bulge: 0 };
                } else if (pair.code === 20 && curV) curV.y = parseFloat(pair.value) || 0;
                else if (pair.code === 42 && curV) curV.bulge = parseFloat(pair.value) || 0;
                pair = nextPair();
              }
              if (curV) verts.push(curV);
              const { points, length } = buildPolylinePointsAndLength(verts, closed);
              if (points.length >= 2 && length > 1e-6) {
                blockEntities.push({ type: 'LWPOLYLINE', layer, points, lengthRaw: length });
              }
              continue;
            }
            if (bType === 'ARC') {
              let layer = '0',
                cx = 0,
                cy = 0,
                r = 0,
                sd = 0,
                ed = 0;
              pair = nextPair();
              while (pair !== null && pair.code !== 0) {
                if (pair.code === 8) layer = pair.value;
                else if (pair.code === 10) cx = parseFloat(pair.value) || 0;
                else if (pair.code === 20) cy = parseFloat(pair.value) || 0;
                else if (pair.code === 40) r = parseFloat(pair.value) || 0;
                else if (pair.code === 50) sd = parseFloat(pair.value) || 0;
                else if (pair.code === 51) ed = parseFloat(pair.value) || 0;
                pair = nextPair();
              }
              if (r > 1e-6) {
                const { points, length } = tessellateArc(cx, cy, r, sd, ed);
                blockEntities.push({ type: 'ARC', layer, points, lengthRaw: length });
              }
              continue;
            }
          }
          pair = nextPair();
        }
        if (blockName && !blockName.startsWith('*Model_Space') && !blockName.startsWith('*Paper_Space')) {
          blocks.set(blockName, { baseX, baseY, entities: blockEntities });
        }
        // consume ENDBLK attributes
        if (pair && pair.code === 0 && pair.value === 'ENDBLK') {
          pair = nextPair();
          while (pair !== null && pair.code !== 0) pair = nextPair();
        }
        continue;
      }
      pair = nextPair();
      continue;
    }

    if (currentSection === 'ENTITIES' && pair.code === 0) {
      const entityType = pair.value.toUpperCase();
      pair = nextPair();

      if (entityType === 'LINE') {
        let layer = '0';
        let handle: string | undefined;
        let x1 = 0,
          y1 = 0,
          x2 = 0,
          y2 = 0;
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 5) handle = pair.value;
          else if (pair.code === 10) x1 = parseFloat(pair.value) || 0;
          else if (pair.code === 20) y1 = parseFloat(pair.value) || 0;
          else if (pair.code === 11) x2 = parseFloat(pair.value) || 0;
          else if (pair.code === 21) y2 = parseFloat(pair.value) || 0;
          pair = nextPair();
        }
        const lengthRaw = Math.hypot(x2 - x1, y2 - y1);
        if (
          lengthRaw > 1e-6 &&
          Number.isFinite(lengthRaw) &&
          isFiniteCoord(x1) &&
          isFiniteCoord(y1) &&
          isFiniteCoord(x2) &&
          isFiniteCoord(y2)
        ) {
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

        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 5) handle = pair.value;
          else if (pair.code === 70) {
            const flags = parseInt(pair.value, 10) || 0;
            closed = (flags & 1) !== 0;
          } else if (pair.code === 10) {
            if (currentVertex) vertices.push(currentVertex);
            currentVertex = { x: parseFloat(pair.value) || 0, y: 0, bulge: 0 };
          } else if (pair.code === 20 && currentVertex) {
            currentVertex.y = parseFloat(pair.value) || 0;
          } else if (pair.code === 42 && currentVertex) {
            currentVertex.bulge = parseFloat(pair.value) || 0;
          }
          pair = nextPair();
        }
        if (currentVertex) vertices.push(currentVertex);

        const { points, length } = buildPolylinePointsAndLength(vertices, closed);
        if (
          points.length >= 2 &&
          length > 1e-6 &&
          Number.isFinite(length) &&
          points.every((pt) => isFiniteCoord(pt.x) && isFiniteCoord(pt.y))
        ) {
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
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 5) handle = pair.value;
          else if (pair.code === 70) {
            const flags = parseInt(pair.value, 10) || 0;
            closed = (flags & 1) !== 0;
          }
          pair = nextPair();
        }

        const vertices: Array<{ x: number; y: number; bulge: number }> = [];
        while (pair !== null) {
          if (pair.code === 0 && pair.value.toUpperCase() === 'VERTEX') {
            pair = nextPair();
            let vx = 0,
              vy = 0,
              vBulge = 0;
            while (pair !== null && pair.code !== 0) {
              if (pair.code === 10) vx = parseFloat(pair.value) || 0;
              else if (pair.code === 20) vy = parseFloat(pair.value) || 0;
              else if (pair.code === 42) vBulge = parseFloat(pair.value) || 0;
              pair = nextPair();
            }
            vertices.push({ x: vx, y: vy, bulge: vBulge });
          } else if (pair.code === 0 && pair.value.toUpperCase() === 'SEQEND') {
            pair = nextPair();
            while (pair !== null && pair.code !== 0) pair = nextPair();
            break;
          } else {
            break;
          }
        }

        const { points, length } = buildPolylinePointsAndLength(vertices, closed);
        if (
          points.length >= 2 &&
          length > 1e-6 &&
          Number.isFinite(length) &&
          points.every((pt) => isFiniteCoord(pt.x) && isFiniteCoord(pt.y))
        ) {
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
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 5) handle = pair.value;
          else if (pair.code === 10) cx = parseFloat(pair.value) || 0;
          else if (pair.code === 20) cy = parseFloat(pair.value) || 0;
          else if (pair.code === 40) r = parseFloat(pair.value) || 0;
          else if (pair.code === 50) startDeg = parseFloat(pair.value) || 0;
          else if (pair.code === 51) endDeg = parseFloat(pair.value) || 0;
          pair = nextPair();
        }

        if (r > 1e-6 && isFiniteCoord(r) && isFiniteCoord(cx) && isFiniteCoord(cy)) {
          const { points, length, startAngle, endAngle } = tessellateArc(
            cx,
            cy,
            r,
            startDeg,
            endDeg
          );
          if (!Number.isFinite(length) || length <= 1e-6) continue;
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

      if (entityType === 'INSERT') {
        let layer = '0',
          blockName = '',
          ix = 0,
          iy = 0,
          sx = 1,
          sy = 1,
          rotDeg = 0;
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 2) blockName = pair.value;
          else if (pair.code === 10) ix = parseFloat(pair.value) || 0;
          else if (pair.code === 20) iy = parseFloat(pair.value) || 0;
          else if (pair.code === 41) sx = parseFloat(pair.value) || 1;
          else if (pair.code === 42) sy = parseFloat(pair.value) || 1;
          else if (pair.code === 50) rotDeg = parseFloat(pair.value) || 0;
          pair = nextPair();
        }
        const blk = blocks.get(blockName);
        if (blk && blk.entities.length > 0 && blk.entities.length <= 200) {
          const rad = (rotDeg * Math.PI) / 180;
          const cosR = Math.cos(rad);
          const sinR = Math.sin(rad);
          for (const be of blk.entities) {
            const targetLayer = be.layer === '0' ? layer : be.layer;
            const tPts = be.points.map((pt) => {
              const lx = (pt.x - blk.baseX) * sx;
              const ly = (pt.y - blk.baseY) * sy;
              return {
                x: ix + lx * cosR - ly * sinR,
                y: iy + lx * sinR + ly * cosR,
              };
            });
            let tLen = 0;
            for (let k = 0; k + 1 < tPts.length; k++) {
              tLen += Math.hypot(tPts[k + 1].x - tPts[k].x, tPts[k + 1].y - tPts[k].y);
            }
            if (tLen > 1e-6 && Number.isFinite(tLen)) {
              const lyr = ensureLayer(targetLayer);
              lyr.entityCount += 1;
              if (be.type === 'LINE') lineCount += 1;
              else if (be.type === 'LWPOLYLINE') lwPolylineCount += 1;
              else arcCount += 1;
              const idx = elements.length + 1;
              elements.push({
                id: `P-${String(idx).padStart(4, '0')}`,
                type: be.type,
                layer: lyr.name,
                points: tPts,
                lengthRaw: tLen,
                statusId: defaultStatusId,
                code: `B-${String(idx).padStart(3, '0')}`,
                diameter: '',
                notes: '',
                bbox: computeBBox(tPts),
                midpoint: computePolylineMidpoint(tPts, tLen),
              });
            }
          }
        }
        continue;
      }

      if (entityType === 'CIRCLE') {
        let layer = '0';
        let cx = 0,
          cy = 0,
          r = 0;
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 10) cx = parseFloat(pair.value) || 0;
          else if (pair.code === 20) cy = parseFloat(pair.value) || 0;
          else if (pair.code === 40) r = parseFloat(pair.value) || 0;
          pair = nextPair();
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
        while (pair !== null && pair.code !== 0) {
          if (pair.code === 8) layer = pair.value;
          else if (pair.code === 10) x = parseFloat(pair.value) || 0;
          else if (pair.code === 20) y = parseFloat(pair.value) || 0;
          else if (pair.code === 40) height = parseFloat(pair.value) || 2;
          else if (pair.code === 1 || pair.code === 3) text += pair.value;
          pair = nextPair();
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

      while (pair !== null && pair.code !== 0) {
        pair = nextPair();
      }
      continue;
    }

    pair = nextPair();
  }

  // Compute robust cluster bounds & normalize large UTM/survey coordinates
  const rawRobustBounds = computeRobustBounds(elements, annotations);
  const useOffset =
    Math.abs(rawRobustBounds.minX) > 1000 || Math.abs(rawRobustBounds.minY) > 1000;
  const originOffset: Point2D = useOffset
    ? { x: Math.floor(rawRobustBounds.minX), y: Math.floor(rawRobustBounds.minY) }
    : { x: 0, y: 0 };

  if (originOffset.x !== 0 || originOffset.y !== 0) {
    const ox = originOffset.x;
    const oy = originOffset.y;
    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      for (let j = 0; j < el.points.length; j++) {
        el.points[j].x -= ox;
        el.points[j].y -= oy;
      }
      el.bbox.minX -= ox;
      el.bbox.maxX -= ox;
      el.bbox.minY -= oy;
      el.bbox.maxY -= oy;
      el.midpoint.x -= ox;
      el.midpoint.y -= oy;
      if (el.arc) {
        el.arc.cx -= ox;
        el.arc.cy -= oy;
      }
    }
    for (let i = 0; i < annotations.length; i++) {
      annotations[i].x -= ox;
      annotations[i].y -= oy;
    }
  }

  const normalizedBounds: BoundingBox = {
    minX: rawRobustBounds.minX - originOffset.x,
    minY: rawRobustBounds.minY - originOffset.y,
    maxX: rawRobustBounds.maxX - originOffset.x,
    maxY: rawRobustBounds.maxY - originOffset.y,
  };

  return {
    elements,
    annotations,
    layers,
    bounds: normalizedBounds,
    originOffset,
    detectedUnit: insunitsToDrawingUnit(detectedInsunits),
    stats: {
      lineCount,
      lwPolylineCount,
      polylineCount,
      arcCount,
      annotationCount: annotations.length,
    },
  };
}
