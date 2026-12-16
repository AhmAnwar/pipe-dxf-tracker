import type { ProjectState } from '../types';
import {
  type ViewTransform,
  computeVisibleFitBounds,
  fitBoundsToView,
  niceGridStep,
  screenToWorld,
  worldToScreen,
} from './cadGeometry';

export interface DrawingRenderOptions {
  scope: 'full' | 'viewport';
  viewport?: { view: ViewTransform; width: number; height: number } | null;
  showLabels: boolean;
  width?: number;
  height?: number;
}

export function renderCadDrawingToDataUrl(
  project: ProjectState,
  options: DrawingRenderOptions
): string {
  const width = options.width ?? 2200;
  const height = options.height ?? 1320;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // White engineering sheet
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Determine ViewTransform
  let view: ViewTransform;
  if (options.scope === 'viewport' && options.viewport) {
    const vp = options.viewport;
    const scaleFactor = Math.min(width / vp.width, height / vp.height);
    view = {
      cx: vp.view.cx,
      cy: vp.view.cy,
      zoom: vp.view.zoom * scaleFactor,
    };
  } else {
    const visBounds = computeVisibleFitBounds(
      project.elements,
      project.annotations,
      project.layers,
      project.bounds
    );
    view = fitBoundsToView(visBounds, width, height, 90);
  }

  // Subtle Grid
  const topLeftW = screenToWorld(0, 0, view, width, height);
  const bottomRightW = screenToWorld(width, height, view, width, height);
  const span = Math.max(
    Math.abs(bottomRightW.x - topLeftW.x),
    Math.abs(topLeftW.y - bottomRightW.y)
  );
  const step = niceGridStep(span);

  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const startX = Math.floor(topLeftW.x / step) * step;
  const endX = Math.ceil(bottomRightW.x / step) * step;
  const startY = Math.floor(bottomRightW.y / step) * step;
  const endY = Math.ceil(topLeftW.y / step) * step;
  for (let gx = startX; gx <= endX; gx += step) {
    const sx = worldToScreen(gx, 0, view, width, height).x;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let gy = startY; gy <= endY; gy += step) {
    const sy = worldToScreen(0, gy, view, width, height).y;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();
  ctx.restore();

  const halfW = width / 2;
  const halfH = height / 2;
  const zoom = Math.max(1e-9, view.zoom);
  const vcx = view.cx;
  const vcy = view.cy;
  const viewMinX = Math.min(topLeftW.x, bottomRightW.x);
  const viewMaxX = Math.max(topLeftW.x, bottomRightW.x);
  const viewMinY = Math.min(topLeftW.y, bottomRightW.y);
  const viewMaxY = Math.max(topLeftW.y, bottomRightW.y);

  const statusMap = new Map(project.statuses.map((s) => [s.id, s]));

  // Batch Reference & Pipe Elements
  const refPts: Array<Array<{ x: number; y: number }>> = [];
  const pipeBuckets = new Map<string, typeof project.elements>();
  let visiblePipes = 0;

  for (let i = 0; i < project.elements.length; i++) {
    const el = project.elements[i];
    const lyr = project.layers[el.layer];
    if (lyr && !lyr.visible) continue;
    if (
      el.bbox.maxX < viewMinX ||
      el.bbox.minX > viewMaxX ||
      el.bbox.maxY < viewMinY ||
      el.bbox.minY > viewMaxY
    ) {
      continue;
    }

    if (lyr?.isReference) {
      refPts.push(el.points);
    } else {
      visiblePipes += 1;
      const color = statusMap.get(el.statusId)?.color ?? '#9E9E9E';
      let bucket = pipeBuckets.get(color);
      if (!bucket) {
        bucket = [];
        pipeBuckets.set(color, bucket);
      }
      bucket.push(el);
    }
  }

  if (refPts.length > 0) {
    ctx.save();
    ctx.strokeStyle = '#94A3B8';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    let segsInBatch = 0;
    for (let i = 0; i < refPts.length; i++) {
      const pts = refPts[i];
      if (pts.length < 2) continue;
      ctx.moveTo((pts[0].x - vcx) * zoom + halfW, -(pts[0].y - vcy) * zoom + halfH);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo((pts[k].x - vcx) * zoom + halfW, -(pts[k].y - vcy) * zoom + halfH);
        segsInBatch += 1;
      }
      if (segsInBatch >= 4000) {
        ctx.stroke();
        ctx.beginPath();
        segsInBatch = 0;
      }
    }
    if (segsInBatch > 0) ctx.stroke();
    ctx.restore();
  }

  // Annotations (culled & capped)
  let textCount = 0;
  for (let i = 0; i < project.annotations.length; i++) {
    const ann = project.annotations[i];
    const lyr = project.layers[ann.layer];
    if (lyr && !lyr.visible) continue;
    const r = ann.radius ?? 0;
    if (
      ann.x + r < viewMinX ||
      ann.x - r > viewMaxX ||
      ann.y + r < viewMinY ||
      ann.y - r > viewMaxY
    ) {
      continue;
    }
    const sp = worldToScreen(ann.x, ann.y, view, width, height);
    if (ann.type === 'CIRCLE' && ann.radius) {
      const rPx = Math.max(2, ann.radius * zoom);
      ctx.save();
      ctx.strokeStyle = lyr?.color || '#475569';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if ((ann.type === 'TEXT' || ann.type === 'MTEXT') && ann.text && textCount < 150) {
      const fontPx = Math.min(26, (ann.height ?? 2.5) * zoom * 0.85);
      if (fontPx >= 11) {
        textCount += 1;
        ctx.save();
        ctx.font = `600 ${fontPx.toFixed(0)}px Cairo, sans-serif`;
        ctx.fillStyle = '#475569';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(ann.text, sp.x, sp.y);
        ctx.restore();
      }
    }
  }

  // Pipe Elements batched by color
  const exportStrokeW = visiblePipes > 5000 ? 3.2 : visiblePipes > 800 ? 4.5 : 6.0;
  ctx.save();
  ctx.lineWidth = exportStrokeW;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const [color, bucket] of pipeBuckets) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    let segsInBatch = 0;
    for (let b = 0; b < bucket.length; b++) {
      const pts = bucket[b].points;
      if (pts.length < 2) continue;
      ctx.moveTo((pts[0].x - vcx) * zoom + halfW, -(pts[0].y - vcy) * zoom + halfH);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo((pts[k].x - vcx) * zoom + halfW, -(pts[k].y - vcy) * zoom + halfH);
        segsInBatch += 1;
      }
      if (segsInBatch >= 4000) {
        ctx.stroke();
        ctx.beginPath();
        segsInBatch = 0;
      }
    }
    if (segsInBatch > 0) ctx.stroke();
  }
  ctx.restore();

  if (options.showLabels && visiblePipes <= 120) {
    ctx.save();
    ctx.font = '700 18px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [color, bucket] of pipeBuckets) {
      for (let b = 0; b < bucket.length; b++) {
        const el = bucket[b];
        if (!el.code && !el.diameter) continue;
        const mp = worldToScreen(el.midpoint.x, el.midpoint.y, view, width, height);
        const label = el.diameter ? `${el.code} (${el.diameter})` : el.code;
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(mp.x - tw / 2 - 8, mp.y - 14, tw + 16, 28, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.fillText(label, mp.x, mp.y);
      }
    }
    ctx.restore();
  }

  // Frame border
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, width - 24, height - 24);

  // North Arrow
  const nx = 85;
  const ny = 95;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(nx, ny, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(nx, ny - 28);
  ctx.lineTo(nx + 13, ny + 10);
  ctx.lineTo(nx, ny + 2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(nx, ny - 28);
  ctx.lineTo(nx - 13, ny + 10);
  ctx.lineTo(nx, ny + 2);
  ctx.closePath();
  ctx.stroke();

  ctx.font = '800 18px Cairo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', nx, ny + 31);
  ctx.restore();

  // Scale Bar
  const targetBarPx = 220;
  const rawWorldBar = targetBarPx / zoom;
  const niceBar = niceGridStep(rawWorldBar * 8);
  const barPx = niceBar * zoom;
  const barMeters = niceBar * project.meta.unitScaleToMeters;
  if (barPx > 30 && barPx < 500) {
    const bx = 48;
    const by = height - 48;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(bx - 12, by - 36, barPx + 24, 48);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(bx, by - 10);
    ctx.lineTo(bx, by);
    ctx.lineTo(bx + barPx, by);
    ctx.lineTo(bx + barPx, by - 10);
    ctx.stroke();
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 18px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`0 — ${barMeters.toFixed(barMeters < 10 ? 1 : 0)} م`, bx + barPx / 2, by - 14);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}
