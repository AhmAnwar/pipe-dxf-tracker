import type {
  AnnotationEntity,
  BoundingBox,
  DxfLayer,
  PipeElement,
  Point2D,
} from '../types';
import { computeRobustBounds } from './dxfParser';

export interface ViewTransform {
  cx: number;
  cy: number;
  zoom: number; // pixels per drawing unit
}

export function worldToScreen(
  wx: number,
  wy: number,
  view: ViewTransform,
  width: number,
  height: number
): Point2D {
  return {
    x: (wx - view.cx) * view.zoom + width / 2,
    y: -(wy - view.cy) * view.zoom + height / 2,
  };
}

export function screenToWorld(
  sx: number,
  sy: number,
  view: ViewTransform,
  width: number,
  height: number
): Point2D {
  return {
    x: (sx - width / 2) / view.zoom + view.cx,
    y: -(sy - height / 2) / view.zoom + view.cy,
  };
}

export function fitBoundsToView(
  bounds: BoundingBox,
  width: number,
  height: number,
  padding = 48
): ViewTransform {
  const minX = Number.isFinite(bounds.minX) ? bounds.minX : 0;
  const maxX = Number.isFinite(bounds.maxX) ? bounds.maxX : 100;
  const minY = Number.isFinite(bounds.minY) ? bounds.minY : 0;
  const maxY = Number.isFinite(bounds.maxY) ? bounds.maxY : 100;
  const bw = Math.max(1e-3, maxX - minX);
  const bh = Math.max(1e-3, maxY - minY);
  const availW = Math.max(80, width - padding * 2);
  const availH = Math.max(80, height - padding * 2);
  const zoom = Math.min(availW / bw, availH / bh);
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    cx: Number.isFinite(cx) ? cx : 0,
    cy: Number.isFinite(cy) ? cy : 0,
    zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : 1,
  };
}

export function computeVisibleFitBounds(
  elements: PipeElement[],
  annotations: AnnotationEntity[],
  layers: Record<string, DxfLayer>,
  fallbackBounds: BoundingBox
): BoundingBox {
  const visiblePipeEls = elements.filter((el) => {
    const lyr = layers[el.layer];
    return (!lyr || lyr.visible) && !lyr?.isReference;
  });
  if (visiblePipeEls.length > 0) {
    return computeRobustBounds(visiblePipeEls, []);
  }
  const visibleAllEls = elements.filter((el) => {
    const lyr = layers[el.layer];
    return !lyr || lyr.visible;
  });
  if (visibleAllEls.length > 0) {
    return computeRobustBounds(visibleAllEls, []);
  }
  const visibleAnns = annotations.filter((a) => {
    const lyr = layers[a.layer];
    return !lyr || lyr.visible;
  });
  if (visibleAnns.length > 0) {
    return computeRobustBounds([], visibleAnns);
  }
  return fallbackBounds;
}

export function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function hitTestElement(
  el: PipeElement,
  wx: number,
  wy: number,
  toleranceWorld: number
): number {
  if (
    wx < el.bbox.minX - toleranceWorld ||
    wx > el.bbox.maxX + toleranceWorld ||
    wy < el.bbox.minY - toleranceWorld ||
    wy > el.bbox.maxY + toleranceWorld
  ) {
    return Infinity;
  }

  let best = Infinity;
  const pts = el.points;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = distPointToSegment(wx, wy, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
    if (d < best) best = d;
  }
  return best <= toleranceWorld ? best : Infinity;
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

export function boxIntersectsElement(el: PipeElement, box: BoundingBox): boolean {
  if (
    el.bbox.maxX < box.minX ||
    el.bbox.minX > box.maxX ||
    el.bbox.maxY < box.minY ||
    el.bbox.minY > box.maxY
  ) {
    return false;
  }

  const pts = el.points;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY) {
      return true;
    }
  }

  const edges: Array<[number, number, number, number]> = [
    [box.minX, box.minY, box.maxX, box.minY],
    [box.maxX, box.minY, box.maxX, box.maxY],
    [box.maxX, box.maxY, box.minX, box.maxY],
    [box.minX, box.maxY, box.minX, box.minY],
  ];

  for (let i = 0; i + 1 < pts.length; i++) {
    const x1 = pts[i].x;
    const y1 = pts[i].y;
    const x2 = pts[i + 1].x;
    const y2 = pts[i + 1].y;
    for (const [ex1, ey1, ex2, ey2] of edges) {
      if (segmentsIntersect(x1, y1, x2, y2, ex1, ey1, ex2, ey2)) {
        return true;
      }
    }
  }

  return false;
}

