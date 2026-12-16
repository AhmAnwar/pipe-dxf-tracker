import type { BoundingBox, PipeElement, Point2D } from '../types';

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
  const bw = Math.max(1e-3, bounds.maxX - bounds.minX);
  const bh = Math.max(1e-3, bounds.maxY - bounds.minY);
  const availW = Math.max(80, width - padding * 2);
  const availH = Math.max(80, height - padding * 2);
  const zoom = Math.min(availW / bw, availH / bh);
  return {
    cx: (bounds.minX + bounds.maxX) / 2,
    cy: (bounds.minY + bounds.maxY) / 2,
    zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : 1,
  };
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
  for (const p of pts) {
    if (p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY) {
      return true;
    }
  }

  // Check if any segment crosses the box edges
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