export function niceGridStep(worldSpan: number): number {
  const raw = worldSpan / 8;
  const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, raw))));
  const frac = raw / pow10;
  if (frac < 1.5) return 1 * pow10;
  if (frac < 3.5) return 2 * pow10;
  if (frac < 7.5) return 5 * pow10;
  return 10 * pow10;
}

/**
 * Uniform 64x64 spatial grid index for O(1) hit-testing and fast box queries
 * over tens of thousands of pipe entities.
 */
export class SpatialGrid {
  private readonly cols = 64;
  private readonly rows = 64;
  private readonly minX: number;
  private readonly minY: number;
  private readonly cellW: number;
  private readonly cellH: number;
  private readonly cells: Map<number, PipeElement[]> = new Map();
  private readonly overflow: PipeElement[] = [];

  constructor(elements: PipeElement[], bounds: BoundingBox) {
    this.minX = bounds.minX;
    this.minY = bounds.minY;
    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanY = Math.max(1, bounds.maxY - bounds.minY);
    this.cellW = spanX / this.cols;
    this.cellH = spanY / this.rows;

    for (let i = 0; i < elements.length; i++) {
      const el = elements[i];
      if (
        !Number.isFinite(el.bbox.minX) ||
        !Number.isFinite(el.bbox.maxX) ||
        !Number.isFinite(el.bbox.minY) ||
        !Number.isFinite(el.bbox.maxY)
      ) {
        continue;
      }
      const c0 = Math.floor((el.bbox.minX - this.minX) / this.cellW);
      const c1 = Math.floor((el.bbox.maxX - this.minX) / this.cellW);
      const r0 = Math.floor((el.bbox.minY - this.minY) / this.cellH);
      const r1 = Math.floor((el.bbox.maxY - this.minY) / this.cellH);

      if (c1 < 0 || c0 >= this.cols || r1 < 0 || r0 >= this.rows || (c1 - c0) * (r1 - r0) > 64) {
        this.overflow.push(el);
        continue;
      }

      const cs = Math.max(0, c0);
      const ce = Math.min(this.cols - 1, c1);
      const rs = Math.max(0, r0);
      const re = Math.min(this.rows - 1, r1);
      for (let r = rs; r <= re; r++) {
        for (let c = cs; c <= ce; c++) {
          const key = r * this.cols + c;
          let arr = this.cells.get(key);
          if (!arr) {
            arr = [];
            this.cells.set(key, arr);
          }
          arr.push(el);
        }
      }
    }
  }

  queryBox(box: BoundingBox): PipeElement[] {
    const seen = new Set<string>();
    const out: PipeElement[] = [];

    for (let i = 0; i < this.overflow.length; i++) {
      const el = this.overflow[i];
      if (!seen.has(el.id)) {
        seen.add(el.id);
        out.push(el);
      }
    }

    const cs = Math.max(0, Math.floor((box.minX - this.minX) / this.cellW));
    const ce = Math.min(this.cols - 1, Math.floor((box.maxX - this.minX) / this.cellW));
    const rs = Math.max(0, Math.floor((box.minY - this.minY) / this.cellH));
    const re = Math.min(this.rows - 1, Math.floor((box.maxY - this.minY) / this.cellH));

    for (let r = rs; r <= re; r++) {
      for (let c = cs; c <= ce; c++) {
        const arr = this.cells.get(r * this.cols + c);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const el = arr[i];
          if (!seen.has(el.id)) {
            seen.add(el.id);
            out.push(el);
          }
        }
      }
    }
    return out;
  }
}
